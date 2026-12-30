import React, {useId, useMemo, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Gauge,
  RotateCcw,
  ShieldCheck,
  Sliders,
  TrendingDown,
} from 'lucide-react';
import {sysidPlaygroundText} from './messages';
import {
  EXPERIMENT_NAMES,
  KAPPA_WARN_THRESHOLD,
  createPresetParams,
  evaluatePlaygroundSnapshot,
  getExperimentConfig,
  type ExperimentName,
  type InteractiveErrorSnapshot,
  type InteractiveSnapshot,
  type PlaygroundParams,
  type SysIdFit,
  type WaveformPoint,
} from './simulation';
import styles from './styles.module.css';

// Shared SVG dimensions
const W = 640;

// Chart (a): Parameter estimation bars
const A_H = 216;
const A_PAD_L = 86;
const A_PAD_R = 148;
const A_PLOT_W = W - A_PAD_L - A_PAD_R;

// Chart (b): Delay sweep RMSE valley
const B_H = 248;
const B_PAD_L = 54;
const B_PAD_R = 26;
const B_PAD_T = 32;
const B_PAD_B = 38;
const B_PLOT_W = W - B_PAD_L - B_PAD_R;
const B_PLOT_H = B_H - B_PAD_T - B_PAD_B;

// Chart (c): Log condition number kappa gauge
const C_H = 148;
const C_PAD_L = 22;
const C_PAD_R = 22;
const C_BAR_W = W - C_PAD_L - C_PAD_R;

// Chart (d): Closed-loop tracking waveform
const D_H = 248;
const D_PAD_L = 52;
const D_PAD_R = 24;
const D_PAD_T = 32;
const D_PAD_B = 36;
const D_PLOT_W = W - D_PAD_L - D_PAD_R;
const D_PLOT_H = D_H - D_PAD_T - D_PAD_B;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

/** Monospace pill width estimator for 9px labels across CJK and ASCII characters. */
export function estimateSvgPillWidth(label: string): number {
  let w = 0;
  for (const ch of label) {
    const code = ch.charCodeAt(0);
    w += code > 0x2e7f ? 9.8 : 5.8;
  }
  return Math.max(44, Math.ceil(w + 16));
}

function clampPillCenterX(cx: number, pillW: number, minX: number, maxX: number): number {
  const half = pillW * 0.5;
  return clamp(cx, minX + half + 2, maxX - half - 2);
}

interface PillSpec {
  readonly id: string;
  readonly label: string;
  readonly rawX: number;
  readonly rawY: number;
  readonly w: number;
  readonly h: number;
  readonly bgCls: string;
  readonly textCls: string;
}

interface PlacedPill extends PillSpec {
  readonly x: number;
  readonly y: number;
}

function placePillsNonOverlapping(
  specs: readonly PillSpec[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): PlacedPill[] {
  const placed: PlacedPill[] = [];
  const padGap = 4;
  for (const spec of specs) {
    const x = clampPillCenterX(spec.rawX, spec.w, minX, maxX);
    let y = clamp(spec.rawY, minY + spec.h * 0.5 + 1, maxY - spec.h * 0.5 - 1);
    for (let attempt = 0; attempt < 10; attempt++) {
      const hit = placed.find(p => {
        const dx = Math.abs(x - p.x);
        const dy = Math.abs(y - p.y);
        return dx < (spec.w + p.w) * 0.5 + padGap && dy < (spec.h + p.h) * 0.5 + padGap;
      });
      if (!hit) break;
      const pushUp = hit.y - (hit.h + spec.h) * 0.5 - padGap;
      const pushDown = hit.y + (hit.h + spec.h) * 0.5 + padGap;
      if (pushUp >= minY + spec.h * 0.5 + 1) {
        y = pushUp;
      } else if (pushDown <= maxY - spec.h * 0.5 - 1) {
        y = pushDown;
      } else {
        y = clamp(pushDown, minY + spec.h * 0.5 + 1, maxY - spec.h * 0.5 - 1);
        break;
      }
    }
    placed.push({...spec, x, y});
  }
  return placed;
}

function fmtSignedPct(v: number): string {
  const sign = v >= 0 ? '+' : '';
  return `${sign}${v.toFixed(1)}%`;
}

function diamondPath(cx: number, cy: number, r = 5.5): string {
  return `M ${cx.toFixed(1)} ${(cy - r).toFixed(1)} L ${(cx + r).toFixed(1)} ${cy.toFixed(1)} L ${cx.toFixed(1)} ${(cy + r).toFixed(1)} L ${(cx - r).toFixed(1)} ${cy.toFixed(1)} Z`;
}

function polylineWave(
  pts: readonly WaveformPoint[],
  pick: (p: WaveformPoint) => number,
  sx: (t: number) => number,
  sy: (y: number) => number,
): string {
  return pts.map(p => `${sx(p.t).toFixed(1)},${sy(pick(p)).toFixed(1)}`).join(' ');
}

export default function SysidActuatorPlayground(): React.JSX.Element {
  const t = sysidPlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const diagPanelId = `${baseId}-diag-panel`;

  const [preset, setPreset] = useState<ExperimentName>('delay_mismatch');
  const [params, setParams] = useState<PlaygroundParams>(() =>
    createPresetParams('delay_mismatch'),
  );
  const [waveMode, setWaveMode] = useState<'step' | 'holdout'>('step');
  const [inspectedDelay, setInspectedDelay] = useState<number | null>(null);
  const [diagOpen, setDiagOpen] = useState<boolean>(false);

  const baseCfg = useMemo(() => getExperimentConfig(preset), [preset]);
  const isPoor = baseCfg.excitationKind === 'poor';
  const snap = useMemo(() => evaluatePlaygroundSnapshot(params), [params]);
  const okSnap = snap.ok ? (snap as InteractiveSnapshot) : null;
  const errSnap = snap.ok ? null : (snap as InteractiveErrorSnapshot);

  const handleSelectPreset = (next: ExperimentName) => {
    setPreset(next);
    setParams(createPresetParams(next));
    setInspectedDelay(null);
  };

  const updateParam = <K extends keyof PlaygroundParams>(
    key: K,
    value: PlaygroundParams[K],
  ) => {
    setInspectedDelay(null);
    setParams(prev => ({...prev, [key]: value}));
  };

  const lambdaVal = Math.pow(10, params.ridgeLambdaExp);

  // Top-level badge
  const isError = !snap.ok;
  const isCalibrated = snap.ok && snap.result.calibrated;
  const badgeCls = isError || !isCalibrated ? styles.badgeDanger : styles.badgeSuccess;
  const badgeLabel = isError
    ? t.badgeError
    : isCalibrated
      ? t.badgeCalibrated
      : t.badgeRefused;

  // Render controls column (shared between ok & error states)
  const renderControls = () => (
    <div className={styles.controlsCol}>
      <h4 className={styles.panelTitle}>
        <Sliders size={15} aria-hidden="true" />
        {t.paramsHeading}
      </h4>

      <div className={styles.sliderList}>
        <div className={styles.sliderRow}>
          <div className={styles.sliderHead}>
            <label htmlFor={`${baseId}-delay`}>{t.delayLabel}</label>
            <span className={styles.sliderValue}>
              {params.delayTicks} ({(params.delayTicks * baseCfg.dt * 1000).toFixed(1)} ms)
            </span>
          </div>
          <input
            id={`${baseId}-delay`}
            type="range"
            min={0}
            max={baseCfg.dMax}
            step={1}
            value={params.delayTicks}
            onChange={e => updateParam('delayTicks', Number(e.target.value))}
          />
          <p className={styles.fieldHint}>
            {t.delayHint
              .replace('{d}', String(params.delayTicks))
              .replace('{ms}', (params.delayTicks * baseCfg.dt * 1000).toFixed(1))}
          </p>
        </div>

        <div className={styles.sliderRow}>
          <div className={styles.sliderHead}>
            <label htmlFor={`${baseId}-tc`}>{t.coulombLabel}</label>
            <span className={styles.sliderValue}>{params.coulombFriction.toFixed(2)} N·m</span>
          </div>
          <input
            id={`${baseId}-tc`}
            type="range"
            min={0.05}
            max={1.2}
            step={0.01}
            value={params.coulombFriction}
            onChange={e => updateParam('coulombFriction', Number(e.target.value))}
          />
        </div>

        <div className={styles.sliderRow}>
          <div className={styles.sliderHead}>
            <label htmlFor={`${baseId}-lam`}>{t.lambdaLabel}</label>
            <span className={styles.sliderValue}>{lambdaVal.toExponential(1)}</span>
          </div>
          <input
            id={`${baseId}-lam`}
            type="range"
            min={-9}
            max={0}
            step={0.5}
            value={params.ridgeLambdaExp}
            onChange={e => updateParam('ridgeLambdaExp', Number(e.target.value))}
          />
          <p className={styles.fieldHint}>{t.lambdaHint}</p>
        </div>

        <div className={styles.sliderRow}>
          <div className={styles.sliderHead}>
            <label htmlFor={`${baseId}-amp`}>
              {isPoor ? t.ampPoorLabel : t.ampRichLabel}
            </label>
            <span className={styles.sliderValue}>
              {isPoor ? `${params.excitationAmp.toFixed(3)} rad` : `${params.excitationAmp.toFixed(2)}×`}
            </span>
          </div>
          <input
            id={`${baseId}-amp`}
            type="range"
            min={isPoor ? 0.0 : 0.3}
            max={isPoor ? 0.25 : 1.8}
            step={isPoor ? 0.001 : 0.05}
            value={params.excitationAmp}
            onChange={e => updateParam('excitationAmp', Number(e.target.value))}
          />
          <p className={styles.fieldHint}>{isPoor ? t.ampPoorHint : t.ampRichHint}</p>
        </div>
      </div>

      <div className={styles.toggleBlock}>
        <label className={styles.toggleRow} htmlFor={`${baseId}-mask`}>
          <input
            id={`${baseId}-mask`}
            type="checkbox"
            checked={params.excludeSaturated}
            onChange={e => updateParam('excludeSaturated', e.target.checked)}
          />
          <span>{t.maskToggleLabel}</span>
        </label>
        <p className={styles.fieldHint}>{t.maskToggleHint}</p>
      </div>

      <div className={styles.sumBox}>
        <span>{t.runtimeSummaryLabel}</span>
        <code>
          {okSnap
            ? t.runtimeSatFmt
                .replace('{sat}', String(okSnap.result.idSaturatedCount))
                .replace('{total}', String(okSnap.result.config.nIdSteps))
                .replace('{pct}', (okSnap.result.idSaturationRatio * 100).toFixed(1))
                .replace('{excl}', String(okSnap.idExcludedAtSelected))
                .replace('{used}', String(okSnap.result.selectedFit.nSamplesUsed))
                .replace('{win}', String(okSnap.result.selectedFit.nWindowTicks))
            : `${errSnap!.idSaturatedCount}/${errSnap!.config.nIdSteps} (${(errSnap!.idSaturationRatio * 100).toFixed(1)}%)`}
        </code>
      </div>

      {okSnap && okSnap.result.warningCodes.length > 0 && (
        <div className={styles.warnBadgeRow} role="status" aria-live="polite">
          {okSnap.result.warningCodes.map(code => (
            <span
              key={code}
              className={`${styles.stateBadge} ${
                code === 'SATURATION_DETECTED' ? styles.badgeWarn : styles.badgeDanger
              }`}>
              <AlertTriangle size={13} aria-hidden="true" />
              {t.warningLabels[code]}
            </span>
          ))}
        </div>
      )}
    </div>
  );

  // Build visualization content when okSnap is present
  const renderCharts = () => {
    if (!okSnap) {
      const err = errSnap!;
      return (
        <div className={styles.viewportCol}>
          <div className={`${styles.alertBanner} ${styles.alertDanger}`} role="alert">
            <AlertOctagon size={16} aria-hidden="true" />
            <div>
              <strong>{err.errorCode}</strong>
              {' — '}
              <span>{t.errorLabels[err.errorCode]}</span>
            </div>
          </div>
          <p className={styles.inspectMeta}>{err.errorMessage}</p>
        </div>
      );
    }

    const {result, naiveFixedD0, unmaskedAtSelected, unmaskedSweep, stepWaveform, holdoutWaveform} =
      okSnap;
    const sf = result.selectedFit;
    const tp = result.config.trueParams;
    const init = result.config.initialGuess;
    const hasHighKappa = sf.conditionNumber > KAPPA_WARN_THRESHOLD;
    const hasSaturation = result.idSaturatedCount > 0;
    const showD0Diamond = sf.delayTicks !== 0;
    const showUnmaskedDiamond =
      params.excludeSaturated && hasSaturation && unmaskedAtSelected.nExcludedSaturated === 0;

    // Verdict banner
    const bannerCls = isCalibrated ? styles.alertSuccess : styles.alertDanger;
    const verdictTitle = isCalibrated ? t.verdictCalibratedTitle : t.verdictRefusedTitle;
    const verdictBody = isCalibrated
      ? t.verdictCalibratedBody
          .replace('{dhat}', String(sf.delayTicks))
          .replace('{dtrue}', String(tp.delayTicks))
          .replace('{kappa}', sf.conditionNumber.toFixed(2))
          .replace('{ered}', fmtSignedPct(-result.holdout.energyReductionPct))
          .replace('{qred}', fmtSignedPct(-result.holdout.trackingRmseReductionPct))
      : !sf.rawPhysicallyValid
        ? t.verdictRefusedUnphysicalBody
        : t.verdictRefusedKappaBody
            .replace('{kappa}', sf.conditionNumber.toFixed(2))
            .replace('{rmse}', sf.residualRmse.toFixed(5));

    // =========================================================================
    // Chart (a): Normalized (J, b, tau_c) parameter estimates vs truth
    // =========================================================================
    const paramRows = [
      {
        key: 'J',
        label: 'J (kg·m²)',
        truth: tp.inertia,
        est: sf.inertiaHat,
        init: init[0],
        d0: naiveFixedD0.inertiaHat,
        unmasked: unmaskedAtSelected.inertiaHat,
        errPct: result.paramRelErrors.inertia * 100,
        valid: sf.inertiaHat > 0,
        digits: 5,
      },
      {
        key: 'b',
        label: 'b (N·m·s/rad)',
        truth: tp.viscousDamping,
        est: sf.dampingHat,
        init: init[1],
        d0: naiveFixedD0.dampingHat,
        unmasked: unmaskedAtSelected.dampingHat,
        errPct: result.paramRelErrors.viscousDamping * 100,
        valid: sf.dampingHat >= 0,
        digits: 4,
      },
      {
        key: 'tc',
        label: 'τ_c (N·m)',
        truth: tp.coulombFriction,
        est: sf.coulombHat,
        init: init[2],
        d0: naiveFixedD0.coulombHat,
        unmasked: unmaskedAtSelected.coulombHat,
        errPct: result.paramRelErrors.coulombFriction * 100,
        valid: sf.coulombHat >= 0,
        digits: 4,
      },
    ];

    const ratios = paramRows.flatMap(r => [
      r.truth > 0 ? r.est / r.truth : 0,
      r.truth > 0 ? r.init / r.truth : 0,
      showD0Diamond && r.truth > 0 ? r.d0 / r.truth : 1,
      showUnmaskedDiamond && r.truth > 0 ? r.unmasked / r.truth : 1,
    ]);
    const minRatio = Math.min(0, ...ratios);
    const maxRatio = Math.max(1.6, ...ratios) * 1.08;
    const xRatioMin = minRatio < 0 ? Math.min(-0.4, minRatio * 1.15) : 0;
    const xRatioSpan = Math.max(1.0, maxRatio - xRatioMin);
    const ax = (r: number) => A_PAD_L + clamp((r - xRatioMin) / xRatioSpan, 0, 1) * A_PLOT_W;
    const axZero = ax(0);
    const axTruth = ax(1);

    // =========================================================================
    // Chart (b): Delay sweep RMSE valley
    // =========================================================================
    const allSweepRmses = [
      ...result.delaySweep.map(item => item.residualRmse),
      ...(unmaskedSweep ? unmaskedSweep.map(item => item.residualRmse) : []),
    ];
    const bMaxRmse = Math.max(0.05, ...allSweepRmses) * 1.18;
    const bx = (d: number) => B_PAD_L + (d / Math.max(1, result.config.dMax)) * B_PLOT_W;
    const by = (val: number) => B_PAD_T + B_PLOT_H - clamp(val / bMaxRmse, 0, 1) * B_PLOT_H;
    const mainLinePts = result.delaySweep
      .map(item => `${bx(item.delayTicks).toFixed(1)},${by(item.residualRmse).toFixed(1)}`)
      .join(' ');
    const unmaskedLinePts = unmaskedSweep
      ? unmaskedSweep
          .map(item => `${bx(item.delayTicks).toFixed(1)},${by(item.residualRmse).toFixed(1)}`)
          .join(' ')
      : '';

    const activeInspectFit: SysIdFit =
      result.delaySweep.find(item => item.delayTicks === inspectedDelay) ?? sf;

    const bPillSpecs: PillSpec[] = [
      {
        id: 'opt',
        label: t.chartBPillOpt.replace('{d}', String(sf.delayTicks)),
        rawX: bx(sf.delayTicks),
        rawY: by(sf.residualRmse) - 20,
        w: estimateSvgPillWidth(t.chartBPillOpt.replace('{d}', String(sf.delayTicks))),
        h: 18,
        bgCls: isCalibrated ? styles.pillBgInfo : styles.pillBgDanger,
        textCls: isCalibrated ? styles.pillTextInfo : styles.pillTextDanger,
      },
    ];
    if (tp.delayTicks !== sf.delayTicks) {
      const trueLabel = t.chartBPillTrue.replace('{d}', String(tp.delayTicks));
      bPillSpecs.push({
        id: 'true',
        label: trueLabel,
        rawX: bx(tp.delayTicks),
        rawY: B_PAD_T + 12,
        w: estimateSvgPillWidth(trueLabel),
        h: 18,
        bgCls: styles.pillBgNeutral,
        textCls: styles.pillTextNeutral,
      });
    }
    if (showD0Diamond) {
      const d0Label = t.chartBPillD0;
      bPillSpecs.push({
        id: 'd0',
        label: d0Label,
        rawX: bx(0),
        rawY: by(naiveFixedD0.residualRmse) - 18,
        w: estimateSvgPillWidth(d0Label),
        h: 18,
        bgCls: styles.pillBgWarn,
        textCls: styles.pillTextWarn,
      });
    }
    if (unmaskedSweep) {
      const uAtSel = unmaskedSweep[sf.delayTicks];
      const uLabel = t.chartBPillUnmasked.replace('{d}', String(sf.delayTicks));
      bPillSpecs.push({
        id: 'unmasked',
        label: uLabel,
        rawX: bx(sf.delayTicks),
        rawY: by(uAtSel.residualRmse) - 18,
        w: estimateSvgPillWidth(uLabel),
        h: 18,
        bgCls: styles.pillBgDanger,
        textCls: styles.pillTextDanger,
      });
    }
    const bPills = placePillsNonOverlapping(
      bPillSpecs,
      B_PAD_L,
      W - B_PAD_R,
      6,
      B_PAD_T + B_PLOT_H - 6,
    );

    const bYTicks = [0, 0.25, 0.5, 0.75, 1].map(f => f * bMaxRmse);

    // =========================================================================
    // Chart (c): Log kappa gauge [1, 1000]
    // =========================================================================
    const kMinLog = 0; // 1
    const kMaxLog = 3; // 1000
    const kx = (kappa: number) => {
      const lv = Math.log10(Math.max(1, kappa));
      return C_PAD_L + clamp((lv - kMinLog) / (kMaxLog - kMinLog), 0, 1) * C_BAR_W;
    };
    const kappaWarnX = kx(KAPPA_WARN_THRESHOLD);
    const kappaBarW = Math.max(4, kx(sf.conditionNumber) - C_PAD_L);
    const kappaPillLabel = `κ = ${sf.conditionNumber > 9999 ? sf.conditionNumber.toExponential(1) : sf.conditionNumber.toFixed(2)}`;
    const kappaPillW = estimateSvgPillWidth(kappaPillLabel);
    const warnPillW = estimateSvgPillWidth(t.chartCWarnPill);
    const kappaBarCls =
      sf.conditionNumber > KAPPA_WARN_THRESHOLD
        ? styles.barDanger
        : sf.conditionNumber > 15
          ? styles.barWarn
          : styles.barSafe;
    const cPills = placePillsNonOverlapping(
      [
        {
          id: 'kval',
          label: kappaPillLabel,
          rawX: W - C_PAD_R - kappaPillW * 0.5,
          rawY: 20,
          w: kappaPillW,
          h: 18,
          bgCls: hasHighKappa ? styles.pillBgDanger : styles.pillBgSuccess,
          textCls: hasHighKappa ? styles.pillTextDanger : styles.pillTextSuccess,
        },
        {
          id: 'kwarn',
          label: t.chartCWarnPill,
          rawX: kappaWarnX,
          rawY: 94,
          w: warnPillW,
          h: 18,
          bgCls: styles.pillBgDanger,
          textCls: styles.pillTextDanger,
        },
      ],
      C_PAD_L,
      W - C_PAD_R,
      6,
      108,
    );

    // =========================================================================
    // Chart (d): Closed-loop PD + FF tracking waveform
    // =========================================================================
    const activeWave = waveMode === 'step' ? stepWaveform : holdoutWaveform;
    const dMinQ = Math.min(
      ...activeWave.points.map(p => Math.min(p.qRef, p.qBefore, p.qAfter)),
      -0.08,
    );
    const dMaxQ = Math.max(
      ...activeWave.points.map(p => Math.max(p.qRef, p.qBefore, p.qAfter)),
      0.2,
    );
    const dPadQ = Math.max(0.08, (dMaxQ - dMinQ) * 0.14);
    const yLo = dMinQ - dPadQ;
    const yHi = dMaxQ + dPadQ;
    const dx = (timeS: number) =>
      D_PAD_L + clamp(timeS / Math.max(0.1, activeWave.durationS), 0, 1) * D_PLOT_W;
    const dy = (q: number) =>
      D_PAD_T + D_PLOT_H - clamp((q - yLo) / Math.max(1e-6, yHi - yLo), 0, 1) * D_PLOT_H;

    const dPillsBeforeLabel = t.chartDPillBefore.replace(
      '{v}',
      activeWave.qRmseBefore.toFixed(4),
    );
    const dPillsAfterLabel = t.chartDPillAfter.replace(
      '{v}',
      activeWave.qRmseAfter.toFixed(4),
    );
    const dPills = placePillsNonOverlapping(
      [
        {
          id: 'before',
          label: dPillsBeforeLabel,
          rawX: W - D_PAD_R - estimateSvgPillWidth(dPillsBeforeLabel) * 0.5 - 4,
          rawY: 16,
          w: estimateSvgPillWidth(dPillsBeforeLabel),
          h: 18,
          bgCls: styles.pillBgWarn,
          textCls: styles.pillTextWarn,
        },
        {
          id: 'after',
          label: dPillsAfterLabel,
          rawX: D_PAD_L + estimateSvgPillWidth(dPillsAfterLabel) * 0.5 + 4,
          rawY: 16,
          w: estimateSvgPillWidth(dPillsAfterLabel),
          h: 18,
          bgCls: isCalibrated ? styles.pillBgInfo : styles.pillBgDanger,
          textCls: isCalibrated ? styles.pillTextInfo : styles.pillTextDanger,
        },
      ],
      D_PAD_L,
      W - D_PAD_R,
      4,
      D_PAD_T + 8,
    );

    const dXTicks = [0, 0.25, 0.5, 0.75, 1].map(f => f * activeWave.durationS);
    const dYTicks = [0, 0.25, 0.5, 0.75, 1].map(f => yLo + f * (yHi - yLo));

    return (
      <div className={styles.viewportCol}>
        {/* Live Verdict Banner */}
        <div className={`${styles.alertBanner} ${bannerCls}`} role="status" aria-live="polite">
          {isCalibrated ? (
            <ShieldCheck size={16} aria-hidden="true" />
          ) : (
            <AlertOctagon size={16} aria-hidden="true" />
          )}
          <div>
            <strong>{verdictTitle}</strong>
            {' — '}
            <span>{verdictBody}</span>
          </div>
        </div>

        {/* 6 KPI Summary Cards */}
        <dl className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <dt>{t.kpiDelayLabel}</dt>
            <dd className={sf.delayTicks === tp.delayTicks ? styles.valSafe : styles.valDanger}>
              {sf.delayTicks} / {tp.delayTicks}
              <span className={styles.kpiSub}>
                {t.kpiDelaySub.replace('{ms}', (sf.delayTicks * result.config.dt * 1000).toFixed(1))}
              </span>
            </dd>
          </div>
          <div className={styles.kpiCard}>
            <dt>{t.kpiRmseLabel}</dt>
            <dd>
              {sf.residualRmse.toFixed(5)} N·m
              <span className={styles.kpiSub}>
                {t.kpiRmseSub
                  .replace('{used}', String(sf.nSamplesUsed))
                  .replace('{win}', String(sf.nWindowTicks))}
              </span>
            </dd>
          </div>
          <div className={styles.kpiCard}>
            <dt>{t.kpiKappaLabel}</dt>
            <dd className={hasHighKappa ? styles.valDanger : styles.valSafe}>
              {sf.conditionNumber > 9999
                ? sf.conditionNumber.toExponential(2)
                : sf.conditionNumber.toFixed(3)}
              <span className={styles.kpiSub}>
                {hasHighKappa ? t.kpiKappaWarnSub : t.kpiKappaOkSub}
              </span>
            </dd>
          </div>
          <div className={styles.kpiCard}>
            <dt>{t.kpiRawLabel}</dt>
            <dd className={sf.rawPhysicallyValid ? styles.valSafe : styles.valDanger}>
              {sf.rawPhysicallyValid ? t.kpiRawValid : t.kpiRawInvalid}
              <span className={styles.kpiSub}>{t.kpiRawSub}</span>
            </dd>
          </div>
          <div className={styles.kpiCard}>
            <dt>{t.kpiHoldoutEnergyLabel}</dt>
            <dd className={result.holdout.energyReductionPct > 50 ? styles.valSafe : styles.valWarn}>
              {fmtSignedPct(-result.holdout.energyReductionPct)}
              <span className={styles.kpiSub}>
                {result.holdout.residualEnergyBefore.toFixed(2)} →{' '}
                {result.holdout.residualEnergyAfter.toFixed(2)}
              </span>
            </dd>
          </div>
          <div className={styles.kpiCard}>
            <dt>{t.kpiHoldoutQLabel}</dt>
            <dd
              className={
                result.holdout.trackingRmseReductionPct > 50 ? styles.valSafe : styles.valDanger
              }>
              {fmtSignedPct(-result.holdout.trackingRmseReductionPct)}
              <span className={styles.kpiSub}>
                {result.holdout.trackingQRmseBefore.toFixed(4)} →{' '}
                {result.holdout.trackingQRmseAfter.toFixed(4)} rad
              </span>
            </dd>
          </div>
        </dl>

        {/* Chart (a): Parameter Estimation Bars */}
        <div className={styles.chartBlock}>
          <div className={styles.chartHeader}>
            <h4 className={styles.panelTitle}>
              <BarChart3 size={15} aria-hidden="true" />
              {t.chartAHeading}
            </h4>
            <span className={styles.tagPill}>{t.chartABadge}</span>
          </div>
          <div className={styles.svgFrame}>
            <svg
              className={styles.sceneSvg}
              viewBox={`0 0 ${W} ${A_H}`}
              role="group"
              aria-labelledby={`${baseId}-a-title ${baseId}-a-desc`}>
              <title id={`${baseId}-a-title`}>{t.chartATitle}</title>
              <desc id={`${baseId}-a-desc`}>{t.chartADesc}</desc>

              {/* Background grid & axis ticks */}
              {[0, 0.5, 1.0, 1.5].filter(v => v >= xRatioMin && v <= xRatioMin + xRatioSpan).map(v => (
                <g key={v}>
                  <line
                    x1={ax(v)}
                    y1={24}
                    x2={ax(v)}
                    y2={182}
                    className={Math.abs(v - 1.0) < 1e-6 ? styles.refLine : styles.gridLine}
                  />
                  <text x={ax(v)} y={197} textAnchor="middle" className={styles.axisLabel}>
                    {v.toFixed(1)}×
                  </text>
                </g>
              ))}
              {xRatioMin < 0 && (
                <line x1={axZero} y1={24} x2={axZero} y2={182} className={styles.axisLine} />
              )}

              {/* Param rows */}
              {paramRows.map((row, idx) => {
                const cy = 54 + idx * 52;
                const barY = cy - 11;
                const barH = 22;
                const rEst = row.truth > 0 ? row.est / row.truth : 0;
                const rInit = row.truth > 0 ? row.init / row.truth : 0;
                const rD0 = row.truth > 0 ? row.d0 / row.truth : 0;
                const rUn = row.truth > 0 ? row.unmasked / row.truth : 0;
                const xEst = ax(rEst);
                const xStart = Math.min(axZero, xEst);
                const barW = Math.max(2, Math.abs(xEst - axZero));
                const barCls = !row.valid
                  ? styles.barDanger
                  : row.errPct <= 5
                    ? styles.barInfo
                    : row.errPct <= 25
                      ? styles.barWarn
                      : styles.barDanger;
                const pillText = `${row.est.toFixed(row.digits)} (${row.errPct.toFixed(1)}%)`;
                const pillW = estimateSvgPillWidth(pillText);

                return (
                  <g key={row.key}>
                    <text x={A_PAD_L - 8} y={cy + 4} textAnchor="end" className={styles.svgHeading}>
                      {row.label}
                    </text>
                    <rect
                      x={A_PAD_L}
                      y={barY}
                      width={A_PLOT_W}
                      height={barH}
                      rx={4}
                      className={styles.trackBg}
                    />
                    <rect x={xStart} y={barY} width={barW} height={barH} rx={4} className={barCls} />
                    {/* CAD initial guess tick */}
                    <line
                      x1={ax(rInit)}
                      y1={barY - 4}
                      x2={ax(rInit)}
                      y2={barY + barH + 4}
                      className={styles.initTick}
                    />
                    {/* Optional baseline diamonds */}
                    {showD0Diamond && (
                      <path d={diamondPath(ax(rD0), cy, 5.5)} className={styles.markerD0} />
                    )}
                    {showUnmaskedDiamond && (
                      <path d={diamondPath(ax(rUn), cy - 8, 5.5)} className={styles.markerUnmasked} />
                    )}
                    {/* Right value pill */}
                    <rect
                      x={W - 10 - pillW}
                      y={cy - 9}
                      width={pillW}
                      height={18}
                      rx={9}
                      className={
                        !row.valid
                          ? styles.pillBgDanger
                          : row.errPct <= 5
                            ? styles.pillBgSuccess
                            : styles.pillBgWarn
                      }
                    />
                    <text
                      x={W - 10 - pillW * 0.5}
                      y={cy + 3.2}
                      textAnchor="middle"
                      className={
                        !row.valid
                          ? styles.pillTextDanger
                          : row.errPct <= 5
                            ? styles.pillTextSuccess
                            : styles.pillTextWarn
                      }>
                      {pillText}
                    </text>
                  </g>
                );
              })}

              {/* Top truth marker label */}
              <text x={axTruth} y={16} textAnchor="middle" className={styles.svgSub}>
                1.00×
              </text>
            </svg>
          </div>
          <div className={styles.legendRow}>
            <span>
              <span className={`${styles.swatch} ${styles.swatchEst}`} />
              {t.chartALegendEst}
            </span>
            <span>
              <span className={`${styles.swatch} ${styles.swatchTruth}`} />
              {t.chartALegendTruth}
            </span>
            <span>
              <span className={`${styles.swatch} ${styles.swatchInit}`} />
              {t.chartALegendInit}
            </span>
            {showD0Diamond && (
              <span>
                <span className={`${styles.swatch} ${styles.swatchD0}`} />
                {t.chartALegendD0}
              </span>
            )}
            {showUnmaskedDiamond && (
              <span>
                <span className={`${styles.swatch} ${styles.swatchUnmasked}`} />
                {t.chartALegendUnmasked}
              </span>
            )}
          </div>
        </div>

        {/* Chart (b): Delay sweep RMSE valley */}
        <div className={styles.chartBlock}>
          <div className={styles.chartHeader}>
            <h4 className={styles.panelTitle}>
              <TrendingDown size={15} aria-hidden="true" />
              {t.chartBHeading}
            </h4>
            <span className={styles.tagPill}>{t.chartBBadge}</span>
          </div>
          <div className={styles.svgFrame}>
            <svg
              className={styles.sceneSvg}
              viewBox={`0 0 ${W} ${B_H}`}
              role="group"
              aria-labelledby={`${baseId}-b-title ${baseId}-b-desc`}>
              <title id={`${baseId}-b-title`}>{t.chartBTitle}</title>
              <desc id={`${baseId}-b-desc`}>{t.chartBDesc}</desc>

              {/* Y grid */}
              {bYTicks.map((val, i) => (
                <g key={i}>
                  <line
                    x1={B_PAD_L}
                    y1={by(val)}
                    x2={W - B_PAD_R}
                    y2={by(val)}
                    className={i === 0 ? styles.axisLine : styles.gridLine}
                  />
                  <text
                    x={B_PAD_L - 6}
                    y={by(val) + 3}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    {val.toFixed(2)}
                  </text>
                </g>
              ))}

              {/* X ticks */}
              {result.delaySweep.map(item => (
                <text
                  key={item.delayTicks}
                  x={bx(item.delayTicks)}
                  y={B_H - 16}
                  textAnchor="middle"
                  className={styles.axisLabel}>
                  d={item.delayTicks} ({(item.delayTicks * result.config.dt * 1000).toFixed(0)}ms)
                </text>
              ))}

              {/* True delay vertical marker */}
              <line
                x1={bx(tp.delayTicks)}
                y1={B_PAD_T}
                x2={bx(tp.delayTicks)}
                y2={B_PAD_T + B_PLOT_H}
                className={styles.refLine}
              />

              {/* Unmasked overlay curve */}
              {unmaskedSweep && (
                <polyline points={unmaskedLinePts} className={styles.curveUnmasked} />
              )}

              {/* Main RMSE valley */}
              <polyline points={mainLinePts} className={styles.curveMain} />

              {/* Interactive nodes */}
              {result.delaySweep.map(item => {
                const cx = bx(item.delayTicks);
                const cy = by(item.residualRmse);
                const isBest = item.delayTicks === sf.delayTicks;
                return (
                  <g
                    key={item.delayTicks}
                    className={styles.nodeHit}
                    role="button"
                    tabIndex={0}
                    aria-label={`d=${item.delayTicks}, RMSE=${item.residualRmse.toFixed(5)}`}
                    onClick={() => setInspectedDelay(item.delayTicks)}
                    onFocus={() => setInspectedDelay(item.delayTicks)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setInspectedDelay(item.delayTicks);
                      }
                    }}>
                    <circle cx={cx} cy={cy} r={11} fill="transparent" />
                    <circle cx={cx} cy={cy} r={9} className={styles.nodeFocus} />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isBest ? 6 : 4.2}
                      className={
                        isBest
                          ? isCalibrated
                            ? styles.nodeBest
                            : styles.nodeBestWarn
                          : styles.nodeDefault
                      }
                    />
                  </g>
                );
              })}

              {/* Non-overlapping pills */}
              {bPills.map(pill => (
                <g key={pill.id}>
                  <rect
                    x={pill.x - pill.w * 0.5}
                    y={pill.y - pill.h * 0.5}
                    width={pill.w}
                    height={pill.h}
                    rx={9}
                    className={pill.bgCls}
                  />
                  <text
                    x={pill.x}
                    y={pill.y + 3.2}
                    textAnchor="middle"
                    className={pill.textCls}>
                    {pill.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <div className={styles.legendRow}>
            <span>
              <span className={`${styles.swatch} ${styles.swatchLineAfter}`} />
              {t.chartBLegendMain}
            </span>
            {unmaskedSweep && (
              <span>
                <span className={`${styles.swatch} ${styles.swatchLineDanger}`} />
                {t.chartBLegendUnmasked}
              </span>
            )}
            <span>
              <span className={`${styles.swatch} ${styles.swatchLineRef}`} />
              {t.chartBLegendTrueD}
            </span>
            <span>
              <span className={`${styles.swatch} ${styles.swatchEst}`} />
              {t.chartBLegendOpt}
            </span>
          </div>
          <p className={styles.inspectMeta}>
            {inspectedDelay === null
              ? t.chartBInspectHint
              : t.chartBInspectFmt
                  .replace('{d}', String(activeInspectFit.delayTicks))
                  .replace(
                    '{ms}',
                    (activeInspectFit.delayTicks * result.config.dt * 1000).toFixed(1),
                  )
                  .replace('{j}', activeInspectFit.inertiaHat.toFixed(5))
                  .replace('{b}', activeInspectFit.dampingHat.toFixed(5))
                  .replace('{tc}', activeInspectFit.coulombHat.toFixed(5))
                  .replace('{rmse}', activeInspectFit.residualRmse.toFixed(5))
                  .replace('{kappa}', activeInspectFit.conditionNumber.toFixed(2))
                  .replace('{valid}', String(activeInspectFit.rawPhysicallyValid))}
          </p>
        </div>

        {/* Chart (c): Condition Number Log Gauge */}
        <div className={styles.chartBlock}>
          <div className={styles.chartHeader}>
            <h4 className={styles.panelTitle}>
              <Gauge size={15} aria-hidden="true" />
              {t.chartCHeading}
            </h4>
            <span className={styles.tagPill}>{t.chartCBadge}</span>
          </div>
          <div className={styles.svgFrame}>
            <svg
              className={styles.sceneSvg}
              viewBox={`0 0 ${W} ${C_H}`}
              role="group"
              aria-labelledby={`${baseId}-c-title ${baseId}-c-desc`}>
              <title id={`${baseId}-c-title`}>{t.chartCTitle}</title>
              <desc id={`${baseId}-c-desc`}>{t.chartCDesc}</desc>

              <text x={C_PAD_L} y={24} className={styles.svgHeading}>
                {t.chartCGaugeLabel}
              </text>

              <rect
                x={C_PAD_L}
                y={36}
                width={C_BAR_W}
                height={22}
                rx={6}
                className={styles.trackBg}
              />
              <rect
                x={C_PAD_L}
                y={36}
                width={kappaBarW}
                height={22}
                rx={6}
                className={kappaBarCls}
              />

              {/* Threshold kappa = 30.0 */}
              <line x1={kappaWarnX} y1={31} x2={kappaWarnX} y2={66} className={styles.limitLine} />

              {/* Log ticks */}
              {[1, 3, 10, 30, 100, 300, 1000].map(val => (
                <text
                  key={val}
                  x={kx(val)}
                  y={72}
                  textAnchor="middle"
                  className={styles.axisLabel}>
                  {val}
                </text>
              ))}

              {/* Pills */}
              {cPills.map(pill => (
                <g key={pill.id}>
                  <rect
                    x={pill.x - pill.w * 0.5}
                    y={pill.y - pill.h * 0.5}
                    width={pill.w}
                    height={pill.h}
                    rx={9}
                    className={pill.bgCls}
                  />
                  <text
                    x={pill.x}
                    y={pill.y + 3.2}
                    textAnchor="middle"
                    className={pill.textCls}>
                    {pill.label}
                  </text>
                </g>
              ))}

              {/* Gram eigenvalues line */}
              <text x={C_PAD_L} y={128} className={styles.svgSub}>
                {`${t.chartCEigLabel}[${sf.gramEigenvalues[0].toFixed(5)}, ${sf.gramEigenvalues[1].toFixed(4)}, ${sf.gramEigenvalues[2].toFixed(4)}]`}
              </text>
            </svg>
          </div>
        </div>

        {/* Chart (d): Closed-loop PD + FF tracking waveforms */}
        <div className={styles.chartBlock}>
          <div className={styles.chartHeader}>
            <h4 className={styles.panelTitle}>
              <Activity size={15} aria-hidden="true" />
              {t.chartDHeading}
            </h4>
            <div className={styles.segmentedRow2} role="group" aria-label={t.chartDHeading}>
              <button
                type="button"
                className={styles.segBtn}
                aria-pressed={waveMode === 'step'}
                onClick={() => setWaveMode('step')}>
                {t.waveStepBtn}
              </button>
              <button
                type="button"
                className={styles.segBtn}
                aria-pressed={waveMode === 'holdout'}
                onClick={() => setWaveMode('holdout')}>
                {t.waveHoldoutBtn}
              </button>
            </div>
          </div>
          <div className={styles.svgFrame}>
            <svg
              className={styles.sceneSvg}
              viewBox={`0 0 ${W} ${D_H}`}
              role="group"
              aria-labelledby={`${baseId}-d-title ${baseId}-d-desc`}>
              <title id={`${baseId}-d-title`}>{t.chartDTitle}</title>
              <desc id={`${baseId}-d-desc`}>{t.chartDDesc}</desc>

              {/* Y grid */}
              {dYTicks.map((v, i) => (
                <g key={i}>
                  <line
                    x1={D_PAD_L}
                    y1={dy(v)}
                    x2={W - D_PAD_R}
                    y2={dy(v)}
                    className={i === 0 ? styles.axisLine : styles.gridLine}
                  />
                  <text x={D_PAD_L - 6} y={dy(v) + 3} textAnchor="end" className={styles.axisLabel}>
                    {v.toFixed(2)}
                  </text>
                </g>
              ))}

              {/* X ticks */}
              {dXTicks.map((timeS, i) => (
                <text
                  key={i}
                  x={dx(timeS)}
                  y={D_H - 14}
                  textAnchor="middle"
                  className={styles.axisLabel}>
                  {timeS.toFixed(1)}s
                </text>
              ))}

              {/* Curves */}
              <polyline
                points={polylineWave(activeWave.points, p => p.qRef, dx, dy)}
                className={styles.curveRef}
              />
              <polyline
                points={polylineWave(activeWave.points, p => p.qBefore, dx, dy)}
                className={styles.curveBefore}
              />
              <polyline
                points={polylineWave(activeWave.points, p => p.qAfter, dx, dy)}
                className={styles.curveAfter}
              />

              {/* Pills */}
              {dPills.map(pill => (
                <g key={pill.id}>
                  <rect
                    x={pill.x - pill.w * 0.5}
                    y={pill.y - pill.h * 0.5}
                    width={pill.w}
                    height={pill.h}
                    rx={9}
                    className={pill.bgCls}
                  />
                  <text
                    x={pill.x}
                    y={pill.y + 3.2}
                    textAnchor="middle"
                    className={pill.textCls}>
                    {pill.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <div className={styles.legendRow}>
            <span>
              <span className={`${styles.swatch} ${styles.swatchLineRef}`} />
              {t.chartDLegendRef}
            </span>
            <span>
              <span className={`${styles.swatch} ${styles.swatchLineBefore}`} />
              {t.chartDLegendBefore}
            </span>
            <span>
              <span className={`${styles.swatch} ${styles.swatchLineAfter}`} />
              {t.chartDLegendAfter}
            </span>
          </div>
          <p className={styles.inspectMeta}>
            {t.chartDMetaFmt
              .replace('{qb}', activeWave.qRmseBefore.toFixed(5))
              .replace('{qa}', activeWave.qRmseAfter.toFixed(5))
              .replace('{pct}', fmtSignedPct(-activeWave.qReductionPct))
              .replace('{dqb}', activeWave.dqRmseBefore.toFixed(4))
              .replace('{dqa}', activeWave.dqRmseAfter.toFixed(4))}
            {' · '}
            {waveMode === 'step' ? t.chartDStepNote : t.chartDHoldoutNote}
          </p>
        </div>
      </div>
    );
  };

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
          <span className={`${styles.stateBadge} ${badgeCls}`} role="status" aria-live="polite">
            {isCalibrated ? (
              <ShieldCheck size={15} aria-hidden="true" />
            ) : (
              <AlertOctagon size={15} aria-hidden="true" />
            )}
            {badgeLabel}
          </span>
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Presets */}
        <section className={styles.presetSection} aria-label={t.presetsRegionLabel}>
          <div className={styles.presetTopRow}>
            <span className={styles.sectionLabel}>{t.presetsLabel}</span>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => handleSelectPreset(preset)}>
              <RotateCcw size={15} aria-hidden="true" />
              {t.resetPreset}
            </button>
          </div>
          <div className={styles.presetGrid} role="group" aria-label={t.presetsLabel}>
            {EXPERIMENT_NAMES.map(name => (
              <button
                key={name}
                type="button"
                className={styles.presetBtn}
                aria-pressed={preset === name}
                onClick={() => handleSelectPreset(name)}>
                {t.presets[name]}
              </button>
            ))}
          </div>
          <p className={styles.presetHint}>{t.presetHints[preset]}</p>
        </section>

        {/* Main 2-column Workspace */}
        <div className={styles.workspaceGrid}>
          {renderControls()}
          {renderCharts()}
        </div>

        {/* Collapsible full sweep table */}
        {okSnap && (
          <div className={styles.cardPanel}>
            <button
              type="button"
              className={styles.diagToggle}
              aria-expanded={diagOpen}
              aria-controls={diagPanelId}
              onClick={() => setDiagOpen(prev => !prev)}>
              <span>{t.diagTitle}</span>
              <span className={styles.diagToggleMeta}>
                {diagOpen ? t.diagHide : t.diagShow}
                {diagOpen ? (
                  <ChevronUp size={15} aria-hidden="true" />
                ) : (
                  <ChevronDown size={15} aria-hidden="true" />
                )}
              </span>
            </button>
            {diagOpen && (
              <div className={styles.diagBody} id={diagPanelId}>
                <div className={styles.tableScroll}>
                  <table className={styles.diagTable}>
                    <thead>
                      <tr>
                        <th>{t.diagColD}</th>
                        <th>{t.diagColMs}</th>
                        <th>J_hat</th>
                        <th>b_hat</th>
                        <th>τ_c_hat</th>
                        <th>RMSE</th>
                        <th>κ</th>
                        <th>{t.diagColUsed}</th>
                        <th>{t.diagColValid}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {okSnap.result.delaySweep.map(item => (
                        <tr
                          key={item.delayTicks}
                          className={
                            item.delayTicks === okSnap.result.selectedFit.delayTicks
                              ? styles.diagRowBest
                              : undefined
                          }>
                          <td>
                            {item.delayTicks === okSnap.result.selectedFit.delayTicks ? '* ' : ''}
                            {item.delayTicks}
                          </td>
                          <td>{(item.delayTicks * okSnap.result.config.dt * 1000).toFixed(1)}</td>
                          <td>{item.inertiaHat.toFixed(5)}</td>
                          <td>{item.dampingHat.toFixed(5)}</td>
                          <td>{item.coulombHat.toFixed(5)}</td>
                          <td>{item.residualRmse.toFixed(5)}</td>
                          <td>{item.conditionNumber.toFixed(3)}</td>
                          <td>
                            {item.nSamplesUsed} / {item.nExcludedSaturated}
                          </td>
                          <td>{String(item.rawPhysicallyValid)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className={styles.baseNote}>
                  {t.diagBaseHeading}
                  {t.baselineD0Label} → J={okSnap.naiveFixedD0.inertiaHat.toFixed(5)}, b=
                  {okSnap.naiveFixedD0.dampingHat.toFixed(5)}, τ_c=
                  {okSnap.naiveFixedD0.coulombHat.toFixed(5)}, RMSE=
                  {okSnap.naiveFixedD0.residualRmse.toFixed(5)}
                  {' | '}
                  {t.baselineUnmaskedLabel} → J={okSnap.unmaskedAtSelected.inertiaHat.toFixed(5)}, b=
                  {okSnap.unmaskedAtSelected.dampingHat.toFixed(5)}, τ_c=
                  {okSnap.unmaskedAtSelected.coulombHat.toFixed(5)}, RMSE=
                  {okSnap.unmaskedAtSelected.residualRmse.toFixed(5)}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </figure>
  );
}
