// src/cfbd.js -- the CFB board's vendor values (2026-12-04, widened 2026-12-12). GET /v2/games?sport=cfb carries, on each side, CollegeFootballData.com's (CFBD) numbers for that team:
// the four flat keys of 2026-12-04, elo (CFBD's own model), spRating and spRank (SP+, as the vendor lists it) and fpi (the vendor lists it as third-party data), kept so no consumer changes; and, since
// 2026-12-12, `conference` (the team table's) and `ratings`: each of the six rating files' row for the team AS SENT, less the identity the join used (`year`, `team`, `teamId`): elo, srs, sp, fpi, core and wepa.
// Item 4 of docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md; the owner chose all three sources on 2026-12-03 ("Option A, B and C for item 4", "#3 yes all three", outbox/cfbd-terms-read-20261203.md,
// "The owner's decision on file"), and ordered every field of the files on 2026-12-12 ("every field in /ratings/adjusted and the CFBD ratings files. we want it all.",
// docs/CC-CMD-2026-12-12-vendor-ratings-all-fields.md).
//
// WHICH NUMBERS. The terms document's design is a purpose-built answer per team, never the vendor's array: Terms section 4 allows "reasonable portions of factual API Data as part of a larger product",
// and whether the fields below are such a portion is for human review (Rule 45), not decided here; the owner's order is recorded, with no legal verdict, in the 2026-12-12 CC-CMD's Rule 45 section.
// Until 2026-12-12 only the four flat numbers were served, and SRS, CORE and WEPA were not ("one field and one read each when wanted": this is the "when wanted"). Each file's row is copied by plainRow
// (src/cbbd.js): every key the vendor sends, nothing added, ranked, rounded, compared or thresholded (RELAY-IS-DUMB, Rule 47: a neutral data vendor publishes these numbers and they ride a pull, never a push),
// a non-finite number is null, and a row that is too deep, too wide or holds an array is refused whole (null for that file, counted), never cut. MEASURED 2026-12-12 on a runner
// (outbox/ratings-fields-probe-20261212T201037Z.json): 9 of 9 reads answered 200; the bytes per team, key names included, are elo 37, srs 69, sp 487, fpi 276, core 183, wepa 839 (1,891 for the six); the
// deepest path is 3 levels (sp: `defense.havoc.db`), the widest row 29 leaves, and no array exists in any file. SP+ in this season is mostly nulls (21 of 29 leaves): forwarded as null, as sent.
//
// THE JOIN, MEASURED, NOT ASSUMED (outbox/cfbd-source-probe-20261204T181458Z.json, run 47395614375, season 2026, ESPN's own boards for 2026-11-14, -21 and -28):
//   a side's ESPN team id = /teams/fbs `id` (130 of the 134 distinct board teams matched, none twice; the 4 that did not are FCS: Chattanooga, Wofford, Tennessee Tech, Samford),
//   then that team's `school` = a rating row's `team` EXACTLY, in each file (Elo 138 of 138 rows, FPI 138 of 138, SP+ 138 of 139: the other row is `nationalAverages`, no team, which matches no school).
//   All 130 joined teams were found, once, in all three rating files. The rating rows carry NO team id (WEPA's does, but it is not served), which is why the team table is read.
//   A side whose id matches no team gets null; a team id two rows hold, or a school name two team rows hold, or a name two rating rows hold, is refused instead of resolved (null), so nothing is guessed.
//   Values are forwarded as sent: a value that is not a finite number is null (never coerced: "7" is not 7).
//   MEASURED AGAIN 2026-12-12 for all six files (outbox/ratings-fields-probe-20261212T201037Z.json, season 2026, 138 teams in /teams/fbs): each team name is held by exactly one row in elo, sp, fpi, core and wepa
//   (138 of 138), and by two rows in SRS for two teams, Charlotte and Troy (136 of 138): those two have `ratings.srs` null, because a name two rows hold is refused, not resolved. The team table's
//   `conference` equals the rating row's in elo, srs, sp, fpi and core (138 of 138 compared, 136 for srs) and does NOT in wepa (33 of 138: the wepa row spells it as an abbreviation, `MWC` for `Mountain West`, `B12`
//   for `Big 12`), so `side.cfbd.conference` is the team table's and `ratings.wepa.conference` is as the wepa file sent it. A season with no rows yet answers 200 and `[]` from every read (year 2027, run
//   49020891162, outbox/ratings-fields-probe-20261212T201331Z.json), so the first weeks of a season build a board whose ratings are null, never an error.
//
// WHERE THE NUMBERS COME FROM: the same keyed, KV-cached, rate-limited path the college-basketball board uses (cbbdServe in src/cbbd.js: one key, CBBD_API_KEY, which the probe showed authorises CFBD; one pool of 75,000 calls a month
// shared by both vendors; no uncached fallback; fail closed without KV or the limiter), for the CURRENT season only, so the set of URLs is fixed: seven a season (the team table and six rating files). No path here is reachable from
// outside: there is NO /cfbd route (the vendor's Terms bar a raw feed or proxy), only this board. The join is kept as a map in KV for an hour (BOARD_TTL), so a board request is one KV read.
//
// A FAILURE IS NAMED, NOT HIDDEN, AND NEVER BREAKS THE BOARD. The board is ESPN's and is served whatever happens here; when no values could be attached the envelope says `cfbd: { ok: false, why }` and no
// side carries a `cfbd` key. A cold build waits at most cbbdBoardWaitMs for the vendor, then answers without values (why 'building') and finishes in the background (ctx.waitUntil). Nothing a vendor or a
// thrown error says reaches a response or the log (only the error's name is logged).
//
// CONSUMER: field-tonight (the page that shows a card per game). STAGED until it deploys (Rules 63, 74). Verify: scripts/cfb-live-verify.mjs, check `v2-cfbd-values`.
import { cbbdServe, cbbdBoardWaitMs, plainRow } from './cbbd.js';

export const CFBD_BASE = 'https://api.collegefootballdata.com';
export const CFBD_CREDIT = 'Data provided by CollegeFootballData.com.';
const BOARD_KEY = 'cfbd-board:v2:';   // KV key prefix of the join map; the season follows. v2 (2026-12-12): the entries carry `conference` and `ratings`; a v1 entry lacks them and is never read
const BOARD_TTL = 3600;

// The reads, by name: the vendor path and how long the relay keeps the answer (KV's floor is 60 s). The team table is reference data (a day); the ratings change as games are played (six hours,
// the cadence src/cbbd.js keeps for its own ratings). Each answer took exactly one call on 2026-12-04, all seven reads including srs, core and wepa (outbox/cfbd-source-probe-latest.txt: `consumed=1` on each, from the free /info balance before and after each read).
export const CFBD_READS = {
  teams: { path: '/teams/fbs', ttl: 86400 },
  elo: { path: '/ratings/elo', ttl: 21600 },
  srs: { path: '/ratings/srs', ttl: 21600 },
  sp: { path: '/ratings/sp', ttl: 21600 },
  fpi: { path: '/ratings/fpi', ttl: 21600 },
  core: { path: '/ratings/core', ttl: 21600 },
  wepa: { path: '/wepa/team/season', ttl: 21600 },
};
// The rating files, in the order the table holds them: every read but the team table. A side's `ratings` has exactly these keys.
export const CFBD_RATING_FILES = Object.keys(CFBD_READS).filter((n) => n !== 'teams');
// What the join already used, so the copy leaves it out: the vendor's year, the team's name, and (wepa) its team id.
const RATING_IDENTITY = ['year', 'team', 'teamId'];

// The most vendor calls this module's reads allow in a month: every read, once per ttl window, for the seasons a month can span (two: a month that holds the 1 July rollover). A ceiling for requests
// that do not overlap (cbbdServe's header, 3: overlapping cold requests each call the vendor, bounded by the CBBD_RATE limiter, not by this); not an estimate of the relay's spend. It is ADDED to
// the college-basketball board's ceiling in the shared pool.
export function cfbdWorstCaseMonthlyCalls(days = 31, seasons = 2) {
  const per = {};
  let total = 0;
  for (const [name, r] of Object.entries(CFBD_READS)) { per[name] = seasons * Math.ceil((days * 86400) / r.ttl); total += per[name]; }
  return { total, per };
}

const isRow = (r) => r !== null && typeof r === 'object';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const idOf = (v) => (v === undefined || v === null ? null : String(v).trim());
const nameOf = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

// The season (the vendor's `year`, the year the season STARTS) a YYYY-MM-DD day belongs to, or null when the text is not a day: January to June belong to the season that began the year before
// (the CFP and the bowls are in January), July starts the next (2026-12-04 and 2027-01-10 are both season 2026).
export function cfbdSeasonOf(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day));
  if (m === null) return null;
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? Number(m[1]) - (month >= 7 ? 0 : 1) : null;
}

// Rating rows by team name: the row, or null for a name two rows hold (never resolved). A row with no usable name is skipped.
const rowsByName = (rows) => {
  const m = new Map();
  for (const r of rows) {
    if (!isRow(r)) continue;
    const k = nameOf(r.team);
    if (k === null) continue;
    m.set(k, m.has(k) ? null : r);
  }
  return m;
};

// The vendor's /teams/fbs rows and the rating files (`files`: file name -> array of rows, a file left out is empty) -> { map, teams, ambiguous, refused }: map is ESPN team id -> { elo, spRating, spRank, fpi,
// conference, ratings }, one entry per team the table holds exactly once; `ratings` has one key per CFBD_RATING_FILES name, the team's whole row in that file (plainRow, less year, team and teamId) or null.
// A team row whose id another row also holds is left out and counted (a side with that id then reads null); a team whose school name another team row holds has no ratings (null), because a rating
// row's name cannot be told apart between them; a row plainRow refuses is null and counted in `refused`.
export function cfbdBoardMap(teams, files = {}) {
  const by = Object.fromEntries(CFBD_RATING_FILES.map((n) => [n, rowsByName(files[n] || [])]));
  const schools = new Map();
  const claimed = new Map();
  for (const t of teams) {
    if (!isRow(t)) continue;
    const school = nameOf(t.school);
    if (school !== null) schools.set(school, (schools.get(school) || 0) + 1);
    const k = idOf(t.id);
    if (k === null || k === '') continue;
    claimed.set(k, claimed.has(k) ? null : t);
  }
  const map = Object.create(null);
  let ambiguous = 0, refused = 0;
  for (const [espnId, t] of claimed) {
    if (t === null) { ambiguous++; continue; }
    const school = nameOf(t.school);
    const solo = school !== null && schools.get(school) === 1;
    const row = (which) => (solo ? by[which].get(school) || null : null);
    const e = row('elo'), s = row('sp'), f = row('fpi');
    const ratings = {};
    for (const name of CFBD_RATING_FILES) {
      const r = row(name);
      ratings[name] = r !== null ? plainRow(r, RATING_IDENTITY) : null;
      if (r !== null && ratings[name] === null) refused++;
    }
    map[espnId] = {
      elo: e !== null && isNum(e.elo) ? e.elo : null,
      spRating: s !== null && isNum(s.rating) ? s.rating : null,
      spRank: s !== null && isNum(s.ranking) ? s.ranking : null,
      fpi: f !== null && isNum(f.fpi) ? f.fpi : null,
      conference: typeof t.conference === 'string' && t.conference.trim() !== '' ? t.conference : null,
      ratings,
    };
  }
  return { map, teams: claimed.size - ambiguous, ambiguous, refused };
}

// Put the map's values on the sides of the board's games, in place: side.cfbd is { elo, spRating, spRank, fpi, conference, ratings } for a side the map holds and null for one it does not (a team the vendor has no
// row for, a team two rows claim, or a side ESPN gave no team id). Only those six keys are ever copied, and `ratings` is a COPY of the map's (changing a side changes nothing else; a map entry with no
// `ratings` gives null). `Object.hasOwn`, because a map read back from KV is a plain object and a team id is untrusted text. Returns how many sides there were and how many were joined.
export function cfbdAttach(games, map) {
  let sides = 0, joined = 0;
  for (const g of games) {
    for (const side of [g.home, g.away]) {
      if (!isRow(side)) continue;
      sides++;
      const k = idOf(side.teamId);
      if (k !== null && k !== '' && Object.hasOwn(map, k)) {
        const m = map[k];
        side.cfbd = { elo: m.elo, spRating: m.spRating, spRank: m.spRank, fpi: m.fpi, conference: m.conference, ratings: isRow(m.ratings) ? structuredClone(m.ratings) : null };
        joined++;
      } else side.cfbd = null;
    }
  }
  return { sides, joined };
}

// One vendor read through the cbbdServe path (src/cbbd.js: keyed, KV-cached, rate-limited, fail closed), as data: { ok: true, rows, at } or { ok: false, why } with why = `<name>-<what cbbdServe said>`
// (key-missing, cache-unreadable, 429, not-json, ...). `at` is when the relay read the rows from the vendor (the stamp cbbdServe puts on the response), or null when it does not say.
async function cfbdRows(name, season, env) {
  const read = CFBD_READS[name];
  const resp = await cbbdServe({ ok: true, path: read.path, ttl: read.ttl, url: `${CFBD_BASE}${read.path}?year=${season}` }, env, {});
  if (resp.status !== 200) {
    const code = resp.headers.get('X-RELAY-Error');
    return { ok: false, why: `${name}-${typeof code === 'string' && code.startsWith('cbbd-') ? code.slice('cbbd-'.length) : resp.status}` };
  }
  let rows;
  try { rows = await resp.json(); } catch (_) { return { ok: false, why: `${name}-not-json` }; }
  if (!Array.isArray(rows)) return { ok: false, why: `${name}-not-an-array` };
  const at = resp.headers.get('X-FIELD-Data-Written-At');
  return { ok: true, rows, at: typeof at === 'string' ? at : null };
}

// The age of the oldest number the map holds: the earliest of the rating reads' stamps, as ISO text, or null when any of them does not say (an unreadable stamp is UNKNOWN, never now).
export function oldestStamp(ats) {
  let oldest = Infinity;
  for (const a of ats) {
    const t = typeof a === 'string' ? Date.parse(a) : NaN;
    if (!Number.isFinite(t)) return null;
    if (t < oldest) oldest = t;
  }
  return Number.isFinite(oldest) ? new Date(oldest).toISOString() : null;
}

// The join map for one season: from KV when it is there, else built from the seven cached reads and kept. { ok: true, map, at } or { ok: false, why }. A cache that cannot be READ is not a miss: building
// from the vendor would spend the pool on every request of a KV outage, so it is a named failure and the vendor is not asked (the rule cbbdServe holds for its own cache).
async function cfbdBuildBoardMap(env, season, kv, key) {
  const names = Object.keys(CFBD_READS);
  const got = await Promise.all(names.map((n) => cfbdRows(n, season, env)));
  for (const r of got) if (!r.ok) return r;
  const read = Object.fromEntries(names.map((n, i) => [n, got[i]]));
  const { map } = cfbdBoardMap(read.teams.rows, Object.fromEntries(CFBD_RATING_FILES.map((n) => [n, read[n].rows])));
  if (Object.keys(map).length === 0) return { ok: false, why: 'no-teams-for-season' };
  const at = oldestStamp(CFBD_RATING_FILES.map((n) => read[n].at));
  try { await kv.put(key, JSON.stringify(map), { expirationTtl: BOARD_TTL, metadata: { at } }); } catch (e) {
    console.error('[CFBD] board map write failed:', e && e.name);   // the map was just built: serve it, and the next request builds it again from the cached reads
  }
  return { ok: true, map, at };
}

export async function cfbdBoardValues(env, season, ctx = null) {
  const kv = env.KALI_CACHE;
  if (!kv) return { ok: false, why: 'cache-missing' };
  const key = BOARD_KEY + season;
  let got;
  try { got = await kv.getWithMetadata(key); } catch (e) {
    console.error('[CFBD] board map read failed:', e && e.name);
    return { ok: false, why: 'cache-unreadable' };
  }
  if (got && typeof got.value === 'string') {
    let kept = null;
    try { kept = JSON.parse(got.value); } catch (_) { kept = null; }   // a value that does not parse is no memory at all: it is rebuilt below
    if (isRow(kept) && !Array.isArray(kept)) return { ok: true, map: kept, at: got.metadata && typeof got.metadata.at === 'string' ? got.metadata.at : null };
  }
  const build = cfbdBuildBoardMap(env, season, kv, key);
  const LATE = Symbol('late');
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(LATE), cbbdBoardWaitMs(env)); });
  let first;
  try { first = await Promise.race([build, late]); } finally { clearTimeout(timer); }
  if (first !== LATE) return first;
  const keep = build.then(() => undefined, (e) => { console.error('[CFBD] board map build failed:', e && e.name); });   // never an unhandled rejection
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(keep);
  return { ok: false, why: 'building' };
}

// What /v2/games calls for a cfb board: attach the values to the games' sides in place and return the envelope's `cfbd` object. Never throws; says why when it attached nothing, and then no side has a
// `cfbd` key. `date` is the board's own day: only the CURRENT season's board gets values (a public route that took any date would spend the shared pool one season at a time).
export async function cfbdBoard(games, date, env, now = new Date(), ctx = null) {
  const season = cfbdSeasonOf(date);
  if (season === null) return { ok: false, why: 'date-not-a-day' };
  if (season !== cfbdSeasonOf(now.toISOString().slice(0, 10))) return { ok: false, why: 'not-the-current-season', season };
  try {
    const v = await cfbdBoardValues(env, season, ctx);
    if (!v.ok) return { ok: false, why: v.why, season };
    const { sides, joined } = cfbdAttach(games, v.map);
    return { ok: true, season, at: v.at, source: new URL(CFBD_BASE).host, credit: CFBD_CREDIT, sides, joined };
  } catch (e) {
    console.error('[CFBD] board values failed:', e && e.name);
    return { ok: false, why: 'error', season };
  }
}
