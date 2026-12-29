"""MCP tool contracts, JSON-RPC 2.0 envelopes, and non-privileged observations.

This module implements the contract layer described in Chapter 2 of the RUA
foundations track (``docs/foundations/agentic-robotics/2.rua-runtime-and-safety.md``)
using only the Python standard library.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Literal

JSONRPC_VERSION = "2.0"

# Default runtime thresholds aligned with Chapter 2 / Quaddle Harness baselines.
MAX_FRAME_AGE_S = 0.25
MAX_LOC_RESIDUAL_M = 0.045
STATION_TOLERANCE_M = 0.085
PLACE_TOLERANCE_M = 0.055

SideEffectClass = Literal["read_only", "reversible_motion", "irreversible_contact"]
ReceiptStatus = Literal[
    "OK",
    "REJECTED_PRECONDITION",
    "STALE_PLAN",
    "TIMED_OUT",
    "POSTCOND_FAILED",
    "UNKNOWN_STATE",
]
VerifierVerdict = Literal["CONTINUE", "RETRY", "RECOVER", "ABORT"]

VALID_SIDE_EFFECT_CLASSES: frozenset[str] = frozenset(
    {"read_only", "reversible_motion", "irreversible_contact"}
)
VALID_RECEIPT_STATUSES: frozenset[str] = frozenset(
    {
        "OK",
        "REJECTED_PRECONDITION",
        "STALE_PLAN",
        "TIMED_OUT",
        "POSTCOND_FAILED",
        "UNKNOWN_STATE",
    }
)

# Standard JSON-RPC 2.0 error codes.
PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
INTERNAL_ERROR = -32603

Vec3 = tuple[float, float, float]


def is_finite_number(value: Any) -> bool:
    """Return True if ``value`` is a finite int/float (excluding bool)."""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value))


def parse_vec3(value: Any, name: str = "vec3") -> Vec3:
    """Validate and convert a 3-element numeric sequence into ``Vec3``."""
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        raise ValueError(f"{name} must be a 3-element sequence of finite numbers")
    coords: list[float] = []
    for idx, item in enumerate(value):
        if not is_finite_number(item):
            raise ValueError(f"{name}[{idx}] must be a finite number, got {item!r}")
        coords.append(float(item))
    return (coords[0], coords[1], coords[2])


def vec3_dist(a: Vec3, b: Vec3) -> float:
    """Euclidean distance between two 3D vectors."""
    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)


def vec3_norm(v: Vec3) -> float:
    """Euclidean norm of a 3D vector."""
    return math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2)


def vec3_add(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def vec3_sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def vec3_scale(v: Vec3, scale: float) -> Vec3:
    return (v[0] * scale, v[1] * scale, v[2] * scale)


def safe_frame_age(now: float | None, t_stamp: float | None) -> float | None:
    """Compute observation frame age ``now - t_stamp`` safely handling ``None`` and NaN/Inf.

    Never overwrites ``t_stamp`` with receipt time. Returns ``None`` when either
    timestamp is missing or non-finite so callers fail closed.
    """
    if not is_finite_number(now) or not is_finite_number(t_stamp):
        return None
    return float(now) - float(t_stamp)


@dataclass(frozen=True)
class Preconditions:
    """Deterministic admission gates checked before touching the arm."""

    max_frame_age_s: float = MAX_FRAME_AGE_S
    max_localization_residual_m: float = MAX_LOC_RESIDUAL_M
    require_estop_clear: bool = True
    require_no_unknown_state: bool = True
    require_holding: bool | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "max_frame_age_s": self.max_frame_age_s,
            "max_localization_residual_m": self.max_localization_residual_m,
            "require_estop_clear": self.require_estop_clear,
            "require_no_unknown_state": self.require_no_unknown_state,
            "require_holding": self.require_holding,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> Preconditions:
        if not data:
            return cls()
        age = data.get("max_frame_age_s", MAX_FRAME_AGE_S)
        loc = data.get("max_localization_residual_m", MAX_LOC_RESIDUAL_M)
        if not is_finite_number(age) or float(age) <= 0.0:
            raise ValueError("preconditions.max_frame_age_s must be > 0")
        if not is_finite_number(loc) or float(loc) <= 0.0:
            raise ValueError("preconditions.max_localization_residual_m must be > 0")
        req_hold = data.get("require_holding", None)
        if req_hold is not None and not isinstance(req_hold, bool):
            raise ValueError("preconditions.require_holding must be bool or None")
        return cls(
            max_frame_age_s=float(age),
            max_localization_residual_m=float(loc),
            require_estop_clear=bool(data.get("require_estop_clear", True)),
            require_no_unknown_state=bool(data.get("require_no_unknown_state", True)),
            require_holding=req_hold,
        )


@dataclass(frozen=True)
class Postconditions:
    """Independent post-action predicates checked from fresh observations."""

    require_fresh_frame: bool = True
    max_frame_age_s: float = MAX_FRAME_AGE_S
    require_stationary_mps_lte: float = 0.03
    target_pos: Vec3 | None = None
    position_tolerance_m: float = PLACE_TOLERANCE_M
    require_gripper_closed: bool | None = None
    require_obj_near_ee: bool = False
    require_obj_at_target: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "require_fresh_frame": self.require_fresh_frame,
            "max_frame_age_s": self.max_frame_age_s,
            "require_stationary_mps_lte": self.require_stationary_mps_lte,
            "target_pos": list(self.target_pos) if self.target_pos is not None else None,
            "position_tolerance_m": self.position_tolerance_m,
            "require_gripper_closed": self.require_gripper_closed,
            "require_obj_near_ee": self.require_obj_near_ee,
            "require_obj_at_target": self.require_obj_at_target,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> Postconditions:
        if not data:
            return cls()
        age = data.get("max_frame_age_s", MAX_FRAME_AGE_S)
        stat = data.get("require_stationary_mps_lte", 0.03)
        tol = data.get("position_tolerance_m", PLACE_TOLERANCE_M)
        if not is_finite_number(age) or float(age) <= 0.0:
            raise ValueError("postconditions.max_frame_age_s must be > 0")
        if not is_finite_number(stat) or float(stat) < 0.0:
            raise ValueError("postconditions.require_stationary_mps_lte must be >= 0")
        if not is_finite_number(tol) or float(tol) <= 0.0:
            raise ValueError("postconditions.position_tolerance_m must be > 0")
        tgt_raw = data.get("target_pos", None)
        tgt = parse_vec3(tgt_raw, "postconditions.target_pos") if tgt_raw is not None else None
        req_closed = data.get("require_gripper_closed", None)
        if req_closed is not None and not isinstance(req_closed, bool):
            raise ValueError("postconditions.require_gripper_closed must be bool or None")
        return cls(
            require_fresh_frame=bool(data.get("require_fresh_frame", True)),
            max_frame_age_s=float(age),
            require_stationary_mps_lte=float(stat),
            target_pos=tgt,
            position_tolerance_m=float(tol),
            require_gripper_closed=req_closed,
            require_obj_near_ee=bool(data.get("require_obj_near_ee", False)),
            require_obj_at_target=bool(data.get("require_obj_at_target", False)),
        )


@dataclass(frozen=True)
class ObservationSummary:
    """Non-privileged sensor summary exposed to MCP clients and TemporalVerifier.

    Intentionally excludes privileged simulator ground truth (true object pose,
    slip flags, or oracle success booleans). Preserves raw ``t_stamp`` (allowing
    ``None`` to exercise fail-closed handling).
    """

    t_now: float
    t_stamp: float | None
    seq: int
    state_version: int
    source: str
    ee_pos_est: Vec3
    ee_vel_est: Vec3
    obj_pos_est: Vec3 | None
    gripper_closed: bool
    gripper_width_m: float
    contact_force_n: float
    loc_residual_m: float
    estop_latched: bool
    unknown_state: bool
    frame_id: str

    def frame_age(self, now: float | None = None) -> float | None:
        ref = self.t_now if now is None else now
        return safe_frame_age(ref, self.t_stamp)

    def speed_mps(self) -> float:
        return vec3_norm(self.ee_vel_est)

    def to_dict(self) -> dict[str, Any]:
        return {
            "t_now": round(self.t_now, 6),
            "t_stamp": round(self.t_stamp, 6) if is_finite_number(self.t_stamp) else None,
            "frame_age_s": round(age, 6) if (age := self.frame_age()) is not None else None,
            "seq": self.seq,
            "state_version": self.state_version,
            "source": self.source,
            "ee_pos_est": [round(x, 6) for x in self.ee_pos_est],
            "ee_vel_est": [round(x, 6) for x in self.ee_vel_est],
            "obj_pos_est": [round(x, 6) for x in self.obj_pos_est] if self.obj_pos_est is not None else None,
            "gripper_closed": self.gripper_closed,
            "gripper_width_m": round(self.gripper_width_m, 6),
            "contact_force_n": round(self.contact_force_n, 4),
            "loc_residual_m": round(self.loc_residual_m, 6),
            "estop_latched": self.estop_latched,
            "unknown_state": self.unknown_state,
            "frame_id": self.frame_id,
        }


@dataclass(frozen=True)
class SkillRequest:
    """Validated MCP skill invocation envelope."""

    tool: str
    args: dict[str, Any] = field(default_factory=dict)
    side_effect_class: SideEffectClass = "read_only"
    idempotency_key: str = ""
    expected_state_version: int = 0
    timeout_s: float = 5.0
    preconditions: Preconditions = field(default_factory=Preconditions)
    postconditions: Postconditions = field(default_factory=Postconditions)

    def __post_init__(self) -> None:
        if not isinstance(self.tool, str) or not self.tool.strip():
            raise ValueError("tool must be a non-empty string")
        if self.side_effect_class not in VALID_SIDE_EFFECT_CLASSES:
            raise ValueError(f"invalid side_effect_class: {self.side_effect_class!r}")
        if not isinstance(self.idempotency_key, str) or not self.idempotency_key.strip():
            raise ValueError("idempotency_key must be a non-empty string")
        if not isinstance(self.expected_state_version, int) or isinstance(self.expected_state_version, bool):
            raise ValueError("expected_state_version must be an integer")
        if self.expected_state_version < 0:
            raise ValueError("expected_state_version must be >= 0")
        if not is_finite_number(self.timeout_s) or float(self.timeout_s) <= 0.0:
            raise ValueError("timeout_s must be a finite positive number")
        if not isinstance(self.args, dict):
            raise ValueError("args must be a JSON object/dict")

    def to_dict(self) -> dict[str, Any]:
        return {
            "tool": self.tool,
            "side_effect_class": self.side_effect_class,
            "idempotency_key": self.idempotency_key,
            "expected_state_version": self.expected_state_version,
            "timeout_s": self.timeout_s,
            "args": self.args,
            "preconditions": self.preconditions.to_dict(),
            "postconditions": self.postconditions.to_dict(),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> SkillRequest:
        if not isinstance(data, dict):
            raise ValueError("SkillRequest payload must be a JSON object")
        tool = data.get("tool")
        if not isinstance(tool, str) or not tool.strip():
            raise ValueError("SkillRequest.tool must be a non-empty string")
        spec = TOOL_SPECS.get(tool)
        default_sec: SideEffectClass = spec.side_effect_class if spec is not None else "read_only"
        sec = data.get("side_effect_class", default_sec)
        if sec not in VALID_SIDE_EFFECT_CLASSES:
            raise ValueError(f"SkillRequest.side_effect_class invalid: {sec!r}")
        key = data.get("idempotency_key")
        if not isinstance(key, str) or not key.strip():
            raise ValueError("SkillRequest.idempotency_key must be a non-empty string")
        ver = data.get("expected_state_version", 0)
        timeout = data.get("timeout_s", 5.0)
        args = data.get("args", {})
        if not isinstance(args, dict):
            raise ValueError("SkillRequest.args must be a JSON object")
        pre = Preconditions.from_dict(data.get("preconditions"))
        post = Postconditions.from_dict(data.get("postconditions"))
        return cls(
            tool=tool,
            args=dict(args),
            side_effect_class=sec,
            idempotency_key=key,
            expected_state_version=ver,
            timeout_s=float(timeout),
            preconditions=pre,
            postconditions=post,
        )


@dataclass(frozen=True)
class SkillReceipt:
    """Structured, auditable receipt returned by the single-writer MCP server."""

    idempotency_key: str
    tool: str
    status: ReceiptStatus
    state_version_before: int
    state_version_after: int
    t_decision: float
    t_stamp: float | None
    reason: str
    side_effect_class: SideEffectClass = "read_only"
    replayed: bool = False
    evidence: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.status not in VALID_RECEIPT_STATUSES:
            raise ValueError(f"invalid receipt status: {self.status!r}")

    def to_dict(self) -> dict[str, Any]:
        return {
            "idempotency_key": self.idempotency_key,
            "tool": self.tool,
            "status": self.status,
            "state_version_before": self.state_version_before,
            "state_version_after": self.state_version_after,
            "t_decision": round(self.t_decision, 6),
            "t_stamp": round(self.t_stamp, 6) if is_finite_number(self.t_stamp) else None,
            "reason": self.reason,
            "side_effect_class": self.side_effect_class,
            "replayed": self.replayed,
            "evidence": self.evidence,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> SkillReceipt:
        return cls(
            idempotency_key=str(data["idempotency_key"]),
            tool=str(data.get("tool", "")),
            status=data["status"],
            state_version_before=int(data["state_version_before"]),
            state_version_after=int(data["state_version_after"]),
            t_decision=float(data["t_decision"]),
            t_stamp=float(data["t_stamp"]) if is_finite_number(data.get("t_stamp")) else None,
            reason=str(data["reason"]),
            side_effect_class=data.get("side_effect_class", "read_only"),
            replayed=bool(data.get("replayed", False)),
            evidence=dict(data.get("evidence") or {}),
        )


@dataclass(frozen=True)
class ToolSpec:
    """MCP tool declaration with JSON Schema input contract and safety metadata."""

    name: str
    description: str
    side_effect_class: SideEffectClass
    input_schema: dict[str, Any]
    safety_bypass: bool = False

    def to_mcp_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "description": self.description,
            "inputSchema": self.input_schema,
            "annotations": {
                "sideEffectClass": self.side_effect_class,
                "safetyBypass": self.safety_bypass,
            },
        }


_COMMON_CONTRACT_PROPS: dict[str, Any] = {
    "idempotency_key": {"type": "string", "minLength": 1},
    "expected_state_version": {"type": "integer", "minimum": 0},
    "timeout_s": {"type": "number", "exclusiveMinimum": 0},
    "preconditions": {"type": "object"},
    "postconditions": {"type": "object"},
}


TOOL_SPECS: dict[str, ToolSpec] = {
    "get_observation": ToolSpec(
        name="get_observation",
        description="Read non-privileged ObservationSummary with raw sensor t_stamp and frame_id.",
        side_effect_class="read_only",
        input_schema={
            "type": "object",
            "properties": {**_COMMON_CONTRACT_PROPS},
            "required": ["idempotency_key"],
            "additionalProperties": False,
        },
    ),
    "move_to": ToolSpec(
        name="move_to",
        description="Move end-effector smoothly within workspace envelope under braking velocity bounds.",
        side_effect_class="reversible_motion",
        input_schema={
            "type": "object",
            "properties": {
                "target": {
                    "type": "array",
                    "items": {"type": "number"},
                    "minItems": 3,
                    "maxItems": 3,
                },
                "max_speed_mps": {"type": "number", "exclusiveMinimum": 0},
                "relative": {"type": "boolean"},
                **_COMMON_CONTRACT_PROPS,
            },
            "required": ["target", "idempotency_key", "expected_state_version"],
            "additionalProperties": False,
        },
    ),
    "grasp": ToolSpec(
        name="grasp",
        description="Close gripper and lift slightly (irreversible contact; timeout transitions to UNKNOWN_STATE).",
        side_effect_class="irreversible_contact",
        input_schema={
            "type": "object",
            "properties": {
                "close_force_n": {"type": "number", "exclusiveMinimum": 0},
                "lift_dz_m": {"type": "number", "minimum": 0},
                **_COMMON_CONTRACT_PROPS,
            },
            "required": ["idempotency_key", "expected_state_version"],
            "additionalProperties": False,
        },
    ),
    "place": ToolSpec(
        name="place",
        description="Release held object at current target zone (irreversible contact; timeout -> UNKNOWN_STATE).",
        side_effect_class="irreversible_contact",
        input_schema={
            "type": "object",
            "properties": {
                "target": {
                    "type": "array",
                    "items": {"type": "number"},
                    "minItems": 3,
                    "maxItems": 3,
                },
                **_COMMON_CONTRACT_PROPS,
            },
            "required": ["idempotency_key", "expected_state_version"],
            "additionalProperties": False,
        },
    ),
    "recover_relocalize": ToolSpec(
        name="recover_relocalize",
        description="Hold stationary and execute bounded relocalization / sensor buffer flush.",
        side_effect_class="reversible_motion",
        input_schema={
            "type": "object",
            "properties": {
                "ticks": {"type": "integer", "minimum": 1, "maximum": 40},
                **_COMMON_CONTRACT_PROPS,
            },
            "required": ["idempotency_key", "expected_state_version"],
            "additionalProperties": False,
        },
    ),
    "resolve_unknown_state": ToolSpec(
        name="resolve_unknown_state",
        description="Read-only re-observation to clear UNKNOWN_STATE after an irreversible_contact timeout.",
        side_effect_class="read_only",
        input_schema={
            "type": "object",
            "properties": {**_COMMON_CONTRACT_PROPS},
            "required": ["idempotency_key"],
            "additionalProperties": False,
        },
    ),
    "retract_safe": ToolSpec(
        name="retract_safe",
        description="Retract end-effector vertically to safe hover clearance height.",
        side_effect_class="reversible_motion",
        input_schema={
            "type": "object",
            "properties": {
                "safe_z_m": {"type": "number", "minimum": 0.15, "maximum": 0.42},
                **_COMMON_CONTRACT_PROPS,
            },
            "required": ["idempotency_key", "expected_state_version"],
            "additionalProperties": False,
        },
    ),
    "safe_stop": ToolSpec(
        name="safe_stop",
        description="Immediate zero-velocity safe halt; unconditionally bypasses throttling and dedupe.",
        side_effect_class="reversible_motion",
        safety_bypass=True,
        input_schema={
            "type": "object",
            "properties": {
                "reason": {"type": "string"},
                **_COMMON_CONTRACT_PROPS,
            },
            "required": ["idempotency_key"],
            "additionalProperties": False,
        },
    ),
    "estop": ToolSpec(
        name="estop",
        description="Latched emergency stop; unconditionally bypasses throttling and dedupe and blocks motion until explicit operator reset.",
        side_effect_class="reversible_motion",
        safety_bypass=True,
        input_schema={
            "type": "object",
            "properties": {
                "reason": {"type": "string"},
                **_COMMON_CONTRACT_PROPS,
            },
            "required": ["idempotency_key"],
            "additionalProperties": False,
        },
    ),
    "reset_estop": ToolSpec(
        name="reset_estop",
        description="Clear latched emergency stop after explicit operator acknowledgement; bypasses throttling and version lock while preserving idempotency dedupe.",
        side_effect_class="reversible_motion",
        safety_bypass=True,
        input_schema={
            "type": "object",
            "properties": {
                "operator_ack": {"type": "boolean"},
                **_COMMON_CONTRACT_PROPS,
            },
            "required": ["operator_ack", "idempotency_key"],
            "additionalProperties": False,
        },
    ),
}


def make_jsonrpc_request(
    req_id: int | str | None, method: str, params: dict[str, Any] | None = None
) -> dict[str, Any]:
    msg: dict[str, Any] = {"jsonrpc": JSONRPC_VERSION, "method": method}
    if req_id is not None:
        msg["id"] = req_id
    if params is not None:
        msg["params"] = params
    return msg


def make_jsonrpc_result(req_id: int | str | None, result: Any) -> dict[str, Any]:
    return {"jsonrpc": JSONRPC_VERSION, "id": req_id, "result": result}


def make_jsonrpc_error(
    req_id: int | str | None, code: int, message: str, data: Any = None
) -> dict[str, Any]:
    err: dict[str, Any] = {"code": code, "message": message}
    if data is not None:
        err["data"] = data
    return {"jsonrpc": JSONRPC_VERSION, "id": req_id, "error": err}
