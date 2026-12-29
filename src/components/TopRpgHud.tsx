import React, { useEffect, useState } from 'react';
import { GameIconRune } from './GameIconRune';
import { FocusTimerWidget } from './FocusTimerWidget';
import { compute3070Equilibrium, resolveCharacterRank } from '../engine/store';
import { soundEngine } from '../engine/audio/soundEngine';
import type { PlayerSaveState, RealmDefinition } from '../types/game';

export interface TopRpgHudProps {
  realm: RealmDefinition;
  save: PlayerSaveState;
  agyConnected: boolean;
  onSyncCloud?: () => Promise<void> | void;
  syncingCloud?: boolean;
  onOpenBragDoc: () => void;
  onOpenRuneFinder?: () => void;
  onLogFocusMinute?: (minutesDelta: number, completedBonusXp?: number) => void;
  onToggleSfx: () => void;
  onToggleMusic: () => void;
  onOpenMobileInspector?: () => void;
}

export const TopRpgHud: React.FC<TopRpgHudProps> = ({
  realm,
  save,
  agyConnected,
  onSyncCloud,
  syncingCloud = false,
  onOpenBragDoc,
  onOpenRuneFinder,
  onLogFocusMinute,
  onToggleSfx,
  onToggleMusic,
  onOpenMobileInspector,
}) => {
  const [localSyncing, setLocalSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const rank = resolveCharacterRank(save.spineXp);
  const equilibrium = compute3070Equilibrium(save);
  const isBusySync = syncingCloud || localSyncing;

  useEffect(() => {
    if (!syncNotice) return;
    const t = window.setTimeout(() => setSyncNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [syncNotice]);

  const handleSyncClick = async () => {
    if (isBusySync) return;
    if (onSyncCloud) {
      await onSyncCloud();
      return;
    }

    setLocalSyncing(true);
    setSyncNotice(null);
    try {
      // Flush current save state to disk first so the commit always reflects latest progress
      const flushRes = await fetch('/api/agy/save-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(save),
      });
      if (!flushRes.ok) {
        const flushErr = (await flushRes.json().catch(() => ({}))) as { error?: string };
        setSyncNotice({
          kind: 'error',
          text: flushErr.error || `Failed flushing save-state.json (HTTP ${flushRes.status}).`,
        });
        return;
      }

      const res = await fetch('/api/agy/sync-cloud', { method: 'POST' });
      const data = (await res.json()) as { synced?: boolean; output?: string; error?: string };
      if (!res.ok || !data.synced) {
        setSyncNotice({
          kind: 'error',
          text: data.output || data.error || `Cloud sync failed (HTTP ${res.status}).`,
        });
      } else {
        setSyncNotice({
          kind: 'ok',
          text: data.output ? data.output.split('\n')[0] : 'Synced save-state.json to origin/main.',
        });
      }
    } catch (err) {
      setSyncNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to reach /api/agy/sync-cloud.',
      });
    } finally {
      setLocalSyncing(false);
    }
  };

  const handleSfxToggle = () => {
    soundEngine.setSfxMuted(!save.sfxMuted);
    onToggleSfx();
  };

  const handleMusicToggle = () => {
    soundEngine.setMusicMuted(!save.musicMuted);
    onToggleMusic();
  };

  const eqBadgeClass =
    equilibrium.mode === 'RUNIC_OVERCLOCK'
      ? 'gow-eq-badge is-overclock'
      : equilibrium.mode === 'CORRUPTED'
        ? 'gow-eq-badge is-corrupted'
        : 'gow-eq-badge';

  const eqShortLabel =
    equilibrium.mode === 'RUNIC_OVERCLOCK'
      ? 'RUNIC OVERCLOCK 1.5x'
      : equilibrium.mode === 'CORRUPTED'
        ? `CORRUPTION ${save.corruption}%`
        : `EQUILIBRIUM · ${save.corruption}% ROT`;

  return (
    <header className="gow-top-hud" role="banner">
      {/* Left: Realm Emblem + Carved Weapon Title */}
      <div className="gow-hud-left">
        <div className="gow-hud-emblem" title={`Realm ${realm.numeral}: ${realm.name}`}>
          <GameIconRune icon={realm.gameIcon} size={24} color="oklch(0.84 0.13 82)" />
        </div>
        <div className="gow-hud-realm-copy">
          <div className="gow-hud-realm-kicker">
            <span className="gow-diamond-mark">◆</span>
            <span>REALM {realm.numeral}</span>
            <span>·</span>
            <span>{realm.shortName.toUpperCase()}</span>
          </div>
          <h1 className="gow-hud-weapon-title">{realm.weaponTitle}</h1>
        </div>
      </div>

      {/* Center-Right: Currencies, Player Rank & 30/70 Equilibrium */}
      <div className="gow-hud-center" aria-label="Character Resources and Equilibrium">
        <div className="gow-currency-chip" title="Earned by conquering Bronze Trials, Gold Seals & Boss Raids">
          <span className="gow-currency-label">⚡ SPINE XP</span>
          <span className="gow-currency-val">{save.spineXp.toLocaleString()}</span>
        </div>

        <div className="gow-currency-chip" title="Forged through verified GitHub commits, local git proof, or hardcore timed trials">
          <span className="gow-currency-label">⚜ GOLD SEALS</span>
          <span className="gow-currency-val is-gold">{save.goldSeals}</span>
        </div>

        <div className="gow-rank-pill" title={rank.next ? `${rank.next.minXp - save.spineXp} XP to ${rank.next.title}` : 'Max Sovereign Rank Reached'}>
          <div className="gow-rank-row">
            <span className="gow-rank-lvl">LVL {rank.current.level}</span>
            <span>{rank.current.title}</span>
          </div>
          <div className="gow-rank-track" aria-hidden="true">
            <div className="gow-rank-fill" style={{ width: `${rank.progressPct}%` }} />
          </div>
        </div>

        <div className={eqBadgeClass} title={equilibrium.label}>
          <span>{equilibrium.mode === 'RUNIC_OVERCLOCK' ? '◈' : equilibrium.mode === 'CORRUPTED' ? '⚠' : '◆'}</span>
          <span>{eqShortLabel}</span>
        </div>
      </div>

      {/* Far-Right: Focus Timer, Rune Finder, Bridge Mode, Cloud Sync, Ledger & Audio */}
      <div className="gow-hud-right">
        {onLogFocusMinute && (
          <FocusTimerWidget
            totalFocusMinutes={save.focusMinutes}
            onLogMinute={onLogFocusMinute}
          />
        )}

        {onOpenRuneFinder && (
          <button
            type="button"
            className="gow-btn gow-btn-sm"
            onClick={onOpenRuneFinder}
            title="Search all 84 runes & 6 bosses (Cmd+K / Ctrl+K)"
          >
            ⌘K Find
          </button>
        )}

        <span
          className={`gow-mode-pill ${agyConnected ? 'is-agy' : ''}`}
          title={
            agyConnected
              ? 'Connected to Local Antigravity Pro Bridge (live Oral Grill, Local Git Proof & Cloud Sync)'
              : 'Public Tracker Mode (client-side PGlite/TS/Go/Infra labs & GitHub API proofs active)'
          }
        >
          {agyConnected ? '⚡ LOCAL AGY PRO' : '☁ PUBLIC TRACKER'}
        </span>

        {agyConnected && (
          <button
            type="button"
            className="gow-btn gow-btn-sm"
            onClick={() => void handleSyncClick()}
            disabled={isBusySync}
            title="Save & push public/save-state.json to GitHub Pages"
          >
            {isBusySync ? 'Syncing…' : 'Sync Cloud'}
          </button>
        )}

        <button
          type="button"
          className="gow-btn gow-btn-sm gow-btn-gold"
          onClick={onOpenBragDoc}
          title="Open Promotion Brag-Doc & JSON Save Ledger"
        >
          Portfolio Ledger
        </button>

        <button
          type="button"
          className={`gow-btn gow-btn-sm gow-btn-icon ${save.sfxMuted ? 'gow-btn-ghost' : ''}`}
          onClick={handleSfxToggle}
          aria-pressed={!save.sfxMuted}
          aria-label={save.sfxMuted ? 'Unmute Sound Effects' : 'Mute Sound Effects'}
          title={save.sfxMuted ? 'SFX Muted (click to enable)' : 'SFX Active (click to mute)'}
        >
          {save.sfxMuted ? 'SFX✕' : 'SFX'}
        </button>

        <button
          type="button"
          className={`gow-btn gow-btn-sm gow-btn-icon ${save.musicMuted ? 'gow-btn-ghost' : ''}`}
          onClick={handleMusicToggle}
          aria-pressed={!save.musicMuted}
          aria-label={save.musicMuted ? 'Unmute Boss Music' : 'Mute Boss Music'}
          title={save.musicMuted ? 'Music Muted (click to enable)' : 'Music Active (click to mute)'}
        >
          {save.musicMuted ? '♪✕' : '♪'}
        </button>

        {onOpenMobileInspector && (
          <button
            type="button"
            className="gow-btn gow-btn-sm gow-mobile-inspector-btn"
            onClick={onOpenMobileInspector}
          >
            Inspector
          </button>
        )}
      </div>

      {syncNotice && (
        <div
          className={`gow-sync-toast ${syncNotice.kind === 'ok' ? 'is-ok' : 'is-error'}`}
          role="status"
        >
          {syncNotice.text}
        </div>
      )}
    </header>
  );
};
