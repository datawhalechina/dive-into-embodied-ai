import React, {useCallback, useRef, useState} from 'react';
import {Compass, Sparkles, Square} from 'lucide-react';
import {
  EYE_COLORS,
  EYE_COLOR_HEX,
  type EyeColorToken,
  type EyeMoodToken,
} from '../../../codes/practices/quadruped/quaddle-mujoco/web/gamepad.mjs';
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

export interface QuaddleSkillDeckProps {
  ready: boolean;
  disabled: boolean;
  activeSkill: string | null;
  availableSkills: Set<string>;
  gyroEnabled: boolean;
  supineBlocked: boolean;
  eyeColor: EyeColorToken;
  eyeMood: EyeMoodToken;
  listening: boolean;
  talking: boolean;
  onSkill: (token: string, bodyPose?: [number, number]) => void;
  onToggleGyro: () => void;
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
  };
}

export default function QuaddleSkillDeck({
  ready,
  disabled,
  activeSkill,
  availableSkills,
  gyroEnabled,
  supineBlocked,
  eyeColor,
  eyeMood,
  listening,
  talking,
  onSkill,
  onToggleGyro,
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
    return (
      <button
        key={token}
        type="button"
        className={styles.qSkillBtn}
        disabled={disabled || !ready || !supported}
        aria-pressed={active}
        onClick={() => {
          if (token !== 'body_pose') setPose([0, 0]);
          onSkill(token);
        }}
      >
        <span>{label}</span>
        <code>{token}</code>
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
        </div>
        <div className={styles.qDeckActions}>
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
