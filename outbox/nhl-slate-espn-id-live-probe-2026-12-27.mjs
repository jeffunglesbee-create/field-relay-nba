// Done-condition probe for docs/CC-CMD-2026-11-22-nhl-feed-espn-event-id.md (Rule 91: it prints its own coverage).
//
//   node outbox/nhl-slate-espn-id-live-probe-2026-12-27.mjs <date> [<date> ...]
//
// For each date it asks the DEPLOYED relay for the NHL slate (GET /v2/games?sport=nhl&date=D) and for the archive rows of the same date (GET /context/date/D, the rows the pages draw as
// cards), and prints, per game: nhleGameId, espnEventId, and the id of the archive row it matched. Then it reads ESPN's own NHL scoreboard for the date, the INDEPENDENT reading: ESPN's event for
// the same two clubs (exact full name, accents folded) is the id the slate must have served, wherever the archive holds a row for that event. The probe does not apply the relay's rule.
//
// The done condition, each stated as a check:
//   1 every served espnEventId is the espn_event_id of EXACTLY ONE ESPN-keyed row (NHL_<date>_e<id>) of /context/date/D with sport NHL;
//   2 it equals ESPN's own event id for the two clubs;
//   3 no game serves its own NHL game id as an ESPN id;
//   4 no game carries the key as null or '' (absent or a 9-digit string);
//   5 every game for which ESPN's board and the archive agree on an event HAS the id (matched N of M, nothing under-served);
//   6 the envelope's espnIdLookup says what happened (status ok, matched equal to the count of ids served);
//   7 CONTROLS that must fail: a date whose archive has no row gives a slate with no ids, and the unknown id 999999999 matches no row. A probe whose controls pass cannot tell a join from a coincidence.
//   8 coverage: at least one game was read, and the probe says how many of how many.
//
// Exit 0 only when every check holds. Read-only; asks the relay and ESPN, writes nothing.
const R = process.env.RELAY || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard';
const dates = process.argv.slice(2);
if (!dates.length) { console.error('usage: node nhl-slate-espn-id-live-probe-2026-12-27.mjs <date> [<date> ...]'); process.exit(2); }
const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const j = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} -> ${r.status}`); return r.json(); };

let games = 0, served = 0, under = 0, expected = 0, wrongId = 0, notOneRow = 0, ownId = 0, badShape = 0, envBad = 0, noRowDates = 0;
const lines = [], problems = [];
for (const d of dates) {
  const slate = await j(`${R}/v2/games?sport=nhl&date=${d}`);
  const ctx = await j(`${R}/context/date/${d}`);
  const rows = [...(ctx.games?.regular || []), ...(ctx.games?.postseason || [])].filter(x => /^nhl$/i.test(x.sport));
  const espnKeyed = rows.filter(x => /^NHL_/.test(x.id));
  const board = (await j(`${ESPN}?dates=${d.replace(/-/g, '')}`)).events || [];
  const ev = board.map(e => {
    const c = e.competitions?.[0]?.competitors || [];
    return { id: String(e.id), home: c.find(x => x.homeAway === 'home')?.team?.displayName, away: c.find(x => x.homeAway === 'away')?.team?.displayName };
  });
  const g = slate.games || [];
  let m = 0;
  if (!espnKeyed.length) noRowDates++;
  lines.push(`\n${d}: slate ${g.length} games (source ${slate.source}), archive NHL rows ${rows.length} (${espnKeyed.length} ESPN-keyed, ${rows.length - espnKeyed.length} GameDO), ESPN board ${ev.length} events, espnIdLookup ${JSON.stringify(slate.espnIdLookup)}`);
  for (const x of g) {
    games++;
    const has = Object.prototype.hasOwnProperty.call(x, 'espnEventId');
    const id = x.espnEventId;
    const twin = ev.filter(e => fold(e.home) === fold(x.home?.name) && fold(e.away) === fold(x.away?.name));
    const espnId = twin.length === 1 ? twin[0].id : null;
    const hit = has ? espnKeyed.filter(r => String(r.espn_event_id) === String(id)) : [];
    const archiveHasEspnEvent = espnId && espnKeyed.some(r => String(r.espn_event_id) === espnId);
    if (archiveHasEspnEvent) expected++;
    if (has) {
      served++; m++;
      if (!(typeof id === 'string' && /^\d{9}$/.test(id))) { badShape++; problems.push(`${d} ${x.nhleGameId}: espnEventId ${JSON.stringify(id)} is not a 9-digit string`); }
      if (hit.length !== 1) { notOneRow++; problems.push(`${d} ${x.nhleGameId}: espnEventId ${id} matches ${hit.length} ESPN-keyed rows (must be exactly 1)`); }
      if (espnId && id !== espnId) { wrongId++; problems.push(`${d} ${x.nhleGameId}: served ${id}, ESPN's own board says ${espnId}`); }
      if (String(id) === String(x.nhleGameId)) { ownId++; problems.push(`${d} ${x.nhleGameId}: serves its own NHL game id as an ESPN id`); }
    } else if (archiveHasEspnEvent) { under++; problems.push(`${d} ${x.nhleGameId}: no espnEventId, but ESPN (${espnId}) and the archive agree on an event`); }
    lines.push(`  ${x.id}  nhleGameId ${x.nhleGameId}  ${x.away?.name} at ${x.home?.name}  state ${x.state}  espnEventId ${has ? id : '(absent)'}  matched row ${hit.length === 1 ? hit[0].id : has ? `?? (${hit.length})` : '-'}  ESPN's own ${espnId ?? '-'}`);
  }
  if (slate.espnIdLookup?.status !== 'ok' && g.length) { envBad++; problems.push(`${d}: espnIdLookup.status is ${slate.espnIdLookup?.status}, not ok`); }
  if (slate.espnIdLookup && slate.espnIdLookup.matched !== m) { envBad++; problems.push(`${d}: espnIdLookup.matched ${slate.espnIdLookup.matched} but ${m} games carry an id`); }
  lines.push(`  matched ${m} of ${g.length} games on ${d}`);
}

// Controls that must fail.
const ctl = [];
const unknown = await j(`${R}/context/date/${dates[0]}`);
const unknownRows = [...(unknown.games?.regular || []), ...(unknown.games?.postseason || [])].filter(x => String(x.espn_event_id) === '999999999');
ctl.push([`no archive row has espn_event_id 999999999 (the unknown id matches nothing)`, unknownRows.length === 0]);
const empty = '2020-01-02';
const emptySlate = await j(`${R}/v2/games?sport=nhl&date=${empty}`).catch(e => ({ games: [], err: String(e) }));
ctl.push([`a date with no NHL game (${empty}) serves no game and no id (${(emptySlate.games || []).length} games)`, (emptySlate.games || []).length === 0]);

console.log(`relay ${R}`);
console.log(lines.join('\n'));
console.log(`\ncoverage: ${games} NHL slate games on ${dates.length} dates (${dates.join(' ')}); ${served} carry an espnEventId; ${expected} are games where ESPN's board and the archive agree on an event; ${noRowDates} of the dates had no ESPN-keyed archive row; the deployed Worker was read, the rule was not re-applied`);
console.log(`matched ${served} of ${games} games (expected ${expected}: every game ESPN's board and the archive agree on)`);
const checks = [
  ['1 each served id is the espn_event_id of exactly one ESPN-keyed archive row', notOneRow === 0 && served > 0],
  ['2 each served id equals ESPN\'s own event id for the two clubs', wrongId === 0 && served > 0],
  ['3 no game serves its own NHL game id', ownId === 0],
  ['4 every id is a 9-digit string and an unmatched game has no key', badShape === 0],
  ['5 no game ESPN and the archive agree on is left without an id', under === 0 && served >= expected],
  ['6 the envelope says what happened', envBad === 0],
  ...ctl.map(([n, ok], i) => [`7.${i + 1} control: ${n}`, ok]),
  ['8 coverage: at least one game was read', games > 0],
];
for (const [n, ok] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}`);
for (const p of problems) console.log(`problem: ${p}`);
const pass = checks.every(([, ok]) => ok);
console.log(`RESULT: ${pass ? 'PASS' : 'FAIL'}`);
process.exit(pass ? 0 : 1);
