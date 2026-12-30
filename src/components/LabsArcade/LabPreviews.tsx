import React from 'react';
import type {LabId} from './data';
import styles from './styles.module.css';

interface PreviewProps {
  id: LabId;
}

const FRAME = {
  viewBox: '0 0 240 128',
  className: styles.previewSvg,
  'aria-hidden': true as const,
  focusable: 'false' as const,
};

function GridBg({stroke = 'var(--lab-grid)'}: {stroke?: string}) {
  return (
    <g stroke={stroke} strokeWidth="0.75" opacity="0.9">
      <line x1="0" y1="32" x2="240" y2="32" />
      <line x1="0" y1="64" x2="240" y2="64" />
      <line x1="0" y1="96" x2="240" y2="96" />
      <line x1="48" y1="0" x2="48" y2="128" />
      <line x1="96" y1="0" x2="96" y2="128" />
      <line x1="144" y1="0" x2="144" y2="128" />
      <line x1="192" y1="0" x2="192" y2="128" />
    </g>
  );
}

export function LabPreview({id}: PreviewProps): React.JSX.Element {
  switch (id) {
    case 'simulation-lab':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Isometric floor grid */}
          <polygon points="120,108 32,76 120,44 208,76" fill="var(--lab-soft-blue)" stroke="var(--lab-blue)" strokeWidth="1.2" opacity="0.85" />
          <line x1="76" y1="60" x2="164" y2="92" stroke="var(--lab-blue)" strokeWidth="0.8" opacity="0.45" />
          <line x1="164" y1="60" x2="76" y2="92" stroke="var(--lab-blue)" strokeWidth="0.8" opacity="0.45" />
          {/* Humanoid silhouette */}
          <g transform="translate(88 22)">
            <circle cx="0" cy="8" r="6" fill="var(--lab-blue)" />
            <rect x="-8" y="17" width="16" height="22" rx="4" fill="var(--lab-blue)" />
            <line x1="-10" y1="21" x2="-17" y2="38" stroke="var(--lab-ink)" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="10" y1="21" x2="18" y2="34" stroke="var(--lab-ink)" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="-4" y1="39" x2="-9" y2="62" stroke="var(--lab-ink)" strokeWidth="3.6" strokeLinecap="round" />
            <line x1="4" y1="39" x2="10" y2="62" stroke="var(--lab-ink)" strokeWidth="3.6" strokeLinecap="round" />
          </g>
          {/* Quadruped silhouette */}
          <g transform="translate(154 58)">
            <rect x="-18" y="0" width="36" height="12" rx="5" fill="var(--lab-amber)" />
            <circle cx="19" cy="4" r="4" fill="var(--lab-ink)" />
            <line x1="-12" y1="12" x2="-17" y2="28" stroke="var(--lab-ink)" strokeWidth="2.8" strokeLinecap="round" />
            <line x1="-4" y1="12" x2="-1" y2="28" stroke="var(--lab-ink)" strokeWidth="2.8" strokeLinecap="round" />
            <line x1="8" y1="12" x2="12" y2="28" stroke="var(--lab-ink)" strokeWidth="2.8" strokeLinecap="round" />
            <line x1="15" y1="12" x2="21" y2="26" stroke="var(--lab-ink)" strokeWidth="2.8" strokeLinecap="round" />
          </g>
          {/* Impulse arrow */}
          <g className={styles.animShift}>
            <line x1="30" y1="44" x2="68" y2="44" stroke="var(--lab-danger)" strokeWidth="2.5" strokeLinecap="round" />
            <polyline points="61,38 70,44 61,50" fill="none" stroke="var(--lab-danger)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <circle cx="186" cy="24" r="10" fill="none" stroke="var(--lab-green)" strokeWidth="1.8" strokeDasharray="4 3" className={styles.animSpin} style={{transformOrigin: '186px 24px'}} />
          <circle cx="186" cy="24" r="3" fill="var(--lab-green)" />
        </svg>
      );

    case 'rua-safety':
      return (
        <svg {...FRAME}>
          <GridBg />
          <rect x="26" y="20" width="124" height="88" rx="10" fill="var(--lab-soft-orange)" stroke="var(--lab-orange)" strokeWidth="1.5" strokeDasharray="5 4" />
          <circle cx="118" cy="54" r="16" fill="var(--lab-soft-danger)" stroke="var(--lab-danger)" strokeWidth="1.6" />
          <path d="M 42 86 Q 76 74 96 58" fill="none" stroke="var(--lab-green)" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M 96 58 Q 108 50 116 54" fill="none" stroke="var(--lab-danger)" strokeWidth="2" strokeDasharray="3 3" />
          <circle cx="96" cy="58" r="5" fill="var(--lab-green)" />
          <circle cx="42" cy="86" r="5" fill="var(--lab-ink)" />
          {/* Shield icon */}
          <path d="M188 30 L212 39 L212 62 C212 79 200 92 188 98 C176 92 164 79 164 62 L164 39 Z" fill="var(--lab-soft-orange)" stroke="var(--lab-orange)" strokeWidth="2" />
          <polyline points="178,63 185,71 199,55" fill="none" stroke="var(--lab-orange)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'cbf-safety-filter':
      return (
        <svg {...FRAME}>
          <GridBg />
          <circle cx="102" cy="64" r="24" fill="var(--lab-soft-danger)" stroke="var(--lab-danger)" strokeWidth="2" />
          <circle cx="102" cy="64" r="34" fill="none" stroke="var(--lab-danger)" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.7" />
          {/* Half-space barrier tangent */}
          <line x1="128" y1="18" x2="150" y2="110" stroke="var(--lab-blue)" strokeWidth="2" />
          {/* Nominal unsafe vector */}
          <line x1="138" y1="64" x2="108" y2="64" stroke="var(--lab-danger)" strokeWidth="2.2" strokeDasharray="3 3" />
          {/* Projected safe vector */}
          <line x1="138" y1="64" x2="178" y2="34" stroke="var(--lab-green)" strokeWidth="2.8" strokeLinecap="round" />
          <polyline points="170,33 179,33 176,42" fill="none" stroke="var(--lab-green)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="138" cy="64" r="5" fill="var(--lab-ink)" />
          <text x="184" y="34" fontSize="11" fontWeight="700" fill="var(--lab-green)" fontFamily="monospace">u*</text>
          <text x="155" y="106" fontSize="11" fontWeight="700" fill="var(--lab-blue)" fontFamily="monospace">h=0</text>
        </svg>
      );

    case 'safety-envelope':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Braking envelope curve */}
          <path d="M 32 96 L 106 96 L 178 46 L 208 32" fill="none" stroke="var(--lab-orange)" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M 32 96 L 106 96 L 160 72 L 208 60" fill="none" stroke="var(--lab-green)" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="32" y1="96" x2="210" y2="96" stroke="var(--lab-muted)" strokeWidth="1.2" />
          <line x1="32" y1="22" x2="32" y2="96" stroke="var(--lab-muted)" strokeWidth="1.2" />
          {/* Hazard ceiling */}
          <line x1="32" y1="42" x2="210" y2="42" stroke="var(--lab-danger)" strokeWidth="1.5" strokeDasharray="4 4" />
          {/* Nested capsule rings */}
          <rect x="44" y="32" width="44" height="44" rx="22" fill="var(--lab-soft-amber)" stroke="var(--lab-amber)" strokeWidth="1.4" opacity="0.7" />
          <circle cx="66" cy="54" r="10" fill="var(--lab-amber)" />
          <text x="188" y="36" fontSize="10" fontWeight="700" fill="var(--lab-danger)" fontFamily="monospace">F</text>
        </svg>
      );

    case 'async-rua-latency':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Hazard trigger & wall reference line */}
          <line x1="92" y1="16" x2="92" y2="112" stroke="var(--lab-danger)" strokeWidth="1.6" strokeDasharray="4 3" />
          {/* Lane A: Serial blocking long coast + overshoot */}
          <rect x="26" y="24" width="188" height="18" rx="4" fill="var(--lab-soft-danger)" stroke="var(--lab-danger)" strokeWidth="1" opacity="0.5" />
          <rect x="28" y="27" width="64" height="12" rx="2.5" fill="var(--lab-blue)" />
          <rect x="92" y="27" width="96" height="12" rx="2" fill="var(--lab-danger)" />
          <rect x="188" y="27" width="20" height="12" rx="2" fill="var(--lab-amber)" />
          {/* Lane B: Offloaded serial medium coast */}
          <rect x="26" y="55" width="188" height="18" rx="4" fill="var(--lab-soft-blue)" stroke="var(--lab-blue)" strokeWidth="1" opacity="0.5" />
          <rect x="28" y="58" width="64" height="12" rx="2.5" fill="var(--lab-blue)" />
          <rect x="92" y="58" width="42" height="12" rx="2" fill="var(--lab-orange)" />
          <rect x="134" y="58" width="20" height="12" rx="2" fill="var(--lab-amber)" />
          {/* Lane C: Flash async QuickSpotter bypass stop */}
          <rect x="26" y="86" width="188" height="18" rx="4" fill="var(--lab-soft-green)" stroke="var(--lab-green)" strokeWidth="1.2" />
          <rect x="28" y="89" width="64" height="12" rx="2.5" fill="var(--lab-blue)" />
          <rect x="92" y="89" width="10" height="12" rx="2" fill="var(--lab-green)" />
          <rect x="102" y="89" width="20" height="12" rx="2" fill="var(--lab-amber)" />
          <circle cx="102" cy="95" r="4.5" fill="var(--lab-green)" stroke="var(--lab-panel)" strokeWidth="1.4" />
          {/* Pure ASCII telemetry tags */}
          <text x="132" y="99" fontSize="9.5" fontWeight="700" fill="var(--lab-green)" fontFamily="monospace">QS 0.08s</text>
          <text x="96" y="20" fontSize="9" fontWeight="700" fill="var(--lab-danger)" fontFamily="monospace">t=0.5s</text>
        </svg>
      );

    case 'action-chunking':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Shaded horizon blocks */}
          <rect x="28" y="24" width="60" height="80" rx="6" fill="var(--lab-soft-violet)" opacity="0.65" />
          <rect x="88" y="24" width="60" height="80" rx="6" fill="var(--lab-soft-blue)" opacity="0.55" />
          <rect x="148" y="24" width="60" height="80" rx="6" fill="var(--lab-soft-violet)" opacity="0.45" />
          {/* Naive hard switch jump */}
          <polyline points="28,84 88,52 88,78 148,42 148,66 208,36" fill="none" stroke="var(--lab-danger)" strokeWidth="1.8" strokeDasharray="4 3" />
          {/* Smooth RTC curve */}
          <path d="M 28 84 C 58 70, 74 58, 92 58 C 118 58, 128 48, 152 46 C 178 44, 190 40, 208 36" fill="none" stroke="var(--lab-violet)" strokeWidth="3" strokeLinecap="round" className={styles.animDash} strokeDasharray="18 6" />
          <circle cx="88" cy="58" r="4.5" fill="var(--lab-violet)" />
          <circle cx="148" cy="46" r="4.5" fill="var(--lab-violet)" />
          <text x="34" y="36" fontSize="10" fontWeight="700" fill="var(--lab-violet)" fontFamily="monospace">s</text>
          <text x="95" y="36" fontSize="10" fontWeight="700" fill="var(--lab-blue)" fontFamily="monospace">d</text>
        </svg>
      );

    case 'tri-rate-timeline':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* 1 Hz lane */}
          <rect x="26" y="24" width="188" height="16" rx="4" fill="var(--lab-soft-violet)" stroke="var(--lab-violet)" strokeWidth="1.2" />
          <rect x="34" y="27" width="84" height="10" rx="3" fill="var(--lab-violet)" />
          <rect x="130" y="27" width="76" height="10" rx="3" fill="var(--lab-violet)" opacity="0.65" />
          {/* 50 Hz lane */}
          <rect x="26" y="56" width="188" height="16" rx="4" fill="var(--lab-soft-blue)" stroke="var(--lab-blue)" strokeWidth="1.2" />
          {[32, 60, 88, 116, 144, 172, 198].map((x) => (
            <rect key={x} x={x} y="59" width="20" height="10" rx="2" fill="var(--lab-blue)" opacity={x === 144 ? 0.45 : 0.9} />
          ))}
          {/* 500 Hz lane */}
          <rect x="26" y="88" width="188" height="16" rx="4" fill="var(--lab-soft-green)" stroke="var(--lab-green)" strokeWidth="1.2" />
          {Array.from({length: 18}, (_, idx) => (
            <rect key={idx} x={31 + idx * 10} y="91" width="6" height="10" rx="1.5" fill="var(--lab-green)" />
          ))}
          {/* Sync playhead */}
          <line x1="126" y1="14" x2="126" y2="114" stroke="var(--lab-amber)" strokeWidth="2" strokeDasharray="3 2" className={styles.animPulse} />
        </svg>
      );

    case 'rekep-constraint':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Obstacle disc */}
          <circle cx="122" cy="64" r="24" fill="var(--lab-soft-danger)" stroke="var(--lab-danger)" strokeWidth="1.8" />
          {/* Rejected tunneling chord */}
          <line x1="42" y1="70" x2="200" y2="58" stroke="var(--lab-danger)" strokeWidth="1.6" strokeDasharray="4 4" opacity="0.8" />
          {/* Safe curved multi-init path */}
          <path d="M 42 70 Q 122 10 200 58" fill="none" stroke="var(--lab-violet)" strokeWidth="2.8" strokeLinecap="round" />
          {/* Keypoint nodes */}
          <circle cx="42" cy="70" r="6" fill="var(--lab-ink)" />
          <circle cx="122" cy="24" r="5" fill="var(--lab-violet)" />
          <circle cx="200" cy="58" r="6" fill="var(--lab-green)" />
          <circle cx="82" cy="40" r="3" fill="var(--lab-violet)" opacity="0.6" />
          <circle cx="162" cy="37" r="3" fill="var(--lab-violet)" opacity="0.6" />
        </svg>
      );

    case 'lipm-balance':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Support foot polygon */}
          <rect x="84" y="100" width="54" height="10" rx="3" fill="var(--lab-soft-blue)" stroke="var(--lab-blue)" strokeWidth="1.6" />
          {/* Ground line */}
          <line x1="22" y1="105" x2="218" y2="105" stroke="var(--lab-muted)" strokeWidth="1.4" />
          {/* Tilted pendulum rod */}
          <line x1="112" y1="100" x2="146" y2="34" stroke="var(--lab-ink)" strokeWidth="3.2" strokeLinecap="round" />
          {/* CoM mass */}
          <circle cx="146" cy="34" r="11" fill="var(--lab-blue)" />
          {/* Capture Point projection */}
          <line x1="146" y1="34" x2="178" y2="100" stroke="var(--lab-amber)" strokeWidth="1.8" strokeDasharray="4 3" />
          <circle cx="178" cy="100" r="5.5" fill="var(--lab-amber)" />
          {/* Velocity push arrow */}
          <line x1="158" y1="34" x2="196" y2="34" stroke="var(--lab-danger)" strokeWidth="2.2" strokeLinecap="round" />
          <polyline points="189,29 198,34 189,39" fill="none" stroke="var(--lab-danger)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <text x="171" y="121" fontSize="10" fontWeight="700" fill="var(--lab-amber)" fontFamily="monospace">CP</text>
        </svg>
      );

    case 'sysid-actuator':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* RMSE delay valley */}
          <path d="M 28 38 Q 62 46 96 92 Q 124 108 156 54 Q 186 30 212 34" fill="none" stroke="var(--lab-blue)" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="108" cy="96" r="5.5" fill="var(--lab-green)" />
          <line x1="108" y1="22" x2="108" y2="112" stroke="var(--lab-green)" strokeWidth="1.4" strokeDasharray="3 3" />
          {/* Gauge arc on top right */}
          <path d="M 164 98 A 26 26 0 0 1 216 98" fill="none" stroke="var(--lab-border-strong)" strokeWidth="5" strokeLinecap="round" />
          <path d="M 164 98 A 26 26 0 0 1 196 73" fill="none" stroke="var(--lab-amber)" strokeWidth="5" strokeLinecap="round" />
          <line x1="190" y1="98" x2="201" y2="78" stroke="var(--lab-ink)" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="190" cy="98" r="3" fill="var(--lab-ink)" />
          <text x="184" y="114" fontSize="10" fontWeight="700" fill="var(--lab-amber)" fontFamily="monospace">κ</text>
        </svg>
      );

    case 'bimanual-impedance':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Left arm */}
          <polyline points="34,98 56,58 92,64" fill="none" stroke="var(--lab-blue)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="34" cy="98" r="5" fill="var(--lab-ink)" />
          <circle cx="56" cy="58" r="4" fill="var(--lab-panel)" stroke="var(--lab-blue)" strokeWidth="2" />
          {/* Right arm */}
          <polyline points="206,98 184,58 148,64" fill="none" stroke="var(--lab-blue)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="206" cy="98" r="5" fill="var(--lab-ink)" />
          <circle cx="184" cy="58" r="4" fill="var(--lab-panel)" stroke="var(--lab-blue)" strokeWidth="2" />
          {/* Held object */}
          <rect x="94" y="48" width="52" height="32" rx="6" fill="var(--lab-soft-blue)" stroke="var(--lab-blue)" strokeWidth="2" />
          {/* Opposing squeeze arrows */}
          <line x1="74" y1="64" x2="90" y2="64" stroke="var(--lab-green)" strokeWidth="2.2" />
          <line x1="166" y1="64" x2="150" y2="64" stroke="var(--lab-green)" strokeWidth="2.2" />
          {/* Friction cones */}
          <polygon points="94,64 112,48 112,80" fill="var(--lab-amber)" opacity="0.24" />
          <polygon points="146,64 128,48 128,80" fill="var(--lab-amber)" opacity="0.24" />
        </svg>
      );

    case 'cs123-pd':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Setpoint */}
          <line x1="26" y1="48" x2="214" y2="48" stroke="var(--lab-green)" strokeWidth="1.5" strokeDasharray="4 4" />
          {/* Underdamped overshoot */}
          <path d="M 26 98 C 52 98, 62 20, 86 24 C 108 28, 118 66, 140 54 C 158 44, 178 49, 214 48" fill="none" stroke="var(--lab-blue)" strokeWidth="2.8" strokeLinecap="round" />
          {/* Critically damped */}
          <path d="M 26 98 C 58 98, 72 48, 130 48 L 214 48" fill="none" stroke="var(--lab-amber)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
          <line x1="26" y1="104" x2="214" y2="104" stroke="var(--lab-muted)" strokeWidth="1.2" />
          <text x="190" y="39" fontSize="10" fontWeight="700" fill="var(--lab-green)" fontFamily="monospace">Kp</text>
        </svg>
      );

    case 'cs123-fk':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Workspace reach arc */}
          <path d="M 52 102 A 120 120 0 0 1 178 18" fill="none" stroke="var(--lab-teal)" strokeWidth="1.4" strokeDasharray="4 4" opacity="0.7" />
          {/* 3-DoF planar arm */}
          <polyline points="52,102 102,68 152,58 188,34" fill="none" stroke="var(--lab-teal)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="52" cy="102" r="6" fill="var(--lab-ink)" />
          <circle cx="102" cy="68" r="5" fill="var(--lab-panel)" stroke="var(--lab-teal)" strokeWidth="2.5" />
          <circle cx="152" cy="58" r="5" fill="var(--lab-panel)" stroke="var(--lab-teal)" strokeWidth="2.5" />
          <circle cx="188" cy="34" r="6" fill="var(--lab-amber)" />
          <text x="196" y="32" fontSize="10" fontWeight="700" fill="var(--lab-amber)" fontFamily="monospace">q</text>
        </svg>
      );

    case 'cs123-ik':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Dual elbow-up / elbow-down ghosts */}
          <polyline points="50,96 96,42 156,56" fill="none" stroke="var(--lab-blue)" strokeWidth="2.2" strokeDasharray="4 3" opacity="0.45" />
          <polyline points="50,96 108,100 156,56" fill="none" stroke="var(--lab-blue)" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="50" cy="96" r="6" fill="var(--lab-ink)" />
          <circle cx="108" cy="100" r="5" fill="var(--lab-panel)" stroke="var(--lab-blue)" strokeWidth="2.4" />
          {/* Crosshair target */}
          <g stroke="var(--lab-danger)" strokeWidth="2">
            <circle cx="180" cy="40" r="10" fill="none" />
            <line x1="166" y1="40" x2="194" y2="40" />
            <line x1="180" y1="26" x2="180" y2="54" />
          </g>
          <line x1="156" y1="56" x2="174" y2="44" stroke="var(--lab-danger)" strokeWidth="1.8" strokeDasharray="3 3" />
        </svg>
      );

    case 'mpc-nav':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Reference centerline */}
          <line x1="26" y1="64" x2="214" y2="64" stroke="var(--lab-muted)" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.65" />
          {/* Concave U-barrier disks */}
          <g fill="var(--lab-soft-danger)" stroke="var(--lab-danger)" strokeWidth="1.4">
            <circle cx="118" cy="64" r="12" />
            <circle cx="112" cy="49" r="9.5" />
            <circle cx="112" cy="79" r="9.5" />
            <circle cx="101" cy="39" r="8" />
            <circle cx="101" cy="89" r="8" />
          </g>
          {/* Sampling trajectory fan (feasible cyan/teal arcs + colliding bimodal dashed mean) */}
          <path d="M 46 64 Q 82 22 146 28 T 204 62" fill="none" stroke="var(--lab-teal)" strokeWidth="1.4" opacity="0.45" />
          <path d="M 46 64 Q 84 106 146 100 T 204 66" fill="none" stroke="var(--lab-teal)" strokeWidth="1.4" opacity="0.45" />
          <path d="M 46 64 L 110 64" fill="none" stroke="var(--lab-amber)" strokeWidth="2.1" strokeDasharray="4 3" />
          {/* Optimal rolling-horizon escape arc */}
          <path d="M 46 64 C 72 60, 82 24, 126 24 C 162 24, 182 48, 204 64" fill="none" stroke="var(--lab-green)" strokeWidth="2.8" strokeLinecap="round" />
          {/* Robot & goal disk */}
          <circle cx="46" cy="64" r="8" fill="var(--lab-soft-blue)" stroke="var(--lab-blue)" strokeWidth="2" />
          <line x1="44" y1="64" x2="52" y2="60" stroke="var(--lab-ink)" strokeWidth="2" strokeLinecap="round" />
          <circle cx="204" cy="64" r="10" fill="var(--lab-soft-green)" stroke="var(--lab-green)" strokeWidth="1.6" strokeDasharray="3 2" />
          <circle cx="204" cy="64" r="3.5" fill="var(--lab-green)" />
          <text x="160" y="114" fontSize="9.5" fontWeight="700" fill="var(--lab-teal)" fontFamily="monospace">MPPI H=28</text>
        </svg>
      );

    case 'vln-topo':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Edges */}
          <line x1="42" y1="92" x2="96" y2="40" stroke="var(--lab-teal)" strokeWidth="2.4" />
          <line x1="96" y1="40" x2="152" y2="42" stroke="var(--lab-danger)" strokeWidth="2.2" strokeDasharray="4 4" />
          <line x1="42" y1="92" x2="112" y2="92" stroke="var(--lab-teal)" strokeWidth="2.4" />
          <line x1="112" y1="92" x2="152" y2="42" stroke="var(--lab-teal)" strokeWidth="2.4" />
          <line x1="152" y1="42" x2="200" y2="76" stroke="var(--lab-teal)" strokeWidth="2.4" />
          <line x1="112" y1="92" x2="200" y2="76" stroke="var(--lab-muted)" strokeWidth="1.4" opacity="0.6" />
          {/* Blocked X mark */}
          <g stroke="var(--lab-danger)" strokeWidth="2.4" strokeLinecap="round">
            <line x1="119" y1="35" x2="129" y2="45" />
            <line x1="129" y1="35" x2="119" y2="45" />
          </g>
          {/* Nodes */}
          <circle cx="42" cy="92" r="8" fill="var(--lab-ink)" />
          <circle cx="96" cy="40" r="7" fill="var(--lab-panel)" stroke="var(--lab-teal)" strokeWidth="2.5" />
          <circle cx="112" cy="92" r="7" fill="var(--lab-teal)" />
          <circle cx="152" cy="42" r="7" fill="var(--lab-teal)" />
          <circle cx="200" cy="76" r="9" fill="var(--lab-green)" />
        </svg>
      );

    case 'whole-body-ik':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Arm max-reach circle centered at mobile base mount */}
          <circle cx="96" cy="78" r="56" fill="var(--lab-soft-blue)" stroke="var(--lab-teal)" strokeWidth="1.3" strokeDasharray="4 3" opacity="0.6" />
          {/* Base self-motion trail */}
          <path d="M 38 86 Q 64 84 82 78" fill="none" stroke="var(--lab-teal)" strokeWidth="2.2" strokeDasharray="4 3" strokeLinecap="round" />
          {/* Omnidirectional mobile base chassis */}
          <rect x="66" y="64" width="32" height="28" rx="6" fill="var(--lab-soft-blue)" stroke="var(--lab-blue)" strokeWidth="2" />
          <circle cx="72" cy="64" r="2.6" fill="var(--lab-ink)" />
          <circle cx="92" cy="64" r="2.6" fill="var(--lab-ink)" />
          <circle cx="72" cy="92" r="2.6" fill="var(--lab-ink)" />
          <circle cx="92" cy="92" r="2.6" fill="var(--lab-ink)" />
          {/* 3-link planar revolute arm */}
          <polyline points="98,78 128,48 158,54 182,42" fill="none" stroke="var(--lab-blue)" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="98" cy="78" r="4.5" fill="var(--lab-green)" stroke="var(--lab-panel)" strokeWidth="1.4" />
          <circle cx="128" cy="48" r="4.2" fill="var(--lab-green)" stroke="var(--lab-panel)" strokeWidth="1.4" />
          <circle cx="158" cy="54" r="4" fill="var(--lab-amber)" stroke="var(--lab-panel)" strokeWidth="1.4" />
          {/* 2x2 translational manipulability ellipse at EE */}
          <ellipse cx="182" cy="42" rx="18" ry="11" transform="rotate(-24 182 42)" fill="var(--lab-soft-green)" stroke="var(--lab-green)" strokeWidth="1.5" opacity="0.85" />
          <circle cx="182" cy="42" r="4" fill="var(--lab-blue)" />
          {/* Target crosshair */}
          <g stroke="var(--lab-danger)" strokeWidth="1.8">
            <circle cx="196" cy="36" r="7" fill="none" />
            <line x1="187" y1="36" x2="205" y2="36" />
            <line x1="196" y1="27" x2="196" y2="45" />
          </g>
          <text x="152" y="114" fontSize="9.5" fontWeight="700" fill="var(--lab-teal)" fontFamily="monospace">6-DoF IK</text>
        </svg>
      );

    case 'sensor-calibration':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Camera frustum A */}
          <polygon points="44,64 148,24 148,104" fill="var(--lab-soft-blue)" stroke="var(--lab-blue)" strokeWidth="1.8" opacity="0.7" />
          {/* Misaligned frustum B */}
          <polygon points="44,64 162,38 140,114" fill="var(--lab-soft-green)" stroke="var(--lab-green)" strokeWidth="1.8" strokeDasharray="4 3" opacity="0.75" />
          <rect x="34" y="54" width="16" height="20" rx="3" fill="var(--lab-ink)" />
          {/* Residual dots */}
          <circle cx="184" cy="42" r="4" fill="var(--lab-green)" />
          <circle cx="192" cy="58" r="4" fill="var(--lab-blue)" />
          <line x1="184" y1="42" x2="192" y2="58" stroke="var(--lab-danger)" strokeWidth="1.8" />
          <circle cx="176" cy="84" r="4" fill="var(--lab-green)" />
          <circle cx="184" cy="84" r="4" fill="var(--lab-blue)" />
          <line x1="176" y1="84" x2="184" y2="84" stroke="var(--lab-danger)" strokeWidth="1.8" />
        </svg>
      );

    case 'dqn-viz':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* 5x5 mini heatmap grid */}
          {Array.from({length: 5}, (_, row) =>
            Array.from({length: 5}, (_, col) => {
              const x = 36 + col * 21;
              const y = 14 + row * 20;
              const isGoal = row === 4 && col === 4;
              const isTrap = (row === 2 && col === 2) || (row === 3 && col === 2);
              const isWall = (row === 1 && (col === 1 || col === 2));
              const fill = isGoal
                ? 'var(--lab-green)'
                : isTrap
                  ? 'var(--lab-danger)'
                  : isWall
                    ? 'var(--lab-muted)'
                    : 'var(--lab-amber)';
              const opacity = isGoal || isTrap ? 0.9 : isWall ? 0.35 : 0.14 + (row + col) * 0.08;
              return <rect key={`${row}-${col}`} x={x} y={y} width="17" height="16" rx="3" fill={fill} opacity={opacity} />;
            }),
          )}
          {/* Mini loss sparkline */}
          <polyline points="158,92 168,52 178,66 190,42 204,36 218,32" fill="none" stroke="var(--lab-amber)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <text x="160" y="109" fontSize="10" fontWeight="700" fill="var(--lab-amber)" fontFamily="monospace">Q*</text>
        </svg>
      );

    case 'cartpole-pyodide':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Track */}
          <line x1="28" y1="92" x2="212" y2="92" stroke="var(--lab-muted)" strokeWidth="2.4" strokeLinecap="round" />
          {/* Cart */}
          <rect x="92" y="76" width="56" height="22" rx="5" fill="var(--lab-amber)" stroke="var(--lab-ink)" strokeWidth="1.6" />
          <circle cx="106" cy="98" r="6" fill="var(--lab-ink)" />
          <circle cx="134" cy="98" r="6" fill="var(--lab-ink)" />
          {/* Tilted pole */}
          <line x1="120" y1="76" x2="142" y2="22" stroke="var(--lab-ink)" strokeWidth="5" strokeLinecap="round" />
          <circle cx="120" cy="76" r="4" fill="var(--lab-panel)" />
          {/* Force arrows */}
          <polyline points="72,82 60,87 72,92" fill="none" stroke="var(--lab-blue)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points="168,82 180,87 168,92" fill="none" stroke="var(--lab-blue)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <text x="150" y="28" fontSize="10" fontWeight="700" fill="var(--lab-amber)" fontFamily="monospace">θ</text>
        </svg>
      );

    case 'microduck-lesson':
      return (
        <svg {...FRAME}>
          <GridBg />
          {/* Minimal bipedal duck silhouette */}
          <g transform="translate(68 24)">
            <ellipse cx="0" cy="40" rx="22" ry="18" fill="var(--lab-amber)" />
            <circle cx="6" cy="18" r="13" fill="var(--lab-amber)" />
            <polygon points="18,16 32,20 18,24" fill="var(--lab-orange)" />
            <circle cx="10" cy="15" r="2.4" fill="var(--lab-ink)" />
            <line x1="-6" y1="56" x2="-10" y2="74" stroke="var(--lab-ink)" strokeWidth="3.5" strokeLinecap="round" />
            <line x1="6" y1="56" x2="12" y2="74" stroke="var(--lab-ink)" strokeWidth="3.5" strokeLinecap="round" />
          </g>
          {/* Reward slider bars */}
          <g transform="translate(124 30)">
            <rect x="0" y="0" width="84" height="8" rx="4" fill="var(--lab-border-strong)" opacity="0.45" />
            <rect x="0" y="0" width="60" height="8" rx="4" fill="var(--lab-green)" />
            <rect x="0" y="26" width="84" height="8" rx="4" fill="var(--lab-border-strong)" opacity="0.45" />
            <rect x="0" y="26" width="38" height="8" rx="4" fill="var(--lab-amber)" />
            <rect x="0" y="52" width="84" height="8" rx="4" fill="var(--lab-border-strong)" opacity="0.45" />
            <rect x="0" y="52" width="70" height="8" rx="4" fill="var(--lab-blue)" />
          </g>
          <text x="196" y="22" fontSize="10" fontWeight="700" fill="var(--lab-green)" fontFamily="monospace">R</text>
        </svg>
      );
  }
}
