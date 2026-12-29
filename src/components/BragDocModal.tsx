import React, { useEffect, useMemo, useRef, useState } from 'react';
import { generatePromotionBragDoc, resolveCharacterRank } from '../engine/store';
import type {
  BossRaidDefinition,
  PlayerSaveState,
  RealmDefinition,
  SkillNode,
} from '../types/game';

export interface BragDocModalProps {
  save: PlayerSaveState;
  realms: RealmDefinition[];
  nodes: SkillNode[];
  bosses: BossRaidDefinition[];
  onClose: () => void;
  onImportSave: (imported: PlayerSaveState) => void;
}

function isValidSaveObject(raw: unknown): raw is PlayerSaveState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  const isNonNegNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  return (
    obj.version === 4 &&
    typeof obj.updatedAt === 'string' &&
    typeof obj.playerName === 'string' &&
    isNonNegNum(obj.spineXp) &&
    isNonNegNum(obj.goldSeals) &&
    isNonNegNum(obj.corruption) &&
    (obj.corruption as number) <= 100 &&
    isNonNegNum(obj.manualActionsCount) &&
    isNonNegNum(obj.aiAssistedActionsCount) &&
    isNonNegNum(obj.focusMinutes) &&
    typeof obj.unlockedNodes === 'object' &&
    obj.unlockedNodes !== null &&
    !Array.isArray(obj.unlockedNodes) &&
    typeof obj.proofs === 'object' &&
    obj.proofs !== null &&
    !Array.isArray(obj.proofs) &&
    typeof obj.defeatedBosses === 'object' &&
    obj.defeatedBosses !== null &&
    !Array.isArray(obj.defeatedBosses) &&
    typeof obj.sfxMuted === 'boolean' &&
    typeof obj.musicMuted === 'boolean'
  );
}

export const BragDocModal: React.FC<BragDocModalProps> = ({
  save,
  realms,
  nodes,
  bosses,
  onClose,
  onImportSave,
}) => {
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const markdown = useMemo(
    () => generatePromotionBragDoc(save, realms, nodes, bosses),
    [save, realms, nodes, bosses]
  );

  const rank = resolveCharacterRank(save.spineXp);
  const unlockedCount = Object.keys(save.unlockedNodes).length;
  const goldCount = Object.values(save.unlockedNodes).filter((v) => v === 'gold').length;
  const bossesSlain = Object.keys(save.defeatedBosses).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleCopyMarkdown = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(markdown);
      } else {
        const ta = document.createElement('textarea');
        ta.value = markdown;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      setNotice({ kind: 'ok', text: 'Portfolio Markdown copied to clipboard.' });
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setNotice({ kind: 'error', text: 'Clipboard write blocked — use Download .md instead.' });
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backend-monk-brag-doc-${save.updatedAt.slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setNotice({ kind: 'ok', text: 'Downloaded Promotion Brag-Doc (.md).' });
  };

  const handleExportJson = () => {
    const json = JSON.stringify(save, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backend-monk-save-v4-${save.updatedAt.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setNotice({ kind: 'ok', text: 'Exported JSON Save State (v4).' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!isValidSaveObject(parsed)) {
        setNotice({
          kind: 'error',
          text: 'Invalid save JSON: expected Backend Monk Save v4 with unlockedNodes, proofs, and defeatedBosses.',
        });
        return;
      }
      onImportSave(parsed);
      setNotice({
        kind: 'ok',
        text: `Imported save: ${parsed.spineXp.toLocaleString()} XP · ${Object.keys(parsed.unlockedNodes).length} runes restored.`,
      });
    } catch {
      setNotice({ kind: 'error', text: 'Could not parse selected file as valid JSON.' });
    }
  };

  return (
    <div
      className="gow-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="brag-ledger-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gow-modal-frame is-wide">
        <div className="gow-modal-head">
          <div className="gow-modal-title-wrap">
            <div className="gow-modal-kicker">
              <span className="gow-diamond-mark">⚜</span>
              <span>PORTFOLIO &amp; PROMOTION LEDGER</span>
              <span>·</span>
              <span>LVL {rank.current.level} {rank.current.title.toUpperCase()}</span>
            </div>
            <h2 id="brag-ledger-title" className="gow-modal-title">
              Engineering Brag-Doc &amp; Save Vault
            </h2>
          </div>
          <button
            type="button"
            className="gow-btn gow-btn-sm"
            onClick={onClose}
            aria-label="Close Portfolio Ledger"
          >
            Close [Esc]
          </button>
        </div>

        <div className="gow-modal-body">
          <div className="gow-ledger-stats">
            <div className="gow-ledger-stat">
              <div className="gow-ledger-stat-val">{save.spineXp.toLocaleString()}</div>
              <div className="gow-ledger-stat-label">Spine XP</div>
            </div>
            <div className="gow-ledger-stat">
              <div className="gow-ledger-stat-val">
                {unlockedCount}/{nodes.length}
              </div>
              <div className="gow-ledger-stat-label">Runes Conquered</div>
            </div>
            <div className="gow-ledger-stat">
              <div className="gow-ledger-stat-val">{goldCount} ⚜</div>
              <div className="gow-ledger-stat-label">Gold Seals</div>
            </div>
            <div className="gow-ledger-stat">
              <div className="gow-ledger-stat-val">
                {bossesSlain}/{bosses.length} ★
              </div>
              <div className="gow-ledger-stat-label">Bosses Slain</div>
            </div>
          </div>

          <div className="gow-trial-toolbar">
            <div className="gow-trial-toolbar-group">
              <button
                type="button"
                className="gow-btn gow-btn-gold"
                onClick={() => void handleCopyMarkdown()}
              >
                {copied ? '✓ Copied Markdown' : 'Copy Markdown'}
              </button>
              <button
                type="button"
                className="gow-btn"
                onClick={handleDownloadMarkdown}
              >
                Download .md
              </button>
            </div>

            <div className="gow-trial-toolbar-group">
              <button
                type="button"
                className="gow-btn gow-btn-sm"
                onClick={handleExportJson}
              >
                Export JSON Save
              </button>
              <button
                type="button"
                className="gow-btn gow-btn-sm gow-btn-ghost"
                onClick={() => fileInputRef.current?.click()}
              >
                Import JSON Save
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => void handleImportFile(e)}
              />
            </div>
          </div>

          {notice && (
            <div
              className={`gow-status-banner ${notice.kind === 'ok' ? 'is-victory' : 'is-danger'}`}
              role="status"
            >
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>{notice.text}</span>
            </div>
          )}

          <div>
            <div className="gow-label">Live Markdown Preview</div>
            <pre className="gow-brag-pre">{markdown}</pre>
          </div>
        </div>
      </div>
    </div>
  );
};
