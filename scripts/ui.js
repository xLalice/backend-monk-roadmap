/* SPINEFORGE // BEACON-OS — Interactive Cockpit UI Controller */
(function () {
  "use strict";

  const DATA = window.SPINEFORGE_DATA;
  const ENGINE = window.SPINEFORGE_ENGINE;
  const AUDIO = window.SPINEFORGE_AUDIO;

  if (!DATA || !ENGINE) return;

  const BASE_TITLE = "SPINEFORGE // Manual Spine · AI Velocity";
  let state = ENGINE.loadFromStorage(window.localStorage, DATA);
  AUDIO.setMuted(state.sfxMuted);

  // UI Ephemeral State
  let activeView = "playbook";
  let filterMode = "all";
  let searchTerm = "";
  let foldedAll = false;
  let openProofTaskId = null;

  // Monk Sprint Timer Ephemeral State
  let timerInterval = null;
  let activePresetMin = 45;
  let remainingSec = 45 * 60;
  let chaosFiredThisSprint = false;

  // Saboteur Arena Ephemeral State
  let saboteurStageFilter = "all";
  let currentDiffIndex = 0;
  let selectedDiffLine = null;
  let selectedGateId = null;
  let diffResolved = false;
  let saboteurTimed = true;
  let saboteurRemainingSec = 90;
  let saboteurTimerInterval = null;

  // Boss Raid Ephemeral State
  let activeBossSession = ENGINE.createBossSession(DATA, DATA.BOSS_RAIDS[0].id);

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function persist() {
    ENGINE.saveToStorage(window.localStorage, state);
  }

  function showToast(text, isAlert) {
    const layer = document.getElementById("xpToastLayer");
    if (!layer) return;
    const div = document.createElement("div");
    div.className = "xp-toast" + (isAlert ? " is-alert" : "");
    div.textContent = text;
    layer.appendChild(div);
    setTimeout(() => {
      if (div.parentNode) div.parentNode.removeChild(div);
    }, 2450);
  }

  function triggerShake() {
    document.body.classList.remove("is-shaking");
    void document.body.offsetWidth;
    document.body.classList.add("is-shaking");
    setTimeout(() => document.body.classList.remove("is-shaking"), 420);
  }

  function applyTheme(theme) {
    state.theme = theme === "studio" ? "studio" : "obsidian";
    document.documentElement.setAttribute("data-theme", state.theme);
    const btn = document.getElementById("themeToggleBtn");
    if (btn) btn.textContent = state.theme === "obsidian" ? "Studio Light" : "Obsidian Dark";
  }

  function syncAudioBtn() {
    const btn = document.getElementById("sfxToggleBtn");
    if (btn) btn.textContent = state.sfxMuted ? "SFX: OFF" : "SFX: ON";
  }

  function getActiveSprintCard() {
    return DATA.SPRINT_CARDS.find((c) => c.id === state.activeCardId) || DATA.SPRINT_CARDS[0];
  }

  /* ---------- HUD & 30/70 REACTOR ---------- */
  function renderHudAndReactor() {
    const t = ENGINE.computeTelemetry(state, DATA);

    document.getElementById("rankBadgeHud").textContent =
      `${t.rankInfo.current.code} · ${t.rankInfo.current.title}`;
    document.getElementById("xpBadgeHud").textContent = `${t.totalXp.toLocaleString()} XP`;

    const comboEl = document.getElementById("comboBadgeHud");
    comboEl.textContent = `STREAK ${state.combo}x`;
    comboEl.classList.toggle("is-hot", state.combo >= 2);

    const activeCard = getActiveSprintCard();
    document.getElementById("toggleSprintDeckBtn").textContent =
      `Contract: ${activeCard.name} (${activeCard.mult}x)`;

    // Reactor Panel
    const rBox = document.getElementById("reactorBox");
    rBox.className = `reactor-box mode-${t.reactor.mode}`;
    document.getElementById("reactorStateBadge").textContent = t.reactor.label;
    document.getElementById("reactorMultBadge").textContent = `${t.reactor.multiplier.toFixed(2)}x XP`;

    document.getElementById("spineShareText").textContent =
      `${t.reactor.spineSharePct}% Spine / ${100 - t.reactor.spineSharePct}% AI`;
    document.getElementById("spineShareFill").style.width = `${t.reactor.spineSharePct}%`;

    document.getElementById("vibeRotText").textContent = `${t.reactor.vibeRot}%`;
    document.getElementById("vibeRotFill").style.width = `${t.reactor.vibeRot}%`;
    document.getElementById("reactorDirectiveText").textContent = t.reactor.directive;

    document.getElementById("rankProgressLabel").textContent =
      `${t.rankInfo.current.code} · ${t.rankInfo.current.title}`;
    document.getElementById("rankNextText").textContent = t.rankInfo.next
      ? `${t.rankInfo.xpToNext.toLocaleString()} XP to ${t.rankInfo.next.title}`
      : "MAX TIER ACHIEVED";
    document.getElementById("rankProgressFill").style.width = `${t.rankInfo.progressPct}%`;

    // Mode tab dynamic counters
    const masteredCount = Object.keys(state.masteredDiffs).length;
    document.getElementById("tabSaboteurCount").textContent =
      `${masteredCount}/${DATA.SABOTEUR_DIFFS.length}`;
    document.getElementById("tabRaidsCount").textContent =
      `${t.bossesCleared}/${t.totalBosses}`;
    document.getElementById("tabVaultReceipts").textContent =
      `${t.counts.receiptCount} Proofs`;

    // Left Rail Telemetry
    const pct = t.counts.total > 0 ? Math.round((t.counts.done / t.counts.total) * 100) : 0;
    document.getElementById("overallPct").textContent = `${pct}%`;
    document.getElementById("overallFill").style.width = `${pct}%`;
    document.getElementById("overallBar").setAttribute("aria-valuenow", String(pct));
    document.getElementById("overallCountText").textContent =
      `${t.counts.done} of ${t.counts.total} milestones · ${t.bossesCleared}/6 raids sealed.`;

    const hrs = (state.loggedMinutes / 60).toFixed(1);
    document.getElementById("loggedFocusReadout").textContent =
      state.loggedMinutes >= 60
        ? `${hrs}h spine focus (${state.sprintsCompleted} sprints)`
        : `${state.loggedMinutes}m spine focus (${state.sprintsCompleted} sprints)`;

    document.getElementById("auditedPrCountText").textContent =
      `${state.auditedPrs} AI PR${state.auditedPrs === 1 ? "" : "s"} Audited`;

    // Nav stage badges
    DATA.STAGES.forEach((stage) => {
      const st = t.counts.stages[stage.id];
      const navBadge = document.querySelector(`[data-nav-count="${stage.id}"]`);
      if (navBadge && st) {
        navBadge.textContent = `${st.done}/${st.total}${st.bossCleared ? " ★" : ""}`;
      }
      const streamBadge = document.querySelector(`[data-stage-count="${stage.id}"]`);
      if (streamBadge && st) {
        streamBadge.textContent = `${st.done}/${st.total}${st.bossCleared ? " · RAID SEALED ★" : ""}`;
      }
    });

    renderTopologyMap(t);
  }

  /* ---------- FOG-OF-WAR BEACON-CRM TOPOLOGY MAP ---------- */
  function renderTopologyMap(telemetry) {
    const host = document.getElementById("topologyGrid");
    if (!host) return;
    const statusLabelMap = {
      SEALED: "SEALED ★",
      BOSS_CLEARED: "RAID WON ★",
      BOSS_READY: "BOSS READY",
      ACTIVE: "ACTIVE",
      FOGGED: "FOG OF WAR"
    };

    host.innerHTML = DATA.STAGES.map((stage) => {
      const st = telemetry.counts.stages[stage.id];
      return `
        <div class="topo-node status-${esc(st.status)}">
          <div class="topo-top">
            <span>STAGE ${esc(stage.num)}</span>
            <span class="topo-status-tag">${esc(statusLabelMap[st.status] || st.status)}</span>
          </div>
          <h3 class="topo-title">${esc(stage.nodeLabel)}</h3>
          <div class="topo-progress">${st.done}/${st.total} nodes · ${st.pct}%</div>
          <div class="meter-bar-wrap">
            <div class="meter-bar-fill ${st.bossCleared ? "is-rank" : ""}" style="width:${st.pct}%"></div>
          </div>
          <div class="topo-actions">
            <button type="button" class="topo-btn" data-jump-stage="${esc(stage.id)}">Nodes ↓</button>
            <button type="button" class="topo-btn" data-launch-boss="${esc(stage.bossId)}">${st.bossCleared ? "Replay ★" : "Raid Boss"}</button>
          </div>
        </div>
      `;
    }).join("");
  }

  /* ---------- MONK SPRINT CARD DRAWER ---------- */
  function renderSprintCards() {
    const grid = document.getElementById("sprintCardsGrid");
    if (!grid) return;
    const cards = state.draftedCardIds
      .map((id) => DATA.SPRINT_CARDS.find((c) => c.id === id))
      .filter(Boolean);

    grid.innerHTML = cards
      .map((card) => {
        const selected = card.id === state.activeCardId;
        return `
          <button type="button" class="sprint-card ${selected ? "is-selected" : ""}" data-select-card="${esc(card.id)}">
            <div class="sprint-card-head">
              <span>${esc(card.code)} · ${esc(card.tag)}</span>
              <span>${card.mult.toFixed(2)}x XP</span>
            </div>
            <h3 class="sprint-card-name">${esc(card.name)}</h3>
            <p class="sprint-card-rule">${esc(card.rule)}</p>
            <div class="sprint-card-foot">+${card.bonusXp} Completion XP · −${card.purgeRot}% Vibe-Rot</div>
          </button>
        `;
      })
      .join("");
  }

  function triggerChaosInjection() {
    const t = ENGINE.computeTelemetry(state, DATA);
    const activeStages = DATA.STAGES.filter((s) => t.counts.stages[s.id]?.unlocked).map((s) => s.id);
    const pool = DATA.CHAOS_EVENTS.filter((ev) => activeStages.includes(ev.stage));
    const source = pool.length > 0 ? pool : DATA.CHAOS_EVENTS;
    const picked = source[Math.floor(Math.random() * source.length)];

    document.getElementById("chaosTitle").textContent = picked.title;
    document.getElementById("chaosPrompt").textContent = picked.prompt;
    document.getElementById("chaosBanner").classList.add("is-active");
    AUDIO.chaosPing();
    showToast(`${picked.title} INJECTED`, true);
  }

  /* ---------- VIEW SWITCHER ---------- */
  function switchView(viewName) {
    activeView = viewName;
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.setAttribute("aria-selected", tab.getAttribute("data-view") === viewName ? "true" : "false");
    });
    document.querySelectorAll(".view-panel").forEach((panel) => {
      panel.classList.toggle("is-active", panel.id === `view-${viewName}`);
    });

    if (viewName === "saboteur") {
      renderSaboteurArena();
      startSaboteurClockIfNeeded();
    } else {
      stopSaboteurClock();
    }

    if (viewName === "raids") {
      renderBossRaidsView();
    }

    if (viewName === "vault") {
      renderVaultView();
    }
  }

  /* ---------- VIEW 1: 6-STAGE PLAYBOOK STREAM ---------- */
  function itemMatches(item, kind, stageContext) {
    const checked = Boolean(state.done[item.id]);
    if (filterMode === "todo" && checked) return false;
    if (filterMode === "spine" && kind !== "spine") return false;
    if (filterMode === "ai" && kind !== "ai") return false;
    if (filterMode === "win" && kind !== "win") return false;

    if (searchTerm) {
      const receiptNote = state.proofReceipts[item.id]?.note || "";
      const hay = `${item.title} ${item.detail || ""} ${item.badge} ${receiptNote} ${stageContext}`.toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  }

  function renderPlaybookStream() {
    const host = document.getElementById("streamContainer");
    const t = ENGINE.computeTelemetry(state, DATA);
    let out = "";
    let shownItems = 0;

    DATA.STAGES.forEach((stage) => {
      const st = t.counts.stages[stage.id];
      const stageContext = `${stage.title} ${stage.tokens.join(" ")} ${stage.whySmooth}`;
      let clustersHtml = "";
      let sShown = 0;

      stage.clusters.forEach((cluster) => {
        let rowsHtml = "";
        cluster.items.forEach((item) => {
          const isDone = Boolean(state.done[item.id]);
          if (!itemMatches(item, cluster.kind, stageContext)) return;
          sShown++;
          shownItems++;

          const receipt = state.proofReceipts[item.id];
          const isProofOpen = openProofTaskId === item.id;

          let titleMarkup = `<span class="task-title">${esc(item.title)}</span>`;
          if (item.specKey) {
            titleMarkup = `<a href="${esc(item.url)}" data-open-spec="${esc(item.specKey)}" class="task-title">${esc(item.title)}</a>`;
          } else if (item.url) {
            titleMarkup = `<a href="${esc(item.url)}" target="_blank" rel="noopener" class="task-title">${esc(item.title)}</a>`;
          }

          const kindClass =
            cluster.kind === "spine"
              ? "kind-spine"
              : cluster.kind === "ai"
              ? "kind-ai"
              : cluster.kind === "win"
              ? "kind-win"
              : "";

          rowsHtml += `
            <li class="task-row ${kindClass} ${isDone ? "is-completed" : ""}">
              <div class="task-row-main">
                <input
                  type="checkbox"
                  class="task-check"
                  id="task-${esc(item.id)}"
                  data-task-id="${esc(item.id)}"
                  ${isDone ? "checked" : ""}
                  aria-label="Mark ${esc(item.title)} completed"
                />
                <div class="task-body">
                  <label for="task-${esc(item.id)}">${titleMarkup}</label>
                  <span class="task-kind-pill">${esc(item.badge)}</span>
                  <span class="task-xp-pill">+${item.xp} XP</span>
                  ${item.detail ? `<div class="task-detail">${esc(item.detail)}</div>` : ""}
                  <div class="task-meta-bar">
                    <button type="button" class="proof-toggle-btn ${receipt ? "has-proof" : ""}" data-proof-toggle="${esc(item.id)}">
                      ${receipt ? "★ Proof Logged (+55 XP)" : "+ Log Proof / Receipt"}
                    </button>
                    ${receipt ? `<span class="proof-saved-preview">${esc(receipt.note)}</span>` : ""}
                  </div>
                </div>
              </div>
              <div class="proof-drawer ${isProofOpen ? "is-open" : ""}" id="proof-drawer-${esc(item.id)}">
                <input
                  type="text"
                  class="proof-input"
                  id="proof-input-${esc(item.id)}"
                  value="${esc(receipt ? receipt.note : "")}"
                  placeholder="${esc(item.proofHint || "Commit SHA, EXPLAIN ms win, or root-cause takeaway...")}"
                />
                <button type="button" class="btn btn-done btn-mono" data-proof-save="${esc(item.id)}">Save Receipt</button>
              </div>
            </li>
          `;
        });

        if (rowsHtml) {
          const headClass =
            cluster.kind === "spine"
              ? "is-spine"
              : cluster.kind === "ai"
              ? "is-ai"
              : cluster.kind === "win"
              ? "is-win"
              : "";
          clustersHtml += `
            <div>
              <h4 class="cluster-heading ${headClass}">${esc(cluster.heading)}</h4>
              <ul class="task-list">${rowsHtml}</ul>
            </div>
          `;
        }
      });

      if (sShown > 0) {
        const tokensHtml = stage.tokens.map((tok) => `<span class="tech-token">${esc(tok)}</span>`).join("");
        const stageSpecKey = stage.id;
        out += `
          <article class="stage-unit" data-collapsed="${foldedAll ? "true" : "false"}" id="${esc(stage.id)}">
            <button type="button" class="stage-header-btn" aria-expanded="${foldedAll ? "false" : "true"}">
              <div>
                <span class="stage-eyebrow">${esc(stage.eyebrow)}</span>
                <h2 class="stage-title">${esc(stage.title)}</h2>
                <div class="token-row">${tokensHtml}</div>
              </div>
              <div class="stage-meta-right">
                <span data-stage-count="${esc(stage.id)}">${st.done}/${st.total}${st.bossCleared ? " · RAID SEALED ★" : ""}</span>
                <span class="fold-arrow" aria-hidden="true">▾</span>
              </div>
            </button>
            <div class="stage-collapse">
              <div class="stage-collapse-inner">
                <div class="stage-spread">
                  <div class="transfer-col">
                    <div class="transfer-brief">
                      <span class="transfer-label">Why Zero Cliff Here</span>
                      ${esc(stage.whySmooth)}
                    </div>
                    <div class="stage-cta-stack">
                      <button type="button" class="btn btn-mono" data-open-spec="${esc(stageSpecKey)}">Read Stage ${esc(stage.num)} SPEC.md →</button>
                      <button type="button" class="btn btn-signal btn-mono" data-launch-boss="${esc(stage.bossId)}">
                        ${st.bossCleared ? `★ Boss Sealed — Replay Stage ${stage.num} Raid` : `⚔ Launch Stage ${stage.num} Boss Incident Raid`}
                      </button>
                      <button type="button" class="btn btn-mono" data-stage-saboteur="${esc(stage.id)}">Audit Stage ${esc(stage.num)} AI PR Diffs →</button>
                    </div>
                  </div>
                  <div class="task-clusters">${clustersHtml}</div>
                </div>
              </div>
            </div>
          </article>
        `;
      }
    });

    host.innerHTML = out;
    document.getElementById("emptyBox").classList.toggle("is-shown", shownItems === 0);
    renderHudAndReactor();
  }

  /* ---------- VIEW 2: AI PR DIFF SABOTEUR ARENA ---------- */
  function getFilteredDiffPool() {
    let pool = DATA.SABOTEUR_DIFFS;
    if (saboteurStageFilter === "unmastered") {
      const unmastered = pool.filter((d) => !state.masteredDiffs[d.id]);
      if (unmastered.length > 0) pool = unmastered;
    } else if (saboteurStageFilter !== "all") {
      const byStage = pool.filter((d) => d.stage === saboteurStageFilter);
      if (byStage.length > 0) pool = byStage;
    }
    return pool;
  }

  function currentSaboteurDiff() {
    const pool = getFilteredDiffPool();
    if (currentDiffIndex >= pool.length || currentDiffIndex < 0) currentDiffIndex = 0;
    return pool[currentDiffIndex];
  }

  function stopSaboteurClock() {
    if (saboteurTimerInterval) {
      clearInterval(saboteurTimerInterval);
      saboteurTimerInterval = null;
    }
  }

  function updateSaboteurClockDom() {
    const el = document.getElementById("saboteurClock");
    if (!el) return;
    if (!saboteurTimed) {
      el.textContent = "UNTIMED";
      el.classList.remove("is-urgent");
      return;
    }
    const m = Math.floor(saboteurRemainingSec / 60);
    const s = saboteurRemainingSec % 60;
    el.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    el.classList.toggle("is-urgent", saboteurRemainingSec <= 20 && !diffResolved);
  }

  function startSaboteurClockIfNeeded() {
    stopSaboteurClock();
    if (!saboteurTimed || diffResolved || activeView !== "saboteur") {
      updateSaboteurClockDom();
      return;
    }
    updateSaboteurClockDom();
    saboteurTimerInterval = setInterval(() => {
      if (diffResolved || activeView !== "saboteur") {
        stopSaboteurClock();
        return;
      }
      saboteurRemainingSec--;
      updateSaboteurClockDom();
      if (saboteurRemainingSec <= 0) {
        stopSaboteurClock();
        // Auto-timeout: counts as unreviewed auto-merge hazard if poisoned!
        handleSaboteurDecision("ship", true);
      }
    }, 1000);
  }

  function loadSaboteurDiffAtIndex(nextIdx) {
    const pool = getFilteredDiffPool();
    currentDiffIndex = ((nextIdx % pool.length) + pool.length) % pool.length;
    selectedDiffLine = null;
    selectedGateId = null;
    diffResolved = false;
    saboteurRemainingSec = 90;
    renderSaboteurArena();
    startSaboteurClockIfNeeded();
  }

  function renderSaboteurArena() {
    const diff = currentSaboteurDiff();
    const pool = getFilteredDiffPool();
    if (!diff) return;

    const masteredCount = Object.keys(state.masteredDiffs).length;
    document.getElementById("saboteurMasteryReadout").textContent =
      `${masteredCount}/${DATA.SABOTEUR_DIFFS.length} Mastered · Queue ${currentDiffIndex + 1}/${pool.length} · Incidents ${state.prodIncidents}`;

    document.getElementById("saboteurTimedToggle").textContent =
      saboteurTimed ? "90s Clock: ON" : "Clock: UNTIMED";

    document.getElementById("diffPrTitle").textContent = `[${diff.id}] ${diff.title}`;
    document.getElementById("diffFilePath").textContent = `${diff.file} · ${diff.aiModelTag}`;
    document.getElementById("diffMasteredBadge").textContent =
      state.masteredDiffs[diff.id] ? "★ MASTERED" : "UNVERIFIED DIFF";

    // Diff Lines
    const linesHost = document.getElementById("diffLinesList");
    linesHost.innerHTML = diff.lines
      .map((ln) => {
        const isSel = selectedDiffLine === ln.n;
        const isBugRevealed = diffResolved && !diff.isClean && diff.bugLines.includes(ln.n);
        const sym = ln.kind === "add" ? "+" : ln.kind === "del" ? "-" : " ";
        return `
          <li
            class="diff-line kind-${esc(ln.kind)} ${isSel ? "is-selected" : ""} ${isBugRevealed ? "is-revealed-bug" : ""}"
            data-diff-line="${ln.n}"
            role="button"
            tabindex="0"
          >
            <span class="diff-ln">${ln.n}</span>
            <span class="diff-sym">${sym}</span>
            <span class="diff-code">${esc(ln.code)}</span>
          </li>
        `;
      })
      .join("");

    // Target readout
    const targetEl = document.getElementById("selectedLineReadout");
    if (selectedDiffLine !== null) {
      const lineObj = diff.lines.find((l) => l.n === selectedDiffLine);
      targetEl.textContent = `Flagged Line ${selectedDiffLine}: ${(lineObj?.code || "").trim().slice(0, 62)}`;
    } else {
      targetEl.textContent = "Click a suspicious line in the diff to lock target, or Ship if clean.";
    }

    // 5 Gate Buttons
    const gateHost = document.getElementById("gatePickerList");
    gateHost.innerHTML = DATA.AUDIT_GATES.map((g) => {
      const sel = selectedGateId === g.id;
      return `
        <button type="button" class="gate-btn ${sel ? "is-selected" : ""}" data-pick-gate="${esc(g.id)}" ${diffResolved ? "disabled" : ""}>
          <span class="gate-btn-code">${esc(g.short)} — ${esc(g.name)}</span>
          <span class="gate-btn-desc">${esc(g.rule)}</span>
        </button>
      `;
    }).join("");

    document.getElementById("rejectPrBtn").disabled = diffResolved;
    document.getElementById("shipPrBtn").disabled = diffResolved;

    if (!diffResolved) {
      document.getElementById("postmortemBox").className = "postmortem-box";
    }
    updateSaboteurClockDom();
  }

  function handleSaboteurDecision(decision, timedOut) {
    if (diffResolved) return;
    const diff = currentSaboteurDiff();
    if (!diff) return;

    if (decision === "reject" && (selectedDiffLine === null || !selectedGateId)) {
      showToast("Click the suspicious diff line AND select Gate G1–G5 before rejecting!", true);
      AUDIO.click();
      return;
    }

    diffResolved = true;
    stopSaboteurClock();

    const res = ENGINE.evaluateSaboteurVerdict(state, DATA, {
      diffId: diff.id,
      decision,
      selectedLine: selectedDiffLine,
      selectedGate: selectedGateId,
      remainingSec: timedOut ? 0 : saboteurRemainingSec
    });
    persist();

    const pmBox = document.getElementById("postmortemBox");
    const winOutcomes = ["bullseye", "clean_ship", "partial"];
    const isWin = winOutcomes.includes(res.outcome);
    pmBox.className = `postmortem-box is-shown ${res.outcome === "sev1" ? "is-sev1" : isWin ? "is-win" : ""}`;

    const prefix = timedOut ? "[CLOCK EXPIRED · AUTO-MERGED] " : "";
    document.getElementById("postmortemHeadline").textContent =
      `${prefix}${res.headline}${res.xpEarned > 0 ? ` (+${res.xpEarned} XP)` : ""}`;
    document.getElementById("postmortemBody").textContent = res.postMortem;
    document.getElementById("postmortemFix").textContent = res.fixSnippet;

    if (res.outcome === "bullseye" || res.outcome === "clean_ship") {
      AUDIO.comboHit(state.combo);
      showToast(`+${res.xpEarned} XP · ${state.combo}x AUDIT STREAK!`);
    } else if (res.outcome === "partial") {
      AUDIO.taskCheck();
      showToast(`+${res.xpEarned} XP · PARTIAL CATCH`);
    } else if (res.outcome === "sev1") {
      AUDIO.sev1Alert();
      triggerShake();
      showToast(`SEV-1 INCIDENT! +28% VIBE-ROT`, true);
    } else {
      AUDIO.sev1Alert();
      showToast("STREAK RESET — REVIEW POST-MORTEM", true);
    }

    renderSaboteurArena();
    renderHudAndReactor();
  }

  /* ---------- VIEW 3: MULTI-PHASE STAGE BOSS RAIDS ---------- */
  function renderBossRaidsView() {
    const rosterHost = document.getElementById("bossRosterList");
    const arenaHost = document.getElementById("bossArenaContainer");
    if (!rosterHost || !arenaHost) return;

    rosterHost.innerHTML = DATA.BOSS_RAIDS.map((b) => {
      const cleared = Boolean(state.defeatedBosses[b.id]);
      const active = activeBossSession.bossId === b.id;
      return `
        <button
          type="button"
          class="boss-select-btn ${active ? "is-active" : ""} ${cleared ? "is-cleared" : ""}"
          data-select-boss="${esc(b.id)}"
        >
          <span class="stage-eyebrow">${esc(b.code)} · ${esc(b.stageId.toUpperCase())} ${cleared ? "· ★ SEALED" : ""}</span>
          <strong>${esc(b.name)}</strong>
          <span class="pillar-target">${esc(b.relic)} (+${b.xpReward} XP)</span>
        </button>
      `;
    }).join("");

    const boss = DATA.BOSS_RAIDS.find((b) => b.id === activeBossSession.bossId) || DATA.BOSS_RAIDS[0];
    const hpPct = Math.round((activeBossSession.bossHp / activeBossSession.maxBossHp) * 100);
    const pipsHtml = [0, 1, 2]
      .map((i) => `<span class="shield-pip ${i < activeBossSession.shield ? "is-on" : ""}"></span>`)
      .join("");

    let bodyHtml = "";
    if (activeBossSession.status === "victory") {
      bodyHtml = `
        <div class="postmortem-box is-shown is-win">
          <p class="postmortem-headline">★ ${esc(boss.code)} NEUTRALIZED // ${esc(boss.relic)} UNLOCKED</p>
          <p class="postmortem-body">${esc(activeBossSession.lastFeedback || "All 3 production failure modes sealed.")}</p>
          <div>
            <button type="button" class="btn btn-signal btn-mono" data-restart-boss="${esc(boss.id)}">Replay Raid Simulation</button>
          </div>
        </div>
      `;
    } else if (activeBossSession.status === "breached") {
      bodyHtml = `
        <div class="postmortem-box is-shown is-sev1">
          <p class="postmortem-headline">SLA SHIELD BREACHED // PRODUCTION OUTAGE ESCALATED</p>
          <p class="postmortem-body">${esc(activeBossSession.lastFeedback || "Review your Manual Spine invariants and re-engage.")}</p>
          <div>
            <button type="button" class="btn btn-signal btn-mono" data-restart-boss="${esc(boss.id)}">Reset Shield &amp; Retry Raid</button>
          </div>
        </div>
      `;
    } else {
      const phaseObj = boss.phases[activeBossSession.phaseIdx];
      const feedbackBanner = activeBossSession.lastFeedback
        ? `
          <div class="postmortem-box is-shown ${activeBossSession.lastCorrect ? "is-win" : "is-sev1"}">
            <p class="postmortem-headline">${activeBossSession.lastCorrect ? "DIRECT COUNTERMEASURE HIT (-100 BOSS HP)" : "COUNTERMEASURE FAILED (-1 SLA SHIELD)"}</p>
            <p class="postmortem-body">${esc(activeBossSession.lastFeedback)}</p>
          </div>
        `
        : "";

      const optsHtml = phaseObj.options
        .map(
          (o, idx) => `
          <button type="button" class="boss-opt-btn" data-boss-opt="${esc(o.id)}">
            <strong>[${String.fromCharCode(65 + idx)}]</strong> ${esc(o.label)}
          </button>
        `
        )
        .join("");

      bodyHtml = `
        ${feedbackBanner}
        <div>
          <span class="stage-eyebrow">${esc(phaseObj.title)}</span>
          <div class="telemetry-terminal">${esc(phaseObj.telemetry.join("\n"))}</div>
        </div>
        <div>
          <p style="font-weight:700; margin:0 0 0.65rem;">${esc(phaseObj.prompt)}</p>
          <div class="boss-options">${optsHtml}</div>
        </div>
      `;
    }

    arenaHost.innerHTML = `
      <div class="boss-arena-card">
        <div>
          <span class="stage-eyebrow">${esc(boss.code)} · ${esc(boss.stageId.toUpperCase())} PRODUCTION RAID · REWARD: +${boss.xpReward} XP</span>
          <h2 class="stage-title" style="margin-bottom:4px;">${esc(boss.name)}</h2>
          <p class="pillar-target" style="margin:0;">${esc(boss.subtitle)}</p>
        </div>

        <div class="boss-combat-bars">
          <div>
            <div class="meter-head">
              <span>INCIDENT SEVERITY HP</span>
              <span>${activeBossSession.bossHp} / ${activeBossSession.maxBossHp} HP</span>
            </div>
            <div class="hp-track"><div class="hp-fill-boss" style="width:${hpPct}%"></div></div>
          </div>
          <div>
            <div class="meter-head">
              <span>PROD SLA SHIELD</span>
              <span>${activeBossSession.shield} / ${activeBossSession.maxShield}</span>
            </div>
            <div class="shield-pips">${pipsHtml}</div>
          </div>
        </div>

        ${bodyHtml}
      </div>
    `;
  }

  /* ---------- VIEW 4: BRAG-DOC & CALIBRATION VAULT ---------- */
  function renderVaultView() {
    const pGrid = document.getElementById("pillarsGrid");
    if (pGrid) {
      pGrid.innerHTML = state.pillars
        .map((p, idx) => {
          const pct = Math.min(100, Math.round((p.score / 5) * 100));
          return `
            <div class="pillar-cell">
              <div class="pillar-top">
                <h3 class="pillar-name">${esc(p.name)}</h3>
                <div class="pillar-controls">
                  <button type="button" class="step-btn" data-pillar-idx="${idx}" data-delta="-0.5" aria-label="Decrease ${esc(p.name)}">−</button>
                  <span>${p.score.toFixed(1)}/5</span>
                  <button type="button" class="step-btn" data-pillar-idx="${idx}" data-delta="0.5" aria-label="Increase ${esc(p.name)}">+</button>
                </div>
              </div>
              <div class="pillar-bar"><div class="pillar-bar-fill" style="width:${pct}%"></div></div>
              <span class="pillar-target">Baseline: 2.5 · 12-Mo Target: ${p.target.toFixed(1)}</span>
            </div>
          `;
        })
        .join("");
    }

    const rGrid = document.getElementById("relicsGrid");
    if (rGrid) {
      rGrid.innerHTML = DATA.BOSS_RAIDS.map((b) => {
        const earned = Boolean(state.defeatedBosses[b.id]);
        return `
          <div class="relic-tile ${earned ? "is-earned" : "is-locked"}">
            <div><strong>${earned ? "★ UNLOCKED" : "LOCKED"}</strong> · ${esc(b.stageId.toUpperCase())}</div>
            <div style="margin-top:4px;">${esc(b.relic)}</div>
          </div>
        `;
      }).join("");
    }

    const md = ENGINE.generateBragDocMarkdown(state, DATA);
    const preview = document.getElementById("bragDocPreview");
    if (preview) preview.textContent = md;
  }

  function downloadBragDoc() {
    const md = ENGINE.generateBragDocMarkdown(state, DATA);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "backend-monk-promotion-brag-doc.md";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Downloaded Promotion Brag-Doc (.md)");
  }

  /* ---------- EMBEDDED TACTICAL SPEC DRAWER ---------- */
  function openSpecDrawer(specKey) {
    const spec = DATA.EMBEDDED_SPECS[specKey];
    if (!spec) return;
    document.getElementById("specDrawerTitle").textContent = spec.title;
    document.getElementById("specDrawerPath").textContent = spec.path;
    document.getElementById("specDrawerRawLink").setAttribute("href", `./${spec.path}`);
    document.getElementById("specDrawerBody").innerHTML = spec.sections
      .map(
        (sec) => `
        <div>
          <h3 class="spec-sec-heading">${esc(sec.h)}</h3>
          <ul class="spec-sec-list">
            ${sec.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}
          </ul>
        </div>
      `
      )
      .join("");
    document.getElementById("specDrawerBackdrop").classList.add("is-open");
    AUDIO.click();
  }

  function closeSpecDrawer() {
    document.getElementById("specDrawerBackdrop").classList.remove("is-open");
  }

  /* ---------- SPRINT TIMER ---------- */
  function formatClock(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function updateTimerUI(running) {
    const card = getActiveSprintCard();
    document.getElementById("timerDisplay").textContent = formatClock(remainingSec);
    document.getElementById("timerCluster").classList.toggle("is-running", running);
    document.getElementById("monkBanner").classList.toggle("is-active", running);
    document.getElementById("monkBannerText").textContent =
      `ACTIVE CONTRACT [${card.name.toUpperCase()} · ${card.mult}x XP]: ${card.rule}`;
    document.getElementById("timerStartBtn").textContent = running ? "Pause" : "Start Sprint";
    document.title = running ? `[${formatClock(remainingSec)} ${card.code}] ${BASE_TITLE}` : BASE_TITLE;
  }

  /* ---------- EVENT LISTENERS ---------- */
  function bindEvents() {
    // Mode Tabs
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        AUDIO.click();
        switchView(tab.getAttribute("data-view"));
      });
    });

    // Global Keyboard Shortcuts (1-4 switch views, Escape closes drawers)
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeSpecDrawer();
        document.getElementById("sprintDeckDrawer").classList.remove("is-open");
        return;
      }
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (e.key === "1") switchView("playbook");
      else if (e.key === "2") switchView("saboteur");
      else if (e.key === "3") switchView("raids");
      else if (e.key === "4") switchView("vault");
    });

    // Sprint Deck Drawer
    document.getElementById("toggleSprintDeckBtn").addEventListener("click", () => {
      AUDIO.click();
      document.getElementById("sprintDeckDrawer").classList.toggle("is-open");
      renderSprintCards();
    });

    document.getElementById("closeDeckBtn").addEventListener("click", () => {
      document.getElementById("sprintDeckDrawer").classList.remove("is-open");
    });

    document.getElementById("rerollCardsBtn").addEventListener("click", () => {
      ENGINE.draftSprintCards(state, DATA);
      persist();
      AUDIO.cardSelect();
      renderSprintCards();
      renderHudAndReactor();
    });

    document.getElementById("testChaosBtn").addEventListener("click", () => {
      triggerChaosInjection();
    });

    document.getElementById("dismissChaosBtn").addEventListener("click", () => {
      document.getElementById("chaosBanner").classList.remove("is-active");
    });

    document.getElementById("sprintCardsGrid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-select-card]");
      if (!btn) return;
      state.activeCardId = btn.getAttribute("data-select-card");
      persist();
      AUDIO.cardSelect();
      renderSprintCards();
      renderHudAndReactor();
      if (timerInterval) updateTimerUI(true);
    });

    // Sprint Timer Controls
    document.getElementById("timerPreset").addEventListener("change", (e) => {
      if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
      }
      activePresetMin = Number(e.target.value) || 45;
      remainingSec = activePresetMin * 60;
      chaosFiredThisSprint = false;
      updateTimerUI(false);
    });

    document.getElementById("timerStartBtn").addEventListener("click", () => {
      AUDIO.click();
      if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
        updateTimerUI(false);
        return;
      }
      updateTimerUI(true);
      const halfSec = Math.floor((activePresetMin * 60) / 2);
      timerInterval = setInterval(() => {
        remainingSec--;
        if (remainingSec > 0 && remainingSec % 60 === 0) {
          state.loggedMinutes++;
          persist();
          renderHudAndReactor();
        }
        const card = getActiveSprintCard();
        if (card.chaos && !chaosFiredThisSprint && remainingSec === halfSec) {
          chaosFiredThisSprint = true;
          triggerChaosInjection();
        }
        if (remainingSec <= 0) {
          clearInterval(timerInterval);
          timerInterval = null;
          state.loggedMinutes++;
          const res = ENGINE.completeSprintSession(state, DATA, activePresetMin);
          persist();
          AUDIO.bossVictory();
          showToast(`SPRINT COMPLETE! +${res.xpEarned} XP (${res.card.name})`);
          remainingSec = activePresetMin * 60;
          chaosFiredThisSprint = false;
          updateTimerUI(false);
          document.getElementById("timerDisplay").textContent = "DONE";
          renderHudAndReactor();
        } else {
          updateTimerUI(true);
        }
      }, 1000);
    });

    document.getElementById("timerResetBtn").addEventListener("click", () => {
      if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
      }
      remainingSec = activePresetMin * 60;
      chaosFiredThisSprint = false;
      updateTimerUI(false);
    });

    // Top Utilities
    document.getElementById("sfxToggleBtn").addEventListener("click", () => {
      state.sfxMuted = !state.sfxMuted;
      AUDIO.setMuted(state.sfxMuted);
      persist();
      syncAudioBtn();
      if (!state.sfxMuted) AUDIO.click();
    });

    document.getElementById("quickBragBtn").addEventListener("click", downloadBragDoc);

    document.getElementById("themeToggleBtn").addEventListener("click", () => {
      applyTheme(state.theme === "obsidian" ? "studio" : "obsidian");
      persist();
    });

    // Export / Import JSON
    document.getElementById("backupBtn").addEventListener("click", () => {
      const payload = JSON.stringify(
        {
          version: 3,
          exportedAt: new Date().toISOString(),
          done: state.done,
          pillars: state.pillars,
          loggedMinutes: state.loggedMinutes,
          auditedPrs: state.auditedPrs,
          gameV3: {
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
            sprintsCompleted: state.sprintsCompleted
          }
        },
        null,
        2
      );
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "spineforge-beacon-os-backup.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Exported JSON State Backup");
    });

    document.getElementById("restoreBtn").addEventListener("click", () => {
      document.getElementById("restoreInput").click();
    });

    document.getElementById("restoreInput").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (parsed && typeof parsed.done === "object") state.done = parsed.done;
          if (parsed && Array.isArray(parsed.pillars) && parsed.pillars.length === 4) {
            state.pillars = parsed.pillars;
          }
          if (typeof parsed.loggedMinutes === "number") state.loggedMinutes = parsed.loggedMinutes;
          if (typeof parsed.auditedPrs === "number") state.auditedPrs = parsed.auditedPrs;
          if (parsed.gameV3 && typeof parsed.gameV3 === "object") {
            Object.assign(state, parsed.gameV3);
          }
          persist();
          renderPlaybookStream();
          renderVaultView();
          showToast("Backup Restored Successfully");
        } catch (_) {
          showToast("Invalid Backup JSON File", true);
        }
      };
      reader.readAsText(f);
      e.target.value = "";
    });

    // Topology Map Delegation
    document.getElementById("topologyGrid").addEventListener("click", (e) => {
      const jumpBtn = e.target.closest("[data-jump-stage]");
      if (jumpBtn) {
        const sid = jumpBtn.getAttribute("data-jump-stage");
        const el = document.getElementById(sid);
        if (el) {
          el.setAttribute("data-collapsed", "false");
          el.scrollIntoView({ behavior: "smooth" });
        }
        return;
      }
      const bossBtn = e.target.closest("[data-launch-boss]");
      if (bossBtn) {
        const bid = bossBtn.getAttribute("data-launch-boss");
        activeBossSession = ENGINE.createBossSession(DATA, bid);
        AUDIO.cardSelect();
        switchView("raids");
      }
    });

    // Workday 5-Point PR Diff Audit Strip
    document.getElementById("prGateGrid").addEventListener("change", (e) => {
      const chk = e.target;
      if (chk && chk.classList.contains("pr-gate-chk")) {
        AUDIO.click();
        const lbl = chk.closest(".pr-gate-item");
        if (lbl) lbl.classList.toggle("is-checked", chk.checked);
      }
    });

    document.getElementById("logPrAuditBtn").addEventListener("click", () => {
      const boxes = [...document.querySelectorAll(".pr-gate-chk")];
      if (!boxes.every((b) => b.checked)) {
        showToast("Check all 5 Diff Audit Gates before logging a Workday PR!", true);
        AUDIO.sev1Alert();
        return;
      }
      const noteEl = document.getElementById("workdayPrNoteInput");
      const note = noteEl ? noteEl.value : "";
      ENGINE.logWorkdayAuditedPr(state, note);
      if (noteEl) noteEl.value = "";
      boxes.forEach((b) => {
        b.checked = false;
        const lbl = b.closest(".pr-gate-item");
        if (lbl) lbl.classList.remove("is-checked");
      });
      persist();
      AUDIO.taskCheck();
      showToast(note.trim() ? "+100 XP · Workday PR & Note Logged!" : "+65 XP · Workday AI PR Audited!");
      renderHudAndReactor();
    });

    document.getElementById("jumpSaboteurBtn").addEventListener("click", () => {
      AUDIO.cardSelect();
      switchView("saboteur");
    });

    // Playbook Stream Delegation
    document.getElementById("streamContainer").addEventListener("change", (e) => {
      const el = e.target;
      if (el && el.classList.contains("task-check")) {
        const taskId = el.getAttribute("data-task-id");
        const res = ENGINE.toggleTask(state, DATA, taskId, el.checked);
        if (!res.ok && res.reason === "vibe_rot_lockout") {
          el.checked = false;
          AUDIO.sev1Alert();
          triggerShake();
          showToast(res.message, true);
          return;
        }
        persist();
        if (el.checked) {
          AUDIO.taskCheck();
          showToast(`+${res.item.xp} XP · ${res.item.badge}`);
        } else {
          AUDIO.click();
        }
        renderPlaybookStream();
      }
    });

    document.getElementById("streamContainer").addEventListener("click", (e) => {
      const specTrigger = e.target.closest("[data-open-spec]");
      if (specTrigger) {
        e.preventDefault();
        openSpecDrawer(specTrigger.getAttribute("data-open-spec"));
        return;
      }

      const bossTrigger = e.target.closest("[data-launch-boss]");
      if (bossTrigger) {
        activeBossSession = ENGINE.createBossSession(DATA, bossTrigger.getAttribute("data-launch-boss"));
        AUDIO.cardSelect();
        switchView("raids");
        return;
      }

      const sabTrigger = e.target.closest("[data-stage-saboteur]");
      if (sabTrigger) {
        saboteurStageFilter = sabTrigger.getAttribute("data-stage-saboteur");
        const sel = document.getElementById("saboteurStageFilter");
        if (sel) sel.value = saboteurStageFilter;
        currentDiffIndex = 0;
        selectedDiffLine = null;
        selectedGateId = null;
        diffResolved = false;
        saboteurRemainingSec = 90;
        AUDIO.cardSelect();
        switchView("saboteur");
        return;
      }

      const proofToggle = e.target.closest("[data-proof-toggle]");
      if (proofToggle) {
        const tid = proofToggle.getAttribute("data-proof-toggle");
        openProofTaskId = openProofTaskId === tid ? null : tid;
        AUDIO.click();
        renderPlaybookStream();
        if (openProofTaskId) {
          const inp = document.getElementById(`proof-input-${openProofTaskId}`);
          if (inp) inp.focus();
        }
        return;
      }

      const proofSave = e.target.closest("[data-proof-save]");
      if (proofSave) {
        const tid = proofSave.getAttribute("data-proof-save");
        const inp = document.getElementById(`proof-input-${tid}`);
        const val = inp ? inp.value : "";
        const res = ENGINE.saveProofReceipt(state, DATA, tid, val);
        openProofTaskId = null;
        persist();
        if (res.cleared) {
          showToast("Receipt Cleared");
        } else {
          AUDIO.taskCheck();
          showToast(res.isNew ? "+55 XP · Proof-of-Spine Receipt Vaulted!" : "Proof Receipt Updated");
        }
        renderPlaybookStream();
        return;
      }

      const foldBtn = e.target.closest(".stage-header-btn");
      if (foldBtn) {
        const unit = foldBtn.closest(".stage-unit");
        const collapsed = unit.getAttribute("data-collapsed") === "true";
        unit.setAttribute("data-collapsed", collapsed ? "false" : "true");
        foldBtn.setAttribute("aria-expanded", collapsed ? "true" : "false");
      }
    });

    // Filters & Search
    document.getElementById("queryInput").addEventListener("input", (e) => {
      searchTerm = e.target.value.trim().toLowerCase();
      renderPlaybookStream();
    });

    document.querySelectorAll(".filter-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        filterMode = chip.getAttribute("data-mode");
        document.querySelectorAll(".filter-chip").forEach((c) =>
          c.setAttribute("aria-pressed", c === chip ? "true" : "false")
        );
        renderPlaybookStream();
      });
    });

    document.getElementById("clearFiltersBtn").addEventListener("click", () => {
      searchTerm = "";
      filterMode = "all";
      document.getElementById("queryInput").value = "";
      document.querySelectorAll(".filter-chip").forEach((c) =>
        c.setAttribute("aria-pressed", c.getAttribute("data-mode") === "all" ? "true" : "false")
      );
      renderPlaybookStream();
    });

    document.getElementById("foldAllBtn").addEventListener("click", (e) => {
      foldedAll = !foldedAll;
      document.querySelectorAll(".stage-unit").forEach((u) => {
        u.setAttribute("data-collapsed", foldedAll ? "true" : "false");
        const b = u.querySelector(".stage-header-btn");
        if (b) b.setAttribute("aria-expanded", foldedAll ? "false" : "true");
      });
      e.currentTarget.textContent = foldedAll ? "Expand Stages" : "Collapse Stages";
    });

    // Saboteur Arena Controls
    document.getElementById("saboteurStageFilter").addEventListener("change", (e) => {
      saboteurStageFilter = e.target.value;
      loadSaboteurDiffAtIndex(0);
    });

    document.getElementById("saboteurTimedToggle").addEventListener("click", () => {
      saboteurTimed = !saboteurTimed;
      if (saboteurTimed && !diffResolved) {
        saboteurRemainingSec = 90;
        startSaboteurClockIfNeeded();
      } else {
        stopSaboteurClock();
      }
      renderSaboteurArena();
    });

    document.getElementById("nextDiffBtn").addEventListener("click", () => {
      AUDIO.click();
      loadSaboteurDiffAtIndex(currentDiffIndex + 1);
    });

    document.getElementById("postmortemNextBtn").addEventListener("click", () => {
      AUDIO.click();
      loadSaboteurDiffAtIndex(currentDiffIndex + 1);
    });

    document.getElementById("diffLinesList").addEventListener("click", (e) => {
      if (diffResolved) return;
      const row = e.target.closest("[data-diff-line]");
      if (!row) return;
      const ln = Number(row.getAttribute("data-diff-line"));
      selectedDiffLine = selectedDiffLine === ln ? null : ln;
      AUDIO.click();
      renderSaboteurArena();
    });

    document.getElementById("gatePickerList").addEventListener("click", (e) => {
      if (diffResolved) return;
      const btn = e.target.closest("[data-pick-gate]");
      if (!btn) return;
      const gid = btn.getAttribute("data-pick-gate");
      selectedGateId = selectedGateId === gid ? null : gid;
      AUDIO.click();
      renderSaboteurArena();
    });

    document.getElementById("rejectPrBtn").addEventListener("click", () => {
      handleSaboteurDecision("reject", false);
    });

    document.getElementById("shipPrBtn").addEventListener("click", () => {
      handleSaboteurDecision("ship", false);
    });

    // Boss Raids Delegation
    document.getElementById("bossRosterList").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-select-boss]");
      if (!btn) return;
      activeBossSession = ENGINE.createBossSession(DATA, btn.getAttribute("data-select-boss"));
      AUDIO.cardSelect();
      renderBossRaidsView();
    });

    document.getElementById("bossArenaContainer").addEventListener("click", (e) => {
      const restartBtn = e.target.closest("[data-restart-boss]");
      if (restartBtn) {
        activeBossSession = ENGINE.createBossSession(DATA, restartBtn.getAttribute("data-restart-boss"));
        AUDIO.cardSelect();
        renderBossRaidsView();
        return;
      }

      const optBtn = e.target.closest("[data-boss-opt]");
      if (optBtn) {
        const res = ENGINE.submitBossAnswer(
          state,
          DATA,
          activeBossSession,
          optBtn.getAttribute("data-boss-opt")
        );
        if (!res.ok) return;
        persist();
        if (res.victory) {
          AUDIO.bossVictory();
          showToast(`★ BOSS DEFEATED! +${res.xpEarned} XP · ${res.relic}`);
        } else if (res.correct) {
          AUDIO.bossHit();
          showToast("DIRECT HIT! -100 BOSS HP");
        } else {
          AUDIO.sev1Alert();
          triggerShake();
          showToast(res.breached ? "SLA SHIELD BREACHED!" : "MISSED! -1 SLA SHIELD", true);
        }
        renderBossRaidsView();
        renderHudAndReactor();
      }
    });

    // Vault Pillar Steppers & Brag-Doc Copy/Download
    document.getElementById("pillarsGrid").addEventListener("click", (e) => {
      const btn = e.target.closest(".step-btn");
      if (!btn) return;
      const idx = Number(btn.getAttribute("data-pillar-idx"));
      const delta = Number(btn.getAttribute("data-delta"));
      if (!state.pillars[idx]) return;
      state.pillars[idx].score = Math.max(1.0, Math.min(5.0, state.pillars[idx].score + delta));
      persist();
      AUDIO.click();
      renderVaultView();
    });

    document.getElementById("copyBragBtn").addEventListener("click", async () => {
      const md = ENGINE.generateBragDocMarkdown(state, DATA);
      try {
        await navigator.clipboard.writeText(md);
        showToast("Copied Brag-Doc Markdown to Clipboard");
      } catch (_) {
        showToast("Use Download .md (Clipboard unavailable)", true);
      }
    });

    document.getElementById("downloadBragBtn").addEventListener("click", downloadBragDoc);

    // Spec Drawer Close
    document.getElementById("closeSpecDrawerBtn").addEventListener("click", closeSpecDrawer);
    document.getElementById("specDrawerBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "specDrawerBackdrop") closeSpecDrawer();
    });

    // Reset State
    document.getElementById("wipeProgressBtn").addEventListener("click", () => {
      if (confirm("Reset all milestones, XP, Boss Raid seals, audited PRs, and Proof receipts?")) {
        state = ENGINE.createInitialState(DATA);
        activeBossSession = ENGINE.createBossSession(DATA, DATA.BOSS_RAIDS[0].id);
        persist();
        renderPlaybookStream();
        renderSaboteurArena();
        renderBossRaidsView();
        renderVaultView();
        showToast("All Telemetry Reset");
      }
    });
  }

  /* ---------- BOOT ---------- */
  applyTheme(state.theme);
  syncAudioBtn();
  renderSprintCards();
  renderPlaybookStream();
  renderSaboteurArena();
  renderBossRaidsView();
  renderVaultView();
  bindEvents();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
})();
