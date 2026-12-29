"""Unit and smoke tests for the self-contained CPU CMA-ES & servo perturbation lab."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

LAB_DIR = Path(__file__).resolve().parents[1]
if str(LAB_DIR) not in sys.path:
    sys.path.insert(0, str(LAB_DIR))

from cmaes import CMAES
from gait_cpg import PARAM_DIM, CS123HandcraftedTrot, FourierGaitCPG, initial_trot_seed
from servo_model import (
    BATTERY_PRESETS,
    DEFAULT_POSE,
    FaultConfig,
    PupperServoSim,
    apply_torque_speed_droop,
)


def test_cmaes_minimizes_sphere() -> None:
    target = np.array([0.4, -0.3, 0.2, -0.1, 0.5])
    es = CMAES(np.zeros(5), sigma=0.4, popsize=16, seed=42)
    for _ in range(45):
        xs = es.ask()
        fits = -np.sum((xs - target[None, :]) ** 2, axis=1)
        es.tell(xs, fits)
    assert np.linalg.norm(es.best_x - target) < 0.05


def test_torque_speed_droop_envelope() -> None:
    tau_cmd = np.array([2.5, 2.5, -2.5, 2.5])
    qvel = np.array([0.0, 3.5, 3.5, 8.0])  # stationary, half-speed motoring, braking, overspeed
    out = apply_torque_speed_droop(tau_cmd, qvel, tau_max=3.0, omega_max=7.0, enable_droop=True)
    assert np.isclose(out[0], 2.5)
    assert np.isclose(out[1], 1.5)   # 50% of stall torque at 50% no-load speed
    assert np.isclose(out[2], -2.5)  # braking quadrant retains full stall torque
    assert np.isclose(out[3], 0.0)   # overspeed motoring delivers zero torque


def test_fourier_cpg_mirror_and_bounds() -> None:
    x = initial_trot_seed(1.8)
    assert x.shape == (PARAM_DIM,)
    cpg = FourierGaitCPG(x)
    # At t=0 ramp is 0 -> exact standing pose
    assert np.allclose(cpg(0.0), DEFAULT_POSE)
    q = cpg(0.5)
    assert q.shape == (12,)
    assert np.isfinite(q).all()


def test_servo_sim_determinism_and_brownout() -> None:
    sim = PupperServoSim()
    stand = lambda t, qpos, qvel: DEFAULT_POSE
    r1 = sim.rollout(stand, seconds=1.5, fault=FaultConfig.ideal(), seed=7)
    r2 = sim.rollout(stand, seconds=1.5, fault=FaultConfig.ideal(), seed=7)
    assert not r1["fell"]
    assert np.isclose(r1["distance_x"], r2["distance_x"])
    assert np.isclose(r1["max_rms_load"], r2["max_rms_load"])
    assert r1["max_rms_load"] < 0.25

    # Extremely low BEC current limit must trigger brownout
    tiny_bec = BATTERY_PRESETS["undersized_bec"].__class__(
        name="tiny_0.5a", v_oc=7.4, v_nom=7.4, r_int=0.1, i_limit=0.5, v_brownout=4.8, brownout_hold_s=0.25
    )
    rb = sim.rollout(stand, seconds=1.0, fault=FaultConfig(enable_droop=True, battery=tiny_bec), seed=7)
    assert rb["brownout_count"] > 0


def test_cs123_trot_baseline_runs() -> None:
    sim = PupperServoSim()
    trot = CS123HandcraftedTrot()
    r = sim.rollout(trot, seconds=1.5, fault=FaultConfig.ideal(), seed=0)
    assert np.isfinite(r["distance_x"])
    assert np.isfinite(r["max_rms_load"])
