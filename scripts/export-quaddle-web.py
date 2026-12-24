"""Export Petoi Quaddle's trained 52D command-conditioned residual PPO actor for web inference.

Run from the repository root with a Python environment that has torch,
stable_baselines3, mujoco, onnx, and onnxruntime (for example
`codes/practices/quadruped/cs123/.venv/bin/python scripts/export-quaddle-web.py`).
Website builds consume the saved export directly without Python or training dependencies.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import mujoco
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
import onnxruntime as ort
from stable_baselines3 import PPO
import torch

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / 'codes/practices/quadruped/quaddle-mujoco'
POLICY_DIR = LAB / 'outputs/command_ppo_final'
CHECKPOINT = POLICY_DIR / 'policy.zip'
OBS_STATS = POLICY_DIR / 'obs_stats.npz'
METADATA = POLICY_DIR / 'metadata.json'
OUT = LAB / 'web'

sys.path.insert(0, str(LAB))
from controller_skills import (  # noqa: E402
    COMMAND_SPECS,
    PHASE2_LIBRARY_PATH,
    Phase1SkillController,
    RL_LOCOMOTION_TOKENS,
    load_skill_library,
)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    OUT.mkdir(exist_ok=True)
    meta = json.loads(METADATA.read_text())
    stats = np.load(OBS_STATS)
    mean = stats['mean'].astype(np.float32)
    var = stats['var'].astype(np.float32)
    eps = np.float32(float(stats['epsilon']))
    clip_obs = np.float32(float(stats['clip_obs']))
    std = np.sqrt(var + eps).astype(np.float32)

    policy = PPO.load(CHECKPOINT, device='cpu')
    assert policy.observation_space.shape == (52,)
    assert policy.action_space.shape == (4,)
    assert not policy.policy.squash_output

    nodes, tensors = [], []
    # Bake VecNormalize observation normalization into the ONNX graph:
    # normed = clip((obs - mean) / sqrt(var + eps), -clip_obs, clip_obs)
    tensors += [
        numpy_helper.from_array(mean, 'obs_mean'),
        numpy_helper.from_array(std, 'obs_std'),
        numpy_helper.from_array(np.array(-clip_obs, np.float32), 'obs_low'),
        numpy_helper.from_array(np.array(clip_obs, np.float32), 'obs_high'),
    ]
    nodes += [
        helper.make_node('Sub', ['obs', 'obs_mean'], ['obs_centered']),
        helper.make_node('Div', ['obs_centered', 'obs_std'], ['obs_scaled']),
        helper.make_node('Clip', ['obs_scaled', 'obs_low', 'obs_high'], ['obs_norm']),
    ]

    x = 'obs_norm'
    layers = list(policy.policy.mlp_extractor.policy_net) + [policy.policy.action_net]
    for i, layer in enumerate(layers):
        y = f'layer_{i}'
        if isinstance(layer, torch.nn.Linear):
            tensors += [
                numpy_helper.from_array(layer.weight.detach().numpy().astype(np.float32), f'w{i}'),
                numpy_helper.from_array(layer.bias.detach().numpy().astype(np.float32), f'b{i}'),
            ]
            nodes.append(helper.make_node('Gemm', [x, f'w{i}', f'b{i}'], [y], transB=1))
        elif isinstance(layer, torch.nn.Tanh):
            nodes.append(helper.make_node('Tanh', [x], [y]))
        else:
            raise ValueError(f'Unsupported actor layer: {layer}')
        x = y

    tensors += [
        numpy_helper.from_array(np.array(-1.0, np.float32), 'act_low'),
        numpy_helper.from_array(np.array(1.0, np.float32), 'act_high'),
    ]
    nodes.append(helper.make_node('Clip', [x, 'act_low', 'act_high'], ['action']))

    graph = helper.make_graph(
        nodes,
        'quaddle_command_residual_ppo',
        [helper.make_tensor_value_info('obs', TensorProto.FLOAT, [1, 52])],
        [helper.make_tensor_value_info('action', TensorProto.FLOAT, [1, 4])],
        tensors,
    )
    onnx_model = helper.make_model(graph, opset_imports=[helper.make_opsetid('', 17)], ir_version=10)
    onnx.checker.check_model(onnx_model)
    onnx_path = OUT / 'command_ppo.onnx'
    onnx.save(onnx_model, onnx_path)

    # Verify ONNX against SB3 + obs_stats.npz over 256 random 52D observations
    session = ort.InferenceSession(str(onnx_path), providers=['CPUExecutionProvider'])
    rng = np.random.default_rng(42)
    samples = rng.normal(0.0, 1.5, (256, 52)).astype(np.float32)
    normed_ref = np.clip((samples - stats['mean']) / np.sqrt(stats['var'] + float(stats['epsilon'])),
                         -float(stats['clip_obs']), float(stats['clip_obs'])).astype(np.float32)
    expected = np.clip(policy.predict(normed_ref, deterministic=True)[0], -1.0, 1.0)
    actual = np.concatenate([session.run(None, {'obs': row[None]})[0] for row in samples])
    max_err = float(np.max(np.abs(expected - actual)))
    assert max_err < 1e-5, f'ONNX parity error too large: {max_err}'

    # Write runtime config
    command_specs = {
        tok: [float(v) for v in COMMAND_SPECS[tok][:4]]
        for tok in COMMAND_SPECS
    }
    config = {
        'obsDim': 52,
        'actionDim': 4,
        'controlHz': int(meta['control_hz']),
        'residualScale': float(meta['residual_scale_rad']),
        'tokens': list(RL_LOCOMOTION_TOKENS),
        'commandSpecs': command_specs,
    }
    (OUT / 'command_ppo_config.json').write_text(json.dumps(config, indent=2) + '\n')

    # Generate multi-skill, multi-heading MuJoCo reference fixtures for bit-exact JS obs/action checks
    mj_model = mujoco.MjModel.from_xml_path(str(LAB / 'models/scene.xml'))
    mj_data = mujoco.MjData(mj_model)
    library = load_skill_library(PHASE2_LIBRARY_PATH)
    ctrl = Phase1SkillController(mj_model, library=library, control_hz=100, residual_scale=float(meta['residual_scale_rad']))

    fixtures = []
    cases = [
        ('kup', 0.0, 0.0, 0.0),
        ('kwkF', 0.7, 1.25, 0.0),
        ('kbkF', -0.45, 3.8, 1.0),
        ('kvtL', 1.9, 2.1, 0.0),
        ('ktrF', -2.1, 5.1, 0.0),
        ('ksideR', 0.35, 0.65, 1.0),
    ]
    for tok, yaw, phase_angle, in_trans in cases:
        mujoco.mj_resetData(mj_model, mj_data)
        q = np.array([np.cos(yaw / 2.0), rng.normal(0, 0.04), rng.normal(0, 0.04), np.sin(yaw / 2.0)], dtype=float)
        q /= np.linalg.norm(q)
        mj_data.qpos[3:7] = q
        mj_data.qpos[7:] = rng.uniform(-0.25, 0.25, mj_model.nq - 7)
        mj_data.qvel[:] = rng.normal(0.0, 0.18, mj_model.nv)
        mujoco.mj_forward(mj_model, mj_data)
        ctrl.reset_state(mj_data.ctrl)
        ctrl.token = tok
        ctrl._phase_angle = phase_angle
        ctrl._in_transition = in_trans
        ctrl._prev_residual = rng.uniform(-0.8, 0.8, 4)
        ctrl._base_target = rng.uniform(-0.6, 0.6, 4)
        obs = ctrl.build_rl_observation(mj_data)
        normed = np.clip((obs - stats['mean']) / np.sqrt(stats['var'] + float(stats['epsilon'])),
                         -float(stats['clip_obs']), float(stats['clip_obs'])).astype(np.float32)
        act_sb3 = np.clip(policy.predict(normed, deterministic=True)[0], -1.0, 1.0)
        act_onnx = session.run(None, {'obs': obs[None].astype(np.float32)})[0][0]
        assert float(np.max(np.abs(act_sb3 - act_onnx))) < 1e-5
        fixtures.append({
            'token': tok,
            'qpos': mj_data.qpos.tolist(),
            'qvel': mj_data.qvel.tolist(),
            'phaseAngle': float(phase_angle),
            'inTransition': float(in_trans),
            'prevResidual': ctrl._prev_residual.tolist(),
            'baseTarget': ctrl._base_target.tolist(),
            'observation': obs.tolist(),
            'action': act_sb3.tolist(),
        })
    (OUT / 'command_ppo_reference.json').write_text(json.dumps(fixtures, indent=2) + '\n')

    provenance = {
        'checkpoint': str(CHECKPOINT.relative_to(ROOT)),
        'checkpointSha256': sha256(CHECKPOINT),
        'obsStatsSha256': sha256(OBS_STATS),
        'controllerSha256': sha256(LAB / 'controller_skills.py'),
        'policySha256': sha256(onnx_path),
        'policyBytes': onnx_path.stat().st_size,
        'maxActionError': max_err,
        'verificationSamples': 256,
        'trainingSteps': int(meta['actual_steps']),
        'seed': int(meta['seed']),
        'observationSize': 52,
        'actionSize': 4,
        'controlHz': int(meta['control_hz']),
        'residualScaleRad': float(meta['residual_scale_rad']),
        'rlTokens': list(RL_LOCOMOTION_TOKENS),
        'onnx': onnx.__version__,
        'onnxruntime': ort.__version__,
        'torch': torch.__version__,
        'mujoco': mujoco.__version__,
        'note': (
            'Deterministic clipped SB3 52D command-conditioned residual PPO actor with '
            'VecNormalize statistics baked into the ONNX graph. Trained for 802,816 steps '
            'across 17 locomotion/stance tokens on top of the 46-skill library.'
        ),
    }
    (OUT / 'command_ppo_provenance.json').write_text(json.dumps(provenance, indent=2) + '\n')
    print(json.dumps({
        'export': str(onnx_path),
        'bytes': onnx_path.stat().st_size,
        'maxActionError': max_err,
        'fixtures': len(fixtures),
    }, indent=2))


if __name__ == '__main__':
    main()
