"""Pure Python 3 standard-library 3D mass-spring cloth smoke sandbox.

All physical constants in this module are idealized pedagogical teaching
parameters for numerical stability intuition and smoke testing. They are NOT
calibrated measurements of real textiles or substitutes for production
PBD / XPBD / FEM engines (e.g., FleX, PhysX 5, Genesis, Newton).
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import json
import math
from pathlib import Path
from typing import Literal

IntegratorName = Literal["semi_implicit", "explicit"]
SpringKind = Literal["structural", "shear", "bending"]
ExperimentName = Literal["fold", "overstretch", "compare", "all"]

Vec3 = tuple[float, float, float]


def _vec_add(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def _vec_sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _vec_scale(a: Vec3, s: float) -> Vec3:
    return (a[0] * s, a[1] * s, a[2] * s)


def _vec_dot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _vec_norm(a: Vec3) -> float:
    return math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])


def _is_finite_vec(a: Vec3) -> bool:
    return math.isfinite(a[0]) and math.isfinite(a[1]) and math.isfinite(a[2])


def _safe_json_float(value: float) -> float | None:
    """Convert non-finite floats to None for strict RFC 8259 JSON export."""
    return value if math.isfinite(value) else None


def _smoothstep(u: float) -> float:
    c = 0.0 if u <= 0.0 else (1.0 if u >= 1.0 else u)
    return c * c * (3.0 - 2.0 * c)


@dataclass(frozen=True)
class Spring:
    """Single Kelvin-Voigt spring edge between particle indices ``i`` and ``j``."""

    i: int
    j: int
    rest_length: float
    stiffness: float
    damping: float
    kind: SpringKind


@dataclass(frozen=True)
class ClothConfig:
    """Idealized teaching configuration for an ``N x N`` mass-spring cloth."""

    grid_size: int = 6
    spacing_m: float = 0.08
    total_mass_kg: float = 0.18
    gravity_m_s2: float = 9.81
    z_init_m: float = 0.0004
    k_struct: float = 24.0
    k_shear: float = 12.0
    k_bend: float = 4.0
    c_spring: float = 0.18
    c_air: float = 0.015
    k_ground: float = 120.0
    c_ground: float = 1.6
    mu_ground: float = 1.2
    ground_friction_eps: float = 1e-3
    dt_s: float = 0.002
    steps: int = 750
    integrator: IntegratorName = "semi_implicit"
    max_stretch_ratio: float = 1.35
    energy_explosion_ratio: float = 25.0
    energy_floor_j: float = 0.05
    stop_on_instability: bool = True

    def __post_init__(self) -> None:
        if self.grid_size < 4:
            raise ValueError("grid_size must be >= 4 so bending springs exist")
        if self.spacing_m <= 0.0 or self.total_mass_kg <= 0.0:
            raise ValueError("spacing_m and total_mass_kg must be positive")
        if self.dt_s <= 0.0 or self.steps <= 0:
            raise ValueError("dt_s and steps must be positive")

    @property
    def particle_mass_kg(self) -> float:
        return self.total_mass_kg / float(self.grid_size * self.grid_size)

    @property
    def side_length_m(self) -> float:
        return self.spacing_m * float(self.grid_size - 1)


@dataclass(frozen=True)
class InstabilityReport:
    """Snapshot produced by the numerical/physical instability detector."""

    unstable: bool
    reasons: tuple[str, ...]
    nan_or_inf: bool
    stretch_limit_exceeded: bool
    energy_exploded: bool
    max_stretch_ratio: float
    max_stretch_spring_type: str
    energy_ratio: float


@dataclass
class ClothState:
    """Mutable particle positions and velocities in 3D space (``z >= 0`` floor)."""

    positions: list[Vec3]
    velocities: list[Vec3]
    step: int = 0
    time_s: float = 0.0

    def clone(self) -> ClothState:
        return ClothState(
            positions=list(self.positions),
            velocities=list(self.velocities),
            step=self.step,
            time_s=self.time_s,
        )


@dataclass(frozen=True)
class PinSchedule:
    """Optional kinematic gripper trajectory specification."""

    mode: Literal["none", "fold", "overstretch", "rest"] = "none"
    move_steps: int = 450
    settle_steps: int = 300
    lift_height_m: float = 0.14
    fold_target_frac: float = 0.88
    end_height_m: float = 0.025
    overstretch_pull_m: float = 0.34


@dataclass(frozen=True)
class SimulationSummary:
    """Serializable summary of a deterministic cloth sandbox run."""

    experiment: str
    integrator: str
    grid_size: int
    n_particles: int
    n_structural_springs: int
    n_shear_springs: int
    n_bending_springs: int
    n_springs: int
    dt_s: float
    steps_requested: int
    steps_completed: int
    sim_time_s: float
    unstable: bool
    instability_reasons: list[str]
    nan_or_inf: bool
    stretch_limit_exceeded: bool
    energy_exploded: bool
    trigger_step: int | None
    trigger_time_s: float | None
    initial_total_energy_j: float | None
    energy_ref_j: float | None
    peak_total_energy_j: float | None
    final_total_energy_j: float | None
    energy_ratio: float | None
    max_stretch_ratio: float | None
    max_stretch_spring_type: str
    fold_progress: float | None
    fold_angle_deg: float | None
    corner_gap_m: float | None
    min_z_m: float | None
    ground_penetration_max_m: float | None
    max_speed_m_s: float | None
    trace_rows: int = 0
    pedagogical_params_note: str = (
        "Idealized teaching parameters only; not calibrated to real fabrics "
        "and not a substitute for PBD/XPBD/FEM engines."
    )
    _final_positions: list[Vec3] = field(default_factory=list, repr=False, compare=False)

    def to_public_dict(self) -> dict[str, object]:
        data = asdict(self)
        data.pop("_final_positions", None)
        return data


def node_index(row: int, col: int, grid_size: int) -> int:
    return row * grid_size + col


def build_springs(config: ClothConfig) -> list[Spring]:
    """Create structural, shear, and bending springs for an ``N x N`` sheet."""
    n = config.grid_size
    l0 = config.spacing_m
    diag = math.sqrt(2.0) * l0
    two = 2.0 * l0
    springs: list[Spring] = []

    # Structural: horizontal and vertical neighbors
    for r in range(n):
        for c in range(n):
            idx = node_index(r, c, n)
            if c + 1 < n:
                springs.append(
                    Spring(idx, node_index(r, c + 1, n), l0, config.k_struct, config.c_spring, "structural")
                )
            if r + 1 < n:
                springs.append(
                    Spring(idx, node_index(r + 1, c, n), l0, config.k_struct, config.c_spring, "structural")
                )

    # Shear: both diagonals inside each quad
    for r in range(n - 1):
        for c in range(n - 1):
            springs.append(
                Spring(
                    node_index(r, c, n),
                    node_index(r + 1, c + 1, n),
                    diag,
                    config.k_shear,
                    config.c_spring * 0.7,
                    "shear",
                )
            )
            springs.append(
                Spring(
                    node_index(r, c + 1, n),
                    node_index(r + 1, c, n),
                    diag,
                    config.k_shear,
                    config.c_spring * 0.7,
                    "shear",
                )
            )

    # Bending: skip-one horizontal and vertical neighbors
    for r in range(n):
        for c in range(n):
            idx = node_index(r, c, n)
            if c + 2 < n:
                springs.append(
                    Spring(idx, node_index(r, c + 2, n), two, config.k_bend, config.c_spring * 0.5, "bending")
                )
            if r + 2 < n:
                springs.append(
                    Spring(idx, node_index(r + 2, c, n), two, config.k_bend, config.c_spring * 0.5, "bending")
                )

    return springs


def count_springs_by_kind(springs: list[Spring]) -> dict[SpringKind, int]:
    counts: dict[SpringKind, int] = {"structural": 0, "shear": 0, "bending": 0}
    for sp in springs:
        counts[sp.kind] += 1
    return counts


def create_flat_state(config: ClothConfig) -> ClothState:
    """Create an initially flat horizontal sheet lying at ``z = config.z_init_m``."""
    n = config.grid_size
    positions: list[Vec3] = []
    velocities: list[Vec3] = []
    for r in range(n):
        y = r * config.spacing_m
        for c in range(n):
            x = c * config.spacing_m
            positions.append((x, y, config.z_init_m))
            velocities.append((0.0, 0.0, 0.0))
    return ClothState(positions=positions, velocities=velocities, step=0, time_s=0.0)


def compute_stretch_stats(positions: list[Vec3], springs: list[Spring]) -> tuple[float, str, bool]:
    """Return ``(max_stretch_ratio, spring_kind, has_nonfinite)``."""
    max_ratio = 1.0
    worst_kind = "structural"
    for sp in springs:
        pa = positions[sp.i]
        pb = positions[sp.j]
        if not (_is_finite_vec(pa) and _is_finite_vec(pb)):
            return (float("inf"), sp.kind, True)
        dist = _vec_norm(_vec_sub(pb, pa))
        if not math.isfinite(dist):
            return (float("inf"), sp.kind, True)
        ratio = dist / sp.rest_length
        if ratio > max_ratio:
            max_ratio = ratio
            worst_kind = sp.kind
    return (max_ratio, worst_kind, False)


def compute_total_energy(
    state: ClothState, springs: list[Spring], config: ClothConfig
) -> tuple[float, float, float, float]:
    """Compute ``(kinetic, gravitational, elastic_plus_ground, total)`` energy in Joules."""
    m = config.particle_mass_kg
    ke = 0.0
    ge = 0.0
    for p, v in zip(state.positions, state.velocities):
        if not (_is_finite_vec(p) and _is_finite_vec(v)):
            inf = float("inf")
            return (inf, inf, inf, inf)
        ke += 0.5 * m * _vec_dot(v, v)
        ge += m * config.gravity_m_s2 * max(0.0, p[2])

    pe_spring = 0.0
    for sp in springs:
        dist = _vec_norm(_vec_sub(state.positions[sp.j], state.positions[sp.i]))
        ext = dist - sp.rest_length
        pe_spring += 0.5 * sp.stiffness * ext * ext

    pe_ground = 0.0
    for p in state.positions:
        if p[2] < 0.0:
            pen = -p[2]
            pe_ground += 0.5 * config.k_ground * pen * pen

    pe_other = pe_spring + pe_ground
    total = ke + ge + pe_other
    return (ke, ge, pe_other, total)


def detect_instability(
    state: ClothState,
    springs: list[Spring],
    config: ClothConfig,
    energy_ref_j: float,
    total_energy_j: float | None = None,
) -> InstabilityReport:
    """Detect non-finite states, excessive spring stretch, or energy explosion."""
    nan_or_inf = False
    for p, v in zip(state.positions, state.velocities):
        if not (_is_finite_vec(p) and _is_finite_vec(v)):
            nan_or_inf = True
            break

    max_stretch, worst_kind, stretch_nonfinite = compute_stretch_stats(state.positions, springs)
    nan_or_inf = nan_or_inf or stretch_nonfinite

    if total_energy_j is None:
        _, _, _, total_energy_j = compute_total_energy(state, springs, config)
    if not math.isfinite(total_energy_j):
        nan_or_inf = True

    denom = max(energy_ref_j, config.energy_floor_j)
    energy_ratio = float("inf") if not math.isfinite(total_energy_j) else (total_energy_j / denom)

    stretch_exceeded = (not math.isfinite(max_stretch)) or (max_stretch > config.max_stretch_ratio)
    energy_exploded = (not math.isfinite(energy_ratio)) or (energy_ratio > config.energy_explosion_ratio)

    reasons: list[str] = []
    if nan_or_inf:
        reasons.append("nan_or_inf")
    if stretch_exceeded:
        reasons.append("stretch_limit_exceeded")
    if energy_exploded:
        reasons.append("energy_exploded")

    return InstabilityReport(
        unstable=bool(reasons),
        reasons=tuple(reasons),
        nan_or_inf=nan_or_inf,
        stretch_limit_exceeded=stretch_exceeded,
        energy_exploded=energy_exploded,
        max_stretch_ratio=max_stretch,
        max_stretch_spring_type=worst_kind,
        energy_ratio=energy_ratio,
    )


def _pin_targets(
    step: int, config: ClothConfig, schedule: PinSchedule
) -> dict[int, tuple[Vec3, Vec3]]:
    """Return pinned particle index -> ``(position, velocity)`` for the step."""
    n = config.grid_size
    side = config.side_length_m
    z0 = config.z_init_m
    dt = config.dt_s

    if schedule.mode in ("none", "rest"):
        return {}

    if schedule.mode == "fold":
        # Anchor the far corners lightly on the table so folding does not simply drag the sheet.
        pins: dict[int, tuple[Vec3, Vec3]] = {
            node_index(n - 1, 0, n): ((0.0, side, z0), (0.0, 0.0, 0.0)),
            node_index(n - 1, n - 1, n): ((side, side, z0), (0.0, 0.0, 0.0)),
        }
        # Move the two front corners smoothly along a raised arc toward the far edge.
        u = min(1.0, float(step) / float(max(1, schedule.move_steps)))
        u_prev = min(1.0, float(max(0, step - 1)) / float(max(1, schedule.move_steps)))
        s = _smoothstep(u)
        s_prev = _smoothstep(u_prev)
        y_end = schedule.fold_target_frac * side
        y = s * y_end
        y_prev = s_prev * y_end
        # Cycloid-like raised arc: zero height slope at start/end, peak at mid-stroke.
        z = (1.0 - s) * z0 + s * schedule.end_height_m + schedule.lift_height_m * math.sin(math.pi * s)
        z_prev = (
            (1.0 - s_prev) * z0
            + s_prev * schedule.end_height_m
            + schedule.lift_height_m * math.sin(math.pi * s_prev)
        )
        vy = (y - y_prev) / dt if step > 0 else 0.0
        vz = (z - z_prev) / dt if step > 0 else 0.0
        pins[node_index(0, 0, n)] = ((0.0, y, z), (0.0, vy, vz))
        pins[node_index(0, n - 1, n)] = ((side, y, z), (0.0, vy, vz))
        return pins

    if schedule.mode == "overstretch":
        u = min(1.0, float(step) / float(max(1, schedule.move_steps)))
        u_prev = min(1.0, float(max(0, step - 1)) / float(max(1, schedule.move_steps)))
        s = _smoothstep(u)
        s_prev = _smoothstep(u_prev)
        dx = s * schedule.overstretch_pull_m
        dx_prev = s_prev * schedule.overstretch_pull_m
        vx = (dx - dx_prev) / dt if step > 0 else 0.0
        return {
            node_index(n - 1, 0, n): ((0.0, side, z0), (0.0, 0.0, 0.0)),
            node_index(n - 1, n - 1, n): ((side, side, z0), (0.0, 0.0, 0.0)),
            node_index(0, 0, n): ((-dx, 0.0, z0 + 0.02 * s), (-vx, 0.0, 0.0)),
            node_index(0, n - 1, n): ((side + dx, 0.0, z0 + 0.02 * s), (vx, 0.0, 0.0)),
        }

    return {}


def compute_forces(state: ClothState, springs: list[Spring], config: ClothConfig) -> list[Vec3]:
    """Compute net internal spring, gravity, air-drag, and ground forces."""
    n_p = len(state.positions)
    fx = [0.0] * n_p
    fy = [0.0] * n_p
    fz = [0.0] * n_p

    m = config.particle_mass_kg
    mg = m * config.gravity_m_s2
    c_air = config.c_air

    for i in range(n_p):
        vx, vy, vz = state.velocities[i]
        fx[i] -= c_air * vx
        fy[i] -= c_air * vy
        fz[i] -= mg + c_air * vz

    for sp in springs:
        pa = state.positions[sp.i]
        pb = state.positions[sp.j]
        dx = pb[0] - pa[0]
        dy = pb[1] - pa[1]
        dz = pb[2] - pa[2]
        dist = math.sqrt(dx * dx + dy * dy + dz * dz)
        if dist < 1e-12 or not math.isfinite(dist):
            continue
        inv_d = 1.0 / dist
        nx = dx * inv_d
        ny = dy * inv_d
        nz = dz * inv_d
        va = state.velocities[sp.i]
        vb = state.velocities[sp.j]
        dv_proj = (vb[0] - va[0]) * nx + (vb[1] - va[1]) * ny + (vb[2] - va[2]) * nz
        f_mag = sp.stiffness * (dist - sp.rest_length) + sp.damping * dv_proj
        sfx = f_mag * nx
        sfy = f_mag * ny
        sfz = f_mag * nz
        # Force pulls a toward b when dist > rest_length
        fx[sp.i] += sfx
        fy[sp.i] += sfy
        fz[sp.i] += sfz
        fx[sp.j] -= sfx
        fy[sp.j] -= sfy
        fz[sp.j] -= sfz

    # Unilateral ground penalty plane z = 0 with regularized Coulomb friction
    k_g = config.k_ground
    c_g = config.c_ground
    mu_g = config.mu_ground
    eps_v = config.ground_friction_eps
    for i in range(n_p):
        pz = state.positions[i][2]
        if pz < 0.0:
            vx, vy, vz = state.velocities[i]
            fn = max(0.0, k_g * (-pz) - c_g * vz)
            fz[i] += fn
            vh = math.sqrt(vx * vx + vy * vy)
            if vh > 0.0 and fn > 0.0:
                f_fric = mu_g * fn / (vh + eps_v)
                fx[i] -= f_fric * vx
                fy[i] -= f_fric * vy

    return [(fx[i], fy[i], fz[i]) for i in range(n_p)]


def step_cloth(
    state: ClothState,
    springs: list[Spring],
    config: ClothConfig,
    pins: dict[int, tuple[Vec3, Vec3]] | None = None,
) -> ClothState:
    """Advance cloth state by one timestep using explicit or semi-implicit Euler."""
    pin_map = pins or {}
    inv_m = 1.0 / config.particle_mass_kg
    dt = config.dt_s

    forces = compute_forces(state, springs, config)
    new_pos: list[Vec3] = []
    new_vel: list[Vec3] = []

    for i, (p, v, f) in enumerate(zip(state.positions, state.velocities, forces)):
        if i in pin_map:
            tp, tv = pin_map[i]
            new_pos.append(tp)
            new_vel.append(tv)
            continue

        ax = f[0] * inv_m
        ay = f[1] * inv_m
        az = f[2] * inv_m

        if config.integrator == "explicit":
            # Forward Euler: position uses old velocity v_n
            px = p[0] + dt * v[0]
            py = p[1] + dt * v[1]
            pz = p[2] + dt * v[2]
            vx = v[0] + dt * ax
            vy = v[1] + dt * ay
            vz = v[2] + dt * az
        elif config.integrator == "semi_implicit":
            # Symplectic (semi-implicit) Euler: position uses updated velocity v_{n+1}
            vx = v[0] + dt * ax
            vy = v[1] + dt * ay
            vz = v[2] + dt * az
            px = p[0] + dt * vx
            py = p[1] + dt * vy
            pz = p[2] + dt * vz
        else:
            raise ValueError(f"Unsupported integrator: {config.integrator}")

        new_pos.append((px, py, pz))
        new_vel.append((vx, vy, vz))

    return ClothState(
        positions=new_pos,
        velocities=new_vel,
        step=state.step + 1,
        time_s=(state.step + 1) * dt,
    )


def _compute_fold_geometry(positions: list[Vec3], config: ClothConfig) -> tuple[float, float, float]:
    """Return ``(fold_progress, fold_angle_deg, corner_gap_m)``."""
    n = config.grid_size
    side = config.side_length_m
    fl = positions[node_index(0, 0, n)]
    fr = positions[node_index(0, n - 1, n)]
    bl = positions[node_index(n - 1, 0, n)]
    br = positions[node_index(n - 1, n - 1, n)]

    if not (_is_finite_vec(fl) and _is_finite_vec(fr) and _is_finite_vec(bl) and _is_finite_vec(br)):
        return (float("nan"), float("nan"), float("nan"))

    front_y = 0.5 * (fl[1] + fr[1])
    progress = front_y / side

    # Mid-row acts as fold hinge. Measure angle between front->hinge and back->hinge chords.
    mid_r = n // 2
    mid_y = sum(positions[node_index(mid_r, c, n)][1] for c in range(n)) / float(n)
    mid_z = sum(positions[node_index(mid_r, c, n)][2] for c in range(n)) / float(n)
    front_z = 0.5 * (fl[2] + fr[2])
    back_y = 0.5 * (bl[1] + br[1])
    back_z = 0.5 * (bl[2] + br[2])

    u = (front_y - mid_y, front_z - mid_z)
    v = (back_y - mid_y, back_z - mid_z)
    un = math.hypot(u[0], u[1])
    vn = math.hypot(v[0], v[1])
    if un < 1e-12 or vn < 1e-12:
        angle_deg = 0.0
    else:
        cos_theta = max(-1.0, min(1.0, (u[0] * v[0] + u[1] * v[1]) / (un * vn)))
        # Flat sheet has u, v opposite (cos = -1) -> fold angle 0 deg; folded flat on top has cos = +1 -> 180 deg.
        angle_deg = math.degrees(math.acos(-cos_theta))

    gap_l = _vec_norm(_vec_sub(fl, bl))
    gap_r = _vec_norm(_vec_sub(fr, br))
    corner_gap = 0.5 * (gap_l + gap_r)
    return (progress, angle_deg, corner_gap)


def run_simulation(
    name: str,
    config: ClothConfig,
    schedule: PinSchedule,
    *,
    trace_path: str | Path | None = None,
    initial_perturbation_z: float = 0.0,
) -> SimulationSummary:
    """Run one deterministic mass-spring cloth episode and return summary metrics."""
    springs = build_springs(config)
    counts = count_springs_by_kind(springs)
    state = create_flat_state(config)

    if initial_perturbation_z != 0.0:
        # Apply deterministic small vertical ripple to excite high-frequency bending/stretch modes.
        n = config.grid_size
        pos = list(state.positions)
        for r in range(n):
            for c in range(n):
                idx = node_index(r, c, n)
                sign = 1.0 if ((r + c) % 2 == 0) else -1.0
                p = pos[idx]
                pos[idx] = (p[0], p[1], max(0.0, p[2] + initial_perturbation_z * sign))
        state = ClothState(positions=pos, velocities=list(state.velocities), step=0, time_s=0.0)

    _, _, _, init_energy = compute_total_energy(state, springs, config)
    energy_ref = max(init_energy, config.energy_floor_j)
    peak_energy = init_energy
    worst_stretch = 1.0
    worst_kind = "structural"
    min_z = min(p[2] for p in state.positions)
    max_speed = 0.0

    unstable = False
    reasons: set[str] = set()
    nan_or_inf = False
    stretch_exceeded = False
    energy_exploded = False
    trigger_step: int | None = None
    trigger_time_s: float | None = None
    final_energy = init_energy

    trace_rows = 0
    trace_file = None
    if trace_path is not None:
        out = Path(trace_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        trace_file = out.open("w", encoding="utf-8")

    try:
        for s in range(config.steps):
            pins = _pin_targets(s, config, schedule)
            state = step_cloth(state, springs, config, pins=pins)

            _, _, _, e_tot = compute_total_energy(state, springs, config)
            report = detect_instability(state, springs, config, energy_ref, total_energy_j=e_tot)
            final_energy = e_tot

            if math.isfinite(e_tot) and math.isfinite(peak_energy):
                peak_energy = max(peak_energy, e_tot)
            else:
                peak_energy = float("inf")

            if math.isfinite(report.max_stretch_ratio):
                if report.max_stretch_ratio >= worst_stretch:
                    worst_stretch = report.max_stretch_ratio
                    worst_kind = report.max_stretch_spring_type
            else:
                worst_stretch = float("inf")
                worst_kind = report.max_stretch_spring_type

            for p, v in zip(state.positions, state.velocities):
                if _is_finite_vec(p) and math.isfinite(min_z):
                    min_z = min(min_z, p[2])
                else:
                    min_z = float("-inf")
                if _is_finite_vec(v) and math.isfinite(max_speed):
                    max_speed = max(max_speed, _vec_norm(v))
                else:
                    max_speed = float("inf")

            if report.unstable:
                if not unstable:
                    trigger_step = state.step
                    trigger_time_s = state.time_s
                unstable = True
                reasons.update(report.reasons)
                nan_or_inf = nan_or_inf or report.nan_or_inf
                stretch_exceeded = stretch_exceeded or report.stretch_limit_exceeded
                energy_exploded = energy_exploded or report.energy_exploded

            if trace_file is not None:
                prog, ang, gap = _compute_fold_geometry(state.positions, config)
                row = {
                    "step": state.step,
                    "time_s": round(state.time_s, 6),
                    "total_energy_j": _safe_json_float(e_tot),
                    "max_stretch_ratio": _safe_json_float(report.max_stretch_ratio),
                    "fold_progress": _safe_json_float(prog),
                    "fold_angle_deg": _safe_json_float(ang),
                    "corner_gap_m": _safe_json_float(gap),
                    "unstable": report.unstable,
                    "reasons": list(report.reasons),
                }
                trace_file.write(json.dumps(row, allow_nan=False) + "\n")
                trace_rows += 1

            if report.unstable and config.stop_on_instability:
                break
    finally:
        if trace_file is not None:
            trace_file.close()

    fold_prog, fold_ang, corner_gap = _compute_fold_geometry(state.positions, config)
    final_energy_ratio = (
        float("inf")
        if (not math.isfinite(peak_energy) or peak_energy == float("inf"))
        else (peak_energy / energy_ref)
    )
    pen_max = float("inf") if not math.isfinite(min_z) else max(0.0, -min_z)

    return SimulationSummary(
        experiment=name,
        integrator=config.integrator,
        grid_size=config.grid_size,
        n_particles=config.grid_size * config.grid_size,
        n_structural_springs=counts["structural"],
        n_shear_springs=counts["shear"],
        n_bending_springs=counts["bending"],
        n_springs=len(springs),
        dt_s=config.dt_s,
        steps_requested=config.steps,
        steps_completed=state.step,
        sim_time_s=round(state.time_s, 6),
        unstable=unstable,
        instability_reasons=sorted(reasons),
        nan_or_inf=nan_or_inf,
        stretch_limit_exceeded=stretch_exceeded,
        energy_exploded=energy_exploded,
        trigger_step=trigger_step,
        trigger_time_s=round(trigger_time_s, 6) if trigger_time_s is not None else None,
        initial_total_energy_j=_safe_json_float(init_energy),
        energy_ref_j=_safe_json_float(energy_ref),
        peak_total_energy_j=_safe_json_float(peak_energy),
        final_total_energy_j=_safe_json_float(final_energy),
        energy_ratio=_safe_json_float(final_energy_ratio),
        max_stretch_ratio=_safe_json_float(worst_stretch),
        max_stretch_spring_type=worst_kind,
        fold_progress=_safe_json_float(fold_prog),
        fold_angle_deg=_safe_json_float(fold_ang),
        corner_gap_m=_safe_json_float(corner_gap),
        min_z_m=_safe_json_float(min_z),
        ground_penetration_max_m=_safe_json_float(pen_max),
        max_speed_m_s=_safe_json_float(max_speed),
        trace_rows=trace_rows,
        _final_positions=list(state.positions),
    )


def default_fold_setup(
    *,
    grid_size: int = 6,
    dt_s: float = 0.002,
    steps: int = 750,
    integrator: IntegratorName = "semi_implicit",
    k_struct: float = 24.0,
) -> tuple[ClothConfig, PinSchedule]:
    config = ClothConfig(
        grid_size=grid_size,
        dt_s=dt_s,
        steps=steps,
        integrator=integrator,
        k_struct=k_struct,
    )
    schedule = PinSchedule(
        mode="fold",
        move_steps=int(0.6 * steps),
        settle_steps=steps - int(0.6 * steps),
        lift_height_m=0.14,
        fold_target_frac=0.88,
        end_height_m=0.025,
    )
    return (config, schedule)


def default_overstretch_setup(
    *,
    grid_size: int = 6,
    dt_s: float = 0.002,
    steps: int = 400,
    integrator: IntegratorName = "semi_implicit",
) -> tuple[ClothConfig, PinSchedule]:
    config = ClothConfig(
        grid_size=grid_size,
        dt_s=dt_s,
        steps=steps,
        integrator=integrator,
        k_struct=24.0,
        max_stretch_ratio=1.35,
    )
    schedule = PinSchedule(
        mode="overstretch",
        move_steps=250,
        settle_steps=150,
        overstretch_pull_m=0.34,
    )
    return (config, schedule)


def default_compare_configs(
    *,
    grid_size: int = 6,
    dt_s: float = 0.004,
    steps: int = 250,
    k_struct: float = 22.0,
) -> tuple[ClothConfig, ClothConfig, PinSchedule, float]:
    """Compare explicit vs semi-implicit Euler under identical stiff low-damping settings."""
    common = dict(
        grid_size=grid_size,
        dt_s=dt_s,
        steps=steps,
        k_struct=k_struct,
        k_shear=10.0,
        k_bend=3.0,
        c_spring=0.005,
        c_air=0.0,
        max_stretch_ratio=1.35,
        energy_explosion_ratio=10.0,
        energy_floor_j=0.02,
    )
    cfg_semi = ClothConfig(integrator="semi_implicit", **common)
    cfg_exp = ClothConfig(integrator="explicit", **common)
    schedule = PinSchedule(mode="rest")
    return (cfg_semi, cfg_exp, schedule, 0.006)
