"""Export Petoi Quaddle's trained 36D PMTG continuous-velocity PPO actor to ONNX.

Run from repo root using an environment with torch, mujoco, onnx, and onnxruntime:
  codes/practices/quadruped/cs123/.venv/bin/python scripts/export-quaddle-pmtg-web.py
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
import torch

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / 'codes/practices/quadruped/quaddle-mujoco'
POLICY_DIR = LAB / 'outputs/pmtg_ppo_v5'
CHECKPOINT = POLICY_DIR / 'policy.pt'
OBS_STATS = POLICY_DIR / 'obs_stats.npz'
METADATA = POLICY_DIR / 'metadata.json'
EVAL_CMP = POLICY_DIR / 'eval_comparison.json'
OUT = LAB / 'web'

sys.path.insert(0, str(LAB))
from train_pmtg_ppo import (  # noqa: E402
    ACT_DIM,
    OBS_DIM,
    THIGH_JOINTS,
    ActorCritic,
    build_obs_batch,
    continuous_base_batch,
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

    ckpt = torch.load(CHECKPOINT, map_location='cpu', weights_only=True)
    hidden = int(ckpt['hidden'])
    net = ActorCritic(OBS_DIM, ACT_DIM, hidden=hidden)
    net.actor.load_state_dict(ckpt['actor_state_dict'])
    net.eval()

    nodes, tensors = [], []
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
    for i, layer in enumerate(net.actor):
        y = f'layer_{i}'
        if isinstance(layer, torch.nn.Linear):
            tensors += [
                numpy_helper.from_array(layer.weight.detach().numpy().astype(np.float32), f'w{i}'),
                numpy_helper.from_array(layer.bias.detach().numpy().astype(np.float32), f'b{i}'),
            ]
            nodes.append(helper.make_node('Gemm', [x, f'w{i}', f'b{i}'], [y], transB=1))
        elif isinstance(layer, torch.nn.ELU):
            nodes.append(helper.make_node('Elu', [x], [y], alpha=float(layer.alpha)))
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
        'quaddle_pmtg_velocity_ppo',
        [helper.make_tensor_value_info('obs', TensorProto.FLOAT, [1, OBS_DIM])],
        [helper.make_tensor_value_info('action', TensorProto.FLOAT, [1, ACT_DIM])],
        tensors,
    )
    onnx_model = helper.make_model(graph, opset_imports=[helper.make_opsetid('', 17)], ir_version=10)
    onnx.checker.check_model(onnx_model)
    onnx_path = OUT / 'pmtg_ppo.onnx'
    onnx.save(onnx_model, onnx_path)

    # Verify ONNX against PyTorch over 256 random 36D observations
    session = ort.InferenceSession(str(onnx_path), providers=['CPUExecutionProvider'])
    rng = np.random.default_rng(42)
    samples = rng.normal(0.0, 1.5, (256, OBS_DIM)).astype(np.float32)
    normed = np.clip((samples - stats['mean']) / np.sqrt(stats['var'] + float(stats['epsilon'])),
                     -float(stats['clip_obs']), float(stats['clip_obs'])).astype(np.float32)
    with torch.no_grad():
        expected = torch.clamp(net.forward_actor(torch.from_numpy(normed)), -1.0, 1.0).numpy()
    actual = np.concatenate([session.run(None, {'obs': row[None]})[0] for row in samples])
    max_err = float(np.max(np.abs(expected - actual)))
    assert max_err < 1e-5, f'ONNX parity error too large: {max_err}'

    config = {
        'obsDim': OBS_DIM,
        'actionDim': ACT_DIM,
        'controlHz': int(meta['control_hz']),
        'frameSkip': int(meta['frame_skip']),
        'stepDt': 1.0 / int(meta['control_hz']),
        'residualScale': float(meta['residual_scale_rad']),
        'emaAlpha': float(meta['ema_alpha']),
        'maxSlewRadS': float(meta['max_slew_rad_s']),
        'supportU': meta['support_u'],
        'actuatorSigns': meta['actuator_signs'],
        'primitives': meta['primitives'],
    }
    (OUT / 'pmtg_ppo_config.json').write_text(json.dumps(config, indent=2) + '\n')

    # Generate multi-command, multi-heading MuJoCo reference fixtures
    mj_model = mujoco.MjModel.from_xml_path(str(LAB / 'models/scene.xml'))
    mj_data = mujoco.MjData(mj_model)
    qids = np.array([mj_model.jnt_qposadr[mj_model.joint(n).id] for n in THIGH_JOINTS])
    vids = np.array([mj_model.jnt_dofadr[mj_model.joint(n).id] for n in THIGH_JOINTS])

    fixtures = []
    cases = [
        ((0.00,  0.00,  0.00), 0.0,  0.0),
        ((0.13,  0.00,  0.00), 0.65, 1.2),
        ((-0.11, 0.00,  0.00), -0.8, 2.7),
        ((0.10,  0.00,  0.65), 1.4,  4.1),
        ((0.10,  0.00, -0.65), -1.7, 0.9),
        ((0.00,  0.00,  1.15), 2.2,  3.5),
        ((0.00,  0.045, 0.00), -0.4, 5.2),
        ((0.00, -0.045, 0.00), 0.9,  1.9),
    ]
    for cmd_tuple, yaw, phase_val in cases:
        mujoco.mj_resetData(mj_model, mj_data)
        q = np.array([np.cos(yaw / 2.0), rng.normal(0, 0.04), rng.normal(0, 0.04), np.sin(yaw / 2.0)], dtype=float)
        q /= np.linalg.norm(q)
        mj_data.qpos[3:7] = q
        mj_data.qpos[7:] = rng.uniform(-0.25, 0.25, mj_model.nq - 7)
        mj_data.qvel[:] = rng.normal(0.0, 0.16, mj_model.nv)
        mujoco.mj_forward(mj_model, mj_data)

        cmd = np.array([cmd_tuple], dtype=np.float64)
        phase = np.array([phase_val], dtype=np.float64)
        prev_a = rng.uniform(-0.7, 0.7, (1, 4))
        prev2_a = rng.uniform(-0.7, 0.7, (1, 4))
        u_base, freq, moving = continuous_base_batch(cmd, phase)
        obs, _, _ = build_obs_batch(
            mj_data.qpos[None], mj_data.qvel[None], qids, vids,
            prev_a, prev2_a, u_base, cmd, phase, moving,
        )
        act_onnx = session.run(None, {'obs': obs.astype(np.float32)})[0][0]
        obs_n = np.clip((obs - stats['mean']) / np.sqrt(stats['var'] + float(stats['epsilon'])),
                        -float(stats['clip_obs']), float(stats['clip_obs'])).astype(np.float32)
        with torch.no_grad():
            act_pt = torch.clamp(net.forward_actor(torch.from_numpy(obs_n)), -1.0, 1.0).numpy()[0]
        assert float(np.max(np.abs(act_pt - act_onnx))) < 1e-5
        fixtures.append({
            'command': list(cmd_tuple),
            'phase': float(phase_val),
            'qpos': mj_data.qpos.tolist(),
            'qvel': mj_data.qvel.tolist(),
            'prevAction': prev_a[0].tolist(),
            'prev2Action': prev2_a[0].tolist(),
            'uBase': u_base[0].tolist(),
            'freq': float(freq[0]),
            'moving': bool(moving[0]),
            'observation': obs[0].tolist(),
            'action': act_pt.tolist(),
        })
    (OUT / 'pmtg_ppo_reference.json').write_text(json.dumps(fixtures, indent=2) + '\n')

    provenance = {
        'checkpoint': str(CHECKPOINT.relative_to(ROOT)),
        'checkpointSha256': sha256(CHECKPOINT),
        'obsStatsSha256': sha256(OBS_STATS),
        'trainerSha256': sha256(LAB / 'train_pmtg_ppo.py'),
        'policySha256': sha256(onnx_path),
        'policyBytes': onnx_path.stat().st_size,
        'maxActionError': max_err,
        'verificationSamples': 256,
        'trainingSteps': int(meta['actual_steps']),
        'wallSeconds': float(meta['wall_seconds']),
        'fps': float(meta['fps']),
        'realtimeFactor': float(meta['realtime_factor']),
        'seed': int(meta['seed']),
        'observationSize': OBS_DIM,
        'actionSize': ACT_DIM,
        'hidden': hidden,
        'controlHz': int(meta['control_hz']),
        'residualScaleRad': float(meta['residual_scale_rad']),
        'emaAlpha': float(meta['ema_alpha']),
        'onnx': onnx.__version__,
        'onnxruntime': ort.__version__,
        'torch': torch.__version__,
        'mujoco': mujoco.__version__,
        'note': (
            'Deterministic clipped 36D PMTG continuous-velocity PPO actor (256x256 ELU) '
            'with baked observation normalizer. Trained for 4.0M steps at 50 Hz with ±0.24 rad '
            'closed-loop feedback on top of a smooth 4-beat lateral-sequence dog-walk trajectory '
            'generator with multi-scale chassis flatness and angular-rate damping rewards.'
        ),
    }
    if EVAL_CMP.exists():
        provenance['evalSummary'] = json.loads(EVAL_CMP.read_text())['ppo']
    (OUT / 'pmtg_ppo_provenance.json').write_text(json.dumps(provenance, indent=2) + '\n')
    print(json.dumps({
        'export': str(onnx_path),
        'bytes': onnx_path.stat().st_size,
        'maxActionError': max_err,
        'fixtures': len(fixtures),
    }, indent=2))


if __name__ == '__main__':
    main()
