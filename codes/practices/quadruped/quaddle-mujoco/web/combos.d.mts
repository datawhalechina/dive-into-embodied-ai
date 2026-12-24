export type QuaddleComboId = 'ppo_showcase' | 'ppo_switch' | 'ppo_carousel' | 'stunt_routine';

export interface QuaddleComboStep {
  cmd?: [number, number, number];
  token: string;
  duration: number;
}

export interface QuaddleCombo {
  id: QuaddleComboId;
  loop: boolean;
  steps: QuaddleComboStep[];
}

export declare const QUADDLE_COMBOS: QuaddleCombo[];
export declare const QUADDLE_COMBO_MAP: Record<string, QuaddleCombo>;
export declare function evaluateComboAt(
  comboId: string,
  elapsedSec: number,
  loopOverride?: boolean | null,
): {done: boolean; cmd: [number, number, number] | null; token: string; stepIndex: number; totalSteps: number} | null;
