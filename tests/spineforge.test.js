const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const DATA = require(path.join(ROOT, "scripts/scenarios.js"));
const ENGINE = require(path.join(ROOT, "scripts/engine.js"));
const AUDIO = require(path.join(ROOT, "scripts/audio.js"));

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    }
  };
}

test("Scenario integrity: 6 stages, 18 Saboteur diffs, 6 multi-phase Boss Raids, 8 Sprint cards", () => {
  assert.equal(DATA.STAGES.length, 6);
  assert.equal(DATA.SABOTEUR_DIFFS.length, 18);
  assert.equal(DATA.BOSS_RAIDS.length, 6);
  assert.equal(DATA.SPRINT_CARDS.length, 8);

  const validGateIds = new Set(DATA.AUDIT_GATES.map((g) => g.id));

  for (const diff of DATA.SABOTEUR_DIFFS) {
    assert.ok(diff.lines.length >= 8, `Diff ${diff.id} should have realistic context`);
    const lineNums = new Set(diff.lines.map((l) => l.n));
    if (diff.isClean) {
      assert.equal(diff.violatedGate, null);
      assert.equal(diff.bugLines.length, 0);
    } else {
      assert.ok(validGateIds.has(diff.violatedGate), `Invalid gate on ${diff.id}`);
      assert.ok(diff.bugLines.length >= 1, `Missing bugLines on ${diff.id}`);
      for (const bl of diff.bugLines) {
        assert.ok(lineNums.has(bl), `Bug line ${bl} missing from ${diff.id}`);
      }
    }
  }

  for (const boss of DATA.BOSS_RAIDS) {
    assert.equal(boss.phases.length, 3, `Boss ${boss.id} must have 3 phases`);
    for (const ph of boss.phases) {
      const correctOpts = ph.options.filter((o) => o.correct);
      assert.equal(correctOpts.length, 1, `Boss ${boss.id} phase ${ph.phase} must have exactly 1 correct option`);
    }
  }
});

test("Backwards-compatible v2 localStorage hydration & v3 persistence round-trip", () => {
  const storage = createMemoryStorage({
    spine_ai_v2_done: JSON.stringify({ "s1-spine-schema": true, "s1-ai-seam": true }),
    spine_ai_v2_minutes: "90",
    spine_ai_v2_audited_prs: "4",
    spine_ai_v2_theme: "studio"
  });

  const state = ENGINE.loadFromStorage(storage, DATA);
  assert.equal(state.done["s1-spine-schema"], true);
  assert.equal(state.loggedMinutes, 90);
  assert.equal(state.auditedPrs, 4);
  assert.equal(state.theme, "studio");

  const t = ENGINE.computeTelemetry(state, DATA);
  assert.equal(t.reactor.mode, "FLOW_OVERCLOCK");
  assert.equal(t.reactor.multiplier, 2.0);
  assert.ok(t.totalXp >= 260 + 160 + 270 + 260);

  ENGINE.saveProofReceipt(state, DATA, "s1-spine-schema", "SHA a1b2c3d: 148ms -> 1.9ms keyset index");
  ENGINE.saveToStorage(storage, state);

  const reloaded = ENGINE.loadFromStorage(storage, DATA);
  assert.match(reloaded.proofReceipts["s1-spine-schema"].note, /1.9ms/);
});

test("30/70 Reactor enforces Vibe-Rot Lockout and purges on Saboteur catch / Spine work", () => {
  const state = ENGINE.createInitialState(DATA);

  // Merge 3 poisoned AI diffs blindly -> triggers SEV-1 incidents and Vibe-Rot >= 60%
  ENGINE.evaluateSaboteurVerdict(state, DATA, { diffId: "S1-D1", decision: "ship", remainingSec: 50 });
  ENGINE.evaluateSaboteurVerdict(state, DATA, { diffId: "S1-D2", decision: "ship", remainingSec: 50 });
  const sev = ENGINE.evaluateSaboteurVerdict(state, DATA, { diffId: "S2-D1", decision: "ship", remainingSec: 50 });

  assert.equal(sev.outcome, "sev1");
  assert.ok(state.vibeRot >= 60);

  // Attempting to check off an AI Velocity shortcut while locked out must be refused
  const blocked = ENGINE.toggleTask(state, DATA, "s1-ai-seam", true);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "vibe_rot_lockout");

  // Purging Vibe-Rot via Saboteur bullseye + Manual Spine task unlocks AI Velocity again
  const catch1 = ENGINE.evaluateSaboteurVerdict(state, DATA, {
    diffId: "S1-D1",
    decision: "reject",
    selectedLine: 10,
    selectedGate: "G1",
    remainingSec: 70
  });
  assert.equal(catch1.outcome, "bullseye");
  assert.ok(catch1.xpEarned > 0);

  const spineOk = ENGINE.toggleTask(state, DATA, "s1-spine-schema", true);
  assert.equal(spineOk.ok, true);
  assert.ok(state.vibeRot < 60);

  const aiNowAllowed = ENGINE.toggleTask(state, DATA, "s1-ai-seam", true);
  assert.equal(aiNowAllowed.ok, true);
});

test("Multi-phase Boss Raid victory unlocks Relic & unfogs Stage 2; 3 misses breach SLA shield", () => {
  const state = ENGINE.createInitialState(DATA);
  const session = ENGINE.createBossSession(DATA, "boss-stage-1");

  // Clear all 3 phases of Stage 1 Boss (b, a, b)
  const p1 = ENGINE.submitBossAnswer(state, DATA, session, "b");
  assert.equal(p1.correct, true);
  assert.equal(session.bossHp, 200);

  const p2 = ENGINE.submitBossAnswer(state, DATA, session, "a");
  assert.equal(p2.correct, true);
  assert.equal(session.bossHp, 100);

  const p3 = ENGINE.submitBossAnswer(state, DATA, session, "b");
  assert.equal(p3.victory, true);
  assert.equal(session.bossHp, 0);
  assert.equal(state.defeatedBosses["boss-stage-1"], true);

  const telemetry = ENGINE.computeTelemetry(state, DATA);
  assert.equal(telemetry.bossesCleared, 1);
  assert.equal(telemetry.counts.stages["stage-2"].unlocked, true);

  // Test SLA breach on Stage 2 Boss
  const failSession = ENGINE.createBossSession(DATA, "boss-stage-2");
  ENGINE.submitBossAnswer(state, DATA, failSession, "b");
  ENGINE.submitBossAnswer(state, DATA, failSession, "c");
  const breach = ENGINE.submitBossAnswer(state, DATA, failSession, "b");
  assert.equal(breach.breached, true);
  assert.equal(failSession.status, "breached");
});

test("Sprint Deck, Audio mute state, and Brag-Doc Markdown export", () => {
  const state = ENGINE.createInitialState(DATA);
  const drafted = ENGINE.draftSprintCards(state, DATA, () => 0.42);
  assert.equal(drafted.length, 3);
  assert.equal(new Set(drafted).size, 3);

  const sprintRes = ENGINE.completeSprintSession(state, DATA, 45);
  assert.ok(sprintRes.xpEarned >= 200);
  assert.equal(state.sprintsCompleted, 1);

  ENGINE.saveProofReceipt(state, DATA, "s1-win", "PR #882: Cut deals query from 310ms to 4.1ms via composite B-Tree");
  ENGINE.logWorkdayAuditedPr(state, "PR #901: Caught missing SET LOCAL in dept middleware");

  const md = ENGINE.generateBragDocMarkdown(state, DATA);
  assert.match(md, /PR #882: Cut deals query from 310ms to 4.1ms/);
  assert.match(md, /PR #901: Caught missing SET LOCAL/);

  AUDIO.setMuted(true);
  assert.equal(AUDIO.isMuted(), true);
  AUDIO.comboHit(3); // No-op safely in Node
});

test("E2E Static Audit: HTML/JS DOM ID parity, Impeccable CSS anti-slop rules, and full UI boot simulation", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const uiJs = fs.readFileSync(path.join(ROOT, "scripts/ui.js"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "styles/spineforge.css"), "utf8");

  // 1. Every static getElementById("...") in ui.js must exist in index.html
  const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  const jsIdRefs = [...uiJs.matchAll(/getElementById\("([^"$]+)"\)/g)].map((m) => m[1]);
  for (const id of jsIdRefs) {
    assert.ok(htmlIds.has(id), `DOM ID #${id} referenced in scripts/ui.js is missing from index.html!`);
  }

  // 2. Impeccable CSS anti-slop checks: zero >1px border-left/border-right side-stripes & zero gradient text
  assert.doesNotMatch(css, /background-clip:\s*text/i, "CSS must not use gradient text");
  const sideBorders = [...css.matchAll(/border-(?:left|right)\s*:\s*([0-9.]+)px/gi)];
  for (const match of sideBorders) {
    const px = Number(match[1]);
    assert.ok(px <= 1, `Forbidden >1px side-stripe border found in CSS: ${match[0]}`);
  }

  // 3. Headless VM E2E Boot & Interaction Simulation of scripts/ui.js
  const elements = new Map();
  function makeEl(id = "") {
    const listeners = {};
    const attrs = new Map();
    const classes = new Set();
    return {
      id,
      tagName: "DIV",
      textContent: "",
      innerHTML: "",
      value: "",
      checked: false,
      disabled: false,
      offsetWidth: 100,
      style: {},
      files: [],
      parentNode: { removeChild() {} },
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) { classes.delete(c); return false; }
            classes.add(c); return true;
          }
          if (force) classes.add(c); else classes.delete(c);
          return Boolean(force);
        },
        contains(c) { return classes.has(c); }
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      addEventListener(ev, fn) {
        listeners[ev] = listeners[ev] || [];
        listeners[ev].push(fn);
      },
      dispatch(ev, eventObj = {}) {
        (listeners[ev] || []).forEach((fn) => fn({ target: this, currentTarget: this, preventDefault() {}, ...eventObj }));
      },
      appendChild() {},
      scrollIntoView() {},
      focus() {},
      click() { this.dispatch("click"); },
      closest() { return null; },
      querySelector() { return makeEl(); }
    };
  }

  for (const id of htmlIds) {
    elements.set(id, makeEl(id));
  }

  const modeTabs = ["playbook", "saboteur", "raids", "vault"].map((v) => {
    const el = makeEl(`tab-${v}`);
    el.setAttribute("data-view", v);
    return el;
  });
  const viewPanels = ["playbook", "saboteur", "raids", "vault"].map((v) => elements.get(`view-${v}`));
  const filterChips = ["all", "todo", "spine", "ai", "win"].map((m) => {
    const el = makeEl(`chip-${m}`);
    el.setAttribute("data-mode", m);
    return el;
  });
  const gateChks = [0, 1, 2, 3, 4].map((i) => {
    const el = makeEl(`gate-chk-${i}`);
    el.checked = true;
    return el;
  });

  const storage = createMemoryStorage();
  const sandbox = {
    console,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    confirm: () => true,
    Blob: class {},
    URL: { createObjectURL: () => "blob:mock", revokeObjectURL: () => {} },
    FileReader: class {},
    navigator: { clipboard: { writeText: async () => {} } },
    location: { protocol: "https:", hostname: "localhost" },
    document: {
      title: "SPINEFORGE",
      body: makeEl("body"),
      documentElement: makeEl("html"),
      createElement: (tag) => makeEl(tag),
      getElementById: (id) => {
        if (!elements.has(id)) elements.set(id, makeEl(id));
        return elements.get(id);
      },
      querySelector: () => makeEl("qs"),
      querySelectorAll: (sel) => {
        if (sel === ".mode-tab") return modeTabs;
        if (sel === ".view-panel") return viewPanels;
        if (sel === ".filter-chip") return filterChips;
        if (sel === ".pr-gate-chk") return gateChks;
        return [];
      },
      addEventListener: () => {}
    },
    window: null
  };
  sandbox.window = {
    localStorage: storage,
    SPINEFORGE_DATA: DATA,
    SPINEFORGE_ENGINE: ENGINE,
    SPINEFORGE_AUDIO: AUDIO
  };

  vm.runInNewContext(uiJs, sandbox);

  // Verify initial render populated stream, topology map, Saboteur diff, Boss raid, and Brag-Doc!
  assert.match(elements.get("streamContainer").innerHTML, /BeaconCRM/);
  assert.match(elements.get("topologyGrid").innerHTML, /CORE TRX/);
  assert.match(elements.get("diffLinesList").innerHTML, /person_emails/);
  assert.match(elements.get("bossArenaContainer").innerHTML, /OFFSET MELTDOWN/);
  assert.match(elements.get("bragDocPreview").textContent, /CRUD Scaffolder/);

  // Simulate logging a Workday 5-Point PR Audit via UI button click
  elements.get("workdayPrNoteInput").value = "E2E PR #77: Verified FORCE RLS";
  elements.get("logPrAuditBtn").click();
  assert.equal(elements.get("auditedPrCountText").textContent, "1 AI PR Audited");
  assert.equal(elements.get("xpBadgeHud").textContent, "100 XP");

  // Simulate switching views to Saboteur Arena & shipping/skipping
  modeTabs[1].click();
  assert.equal(elements.get("view-saboteur").classList.contains("is-active"), true);
  elements.get("shipPrBtn").click(); // S1-D1 is sabotaged -> triggers SEV-1 postmortem!
  assert.match(elements.get("postmortemHeadline").textContent, /SEV-1 PROD INCIDENT/);
});
