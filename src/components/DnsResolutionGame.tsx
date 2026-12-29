import React, { useEffect, useMemo, useState } from 'react';
import { GameIconRune } from './GameIconRune';
import { soundEngine } from '../engine/audio/soundEngine';

export interface DnsResolutionGameProps {
  onJumpToChallenge: () => void;
  onJumpToGold: () => void;
}

type LessonStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

interface DnsProgress {
  packetHopsSeen: boolean;
  apexBrokenTested: boolean;
  level1Done: boolean;
  level2Done: boolean;
  level3Done: boolean;
  level4Done: boolean;
}

const DNS_STORAGE_KEY = 'yggdrasil_r1_dns_game_v1';

const STEP_META: Array<{ id: LessonStep; num: string; label: string }> = [
  { id: 1, num: '01', label: 'Intro & Why' },
  { id: 2, num: '02', label: 'Packet Sim' },
  { id: 3, num: '03', label: 'Worked Zone' },
  { id: 4, num: '04', label: 'Scaffolded Drills' },
  { id: 5, num: '05', label: 'Challenge' },
  { id: 6, num: '06', label: 'Review' },
  { id: 7, num: '07', label: 'Real-World' },
];

const WORKED_ZONE_LINES = [
  {
    code: '$ORIGIN beaconcrm.dev.',
    role: 'Base Domain Suffix',
    why: 'Any record name without a trailing dot automatically gets `beaconcrm.dev.` appended. Forget a trailing dot on a CNAME target and DNS looks up `edge.beaconcrm.dev.beaconcrm.dev.` (NXDOMAIN outage!).',
  },
  {
    code: '@       300     IN  A       203.0.113.42',
    role: 'Zone Apex IPv4',
    why: '`@` means the root domain `beaconcrm.dev`. TTL `300` (5 min) lets resolvers cache fast responses while keeping rollback agility low. Never put a classic `CNAME` here.',
  },
  {
    code: 'api     300     IN  CNAME   edge.beaconcrm.dev.',
    role: 'Subdomain Alias',
    why: 'Points `api.beaconcrm.dev` to another hostname (MUST end with `.` FQDN dot — never a raw IP address). Subdomains have no apex SOA/NS conflict, so `CNAME` is legal here.',
  },
  {
    code: '@       3600    IN  MX      10 mail.beaconcrm.dev.',
    role: 'Mail Routing',
    why: 'Directs company email to `mail.beaconcrm.dev.` (lower priority number = tried first). An illegal apex `CNAME` silently hijacks/breaks this record and drops all inbound email.',
  },
  {
    code: '@       3600    IN  TXT     "v=spf1 -all"',
    role: 'Anti-Spoofing Guard',
    why: 'Declares which servers may send email as `beaconcrm.dev` (`-all` rejects everyone if this domain sends no mail). Paired with `_dmarc` to block phishing.',
  },
  {
    code: '@       3600    IN  CAA     0 issue "letsencrypt.org"',
    role: 'TLS Issuance Lock',
    why: 'Only Let’s Encrypt is authorized to mint TLS certificates for `beaconcrm.dev`. Stops rogue CAs from issuing unauthorized certs for your domain.',
  },
];

const TRIAGE_CASES = [
  {
    id: 'triage-1',
    scenario:
      'Outage #1: After changing `api` CNAME to `cdn.edge-provider.net` (forgot trailing dot!), users report `NXDOMAIN`. What did BIND/authoritative DNS actually return?',
    command: 'dig api.beaconcrm.dev +noall +answer',
    options: [
      {
        id: 'a',
        label: 'A stale cached IPv6 AAAA record from 24 hours ago',
        ok: false,
        why: 'Wrong. A missing trailing dot causes a name-expansion error (`NXDOMAIN`), not an IPv6 fallback.',
      },
      {
        id: 'b',
        label: '`cdn.edge-provider.net.beaconcrm.dev.` — `$ORIGIN` got appended silently',
        ok: true,
        why: 'Exact hit! Without the trailing `.`, DNS treats the target as relative to `$ORIGIN`, forming a nonexistent domain and triggering `NXDOMAIN`.',
      },
      {
        id: 'c',
        label: 'A 403 Forbidden from the CDN firewall',
        ok: false,
        why: 'Wrong. `NXDOMAIN` happens at the DNS layer before any TCP/HTTP connection reaches the CDN.',
      },
    ],
  },
  {
    id: 'triage-2',
    scenario:
      'Outage #2: Your certbot renewal failed overnight with `CAA record prevents issuance`. You switched from Let’s Encrypt to ZeroSSL last week. What do you inspect?',
    command: 'dig beaconcrm.dev CAA +noall +answer',
    options: [
      {
        id: 'a',
        label: 'Check apex `CAA` record — it still allows only `"letsencrypt.org"`, blocking ZeroSSL',
        ok: true,
        why: 'Exact hit! Certificate Authorities MUST check `CAA` up the domain tree and abort issuance if their CA domain is absent.',
      },
      {
        id: 'b',
        label: 'Lower `MX` priority from `10` to `5`',
        ok: false,
        why: 'Wrong. `MX` only controls email delivery, never TLS certificate issuance.',
      },
      {
        id: 'c',
        label: 'Flush your laptop browser DNS cache (`chrome://net-internals`)',
        ok: false,
        why: 'Wrong. ZeroSSL queries authoritative DNS from its own validators, completely unaffected by your laptop cache.',
      },
    ],
  },
  {
    id: 'triage-3',
    scenario:
      'Outage #3: A teammate swapped the `A` record from `Old (203.0.113.10)` to `New (203.0.113.99)` AND lowered TTL from `86400` to `60` in the exact same minute. Half of users still hit `Old` 6 hours later! Why?',
    command: 'dig @8.8.8.8 beaconcrm.dev A +noall +answer',
    options: [
      {
        id: 'a',
        label: 'Lowering TTL at cutover only affects *new* misses — resolvers that already cached `Old` keep serving it for up to 24h',
        ok: true,
        why: 'Exact hit! That is the Golden Rule of DNS Cutovers: lower TTL **24–48 hours BEFORE** changing the record so old 86400s caches expire first.',
      },
      {
        id: 'b',
        label: 'Public resolvers ignore TTL values below 3600 seconds',
        ok: false,
        why: 'Wrong. Major resolvers like 1.1.1.1 and 8.8.8.8 honor TTLs down to 30–60s (it’s only rare stubborn ISP caches that clamp higher).',
      },
      {
        id: 'c',
        label: 'DNS propagation physically takes 24–48 hours for electricity to cross undersea cables',
        ok: false,
        why: 'Wrong! Classic myth. "Propagation delay" is literally just **cached TTL expiration** across recursive resolvers.',
      },
    ],
  },
];

const RESOURCES = [
  {
    name: 'Mess With DNS (Julia Evans)',
    url: 'https://messwithdns.net/',
    time: '20 min',
    why: 'Top Reddit r/sysadmin pick — safe live sandbox where you create real records and watch recursive lookups break/work in real time.',
  },
  {
    name: 'How DNS Works (Wizard Zines)',
    url: 'https://wizardzines.com/zines/dns/',
    time: '15 min',
    why: 'Hand-drawn comic breakdown of Root → TLD → Auth resolution, TTL caching, CNAMEs, and `dig` flags.',
  },
  {
    name: 'DNSProof Live Iterative Replay',
    url: 'https://dnsproof.net/learn',
    time: '10 min',
    why: 'Watches real non-canned Root → TLD → Authoritative handoffs live.',
  },
  {
    name: 'Cloudflare Learning: DNS & CNAME Flattening',
    url: 'https://www.cloudflare.com/learning/dns/what-is-dns/',
    time: '15 min',
    why: 'Crisp authoritative reference on record types (`A/AAAA/CNAME/MX/TXT/CAA`) and apex CNAME flattening.',
  },
];

function loadProgress(): DnsProgress {
  const base: DnsProgress = {
    packetHopsSeen: false,
    apexBrokenTested: false,
    level1Done: false,
    level2Done: false,
    level3Done: false,
    level4Done: false,
  };
  try {
    const raw = window.localStorage.getItem(DNS_STORAGE_KEY);
    if (raw) return { ...base, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return base;
}

export const DnsResolutionGame: React.FC<DnsResolutionGameProps> = ({
  onJumpToChallenge,
  onJumpToGold,
}) => {
  const [step, setStep] = useState<LessonStep>(1);
  const [progress, setProgress] = useState<DnsProgress>(loadProgress);

  // Step 2: Live Packet Scavenger Hunt + TTL Cache Countdown
  const [cacheTtl, setCacheTtl] = useState<number>(0);
  const [initialTtl, setInitialTtl] = useState<number>(300);
  const [hopIndex, setHopIndex] = useState<number>(-1);
  const [lastQueryMode, setLastQueryMode] = useState<'idle' | 'miss' | 'hit'>('idle');
  const [queryLog, setQueryLog] = useState<string[]>([
    '; Ready. Press "Send DNS Query" to trace browser -> recursive -> root -> TLD -> auth.',
  ]);
  const [apexMode, setApexMode] = useState<'valid-a' | 'illegal-cname' | 'flattened'>('valid-a');

  // Step 4: Progressive 4-Level Drills (leading into Step 5 CodeMirror Zone File!)
  const [drillLevel, setDrillLevel] = useState<1 | 2 | 3 | 4>(1);
  const [l1Input, setL1Input] = useState('api   300   IN   CNAME   edge.beaconcrm.dev');
  const [l1Msg, setL1Msg] = useState<{ ok: boolean; text: string } | null>(null);
  const [l2Choice, setL2Choice] = useState<string | null>(null);

  // Level 3: Cutover Time-Machine Game!
  // Phase: 'prep' (T-48h) -> user must lower TTL to <= 300 BEFORE hitting Cutover at T-0!
  const [cutoverTtl, setCutoverTtl] = useState<number>(86400);
  const [cutoverLoweredAt, setCutoverLoweredAt] = useState<'none' | 't-48h' | 't-0'>('none');
  const [cutoverTimeIdx, setCutoverTimeIdx] = useState<number>(0); // 0=T-48h, 1=T-24h, 2=T-0 Swap, 3=T+1h, 4=T+24h
  const [cutoverSwapped, setCutoverSwapped] = useState<boolean>(false);
  const [cutoverFeedback, setCutoverFeedback] = useState<string>(
    'You are at T-48h before migrating beaconcrm.dev (current TTL = 86400s / 24h). Prepare safely!'
  );

  // Level 4: Outage Triage
  const [triageAnswers, setTriageAnswers] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      window.localStorage.setItem(DNS_STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore
    }
  }, [progress]);

  const mark = (patch: Partial<DnsProgress>) => {
    setProgress((prev) => ({ ...prev, ...patch }));
  };

  // Simulated Step 2 Packet Query
  const runPacketQuery = () => {
    if (cacheTtl > 0) {
      setHopIndex(2); // Stops at Recursive Resolver!
      setLastQueryMode('hit');
      soundEngine.playNodeHover();
      setQueryLog((prev) => [
        `[CACHE HIT · 2ms] Recursive 1.1.1.1 served beaconcrm.dev -> 203.0.113.42 (TTL remaining: ${cacheTtl}s). Root/TLD/Auth SKIPPED!`,
        ...prev.slice(0, 5),
      ]);
      return;
    }

    setLastQueryMode('miss');
    soundEngine.playTestStrikeHit(1);
    setHopIndex(0);
    setQueryLog((prev) => [
      `[CACHE MISS · 78ms] Walking Browser -> OS -> 1.1.1.1 -> Root(.) -> TLD(.dev) -> Auth NS -> cached for ${initialTtl}s.`,
      ...prev.slice(0, 5),
    ]);

    let h = 0;
    const iv = window.setInterval(() => {
      h += 1;
      if (h > 5) {
        window.clearInterval(iv);
        setCacheTtl(initialTtl);
        mark({ packetHopsSeen: true });
      } else {
        setHopIndex(h);
      }
    }, 210);
  };

  const advanceTime = (seconds: number) => {
    const next = Math.max(0, cacheTtl - seconds);
    setCacheTtl(next);
    setQueryLog((prev) => [
      `[CLOCK +${seconds}s] Cached TTL dropped ${cacheTtl}s -> ${next}s${next === 0 ? ' (EXPIRED — next query must walk Root/TLD/Auth!)' : ''}`,
      ...prev.slice(0, 5),
    ]);
  };

  // Level 3 Cutover Time-Machine Math: compute % users hitting OLD vs NEW server
  const cutoverSim = useMemo(() => {
    if (!cutoverSwapped) {
      return { oldPct: 100, newPct: 0, status: 'stable-old' as const };
    }
    if (cutoverLoweredAt === 't-48h') {
      // Lowered 24–48h early! Old 86400s caches fully expired by T-0!
      if (cutoverTimeIdx === 2) return { oldPct: 45, newPct: 55, status: 'shifting' as const };
      if (cutoverTimeIdx === 3) return { oldPct: 2, newPct: 98, status: 'clean' as const };
      return { oldPct: 0, newPct: 100, status: 'clean' as const };
    }
    // Classic rookie mistake: swapped while 86400s caches are still alive worldwide!
    if (cutoverTimeIdx === 2) return { oldPct: 86, newPct: 14, status: 'outage' as const };
    if (cutoverTimeIdx === 3) return { oldPct: 68, newPct: 32, status: 'outage' as const };
    return { oldPct: 4, newPct: 96, status: 'late' as const };
  }, [cutoverSwapped, cutoverLoweredAt, cutoverTimeIdx]);

  const completedDrills =
    Number(progress.level1Done) +
    Number(progress.level2Done) +
    Number(progress.level3Done) +
    Number(progress.level4Done);

  const checkLevel1 = () => {
    const clean = l1Input.trim();
    const ok = /^api\s+\d+\s+IN\s+CNAME\s+edge\.beaconcrm\.dev\.$/i.test(clean);
    if (ok) {
      soundEngine.playTestStrikeHit(2);
      setL1Msg({
        ok: true,
        text: 'Clean! Trailing dot `.` marks `edge.beaconcrm.dev.` as an FQDN so `$ORIGIN` is NOT appended a second time.',
      });
      mark({ level1Done: true });
    } else {
      soundEngine.playSlaDamage();
      setL1Msg({
        ok: false,
        text: 'Not quite — remember what happens when `edge.beaconcrm.dev` lacks its final trailing dot `.` (BIND expands it to `edge.beaconcrm.dev.beaconcrm.dev.`).',
      });
    }
  };

  const handleTriagePick = (caseId: string, optId: string, isOk: boolean) => {
    const next = { ...triageAnswers, [caseId]: optId };
    setTriageAnswers(next);
    if (isOk) {
      soundEngine.playTestStrikeHit(1);
    } else {
      soundEngine.playSlaDamage();
    }
    const allSolved = TRIAGE_CASES.every((c) => {
      const picked = c.options.find((o) => o.id === next[c.id]);
      return Boolean(picked?.ok);
    });
    if (allSolved) {
      soundEngine.playBronzeUnlock();
      mark({ level4Done: true });
    }
  };

  const hops = [
    { name: 'Browser', note: 'Tab cache' },
    { name: 'OS Cache', note: '/etc/hosts' },
    { name: 'Resolver', note: cacheTtl > 0 ? `HIT (${cacheTtl}s)` : '1.1.1.1' },
    { name: 'Root (.)', note: '-> .dev' },
    { name: 'TLD (.dev)', note: '-> NS' },
    { name: 'Auth NS', note: '203.0.113.42' },
  ];

  const TIME_LABELS = ['T-48h', 'T-24h', 'T-0 Launch', 'T+1h', 'T+24h'];

  return (
    <div className="dns-game">
      {/* Header Pacing Banner */}
      <div className="dns-pacing-bar">
        <div>
          <span className="gow-diamond-mark">◆</span>{' '}
          <strong>TIME BUDGET: 60–90 MIN TOTAL</strong> · 15m Visuals · 20m Packet/Cutover Game · 30m Zone File Trial · 15m Live <code>dig</code> Drill
        </div>
        <span className="gow-runner-badge">
          SCAFFOLD PROGRESS: {completedDrills}/4 DRILLS
        </span>
      </div>

      {/* 7-Step Lesson Stepper */}
      <nav className="dns-stepper" aria-label="7-Step Lesson Progression">
        {STEP_META.map((s) => {
          const isCurrent = step === s.id;
          const isDone =
            (s.id === 2 && progress.packetHopsSeen && progress.apexBrokenTested) ||
            (s.id === 4 && completedDrills === 4);
          return (
            <button
              key={s.id}
              type="button"
              className={`dns-step-pill ${isCurrent ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
              onClick={() => {
                soundEngine.playNodeHover();
                setStep(s.id);
              }}
            >
              <span className="dns-step-num">{s.num}</span>
              <span>{s.label}</span>
            </button>
          );
        })}
      </nav>

      {/* ============ STEP 01: INTRO & MOTIVATION ============ */}
      {step === 1 && (
        <div className="dns-card-stack">
          <div className="dns-hero-callout">
            <h3 className="gow-section-head">
              <GameIconRune icon="lighthouse" size={16} color="var(--gow-gold)" />
              <span>01 · Context: The 24-Hour BeaconCRM Cutover Incident</span>
            </h3>
            <p className="gow-section-prose">
              <strong>Background:</strong> You’re migrating <code>beaconcrm.dev</code> from an old single VPS (<code>203.0.113.10</code>) to a new load-balanced edge (<code>203.0.113.42</code>).
            </p>
            <p className="gow-section-prose" style={{ marginTop: 6 }}>
              <strong>Problem:</strong> Two classic mistakes kill migrations every week: (1) flipping DNS while old resolvers still cache the previous <code>86400s</code> (24h) TTL, stranding users on the dead server; (2) dropping a <code>CNAME</code> on the root apex (<code>@</code>), which silently breaks company email (<code>MX</code>) and zone integrity (<code>NS/SOA</code>).
            </p>
          </div>

          <div className="dns-split-grid">
            <div className="dns-mini-panel">
              <div className="gow-spec-sub">15 / 20 / 40 / 25 Practice Split</div>
              <ul>
                <li><strong>15% (10m):</strong> Read Steps 01–02 & trace packet hops.</li>
                <li><strong>20% (15m):</strong> Walk the annotated zone file (Step 03).</li>
                <li><strong>40% (30m):</strong> Beat Drills 1–4 + Cutover Time-Machine (Step 04).</li>
                <li><strong>25% (20m):</strong> Solve Level 5 Zone File blind (Step 05) + run real <code>dig</code> commands (Step 07).</li>
              </ul>
            </div>
            <div className="dns-mini-panel">
              <div className="gow-spec-sub">What You’ll Solve Independently</div>
              <ul>
                <li>Explain why "propagation takes 24h" is really just TTL cache expiry.</li>
                <li>Spot illegal apex <code>CNAME</code> collisions vs. Cloudflare/Route53 flattening.</li>
                <li>Execute zero-downtime blue/green DNS cutovers with clean rollbacks.</li>
                <li>Debug real records with <code>dig +trace</code>, <code>SPF/DMARC</code>, and <code>CAA</code>.</li>
              </ul>
            </div>
          </div>

          <div className="dns-nav-foot">
            <span style={{ color: 'var(--gow-ash)', fontSize: 11.5 }}>
              Help fades gradually: guided visuals → interactive game → blind Zone File trial.
            </span>
            <button type="button" className="gow-btn gow-btn-gold" onClick={() => setStep(2)}>
              02 · Launch Packet &amp; Apex Simulator →
            </button>
          </div>
        </div>
      )}

      {/* ============ STEP 02: EXPLANATION (INTERACTIVE PACKET & APEX SIM) ============ */}
      {step === 2 && (
        <div className="dns-card-stack">
          <div className="dns-mini-panel">
            <div className="dns-lab-header">
              <div>
                <h3 className="gow-section-head">
                  <span className="gow-diamond-mark">◆</span>
                  <span>Interactive Packet Scavenger Hunt &amp; TTL Cache Timer</span>
                </h3>
                <p className="gow-section-prose">
                  Send a query once to watch it walk all 6 hops. Send it again immediately to watch the Recursive Resolver short-circuit it from cache.
                </p>
              </div>
              <div className="dns-inline-controls">
                <label className="dns-inline-label">
                  Auth TTL:
                  <select
                    className="gow-focus-select"
                    value={initialTtl}
                    onChange={(e) => setInitialTtl(Number(e.target.value))}
                  >
                    <option value={60}>60s (Cutover)</option>
                    <option value={300}>300s (5m)</option>
                    <option value={3600}>3600s (1h)</option>
                    <option value={86400}>86400s (24h)</option>
                  </select>
                </label>
                <button type="button" className="gow-btn gow-btn-gold" onClick={runPacketQuery}>
                  Send DNS Query
                </button>
              </div>
            </div>

            {/* 6-Hop Pipeline */}
            <div className="dns-hop-track">
              {hops.map((hop, idx) => {
                const isActive = hopIndex >= idx && lastQueryMode === 'miss';
                const isHitStop = idx === 2 && lastQueryMode === 'hit';
                const isSkipped = idx > 2 && lastQueryMode === 'hit';
                return (
                  <div
                    key={hop.name}
                    className={`dns-hop-node ${isActive ? 'is-active' : ''} ${isHitStop ? 'is-hit' : ''} ${isSkipped ? 'is-skipped' : ''}`}
                  >
                    <span className="dns-hop-idx">{idx + 1}</span>
                    <strong>{hop.name}</strong>
                    <span className="dns-hop-note">{hop.note}</span>
                  </div>
                );
              })}
            </div>

            {/* TTL Decay Controls */}
            <div className="dns-ttl-bar-row">
              <div className="dns-ttl-meter-wrap">
                <div className="gow-bar-meta">
                  <span>RECURSIVE CACHE TTL</span>
                  <span>{cacheTtl > 0 ? `${cacheTtl}s remaining` : 'EMPTY / EXPIRED'}</span>
                </div>
                <div className="gow-sla-hp-track">
                  <div
                    className="gow-sla-hp-fill"
                    style={{ width: `${Math.min(100, (cacheTtl / Math.max(1, initialTtl)) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="dns-inline-controls">
                <button type="button" className="gow-btn gow-btn-sm" onClick={() => advanceTime(60)}>
                  +60s
                </button>
                <button type="button" className="gow-btn gow-btn-sm" onClick={() => advanceTime(300)}>
                  +5m
                </button>
                <button type="button" className="gow-btn gow-btn-sm" onClick={() => advanceTime(3600)}>
                  +1h
                </button>
                <button type="button" className="gow-btn gow-btn-sm" onClick={() => advanceTime(86400)}>
                  +24h
                </button>
              </div>
            </div>

            <pre className="gow-raw-console" style={{ maxHeight: 110 }}>
              {queryLog.join('\n')}
            </pre>
          </div>

          {/* Interactive CNAME Apex Rule Toggle */}
          <div className="dns-mini-panel">
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">◆</span>
              <span>Why Classic DNS Forbids CNAME at the Apex (`@`)</span>
            </h3>
            <div className="dns-inline-controls" style={{ marginBottom: 8 }}>
              <button
                type="button"
                className={`gow-btn gow-btn-sm ${apexMode === 'valid-a' ? 'gow-btn-gold' : ''}`}
                onClick={() => setApexMode('valid-a')}
              >
                @ IN A (Valid)
              </button>
              <button
                type="button"
                className={`gow-btn gow-btn-sm ${apexMode === 'illegal-cname' ? 'gow-btn-crimson' : ''}`}
                onClick={() => {
                  setApexMode('illegal-cname');
                  mark({ apexBrokenTested: true });
                  soundEngine.playSlaDamage();
                }}
              >
                @ IN CNAME (Break It!)
              </button>
              <button
                type="button"
                className={`gow-btn gow-btn-sm ${apexMode === 'flattened' ? 'gow-btn-gold' : ''}`}
                onClick={() => {
                  setApexMode('flattened');
                  mark({ apexBrokenTested: true });
                }}
              >
                CNAME Flattening / ALIAS
              </button>
            </div>

            <div className={`dns-apex-result mode-${apexMode}`}>
              {apexMode === 'valid-a' && (
                <>
                  <strong>PASS — Classic RFC 1034 Safe:</strong> Apex <code>@</code> has <code>A 203.0.113.42</code> alongside mandatory <code>SOA</code>, <code>NS</code>, <code>MX</code>, and <code>TXT</code> records. Every lookup returns cleanly.
                </>
              )}
              {apexMode === 'illegal-cname' && (
                <>
                  <strong>OUTAGE — RFC 1034 COLLISION:</strong> A <code>CNAME</code> says <em>“replace ALL records for this name with the target.”</em> At the apex <code>@</code>, it collides with mandatory <code>SOA/NS</code> records and <strong>silently drops your company <code>MX</code> email &amp; <code>TXT</code> verification!</strong>
                </>
              )}
              {apexMode === 'flattened' && (
                <>
                  <strong>PASS — Modern Provider Magic (Cloudflare / Route 53 ALIAS / Azure ANAME):</strong> Your DNS provider resolves <code>edge.beaconcrm.dev.</code> behind the scenes at the authoritative edge and returns a flat synthetic <code>A</code> record to callers—keeping <code>MX/NS/SOA</code> untouched.
                </>
              )}
            </div>
          </div>

          <div className="dns-nav-foot">
            <button type="button" className="gow-btn" onClick={() => setStep(1)}>← Intro</button>
            <button type="button" className="gow-btn gow-btn-gold" onClick={() => setStep(3)}>
              03 · Walk the Zone File →
            </button>
          </div>
        </div>
      )}

      {/* ============ STEP 03: DEMONSTRATION (WORKED EXAMPLE) ============ */}
      {step === 3 && (
        <div className="dns-card-stack">
          <p className="gow-section-prose">
            Before editing anything yourself, inspect every single line of a production <code>beaconcrm.dev</code> zone file and notice <strong>WHY</strong> each choice prevents an outage:
          </p>
          <div className="dns-worked-list">
            {WORKED_ZONE_LINES.map((row) => (
              <div key={row.code} className="dns-worked-row">
                <div className="dns-worked-head">
                  <code>{row.code}</code>
                  <span className="gow-runner-badge">{row.role}</span>
                </div>
                <p>{row.why}</p>
              </div>
            ))}
          </div>
          <div className="dns-nav-foot">
            <button type="button" className="gow-btn" onClick={() => setStep(2)}>← Packet Sim</button>
            <button type="button" className="gow-btn gow-btn-gold" onClick={() => setStep(4)}>
              04 · Enter 4 Progressive Drills →
            </button>
          </div>
        </div>
      )}

      {/* ============ STEP 04: PROGRESSIVE 4-LEVEL PRACTICE ============ */}
      {step === 4 && (
        <div className="dns-card-stack">
          <div className="dns-inline-controls">
            {([1, 2, 3, 4] as const).map((lvl) => {
              const done =
                (lvl === 1 && progress.level1Done) ||
                (lvl === 2 && progress.level2Done) ||
                (lvl === 3 && progress.level3Done) ||
                (lvl === 4 && progress.level4Done);
              const labels = {
                1: 'L1 · Basic (Trailing Dot)',
                2: 'L2 · Intermediate (Apex)',
                3: 'L3 · Applied (Cutover Sim)',
                4: 'L4 · Challenging (Triage)',
              };
              return (
                <button
                  key={lvl}
                  type="button"
                  className={`gow-btn gow-btn-sm ${drillLevel === lvl ? 'gow-btn-gold' : ''}`}
                  onClick={() => setDrillLevel(lvl)}
                >
                  {done ? '✓ ' : ''}{labels[lvl]}
                </button>
              );
            })}
          </div>

          {drillLevel === 1 && (
            <div className="dns-mini-panel">
              <div className="gow-spec-sub">Level 1 · Guided Fix — Prevent Silent `$ORIGIN` Expansion</div>
              <p className="gow-section-prose">
                Fix this single line inside <code>$ORIGIN beaconcrm.dev.</code> so <code>api.beaconcrm.dev</code> aliases cleanly to the external FQDN <code>edge.beaconcrm.dev</code>:
              </p>
              <div className="dns-inline-controls" style={{ marginTop: 8 }}>
                <input
                  type="text"
                  className="gow-input"
                  style={{ fontFamily: 'var(--font-mono)', flex: 1 }}
                  value={l1Input}
                  onChange={(e) => setL1Input(e.target.value)}
                  aria-label="Level 1 CNAME fix"
                />
                <button type="button" className="gow-btn gow-btn-gold" onClick={checkLevel1}>
                  Check Line
                </button>
              </div>
              {l1Msg && (
                <div className={`dns-apex-result ${l1Msg.ok ? 'mode-valid-a' : 'mode-illegal-cname'}`} style={{ marginTop: 8 }}>
                  {l1Msg.text}
                </div>
              )}
            </div>
          )}

          {drillLevel === 2 && (
            <div className="dns-mini-panel">
              <div className="gow-spec-sub">Level 2 · Reduced Guidance — Untangle the Broken Apex</div>
              <p className="gow-section-prose">
                A startup pasted <code>@ 300 IN CNAME app.hosting.example.</code> at their root domain. Suddenly Google Workspace email stopped arriving. Which fix resolves BOTH web routing and email safely?
              </p>
              <div className="dns-choice-list">
                {[
                  { id: 'a', ok: false, text: 'Keep the apex CNAME and raise MX priority from 10 to 1.', why: 'MX priority never overrides an illegal apex CNAME collision.' },
                  { id: 'b', ok: true, text: 'Replace apex CNAME with `@ IN A <ip>` (or provider ALIAS/CNAME Flattening), preserving `MX` + `TXT` + `NS/SOA`.', why: 'Exact senior fix! Leaves mandatory apex records untouched while keeping web traffic routed cleanly.' },
                  { id: 'c', ok: false, text: 'Point `api` CNAME to the raw IPv4 address `203.0.113.42`.', why: 'Illegal per RFC: CNAME targets MUST be hostnames, never raw IPv4/IPv6 addresses.' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`dns-choice-btn ${l2Choice === opt.id ? (opt.ok ? 'is-ok' : 'is-bad') : ''}`}
                    onClick={() => {
                      setL2Choice(opt.id);
                      if (opt.ok) {
                        soundEngine.playTestStrikeHit(2);
                        mark({ level2Done: true });
                      } else {
                        soundEngine.playSlaDamage();
                      }
                    }}
                  >
                    <strong>{opt.text}</strong>
                    {l2Choice === opt.id && <span className="dns-choice-why">{opt.why}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {drillLevel === 3 && (
            <div className="dns-mini-panel">
              <div className="gow-spec-sub">Level 3 · The Cutover Time-Machine Game (Zero-Downtime Migration)</div>
              <p className="gow-section-prose">
                Current production <code>beaconcrm.dev</code> TTL is <strong>86400s (24h)</strong>. Goal: get <strong>≥95% of traffic on the NEW server at T+1h</strong>!
              </p>

              <div className="dns-cutover-timeline">
                {TIME_LABELS.map((lbl, i) => (
                  <button
                    key={lbl}
                    type="button"
                    className={`dns-step-pill ${cutoverTimeIdx === i ? 'is-active' : ''}`}
                    onClick={() => setCutoverTimeIdx(i)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="dns-inline-controls" style={{ margin: '10px 0' }}>
                <button
                  type="button"
                  className="gow-btn gow-btn-sm gow-btn-gold"
                  onClick={() => {
                    setCutoverTtl(60);
                    if (cutoverTimeIdx <= 1 && !cutoverSwapped) {
                      setCutoverLoweredAt('t-48h');
                      setCutoverFeedback(
                        `Smart move at ${TIME_LABELS[cutoverTimeIdx]}! TTL lowered to 60s BEFORE cutover. Now advance to T-0 Launch and Swap Record.`
                      );
                    } else if (cutoverLoweredAt !== 't-48h') {
                      setCutoverLoweredAt('t-0');
                      setCutoverFeedback(
                        'Too late! Resolvers that cached 86400s earlier today still ignore your new 60s TTL until their 24h clock runs out.'
                      );
                    }
                    soundEngine.playNodeHover();
                  }}
                >
                  Lower TTL → 60s
                </button>
                <button
                  type="button"
                  className="gow-btn gow-btn-sm gow-btn-crimson"
                  onClick={() => {
                    setCutoverSwapped(true);
                    if (cutoverLoweredAt === 't-48h' && cutoverTimeIdx >= 2) {
                      setCutoverFeedback(
                        'Swapped to NEW server (203.0.113.42)! Advance to T+1h to watch 98% of global traffic shift smoothly.'
                      );
                      soundEngine.playBronzeUnlock();
                      mark({ level3Done: true });
                    } else {
                      setCutoverFeedback(
                        'OUTAGE TRAP: You swapped IP without lowering TTL 24–48h early! Watch T+1h — 68% of users are stuck on the OLD dead server!'
                      );
                      soundEngine.playSlaDamage();
                    }
                  }}
                >
                  Swap A Record → NEW IP
                </button>
                <button
                  type="button"
                  className="gow-btn gow-btn-sm"
                  onClick={() => {
                    setCutoverTtl(86400);
                    setCutoverLoweredAt('none');
                    setCutoverTimeIdx(0);
                    setCutoverSwapped(false);
                    setCutoverFeedback('Reset to T-48h with TTL=86400s. Try lowering TTL at T-48h or T-24h first!');
                  }}
                >
                  Reset Timeline
                </button>
              </div>

              <div className="dns-split-grid">
                <div>
                  <div className="gow-bar-meta">
                    <span>OLD SERVER (203.0.113.10)</span>
                    <span style={{ color: cutoverSim.oldPct > 20 && cutoverSwapped ? 'var(--gow-crimson-bright)' : undefined }}>
                      {cutoverSim.oldPct}% traffic
                    </span>
                  </div>
                  <div className="gow-boss-hp-track">
                    <div className="gow-boss-hp-fill" style={{ width: `${cutoverSim.oldPct}%` }} />
                  </div>
                </div>
                <div>
                  <div className="gow-bar-meta">
                    <span>NEW SERVER (203.0.113.42)</span>
                    <span style={{ color: cutoverSim.newPct >= 95 ? 'var(--gow-emerald)' : undefined }}>
                      {cutoverSim.newPct}% traffic · TTL={cutoverTtl}s
                    </span>
                  </div>
                  <div className="gow-sla-hp-track">
                    <div className="gow-sla-hp-fill" style={{ width: `${cutoverSim.newPct}%` }} />
                  </div>
                </div>
              </div>

              <div className={`dns-apex-result mode-${cutoverSim.status === 'outage' ? 'illegal-cname' : cutoverSim.status === 'clean' ? 'valid-a' : 'flattened'}`} style={{ marginTop: 8 }}>
                {cutoverFeedback}
              </div>
            </div>
          )}

          {drillLevel === 4 && (
            <div className="dns-card-stack">
              {TRIAGE_CASES.map((tc) => {
                const pickedId = triageAnswers[tc.id];
                return (
                  <div key={tc.id} className="dns-mini-panel">
                    <p className="gow-section-prose"><strong>{tc.scenario}</strong></p>
                    <code className="dns-cmd-line">$ {tc.command}</code>
                    <div className="dns-choice-list">
                      {tc.options.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`dns-choice-btn ${pickedId === opt.id ? (opt.ok ? 'is-ok' : 'is-bad') : ''}`}
                          onClick={() => handleTriagePick(tc.id, opt.id, opt.ok)}
                        >
                          <span>{opt.label}</span>
                          {pickedId === opt.id && <span className="dns-choice-why">{opt.why}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="dns-nav-foot">
            <button type="button" className="gow-btn" onClick={() => setStep(3)}>← Worked Zone</button>
            <button type="button" className="gow-btn gow-btn-gold" onClick={() => setStep(5)}>
              05 · Independent Challenge →
            </button>
          </div>
        </div>
      )}

      {/* ============ STEP 05: INDEPENDENT CHALLENGE ============ */}
      {step === 5 && (
        <div className="dns-card-stack">
          <div className="dns-hero-callout">
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">⚔</span>
              <span>05 · Zero Hand-Holding: Prove It in CodeMirror 6</span>
            </h3>
            <p className="gow-section-prose">
              Now drop the training wheels. Jump straight into the <strong>Bronze Micro-Lab</strong> to author a clean migration zone file without peeking at the hint (protects you from +18% Vibe-Rot Corruption), then try the <strong>180-second Gold Dual-Stack Challenge</strong> (IPv4 + IPv6 + MX + DMARC).
            </p>
            <div className="dns-inline-controls" style={{ marginTop: 12 }}>
              <button type="button" className="gow-btn gow-btn-gold" onClick={onJumpToChallenge}>
                ⚔ Launch Bronze Zone File Trial
              </button>
              <button type="button" className="gow-btn" onClick={onJumpToGold}>
                ⚜ Jump to 180s Gold Challenge
              </button>
            </div>
          </div>
          <div className="dns-nav-foot">
            <button type="button" className="gow-btn" onClick={() => setStep(4)}>← Drills</button>
            <button type="button" className="gow-btn gow-btn-gold" onClick={() => setStep(6)}>
              06 · Review &amp; Mistakes →
            </button>
          </div>
        </div>
      )}

      {/* ============ STEP 06: REVIEW & MENTAL MODELS ============ */}
      {step === 6 && (
        <div className="dns-card-stack">
          <div className="dns-mini-panel">
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">◆</span>
              <span>Common Rookie Mistakes vs. Senior Mental Models</span>
            </h3>
            <div className="dns-review-table">
              {[
                ['“DNS takes 24h to propagate.”', 'No — it’s simply old recursive caches expiring their previous TTL. Lower TTL 24–48h early!'],
                ['Putting `CNAME` at root `@`', 'Illegal in RFC 1034 (breaks `SOA/NS/MX`). Use `A` record or provider `CNAME Flattening / ALIAS`.'],
                ['Forgetting trailing `.` on FQDN', 'BIND appends `$ORIGIN`, producing `target.com.yourdomain.com.` (`NXDOMAIN`).'],
                ['Killing old server right after cutover', 'Keep old server alive 24–48h after swap to catch stubborn ISP caches ignoring low TTL.'],
                ['Only checking in a browser', 'Browsers cache aggressively; use `dig @1.1.1.1` / `dig +trace` to verify authoritative truth.'],
              ].map(([bad, good]) => (
                <div key={bad} className="dns-review-row">
                  <div className="dns-review-bad">✕ {bad}</div>
                  <div className="dns-review-good">✓ {good}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="dns-nav-foot">
            <button type="button" className="gow-btn" onClick={() => setStep(5)}>← Challenge</button>
            <button type="button" className="gow-btn gow-btn-gold" onClick={() => setStep(7)}>
              07 · Real-World &amp; Resources →
            </button>
          </div>
        </div>
      )}

      {/* ============ STEP 07: REAL-WORLD APPLICATION & CURATED RESOURCES ============ */}
      {step === 7 && (
        <div className="dns-card-stack">
          <div className="dns-mini-panel">
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">⚜</span>
              <span>Run These 3 Real `dig` Commands Against Your Domain (15 min)</span>
            </h3>
            <pre className="gow-raw-console">
{`# 1. Watch real Root -> TLD -> Auth delegation + live TTL countdown
dig +trace beaconcrm.dev

# 2. Compare Cloudflare vs Google resolvers (verify TTL ticking down!)
dig @1.1.1.1 cloudflare.com A +noall +answer
dig @8.8.8.8 cloudflare.com A +noall +answer

# 3. Inspect email & TLS issuance guards on any production domain
dig cloudflare.com MX TXT CAA +noall +answer`}
            </pre>
          </div>

          <div className="dns-mini-panel">
            <h3 className="gow-section-head">
              <span className="gow-diamond-mark">◆</span>
              <span>Best Web &amp; Reddit-Vetted DNS Resources</span>
            </h3>
            <div className="dns-resource-grid">
              {RESOURCES.map((res) => (
                <a
                  key={res.url}
                  href={res.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="dns-resource-card"
                >
                  <div className="dns-worked-head">
                    <strong>{res.name}</strong>
                    <span className="gow-runner-badge">{res.time}</span>
                  </div>
                  <p>{res.why}</p>
                </a>
              ))}
            </div>
          </div>

          <div className="dns-nav-foot">
            <button type="button" className="gow-btn" onClick={() => setStep(6)}>← Review</button>
            <button type="button" className="gow-btn gow-btn-gold" onClick={onJumpToChallenge}>
              Complete Level 5 Bronze Trial →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
