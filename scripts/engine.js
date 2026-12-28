/* SPINEFORGE // BEACON-OS — Deterministic Game Engine, 30/70 Reactor & Persistence */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.SPINEFORGE_ENGINE = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEYS = {
    DONE: "spine_ai_v2_done",
    PILLARS: "spine_ai_v2_pillars",
    THEME: "spine_ai_v2_theme",
    MINUTES: "spine_ai_v2_minutes",
    PRS: "spine_ai_v2_audited_prs",
    GAME_V3: "spine_ai_v3_game"
  };

  function clone(val) {
    return JSON.parse(JSON.stringify(val));
  }

  function clamp(num, min, max) {
    return Math.max(min, Math.min(max, num));
  }

  function createInitialState(data) {
    return {
      done: {},
      pillars: clone(data.INITIAL_PILLARS),
      loggedMinutes: 0,
      auditedPrs: 0,
      theme: "obsidian",
      sfxMuted: false,
      arcadeXp: 0,
      vibeRot: 0,
      combo: 0,
      bestCombo: 0,
      saboteurClears: 0,
      saboteurAttempts: 0,
      prodIncidents: 0,
      masteredDiffs: {},
      defeatedBosses: {},
      proofReceipts: {},
      prLogNotes: [],
      sprintsCompleted: 0,
      activeCardId: "card-iron-monk",
      draftedCardIds: ["card-iron-monk", "card-red-green", "card-buffer-hunter"]
    };
  }

  function loadFromStorage(storage, data) {
    const state = createInitialState(data);
    if (!storage) return state;

    try {
      const rawDone = storage.getItem(STORAGE_KEYS.DONE);
      if (rawDone) {
        const parsed = JSON.parse(rawDone);
        if (parsed && typeof parsed === "object") state.done = parsed;
      }
    } catch (_) {}

    try {
      const rawPillars = storage.getItem(STORAGE_KEYS.PILLARS);
      if (rawPillars) {
        const parsed = JSON.parse(rawPillars);
        if (Array.isArray(parsed) && parsed.length === 4) state.pillars = parsed;
      }
    } catch (_) {}

    try {
      const m = Number(storage.getItem(STORAGE_KEYS.MINUTES));
      if (!Number.isNaN(m) && m >= 0) state.loggedMinutes = m;
    } catch (_) {}

    try {
      const p = Number(storage.getItem(STORAGE_KEYS.PRS));
      if (!Number.isNaN(p) && p >= 0) state.auditedPrs = p;
    } catch (_) {}

    try {
      const t = storage.getItem(STORAGE_KEYS.THEME);
      if (t === "obsidian" || t === "studio") state.theme = t;
    } catch (_) {}

    try {
      const rawGame = storage.getItem(STORAGE_KEYS.GAME_V3);
      if (rawGame) {
        const g = JSON.parse(rawGame);
        if (g && typeof g === "object") {
          if (typeof g.sfxMuted === "boolean") state.sfxMuted = g.sfxMuted;
          if (typeof g.arcadeXp === "number" && g.arcadeXp >= 0) state.arcadeXp = g.arcadeXp;
          if (typeof g.vibeRot === "number") state.vibeRot = clamp(g.vibeRot, 0, 100);
          if (typeof g.combo === "number" && g.combo >= 0) state.combo = g.combo;
          if (typeof g.bestCombo === "number" && g.bestCombo >= 0) state.bestCombo = g.bestCombo;
          if (typeof g.saboteurClears === "number") state.saboteurClears = g.saboteurClears;
          if (typeof g.saboteurAttempts === "number") state.saboteurAttempts = g.saboteurAttempts;
          if (typeof g.prodIncidents === "number") state.prodIncidents = g.prodIncidents;
          if (g.masteredDiffs && typeof g.masteredDiffs === "object") state.masteredDiffs = g.masteredDiffs;
          if (g.defeatedBosses && typeof g.defeatedBosses === "object") state.defeatedBosses = g.defeatedBosses;
          if (g.proofReceipts && typeof g.proofReceipts === "object") state.proofReceipts = g.proofReceipts;
          if (Array.isArray(g.prLogNotes)) state.prLogNotes = g.prLogNotes.slice(0, 50);
          if (typeof g.sprintsCompleted === "number") state.sprintsCompleted = g.sprintsCompleted;
          if (typeof g.activeCardId === "string") state.activeCardId = g.activeCardId;
          if (Array.isArray(g.draftedCardIds) && g.draftedCardIds.length > 0) {
            state.draftedCardIds = g.draftedCardIds;
          }
        }
      }
    } catch (_) {}

    return state;
  }

  function saveToStorage(storage, state) {
    if (!storage) return;
    try {
      storage.setItem(STORAGE_KEYS.DONE, JSON.stringify(state.done));
      storage.setItem(STORAGE_KEYS.PILLARS, JSON.stringify(state.pillars));
      storage.setItem(STORAGE_KEYS.MINUTES, String(state.loggedMinutes));
      storage.setItem(STORAGE_KEYS.PRS, String(state.auditedPrs));
      storage.setItem(STORAGE_KEYS.THEME, state.theme);
      storage.setItem(
        STORAGE_KEYS.GAME_V3,
        JSON.stringify({
          sfxMuted: state.sfxMuted,
          arcadeXp: state.arcadeXp,
          vibeRot: state.vibeRot,
          combo: state.combo,
          bestCombo: state.bestCombo,
          saboteurClears: state.saboteurClears,
          saboteurAttempts: state.saboteurAttempts,
          prodIncidents: state.prodIncidents,
          masteredDiffs: state.masteredDiffs,
          defeatedBosses: state.defeatedBosses,
          proofReceipts: state.proofReceipts,
          prLogNotes: state.prLogNotes,
          sprintsCompleted: state.sprintsCompleted,
          activeCardId: state.activeCardId,
          draftedCardIds: state.draftedCardIds
        })
      );
    } catch (_) {}
  }

  function countTaskStats(state, data) {
    const counts = {
      total: 0,
      done: 0,
      byKind: {
        study: { total: 0, done: 0 },
        spine: { total: 0, done: 0 },
        ai: { total: 0, done: 0 },
        win: { total: 0, done: 0 }
      },
      taskXp: 0,
      receiptCount: 0,
      receiptXp: 0,
      stages: {}
    };

    data.STAGES.forEach((stage, idx) => {
      let sTotal = 0;
      let sDone = 0;
      stage.clusters.forEach((cluster) => {
        const bucket = counts.byKind[cluster.kind] || { total: 0, done: 0 };
        cluster.items.forEach((item) => {
          counts.total++;
          sTotal++;
          bucket.total++;
          const isDone = Boolean(state.done[item.id]);
          const receipt = state.proofReceipts[item.id];
          if (receipt && String(receipt.note || "").trim().length > 0) {
            counts.receiptCount++;
            counts.receiptXp += 55;
          }
          if (isDone) {
            counts.done++;
            sDone++;
            bucket.done++;
            counts.taskXp += item.xp || 100;
          }
        });
      });

      const bossCleared = Boolean(state.defeatedBosses[stage.bossId]);
      const prevStage = idx > 0 ? data.STAGES[idx - 1] : null;
      const prevStat = prevStage ? counts.stages[prevStage.id] : null;
      const unlocked =
        idx === 0 ||
        sDone > 0 ||
        bossCleared ||
        Boolean(prevStat && (prevStat.bossCleared || prevStat.pct >= 50));

      const pct = sTotal > 0 ? Math.round((sDone / sTotal) * 100) : 0;
      let status = "FOGGED";
      if (bossCleared && pct === 100) status = "SEALED";
      else if (bossCleared) status = "BOSS_CLEARED";
      else if (pct >= 50) status = "BOSS_READY";
      else if (unlocked) status = "ACTIVE";

      counts.stages[stage.id] = {
        total: sTotal,
        done: sDone,
        pct,
        bossCleared,
        unlocked,
        status
      };
    });

    return counts;
  }

  function computeReactorStatus(state, counts) {
    const spineUnits =
      counts.byKind.spine.done * 2 +
      counts.receiptCount +
      Math.floor(state.saboteurClears * 0.75) +
      Math.floor(state.loggedMinutes / 30);
    const aiUnits = counts.byKind.ai.done * 2 + Math.max(1, state.auditedPrs);
    const totalBuild = spineUnits + aiUnits;
    const spineSharePct =
      counts.done === 0 && state.saboteurClears === 0 && state.loggedMinutes === 0
        ? 30
        : clamp(Math.round((spineUnits / Math.max(1, totalBuild)) * 100), 5, 95);

    const effectiveRot = clamp(state.vibeRot, 0, 100);
    const buildActions =
      counts.byKind.spine.done + counts.byKind.ai.done + counts.byKind.win.done + state.saboteurClears;

    if (effectiveRot >= 60) {
      return {
        mode: "VIBE_ROT_LOCKOUT",
        label: "VIBE-ROT OVERLOAD",
        multiplier: 0.5,
        spineSharePct,
        vibeRot: effectiveRot,
        directive: "AI shortcuts locked! Clear 1 Saboteur PR Diff or complete a Manual Spine drill to purge Vibe-Rot below 60%."
      };
    }

    if (counts.byKind.study.done >= 3 && buildActions === 0) {
      return {
        mode: "TUTORIAL_DRIFT",
        label: "TUTORIAL DRIFT",
        multiplier: 0.65,
        spineSharePct,
        vibeRot: effectiveRot,
        directive: "Passive reading detected without build output. Ship 1 Manual Spine task or clear a Saboteur diff to restore full XP."
      };
    }

    const hasBalancedActivity =
      effectiveRot <= 25 &&
      (counts.byKind.spine.done >= 1 || state.saboteurClears >= 2 || counts.receiptCount >= 1) &&
      (counts.byKind.ai.done >= 1 || state.auditedPrs >= 1 || counts.byKind.win.done >= 1);

    if (hasBalancedActivity && spineSharePct >= 22 && spineSharePct <= 68) {
      return {
        mode: "FLOW_OVERCLOCK",
        label: "30/70 FLOW OVERCLOCK",
        multiplier: 2.0,
        spineSharePct,
        vibeRot: effectiveRot,
        directive: "Manual Spine & AI Velocity locked in 30/70 resonance. All Arena & Raid XP boosted 2.0x."
      };
    }

    const warmMult = effectiveRot === 0 && (counts.byKind.spine.done + state.saboteurClears > 0) ? 1.25 : 1.0;
    return {
      mode: "NOMINAL",
      label: "REACTOR NOMINAL",
      multiplier: warmMult,
      spineSharePct,
      vibeRot: effectiveRot,
      directive: "Combine 1 Manual Spine / Diff Audit with 1 AI Velocity / PR check to ignite 2.0x Flow Overclock."
    };
  }

  function resolveRank(totalXp, ranks) {
    let current = ranks[0];
    let next = null;
    for (let i = 0; i < ranks.length; i++) {
      if (totalXp >= ranks[i].minXp) {
        current = ranks[i];
        next = ranks[i + 1] || null;
      }
    }
    let progressPct = 100;
    let xpToNext = 0;
    if (next) {
      const span = Math.max(1, next.minXp - current.minXp);
      progressPct = clamp(Math.round(((totalXp - current.minXp) / span) * 100), 0, 100);
      xpToNext = Math.max(0, next.minXp - totalXp);
    }
    return { current, next, progressPct, xpToNext };
  }

  function computeTelemetry(state, data) {
    const counts = countTaskStats(state, data);
    const reactor = computeReactorStatus(state, counts);
    const focusXp = Math.round(state.loggedMinutes * 3);
    const workdayPrXp = state.auditedPrs * 65;
    const totalXp = counts.taskXp + counts.receiptXp + focusXp + workdayPrXp + state.arcadeXp;
    const rankInfo = resolveRank(totalXp, data.RANKS);
    const bossesCleared = Object.keys(state.defeatedBosses).filter((k) => state.defeatedBosses[k]).length;
    const relics = data.BOSS_RAIDS.filter((b) => state.defeatedBosses[b.id]).map((b) => ({
      bossId: b.id,
      stageId: b.stageId,
      name: b.relic
    }));

    return {
      counts,
      reactor,
      totalXp,
      focusXp,
      workdayPrXp,
      rankInfo,
      bossesCleared,
      totalBosses: data.BOSS_RAIDS.length,
      relics
    };
  }

  function findTaskWithKind(data, taskId) {
    for (const stage of data.STAGES) {
      for (const cluster of stage.clusters) {
        for (const item of cluster.items) {
          if (item.id === taskId) {
            return { stage, cluster, item, kind: cluster.kind };
          }
        }
      }
    }
    return null;
  }

  function toggleTask(state, data, taskId, checked) {
    const found = findTaskWithKind(data, taskId);
    if (!found) return { ok: false, reason: "unknown_task" };

    const countsBefore = countTaskStats(state, data);
    const reactorBefore = computeReactorStatus(state, countsBefore);

    if (checked && found.kind === "ai" && reactorBefore.mode === "VIBE_ROT_LOCKOUT") {
      return {
        ok: false,
        reason: "vibe_rot_lockout",
        message: "VIBE-ROT LOCKOUT (>=60%): Purge Vibe-Rot by catching 1 Saboteur PR bug or completing a Manual Spine drill before checking off AI Velocity plumbing!"
      };
    }

    if (checked) {
      state.done[taskId] = true;
      if (found.kind === "spine") {
        state.vibeRot = clamp(state.vibeRot - 25, 0, 100);
      } else if (found.kind === "ai") {
        const spineDone = countsBefore.byKind.spine.done + state.saboteurClears;
        if (spineDone === 0) {
          state.vibeRot = clamp(state.vibeRot + 20, 0, 100);
        } else {
          state.vibeRot = clamp(state.vibeRot + 6, 0, 100);
        }
      } else if (found.kind === "win") {
        state.vibeRot = clamp(state.vibeRot - 15, 0, 100);
      }
    } else {
      delete state.done[taskId];
    }

    return { ok: true, kind: found.kind, item: found.item };
  }

  function saveProofReceipt(state, data, taskId, noteText) {
    const found = findTaskWithKind(data, taskId);
    if (!found) return { ok: false };
    const trimmed = String(noteText || "").trim();
    if (!trimmed) {
      delete state.proofReceipts[taskId];
      return { ok: true, cleared: true };
    }
    const isNew = !state.proofReceipts[taskId];
    state.proofReceipts[taskId] = {
      note: trimmed.slice(0, 360),
      savedAt: new Date().toISOString()
    };
    state.done[taskId] = true;
    if (isNew) {
      state.vibeRot = clamp(state.vibeRot - 20, 0, 100);
    }
    return { ok: true, isNew };
  }

  function evaluateSaboteurVerdict(state, data, payload) {
    const diff = data.SABOTEUR_DIFFS.find((d) => d.id === payload.diffId);
    if (!diff) return { ok: false, error: "Diff not found" };

    const telemetryBefore = computeTelemetry(state, data);
    const reactorMult = telemetryBefore.reactor.multiplier;
    const rem = clamp(Number(payload.remainingSec) || 0, 0, 120);
    const timeBonus = Math.round(rem * 0.6);

    state.saboteurAttempts++;

    // Clean PR
    if (diff.isClean) {
      if (payload.decision === "ship") {
        state.combo++;
        state.bestCombo = Math.max(state.bestCombo, state.combo);
        state.saboteurClears++;
        state.auditedPrs++;
        state.masteredDiffs[diff.id] = true;
        state.vibeRot = clamp(state.vibeRot - 18, 0, 100);
        const comboMult = 1 + Math.min(state.combo - 1, 6) * 0.25;
        const xpEarned = Math.round((125 + timeBonus) * comboMult * reactorMult);
        state.arcadeXp += xpEarned;
        return {
          ok: true,
          outcome: "clean_ship",
          xpEarned,
          combo: state.combo,
          headline: "CLEAN DIFF SHIPPED TO PROD",
          postMortem: diff.postMortem,
          fixSnippet: diff.fixSnippet
        };
      } else {
        state.combo = 0;
        return {
          ok: true,
          outcome: "false_reject",
          xpEarned: 0,
          combo: 0,
          headline: "FALSE ALARM — BLOCKED CLEAN CODE",
          postMortem: diff.postMortem,
          fixSnippet: diff.fixSnippet
        };
      }
    }

    // Sabotaged PR — user wrongly clicked Ship!
    if (payload.decision === "ship") {
      state.combo = 0;
      state.prodIncidents++;
      state.vibeRot = clamp(state.vibeRot + 28, 0, 100);
      return {
        ok: true,
        outcome: "sev1",
        xpEarned: 0,
        combo: 0,
        vibeRotAdded: 28,
        headline: `SEV-1 PROD INCIDENT // MERGED ${diff.violatedGate} HALLUCINATION`,
        postMortem: diff.postMortem,
        fixSnippet: diff.fixSnippet,
        expectedLines: diff.bugLines,
        expectedGate: diff.violatedGate
      };
    }

    // Sabotaged PR — user rejected: inspect line & gate accuracy
    const lineHit = diff.bugLines.includes(Number(payload.selectedLine));
    const gateHit = payload.selectedGate === diff.violatedGate;

    if (lineHit && gateHit) {
      state.combo++;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      state.saboteurClears++;
      state.auditedPrs++;
      state.masteredDiffs[diff.id] = true;
      state.vibeRot = clamp(state.vibeRot - 25, 0, 100);
      const comboMult = 1 + Math.min(state.combo - 1, 6) * 0.25;
      const xpEarned = Math.round((165 + timeBonus) * comboMult * reactorMult);
      state.arcadeXp += xpEarned;
      return {
        ok: true,
        outcome: "bullseye",
        xpEarned,
        combo: state.combo,
        headline: `SABOTEUR NEUTRALIZED // ${diff.violatedGate} LOCKED`,
        postMortem: diff.postMortem,
        fixSnippet: diff.fixSnippet,
        expectedLines: diff.bugLines,
        expectedGate: diff.violatedGate
      };
    }

    if (lineHit || gateHit) {
      state.saboteurClears++;
      state.vibeRot = clamp(state.vibeRot - 10, 0, 100);
      const xpEarned = Math.round(80 * reactorMult);
      state.arcadeXp += xpEarned;
      const partialNote = lineHit
        ? `Pinned the poisoned line, but cited ${payload.selectedGate || "no gate"} instead of ${diff.violatedGate}.`
        : `Cited ${diff.violatedGate} accurately, but flagged line ${payload.selectedLine || "none"} instead of lines ${diff.bugLines.join("/")}.`;
      return {
        ok: true,
        outcome: "partial",
        xpEarned,
        combo: state.combo,
        headline: `PARTIAL INTERCEPT // ${partialNote}`,
        postMortem: diff.postMortem,
        fixSnippet: diff.fixSnippet,
        expectedLines: diff.bugLines,
        expectedGate: diff.violatedGate
      };
    }

    state.combo = 0;
    state.vibeRot = clamp(state.vibeRot + 10, 0, 100);
    return {
      ok: true,
      outcome: "missed_target",
      xpEarned: 0,
      combo: 0,
      headline: `MISDIAGNOSED // ACTUAL FAULT ON LINES ${diff.bugLines.join(", ")} (${diff.violatedGate})`,
      postMortem: diff.postMortem,
      fixSnippet: diff.fixSnippet,
      expectedLines: diff.bugLines,
      expectedGate: diff.violatedGate
    };
  }

  function createBossSession(data, bossId) {
    const boss = data.BOSS_RAIDS.find((b) => b.id === bossId) || data.BOSS_RAIDS[0];
    return {
      bossId: boss.id,
      phaseIdx: 0,
      bossHp: 300,
      maxBossHp: 300,
      shield: 3,
      maxShield: 3,
      status: "in_progress", // in_progress | victory | breached
      lastFeedback: null,
      lastCorrect: null
    };
  }

  function submitBossAnswer(state, data, session, optionId) {
    const boss = data.BOSS_RAIDS.find((b) => b.id === session.bossId);
    if (!boss || session.status !== "in_progress") return { ok: false };

    const phaseObj = boss.phases[session.phaseIdx];
    const opt = phaseObj.options.find((o) => o.id === optionId);
    if (!opt) return { ok: false };

    if (opt.correct) {
      session.bossHp = Math.max(0, session.bossHp - 100);
      session.lastFeedback = opt.feedback;
      session.lastCorrect = true;

      if (session.phaseIdx + 1 >= boss.phases.length) {
        session.status = "victory";
        const firstClear = !state.defeatedBosses[boss.id];
        state.defeatedBosses[boss.id] = true;
        state.vibeRot = clamp(state.vibeRot - 40, 0, 100);
        const telemetry = computeTelemetry(state, data);
        const baseReward = firstClear ? boss.xpReward : 110;
        const xpEarned = Math.round(baseReward * (firstClear ? 1 : telemetry.reactor.multiplier * 0.5 + 0.5));
        state.arcadeXp += xpEarned;
        return {
          ok: true,
          correct: true,
          victory: true,
          firstClear,
          xpEarned,
          relic: boss.relic,
          feedback: opt.feedback
        };
      } else {
        session.phaseIdx++;
        return {
          ok: true,
          correct: true,
          victory: false,
          xpEarned: 0,
          feedback: opt.feedback
        };
      }
    } else {
      session.shield = Math.max(0, session.shield - 1);
      session.lastFeedback = opt.feedback;
      session.lastCorrect = false;
      state.vibeRot = clamp(state.vibeRot + 8, 0, 100);
      if (session.shield <= 0) {
        session.status = "breached";
        state.prodIncidents++;
      }
      return {
        ok: true,
        correct: false,
        breached: session.status === "breached",
        feedback: opt.feedback
      };
    }
  }

  function draftSprintCards(state, data, rngFn) {
    const rand = typeof rngFn === "function" ? rngFn : Math.random;
    const pool = data.SPRINT_CARDS.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    const picked = pool.slice(0, 3).map((c) => c.id);
    state.draftedCardIds = picked;
    if (!picked.includes(state.activeCardId)) {
      state.activeCardId = picked[0];
    }
    return picked;
  }

  function completeSprintSession(state, data, minutesCompleted) {
    const mins = Math.max(1, Number(minutesCompleted) || 20);
    const card =
      data.SPRINT_CARDS.find((c) => c.id === state.activeCardId) || data.SPRINT_CARDS[0];
    state.sprintsCompleted++;
    state.vibeRot = clamp(state.vibeRot - (card.purgeRot || 20), 0, 100);
    const xpEarned = Math.round(mins * 3.5 * card.mult + card.bonusXp);
    state.arcadeXp += xpEarned;
    return {
      xpEarned,
      card,
      sprintsCompleted: state.sprintsCompleted
    };
  }

  function logWorkdayAuditedPr(state, noteText) {
    state.auditedPrs++;
    state.vibeRot = clamp(state.vibeRot - 12, 0, 100);
    const cleanNote = String(noteText || "").trim();
    if (cleanNote) {
      state.prLogNotes.unshift({
        note: cleanNote.slice(0, 220),
        at: new Date().toISOString()
      });
      state.prLogNotes = state.prLogNotes.slice(0, 50);
      state.arcadeXp += 35;
    }
    return { auditedPrs: state.auditedPrs };
  }

  function generateBragDocMarkdown(state, data) {
    const t = computeTelemetry(state, data);
    const lines = [];
    lines.push("# Backend & Systems Engineering Brag-Doc (Manual Spine · AI Velocity)");
    lines.push("");
    lines.push(`- **Rank Achieved:** ${t.rankInfo.current.code} · ${t.rankInfo.current.title} (${t.totalXp} XP)`);
    lines.push(`- **Progression:** ${t.counts.done}/${t.counts.total} Milestones (${Math.round((t.counts.done / Math.max(1, t.counts.total)) * 100)}%) · ${t.bossesCleared}/${t.totalBosses} SEV-1 Architecture Raids Sealed`);
    lines.push(`- **Manual Spine Focus:** ${(state.loggedMinutes / 60).toFixed(1)} hrs (${state.sprintsCompleted} Monk Sprints) · **AI PRs Audited:** ${state.auditedPrs} (Best Saboteur Streak: ${state.bestCombo}x)`);
    lines.push("");
    lines.push("## 1. Unassisted Skill Calibration (1.0 → 5.0)");
    state.pillars.forEach((p) => {
      lines.push(`- **${p.name}:** ${p.score.toFixed(1)} / 5.0 *(Target: ${p.target.toFixed(1)})*`);
    });
    lines.push("");
    lines.push("## 2. Verified Monday-to-Friday Work Wins & Proof-of-Spine Receipts");
    let hasReceipts = false;
    data.STAGES.forEach((stage) => {
      stage.clusters.forEach((cluster) => {
        cluster.items.forEach((item) => {
          const r = state.proofReceipts[item.id];
          if (r && r.note) {
            hasReceipts = true;
            lines.push(`- **[Stage ${stage.num} · ${item.badge}] ${item.title}**`);
            lines.push(`  - *Receipt:* ${r.note}`);
          }
        });
      });
    });
    if (!hasReceipts) {
      lines.push("- *No Proof-of-Spine receipts logged yet. Click `[+ Proof]` on any roadmap item to record commit SHAs, Work PRs, or EXPLAIN ms wins.*");
    }
    if (state.prLogNotes.length > 0) {
      lines.push("");
      lines.push("## 3. Daily 5-Point AI PR Audit Log");
      state.prLogNotes.forEach((entry) => {
        lines.push(`- \`${entry.at.slice(0, 10)}\` — ${entry.note}`);
      });
    }
    if (t.relics.length > 0) {
      lines.push("");
      lines.push("## 4. Architecture Raid Seals Earned");
      t.relics.forEach((rel) => {
        lines.push(`- ★ **${rel.name}** (${rel.stageId.toUpperCase()})`);
      });
    }
    lines.push("");
    return lines.join("\n");
  }

  return {
    STORAGE_KEYS,
    createInitialState,
    loadFromStorage,
    saveToStorage,
    countTaskStats,
    computeReactorStatus,
    resolveRank,
    computeTelemetry,
    findTaskWithKind,
    toggleTask,
    saveProofReceipt,
    evaluateSaboteurVerdict,
    createBossSession,
    submitBossAnswer,
    draftSprintCards,
    completeSprintSession,
    logWorkdayAuditedPr,
    generateBragDocMarkdown
  };
});
