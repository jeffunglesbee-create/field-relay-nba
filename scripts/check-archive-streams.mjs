#!/usr/bin/env node
// Checks for src/archive-streams.js (docs/CC-CMD-2026-12-18-archive-streams-gap.md, Task 2) against a REAL SQLite (node:sqlite), not a mock: the guard is in the SQL, so only running the SQL proves it.
// Also reads src/index.js to require that the catch-up body carries `streams` and that the fill step is wired. Usage: node scripts/check-archive-streams.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { streamsFromBroadcasts, fillBlankStreams, fillStatements, ARCHIVE_TABLES } from '../src/archive-streams.js';

const bad = [];
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };

// A D1-shaped adapter over node:sqlite: prepare(sql).bind(...) and batch([...]) returning [{ meta: { changes } }].
const makeDb = () => {
  const db = new DatabaseSync(':memory:');
  for (const t of ARCHIVE_TABLES) db.exec(`CREATE TABLE ${t} (id TEXT PRIMARY KEY, date TEXT, espn_event_id TEXT, streams TEXT)`);
  const d1 = {
    prepare: (sql) => ({ bind: (...p) => ({ run: () => { const r = db.prepare(sql).run(...p); return { meta: { changes: Number(r.changes) } }; }, sql, p }) }),
    batch: async (stmts) => stmts.map((s) => s.run()),
  };
  return { db, d1 };
};
const rows = (db, t) => Object.fromEntries(db.prepare(`SELECT id, streams FROM ${t} ORDER BY id`).all().map((r) => [r.id, r.streams]));

// streamsFromBroadcasts
eq('names are joined with a comma and a space, as the seed joins them', streamsFromBroadcasts(['MLB.TV', 'FS1']), 'MLB.TV, FS1');
eq('an empty list is null, not an empty string', streamsFromBroadcasts([]), null);
eq('blank names are dropped', streamsFromBroadcasts(['  ', '', 'ESPN']), 'ESPN');
eq('only blank names is null', streamsFromBroadcasts(['', ' ']), null);
eq('a non-array is null', streamsFromBroadcasts(undefined), null);
eq('a non-string name is dropped', streamsFromBroadcasts([5, 'ESPN']), 'ESPN');
eq('it equals the seed join for ordinary names', streamsFromBroadcasts(['A', 'B', 'C']), ['A', 'B', 'C'].join(', '));

// fillBlankStreams against real SQL
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('r_null','2026-12-18','101',NULL),('r_blank','2026-12-18','102','  '),('r_has','2026-12-18','103','YES'),('r_otherday','2026-12-17','104',NULL),('r_nolist','2026-12-18','105',NULL),('r_ind','2026-12-18','106',NULL);
           INSERT INTO postseason_games VALUES ('p_null','2026-12-18','201',NULL)`);
  const meta = [
    { eventId: '101', broadcasts: ['ESPN'] }, { eventId: '102', broadcasts: ['FS1'] }, { eventId: '103', broadcasts: ['ABC'] }, { eventId: '104', broadcasts: ['TNT'] },
    { eventId: '105', broadcasts: [] }, { eventId: '106', broadcasts: ['NBC'], individual: true }, { eventId: '201', broadcasts: ['CBS'] }, { eventId: '', broadcasts: ['X'] },
  ];
  const r = await fillBlankStreams({ ARCHIVE_DB: d1 }, meta, '2026-12-18');
  eq('a null streams is filled', rows(db, 'regular_season_games').r_null, 'ESPN');
  eq('a blank streams is filled', rows(db, 'regular_season_games').r_blank, 'FS1');
  eq('a streams that has a value is NEVER replaced', rows(db, 'regular_season_games').r_has, 'YES');
  eq('a row of another date is not touched', rows(db, 'regular_season_games').r_otherday, null);
  eq('a game with no listed broadcast writes nothing', rows(db, 'regular_season_games').r_nolist, null);
  eq('an individual-competitor event is skipped', rows(db, 'regular_season_games').r_ind, null);
  eq('the postseason table is filled too', rows(db, 'postseason_games').p_null, 'CBS');
  eq('the count says rows really changed (3: r_null, r_blank, p_null)', [r.filled, r.errors], [3, 0]);
  eq('games considered excludes the ones with no broadcast, no id or individual (101, 102, 103, 104, 201)', r.considered, 5);
  const r2 = await fillBlankStreams({ ARCHIVE_DB: d1 }, meta, '2026-12-18');
  eq('a second run writes nothing (idempotent)', r2.filled, 0);
  // the caller cannot make it overwrite: a different value for an already filled row
  const r3 = await fillBlankStreams({ ARCHIVE_DB: d1 }, [{ eventId: '101', broadcasts: ['SOMETHING ELSE'] }], '2026-12-18');
  eq('a different listing does not replace a stored one', [rows(db, 'regular_season_games').r_null, r3.filled], ['ESPN', 0]);
}
// failure never throws
{
  const broken = { ARCHIVE_DB: { prepare: () => ({ bind: () => ({}) }), batch: async () => { throw new Error('d1 down'); } } };
  const r = await fillBlankStreams(broken, [{ eventId: '1', broadcasts: ['A'] }], '2026-12-18');
  eq('a failing batch is counted, not thrown', [r.errors, r.filled], [1, 0]);
  eq('no database is a no-op', await fillBlankStreams({}, [{ eventId: '1', broadcasts: ['A'] }], '2026-12-18'), { considered: 0, filled: 0, errors: 0 });
  eq('statements are built for both tables per game', fillStatements({ prepare: () => ({ bind: () => 1 }) }, [{ eventId: '1', broadcasts: ['A'] }], 'd').length, 2);
}
// wiring in src/index.js
{
  const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  const catchup = src.slice(src.indexOf('went_to_ot: computeWentToOT(gm.league, gm.periodNum),'));
  eq('the catch-up body carries streams', /went_to_ot: computeWentToOT\(gm\.league, gm\.periodNum\),[\s\S]{0,700}?streams: streamsFromBroadcasts\(gm\.broadcasts\),/.test(catchup), true);
  eq('the fill step is called in the journalism cycle', /fillBlankStreams\(env, gameMeta, dateKey\)/.test(src), true);
  eq('the module is imported', /from '\.\/archive-streams\.js'/.test(src), true);
}
if (bad.length) { console.error('check-archive-streams FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('check-archive-streams: ok (real SQLite; the guard, both tables, the date bound, idempotence and the wiring)');
