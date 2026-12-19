#!/usr/bin/env node
// Step 1 of the owner's "Should the task 4 read go first" (2026-12-19): every stored game_live and game_recap brief, read through
// the public GET /archive/query route (read-only, bound parameters, limit 50), run through the SHIPPED finishReading and
// finalityAgreement of src/journalism-quality.js, counted per brief type and sport class.
//
//   NODE_USE_ENV_PROXY=1 node outbox/finish-table-stock-scan-2026-12-19.mjs [--quality <path to a copy of journalism-quality.js>]
//
// COVERAGE (Rule 91) is printed with the result: rows read against the route's own total at the first and last page, distinct ids.
// CONTROL: the 8 stored rows read by hand on 2026-12-19 (ledger L-009 to L-012, L-014 to L-016, L-019) must each be found, with the
// reading recorded for it; a table that stopped matching, or a read that stopped paging, exits 1. Exit 0 means the control held.
// A table row that fires on a row NOT in the ledger is printed on the RESULT line and does not change the exit code: the stock grows, and a new
// row is information to be read by hand, not a failure. (Broken on purpose 2026-12-19: a soccer pattern that never matches exits 1 with 4 known rows
// missing; a hockey pattern with its clock requirement removed exits 0 and prints 65 rows outside the ledger.)
// WHAT THIS IS NOT: the stock is the CURRENT stored brief per game id (the briefs table upserts), so a text that was overwritten is not
// in it (ledger L-003 and L-013 are such texts). It is a lower bound on what the table has ever matched, not a count of drafts.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const qi = process.argv.indexOf('--quality');
const QUALITY = qi > 0 ? path.resolve(process.argv[qi + 1]) : path.resolve(new URL('../src/journalism-quality.js', import.meta.url).pathname);
const { finishReading, finalityAgreement, detectSportClass, FINISH_TABLE } = await import(pathToFileURL(QUALITY).href);
const BASE = 'https://field-relay-nba.jeffunglesbee.workers.dev/archive/query';
const get = async (type, offset) => {
  for (let k = 0; k < 4; k++) {
    try { const r = await fetch(`${BASE}?brief_type=${type}&limit=50&offset=${offset}`); if (r.status === 200) return await r.json(); } catch {}
    await new Promise((res) => setTimeout(res, 1500 * (k + 1)));
  }
  throw new Error(`read failed: ${type} offset ${offset}`);
};
// What the 8 rows were read as by hand: id -> [live reading today -> with the table] (L-015 and L-019 are the two that must NOT move).
const KNOWN = {
  'game_live_nhl_401892946': ['calls-a-live-game-final', 'no-clear-reading'],
  'game_live_nhl_401892929': ['calls-a-live-game-final', 'no-clear-reading'],
  'game_live_uefa europa league_401915500': ['calls-a-live-game-final', 'no-clear-reading'],
  'game_live_mls_401933724': ['contradicts-itself', 'agrees'],
  'game_live_fa cup_401931116': ['contradicts-itself', 'agrees'],
  'game_live_nhl_401879414': ['agrees', 'agrees'],
  'game_recap_cfb_401862844': ['calls-a-live-game-final', 'calls-a-live-game-final'],
  'game_recap_FIFA World Cup_760500': ['calls-a-live-game-final', 'no-clear-reading'],
};
const T = {}, trans = {}, hits = [], cov = [];
for (const type of ['game_live', 'game_recap']) {
  const first = await get(type, 0);
  const rows = [...first.results]; let last = first, offset = 50;
  while (last.hasMore) { last = await get(type, offset); rows.push(...last.results); offset += 50; }
  cov.push({ type, first_total: first.total, last_total: last.total, read: rows.length, distinct: new Set(rows.map((r) => r.id)).size });
  for (const r of rows) {
    const text = String(r.brief_text || ''), cls = detectSportClass(r.sport) || 'unclassified', k = `${type} | ${cls}`;
    const c = (T[k] ??= { rows: 0, fires: 0, live: 0, fin: 0 }); c.rows++;
    const fr = finishReading(text, r.sport);
    const la = finalityAgreement(text, false).verdict, lb = finalityAgreement(text, false, r.sport).verdict;
    const fa = finalityAgreement(text, true).verdict, fb = finalityAgreement(text, true, r.sport).verdict;
    if (fr.applied.length) { c.fires++; hits.push({ id: r.id, date: r.date, sport: r.sport, applied: fr.applied, live: [la, lb], finished: [fa, fb], phrases: (FINISH_TABLE[detectSportClass(r.sport)] || []).flatMap((row) => { row.re.lastIndex = 0; return [...text.matchAll(row.re)].map((m) => m[0]); }) }); }
    if (la !== lb) { c.live++; const t = `${k} | live ${la} -> ${lb}`; trans[t] = (trans[t] || 0) + 1; }
    if (fa !== fb) { c.fin++; const t = `${k} | finished ${fa} -> ${fb}`; trans[t] = (trans[t] || 0) + 1; }
  }
}
console.log(`stock read ${new Date().toISOString()}; quality source ${path.relative(process.cwd(), QUALITY)}`);
let ok = true;
for (const c of cov) {
  const whole = c.read === c.first_total && c.first_total === c.last_total && c.distinct === c.read;
  ok = ok && whole;
  console.log(`coverage ${c.type}: ${c.read} rows read of route total ${c.first_total} (at the last page ${c.last_total}), ${c.distinct} distinct ids -> ${whole ? 'whole' : 'NOT WHOLE'}`);
}
console.log('\ntype | class | rows | a table row fires | LIVE reading moves | FINISHED reading moves');
for (const k of Object.keys(T).sort()) console.log(`${k} | ${T[k].rows} | ${T[k].fires} | ${T[k].live} | ${T[k].fin}`);
const tot = Object.values(T).reduce((a, c) => ({ rows: a.rows + c.rows, fires: a.fires + c.fires, live: a.live + c.live, fin: a.fin + c.fin }), { rows: 0, fires: 0, live: 0, fin: 0 });
console.log(`TOTAL | ${tot.rows} | ${tot.fires} | ${tot.live} | ${tot.fin}`);
console.log('\ntransitions:'); for (const k of Object.keys(trans).sort()) console.log(`  ${k}: ${trans[k]}`);
console.log(`\nrows where a table row fires: ${hits.length} of ${tot.rows}`);
for (const h of hits) console.log(`  ${h.id} | ${h.date} | ${h.sport} | ${h.applied.join(',')} | live ${h.live.join(' -> ')} | finished ${h.finished.join(' -> ')} | ${JSON.stringify(h.phrases)}`);
const byId = Object.fromEntries(hits.map((h) => [h.id, h]));
const unseen = hits.filter((h) => !(h.id in KNOWN)).map((h) => h.id);
const missing = Object.keys(KNOWN).filter((id) => !byId[id]);
const wrong = Object.entries(KNOWN).filter(([id, [a, b]]) => byId[id] && (byId[id].live[0] !== a || byId[id].live[1] !== b)).map(([id]) => id);
console.log(`\ncontrol: ${Object.keys(KNOWN).length} known rows; missing ${missing.length}${missing.length ? ' ' + JSON.stringify(missing) : ''}; read differently from the hand reading ${wrong.length}${wrong.length ? ' ' + JSON.stringify(wrong) : ''}; fires on a row NOT in the ledger: ${unseen.length}${unseen.length ? ' ' + JSON.stringify(unseen) : ''}`);
ok = ok && !missing.length && !wrong.length;
console.log(ok ? (unseen.length ? 'RESULT: control held; NEW rows fire, read them before relying on the table' : 'RESULT: control held; every row the table fires on is one already read by hand') : 'RESULT: FAIL (see coverage and control above)');
process.exit(ok ? 0 : 1);
