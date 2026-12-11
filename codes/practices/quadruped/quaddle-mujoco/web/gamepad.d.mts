export type EyeColorToken = 'vcb' | 'vco' | 'vcp' | 'vcg' | 'vcr' | 'vcy' | 'vcv';
export type EyeMoodToken = 'veP' | 'veH' | 'veS' | 'ves';
export type GamepadModel = 'Q34B' | 'Q37' | 'BM769';

export const EYE_COLORS: readonly EyeColorToken[];
export const EYE_COLOR_HEX: Record<EyeColorToken, string>;
export const EYE_MOODS: readonly EyeMoodToken[];
export const PHASE1_MOTION_TOKENS: Set<string>;
export const PHASE2_MOTION_TOKENS: Set<string>;
export const ALL_SUPPORTED_MOTION_TOKENS: Set<string>;

export interface GamepadInput {
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  dpadX: number;
  dpadY: number;
  a: boolean;
  b: boolean;
  x: boolean;
  y: boolean;
  lb: boolean;
  lt: boolean;
  rb: boolean;
  rt: boolean;
  copy: boolean;
  program: boolean;
  oBtn: boolean;
  tBtn: boolean;
  pair: boolean;
}

export interface ScreenSnapshot {
  colorToken: EyeColorToken;
  moodToken: EyeMoodToken;
  listening: boolean;
  talking: boolean;
}

export interface MacroStep {
  delayS: number;
  token: string;
  bodyPose: [number, number];
}

export interface MapperEvent {
  timeS: number;
  token: string;
  source: string;
  bodyPose: [number, number];
  supported: boolean;
}

export function emptyGamepadInput(): GamepadInput;
export function remapRawQ37FaceButtons(a: boolean, b: boolean, x: boolean, y: boolean): {a: boolean; b: boolean; x: boolean; y: boolean};
export function readBrowserGamepad(gp: Gamepad | null | undefined, model?: GamepadModel): GamepadInput;

export class PetoiGamepadMapper {
  static MAX_MACRO_STEPS: number;
  static STICK_ENTRY: number;
  static STICK_EXIT: number;
  static LONG_PRESS_S: number;
  static MACRO_HOLD_S: number;

  model: GamepadModel;
  connected: boolean;
  gyroEnabled: boolean;
  screen: {
    colorIndex: number;
    moodIndex: number;
    listening: boolean;
    talking: boolean;
  };
  activeToken: string;
  activeBodyPose: [number, number];
  lastComboToken: string | null;
  tempSkillToken: string | null;
  scoutModules: Record<string, boolean>;
  macroRecording: boolean;
  macroPlaying: boolean;
  macroSteps: MacroStep[];

  constructor(model?: GamepadModel);
  readonly screenSnapshot: ScreenSnapshot;
  disconnect(now: number): MapperEvent[];
  reconnect(): void;
  update(rawInp: Partial<GamepadInput>, now: number): MapperEvent[];
}
