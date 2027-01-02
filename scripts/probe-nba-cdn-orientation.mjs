// probe-nba-cdn-orientation.mjs -- which way round are the shot positions the relay serves from cdn.nba.com?
// The relay's rows use the feed's LEGACY position (xLegacy, yLegacy: tenths of a foot from the basket being attacked, both ends
// folded onto one basket). The feed also carries a FULL-COURT position (x, y: percent of the court's length and width) and a
// `side`. This reads finished games on a runner and prints how the two relate: which end each team attacks in each period, and
// whether the feed's own y grows or shrinks with xLegacy at each end. That says whether a drawing of 25 + xLegacy/10 is the
// feed's full court seen as drawn or seen in a mirror. It does NOT say how the feed's full court sits against the arena or
// the broadcast: nothing in the feed names a bench or a camera.
// Read-only. No payload is stored or committed: the artifact holds counts and medians. Every count carries its denominator.
//   node scripts/probe-nba-cdn-orientation.mjs [--self-test]     env: GAMES (comma list of 10-digit ids; default: the scoreboard's finished games)
import { writeFileSync } from 'node:fs';

const NBA_H = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36', Referer: 'https://www.nba.com/', Origin: 'https://www.nba.com' };
const CDN = 'https://cdn.nba.com/static/json/liveData';
const BASKET_FT = 5.25, LENGTH_FT = 94, WIDTH_FT = 50;

// ---------- pure parts (the self-test drives these) ----------
export const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// The feed's y (percent of the width) predicted from xLegacy, with xLegacy growing the same way as y (+1) or the other way (-1).
export const yFrom = (xl, sign) => 50 + sign * (xl / 10) / WIDTH_FT * 100;
// The feed's x (percent of the length) predicted from yLegacy for an attempt at the low-x end ('left') or the high-x end ('right').
export const xFrom = (yl, side) => { const p = (BASKET_FT + yl / 10) / LENGTH_FT * 100; return side === 'left' ? p : 100 - p; };
// rows: [{ side, x, y, xl, yl }]. For each side: how many rows, and the median miss of each reading of the legacy position.
export function fits(rows) {
  const out = {};
  for (const side of ['left', 'right']) {
    const r = rows.filter((a) => a.side === side);
    const miss = (f) => r.map(f);
    const same = miss((a) => Math.abs(a.y - yFrom(a.xl, +1))), other = miss((a) => Math.abs(a.y - yFrom(a.xl, -1)));
    const along = miss((a) => Math.abs(a.x - xFrom(a.yl, side))), alongFar = miss((a) => Math.abs(a.x - xFrom(a.yl, side === 'left' ? 'right' : 'left')));
    out[side] = { n: r.length, same: median(same), sameWithin2: same.filter((d) => d <= 2).length, other: median(other), otherWithin2: other.filter((d) => d <= 2).length, along: median(along), alongWithin2: along.filter((d) => d <= 2).length, alongFar: median(alongFar) };
  }
  return out;
}
// actions in feed order. The home team is the one whose made field goal raised scoreHome.
export function homeTeamId(actions) {
  let prev = null; const votes = {};
  for (const a of actions) {
    const h = Number(a?.scoreHome);
    if (a?.isFieldGoal === 1 && a.shotResult === 'Made' && prev !== null && Number.isFinite(h) && h > prev) votes[a.teamId] = (votes[a.teamId] || 0) + 1;
    if (Number.isFinite(h)) prev = h;
  }
  const ids = Object.keys(votes);
  return ids.length === 1 ? Number(ids[0]) : null;   // two teams raising scoreHome is a feed this probe cannot read
}

function selfTest() {
  let pass = 0, fail = 0;
  const ok = (name, cond, got) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}${got === undefined ? '' : ` (got ${JSON.stringify(got)})`}`); } };
  // Made-up attempts. At the left end the legacy x grows with the feed's y; at the right end it shrinks (the court turned half a turn).
  const mk = (side, xl, yl, sign) => ({ side, xl, yl, x: xFrom(yl, side), y: yFrom(xl, sign) });
  const rows = [mk('left', 120, 80, +1), mk('left', -200, 10, +1), mk('left', 30, 240, +1), mk('right', 120, 80, -1), mk('right', -200, 10, -1), mk('right', 30, 240, -1)];
  const f = fits(rows);
  ok('left end: the same-way reading misses by 0', f.left.same === 0 && f.left.sameWithin2 === 3, f.left);
  ok('left end: the other-way reading misses by more than 2', f.left.other > 2 && f.left.otherWithin2 === 0, f.left);
  ok('right end: the other-way reading misses by 0', f.right.other === 0 && f.right.otherWithin2 === 3, f.right);
  ok('right end: the same-way reading misses by more than 2', f.right.same > 2, f.right);
  ok('along the court: each end fits its own end and not the far one', f.left.along === 0 && f.right.along === 0 && f.left.alongFar > 50 && f.right.alongFar > 50, f);
  ok('a side with no rows has null medians, not 0', fits([]).left.same === null && fits([]).left.n === 0, fits([]).left);
  ok('an attempt on the centre line of the court reads the same both ways', Math.abs(yFrom(0, +1) - yFrom(0, -1)) === 0);
  ok('the corner, 22 ft from the centre line, is 44 percent of the width from the middle', Math.abs(yFrom(220, +1) - 94) < 1e-9, yFrom(220, +1));
  ok('the basket sits 5.25 ft in: 5.585 percent of the length', Math.abs(xFrom(0, 'left') - 5.585106382978723) < 1e-9 && Math.abs(xFrom(0, 'right') - 94.41489361702128) < 1e-9, [xFrom(0, 'left'), xFrom(0, 'right')]);
  const acts = [{ scoreHome: '0' }, { isFieldGoal: 1, shotResult: 'Made', teamId: 7, scoreHome: '2' }, { isFieldGoal: 1, shotResult: 'Made', teamId: 9, scoreHome: '2' }, { isFieldGoal: 1, shotResult: 'Missed', teamId: 9, scoreHome: '2' }, { isFieldGoal: 1, shotResult: 'Made', teamId: 7, scoreHome: '5' }];
  ok('the home team is the one whose made shots raise scoreHome', homeTeamId(acts) === 7, homeTeamId(acts));
  ok('two teams raising scoreHome is unreadable, not a guess', homeTeamId([...acts, { isFieldGoal: 1, shotResult: 'Made', teamId: 9, scoreHome: '7' }]) === null);
  ok('no made shot is unreadable, not a guess', homeTeamId([{ scoreHome: '0' }]) === null);
  console.log(`self-test: ${pass} of ${pass + fail} checks passed`);
  if (fail) process.exit(1);
}

// ---------- the measurement ----------
const lines = [];
const log = (s = '') => { console.log(s); lines.push(s); };
const fmt = (v) => (v === null ? 'none' : v.toFixed(2));
async function get(url) {
  try { const r = await fetch(url, { headers: NBA_H, signal: AbortSignal.timeout(10000) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* json stays null */ } return { status: r.status, json }; }
  catch (e) { return { status: 0, json: null, err: `${e.name}: ${e.message}` }; }
}

async function measure() {
  const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  log(`=== NBA CDN shot orientation (${new Date().toISOString()}) ===`);
  log('Read-only, finished games. Counts and medians only; no feed text is kept. The misses below are in percent of the court (1 percent of the width is 0.5 ft, of the length 0.94 ft).');
  let ids = String(process.env.GAMES || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (ids.some((id) => !/^\d{10}$/.test(id))) { log('FAILED: GAMES holds a value that is not a 10-digit game id'); return 1; }
  if (!ids.length) {
    const sb = await get(`${CDN}/scoreboard/todaysScoreboard_00.json`);
    const games = sb.json?.scoreboard?.games;
    if (sb.status !== 200 || !Array.isArray(games)) { log(`FAILED: scoreboard HTTP ${sb.status}${sb.err ? ` ${sb.err}` : ''}`); return 1; }
    ids = games.filter((g) => g?.gameStatus === 3).map((g) => String(g.gameId));
    log(`scoreboard: ${games.length} games, ${ids.length} finished`);
  }
  if (!ids.length) { log('FAILED: no finished game to read'); return 1; }
  const all = []; let read = 0;
  const firstHalf = {};
  for (const id of ids) {
    const r = await get(`${CDN}/playbyplay/playbyplay_${id}.json`);
    const actions = r.json?.game?.actions;
    if (r.status !== 200 || !Array.isArray(actions)) { log(`\n## game ${id}: NOT READ (HTTP ${r.status}${r.err ? ` ${r.err}` : ''})`); continue; }
    read++;
    const home = homeTeamId(actions);
    const fg = actions.filter((a) => a?.isFieldGoal === 1);
    const rows = fg.filter((a) => [a.x, a.y, a.xLegacy, a.yLegacy].every(Number.isFinite) && (a.side === 'left' || a.side === 'right')).map((a) => ({ side: a.side, x: a.x, y: a.y, xl: a.xLegacy, yl: a.yLegacy, period: a.period, home: home === null ? null : a.teamId === home }));
    log(`\n## game ${id}: ${fg.length} field goal attempts, ${rows.length} with both positions and a side; home team ${home === null ? 'NOT READ from the score' : 'read from the score'}`);
    const sideTally = {}; for (const a of fg) sideTally[String(a.side)] = (sideTally[String(a.side)] || 0) + 1;
    log(`  side values: ${JSON.stringify(sideTally)}; side 'left' with x under 50: ${rows.filter((a) => a.side === 'left' && a.x < 50).length} of ${rows.filter((a) => a.side === 'left').length}; side 'right' with x over 50: ${rows.filter((a) => a.side === 'right' && a.x > 50).length} of ${rows.filter((a) => a.side === 'right').length}`);
    if (home !== null) {
      const periods = [...new Set(rows.map((a) => a.period))].sort((a, b) => a - b);
      for (const p of periods) {
        const c = (h, s) => rows.filter((a) => a.period === p && a.home === h && a.side === s).length;
        log(`  period ${p}: home attempts at left ${c(true, 'left')}, at right ${c(true, 'right')}; away attempts at left ${c(false, 'left')}, at right ${c(false, 'right')}`);
      }
      const h1 = rows.filter((a) => a.period <= 2 && a.home === true); const l = h1.filter((a) => a.side === 'left').length;
      const end = l > h1.length / 2 ? 'left' : 'right'; firstHalf[end] = (firstHalf[end] || 0) + 1;
    }
    const f = fits(rows);
    for (const s of ['left', 'right']) log(`  at the ${s} end (${f[s].n} attempts): y against 50 + xLegacy/5 misses by a median of ${fmt(f[s].same)} (within 2 on ${f[s].sameWithin2}); against 50 - xLegacy/5 by ${fmt(f[s].other)} (within 2 on ${f[s].otherWithin2}); x against the basket at that end plus yLegacy misses by ${fmt(f[s].along)} (within 2 on ${f[s].alongWithin2})`);
    all.push(...rows);
  }
  log(`\n## All games read (${read} of ${ids.length})`);
  const f = fits(all);
  for (const s of ['left', 'right']) log(`  at the ${s} end (${f[s].n} attempts): y = 50 + xLegacy/5 within 2 on ${f[s].sameWithin2} of ${f[s].n}; y = 50 - xLegacy/5 within 2 on ${f[s].otherWithin2} of ${f[s].n}; along the court within 2 on ${f[s].alongWithin2} of ${f[s].n}`);
  log(`  the home team's first-half attempts were mostly at: ${JSON.stringify(firstHalf)} (games, of ${read} read)`);
  log('  Not measured: how the feed\'s full court sits against the arena (which end is which bench, which sideline the camera is on).');
  writeFileSync(`outbox/probe-nba-cdn-orientation-${ts}.txt`, lines.join('\n') + '\n');
  writeFileSync('outbox/probe-nba-cdn-orientation-latest.txt', lines.join('\n') + '\n');
  return read === ids.length ? 0 : 1;
}

if (process.argv.includes('--self-test')) selfTest();
else process.exit(await measure());
