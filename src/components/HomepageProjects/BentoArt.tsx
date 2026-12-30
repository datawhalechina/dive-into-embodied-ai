import React from 'react';
import styles from './styles.module.css';

export type BentoArtVariant = 'labs' | 'simulation' | 'rua' | 'vla';

interface BentoArtProps {
  variant: BentoArtVariant;
}

// Pure ASCII engineering labels inside decorative SVGs so zero Han characters leak across locales.
export function BentoArt({variant}: BentoArtProps): React.JSX.Element {
  switch (variant) {
    case 'labs': {
      // Exact 7×3 = 21 symmetric component matrix colored by LabsArcade category taxonomy.
      const tiles: Array<{row: number; col: number; colsInRow: number; tone: string; glyph: string}> = [
        {row: 0, col: 0, colsInRow: 7, tone: 'blue', glyph: 'cube'},
        {row: 0, col: 1, colsInRow: 7, tone: 'orange', glyph: 'shield'},
        {row: 0, col: 2, colsInRow: 7, tone: 'orange', glyph: 'curve'},
        {row: 0, col: 3, colsInRow: 7, tone: 'orange', glyph: 'bars'},
        {row: 0, col: 4, colsInRow: 7, tone: 'orange', glyph: 'timer'},
        {row: 0, col: 5, colsInRow: 7, tone: 'violet', glyph: 'wave'},
        {row: 0, col: 6, colsInRow: 7, tone: 'violet', glyph: 'clock'},
        {row: 1, col: 0, colsInRow: 7, tone: 'violet', glyph: 'nodes'},
        {row: 1, col: 1, colsInRow: 7, tone: 'blue', glyph: 'pendulum'},
        {row: 1, col: 2, colsInRow: 7, tone: 'blue', glyph: 'gauge'},
        {row: 1, col: 3, colsInRow: 7, tone: 'blue', glyph: 'dual'},
        {row: 1, col: 4, colsInRow: 7, tone: 'blue', glyph: 'curve'},
        {row: 1, col: 5, colsInRow: 7, tone: 'blue', glyph: 'arm'},
        {row: 1, col: 6, colsInRow: 7, tone: 'blue', glyph: 'target'},
        {row: 2, col: 0, colsInRow: 7, tone: 'teal', glyph: 'detour'},
        {row: 2, col: 1, colsInRow: 7, tone: 'teal', glyph: 'graph'},
        {row: 2, col: 2, colsInRow: 7, tone: 'teal', glyph: 'wbik'},
        {row: 2, col: 3, colsInRow: 7, tone: 'teal', glyph: 'cone'},
        {row: 2, col: 4, colsInRow: 7, tone: 'amber', glyph: 'grid'},
        {row: 2, col: 5, colsInRow: 7, tone: 'amber', glyph: 'pole'},
        {row: 2, col: 6, colsInRow: 7, tone: 'amber', glyph: 'bars'},
      ];

      return (
        <svg
          className={styles.bentoSvg}
          viewBox="0 0 420 176"
          aria-hidden="true"
          focusable="false"
        >
          <g stroke="var(--bento-grid)" strokeWidth="1">
            {[44, 88, 132].map(y => (
              <line key={y} x1="0" y1={y} x2="420" y2={y} />
            ))}
            {[70, 140, 210, 280, 350].map(x => (
              <line key={x} x1={x} y1="0" x2={x} y2="176" />
            ))}
          </g>
          {/* Console bezel frame */}
          <rect
            x="18"
            y="14"
            width="384"
            height="148"
            rx="14"
            fill="var(--bento-panel)"
            stroke="var(--bento-border-strong)"
            strokeWidth="1.25"
          />
          <line x1="18" y1="36" x2="402" y2="36" stroke="var(--bento-grid)" strokeWidth="1" />
          <circle cx="34" cy="25" r="3.2" fill="var(--bento-orange)" />
          <circle cx="46" cy="25" r="3.2" fill="var(--bento-amber)" />
          <circle cx="58" cy="25" r="3.2" fill="var(--bento-green)" />
          <text
            x="72"
            y="29"
            fontSize="9.5"
            fontWeight="700"
            fontFamily="monospace"
            fill="var(--bento-muted)"
          >
            /labs · 21-LAB CONSOLE
          </text>
          <text
            x="388"
            y="29"
            textAnchor="end"
            fontSize="9.5"
            fontWeight="700"
            fontFamily="monospace"
            fill="var(--bento-blue)"
          >
            21 ACTIVE
          </text>

          {/* 21 module cells (7×3 symmetric matrix) */}
          {tiles.map((tile, i) => {
            const gap = tile.colsInRow === 7 ? 6 : 7;
            const totalW = 356;
            const w = (totalW - gap * (tile.colsInRow - 1)) / tile.colsInRow;
            const x = 32 + tile.col * (w + gap);
            const cx = x + w * 0.5;
            const y = 48 + tile.row * 35;
            const stroke = `var(--bento-${tile.tone})`;
            const soft = `var(--bento-soft-${tile.tone})`;
            return (
              <g key={i} className={styles.bentoTile}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height="27"
                  rx="6"
                  fill={soft}
                  stroke={stroke}
                  strokeWidth="1.2"
                />
                {tile.glyph === 'cube' && (
                  <polygon
                    points={`${cx},${y + 6} ${cx + 10},${y + 11} ${cx},${y + 17} ${cx - 10},${y + 11}`}
                    fill={stroke}
                    opacity="0.85"
                  />
                )}
                {tile.glyph === 'shield' && (
                  <path
                    d={`M${cx} ${y + 6} L${cx + 7} ${y + 9} V${y + 15} C${cx + 7} ${y + 18.5} ${cx + 3} ${y + 21} ${cx} ${y + 22} C${cx - 3} ${y + 21} ${cx - 7} ${y + 18.5} ${cx - 7} ${y + 15} V${y + 9} Z`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth="1.7"
                  />
                )}
                {tile.glyph === 'timer' && (
                  <g fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round">
                    <circle cx={cx} cy={y + 14.5} r="6.5" />
                    <line x1={cx - 3} y1={y + 6} x2={cx + 3} y2={y + 6} />
                    <line x1={cx} y1={y + 14.5} x2={cx + 3.5} y2={y + 11} />
                  </g>
                )}
                {tile.glyph === 'curve' && (
                  <path
                    d={`M${cx - 15} ${y + 19} C${cx - 6} ${y + 7}, ${cx + 4} ${y + 21}, ${cx + 15} ${y + 9}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                )}
                {tile.glyph === 'bars' && (
                  <g fill={stroke}>
                    <rect x={cx - 13} y={y + 14} width="6" height="8" rx="1.5" />
                    <rect x={cx - 3} y={y + 8} width="6" height="14" rx="1.5" />
                    <rect x={cx + 7} y={y + 11} width="6" height="11" rx="1.5" />
                  </g>
                )}
                {tile.glyph === 'wave' && (
                  <path
                    d={`M${cx - 15} ${y + 14} Q${cx - 7.5} ${y + 5} ${cx} ${y + 14} T${cx + 15} ${y + 14}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                )}
                {tile.glyph === 'clock' && (
                  <g stroke={stroke} strokeWidth="1.8" strokeLinecap="round">
                    <line x1={cx - 13} y1={y + 9} x2={cx + 13} y2={y + 9} />
                    <line x1={cx - 13} y1={y + 14} x2={cx + 5} y2={y + 14} />
                    <line x1={cx - 13} y1={y + 19} x2={cx + 13} y2={y + 19} />
                  </g>
                )}
                {tile.glyph === 'nodes' && (
                  <g stroke={stroke} strokeWidth="1.4" fill={stroke}>
                    <line x1={cx - 13} y1={y + 18} x2={cx} y2={y + 8} />
                    <line x1={cx} y1={y + 8} x2={cx + 13} y2={y + 17} />
                    <circle cx={cx - 13} cy={y + 18} r="2.6" />
                    <circle cx={cx} cy={y + 8} r="2.6" />
                    <circle cx={cx + 13} cy={y + 17} r="2.6" />
                  </g>
                )}
                {tile.glyph === 'pendulum' && (
                  <g stroke={stroke} strokeWidth="1.8" strokeLinecap="round">
                    <line x1={cx - 8} y1={y + 21} x2={cx + 8} y2={y + 21} />
                    <line x1={cx} y1={y + 21} x2={cx + 5} y2={y + 9} />
                    <circle cx={cx + 5} cy={y + 9} r="3" fill={stroke} />
                  </g>
                )}
                {tile.glyph === 'gauge' && (
                  <g fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round">
                    <path d={`M${cx - 12} ${y + 19} A12 12 0 0 1 ${cx + 12} ${y + 19}`} />
                    <line x1={cx} y1={y + 19} x2={cx + 7} y2={y + 11} />
                  </g>
                )}
                {tile.glyph === 'dual' && (
                  <g fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round">
                    <polyline points={`${cx - 16},${y + 20} ${cx - 11},${y + 11} ${cx - 4},${y + 14}`} />
                    <polyline points={`${cx + 16},${y + 20} ${cx + 11},${y + 11} ${cx + 4},${y + 14}`} />
                    <rect x={cx - 4} y={y + 10} width="8" height="8" rx="1.5" fill={stroke} opacity="0.6" />
                  </g>
                )}
                {tile.glyph === 'arm' && (
                  <g fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round">
                    <polyline points={`${cx - 13},${y + 20} ${cx - 2},${y + 11} ${cx + 11},${y + 9}`} />
                    <circle cx={cx + 11} cy={y + 9} r="2.2" fill={stroke} />
                  </g>
                )}
                {tile.glyph === 'target' && (
                  <g fill="none" stroke={stroke} strokeWidth="1.6">
                    <circle cx={cx} cy={y + 13.5} r="7" />
                    <circle cx={cx} cy={y + 13.5} r="2.5" fill={stroke} />
                  </g>
                )}
                {tile.glyph === 'detour' && (
                  <g fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round">
                    <circle cx={cx} cy={y + 16} r="3.6" fill={stroke} opacity="0.55" />
                    <path d={`M${cx - 14} ${y + 16} Q${cx} ${y + 4} ${cx + 14} ${y + 16}`} />
                  </g>
                )}
                {tile.glyph === 'graph' && (
                  <g stroke={stroke} strokeWidth="1.5" fill={stroke}>
                    <line x1={cx - 14} y1={y + 18} x2={cx} y2={y + 9} />
                    <line x1={cx - 14} y1={y + 18} x2={cx + 13} y2={y + 18} />
                    <line x1={cx} y1={y + 9} x2={cx + 13} y2={y + 18} />
                    <circle cx={cx - 14} cy={y + 18} r="2.4" />
                    <circle cx={cx} cy={y + 9} r="2.4" />
                    <circle cx={cx + 13} cy={y + 18} r="2.4" />
                  </g>
                )}
                {tile.glyph === 'wbik' && (
                  <g fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <rect x={cx - 14} y={y + 13} width="9" height="8" rx="2" fill={stroke} opacity="0.45" />
                    <polyline points={`${cx - 5},${y + 17} ${cx + 2},${y + 9} ${cx + 12},${y + 10}`} />
                    <circle cx={cx + 12} cy={y + 10} r="2.2" fill={stroke} />
                  </g>
                )}
                {tile.glyph === 'cone' && (
                  <polygon
                    points={`${cx - 12},${y + 13.5} ${cx + 12},${y + 6} ${cx + 12},${y + 21}`}
                    fill={stroke}
                    opacity="0.45"
                    stroke={stroke}
                    strokeWidth="1.2"
                  />
                )}
                {tile.glyph === 'grid' && (
                  <g fill={stroke}>
                    <rect x={cx - 11} y={y + 7} width="6" height="5" rx="1" opacity="0.45" />
                    <rect x={cx - 3} y={y + 7} width="6" height="5" rx="1" opacity="0.7" />
                    <rect x={cx + 5} y={y + 7} width="6" height="5" rx="1" />
                    <rect x={cx - 11} y={y + 14} width="6" height="5" rx="1" opacity="0.7" />
                    <rect x={cx - 3} y={y + 14} width="6" height="5" rx="1" />
                    <rect x={cx + 5} y={y + 14} width="6" height="5" rx="1" opacity="0.55" />
                  </g>
                )}
                {tile.glyph === 'pole' && (
                  <g stroke={stroke} strokeWidth="2" strokeLinecap="round">
                    <line x1={cx - 12} y1={y + 20} x2={cx + 12} y2={y + 20} />
                    <rect x={cx - 6} y={y + 15} width="12" height="5" rx="1.5" fill={stroke} />
                    <line x1={cx} y1={y + 15} x2={cx + 5} y2={y + 6} />
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      );
    }

    case 'simulation':
      return (
        <svg
          className={styles.bentoSvg}
          viewBox="0 0 320 176"
          aria-hidden="true"
          focusable="false"
        >
          <g stroke="var(--bento-grid)" strokeWidth="1">
            {[44, 88, 132].map(y => (
              <line key={y} x1="0" y1={y} x2="320" y2={y} />
            ))}
            {[64, 128, 192, 256].map(x => (
              <line key={x} x1={x} y1="0" x2={x} y2="176" />
            ))}
          </g>

          {/* Isometric floor mesh */}
          <polygon
            points="160,154 28,108 160,62 292,108"
            fill="var(--bento-soft-blue)"
            stroke="var(--bento-blue)"
            strokeWidth="1.4"
          />
          <g stroke="var(--bento-blue)" strokeWidth="0.9" opacity="0.45">
            <line x1="94" y1="85" x2="226" y2="131" />
            <line x1="127" y1="73.5" x2="259" y2="119.5" />
            <line x1="61" y1="96.5" x2="193" y2="142.5" />
            <line x1="226" y1="85" x2="94" y2="131" />
            <line x1="193" y1="73.5" x2="61" y2="119.5" />
            <line x1="259" y1="96.5" x2="127" y2="142.5" />
          </g>

          {/* 3D coordinate triad */}
          <g strokeWidth="2" strokeLinecap="round">
            <line x1="48" y1="146" x2="78" y2="146" stroke="var(--bento-orange)" />
            <line x1="48" y1="146" x2="48" y2="118" stroke="var(--bento-blue)" />
            <line x1="48" y1="146" x2="32" y2="156" stroke="var(--bento-green)" />
          </g>
          <text x="82" y="149" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="var(--bento-orange)">X</text>
          <text x="45" y="113" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="var(--bento-blue)">Z</text>
          <text x="22" y="160" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="var(--bento-green)">Y</text>

          {/* Humanoid biped silhouette */}
          <g transform="translate(122 24)">
            <circle cx="0" cy="10" r="8" fill="var(--bento-blue)" />
            <rect x="-11" y="21" width="22" height="30" rx="6" fill="var(--bento-blue)" />
            <line x1="-13" y1="26" x2="-23" y2="49" stroke="var(--bento-ink)" strokeWidth="4.2" strokeLinecap="round" />
            <line x1="13" y1="26" x2="23" y2="45" stroke="var(--bento-ink)" strokeWidth="4.2" strokeLinecap="round" />
            <line x1="-6" y1="52" x2="-12" y2="84" stroke="var(--bento-ink)" strokeWidth="4.6" strokeLinecap="round" />
            <line x1="6" y1="52" x2="14" y2="84" stroke="var(--bento-ink)" strokeWidth="4.6" strokeLinecap="round" />
          </g>

          {/* Quadruped silhouette */}
          <g transform="translate(212 76)">
            <rect x="-22" y="0" width="44" height="14" rx="6" fill="var(--bento-amber)" />
            <circle cx="24" cy="4" r="5" fill="var(--bento-ink)" />
            <line x1="-15" y1="14" x2="-21" y2="36" stroke="var(--bento-ink)" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="-5" y1="14" x2="-1" y2="36" stroke="var(--bento-ink)" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="10" y1="14" x2="15" y2="36" stroke="var(--bento-ink)" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="18" y1="14" x2="25" y2="34" stroke="var(--bento-ink)" strokeWidth="3.2" strokeLinecap="round" />
          </g>

          {/* External impulse force vector */}
          <g className={styles.bentoShift}>
            <line x1="40" y1="62" x2="96" y2="62" stroke="var(--bento-orange)" strokeWidth="3" strokeLinecap="round" />
            <polyline points="86,54 98,62 86,70" fill="none" stroke="var(--bento-orange)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <text x="42" y="54" fontSize="9.5" fontWeight="700" fontFamily="monospace" fill="var(--bento-orange)">F_push</text>
          </g>

          {/* Orbit / recovery indicator */}
          <circle cx="256" cy="36" r="14" fill="none" stroke="var(--bento-green)" strokeWidth="2" strokeDasharray="5 4" className={styles.bentoSpin} />
          <circle cx="256" cy="36" r="4" fill="var(--bento-green)" />
          <text x="296" y="24" textAnchor="end" fontSize="9" fontWeight="700" fontFamily="monospace" fill="var(--bento-muted)">
            WASM · 7 ROBOTS
          </text>
        </svg>
      );

    case 'rua': {
      // 5-layer defense-in-depth bus mirroring RUA ch.8.
      const layers = [
        {y: 22, label: 'L1', spec: 'SafeVLA / RoboGuard', tone: 'violet'},
        {y: 52, label: 'L2', spec: 'alpha_eff Clamp', tone: 'blue'},
        {y: 82, label: 'L3', spec: 'CBF-QP Barrier', tone: 'teal'},
        {y: 112, label: 'L4', spec: 'MCP · Watchdog', tone: 'amber'},
        {y: 142, label: 'L5', spec: 'STO / E-Stop Bus', tone: 'orange'},
      ];

      return (
        <svg
          className={styles.bentoSvg}
          viewBox="0 0 320 176"
          aria-hidden="true"
          focusable="false"
        >
          <g stroke="var(--bento-grid)" strokeWidth="1">
            {[44, 88, 132].map(y => (
              <line key={y} x1="0" y1={y} x2="320" y2={y} />
            ))}
            {[64, 128, 192, 256].map(x => (
              <line key={x} x1={x} y1="0" x2={x} y2="176" />
            ))}
          </g>

          {/* Left vertical spine bus */}
          <line x1="28" y1="22" x2="28" y2="148" stroke="var(--bento-border-strong)" strokeWidth="2.5" />
          {/* Right fail-closed bypass rail */}
          <path
            d="M 272 88 H 294 V 150 H 274"
            fill="none"
            stroke="var(--bento-orange)"
            strokeWidth="2"
            strokeDasharray="4 3"
          />
          <polyline
            points="280,145 272,150 280,155"
            fill="none"
            stroke="var(--bento-orange)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {layers.map(layer => (
            <g key={layer.label}>
              <line x1="28" y1={layer.y + 10} x2="46" y2={layer.y + 10} stroke={`var(--bento-${layer.tone})`} strokeWidth="2" />
              <circle cx="28" cy={layer.y + 10} r="4" fill={`var(--bento-${layer.tone})`} />
              <rect
                x="46"
                y={layer.y - 2}
                width="224"
                height="24"
                rx="7"
                fill={`var(--bento-soft-${layer.tone})`}
                stroke={`var(--bento-${layer.tone})`}
                strokeWidth="1.25"
              />
              <text
                x="58"
                y={layer.y + 13.5}
                fontSize="9.5"
                fontWeight="800"
                fontFamily="monospace"
                fill={`var(--bento-${layer.tone})`}
              >
                {layer.label}
              </text>
              <text
                x="82"
                y={layer.y + 13.5}
                fontSize="9.5"
                fontWeight="600"
                fontFamily="monospace"
                fill="var(--bento-ink)"
              >
                {layer.spec}
              </text>
              <circle
                cx="256"
                cy={layer.y + 10}
                r="3.2"
                fill={layer.label === 'L5' ? 'var(--bento-orange)' : 'var(--bento-green)'}
              />
            </g>
          ))}

          {/* Bypass annotation */}
          <text
            x="306"
            y="120"
            textAnchor="middle"
            fontSize="7.5"
            fontWeight="700"
            fontFamily="monospace"
            fill="var(--bento-orange)"
            transform="rotate(90 306 120)"
          >
            FAIL-CLOSED
          </text>
        </svg>
      );
    }

    case 'vla':
      return (
        <svg
          className={styles.bentoSvg}
          viewBox="0 0 420 176"
          aria-hidden="true"
          focusable="false"
        >
          <g stroke="var(--bento-grid)" strokeWidth="1">
            {[44, 88, 132].map(y => (
              <line key={y} x1="0" y1={y} x2="420" y2={y} />
            ))}
            {[70, 140, 210, 280, 350].map(x => (
              <line key={x} x1={x} y1="0" x2={x} y2="176" />
            ))}
          </g>

          {/* Multimodal input tokens */}
          {[
            {y: 26, text: 'RGB', tone: 'blue'},
            {y: 62, text: 'TXT', tone: 'violet'},
            {y: 98, text: 'PRO', tone: 'teal'},
            {y: 134, text: 'TAC', tone: 'amber'},
          ].map(tok => (
            <g key={tok.text}>
              <rect
                x="18"
                y={tok.y}
                width="48"
                height="24"
                rx="6"
                fill={`var(--bento-soft-${tok.tone})`}
                stroke={`var(--bento-${tok.tone})`}
                strokeWidth="1.2"
              />
              <text
                x="42"
                y={tok.y + 15.5}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="monospace"
                fill={`var(--bento-${tok.tone})`}
              >
                {tok.text}
              </text>
              <line
                x1="66"
                y1={tok.y + 12}
                x2="96"
                y2="92"
                stroke={`var(--bento-${tok.tone})`}
                strokeWidth="1.35"
                opacity="0.7"
              />
            </g>
          ))}

          {/* VLA Backbone block */}
          <rect
            x="96"
            y="48"
            width="64"
            height="88"
            rx="12"
            fill="var(--bento-panel)"
            stroke="var(--bento-violet)"
            strokeWidth="1.6"
          />
          <text x="128" y="84" textAnchor="middle" fontSize="11.5" fontWeight="800" fontFamily="monospace" fill="var(--bento-violet)">
            VLA
          </text>
          <text x="128" y="100" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="monospace" fill="var(--bento-muted)">
            22 CH
          </text>
          <text x="128" y="114" textAnchor="middle" fontSize="8" fontWeight="700" fontFamily="monospace" fill="var(--bento-blue)">
            RTC
          </text>

          {/* Fan-out to tri-rate tracks */}
          <g stroke="var(--bento-border-strong)" strokeWidth="1.4" fill="none">
            <path d="M160 66 H184 V36 H198" />
            <path d="M160 92 H198" />
            <path d="M160 118 H184 V144 H198" />
          </g>

          {/* 1 Hz Agent Lane */}
          <rect x="198" y="20" width="204" height="30" rx="7" fill="var(--bento-soft-violet)" stroke="var(--bento-violet)" strokeWidth="1.2" />
          <text x="208" y="38.5" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="var(--bento-violet)">1 Hz</text>
          <rect x="246" y="27" width="76" height="16" rx="4" fill="var(--bento-violet)" />
          <rect x="330" y="27" width="62" height="16" rx="4" fill="var(--bento-violet)" opacity="0.6" />

          {/* 50 Hz VLA Action Chunking Lane + Smooth RTC wave */}
          <rect x="198" y="66" width="204" height="50" rx="7" fill="var(--bento-soft-blue)" stroke="var(--bento-blue)" strokeWidth="1.2" />
          <text x="208" y="81" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="var(--bento-blue)">50 Hz · RTC CHUNK</text>
          <polyline
            points="210,104 256,88 256,102 308,85 308,99 356,86 392,94"
            fill="none"
            stroke="var(--bento-orange)"
            strokeWidth="1.4"
            strokeDasharray="3 3"
          />
          <path
            d="M210,104 C236,96 250,90 272,92 C294,94 316,86 336,88 C356,90 374,94 392,86"
            fill="none"
            stroke="var(--bento-blue)"
            strokeWidth="2.8"
            strokeLinecap="round"
            className={styles.bentoDash}
          />
          <circle cx="256" cy="91" r="3.4" fill="var(--bento-blue)" />
          <circle cx="308" cy="91" r="3.4" fill="var(--bento-blue)" />
          <circle cx="356" cy="90" r="3.4" fill="var(--bento-blue)" />

          {/* 500 Hz PD control ticks */}
          <rect x="198" y="130" width="204" height="28" rx="7" fill="var(--bento-soft-green)" stroke="var(--bento-green)" strokeWidth="1.2" />
          <text x="208" y="147.5" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="var(--bento-green)">500 Hz</text>
          {Array.from({length: 16}, (_, idx) => (
            <rect
              key={idx}
              x={252 + idx * 9}
              y={137}
              width="5"
              height="14"
              rx="1.5"
              fill="var(--bento-green)"
            />
          ))}

          {/* Lock-free SPSC sync playhead */}
          <line
            x1="316"
            y1="14"
            x2="316"
            y2="164"
            stroke="var(--bento-amber)"
            strokeWidth="2"
            strokeDasharray="4 3"
            className={styles.bentoPulse}
          />
          <text x="316" y="172" textAnchor="middle" fontSize="8" fontWeight="700" fontFamily="monospace" fill="var(--bento-amber)">
            SPSC
          </text>
        </svg>
      );
  }
}
