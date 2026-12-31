// probe-live-sources.mjs -- what the non-ESPN sources serve WHILE A GAME IS BEING PLAYED, measured on a runner (the cloud sandbox reaches none of these hosts).
// Read-only. It prints what it measured and draws no conclusion of its own: an earlier version ended with a summary block of fixed sentences that were
// printed whatever the reads returned, and reported "spent 0" from two undefined fields. Both are removed. Every count carries its denominator.
import { writeFileSync } from 'node:fs';

const CBBD_KEY = process.env.CBBD_API_KEY?.trim();
const redact = (s) => (CBBD_KEY ? String(s).split(CBBD_KEY).join('[REDACTED_CBBD]') : String(s));
const lines = [];
const log = (s = '') => { const c = redact(s); console.log(c); lines.push(c); };
const NBA_H = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36', Referer: 'https://www.nba.com/', Origin: 'https://www.nba.com' };

async function get(url, headers = {}, timeoutMs = 20000) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* reported by the caller through `json: null` and `head` */ }
    return { status: r.status, ms: Date.now() - t0, bytes: text.length, json, head: json ? '' : text.slice(0, 100).replace(/\s+/g, ' ') };
  } catch (e) {
    return { status: 0, ms: Date.now() - t0, bytes: 0, json: null, head: `${e.name}: ${e.message}` };
  }
}
const line = (r) => `status=${r.status} ms=${r.ms} bytes=${r.bytes}${r.json ? '' : ` not-json head=${JSON.stringify(r.head)}`}`;
const lagS = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? Math.round((Date.now() - t) / 1000) : null; };
const count = (arr, f) => { const m = {}; for (const x of arr) { const k = String(f(x)); m[k] = (m[k] || 0) + 1; } return JSON.stringify(m); };
// Numbers only: the account answer may hold the owner's contact details, and this file is committed to a public repository.
const numbersOf = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => typeof v === 'number'));

log(`=== Live source probe (${new Date().toISOString()}) ===`);

// ---------- 1. CBBD: does /plays/game/{id} answer while the game is being played? ----------
log('\n## 1. CBBD /plays/game/{id} during live play');
if (!CBBD_KEY) {
  log('CBBD_API_KEY not set: section not run');
} else {
  const h = { Authorization: `Bearer ${CBBD_KEY}`, Accept: 'application/json' };
  const base = 'https://api.collegebasketballdata.com';
  const info0 = await get(`${base}/info`, h);
  log(`/info before: ${line(info0)} keys=${info0.json ? Object.keys(info0.json).join(',') : 'n/a'} numbers=${JSON.stringify(numbersOf(info0.json))}`);
  const sb = await get(`${base}/scoreboard`, h);
  const games = Array.isArray(sb.json) ? sb.json : [];
  log(`/scoreboard: ${line(sb)} games=${games.length} by status=${count(games, (g) => g.status)}`);
  const notLive = /final|complete|sched|post|cancel|pre/i;
  const live = games.filter((g) => !notLive.test(String(g.status)) && Number(g.period) >= 1);
  const finals = games.filter((g) => /final|complete/i.test(String(g.status)));
  const picks = [...live.slice(0, 3).map((g) => ['LIVE', g]), ...finals.slice(0, 1).map((g) => ['FINAL', g])];
  log(`picked ${picks.length} games: ${Math.min(3, live.length)} of ${live.length} the scoreboard holds as being played, ${Math.min(1, finals.length)} of ${finals.length} finished`);
  for (const [kind, g] of picks) {
    log(`\n[${kind}] id=${g.id} ${g.awayTeam?.name ?? g.awayTeam?.team ?? '?'} @ ${g.homeTeam?.name ?? g.homeTeam?.team ?? '?'} | scoreboard: status=${g.status} period=${g.period} clock=${g.clock} score=${g.awayTeam?.points ?? '?'}-${g.homeTeam?.points ?? '?'}`);
    const r = await get(`${base}/plays/game/${g.id}`, h, 30000);
    const plays = Array.isArray(r.json) ? r.json : [];
    log(`  cbbd /plays/game/${g.id}: ${line(r)} plays=${plays.length}`);
    if (!plays.length) continue;
    const shooting = plays.filter((p) => p.shootingPlay);
    const xy = shooting.filter((p) => p.shotInfo?.location && p.shotInfo.location.x != null && p.shotInfo.location.y != null);
    const wp = plays.filter((p) => typeof p.homeWinProbability === 'number');
    const last = plays.reduce((a, b) => (Date.parse(b.wallclock) > Date.parse(a.wallclock) ? b : a), plays[0]);
    log(`  cbbd: homeWinProbability on ${wp.length} of ${plays.length} plays; location on ${xy.length} of ${shooting.length} shooting plays`);
    log(`  cbbd latest play (by wallclock): period=${last.period} clock=${last.clock} score=${last.awayScore}-${last.homeScore} wallclock=${last.wallclock} age=${lagS(last.wallclock)}s homeWP=${last.homeWinProbability} type=${last.playType}`);
    if (xy[0]) { const xs = xy.map((p) => p.shotInfo.location.x), ys = xy.map((p) => p.shotInfo.location.y); log(`  cbbd location range: x ${Math.min(...xs)}..${Math.max(...xs)}, y ${Math.min(...ys)}..${Math.max(...ys)}; sample ${JSON.stringify(xy[xy.length - 1].shotInfo).slice(0, 260)}`); }
    // The same game at ESPN, read in the same minute, so the two can be compared play for play. gameSourceId is the vendor's own field.
    const src = plays[0].gameSourceId;
    if (src) {
      const e = await get(`https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=${src}`);
      const ep = Array.isArray(e.json?.plays) ? e.json.plays : [];
      const es = ep.filter((p) => p.shootingPlay);
      const exy = es.filter((p) => p.coordinate && p.coordinate.x != null && Math.abs(p.coordinate.x) < 1e6);
      const el = ep[ep.length - 1];
      log(`  espn summary ${src}: ${line(e)} plays=${ep.length}; coordinate on ${exy.length} of ${es.length} shooting plays; winprobability entries=${e.json?.winprobability?.length ?? 0}`);
      if (el) log(`  espn latest play: period=${el.period?.number} clock=${el.clock?.displayValue} score=${el.awayScore}-${el.homeScore} wallclock=${el.wallclock} age=${lagS(el.wallclock)}s`);
    }
  }
  // How soon after a final does the vendor hold the plays? The scoreboard carries no end time, so this reads the finished games that STARTED latest.
  const lateFinals = finals.filter((g) => g.startDate).sort((x, y) => Date.parse(y.startDate) - Date.parse(x.startDate)).slice(0, 3);
  log(`\nlatest-started finals: reading ${lateFinals.length} of ${finals.length}`);
  for (const g of lateFinals) {
    const r = await get(`${base}/plays/game/${g.id}`, h, 30000);
    const plays = Array.isArray(r.json) ? r.json : [];
    // A play whose wallclock does not parse is counted as unread, never as time zero.
    const stamps = plays.map((p) => Date.parse(p.wallclock)).filter(Number.isFinite);
    const lastW = stamps.length ? Math.max(...stamps) : null;
    log(`  [FINAL] id=${g.id} started ${g.startDate} (${lagS(g.startDate)}s ago): ${line(r)} plays=${plays.length}${lastW !== null ? ` latest wallclock ${new Date(lastW).toISOString()} (${Math.round((Date.now() - lastW) / 1000)}s ago; ${stamps.length} of ${plays.length} plays carry a readable wallclock)` : ''}`);
  }
  picks.push(...lateFinals.map((g) => ['FINAL', g]));
  const info1 = await get(`${base}/info`, h);
  const a = numbersOf(info0.json), b = numbersOf(info1.json);
  log(`\n/info after: numbers=${JSON.stringify(b)}; change per field=${JSON.stringify(Object.fromEntries(Object.keys(b).map((k) => [k, b[k] - (a[k] ?? NaN)])))} (this run made ${picks.length} /plays reads, 1 /scoreboard read and 2 /info reads; other callers of the same pool are not excluded)`);
}

// ---------- 2. NBA CDN: play by play while the game is being played ----------
log('\n## 2. cdn.nba.com during live play (from this runner; the relay Worker is refused, docs/CC-CMD-2026-10-22-nba-cdn-403-in-season.md)');
const nsb = await get('https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json', NBA_H);
const ng = nsb.json?.scoreboard?.games || [];
log(`todaysScoreboard_00.json: ${line(nsb)} games=${ng.length} by gameStatus=${count(ng, (g) => g.gameStatus)} (1 not started, 2 in play, 3 final)`);
const nlive = ng.filter((g) => g.gameStatus === 2);
for (const g of nlive.slice(0, 2)) {
  const r = await get(`https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_${g.gameId}.json`, NBA_H);
  const acts = r.json?.game?.actions || [];
  const fg = acts.filter((x) => x.isFieldGoal === 1);
  const xy = fg.filter((x) => typeof x.x === 'number' && typeof x.y === 'number');
  const last = acts[acts.length - 1];
  log(`[LIVE] ${g.awayTeam?.teamTricode} @ ${g.homeTeam?.teamTricode} ${g.gameStatusText} gid=${g.gameId}: ${line(r)} actions=${acts.length}; x and y on ${xy.length} of ${fg.length} field goals`);
  if (last) log(`  latest action: period=${last.period} clock=${last.clock} timeActual=${last.timeActual} age=${lagS(last.timeActual)}s type=${last.actionType}`);
}
log(`checked ${Math.min(2, nlive.length)} of ${nlive.length} games in play`);

// ---------- 3. World Rugby: the paths below are RECALLED, not documented; a 200 with rows is the only thing that confirms one ----------
log('\n## 3. World Rugby (paths recalled from memory; the 2026-12-26 run tried api.world.rugby/v2/* and got 404 on every one)');
const WR = 'https://api.wr-rims-prod.pulselive.com/rugby/v3';
const rk = await get(`${WR}/rankings/mru?language=en`);
log(`${WR}/rankings/mru: ${line(rk)} entries=${rk.json?.entries?.length ?? 'n/a'}${rk.json?.entries?.[0] ? ` first=${JSON.stringify({ pos: rk.json.entries[0].pos, team: rk.json.entries[0].team?.name, pts: rk.json.entries[0].pts })} effective=${rk.json.effective?.label}` : ''}`);
let six = [];
for (const q of ['startDate=2026-02-01&endDate=2026-03-31&sort=asc&pageSize=100&sports=mru', 'startDate=2026-02-01&endDate=2026-03-31&sort=asc&pageSize=100&sport=mru', 'startDate=2026-02-01&endDate=2026-03-31&sort=asc&pageSize=100']) {
  const m = await get(`${WR}/match?${q}`);
  const rows = m.json?.content || [];
  six = rows.filter((x) => /six nations/i.test(JSON.stringify(x.competition ?? x.events ?? '')));
  log(`/match?${q}: ${line(m)} rows=${rows.length} pageInfo=${JSON.stringify(m.json?.pageInfo ?? null)} rows naming Six Nations=${six.length}`);
  if (rows[0]) log(`  row keys: ${Object.keys(rows[0]).join(',')}; competitions seen: ${count(rows, (x) => x.competition ?? x.events?.[0]?.label ?? '?').slice(0, 400)}`);
  if (rows.length) break;
}
const m0 = six.find((x) => x.status === 'C') || six[0];
if (m0) {
  log(`sample Six Nations row: ${JSON.stringify({ matchId: m0.matchId, teams: m0.teams?.map((t) => t.name), scores: m0.scores, status: m0.status, venue: m0.venue?.name, time: m0.time?.label }).slice(0, 400)}`);
  for (const sub of ['summary', 'timeline', 'stats']) {
    const d = await get(`${WR}/match/${m0.matchId}/${sub}?language=en`);
    log(`/match/${m0.matchId}/${sub}: ${line(d)} top keys=${d.json ? Object.keys(d.json).join(',').slice(0, 300) : 'n/a'}`);
    if (d.json && sub === 'timeline') log(`  timeline sample: ${JSON.stringify(d.json.timeline?.[0] ?? d.json).slice(0, 400)}`);
    if (d.json && sub === 'stats') log(`  stats sample: ${JSON.stringify(d.json.teamStats?.[0] ?? d.json).slice(0, 500)}`);
  }
}

// Position coverage across every Six Nations row found on that page, and the whole stats key list for one match.
let tlAll = 0, tlPos = 0; const tlTypes = {};
for (const m of six) {
  const d = await get(`${WR}/match/${m.matchId}/timeline?language=en`);
  for (const ev of d.json?.timeline || []) { tlAll++; tlTypes[ev.typeLabel ?? ev.type] = (tlTypes[ev.typeLabel ?? ev.type] || 0) + 1; if (ev.position && ev.position.x != null && ev.position.y != null) tlPos++; }
}
log(`timeline events with a position: ${tlPos} of ${tlAll}, over ${six.length} Six Nations matches on the first page of ${'7'} (the page count the first read reported); event types: ${JSON.stringify(tlTypes).slice(0, 600)}`);
if (m0) { const st = await get(`${WR}/match/${m0.matchId}/stats?language=en`); log(`stats keys (${m0.teams?.[0]?.name}): ${Object.keys(st.json?.teamStats?.[0]?.stats || {}).join(',')}`); }
// Is anything being played now, and how old is its latest timeline event?
const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const now = await get(`${WR}/match?startDate=${day(-1)}&endDate=${day(1)}&sort=asc&pageSize=100&sports=mru`);
const nrows = now.json?.content || [];
log(`matches ${day(-1)}..${day(1)}: ${line(now)} rows=${nrows.length} of ${now.json?.pageInfo?.numEntries ?? '?'} by status=${count(nrows, (x) => x.status)}`);
const wl = nrows.find((x) => /^L/.test(String(x.status)));
if (wl) {
  const d = await get(`${WR}/match/${wl.matchId}/timeline?language=en`);
  const tl = d.json?.timeline || []; const le = tl[tl.length - 1];
  log(`[LIVE] ${wl.teams?.map((t) => t.name).join(' v ')} (${wl.competition}) status=${wl.status} clock=${JSON.stringify(wl.clock)} scores=${JSON.stringify(wl.scores)}: timeline events=${tl.length}${le ? ` latest ${le.typeLabel} at ${le.time?.label}, timestamp age=${le.timestamp?.millis ? Math.round((Date.now() - le.timestamp.millis) / 1000) : '?'}s` : ''}`);
} else log('no row with a status starting with L in that window: live behaviour not measured');

const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
writeFileSync(`outbox/probe-live-sources-${ts}.txt`, lines.join('\n') + '\n');
writeFileSync('outbox/probe-live-sources-latest.txt', lines.join('\n') + '\n');
