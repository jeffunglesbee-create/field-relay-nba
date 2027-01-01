// probe-nba-cdn-cadence.mjs -- two premises of a runner mirror of cdn.nba.com, measured on a runner while NBA games are in play
// (outbox/ADR-007-cdn-nba-com-play-by-play-mirror-2027-01-01.md, "WHAT PROCEEDS WITHOUT THE ANSWER"):
//   1. does the CDN keep answering ONE runner address over hundreds of reads at a mirror's cadence?
//   2. which feed shows a field goal attempt first, the CDN's play-by-play or ESPN's summary, read side by side from the same machine?
// Read-only. No payload is stored or committed: the artifact holds counts, statuses and timings. It prints what it measured and
// draws no conclusion. Every count carries its denominator, and a read that failed is counted as unread, never as zero.
//   node scripts/probe-nba-cdn-cadence.mjs [--self-test]      env: PASS_S (default 10), DURATION_MIN (default 12), MAX_GAMES (default 3)
import { writeFileSync } from 'node:fs';

const NBA_H = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36', Referer: 'https://www.nba.com/', Origin: 'https://www.nba.com' };
const CDN = 'https://cdn.nba.com/static/json/liveData';
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';

// ---------- pure parts (the self-test drives these) ----------
// An attempt is named by period, game clock and made or missed, plus its ordinal among attempts sharing all three, so a feed
// that holds one attempt the other lacks does not shift every later attempt (the first run, 2027-01-01 23:23Z: ESPN held 91
// attempts to the CDN's 90 from the first pass to the last, and a count-based comparison read that offset as lateness).
export const clockS = (c) => {
  const str = String(c);
  let m = /^PT(\d+)M(\d+(?:\.\d+)?)S$/.exec(str);
  if (m) return Math.round((Number(m[1]) * 60 + Number(m[2])) * 10) / 10;
  m = /^(\d+):(\d{2})$/.exec(str);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = /^(\d+(?:\.\d+)?)$/.exec(str);
  return m ? Number(m[1]) : null;
};
// rows: [{ period, clock, made }] in feed order. Returns one key per row, or null where period or clock is unreadable.
export function keysOf(rows) {
  const seen = new Map();
  return rows.map((r) => {
    const c = clockS(r.clock);
    if (!Number.isInteger(r.period) || c === null) return null;
    const base = `${r.period}|${c}|${r.made ? 1 : 0}`;
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    return `${base}#${n}`;
  });
}
export const cdnRow = (a) => ({ period: a.period, clock: a.clock, made: a.shotResult === 'Made' });
export const espnRow = (p) => ({ period: p.period?.number, clock: p.clock?.displayValue, made: p.scoringPlay === true });
// seen: Map(key -> t, or 'pre' for a key already there at the first readable pass, whose first appearance is not known).
export function track(seen, keys, t) {
  const first = seen.size === 0 && !seen.started;
  for (const k of keys) if (k !== null && !seen.has(k)) seen.set(k, first ? 'pre' : t);
  seen.started = true;
}
export function compareSeen(cdn, espn) {
  const deltas = [];
  let preBoth = 0; let cdnOnly = 0; let espnOnly = 0; let espnHadCdnNew = 0; let cdnHadEspnNew = 0;
  for (const [k, t] of cdn) {
    if (!espn.has(k)) { cdnOnly++; continue; }
    const u = espn.get(k);
    if (t === 'pre' && u === 'pre') preBoth++;
    else if (t === 'pre') cdnHadEspnNew++;
    else if (u === 'pre') espnHadCdnNew++;
    else deltas.push(t - u);
  }
  for (const k of espn.keys()) if (!cdn.has(k)) espnOnly++;
  return { both: deltas.length, cdnFirst: deltas.filter((d) => d < 0).length, same: deltas.filter((d) => d === 0).length, espnFirst: deltas.filter((d) => d > 0).length, medianMs: median(deltas), preBoth, cdnHadEspnNew, espnHadCdnNew, cdnOnly, espnOnly };
}
export function median(xs) {
  const v = xs.filter(Number.isFinite).sort((x, y) => x - y);
  if (!v.length) return null;
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
}
export const cdnShots = (j) => (Array.isArray(j?.game?.actions) ? j.game.actions.filter((x) => x.isFieldGoal === 1) : null);
export const espnShots = (j) => (Array.isArray(j?.plays) ? j.plays.filter((p) => p.shootingPlay === true && !/^Free Throw/.test(String(p.type?.text))) : null);

function selfTest() {
  const fails = [];
  let rows = 0;
  const eq = (name, got, want) => { rows++; if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
  eq('clock, the CDN form', clockS('PT05M53.00S'), 353);
  eq('clock, the CDN form under a minute', clockS('PT00M45.30S'), 45.3);
  eq('clock, ESPN minutes and seconds', clockS('5:53'), 353);
  eq('clock, ESPN under a minute', clockS('45.3'), 45.3);
  eq('clock, unreadable is null and not zero', clockS('end'), null);
  const R = (period, clock, made) => ({ period, clock, made });
  eq('two attempts in the same second with the same result get their own keys', keysOf([R(1, '5:53', false), R(1, '5:53', false), R(1, '5:53', true)]), ['1|353|0#0', '1|353|0#1', '1|353|1#0']);
  eq('a row with no period has no key', keysOf([R(undefined, '5:53', true), R(2, 'x', true)]), [null, null]);
  eq('the two feeds name one attempt alike', [keysOf([cdnRow({ period: 3, clock: 'PT05M53.00S', shotResult: 'Made' })])[0], keysOf([espnRow({ period: { number: 3 }, clock: { displayValue: '5:53' }, scoringPlay: true })])[0]], ['3|353|1#0', '3|353|1#0']);
  // ESPN holds an extra attempt (x) from the start. a is in both at the start. b: CDN at 10 s, ESPN at 20 s. c: ESPN at 20 s, CDN at 30 s.
  const cdn = new Map(); const espn = new Map();
  track(cdn, ['a'], 0); track(espn, ['x', 'a'], 0);
  track(cdn, ['a', 'b'], 10000); track(espn, ['x', 'a'], 10000);
  track(cdn, ['a', 'b'], 20000); track(espn, ['x', 'a', 'b', 'c'], 20000);
  track(cdn, ['a', 'b', 'c', null], 30000); track(espn, ['x', 'a', 'b', 'c'], 30000);
  eq('an extra attempt in one feed does not shift the rest', compareSeen(cdn, espn), { both: 2, cdnFirst: 1, same: 0, espnFirst: 1, medianMs: 0, preBoth: 1, cdnHadEspnNew: 0, espnHadCdnNew: 0, cdnOnly: 0, espnOnly: 1 });
  eq('the sign says which feed was first', [compareSeen(new Map([['a', 10000]]), new Map([['a', 30000]])).cdnFirst, compareSeen(new Map([['a', 30000]]), new Map([['a', 10000]])).cdnFirst, compareSeen(new Map([['a', 10000]]), new Map([['a', 30000]])).medianMs], [1, 0, -20000]);
  const e2 = new Map(); const c2 = new Map();
  track(c2, [], 0); track(e2, ['p'], 0); track(c2, ['p', 'q'], 10000); track(e2, ['p'], 10000);
  eq('an empty first pass still counts as the first pass', compareSeen(c2, e2), { both: 0, cdnFirst: 0, same: 0, espnFirst: 0, medianMs: null, preBoth: 0, cdnHadEspnNew: 0, espnHadCdnNew: 1, cdnOnly: 1, espnOnly: 0 });
  eq('median of nothing is null, not zero', median([]), null);
  eq('cdn field goals', cdnShots({ game: { actions: [{ isFieldGoal: 1 }, { isFieldGoal: 0 }, {}] } })?.length, 1);
  eq('cdn without actions is unread', cdnShots({ game: {} }), null);
  eq('espn field goals leave free throws out', espnShots({ plays: [{ shootingPlay: true, type: { text: 'Jump Shot' } }, { shootingPlay: true, type: { text: 'Free Throw - 1 of 2' } }, { shootingPlay: false }] })?.length, 1);
  eq('espn without plays is unread', espnShots({}), null);
  if (fails.length) { console.log(`self-test FAILED, ${fails.length} of ${rows}:\n  ${fails.join('\n  ')}`); process.exit(1); }
  console.log(`self-test passed, ${rows} of ${rows}`);
}

// ---------- the measurement ----------
const lines = [];
const log = (s = '') => { console.log(s); lines.push(s); };
const tally = (arr) => { const m = {}; for (const x of arr) m[String(x)] = (m[String(x)] || 0) + 1; return JSON.stringify(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, headers, timeoutMs = 8000) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* the caller sees json: null */ }
    return { status: r.status, ms: Date.now() - t0, bytes: text.length, json, etag: r.headers.get('etag') };
  } catch (e) {
    return { status: 0, ms: Date.now() - t0, bytes: 0, json: null, etag: null, err: `${e.name}: ${e.message}` };
  }
}
const ageS = (iso, now) => { const t = Date.parse(iso); return Number.isFinite(t) ? (now - t) / 1000 : null; };

async function measure() {
  const PASS_MS = Number(process.env.PASS_S || 10) * 1000;
  const DURATION_MS = Number(process.env.DURATION_MIN || 12) * 60000;
  const MAX_GAMES = Number(process.env.MAX_GAMES || 3);
  log(`=== NBA CDN cadence probe (${new Date().toISOString()}) pass=${PASS_MS / 1000}s duration=${DURATION_MS / 60000}min max games=${MAX_GAMES} ===`);
  log('Read-only. One GitHub-hosted runner, one address, one evening. No payload is kept.');

  const sb = await get(`${CDN}/scoreboard/todaysScoreboard_00.json`, NBA_H);
  const cdnGames = sb.json?.scoreboard?.games;
  log(`\nCDN scoreboard: status=${sb.status} ms=${sb.ms} bytes=${sb.bytes} games=${Array.isArray(cdnGames) ? cdnGames.length : 'unread'}`);
  const es = await get(`${ESPN}/scoreboard`, {});
  const espnEvents = es.json?.events;
  log(`ESPN scoreboard: status=${es.status} ms=${es.ms} events=${Array.isArray(espnEvents) ? espnEvents.length : 'unread'}`);
  if (!Array.isArray(cdnGames) || !Array.isArray(espnEvents)) { log('A scoreboard was not read: nothing measured.'); return; }

  const inPlay = cdnGames.filter((g) => g.gameStatus === 2);
  const games = [];
  for (const g of inPlay) {
    const ev = espnEvents.find((e) => {
      const names = (e.competitions?.[0]?.competitors || []).map((c) => c.team?.name);
      return names.includes(g.homeTeam?.teamName) && names.includes(g.awayTeam?.teamName);
    });
    if (ev) games.push({ gid: g.gameId, event: ev.id, label: `${g.awayTeam?.teamTricode} @ ${g.homeTeam?.teamTricode}`, cdn: [], espn: [], cdnSeen: new Map(), espnSeen: new Map(), cdnUnkeyed: null, espnUnkeyed: null, cdnStatus: [], espnStatus: [], cdnMs: [], cdnAge: [], espnAge: [], etag: null, lastCdn: null, lastEspn: null, n304: 0 });
  }
  log(`games in play on the CDN scoreboard: ${inPlay.length}; joined to an ESPN event by both team names: ${games.length} of ${inPlay.length}; watched: ${Math.min(games.length, MAX_GAMES)} of ${games.length}`);
  games.length = Math.min(games.length, MAX_GAMES);
  if (!games.length) { log('No game in play was joined: nothing measured.'); return; }

  const start = Date.now();
  let passes = 0;
  while (Date.now() - start < DURATION_MS) {
    const t = Date.now();
    passes++;
    await Promise.all(games.map(async (g) => {
      const c = await get(`${CDN}/playbyplay/playbyplay_${g.gid}.json`, g.etag ? { ...NBA_H, 'If-None-Match': g.etag } : NBA_H);
      const now = Date.now();
      g.cdnStatus.push(c.status);
      g.cdnMs.push(c.ms);
      if (c.status === 304) { g.n304++; g.cdn.push({ t, n: g.lastCdn ? g.lastCdn.length : null }); }
      else {
        const shots = c.status === 200 ? cdnShots(c.json) : null;
        if (shots) { g.lastCdn = shots; g.etag = c.etag; const ks = keysOf(shots.map(cdnRow)); track(g.cdnSeen, ks, t); g.cdnUnkeyed = ks.filter((k) => k === null).length; const acts = c.json.game.actions; g.cdnAge.push(ageS(acts[acts.length - 1]?.timeActual, now)); }
        g.cdn.push({ t, n: shots ? shots.length : null });
      }
      const e = await get(`${ESPN}/summary?event=${g.event}`, {});
      const now2 = Date.now();
      g.espnStatus.push(e.status);
      const eshots = e.status === 200 ? espnShots(e.json) : null;
      if (eshots) { g.lastEspn = eshots; const ks = keysOf(eshots.map(espnRow)); track(g.espnSeen, ks, t); g.espnUnkeyed = ks.filter((k) => k === null).length; const ps = e.json.plays; g.espnAge.push(ageS(ps[ps.length - 1]?.wallclock, now2)); }
      g.espn.push({ t, n: eshots ? eshots.length : null });
    }));
    const wait = PASS_MS - (Date.now() - t);
    if (wait > 0) await sleep(wait);
  }

  log(`\n## 1. Sustained reads from one runner address (${passes} passes over ${Math.round((Date.now() - start) / 1000)} s)`);
  for (const g of games) {
    const firstBad = g.cdnStatus.findIndex((s) => s !== 200 && s !== 304);
    log(`${g.label} gid=${g.gid} event=${g.event}`);
    log(`  CDN play-by-play: ${g.cdnStatus.length} reads, by status ${tally(g.cdnStatus)}; first read that was neither 200 nor 304: ${firstBad === -1 ? 'none' : `pass ${firstBad + 1}`}; ms median ${median(g.cdnMs)} max ${Math.max(...g.cdnMs)}; etag on the last 200: ${g.etag ? 'present' : 'absent'}`);
    log(`  ESPN summary:     ${g.espnStatus.length} reads, by status ${tally(g.espnStatus)}`);
  }
  const all = games.flatMap((g) => g.cdnStatus);
  log(`all games: ${all.length} CDN play-by-play reads, by status ${tally(all)}`);

  log('\n## 2. Which feed showed a field goal attempt first (both read from this runner in the same pass)');
  log(`An attempt is named by period, game clock and made or missed. First seen = the first pass that held it. Resolution: one pass, ${PASS_MS / 1000} s.`);
  for (const g of games) {
    const both = g.cdn.map((p, i) => [p.n, g.espn[i].n]).filter(([a, b]) => a !== null && b !== null);
    const h = compareSeen(g.cdnSeen, g.espnSeen);
    log(`${g.label}: both feeds read at ${both.length} of ${passes} passes; attempt counts (CDN, ESPN) at the first such pass ${JSON.stringify(both[0])} and the last ${JSON.stringify(both[both.length - 1])}`);
    log(`  attempts with no readable period or clock at the last read: CDN ${g.cdnUnkeyed}, ESPN ${g.espnUnkeyed}`);
    log(`  first seen during the watch in both feeds: ${h.both}; CDN first: ${h.cdnFirst}; same pass: ${h.same}; ESPN first: ${h.espnFirst}; median (CDN minus ESPN): ${h.medianMs === null ? 'none' : `${h.medianMs / 1000} s`}`);
    log(`  in both at the first pass: ${h.preBoth}; in the CDN at the first pass and new in ESPN later: ${h.cdnHadEspnNew}; in ESPN at the first pass and new in the CDN later: ${h.espnHadCdnNew}; never in ESPN: ${h.cdnOnly}; never in the CDN: ${h.espnOnly}`);
    log(`  age of the newest event when read, median: CDN ${fmt(median(g.cdnAge))} s (${g.cdnAge.filter(Number.isFinite).length} of ${g.cdnAge.length} readable), ESPN ${fmt(median(g.espnAge))} s (${g.espnAge.filter(Number.isFinite).length} of ${g.espnAge.length} readable). Each is the provider's own clock against this runner's.`);
    if (g.lastCdn && g.lastEspn) {
      const ck = keysOf(g.lastCdn.map(cdnRow)); const ek = keysOf(g.lastEspn.map(espnRow));
      const eAt = new Map(ek.map((k, i) => [k, i]));
      const dx = []; const dxFlip = []; const dy = [];
      let matched = 0;
      ck.forEach((k, i) => {
        if (k === null || !eAt.has(k)) return;
        matched++;
        const a = g.lastCdn[i]; const b = g.lastEspn[eAt.get(k)];
        const ex = b.coordinate?.x; const ey = b.coordinate?.y;
        if ([a.xLegacy, a.yLegacy, ex, ey].every(Number.isFinite)) { dx.push(Math.abs(ex - (25 + a.xLegacy / 10))); dxFlip.push(Math.abs(ex - (25 - a.xLegacy / 10))); dy.push(Math.abs(ey - a.yLegacy / 10)); }
      });
      const cSet = new Set(ck);
      log(`  at the last read: ${matched} attempts named alike, of ${g.lastCdn.length} in the CDN and ${g.lastEspn.length} in ESPN`);
      log(`  in the CDN only: ${JSON.stringify(ck.map((k, i) => (k !== null && !eAt.has(k) ? `${k} ${g.lastCdn[i].subType}` : null)).filter(Boolean).slice(0, 12))}`);
      log(`  in ESPN only: ${JSON.stringify(ek.map((k, i) => (k !== null && !cSet.has(k) ? `${k} ${g.lastEspn[i].type?.text}` : null)).filter(Boolean).slice(0, 12))}`);
      log(`  position, over ${dx.length} of ${matched} matched pairs with all four numbers: median |ESPN x - (25 + xLegacy/10)| = ${fmt(median(dx))} ft, within 1 ft on ${dx.filter((d) => d <= 1).length}; with the sign flipped = ${fmt(median(dxFlip))} ft; median |ESPN y - yLegacy/10| = ${fmt(median(dy))} ft, within 1 ft on ${dy.filter((d) => d <= 1).length}`);
      log(`  keys of one CDN field goal action: ${Object.keys(g.lastCdn[g.lastCdn.length - 1] || {}).join(',')}`);
      // The shape a mirror's transform would read: types, the few enumerations, and the range of each position field. No row is printed.
      const one = g.lastCdn[g.lastCdn.length - 1] || {};
      log(`  types of that action: ${Object.entries(one).map(([k, v]) => `${k}:${v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v}`).join(' ')}`);
      for (const k of ['actionType', 'subType', 'shotResult', 'descriptor', 'area']) log(`  ${k} over ${g.lastCdn.length} field goals: ${tally(g.lastCdn.map((x) => x[k]))}`);
      for (const k of ['x', 'y', 'xLegacy', 'yLegacy', 'shotDistance']) { const v = g.lastCdn.map((x) => x[k]).filter(Number.isFinite); log(`  ${k}: finite on ${v.length} of ${g.lastCdn.length}${v.length ? `, min ${Math.min(...v)} max ${Math.max(...v)}` : ''}`); }
      for (const k of ['personId', 'playerNameI', 'teamTricode', 'teamId', 'timeActual', 'clock', 'orderNumber', 'actionNumber']) log(`  ${k}: present on ${g.lastCdn.filter((x) => x[k] !== undefined && x[k] !== null && x[k] !== '').length} of ${g.lastCdn.length}`);
      const ec = g.lastEspn.map((x) => x.coordinate).filter((c) => c && Number.isFinite(c.x) && Number.isFinite(c.y));
      log(`  ESPN coordinate: finite on ${ec.length} of ${g.lastEspn.length}${ec.length ? `, x ${Math.min(...ec.map((c) => c.x))} to ${Math.max(...ec.map((c) => c.x))}, y ${Math.min(...ec.map((c) => c.y))} to ${Math.max(...ec.map((c) => c.y))}` : ''}`);
    } else log(`  final comparison not made: CDN ${g.lastCdn ? 'read' : 'unread'}, ESPN ${g.lastEspn ? 'read' : 'unread'}`);
  }
  log(`\nCoverage: ${games.length} game(s), ${passes} passes, one runner, one evening. Not measured: a second runner address, another night, the relay or R2 in the path.`);
}
const fmt = (x) => (x === null ? 'none' : String(Math.round(x * 10) / 10));

if (process.argv.includes('--self-test')) selfTest();
else {
  try { await measure(); } catch (e) { log(`\nThe probe stopped on an error: ${e.stack || e}`); process.exitCode = 1; }
  const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  writeFileSync(`outbox/probe-nba-cdn-cadence-${ts}.txt`, lines.join('\n') + '\n');
  writeFileSync('outbox/probe-nba-cdn-cadence-latest.txt', lines.join('\n') + '\n');
}
