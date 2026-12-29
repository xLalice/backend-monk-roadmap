import type { SkillNode } from '../types/game';

export const REALMS_1_TO_3_NODES: SkillNode[] = [
  // =========================================================================
  // REALM I — NETWORK, LINUX & EDGE GATEWAYS (14 NODES)
  // Branches: 0 = PROTOCOLS & WIRE | 1 = LINUX & GIT SPINE | 2 = EDGE & PROXIES
  // =========================================================================

  // --- Tier 1 Open Roots ---
  {
    id: 'r1-dns',
    realmId: 'realm-1-network',
    branch: 0,
    tier: 1,
    x: 200,
    y: 130,
    requires: [],
    gameIcon: 'lighthouse',
    title: 'DNS Resolution & TTL Caching',
    subtitle: 'Zone records, CNAME apex rules, and safe cutover TTL lowering',
    sourceTrack: 'roadmap-sh',
    discipline: 'manual-spine',
    xpReward: 120,
    lore: 'Before a single packet strikes your bastion, the Lighthouse of Names translates mortal words into iron addresses. One stale TTL during migration traps half the realm at a dead shore.',
    engineeringWhy:
      'Production cutovers fail for hours when engineers forget to lower TTLs beforehand, accidentally mix CNAME with apex MX/TXT records, or skip CAA certificate guards. Reading and authoring raw zone files prevents silent DNS outages.',
    skillLabourTask:
      'Run `dig +trace` and `dig +nocmd +noall +answer` against BeaconCRM’s staging domain, then document a zero-downtime DNS cutover checklist (pre-lower TTL to 60s, swap record, restore TTL to 3600s).',
    docUrl: 'https://www.cloudflare.com/learning/dns/what-is-dns/',
    docLabel: 'Cloudflare Learning: DNS & Record Types',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Fix the BeaconCRM Migration Zone File',
      brief:
        'Repair this BIND-style zone file for `beaconcrm.dev` before a blue/green cutover: add a safe `A` record for the apex (`@`) with TTL <= 300, a `CNAME` for `api` targeting `edge.beaconcrm.dev.` (with trailing dot, not an IP), a `TXT` SPF record, a `CAA` record permitting `letsencrypt.org`, and ensure the apex `@` has NO illegal `CNAME`.',
      starterCode: `; BeaconCRM DNS Zone — BROKEN PRE-CUTOVER CONFIG
$ORIGIN beaconcrm.dev.
@       86400   IN  CNAME   edge.beaconcrm.dev.
api     86400   IN  CNAME   203.0.113.42
`,
      solutionCode: `; BeaconCRM DNS Zone — HARDENED PRE-CUTOVER CONFIG
$ORIGIN beaconcrm.dev.
@       120     IN  A       203.0.113.42
api     120     IN  CNAME   edge.beaconcrm.dev.
@       300     IN  TXT     "v=spf1 -all"
@       300     IN  CAA     0 issue "letsencrypt.org"
`,
      hint: 'RFC 1034 forbids CNAME at the zone apex `@` — use an `A` record there with TTL 60–300. A `CNAME` must point to a hostname ending in `.`, never an IPv4 address.',
      validatorJs: `
const lines = configText
  .split(/\\r?\\n/)
  .map((l) => l.replace(/;.*$/, '').trim())
  .filter((l) => l && !l.startsWith('$'));

const records = lines.map((l) => {
  const m = l.match(/^(\\S+)\\s+(\\d+)\\s+IN\\s+([A-Z]+)\\s+(.+)$/i);
  if (!m) return null;
  return { name: m[1], ttl: Number(m[2]), type: m[3].toUpperCase(), value: m[4].trim() };
}).filter(Boolean);

const apexCname = records.find((r) => (r.name === '@' || r.name === 'beaconcrm.dev.') && r.type === 'CNAME');
const apexA = records.find((r) => (r.name === '@' || r.name === 'beaconcrm.dev.') && r.type === 'A' && /^(\\d{1,3}\\.){3}\\d{1,3}$/.test(r.value));
const apiCname = records.find((r) => r.name === 'api' && r.type === 'CNAME' && /^[a-z0-9.-]+\\.$/i.test(r.value) && !/^(\\d{1,3}\\.){3}\\d{1,3}\\.?$/.test(r.value));
const spf = records.find((r) => r.type === 'TXT' && /v=spf1/i.test(r.value));
const caa = records.find((r) => r.type === 'CAA' && /issue\\s+"letsencrypt\\.org"/i.test(r.value));

const results = [
  { name: 'No illegal apex CNAME', passed: !apexCname, detail: apexCname ? 'Apex @ cannot coexist with CNAME (breaks MX/NS/SOA).' : 'Zone apex stays CNAME-free.' },
  { name: 'Apex A record with cutover TTL <= 300', passed: Boolean(apexA && apexA.ttl >= 30 && apexA.ttl <= 300), detail: apexA ? 'TTL=' + apexA.ttl + 's -> ' + apexA.value : 'Missing valid apex @ IN A <ipv4>.' },
  { name: 'api CNAME targets FQDN with trailing dot', passed: Boolean(apiCname && apiCname.ttl <= 300), detail: apiCname ? 'TTL=' + apiCname.ttl + 's -> ' + apiCname.value : 'api must CNAME to a hostname ending in "." with TTL <= 300.' },
  { name: 'SPF TXT guard present', passed: Boolean(spf), detail: spf ? spf.value : 'Add TXT record containing v=spf1.' },
  { name: 'CAA restricts issuance to letsencrypt.org', passed: Boolean(caa), detail: caa ? caa.value : 'Add CAA 0 issue "letsencrypt.org".' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why do we lower DNS TTL 24 hours before a blue/green cutover, and why is a CNAME at the zone apex illegal in classic DNS?',
      mustCoverConcepts: [
        'Recursive resolvers cache the previous TTL duration, so lowering TTL early bounds rollback/propagation time',
        'A CNAME cannot coexist with NS/SOA/MX records required at the zone apex',
        'ALIAS/ANAME flattening resolves apex hostnames at the authoritative provider edge',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Author a dual-stack cutover zone for `mail` and `api` on `beaconcrm.dev`: add apex `A` and `AAAA` records (TTL <= 120), an `MX` record with priority `10` pointing to `mail.beaconcrm.dev.`, `mail` `A` record, and `DMARC` TXT record (`_dmarc` containing `v=DMARC1; p=reject`).',
      starterCode: `$ORIGIN beaconcrm.dev.\n`,
      solutionCode: `$ORIGIN beaconcrm.dev.\n@       60  IN  A       203.0.113.10\n@       60  IN  AAAA    2001:db8::10\n@       300 IN  MX      10 mail.beaconcrm.dev.\nmail    300 IN  A       203.0.113.25\n_dmarc  300 IN  TXT     "v=DMARC1; p=reject"\n`,
      validatorJs: `
const lines = configText.split(/\\r?\\n/).map((l) => l.replace(/^([^"]*?);.*$/, '$1').trim()).filter((l) => l && !l.startsWith('$'));
const parse = (re) => lines.some((l) => re.test(l));
const results = [
  { name: 'Apex A TTL<=120', passed: parse(/^@\\s+(?:[1-9]\\d?|1[01]\\d|120)\\s+IN\\s+A\\s+(?:\\d{1,3}\\.){3}\\d{1,3}$/i), detail: 'Need @ IN A with TTL 1..120' },
  { name: 'Apex AAAA TTL<=120', passed: parse(/^@\\s+(?:[1-9]\\d?|1[01]\\d|120)\\s+IN\\s+AAAA\\s+[0-9a-f:]+$/i), detail: 'Need @ IN AAAA IPv6 with TTL 1..120' },
  { name: 'MX 10 mail.beaconcrm.dev.', passed: parse(/^@\\s+\\d+\\s+IN\\s+MX\\s+10\\s+mail\\.beaconcrm\\.dev\\.$/i), detail: 'Need priority 10 MX FQDN with trailing dot' },
  { name: 'mail A record', passed: parse(/^mail\\s+\\d+\\s+IN\\s+A\\s+(?:\\d{1,3}\\.){3}\\d{1,3}$/i), detail: 'Need mail IN A <ipv4>' },
  { name: '_dmarc rejects spoofed mail', passed: parse(/^_dmarc\\s+\\d+\\s+IN\\s+TXT\\s+.*v=DMARC1;\\s*p=reject/i), detail: 'Need _dmarc TXT with v=DMARC1; p=reject' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r1-linux-proc',
    realmId: 'realm-1-network',
    branch: 1,
    tier: 1,
    x: 500,
    y: 130,
    requires: [],
    gameIcon: 'cpu',
    title: 'Linux Processes, Signals & FDs',
    subtitle: 'SIGTERM graceful shutdown, SIGKILL last resort, and ulimit nofile',
    sourceTrack: 'roadmap-sh',
    discipline: 'manual-spine',
    xpReward: 120,
    lore: 'A reckless captain axes the server with SIGKILL and leaves half-committed ledgers bleeding in the mud. True masters issue SIGTERM, drain every socket, and raise the rune-limit of open descriptors.',
    engineeringWhy:
      'Kubernetes and Azure Container Apps send SIGTERM during deploys, wait 10–30s, then send SIGKILL. Apps that ignore SIGTERM or run behind a shell without `exec` drop live HTTP requests and leak DB connections. Low `nofile` limits crash Node/Go servers with `EMFILE` under load.',
    skillLabourTask:
      'Verify BeaconCRM’s API process handles SIGTERM cleanly locally: stop accepting new connections, drain in-flight requests, close the pg pool, and exit 0 within 5 seconds.',
    docUrl: 'https://man7.org/linux/man-pages/man7/signal.7.html',
    docLabel: 'Linux man-pages: signal(7)',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Graceful Drain & FD Runbook',
      brief:
        'Repair this Linux deployment wrapper script: inspect open file descriptors with `ulimit -n`, raise `nofile` to at least `65536` (`ulimit -n 65536`), send `SIGTERM` (never `kill -9`) to `$APP_PID`, wait for `$APP_PID`, and use `exec` when launching the server so PID 1 receives signals.',
      starterCode: `#!/bin/sh
kill -9 $APP_PID
node dist/server.js
`,
      solutionCode: `#!/bin/sh
ulimit -n 65536
kill -TERM "$APP_PID"
wait "$APP_PID"
exec node dist/server.js
`,
      hint: 'Avoid `kill -9` (SIGKILL cannot be trapped). Use `kill -TERM "$APP_PID"` (or `-15`), `wait "$APP_PID"`, raise `ulimit -n 65536`, and launch via `exec node dist/server.js`.',
      validatorJs: `
const lines = configText.split(/\\r?\\n/).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean);
const joined = lines.join('\\n');
const hasKill9 = /kill\\s+(-9|-SIGKILL|-s\\s+KILL)\\b/i.test(joined);
const hasSigTerm = /kill\\s+(-TERM|-SIGTERM|-15|-s\\s+TERM)\\b/i.test(joined);
const ulimitMatch = joined.match(/ulimit\\s+-n\\s+(\\d+)/);
const hasWait = /\\bwait\\s+"?\\$APP_PID"?/.test(joined);
const hasExec = /^exec\\s+node\\s+dist\\/server\\.js\\b/m.test(joined);
const results = [
  { name: 'No ungraceful SIGKILL (kill -9)', passed: !hasKill9, detail: hasKill9 ? 'Remove kill -9 so in-flight DB transactions can drain.' : 'No SIGKILL found.' },
  { name: 'Sends SIGTERM to drain process', passed: hasSigTerm, detail: hasSigTerm ? 'SIGTERM triggers graceful handler.' : 'Use kill -TERM "$APP_PID".' },
  { name: 'Raises nofile ulimit >= 65536', passed: Boolean(ulimitMatch && Number(ulimitMatch[1]) >= 65536), detail: ulimitMatch ? 'ulimit -n ' + ulimitMatch[1] : 'Add ulimit -n 65536.' },
  { name: 'Waits for old PID to drain', passed: hasWait, detail: hasWait ? 'Waits cleanly for $APP_PID.' : 'Add wait "$APP_PID" after SIGTERM.' },
  { name: 'Uses exec to replace shell PID 1', passed: hasExec, detail: hasExec ? 'PID 1 will receive container SIGTERM directly.' : 'Prefix server start with exec.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why do containers started via `CMD npm start` often ignore `SIGTERM` and die after a 30-second hang?',
      mustCoverConcepts: [
        'Shell form spawns `/bin/sh -c` as PID 1, which does not forward SIGTERM to child node/npm processes',
        'JSON exec form or `exec` replaces the shell so the runtime binary owns PID 1 and traps SIGTERM',
        'After the grace period expires, the orchestrator sends untrappable SIGKILL, cutting off active requests',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Write a POSIX diagnostic & limits snippet that inspects `/proc/$APP_PID/fd` count (`ls`), checks zombie processes (`ps` with `stat`), sets `ulimit -n 65536`, avoids `kill -9`, and prints `READY` before `exec /app/beacon-api`.',
      starterCode: `#!/bin/sh\n/app/beacon-api\n`,
      solutionCode: `#!/bin/sh\nls /proc/"$APP_PID"/fd | wc -l\nps -eo pid,ppid,stat,comm\nulimit -n 65536\necho READY\nexec /app/beacon-api\n`,
      validatorJs: `
const code = configText.split(/\\r?\\n/).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean).join('\\n');
const results = [
  { name: 'Inspects /proc/$APP_PID/fd', passed: /\\/proc\\/"?\\$APP_PID"?\\/fd/.test(code), detail: 'Need /proc/$APP_PID/fd check.' },
  { name: 'Checks ps stat for Z/zombie state', passed: /\\bps\\b.*stat/.test(code), detail: 'Use ps -eo pid,ppid,stat,comm.' },
  { name: 'Raises ulimit -n >= 65536', passed: /ulimit\\s+-n\\s+(?:65536|[7-9]\\d{4,}|\\d{6,})/.test(code), detail: 'Need ulimit -n >= 65536.' },
  { name: 'No kill -9', passed: !/kill\\s+(-9|-SIGKILL)/i.test(code), detail: 'Never kill -9.' },
  { name: 'Execs /app/beacon-api as PID 1', passed: /^exec\\s+\\/app\\/beacon-api\\b/m.test(code), detail: 'Use exec /app/beacon-api.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r1-git-dag',
    realmId: 'realm-1-network',
    branch: 2,
    tier: 1,
    x: 800,
    y: 130,
    requires: [],
    gameIcon: 'tree-branch',
    title: 'Git Object DAG & Rebase Surgery',
    subtitle: 'Safe --force-with-lease, reflog recovery, and bisecting regressions',
    sourceTrack: 'roadmap-sh',
    discipline: 'manual-spine',
    xpReward: 120,
    lore: 'History in the Yggdrasil repo is an immutable Merkle DAG, never a fragile whiteboard. Reckless --force pushes burn a squadmate’s commits; reflog pulls lost branches back from Valhalla.',
    engineeringWhy:
      'Mid-level engineers never fear a botched rebase or a silent regression across 80 commits. Mastering `reflog`, `--force-with-lease`, `cherry-pick`, and `git bisect` saves hours during hotfix emergencies without clobbering teammates.',
    skillLabourTask:
      'Practice `git reflog` recovery and `git bisect start HEAD <good-sha>` on a throwaway branch of BeaconCRM, verifying a clean linear PR history before opening review.',
    docUrl: 'https://git-scm.com/book/en/v2/Git-Internals-Git-Objects',
    docLabel: 'Pro Git Ch. 10: Git Objects & DAG',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Recover Lost Commits & Push Safely',
      brief:
        'Fix this emergency Git recovery sequence after a botched rebase on `feat/rls-deals`: inspect the reflog (`git reflog`), reset/create a safety branch at `HEAD@{2}` (`git branch rescue HEAD@{2}` or `git reset --hard HEAD@{2}`), rebase onto `origin/main` after `git fetch origin`, and push using `git push --force-with-lease` (never bare `--force` or `-f`).',
      starterCode: `git pull origin main
git push --force origin feat/rls-deals
`,
      solutionCode: `git reflog
git branch rescue HEAD@{2}
git fetch origin
git rebase origin/main
git push --force-with-lease origin feat/rls-deals
`,
      hint: 'Check `git reflog`, anchor a safety branch (`git branch rescue HEAD@{2}`), run `git fetch origin` + `git rebase origin/main`, and always use `--force-with-lease` instead of `--force` / `-f`.',
      validatorJs: `
const lines = configText.split(/\\r?\\n/).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean);
const joined = lines.join('\\n');
const badForce = /git\\s+push\\b.*(\\s--force(?!-with-lease)\\b|\\s-f\\b)/.test(joined);
const hasReflog = /\\bgit\\s+reflog\\b/.test(joined);
const hasSafety = /\\bgit\\s+(branch\\s+\\S+\\s+HEAD@\\{\\d+\\}|checkout\\s+-b\\s+\\S+\\s+HEAD@\\{\\d+\\}|reset\\s+--(?:hard|keep)\\s+HEAD@\\{\\d+\\})/.test(joined);
const hasFetchRebase = /\\bgit\\s+fetch\\b/.test(joined) && /\\bgit\\s+rebase\\s+origin\\/main\\b/.test(joined);
const hasLease = /\\bgit\\s+push\\b.*--force-with-lease\\b/.test(joined);
const results = [
  { name: 'Inspects git reflog', passed: hasReflog, detail: hasReflog ? 'Reflog reveals pre-rebase SHA.' : 'Run git reflog first.' },
  { name: 'Anchors rescue ref from HEAD@{n}', passed: hasSafety, detail: hasSafety ? 'Pre-rebase state saved safely.' : 'Anchor HEAD@{n} with git branch rescue HEAD@{2}.' },
  { name: 'Fetches & rebases onto origin/main', passed: hasFetchRebase, detail: hasFetchRebase ? 'Clean linear rebase against fetched remote.' : 'Run git fetch origin and git rebase origin/main.' },
  { name: 'Uses --force-with-lease', passed: hasLease, detail: hasLease ? 'Prevents overwriting unseen teammate commits.' : 'Add --force-with-lease to git push.' },
  { name: 'No destructive bare --force / -f', passed: !badForce, detail: badForce ? 'Remove bare --force / -f!' : 'Zero blind force-pushes.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'How does `git push --force-with-lease` protect teammates compared to `--force`, and when can a reflog entry still vanish?',
      mustCoverConcepts: [
        '--force-with-lease aborts if the remote tracking branch SHA no longer matches what you last fetched',
        'Unreachable commits stay alive until reflog expiry and `git gc` prune them',
        'Never rebase shared long-lived branches like `main`',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Write the exact automated `git bisect` sequence to locate the commit breaking `npm test` between `v1.4.0` (good) and `HEAD` (bad), run it via `git bisect run`, reset afterward, and revert the culprit cleanly with `git revert`.',
      starterCode: `git log --oneline\n`,
      solutionCode: `git bisect start HEAD v1.4.0\ngit bisect run npm test\ngit bisect reset\ngit revert <bad-sha>\n`,
      validatorJs: `
const code = configText.split(/\\r?\\n/).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean).join('\\n');
const results = [
  { name: 'Starts bisect with bad HEAD and good tag', passed: /git\\s+bisect\\s+start\\s+HEAD\\s+v1\\.4\\.0/.test(code), detail: 'Use git bisect start HEAD v1.4.0.' },
  { name: 'Automates bisect with run npm test', passed: /git\\s+bisect\\s+run\\s+npm\\s+test/.test(code), detail: 'Use git bisect run npm test.' },
  { name: 'Resets HEAD out of bisect mode', passed: /git\\s+bisect\\s+reset/.test(code), detail: 'Always run git bisect reset.' },
  { name: 'Reverts safely without history rewrite', passed: /git\\s+revert\\s+\\S+/.test(code) && !/reset\\s+--hard/.test(code), detail: 'Use git revert <sha> (not reset --hard).' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 2 ---
  {
    id: 'r1-tcp-tls',
    realmId: 'realm-1-network',
    branch: 0,
    tier: 2,
    x: 200,
    y: 330,
    requires: ['r1-dns'],
    gameIcon: 'shield-reflect',
    title: 'TCP Handshake, Keepalives & TLS 1.3',
    subtitle: 'Killing legacy TLS 1.0/1.1, mTLS verification, and TCP keepalive tuning',
    sourceTrack: 'roadmap-sh',
    discipline: 'manual-spine',
    xpReward: 150,
    lore: 'Weak ciphers turn a fortress gate into parchment. TLS 1.3 forges a single-round-trip blood pact while TCP keepalives purge silent half-open phantoms.',
    engineeringWhy:
      'Misconfigured TLS leaves downgrade attacks open, wastes 2-RTT handshake latency on every mobile request, or lets silent NAT timeouts hang DB/HTTP sockets forever. Service-to-service mTLS authenticates internal sidecars cryptographically.',
    skillLabourTask:
      'Inspect BeaconCRM’s staging TLS negotiation with `curl -vI --tlsv1.3` and `openssl s_client -connect <host>:443 -tls1_3`, documenting negotiated cipher, ALPN protocol, and cert expiry.',
    docUrl: 'https://ssl-config.mozilla.org/',
    docLabel: 'Mozilla SSL Configuration Generator',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Harden the TLS 1.3 Gateway Block',
      brief:
        'Configure this Nginx server TLS block to allow ONLY `TLSv1.2 TLSv1.3` (remove TLSv1 and TLSv1.1), enable `ssl_session_tickets off;` (protect Forward Secrecy across restarts), configure `ssl_stapling on;`, enable `keepalive_timeout 65;`, and verify internal client certs for mTLS with `ssl_verify_client on;`.',
      starterCode: `server {
    listen 443 ssl;
    ssl_protocols TLSv1 TLSv1.1 TLSv1.2;
    ssl_session_tickets on;
    keepalive_timeout 0;
}
`,
      solutionCode: `server {
    listen 443 ssl http2;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_tickets off;
    ssl_stapling on;
    ssl_verify_client on;
    keepalive_timeout 65;
}
`,
      hint: 'Remove `TLSv1`/`TLSv1.1`, add `TLSv1.3`, set `ssl_session_tickets off;`, `ssl_stapling on;`, `ssl_verify_client on;`, and `keepalive_timeout 65;`.',
      validatorJs: `
const stripped = configText.replace(/#.*$/gm, '');
const protos = stripped.match(/ssl_protocols\\s+([^;]+);/i);
const protoList = protos ? protos[1].trim().split(/\\s+/) : [];
const onlyModern = protoList.length > 0 && protoList.includes('TLSv1.3') && protoList.every((p) => p === 'TLSv1.2' || p === 'TLSv1.3');
const ticketsOff = /ssl_session_tickets\\s+off\\s*;/i.test(stripped);
const staplingOn = /ssl_stapling\\s+on\\s*;/i.test(stripped);
const mtlsOn = /ssl_verify_client\\s+on\\s*;/i.test(stripped);
const kaMatch = stripped.match(/keepalive_timeout\\s+(\\d+)\\s*;/i);
const results = [
  { name: 'Only TLSv1.2 / TLSv1.3 enabled', passed: onlyModern, detail: protos ? 'Got: ' + protoList.join(' ') : 'Missing ssl_protocols directive.' },
  { name: 'ssl_session_tickets off (PFS)', passed: ticketsOff, detail: ticketsOff ? 'Static ticket keys cannot break forward secrecy.' : 'Set ssl_session_tickets off;.' },
  { name: 'OCSP stapling enabled', passed: staplingOn, detail: staplingOn ? 'Clients skip extra CA round trip.' : 'Add ssl_stapling on;.' },
  { name: 'mTLS client cert verification on', passed: mtlsOn, detail: mtlsOn ? 'Mutual authentication active.' : 'Add ssl_verify_client on;.' },
  { name: 'Keepalive timeout tuned (15..120s)', passed: Boolean(kaMatch && Number(kaMatch[1]) >= 15 && Number(kaMatch[1]) <= 120), detail: kaMatch ? 'keepalive_timeout=' + kaMatch[1] : 'Set keepalive_timeout 65;.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'What are the three packets of a TCP handshake, and how does TLS 1.3 cut handshake latency compared to TLS 1.2?',
      mustCoverConcepts: [
        'TCP uses SYN, SYN-ACK, ACK (1 RTT) before TLS begins',
        'TLS 1.3 combines key share in ClientHello to finish in 1 RTT (0-RTT resumption with replay caveats)',
        'TLS 1.3 drops RSA static key exchange and weak CBC/RC4 ciphers to mandate PFS',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Produce a hardened Linux TCP `sysctl.conf` tuning snippet: enable `tcp_syncookies = 1`, `tcp_tw_reuse = 1`, set `tcp_keepalive_time = 60`, `tcp_keepalive_intvl = 10`, and `tcp_keepalive_probes = 6`.',
      starterCode: `net.ipv4.tcp_syncookies = 0\n`,
      solutionCode: `net.ipv4.tcp_syncookies = 1\nnet.ipv4.tcp_tw_reuse = 1\nnet.ipv4.tcp_keepalive_time = 60\nnet.ipv4.tcp_keepalive_intvl = 10\nnet.ipv4.tcp_keepalive_probes = 6\n`,
      validatorJs: `
const clean = configText.replace(/#.*$/gm, '');
const get = (k) => { const m = clean.match(new RegExp(k + '\\\\s*=\\\\s*(\\\\d+)')); return m ? Number(m[1]) : null; };
const results = [
  { name: 'SYN flood protection enabled', passed: get('net\\\\.ipv4\\\\.tcp_syncookies') === 1, detail: 'Set net.ipv4.tcp_syncookies = 1' },
  { name: 'TIME_WAIT reuse enabled', passed: get('net\\\\.ipv4\\\\.tcp_tw_reuse') === 1, detail: 'Set net.ipv4.tcp_tw_reuse = 1' },
  { name: 'Keepalive idle <= 120s', passed: get('net\\\\.ipv4\\\\.tcp_keepalive_time') !== null && get('net\\\\.ipv4\\\\.tcp_keepalive_time') <= 120, detail: 'Set tcp_keepalive_time <= 120' },
  { name: 'Keepalive interval 5..30s', passed: get('net\\\\.ipv4\\\\.tcp_keepalive_intvl') >= 5 && get('net\\\\.ipv4\\\\.tcp_keepalive_intvl') <= 30, detail: 'Set tcp_keepalive_intvl = 10' },
  { name: 'Keepalive probes 3..9', passed: get('net\\\\.ipv4\\\\.tcp_keepalive_probes') >= 3 && get('net\\\\.ipv4\\\\.tcp_keepalive_probes') <= 9, detail: 'Set tcp_keepalive_probes = 6' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r1-linux-net',
    realmId: 'realm-1-network',
    branch: 1,
    tier: 2,
    x: 500,
    y: 330,
    requires: ['r1-linux-proc'],
    gameIcon: 'network-bars',
    title: 'Socket Diagnostics & Ephemeral Ports',
    subtitle: 'ss -tulpn, lsof, TIME_WAIT storms, and ip_local_port_range expansion',
    sourceTrack: 'roadmap-sh',
    discipline: 'sre-ops',
    xpReward: 150,
    lore: 'When new connections slam into EADDRNOTAVAIL, the realm’s harbor is choked with ghost ships anchored in TIME_WAIT. Read the kernel’s ledger with `ss` before blaming the database.',
    engineeringWhy:
      'Every outbound HTTP/Postgres connection consumes one ephemeral port from `ip_local_port_range`. Without HTTP keepalive pooling, short-lived requests burn through 28,000 ports inside 60 seconds and halt production with `EADDRNOTAVAIL`.',
    skillLabourTask:
      'Run `ss -s` and `ss -tn state time-wait | wc -l` on your dev box or container while load-testing a BeaconCRM endpoint with keepalive disabled vs enabled, recording the delta.',
    docUrl: 'https://man7.org/linux/man-pages/man8/ss.8.html',
    docLabel: 'Linux man-pages: ss(8) Socket Statistics',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Diagnose & Cure Ephemeral Exhaustion',
      brief:
        'Write a Linux triage + remediation script that: inspects listening TCP sockets with PIDs (`ss -tlnp`), counts `TIME_WAIT` sockets (`ss -tan` + `TIME-WAIT`), checks who owns port 3000 (`lsof -i :3000`), and widens the ephemeral port range to at least 10240–65535 (`net.ipv4.ip_local_port_range="10240 65535"`).',
      starterCode: `netstat -a
sysctl -w net.ipv4.ip_local_port_range="32768 40000"
`,
      solutionCode: `ss -tlnp
ss -tan | grep -c TIME-WAIT
lsof -i :3000
sysctl -w net.ipv4.ip_local_port_range="10240 65535"
`,
      hint: 'Use `ss -tlnp`, count `TIME-WAIT` from `ss -tan`, inspect port 3000 with `lsof -i :3000`, and widen `ip_local_port_range` to `"10240 65535"`.',
      validatorJs: `
const code = configText.replace(/#.*$/gm, '');
const hasSsListen = /\\bss\\s+-[a-z]*t[a-z]*l[a-z]*p[a-z]*|\\bss\\s+-[a-z]*l[a-z]*t[a-z]*p[a-z]*/.test(code);
const hasTimeWait = /\\bss\\s+.*TIME[_-]WAIT/i.test(code);
const hasLsof = /\\blsof\\b.*:3000\\b/.test(code);
const rangeMatch = code.match(/ip_local_port_range\\s*=\\s*"?(\\d+)\\s+(\\d+)"?/);
const span = rangeMatch ? Number(rangeMatch[2]) - Number(rangeMatch[1]) : 0;
const results = [
  { name: 'Lists listening TCP sockets with PIDs (ss)', passed: hasSsListen, detail: hasSsListen ? 'Modern netlink socket inspection.' : 'Use ss -tlnp.' },
  { name: 'Counts TIME-WAIT sockets', passed: hasTimeWait, detail: hasTimeWait ? 'Quantifies ephemeral port pressure.' : 'Pipe ss -tan into grep TIME-WAIT.' },
  { name: 'Identifies process bound to :3000 (lsof)', passed: hasLsof, detail: hasLsof ? 'Finds rogue listener.' : 'Include lsof -i :3000.' },
  { name: 'Ephemeral port span >= 50,000', passed: span >= 50000, detail: rangeMatch ? 'Span=' + span + ' ports' : 'Set net.ipv4.ip_local_port_range="10240 65535".' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why does a connection stay in `TIME_WAIT` for 2×MSL (~60s), and what is the real application-layer fix instead of just hacking sysctl?',
      mustCoverConcepts: [
        'TIME_WAIT prevents delayed duplicate packets from corrupting a new connection sharing the same 4-tuple',
        'Enable HTTP/DB connection pooling and upstream keepalive to reuse sockets instead of churning them',
        'Only the side that initiates active close enters TIME_WAIT',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Calculate ephemeral exhaustion: write a pure command script checking `somaxconn` (`sysctl -w net.core.somaxconn=4096`), `ss -s` summary, `ss -tn state syn-recv`, and `ip_local_reserved_ports="5432,6379"` so Postgres/Redis ports are never stolen.',
      starterCode: `ss -a\n`,
      solutionCode: `ss -s\nss -tn state syn-recv\nsysctl -w net.core.somaxconn=4096\nsysctl -w net.ipv4.ip_local_reserved_ports="5432,6379"\n`,
      validatorJs: `
const code = configText.replace(/#.*$/gm, '');
const somax = code.match(/somaxconn\\s*=\\s*(\\d+)/);
const results = [
  { name: 'Socket summary ss -s', passed: /\\bss\\s+-s\\b/.test(code), detail: 'Run ss -s.' },
  { name: 'Inspects SYN-RECV backlog', passed: /ss\\s+-tn\\s+state\\s+syn-recv/i.test(code), detail: 'Check ss -tn state syn-recv.' },
  { name: 'somaxconn >= 4096', passed: Boolean(somax && Number(somax[1]) >= 4096), detail: 'Set net.core.somaxconn=4096.' },
  { name: 'Reserves 5432 & 6379', passed: /ip_local_reserved_ports\\s*=\\s*"?.*5432.*6379/.test(code), detail: 'Reserve 5432,6379 from ephemeral pool.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r1-nginx-proxy',
    realmId: 'realm-1-network',
    branch: 2,
    tier: 2,
    x: 800,
    y: 330,
    requires: ['r1-git-dag'],
    gameIcon: 'cable-stayed-bridge',
    title: 'Reverse Proxy & Upstream Keepalive',
    subtitle: 'Nginx proxy_http_version 1.1, Connection "", and bounded timeouts',
    sourceTrack: 'roadmap-sh',
    discipline: 'sre-ops',
    xpReward: 150,
    lore: 'Without the proxy’s keepalive bridge, Nginx opens a fresh TCP gate for every passing arrow and slams straight into upstream socket collapse.',
    engineeringWhy:
      'Nginx defaults to HTTP/1.0 and `Connection: close` toward upstreams—silently defeating `upstream { keepalive 32; }`. Missing `proxy_read_timeout` or `X-Forwarded-Proto` causes hanging workers and broken secure cookies/OAuth callbacks.',
    skillLabourTask:
      'Inspect BeaconCRM’s reverse-proxy or ingress config and confirm `X-Forwarded-For`, `X-Forwarded-Proto`, upstream keepalive, and sane connect/read timeouts match the app’s server timeout.',
    docUrl: 'https://nginx.org/en/docs/http/ngx_http_upstream_module.html#keepalive',
    docLabel: 'Nginx Docs: Upstream Keepalive',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Stop Nginx Upstream Socket Churn',
      brief:
        'Repair this Nginx reverse proxy config: add `keepalive 32;` inside `upstream beacon_api`, set `proxy_http_version 1.1;`, clear `proxy_set_header Connection "";`, forward `X-Forwarded-For` and `X-Forwarded-Proto`, and set bounded `proxy_connect_timeout` (<=5s) and `proxy_read_timeout` (<=30s).',
      starterCode: `upstream beacon_api {
    server 10.0.1.10:3000;
}

server {
    location /api/ {
        proxy_pass http://beacon_api;
        proxy_read_timeout 600s;
    }
}
`,
      solutionCode: `upstream beacon_api {
    server 10.0.1.10:3000;
    keepalive 32;
}

server {
    location /api/ {
        proxy_pass http://beacon_api;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 3s;
        proxy_read_timeout 20s;
    }
}
`,
      hint: 'Upstream keepalive requires ALL three: `keepalive 32;` in `upstream`, `proxy_http_version 1.1;`, and `proxy_set_header Connection "";`.',
      validatorJs: `
const s = configText.replace(/#.*$/gm, '');
const ka = s.match(/keepalive\\s+(\\d+)\\s*;/i);
const http11 = /proxy_http_version\\s+1\\.1\\s*;/i.test(s);
const clearConn = /proxy_set_header\\s+Connection\\s+""\\s*;/i.test(s);
const xff = /proxy_set_header\\s+X-Forwarded-For\\s+\\$proxy_add_x_forwarded_for\\s*;/i.test(s);
const xfp = /proxy_set_header\\s+X-Forwarded-Proto\\s+\\$scheme\\s*;/i.test(s);
const connT = s.match(/proxy_connect_timeout\\s+(\\d+)s?\\s*;/i);
const readT = s.match(/proxy_read_timeout\\s+(\\d+)s?\\s*;/i);
const results = [
  { name: 'Upstream keepalive pool >= 16', passed: Boolean(ka && Number(ka[1]) >= 16), detail: ka ? 'keepalive=' + ka[1] : 'Add keepalive 32; in upstream block.' },
  { name: 'proxy_http_version 1.1', passed: http11, detail: http11 ? 'HTTP/1.1 persistent connections enabled.' : 'Missing proxy_http_version 1.1;.' },
  { name: 'Clears Connection header', passed: clearConn, detail: clearConn ? 'Prevents default Connection: close.' : 'Add proxy_set_header Connection "";.' },
  { name: 'Forwards X-Forwarded-For & Proto', passed: xff && xfp, detail: xff && xfp ? 'Client IP and TLS scheme preserved.' : 'Forward both X-Forwarded-For and X-Forwarded-Proto.' },
  { name: 'Bounded timeouts (connect<=5s, read<=30s)', passed: Boolean(connT && Number(connT[1]) <= 5 && readT && Number(readT[1]) <= 30), detail: (connT && readT) ? 'connect=' + connT[1] + 's read=' + readT[1] + 's' : 'Set proxy_connect_timeout <=5s and proxy_read_timeout <=30s.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why should the app server’s HTTP keepalive timeout be slightly *longer* than the upstream reverse proxy’s idle keepalive timeout?',
      mustCoverConcepts: [
        'Prevents race condition where app closes an idle socket just as the proxy reuses it, causing intermittent 502 Bad Gateway',
        'Node.js default keepAliveTimeout (5s) is shorter than ALB/Nginx defaults (60s)',
        'Set headersTimeout slightly higher than keepAliveTimeout',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Configure an SSE-safe Nginx location `/events/` block: disable buffering (`proxy_buffering off;`), keep HTTP/1.1 + empty Connection header, disable `proxy_cache off;`, and set `proxy_read_timeout 3600s;` so streams do not die every 60s.',
      starterCode: `location /events/ {\n    proxy_pass http://beacon_api;\n}\n`,
      solutionCode: `location /events/ {\n    proxy_pass http://beacon_api;\n    proxy_http_version 1.1;\n    proxy_set_header Connection "";\n    proxy_buffering off;\n    proxy_cache off;\n    proxy_read_timeout 3600s;\n}\n`,
      validatorJs: `
const s = configText.replace(/#.*$/gm, '');
const rt = s.match(/proxy_read_timeout\\s+(\\d+)s?;/i);
const results = [
  { name: 'proxy_buffering off', passed: /proxy_buffering\\s+off\\s*;/i.test(s), detail: 'Disable proxy_buffering for real-time SSE chunks.' },
  { name: 'proxy_cache off', passed: /proxy_cache\\s+off\\s*;/i.test(s), detail: 'Disable caching on event streams.' },
  { name: 'HTTP/1.1 + empty Connection', passed: /proxy_http_version\\s+1\\.1\\s*;/i.test(s) && /proxy_set_header\\s+Connection\\s+""\\s*;/i.test(s), detail: 'Required for persistent streaming.' },
  { name: 'Long read timeout >= 300s', passed: Boolean(rt && Number(rt[1]) >= 300), detail: 'Set proxy_read_timeout 3600s;.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 3 ---
  {
    id: 'r1-http-semantics',
    realmId: 'realm-1-network',
    branch: 0,
    tier: 3,
    x: 200,
    y: 530,
    requires: ['r1-tcp-tls'],
    gameIcon: 'scroll-unfurled',
    title: 'HTTP/1.1–3 & Idempotent Verbs',
    subtitle: 'Safe vs idempotent methods, retry classification, and head-of-line blocking',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 180,
    lore: 'Retrying a POST charges the treasury twice; retrying a PUT restores the exact same rune. Know which verbs the gods permit to strike again.',
    engineeringWhy:
      'Every proxy, SDK, and browser behaves differently based on HTTP semantics: GET/HEAD/OPTIONS are safe & idempotent, PUT/DELETE are idempotent (never blindly retry POST without an Idempotency-Key), and 4xx errors other than 408/429 must never trigger blind retry loops.',
    skillLabourTask:
      'Audit 5 mutating endpoints in BeaconCRM: verify status codes (`201`, `204`, `409`, `422`, `429`), ensure none mutate state on `GET`, and reject retries on non-idempotent POST without an idempotency key.',
    docUrl: 'https://developer.mozilla.org/en-US/docs/Glossary/Idempotent',
    docLabel: 'MDN: HTTP Idempotency & Safe Methods',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Implement Safe HTTP Retry Classifier',
      brief:
        'Implement `classifyRetry(method, status, hasIdempotencyKey)` returning `{ shouldRetry: boolean, reason: string }`. Rules: only statuses `408`, `429`, `502`, `503`, `504` are retryable (never `400/401/403/404/409/422/500`). Safe/idempotent methods (`GET`, `HEAD`, `OPTIONS`, `PUT`, `DELETE`) retry automatically; `POST`/`PATCH` retry ONLY if `hasIdempotencyKey === true`.',
      starterCode: `function classifyRetry(method, status, hasIdempotencyKey) {
  // BUG: blindly retries every non-2xx including POST and 400!
  if (status >= 400) {
    return { shouldRetry: true, reason: 'retry all errors' };
  }
  return { shouldRetry: false, reason: 'ok' };
}
`,
      solutionCode: `function classifyRetry(method, status, hasIdempotencyKey) {
  const m = String(method || '').toUpperCase();
  const retryableStatuses = new Set([408, 429, 502, 503, 504]);
  const idempotentMethods = new Set(['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']);
  if (!retryableStatuses.has(status)) {
    return { shouldRetry: false, reason: 'non-retryable status ' + status };
  }
  if (idempotentMethods.has(m)) {
    return { shouldRetry: true, reason: 'idempotent method ' + m + ' on ' + status };
  }
  if ((m === 'POST' || m === 'PATCH') && hasIdempotencyKey === true) {
    return { shouldRetry: true, reason: m + ' protected by idempotency key' };
  }
  return { shouldRetry: false, reason: 'unsafe retry for non-idempotent ' + m };
}
`,
      hint: 'Check a `Set` of retryable statuses (`408, 429, 502, 503, 504`) first, then allow idempotent verbs (`GET, HEAD, OPTIONS, PUT, DELETE`) or `POST/PATCH` with `hasIdempotencyKey === true`.',
      validatorJs: `
const fn = exports.classifyRetry;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'classifyRetry exists', passed: false, detail: 'Export function classifyRetry.' }] };
const checks = [
  ['GET 503 retries', fn('get', 503, false)?.shouldRetry === true, 'Case-insensitive GET 503 must retry.'],
  ['PUT 502 retries', fn('PUT', 502, false)?.shouldRetry === true, 'PUT is idempotent.'],
  ['POST 503 without key blocked', fn('POST', 503, false)?.shouldRetry === false, 'Retrying POST without idempotency key duplicates writes!'],
  ['POST 503 with key retries', fn('POST', 503, true)?.shouldRetry === true, 'Protected POST may retry on 503.'],
  ['GET 404 never retries', fn('GET', 404, false)?.shouldRetry === false, '404 is permanent client error.'],
  ['GET 429 retries', fn('GET', 429, false)?.shouldRetry === true, '429 rate-limit is retryable after backoff.'],
  ['PATCH 422 never retries', fn('PATCH', 422, true)?.shouldRetry === false, 'Validation 422 must not retry.'],
  ['DELETE 500 blocked', fn('DELETE', 500, false)?.shouldRetry === false, '500 may be deterministic crash; do not blindly loop.'],
];
const results = checks.map(([name, ok, detail]) => ({ name, passed: Boolean(ok), detail: ok ? 'OK' : detail }));
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why does HTTP/2 still suffer from TCP head-of-line blocking under packet loss, and how does HTTP/3 (QUIC) fix it?',
      mustCoverConcepts: [
        'HTTP/2 multiplexes all streams over a single TCP connection, so one dropped packet stalls every stream awaiting ordered delivery',
        'HTTP/3 runs over UDP via QUIC with independent per-stream loss recovery',
        'QUIC also merges transport + TLS 1.3 handshakes and supports connection migration across Wi-Fi/cellular',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `compareHttpProtocols(lossRate)` returning `{ recommended, headOfLineLayer }` for `' + '`lossRate`' + '`: if `lossRate >= 0.01`, recommend `"HTTP/3"` with `"none"`; else return `"HTTP/2"` with `"TCP"`; and never `"HTTP/1.1"`. Also implement `isSafeMethod(method)` returning true only for `GET`, `HEAD`, `OPTIONS`, `TRACE`.',
      starterCode: `function compareHttpProtocols(lossRate) { return { recommended: 'HTTP/1.1', headOfLineLayer: 'HTTP' }; }\nfunction isSafeMethod(method) { return false; }\n`,
      solutionCode: `function compareHttpProtocols(lossRate) {\n  if (lossRate >= 0.01) return { recommended: 'HTTP/3', headOfLineLayer: 'none' };\n  return { recommended: 'HTTP/2', headOfLineLayer: 'TCP' };\n}\nfunction isSafeMethod(method) {\n  return ['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(String(method || '').toUpperCase());\n}\n`,
      validatorJs: `
const p = exports.compareHttpProtocols;
const s = exports.isSafeMethod;
if (typeof p !== 'function' || typeof s !== 'function') return { passed: false, results: [{ name: 'Functions present', passed: false, detail: 'Define compareHttpProtocols & isSafeMethod.' }] };
const results = [
  { name: 'High loss picks HTTP/3', passed: p(0.02)?.recommended === 'HTTP/3' && p(0.02)?.headOfLineLayer === 'none', detail: 'lossRate >= 0.01 -> HTTP/3, none' },
  { name: 'Low loss picks HTTP/2', passed: p(0.001)?.recommended === 'HTTP/2' && p(0.001)?.headOfLineLayer === 'TCP', detail: 'lossRate < 0.01 -> HTTP/2, TCP' },
  { name: 'Safe methods true', passed: s('get') && s('HEAD') && s('OPTIONS') && s('TRACE'), detail: 'GET/HEAD/OPTIONS/TRACE are safe.' },
  { name: 'Mutating methods false', passed: !s('PUT') && !s('DELETE') && !s('POST') && !s('PATCH'), detail: 'PUT/DELETE may be idempotent but are NOT safe.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r1-shell-traps',
    realmId: 'realm-1-network',
    branch: 1,
    tier: 3,
    x: 500,
    y: 530,
    requires: ['r1-linux-net'],
    gameIcon: 'caltrops',
    title: 'Bash Strict Mode & Cleanup Traps',
    subtitle: 'set -euo pipefail, mktemp + trap EXIT, and safe quoted expansion',
    sourceTrack: 'roadmap-sh',
    discipline: 'sre-ops',
    xpReward: 180,
    lore: 'A sloppy shell script ignores a failed dump, deletes `/` from an empty variable, and leaves temp secrets rotting on disk. Strict mode and EXIT traps turn Bash into forged steel.',
    engineeringWhy:
      'CI pipelines and backup cron jobs silently report green when a piped command fails mid-stream unless `pipefail` is set. Unquoted variables split on spaces and blow up on empty strings; `trap cleanup EXIT` guarantees temp files with credentials never leak.',
    skillLabourTask:
      'Audit one shell script in BeaconCRM or your work repo’s CI/CD folder: add `set -euo pipefail`, quote variable expansions, and verify temp files clean up even on simulated failure.',
    docUrl: 'https://www.gnu.org/software/bash/manual/html_node/The-Set-Builtin.html',
    docLabel: 'GNU Bash Manual: set & trap Builtins',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Forge a Leak-Proof Backup Script',
      brief:
        'Harden this PostgreSQL backup script: enable `set -euo pipefail`, create a temp file with `mktemp`, register `trap ... EXIT` to remove `"$TMP_FILE"`, quote `"$BACKUP_DIR"` and `"$DB_URL"` (no unquoted `$DB_URL`), and avoid `eval`.',
      starterCode: `#!/usr/bin/env bash
TMP_FILE=/tmp/dump.sql
pg_dump $DB_URL | gzip > $BACKUP_DIR/dump.sql.gz
`,
      solutionCode: `#!/usr/bin/env bash
set -euo pipefail
TMP_FILE="$(mktemp)"
cleanup() { rm -f "$TMP_FILE"; }
trap cleanup EXIT
pg_dump "$DB_URL" | gzip > "$TMP_FILE"
mv "$TMP_FILE" "$BACKUP_DIR/dump.sql.gz"
`,
      hint: 'Start with `set -euo pipefail`, allocate `TMP_FILE="$(mktemp)"`, add `trap cleanup EXIT`, write through `"$TMP_FILE"` then `mv` atomically, and wrap every variable expansion in double quotes.',
      validatorJs: `
const raw = configText.replace(/^#.*$/gm, '');
const hasStrict = /set\\s+-[a-z]*e[a-z]*u[a-z]*o\\s+pipefail|set\\s+-euo\\s+pipefail/m.test(configText);
const hasMktemp = /mktemp/.test(raw);
const hasTrap = /trap\\s+.+\\bEXIT\\b/.test(raw);
const unquotedDb = /(?<!")\\$DB_URL\\b(?!")/.test(raw);
const unquotedDir = /(?<!")\\$BACKUP_DIR\\b/.test(raw);
const hasEval = /\\beval\\s+/.test(raw);
const results = [
  { name: 'Bash strict mode (set -euo pipefail)', passed: hasStrict, detail: hasStrict ? 'Fails fast on errors, unset vars & pipe failures.' : 'Add set -euo pipefail.' },
  { name: 'Uses mktemp instead of fixed /tmp path', passed: hasMktemp, detail: hasMktemp ? 'Prevents symlink/collision races.' : 'Use TMP_FILE="$(mktemp)".' },
  { name: 'Registers EXIT cleanup trap', passed: hasTrap, detail: hasTrap ? 'Cleans temp dump on both success and failure.' : 'Add trap cleanup EXIT.' },
  { name: 'Quotes "$DB_URL" and "$BACKUP_DIR"', passed: !unquotedDb && !unquotedDir, detail: (unquotedDb || unquotedDir) ? 'Quote all variable expansions.' : 'All vars safely quoted.' },
  { name: 'No dangerous eval', passed: !hasEval, detail: hasEval ? 'Remove eval.' : 'No eval injection vector.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why does `pg_dump "$DB_URL" | gzip > out.gz` silently exit 0 when `pg_dump` crashes unless `pipefail` is enabled?',
      mustCoverConcepts: [
        'Without pipefail, a pipeline returns only the exit code of the rightmost command (`gzip`), which succeeds on empty stdin',
        '`-e` alone misses mid-pipeline failures',
        '`-u` catches typos in variable names before `rm -rf "$TYPO/"` runs',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Write a strict bash retry-loop helper that uses `set -euo pipefail`, `IFS=$' + "'\\n\\t'" + '`, checks `[[ -n "${API_TOKEN:-}" ]]`, handles cleanup via `trap` on `EXIT INT TERM`, and uses `mktemp -d`.',
      starterCode: `#!/usr/bin/env bash\necho $API_TOKEN\n`,
      solutionCode: `#!/usr/bin/env bash\nset -euo pipefail\nIFS=$'\\n\\t'\n: "\${API_TOKEN:?API_TOKEN required}"\n[[ -n "\${API_TOKEN:-}" ]]\nWORKDIR="$(mktemp -d)"\ntrap 'rm -rf "$WORKDIR"' EXIT INT TERM\n`,
      validatorJs: `
const s = configText;
const results = [
  { name: 'set -euo pipefail', passed: /set\\s+-euo\\s+pipefail/.test(s), detail: 'Missing set -euo pipefail.' },
  { name: 'Safe IFS set', passed: /IFS=\\$'\\\\n\\\\t'/.test(s), detail: "Set IFS=$'\\\\n\\\\t'." },
  { name: 'Guards API_TOKEN non-empty', passed: /API_TOKEN:[-?]/.test(s), detail: 'Use \${API_TOKEN:?...} or [[ -n "\${API_TOKEN:-}" ]].' },
  { name: 'Uses mktemp -d', passed: /mktemp\\s+-d/.test(s), detail: 'Use mktemp -d.' },
  { name: 'Traps EXIT INT TERM', passed: /trap\\s+.*EXIT\\s+INT\\s+TERM/.test(s), detail: 'Trap EXIT INT TERM.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r1-cors-headers',
    realmId: 'realm-1-network',
    branch: 2,
    tier: 3,
    x: 800,
    y: 530,
    requires: ['r1-nginx-proxy', 'r1-tcp-tls'],
    gameIcon: 'magic-shield',
    title: 'CORS Preflight, HSTS & CSP Wards',
    subtitle: 'Killing Access-Control-Allow-Origin: * with credentials and locking CSP',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 180,
    lore: 'Opening CORS with `*` and credentials invites every cursed domain in the Nine Realms to loot your players’ cookies. Strict origins and HSTS seal the citadel wall.',
    engineeringWhy:
      'CORS is enforced by browsers, never servers; echoing arbitrary `Origin` headers or pairing `*` with `Allow-Credentials: true` enables cross-site credential theft. HSTS, `X-Content-Type-Options: nosniff`, and CSP stop downgrade and XSS escalation.',
    skillLabourTask:
      'Inspect BeaconCRM API response headers with `curl -i -X OPTIONS` using an untrusted `Origin: https://evil.example` and verify it never echoes the origin or returns wildcard credentials.',
    docUrl: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS',
    docLabel: 'MDN: CORS & Security Headers',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Seal the Browser Security Header Policy',
      brief:
        'Fix this Nginx security header block: remove wildcard `Access-Control-Allow-Origin *`, allow only `https://app.beaconcrm.dev`, add `Vary Origin` (so CDNs do not poison responses across origins), keep `Access-Control-Allow-Credentials true`, and add `Strict-Transport-Security` (`max-age>=31536000`), `X-Content-Type-Options nosniff`, `X-Frame-Options DENY`, and `Content-Security-Policy` with `default-src \'self\'`.',
      starterCode: `add_header Access-Control-Allow-Origin "*";
add_header Access-Control-Allow-Credentials "true";
`,
      solutionCode: `add_header Access-Control-Allow-Origin "https://app.beaconcrm.dev" always;
add_header Access-Control-Allow-Credentials "true" always;
add_header Vary "Origin" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Content-Security-Policy "default-src 'self'; frame-ancestors 'none'" always;
`,
      hint: 'Never mix `*` with credentials. Echo an explicit allowlisted origin, include `Vary "Origin"`, `Strict-Transport-Security "max-age=31536000; includeSubDomains"`, `nosniff`, `DENY`, and CSP `default-src \'self\'`.',
      validatorJs: `
const s = configText.replace(/#.*$/gm, '');
const wildcard = /Access-Control-Allow-Origin\\s+"?\\*"?/i.test(s);
const exactOrigin = /Access-Control-Allow-Origin\\s+"https:\\/\\/app\\.beaconcrm\\.dev"/i.test(s);
const varyOrigin = /Vary\\s+"Origin"/i.test(s);
const hsts = /Strict-Transport-Security\\s+"max-age=(?:31536000|[4-9]\\d{7,}|\\d{9,})/i.test(s);
const nosniff = /X-Content-Type-Options\\s+"nosniff"/i.test(s);
const frameDeny = /X-Frame-Options\\s+"DENY"/i.test(s);
const csp = /Content-Security-Policy\\s+"[^"]*default-src\\s+'self'/i.test(s) && !/unsafe-eval/i.test(s);
const results = [
  { name: 'No wildcard CORS origin', passed: !wildcard && exactOrigin, detail: wildcard ? 'Remove * wildcard origin!' : exactOrigin ? 'Strict allowlist origin set.' : 'Set https://app.beaconcrm.dev.' },
  { name: 'Vary: Origin prevents cache poison', passed: varyOrigin, detail: varyOrigin ? 'Shared caches partition by Origin.' : 'Add add_header Vary "Origin" always;.' },
  { name: 'HSTS max-age >= 1 year', passed: hsts, detail: hsts ? 'HTTPS downgrade blocked.' : 'Add Strict-Transport-Security max-age=31536000.' },
  { name: 'nosniff + X-Frame-Options DENY', passed: nosniff && frameDeny, detail: nosniff && frameDeny ? 'MIME sniff & clickjacking blocked.' : 'Add nosniff and DENY.' },
  { name: 'CSP default-src \\'self\\' (no unsafe-eval)', passed: csp, detail: csp ? 'Strict baseline CSP active.' : 'Add CSP with default-src \\'self\\' and no unsafe-eval.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why does returning `Access-Control-Allow-Origin: https://app.example` without `Vary: Origin` cause subtle cross-origin bugs behind a CDN?',
      mustCoverConcepts: [
        'CDN caches the first origin response and serves it verbatim to a second allowed origin, causing intermittent browser CORS failures',
        '`Vary: Origin` keys the cache entry by request Origin',
        'CORS does NOT protect against non-browser clients like `curl` or attackers replaying tokens',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Configure an explicit `OPTIONS` preflight handler in Nginx: return `204` with `Access-Control-Allow-Methods "GET, POST, PATCH, DELETE, OPTIONS"`, `Access-Control-Allow-Headers "Authorization, Content-Type, Idempotency-Key"`, `Access-Control-Max-Age "600"`, and `Access-Control-Allow-Origin "https://app.beaconcrm.dev"`.',
      starterCode: `if ($request_method = OPTIONS) {\n    return 200;\n}\n`,
      solutionCode: `if ($request_method = OPTIONS) {\n    add_header Access-Control-Allow-Origin "https://app.beaconcrm.dev" always;\n    add_header Access-Control-Allow-Methods "GET, POST, PATCH, DELETE, OPTIONS" always;\n    add_header Access-Control-Allow-Headers "Authorization, Content-Type, Idempotency-Key" always;\n    add_header Access-Control-Max-Age "600" always;\n    return 204;\n}\n`,
      validatorJs: `
const s = configText.replace(/#.*$/gm, '');
const results = [
  { name: 'Returns 204 No Content', passed: /return\\s+204\\s*;/.test(s), detail: 'Preflight should return 204.' },
  { name: 'Allow-Origin explicit (no *)', passed: /Access-Control-Allow-Origin\\s+"https:\\/\\/app\\.beaconcrm\\.dev"/i.test(s) && !/Allow-Origin\\s+"?\\*"?/i.test(s), detail: 'Explicit origin required.' },
  { name: 'Allows Idempotency-Key header', passed: /Allow-Headers[^;]*Idempotency-Key/i.test(s) && /Allow-Headers[^;]*Authorization/i.test(s), detail: 'Allow Authorization, Content-Type, Idempotency-Key.' },
  { name: 'Caches preflight with Max-Age', passed: /Access-Control-Max-Age\\s+"?\\d+"?/i.test(s), detail: 'Add Access-Control-Max-Age "600".' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 4 ---
  {
    id: 'r1-cdn-caching',
    realmId: 'realm-1-network',
    branch: 0,
    tier: 4,
    x: 200,
    y: 730,
    requires: ['r1-http-semantics'],
    gameIcon: 'hourglass',
    title: 'HTTP Caching, ETag & SWR',
    subtitle: 'Cache-Control, private vs public, Vary keys, and 304 conditional validation',
    sourceTrack: 'roadmap-sh',
    discipline: 'manual-spine',
    xpReward: 210,
    lore: 'Mark a tenant’s private ledger `public` and the CDN will hand one king’s treasure map to every passerby. Precision headers decide what endures and what vanishes.',
    engineeringWhy:
      'Misconfigured `Cache-Control` causes catastrophic cross-tenant CDN leaks or crushes origin DBs by refusing `304 Not Modified` revalidation. Mastering `private`, `no-store`, `immutable`, `ETag`/`If-None-Match`, and `stale-while-revalidate` cuts tail latency 10×.',
    skillLabourTask:
      'Review Cache-Control headers on BeaconCRM static bundles vs authenticated `/api/deals` responses: bundles must be `public, max-age=31536000, immutable`, tenant JSON must be `private, no-store` or `private, max-age=0, must-revalidate` with ETag.',
    docUrl: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching',
    docLabel: 'MDN: HTTP Caching Guide',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Build a Tenant-Safe Cache Policy Engine',
      brief:
        'Implement `evaluateCacheResponse(req, resource)` where `req = { method, ifNoneMatch }` and `resource = { isAuthenticated, containsSecrets, isContentHashed, etag }`. Return `{ status, cacheControl, vary }`: secrets -> `200`, `no-store`; authenticated non-secret -> `private, max-age=0, must-revalidate` (or `304` if `ifNoneMatch === etag`) with `vary: "Authorization, Accept-Encoding"`; content-hashed public asset -> `public, max-age=31536000, immutable` (`304` if ETag matches); ordinary public -> `public, max-age=60, stale-while-revalidate=300` (`304` if ETag matches).',
      starterCode: `function evaluateCacheResponse(req, resource) {
  // BUG: marks authenticated tenant data public and ignores If-None-Match!
  return {
    status: 200,
    cacheControl: 'public, max-age=3600',
    vary: 'Accept-Encoding',
  };
}
`,
      solutionCode: `function evaluateCacheResponse(req, resource) {
  if (resource.containsSecrets) {
    return { status: 200, cacheControl: 'no-store', vary: 'Authorization, Accept-Encoding' };
  }
  const etagHit = req.ifNoneMatch && resource.etag && req.ifNoneMatch === resource.etag;
  if (resource.isAuthenticated) {
    return {
      status: etagHit ? 304 : 200,
      cacheControl: 'private, max-age=0, must-revalidate',
      vary: 'Authorization, Accept-Encoding',
    };
  }
  if (resource.isContentHashed) {
    return {
      status: etagHit ? 304 : 200,
      cacheControl: 'public, max-age=31536000, immutable',
      vary: 'Accept-Encoding',
    };
  }
  return {
    status: etagHit ? 304 : 200,
    cacheControl: 'public, max-age=60, stale-while-revalidate=300',
    vary: 'Accept-Encoding',
  };
}
`,
      hint: 'Check `containsSecrets` first (`no-store`), then `isAuthenticated` (`private, max-age=0, must-revalidate` + `Authorization` in Vary), then `isContentHashed` (`immutable`), returning `304` when `req.ifNoneMatch === resource.etag`.',
      validatorJs: `
const fn = exports.evaluateCacheResponse;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Export evaluateCacheResponse.' }] };
const secret = fn({ method: 'GET', ifNoneMatch: '"v1"' }, { isAuthenticated: true, containsSecrets: true, isContentHashed: false, etag: '"v1"' });
const authMiss = fn({ method: 'GET' }, { isAuthenticated: true, containsSecrets: false, isContentHashed: false, etag: '"a"' });
const authHit = fn({ method: 'GET', ifNoneMatch: '"a"' }, { isAuthenticated: true, containsSecrets: false, isContentHashed: false, etag: '"a"' });
const asset = fn({ method: 'GET' }, { isAuthenticated: false, containsSecrets: false, isContentHashed: true, etag: '"h1"' });
const pub = fn({ method: 'GET' }, { isAuthenticated: false, containsSecrets: false, isContentHashed: false, etag: '"p1"' });
const results = [
  { name: 'Secrets use no-store & never 304', passed: secret?.status === 200 && /no-store/.test(secret?.cacheControl || ''), detail: 'Secrets must never be stored.' },
  { name: 'Authenticated responses are private + Vary Authorization', passed: /private/.test(authMiss?.cacheControl || '') && /Authorization/.test(authMiss?.vary || ''), detail: 'Must never cache tenant data publicly.' },
  { name: 'ETag match returns 304 Not Modified', passed: authHit?.status === 304, detail: 'Conditional request should save bandwidth with 304.' },
  { name: 'Content-hashed bundle is immutable 1y', passed: /immutable/.test(asset?.cacheControl || '') && /31536000/.test(asset?.cacheControl || ''), detail: 'Hashed assets need max-age=31536000, immutable.' },
  { name: 'Public dynamic uses stale-while-revalidate', passed: /public/.test(pub?.cacheControl || '') && /stale-while-revalidate/.test(pub?.cacheControl || ''), detail: 'Add stale-while-revalidate for smooth edge refreshes.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'What is the difference between `no-cache` and `no-store`, and why is `no-cache` misleadingly named?',
      mustCoverConcepts: [
        '`no-store` forbids caching anywhere (disk or memory), used for secrets/tokens',
        '`no-cache` DOES store the response locally, but forces conditional revalidation (ETag / 304) before reuse',
        '`private` permits browser caching while blocking shared CDN proxies',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Implement `parseCacheControl(header)` returning an object of directives (boolean flags `true`, numeric directives parsed as `Number`) and `canSharedCacheStore(header, hasSetCookie)` returning `false` if `hasSetCookie`, `private`, `no-store`, or `max-age=0`.',
      starterCode: `function parseCacheControl(header) { return {}; }\nfunction canSharedCacheStore(header, hasSetCookie) { return true; }\n`,
      solutionCode: `function parseCacheControl(header) {\n  const out = {};\n  for (const part of String(header || '').split(',')) {\n    const t = part.trim();\n    if (!t) continue;\n    const eq = t.indexOf('=');\n    if (eq === -1) out[t.toLowerCase()] = true;\n    else out[t.slice(0, eq).trim().toLowerCase()] = Number(t.slice(eq + 1).trim());\n  }\n  return out;\n}\nfunction canSharedCacheStore(header, hasSetCookie) {\n  if (hasSetCookie) return false;\n  const d = parseCacheControl(header);\n  if (d.private || d['no-store']) return false;\n  const ttl = d['s-maxage'] !== undefined ? d['s-maxage'] : d['max-age'];\n  return typeof ttl === 'number' && ttl > 0;\n}\n`,
      validatorJs: `
const p = exports.parseCacheControl;
const c = exports.canSharedCacheStore;
if (typeof p !== 'function' || typeof c !== 'function') return { passed: false, results: [{ name: 'Exports exist', passed: false, detail: 'Need parseCacheControl and canSharedCacheStore.' }] };
const parsed = p('public, max-age=60, s-maxage=300, immutable');
const results = [
  { name: 'Parses flags and numeric directives', passed: parsed.public === true && parsed.immutable === true && parsed['max-age'] === 60 && parsed['s-maxage'] === 300, detail: JSON.stringify(parsed) },
  { name: 'Blocks Set-Cookie response', passed: c('public, max-age=300', true) === false, detail: 'Set-Cookie responses must not be cached publicly.' },
  { name: 'Blocks private & no-store', passed: c('private, max-age=300', false) === false && c('no-store, max-age=300', false) === false, detail: 'Respect private and no-store.' },
  { name: 'Allows s-maxage > 0', passed: c('public, max-age=0, s-maxage=120', false) === true, detail: 's-maxage overrides max-age for shared caches.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r1-lb-hashing',
    realmId: 'realm-1-network',
    branch: 1,
    tier: 4,
    x: 500,
    y: 730,
    requires: ['r1-shell-traps', 'r1-http-semantics'],
    gameIcon: 'scales',
    title: 'Load Balancing & Consistent Hashing',
    subtitle: 'Virtual-node hash rings that minimize cache/session churn on scale events',
    sourceTrack: 'roadmap-sh',
    discipline: 'manual-spine',
    xpReward: 210,
    lore: 'Modulo hashing throws every soul onto the wrong ship whenever a single node falls. The Consistent Hash Ring shifts only the narrowest arc of keys.',
    engineeringWhy:
      'Naive `hash(key) % N` remaps ~75–90% of keys when adding or losing 1 cache/shard node, triggering total cache stampedes. Consistent hashing with virtual nodes (vnodes) remaps only ~`1/N` of keys and smooths hotspot skew.',
    skillLabourTask:
      'Measure key movement in a quick script comparing `hash % 3 -> hash % 4` vs a 150-vnode consistent hash ring for 10,000 BeaconCRM tenant IDs, and paste the stats into your notes.',
    docUrl: 'https://ably.com/blog/implementing-efficient-consistent-hashing',
    docLabel: 'Ably: Consistent Hashing & Virtual Nodes',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Implement a Virtual-Node Hash Ring',
      brief:
        'Implement `createConsistentHashRing(nodes, vnodes = 50)` returning `{ getNode(key) }`. Hash `${node}#${i}` for `i = 0..vnodes-1` into an unsigned 32-bit integer sorted ring, and binary-search clockwise for the first vnode `>= hash(key)` (wrapping to index 0). Adding a 4th node must move less than 45% of 1,000 keys!',
      starterCode: `function hash32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createConsistentHashRing(nodes, vnodes = 50) {
  // BUG: naive modulo remaps ~75% of keys on resize!
  return {
    getNode(key) {
      return nodes[hash32(key) % nodes.length];
    },
  };
}
`,
      solutionCode: `function hash32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createConsistentHashRing(nodes, vnodes = 50) {
  const ring = [];
  for (const node of nodes) {
    for (let i = 0; i < vnodes; i++) {
      ring.push({ pos: hash32(node + '#' + i), node });
    }
  }
  ring.sort((a, b) => a.pos - b.pos);
  return {
    getNode(key) {
      if (ring.length === 0) return null;
      const target = hash32(String(key));
      let lo = 0;
      let hi = ring.length - 1;
      let ans = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        if (ring[mid].pos >= target) {
          ans = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      return ring[ans].node;
    },
  };
}
`,
      hint: 'Populate `{ pos: hash32(node + "#" + i), node }` for every vnode, sort ascending by `pos`, then binary-search for the first `pos >= target`, wrapping around to `ring[0].node`.',
      validatorJs: `
const make = exports.createConsistentHashRing;
if (typeof make !== 'function') return { passed: false, results: [{ name: 'Factory exists', passed: false, detail: 'Define createConsistentHashRing.' }] };
const r3 = make(['node-a', 'node-b', 'node-c'], 100);
const r4 = make(['node-a', 'node-b', 'node-c', 'node-d'], 100);
let moved = 0;
const counts = { 'node-a': 0, 'node-b': 0, 'node-c': 0 };
for (let i = 0; i < 1000; i++) {
  const k = 'tenant-' + i;
  const n3 = r3.getNode(k);
  counts[n3] = (counts[n3] || 0) + 1;
  if (n3 !== r4.getNode(k)) moved++;
}
const balanced = Object.values(counts).every((c) => c >= 200 && c <= 480);
const deterministic = r3.getNode('beacon-42') === make(['node-c', 'node-a', 'node-b'], 100).getNode('beacon-42');
const results = [
  { name: 'Deterministic independent of node order', passed: deterministic, detail: deterministic ? 'Same ring positions regardless of input order.' : 'Sort ring by vnode hash.' },
  { name: 'Balanced vnode distribution (200..480 each)', passed: balanced, detail: 'Distribution: ' + JSON.stringify(counts) },
  { name: 'Minimal churn adding 4th node (<45% moved)', passed: moved < 450, detail: 'Moved ' + moved + '/1000 keys (modulo moves ~750).' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why do virtual nodes matter on a consistent hash ring with only 3–5 physical shards?',
      mustCoverConcepts: [
        'Few physical points on the hash ring create wildly uneven arc lengths and hot shards',
        'Virtual nodes split each server into 100–200 points for balanced variance',
        'Weights can be tuned simply by assigning more vnodes to larger instances',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Implement `leastConnectionsPick(backends)` choosing the healthy backend (`healthy === true`) with the lowest `active / weight` ratio (breaking ties by lowest `id` string). Return `null` if no backend is healthy.',
      starterCode: `function leastConnectionsPick(backends) { return backends[0] || null; }\n`,
      solutionCode: `function leastConnectionsPick(backends) {\n  const healthy = backends.filter((b) => b.healthy && b.weight > 0);\n  if (healthy.length === 0) return null;\n  healthy.sort((a, b) => (a.active / a.weight) - (b.active / b.weight) || String(a.id).localeCompare(String(b.id)));\n  return healthy[0];\n}\n`,
      validatorJs: `
const fn = exports.leastConnectionsPick;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define leastConnectionsPick.' }] };
const picked = fn([
  { id: 'b', healthy: false, active: 0, weight: 10 },
  { id: 'c', healthy: true, active: 10, weight: 1 },
  { id: 'a', healthy: true, active: 12, weight: 2 },
]);
const none = fn([{ id: 'x', healthy: false, active: 0, weight: 1 }]);
const results = [
  { name: 'Skips unhealthy & picks lowest weighted load', passed: picked?.id === 'a', detail: 'Got ' + picked?.id },
  { name: 'Returns null when all unhealthy', passed: none === null, detail: 'Got ' + none },
  { name: 'Deterministic tie-breaker by id', passed: fn([{ id: 'z', healthy: true, active: 2, weight: 1 }, { id: 'm', healthy: true, active: 2, weight: 1 }])?.id === 'm', detail: 'Tie must pick m.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r1-edge-ratelimit',
    realmId: 'realm-1-network',
    branch: 2,
    tier: 4,
    x: 800,
    y: 730,
    requires: ['r1-cors-headers'],
    gameIcon: 'brick-wall',
    title: 'Edge Rate Limiting & Slowloris Defense',
    subtitle: 'Nginx limit_req_zone, body size caps, and tight client header timeouts',
    sourceTrack: 'sre',
    discipline: 'sre-ops',
    xpReward: 210,
    lore: 'A single siege engine dripping one byte every ten seconds exhausts every worker thread. Raise the rampart caps: tiny body limits, short header timers, and 429 walls.',
    engineeringWhy:
      'Before an app server ever runs auth or JSON parsing, the edge proxy must drop Slowloris drips (`client_header_timeout`, `client_body_timeout`), payload bombs (`client_max_body_size`), and credential-stuffing floods (`limit_req_zone` returning 429).',
    skillLabourTask:
      'Verify BeaconCRM’s upload and auth endpoints reject oversized bodies (>2MB on JSON routes) with `413 Payload Too Large` and throttle login bursts with `429 Too Many Requests`.',
    docUrl: 'https://nginx.org/en/docs/http/ngx_http_limit_req_module.html',
    docLabel: 'Nginx Docs: limit_req_zone Module',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Fortify the Edge Against Floods & Slowloris',
      brief:
        'Harden this Nginx config: declare `limit_req_zone $binary_remote_addr zone=api_limit:10m rate=10r/s;`, apply `limit_req zone=api_limit burst=20 nodelay;`, set `limit_req_status 429;`, cap `client_max_body_size 2m;`, and tighten `client_header_timeout 10s;` and `client_body_timeout 10s;`.',
      starterCode: `http {
    client_max_body_size 100m;
    server {
        location /api/ {
            proxy_pass http://beacon_api;
        }
    }
}
`,
      solutionCode: `http {
    limit_req_zone $binary_remote_addr zone=api_limit:10m rate=10r/s;
    client_max_body_size 2m;
    client_header_timeout 10s;
    client_body_timeout 10s;
    server {
        location /api/ {
            limit_req zone=api_limit burst=20 nodelay;
            limit_req_status 429;
            proxy_pass http://beacon_api;
        }
    }
}
`,
      hint: 'Use `$binary_remote_addr` (compact IP storage), `limit_req_status 429;`, `client_max_body_size 2m;` (<= 5m), and `10s` client header/body timeouts.',
      validatorJs: `
const s = configText.replace(/#.*$/gm, '');
const hasZone = /limit_req_zone\\s+\\$binary_remote_addr\\s+zone=\\w+:\\d+m\\s+rate=\\d+r\\/[sm]\\s*;/i.test(s);
const hasApply = /limit_req\\s+zone=\\w+\\s+burst=\\d+\\s+nodelay\\s*;/i.test(s);
const status429 = /limit_req_status\\s+429\\s*;/i.test(s);
const body = s.match(/client_max_body_size\\s+(\\d+)([km])\\s*;/i);
const bodyMb = body ? (body[2].toLowerCase() === 'k' ? Number(body[1]) / 1024 : Number(body[1])) : 999;
const hdrT = s.match(/client_header_timeout\\s+(\\d+)s?\\s*;/i);
const bdyT = s.match(/client_body_timeout\\s+(\\d+)s?\\s*;/i);
const results = [
  { name: 'Declares binary_remote_addr limit_req_zone', passed: hasZone, detail: hasZone ? 'Compact IP rate bucket configured.' : 'Add limit_req_zone $binary_remote_addr zone=api_limit:10m rate=10r/s;.' },
  { name: 'Applies limit_req with burst + nodelay', passed: hasApply, detail: hasApply ? 'Smooth bursts rejected without queuing lag.' : 'Add limit_req zone=api_limit burst=20 nodelay;.' },
  { name: 'Returns HTTP 429 (not default 503)', passed: status429, detail: status429 ? 'Clients distinguish rate-limits from outages.' : 'Set limit_req_status 429;.' },
  { name: 'Body cap <= 5MB stops payload bombs', passed: bodyMb <= 5, detail: body ? 'Max body=' + body[1] + body[2] : 'Set client_max_body_size 2m;.' },
  { name: 'Slowloris timeouts <= 15s', passed: Boolean(hdrT && Number(hdrT[1]) <= 15 && bdyT && Number(bdyT[1]) <= 15), detail: 'Set client_header_timeout 10s and client_body_timeout 10s.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why should Nginx return `429` instead of its default `503` for `limit_req`, and why use `$binary_remote_addr` instead of `$remote_addr`?',
      mustCoverConcepts: [
        '503 pollutes availability SLO error budgets and tricks load balancers into marking healthy origins down; 429 signals client backoff',
        '`$binary_remote_addr` stores IPv4 in 4 bytes (vs up to 15 ASCII bytes), fitting ~3× more IPs in the shared memory zone',
        'Behind a trusted CDN, you must extract real client IP with `real_ip` directives carefully to prevent spoofing',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Configure per-IP concurrent connection capping in Nginx: `limit_conn_zone $binary_remote_addr zone=conn_limit:10m;`, apply `limit_conn conn_limit 20;`, `limit_conn_status 429;`, `server_tokens off;`, and `reset_timedout_connection on;`.',
      starterCode: `http {\n    server {\n        location / {\n            proxy_pass http://beacon_api;\n        }\n    }\n}\n`,
      solutionCode: `http {\n    server_tokens off;\n    reset_timedout_connection on;\n    limit_conn_zone $binary_remote_addr zone=conn_limit:10m;\n    server {\n        location / {\n            limit_conn conn_limit 20;\n            limit_conn_status 429;\n            proxy_pass http://beacon_api;\n        }\n    }\n}\n`,
      validatorJs: `
const s = configText.replace(/#.*$/gm, '');
const results = [
  { name: 'limit_conn_zone configured', passed: /limit_conn_zone\\s+\\$binary_remote_addr\\s+zone=\\w+:\\d+m\\s*;/i.test(s), detail: 'Define limit_conn_zone.' },
  { name: 'limit_conn <= 50', passed: (() => { const m = s.match(/limit_conn\\s+\\w+\\s+(\\d+)\\s*;/i); return Boolean(m && Number(m[1]) <= 50); })(), detail: 'Apply limit_conn conn_limit 20;.' },
  { name: 'limit_conn_status 429', passed: /limit_conn_status\\s+429\\s*;/i.test(s), detail: 'Set limit_conn_status 429;.' },
  { name: 'server_tokens off + reset_timedout_connection on', passed: /server_tokens\\s+off\\s*;/i.test(s) && /reset_timedout_connection\\s+on\\s*;/i.test(s), detail: 'Hide version banner and free timed-out sockets.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 5 Convergence & Keystone ---
  {
    id: 'r1-packet-trace',
    realmId: 'realm-1-network',
    branch: 0,
    tier: 5,
    x: 340,
    y: 930,
    requires: ['r1-cdn-caching', 'r1-lb-hashing'],
    gameIcon: 'radar-sweep',
    title: 'End-to-End Wire Trace',
    subtitle: 'Browser → DNS → TCP → TLS 1.3 → Edge → App latency bottleneck finder',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 320,
    lore: 'When a page drags for two eternities, amateurs guess at React re-renders. Masters slice the timeline hop by hop and pin the exact millisecond where blood stops flowing.',
    engineeringWhy:
      'Debugging "the API is slow" requires attributing every millisecond across DNS, TCP connect, TLS handshake, TTFB (upstream processing), and body transfer — matching `curl -w` timings and browser DevTools Waterfall.',
    skillLabourTask:
      'Run `curl -w` timing format against a real BeaconCRM endpoint (cold vs warm keepalive connection), break down DNS/TCP/TLS/TTFB/Total ms, and identify the single largest hop.',
    docUrl: 'https://developer.mozilla.org/en-US/docs/Web/API/Resource_Timing_API/Using_the_Resource_Timing_API',
    docLabel: 'MDN: Resource Timing Waterfall Model',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Pinpoint the Slowest Hop in the Wire Trace',
      brief:
        'Implement `diagnoseWireTrace(t)` given cumulative `curl -w` timestamps `{ dnsMs, connectMs, tlsMs, startTransferMs, totalMs }`. Compute stage deltas: `dns = dnsMs`, `tcp = connectMs - dnsMs`, `tls = tlsMs - connectMs`, `ttfb = startTransferMs - tlsMs`, `download = totalMs - startTransferMs`. Return `{ deltas, bottleneck, recommendation }` where `bottleneck` is the stage with the largest delta (`"dns"|"tcp"|"tls"|"ttfb"|"download"`).',
      starterCode: `function diagnoseWireTrace(t) {
  // BUG: compares cumulative timestamps instead of deltas!
  return { deltas: t, bottleneck: 'download', recommendation: 'minify JS' };
}
`,
      solutionCode: `function diagnoseWireTrace(t) {
  const deltas = {
    dns: t.dnsMs,
    tcp: t.connectMs - t.dnsMs,
    tls: t.tlsMs - t.connectMs,
    ttfb: t.startTransferMs - t.tlsMs,
    download: t.totalMs - t.startTransferMs,
  };
  const advice = {
    dns: 'Raise TTL / cache DNS / remove redundant CNAME hops',
    tcp: 'Move edge PoP closer / enable HTTP keepalive reuse',
    tls: 'Enable TLS 1.3 session resumption / OCSP stapling',
    ttfb: 'Profile origin DB query (EXPLAIN) or upstream lock wait',
    download: 'Enable Brotli/gzip compression or paginate payload',
  };
  const bottleneck = Object.keys(deltas).reduce((best, k) => (deltas[k] > deltas[best] ? k : best), 'dns');
  return { deltas, bottleneck, recommendation: advice[bottleneck] };
}
`,
      hint: 'Remember `curl -w` timestamps are cumulative from `t=0`! Subtract the prior phase from each timestamp before picking the maximum delta.',
      validatorJs: `
const fn = exports.diagnoseWireTrace;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define diagnoseWireTrace.' }] };
const dbSlow = fn({ dnsMs: 12, connectMs: 30, tlsMs: 55, startTransferMs: 495, totalMs: 510 });
const dnsSlow = fn({ dnsMs: 320, connectMs: 340, tlsMs: 360, startTransferMs: 380, totalMs: 390 });
const dlSlow = fn({ dnsMs: 10, connectMs: 25, tlsMs: 40, startTransferMs: 60, totalMs: 460 });
const results = [
  { name: 'Computes true stage deltas (not cumulative)', passed: dbSlow?.deltas?.ttfb === 440 && dbSlow?.deltas?.tcp === 18 && dbSlow?.deltas?.tls === 25 && dbSlow?.deltas?.download === 15, detail: 'Deltas: ' + JSON.stringify(dbSlow?.deltas) },
  { name: 'Flags origin TTFB bottleneck', passed: dbSlow?.bottleneck === 'ttfb', detail: 'Got ' + dbSlow?.bottleneck },
  { name: 'Flags DNS stall accurately', passed: dnsSlow?.bottleneck === 'dns', detail: 'Got ' + dnsSlow?.bottleneck },
  { name: 'Flags bloated payload download', passed: dlSlow?.bottleneck === 'download', detail: 'Got ' + dlSlow?.bottleneck },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'A user reports a 1.8s API call where DNS+TCP+TLS sum to 65ms, TTFB is 1,720ms, and download is 15ms. Where do you look first?',
      mustCoverConcepts: [
        'Origin server / upstream processing — NOT frontend bundle size or CDN edge TLS',
        'Check structured logs, trace spans, Postgres pool wait, and EXPLAIN (ANALYZE, BUFFERS)',
        'Correlate via `traceparent` or `X-Request-Id` header across proxy and app',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Implement `orderedLatencyPath(hops)` that validates a canonical browser-to-database trace order (`["dns","tcp","tls","nginx","app","postgres"]`): return `{ valid, totalMs, p95Hint }` summing `hop.ms` and verifying strict order with zero negative durations.',
      starterCode: `function orderedLatencyPath(hops) { return { valid: false, totalMs: 0, p95Hint: '' }; }\n`,
      solutionCode: `function orderedLatencyPath(hops) {\n  const expected = ['dns', 'tcp', 'tls', 'nginx', 'app', 'postgres'];\n  if (!Array.isArray(hops) || hops.length !== expected.length) return { valid: false, totalMs: 0, p95Hint: 'missing hops' };\n  let totalMs = 0;\n  let maxHop = hops[0];\n  for (let i = 0; i < expected.length; i++) {\n    if (hops[i].stage !== expected[i] || typeof hops[i].ms !== 'number' || hops[i].ms < 0) {\n      return { valid: false, totalMs: 0, p95Hint: 'invalid hop ' + i };\n    }\n    totalMs += hops[i].ms;\n    if (hops[i].ms > maxHop.ms) maxHop = hops[i];\n  }\n  return { valid: true, totalMs, p95Hint: 'optimize ' + maxHop.stage };\n}\n`,
      validatorJs: `
const fn = exports.orderedLatencyPath;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define orderedLatencyPath.' }] };
const ok = fn([{ stage: 'dns', ms: 10 }, { stage: 'tcp', ms: 15 }, { stage: 'tls', ms: 20 }, { stage: 'nginx', ms: 5 }, { stage: 'app', ms: 30 }, { stage: 'postgres', ms: 140 }]);
const badOrder = fn([{ stage: 'tls', ms: 10 }, { stage: 'dns', ms: 10 }, { stage: 'tcp', ms: 10 }, { stage: 'nginx', ms: 5 }, { stage: 'app', ms: 5 }, { stage: 'postgres', ms: 5 }]);
const results = [
  { name: 'Accepts canonical order and sums totalMs', passed: ok.valid === true && ok.totalMs === 220 && /postgres/.test(ok.p95Hint), detail: JSON.stringify(ok) },
  { name: 'Rejects out-of-order TLS before DNS', passed: badOrder.valid === false, detail: 'TLS cannot run before DNS.' },
  { name: 'Rejects negative duration', passed: fn([{ stage: 'dns', ms: -1 }, { stage: 'tcp', ms: 1 }, { stage: 'tls', ms: 1 }, { stage: 'nginx', ms: 1 }, { stage: 'app', ms: 1 }, { stage: 'postgres', ms: 1 }]).valid === false, detail: 'Must reject negative ms.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r1-keystone-edge',
    realmId: 'realm-1-network',
    branch: 2,
    tier: 5,
    x: 660,
    y: 930,
    requires: ['r1-lb-hashing', 'r1-edge-ratelimit'],
    gameIcon: 'crown',
    title: 'Keystone · Sovereign of the Wire',
    subtitle: 'Full hardened production edge gateway (TLS 1.3, keepalive, CORS, 429, headers)',
    sourceTrack: 'sre',
    discipline: 'sre-ops',
    xpReward: 400,
    lore: 'He who binds cipher, keepalive, rate wall, and header ward into a single unbroken gate rules the outer sea — and draws the ire of Maelstrom.',
    engineeringWhy:
      'Real production outages happen at the seam where five edge controls interact: TLS termination, upstream keepalive reuse, strict CORS, body/timeout shields, and rate-limiting returning 429 instead of 503. Ship one unified edge config with zero weak links.',
    skillLabourTask:
      'Compare this Keystone Nginx config line by line against your production ingress/Azure Front Door/Cloudflare rules and close at least one real security or timeout gap in a PR.',
    docUrl: 'https://nginx.org/en/docs/',
    docLabel: 'Nginx Official Complete Documentation',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Forge the Complete Sovereign Edge Config',
      brief:
        'Assemble a production-grade edge gateway passing all 6 hardening gates simultaneously: `server_tokens off;`, `limit_req_zone $binary_remote_addr` + `limit_req_status 429;`, `upstream` with `keepalive >= 16` + `proxy_http_version 1.1` + empty `Connection`, `TLSv1.2 TLSv1.3` only + `ssl_session_tickets off;`, `client_max_body_size <= 5m` + `client_header_timeout <= 15s`, and `HSTS` + `nosniff` + `X-Frame-Options DENY` + explicit origin CORS (no `*`).',
      starterCode: `http {
    server {
        listen 443 ssl;
        ssl_protocols TLSv1 TLSv1.2;
        location /api/ {
            add_header Access-Control-Allow-Origin "*";
            proxy_pass http://127.0.0.1:3000;
        }
    }
}
`,
      solutionCode: `http {
    server_tokens off;
    limit_req_zone $binary_remote_addr zone=edge:10m rate=15r/s;
    client_max_body_size 2m;
    client_header_timeout 10s;
    client_body_timeout 10s;

    upstream beacon_api {
        server 10.0.1.10:3000;
        server 10.0.1.11:3000;
        keepalive 32;
    }

    server {
        listen 443 ssl http2;
        ssl_protocols TLSv1.2 TLSv1.3;
        ssl_session_tickets off;
        add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header X-Frame-Options "DENY" always;

        location /api/ {
            limit_req zone=edge burst=30 nodelay;
            limit_req_status 429;
            add_header Access-Control-Allow-Origin "https://app.beaconcrm.dev" always;
            add_header Vary "Origin" always;
            proxy_http_version 1.1;
            proxy_set_header Connection "";
            proxy_set_header X-Forwarded-Proto $scheme;
            proxy_connect_timeout 3s;
            proxy_read_timeout 20s;
            proxy_pass http://beacon_api;
        }
    }
}
`,
      hint: 'Combine every shield from Realm I: `server_tokens off;`, `limit_req_zone` + `429`, `upstream` keepalive 32 + HTTP/1.1 + `Connection ""`, TLS 1.2/1.3 + `ssl_session_tickets off`, body/header caps, HSTS/nosniff/DENY, explicit CORS + `Vary: Origin`.',
      validatorJs: `
const s = configText.replace(/#.*$/gm, '');
const protos = (s.match(/ssl_protocols\\s+([^;]+);/i)?.[1] || '').trim().split(/\\s+/).filter(Boolean);
const results = [
  { name: 'Banner hidden & TLS 1.2/1.3 only + PFS', passed: /server_tokens\\s+off\\s*;/i.test(s) && protos.includes('TLSv1.3') && protos.every((p) => p === 'TLSv1.2' || p === 'TLSv1.3') && /ssl_session_tickets\\s+off\\s*;/i.test(s), detail: 'Need server_tokens off, TLSv1.2 TLSv1.3 only, ssl_session_tickets off.' },
  { name: 'Edge rate-limit returns 429', passed: /limit_req_zone\\s+\\$binary_remote_addr/i.test(s) && /limit_req\\s+zone=/i.test(s) && /limit_req_status\\s+429\\s*;/i.test(s), detail: 'Need limit_req_zone, limit_req, and limit_req_status 429.' },
  { name: 'Upstream keepalive pool + HTTP/1.1', passed: /upstream\\s+\\w+/i.test(s) && /keepalive\\s+(?:1[6-9]|[2-9]\\d|\\d{3,})\\s*;/i.test(s) && /proxy_http_version\\s+1\\.1\\s*;/i.test(s) && /proxy_set_header\\s+Connection\\s+""\\s*;/i.test(s), detail: 'Need upstream block with keepalive >= 16, HTTP/1.1, Connection "".' },
  { name: 'Payload bomb & Slowloris caps', passed: (() => { const b = s.match(/client_max_body_size\\s+(\\d+)m/i); const h = s.match(/client_header_timeout\\s+(\\d+)s/i); return Boolean(b && Number(b[1]) <= 5 && h && Number(h[1]) <= 15); })(), detail: 'Need client_max_body_size <= 5m and client_header_timeout <= 15s.' },
  { name: 'HSTS, nosniff & X-Frame-Options DENY', passed: /Strict-Transport-Security\\s+"max-age=(?:31536000|\\d{8,})/i.test(s) && /X-Content-Type-Options\\s+"nosniff"/i.test(s) && /X-Frame-Options\\s+"DENY"/i.test(s), detail: 'Need HSTS >= 1y, nosniff, and DENY.' },
  { name: 'Strict CORS + Vary Origin (no *)', passed: !/Allow-Origin\\s+"?\\*"?/i.test(s) && /Allow-Origin\\s+"https:\\/\\//i.test(s) && /Vary\\s+"Origin"/i.test(s), detail: 'Replace wildcard * with explicit https:// origin + Vary Origin.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why is terminating TLS + rate limiting + header hardening at a single reverse proxy NOT a substitute for auth/validation inside the application?',
      mustCoverConcepts: [
        'Defense in depth: internal traffic, sidecars, or SSRF can bypass the public edge proxy',
        'Edge proxies lack tenant/user domain authorization and state-machine invariants',
        'Edge shields absorb volumetric abuse while app enforces business/RLS correctness',
      ],
    },
    goldChallenge: {
      timeLimitSec: 300,
      prompt: 'Add zero-downtime health + proxy failover to an Nginx config: `upstream` with 2 servers marked `max_fails=2 fail_timeout=10s`, `proxy_next_upstream error timeout http_502 http_503;`, `proxy_next_upstream_tries 2;`, and a dedicated `/healthz` returning `200 "ok"` with `access_log off;`.',
      starterCode: `upstream api { server 10.0.1.1:3000; }\nserver { location / { proxy_pass http://api; } }\n`,
      solutionCode: `upstream api {\n    server 10.0.1.1:3000 max_fails=2 fail_timeout=10s;\n    server 10.0.1.2:3000 max_fails=2 fail_timeout=10s;\n    keepalive 16;\n}\nserver {\n    location /healthz {\n        access_log off;\n        return 200 "ok";\n    }\n    location / {\n        proxy_next_upstream error timeout http_502 http_503;\n        proxy_next_upstream_tries 2;\n        proxy_pass http://api;\n    }\n}\n`,
      validatorJs: `
const s = configText.replace(/#.*$/gm, '');
const servers = s.match(/server\\s+\\S+\\s+max_fails=\\d+\\s+fail_timeout=\\d+s\\s*;/gi) || [];
const results = [
  { name: 'At least 2 servers with passive health checks', passed: servers.length >= 2, detail: 'Found ' + servers.length + ' servers with max_fails & fail_timeout.' },
  { name: 'Failover on error/timeout/502/503 only', passed: /proxy_next_upstream\\s+.*http_502/.test(s) && /proxy_next_upstream\\s+.*http_503/.test(s) && !/non_idempotent/.test(s), detail: 'Retry 502/503 idempotent only — never non_idempotent.' },
  { name: 'Caps failover tries <= 3', passed: (() => { const m = s.match(/proxy_next_upstream_tries\\s+(\\d+)/); return Boolean(m && Number(m[1]) <= 3); })(), detail: 'Add proxy_next_upstream_tries 2;.' },
  { name: '/healthz returns 200 with access_log off', passed: /location\\s+\\/healthz[\\s\\S]*access_log\\s+off[\\s\\S]*return\\s+200/.test(s), detail: 'Keep health probes quiet and fast.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // =========================================================================
  // REALM II — DATA ENGINE, FORCE RLS & DISTRIBUTED STORAGE (14 NODES)
  // Branches: 0 = INDEXES & KYSELY TRX | 1 = FORCE RLS & LOCKS | 2 = REDIS, REPLICATION & CAP
  // =========================================================================

  // --- Tier 1 Open Roots ---
  {
    id: 'r2-schema-constraints',
    realmId: 'realm-2-data',
    branch: 0,
    tier: 1,
    x: 200,
    y: 130,
    requires: [],
    gameIcon: 'database',
    title: '3NF Schema, CHECK & Partial UNIQUE',
    subtitle: 'Enforcing BeaconCRM invariants inside Postgres before TypeScript runs',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 130,
    lore: 'Validation in TypeScript alone melts the instant two workers race. Constraints carved into the stone ledger hold forever — even when an AI PR forgets an `if` check.',
    engineeringWhy:
      'Application-level uniqueness checks suffer TOCTOU races under concurrency. Real `CHECK`, `FOREIGN KEY`, and partial `UNIQUE ... WHERE deleted_at IS NULL` indexes let soft-deleted emails be re-registered while forbidding live duplicates.',
    skillLabourTask:
      'Audit 2 core tables in BeaconCRM (or your work repo) for missing `CHECK` constraints, nullable foreign keys, and global `UNIQUE` indexes that break soft deletes.',
    docUrl: 'https://www.postgresql.org/docs/current/ddl-constraints.html',
    docLabel: 'PostgreSQL Docs: Table Constraints',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Carve Soft-Delete-Safe Contact & Deal Guards',
      brief:
        'Alter `contacts` and `deals` in Postgres: (1) create a partial unique index `uq_contacts_tenant_email_active` on `contacts (tenant_id, lower(email)) WHERE deleted_at IS NULL`, (2) add a `CHECK` constraint `chk_deals_amount_positive` requiring `amount_cents > 0`, and (3) add a `CHECK` constraint `chk_deals_stage` restricting `stage` to `(\'lead\', \'qualified\', \'won\', \'lost\')`.',
      seedSql: `CREATE TABLE contacts (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL,
  deleted_at TIMESTAMPTZ NULL
);
CREATE TABLE deals (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  contact_id BIGINT NOT NULL REFERENCES contacts(id),
  amount_cents BIGINT NOT NULL,
  stage TEXT NOT NULL
);
INSERT INTO contacts (tenant_id, email, deleted_at) VALUES
  ('t1', 'ada@beacon.dev', NOW()),
  ('t1', 'ada@beacon.dev', NULL);
`,
      starterCode: `-- Add the partial unique index and both CHECK constraints below
-- Notice ada@beacon.dev already has one soft-deleted row and one active row!
SELECT count(*) FROM contacts;
`,
      solutionCode: `CREATE UNIQUE INDEX uq_contacts_tenant_email_active
  ON contacts (tenant_id, lower(email))
  WHERE deleted_at IS NULL;

ALTER TABLE deals
  ADD CONSTRAINT chk_deals_amount_positive CHECK (amount_cents > 0),
  ADD CONSTRAINT chk_deals_stage CHECK (stage IN ('lead', 'qualified', 'won', 'lost'));
`,
      hint: 'Use `CREATE UNIQUE INDEX uq_contacts_tenant_email_active ON contacts (tenant_id, lower(email)) WHERE deleted_at IS NULL;` and `ALTER TABLE deals ADD CONSTRAINT ... CHECK (...);`.',
      validatorJs: `
const results = [];
try {
  await db.exec("INSERT INTO contacts (tenant_id, email, deleted_at) VALUES ('t1', 'ADA@beacon.dev', NULL)");
  results.push({ name: 'Rejects case-insensitive active duplicate email', passed: false, detail: 'Duplicate active ADA@beacon.dev was inserted!' });
} catch {
  results.push({ name: 'Rejects case-insensitive active duplicate email', passed: true, detail: 'Partial unique index blocked duplicate active email.' });
}
try {
  await db.exec("INSERT INTO contacts (tenant_id, email, deleted_at) VALUES ('t1', 'ada@beacon.dev', NOW())");
  await db.exec("INSERT INTO contacts (tenant_id, email, deleted_at) VALUES ('t2', 'ada@beacon.dev', NULL)");
  results.push({ name: 'Allows soft-deleted dupes & other tenants', passed: true, detail: 'Partial WHERE deleted_at IS NULL works correctly.' });
} catch (e) {
  results.push({ name: 'Allows soft-deleted dupes & other tenants', passed: false, detail: 'Constraint is too broad: ' + e.message });
}
try {
  await db.exec("INSERT INTO deals (tenant_id, contact_id, amount_cents, stage) VALUES ('t1', 2, -500, 'lead')");
  results.push({ name: 'Rejects non-positive amount_cents', passed: false, detail: 'Negative deal amount was accepted!' });
} catch {
  results.push({ name: 'Rejects non-positive amount_cents', passed: true, detail: 'CHECK amount_cents > 0 enforced.' });
}
try {
  await db.exec("INSERT INTO deals (tenant_id, contact_id, amount_cents, stage) VALUES ('t1', 2, 1000, 'hacked')");
  results.push({ name: 'Rejects invalid deal stage', passed: false, detail: 'Unknown stage "hacked" was accepted!' });
} catch {
  results.push({ name: 'Rejects invalid deal stage', passed: true, detail: 'CHECK stage whitelist enforced.' });
}
try {
  await db.exec("INSERT INTO deals (tenant_id, contact_id, amount_cents, stage) VALUES ('t1', 2, 25000, 'qualified')");
  results.push({ name: 'Accepts valid deal row', passed: true, detail: 'Valid row persisted cleanly.' });
} catch (e) {
  results.push({ name: 'Accepts valid deal row', passed: false, detail: e.message });
}
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why does a check-then-insert (`SELECT` then `INSERT`) in application code fail to guarantee email uniqueness even inside a READ COMMITTED transaction?',
      mustCoverConcepts: [
        'Two concurrent transactions both see 0 rows in their snapshot and both proceed to INSERT',
        'A database UNIQUE index serializes competing index entries and raises 23505',
        'Partial unique indexes solve soft-delete reuse cleanly without dummy sentinel columns',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Enforce an invariant on `deal_notes` (create the table or keep DDL intact): add `CHECK (length(trim(body)) >= 5)` and create a partial unique index `uq_deal_primary_contact` on `deal_contacts (deal_id) WHERE is_primary = true` so each deal has at most one primary contact.',
      starterCode: `CREATE TABLE deal_notes (id BIGSERIAL PRIMARY KEY, deal_id BIGINT NOT NULL, body TEXT NOT NULL);\nCREATE TABLE deal_contacts (id BIGSERIAL PRIMARY KEY, deal_id BIGINT NOT NULL, contact_id BIGINT NOT NULL, is_primary BOOLEAN NOT NULL DEFAULT false);\n`,
      solutionCode: `CREATE TABLE deal_notes (id BIGSERIAL PRIMARY KEY, deal_id BIGINT NOT NULL, body TEXT NOT NULL CHECK (length(trim(body)) >= 5));\nCREATE TABLE deal_contacts (id BIGSERIAL PRIMARY KEY, deal_id BIGINT NOT NULL, contact_id BIGINT NOT NULL, is_primary BOOLEAN NOT NULL DEFAULT false);\nCREATE UNIQUE INDEX uq_deal_primary_contact ON deal_contacts (deal_id) WHERE is_primary = true;\n`,
      validatorJs: `
const results = [];
try { await db.exec("INSERT INTO deal_notes (deal_id, body) VALUES (1, '   ')"); results.push({ name: 'Rejects blank note', passed: false, detail: 'Blank note allowed' }); } catch { results.push({ name: 'Rejects blank note', passed: true, detail: 'Rejected.' }); }
try { await db.exec("INSERT INTO deal_notes (deal_id, body) VALUES (1, 'Called buyer')"); results.push({ name: 'Allows valid note', passed: true, detail: 'Accepted.' }); } catch (e) { results.push({ name: 'Allows valid note', passed: false, detail: e.message }); }
try { await db.exec("INSERT INTO deal_contacts (deal_id, contact_id, is_primary) VALUES (1, 1, true)"); await db.exec("INSERT INTO deal_contacts (deal_id, contact_id, is_primary) VALUES (1, 2, true)"); results.push({ name: 'At most one primary contact per deal', passed: false, detail: 'Two primary contacts allowed' }); } catch { results.push({ name: 'At most one primary contact per deal', passed: true, detail: 'Partial unique blocked second primary.' }); }
try { await db.exec("INSERT INTO deal_contacts (deal_id, contact_id, is_primary) VALUES (1, 2, false)"); await db.exec("INSERT INTO deal_contacts (deal_id, contact_id, is_primary) VALUES (1, 3, false)"); results.push({ name: 'Multiple secondary contacts allowed', passed: true, detail: 'OK.' }); } catch (e) { results.push({ name: 'Multiple secondary contacts allowed', passed: false, detail: e.message }); }
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r2-acid-isolation',
    realmId: 'realm-2-data',
    branch: 1,
    tier: 1,
    x: 500,
    y: 130,
    requires: [],
    gameIcon: 'scales',
    title: 'ACID, Isolation & Atomic Updates',
    subtitle: 'Eliminating lost updates and write skew with atomic conditional UPDATEs',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 130,
    lore: 'Two merchants read 100 gold, spend 80 each, and leave the ledger reading 20 gold while 160 walked out the door. Atomic guards slay the lost-update demon.',
    engineeringWhy:
      'PostgreSQL’s default `READ COMMITTED` allows lost updates if you do read-modify-write in JS. Using conditional `UPDATE ... SET balance = balance - $1 WHERE balance >= $1 RETURNING ...` (or `SERIALIZABLE` / `FOR UPDATE`) enforces invariants atomically.',
    skillLabourTask:
      'Find one read-modify-write balance, quota, or counter update in BeaconCRM or your work repo and rewrite it as a single atomic `UPDATE ... WHERE ... RETURNING` query.',
    docUrl: 'https://www.postgresql.org/docs/current/transaction-iso.html',
    docLabel: 'PostgreSQL Docs: Transaction Isolation Levels',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Atomic Quota Transfer Without Overdraft',
      brief:
        'Fix the broken debit/credit transfer so tenant `acme` (balance 100) transfers `60` credits to `globex` inside a single `BEGIN ... COMMIT` transaction using a conditional `UPDATE` checking `balance_cents >= 60`, AND add `CHECK (balance_cents >= 0)` on `wallets`. Also record the transfer row in `ledger_entries`.',
      seedSql: `CREATE TABLE wallets (
  tenant_id TEXT PRIMARY KEY,
  balance_cents BIGINT NOT NULL
);
CREATE TABLE ledger_entries (
  id BIGSERIAL PRIMARY KEY,
  from_tenant TEXT NOT NULL,
  to_tenant TEXT NOT NULL,
  amount_cents BIGINT NOT NULL
);
INSERT INTO wallets VALUES ('acme', 100), ('globex', 25);
`,
      starterCode: `-- BUG: no CHECK >= 0, no atomic guard, and transfers nothing safely
UPDATE wallets SET balance_cents = balance_cents - 150 WHERE tenant_id = 'acme';
`,
      solutionCode: `ALTER TABLE wallets ADD CONSTRAINT chk_wallet_nonneg CHECK (balance_cents >= 0);

BEGIN;
UPDATE wallets SET balance_cents = balance_cents - 60
  WHERE tenant_id = 'acme' AND balance_cents >= 60;
UPDATE wallets SET balance_cents = balance_cents + 60
  WHERE tenant_id = 'globex';
INSERT INTO ledger_entries (from_tenant, to_tenant, amount_cents)
  VALUES ('acme', 'globex', 60);
COMMIT;
`,
      hint: 'First add `CHECK (balance_cents >= 0)` on `wallets`. Then run the debit (`balance_cents - 60 WHERE balance_cents >= 60`), credit (`+ 60`), and `INSERT INTO ledger_entries` inside `BEGIN; ... COMMIT;`.',
      validatorJs: `
const results = [];
const w = await db.query("SELECT tenant_id, balance_cents::int AS b FROM wallets ORDER BY tenant_id");
const map = Object.fromEntries(w.rows.map((r) => [r.tenant_id, r.b]));
results.push({ name: 'Balances conserve value (acme=40, globex=85)', passed: map.acme === 40 && map.globex === 85, detail: JSON.stringify(map) });
const l = await db.query("SELECT from_tenant, to_tenant, amount_cents::int AS a FROM ledger_entries");
results.push({ name: 'Ledger audit row recorded for 60', passed: l.rows.length === 1 && l.rows[0].from_tenant === 'acme' && l.rows[0].to_tenant === 'globex' && l.rows[0].a === 60, detail: JSON.stringify(l.rows) });
try {
  await db.exec("UPDATE wallets SET balance_cents = balance_cents - 999 WHERE tenant_id = 'acme'");
  results.push({ name: 'CHECK blocks overdraft below zero', passed: false, detail: 'Overdraft succeeded!' });
} catch {
  results.push({ name: 'CHECK blocks overdraft below zero', passed: true, detail: 'Database refused negative balance.' });
}
results.push({ name: 'Uses explicit transaction block', passed: /\\bBEGIN\\b/i.test(userSql) && /\\bCOMMIT\\b/i.test(userSql), detail: 'Wrap multi-row money movement in BEGIN/COMMIT.' });
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'What is "write skew" under PostgreSQL `REPEATABLE READ`, and how do you eliminate it without switching the whole app to `SERIALIZABLE`?',
      mustCoverConcepts: [
        'Write skew occurs when two concurrent snapshots read overlapping rows and each updates a *different* row, violating a combined invariant (e.g., last on-call doctor leaving)',
        'PostgreSQL `REPEATABLE READ` (snapshot isolation) does NOT detect write skew automatically',
        'Fix with `SELECT ... FOR UPDATE` on a shared parent row, advisory locks, exclusion constraints, or `SERIALIZABLE` with retry on 40001',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Prevent negative stock in `inventory` (`sku`, `qty`) and write an atomic reservation inserting into `reservations (sku, qty)` ONLY when `qty >= 5` using a data-modifying CTE (`WITH debited AS (UPDATE ... RETURNING ...) INSERT INTO ... SELECT ...`).',
      starterCode: `CREATE TABLE inventory (sku TEXT PRIMARY KEY, qty INT NOT NULL);\nCREATE TABLE reservations (id BIGSERIAL PRIMARY KEY, sku TEXT NOT NULL, qty INT NOT NULL);\nINSERT INTO inventory VALUES ('axe-01', 7);\n`,
      solutionCode: `CREATE TABLE inventory (sku TEXT PRIMARY KEY, qty INT NOT NULL CHECK (qty >= 0));\nCREATE TABLE reservations (id BIGSERIAL PRIMARY KEY, sku TEXT NOT NULL, qty INT NOT NULL);\nINSERT INTO inventory VALUES ('axe-01', 7);\nWITH debited AS (\n  UPDATE inventory SET qty = qty - 5\n  WHERE sku = 'axe-01' AND qty >= 5\n  RETURNING sku\n)\nINSERT INTO reservations (sku, qty) SELECT sku, 5 FROM debited;\n`,
      validatorJs: `
const results = [];
const inv = await db.query("SELECT qty FROM inventory WHERE sku = 'axe-01'");
const res = await db.query("SELECT count(*)::int AS c FROM reservations WHERE sku = 'axe-01'");
results.push({ name: 'Debited atomically if stock >= 5', passed: inv.rows[0]?.qty === 2 && res.rows[0]?.c === 1, detail: 'inv=' + inv.rows[0]?.qty + ' res=' + res.rows[0]?.c });
try { await db.exec("UPDATE inventory SET qty = -1 WHERE sku = 'axe-01'"); results.push({ name: 'CHECK blocks negative qty', passed: false, detail: 'Allowed -1' }); } catch { results.push({ name: 'CHECK blocks negative qty', passed: true, detail: 'OK' }); }
results.push({ name: 'Uses single-statement CTE UPDATE RETURNING', passed: /WITH\\s+\\w+\\s+AS/i.test(userSql) && /RETURNING/i.test(userSql), detail: 'Use WITH debited AS (UPDATE ... RETURNING ...) INSERT ...' });
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r2-redis-patterns',
    realmId: 'realm-2-data',
    branch: 2,
    tier: 1,
    x: 800,
    y: 130,
    requires: [],
    gameIcon: 'crystal-cluster',
    title: 'Redis Cache-Aside & TTL Jitter',
    subtitle: 'Safe cache invalidation, negative caching, and preventing synchronized expiry',
    sourceTrack: 'roadmap-sh',
    discipline: 'manual-spine',
    xpReward: 130,
    lore: 'When ten thousand keys share the exact same midnight expiry rune, all ten thousand vanish together and crush Postgres beneath a tidal wave of cold reads.',
    engineeringWhy:
      'Cache-aside looks trivial until keys expire simultaneously (thundering herd), missing rows hammer the DB repeatedly (cache penetration), or stale data survives writes. Adding ±10–20% TTL jitter and short negative TTLs keeps databases serene.',
    skillLabourTask:
      'Review one cached lookup path in BeaconCRM or work repo: verify bounded TTL with jitter, explicit delete-after-DB-write invalidation (not stale update), and cache-key tenant prefixing.',
    docUrl: 'https://redis.io/docs/latest/develop/use/patterns/',
    docLabel: 'Redis Official: Caching & Data Patterns',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Implement Tenant-Safe Cache-Aside with Jitter',
      brief:
        'Implement `createCacheAside(store, dbLoad, baseTtlSec, randFn)` returning `{ get(tenantId, id), invalidate(tenantId, id) }`. Key format MUST include tenant (`tenant:${tenantId}:item:${id}`). On miss, load from `dbLoad(tenantId, id)`. If `null`/`undefined`, store sentinel `"__NULL__"` with short TTL `Math.min(30, baseTtlSec)` to stop penetration. For found values, apply TTL jitter in `[0.8 * baseTtlSec, 1.2 * baseTtlSec]` using `randFn()`.',
      starterCode: `function createCacheAside(store, dbLoad, baseTtlSec, randFn) {
  return {
    async get(tenantId, id) {
      // BUG: missing tenant prefix, no negative caching, no TTL jitter!
      const key = 'item:' + id;
      const hit = store.get(key);
      if (hit !== undefined) return hit.value;
      const row = await dbLoad(tenantId, id);
      if (row) store.set(key, { value: row, ttl: baseTtlSec });
      return row;
    },
    invalidate(tenantId, id) {
      store.delete('item:' + id);
    },
  };
}
`,
      solutionCode: `function createCacheAside(store, dbLoad, baseTtlSec, randFn) {
  const keyOf = (tenantId, id) => 'tenant:' + tenantId + ':item:' + id;
  const SENTINEL = '__NULL__';
  return {
    async get(tenantId, id) {
      const key = keyOf(tenantId, id);
      const hit = store.get(key);
      if (hit !== undefined) {
        return hit.value === SENTINEL ? null : hit.value;
      }
      const row = await dbLoad(tenantId, id);
      if (row === null || row === undefined) {
        store.set(key, { value: SENTINEL, ttl: Math.min(30, baseTtlSec) });
        return null;
      }
      const factor = 0.8 + (randFn() * 0.4);
      const ttl = Math.max(1, Math.round(baseTtlSec * factor));
      store.set(key, { value: row, ttl });
      return row;
    },
    invalidate(tenantId, id) {
      store.delete(keyOf(tenantId, id));
    },
  };
}
`,
      hint: 'Namespace keys with `tenant:${tenantId}:item:${id}`, cache missing results as `"__NULL__"` for `Math.min(30, baseTtlSec)`, and compute `baseTtlSec * (0.8 + randFn() * 0.4)`.',
      validatorJs: `
const make = exports.createCacheAside;
if (typeof make !== 'function') return { passed: false, results: [{ name: 'Factory exists', passed: false, detail: 'Define createCacheAside.' }] };
const store = new Map();
let calls = 0;
const loader = async (t, id) => { calls++; return id === 'missing' ? null : { tenant: t, id }; };
const cLo = make(store, loader, 100, () => 0);
const cHi = make(store, loader, 100, () => 1);
const a = await cLo.get('t1', '42');
const b = await cHi.get('t2', '42');
const t1Entry = store.get('tenant:t1:item:42');
const t2Entry = store.get('tenant:t2:item:42');
const m1 = await cLo.get('t1', 'missing');
const m2 = await cLo.get('t1', 'missing');
cLo.invalidate('t1', '42');
const results = [
  { name: 'Tenant-namespaced keys prevent cross-tenant leak', passed: a?.tenant === 't1' && b?.tenant === 't2' && Boolean(t1Entry) && Boolean(t2Entry), detail: 'Keys: ' + [...store.keys()].join(', ') },
  { name: 'Applies +/-20% TTL jitter', passed: t1Entry?.ttl === 80 && t2Entry?.ttl === 120, detail: 'Got ttls ' + t1Entry?.ttl + ' & ' + t2Entry?.ttl },
  { name: 'Negative caching prevents DB hammer on misses', passed: m1 === null && m2 === null && calls === 3, detail: 'DB calls=' + calls + ' (expected 3, not 4).' },
  { name: 'Invalidate deletes only scoped tenant key', passed: !store.has('tenant:t1:item:42') && store.has('tenant:t2:item:42'), detail: 't2 entry must remain cached.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why is delete-then-repopulate (cache invalidation) safer than updating the cache value directly on write?',
      mustCoverConcepts: [
        'Concurrent writers can write out of order to Redis vs Postgres, leaving permanent stale values until TTL expiry',
        'Deleting forces the next reader to pull fresh committed truth from Postgres',
        'Update-before-commit leaks uncommitted or rolled-back writes into cache',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement a pure-JS `slidingWindowRateCheck(eventsMap, key, nowMs, windowMs, limit)` storing timestamps per key in `eventsMap` (`Map<string, number[]>`): prune timestamps `<= nowMs - windowMs`, allow if count `< limit`, append `nowMs`, and return `{ allowed, remaining }`.',
      starterCode: `function slidingWindowRateCheck(eventsMap, key, nowMs, windowMs, limit) { return { allowed: true, remaining: limit }; }\n`,
      solutionCode: `function slidingWindowRateCheck(eventsMap, key, nowMs, windowMs, limit) {\n  const cutoff = nowMs - windowMs;\n  const arr = (eventsMap.get(key) || []).filter((ts) => ts > cutoff);\n  if (arr.length >= limit) {\n    eventsMap.set(key, arr);\n    return { allowed: false, remaining: 0 };\n  }\n  arr.push(nowMs);\n  eventsMap.set(key, arr);\n  return { allowed: true, remaining: limit - arr.length };\n}\n`,
      validatorJs: `
const fn = exports.slidingWindowRateCheck;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define slidingWindowRateCheck.' }] };
const m = new Map();
const r1 = fn(m, 'u1', 1000, 1000, 2);
const r2 = fn(m, 'u1', 1500, 1000, 2);
const r3 = fn(m, 'u1', 1800, 1000, 2);
const r4 = fn(m, 'u1', 2100, 1000, 2);
const results = [
  { name: 'Allows up to limit=2', passed: r1.allowed && r1.remaining === 1 && r2.allowed && r2.remaining === 0, detail: JSON.stringify([r1, r2]) },
  { name: 'Blocks 3rd inside window', passed: !r3.allowed && r3.remaining === 0, detail: JSON.stringify(r3) },
  { name: 'Expires old event & allows after window slides', passed: r4.allowed && r4.remaining === 0, detail: JSON.stringify(r4) },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 2 ---
  {
    id: 'r2-btree-keyset',
    realmId: 'realm-2-data',
    branch: 0,
    tier: 2,
    x: 200,
    y: 330,
    requires: ['r2-schema-constraints'],
    gameIcon: 'stairs',
    title: 'Composite B-Trees & Keyset Pagination',
    subtitle: 'Leftmost-prefix rule & (created_at, id) cursors replacing slow OFFSET',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 160,
    lore: 'OFFSET 50000 drags fifty thousand corpses off the disk only to toss them in the fjord. Keyset cursors leap straight down the B-Tree spine to the exact next row.',
    engineeringWhy:
      '`OFFSET` degrades linearly (`O(N)`) and duplicates/skips rows whenever live inserts arrive. A composite index `(tenant_id, created_at DESC, id DESC)` plus row-tuple comparison `(created_at, id) < ($1, $2)` delivers stable `O(log N)` pages forever.',
    skillLabourTask:
      'Replace one `OFFSET` pagination endpoint in BeaconCRM with `(created_at, id)` opaque cursor pagination and match its `ORDER BY` to a composite B-Tree index.',
    docUrl: 'https://use-the-index-luke.com/no-offset',
    docLabel: 'Use The Index, Luke: Keyset Pagination',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Forge the Keyset Index & Cursor Page View',
      brief:
        'Create composite index `idx_deals_tenant_cursor` on `deals (tenant_id, created_at DESC, id DESC)`. Then create view `v_deals_page2` returning the next 2 rows for `tenant_id = \'t1\'` strictly after cursor `(TIMESTAMPTZ \'2025-05-03 10:00:00Z\', 30)` ordered by `created_at DESC, id DESC` (use row-tuple keyset comparison, NOT `OFFSET`!).',
      seedSql: `CREATE TABLE deals (
  id BIGINT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
INSERT INTO deals VALUES
  (50, 't1', 'Apex',   '2025-05-04 10:00:00Z'),
  (40, 't1', 'Bolt',   '2025-05-03 10:00:00Z'),
  (30, 't1', 'Cipher', '2025-05-03 10:00:00Z'),
  (20, 't1', 'Delta',  '2025-05-03 10:00:00Z'),
  (10, 't1', 'Echo',   '2025-05-01 10:00:00Z'),
  (99, 't2', 'Other',  '2025-05-02 10:00:00Z');
`,
      starterCode: `-- BUG: uses OFFSET and creates no composite index!
CREATE VIEW v_deals_page2 AS
  SELECT id, title, created_at FROM deals
  WHERE tenant_id = 't1'
  ORDER BY created_at DESC
  OFFSET 2 LIMIT 2;
`,
      solutionCode: `CREATE INDEX idx_deals_tenant_cursor
  ON deals (tenant_id, created_at DESC, id DESC);

CREATE VIEW v_deals_page2 AS
  SELECT id, title, created_at FROM deals
  WHERE tenant_id = 't1'
    AND (created_at, id) < ('2025-05-03 10:00:00Z'::timestamptz, 30)
  ORDER BY created_at DESC, id DESC
  LIMIT 2;
`,
      hint: 'Notice rows 40, 30, and 20 share the exact same `created_at`! Tuple comparison `(created_at, id) < (\'2025-05-03 10:00:00Z\'::timestamptz, 30)` returns rows 20 then 10 without skipping or repeating.',
      validatorJs: `
const results = [];
const idx = await db.query("SELECT indexdef FROM pg_indexes WHERE tablename = 'deals' AND indexname = 'idx_deals_tenant_cursor'");
const def = idx.rows[0]?.indexdef || '';
results.push({ name: 'Composite index (tenant_id, created_at DESC, id DESC)', passed: /tenant_id/i.test(def) && /created_at DESC/i.test(def) && /id DESC/i.test(def), detail: def || 'Missing idx_deals_tenant_cursor.' });
try {
  const rows = await db.query("SELECT id::int AS id FROM v_deals_page2");
  const ids = rows.rows.map((r) => r.id);
  results.push({ name: 'Tie-broken cursor returns [20, 10]', passed: ids.length === 2 && ids[0] === 20 && ids[1] === 10, detail: 'Got ids: ' + JSON.stringify(ids) });
} catch (e) {
  results.push({ name: 'Tie-broken cursor returns [20, 10]', passed: false, detail: e.message });
}
results.push({ name: 'Zero OFFSET keyword used', passed: !/\\bOFFSET\\b/i.test(userSql), detail: 'Remove OFFSET and use row-value tuple comparison.' });
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why does paginating on `created_at < $1` alone (without the `id` tie-breaker) drop rows in real production tables?',
      mustCoverConcepts: [
        'Bulk imports or same-millisecond writes share identical `created_at` timestamps',
        'Filtering strictly `< created_at` skips every remaining tied row on the page boundary',
        'Row-tuple `(created_at, id) < ($1, $2)` guarantees deterministic total order matching the B-Tree index',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Create a covering index `idx_deals_tenant_title_cover` on `deals (tenant_id, created_at DESC) INCLUDE (title) WHERE id > 0` so index-only scans serve deal lists without extra heap fetches.',
      starterCode: `SELECT 1;\n`,
      solutionCode: `CREATE INDEX idx_deals_tenant_title_cover ON deals (tenant_id, created_at DESC) INCLUDE (title) WHERE id > 0;\n`,
      validatorJs: `
const r = await db.query("SELECT indexdef FROM pg_indexes WHERE indexname = 'idx_deals_tenant_title_cover'");
const d = r.rows[0]?.indexdef || '';
const results = [
  { name: 'Composite key (tenant_id, created_at DESC)', passed: /\\(tenant_id,\\s*created_at DESC\\)/i.test(d), detail: d || 'Missing index' },
  { name: 'INCLUDE (title) covering payload', passed: /INCLUDE\\s*\\(title\\)/i.test(d), detail: 'Need INCLUDE (title).' },
  { name: 'Partial WHERE id > 0', passed: /WHERE.*id\\s*>\\s*0/i.test(d), detail: 'Need WHERE id > 0.' },
];
return { passed: results.every((x) => x.passed), results };
`,
    },
  },
  {
    id: 'r2-dual-roles',
    realmId: 'realm-2-data',
    branch: 1,
    tier: 2,
    x: 500,
    y: 330,
    requires: ['r2-acid-isolation'],
    gameIcon: 'keyring',
    title: 'Dual DB Roles & NOBYPASSRLS Guard',
    subtitle: 'Separating migration_owner from least-privilege app_user runtime role',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 160,
    lore: 'Running the app server as Postgres superuser rips every RLS ward straight off the wall. Split the keys: one smith builds tables; one humble monk reads rows.',
    engineeringWhy:
      'In PostgreSQL, `SUPERUSER` and `BYPASSRLS` completely ignore Row-Level Security—even `FORCE RLS`! Apps must separate CI `migration_owner` from runtime `app_user` (`LOGIN NOSUPERUSER NOBYPASSRLS`) and fail-closed on boot if the app ever connects with elevated privileges.',
    skillLabourTask:
      'Add a boot-time guard query to BeaconCRM checking `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user` and throwing if either is `true`.',
    docUrl: 'https://www.postgresql.org/docs/current/sql-createrole.html',
    docLabel: 'PostgreSQL Docs: CREATE ROLE Attributes',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Split migration_owner & app_user Least-Privilege Roles',
      brief:
        'Create role `migration_owner` (`NOLOGIN`), create runtime role `app_user` (`LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`), grant `USAGE` on schema `public` to `app_user`, grant only `SELECT, INSERT, UPDATE` (NO `DELETE` / `TRUNCATE`) on `audit_logs` to `app_user`, and create table/view `rls_boot_check` proving `app_user` is safe (`rolsuper = false AND rolbypassrls = false`).',
      seedSql: `CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  action TEXT NOT NULL
);
`,
      starterCode: `-- BUG: gives app_user BYPASSRLS and full ALL privileges!
CREATE ROLE app_user LOGIN SUPERUSER BYPASSRLS;
GRANT ALL PRIVILEGES ON audit_logs TO app_user;
`,
      solutionCode: `CREATE ROLE migration_owner NOLOGIN;
CREATE ROLE app_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE ON audit_logs TO app_user;
REVOKE DELETE, TRUNCATE ON audit_logs FROM app_user;

CREATE VIEW rls_boot_check AS
  SELECT rolname, rolsuper, rolbypassrls, (NOT rolsuper AND NOT rolbypassrls) AS is_safe
  FROM pg_roles
  WHERE rolname = 'app_user';
`,
      hint: 'Create `app_user` with `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, grant only `SELECT, INSERT, UPDATE` on `audit_logs`, and project `(NOT rolsuper AND NOT rolbypassrls) AS is_safe` from `pg_roles`.',
      validatorJs: `
const results = [];
const role = await db.query("SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolcanlogin FROM pg_roles WHERE rolname = 'app_user'");
const r = role.rows[0];
results.push({ name: 'app_user exists with LOGIN & zero bypass/super powers', passed: Boolean(r && r.rolcanlogin && !r.rolsuper && !r.rolbypassrls && !r.rolcreatedb && !r.rolcreaterole), detail: JSON.stringify(r || 'missing') });
const mig = await db.query("SELECT rolcanlogin FROM pg_roles WHERE rolname = 'migration_owner'");
results.push({ name: 'migration_owner created as NOLOGIN', passed: mig.rows.length === 1 && mig.rows[0].rolcanlogin === false, detail: JSON.stringify(mig.rows) });
const privs = await db.query("SELECT privilege_type FROM information_schema.role_table_grants WHERE grantee = 'app_user' AND table_name = 'audit_logs'");
const set = new Set(privs.rows.map((p) => p.privilege_type));
results.push({ name: 'Least-privilege grants (no DELETE/TRUNCATE)', passed: set.has('SELECT') && set.has('INSERT') && !set.has('DELETE') && !set.has('TRUNCATE'), detail: 'Privileges: ' + [...set].join(', ') });
try {
  const chk = await db.query("SELECT is_safe FROM rls_boot_check");
  results.push({ name: 'rls_boot_check confirms is_safe = true', passed: chk.rows[0]?.is_safe === true, detail: JSON.stringify(chk.rows) });
} catch (e) {
  results.push({ name: 'rls_boot_check confirms is_safe = true', passed: false, detail: e.message });
}
return { passed: results.every((x) => x.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why do cloud Postgres defaults sometimes silently defeat `FORCE ROW LEVEL SECURITY` in junior-built apps?',
      mustCoverConcepts: [
        'Apps often reuse the managed owner/admin connection string which has `SUPERUSER` or `BYPASSRLS`',
        'Even `FORCE RLS` only applies to table *owners* — it never restricts `SUPERUSER` or `BYPASSRLS`',
        'A startup health guard querying `pg_roles` fails closed if deployed with the wrong DB credential',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Revoke `CREATE` on schema `public` from `PUBLIC`, create role `readonly_analyst` (`LOGIN NOSUPERUSER NOBYPASSRLS`), grant `USAGE` on schema `public`, and grant `SELECT` ONLY on `audit_logs` (no `INSERT`/`UPDATE`/`DELETE`).',
      starterCode: `GRANT ALL ON audit_logs TO PUBLIC;\n`,
      solutionCode: `REVOKE CREATE ON SCHEMA public FROM PUBLIC;\nCREATE ROLE readonly_analyst LOGIN NOSUPERUSER NOBYPASSRLS;\nGRANT USAGE ON SCHEMA public TO readonly_analyst;\nGRANT SELECT ON audit_logs TO readonly_analyst;\n`,
      validatorJs: `
const r = await db.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'readonly_analyst'");
const privs = await db.query("SELECT privilege_type FROM information_schema.role_table_grants WHERE grantee = 'readonly_analyst' AND table_name = 'audit_logs'");
const set = new Set(privs.rows.map((p) => p.privilege_type));
const results = [
  { name: 'readonly_analyst lacks super/bypassrls', passed: r.rows.length === 1 && !r.rows[0].rolsuper && !r.rows[0].rolbypassrls, detail: JSON.stringify(r.rows) },
  { name: 'Read-only SELECT grant only', passed: set.size === 1 && set.has('SELECT'), detail: 'Got: ' + [...set].join(',') },
  { name: 'Revoked PUBLIC CREATE on schema public', passed: /REVOKE\\s+CREATE\\s+ON\\s+SCHEMA\\s+public\\s+FROM\\s+PUBLIC/i.test(userSql), detail: 'Add REVOKE CREATE ON SCHEMA public FROM PUBLIC;' },
];
return { passed: results.every((x) => x.passed), results };
`,
    },
  },
  {
    id: 'r2-cache-stampede',
    realmId: 'realm-2-data',
    branch: 2,
    tier: 2,
    x: 800,
    y: 330,
    requires: ['r2-redis-patterns'],
    gameIcon: 'shield-echoes',
    title: 'Cache Stampede Coalescing & LFU',
    subtitle: 'Single-flight promise coalescing & Redis allkeys-lfu eviction strategy',
    sourceTrack: 'sre',
    discipline: 'sre-ops',
    xpReward: 160,
    lore: 'When a hot key vanishes under 500 concurrent strikes, five hundred identical queries rush the vault at once. Coalesce them into a single spear.',
    engineeringWhy:
      'Request coalescing ensures 500 simultaneous misses for the same key execute **1** DB query instead of 500, cleaning up the in-flight map in `finally` so errors never poison future requests. For Redis memory pressure, `allkeys-lfu` retains hot keys far better than naive LRU.',
    skillLabourTask:
      'Add in-flight promise coalescing to one expensive read-heavy dashboard metric endpoint in BeaconCRM and verify Redis eviction policy (`maxmemory-policy allkeys-lfu` for caches vs `noeviction` for queues!).',
    docUrl: 'https://redis.io/docs/latest/develop/reference/eviction/',
    docLabel: 'Redis Docs: Eviction Policies (LFU vs LRU vs noeviction)',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Coalesce Concurrent Cold-Key Misses',
      brief:
        'Implement `createCoalescedCache(loader)` returning `{ get(key) }`: cache resolved values in a `Map`, coalesce concurrent in-flight calls for the **same** key onto one single `Promise`, allow different keys to run in parallel, and delete the in-flight entry in `finally` (never cache rejected promises!).',
      starterCode: `function createCoalescedCache(loader) {
  const cache = new Map();
  return {
    async get(key) {
      // BUG: 50 concurrent misses all invoke loader(key) 50 times!
      if (cache.has(key)) return cache.get(key);
      const val = await loader(key);
      cache.set(key, val);
      return val;
    },
  };
}
`,
      solutionCode: `function createCoalescedCache(loader) {
  const cache = new Map();
  const inflight = new Map();
  return {
    async get(key) {
      if (cache.has(key)) return cache.get(key);
      if (inflight.has(key)) return inflight.get(key);
      const promise = Promise.resolve()
        .then(() => loader(key))
        .then((val) => {
          cache.set(key, val);
          return val;
        })
        .finally(() => {
          inflight.delete(key);
        });
      inflight.set(key, promise);
      return promise;
    },
  };
}
`,
      hint: 'Store pending promises in `inflight = new Map()`. Return `inflight.get(key)` if present, and remove `key` inside `.finally(...)` so rejections clear cleanly.',
      validatorJs: `
const make = exports.createCoalescedCache;
if (typeof make !== 'function') return { passed: false, results: [{ name: 'Factory exists', passed: false, detail: 'Define createCoalescedCache.' }] };
let hits = 0;
let shouldFail = false;
const cc = make(async (k) => {
  hits++;
  await new Promise((r) => setTimeout(r, 15));
  if (shouldFail) throw new Error('boom');
  return 'val:' + k;
});
const burst = await Promise.all(Array.from({ length: 10 }, () => cc.get('hot')));
const hitsAfterBurst = hits;
const cachedHit = await cc.get('hot');
const hitsAfterCached = hits;
shouldFail = true;
let failed = false;
try { await cc.get('flaky'); } catch { failed = true; }
shouldFail = false;
const recovered = await cc.get('flaky');
const results = [
  { name: '10 concurrent misses fire loader exactly once', passed: hitsAfterBurst === 1 && burst.every((v) => v === 'val:hot'), detail: 'loader calls=' + hitsAfterBurst },
  { name: 'Subsequent read hits cache', passed: cachedHit === 'val:hot' && hitsAfterCached === 1, detail: 'calls=' + hitsAfterCached },
  { name: 'Rejections never poison inflight/cache', passed: failed && recovered === 'val:flaky', detail: 'recovered=' + recovered },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why should a Redis instance holding **job queues** use `noeviction` while a **pure read cache** uses `allkeys-lfu`?',
      mustCoverConcepts: [
        'Evicting queue keys silently drops paid jobs/messages under memory pressure',
        '`allkeys-lfu` retains genuinely frequent hot keys during one-off table scans that would thrash LRU',
        'Never colocate mission-critical queues and ephemeral caches on one capped Redis DB',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `chooseRedisEvictionPolicy(workload)` returning `{ policy, reason }` for `"cache"`, `"queue"`, `"session"`, or `"mixed"` (`mixed` must return `"split-instances"` warning never to mix queues + caches!).',
      starterCode: `function chooseRedisEvictionPolicy(workload) { return { policy: 'allkeys-lru', reason: '' }; }\n`,
      solutionCode: `function chooseRedisEvictionPolicy(workload) {\n  if (workload === 'cache') return { policy: 'allkeys-lfu', reason: 'Keep hot keys resilient to scans' };\n  if (workload === 'queue') return { policy: 'noeviction', reason: 'Never silently drop durable jobs' };\n  if (workload === 'session') return { policy: 'volatile-lru', reason: 'Only evict TTL-bearing sessions' };\n  return { policy: 'split-instances', reason: 'Separate queue (noeviction) from cache (allkeys-lfu)' };\n}\n`,
      validatorJs: `
const fn = exports.chooseRedisEvictionPolicy;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define chooseRedisEvictionPolicy.' }] };
const results = [
  { name: 'Cache uses allkeys-lfu', passed: fn('cache')?.policy === 'allkeys-lfu', detail: 'Got ' + fn('cache')?.policy },
  { name: 'Queue uses noeviction', passed: fn('queue')?.policy === 'noeviction', detail: 'Got ' + fn('queue')?.policy },
  { name: 'Session uses volatile-lru', passed: fn('session')?.policy === 'volatile-lru', detail: 'Got ' + fn('session')?.policy },
  { name: 'Mixed warns split-instances', passed: fn('mixed')?.policy === 'split-instances', detail: 'Got ' + fn('mixed')?.policy },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 3 ---
  {
    id: 'r2-explain-buffers',
    realmId: 'realm-2-data',
    branch: 0,
    tier: 3,
    x: 200,
    y: 530,
    requires: ['r2-btree-keyset'],
    gameIcon: 'magnifying-glass',
    title: 'EXPLAIN (ANALYZE, BUFFERS)',
    subtitle: 'Reading real planner nodes, eliminating Seq Scans & non-sargable wrappers',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 190,
    lore: 'An unindexed `LOWER(email)` or `date_trunc` wraps the column in fog and blinds the planner. EXPLAIN (ANALYZE, BUFFERS) reveals every wasted page torn from memory.',
    engineeringWhy:
      'Wrapping an indexed column in a function (`WHERE extract(year from created_at) = 2025` or `ILIKE \'%foo%\'`) prevents B-Tree index usage and triggers full `Seq Scan`. Rewriting predicates to sargable ranges (`>=` and `<`) + matching composite indexes cuts reads 100×.',
    skillLabourTask:
      'Capture a before/after `EXPLAIN (ANALYZE, BUFFERS)` from BeaconCRM or your work repo and paste the `Buffers: shared hit/read` and `Execution Time` drop directly in your PR description.',
    docUrl: 'https://www.postgresql.org/docs/current/using-explain.html',
    docLabel: 'PostgreSQL Docs: Using EXPLAIN',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Kill the Seq Scan with a Sargable Index',
      brief:
        'Table `events` has 5,000 rows. Create a composite index `idx_events_tenant_type_ts` on `(tenant_id, event_type, created_at)` and create a query view `v_recent_signups` fetching `tenant_id = \'t1\'`, `event_type = \'signup\'`, and `created_at` in `[2025-05-01T00:00:00Z, 2025-06-01T00:00:00Z)` using sargable range bounds (NO `date_trunc` / `EXTRACT` on `created_at`!).',
      seedSql: `CREATE TABLE events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
INSERT INTO events (tenant_id, event_type, created_at)
SELECT 't' || (1 + (g % 10)),
       CASE WHEN g % 5 = 0 THEN 'signup' ELSE 'click' END,
       '2025-01-01 00:00:00Z'::timestamptz + (g * interval '1 hour')
FROM generate_series(1, 5000) g;
ANALYZE events;
`,
      starterCode: `-- BUG: non-sargable function wrapper forces a full Seq Scan!
CREATE VIEW v_recent_signups AS
  SELECT id, created_at FROM events
  WHERE tenant_id = 't1'
    AND event_type = 'signup'
    AND date_trunc('month', created_at) = '2025-05-01 00:00:00Z'::timestamptz;
`,
      solutionCode: `CREATE INDEX idx_events_tenant_type_ts
  ON events (tenant_id, event_type, created_at);

CREATE VIEW v_recent_signups AS
  SELECT id, created_at FROM events
  WHERE tenant_id = 't1'
    AND event_type = 'signup'
    AND created_at >= '2025-05-01 00:00:00Z'::timestamptz
    AND created_at <  '2025-06-01 00:00:00Z'::timestamptz;
`,
      hint: 'Replace `date_trunc(\'month\', created_at) = ...` with `created_at >= \'2025-05-01 00:00:00Z\'::timestamptz AND created_at < \'2025-06-01 00:00:00Z\'::timestamptz`, and create `idx_events_tenant_type_ts (tenant_id, event_type, created_at)`.',
      validatorJs: `
const results = [];
const plan = await db.query("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM v_recent_signups");
const json = plan.rows[0]['QUERY PLAN'][0];
const text = JSON.stringify(json.Plan);
const usesIndex = /Index Scan|Index Only Scan|Bitmap Index Scan/.test(text);
const noSeqScan = !/Seq Scan/.test(text);
const cnt = await db.query("SELECT count(*)::int AS c FROM v_recent_signups");
results.push({ name: 'Planner uses Index Scan (no Seq Scan)', passed: usesIndex && noSeqScan, detail: 'Plan root: ' + json.Plan['Node Type'] });
results.push({ name: 'Returns exact May 2025 t1 signups (75 rows)', passed: cnt.rows[0]?.c === 75, detail: 'Got ' + cnt.rows[0]?.c + ' rows' });
results.push({ name: 'No non-sargable date_trunc/EXTRACT', passed: !/date_trunc|extract\\s*\\(/i.test(userSql), detail: 'Use range bounds >= and <.' });
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why do equality columns go *before* range columns in a composite B-Tree index `(tenant_id, event_type, created_at)`?',
      mustCoverConcepts: [
        'Once the B-Tree hits a range condition, subsequent columns are no longer contiguous in index order',
        'Putting `tenant_id` and `event_type` first narrows to a single contiguous slice of `created_at`',
        '`BUFFERS` reveals actual shared hits/reads — far more reliable than cold wall-clock ms alone',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Fix a slow `lower(email)` lookup on table `users` (5,000 rows) by creating expression index `idx_users_lower_email` on `(lower(email))` and view `v_find_user` looking up `lower(email) = \'user4200@beacon.dev\'`.',
      starterCode: `CREATE TABLE users (id BIGSERIAL PRIMARY KEY, email TEXT NOT NULL);\nINSERT INTO users (email) SELECT 'User' || g || '@beacon.dev' FROM generate_series(1, 5000) g;\nANALYZE users;\nCREATE VIEW v_find_user AS SELECT id, email FROM users WHERE email ILIKE 'user4200@beacon.dev';\n`,
      solutionCode: `CREATE TABLE users (id BIGSERIAL PRIMARY KEY, email TEXT NOT NULL);\nINSERT INTO users (email) SELECT 'User' || g || '@beacon.dev' FROM generate_series(1, 5000) g;\nANALYZE users;\nCREATE INDEX idx_users_lower_email ON users (lower(email));\nCREATE VIEW v_find_user AS SELECT id, email FROM users WHERE lower(email) = 'user4200@beacon.dev';\n`,
      validatorJs: `
const plan = await db.query("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM v_find_user");
const text = JSON.stringify(plan.rows[0]['QUERY PLAN'][0].Plan);
const r = await db.query("SELECT count(*)::int AS c FROM v_find_user");
const results = [
  { name: 'Expression index avoids Seq Scan', passed: /Index/.test(text) && !/Seq Scan/.test(text), detail: text.slice(0, 120) },
  { name: 'Finds exact 1 matching row', passed: r.rows[0]?.c === 1, detail: 'count=' + r.rows[0]?.c },
];
return { passed: results.every((x) => x.passed), results };
`,
    },
  },
  {
    id: 'r2-force-rls',
    realmId: 'realm-2-data',
    branch: 1,
    tier: 3,
    x: 500,
    y: 530,
    requires: ['r2-dual-roles', 'r2-schema-constraints'],
    gameIcon: 'locked-fortress',
    title: 'FORCE ROW LEVEL SECURITY & SET LOCAL',
    subtitle: 'Fail-closed multi-tenant isolation enforced by Postgres itself',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 190,
    lore: 'One forgotten `WHERE tenant_id = ?` in a sprawling AI-generated join dumps every rival guild’s secrets into one response. FORCE RLS turns the engine itself into an unyielding warden.',
    engineeringWhy:
      'Use `ENABLE` AND `FORCE ROW LEVEL SECURITY` plus `current_setting(\'app.tenant_id\', true)` (returns NULL if unset -> 0 rows leaked, fail-closed!). Always scope with `SET LOCAL` inside a transaction so pooled connections never leak one tenant’s setting into the next request.',
    skillLabourTask:
      'Write a real-DB `scoping.int.test.ts` test verifying: (a) unset tenant returns 0 rows, (b) Tenant A cannot read/update/insert Tenant B rows, and (c) pooled reuse clears `SET LOCAL` after COMMIT.',
    docUrl: 'https://www.postgresql.org/docs/current/ddl-rowsecurity.html',
    docLabel: 'PostgreSQL Docs: Row Security Policies',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Seal BeaconCRM Deals with FORCE RLS',
      brief:
        'Enable AND **FORCE** Row Level Security on `deals`. Create a `FOR ALL` policy `deals_tenant_isolation` (with BOTH `USING` and `WITH CHECK`!) matching `tenant_id = current_setting(\'app.tenant_id\', true)`. Create `app_user` (`LOGIN NOSUPERUSER NOBYPASSRLS`) and grant `SELECT, INSERT, UPDATE, DELETE` on `deals` so tenant isolation fails closed when `app.tenant_id` is unset.',
      seedSql: `CREATE TABLE deals (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  title TEXT NOT NULL
);
INSERT INTO deals (tenant_id, title) VALUES
  ('tenant-a', 'Nordic Forge'),
  ('tenant-a', 'Midgard Tools'),
  ('tenant-b', 'Asgard Cloud');
`,
      starterCode: `-- BUG: missing FORCE, missing WITH CHECK, and missing missing_ok=true!
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;
CREATE POLICY deals_open ON deals FOR SELECT USING (true);
`,
      solutionCode: `CREATE ROLE app_user LOGIN NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON deals TO app_user;
GRANT USAGE, SELECT ON SEQUENCE deals_id_seq TO app_user;

DROP POLICY IF EXISTS deals_open ON deals;
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE deals FORCE ROW LEVEL SECURITY;

CREATE POLICY deals_tenant_isolation ON deals
  FOR ALL
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));
`,
      hint: 'Remember: `ENABLE` + `FORCE ROW LEVEL SECURITY`, `USING (...)` guards reads/updates/deletes, `WITH CHECK (...)` guards forged inserts/updates, and the `, true` flag makes unset settings return NULL (0 rows) instead of throwing.',
      validatorJs: `
const results = [];
const cls = await db.query("SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = 'deals'");
results.push({ name: 'ENABLE + FORCE RLS active on deals', passed: Boolean(cls.rows[0]?.relrowsecurity && cls.rows[0]?.relforcerowsecurity), detail: JSON.stringify(cls.rows[0]) });
const pol = await db.query("SELECT cmd, qual, with_check FROM pg_policies WHERE tablename = 'deals'");
const p = pol.rows[0];
const usesSetting = /current_setting\\('app\\.tenant_id'(?:::text)?,\\s*true\\)/i;
results.push({ name: 'Policy has USING + WITH CHECK with fail-closed current_setting', passed: Boolean(p && p.cmd === 'ALL' && usesSetting.test(p.qual || '') && usesSetting.test(p.with_check || '')), detail: JSON.stringify(pol.rows) });
try {
  await db.exec("BEGIN; SET LOCAL ROLE app_user;");
  const unset = await db.query("SELECT count(*)::int AS c FROM deals");
  await db.exec("SELECT set_config('app.tenant_id', 'tenant-a', true);");
  const ta = await db.query("SELECT count(*)::int AS c FROM deals");
  let spoofBlocked = false;
  try {
    await db.exec("SAVEPOINT sp; INSERT INTO deals (tenant_id, title) VALUES ('tenant-b', 'Spoof');");
  } catch {
    await db.exec("ROLLBACK TO SAVEPOINT sp;");
    spoofBlocked = true;
  }
  await db.exec("COMMIT;");
  results.push({ name: 'Unset tenant fails closed (0 rows) & tenant-a sees 2 rows', passed: unset.rows[0].c === 0 && ta.rows[0].c === 2, detail: 'unset=' + unset.rows[0].c + ' tenant-a=' + ta.rows[0].c });
  results.push({ name: 'WITH CHECK blocks cross-tenant INSERT spoof', passed: spoofBlocked, detail: spoofBlocked ? 'Spoofed tenant-b insert refused!' : 'Cross-tenant insert succeeded!' });
} catch (e) {
  try { await db.exec("ROLLBACK;"); } catch {}
  results.push({ name: 'Runtime app_user RLS enforcement check', passed: false, detail: e.message });
}
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why is `SET app.tenant_id = ...` (without `LOCAL`) catastrophic behind PgBouncer transaction pooling?',
      mustCoverConcepts: [
        'Session-level `SET` persists on the pooled backend connection after the request finishes',
        'The next request for a different tenant inherits the previous tenant’s `app.tenant_id` (cross-tenant data breach)',
        '`SET LOCAL` automatically clears when the transaction commits or rolls back',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Enable & FORCE RLS on `contacts` supporting both `tenant_id` AND `department_id`: `tenant_id = current_setting(\'app.tenant_id\', true) AND department_id = current_setting(\'app.dept_id\', true)` with both `USING` and `WITH CHECK` clauses, plus non-bypass `app_user`.',
      starterCode: `CREATE TABLE contacts (id BIGSERIAL PRIMARY KEY, tenant_id TEXT NOT NULL, department_id TEXT NOT NULL, name TEXT NOT NULL);\n`,
      solutionCode: `CREATE TABLE contacts (id BIGSERIAL PRIMARY KEY, tenant_id TEXT NOT NULL, department_id TEXT NOT NULL, name TEXT NOT NULL);\nCREATE ROLE app_user LOGIN NOSUPERUSER NOBYPASSRLS;\nGRANT USAGE ON SCHEMA public TO app_user;\nGRANT SELECT, INSERT, UPDATE, DELETE ON contacts TO app_user;\nALTER TABLE contacts ENABLE ROW LEVEL SECURITY;\nALTER TABLE contacts FORCE ROW LEVEL SECURITY;\nCREATE POLICY contacts_scope ON contacts FOR ALL USING (tenant_id = current_setting('app.tenant_id', true) AND department_id = current_setting('app.dept_id', true)) WITH CHECK (tenant_id = current_setting('app.tenant_id', true) AND department_id = current_setting('app.dept_id', true));\n`,
      validatorJs: `
const cls = await db.query("SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = 'contacts'");
const pol = await db.query("SELECT qual, with_check FROM pg_policies WHERE tablename = 'contacts'");
const q = pol.rows[0]?.qual || '';
const w = pol.rows[0]?.with_check || '';
const hasBoth = (s) => /app\\.tenant_id'(?:::text)?,\\s*true/i.test(s) && /app\\.dept_id'(?:::text)?,\\s*true/i.test(s);
const results = [
  { name: 'FORCE RLS enabled', passed: Boolean(cls.rows[0]?.relrowsecurity && cls.rows[0]?.relforcerowsecurity), detail: JSON.stringify(cls.rows[0]) },
  { name: 'USING & WITH CHECK enforce tenant + dept', passed: hasBoth(q) && hasBoth(w), detail: 'qual=' + q },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r2-replication-lag',
    realmId: 'realm-2-data',
    branch: 2,
    tier: 3,
    x: 800,
    y: 530,
    requires: ['r2-cache-stampede'],
    gameIcon: 'raven',
    title: 'Read Replicas & Read-Your-Writes',
    subtitle: 'WAL streaming lag routing so users never save a deal and see it vanish',
    sourceTrack: 'roadmap-sh',
    discipline: 'sre-ops',
    xpReward: 190,
    lore: 'The scribe writes your triumph in the Primary hall, yet the raven carrying the copy to the Replica still flies through storm clouds. Route the author back to the Primary until the ink catches up.',
    engineeringWhy:
      'Asynchronous WAL replication typically lags 10ms–2s. Sending a user’s `GET /deals/:id` right after `POST /deals` to a lagging replica produces phantom "404 Not Found" bugs. Track per-user `lastWriteAt` (or LSN) and pin reads to Primary during the sticky window.',
    skillLabourTask:
      'Verify which endpoints in BeaconCRM can tolerate replica staleness (analytics exports) vs which MUST hit primary (writes, auth checks, immediately post-mutation reads).',
    docUrl: 'https://www.postgresql.org/docs/current/warm-standby.html',
    docLabel: 'PostgreSQL Docs: Log-Shipping & Streaming Replication',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Build a Read-Your-Own-Writes DB Router',
      brief:
        'Implement `selectDbPool(ctx)` where `ctx = { operation, userLastWriteMs, nowMs, replicaLagMs, stickyWindowMs, replicaHealthy }`. Route to `"primary"` if: `operation === "write"`, `operation === "critical-read"`, `!replicaHealthy`, `replicaLagMs > 500`, OR the user wrote within `stickyWindowMs` (`nowMs - userLastWriteMs < stickyWindowMs`). Otherwise return `"replica"`.',
      starterCode: `function selectDbPool(ctx) {
  // BUG: sends writes/fresh readers to lagging or unhealthy replicas!
  return 'replica';
}
`,
      solutionCode: `function selectDbPool(ctx) {
  if (ctx.operation === 'write' || ctx.operation === 'critical-read') return 'primary';
  if (!ctx.replicaHealthy) return 'primary';
  if (ctx.replicaLagMs > 500) return 'primary';
  if (typeof ctx.userLastWriteMs === 'number' && ctx.nowMs - ctx.userLastWriteMs < ctx.stickyWindowMs) {
    return 'primary';
  }
  return 'replica';
}
`,
      hint: 'Check all 5 safety gates before returning `"replica"`: writes, critical reads (auth/billing), unhealthy replica, lag > 500ms, and user write timestamp inside `stickyWindowMs`.',
      validatorJs: `
const fn = exports.selectDbPool;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define selectDbPool.' }] };
const base = { operation: 'read', userLastWriteMs: 0, nowMs: 10000, replicaLagMs: 40, stickyWindowMs: 3000, replicaHealthy: true };
const results = [
  { name: 'Normal stale-tolerant read uses replica', passed: fn(base) === 'replica', detail: 'Should offload reads to replica.' },
  { name: 'Writes always hit primary', passed: fn({ ...base, operation: 'write' }) === 'primary', detail: 'Replicas are read-only.' },
  { name: 'Fresh writer pinned to primary (RYOW)', passed: fn({ ...base, userLastWriteMs: 8500 }) === 'primary', detail: 'Prevents phantom 404 after save.' },
  { name: 'Excessive lag (>500ms) falls back to primary', passed: fn({ ...base, replicaLagMs: 1200 }) === 'primary', detail: 'Protects consistency during lag spikes.' },
  { name: 'Unhealthy replica & critical-read hit primary', passed: fn({ ...base, replicaHealthy: false }) === 'primary' && fn({ ...base, operation: 'critical-read' }) === 'primary', detail: 'Auth/billing/down replica must hit primary.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why is tracking a PostgreSQL WAL LSN (`pg_current_wal_lsn()` vs `pg_last_wal_replay_lsn()`) even stronger than a blind 3-second sticky window?',
      mustCoverConcepts: [
        'Under replication lag > 3s, a fixed timer still reads stale data; comparing LSN guarantees the replica has literally replayed that exact commit',
        'Synchronous replication eliminates lag at the cost of write latency and availability when the standby dies',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `hasReplicaCaughtUp(writeLsnHex, replayLsnHex)` comparing two Postgres LSN strings formatted like `"0/16B3748"` using `BigInt` (`segment * 2^32 + offset`), returning `true` when `replay >= write`.',
      starterCode: `function hasReplicaCaughtUp(writeLsn, replayLsn) { return false; }\n`,
      solutionCode: `function parseLsn(lsn) {\n  const [hi, lo] = String(lsn).split('/');\n  return (BigInt('0x' + hi) << 32n) + BigInt('0x' + lo);\n}\nfunction hasReplicaCaughtUp(writeLsn, replayLsn) {\n  return parseLsn(replayLsn) >= parseLsn(writeLsn);\n}\n`,
      validatorJs: `
const fn = exports.hasReplicaCaughtUp;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define hasReplicaCaughtUp.' }] };
const results = [
  { name: 'Same segment higher offset caught up', passed: fn('0/16B3748', '0/16B374A') === true, detail: 'Expected true.' },
  { name: 'Lagging offset not caught up', passed: fn('0/16B3748', '0/900000') === false, detail: 'String compare fails here; use BigInt!' },
  { name: 'Higher segment caught up', passed: fn('1/FFFFFFFF', '2/0') === true, detail: 'Expected true.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 4 ---
  {
    id: 'r2-kysely-trx',
    realmId: 'realm-2-data',
    branch: 0,
    tier: 4,
    x: 200,
    y: 730,
    requires: ['r2-explain-buffers', 'r2-acid-isolation'],
    gameIcon: 'gem-chain',
    title: 'Explicit withTrx & Zero N+1 CTEs',
    subtitle: 'Single-query set-based aggregations replacing N+1 loops inside transactions',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 220,
    lore: 'An N+1 loop fires a hundred tiny arrows across the fjord when a single CTE volley flattens the entire army in one round trip.',
    engineeringWhy:
      'ORMs and AI scaffolds love looping `for (const org of orgs) await db.select(...)`. Passing explicit `trx` handles through service methods and writing single set-based `LEFT JOIN` / `GROUP BY` / CTE queries eliminates round-trip bloat and partial-commit bugs.',
    skillLabourTask:
      'Refactor one N+1 endpoint in BeaconCRM (or work repo) into a single Kysely CTE/`leftJoin` + `jsonAgg`, asserting total SQL queries executed drops to `1`.',
    docUrl: 'https://kysely.dev/docs/examples/transactions/basic-transaction',
    docLabel: 'Kysely Official: Transactions & CTEs',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Kill the N+1 Dashboard Query with a Single View',
      brief:
        'Create view `v_rep_pipeline` returning ONE row per sales rep (`rep_id`, `rep_name`, `open_count`, `won_total_cents`) using `LEFT JOIN` + `COALESCE` so reps with zero deals still appear (never `INNER JOIN`!), counting only `stage IN (\'lead\', \'qualified\')` in `open_count` and summing `amount_cents` for `stage = \'won\'` in `won_total_cents`, ordered by `won_total_cents DESC, rep_id ASC`.',
      seedSql: `CREATE TABLE reps (id INT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE deals (id INT PRIMARY KEY, rep_id INT REFERENCES reps(id), stage TEXT NOT NULL, amount_cents BIGINT NOT NULL);
INSERT INTO reps VALUES (1, 'Kratos'), (2, 'Freya'), (3, 'Mimir');
INSERT INTO deals VALUES
  (10, 1, 'won', 50000),
  (11, 1, 'lead', 12000),
  (12, 2, 'won', 90000),
  (13, 2, 'won', 30000),
  (14, 2, 'lost', 99000),
  (15, 2, 'qualified', 45000);
`,
      starterCode: `-- BUG: INNER JOIN drops Mimir (0 deals) and mixes lost deals into won totals!
CREATE VIEW v_rep_pipeline AS
  SELECT r.id AS rep_id, r.name AS rep_name, count(d.id) AS open_count, sum(d.amount_cents) AS won_total_cents
  FROM reps r INNER JOIN deals d ON d.rep_id = r.id
  GROUP BY r.id, r.name;
`,
      solutionCode: `CREATE VIEW v_rep_pipeline AS
  SELECT
    r.id AS rep_id,
    r.name AS rep_name,
    COALESCE(COUNT(d.id) FILTER (WHERE d.stage IN ('lead', 'qualified')), 0)::int AS open_count,
    COALESCE(SUM(d.amount_cents) FILTER (WHERE d.stage = 'won'), 0)::bigint AS won_total_cents
  FROM reps r
  LEFT JOIN deals d ON d.rep_id = r.id
  GROUP BY r.id, r.name
  ORDER BY won_total_cents DESC, r.id ASC;
`,
      hint: 'Use `LEFT JOIN deals d ON d.rep_id = r.id`, Postgres `FILTER (WHERE ...)` aggregates, and `COALESCE(..., 0)` so zero-deal rep Mimir shows `0` instead of vanishing or returning `NULL`.',
      validatorJs: `
const rows = await db.query("SELECT rep_id, rep_name, open_count::int AS oc, won_total_cents::int AS wt FROM v_rep_pipeline");
const r = rows.rows;
const results = [
  { name: 'Includes zero-deal rep Mimir (3 rows total)', passed: r.length === 3 && r.some((x) => x.rep_name === 'Mimir'), detail: JSON.stringify(r) },
  { name: 'Ordered Freya (120000) -> Kratos (50000) -> Mimir (0)', passed: r[0]?.rep_name === 'Freya' && r[0]?.wt === 120000 && r[1]?.rep_name === 'Kratos' && r[1]?.wt === 50000 && r[2]?.rep_name === 'Mimir' && r[2]?.wt === 0, detail: JSON.stringify(r) },
  { name: 'open_count counts only lead/qualified (1,1,0)', passed: r[0]?.oc === 1 && r[1]?.oc === 1 && r[2]?.oc === 0, detail: JSON.stringify(r) },
];
return { passed: results.every((x) => x.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why must you NEVER run an HTTP webhook call or send an email while holding a database `withTrx` transaction open?',
      mustCoverConcepts: [
        'External network latency (1–30s) pins a scarce Postgres connection and holds row locks for the entire request',
        'A handful of slow webhooks drains the connection pool and causes cascading 503 outages',
        'Write an outbox row inside `withTrx`, commit immediately, and execute side effects post-commit',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Build view `v_top_deal_per_rep` using PostgreSQL `DISTINCT ON` or window function `ROW_NUMBER()` returning the single highest-value `won` deal per rep (`rep_id`, `deal_id`, `amount_cents`), breaking ties by lowest `deal_id`.',
      starterCode: `CREATE VIEW v_top_deal_per_rep AS SELECT rep_id, id AS deal_id, amount_cents FROM deals;\n`,
      solutionCode: `CREATE VIEW v_top_deal_per_rep AS\n  SELECT DISTINCT ON (rep_id) rep_id, id AS deal_id, amount_cents\n  FROM deals WHERE stage = 'won'\n  ORDER BY rep_id, amount_cents DESC, id ASC;\n`,
      validatorJs: `
const r = await db.query("SELECT rep_id, deal_id, amount_cents::int AS a FROM v_top_deal_per_rep ORDER BY rep_id");
const results = [
  { name: 'One winning deal per rep with won deals', passed: r.rows.length === 2 && r.rows[0].deal_id === 10 && r.rows[1].deal_id === 12, detail: JSON.stringify(r.rows) },
];
return { passed: results.every((x) => x.passed), results };
`,
    },
  },
  {
    id: 'r2-for-update-cascade',
    realmId: 'realm-2-data',
    branch: 1,
    tier: 4,
    x: 500,
    y: 730,
    requires: ['r2-force-rls'],
    gameIcon: 'crossed-chains',
    title: 'FOR UPDATE State-Machine Cascades',
    subtitle: 'Atomic deal close -> invoice -> audit log -> outbox job with lock ordering',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 220,
    lore: 'Lock Deal A then B in one hand, B then A in the other, and both warriors freeze in deadlock forever. Lock in strict ID order and cascade every state transition cleanly.',
    engineeringWhy:
      'Multi-table cascades (closing a deal creates an invoice, updates stage, and emits an outbox event) must guard illegal transitions (`won` cannot revert or double-invoice!) with `SELECT ... FOR UPDATE` and consistent lock ordering to avoid deadlocks.',
    skillLabourTask:
      'Diagram one multi-table state transition in BeaconCRM separating (1) refusal guards, (2) single-transaction writes under `FOR UPDATE`, and (3) post-commit outbox jobs.',
    docUrl: 'https://www.postgresql.org/docs/current/explicit-locking.html',
    docLabel: 'PostgreSQL Docs: Explicit Locking & Deadlocks',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Guard the Deal-Close Cascade in PL/pgSQL',
      brief:
        'Write a PostgreSQL function `close_deal(p_deal_id BIGINT)` returning `VOID` that: (1) locks the row with `SELECT stage, amount_cents, tenant_id ... FOR UPDATE`, (2) raises an exception if the deal is missing OR `stage <> \'qualified\'` (refuse `lead`, `lost`, or already `won`!), (3) updates `deals.stage = \'won\'`, (4) inserts into `invoices (deal_id, tenant_id, amount_cents)`, and (5) inserts into `outbox_events (event_type, payload_deal_id)` with `\'deal.won\'`.',
      seedSql: `CREATE TABLE deals (
  id BIGINT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  amount_cents BIGINT NOT NULL
);
CREATE TABLE invoices (
  id BIGSERIAL PRIMARY KEY,
  deal_id BIGINT UNIQUE NOT NULL REFERENCES deals(id),
  tenant_id TEXT NOT NULL,
  amount_cents BIGINT NOT NULL
);
CREATE TABLE outbox_events (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  payload_deal_id BIGINT NOT NULL
);
INSERT INTO deals VALUES
  (1, 't1', 'qualified', 75000),
  (2, 't1', 'lead', 10000),
  (3, 't1', 'won', 50000);
`,
      starterCode: `CREATE OR REPLACE FUNCTION close_deal(p_deal_id BIGINT) RETURNS VOID AS $$
BEGIN
  -- BUG: no FOR UPDATE lock, no state guard, no invoice/outbox cascade!
  UPDATE deals SET stage = 'won' WHERE id = p_deal_id;
END;
$$ LANGUAGE plpgsql;
`,
      solutionCode: `CREATE OR REPLACE FUNCTION close_deal(p_deal_id BIGINT) RETURNS VOID AS $$
DECLARE
  v_deal RECORD;
BEGIN
  SELECT id, tenant_id, stage, amount_cents INTO v_deal
  FROM deals WHERE id = p_deal_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'deal % not found', p_deal_id;
  END IF;
  IF v_deal.stage <> 'qualified' THEN
    RAISE EXCEPTION 'illegal transition from % to won', v_deal.stage;
  END IF;

  UPDATE deals SET stage = 'won' WHERE id = p_deal_id;
  INSERT INTO invoices (deal_id, tenant_id, amount_cents)
    VALUES (v_deal.id, v_deal.tenant_id, v_deal.amount_cents);
  INSERT INTO outbox_events (event_type, payload_deal_id)
    VALUES ('deal.won', v_deal.id);
END;
$$ LANGUAGE plpgsql;
`,
      hint: 'Lock the row with `SELECT ... INTO v_deal FROM deals WHERE id = p_deal_id FOR UPDATE;`, guard `IF NOT FOUND` and `IF v_deal.stage <> \'qualified\'`, then update `deals`, insert into `invoices`, and insert into `outbox_events`.',
      validatorJs: `
const results = [];
results.push({ name: 'Locks row with FOR UPDATE', passed: /FOR\\s+UPDATE/i.test(userSql), detail: 'Use SELECT ... FOR UPDATE before checking stage.' });
try {
  await db.exec("SELECT close_deal(2);");
  results.push({ name: 'Refuses illegal lead -> won transition', passed: false, detail: 'Lead deal closed illegally!' });
} catch {
  results.push({ name: 'Refuses illegal lead -> won transition', passed: true, detail: 'Blocked lead -> won.' });
}
try {
  await db.exec("SELECT close_deal(3);");
  results.push({ name: 'Refuses double-closing already won deal', passed: false, detail: 'Already won deal closed twice!' });
} catch {
  results.push({ name: 'Refuses double-closing already won deal', passed: true, detail: 'Blocked duplicate close.' });
}
try {
  await db.exec("SELECT close_deal(1);");
  const d = await db.query("SELECT stage FROM deals WHERE id = 1");
  const inv = await db.query("SELECT amount_cents::int AS a FROM invoices WHERE deal_id = 1");
  const ob = await db.query("SELECT event_type FROM outbox_events WHERE payload_deal_id = 1");
  results.push({ name: 'Cascades qualified -> won + invoice + outbox', passed: d.rows[0]?.stage === 'won' && inv.rows[0]?.a === 75000 && ob.rows[0]?.event_type === 'deal.won', detail: JSON.stringify({ d: d.rows, inv: inv.rows, ob: ob.rows }) });
} catch (e) {
  results.push({ name: 'Cascades qualified -> won + invoice + outbox', passed: false, detail: e.message });
}
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'How do you prevent deadlocks when two concurrent transactions each need `FOR UPDATE` locks on two deal rows `[dealA, dealB]`?',
      mustCoverConcepts: [
        'Always sort lock target IDs ascending (`ORDER BY id ASC` or sorted array) before issuing `FOR UPDATE`',
        'Consistent lock ordering breaks the circular-wait condition required for deadlocks',
        'Keep a bounded `lock_timeout` (e.g. `2s`) so stalled waiters fail fast instead of exhausting pools',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Write `transfer_accounts(p_from BIGINT, p_to BIGINT, p_amt BIGINT)` locking the two rows in `accounts` in strict ascending ID order (`WHERE id IN (p_from, p_to) ORDER BY id FOR UPDATE`) before refusing insufficient balance and updating both.',
      starterCode: `CREATE TABLE accounts (id BIGINT PRIMARY KEY, balance BIGINT NOT NULL);\nINSERT INTO accounts VALUES (1, 100), (2, 100);\nCREATE OR REPLACE FUNCTION transfer_accounts(p_from BIGINT, p_to BIGINT, p_amt BIGINT) RETURNS VOID AS $$ BEGIN END; $$ LANGUAGE plpgsql;\n`,
      solutionCode: `CREATE TABLE accounts (id BIGINT PRIMARY KEY, balance BIGINT NOT NULL);\nINSERT INTO accounts VALUES (1, 100), (2, 100);\nCREATE OR REPLACE FUNCTION transfer_accounts(p_from BIGINT, p_to BIGINT, p_amt BIGINT) RETURNS VOID AS $$\nDECLARE\n  v_bal BIGINT;\nBEGIN\n  PERFORM id FROM accounts WHERE id IN (p_from, p_to) ORDER BY id FOR UPDATE;\n  SELECT balance INTO v_bal FROM accounts WHERE id = p_from;\n  IF v_bal IS NULL OR v_bal < p_amt THEN RAISE EXCEPTION 'insufficient funds'; END IF;\n  UPDATE accounts SET balance = balance - p_amt WHERE id = p_from;\n  UPDATE accounts SET balance = balance + p_amt WHERE id = p_to;\nEND;\n$$ LANGUAGE plpgsql;\n`,
      validatorJs: `
const results = [];
results.push({ name: 'Locks in deterministic ORDER BY id FOR UPDATE', passed: /ORDER\\s+BY\\s+id\\s+FOR\\s+UPDATE/i.test(userSql), detail: 'Must order locks by id ascending.' });
try { await db.exec("SELECT transfer_accounts(2, 1, 9999);"); results.push({ name: 'Rejects overdraft', passed: false, detail: 'Overdraft succeeded' }); } catch { results.push({ name: 'Rejects overdraft', passed: true, detail: 'OK' }); }
try {
  await db.exec("SELECT transfer_accounts(2, 1, 40);");
  const r = await db.query("SELECT id, balance::int AS b FROM accounts ORDER BY id");
  results.push({ name: 'Moves 40 from id=2 to id=1', passed: r.rows[0].b === 140 && r.rows[1].b === 60, detail: JSON.stringify(r.rows) });
} catch (e) { results.push({ name: 'Moves 40 from id=2 to id=1', passed: false, detail: e.message }); }
return { passed: results.every((x) => x.passed), results };
`,
    },
  },
  {
    id: 'r2-sharding-cap',
    realmId: 'realm-2-data',
    branch: 2,
    tier: 4,
    x: 800,
    y: 730,
    requires: ['r2-replication-lag'],
    gameIcon: 'split-arrows',
    title: 'Partitioning, Sharding & CAP / PACELC',
    subtitle: 'Declarative RANGE partitioning in Postgres & hot-shard key awareness',
    sourceTrack: 'roadmap-sh',
    discipline: 'sre-ops',
    xpReward: 220,
    lore: 'When a single ledger swells past ten billion runes, VACUUM groans and index trees drown. Split time into cleanly pruned shards — and drop last year’s tomb in a heartbeat.',
    engineeringWhy:
      'Before reaching for complex cross-node sharding, declarative PostgreSQL partitioning (`PARTITION BY RANGE (created_at)`) keeps indexes tiny in RAM and makes retention purges an instant `DROP TABLE` instead of a WAL-bloating `DELETE`. Choose shard keys carefully to avoid cross-shard joins and hot tenants.',
    skillLabourTask:
      'Write a 10-line ADR note explaining whether BeaconCRM needs partitioning now (>50M audit rows) or premature sharding, naming the chosen partition key and retention purge plan.',
    docUrl: 'https://www.postgresql.org/docs/current/ddl-partitioning.html',
    docLabel: 'PostgreSQL Docs: Table Partitioning',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Partition Telemetry Logs by Month',
      brief:
        'Create partitioned table `telemetry_logs` (`id BIGINT NOT NULL`, `tenant_id TEXT NOT NULL`, `created_at TIMESTAMPTZ NOT NULL`, `payload TEXT`) with `PARTITION BY RANGE (created_at)`. Create partitions `telemetry_logs_2025_04` (`2025-04-01Z` to `2025-05-01Z`), `telemetry_logs_2025_05` (`2025-05-01Z` to `2025-06-01Z`), and a `DEFAULT` partition `telemetry_logs_default`. Insert one May row.',
      seedSql: `-- Create the partitioned parent table and child partitions\n`,
      starterCode: `CREATE TABLE telemetry_logs (
  id BIGINT NOT NULL,
  tenant_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  payload TEXT
);
`,
      solutionCode: `CREATE TABLE telemetry_logs (
  id BIGINT NOT NULL,
  tenant_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  payload TEXT
) PARTITION BY RANGE (created_at);

CREATE TABLE telemetry_logs_2025_04 PARTITION OF telemetry_logs
  FOR VALUES FROM ('2025-04-01 00:00:00Z') TO ('2025-05-01 00:00:00Z');
CREATE TABLE telemetry_logs_2025_05 PARTITION OF telemetry_logs
  FOR VALUES FROM ('2025-05-01 00:00:00Z') TO ('2025-06-01 00:00:00Z');
CREATE TABLE telemetry_logs_default PARTITION OF telemetry_logs DEFAULT;

INSERT INTO telemetry_logs VALUES (1, 't1', '2025-05-12 08:00:00Z', 'ok');
`,
      hint: 'Add `PARTITION BY RANGE (created_at)` to `CREATE TABLE`, then create partitions using `FOR VALUES FROM (...) TO (...)` plus a `DEFAULT` fallback partition.',
      validatorJs: `
const results = [];
const p = await db.query("SELECT relkind FROM pg_class WHERE relname = 'telemetry_logs'");
results.push({ name: 'Parent is declarative partitioned table (relkind=p)', passed: p.rows[0]?.relkind === 'p', detail: JSON.stringify(p.rows) });
const parts = await db.query("SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid JOIN pg_class parent ON parent.oid = i.inhparent WHERE parent.relname = 'telemetry_logs' ORDER BY c.relname");
const names = parts.rows.map((r) => r.relname);
results.push({ name: 'Has April, May & DEFAULT partitions', passed: names.includes('telemetry_logs_2025_04') && names.includes('telemetry_logs_2025_05') && names.includes('telemetry_logs_default'), detail: names.join(', ') });
try {
  await db.exec("INSERT INTO telemetry_logs VALUES (2, 't1', '2025-04-15 00:00:00Z', 'apr')");
  const may = await db.query("SELECT count(*)::int AS c FROM telemetry_logs_2025_05");
  const apr = await db.query("SELECT count(*)::int AS c FROM telemetry_logs_2025_04");
  results.push({ name: 'Rows route strictly into matching month partitions', passed: may.rows[0].c === 1 && apr.rows[0].c === 1, detail: 'may=' + may.rows[0].c + ' apr=' + apr.rows[0].c });
} catch (e) {
  results.push({ name: 'Rows route strictly into matching month partitions', passed: false, detail: e.message });
}
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Under PACELC, how does a Dynamo-style AP store differ from Postgres/Spanner (CP) during *normal* operation when there is no network partition?',
      mustCoverConcepts: [
        'CAP only triggers during a network partition (P); PACELC also asks Else (normal ops): trade Latency (L) vs Consistency (C)',
        'AP/EL systems skip cross-region quorum sync for lower latency; CP/EC systems pay extra RTT for strong consistency',
        'Sharding by `tenant_id` keeps queries single-shard but risks hot celebrity tenants',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Partition `tenant_records` (`id BIGINT NOT NULL`, `tenant_id TEXT NOT NULL`) using `PARTITION BY HASH (tenant_id)` with 2 hash partitions (`MODULUS 2, REMAINDER 0` and `REMAINDER 1`) and insert 4 distinct tenants.',
      starterCode: `SELECT 1;\n`,
      solutionCode: `CREATE TABLE tenant_records (id BIGINT NOT NULL, tenant_id TEXT NOT NULL) PARTITION BY HASH (tenant_id);\nCREATE TABLE tenant_records_p0 PARTITION OF tenant_records FOR VALUES WITH (MODULUS 2, REMAINDER 0);\nCREATE TABLE tenant_records_p1 PARTITION OF tenant_records FOR VALUES WITH (MODULUS 2, REMAINDER 1);\nINSERT INTO tenant_records VALUES (1,'a'),(2,'b'),(3,'c'),(4,'d');\n`,
      validatorJs: `
const p = await db.query("SELECT relkind FROM pg_class WHERE relname = 'tenant_records'");
const tot = await db.query("SELECT count(*)::int AS c FROM tenant_records");
const results = [
  { name: 'Hash partitioned table created', passed: p.rows[0]?.relkind === 'p', detail: JSON.stringify(p.rows) },
  { name: 'Routes 4 rows across MODULUS 2 partitions', passed: tot.rows[0]?.c === 4 && /MODULUS\\s+2/i.test(userSql) && /REMAINDER\\s+0/i.test(userSql) && /REMAINDER\\s+1/i.test(userSql), detail: 'rows=' + tot.rows[0]?.c },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 5 Convergence & Keystone ---
  {
    id: 'r2-definer-views',
    realmId: 'realm-2-data',
    branch: 0,
    tier: 5,
    x: 340,
    y: 930,
    requires: ['r2-kysely-trx', 'r2-for-update-cascade'],
    gameIcon: 'eye-shield',
    title: 'Narrow SECURITY DEFINER Views',
    subtitle: 'Safe cross-department colleague directories without exposing PII columns',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 340,
    lore: 'Sometimes two departments must see a fellow warrior’s name without unlocking their treasury or blood-oath secrets. Carve a razor-thin window through the RLS fortress — never knock down the wall.',
    engineeringWhy:
      'In Postgres, views default to running with the **view owner’s** permissions (equivalent to `SECURITY DEFINER`, unlike `security_invoker = true`). By exposing *only* non-PII columns (`id`, `display_name`, `department`) via a narrow owner-privileged view filtered strictly to `tenant_id = current_setting(...)`, `app_user` can resolve assignees safely without relaxing table-level FORCE RLS.',
    skillLabourTask:
      'Audit every view and `SECURITY DEFINER` function in BeaconCRM or your work DB: confirm zero `SELECT *`, explicit `SET search_path = public, pg_temp` on functions, and zero leaked PII/hash columns.',
    docUrl: 'https://www.postgresql.org/docs/current/sql-createview.html',
    docLabel: 'PostgreSQL Docs: CREATE VIEW & security_invoker',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Expose Safe Colleague Directory Without PII Leak',
      brief:
        'Table `employees` has `FORCE RLS` scoping rows to `department_id` AND contains secret `salary_cents` and `password_hash`. Create a narrow view `v_colleague_directory` (owner-privileged, NOT `security_invoker = true`) projecting ONLY `id`, `display_name`, `department_id`, filtered strictly by `tenant_id = current_setting(\'app.tenant_id\', true)` and `is_active = true`. Grant `SELECT` on `v_colleague_directory` (NOT `employees`) to `app_user`.',
      seedSql: `CREATE ROLE app_user LOGIN NOSUPERUSER NOBYPASSRLS;
CREATE TABLE employees (
  id INT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  salary_cents BIGINT NOT NULL,
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true
);
INSERT INTO employees VALUES
  (1, 't1', 'sales', 'Freya', 18000000, 'argon2$secret1', true),
  (2, 't1', 'eng',   'Mimir', 21000000, 'argon2$secret2', true),
  (3, 't1', 'eng',   'Brok',  15000000, 'argon2$secret3', false),
  (4, 't2', 'eng',   'Odin',  99000000, 'argon2$secret4', true);
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees FORCE ROW LEVEL SECURITY;
CREATE POLICY emp_dept_scope ON employees FOR ALL
  USING (tenant_id = current_setting('app.tenant_id', true) AND department_id = current_setting('app.dept_id', true));
GRANT USAGE ON SCHEMA public TO app_user;
`,
      starterCode: `-- BUG: leaks salary_cents & password_hash via SELECT *, and forgets tenant_id filter!
CREATE VIEW v_colleague_directory AS
  SELECT * FROM employees;
GRANT SELECT ON v_colleague_directory TO app_user;
`,
      solutionCode: `CREATE VIEW v_colleague_directory AS
  SELECT id, display_name, department_id
  FROM employees
  WHERE tenant_id = current_setting('app.tenant_id', true)
    AND is_active = true;

GRANT SELECT ON v_colleague_directory TO app_user;
`,
      hint: 'Project ONLY `id, display_name, department_id`, filter `tenant_id = current_setting(\'app.tenant_id\', true) AND is_active = true`, keep default owner execution (no `security_invoker = true`), and grant `SELECT` only on the view.',
      validatorJs: `
const results = [];
const cols = await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'v_colleague_directory' ORDER BY column_name");
const colNames = cols.rows.map((c) => c.column_name);
const noSecrets = !colNames.includes('salary_cents') && !colNames.includes('password_hash');
results.push({ name: 'Projects ONLY id, display_name, department_id (no PII)', passed: noSecrets && colNames.length === 3 && colNames.includes('display_name') && colNames.includes('department_id'), detail: 'Columns: ' + colNames.join(', ') });
try {
  await db.exec("BEGIN; SET LOCAL ROLE app_user;");
  const unset = await db.query("SELECT count(*)::int AS c FROM v_colleague_directory");
  await db.exec("SELECT set_config('app.tenant_id', 't1', true); SELECT set_config('app.dept_id', 'sales', true);");
  const seen = await db.query("SELECT display_name FROM v_colleague_directory ORDER BY display_name");
  let baseBlocked = false;
  try { await db.exec("SAVEPOINT s; SELECT salary_cents FROM employees;"); } catch { await db.exec("ROLLBACK TO SAVEPOINT s;"); baseBlocked = true; }
  await db.exec("COMMIT;");
  const names = seen.rows.map((r) => r.display_name);
  results.push({ name: 'Unset tenant fails closed (0 rows)', passed: unset.rows[0].c === 0, detail: 'unset=' + unset.rows[0].c });
  results.push({ name: 'Shows active t1 colleagues (Freya, Mimir only)', passed: names.length === 2 && names[0] === 'Freya' && names[1] === 'Mimir', detail: 'Got: ' + names.join(', ') });
  results.push({ name: 'Base table employees remains inaccessible', passed: baseBlocked, detail: baseBlocked ? 'Zero direct access to PII table.' : 'app_user read employees directly!' });
} catch (e) {
  try { await db.exec("ROLLBACK;"); } catch {}
  results.push({ name: 'Runtime app_user view check', passed: false, detail: e.message });
}
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'What critical security risk exists in a `SECURITY DEFINER` PostgreSQL function if you omit `SET search_path = public, pg_temp`?',
      mustCoverConcepts: [
        'A caller can shadow tables/functions inside a writable schema earlier on their `search_path`, hijacking execution under the definer’s elevated privileges',
        'Pin `SET search_path = pg_catalog, public` or schema-qualify every object',
        'Explicitly filter tenant inside owner-privileged views because the owner bypasses RLS',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Write a hardened `SECURITY DEFINER` function `lookup_tenant_slug(p_id INT)` returning `TEXT` with `SET search_path = public, pg_temp` that projects only `slug` from `tenants WHERE id = p_id AND is_public = true` and revokes `EXECUTE` from `PUBLIC`.',
      starterCode: `CREATE TABLE tenants (id INT PRIMARY KEY, slug TEXT NOT NULL, is_public BOOLEAN NOT NULL DEFAULT false);\nINSERT INTO tenants VALUES (1, 'nordic', true), (2, 'secret', false);\nCREATE FUNCTION lookup_tenant_slug(p_id INT) RETURNS TEXT AS $$ SELECT slug FROM tenants WHERE id = p_id; $$ LANGUAGE sql SECURITY DEFINER;\n`,
      solutionCode: `CREATE TABLE tenants (id INT PRIMARY KEY, slug TEXT NOT NULL, is_public BOOLEAN NOT NULL DEFAULT false);\nINSERT INTO tenants VALUES (1, 'nordic', true), (2, 'secret', false);\nCREATE FUNCTION lookup_tenant_slug(p_id INT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$ SELECT slug FROM public.tenants WHERE id = p_id AND is_public = true; $$;\nREVOKE EXECUTE ON FUNCTION lookup_tenant_slug(INT) FROM PUBLIC;\n`,
      validatorJs: `
const fn = await db.query("SELECT prosecdef, proconfig FROM pg_proc WHERE proname = 'lookup_tenant_slug'");
const r = fn.rows[0];
const results = [
  { name: 'SECURITY DEFINER with pinned search_path', passed: Boolean(r?.prosecdef && (r.proconfig || []).some((c) => /search_path=/.test(c))), detail: JSON.stringify(r) },
  { name: 'Revoked PUBLIC execute', passed: /REVOKE\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+lookup_tenant_slug/i.test(userSql), detail: 'Revoke EXECUTE from PUBLIC.' },
  { name: 'Filters is_public = true', passed: /is_public\\s*=\\s*true/i.test(userSql), detail: 'Only return public slugs.' },
];
return { passed: results.every((x) => x.passed), results };
`,
    },
  },
  {
    id: 'r2-keystone-vault',
    realmId: 'realm-2-data',
    branch: 2,
    tier: 5,
    x: 660,
    y: 930,
    requires: ['r2-for-update-cascade', 'r2-sharding-cap'],
    gameIcon: 'locked-chest',
    title: 'Keystone · Warden of the Iron Ledger',
    subtitle: 'Schema constraints + composite keyset index + FORCE RLS + non-bypass role',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 420,
    lore: 'He who binds constraints, B-Tree cursors, FORCE RLS, and least-privilege roles into one unbroken vault holds the Leviathan itself in chains.',
    engineeringWhy:
      'Production data layers never rely on one lone safeguard. Combine CHECK constraints, partial unique indexes, composite cursor indexes, FORCE RLS with fail-closed `current_setting`, and a `NOBYPASSRLS` runtime role into a single verifiable migration.',
    skillLabourTask:
      'Run this Keystone checklist against every new table migration you ship in BeaconCRM or at work before merging a PR.',
    docUrl: 'https://www.postgresql.org/docs/current/ddl.html',
    docLabel: 'PostgreSQL Docs: Data Definition Complete Guide',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Forge the Complete Multi-Tenant Vault Migration',
      brief:
        'Author the complete `vault_deals` migration: (1) role `app_user` (`LOGIN NOSUPERUSER NOBYPASSRLS`), (2) table `vault_deals` (`id BIGSERIAL PRIMARY KEY`, `tenant_id TEXT NOT NULL`, `code TEXT NOT NULL`, `amount_cents BIGINT NOT NULL CHECK (amount_cents > 0)`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `deleted_at TIMESTAMPTZ NULL`), (3) partial unique index on `(tenant_id, lower(code)) WHERE deleted_at IS NULL`, (4) composite cursor index `(tenant_id, created_at DESC, id DESC)`, and (5) `ENABLE` + `FORCE ROW LEVEL SECURITY` with `FOR ALL` policy checking `tenant_id = current_setting(\'app.tenant_id\', true)`.',
      seedSql: `-- Author the full production-hardened vault_deals migration from scratch\n`,
      starterCode: `CREATE TABLE vault_deals (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  amount_cents BIGINT NOT NULL
);
`,
      solutionCode: `CREATE ROLE app_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE TABLE vault_deals (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE UNIQUE INDEX uq_vault_deals_code_active
  ON vault_deals (tenant_id, lower(code))
  WHERE deleted_at IS NULL;
CREATE INDEX idx_vault_deals_cursor
  ON vault_deals (tenant_id, created_at DESC, id DESC);
ALTER TABLE vault_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_deals FORCE ROW LEVEL SECURITY;
CREATE POLICY vault_deals_isolation ON vault_deals
  FOR ALL
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON vault_deals TO app_user;
GRANT USAGE, SELECT ON SEQUENCE vault_deals_id_seq TO app_user;
`,
      hint: 'Combine all 5 pillars: non-bypass `app_user`, `CHECK (amount_cents > 0)`, partial unique index `WHERE deleted_at IS NULL`, composite `(tenant_id, created_at DESC, id DESC)` index, and `FORCE RLS` with `USING` + `WITH CHECK`.',
      validatorJs: `
const results = [];
const role = await db.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'app_user'");
results.push({ name: 'Least-privilege app_user (no bypass/super)', passed: Boolean(role.rows[0] && !role.rows[0].rolsuper && !role.rows[0].rolbypassrls), detail: JSON.stringify(role.rows) });
const cls = await db.query("SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = 'vault_deals'");
results.push({ name: 'ENABLE + FORCE RLS active', passed: Boolean(cls.rows[0]?.relrowsecurity && cls.rows[0]?.relforcerowsecurity), detail: JSON.stringify(cls.rows) });
const idx = await db.query("SELECT indexdef FROM pg_indexes WHERE tablename = 'vault_deals'");
const defs = idx.rows.map((r) => r.indexdef).join(' | ');
results.push({ name: 'Partial unique & composite cursor indexes present', passed: /UNIQUE INDEX.*WHERE.*deleted_at IS NULL/i.test(defs) && /created_at DESC,\\s*id DESC/i.test(defs), detail: defs });
try {
  await db.exec("BEGIN; SET LOCAL ROLE app_user; SELECT set_config('app.tenant_id', 't1', true); INSERT INTO vault_deals (tenant_id, code, amount_cents) VALUES ('t1', 'D-1', 5000); COMMIT;");
  results.push({ name: 'app_user inserts own tenant row', passed: true, detail: 'Inserted D-1 for t1.' });
} catch (e) {
  try { await db.exec("ROLLBACK;"); } catch {}
  results.push({ name: 'app_user inserts own tenant row', passed: false, detail: e.message });
}
try {
  await db.exec("BEGIN; SET LOCAL ROLE app_user; SELECT set_config('app.tenant_id', 't1', true); INSERT INTO vault_deals (tenant_id, code, amount_cents) VALUES ('t2', 'SPOOF', 5000); COMMIT;");
  results.push({ name: 'Blocks cross-tenant spoof insert', passed: false, detail: 'Tenant spoof succeeded!' });
} catch {
  try { await db.exec("ROLLBACK;"); } catch {}
  results.push({ name: 'Blocks cross-tenant spoof insert', passed: true, detail: 'RLS WITH CHECK blocked spoof.' });
}
try {
  await db.exec("INSERT INTO vault_deals (tenant_id, code, amount_cents) VALUES ('t1', 'NEG', -1)");
  results.push({ name: 'CHECK rejects amount_cents <= 0', passed: false, detail: 'Negative amount allowed!' });
} catch {
  results.push({ name: 'CHECK rejects amount_cents <= 0', passed: true, detail: 'CHECK enforced.' });
}
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Name the exact three bugs an AI code generator most often ships when asked to "add multi-tenant RLS to a Postgres table".',
      mustCoverConcepts: [
        'Forgetting `FORCE ROW LEVEL SECURITY` (owner bypasses policy)',
        'Omitting `WITH CHECK` (allows cross-tenant INSERT/UPDATE spoofing)',
        'Calling `current_setting(\'app.tenant_id\')` without `, true` or using session `SET` instead of `SET LOCAL`',
      ],
    },
    goldChallenge: {
      timeLimitSec: 300,
      prompt: 'Create an immutable append-only `ledger_audit` table guarded by a `BEFORE UPDATE OR DELETE` trigger raising an exception (`RAISE EXCEPTION \'ledger_audit is append-only\'`), plus `CHECK (delta_cents <> 0)`.',
      starterCode: `CREATE TABLE ledger_audit (id BIGSERIAL PRIMARY KEY, delta_cents BIGINT NOT NULL);\n`,
      solutionCode: `CREATE TABLE ledger_audit (id BIGSERIAL PRIMARY KEY, delta_cents BIGINT NOT NULL CHECK (delta_cents <> 0));\nCREATE FUNCTION forbid_ledger_mutation() RETURNS TRIGGER AS $$ BEGIN RAISE EXCEPTION 'ledger_audit is append-only'; END; $$ LANGUAGE plpgsql;\nCREATE TRIGGER trg_ledger_immutable BEFORE UPDATE OR DELETE ON ledger_audit FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();\n`,
      validatorJs: `
const results = [];
await db.exec("INSERT INTO ledger_audit (delta_cents) VALUES (100)");
try { await db.exec("UPDATE ledger_audit SET delta_cents = 1"); results.push({ name: 'Blocks UPDATE on ledger', passed: false, detail: 'UPDATE succeeded!' }); } catch { results.push({ name: 'Blocks UPDATE on ledger', passed: true, detail: 'Blocked.' }); }
try { await db.exec("DELETE FROM ledger_audit"); results.push({ name: 'Blocks DELETE on ledger', passed: false, detail: 'DELETE succeeded!' }); } catch { results.push({ name: 'Blocks DELETE on ledger', passed: true, detail: 'Blocked.' }); }
try { await db.exec("INSERT INTO ledger_audit (delta_cents) VALUES (0)"); results.push({ name: 'Rejects zero delta', passed: false, detail: '0 allowed!' }); } catch { results.push({ name: 'Rejects zero delta', passed: true, detail: 'Rejected.' }); }
return { passed: results.every((x) => x.passed), results };
`,
    },
  },

  // =========================================================================
  // REALM III — APIS, SECURITY & DISTRIBUTED MESSAGING (14 NODES)
  // Branches: 0 = CONTRACTS & REALTIME | 1 = AUTH & OWASP WARDS | 2 = OUTBOX, KAFKA & DDD
  // =========================================================================

  // --- Tier 1 Open Roots ---
  {
    id: 'r3-dto-rfc9457',
    realmId: 'realm-3-apis',
    branch: 0,
    tier: 1,
    x: 200,
    y: 130,
    requires: [],
    gameIcon: 'contract',
    title: 'DTO Narrowing & RFC 9457 Errors',
    subtitle: 'Explicit allowlist parsing & machine-readable application/problem+json',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 130,
    lore: 'Never pour raw req.body straight into the ledger — an attacker will slip `role: "admin"` inside the envelope. Narrow every field at the gate and answer failures with crisp RFC 9457 runes.',
    engineeringWhy:
      'Trusting `req.body as CreateDealDto` skips runtime validation and enables mass-assignment exploits. Returning consistent RFC 9457 Problem Details (`type`, `title`, `status`, `detail`, `instance`, `errors`) gives React and SDK clients reliable error handling without leaking stack traces.',
    skillLabourTask:
      'Replace one ad-hoc `{ error: msg }` response and unchecked body cast in BeaconCRM with explicit allowlist DTO parsing + an RFC 9457 `application/problem+json` response helper.',
    docUrl: 'https://www.rfc-editor.org/rfc/rfc9457',
    docLabel: 'RFC 9457: Problem Details for HTTP APIs',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Parse Deal DTO & Emit RFC 9457 Problem Details',
      brief:
        'Implement `parseCreateDeal(raw)` returning EITHER `{ ok: true, data: { title, amountCents, stage } }` (stripping unknown fields like `tenantId`, `role`, `id`! `title` trimmed 2–120 chars, `amountCents` safe positive integer, `stage` in `["lead","qualified"]` defaulting to `"lead"`), OR `{ ok: false, problem: { type, title, status: 422, detail, errors } }` following RFC 9457.',
      starterCode: `function parseCreateDeal(raw) {
  // BUG: trusts raw object blindly (mass assignment!) and skips RFC 9457 shape
  return { ok: true, data: raw };
}
`,
      solutionCode: `function parseCreateDeal(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      problem: {
        type: 'https://beaconcrm.dev/probs/invalid-body',
        title: 'Invalid Deal Payload',
        status: 422,
        detail: 'Request body must be a JSON object.',
        errors: [{ field: 'body', message: 'Expected object' }],
      },
    };
  }
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (title.length < 2 || title.length > 120) {
    errors.push({ field: 'title', message: 'Must be 2..120 characters' });
  }
  const amountCents = raw.amountCents;
  if (typeof amountCents !== 'number' || !Number.isInteger(amountCents) || amountCents <= 0) {
    errors.push({ field: 'amountCents', message: 'Must be a positive integer' });
  }
  const stage = raw.stage === undefined ? 'lead' : raw.stage;
  if (stage !== 'lead' && stage !== 'qualified') {
    errors.push({ field: 'stage', message: 'Allowed values: lead, qualified' });
  }
  if (errors.length > 0) {
    return {
      ok: false,
      problem: {
        type: 'https://beaconcrm.dev/probs/validation-failed',
        title: 'Deal Validation Failed',
        status: 422,
        detail: errors.length + ' field(s) failed validation.',
        errors,
      },
    };
  }
  return { ok: true, data: { title, amountCents, stage } };
}
`,
      hint: 'Validate `title`, integer `amountCents > 0`, and `stage` explicitly. Construct a brand new `{ title, amountCents, stage }` object so injected keys like `tenantId` or `isAdmin` are discarded.',
      validatorJs: `
const fn = exports.parseCreateDeal;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define parseCreateDeal.' }] };
const good = fn({ title: '  Nordic Deal  ', amountCents: 15000, tenantId: 'evil', role: 'admin', id: 999 });
const bad = fn({ title: 'x', amountCents: 12.5, stage: 'won' });
const results = [
  { name: 'Trims valid input & defaults stage=lead', passed: good?.ok === true && good?.data?.title === 'Nordic Deal' && good?.data?.stage === 'lead' && good?.data?.amountCents === 15000, detail: JSON.stringify(good) },
  { name: 'Strips mass-assignment fields (tenantId/role/id)', passed: good?.data && !('tenantId' in good.data) && !('role' in good.data) && !('id' in good.data), detail: 'Keys: ' + Object.keys(good?.data || {}).join(',') },
  { name: 'Rejects invalid payload with RFC 9457 422', passed: bad?.ok === false && bad?.problem?.status === 422 && Boolean(bad?.problem?.type && bad?.problem?.title && bad?.problem?.detail) && Array.isArray(bad?.problem?.errors) && bad.problem.errors.length === 3, detail: JSON.stringify(bad) },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why does TypeScript compile-time typing (`req.body as CreateDealDto`) offer ZERO runtime protection?',
      mustCoverConcepts: [
        'TypeScript types are completely erased during compilation to JavaScript',
        'Untrusted network JSON can omit fields, pass wrong types, or smuggle privileged fields',
        'Explicit runtime validation (manual narrowing or Zod/Valibot) + allowlist projection stops mass assignment',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `toProblemDetails(status, code, detail, instance)` returning an RFC 9457 object `{ type, title, status, detail, instance }` mapping statuses `400/401/403/404/409/422/429/500` and redacting `detail` to `"Internal server error"` whenever `status >= 500`.',
      starterCode: `function toProblemDetails(status, code, detail, instance) { return { status, detail }; }\n`,
      solutionCode: `function toProblemDetails(status, code, detail, instance) {\n  const titles = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 422: 'Unprocessable Content', 429: 'Too Many Requests', 500: 'Internal Server Error' };\n  return {\n    type: 'https://beaconcrm.dev/probs/' + code,\n    title: titles[status] || 'Request Error',\n    status,\n    detail: status >= 500 ? 'Internal server error' : String(detail),\n    instance: String(instance),\n  };\n}\n`,
      validatorJs: `
const fn = exports.toProblemDetails;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define toProblemDetails.' }] };
const p409 = fn(409, 'duplicate-email', 'Email already exists', '/api/contacts');
const p500 = fn(500, 'db-crash', 'password=secret stack trace at pg.js:42', '/api/deals');
const results = [
  { name: 'Formats 409 problem+json correctly', passed: p409.status === 409 && p409.title === 'Conflict' && p409.type.includes('duplicate-email') && p409.instance === '/api/contacts', detail: JSON.stringify(p409) },
  { name: 'Redacts internal 5xx details/secrets', passed: p500.detail === 'Internal server error' && !/secret|stack/.test(p500.detail), detail: p500.detail },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r3-hashing-hmac',
    realmId: 'realm-3-apis',
    branch: 1,
    tier: 1,
    x: 500,
    y: 130,
    requires: [],
    gameIcon: 'key-lock',
    title: 'Hashing & Timing-Safe Webhook HMAC',
    subtitle: 'Constant-time signature compare, raw-body signing, and replay window guards',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 130,
    lore: 'Comparing HMAC sigils with `===` leaks one rune per nanosecond until an attacker guesses the forged seal. XOR every byte in darkness and reject stale timestamps.',
    engineeringWhy:
      'Webhooks (Stripe, GitHub, Slack) must verify HMAC over the **exact raw request bytes** (never re-serialized `JSON.stringify(req.body)`), compare digests in constant time, and enforce a narrow timestamp skew window (e.g., ±300s) against replay attacks. Passwords require Argon2id/scrypt (never bare SHA-256).',
    skillLabourTask:
      'Audit one webhook handler in BeaconCRM or work repo: confirm raw-body HMAC check, `crypto.timingSafeEqual`, and timestamp replay window rejection.',
    docUrl: 'https://docs.stripe.com/webhooks#verify-official-libraries',
    docLabel: 'Stripe Docs: Webhook Signature Verification',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Implement Constant-Time Webhook Verifier',
      brief:
        'Implement `timingSafeEqualStr(a, b)` (constant-time XOR accumulator over char codes, returning `false` on non-strings or unequal lengths) AND `verifyWebhookSignature(rawBody, header, secret, nowSec, signFn)` where `header` is `"t=<unixSec>,v1=<sig>"`. Reject if `Math.abs(nowSec - t) > 300`, otherwise verify `signFn(secret, t + "." + rawBody)` equals `v1` using `timingSafeEqualStr`. Return `{ valid: boolean, reason: string }`.',
      starterCode: `function timingSafeEqualStr(a, b) {
  // BUG: short-circuits on first mismatch (timing oracle!)
  return a === b;
}

function verifyWebhookSignature(rawBody, header, secret, nowSec, signFn) {
  // BUG: skips timestamp replay check and constant-time compare
  return { valid: true, reason: 'unchecked' };
}
`,
      solutionCode: `function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  let diff = a.length ^ b.length;
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function verifyWebhookSignature(rawBody, header, secret, nowSec, signFn) {
  if (typeof header !== 'string' || !header.includes('t=') || !header.includes('v1=')) {
    return { valid: false, reason: 'malformed signature header' };
  }
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.trim().split('=')));
  const ts = Number(parts.t);
  const sig = parts.v1;
  if (!Number.isFinite(ts) || typeof sig !== 'string' || sig.length === 0) {
    return { valid: false, reason: 'invalid timestamp or signature' };
  }
  if (Math.abs(nowSec - ts) > 300) {
    return { valid: false, reason: 'timestamp outside replay window' };
  }
  const expected = signFn(secret, ts + '.' + rawBody);
  if (!timingSafeEqualStr(expected, sig)) {
    return { valid: false, reason: 'signature mismatch' };
  }
  return { valid: true, reason: 'verified' };
}
`,
      hint: 'Accumulate `diff |= ca ^ cb` across the whole string length without early `return` on mismatch! Parse `t` and `v1` from `header`, reject `Math.abs(nowSec - ts) > 300`, and verify `signFn(secret, ts + "." + rawBody)`.',
      validatorJs: `
const eq = exports.timingSafeEqualStr;
const ver = exports.verifyWebhookSignature;
if (typeof eq !== 'function' || typeof ver !== 'function') return { passed: false, results: [{ name: 'Exports exist', passed: false, detail: 'Need timingSafeEqualStr and verifyWebhookSignature.' }] };
const fakeHmac = (secret, payload) => {
  let h = 5381;
  const s = secret + ':' + payload;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(8, '0');
};
const body = '{"event":"deal.won"}';
const sigOk = fakeHmac('whsec_1', '1000.' + body);
const results = [
  { name: 'Constant-time XOR compare in source (no bare ===)', passed: eq('abcd', 'abcd') && !eq('abcd', 'abce') && !eq('ab', 'abc') && /\\^/.test(userCode), detail: 'Use bitwise XOR accumulator across chars.' },
  { name: 'Accepts fresh valid signed webhook', passed: ver(body, 't=1000,v1=' + sigOk, 'whsec_1', 1120, fakeHmac)?.valid === true, detail: 'Fresh valid payload must pass.' },
  { name: 'Rejects stale replay (>300s old)', passed: ver(body, 't=1000,v1=' + sigOk, 'whsec_1', 1500, fakeHmac)?.valid === false, detail: 'Must block replay outside +-300s window.' },
  { name: 'Rejects tampered body / wrong secret', passed: ver('{"event":"deal.lost"}', 't=1000,v1=' + sigOk, 'whsec_1', 1120, fakeHmac)?.valid === false && ver(body, 't=1000,v1=' + sigOk, 'wrong', 1120, fakeHmac)?.valid === false, detail: 'Tampering must fail signature.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why do we hash user passwords with **Argon2id** (or scrypt) instead of fast **SHA-256** or **HMAC**?',
      mustCoverConcepts: [
        'Fast hashes allow attackers with GPUs to test billions of password guesses per second',
        'Argon2id is memory-hard and intentionally slow with a per-user random salt, defeating rainbow tables and GPU brute-force',
        'HMAC is ideal for webhooks/API signatures because the secret has high entropy',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `classifyPasswordAlgorithm(algo)` returning `{ safe, reason }` accepting only `argon2id`, `scrypt`, and `bcrypt` (cost >= 12); rejecting `md5`, `sha1`, `sha256`, `plaintext`, and `argon2d`/`bcrypt` cost < 12.',
      starterCode: `function classifyPasswordAlgorithm(spec) { return { safe: true, reason: '' }; }\n`,
      solutionCode: `function classifyPasswordAlgorithm(spec) {\n  const s = String(spec || '').toLowerCase();\n  if (s === 'argon2id' || s === 'scrypt') return { safe: true, reason: 'Memory-hard password KDF' };\n  const bc = s.match(/^bcrypt:(\\d+)$/);\n  if (bc && Number(bc[1]) >= 12) return { safe: true, reason: 'bcrypt cost >= 12' };\n  return { safe: false, reason: 'Weak or fast hash rejected: ' + s };\n}\n`,
      validatorJs: `
const fn = exports.classifyPasswordAlgorithm;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define classifyPasswordAlgorithm.' }] };
const results = [
  { name: 'Accepts argon2id, scrypt, bcrypt:12', passed: fn('argon2id').safe && fn('scrypt').safe && fn('bcrypt:12').safe, detail: 'Expected safe=true.' },
  { name: 'Rejects md5, sha256, bcrypt:6, plaintext', passed: !fn('md5').safe && !fn('sha256').safe && !fn('bcrypt:6').safe && !fn('plaintext').safe, detail: 'Expected safe=false.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r3-ddd-modules',
    realmId: 'realm-3-apis',
    branch: 2,
    tier: 1,
    x: 800,
    y: 130,
    requires: [],
    gameIcon: 'bookshelf',
    title: 'Deep Modules, DDD & 12-Factor',
    subtitle: 'Ousterhout deep interfaces, pure domain cores & fail-fast env parsing',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 130,
    lore: 'Shallow wrappers double the maze while hiding zero complexity. Forge deep modules with tiny iron interfaces and validate every Twelve-Factor env rune before the server opens its gates.',
    engineeringWhy:
      'Ousterhout’s core rule: keep domain rules pure and decoupled from HTTP/SQL details, and fail fast on startup if required 12-Factor environment variables (`DATABASE_URL`, `JWT_SECRET`, `PORT`) are missing or insecure rather than crashing 3 hours later in prod.',
    skillLabourTask:
      'Inspect one oversized service file in BeaconCRM: extract pure state-transition rules into a zero-I/O domain function with unit tests and centralize env validation on boot.',
    docUrl: 'https://12factor.net/config',
    docLabel: 'The Twelve-Factor App: III. Config',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Validate 12-Factor Config Fail-Fast on Boot',
      brief:
        'Implement `loadAppConfig(env)` throwing an `Error` listing ALL missing/invalid variables at once (don’t crash on only the first!): `DATABASE_URL` must start with `postgres://` or `postgresql://`, `JWT_SECRET` length >= 32, `PORT` integer `1..65535` (default `3000`), `NODE_ENV` in `["development","test","production"]`, and forbid wildcard `CORS_ORIGIN="*"` when `NODE_ENV === "production"`. Return frozen `{ databaseUrl, jwtSecret, port, nodeEnv, corsOrigin }`.',
      starterCode: `function loadAppConfig(env) {
  // BUG: falls back to weak secret and ignores missing env!
  return {
    databaseUrl: env.DATABASE_URL || 'sqlite::memory:',
    jwtSecret: env.JWT_SECRET || 'dev-secret',
    port: Number(env.PORT || 3000),
    nodeEnv: env.NODE_ENV || 'development',
    corsOrigin: env.CORS_ORIGIN || '*',
  };
}
`,
      solutionCode: `function loadAppConfig(env) {
  const issues = [];
  const databaseUrl = String(env.DATABASE_URL || '');
  if (!/^postgres(ql)?:\\/\\//.test(databaseUrl)) issues.push('DATABASE_URL must be postgres:// or postgresql://');
  const jwtSecret = String(env.JWT_SECRET || '');
  if (jwtSecret.length < 32) issues.push('JWT_SECRET must be >= 32 chars');
  const port = env.PORT === undefined || env.PORT === '' ? 3000 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) issues.push('PORT must be 1..65535');
  const nodeEnv = env.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) issues.push('NODE_ENV invalid');
  const corsOrigin = String(env.CORS_ORIGIN || '');
  if (nodeEnv === 'production' && (!corsOrigin || corsOrigin === '*')) {
    issues.push('CORS_ORIGIN cannot be empty or * in production');
  }
  if (issues.length > 0) throw new Error('Config validation failed: ' + issues.join('; '));
  return Object.freeze({ databaseUrl, jwtSecret, port, nodeEnv, corsOrigin });
}
`,
      hint: 'Collect every violation in an `issues` array and throw once with all messages joined. Return `Object.freeze({...})` so modules cannot mutate global config at runtime.',
      validatorJs: `
const fn = exports.loadAppConfig;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define loadAppConfig.' }] };
let errMsg = '';
try { fn({ NODE_ENV: 'production', CORS_ORIGIN: '*', JWT_SECRET: 'short', PORT: '99999' }); } catch (e) { errMsg = e.message; }
const ok = fn({ DATABASE_URL: 'postgresql://app@db/crm', JWT_SECRET: 'a'.repeat(32), NODE_ENV: 'production', CORS_ORIGIN: 'https://app.beaconcrm.dev' });
const results = [
  { name: 'Reports ALL invalid vars together on boot', passed: /DATABASE_URL/.test(errMsg) && /JWT_SECRET/.test(errMsg) && /PORT/.test(errMsg) && /CORS_ORIGIN/.test(errMsg), detail: errMsg || 'Did not throw!' },
  { name: 'Returns frozen valid config with default PORT=3000', passed: Object.isFrozen(ok) && ok.port === 3000 && ok.nodeEnv === 'production', detail: JSON.stringify(ok) },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'In Ousterhout’s *A Philosophy of Software Design*, what makes a module "deep" vs "shallow", and why do microservices often create accidental complexity?',
      mustCoverConcepts: [
        'A deep module hides substantial internal mechanics behind a small, clean public interface',
        'Shallow pass-through classes add reading overhead without encapsulating decisions',
        'Networked microservices turn cheap function calls into distributed failure modes; start with a modular monolith',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement a pure DDD state-machine helper `canTransitionDeal(from, to, role)` enforcing legal transitions (`lead -> qualified|lost`, `qualified -> won|lost`, `won -> refunded` ONLY when `role === "finance"`, `lost` terminal) returning `{ allowed, reason }`.',
      starterCode: `function canTransitionDeal(from, to, role) { return { allowed: true, reason: '' }; }\n`,
      solutionCode: `function canTransitionDeal(from, to, role) {\n  if (from === 'lead' && (to === 'qualified' || to === 'lost')) return { allowed: true, reason: 'ok' };\n  if (from === 'qualified' && (to === 'won' || to === 'lost')) return { allowed: true, reason: 'ok' };\n  if (from === 'won' && to === 'refunded') {\n    return role === 'finance' ? { allowed: true, reason: 'finance refund' } : { allowed: false, reason: 'requires finance role' };\n  }\n  return { allowed: false, reason: 'illegal transition ' + from + ' -> ' + to };\n}\n`,
      validatorJs: `
const fn = exports.canTransitionDeal;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define canTransitionDeal.' }] };
const results = [
  { name: 'Allows legal lead->qualified & qualified->won', passed: fn('lead', 'qualified', 'rep').allowed && fn('qualified', 'won', 'rep').allowed, detail: 'Expected true.' },
  { name: 'Blocks lead->won skip & lost resurrection', passed: !fn('lead', 'won', 'admin').allowed && !fn('lost', 'lead', 'admin').allowed, detail: 'Expected false.' },
  { name: 'Restricts won->refunded to finance role', passed: !fn('won', 'refunded', 'rep').allowed && fn('won', 'refunded', 'finance').allowed, detail: 'Finance-only refund.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 2 ---
  {
    id: 'r3-openapi-versioning',
    realmId: 'realm-3-apis',
    branch: 0,
    tier: 2,
    x: 200,
    y: 330,
    requires: ['r3-dto-rfc9457'],
    gameIcon: 'tied-scroll',
    title: 'OpenAPI 3.1 & Non-Breaking Evolution',
    subtitle: 'Expand-and-contract API schemas, deprecation headers, and strict types',
    sourceTrack: 'roadmap-sh',
    discipline: 'ai-velocity',
    xpReward: 160,
    lore: 'Rename a JSON field overnight and every mobile client across the realm shatters like brittle ice. Publish the rune contract first, expand in peace, and sunset old fields with grace.',
    engineeringWhy:
      'OpenAPI 3.1 keeps backend DTOs, frontend SDKs, and AI agent tools synchronized. Evolving APIs safely follows expand-and-contract: add optional new fields, emit `Deprecation` + `Sunset` headers on legacy paths, and never remove or narrow response types abruptly.',
    skillLabourTask:
      'Generate/export an OpenAPI 3.1 spec for one BeaconCRM resource and verify CI catches breaking changes (removed properties, required new fields on existing endpoints).',
    docUrl: 'https://swagger.io/specification/',
    docLabel: 'OpenAPI 3.1 Specification',
    bronzeTrial: {
      runner: 'infra-sim',
      title: 'Repair the BeaconCRM OpenAPI 3.1 Spec',
      brief:
        'Fix this OpenAPI 3.1 YAML snippet for `POST /v1/deals`: declare `openapi: 3.1.0`, define `Idempotency-Key` header parameter (`in: header`, `required: true`), document responses `201`, `409`, and `422` referencing `application/problem+json` for errors, and set `additionalProperties: false` on the request schema to prevent mass assignment.',
      starterCode: `openapi: 2.0
paths:
  /v1/deals:
    post:
      responses:
        '200':
          description: ok
`,
      solutionCode: `openapi: 3.1.0
info:
  title: BeaconCRM API
  version: 1.4.0
paths:
  /v1/deals:
    post:
      parameters:
        - name: Idempotency-Key
          in: header
          required: true
          schema:
            type: string
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              additionalProperties: false
              required: [title, amountCents]
              properties:
                title: { type: string }
                amountCents: { type: integer }
      responses:
        '201':
          description: Deal created
        '409':
          description: Conflict / duplicate key
          content:
            application/problem+json:
              schema: { $ref: '#/components/schemas/Problem' }
        '422':
          description: Validation error
          content:
            application/problem+json:
              schema: { $ref: '#/components/schemas/Problem' }
`,
      hint: 'Update to `openapi: 3.1.0`, add the required `Idempotency-Key` header param, `additionalProperties: false` on the request object schema, and `201`/`409`/`422` responses with `application/problem+json`.',
      validatorJs: `
const s = configText.replace(/#.*$/gm, '');
const results = [
  { name: 'OpenAPI 3.1.0 version declared', passed: /^openapi:\\s*['"]?3\\.1\\.0['"]?/m.test(s), detail: 'Set openapi: 3.1.0.' },
  { name: 'Requires Idempotency-Key header', passed: /name:\\s*Idempotency-Key[\\s\\S]{0,120}in:\\s*header[\\s\\S]{0,80}required:\\s*true/i.test(s), detail: 'Add required Idempotency-Key header parameter.' },
  { name: 'Blocks mass assignment (additionalProperties: false)', passed: /additionalProperties:\\s*false/.test(s), detail: 'Add additionalProperties: false on requestBody schema.' },
  { name: 'Documents 201, 409 & 422 responses', passed: /'201'|201:/.test(s) && /'409'|409:/.test(s) && /'422'|422:/.test(s), detail: 'Include 201, 409, and 422.' },
  { name: 'Errors use RFC 9457 application/problem+json', passed: /application\\/problem\\+json/.test(s), detail: 'Use application/problem+json for 409/422.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'List two changes to a REST API that are *backwards-compatible* and two that are *breaking*.',
      mustCoverConcepts: [
        'Safe: adding a new optional request field, adding a new response field, adding a new endpoint',
        'Breaking: removing/renaming a response field, turning an optional request field into required, changing a field type (int -> string)',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Mark legacy `GET /v1/leads` as deprecated in OpenAPI 3.1: set `deprecated: true`, document `Deprecation` and `Sunset` response headers, and link the replacement `/v2/deals` in `description`.',
      starterCode: `openapi: 3.1.0\npaths:\n  /v1/leads:\n    get:\n      responses:\n        '200': { description: ok }\n`,
      solutionCode: `openapi: 3.1.0\npaths:\n  /v1/leads:\n    get:\n      deprecated: true\n      description: Replaced by /v2/deals\n      responses:\n        '200':\n          description: ok\n          headers:\n            Deprecation: { schema: { type: string } }\n            Sunset: { schema: { type: string } }\n`,
      validatorJs: `
const s = configText;
const results = [
  { name: 'Marks deprecated: true', passed: /deprecated:\\s*true/.test(s), detail: 'Add deprecated: true.' },
  { name: 'Defines Deprecation & Sunset headers', passed: /Deprecation:/.test(s) && /Sunset:/.test(s), detail: 'Add Deprecation and Sunset headers.' },
  { name: 'References /v2/deals successor', passed: /\\/v2\\/deals/.test(s), detail: 'Document migration path to /v2/deals.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r3-sessions-jwt-oauth',
    realmId: 'realm-3-apis',
    branch: 1,
    tier: 2,
    x: 500,
    y: 330,
    requires: ['r3-hashing-hmac'],
    gameIcon: 'id-card',
    title: 'Sessions, JWT & OAuth 2.1 + PKCE',
    subtitle: 'Algorithm pinning (reject alg:none), HttpOnly cookies & S256 PKCE guards',
    sourceTrack: 'roadmap-sh',
    discipline: 'manual-spine',
    xpReward: 160,
    lore: 'An unpinned JWT trusts a forged `alg: "none"` crown straight onto the throne. Verify issuer, audience, expiry, and PKCE S256 challenges before opening the inner sanctum.',
    engineeringWhy:
      'For same-origin web apps, opaque `HttpOnly; Secure; SameSite=Lax` sessions revoke instantly. For federated/API tokens, JWT verification MUST pin allowed `alg` (never `none`), validate `iss`, `aud`, `exp`, and `nbf`. OAuth 2.1 mandates Authorization Code + **PKCE (`S256`)** — killing `implicit` flow and `plain` verifier fallback.',
    skillLabourTask:
      'Review auth token handling in BeaconCRM: verify cookies use `HttpOnly; Secure; SameSite=Lax`, JWT checks pin `algorithms: ["RS256"]`/`ES256`, and OAuth flows reject missing `state` or `plain` PKCE.',
    docUrl: 'https://oauth.net/2.1/',
    docLabel: 'OAuth 2.1 Draft Specification Overview',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Validate JWT Claims & PKCE Challenge Policy',
      brief:
        'Implement `validateJwtPolicy(header, payload, expected)` checking: `header.alg` strictly in `expected.allowedAlgs` (never `"none"`!), `payload.iss === expected.issuer`, `payload.aud === expected.audience`, `typeof payload.exp === "number" && payload.exp > expected.nowSec`, and `(payload.nbf === undefined || payload.nbf <= expected.nowSec)`. Return `{ valid: boolean, reason: string }`.',
      starterCode: `function validateJwtPolicy(header, payload, expected) {
  // BUG: trusts alg:"none", skips iss/aud/exp/nbf validation!
  return { valid: true, reason: 'ok' };
}
`,
      solutionCode: `function validateJwtPolicy(header, payload, expected) {
  if (!header || !payload) return { valid: false, reason: 'missing token parts' };
  const alg = String(header.alg || '');
  if (!alg || alg.toLowerCase() === 'none' || !expected.allowedAlgs.includes(alg)) {
    return { valid: false, reason: 'disallowed algorithm ' + alg };
  }
  if (payload.iss !== expected.issuer) return { valid: false, reason: 'issuer mismatch' };
  const audOk = Array.isArray(payload.aud)
    ? payload.aud.includes(expected.audience)
    : payload.aud === expected.audience;
  if (!audOk) return { valid: false, reason: 'audience mismatch' };
  if (typeof payload.exp !== 'number' || payload.exp <= expected.nowSec) {
    return { valid: false, reason: 'token expired' };
  }
  if (payload.nbf !== undefined && payload.nbf > expected.nowSec) {
    return { valid: false, reason: 'token not yet valid' };
  }
  return { valid: true, reason: 'claims valid' };
}
`,
      hint: 'Pin `header.alg` against `expected.allowedAlgs` (explicitly blocking `"none"`), check `iss`, `aud` (string or array), `exp > nowSec`, and `nbf <= nowSec`.',
      validatorJs: `
const fn = exports.validateJwtPolicy;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define validateJwtPolicy.' }] };
const exp = { allowedAlgs: ['RS256', 'ES256'], issuer: 'https://auth.beaconcrm.dev', audience: 'beacon-api', nowSec: 1000 };
const ok = { iss: exp.issuer, aud: 'beacon-api', exp: 1600, nbf: 900 };
const results = [
  { name: 'Accepts valid RS256 token', passed: fn({ alg: 'RS256' }, ok, exp)?.valid === true, detail: 'Valid token failed.' },
  { name: 'Blocks alg:"none" & HS256 confusion', passed: !fn({ alg: 'none' }, ok, exp)?.valid && !fn({ alg: 'HS256' }, ok, exp)?.valid, detail: 'Must pin asymmetric allowedAlgs.' },
  { name: 'Rejects wrong issuer/audience', passed: !fn({ alg: 'RS256' }, { ...ok, iss: 'https://evil' }, exp)?.valid && !fn({ alg: 'RS256' }, { ...ok, aud: 'other' }, exp)?.valid, detail: 'Check iss & aud.' },
  { name: 'Rejects expired & future nbf tokens', passed: !fn({ alg: 'RS256' }, { ...ok, exp: 999 }, exp)?.valid && !fn({ alg: 'RS256' }, { ...ok, nbf: 1200 }, exp)?.valid, detail: 'Check exp & nbf.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why should a browser web app store session tokens in `HttpOnly; Secure; SameSite=Lax` cookies instead of `localStorage`?',
      mustCoverConcepts: [
        'Any single XSS snippet can read `localStorage.getItem("token")` and exfiltrate it permanently',
        '`HttpOnly` prevents JavaScript from reading the session cookie',
        'Opaque DB/Redis session IDs allow instant server-side revocation on logout/compromise (unlike stateless JWTs)',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `validateOAuthAuthorizeReq(q)` enforcing OAuth 2.1: require `responseType === "code"`, non-empty `state` (>= 16 chars), `codeChallengeMethod === "S256"`, `codeChallenge` length >= 43, and exact match of `redirectUri` inside `q.allowedRedirects`.',
      starterCode: `function validateOAuthAuthorizeReq(q) { return { valid: true, reason: '' }; }\n`,
      solutionCode: `function validateOAuthAuthorizeReq(q) {\n  if (q.responseType !== 'code') return { valid: false, reason: 'only code flow allowed' };\n  if (typeof q.state !== 'string' || q.state.length < 16) return { valid: false, reason: 'weak/missing state' };\n  if (q.codeChallengeMethod !== 'S256') return { valid: false, reason: 'PKCE S256 mandatory' };\n  if (typeof q.codeChallenge !== 'string' || q.codeChallenge.length < 43) return { valid: false, reason: 'invalid code_challenge' };\n  if (!Array.isArray(q.allowedRedirects) || !q.allowedRedirects.includes(q.redirectUri)) return { valid: false, reason: 'unregistered redirect_uri' };\n  return { valid: true, reason: 'ok' };\n}\n`,
      validatorJs: `
const fn = exports.validateOAuthAuthorizeReq;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define validateOAuthAuthorizeReq.' }] };
const base = { responseType: 'code', state: 's'.repeat(24), codeChallengeMethod: 'S256', codeChallenge: 'c'.repeat(43), redirectUri: 'https://app.beaconcrm.dev/cb', allowedRedirects: ['https://app.beaconcrm.dev/cb'] };
const results = [
  { name: 'Accepts valid OAuth 2.1 PKCE S256 request', passed: fn(base).valid === true, detail: 'Expected valid.' },
  { name: 'Rejects implicit token & plain PKCE', passed: !fn({ ...base, responseType: 'token' }).valid && !fn({ ...base, codeChallengeMethod: 'plain' }).valid, detail: 'Reject legacy OAuth 2.0 flows.' },
  { name: 'Rejects open redirect & missing state', passed: !fn({ ...base, redirectUri: 'https://evil.example' }).valid && !fn({ ...base, state: '123' }).valid, detail: 'Enforce exact redirect URI & CSRF state.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r3-outbox-skiplocked',
    realmId: 'realm-3-apis',
    branch: 2,
    tier: 2,
    x: 800,
    y: 330,
    requires: ['r3-ddd-modules'],
    gameIcon: 'cargo-crate',
    title: 'Transactional Outbox & SKIP LOCKED',
    subtitle: 'Durable Postgres job queues with zero lost events and parallel workers',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 160,
    lore: 'Commit the deal first and fire Kafka second, and one crash between lines loses the message forever. Write both inside one Postgres transaction, then drain with SKIP LOCKED.',
    engineeringWhy:
      'The dual-write bug (DB commit succeeds, broker publish fails) silently drops customer emails and webhooks. Writing an `outbox` row inside the business transaction guarantees atomic durability; workers claim batches concurrently with `FOR UPDATE SKIP LOCKED` without blocking each other.',
    skillLabourTask:
      'Build or trace BeaconCRM’s outbox worker claim query: confirm partial index on pending rows, `FOR UPDATE SKIP LOCKED`, attempt counter, and `next_retry_at` backoff.',
    docUrl: 'https://brandur.org/job-drain',
    docLabel: 'Brandur Leach: Transactionally Staged Job Drains',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Claim Ready Outbox Jobs Safely with SKIP LOCKED',
      brief:
        'Create partial index `idx_outbox_pending` on `outbox (next_attempt_at, id) WHERE status = \'pending\'`. Then write PostgreSQL function `claim_outbox_batch(p_limit INT)` returning `SETOF outbox` that atomically selects up to `p_limit` rows where `status = \'pending\' AND next_attempt_at <= NOW()` ordered by `next_attempt_at, id` with `FOR UPDATE SKIP LOCKED`, marks them `status = \'processing\'`, increments `attempts = attempts + 1`, and returns the claimed rows via `RETURNING *`.',
      seedSql: `CREATE TABLE outbox (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO outbox (event_type, status, attempts, next_attempt_at) VALUES
  ('email.welcome', 'pending',    0, NOW() - interval '10 seconds'),
  ('webhook.deal',  'pending',    0, NOW() - interval '5 seconds'),
  ('email.future',  'pending',    0, NOW() + interval '1 hour'),
  ('email.done',    'completed',  1, NOW() - interval '20 seconds');
`,
      starterCode: `CREATE OR REPLACE FUNCTION claim_outbox_batch(p_limit INT)
RETURNS SETOF outbox AS $$
  -- BUG: missing SKIP LOCKED, missing future check, missing status update!
  SELECT * FROM outbox WHERE status = 'pending' LIMIT p_limit;
$$ LANGUAGE sql;
`,
      solutionCode: `CREATE INDEX idx_outbox_pending
  ON outbox (next_attempt_at, id)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION claim_outbox_batch(p_limit INT)
RETURNS SETOF outbox AS $$
  WITH picked AS (
    SELECT id FROM outbox
    WHERE status = 'pending'
      AND next_attempt_at <= NOW()
    ORDER BY next_attempt_at, id
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE outbox o
  SET status = 'processing',
      attempts = o.attempts + 1
  FROM picked
  WHERE o.id = picked.id
  RETURNING o.*;
$$ LANGUAGE sql;
`,
      hint: 'Use a CTE `picked` with `FOR UPDATE SKIP LOCKED` and join `UPDATE outbox o SET status = \'processing\', attempts = o.attempts + 1 FROM picked WHERE o.id = picked.id RETURNING o.*;`.',
      validatorJs: `
const results = [];
const idx = await db.query("SELECT indexdef FROM pg_indexes WHERE tablename = 'outbox' AND indexname = 'idx_outbox_pending'");
results.push({ name: 'Partial index idx_outbox_pending created', passed: /WHERE.*pending/i.test(idx.rows[0]?.indexdef || ''), detail: idx.rows[0]?.indexdef || 'Missing index' });
results.push({ name: 'Uses FOR UPDATE SKIP LOCKED', passed: /FOR\\s+UPDATE\\s+SKIP\\s+LOCKED/i.test(userSql), detail: 'Required so concurrent workers never stall or double-claim.' });
try {
  const r1 = await db.query("SELECT id::int AS id, event_type, status, attempts FROM claim_outbox_batch(2) ORDER BY id");
  const r2 = await db.query("SELECT count(*)::int AS c FROM claim_outbox_batch(5)");
  results.push({ name: 'Claims only 2 due rows & marks processing/attempts=1', passed: r1.rows.length === 2 && r1.rows.every((x) => x.status === 'processing' && x.attempts === 1), detail: JSON.stringify(r1.rows) });
  results.push({ name: 'Second claim returns 0 (future & done rows skipped)', passed: r2.rows[0].c === 0, detail: 'second claim=' + r2.rows[0].c });
} catch (e) {
  results.push({ name: 'Claims due rows cleanly', passed: false, detail: e.message });
}
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why do Transactional Outbox workers still provide **at-least-once** delivery rather than magic "exactly-once" delivery?',
      mustCoverConcepts: [
        'If the worker crashes *after* calling Stripe/sending the webhook but *before* marking the outbox row `completed`, the job retries on lease timeout',
        'Downstream consumers must be idempotent (dedupe by event `id` or use Idempotency-Key)',
        'Outbox gives Postgres consistency without needing a separate Kafka/Redis cluster at early scale',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Write function `fail_outbox_job(p_id BIGINT, p_max INT)` that transitions rows with `attempts >= p_max` to `status = \'dead\'` and otherwise sets `status = \'pending\'` with `next_attempt_at = NOW() + interval \'30 seconds\'`.',
      starterCode: `CREATE OR REPLACE FUNCTION fail_outbox_job(p_id BIGINT, p_max INT) RETURNS VOID AS $$ BEGIN END; $$ LANGUAGE plpgsql;\n`,
      solutionCode: `CREATE OR REPLACE FUNCTION fail_outbox_job(p_id BIGINT, p_max INT) RETURNS VOID AS $$ BEGIN UPDATE outbox SET status = CASE WHEN attempts >= p_max THEN 'dead' ELSE 'pending' END, next_attempt_at = CASE WHEN attempts >= p_max THEN next_attempt_at ELSE NOW() + interval '30 seconds' END WHERE id = p_id; END; $$ LANGUAGE plpgsql;\n`,
      validatorJs: `
const results = [];
await db.exec("UPDATE outbox SET attempts = 1, status = 'processing' WHERE id = 1");
await db.exec("UPDATE outbox SET attempts = 5, status = 'processing' WHERE id = 2");
await db.exec("SELECT fail_outbox_job(1, 5); SELECT fail_outbox_job(2, 5);");
const r = await db.query("SELECT id::int AS id, status FROM outbox WHERE id IN (1,2) ORDER BY id");
results.push({ name: 'Retries below max & dead-letters at max', passed: r.rows[0]?.status === 'pending' && r.rows[1]?.status === 'dead', detail: JSON.stringify(r.rows) });
return { passed: results.every((x) => x.passed), results };
`,
    },
  },

  // --- Tier 3 ---
  {
    id: 'r3-react-seam',
    realmId: 'realm-3-apis',
    branch: 0,
    tier: 3,
    x: 200,
    y: 530,
    requires: ['r3-openapi-versioning'],
    gameIcon: 'prism',
    title: 'React ↔ API Seam & Cancellation',
    subtitle: 'AbortController race guards, latest-request wins & optimistic rollback',
    sourceTrack: 'backend-monk',
    discipline: 'ai-velocity',
    xpReward: 190,
    lore: 'User types "ab", then "abc"; slow "ab" returns last and paints stale ghosts over fresh truth. Sever superseded flights with AbortController and roll back failed optimism cleanly.',
    engineeringWhy:
      'Race conditions on typeahead search, filter switches, and optimistic drag-and-drop updates haunt full-stack apps. Passing `AbortController.signal`, tracking monotonic request IDs, and reverting optimistic state on server rejection eliminate flicker and silent data lies.',
    skillLabourTask:
      'Audit one search/filter hook in BeaconCRM React UI: cancel superseded requests via `AbortController`, sync filter state to URL search params, and roll back optimistic mutations on non-2xx.',
    docUrl: 'https://developer.mozilla.org/en-US/docs/Web/API/AbortController',
    docLabel: 'MDN: AbortController & Fetch Cancellation',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Guard Search Races & Optimistic Rollback',
      brief:
        'Implement `createSearchController(fetchFn)` returning `{ search(query), cancel() }`: each new `search(query)` aborts any prior `AbortController`, passes `signal` to `fetchFn(query, signal)`, ignores stale responses (if superseded or aborted, returns `null`), and returns `{ query, items }` for only the latest winning call. Also export `applyOptimisticUpdate(items, id, patch, commitFn)` that returns the updated array on success or rolls back cleanly to the exact prior snapshot on rejection.',
      starterCode: `function createSearchController(fetchFn) {
  return {
    async search(query) {
      // BUG: never aborts previous request or drops stale out-of-order response!
      const items = await fetchFn(query, undefined);
      return { query, items };
    },
    cancel() {},
  };
}

async function applyOptimisticUpdate(items, id, patch, commitFn) {
  // BUG: mutates caller array in place with no rollback!
  const target = items.find((i) => i.id === id);
  if (target) Object.assign(target, patch);
  await commitFn();
  return items;
}
`,
      solutionCode: `function createSearchController(fetchFn) {
  let active = null;
  let seq = 0;
  return {
    async search(query) {
      if (active) active.abort();
      const ctrl = new AbortController();
      active = ctrl;
      const mySeq = ++seq;
      try {
        const items = await fetchFn(query, ctrl.signal);
        if (ctrl.signal.aborted || mySeq !== seq) return null;
        return { query, items };
      } catch (err) {
        if (ctrl.signal.aborted || mySeq !== seq) return null;
        throw err;
      } finally {
        if (active === ctrl) active = null;
      }
    },
    cancel() {
      seq++;
      if (active) {
        active.abort();
        active = null;
      }
    },
  };
}

async function applyOptimisticUpdate(items, id, patch, commitFn) {
  const prev = items.map((item) => ({ ...item }));
  const optimistic = items.map((item) => (item.id === id ? { ...item, ...patch } : { ...item }));
  try {
    await commitFn(optimistic.find((i) => i.id === id));
    return optimistic;
  } catch {
    return prev;
  }
}
`,
      hint: 'Store `active = new AbortController()` + monotonic `seq`. Abort prior `active` on each new `search()`, return `null` when `signal.aborted || mySeq !== seq`. For optimistic updates, clone `prev` immutably and return `prev` in `catch`.',
      validatorJs: `
const make = exports.createSearchController;
const opt = exports.applyOptimisticUpdate;
if (typeof make !== 'function' || typeof opt !== 'function') return { passed: false, results: [{ name: 'Exports exist', passed: false, detail: 'Need createSearchController and applyOptimisticUpdate.' }] };
let abortedFirst = false;
const sc = make(async (q, signal) => {
  signal?.addEventListener('abort', () => { if (q === 'old') abortedFirst = true; });
  await new Promise((r) => setTimeout(r, q === 'old' ? 35 : 5));
  return [q + '-res'];
});
const p1 = sc.search('old');
const p2 = sc.search('new');
const [r1, r2] = await Promise.all([p1, p2]);
const orig = [{ id: 1, stage: 'lead' }, { id: 2, stage: 'qualified' }];
const rolled = await opt(orig, 1, { stage: 'won' }, async () => { throw new Error('409'); });
const committed = await opt(orig, 1, { stage: 'qualified' }, async () => {});
const results = [
  { name: 'Aborts superseded in-flight request', passed: abortedFirst, detail: 'Prior AbortController must abort.' },
  { name: 'Drops stale slow response (latest wins)', passed: r1 === null && r2?.query === 'new', detail: JSON.stringify({ r1, r2 }) },
  { name: 'Rolls back immutably on commit failure', passed: rolled[0].stage === 'lead' && orig[0].stage === 'lead' && committed[0].stage === 'qualified', detail: JSON.stringify({ rolled, orig, committed }) },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why do we check a monotonic `seq` counter *in addition* to `AbortController.signal.aborted`?',
      mustCoverConcepts: [
        'A fetch response may already be resolving in the microtask queue right as `abort()` fires',
        'Combining `AbortController` (saves network/server work) with `seq` (guarantees stale UI discard) handles both layers deterministically',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `parseFilterUrlState(searchStr)` reading `q`, `stage`, `cursor`, and `limit` (clamped `1..100`, default `25`, allowlisting `stage` to `all|lead|qualified|won|lost`) and `toFilterUrlState(state)` returning a canonical sorted query string.',
      starterCode: `function parseFilterUrlState(s) { return {}; }\nfunction toFilterUrlState(st) { return ''; }\n`,
      solutionCode: `function parseFilterUrlState(s) {\n  const p = new URLSearchParams(s);\n  const allowed = new Set(['all', 'lead', 'qualified', 'won', 'lost']);\n  const rawStage = p.get('stage') || 'all';\n  const lim = Number(p.get('limit') || 25);\n  return {\n    q: (p.get('q') || '').trim().slice(0, 80),\n    stage: allowed.has(rawStage) ? rawStage : 'all',\n    cursor: p.get('cursor') || null,\n    limit: Number.isFinite(lim) ? Math.min(100, Math.max(1, Math.trunc(lim))) : 25,\n  };\n}\nfunction toFilterUrlState(st) {\n  const p = new URLSearchParams();\n  if (st.cursor) p.set('cursor', st.cursor);\n  p.set('limit', String(st.limit));\n  if (st.q) p.set('q', st.q);\n  p.set('stage', st.stage);\n  return p.toString();\n}\n`,
      validatorJs: `
const p = exports.parseFilterUrlState;
const t = exports.toFilterUrlState;
if (typeof p !== 'function' || typeof t !== 'function') return { passed: false, results: [{ name: 'Exports exist', passed: false, detail: 'Need both helpers.' }] };
const st = p('?q=forge&stage=bogus&limit=9999');
const qs = t({ q: 'forge', stage: 'won', cursor: 'c1', limit: 20 });
const results = [
  { name: 'Clamps limit & allowlists stage', passed: st.stage === 'all' && st.limit === 100 && st.q === 'forge', detail: JSON.stringify(st) },
  { name: 'Canonical sorted query string', passed: qs === 'cursor=c1&limit=20&q=forge&stage=won', detail: qs },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r3-owasp-defense',
    realmId: 'realm-3-apis',
    branch: 1,
    tier: 3,
    x: 500,
    y: 530,
    requires: ['r3-sessions-jwt-oauth'],
    gameIcon: 'firewall',
    title: 'OWASP Top 10: SSRF, SQLi & IDOR',
    subtitle: 'Blocking internal metadata IPs, parameterized SQL & tenant IDOR checks',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 190,
    lore: 'A single webhook URL field aimed at `169.254.169.254` hands the cloud throne straight to a stranger. Burn SSRF, SQL interpolation, and IDOR at the outer ward.',
    engineeringWhy:
      'OWASP A01 (Broken Access Control / IDOR), A03 (SQLi), and A10 (SSRF) cause the highest-severity real-world backend breaches. Outbound URL fetchers (especially AI/webhook tools!) must enforce HTTPS + strict IP range blocks (`127/8`, `10/8`, `172.16/12`, `192.168/16`, `169.254/16`, `::1`, `localhost`).',
    skillLabourTask:
      'Run a quick OWASP audit on 3 BeaconCRM endpoints (webhook tester, dynamic sort column, `GET /deals/:id`): verify SSRF IP blocklist, sort-column allowlist, and ownership check.',
    docUrl: 'https://owasp.org/Top10/',
    docLabel: 'OWASP Top 10 Official Guide',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Build SSRF & Dynamic Sort-Column Shields',
      brief:
        'Implement `validateOutboundWebhookUrl(rawUrl)` returning `{ safe: boolean, reason: string }`: allow ONLY `https:`, reject URLs with embedded credentials (`user:pass@`), reject `localhost`, `*.local`, `*.internal`, IPv6 loopback `[::1]`, and private/link-local IPv4 ranges (`127.*`, `10.*`, `192.168.*`, `169.254.*`, `172.16..31.*`, `0.*`). Also implement `safeOrderBy(column, direction)` allowlisting ONLY `["created_at","amount_cents","title"]` and `["asc","desc"]` (throwing on SQLi payloads!).',
      starterCode: `function validateOutboundWebhookUrl(rawUrl) {
  // BUG: accepts http://169.254.169.254 and file:// payloads!
  return { safe: Boolean(rawUrl), reason: 'ok' };
}

function safeOrderBy(column, direction) {
  // BUG: interpolates raw user input into SQL ORDER BY!
  return column + ' ' + direction;
}
`,
      solutionCode: `function validateOutboundWebhookUrl(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { return { safe: false, reason: 'invalid url' }; }
  if (u.protocol !== 'https:') return { safe: false, reason: 'https required' };
  if (u.username || u.password) return { safe: false, reason: 'credentials in url forbidden' };
  const host = u.hostname.toLowerCase().replace(/^\\[|\\]$/g, '');
  if (host === 'localhost' || host === '::1' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { safe: false, reason: 'internal hostname blocked' };
  }
  const m = host.match(/^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) {
      return { safe: false, reason: 'private/metadata IP blocked' };
    }
  }
  return { safe: true, reason: 'public https target' };
}

function safeOrderBy(column, direction) {
  const allowedCols = new Set(['created_at', 'amount_cents', 'title']);
  const dir = String(direction || 'desc').toLowerCase();
  if (!allowedCols.has(column)) throw new Error('Disallowed sort column');
  if (dir !== 'asc' && dir !== 'desc') throw new Error('Disallowed sort direction');
  return column + ' ' + dir.toUpperCase();
}
`,
      hint: 'Parse with `new URL(rawUrl)`, enforce `u.protocol === "https:"`, reject `u.username`/`u.password`, block localhost/`.internal`/`::1` and RFC1918 + `169.254` IPv4 ranges. For SQL sorting, check an explicit `Set` whitelist.',
      validatorJs: `
const urlFn = exports.validateOutboundWebhookUrl;
const sortFn = exports.safeOrderBy;
if (typeof urlFn !== 'function' || typeof sortFn !== 'function') return { passed: false, results: [{ name: 'Exports exist', passed: false, detail: 'Need both guard functions.' }] };
let sqliBlocked = false;
try { sortFn('created_at; DROP TABLE deals;--', 'asc'); } catch { sqliBlocked = true; }
const results = [
  { name: 'Allows valid public HTTPS webhook', passed: urlFn('https://hooks.slack.com/services/T1/B2')?.safe === true, detail: 'Valid HTTPS URL failed.' },
  { name: 'Blocks AWS metadata 169.254.169.254 & loopback', passed: !urlFn('https://169.254.169.254/latest/meta-data')?.safe && !urlFn('https://127.0.0.1/admin')?.safe && !urlFn('https://[::1]/x')?.safe && !urlFn('https://localhost:5432')?.safe, detail: 'SSRF target leaked!' },
  { name: 'Blocks RFC1918 private networks & http://', passed: !urlFn('https://10.0.0.5')?.safe && !urlFn('https://172.20.1.1')?.safe && !urlFn('https://192.168.1.9')?.safe && !urlFn('http://example.com')?.safe, detail: 'Private/http URL leaked!' },
  { name: 'Blocks SQLi sort column & allows whitelist', passed: sqliBlocked && sortFn('amount_cents', 'desc') === 'amount_cents DESC', detail: 'Allowlist ORDER BY column and direction.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Even after validating the URL hostname string against `169.254.169.254`, what SSRF bypass still works without DNS pinning?',
      mustCoverConcepts: [
        'DNS rebinding: attacker’s domain resolves to a public IP during validation, then flips to `169.254.169.254` during the actual HTTP fetch (or returns a 302 redirect to an internal IP)',
        'Resolve DNS once, validate the resolved IP, pin the socket to that IP, and disable/re-validate HTTP redirects',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `authorizeDealAccess(actor, deal, action)` blocking IDOR: deny if `actor.tenantId !== deal.tenantId`; allow `read` for same tenant if `actor.role === "admin" || actor.deptId === deal.deptId`; allow `delete` only for `admin`; return `{ allowed, status: 200 | 403 | 404 }` (return `404` on cross-tenant to avoid resource enumeration!).',
      starterCode: `function authorizeDealAccess(actor, deal, action) { return { allowed: true, status: 200 }; }\n`,
      solutionCode: `function authorizeDealAccess(actor, deal, action) {\n  if (!actor || !deal || actor.tenantId !== deal.tenantId) return { allowed: false, status: 404 };\n  if (actor.role === 'admin') return { allowed: true, status: 200 };\n  if (action === 'delete') return { allowed: false, status: 403 };\n  if (actor.deptId === deal.deptId && (action === 'read' || action === 'write')) return { allowed: true, status: 200 };\n  return { allowed: false, status: 403 };\n}\n`,
      validatorJs: `
const fn = exports.authorizeDealAccess;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define authorizeDealAccess.' }] };
const deal = { tenantId: 't1', deptId: 'sales' };
const results = [
  { name: 'Cross-tenant returns 404 (no ID enumeration)', passed: fn({ tenantId: 't2', role: 'admin', deptId: 'sales' }, deal, 'read').status === 404, detail: 'Return 404 for cross-tenant.' },
  { name: 'Same-tenant wrong dept returns 403', passed: fn({ tenantId: 't1', role: 'rep', deptId: 'eng' }, deal, 'read').status === 403, detail: 'Return 403 for cross-dept.' },
  { name: 'Only admin may delete', passed: fn({ tenantId: 't1', role: 'rep', deptId: 'sales' }, deal, 'delete').status === 403 && fn({ tenantId: 't1', role: 'admin', deptId: 'eng' }, deal, 'delete').allowed === true, detail: 'Delete requires admin.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r3-singleflight-oauth',
    realmId: 'realm-3-apis',
    branch: 2,
    tier: 3,
    x: 800,
    y: 530,
    requires: ['r3-outbox-skiplocked', 'r3-sessions-jwt-oauth'],
    gameIcon: 'key',
    title: 'Single-Flight OAuth Refresh Mutex',
    subtitle: 'Preventing rotating refresh-token self-revocation under concurrent requests',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 190,
    lore: 'When an OAuth token expires and ten workers rush to refresh it simultaneously, rotating tokens kill each other in friendly fire and lock the entire sync out until dawn.',
    engineeringWhy:
      'Modern OAuth providers rotate refresh tokens on every use (detecting reuse as theft and revoking the whole session!). A per-connection single-flight promise mutex guarantees 20 concurrent expired calls share **1** refresh call, then clear the lock in `finally`.',
    skillLabourTask:
      'Trace one external OAuth/API sync client in BeaconCRM or work repo: confirm concurrent 401/expiry triggers exactly one token refresh per account and retries failed requests once.',
    docUrl: 'https://datatracker.ietf.org/doc/html/rfc9700#section-4.14.2',
    docLabel: 'RFC 9700: Refresh Token Rotation Security',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Forge a Per-Tenant Single-Flight Token Manager',
      brief:
        'Implement `createOAuthTokenManager(refreshFn, nowFn, skewSec = 30)` returning `{ getAccessToken(accountId), seed(accountId, tokenObj) }`. Reuse cached `accessToken` while `expiresAtSec - nowFn() > skewSec`. When expired/missing, coalesce concurrent refreshes **per `accountId`** into a single `refreshFn(accountId)` call (different accounts refresh concurrently!). Always clear `inflight.delete(accountId)` in `finally`.',
      starterCode: `function createOAuthTokenManager(refreshFn, nowFn, skewSec = 30) {
  const tokens = new Map();
  return {
    seed(accountId, tok) { tokens.set(accountId, tok); },
    async getAccessToken(accountId) {
      // BUG: ignores expiry skew AND stampedes refreshFn on concurrency!
      const tok = tokens.get(accountId);
      if (tok) return tok.accessToken;
      const fresh = await refreshFn(accountId);
      tokens.set(accountId, fresh);
      return fresh.accessToken;
    },
  };
}
`,
      solutionCode: `function createOAuthTokenManager(refreshFn, nowFn, skewSec = 30) {
  const tokens = new Map();
  const inflight = new Map();
  return {
    seed(accountId, tok) {
      tokens.set(accountId, tok);
    },
    async getAccessToken(accountId) {
      const cur = tokens.get(accountId);
      if (cur && cur.expiresAtSec - nowFn() > skewSec) {
        return cur.accessToken;
      }
      if (inflight.has(accountId)) {
        const fresh = await inflight.get(accountId);
        return fresh.accessToken;
      }
      const p = Promise.resolve()
        .then(() => refreshFn(accountId))
        .then((fresh) => {
          tokens.set(accountId, fresh);
          return fresh;
        })
        .finally(() => {
          inflight.delete(accountId);
        });
      inflight.set(accountId, p);
      const fresh = await p;
      return fresh.accessToken;
    },
  };
}
`,
      hint: 'Check `cur.expiresAtSec - nowFn() > skewSec` before returning cached token. Store pending refresh promises keyed by `accountId` in `inflight = new Map()`, cleaning up in `.finally()`.',
      validatorJs: `
const make = exports.createOAuthTokenManager;
if (typeof make !== 'function') return { passed: false, results: [{ name: 'Factory exists', passed: false, detail: 'Define createOAuthTokenManager.' }] };
let now = 1000;
const calls = { a: 0, b: 0 };
const mgr = make(async (id) => {
  calls[id] = (calls[id] || 0) + 1;
  await new Promise((r) => setTimeout(r, 20));
  return { accessToken: id + '-tok-' + calls[id], expiresAtSec: now + 3600 };
}, () => now, 30);
mgr.seed('a', { accessToken: 'a-old', expiresAtSec: 1020 }); // inside 30s skew!
const burstA = await Promise.all(Array.from({ length: 8 }, () => mgr.getAccessToken('a')));
const burstB = await Promise.all([mgr.getAccessToken('b'), mgr.getAccessToken('b')]);
const cachedA = await mgr.getAccessToken('a');
const results = [
  { name: 'Proactively refreshes inside 30s expiry skew', passed: burstA.every((t) => t === 'a-tok-1'), detail: 'Got ' + burstA[0] },
  { name: '8 concurrent calls share 1 refresh (no token reuse ban)', passed: calls.a === 1, detail: 'calls.a=' + calls.a },
  { name: 'Separate account refreshes independently once', passed: calls.b === 1 && burstB.every((t) => t === 'b-tok-1'), detail: 'calls.b=' + calls.b },
  { name: 'Subsequent read reuses fresh cached token', passed: cachedA === 'a-tok-1' && calls.a === 1, detail: 'calls.a=' + calls.a },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'An in-memory Promise mutex stops races inside *one* API pod. What happens when you scale to 4 replicas sharing one OAuth connection?',
      mustCoverConcepts: [
        'Each replica has its own RAM, so 4 pods can still stampede simultaneously',
        'Fix with a distributed lock (Postgres `pg_try_advisory_lock` or Redis Redlock/SET NX PX) OR route token refreshes through a single dedicated 1-replica worker',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `createTokenRefreshWithRetry(fetchWithToken, forceRefresh)` executing `fetchWithToken(false)`. If it throws an error with `err.status === 401`, call `await forceRefresh()` once and retry `fetchWithToken(true)` (never infinite-loop on a second 401!).',
      starterCode: `async function createTokenRefreshWithRetry(fetchWithToken, forceRefresh) { return fetchWithToken(false); }\n`,
      solutionCode: `async function createTokenRefreshWithRetry(fetchWithToken, forceRefresh) {\n  try {\n    return await fetchWithToken(false);\n  } catch (err) {\n    if (err && err.status === 401) {\n      await forceRefresh();\n      return await fetchWithToken(true);\n    }\n    throw err;\n  }\n}\n`,
      validatorJs: `
const fn = exports.createTokenRefreshWithRetry;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define createTokenRefreshWithRetry.' }] };
let refreshes = 0; let attempts = 0;
const ok = await fn(async (retried) => { attempts++; if (!retried) throw { status: 401 }; return 'data'; }, async () => { refreshes++; });
let r2 = 0; let threw = false;
try { await fn(async () => { throw { status: 401 }; }, async () => { r2++; }); } catch { threw = true; }
let r3 = 0;
try { await fn(async () => { throw { status: 500 }; }, async () => { r3++; }); } catch {}
const results = [
  { name: 'Refreshes once on 401 and succeeds', passed: ok === 'data' && refreshes === 1 && attempts === 2, detail: 'refreshes=' + refreshes },
  { name: 'Never loops on second 401', passed: threw && r2 === 1, detail: 'r2=' + r2 },
  { name: 'Does not refresh on 500', passed: r3 === 0, detail: 'r3=' + r3 },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 4 ---
  {
    id: 'r3-grpc-realtime',
    realmId: 'realm-3-apis',
    branch: 0,
    tier: 4,
    x: 200,
    y: 730,
    requires: ['r3-react-seam'],
    gameIcon: 'waves',
    title: 'gRPC, WebSockets & SSE Backpressure',
    subtitle: 'Choosing transport wisely & bounding slow-consumer event queues',
    sourceTrack: 'roadmap-sh',
    discipline: 'sre-ops',
    xpReward: 220,
    lore: 'Broadcast firehose events to a sleepy phone without a buffer cap and one slow client swells your server’s RAM until the OOM killer slaughters the entire fleet.',
    engineeringWhy:
      'Use **SSE** for server→browser live updates (auto-reconnect, HTTP/2 friendly, Last-Event-ID), **WebSockets** only when low-latency bidirectional frames are needed, and **gRPC/Protobuf** for typed internal service-to-service RPC. Every push stream MUST bound per-client buffers and drop/disconnect slow consumers.',
    skillLabourTask:
      'Add `Last-Event-ID` resume semantics and a bounded ring-buffer cap (disconnect slow subscribers cleanly) to a live feed or notification stream design in BeaconCRM.',
    docUrl: 'https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events',
    docLabel: 'MDN: Server-Sent Events (SSE) Protocol',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Format SSE Frames & Guard Slow Consumers',
      brief:
        'Implement `formatSseEvent({ id, event, data })` returning valid wire text (`id: ...\\nevent: ...\\ndata: ...\\n\\n`, splitting multi-line `data` across separate `data:` lines!). And implement `createBoundedStreamQueue(maxSize)` returning `{ push(msg), drain() }` that enforces OOM-proof backpressure: when length hits `maxSize`, drop the oldest message and increment `droppedCount` (exposed via `stats()` returning `{ depth, dropped }`).',
      starterCode: `function formatSseEvent({ id, event, data }) {
  // BUG: breaks on multiline payloads and misses double newline terminator!
  return 'data: ' + data + '\\n';
}

function createBoundedStreamQueue(maxSize) {
  const q = [];
  return {
    push(msg) { q.push(msg); },
    drain() { return q.splice(0, q.length); },
    stats() { return { depth: q.length, dropped: 0 }; },
  };
}
`,
      solutionCode: `function formatSseEvent({ id, event, data }) {
  const lines = [];
  if (id !== undefined && id !== null) lines.push('id: ' + String(id).replace(/[\\r\\n]/g, ''));
  if (event) lines.push('event: ' + String(event).replace(/[\\r\\n]/g, ''));
  const serialized = typeof data === 'string' ? data : JSON.stringify(data);
  for (const line of serialized.split(/\\r?\\n/)) {
    lines.push('data: ' + line);
  }
  return lines.join('\\n') + '\\n\\n';
}

function createBoundedStreamQueue(maxSize) {
  const q = [];
  let dropped = 0;
  return {
    push(msg) {
      if (q.length >= maxSize) {
        q.shift();
        dropped++;
      }
      q.push(msg);
    },
    drain() {
      return q.splice(0, q.length);
    },
    stats() {
      return { depth: q.length, dropped };
    },
  };
}
`,
      hint: 'Strip CR/LF from `id`/`event` to prevent SSE frame injection! Prefix every line of `data` with `data: ` and end with `\\n\\n`. In the queue, `q.shift()` and increment `dropped` whenever `q.length >= maxSize`.',
      validatorJs: `
const fmt = exports.formatSseEvent;
const makeQ = exports.createBoundedStreamQueue;
if (typeof fmt !== 'function' || typeof makeQ !== 'function') return { passed: false, results: [{ name: 'Exports exist', passed: false, detail: 'Need formatSseEvent & createBoundedStreamQueue.' }] };
const frame = fmt({ id: '42', event: 'deal.updated', data: 'line1\\nline2' });
const q = makeQ(3);
q.push('a'); q.push('b'); q.push('c'); q.push('d'); q.push('e');
const st = q.stats();
const drained = q.drain();
const results = [
  { name: 'Valid multiline SSE frame with trailing \\n\\n', passed: frame === 'id: 42\\nevent: deal.updated\\ndata: line1\\ndata: line2\\n\\n', detail: JSON.stringify(frame) },
  { name: 'Blocks CRLF header injection in event/id', passed: !/\\n\\n/.test(fmt({ id: '1\\nfake:2', event: 'x', data: 'ok' }).slice(0, -2)) && !/\\nfake:2/.test(fmt({ id: '1\\nfake:2', event: 'x', data: 'ok' })), detail: 'Sanitize CR/LF in id/event.' },
  { name: 'Queue caps depth=3 and drops oldest (a,b)', passed: st.depth === 3 && st.dropped === 2 && drained.join(',') === 'c,d,e', detail: JSON.stringify({ st, drained }) },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why is SSE often a better choice than WebSockets for live dashboards and LLM token streaming?',
      mustCoverConcepts: [
        'Unidirectional server→client traffic fits plain HTTP/2 with native `Last-Event-ID` auto-reconnection',
        'Works cleanly through standard corporate proxies/load balancers without Upgrade handshakes',
        'Reserve WebSockets for true bidirectional low-latency protocols (collaborative cursors, games)',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `chooseTransport(req)` selecting `"sse"`, `"websocket"`, `"grpc"`, or `"rest"` based on `{ internalService, bidirectional, serverPush, latencySensitive }`.',
      starterCode: `function chooseTransport(req) { return 'rest'; }\n`,
      solutionCode: `function chooseTransport(req) {\n  if (req.internalService && req.latencySensitive) return 'grpc';\n  if (req.bidirectional) return 'websocket';\n  if (req.serverPush) return 'sse';\n  return 'rest';\n}\n`,
      validatorJs: `
const fn = exports.chooseTransport;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define chooseTransport.' }] };
const results = [
  { name: 'Internal latency-sensitive -> grpc', passed: fn({ internalService: true, latencySensitive: true, bidirectional: false, serverPush: false }) === 'grpc', detail: 'Expected grpc.' },
  { name: 'Bidirectional -> websocket', passed: fn({ internalService: false, latencySensitive: true, bidirectional: true, serverPush: true }) === 'websocket', detail: 'Expected websocket.' },
  { name: 'Server push -> sse', passed: fn({ internalService: false, latencySensitive: false, bidirectional: false, serverPush: true }) === 'sse', detail: 'Expected sse.' },
  { name: 'Plain CRUD -> rest', passed: fn({ internalService: false, latencySensitive: false, bidirectional: false, serverPush: false }) === 'rest', detail: 'Expected rest.' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r3-idempotency-keys',
    realmId: 'realm-3-apis',
    branch: 1,
    tier: 4,
    x: 500,
    y: 730,
    requires: ['r3-owasp-defense'],
    gameIcon: 'wax-seal',
    title: 'Stripe-Grade Idempotency Keys',
    subtitle: 'Atomic UNIQUE claim + payload-hash conflict detection (409) in Postgres',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 220,
    lore: 'Mobile networks drop the ACK after the charge succeeds. Seal every mutation with an Idempotency-Key and payload hash so retries replay the exact receipt — never bill twice.',
    engineeringWhy:
      'Idempotency keys stored in Postgres require `(tenant_id, key)` UNIQUE constraint + request `body_hash`. Same key + same hash replays the saved response (`200`/`201`); same key + **different** hash returns `409`/`422` conflict so bugs never silently swallow altered payloads!',
    skillLabourTask:
      'Add `idempotency_keys` backing to one critical POST endpoint in BeaconCRM (`POST /deals/:id/invoice` or webhook receiver) and write a parallel duplicate-retry integration test.',
    docUrl: 'https://brandur.org/idempotency-keys',
    docLabel: 'Brandur Leach: Implementing Stripe-Like Idempotency Keys',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Forge Atomic Idempotency Table & Replay Guard',
      brief:
        'Create table `idempotency_keys` (`tenant_id TEXT NOT NULL`, `idem_key TEXT NOT NULL`, `request_hash TEXT NOT NULL`, `status_code INT NOT NULL`, `response_json JSONB NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `PRIMARY KEY (tenant_id, idem_key)`). Also write function `claim_or_replay(p_tenant TEXT, p_key TEXT, p_hash TEXT, p_status INT, p_resp JSONB)` returning `TEXT`: insert row and return `\'created\'`; if key exists with matching `request_hash`, return `\'replayed\'`; if key exists with **different** `request_hash`, `RAISE EXCEPTION \'idempotency_conflict\'`!',
      seedSql: `-- Implement Stripe-grade idempotency claim/replay guard\n`,
      starterCode: `CREATE TABLE idempotency_keys (
  idem_key TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  status_code INT NOT NULL,
  response_json JSONB NOT NULL
);
`,
      solutionCode: `CREATE TABLE idempotency_keys (
  tenant_id TEXT NOT NULL,
  idem_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status_code INT NOT NULL,
  response_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, idem_key)
);

CREATE OR REPLACE FUNCTION claim_or_replay(
  p_tenant TEXT,
  p_key TEXT,
  p_hash TEXT,
  p_status INT,
  p_resp JSONB
) RETURNS TEXT AS $$
DECLARE
  v_existing TEXT;
BEGIN
  INSERT INTO idempotency_keys (tenant_id, idem_key, request_hash, status_code, response_json)
  VALUES (p_tenant, p_key, p_hash, p_status, p_resp)
  ON CONFLICT (tenant_id, idem_key) DO NOTHING;

  IF FOUND THEN
    RETURN 'created';
  END IF;

  SELECT request_hash INTO v_existing
  FROM idempotency_keys
  WHERE tenant_id = p_tenant AND idem_key = p_key;

  IF v_existing <> p_hash THEN
    RAISE EXCEPTION 'idempotency_conflict: payload hash mismatch';
  END IF;

  RETURN 'replayed';
END;
$$ LANGUAGE plpgsql;
`,
      hint: 'Scope PRIMARY KEY to `(tenant_id, idem_key)` so two tenants never collide! Use `INSERT ... ON CONFLICT (tenant_id, idem_key) DO NOTHING;` then inspect `FOUND`. On conflict, compare stored `request_hash` and raise on mismatch.',
      validatorJs: `
const results = [];
try {
  const c1 = await db.query("SELECT claim_or_replay('t1', 'k-100', 'sha:aaa', 201, jsonb_build_object('id', 1)) AS r");
  const c2 = await db.query("SELECT claim_or_replay('t2', 'k-100', 'sha:bbb', 201, jsonb_build_object('id', 2)) AS r");
  const rep = await db.query("SELECT claim_or_replay('t1', 'k-100', 'sha:aaa', 201, jsonb_build_object('id', 999)) AS r");
  results.push({ name: 'Tenant-scoped PK allows same key across tenants', passed: c1.rows[0].r === 'created' && c2.rows[0].r === 'created', detail: JSON.stringify([c1.rows, c2.rows]) });
  results.push({ name: 'Matching hash returns replayed without overwrite', passed: rep.rows[0].r === 'replayed', detail: JSON.stringify(rep.rows) });
} catch (e) {
  results.push({ name: 'Create & replay flow', passed: false, detail: e.message });
}
try {
  await db.exec("SELECT claim_or_replay('t1', 'k-100', 'sha:DIFF', 201, '{}'::jsonb)");
  results.push({ name: 'Rejects same key with altered payload hash', passed: false, detail: 'Altered payload did not raise conflict!' });
} catch {
  results.push({ name: 'Rejects same key with altered payload hash', passed: true, detail: 'Payload mismatch rejected cleanly.' });
}
const saved = await db.query("SELECT response_json->>'id' AS id FROM idempotency_keys WHERE tenant_id = 't1' AND idem_key = 'k-100'");
results.push({ name: 'Original cached receipt preserved (id=1)', passed: saved.rows[0]?.id === '1', detail: JSON.stringify(saved.rows) });
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'What edge case occurs when two identical retries hit your API within 2 milliseconds of each other while the first request is still running?',
      mustCoverConcepts: [
        'Store a `status = "in_progress"` lock row via `INSERT ... ON CONFLICT DO NOTHING` before running side effects',
        'Concurrent second caller sees `in_progress` and returns `409 Conflict` (retry shortly) instead of double-executing',
        'Prune expired keys after 24–72h via scheduled batch delete or partition drop',
      ],
    },
    goldChallenge: {
      timeLimitSec: 240,
      prompt: 'Add a helper function `purge_expired_idempotency(p_max_age INTERVAL)` deleting rows older than `NOW() - p_max_age` and returning `INT` count deleted (`GET DIAGNOSTICS v_cnt = ROW_COUNT;`).',
      starterCode: `CREATE TABLE idempotency_keys (tenant_id TEXT NOT NULL, idem_key TEXT NOT NULL, request_hash TEXT NOT NULL, status_code INT NOT NULL, response_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (tenant_id, idem_key));\nCREATE OR REPLACE FUNCTION purge_expired_idempotency(p_max_age INTERVAL) RETURNS INT AS $$ BEGIN RETURN 0; END; $$ LANGUAGE plpgsql;\n`,
      solutionCode: `CREATE TABLE idempotency_keys (tenant_id TEXT NOT NULL, idem_key TEXT NOT NULL, request_hash TEXT NOT NULL, status_code INT NOT NULL, response_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (tenant_id, idem_key));\nCREATE OR REPLACE FUNCTION purge_expired_idempotency(p_max_age INTERVAL) RETURNS INT AS $$\nDECLARE v_cnt INT;\nBEGIN\n  DELETE FROM idempotency_keys WHERE created_at < NOW() - p_max_age;\n  GET DIAGNOSTICS v_cnt = ROW_COUNT;\n  RETURN v_cnt;\nEND;\n$$ LANGUAGE plpgsql;\n`,
      validatorJs: `
const results = [];
await db.exec("INSERT INTO idempotency_keys (tenant_id, idem_key, request_hash, status_code, response_json, created_at) VALUES ('t1','old','h1',200,'{}'::jsonb, NOW() - interval '10 days'), ('t1','new','h2',200,'{}'::jsonb, NOW())");
const del = await db.query("SELECT purge_expired_idempotency(interval '7 days') AS n");
const left = await db.query("SELECT count(*)::int AS c FROM idempotency_keys");
results.push({ name: 'Deletes expired rows only and returns count=1', passed: del.rows[0]?.n === 1 && left.rows[0]?.c === 1, detail: 'deleted=' + del.rows[0]?.n + ' left=' + left.rows[0]?.c });
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r3-kafka-rabbitmq',
    realmId: 'realm-3-apis',
    branch: 2,
    tier: 4,
    x: 800,
    y: 730,
    requires: ['r3-singleflight-oauth'],
    gameIcon: 'hive',
    title: 'Kafka Logs vs RabbitMQ & CQRS',
    subtitle: 'Partitioned ordering guarantees, consumer groups & idempotent replay offsets',
    sourceTrack: 'roadmap-sh',
    discipline: 'sre-ops',
    xpReward: 220,
    lore: 'Kafka remembers every omen in an ordered stone scroll so future seekers can replay history; RabbitMQ delivers a raven once and burns the parchment.',
    engineeringWhy:
      'Use **Postgres Outbox** for modest volume, **RabbitMQ** for complex routing/task queues (ack & delete), and **Kafka** for high-throughput immutable event logs with multiple independent consumer groups and replay. Partition Kafka keys by aggregate (`deal_id`/`tenant_id`) to preserve per-entity ordering — and make consumers strictly idempotent!',
    skillLabourTask:
      'Write a short comparison table in BeaconCRM docs noting when to stay on Postgres `SKIP LOCKED` vs adopt RabbitMQ vs Kafka, including partition key choice and replay strategy.',
    docUrl: 'https://kafka.apache.org/documentation/#intro_concepts_and_terms',
    docLabel: 'Apache Kafka Docs: Topics, Partitions & Consumer Groups',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Simulate Partitioned Consumer-Group Dedupe',
      brief:
        'Implement `createConsumerGroupProcessor(partitionCount, seenIds)` returning `{ routePartition(key), processBatch(events) }`. `routePartition(key)` deterministically maps `key` into `[0, partitionCount - 1]` so all events for the same `dealId` stay ordered on one partition! `processBatch(events)` processes events per partition in ascending `offset` order, skipping any `event.id` already in `seenIds` (idempotency!), adding processed IDs to `seenIds`, and returning `{ applied: string[], skipped: string[], committedOffsets: Record<number, number> }`.',
      starterCode: `function createConsumerGroupProcessor(partitionCount, seenIds) {
  return {
    routePartition(key) { return Math.floor(Math.random() * partitionCount); },
    processBatch(events) { return { applied: [], skipped: [], committedOffsets: {} }; },
  };
}
`,
      solutionCode: `function createConsumerGroupProcessor(partitionCount, seenIds) {
  function routePartition(key) {
    let h = 2166136261;
    const s = String(key);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % partitionCount;
  }
  function processBatch(events) {
    const sorted = [...events].sort((a, b) => a.partition - b.partition || a.offset - b.offset);
    const applied = [];
    const skipped = [];
    const committedOffsets = {};
    for (const ev of sorted) {
      if (seenIds.has(ev.id)) {
        skipped.push(ev.id);
      } else {
        seenIds.add(ev.id);
        applied.push(ev.id);
      }
      committedOffsets[ev.partition] = Math.max(committedOffsets[ev.partition] ?? -1, ev.offset);
    }
    return { applied, skipped, committedOffsets };
  }
  return { routePartition, processBatch };
}
`,
      hint: 'Hash `key` deterministically with FNV-1a modulo `partitionCount`. Sort batch by `(partition, offset)`, track seen IDs in `seenIds`, and advance `committedOffsets[partition]` to the highest offset seen.',
      validatorJs: `
const make = exports.createConsumerGroupProcessor;
if (typeof make !== 'function') return { passed: false, results: [{ name: 'Factory exists', passed: false, detail: 'Define createConsumerGroupProcessor.' }] };
const seen = new Set(['ev-dup']);
const p = make(4, seen);
const partA1 = p.routePartition('deal-42');
const partA2 = p.routePartition('deal-42');
const out = p.processBatch([
  { id: 'ev-2', partition: 1, offset: 11 },
  { id: 'ev-1', partition: 1, offset: 10 },
  { id: 'ev-dup', partition: 0, offset: 5 },
  { id: 'ev-3', partition: 1, offset: 12 },
]);
const results = [
  { name: 'Deterministic partition routing per entity key', passed: partA1 === partA2 && partA1 >= 0 && partA1 < 4, detail: 'part=' + partA1 },
  { name: 'Processes per partition in offset order', passed: out.applied.join(',') === 'ev-1,ev-2,ev-3', detail: 'applied=' + out.applied.join(',') },
  { name: 'Skips duplicate replayed event idempotently', passed: out.skipped.join(',') === 'ev-dup', detail: 'skipped=' + out.skipped.join(',') },
  { name: 'Commits highest offsets per partition', passed: out.committedOffsets[1] === 12 && out.committedOffsets[0] === 5, detail: JSON.stringify(out.committedOffsets) },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why does adding 12 consumer instances to a Kafka consumer group subscribed to a 4-partition topic leave 8 instances completely idle?',
      mustCoverConcepts: [
        'Each Kafka partition can be assigned to at most one consumer inside a given consumer group',
        'Max parallelism equals partition count (4)',
        'Increasing partition count later breaks key-hash ordering for historical events',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `chooseBroker(req)` returning `"postgres-outbox"`, `"rabbitmq"`, or `"kafka"` given `{ msgsPerSec, needsReplay, multiConsumerFanout, complexRouting }`.',
      starterCode: `function chooseBroker(req) { return 'kafka'; }\n`,
      solutionCode: `function chooseBroker(req) {\n  if (req.needsReplay || req.msgsPerSec >= 10000 || req.multiConsumerFanout) return 'kafka';\n  if (req.complexRouting) return 'rabbitmq';\n  return 'postgres-outbox';\n}\n`,
      validatorJs: `
const fn = exports.chooseBroker;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define chooseBroker.' }] };
const results = [
  { name: 'Replay/high-throughput -> kafka', passed: fn({ msgsPerSec: 20000, needsReplay: true, multiConsumerFanout: true, complexRouting: false }) === 'kafka', detail: 'Expected kafka.' },
  { name: 'Complex exchange routing -> rabbitmq', passed: fn({ msgsPerSec: 500, needsReplay: false, multiConsumerFanout: false, complexRouting: true }) === 'rabbitmq', detail: 'Expected rabbitmq.' },
  { name: 'Moderate transactional app -> postgres-outbox', passed: fn({ msgsPerSec: 80, needsReplay: false, multiConsumerFanout: false, complexRouting: false }) === 'postgres-outbox', detail: 'Avoid premature Kafka!' },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },

  // --- Tier 5 Convergence & Keystone ---
  {
    id: 'r3-deadletter-backoff',
    realmId: 'realm-3-apis',
    branch: 0,
    tier: 5,
    x: 340,
    y: 930,
    requires: ['r3-grpc-realtime', 'r3-idempotency-keys'],
    gameIcon: 'skull-crossed-bones',
    title: 'Jittered Backoff & Dead-Letter Queues',
    subtitle: 'Full-jitter exponential backoff + poison-pill DLQ isolation',
    sourceTrack: 'sre',
    discipline: 'sre-ops',
    xpReward: 340,
    lore: 'Without jitter, a recovered service faces ten thousand angry retriers striking on the exact same heartbeat. Scatter the storm and exile poison pills to the Dead-Letter crypt.',
    engineeringWhy:
      'Bare exponential backoff (`1s, 2s, 4s`) synchronizes retry waves after an outage; AWS-recommended **Full Jitter** (`rand() * min(cap, base * 2^attempt)`) spreads load smoothly. Non-retryable poison pills (`4xx` schema bugs) go straight to a **DLQ** so they never stall healthy messages.',
    skillLabourTask:
      'Configure full-jitter exponential backoff, max retry cap, and DLQ inspection/replay metadata on one background worker in BeaconCRM or work repo.',
    docUrl: 'https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/',
    docLabel: 'AWS Architecture Blog: Exponential Backoff & Jitter',
    bronzeTrial: {
      runner: 'ts-worker',
      title: 'Build Full-Jitter Retry & DLQ Dispatcher',
      brief:
        'Implement `computeFullJitterDelayMs(attempt, baseMs, capMs, randFn)` returning `Math.floor(randFn() * Math.min(capMs, baseMs * Math.pow(2, attempt)))`. And implement `routeFailedJob(job, err, maxAttempts, randFn)` where `job = { id, attempts }`, `err = { retryable, message }`: if `!err.retryable` OR `job.attempts >= maxAttempts`, return `{ queue: "dlq", delayMs: 0, reason }`; otherwise return `{ queue: "retry", delayMs: computeFullJitterDelayMs(job.attempts, 1000, 30000, randFn), reason }`.',
      starterCode: `function computeFullJitterDelayMs(attempt, baseMs, capMs, randFn) {
  // BUG: unbounded deterministic exponential backoff (no cap, no jitter)!
  return baseMs * Math.pow(2, attempt);
}

function routeFailedJob(job, err, maxAttempts, randFn) {
  return { queue: 'retry', delayMs: 1000, reason: 'always retry' };
}
`,
      solutionCode: `function computeFullJitterDelayMs(attempt, baseMs, capMs, randFn) {
  const ceil = Math.min(capMs, baseMs * Math.pow(2, Math.max(0, attempt)));
  return Math.floor(randFn() * ceil);
}

function routeFailedJob(job, err, maxAttempts, randFn) {
  if (!err || !err.retryable) {
    return { queue: 'dlq', delayMs: 0, reason: 'non-retryable poison pill: ' + (err?.message || 'unknown') };
  }
  if (job.attempts >= maxAttempts) {
    return { queue: 'dlq', delayMs: 0, reason: 'max attempts exhausted (' + job.attempts + '/' + maxAttempts + ')' };
  }
  const delayMs = computeFullJitterDelayMs(job.attempts, 1000, 30000, randFn);
  return { queue: 'retry', delayMs, reason: 'scheduled retry with full jitter' };
}
`,
      hint: 'Cap the ceiling at `Math.min(capMs, baseMs * 2^attempt)` then multiply by `randFn()` and `Math.floor`. Poison pills (`!err.retryable`) and exhausted jobs (`attempts >= maxAttempts`) both route to `"dlq"` with `delayMs: 0`.',
      validatorJs: `
const calc = exports.computeFullJitterDelayMs;
const route = exports.routeFailedJob;
if (typeof calc !== 'function' || typeof route !== 'function') return { passed: false, results: [{ name: 'Exports exist', passed: false, detail: 'Need both functions.' }] };
const lo = calc(3, 1000, 30000, () => 0);
const hi = calc(10, 1000, 30000, () => 0.9999);
const poison = route({ id: 'j1', attempts: 1 }, { retryable: false, message: 'bad JSON' }, 5, () => 0.5);
const maxed = route({ id: 'j2', attempts: 5 }, { retryable: true, message: 'timeout' }, 5, () => 0.5);
const ret = route({ id: 'j3', attempts: 2 }, { retryable: true, message: '503' }, 5, () => 0.5);
const results = [
  { name: 'Full jitter bounds [0, min(cap, base*2^n)]', passed: lo === 0 && hi === 29997, detail: 'lo=' + lo + ' hi=' + hi },
  { name: 'Non-retryable poison pill goes straight to DLQ', passed: poison.queue === 'dlq' && poison.delayMs === 0, detail: JSON.stringify(poison) },
  { name: 'Exhausted retries move to DLQ', passed: maxed.queue === 'dlq' && maxed.delayMs === 0, detail: JSON.stringify(maxed) },
  { name: 'Retryable under max gets jittered backoff', passed: ret.queue === 'retry' && ret.delayMs === 2000, detail: JSON.stringify(ret) },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'What metadata must a Dead-Letter Queue entry keep so an engineer can safely replay it during a post-incident cleanup?',
      mustCoverConcepts: [
        'Original payload, event ID / idempotency key, origin queue/topic, attempt count, last error code/stack summary, and timestamp',
        'Fix the root bug or schema incompatibility *before* replaying, and throttle replay rate so you don’t DDoS the freshly recovered service',
      ],
    },
    goldChallenge: {
      timeLimitSec: 180,
      prompt: 'Implement `replayDlqBatch(items, handler, maxPerSecond)` processing DLQ items sequentially with a redrive check: skip items already marked `replayed === true`, mark successes `replayed: true`, and return `{ replayedCount, failedIds, skippedCount }`.',
      starterCode: `async function replayDlqBatch(items, handler) { return { replayedCount: 0, failedIds: [], skippedCount: 0 }; }\n`,
      solutionCode: `async function replayDlqBatch(items, handler) {\n  let replayedCount = 0;\n  let skippedCount = 0;\n  const failedIds = [];\n  for (const item of items) {\n    if (item.replayed) { skippedCount++; continue; }\n    try {\n      await handler(item);\n      item.replayed = true;\n      replayedCount++;\n    } catch {\n      failedIds.push(item.id);\n    }\n  }\n  return { replayedCount, failedIds, skippedCount };\n}\n`,
      validatorJs: `
const fn = exports.replayDlqBatch;
if (typeof fn !== 'function') return { passed: false, results: [{ name: 'Function exists', passed: false, detail: 'Define replayDlqBatch.' }] };
const items = [{ id: 'a', replayed: true }, { id: 'b', replayed: false }, { id: 'c', replayed: false }];
const res = await fn(items, async (it) => { if (it.id === 'c') throw new Error('still bad'); });
const results = [
  { name: 'Skips already-replayed & isolates failures', passed: res.skippedCount === 1 && res.replayedCount === 1 && res.failedIds.join(',') === 'c' && items[1].replayed === true, detail: JSON.stringify(res) },
];
return { passed: results.every((r) => r.passed), results };
`,
    },
  },
  {
    id: 'r3-keystone-bifrost',
    realmId: 'realm-3-apis',
    branch: 2,
    tier: 5,
    x: 660,
    y: 930,
    requires: ['r3-idempotency-keys', 'r3-kafka-rabbitmq'],
    gameIcon: 'bridge',
    title: 'Keystone · High Marshal of Contracts',
    subtitle: 'Idempotent webhook ingest + transactional outbox + SKIP LOCKED drain in one atomic flow',
    sourceTrack: 'backend-monk',
    discipline: 'manual-spine',
    xpReward: 420,
    lore: 'When the Bifrost bridge stands complete, no duplicate webhook can strike twice, no crash can swallow an event, and Chimera’s thousand retries shatter harmlessly against your ledger.',
    engineeringWhy:
      'Every reliable SaaS integration combines **all three** Realm III pillars inside one Postgres transaction: (1) tenant-scoped idempotency dedupe with hash guard, (2) business table write, and (3) durable outbox row staged atomically for `SKIP LOCKED` workers.',
    skillLabourTask:
      'Walk your mentor or PR reviewer through BeaconCRM’s end-to-end webhook -> idempotency -> business write -> outbox -> worker delivery path and prove zero duplicate side effects on forced replay.',
    docUrl: 'https://brandur.org/idempotency-keys',
    docLabel: 'Brandur Leach: Reliable Transactions, Idempotency & Outbox',
    bronzeTrial: {
      runner: 'pglite-sql',
      title: 'Atomic Webhook Ingest + Idempotency + Outbox',
      brief:
        'Implement `ingest_payment_webhook(p_tenant TEXT, p_event_id TEXT, p_hash TEXT, p_deal_id BIGINT, p_amount BIGINT)` returning `TEXT`: (1) atomically insert into `webhook_receipts (tenant_id, event_id, body_hash)` (`PRIMARY KEY (tenant_id, event_id)`) — if already exists with same `body_hash` return `\'duplicate\'` WITHOUT inserting a second payment or outbox event; if `body_hash` differs, `RAISE EXCEPTION \'hash_mismatch\'`! (2) Otherwise insert into `payments (tenant_id, deal_id, amount_cents)` AND stage `outbox_events (tenant_id, event_type, aggregate_id)` with `\'payment.settled\'`, returning `\'processed\'`. (Also ensure `amount_cents > 0` check!).',
      seedSql: `CREATE TABLE webhook_receipts (
  tenant_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  body_hash TEXT NOT NULL,
  PRIMARY KEY (tenant_id, event_id)
);
CREATE TABLE payments (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  deal_id BIGINT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0)
);
CREATE TABLE outbox_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  aggregate_id BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);
`,
      starterCode: `CREATE OR REPLACE FUNCTION ingest_payment_webhook(
  p_tenant TEXT, p_event_id TEXT, p_hash TEXT, p_deal_id BIGINT, p_amount BIGINT
) RETURNS TEXT AS $$
BEGIN
  -- BUG: no idempotency dedupe, no hash check, no outbox event!
  INSERT INTO payments (tenant_id, deal_id, amount_cents) VALUES (p_tenant, p_deal_id, p_amount);
  RETURN 'processed';
END;
$$ LANGUAGE plpgsql;
`,
      solutionCode: `CREATE OR REPLACE FUNCTION ingest_payment_webhook(
  p_tenant TEXT, p_event_id TEXT, p_hash TEXT, p_deal_id BIGINT, p_amount BIGINT
) RETURNS TEXT AS $$
DECLARE
  v_hash TEXT;
BEGIN
  INSERT INTO webhook_receipts (tenant_id, event_id, body_hash)
  VALUES (p_tenant, p_event_id, p_hash)
  ON CONFLICT (tenant_id, event_id) DO NOTHING;

  IF NOT FOUND THEN
    SELECT body_hash INTO v_hash
    FROM webhook_receipts
    WHERE tenant_id = p_tenant AND event_id = p_event_id;
    IF v_hash <> p_hash THEN
      RAISE EXCEPTION 'hash_mismatch for event %', p_event_id;
    END IF;
    RETURN 'duplicate';
  END IF;

  INSERT INTO payments (tenant_id, deal_id, amount_cents)
  VALUES (p_tenant, p_deal_id, p_amount);

  INSERT INTO outbox_events (tenant_id, event_type, aggregate_id, status)
  VALUES (p_tenant, 'payment.settled', p_deal_id, 'pending');

  RETURN 'processed';
END;
$$ LANGUAGE plpgsql;
`,
      hint: 'Insert into `webhook_receipts ... ON CONFLICT (tenant_id, event_id) DO NOTHING`. If `NOT FOUND`, compare stored `body_hash` (raise on mismatch or return `\'duplicate\'`). Otherwise insert both `payments` and `outbox_events` inside the same call!',
      validatorJs: `
const results = [];
const r1 = await db.query("SELECT ingest_payment_webhook('t1', 'evt_1', 'h1', 42, 9900) AS r");
const r2 = await db.query("SELECT ingest_payment_webhook('t1', 'evt_1', 'h1', 42, 9900) AS r");
const pays = await db.query("SELECT count(*)::int AS c FROM payments WHERE tenant_id = 't1'");
const ob = await db.query("SELECT count(*)::int AS c, min(event_type) AS et FROM outbox_events WHERE tenant_id = 't1'");
results.push({ name: 'First webhook creates exactly 1 payment + 1 outbox row', passed: r1.rows[0].r === 'processed' && pays.rows[0].c === 1 && ob.rows[0].c === 1 && ob.rows[0].et === 'payment.settled', detail: JSON.stringify({ r1: r1.rows, pays: pays.rows, ob: ob.rows }) });
results.push({ name: 'Duplicate retry returns duplicate without side effects', passed: r2.rows[0].r === 'duplicate' && pays.rows[0].c === 1 && ob.rows[0].c === 1, detail: JSON.stringify(r2.rows) });
try {
  await db.exec("SELECT ingest_payment_webhook('t1', 'evt_1', 'TAMPERED', 42, 9900)");
  results.push({ name: 'Rejects same event_id with tampered hash', passed: false, detail: 'Tampered payload allowed!' });
} catch {
  results.push({ name: 'Rejects same event_id with tampered hash', passed: true, detail: 'Raised hash_mismatch.' });
}
try {
  await db.exec("SELECT ingest_payment_webhook('t1', 'evt_bad', 'hbad', 42, -50)");
  results.push({ name: 'Rolls back receipt atomically on CHECK failure', passed: false, detail: 'Negative payment accepted!' });
} catch {
  const ghost = await db.query("SELECT count(*)::int AS c FROM webhook_receipts WHERE event_id = 'evt_bad'");
  results.push({ name: 'Rolls back receipt atomically on CHECK failure', passed: ghost.rows[0].c === 0, detail: 'ghost receipts=' + ghost.rows[0].c });
}
return { passed: results.every((r) => r.passed), results };
`,
    },
    oralRubric: {
      question:
        'Why does an automatic rollback of the `webhook_receipts` row when the `payments` CHECK fails save you from a subtle permanent-drop outage?',
      mustCoverConcepts: [
        'If the receipt were committed in a separate step or outside the transaction, future valid retries would see `duplicate` and silently drop the payment forever',
        'Single Postgres transaction ensures receipt, business row, and outbox row commit or roll back all-or-nothing',
      ],
    },
    goldChallenge: {
      timeLimitSec: 300,
      prompt: 'Write `drain_payment_outbox(p_limit INT)` claiming pending `outbox_events` using `FOR UPDATE SKIP LOCKED`, transitioning them to `status = \'dispatched\'`, and returning `SETOF outbox_events`.',
      starterCode: `CREATE OR REPLACE FUNCTION drain_payment_outbox(p_limit INT) RETURNS SETOF outbox_events AS $$ SELECT * FROM outbox_events LIMIT p_limit; $$ LANGUAGE sql;\n`,
      solutionCode: `CREATE OR REPLACE FUNCTION drain_payment_outbox(p_limit INT) RETURNS SETOF outbox_events AS $$\n  WITH claimed AS (\n    SELECT id FROM outbox_events\n    WHERE status = 'pending'\n    ORDER BY id\n    LIMIT p_limit\n    FOR UPDATE SKIP LOCKED\n  )\n  UPDATE outbox_events o SET status = 'dispatched'\n  FROM claimed WHERE o.id = claimed.id\n  RETURNING o.*;\n$$ LANGUAGE sql;\n`,
      validatorJs: `
const results = [];
await db.exec("INSERT INTO outbox_events (tenant_id, event_type, aggregate_id, status) VALUES ('t1','payment.settled',1,'pending'),('t1','payment.settled',2,'pending'),('t1','payment.settled',3,'dispatched')");
const c1 = await db.query("SELECT id, status FROM drain_payment_outbox(2)");
const c2 = await db.query("SELECT count(*)::int AS c FROM drain_payment_outbox(5)");
results.push({ name: 'Uses SKIP LOCKED and drains only pending rows once', passed: /SKIP\\s+LOCKED/i.test(userSql) && c1.rows.length === 2 && c1.rows.every((r) => r.status === 'dispatched') && c2.rows[0].c === 0, detail: JSON.stringify({ c1: c1.rows, c2: c2.rows }) });
return { passed: results.every((x) => x.passed), results };
`,
    },
  },
];
