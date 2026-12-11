"""Petoi Quaddle Q34B/Q37/BM769 gamepad state machine, macro recorder, and token mapper.

Faithfully implements the controller interaction semantics documented at:
https://guide.petoi.com/product/quaddle-under-construction/control-and-program/controller

Pure logic with zero physics or UI dependencies so it can be unit-tested,
driven from keyboard/gamepad hardware, or fed into the MuJoCo simulator.
"""
from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Dict, List, Optional, Tuple


EYE_COLORS: Tuple[str, ...] = ("vcb", "vco", "vcp", "vcg", "vcr", "vcy", "vcv")
EYE_COLOR_NAMES: Dict[str, str] = {
    "vcb": "blue",
    "vco": "orange",
    "vcp": "pink",
    "vcg": "green",
    "vcr": "red",
    "vcy": "yellow",
    "vcv": "purple",
}
EYE_MOODS: Tuple[str, ...] = ("veP", "veH", "veS", "ves")
EYE_MOOD_NAMES: Dict[str, str] = {
    "veP": "squint",
    "veH": "happy",
    "veS": "sad",
    "ves": "normal",
}

# Phase-1 commands implemented and physically validated in MuJoCo.
PHASE1_MOTION_TOKENS = frozenset({
    "kup",
    "calib",
    "krest",
    "khi",
    "kpd",
    "body_pose",
    "kwkF",
    "kbkF",
    "kwkL",
    "kwkR",
    "kbkL",
    "kbkR",
    "kvtL",
    "kvtR",
    "kcrF",
    "kcrL",
    "kcrR",
    "ktrF",
    "ktrL",
    "ktrR",
    "ksideL",
    "ksideR",
})

# Phase-2 commands now also implemented and validated in MuJoCo (reference/skills_phase2.json).
PHASE2_MOTION_TOKENS = frozenset({
    "khds",
    "krc",
    "kqStep",
    "kqStepHalf",
    "kbdF",
    "kslide",
    "kdragWkF",
    "kff",
    "kbf",
    "kflipRoll",
    "kjumpSlide",
    "ktiptoeF",
    "kmarchF",
    "kvt2L",
    "kvt2R",
    "kpaceF",
    "kqBiped",
    "kqFrontScoot",
    "kbackScoot",
    "kglide",
    "ktriCatF",
    "ktriCatL",
    "ktriCatR",
    "kqDance",
})

ALL_SUPPORTED_MOTION_TOKENS = PHASE1_MOTION_TOKENS | PHASE2_MOTION_TOKENS


@dataclass
class GamepadInput:
    """Normalized physical-label gamepad state (matching printed Q34B/Q37 labels).

    Stick coordinates follow standard controller convention:
      x in [-1, 1]: -1 = left, +1 = right
      y in [-1, 1]: +1 = up/forward, -1 = down/backward
    D-pad (dpad_x, dpad_y) uses {-1, 0, +1} with the same sign convention.
    """

    lx: float = 0.0
    ly: float = 0.0
    rx: float = 0.0
    ry: float = 0.0
    dpad_x: int = 0
    dpad_y: int = 0
    a: bool = False
    b: bool = False
    x: bool = False
    y: bool = False
    lb: bool = False
    lt: bool = False
    rb: bool = False
    rt: bool = False
    copy: bool = False
    program: bool = False
    o_btn: bool = False
    t_btn: bool = False
    pair: bool = False


def remap_raw_q37_face_buttons(a: bool, b: bool, x: bool, y: bool) -> Tuple[bool, bool, bool, bool]:
    """Swap raw A/B and X/Y bits for Q37 so callers always follow printed labels."""
    return b, a, y, x


@dataclass
class ScreenState:
    """Simulated Quaddle OLED eye-color and expression state (LT + Right Stick)."""

    color_index: int = 0  # default blue (vcb)
    mood_index: int = 3   # default normal (ves)
    listening: bool = False
    talking: bool = False

    @property
    def color_token(self) -> str:
        return EYE_COLORS[self.color_index]

    @property
    def mood_token(self) -> str:
        return EYE_MOODS[self.mood_index]

    def summary(self) -> str:
        parts = [EYE_COLOR_NAMES[self.color_token], EYE_MOOD_NAMES[self.mood_token]]
        if self.listening:
            parts.append("listening")
        if self.talking:
            parts.append("talking")
        return "/".join(parts)


@dataclass
class MacroStep:
    delay_s: float
    token: str
    body_pose: Tuple[float, float] = (0.0, 0.0)


@dataclass
class MapperEvent:
    time_s: float
    token: str
    source: str
    body_pose: Tuple[float, float] = (0.0, 0.0)
    phase1_supported: bool = True


class PetoiGamepadMapper:
    """Firmware-faithful Petoi Quaddle gamepad interpreter.

    Implements:
    - Hold-before-stick combination priority (A/B/X/Y/RB/RT + left stick / D-pad)
    - 8-direction left-stick locomotion with hysteresis and center -> kup recovery
    - Dominant-direction right-stick classifier (0.50 entry, 0.30 release) for LT screen controls
    - Continuous right-stick whole-body motion when LT is not held
    - 48-step Program macro recorder & timed playback
    - Copy shortcut to last combination command
    - Safe disconnect -> kup command and macro clear
    """

    MAX_MACRO_STEPS = 48
    STICK_ENTRY = 0.50
    STICK_EXIT = 0.30
    LONG_PRESS_S = 0.60
    MACRO_HOLD_S = 1.00

    def __init__(self, model: str = "Q34B"):
        if model not in ("Q34B", "Q37", "BM769"):
            raise ValueError(f"Unsupported gamepad model: {model}")
        self.model = model
        self.connected = True
        self.gyro_enabled = True
        self.screen = ScreenState()
        self.active_token: str = "kup"
        self.active_body_pose: Tuple[float, float] = (0.0, 0.0)
        self.last_combo_token: Optional[str] = None
        self.temp_skill_token: Optional[str] = None
        self.scout_modules: Dict[str, bool] = {
            "light": False,
            "second_serial": False,
            "ir_distance": False,
            "gesture": False,
        }

        # Edge/hold tracking
        self._prev = GamepadInput()
        self._press_time: Dict[str, float] = {}
        self._modifier_used: Dict[str, bool] = {}
        self._lt_used_with_rstick = False
        self._lstick_dir: Optional[str] = None
        self._rstick_dir: Optional[str] = None
        self._combo_latched: Optional[str] = None
        self._body_pose_active = False

        # Macro state
        self.macro_recording = False
        self.macro_playing = False
        self.macro_steps: List[MacroStep] = []
        self._macro_last_record_t = 0.0
        self._macro_play_index = 0
        self._macro_next_play_t = 0.0
        self._program_hold_triggered = False

    def disconnect(self, now: float) -> List[MapperEvent]:
        """Gamepad disconnect or Pair power-off: clear macro & queue kup."""
        self.connected = False
        self.macro_recording = False
        self.macro_playing = False
        self.macro_steps.clear()
        self._lstick_dir = None
        self._rstick_dir = None
        self._combo_latched = None
        self._body_pose_active = False
        self.active_token = "kup"
        self.active_body_pose = (0.0, 0.0)
        self._prev = GamepadInput()
        return [MapperEvent(now, "kup", "disconnect", (0.0, 0.0), True)]

    def reconnect(self) -> None:
        self.connected = True
        self._prev = GamepadInput()

    @staticmethod
    def _classify_8dir(x: float, y: float, prev_dir: Optional[str]) -> Optional[str]:
        mag = math.hypot(x, y)
        thresh = PetoiGamepadMapper.STICK_EXIT if prev_dir is not None else PetoiGamepadMapper.STICK_ENTRY
        if mag < thresh:
            return None
        angle = math.degrees(math.atan2(y, x))  # +90=up, 0=right, -90=down, +/-180=left
        # 8 sectors of 45 degrees each
        if -22.5 <= angle < 22.5:
            return "R"
        if 22.5 <= angle < 67.5:
            return "UR"
        if 67.5 <= angle < 112.5:
            return "U"
        if 112.5 <= angle < 157.5:
            return "UL"
        if angle >= 157.5 or angle < -157.5:
            return "L"
        if -157.5 <= angle < -112.5:
            return "DL"
        if -112.5 <= angle < -67.5:
            return "D"
        return "DR"

    @staticmethod
    def _classify_4dir(x: float, y: float, prev_dir: Optional[str]) -> Optional[str]:
        ax, ay = abs(x), abs(y)
        dom = max(ax, ay)
        thresh = PetoiGamepadMapper.STICK_EXIT if prev_dir is not None else PetoiGamepadMapper.STICK_ENTRY
        if dom < thresh:
            return None
        if ay >= ax:
            return "U" if y > 0 else "D"
        return "R" if x > 0 else "L"

    @staticmethod
    def _dpad_4dir(dx: int, dy: int) -> Optional[str]:
        if dy > 0:
            return "U"
        if dy < 0:
            return "D"
        if dx < 0:
            return "L"
        if dx > 0:
            return "R"
        return None

    def _emit_motion(
        self,
        now: float,
        token: str,
        source: str,
        events: List[MapperEvent],
        body_pose: Tuple[float, float] = (0.0, 0.0),
        is_combo: bool = False,
        recordable: bool = True,
    ) -> None:
        if self.macro_playing and source != "macro":
            self.macro_playing = False
        self.active_token = token
        self.active_body_pose = body_pose
        if is_combo:
            self.last_combo_token = token
        supported = token in ALL_SUPPORTED_MOTION_TOKENS
        events.append(MapperEvent(now, token, source, body_pose, supported))
        if recordable and self.macro_recording and len(self.macro_steps) < self.MAX_MACRO_STEPS:
            delay = max(0.0, now - self._macro_last_record_t) if self.macro_steps else 0.0
            self.macro_steps.append(MacroStep(delay_s=delay, token=token, body_pose=body_pose))
            self._macro_last_record_t = now

    def _lookup_combo(self, mod: str, direction: str, is_pad: bool) -> Optional[str]:
        table = {
            ("y", "U", True): "ktrF", ("y", "L", True): "ktrL", ("y", "R", True): "ktrR", ("y", "D", True): "kbdF",
            ("y", "U", False): "ktrF", ("y", "L", False): "ktrL", ("y", "R", False): "ktrR", ("y", "D", False): "kslide",
            ("x", "U", True): "kcrF", ("x", "L", True): "kcrL", ("x", "R", True): "kcrR", ("x", "D", True): "kdragWkF",
            ("x", "U", False): "kcrF", ("x", "L", False): "kcrL", ("x", "R", False): "kcrR", ("x", "D", False): "kdragWkF",
            ("b", "U", True): "kff", ("b", "L", True): "kflipRoll", ("b", "R", True): "kjumpSlide", ("b", "D", True): "kbf",
            ("b", "U", False): "kff", ("b", "L", False): "kflipRoll", ("b", "R", False): "kjumpSlide", ("b", "D", False): "kbf",
            ("a", "U", True): "ktiptoeF", ("a", "L", True): "ksideL", ("a", "R", True): "ksideR", ("a", "D", True): "kmarchF",
            ("a", "U", False): "ktiptoeF", ("a", "L", False): "kvt2L", ("a", "R", False): "kvt2R", ("a", "D", False): "kpaceF",
            ("rb", "U", False): "kqBiped", ("rb", "L", False): "kqFrontScoot", ("rb", "R", False): "kglide", ("rb", "D", False): "kbackScoot",
            ("rt", "U", False): "ktriCatF", ("rt", "L", False): "ktriCatL", ("rt", "R", False): "ktriCatR", ("rt", "D", False): "kqDance",
        }
        return table.get((mod, direction, is_pad))

    def _handle_lt_rstick(self, now: float, rdir: Optional[str], events: List[MapperEvent]) -> None:
        prev = self._rstick_dir
        if rdir == prev:
            return
        # End temporary held effects when leaving L or R
        if prev == "L" and self.screen.listening:
            self.screen.listening = False
            events.append(MapperEvent(now, "vel", "screen", phase1_supported=True))
        if prev == "R" and self.screen.talking:
            self.screen.talking = False
            events.append(MapperEvent(now, "vet", "screen", phase1_supported=True))
        self._rstick_dir = rdir
        if rdir is None:
            return
        self._lt_used_with_rstick = True
        if rdir == "U":
            self.screen.color_index = (self.screen.color_index + 1) % len(EYE_COLORS)
            events.append(MapperEvent(now, self.screen.color_token, "screen", phase1_supported=True))
        elif rdir == "D":
            self.screen.mood_index = (self.screen.mood_index + 1) % len(EYE_MOODS)
            events.append(MapperEvent(now, self.screen.mood_token, "screen", phase1_supported=True))
        elif rdir == "L":
            self.screen.listening = True
            events.append(MapperEvent(now, "veL", "screen", phase1_supported=True))
        elif rdir == "R":
            self.screen.talking = True
            events.append(MapperEvent(now, "veT", "screen", phase1_supported=True))

    def update(self, inp: GamepadInput, now: float) -> List[MapperEvent]:
        """Process one gamepad poll at timestamp `now` (seconds)."""
        events: List[MapperEvent] = []
        if not self.connected:
            return events

        # Pair button powers off controller cleanly -> kup
        if inp.pair and not self._prev.pair:
            return self.disconnect(now)

        # Track button press start times
        for name in ("a", "b", "x", "y", "lb", "lt", "rb", "rt", "program"):
            cur = getattr(inp, name)
            old = getattr(self._prev, name)
            if cur and not old:
                self._press_time[name] = now
                self._modifier_used[name] = False
                if name == "lt":
                    self._lt_used_with_rstick = False
                if name == "program":
                    self._program_hold_triggered = False

        # RT press toggles gyro once per firmware note (also acts as modifier if held)
        if inp.rt and not self._prev.rt:
            self.gyro_enabled = not self.gyro_enabled
            events.append(MapperEvent(now, "gyro_toggle", "system", phase1_supported=True))
        if inp.o_btn and not self._prev.o_btn:
            self.gyro_enabled = not self.gyro_enabled
            events.append(MapperEvent(now, "gyro_toggle", "system", phase1_supported=True))

        # Program button: hold >= 1.0 s starts recording; short click stops/replays/interrupts
        if inp.program and not self._program_hold_triggered:
            if now - self._press_time.get("program", now) >= self.MACRO_HOLD_S:
                self._program_hold_triggered = True
                self.macro_playing = False
                self.macro_recording = True
                self.macro_steps.clear()
                self._macro_last_record_t = now
                events.append(MapperEvent(now, "[MACRO] recording", "macro_state", phase1_supported=True))
        if not inp.program and self._prev.program and not self._program_hold_triggered:
            if self.macro_recording:
                self.macro_recording = False
                events.append(
                    MapperEvent(now, f"[MACRO] saved {len(self.macro_steps)}", "macro_state", phase1_supported=True)
                )
            elif self.macro_playing:
                self.macro_playing = False
                events.append(MapperEvent(now, "[MACRO] stopped", "macro_state", phase1_supported=True))
            elif self.macro_steps:
                self.macro_playing = True
                self._macro_play_index = 0
                self._macro_next_play_t = now

        # Macro timed playback tick
        if self.macro_playing and self._macro_play_index < len(self.macro_steps):
            step = self.macro_steps[self._macro_play_index]
            if now >= self._macro_next_play_t:
                self._emit_motion(now, step.token, "macro", events, step.body_pose, recordable=False)
                self._macro_play_index += 1
                if self._macro_play_index < len(self.macro_steps):
                    self._macro_next_play_t = now + self.macro_steps[self._macro_play_index].delay_s
                else:
                    self.macro_playing = False

        # Copy button: repeat last combo command
        if inp.copy and not self._prev.copy and self.last_combo_token:
            self._emit_motion(now, self.last_combo_token, "copy", events)

        # T button: replay temporary skill if present
        if inp.t_btn and not self._prev.t_btn and self.temp_skill_token:
            self._emit_motion(now, self.temp_skill_token, "temp_skill", events)

        # LT + Right Stick screen expression / color control
        rdir = self._classify_4dir(inp.rx, inp.ry, self._rstick_dir if inp.lt else None)
        if inp.lt:
            self._handle_lt_rstick(now, rdir, events)
        else:
            if self._rstick_dir is not None:
                self._handle_lt_rstick(now, None, events)
            # Continuous right-stick whole-body motion when LT not held
            rmag = math.hypot(inp.rx, inp.ry)
            if rmag >= 0.15:
                self._body_pose_active = True
                pose = (float(max(-1.0, min(1.0, inp.rx))), float(max(-1.0, min(1.0, inp.ry))))
                if self.active_token != "body_pose" or math.hypot(
                    pose[0] - self.active_body_pose[0], pose[1] - self.active_body_pose[1]
                ) > 0.03:
                    self._emit_motion(now, "body_pose", "rstick", events, body_pose=pose)
            elif self._body_pose_active:
                self._body_pose_active = False
                self._emit_motion(now, "kup", "rstick_center", events)

        # Determine active modifier (must be held before stick/pad)
        active_mod: Optional[str] = None
        for mod in ("y", "x", "b", "a", "rb", "rt"):
            if getattr(inp, mod):
                active_mod = mod
                break

        # D-pad edges
        pad_dir = self._dpad_4dir(inp.dpad_x, inp.dpad_y)
        prev_pad_dir = self._dpad_4dir(self._prev.dpad_x, self._prev.dpad_y)
        if pad_dir is not None and pad_dir != prev_pad_dir:
            if active_mod in ("a", "b", "x", "y"):
                tok = self._lookup_combo(active_mod, pad_dir, is_pad=True)
                if tok:
                    self._modifier_used[active_mod] = True
                    self._emit_motion(now, tok, f"combo_{active_mod}_pad", events, is_combo=True)
            else:
                scout_map = {"U": "light", "D": "second_serial", "L": "ir_distance", "R": "gesture"}
                mod_name = scout_map[pad_dir]
                self.scout_modules[mod_name] = not self.scout_modules[mod_name]
                events.append(MapperEvent(now, f"module:{mod_name}", "scout_pad", phase1_supported=True))

        # Left stick: combination or 8-direction walk
        l4 = self._classify_4dir(inp.lx, inp.ly, self._lstick_dir if active_mod else None)
        l8 = self._classify_8dir(inp.lx, inp.ly, self._lstick_dir)
        if active_mod is not None and l4 is not None:
            tok = self._lookup_combo(active_mod, l4, is_pad=False)
            if tok:
                self._modifier_used[active_mod] = True
                if tok != self._combo_latched:
                    self._combo_latched = tok
                    self._emit_motion(now, tok, f"combo_{active_mod}_stick", events, is_combo=True)
                self._lstick_dir = l4
        elif active_mod is None:
            self._combo_latched = None
            if l8 != self._lstick_dir:
                self._lstick_dir = l8
                if l8 is None:
                    self._emit_motion(now, "kup", "lstick_center", events)
                else:
                    walk8 = {
                        "U": "kwkF",
                        "D": "kbkF",
                        "L": "kvtL",
                        "R": "kvtR",
                        "UL": "kwkL",
                        "UR": "kwkR",
                        "DL": "kbkL",
                        "DR": "kbkR",
                    }
                    self._emit_motion(now, walk8[l8], "lstick_8dir", events)
        elif l4 is None and self._combo_latched is not None:
            self._combo_latched = None
            self._lstick_dir = None
            self._emit_motion(now, "kup", "combo_release", events)

        # Single-button click / long-press actions triggered on release (if not used as modifier)
        def released(btn: str) -> bool:
            return (not getattr(inp, btn)) and getattr(self._prev, btn)

        if released("x") and not self._modifier_used.get("x", False):
            self._emit_motion(now, "krest", "click_x", events)
        if released("y") and not self._modifier_used.get("y", False):
            self._emit_motion(now, "khi", "click_y", events)
        if released("a") and not self._modifier_used.get("a", False):
            self._emit_motion(now, "khds", "click_a", events)
        if released("b") and not self._modifier_used.get("b", False):
            self._emit_motion(now, "calib", "click_b", events)
        if released("lb"):
            held = now - self._press_time.get("lb", now)
            if held >= self.LONG_PRESS_S:
                self._emit_motion(now, "kpd", "long_lb", events)
            else:
                self._emit_motion(now, "krc", "click_lb", events)
        if released("lt") and not self._lt_used_with_rstick:
            held = now - self._press_time.get("lt", now)
            if held >= self.LONG_PRESS_S:
                self._emit_motion(now, "kqStep", "long_lt", events)
            else:
                self._emit_motion(now, "kqStepHalf", "click_lt", events)

        self._prev = GamepadInput(
            lx=inp.lx, ly=inp.ly, rx=inp.rx, ry=inp.ry,
            dpad_x=inp.dpad_x, dpad_y=inp.dpad_y,
            a=inp.a, b=inp.b, x=inp.x, y=inp.y,
            lb=inp.lb, lt=inp.lt, rb=inp.rb, rt=inp.rt,
            copy=inp.copy, program=inp.program,
            o_btn=inp.o_btn, t_btn=inp.t_btn, pair=inp.pair,
        )
        return events
