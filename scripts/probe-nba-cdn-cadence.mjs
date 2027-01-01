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
// passes: [{ t, n }] in time order; n is the feed's field-goal count at that pass, or null when the read gave none.
// Returns Map(k -> t) for each k the count first reached DURING the watch. Attempts already present at the first
// readable pass are left out: when they first appeared is not known.
export function firstSeen(passes) {
  const seen = new Map();
  let base = null;
  let high = null;
  for (const p of passes) {
    if (p.n === null) continue;
    if (base === null) { base = p.n; high = p.n; continue; }
    for (let k = high + 1; k <= p.n; k++) seen.set(k, p.t);
    if (p.n > high) high = p.n;
  }
  return seen;
}
export function headToHead(cdnPasses, espnPasses) {
  const a = firstSeen(cdnPasses);
  const b = firstSeen(espnPasses);
  const deltas = [];
  let onlyCdn = 0;
  let onlyEspn = 0;
  for (const [k, t] of a) { if (b.has(k)) deltas.push(t - b.get(k)); else onlyCdn++; }
  for (const k of b.keys()) if (!a.has(k)) onlyEspn++;
  return { both: deltas.length, cdnFirst: deltas.filter((d) => d < 0).length, same: deltas.filter((d) => d === 0).length, espnFirst: deltas.filter((d) => d > 0).length, medianMs: median(deltas), onlyCdn, onlyEspn };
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
  const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
  const T = (ns) => ns.map((n, i) => ({ t: i * 10000, n }));
  // k=6: CDN at 20 s, ESPN at 10 s (ESPN first by 10 s). k=7: CDN at 30 s, ESPN at 40 s (CDN first by 10 s).
  eq('two attempts, one each way', headToHead(T([5, 5, 6, 7, 7]), T([5, 6, 6, 6, 7])), { both: 2, cdnFirst: 1, same: 0, espnFirst: 1, medianMs: 0, onlyCdn: 0, onlyEspn: 0 });
  eq('feeds swapped flips the sign', headToHead(T([5, 6, 6, 6, 6]), T([5, 5, 5, 6, 6])), { both: 1, cdnFirst: 1, same: 0, espnFirst: 0, medianMs: -20000, onlyCdn: 0, onlyEspn: 0 });
  eq('an unread pass is not a count of zero', [...firstSeen(T([5, null, 7]))], [[6, 20000], [7, 20000]]);
  eq('attempts present at the first readable pass are left out', [...firstSeen(T([null, 5, 5, 6]))], [[6, 30000]]);
  eq('a count that drops and returns is not seen twice', [...firstSeen(T([5, 6, 5, 6, 7]))], [[6, 10000], [7, 40000]]);
  eq('seen in one feed only', headToHead(T([5, 6, 7]), T([5, 6, 6])), { both: 1, cdnFirst: 0, same: 1, espnFirst: 0, medianMs: 0, onlyCdn: 1, onlyEspn: 0 });
  eq('median of nothing is null, not zero', median([]), null);
  eq('cdn field goals', cdnShots({ game: { actions: [{ isFieldGoal: 1 }, { isFieldGoal: 0 }, {}] } })?.length, 1);
  eq('cdn without actions is unread', cdnShots({ game: {} }), null);
  eq('espn field goals leave free throws out', espnShots({ plays: [{ shootingPlay: true, type: { text: 'Jump Shot' } }, { shootingPlay: true, type: { text: 'Free Throw - 1 of 2' } }, { shootingPlay: false }] })?.length, 1);
  eq('espn without plays is unread', espnShots({}), null);
  if (fails.length) { console.log(`self-test FAILED, ${fails.length} of 11:\n  ${fails.join('\n  ')}`); process.exit(1); }
  console.log('self-test passed, 11 of 11');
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
    if (ev) games.push({ gid: g.gameId, event: ev.id, label: `${g.awayTeam?.teamTricode} @ ${g.homeTeam?.teamTricode}`, cdn: [], espn: [], cdnStatus: [], espnStatus: [], cdnMs: [], cdnAge: [], espnAge: [], etag: null, lastCdn: null, lastEspn: null, n304: 0 });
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
        if (shots) { g.lastCdn = shots; g.etag = c.etag; const acts = c.json.game.actions; g.cdnAge.push(ageS(acts[acts.length - 1]?.timeActual, now)); }
        g.cdn.push({ t, n: shots ? shots.length : null });
      }
      const e = await get(`${ESPN}/summary?event=${g.event}`, {});
      const now2 = Date.now();
      g.espnStatus.push(e.status);
      const eshots = e.status === 200 ? espnShots(e.json) : null;
      if (eshots) { g.lastEspn = eshots; const ps = e.json.plays; g.espnAge.push(ageS(ps[ps.length - 1]?.wallclock, now2)); }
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
  log(`An attempt is "the k-th field goal attempt of the game"; first seen = the first pass whose count reached k. Resolution: one pass, ${PASS_MS / 1000} s.`);
  for (const g of games) {
    const both = g.cdn.map((p, i) => [p.n, g.espn[i].n]).filter(([a, b]) => a !== null && b !== null);
    const h = headToHead(g.cdn, g.espn);
    const first = both[0];
    const last = both[both.length - 1];
    log(`${g.label}: both feeds read at ${both.length} of ${passes} passes; counts (CDN, ESPN) at the first such pass ${JSON.stringify(first)} and the last ${JSON.stringify(last)}; equal at ${both.filter(([a, b]) => a === b).length} of ${both.length}; CDN ahead at ${both.filter(([a, b]) => a > b).length}; ESPN ahead at ${both.filter(([a, b]) => a < b).length}`);
    log(`  attempts first seen during the watch in both feeds: ${h.both}; CDN first: ${h.cdnFirst}; same pass: ${h.same}; ESPN first: ${h.espnFirst}; median (CDN minus ESPN): ${h.medianMs === null ? 'none' : `${h.medianMs / 1000} s`}; seen in the CDN only: ${h.onlyCdn}; in ESPN only: ${h.onlyEspn}`);
    log(`  age of the newest event when read, median: CDN ${fmt(median(g.cdnAge))} (${g.cdnAge.filter(Number.isFinite).length} of ${g.cdnAge.length} readable), ESPN ${fmt(median(g.espnAge))} (${g.espnAge.filter(Number.isFinite).length} of ${g.espnAge.length} readable). Each is the provider's own clock against this runner's.`);
    // Does "the k-th attempt" name the same attempt in both feeds? Period and result, over the attempts both hold at the end.
    if (g.lastCdn && g.lastEspn) {
      const n = Math.min(g.lastCdn.length, g.lastEspn.length);
      let agree = 0;
      const dx = []; const dxFlip = []; const dy = [];
      for (let i = 0; i < n; i++) {
        const a = g.lastCdn[i]; const b = g.lastEspn[i];
        const same = a.period === b.period?.number && (a.shotResult === 'Made') === (b.scoringPlay === true);
        if (!same) continue;
        agree++;
        const ex = b.coordinate?.x; const ey = b.coordinate?.y;
        if ([a.xLegacy, a.yLegacy, ex, ey].every(Number.isFinite)) { dx.push(Math.abs(ex - (25 + a.xLegacy / 10))); dxFlip.push(Math.abs(ex - (25 - a.xLegacy / 10))); dy.push(Math.abs(ey - a.yLegacy / 10)); }
      }
      log(`  k-th attempts agreeing on period and made or missed: ${agree} of ${n} (CDN holds ${g.lastCdn.length}, ESPN ${g.lastEspn.length})`);
      log(`  position, over ${dx.length} of ${agree} agreeing pairs with all four numbers: median |ESPN x - (25 + xLegacy/10)| = ${fmt(median(dx))} ft; with the sign flipped = ${fmt(median(dxFlip))} ft; median |ESPN y - yLegacy/10| = ${fmt(median(dy))} ft`);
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
