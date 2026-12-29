import React, { useEffect, useState } from 'react';
import { GameIconRune } from './GameIconRune';

export interface FocusTimerWidgetProps {
  totalFocusMinutes: number;
  onLogMinute: (minutesDelta: number, completedBonusXp?: number) => void;
}

const PRESETS = [
  { min: 20, label: '20m Debug' },
  { min: 25, label: '25m DSA' },
  { min: 45, label: '45m Spine' },
  { min: 90, label: '90m Build' },
];

export const FocusTimerWidget: React.FC<FocusTimerWidgetProps> = ({
  totalFocusMinutes,
  onLogMinute,
}) => {
  const [presetMin, setPresetMin] = useState<number>(45);
  const [remainingSec, setRemainingSec] = useState<number>(45 * 60);
  const [running, setRunning] = useState<boolean>(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        const next = prev - 1;
        if (next > 0 && next % 60 === 0) {
          onLogMinute(1);
        }
        if (next <= 0) {
          window.clearInterval(id);
          setRunning(false);
          onLogMinute(1, 60);
          return presetMin * 60;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, presetMin, onLogMinute]);

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const clockStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div
      className={`gow-focus-widget ${running ? 'is-running' : ''}`}
      aria-label="Monk Ritual Focus Timer"
      title={`Logged Spine Focus: ${totalFocusMinutes} min (+3 XP/min)`}
    >
      <GameIconRune
        icon="hourglass"
        size={14}
        color={running ? 'var(--gow-gold)' : 'var(--gow-ash)'}
      />
      <select
        className="gow-focus-select"
        aria-label="Focus sprint duration"
        value={presetMin}
        disabled={running}
        onChange={(e) => {
          const val = Number(e.target.value) || 45;
          setPresetMin(val);
          setRemainingSec(val * 60);
        }}
      >
        {PRESETS.map((p) => (
          <option key={p.min} value={p.min}>
            {p.label}
          </option>
        ))}
      </select>
      <span className="gow-focus-clock">{clockStr}</span>
      <button
        type="button"
        className={`gow-focus-btn ${running ? 'is-active' : ''}`}
        onClick={() => setRunning((r) => !r)}
      >
        {running ? 'Pause' : 'Focus'}
      </button>
      {remainingSec !== presetMin * 60 && !running && (
        <button
          type="button"
          className="gow-focus-btn"
          onClick={() => setRemainingSec(presetMin * 60)}
          aria-label="Reset focus timer"
        >
          ↺
        </button>
      )}
    </div>
  );
};
