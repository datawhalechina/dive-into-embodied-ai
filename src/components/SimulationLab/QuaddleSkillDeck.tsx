import React, {useCallback, useRef, useState} from 'react';
import {Compass, Cpu, Play, Sparkles, Square} from 'lucide-react';
import {
  EYE_COLORS,
  EYE_COLOR_HEX,
  type EyeColorToken,
  type EyeMoodToken,
} from '../../../codes/practices/quadruped/quaddle-mujoco/web/gamepad.mjs';
import {
  QUADDLE_COMBOS,
  type QuaddleComboId,
} from '../../../codes/practices/quadruped/quaddle-mujoco/web/combos.mjs';
import {quaddleMessages} from '../QuaddleSimulator/messages';
import styles from './styles.module.css';

type DeckTab = 'postures' | 'combos' | 'extended' | 'stunts';

const CORE_POSTURES = ['kup', 'khi', 'krest', 'kpd', 'calib', 'krc'];
const DIRECTION_SKILLS = ['kwkF', 'kbkF', 'kwkL', 'kwkR', 'kbkL', 'kbkR', 'kvtL', 'kvtR'];
const PHASE1_COMBOS = ['kcrF', 'kcrL', 'kcrR', 'ktrF', 'ktrL', 'ktrR', 'ksideL', 'ksideR'];
const PHASE2_GAITS = [
  'kpaceF', 'kbdF', 'ktiptoeF', 'kmarchF', 'kdragWkF', 'kslide',
  'kqFrontScoot', 'kbackScoot', 'kglide',
  'ktriCatF', 'ktriCatL', 'ktriCatR',
  'kvt2L', 'kvt2R', 'kqDance', 'kqStepHalf', 'kqStep',
];
const STUNTS = ['khds', 'kqBiped', 'kjumpSlide', 'kbf', 'kff', 'kflipRoll'];

const RL_TOKENS = new Set([
  'kup', 'kwkF', 'kbkF', 'kwkL', 'kwkR', 'kbkL', 'kbkR', 'kvtL', 'kvtR',
  'kcrF', 'kcrL', 'kcrR', 'ktrF', 'ktrL', 'ktrR', 'ksideL', 'ksideR',
]);

export interface QuaddleSkillDeckProps {
  ready: boolean;
  disabled: boolean;
  activeSkill: string | null;
  availableSkills: Set<string>;
  gyroEnabled: boolean;
  residualAvailable: boolean;
  residualEnabled: boolean;
  residualActive: boolean;
  activeCombo: string | null;
  comboStep: number;
  comboTotal: number;
  supineBlocked: boolean;
  eyeColor: EyeColorToken;
  eyeMood: EyeMoodToken;
  listening: boolean;
  talking: boolean;
  onSkill: (token: string, bodyPose?: [number, number]) => void;
  onCombo: (comboId: QuaddleComboId) => void;
  onToggleGyro: () => void;
  onToggleResidual: () => void;
  onEyeColor: (tok: EyeColorToken) => void;
  onEyeMood: (tok: EyeMoodToken) => void;
  onToggleListening: () => void;
  onToggleTalking: () => void;
  labels: {
    deckTitle: string;
    deckHint: string;
    tabPostures: string;
    tabCombos: string;
    tabExtended: string;
    tabStunts: string;
    directionsGroup: string;
    residualOn: string;
    residualOff: string;
    residualLive: string;
    comboBarLabel: string;
    comboNames: Record<QuaddleComboId, string>;
    comboHints: Record<QuaddleComboId, string>;
  };
}

export default function QuaddleSkillDeck({
  ready,
  disabled,
  activeSkill,
  availableSkills,
  gyroEnabled,
  residualAvailable,
  residualEnabled,
  residualActive,
  activeCombo,
  comboStep,
  comboTotal,
  supineBlocked,
  eyeColor,
  eyeMood,
  listening,
  talking,
  onSkill,
  onCombo,
  onToggleGyro,
  onToggleResidual,
  onEyeColor,
  onEyeMood,
  onToggleListening,
  onToggleTalking,
  labels,
}: QuaddleSkillDeckProps) {
  const qm = quaddleMessages();
  const [tab, setTab] = useState<DeckTab>('postures');
  const [pose, setPose] = useState<[number, number]>([0, 0]);
  const dragging = useRef(false);

  const applyPose = useCallback((clientX: number, clientY: number, el: HTMLDivElement) => {
    const rect = el.getBoundingClientRect();
    const rx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    const ry = Math.max(-1, Math.min(1, 1 - ((clientY - rect.top) / rect.height) * 2));
    const next: [number, number] = [Number(rx.toFixed(2)), Number(ry.toFixed(2))];
    setPose(next);
    if (ready && !disabled && availableSkills.has('body_pose')) onSkill('body_pose', next);
  }, [ready, disabled, availableSkills, onSkill]);

  const renderBtn = (token: string) => {
    const label = qm.skills[token] ?? token;
    const supported = !ready || availableSkills.size === 0 || availableSkills.has(token);
    const active = ready && activeSkill === token;
    const rlAssisted = residualAvailable && residualEnabled && RL_TOKENS.has(token);
    return (
      <button
        key={token}
        type="button"
        className={styles.qSkillBtn}
        disabled={disabled || !ready || !supported}
        aria-pressed={active}
        data-rl={rlAssisted ? 'true' : undefined}
        onClick={() => {
          if (token !== 'body_pose') setPose([0, 0]);
          onSkill(token);
        }}
      >
        <span>{label}</span>
        <code>
          {token}
          {rlAssisted && <i className={styles.qRlMark} aria-hidden="true">PPO</i>}
        </code>
      </button>
    );
  };

  const moods: {token: EyeMoodToken; label: string}[] = [
    {token: 'ves', label: qm.moodNormal},
    {token: 'veH', label: qm.moodHappy},
    {token: 'veP', label: qm.moodSquint},
    {token: 'veS', label: qm.moodSad},
  ];

  return (
    <section className={styles.qDeck} aria-label={labels.deckTitle}>
      <div className={styles.qDeckHead}>
        <div className={styles.qDeckTitle}>
          <Sparkles size={15} aria-hidden="true" />
          <strong>{labels.deckTitle}</strong>
          {ready && activeSkill && (
            <span className={styles.qActiveTag}>
              {qm.skills[activeSkill] ?? activeSkill} ({activeSkill})
            </span>
          )}
          {ready && residualAvailable && residualActive && (
            <span className={styles.qPpoLiveTag}>
              <span className={styles.qPpoDot} aria-hidden="true" />
              {labels.residualLive}
            </span>
          )}
        </div>
        <div className={styles.qDeckActions}>
          {residualAvailable && (
            <button
              type="button"
              className={styles.qMiniBtn}
              disabled={!ready}
              aria-pressed={ready && residualEnabled}
              onClick={onToggleResidual}
            >
              <Cpu size={14} aria-hidden="true" />
              {residualEnabled ? labels.residualOn : labels.residualOff}
            </button>
          )}
          <button
            type="button"
            className={styles.qMiniBtn}
            disabled={disabled || !ready}
            aria-pressed={ready && gyroEnabled}
            onClick={onToggleGyro}
          >
            <Compass size={14} aria-hidden="true" />
            {gyroEnabled ? qm.gyroOn : qm.gyroOff}
          </button>
          <button
            type="button"
            className={styles.qMiniBtn}
            disabled={disabled || !ready}
            onClick={() => {
              setPose([0, 0]);
              onSkill('kup');
            }}
          >
            <Square size={12} aria-hidden="true" />
            {qm.centerBtn}
          </button>
        </div>
      </div>

      <div className={styles.qComboBar} role="group" aria-label={labels.comboBarLabel}>
        <span className={styles.qComboBarTitle}>{labels.comboBarLabel}</span>
        <div className={styles.qComboList}>
          {QUADDLE_COMBOS.map(combo => {
            const isRunning = ready && activeCombo === combo.id;
            return (
              <button
                key={combo.id}
                type="button"
                className={styles.qComboBtn}
                disabled={disabled || !ready}
                aria-pressed={isRunning}
                title={labels.comboHints[combo.id]}
                onClick={() => {
                  setPose([0, 0]);
                  if (isRunning) onSkill('kup');
                  else onCombo(combo.id);
                }}
              >
                <Play size={12} aria-hidden="true" />
                <span>{labels.comboNames[combo.id]}</span>
                {isRunning && comboTotal > 0 && (
                  <em className={styles.qComboStep}>{comboStep}/{comboTotal}</em>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {supineBlocked && (
        <p className={styles.qWarn} role="alert">{qm.statusSupineLimit}</p>
      )}

      <div className={styles.qTabs} role="tablist" aria-label={qm.tabNavLabel}>
        {([
          ['postures', labels.tabPostures],
          ['combos', labels.tabCombos],
          ['extended', labels.tabExtended],
          ['stunts', labels.tabStunts],
        ] as [DeckTab, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            className={styles.qTabBtn}
            aria-selected={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={styles.qTabBody} role="tabpanel">
        {tab === 'postures' && (
          <div className={styles.qPostureLayout}>
            <div>
              <h4 className={styles.qGroupTitle}>{qm.posturesTitle}</h4>
              <div className={styles.qSkillGrid}>{CORE_POSTURES.map(renderBtn)}</div>
            </div>
            <div className={styles.qPoseBox}>
              <h4 className={styles.qGroupTitle}>{qm.bodyPoseTitle}</h4>
              <div className={styles.qPoseRow}>
                <div
                  className={styles.qPosePad}
                  role="application"
                  aria-label={qm.bodyPoseTitle}
                  onPointerDown={e => {
                    if (!ready || disabled) return;
                    dragging.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    applyPose(e.clientX, e.clientY, e.currentTarget);
                  }}
                  onPointerMove={e => {
                    if (!dragging.current || !ready || disabled) return;
                    applyPose(e.clientX, e.clientY, e.currentTarget);
                  }}
                  onPointerUp={() => { dragging.current = false; }}
                  onPointerCancel={() => { dragging.current = false; }}
                >
                  <span
                    className={styles.qPoseDot}
                    style={{left: `${(pose[0] + 1) * 50}%`, top: `${(1 - pose[1]) * 50}%`}}
                  />
                </div>
                <div className={styles.qPoseMeta}>
                  <code>X {pose[0].toFixed(2)} · Y {pose[1].toFixed(2)}</code>
                  <small>{qm.bodyPoseHint}</small>
                  <button
                    type="button"
                    className={styles.qMiniBtn}
                    disabled={disabled || !ready}
                    onClick={() => {
                      setPose([0, 0]);
                      onSkill('kup');
                    }}
                  >
                    {qm.centerBtn}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'combos' && (
          <>
            <h4 className={styles.qGroupTitle}>{labels.directionsGroup}</h4>
            <div className={styles.qSkillGrid}>{DIRECTION_SKILLS.map(renderBtn)}</div>
            <h4 className={`${styles.qGroupTitle} ${styles.qGroupGap}`}>{qm.phase1CombosTitle}</h4>
            <div className={styles.qSkillGrid}>{PHASE1_COMBOS.map(renderBtn)}</div>
          </>
        )}

        {tab === 'extended' && (
          <>
            <h4 className={styles.qGroupTitle}>{qm.phase2GaitsTitle}</h4>
            <div className={styles.qSkillGrid}>{PHASE2_GAITS.map(renderBtn)}</div>
          </>
        )}

        {tab === 'stunts' && (
          <>
            <p className={styles.qNote}>{qm.stuntsNote}</p>
            <div className={styles.qSkillGrid}>{STUNTS.map(renderBtn)}</div>
            <div className={styles.qOledRow}>
              <h4 className={styles.qGroupTitle}>{qm.oledTitle}</h4>
              <div className={styles.qSwatches} role="group" aria-label={qm.oledColorsLabel}>
                {EYE_COLORS.map(tok => (
                  <button
                    key={tok}
                    type="button"
                    className={styles.qSwatch}
                    style={{backgroundColor: EYE_COLOR_HEX[tok]}}
                    title={tok}
                    aria-label={tok}
                    aria-pressed={eyeColor === tok}
                    onClick={() => onEyeColor(tok)}
                  />
                ))}
              </div>
              <div className={styles.qMoodRow} role="group" aria-label={qm.oledMoodsLabel}>
                {moods.map(item => (
                  <button
                    key={item.token}
                    type="button"
                    className={styles.qMiniBtn}
                    aria-pressed={eyeMood === item.token}
                    onClick={() => onEyeMood(item.token)}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  className={styles.qMiniBtn}
                  aria-pressed={listening}
                  onClick={onToggleListening}
                >
                  {qm.oledListenBtn}
                </button>
                <button
                  type="button"
                  className={styles.qMiniBtn}
                  aria-pressed={talking}
                  onClick={onToggleTalking}
                >
                  {qm.oledTalkBtn}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
      <p className={styles.qDeckFoot}>{labels.deckHint}</p>
    </section>
  );
}
