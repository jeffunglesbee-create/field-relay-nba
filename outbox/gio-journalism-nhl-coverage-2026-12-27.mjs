// Coverage probe (Rule 91). For every NHL FINAL row on the deployed relay's /context/date/<date> (the rows field-tonight reads), ask
// GET /v2/gio/journalism?sport=nhl&date=<date>&event=<the row's espn_event_id> (the id field-tonight sends) and count the 200s.
// Usage: node outbox/gio-journalism-nhl-coverage-2026-12-27.mjs <date> [<date> ...]
// A control that must fail: an event id no game has must answer 404, else the probe says so and exits 1.
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const dates = process.argv.slice(2);
if (!dates.length) { console.error('usage: node gio-journalism-nhl-coverage-2026-12-27.mjs <date> [<date> ...]'); process.exit(2); }
let total = 0, ok = 0, notFinal = 0; const bad = []; const kinds = {};
for (const d of dates) {
  const c = await (await fetch(`${R}/context/date/${d}`)).json();
  const g = c.games || {};
  const rows = [...(g.regular || []), ...(g.postseason || [])].filter(x => /^nhl$/i.test(x.sport));
  for (const x of rows) {
    if (!x.finalized_at) { notFinal++; continue; }
    const k = /^NHL_/.test(x.id) ? 'ESPN-keyed row (NHL_<date>_e<9-digit ESPN id>)' : `GameDO row (${x.id.slice(0, 4)}<date>_e<10-digit NHL id>)`;
    total++; kinds[k] = kinds[k] || { asked: 0, answered200: 0 }; kinds[k].asked++;
    const r = await fetch(`${R}/v2/gio/journalism?sport=nhl&date=${d}&event=${x.espn_event_id}`);
    if (r.status === 200) { ok++; kinds[k].answered200++; } else bad.push(`${d} ${x.id} espn_event_id=${x.espn_event_id} -> ${r.status} ${(await r.text()).slice(0, 90)}`);
  }
}
const ctl = await fetch(`${R}/v2/gio/journalism?sport=nhl&date=${dates[0]}&event=999999999`);
console.log(`dates: ${dates.join(' ')}`);
console.log(`coverage: ${total} NHL finals asked (${notFinal} rows not final, not asked) over ${dates.length} dates`);
console.log(`answered 200: ${ok} of ${total}`);
console.log(`by row kind: ${JSON.stringify(kinds)}`);
for (const b of bad) console.log(`non-200: ${b}`);
console.log(`control (unknown event 999999999) -> ${ctl.status} (must be 404)`);
const pass = total > 0 && ok === total && ctl.status === 404;
console.log(`RESULT: ${pass ? 'PASS' : 'FAIL'}`);
process.exit(pass ? 0 : 1);
