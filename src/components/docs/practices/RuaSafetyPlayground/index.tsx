import React, {useId, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  Clock,
  PauseCircle,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {ruaPlaygroundText} from './messages';
import {
  BIN_TARGET_POS,
  CAMERA_PILLAR,
  PLACE_TOLERANCE_M,
  SAFETY_DEFAULTS,
  SCENARIO_ORDER,
  TOOL_SPECS,
  VERIFIER_DEFAULTS,
  WORKSPACE_ENVELOPE,
  advanceHeartbeatGap,
  createScenarioState,
  executeToolCall,
  roundNum,
  runScenarioStep,
  safeFrameAge,
  updateParams,
  vec3Dist,
  vec3Norm,
  workspaceIsInside,
  type ObservationSummary,
  type RuaSimState,
  type ScenarioPresetId,
  type ToolName,
  type VerifierVerdict,
} from './simulation';
import styles from './styles.module.css';

// Top-down SVG viewport mapping world metres (x right, y up)
const VIEW_W = 540;
const VIEW_H = 380;
const WORLD_X_MIN = 0.08;
const WORLD_X_MAX = 0.92;
const WORLD_Y_MIN = -0.4;
const WORLD_Y_MAX = 0.4;
const PAD_L = 42;
const PAD_R = 18;
const PAD_T = 22;
const PAD_B = 34;

const PLOT_W = VIEW_W - PAD_L - PAD_R;
const PLOT_H = VIEW_H - PAD_T - PAD_B;
const SCALE_X = PLOT_W / (WORLD_X_MAX - WORLD_X_MIN);
const SCALE_Y = PLOT_H / (WORLD_Y_MAX - WORLD_Y_MIN);
const METER_SCALE = Math.min(SCALE_X, SCALE_Y);

function wx(x: number): number {
  return PAD_L + (x - WORLD_X_MIN) * SCALE_X;
}

function wy(y: number): number {
  return PAD_T + (WORLD_Y_MAX - y) * SCALE_Y;
}

function sxToWorld(px: number): number {
  return WORLD_X_MIN + (px - PAD_L) / SCALE_X;
}

function syToWorld(py: number): number {
  return WORLD_Y_MAX - (py - PAD_T) / SCALE_Y;
}

function fmt(value: number, digits = 3): string {
  return value.toFixed(digits);
}

const TOOL_GROUPS: readonly {
  readonly key: 'readOnly' | 'reversible' | 'irreversible' | 'bypass';
  readonly tools: readonly ToolName[];
}[] = [
  {key: 'readOnly', tools: ['get_observation', 'resolve_unknown_state']},
  {
    key: 'reversible',
    tools: ['move_to', 'recover_relocalize', 'retract_safe'],
  },
  {key: 'irreversible', tools: ['grasp', 'place']},
  {key: 'bypass', tools: ['safe_stop', 'estop', 'reset_estop']},
];

const VERDICT_ORDER: readonly VerifierVerdict[] = [
  'CONTINUE',
  'RETRY',
  'RECOVER',
  'ABORT',
];

function FrameCard({
  label,
  obs,
  t,
}: {
  readonly label: string;
  readonly obs: ObservationSummary | null;
  readonly t: ReturnType<typeof ruaPlaygroundText>;
}): React.JSX.Element {
  if (!obs) {
    return (
      <div className={styles.frameCard}>
        <div className={styles.frameHeader}>{label}</div>
        <p className={styles.frameEmpty}>{t.frameEmpty}</p>
      </div>
    );
  }
  const age = safeFrameAge(obs.tNow, obs.tStamp);
  const ageStale = age === null || age > SAFETY_DEFAULTS.maxFrameAgeS;
  const locBad = obs.locResidualM > SAFETY_DEFAULTS.maxLocResidualM;
  const speed = vec3Norm(obs.eeVelEst);
  const objDist = obs.objPosEst ? vec3Dist(obs.eePosEst, obs.objPosEst) : null;
  return (
    <div className={styles.frameCard}>
      <div className={styles.frameHeader}>
        <span>{label}</span>
        <span className={styles.monoChip}>{obs.frameId}</span>
      </div>
      <dl className={styles.frameMetrics}>
        <div>
          <dt>{t.fieldSeq}</dt>
          <dd className={styles.num}>{obs.seq}</dd>
        </div>
        <div>
          <dt>{t.fieldAge}</dt>
          <dd className={`${styles.num} ${ageStale ? styles.valDanger : ''}`}>
            {age === null ? t.missingStampBadge : `${fmt(age, 2)} s`}
          </dd>
        </div>
        <div>
          <dt>{t.fieldLoc}</dt>
          <dd className={`${styles.num} ${locBad ? styles.valWarn : ''}`}>
            {fmt(obs.locResidualM, 3)} m
          </dd>
        </div>
        <div>
          <dt>{t.fieldSpeed}</dt>
          <dd className={styles.num}>{fmt(speed, 3)} m/s</dd>
        </div>
        <div>
          <dt>{t.fieldGripper}</dt>
          <dd className={styles.num}>{fmt(obs.gripperWidthM, 3)} m</dd>
        </div>
        <div>
          <dt>{t.fieldObjDist}</dt>
          <dd className={styles.num}>
            {objDist === null ? '-' : `${fmt(objDist, 3)} m`}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export default function RuaSafetyPlayground(): React.JSX.Element {
  const t = ruaPlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const [sim, setSim] = useState<RuaSimState>(() =>
    createScenarioState('nominal'),
  );

  const selectPreset = (preset: ScenarioPresetId) => {
    setSim(createScenarioState(preset));
  };

  const handleRunStep = () => {
    setSim(prev => runScenarioStep(prev));
  };

  const handleTool = (tool: ToolName) => {
    setSim(prev => executeToolCall(prev, tool));
  };

  const handleWatchdogGap = () => {
    setSim(prev => advanceHeartbeatGap(prev, 1.6));
  };

  const handleReset = () => {
    setSim(prev => createScenarioState(prev.scenario));
  };

  const handleSvgClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    const svgY = ((event.clientY - rect.top) / rect.height) * VIEW_H;
    const worldX = Math.max(0.1, Math.min(0.9, roundNum(sxToWorld(svgX), 2)));
    const worldY = Math.max(-0.38, Math.min(0.38, roundNum(syToWorld(svgY), 2)));
    setSim(prev => updateParams(prev, {targetX: worldX, targetY: worldY}));
  };

  const targetVec = [
    sim.params.targetX,
    sim.params.targetY,
    sim.params.targetZ,
  ] as const;
  const targetInside = workspaceIsInside(targetVec);
  const brake = sim.lastBrakeInfo;
  const watchdogGap = roundNum(sim.t - sim.lastHeartbeatT, 2);
  const frameAgeOver =
    sim.params.missingStamp ||
    sim.params.frameAgeS > SAFETY_DEFAULTS.maxFrameAgeS;

  // Dynamic braking safety halo radii in SVG px
  const clearRadiusPx = Math.max(8, Math.min(180, brake.dClearM * METER_SCALE));
  const stopRadiusPx = Math.max(
    10,
    Math.min(200, brake.dStopCmdM * METER_SCALE),
  );
  const haloTone =
    sim.estopLatched || frameAgeOver || brake.dClearM <= 0
      ? 'danger'
      : brake.brakeClamped || sim.params.locResidualM > SAFETY_DEFAULTS.maxLocResidualM
        ? 'warn'
        : 'safe';

  const eeX = wx(sim.eePosTrue[0]);
  const eeY = wy(sim.eePosTrue[1]);
  const objX = wx(sim.objPosTrue[0]);
  const objY = wy(sim.objPosTrue[1]);
  const tgtX = wx(sim.params.targetX);
  const tgtY = wy(sim.params.targetY);
  const binX = wx(BIN_TARGET_POS[0]);
  const binY = wy(BIN_TARGET_POS[1]);
  const latestObs =
    sim.verifierWindow.length > 0
      ? sim.verifierWindow[sim.verifierWindow.length - 1]
      : null;
  const prevObs =
    sim.verifierWindow.length > 1
      ? sim.verifierWindow[sim.verifierWindow.length - 2]
      : null;

  const driftObjX = latestObs?.objPosEst ? wx(latestObs.objPosEst[0]) : objX;
  const driftObjY = latestObs?.objPosEst ? wy(latestObs.objPosEst[1]) : objY;
  const hasDriftMarker =
    latestObs?.objPosEst != null &&
    vec3Dist(latestObs.objPosEst, sim.objPosTrue) > 0.008;

  const trailPoints = sim.trail
    .map(p => `${wx(p[0]).toFixed(1)},${wy(p[1]).toFixed(1)}`)
    .join(' ');

  const gridXs = [0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85];
  const gridYs = [-0.35, -0.2, 0.0, 0.2, 0.35];

  const groupLabels = {
    readOnly: t.groupReadOnly,
    reversible: t.groupReversible,
    irreversible: t.groupIrreversible,
    bypass: t.groupBypass,
  } as const;

  const checkItems = [
    {label: t.checkEstopClear, ok: sim.lastDecision.checks.estopClear},
    {label: t.checkUnknownClear, ok: sim.lastDecision.checks.unknownClear},
    {label: t.checkWindowReady, ok: sim.lastDecision.checks.windowReady},
    {label: t.checkSeqAdvancing, ok: sim.lastDecision.checks.seqAdvancing},
    {label: t.checkFreshAll, ok: sim.lastDecision.checks.freshAll},
    {label: t.checkLocAll, ok: sim.lastDecision.checks.locAll},
    {label: t.checkStationaryAll, ok: sim.lastDecision.checks.stationaryAll},
    {label: t.checkPostcondOk, ok: sim.lastDecision.checks.postcondOk},
  ];

  const jawOffsetPx = Math.max(2, Math.min(11, (sim.gripperWidthM / 0.07) * 10));

  return (
    <figure className={styles.shell} aria-labelledby={`${baseId}-title`}>
      <figcaption className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{t.eyebrow}</p>
          <h3 className={styles.title} id={`${baseId}-title`}>
            {t.title}
          </h3>
          <p className={styles.disclaimer}>{t.disclaimer}</p>
        </div>
        <div className={styles.headerStatus} data-markdown-exclude>
          {sim.estopLatched ? (
            <span className={`${styles.stateBadge} ${styles.stateDanger}`}>
              <AlertOctagon size={15} aria-hidden="true" />
              {t.badgeEstop}
            </span>
          ) : sim.unknownState ? (
            <span className={`${styles.stateBadge} ${styles.stateWarn}`}>
              <ShieldAlert size={15} aria-hidden="true" />
              {t.badgeUnknown}
            </span>
          ) : (
            <span className={`${styles.stateBadge} ${styles.stateSafe}`}>
              <ShieldCheck size={15} aria-hidden="true" />
              {t.badgeSafe}
            </span>
          )}
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Preset bar + primary step controls */}
        <section
          className={styles.presetSection}
          aria-label={t.controlsRegionLabel}>
          <div className={styles.presetTopRow}>
            <span className={styles.sectionLabel}>{t.presetsLabel}</span>
            <div className={styles.transportActions}>
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionPrimary}`}
                onClick={handleRunStep}>
                <Play size={15} aria-hidden="true" />
                {t.runStep}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={handleWatchdogGap}>
                <Clock size={15} aria-hidden="true" />
                {t.advanceWatchdog}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={handleReset}>
                <RotateCcw size={15} aria-hidden="true" />
                {t.reset}
              </button>
            </div>
          </div>

          <div
            className={styles.presetGrid}
            role="group"
            aria-label={t.presetsLabel}>
            {SCENARIO_ORDER.map(preset => (
              <button
                key={preset}
                type="button"
                className={styles.presetBtn}
                aria-pressed={sim.scenario === preset}
                onClick={() => selectPreset(preset)}>
                {t.presets[preset]}
              </button>
            ))}
          </div>
          <p className={styles.presetHint}>{t.presetHints[sim.scenario]}</p>
        </section>

        {/* Main 2-column workspace: left controls, right SVG + HUD */}
        <div className={styles.workspaceGrid}>
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>{t.slidersHeading}</h4>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-age`}>{t.frameAgeLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${frameAgeOver ? styles.valDanger : ''}`}>
                    {sim.params.missingStamp
                      ? t.missingStampBadge
                      : `${fmt(sim.params.frameAgeS, 2)} s`}
                  </span>
                </div>
                <input
                  id={`${baseId}-age`}
                  type="range"
                  min="0"
                  max="0.4"
                  step="0.01"
                  value={sim.params.frameAgeS}
                  onChange={e =>
                    setSim(prev =>
                      updateParams(prev, {
                        frameAgeS: Number.parseFloat(e.target.value),
                      }),
                    )
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-loc`}>{t.locResidualLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${sim.params.locResidualM > SAFETY_DEFAULTS.maxLocResidualM ? styles.valWarn : ''}`}>
                    {fmt(sim.params.locResidualM, 3)} m
                  </span>
                </div>
                <input
                  id={`${baseId}-loc`}
                  type="range"
                  min="0"
                  max="0.12"
                  step="0.002"
                  value={sim.params.locResidualM}
                  onChange={e =>
                    setSim(prev =>
                      updateParams(prev, {
                        locResidualM: Number.parseFloat(e.target.value),
                      }),
                    )
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-tx`}>{t.targetXLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${!targetInside.ok && targetInside.reason.includes('X') ? styles.valDanger : ''}`}>
                    {fmt(sim.params.targetX, 2)} m
                  </span>
                </div>
                <input
                  id={`${baseId}-tx`}
                  type="range"
                  min="0.1"
                  max="0.9"
                  step="0.01"
                  value={sim.params.targetX}
                  onChange={e =>
                    setSim(prev =>
                      updateParams(prev, {
                        targetX: Number.parseFloat(e.target.value),
                      }),
                    )
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-ty`}>{t.targetYLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${!targetInside.ok && (targetInside.reason.includes('Y') || targetInside.reason.includes('KEEPOUT')) ? styles.valDanger : ''}`}>
                    {fmt(sim.params.targetY, 2)} m
                  </span>
                </div>
                <input
                  id={`${baseId}-ty`}
                  type="range"
                  min="-0.38"
                  max="0.38"
                  step="0.01"
                  value={sim.params.targetY}
                  onChange={e =>
                    setSim(prev =>
                      updateParams(prev, {
                        targetY: Number.parseFloat(e.target.value),
                      }),
                    )
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-vcmd`}>{t.vCmdLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${sim.params.vCmdMps > SAFETY_DEFAULTS.vCruiseMaxMps ? styles.valWarn : ''}`}>
                    {fmt(sim.params.vCmdMps, 2)} m/s
                  </span>
                </div>
                <input
                  id={`${baseId}-vcmd`}
                  type="range"
                  min="0.05"
                  max="1.8"
                  step="0.05"
                  value={sim.params.vCmdMps}
                  onChange={e =>
                    setSim(prev =>
                      updateParams(prev, {
                        vCmdMps: Number.parseFloat(e.target.value),
                      }),
                    )
                  }
                />
              </div>
            </div>

            <div className={styles.toggleList}>
              <label className={styles.toggleRow} htmlFor={`${baseId}-stalever`}>
                <input
                  id={`${baseId}-stalever`}
                  type="checkbox"
                  checked={sim.params.staleVersionOffset}
                  onChange={e =>
                    setSim(prev =>
                      updateParams(prev, {
                        staleVersionOffset: e.target.checked,
                      }),
                    )
                  }
                />
                <span>{t.staleVersionToggle}</span>
              </label>
              <label className={styles.toggleRow} htmlFor={`${baseId}-miss`}>
                <input
                  id={`${baseId}-miss`}
                  type="checkbox"
                  checked={sim.params.missingStamp}
                  onChange={e =>
                    setSim(prev =>
                      updateParams(prev, {missingStamp: e.target.checked}),
                    )
                  }
                />
                <span>{t.missingStampToggle}</span>
              </label>
              <label className={styles.toggleRow} htmlFor={`${baseId}-ack`}>
                <input
                  id={`${baseId}-ack`}
                  type="checkbox"
                  checked={sim.params.operatorAck}
                  onChange={e =>
                    setSim(prev =>
                      updateParams(prev, {operatorAck: e.target.checked}),
                    )
                  }
                />
                <span>{t.operatorAckToggle}</span>
              </label>
              <label className={styles.toggleRow} htmlFor={`${baseId}-reuse`}>
                <input
                  id={`${baseId}-reuse`}
                  type="checkbox"
                  checked={sim.params.reuseIdempotencyKey}
                  onChange={e =>
                    setSim(prev =>
                      updateParams(prev, {
                        reuseIdempotencyKey: e.target.checked,
                      }),
                    )
                  }
                />
                <span>{t.reuseKeyToggle}</span>
              </label>
            </div>
            <p className={styles.inlineNote}>{t.resetEstopNote}</p>
          </div>

          <div className={styles.viewportCol}>
            <div className={styles.viewportHeader}>
              <h4 className={styles.panelTitle}>{t.svgTitle}</h4>
              <span className={styles.targetCodeBadge}>
                {targetInside.ok ? 'OK' : targetInside.reason}
              </span>
            </div>
            <div className={styles.svgFrame}>
              <svg
                className={styles.workspaceSvg}
                viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
                role="img"
                aria-label={t.svgAriaLabel}
                onClick={handleSvgClick}>
                <defs>
                  <pattern
                    id={`${baseId}-hatch`}
                    width="8"
                    height="8"
                    patternTransform="rotate(45 0 0)"
                    patternUnits="userSpaceOnUse">
                    <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="8"
                      className={styles.hatchLine}
                    />
                  </pattern>
                </defs>

                {/* Grid lines */}
                {gridXs.map(gx => (
                  <g key={`gx-${gx}`}>
                    <line
                      x1={wx(gx)}
                      y1={PAD_T}
                      x2={wx(gx)}
                      y2={VIEW_H - PAD_B}
                      className={styles.gridLine}
                    />
                    <text
                      x={wx(gx)}
                      y={VIEW_H - 12}
                      textAnchor="middle"
                      className={styles.axisLabel}>
                      {gx.toFixed(2)}
                    </text>
                  </g>
                ))}
                {gridYs.map(gy => (
                  <g key={`gy-${gy}`}>
                    <line
                      x1={PAD_L}
                      y1={wy(gy)}
                      x2={VIEW_W - PAD_R}
                      y2={wy(gy)}
                      className={styles.gridLine}
                    />
                    <text
                      x={PAD_L - 8}
                      y={wy(gy) + 4}
                      textAnchor="end"
                      className={styles.axisLabel}>
                      {gy.toFixed(2)}
                    </text>
                  </g>
                ))}

                {/* Valid workspace rectangle [0.15,0.65] x [-0.35,0.35] */}
                <rect
                  x={wx(WORKSPACE_ENVELOPE.xRange[0])}
                  y={wy(WORKSPACE_ENVELOPE.yRange[1])}
                  width={
                    (WORKSPACE_ENVELOPE.xRange[1] -
                      WORKSPACE_ENVELOPE.xRange[0]) *
                    SCALE_X
                  }
                  height={
                    (WORKSPACE_ENVELOPE.yRange[1] -
                      WORKSPACE_ENVELOPE.yRange[0]) *
                    SCALE_Y
                  }
                  className={styles.workspaceRect}
                  rx="4"
                />

                {/* Keepout zone: camera_pillar */}
                <rect
                  x={wx(CAMERA_PILLAR.xRange[0])}
                  y={wy(CAMERA_PILLAR.yRange[1])}
                  width={
                    (CAMERA_PILLAR.xRange[1] - CAMERA_PILLAR.xRange[0]) * SCALE_X
                  }
                  height={
                    (CAMERA_PILLAR.yRange[1] - CAMERA_PILLAR.yRange[0]) * SCALE_Y
                  }
                  fill={`url(#${baseId}-hatch)`}
                  className={styles.keepoutRect}
                  rx="2"
                />
                <text
                  x={wx((CAMERA_PILLAR.xRange[0] + CAMERA_PILLAR.xRange[1]) / 2)}
                  y={wy(-0.285) + 3}
                  textAnchor="middle"
                  className={styles.keepoutText}>
                  pillar
                </text>

                {/* Placement bin zone */}
                <circle
                  cx={binX}
                  cy={binY}
                  r={PLACE_TOLERANCE_M * METER_SCALE}
                  className={styles.binZone}
                />
                <text
                  x={binX}
                  y={binY - PLACE_TOLERANCE_M * METER_SCALE - 6}
                  textAnchor="middle"
                  className={styles.objLabel}>
                  bin
                </text>

                {/* Motion trail */}
                {sim.trail.length > 1 && (
                  <polyline points={trailPoints} className={styles.trailLine} />
                )}

                {/* Dynamic braking safety halo */}
                <circle
                  cx={eeX}
                  cy={eeY}
                  r={stopRadiusPx}
                  className={`${styles.haloStop} ${styles[`halo_${haloTone}`]}`}
                />
                <circle
                  cx={eeX}
                  cy={eeY}
                  r={clearRadiusPx}
                  className={`${styles.haloClear} ${styles[`haloClear_${haloTone}`]}`}
                />

                {/* Vector to target */}
                <line
                  x1={eeX}
                  y1={eeY}
                  x2={tgtX}
                  y2={tgtY}
                  className={
                    targetInside.ok
                      ? styles.targetVector
                      : styles.targetVectorDanger
                  }
                />

                {/* Drifted observation ghost cube */}
                {hasDriftMarker && (
                  <rect
                    x={driftObjX - 8}
                    y={driftObjY - 8}
                    width="16"
                    height="16"
                    rx="2"
                    className={styles.driftGhost}
                  />
                )}

                {/* True target cube */}
                <rect
                  x={objX - 9}
                  y={objY - 9}
                  width="18"
                  height="18"
                  rx="3"
                  className={styles.cubeRect}
                />

                {/* Target crosshair */}
                <g
                  className={
                    targetInside.ok
                      ? styles.targetCross
                      : styles.targetCrossDanger
                  }>
                  <circle cx={tgtX} cy={tgtY} r="7" />
                  <line x1={tgtX - 11} y1={tgtY} x2={tgtX + 11} y2={tgtY} />
                  <line x1={tgtX} y1={tgtY - 11} x2={tgtX} y2={tgtY + 11} />
                </g>

                {/* End-effector + gripper jaws */}
                <g transform={`translate(${eeX}, ${eeY})`}>
                  <circle
                    r="11"
                    className={
                      sim.estopLatched
                        ? styles.eeDanger
                        : sim.unknownState
                          ? styles.eeWarn
                          : styles.eeBody
                    }
                  />
                  <line
                    x1={-jawOffsetPx}
                    y1="-8"
                    x2={-jawOffsetPx}
                    y2="8"
                    className={styles.gripperJaw}
                  />
                  <line
                    x1={jawOffsetPx}
                    y1="-8"
                    x2={jawOffsetPx}
                    y2="8"
                    className={styles.gripperJaw}
                  />
                </g>

                {/* Axis names */}
                <text
                  x={VIEW_W - PAD_R}
                  y={VIEW_H - 2}
                  textAnchor="end"
                  className={styles.axisName}>
                  x (m)
                </text>
                <text
                  x={PAD_L - 8}
                  y={14}
                  textAnchor="end"
                  className={styles.axisName}>
                  y (m)
                </text>
              </svg>
            </div>

            <div className={styles.legendRow}>
              <span>
                <i className={`${styles.swatch} ${styles.swatchWorkspace}`} />
                {t.legendWorkspace}
              </span>
              <span>
                <i className={`${styles.swatch} ${styles.swatchKeepout}`} />
                {t.legendKeepout}
              </span>
              <span>
                <i className={`${styles.swatch} ${styles.swatchBin}`} />
                {t.legendBin}
              </span>
              <span>
                <i className={`${styles.swatch} ${styles.swatchCube}`} />
                {t.legendCube}
              </span>
              <span>
                <i className={`${styles.swatch} ${styles.swatchHalo}`} />
                {t.legendHalo}
              </span>
              <span>
                <i className={`${styles.swatch} ${styles.swatchTarget}`} />
                {t.legendTarget}
              </span>
              <span>
                <i className={`${styles.swatch} ${styles.swatchDrift}`} />
                {t.legendDrift}
              </span>
            </div>
            <p className={styles.svgHint}>{t.svgHint}</p>

            {/* Telemetry strip */}
            <dl className={styles.telemetryGrid}>
              <div>
                <dt>{t.metricDClear}</dt>
                <dd className={styles.num}>{fmt(brake.dClearM, 3)} m</dd>
              </div>
              <div>
                <dt>{t.metricEffTau}</dt>
                <dd className={styles.num}>{fmt(brake.effTauS, 2)} s</dd>
              </div>
              <div>
                <dt>{t.metricVBrake}</dt>
                <dd className={styles.num}>{fmt(brake.vBrakeBoundMps, 3)} m/s</dd>
              </div>
              <div>
                <dt>{t.metricVCap}</dt>
                <dd className={styles.num}>{fmt(brake.vCapMps, 3)} m/s</dd>
              </div>
              <div>
                <dt>{t.metricDStop}</dt>
                <dd
                  className={`${styles.num} ${brake.dStopCmdM > brake.dClearM ? styles.valWarn : ''}`}>
                  {fmt(brake.dStopCmdM, 3)} m
                </dd>
              </div>
              <div>
                <dt>{t.metricVersion}</dt>
                <dd className={styles.num}>v{sim.stateVersion}</dd>
              </div>
              <div>
                <dt>{t.metricClock}</dt>
                <dd
                  className={`${styles.num} ${watchdogGap > SAFETY_DEFAULTS.watchdogTimeoutS ? styles.valDanger : ''}`}>
                  {fmt(sim.t, 2)} / {fmt(watchdogGap, 2)} s
                </dd>
              </div>
              <div>
                <dt>{t.metricClamps}</dt>
                <dd className={styles.num}>
                  {sim.brakeClampEvents} / {sim.replayedCount}
                </dd>
              </div>
              <div>
                <dt>{t.metricMaxSpeed}</dt>
                <dd className={styles.num}>{fmt(sim.maxSpeedMps, 3)} m/s</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* MCP Tool direct-call buttons grouped by side_effect_class */}
        <section className={styles.toolsSection}>
          <div className={styles.toolsHeader}>
            <h4 className={styles.panelTitle}>
              <Terminal size={15} aria-hidden="true" />
              {t.toolsHeading}
            </h4>
            <span className={styles.keyChip}>
              idempotency_key: {sim.lastIdempotencyKey}
            </span>
          </div>
          <div className={styles.toolGroups}>
            {TOOL_GROUPS.map(group => (
              <div
                key={group.key}
                className={`${styles.toolGroup} ${styles[`group_${group.key}`]}`}>
                <span className={styles.groupLabel}>
                  {groupLabels[group.key]}
                </span>
                <div className={styles.toolBtnRow}>
                  {group.tools.map(tool => {
                    const spec = TOOL_SPECS[tool];
                    return (
                      <button
                        key={tool}
                        type="button"
                        className={`${styles.toolBtn} ${spec.safetyBypass ? styles.toolBtnBypass : ''}`}
                        onClick={() => handleTool(tool)}>
                        <span>{t.tools[tool]}</span>
                        {!spec.cachePolicy && (
                          <span className={styles.cacheTag}>no-cache</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Dual-frame TemporalVerifier state machine bar */}
        <section
          className={styles.verifierSection}
          aria-live="polite"
          aria-atomic="true">
          <div className={styles.verifierHeader}>
            <h4 className={styles.panelTitle}>
              <Activity size={15} aria-hidden="true" />
              {t.verifierHeading}
            </h4>
            <div className={styles.budgetRow}>
              <span className={styles.budgetChip}>
                {t.budgetRetry}:{' '}
                <strong className={styles.num}>
                  {sim.retryCount}/{VERIFIER_DEFAULTS.maxRetries}
                </strong>
              </span>
              <span className={styles.budgetChip}>
                {t.budgetRecover}:{' '}
                <strong className={styles.num}>
                  {sim.recoverCount}/{VERIFIER_DEFAULTS.maxRecovers}
                </strong>
              </span>
              <span
                className={`${styles.budgetChip} ${sim.unknownState ? styles.chipWarn : ''}`}>
                {t.latchUnknown}:{' '}
                <strong>{sim.unknownState ? t.stateOn : t.stateOff}</strong>
              </span>
              <span
                className={`${styles.budgetChip} ${sim.estopLatched ? styles.chipDanger : ''}`}>
                {t.latchEstop}:{' '}
                <strong>{sim.estopLatched ? t.stateOn : t.stateOff}</strong>
              </span>
            </div>
          </div>

          <div className={styles.framesGrid}>
            <FrameCard label={t.framePrevLabel} obs={prevObs} t={t} />
            <FrameCard label={t.frameCurrLabel} obs={latestObs} t={t} />
            <div className={styles.verdictCard}>
              <div className={styles.verdictFlow} role="status">
                {VERDICT_ORDER.map(verdict => (
                  <span
                    key={verdict}
                    className={`${styles.verdictPill} ${
                      sim.lastDecision.verdict === verdict
                        ? styles[`verdictActive_${verdict}`]
                        : ''
                    }`}>
                    {t.verdicts[verdict]}
                  </span>
                ))}
              </div>
              <dl className={styles.verdictMeta}>
                <div>
                  <dt>{t.verdictLabel}</dt>
                  <dd>{t.verdicts[sim.lastDecision.verdict]}</dd>
                </div>
                <div>
                  <dt>{t.reasonLabel}</dt>
                  <dd className={styles.monoText}>{sim.lastDecision.reason}</dd>
                </div>
                <div>
                  <dt>{t.recoveryLabel}</dt>
                  <dd className={styles.monoText}>
                    {sim.lastDecision.recoveryAction ?? t.noneText}
                  </dd>
                </div>
              </dl>
              <div className={styles.checksGrid}>
                {checkItems.map(item => (
                  <span
                    key={item.label}
                    className={`${styles.checkPill} ${item.ok ? styles.checkOk : styles.checkFail}`}>
                    {item.ok ? '✓' : '×'} {item.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Receipt Audit Log Table */}
        <section className={styles.logSection}>
          <h4 className={styles.panelTitle}>
            <PauseCircle size={15} aria-hidden="true" />
            {t.logHeading}
          </h4>
          {sim.receipts.length === 0 ? (
            <p className={styles.logEmpty}>{t.logEmpty}</p>
          ) : (
            <div
              className={styles.logScroll}
              tabIndex={0}
              role="region"
              aria-label={t.logHeading}>
              <table className={styles.logTable}>
                <thead>
                  <tr>
                    <th>{t.colSeq}</th>
                    <th>{t.colTool}</th>
                    <th>{t.colKey}</th>
                    <th>{t.colSideEffect}</th>
                    <th>{t.colCache}</th>
                    <th>{t.colReplayed}</th>
                    <th>{t.colStatus}</th>
                    <th>{t.colVersion}</th>
                    <th>{t.colStamp}</th>
                    <th>{t.colReason}</th>
                  </tr>
                </thead>
                <tbody>
                  {sim.receipts.map(row => (
                    <tr key={`${row.index}-${row.idempotencyKey}-${row.tool}`}>
                      <td className={styles.num}>{row.index}</td>
                      <td className={styles.monoText}>{t.tools[row.tool]}</td>
                      <td className={styles.monoText}>{row.idempotencyKey}</td>
                      <td>
                        <span
                          className={`${styles.seTag} ${styles[`se_${row.sideEffectClass}`]}`}>
                          {t.sideEffects[row.sideEffectClass]}
                        </span>
                      </td>
                      <td className={styles.monoText}>
                        {row.cached ? t.boolTrue : t.boolFalse}
                      </td>
                      <td
                        className={`${styles.monoText} ${row.replayed ? styles.valWarn : ''}`}>
                        {row.replayed ? t.boolTrue : t.boolFalse}
                      </td>
                      <td>
                        <span
                          className={`${styles.statusTag} ${styles[`st_${row.status}`]}`}>
                          {t.statuses[row.status]}
                        </span>
                      </td>
                      <td className={styles.num}>
                        {row.stateVersionBefore}→{row.stateVersionAfter}
                      </td>
                      <td className={styles.num}>
                        {row.frameAgeS === null
                          ? row.tStamp === null
                            ? '-'
                            : fmt(row.tStamp, 2)
                          : `${fmt(row.frameAgeS, 2)} s`}
                      </td>
                      <td className={styles.monoText}>{row.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </figure>
  );
}
