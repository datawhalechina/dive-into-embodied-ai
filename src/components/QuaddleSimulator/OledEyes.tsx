import React from 'react';
import {EYE_COLOR_HEX, type EyeColorToken, type EyeMoodToken} from '../../../codes/practices/quadruped/quaddle-mujoco/web/gamepad.mjs';
import styles from './styles.module.css';

interface OledEyesProps {
  colorToken: EyeColorToken;
  moodToken: EyeMoodToken;
  listening: boolean;
  talking: boolean;
  activeToken: string;
  compact?: boolean;
}

export default function OledEyes({colorToken, moodToken, listening, talking, activeToken, compact = false}: OledEyesProps) {
  const color = EYE_COLOR_HEX[colorToken] ?? '#3b82f6';
  const renderEye = (cx: number, isLeft: boolean) => {
    if (moodToken === 'veH') {
      return (
        <path
          d={`M ${cx - 11} 28 Q ${cx} 12 ${cx + 11} 28`}
          fill="none"
          stroke={color}
          strokeWidth={4.2}
          strokeLinecap="round"
        />
      );
    }
    if (moodToken === 'veP') {
      return (
        <rect x={cx - 12} y={20} width={24} height={7} rx={3.5} fill={color} />
      );
    }
    if (moodToken === 'veS') {
      const tilt = isLeft ? `M ${cx - 11} 20 L ${cx + 11} 15` : `M ${cx - 11} 15 L ${cx + 11} 20`;
      return (
        <g>
          <rect x={cx - 10} y={19} width={20} height={14} rx={6} fill={color} opacity={0.9} />
          <path d={tilt} stroke="#0b1018" strokeWidth={5} strokeLinecap="round" />
        </g>
      );
    }
    return <rect x={cx - 10} y={13} width={20} height={22} rx={8} fill={color} />;
  };

  return (
    <div className={styles.oledHud} aria-hidden="true">
      <svg viewBox="0 0 116 54" className={styles.oledSvg}>
        <rect
          x={2}
          y={2}
          width={112}
          height={50}
          rx={10}
          fill="#0b1018"
          stroke={listening ? color : '#2c394d'}
          strokeWidth={listening ? 2.6 : 1.5}
          strokeDasharray={listening ? '6 3' : undefined}
        />
        {renderEye(37, true)}
        {renderEye(79, false)}
        {talking && (
          <g fill={color}>
            <rect x={44} y={40} width={5} height={6} rx={2} />
            <rect x={52} y={37} width={5} height={10} rx={2} />
            <rect x={60} y={39} width={5} height={7} rx={2} />
            <rect x={68} y={41} width={5} height={5} rx={2} />
          </g>
        )}
      </svg>
      {!compact && (
        <div className={styles.oledMeta}>
          <span>{activeToken}</span>
          <span>{colorToken} · {moodToken}</span>
        </div>
      )}
    </div>
  );
}
