#!/usr/bin/env node
/**
 * archive-streams-source-probe.mjs — READ-ONLY, keys only. Do the candidate sources named for the archive rows ESPN cannot fill carry a broadcaster at all?
 * docs/CC-CMD-2026-12-18-archive-streams-alternate-sources.md, section 2 (the candidate list added 2026-12-19). A source is "tested" here only when one command read a real document of it and said whether a
 * broadcast-like field exists with a value. It writes JSON key PATHS and counts, never a value (Rule 45).
 *
 * Sources asked: the CFL scoreboard (cflscoreboard.cfl.ca rounds.json), the CFL internal API (echo.pims.cfl.ca/api, fixtures), aflapi (aflapi.afl.com.au/afl/v2/matches, the AFLW source the relay reads).
 * NOT asked, with the reason printed: Squiggle (its terms ask for a contact address in the User-Agent, which is the owner's to supply; and the module header in src/afl-squiggle.js describes tips, rounds and
 * games, not a broadcaster), FBSchedules, FBref, CollegeFootballData (a third party's terms are for a human to read, Rule 45; and a "rule" such as "34 games on one network" is not a per-game listing).
 * Usage: node scripts/archive-streams-source-probe.mjs --self-test | node scripts/archive-streams-source-probe.mjs   (runner only)
 */
import fs from 'node:fs';

export const BROADCAST_KEY = /broadcast|network|channel|tv(?![a-z])|stream|televis/i;

/** Every JSON path whose KEY looks broadcast-related and whose value is non-empty (a non-empty string, a non-empty array or object, a number or true). Paths use [] for array positions. Pure. */
export const broadcastPaths = (node, path = '', out = new Set(), depth = 0) => {
  if (depth > 8 || node === null || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const x of node.slice(0, 20)) broadcastPaths(x, `${path}[]`, out, depth + 1); return out; }
  for (const [k, v] of Object.entries(node)) {
    const p = path ? `${path}.${k}` : k;
    const nonEmpty = v !== null && v !== undefined && v !== '' && v !== false && !(Array.isArray(v) && v.length === 0) && !(typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);
    if (BROADCAST_KEY.test(k) && nonEmpty) out.add(p);
    broadcastPaths(v, p, out, depth + 1);
  }
  return out;
};

/** The SHAPE of a value, with types in place of values (never a value): objects keep their keys, arrays show their first element's shape and their length class. Pure. */
export const shapeOf = (v, depth = 0) => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return v.length === 0 ? 'array(0)' : [`array(${v.length > 1 ? 'many' : '1'})`, depth > 4 ? '...' : shapeOf(v[0], depth + 1)];
  if (typeof v === 'object') return depth > 4 ? 'object...' : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shapeOf(x, depth + 1)]));
  return typeof v;
};

/** Counts per path over several documents: { path: documentsWithIt }. Pure. */
export const tallyPaths = (docs) => {
  const t = {};
  for (const d of docs) for (const p of broadcastPaths(d)) t[p] = (t[p] ?? 0) + 1;
  return t;
};

const selfTest = () => {
  const bad = [];
  const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
  eq('a broadcast key with a value', [...broadcastPaths({ a: { broadcasters: ['X'] } })], ['a.broadcasters']);
  eq('an empty array is not a value', [...broadcastPaths({ broadcasters: [] })], []);
  eq('an empty string is not a value', [...broadcastPaths({ tv: '' })], []);
  eq('null is not a value', [...broadcastPaths({ network: null })], []);
  eq('arrays are walked with []', [...broadcastPaths({ games: [{ tvChannel: 'Y' }] })], ['games[].tvChannel']);
  eq('a key that merely contains letters of tv is not matched', [...broadcastPaths({ activity: 'x', tvt: 'x' })], []);
  eq('streams counts', [...broadcastPaths({ streams: 'x' })], ['streams']);
  eq('shape keeps keys and types, never values', shapeOf({ name: 'secret', n: 3, list: [{ x: true }, { x: false }], none: null, empty: [] }), { name: 'string', n: 'number', list: ['array(many)', { x: 'boolean' }], none: 'null', empty: 'array(0)' });
  eq('tally counts documents', tallyPaths([{ tv: 'a' }, { tv: 'b' }, { x: 1 }]), { tv: 2 });
  eq('depth is bounded', [...broadcastPaths(JSON.parse('{"a":'.repeat(12) + '1' + '}'.repeat(12)))], []);
  const wrong = [];
  const refuse = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) wrong.push(name); };
  refuse('a value leaked into a shape', shapeOf({ name: 'secret' }), { name: 'secret' });
  refuse('an empty array counted', [...broadcastPaths({ broadcasters: [] })], ['broadcasters']);
  refuse('null counted', [...broadcastPaths({ network: null })], ['network']);
  if (wrong.length) bad.push(`expectations that should have been refused were not: ${wrong.join('; ')}`);
  if (bad.length) { console.error('archive-streams-source-probe self-test FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log('archive-streams-source-probe self-test: ok (the deliberately wrong expectations were refused)');
};

const getJson = async (url, headers = {}) => { try { const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'FIELD/1.0', ...headers } }); return { status: r.status, body: r.ok ? await r.json() : null }; } catch (e) { return { status: 0, body: null }; } };

const run = async () => {
  const report = { generated_at: new Date().toISOString(), sources: {}, notAsked: [
    { source: 'Squiggle', why: 'its terms ask for a contact address in the User-Agent, which is the owner to supply; src/afl-squiggle.js describes tips, rounds and games, not a broadcaster' },
    { source: 'FBSchedules (CFL US TV)', why: 'a third party page and a rule ("34 games on one network"), not a per-game listing; its terms are for a human to read (Rule 45)' },
    { source: 'FBref, CollegeFootballData, the Drive Broadcast Accuracy doc', why: 'not per-game broadcast listings for these rows, or a third party whose terms are for a human to read (Rule 45)' } ] };
  // CFL scoreboard
  const sb = await getJson('https://cflscoreboard.cfl.ca/json/scoreboard/rounds.json');
  const tournaments = Array.isArray(sb.body) ? sb.body.flatMap((r) => r?.tournaments ?? []).filter((t) => t?.status === 'complete').slice(0, 20) : [];
  report.sources['cflscoreboard rounds.json'] = { status: sb.status, documents: tournaments.length, pathsWithValues: tallyPaths(tournaments) };
  // CFL internal API
  const cflHeaders = { Referer: 'https://www.cfl.ca/', Accept: 'application/json, text/javascript, */*; q=0.01', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.1 Safari/605.1.15' };
  const fx = await getJson('https://echo.pims.cfl.ca/api/seasons/75/fixtures', cflHeaders);
  const fixtures = Array.isArray(fx.body) ? fx.body : (Array.isArray(fx.body?.data) ? fx.body.data : (Array.isArray(fx.body?.fixtures) ? fx.body.fixtures : []));
  report.sources['echo.pims.cfl.ca fixtures'] = { status: fx.status, documents: Math.min(fixtures.length, 20), topLevelKeys: fx.body && !Array.isArray(fx.body) ? Object.keys(fx.body).sort() : null, pathsWithValues: tallyPaths(fixtures.slice(0, 20)),
    shapes: { broadcasting_options: shapeOf(fixtures.find((f) => f?.broadcasting_options && (!Array.isArray(f.broadcasting_options) || f.broadcasting_options.length))?.broadcasting_options), streaming_availability: shapeOf(fixtures.find((f) => f?.streaming_availability && (!Array.isArray(f.streaming_availability) || f.streaming_availability.length))?.streaming_availability) },
    fixtureIdKeys: Object.keys(fixtures[0] ?? {}).filter((k) => /id$|^id/i.test(k)).sort(), fixtureCount: fixtures.length };
  // CFL internal API, more: its fixture keys by type, whether it pages, and whether its ID is the id the archive's CFL rows carry (read from the archive when the secret is present)
  const fx2 = await getJson('https://echo.pims.cfl.ca/api/seasons/75/fixtures?limit=300&per_page=300', cflHeaders);
  const fixtures2 = Array.isArray(fx2.body) ? fx2.body : (Array.isArray(fx2.body?.data) ? fx2.body.data : []);
  let archiveCfl = null;
  if (process.env.RELAY_SHARED_SECRET) {
    try {
      const rr = await fetch('https://field-relay-nba.jeffunglesbee.workers.dev/d1/execute', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': process.env.RELAY_SHARED_SECRET }, body: JSON.stringify({ sql: "SELECT id, date, espn_event_id FROM regular_season_games WHERE sport = 'CFL' AND date >= '2026-05-01'", params: [] }) });
      const jj = await rr.json();
      archiveCfl = Array.isArray(jj?.results) ? jj.results : null;
    } catch { archiveCfl = null; }
  }
  const fxIds = new Set(fixtures2.map((f) => String(f?.ID)));
  const geniusIds = new Map(fixtures2.map((f) => [String(f?.genius?.id), f]));
  // printed to the run log ONLY, never written to the artifact (Rule 45): which distinct values the CFL list holds, so a human can see whether it states a territory
  { const c = {}; for (const f of fixtures2) for (const n of (Array.isArray(f?.broadcasting_options) ? f.broadcasting_options : [])) c[n] = (c[n] ?? 0) + 1; console.log(`LOG ONLY, CFL broadcasting_options distinct values: ${JSON.stringify(c)}`);
    const sa = {}; for (const f of fixtures2) { const v = f?.streaming_availability; if (typeof v === 'string' && v) sa[v] = (sa[v] ?? 0) + 1; } console.log(`LOG ONLY, CFL streaming_availability distinct values: ${JSON.stringify(sa)}`); }
  report.sources['echo.pims.cfl.ca fixtures'].more = {
    withLimitParams: { status: fx2.status, fixtureCount: fixtures2.length }, fixtureKeyTypes: shapeOf(fixtures2[0] ?? fixtures[0] ?? null),
    archiveCflRows: archiveCfl === null ? null : archiveCfl.length, archiveIdsEqualFixtureID: archiveCfl === null ? null : archiveCfl.filter((r) => fxIds.has(String(r.espn_event_id))).length,
    archiveIdsEqualGeniusId: archiveCfl === null ? null : archiveCfl.filter((r) => geniusIds.has(String(r.espn_event_id))).length,
    ofThoseWithBroadcastingOptions: archiveCfl === null ? null : archiveCfl.filter((r) => { const f = geniusIds.get(String(r.espn_event_id)); return f && Array.isArray(f.broadcasting_options) && f.broadcasting_options.length > 0; }).length,
    fixtureWithBroadcastingOptions: fixtures2.filter((f) => Array.isArray(f?.broadcasting_options) && f.broadcasting_options.length).length,
  };
  // aflapi matches (competition 3, AFLW): the two reads src/index.js readAflapiBoard makes (the season id of the year, then that season's matches)
  const cs = await getJson('https://aflapi.afl.com.au/afl/v2/competitions/3/compseasons?pageSize=100');
  const season = Array.isArray(cs.body?.compSeasons) ? cs.body.compSeasons.find((c) => String(c?.name ?? '').startsWith('2026 ')) : null;
  const am = season ? await getJson(`https://aflapi.afl.com.au/afl/v2/matches?competitionId=3&compSeasonId=${season.id}&pageSize=200`) : { status: cs.status, body: null };
  const matches = Array.isArray(am.body?.matches) ? am.body.matches : [];
  report.sources['aflapi matches (AFLW)'] = { status: am.status, documents: matches.length, topLevelKeys: am.body ? Object.keys(am.body).sort() : null, pathsWithValues: tallyPaths(matches.slice(0, 40)), season2026Found: !!season };
  // Squiggle, read the way the relay reads it: Squiggle's own rule is a User-Agent that identifies the bot and holds a contact address (src/afl-squiggle.js squiggleHeaders). The address is the one the owner
  // supplied for the purpose on 2026-12-19 (passed in as SQUIGGLE_CONTACT); with none, the source is NOT asked, never asked bare.
  const contactRaw = process.env.SQUIGGLE_CONTACT;
  const contact = typeof contactRaw === 'string' ? contactRaw.trim() : '';
  if (contact) {
    const sqUa = { 'User-Agent': `FIELD-Global-Sports-Intelligence/1.0 (jeffunglesbee-create/jubilant-bassoon) - ${contact}` };
    const games = await getJson('https://api.squiggle.com.au/?q=games;year=2026', sqUa);
    const list = Array.isArray(games.body?.games) ? games.body.games : [];
    const tips = await getJson('https://api.squiggle.com.au/?q=tips;year=2026;source=8', sqUa);
    const tipList = Array.isArray(tips.body?.tips) ? tips.body.tips : [];
    let archiveAfl = null;
    if (process.env.RELAY_SHARED_SECRET) {
      try {
        const rr = await fetch('https://field-relay-nba.jeffunglesbee.workers.dev/d1/execute', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': process.env.RELAY_SHARED_SECRET }, body: JSON.stringify({ sql: "SELECT id, date, espn_event_id FROM regular_season_games WHERE sport = 'AFL' AND date >= '2026-03-01'", params: [] }) });
        const jj = await rr.json(); archiveAfl = Array.isArray(jj?.results) ? jj.results : null;
      } catch { archiveAfl = null; }
    }
    const ids = new Set(list.map((g) => String(g?.id)));
    report.sources['squiggle (games and tips, read with the contact UA)'] = {
      status: games.status, tipsStatus: tips.status, documents: list.length, tipDocuments: tipList.length,
      gameKeyTypes: shapeOf(list[0] ?? null), tipKeyTypes: shapeOf(tipList[0] ?? null),
      pathsWithValues: tallyPaths(list), tipPathsWithValues: tallyPaths(tipList.slice(0, 50)),
      archiveAflRows: archiveAfl === null ? null : archiveAfl.length, archiveIdsEqualSquiggleGameId: archiveAfl === null ? null : archiveAfl.filter((r) => ids.has(String(r.espn_event_id))).length,
    };
  } else {
    report.notAsked.push({ source: 'Squiggle (games, tips)', why: 'SQUIGGLE_CONTACT was not supplied to this run, and Squiggle is not asked without a contact address in the User-Agent' });
  }
  fs.mkdirSync('outbox', { recursive: true });
  fs.writeFileSync('outbox/archive-streams-source-probe-latest.json', JSON.stringify(report, null, 1) + '\n');
  for (const [k, v] of Object.entries(report.sources)) console.log(`${k}: HTTP ${v.status}, ${v.documents} document(s), broadcast-like paths with a value: ${JSON.stringify(v.pathsWithValues)}`);
  console.log(`coverage: 3 sources asked, ${report.notAsked.length} named and not asked`);
  process.exit(Object.values(report.sources).every((v) => v.status === 200 && (v.tipsStatus === undefined || v.tipsStatus === 200)) ? 0 : 1);
};

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--self-test')) selfTest();
  else run().catch((e) => { console.error(e); process.exit(1); });
}
