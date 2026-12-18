#!/usr/bin/env node
/**
 * archive-streams-probe.mjs — READ-ONLY. For the archive rows whose `streams` is null or blank, does ESPN's own scoreboard still list a broadcast for the
 * game today? docs/CC-CMD-2026-12-18-archive-streams-gap.md, Task 1.
 *
 * Why: a backfill from ESPN is only worth building if ESPN keeps broadcasts for finished events. That premise is UNTESTED when this script is written (Rule 100);
 * this run is the one command that tests it. Per sport it counts, for the null-streams rows in the window: asked, no ESPN event id on the row, event not on
 * the scoreboard of its day or the next, event found with no broadcast listed, event found WITH a broadcast listed. And it splits each by whether the row was
 * seeded before the game (has opening_odds) or written only at the end (does not), because the two causes in the code differ (the seed writes `streams`
 * once and skips an existing row; the final-state write omits it).
 *
 * COUNTS ONLY. No broadcaster name is written to the artifact (Rule 45: the terms of a vendor's data are for a human to read). Nothing is written to D1 or to the relay.
 * The coverage is printed with the verdict (Rule 91): labels asked, labels NOT asked and why.
 *
 * Usage: node scripts/archive-streams-probe.mjs --self-test
 *        RELAY_SHARED_SECRET=... node scripts/archive-streams-probe.mjs [--from YYYY-MM-DD] [--to YYYY-MM-DD]     (runner only: needs *.workers.dev and site.api.espn.com)
 */
import fs from 'node:fs';
import { normalizeRows } from './archive-coverage-census.mjs';

const RELAY_BASE = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';

/** The archive labels the relay's own journalism-cycle walk fetches from ESPN (src/index.js LEAGUES, probed 2026-12-18), with the ESPN path of each. */
export const ESPN_LABELS = {
  'NBA': ['basketball', 'nba'], 'NFL': ['football', 'nfl'], 'NHL': ['hockey', 'nhl'], 'MLB': ['baseball', 'mlb'], 'WNBA': ['basketball', 'wnba'],
  'EPL': ['soccer', 'eng.1'], 'MLS': ['soccer', 'usa.1'], 'La Liga': ['soccer', 'esp.1'], 'Serie A': ['soccer', 'ita.1'], 'Bundesliga': ['soccer', 'ger.1'], 'Ligue 1': ['soccer', 'fra.1'],
  'EFL Cup': ['soccer', 'eng.league_cup'], 'EFL Trophy': ['soccer', 'eng.trophy'], 'EFL Championship': ['soccer', 'eng.2'], 'EFL League One': ['soccer', 'eng.3'], 'EFL League Two': ['soccer', 'eng.4'],
  'FA Cup': ['soccer', 'eng.fa'],
};

/** The classes a null-streams row falls into, in the order they are tested. */
export const CLASSES = ['noEspnId', 'eventNotOnBoard', 'eventNoBroadcast', 'eventWithBroadcast'];

/** Whether an ESPN competition lists a broadcast: a non-empty `geoBroadcasts` with a media name, or a non-empty `broadcasts` with a name. The same two fields buildStreamsFromESPN reads. Pure. */
export const listsBroadcast = (comp) => {
  const geo = comp?.geoBroadcasts;
  if (Array.isArray(geo) && geo.some((g) => g?.media?.shortName)) return true;
  const bc = comp?.broadcasts;
  return Array.isArray(bc) && bc.some((b) => Array.isArray(b?.names) && b.names.some(Boolean));
};

/** The events of a scoreboard body as a Map(id -> competition). Pure. */
export const eventsById = (body) => new Map((body?.events ?? []).filter((e) => e?.id != null).map((e) => [String(e.id), e.competitions?.[0] ?? null]));

/** The next calendar day, YYYY-MM-DD. Pure (UTC arithmetic on a date, no clock). */
export const nextDay = (day) => new Date(Date.parse(`${day}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** One row's class given the scoreboards of its day and the next (Maps from eventsById). Pure. */
export const classify = (row, boards) => {
  const id = row.espn_event_id == null ? '' : String(row.espn_event_id).trim();
  if (!id) return 'noEspnId';
  for (const b of boards) {
    if (b.has(id)) return listsBroadcast(b.get(id)) ? 'eventWithBroadcast' : 'eventNoBroadcast';
  }
  return 'eventNotOnBoard';
};

/** Whether the PRE-GAME SEED would have written a value for this competition: it reads `comp.broadcasts` names only (src/index.js `gameMeta`), never `geoBroadcasts`. A game that lists only in
 *  `geoBroadcasts` is on ESPN's board with a broadcast and still gets `streams` null from the seed. Pure. */
export const seedWouldWrite = (comp) => (Array.isArray(comp?.broadcasts) ? comp.broadcasts : []).flatMap((b) => (Array.isArray(b?.names) ? b.names : [])).filter(Boolean).length > 0;

/** The competition a row's event is, from the boards (day first, then the next), or null. Pure. */
export const competitionOf = (row, boards) => {
  const id = row.espn_event_id == null ? '' : String(row.espn_event_id).trim();
  if (!id) return null;
  for (const b of boards) if (b.has(id)) return b.get(id);
  return null;
};

/** Counts per label, split by seeded (opening_odds present) or not. `classified`: [{ label, seeded, cls }]. Pure. */
export const tally = (classified) => {
  const out = {};
  for (const { label, seeded, cls, seedVisible } of classified) {
    const t = (out[label] ??= { asked: 0, seeded: 0, unseeded: 0, ...Object.fromEntries(CLASSES.map((c) => [c, 0])), ...Object.fromEntries(CLASSES.map((c) => [`${c}Seeded`, 0])), withBroadcastFieldTheSeedReads: 0, withGeoBroadcastsOnly: 0 });
    t.asked++;
    t[seeded ? 'seeded' : 'unseeded']++;
    t[cls]++;
    if (seeded) t[`${cls}Seeded`]++;
    if (cls === 'eventWithBroadcast') t[seedVisible ? 'withBroadcastFieldTheSeedReads' : 'withGeoBroadcastsOnly']++;
  }
  return out;
};

const selfTest = () => {
  const bad = [];
  const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
  eq('geoBroadcasts with a media name lists one', listsBroadcast({ geoBroadcasts: [{ media: { shortName: 'ESPN' } }] }), true);
  eq('geoBroadcasts without a name lists none', listsBroadcast({ geoBroadcasts: [{ media: {} }] }), false);
  eq('broadcasts with a name lists one', listsBroadcast({ broadcasts: [{ market: 'national', names: ['ESPN'] }] }), true);
  eq('broadcasts with empty names lists none', listsBroadcast({ broadcasts: [{ market: 'national', names: [] }] }), false);
  eq('neither field lists none', listsBroadcast({}), false);
  eq('a null competition lists none', listsBroadcast(null), false);
  const board = eventsById({ events: [{ id: 5, competitions: [{ broadcasts: [{ names: ['X'] }] }] }, { id: '6', competitions: [{}] }, { competitions: [{}] }] });
  eq('events are keyed by id as a string, an event without an id is dropped', [...board.keys()], ['5', '6']);
  const next = eventsById({ events: [{ id: 7, competitions: [{ geoBroadcasts: [{ media: { shortName: 'Y' } }] }] }] });
  eq('a row without an ESPN id', classify({ espn_event_id: null }, [board]), 'noEspnId');
  eq('a blank ESPN id', classify({ espn_event_id: '  ' }, [board]), 'noEspnId');
  eq('an event on the day, with a broadcast', classify({ espn_event_id: '5' }, [board, next]), 'eventWithBroadcast');
  eq('an event on the day, with none', classify({ espn_event_id: '6' }, [board, next]), 'eventNoBroadcast');
  eq('an event on the NEXT day is found', classify({ espn_event_id: '7' }, [board, next]), 'eventWithBroadcast');
  eq('an event on neither board', classify({ espn_event_id: '9' }, [board, next]), 'eventNotOnBoard');
  eq('nextDay across a month', nextDay('2026-11-30'), '2026-12-01');
  const t = tally([{ label: 'NHL', seeded: true, cls: 'eventWithBroadcast' }, { label: 'NHL', seeded: false, cls: 'eventNotOnBoard' }, { label: 'NHL', seeded: false, cls: 'eventNotOnBoard' }]);
  eq('tally counts asked, seeded, unseeded and the class', [t.NHL.asked, t.NHL.seeded, t.NHL.unseeded, t.NHL.eventWithBroadcast, t.NHL.eventNotOnBoard, t.NHL.eventWithBroadcastSeeded, t.NHL.eventNotOnBoardSeeded], [3, 1, 2, 1, 2, 1, 0]);
  eq('the seed reads broadcasts names', seedWouldWrite({ broadcasts: [{ names: ['X'] }] }), true);
  eq('the seed does not read geoBroadcasts', seedWouldWrite({ geoBroadcasts: [{ media: { shortName: 'X' } }] }), false);
  eq('empty names: the seed writes nothing', seedWouldWrite({ broadcasts: [{ names: [] }] }), false);
  eq('no competition: the seed writes nothing', seedWouldWrite(null), false);
  eq('the competition of a row is found on the next day', competitionOf({ espn_event_id: '7' }, [board, next]) === next.get('7'), true);
  eq('no competition for a row with no id', competitionOf({ espn_event_id: null }, [board]), null);
  const t2 = tally([{ label: 'A', seeded: true, cls: 'eventWithBroadcast', seedVisible: true }, { label: 'A', seeded: true, cls: 'eventWithBroadcast', seedVisible: false }, { label: 'A', seeded: false, cls: 'eventNoBroadcast', seedVisible: false }]);
  eq('the broadcasts the seed would miss are counted apart', [t2.A.withBroadcastFieldTheSeedReads, t2.A.withGeoBroadcastsOnly], [1, 1]);
  eq('the labels asked are the 17 the relay walks', Object.keys(ESPN_LABELS).length, 17);
  const wrong = [];
  const refuse = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) wrong.push(name); };
  refuse('a row with no ESPN id counted as found', classify({ espn_event_id: null }, [board]), 'eventNoBroadcast');
  refuse('an empty names list counted as a broadcast', listsBroadcast({ broadcasts: [{ names: [] }] }), true);
  refuse('geoBroadcasts counted as read by the seed', seedWouldWrite({ geoBroadcasts: [{ media: { shortName: 'X' } }] }), true);
  refuse('the next day ignored', classify({ espn_event_id: '7' }, [board, next]), 'eventNotOnBoard');
  if (wrong.length) bad.push(`expectations that should have been refused were not: ${wrong.join('; ')}`);
  if (bad.length) { console.error('archive-streams-probe self-test FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log('archive-streams-probe self-test: ok (the deliberately wrong expectations were refused)');
};

const argOf = (name, def) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : def; };

async function d1Select(sql) {
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) throw new Error('RELAY_SHARED_SECRET is required for /d1/execute');
  const res = await fetch(`${RELAY_BASE}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql, params: [] }) });
  const body = await res.json();
  if (!res.ok || body.success === false) throw new Error(`D1 SELECT failed: HTTP ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return normalizeRows(body);
}

const run = async () => {
  const from = argOf('--from', '2026-05-01'), to = argOf('--to', '2026-12-17');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) { console.error('--from and --to are YYYY-MM-DD'); process.exit(2); }
  const labels = Object.keys(ESPN_LABELS).map((l) => `'${l}'`).join(',');
  const rows = [];
  for (const table of ['regular_season_games', 'postseason_games']) {
    const got = await d1Select(`SELECT '${table}' AS tbl, sport, date, espn_event_id, (opening_odds IS NOT NULL) AS seeded FROM ${table} WHERE date >= '${from}' AND date <= '${to}' AND sport IN (${labels}) AND (streams IS NULL OR TRIM(streams) = '')`);
    rows.push(...got);
  }
  const notAsked = await d1Select(`SELECT sport, COUNT(*) AS n FROM regular_season_games WHERE date >= '${from}' AND date <= '${to}' AND sport NOT IN (${labels}) AND (streams IS NULL OR TRIM(streams) = '') GROUP BY sport ORDER BY n DESC`);
  const cache = new Map();
  const board = async (label, day) => {
    const key = `${label}|${day}`;
    if (!cache.has(key)) {
      const [sport, league] = ESPN_LABELS[label];
      const url = `${ESPN}/${sport}/${league}/scoreboard?dates=${day.replaceAll('-', '')}&limit=300`;
      let m = null, status = 0;
      try { const r = await fetch(url, { headers: { 'User-Agent': 'FIELD/1.0' } }); status = r.status; if (r.ok) m = eventsById(await r.json()); } catch { /* counted below */ }
      cache.set(key, { m, status });
    }
    return cache.get(key);
  };
  const classified = [];
  let boardFailures = 0;
  for (const row of rows) {
    const [b1, b2] = [await board(row.sport, row.date), await board(row.sport, nextDay(row.date))];
    if (!b1.m || !b2.m) { boardFailures++; continue; }
    classified.push({ label: row.sport, seeded: Number(row.seeded) === 1, cls: classify(row, [b1.m, b2.m]), seedVisible: seedWouldWrite(competitionOf(row, [b1.m, b2.m])) });
  }
  const t = tally(classified);
  const artifact = {
    generated_at: new Date().toISOString(), window: { from, to },
    coverage: `${classified.length} of ${rows.length} null-streams rows classified (${boardFailures} not classified: an ESPN scoreboard did not answer); ${Object.keys(ESPN_LABELS).length} labels asked; ${cache.size} scoreboard reads`,
    notAsked: notAsked.map((r) => ({ sport: r.sport, nullStreamsRows: r.n, why: 'not a label the relay walks from ESPN, or a source other than ESPN' })),
    perLabel: t,
  };
  fs.mkdirSync('outbox', { recursive: true });
  fs.writeFileSync('outbox/archive-streams-probe-latest.json', JSON.stringify(artifact, null, 1) + '\n');
  console.log(artifact.coverage);
  for (const [l, v] of Object.entries(t)) console.log(`${l}: asked ${v.asked} (seeded ${v.seeded}, unseeded ${v.unseeded}); no ESPN id ${v.noEspnId}, not on board ${v.eventNotOnBoard}, on board with no broadcast ${v.eventNoBroadcast}, on board WITH a broadcast ${v.eventWithBroadcast} (in the field the seed reads ${v.withBroadcastFieldTheSeedReads}, in geoBroadcasts only ${v.withGeoBroadcastsOnly})`);
  console.log(`not asked: ${notAsked.map((r) => `${r.sport} ${r.n}`).join(', ') || 'none'}`);
  process.exit(boardFailures === 0 ? 0 : 1);
};

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--self-test')) selfTest();
  else run().catch((e) => { console.error(e); process.exit(1); });
}
