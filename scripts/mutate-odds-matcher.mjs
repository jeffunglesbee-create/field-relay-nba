#!/usr/bin/env node
// Rule 90 for src/odds-name-match.js. Each mutation is a plausible way the
// matcher could be wrong; every one must turn check-odds-matcher.mjs red.
//
// Anchor discipline as in mutate-backfill-registry.mjs: exactly-one-match
// asserted, the replacement confirmed on disk, `git checkout --` to restore.
// A NOT CAUGHT with nothing mutated is worse than no test.

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';

const MODULE  = 'src/odds-name-match.js';
const CHECK   = 'scripts/check-odds-matcher.mjs';
const WIRING  = 'scripts/check-odds-matcher-wiring.mjs';
const CRON    = '.github/scripts/odds-backfill.js';
const FILL    = 'scripts/targeted-odds-fill.mjs';
const WATCHER = 'scripts/watch-odds-pairing-rate.mjs';
const WATCH_CHECK = [WATCHER, '--self-test'];
// ciSpendInInterval moved to scripts/lib on 2026-09-19 so the daily-vs-vendor
// watch subtracts the SAME number the same way. M39 and M40 aim at it, and both
// reported "anchor matched 0 times — NOTHING MUTATED" the moment it moved,
// which is the corollary doing its job. They are re-pointed rather than
// deleted: the pairing watch's self-test still exercises the function through
// its re-export, so breaking it there still turns that check red.
const CI_SPEND = 'scripts/lib/ci-spend.mjs';
// asUtc lives in its own module so the TZ case can spawn a child that imports
// the REAL function. M38 was NOT CAUGHT while the child carried an inline copy.
const UTCLIB  = 'scripts/lib/utc.mjs';
// One unit in odds_history (docs/CC-CMD-2026-10-19-odds-history-american-converted-twice.md).
const UNITS   = 'scripts/check-odds-history-units.mjs';
const REPAIR  = 'scripts/repair-odds-american-units.mjs';
// Fetches the vendor in American odds and writes nothing; U7 makes it a writer.
const DIAG    = 'scripts/diagnose-cfb-name-join.mjs';
// Requests decimal odds through a query constant and writes nothing; U7 adds an American request to it.
const PROBE   = 'scripts/probe-odds-live-endpoint.mjs';
const sh = (c, a) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// `git checkout --` restores from the INDEX, so the index is what must hold a
// good copy — a staged-but-uncommitted file is fine, an unstaged edit is not.
for (const f of [MODULE, CRON, FILL, WATCHER, UTCLIB, REPAIR, DIAG, PROBE]) {
  if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) {
    console.error(`FAIL — ${f} has unstaged changes; restore would lose them. Stage or revert first.`);
    process.exit(1);
  }
  if (!sh('git', ['ls-files', '--', f]).trim()) {
    console.error(`FAIL — ${f} is untracked; there is nothing to restore it from. \`git add\` it first.`);
    process.exit(1);
  }
}

// Both checks must be green on clean source, or every "CAUGHT" below is noise.
for (const c of [[CHECK], [WIRING], WATCH_CHECK, [UNITS]]) {
  if (spawnSync('node', c, { stdio: 'ignore' }).status !== 0) {
    console.error(`FAIL — ${c.join(' ')} is already red on clean source. Fix that first.`);
    process.exit(1);
  }
}
console.log(`baseline: ${CHECK}, ${WIRING} and ${UNITS} pass on clean source\n`);

const MUTATIONS = [
  { file: MODULE, check: CHECK, name: 'M1  per-token prefix becomes whole-string prefix (the pre-2026-09-16 shape)',
    anchor: '    if (a.every((t, i) => v[off + i].startsWith(t))) return true;',
    replace: '    if (v.join("").startsWith(a.join(""))) return true;',
    catches: 'N Colorado / C Connecticut / Illinois St stop matching' },

  { file: MODULE, check: CHECK, name: 'M2  the prefix direction is flipped',
    anchor: '    if (a.every((t, i) => v[off + i].startsWith(t))) return true;',
    replace: '    if (a.every((t, i) => t.startsWith(v[off + i]))) return true;',
    catches: 'the mascot token would have to prefix the archive token' },

  { file: MODULE, check: CHECK, name: 'M3  every archive token becomes some archive token',
    anchor: '    if (a.every((t, i) => v[off + i].startsWith(t))) return true;',
    replace: '    if (a.some((t, i) => v[off + i].startsWith(t))) return true;',
    catches: 'one matching token is enough — mass ambiguity' },

  { file: MODULE, check: CHECK, name: 'M4  apostrophes are split on instead of removed',
    anchor: "    .replace(/[\\u2019'.]/g, '')\n",
    replace: '',
    catches: "Hawai'i tokenises to [hawai, i] and never reaches Hawaii Rainbow Warriors" },

  { file: MODULE, check: CHECK, name: 'M5  the ambiguity guard picks the first candidate',
    anchor: "  if (straight.length > 1)   return { event: null, swapped: false, ambiguous: true, candidates: straight };",
    replace: "  if (straight.length > 1)   return { event: straight[0], swapped: false, ambiguous: false, candidates: straight };",
    catches: 'Ohio resolves to Ohio Bobcats by payload order, silently' },

  { file: MODULE, check: CHECK, name: 'M6  the orientation-swap branch is dropped',
    anchor: "  const swapped = list.filter(e =>\n    nameMatches(game.away, e.home_team) && nameMatches(game.home, e.away_team));",
    replace: '  const swapped = [];',
    catches: 'a reversed vendor pairing returns no event' },

  { file: MODULE, check: CHECK, name: 'M7  the empty-name refusal is dropped',
    anchor: '  if (!a.length) return false;',
    replace: '  if (false) return false;',
    catches: 'every() on [] is vacuously true, so an empty archive name matches everything' },

  { file: MODULE, check: CHECK, name: 'M8  normalisation stops lowercasing',
    anchor: "    .toLowerCase()\n    .replace(/[\\u2019'.]/g, '')",
    replace: "    .replace(/[\\u2019'.]/g, '')",
    catches: 'the [^a-z0-9 ] class then eats every capital letter' },

  // ── the price reader ──────────────────────────────────────────────────────
  { file: MODULE, check: CHECK, name: 'M9  prices are keyed off the outcome ORDER instead of the team name',
    anchor: '    const o = list.find(x => key(x.name) === k);',
    replace: '    const o = list[0];',
    catches: 'home and away both take the first outcome — a 50/50 silent swap' },

  { file: MODULE, check: CHECK, name: 'M10 the home/away prices are transposed',
    anchor: "    home: priceOf(event?.home_team),\n    away: priceOf(event?.away_team),",
    replace: "    home: priceOf(event?.away_team),\n    away: priceOf(event?.home_team),",
    catches: 'every stored favourite becomes the underdog' },

  { file: MODULE, check: CHECK, name: 'M11 a missing outcome yields 0 rather than null',
    anchor: '    return o && o.price != null ? Number(o.price) : null;',
    replace: '    return o && o.price != null ? Number(o.price) : 0;',
    catches: 'absence collapses into an even-money price (Rule 99)' },

  // ── the call sites ────────────────────────────────────────────────────────
  { file: CRON, check: WIRING, name: 'M12 the cron gets its private normTeam back',
    anchor: 'import { matchSlate, h2hPrices, pricesByTeam }',
    replace: 'function normTeam(s) { return String(s || "").toLowerCase(); }\nimport { matchSlate, h2hPrices, pricesByTeam }',
    catches: 'a private normalizer beside the shared one' },

  { file: CRON, check: WIRING, name: 'M13 the cron reverts to a local events.find matcher',
    anchor: '    const slate = matchSlate(sportGames, events, isoDate);',
    replace: '    const slate = { byGameId: new Map(), stage1: 0, stage2: 0, unmatched: 0, ambiguous: 0, poolSize: 0, droppedOutOfWindow: 0 };',
    catches: 'the cron pairs nothing at all' },

  // ── the slate window and elimination ──────────────────────────────────────
  { file: MODULE, check: CHECK, name: 'M15 the date window is removed — every future fixture is a candidate again',
    anchor: '  return list.filter(e => ok.has(String(e?.commence_time || \'\').slice(0, 10)));',
    replace: '  return list;',
    catches: 'GA Southern sees a second Clemson game a week later and goes ambiguous' },

  { file: MODULE, check: CHECK, name: 'M16 the window forgets the next day — an evening slate loses its late games',
    anchor: '  const ok = new Set([isoDate, d2]);',
    replace: '  const ok = new Set([isoDate]);',
    catches: 'the 10 events kicking off after midnight UTC leave the pool' },

  { file: MODULE, check: CHECK, name: 'M17 stage 2 takes the first candidate instead of requiring exactly one',
    anchor: '    if (c.length !== 1) continue;            // 0 or many: not forced, never guessed',
    replace: '    if (!c.length) continue;',
    catches: 'a row with several candidates resolves by payload order' },

  { file: MODULE, check: CHECK, name: 'M18 stage 2 ignores what stage 1 already spent',
    anchor: '  const free = pool.filter(e => !claimed.has(e.id));',
    replace: '  const free = pool.slice();',
    catches: 'elimination is not elimination — a claimed event is offered twice' },

  { file: MODULE, check: CHECK, name: 'M19 the two-rows-one-event collision is resolved by order',
    anchor: "    if ((wantedBy.get(event.id) || []).length !== 1) { ambiguous++; continue; }",
    replace: '    if (false) { ambiguous++; continue; }',
    catches: 'both rows take the same event and the result depends on iteration order' },

  { file: MODULE, check: CHECK, name: 'M20 stage 2 matches on the abbreviated side too',
    anchor: "      ...free.filter(e => nameMatches(g.home, e.home_team)),\n      ...free.filter(e => nameMatches(g.away, e.away_team)),",
    replace: "      ...free.filter(e => nameMatches(g.home, e.home_team) || nameMatches(g.away, e.away_team)\n                       || nameMatches(g.home, e.away_team) || nameMatches(g.away, e.home_team)),",
    catches: 'a looser candidate set produces collisions the guard then refuses' },

  // ── the pairing-rate watcher ──────────────────────────────────────────────
  { file: WATCHER, check: WATCH_CHECK, name: 'M21 the watcher stops caring that credits were spent',
    anchor: '  return (rows || []).filter(r => Number(r.credits_used) > 0 && Number(r.games_processed) === 0);',
    replace: '  return (rows || []).filter(r => Number(r.games_processed) === 0);',
    catches: 'a date that spent nothing is reported as a burned date' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M22 the watcher compares without coercing',
    anchor: '  return (rows || []).filter(r => Number(r.credits_used) > 0 && Number(r.games_processed) === 0);',
    replace: "  return (rows || []).filter(r => r.credits_used > 0 && r.games_processed === 0);",
    catches: "D1 returns '0' as a string and === 0 never fires — the watcher passes forever" },

  { file: WATCHER, check: WATCH_CHECK, name: 'M23 the watcher treats zero pairings as merely low',
    anchor: '  return (rows || []).filter(r => Number(r.credits_used) > 0 && Number(r.games_processed) === 0);',
    replace: '  return (rows || []).filter(r => Number(r.credits_used) > 0 && Number(r.games_processed) < 0);',
    catches: 'nothing can ever be flagged — a check that cannot fail' },

  // ── M24-M27 REPLACED 2026-09-16. They tested daySpendVerdict, which asked
  // one question badly: the PROVIDER's cumulative delta against OUR ledger's
  // ceiling, prorated. M24 in particular defended the proration, and proration
  // of a daily cap was itself the defect — it failed a real day that sat at 42%
  // of its ceiling. The mutations move with the predicates they aim at.
  { file: WATCHER, check: WATCH_CHECK, name: 'M24 integrity compares the provider against a ceiling again',
    anchor: '  const escaped = providerDelta - ledgerDelta;',
    replace: '  const escaped = providerDelta - Math.round(3800 * elapsedH / 24);',
    catches: 'the two-population comparison returns — a busy evening reads as a breach' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M25 a missing reading collapses to zero',
    anchor: "const _num = (v) => (v === null || v === undefined || String(v).trim() === ''\n  ? null : (Number.isFinite(Number(v)) ? Number(v) : null));",
    replace: 'const _num = (v) => Number(v);',
    catches: 'Number(null) is 0, so an absent reading reads as a counter reset' },

  // Re-anchored 2026-09-17 when the branch gained RESET_FLOOR. The harness
  // refused to report a result rather than pass on an anchor that matched
  // nothing — which is the corollary working, not a nuisance.
  { file: WATCHER, check: WATCH_CHECK, name: 'M26 a monthly reset is reported as escaped spend',
    anchor: "  if (providerDelta < -RESET_FLOOR || ledgerDelta < -RESET_FLOOR) {",
    replace: '  if (false) {',
    catches: 'the month rolling over fires a false alarm every month' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M27 the first reading passes as a measured zero',
    anchor: "  if (!prev) return { state: 'no_baseline', over: false };",
    replace: "  if (!prev) return { state: 'ledger_captured_all', over: false };",
    catches: 'a series of one reports a divergence it never measured' },

  // ── CI spend subtracted from the escape, 2026-09-17 ─────────────────────
  // ── the degrade-open witness, 2026-09-18 ────────────────────────────────
  { file: WATCHER, check: WATCH_CHECK, name: 'M43 an unreadable degrade counter reads as none',
    anchor: "  if (now === null) return { state: 'unreadable', credits: null };",
    replace: "  if (now === null) return { state: 'none', credits: 0 };",
    catches: 'the watch prints "no guard degraded" on no evidence and eliminates a candidate it never tested' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M44 the cumulative counter is read as a level',
    // Re-anchored 2026-10-13: degradeVerdict now branches on the readings' dates
    // (docs/CC-CMD-2026-10-12-pairing-degrade-cross-day.md) and this is the
    // same-day branch's subtraction.
    anchor: '    delta = now - was;',
    replace: '    delta = now;',
    catches: 'a day-long total is attributed to one interval, so any escape looks explained' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M45 a same-day decrease is clamped instead of flagged',
    anchor: "  if (delta < 0) return { state: 'unreadable', credits: null };",
    replace: '  if (delta < 0) return { state: \'none\', credits: 0 };',
    catches: 'a counter that went backwards within one day claims no degradation, which is the reading that cannot know' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M46 a missing baseline is treated as zero',
    anchor: "  if (was === null) return { state: 'unreadable', credits: null };",
    replace: '  if (was === null) return { state: \'none\', credits: 0 };',
    catches: 'readings that predate the field report their whole daily total as this interval\'s' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M41 any negative delta is called a month reset',
    anchor: '  if (providerDelta < -RESET_FLOOR || ledgerDelta < -RESET_FLOOR) {',
    replace: '  if (providerDelta < 0 || ledgerDelta < 0) {',
    catches: 'the shape that shipped for 13 minutes — a 2-credit reconcile refund announced as a monthly roll-over' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M42 the reset floor is raised until a real roll is missed',
    anchor: 'export const RESET_FLOOR = 1000;',
    replace: 'export const RESET_FLOOR = 10000000;',
    catches: 'a genuine month roll is reported as a colossal escape every month' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M36 the escape is judged before subtracting CI',
    anchor: '  const unexplained = escaped - Math.max(0, Number(outsideLedger) || 0);',
    replace: '  const unexplained = escaped;',
    catches: 'the backfill doing its job is charged to "a guard stopped guarding" — two populations again' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M37 a negative outsideLedger can manufacture leakage',
    anchor: 'escaped - Math.max(0, Number(outsideLedger) || 0)',
    replace: 'escaped - (Number(outsideLedger) || 0)',
    catches: 'a bad input inflates the residual instead of being clamped' },

  { file: UTCLIB, check: WATCH_CHECK, name: 'M38 a SQLite timestamp is parsed as local time',
    anchor: "  return Date.parse(/[TZ]/.test(s) ? s : s.replace(' ', 'T') + 'Z');",
    replace: '  return Date.parse(s);',
    catches: 'no zone marker, so the window shifts by hours and runs move in or out of it' },

  { file: CI_SPEND, check: WATCH_CHECK, name: 'M39 an undated progress row is subtracted anyway',
    anchor: '    if (!Number.isFinite(at)) { undated++; continue; }',
    replace: '    if (!Number.isFinite(at)) { credits += Number(r.credits_used) || 0; continue; }',
    catches: 'a row that cannot be placed inflates the subtraction and shrinks the residual on no evidence' },

  { file: CI_SPEND, check: WATCH_CHECK, name: 'M40 the interval bound is dropped',
    anchor: '    if (at < from || at > to) continue;',
    replace: '    if (false) continue;',
    catches: 'every backfill run ever is subtracted from one interval, and the residual goes negative' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M33 the ceiling check starts prorating',
    anchor: '    state: used > ceiling ? \'over_ceiling\' : \'within_ceiling\',',
    replace: '    state: used > ceiling * 0.3 ? \'over_ceiling\' : \'within_ceiling\',',
    catches: 'the watch models a cap the guard does not enforce — the 2026-09-16 false alarm' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M34 a null daily counter reads as a clean day',
    anchor: "  if (used === null || ceiling === null || ceiling <= 0) return { state: 'unreadable', over: false };",
    replace: '  if (false) return {};',
    catches: 'Number(null) is 0 and 0 is under every ceiling' },

  { file: WATCHER, check: WATCH_CHECK, name: 'M35 the escape tolerance grows until nothing can fail',
    anchor: 'export const ESCAPE_FLOOR = 50;',
    replace: 'export const ESCAPE_FLOOR = 1000000;',
    catches: 'the way this watch ends quietly — raising the bar instead of reading it' },

  { file: WATCHER, check: WIRING, name: 'M28 a failing pairing verdict exits before recording the spend',
    anchor: "  console.log(`2026-09-16. Investigate the matcher before the budget (Rule 77).`);",
    replace: "  console.log(`2026-09-16. Investigate the matcher before the budget (Rule 77).`);\n  process.exit(1);",
    catches: 'the day you most want the cost of is the day it is not recorded' },

  { file: WATCHER, check: WIRING, name: 'M29 an unknown pairing baseline is coerced to zero',
    anchor: '  const basePaired = prev.games_paired_in_window;',
    replace: '  const basePaired = prev.games_paired_in_window ?? 0;',
    catches: 'a reading that predates the counter reports a difference it cannot know' },
  { file: WATCHER, check: WIRING, name: 'M32 a partial window total is published as a total',
    anchor: '  games_paired_in_window: gamesTotal.skipped ? null : gamesTotal.sum,',
    replace: '  games_paired_in_window: gamesTotal.sum,',
    catches: 'the sum of the readable rows is stored under the name of the whole window' },

  { file: MODULE, check: CHECK, name: 'M30 the window goes back to anchoring at index 0',
    anchor: '  for (let off = 0; off + a.length <= v.length; off++) {\n    if (a.every((t, i) => v[off + i].startsWith(t))) return true;\n  }\n  return false;',
    replace: '  return a.every((t, i) => v[i].startsWith(t));',
    catches: 'the shape that paired 0 of 26 in production on 2026-09-15' },

  { file: MODULE, check: CHECK, name: 'M31 the window stops being contiguous',
    anchor: '    if (a.every((t, i) => v[off + i].startsWith(t))) return true;',
    replace: '    if (a.every((t) => v.some(x => x.startsWith(t)))) return true;',
    catches: 'tokens match anywhere in any order — Red Jays finds Red Sox and Blue Jays' },

  // ── stage 2's unread side, 2026-10-19 (docs/CC-CMD-2026-10-19-cfb-stage2-wrong-pair.md task 1)
  { file: MODULE, check: CHECK, name: 'M47 stage 2 stops checking the unread side',
    anchor: '        && !(homeHit ? couldAbbreviate(g.away, event.away_team) : couldAbbreviate(g.home, event.home_team))) {',
    replace: '        && false) {',
    catches: 'Georgia @ Arkansas takes Jacksonville State\'s event again, and 10 MLB/NHL rows their next-day games' },

  { file: MODULE, check: CHECK, name: 'M48 the first letter is compared with ANY vendor word',
    anchor: '  if (a[0][0] === v[0][0]) return true;',
    replace: '  if (v.some(t => t[0] === a[0][0])) return true;',
    catches: '"Yankees" passes as New York Mets on "York": 10-15% of wrong names pass instead of 5%' },

  { file: MODULE, check: CHECK, name: 'M49 the containment reading is dropped',
    anchor: '  return v[0].length >= 4 && a.some(t => t.includes(v[0]));',
    replace: '  return false;',
    catches: 'UAlbany stops pairing with Albany' },

  { file: MODULE, check: CHECK, name: 'M50 containment accepts a vendor word of any length',
    anchor: '  return v[0].length >= 4 && a.some(t => t.includes(v[0]));',
    replace: '  return a.some(t => t.includes(v[0]));',
    catches: 'a 3-letter vendor word is contained in almost anything' },

  { file: MODULE, check: CHECK, name: 'M51 a refused proposal gives up its claim before the collision test',
    anchor: '    if (c.length !== 1) continue;            // 0 or many: not forced, never guessed',
    replace: '    if (c.length !== 1) continue;            // 0 or many: not forced, never guessed\n'
      + '    { const e = c[0], h = nameMatches(g.home, e.home_team), w = nameMatches(g.away, e.away_team);\n'
      + '      if (!(h && w) && !(h ? couldAbbreviate(g.away, e.away_team) : couldAbbreviate(g.home, e.home_team))) continue; }',
    catches: 'the row a refused row collided with now takes the event: refusing ADDS a pair' },

  { file: MODULE, check: CHECK, name: 'M52 a refusal is not counted',
    anchor: '      contradicted++;\n      continue;',
    replace: '      continue;',
    catches: 'the backfill line reports 0 refused while refusing' },

  // ── the sync's orientation (task 2)
  { file: MODULE, check: CHECK, name: 'M53 pricesByTeam keeps the vendor position',
    anchor: "  const [home, away] = orientation === 'swapped'\n    ? [row.away_ml, row.home_ml]\n    : [row.home_ml, row.away_ml];",
    replace: '  const [home, away] = [row.home_ml, row.away_ml];',
    catches: 'Virginia gets West Virginia\'s 9.7 again (e401856802)' },

  { file: MODULE, check: CHECK, name: 'M54 pricesByTeam guesses when the direction is unreadable',
    anchor: '  if (!orientation) return null;',
    replace: "  if (!orientation) return { home: row.home_ml ?? null, away: row.away_ml ?? null, orientation: 'straight' };",
    catches: 'two unrelated teams are written a price by position' },

  { file: MODULE, check: CHECK, name: 'M55 pairOrientation trusts one side',
    anchor: "  if (straightBoth !== swappedBoth) return straightBoth ? 'straight' : 'swapped';",
    replace: "  if (hh || aa) return 'straight';",
    catches: '"Virginia" reads West Virginia Mountaineers as itself and the swap is missed' },

  { file: CRON, check: WIRING, name: 'M56 the sync goes back to converting by position',
    anchor: '        home: decimalToAmerican(byTeam.home),\n        away: decimalToAmerican(byTeam.away),',
    replace: '        home: decimalToAmerican(row.home_ml),\n        away: decimalToAmerican(row.away_ml),',
    catches: 'the archive home team takes the vendor home team\'s price whichever team that is' },

  { file: CRON, check: WIRING, name: 'M57 the sync stops calling pricesByTeam',
    anchor: '    const byTeam = pricesByTeam(',
    replace: '    const byTeam = ((g, r) => ({ home: r.home_ml, away: r.away_ml }))(',
    catches: 'a private positional copy of the price read sits where the shared one was' },

  // ── the kickoff refusal and the claim check, 2026-10-19 (docs/CC-CMD-2026-10-19-odds-stage1-wrong-game.md)
  { file: MODULE, check: CHECK, name: 'M58 stage 1 stops refusing a pair a day away',
    anchor: '    if (beyond(kickoffGapMinutes(g, r.event), KICKOFF_REFUSE_MINUTES)) { lateKickoff++; continue; }',
    replace: '',
    catches: 'the 12 next-day games take the series\' next game again' },

  { file: MODULE, check: CHECK, name: 'M59 stage 2 stops refusing a pair a day away',
    anchor: '    if (beyond(gap2, KICKOFF_REFUSE_MINUTES)) { lateKickoff++; continue; }',
    replace: '',
    catches: 'an elimination a day off is accepted' },

  { file: MODULE, check: CHECK, name: 'M60 a refused game frees its event',
    anchor: '    claimed.add(r.event.id);\n    claimants.set(r.event.id, (claimants.get(r.event.id) ?? 0) + 1);\n    if (beyond(kickoffGapMinutes(g, r.event), KICKOFF_REFUSE_MINUTES)) { lateKickoff++; continue; }',
    replace: '    claimants.set(r.event.id, (claimants.get(r.event.id) ?? 0) + 1);\n    if (beyond(kickoffGapMinutes(g, r.event), KICKOFF_REFUSE_MINUTES)) { lateKickoff++; continue; }\n    claimed.add(r.event.id);',
    catches: 'another row takes the refused event by elimination: a refusal creates a pair' },

  { file: MODULE, check: CHECK, name: 'M61 a refused game is sent to elimination',
    anchor: '    if (beyond(kickoffGapMinutes(g, r.event), KICKOFF_REFUSE_MINUTES)) { lateKickoff++; continue; }',
    replace: '    if (beyond(kickoffGapMinutes(g, r.event), KICKOFF_REFUSE_MINUTES)) { lateKickoff++; residual.push(g); continue; }',
    catches: 'the refused game finds another event at stage 2' },

  { file: MODULE, check: CHECK, name: 'M62 the claim check is dropped',
    anchor: '    if (claimants.get(r.event.id) > 1 && beyond(gap, CONTESTED_KICKOFF_MINUTES)) {',
    replace: '    if (false) {',
    catches: 'both doubleheader games keep one event, one of them priced from the other' },

  { file: MODULE, check: CHECK, name: 'M63 the claim check refuses every claimant (the literal option)',
    anchor: '    if (claimants.get(r.event.id) > 1 && beyond(gap, CONTESTED_KICKOFF_MINUTES)) {',
    replace: '    if (claimants.get(r.event.id) > 1) {',
    catches: 'the near doubleheader game and all 42 MLS duplicate pairs go unpriced' },

  { file: MODULE, check: CHECK, name: 'M64 a missing kickoff is judged as too far',
    anchor: 'const beyond = (gap, limit) => gap !== null && Math.abs(gap) > limit;',
    replace: 'const beyond = (gap, limit) => gap === null || Math.abs(gap) > limit;',
    catches: 'the MLS copies without a kickoff, and every game the archive has no time for, are refused' },

  { file: MODULE, check: CHECK, name: 'M65 the contested limit is the general one',
    anchor: 'export const CONTESTED_KICKOFF_MINUTES = 90;',
    replace: 'export const CONTESTED_KICKOFF_MINUTES = 720;',
    catches: 'the far doubleheader twin (206-301 min) keeps the event' },

  { file: FILL, check: WIRING, name: 'M66 the fill stops selecting start_time',
    anchor: 'date, home, away, start_time\n     FROM regular_season_games',
    replace: 'date, home, away\n     FROM regular_season_games',
    catches: 'the kickoff refusal is silently off for every targeted fill' },

  // ── found by the 2026-10-20 adversarial review
  { file: MODULE, check: CHECK, name: 'M67 stage 2 refuses a far row before the collision test',
    anchor: '    if (c.length !== 1) continue;            // 0 or many: not forced, never guessed',
    replace: '    if (c.length !== 1) continue;            // 0 or many: not forced, never guessed\n'
      + '    if (beyond(kickoffGapMinutes(g, c[0]), KICKOFF_REFUSE_MINUTES)) { lateKickoff++; continue; }',
    catches: 'the far row gives up its claim and its rival takes the event: a refusal creates a pair' },

  { file: MODULE, check: CHECK, name: 'M68 the claim check counts claimants across the slate',
    anchor: '    if (claimants.get(r.event.id) > 1 && beyond(gap, CONTESTED_KICKOFF_MINUTES)) {',
    replace: '    if (named.size > 1 && beyond(gap, CONTESTED_KICKOFF_MINUTES)) {',
    catches: 'a lone rain-delayed game is refused because a doubleheader sits elsewhere on the slate' },

  { file: MODULE, check: CHECK, name: 'M69 the gap loses its absolute value',
    anchor: 'const beyond = (gap, limit) => gap !== null && Math.abs(gap) > limit;',
    replace: 'const beyond = (gap, limit) => gap !== null && gap > limit;',
    catches: 'an event a day early, and a twin after the event, are accepted' },

  { file: MODULE, check: CHECK, name: 'M70 a claim-refused twin is sent to elimination',
    anchor: '      sharedRefused++;\n      continue;',
    replace: '      sharedRefused++;\n      residual.push(byId.get(gameId));\n      continue;',
    catches: 'the far twin finds another event at stage 2' },

  { file: MODULE, check: CHECK, name: 'M71 the limits stop being inclusive',
    anchor: 'const beyond = (gap, limit) => gap !== null && Math.abs(gap) > limit;',
    replace: 'const beyond = (gap, limit) => gap !== null && Math.abs(gap) >= limit;',
    catches: 'a pair exactly 720 (or a claimant exactly 90) min off is refused' },

  { file: MODULE, check: CHECK, name: 'M72 a claim refused for its kickoff stops counting',
    anchor: '    claimants.set(r.event.id, (claimants.get(r.event.id) ?? 0) + 1);\n    if (beyond(kickoffGapMinutes(g, r.event), KICKOFF_REFUSE_MINUTES)) { lateKickoff++; continue; }',
    replace: '    if (beyond(kickoffGapMinutes(g, r.event), KICKOFF_REFUSE_MINUTES)) { lateKickoff++; continue; }\n    claimants.set(r.event.id, (claimants.get(r.event.id) ?? 0) + 1);',
    catches: 'a twin 206 off keeps the event once the other claimant was refused (the reviewed bug)' },

  { file: MODULE, check: CHECK, name: 'M73 only claimants with a kickoff are counted',
    anchor: '    claimants.set(r.event.id, (claimants.get(r.event.id) ?? 0) + 1);',
    replace: '    if (g.start_time) claimants.set(r.event.id, (claimants.get(r.event.id) ?? 0) + 1);',
    catches: 'a doubleheader whose near copy has no kickoff keeps both games on one event' },

  { file: MODULE, check: CHECK, name: 'M74 a pair kept without a kickoff is not counted',
    anchor: '    if (gap === null) unjudgedKickoff++;\n    byGameId.set(gameId, { event: r.event, swapped: r.swapped, stage: 1 });',
    replace: '    byGameId.set(gameId, { event: r.event, swapped: r.swapped, stage: 1 });',
    catches: 'a slate with no kickoffs prints the same zeros as one fully checked (Rule 91)' },

  { file: FILL, check: WIRING, name: 'M75 a comment inside the fill SQL says "far from the"',
    anchor: '  `SELECT id, LOWER(sport) AS s, sport AS sport_raw, date, home, away, start_time\n',
    replace: '  `SELECT id, LOWER(sport) AS s, sport AS sport_raw, date, home, away,\n'
      + '          -- a pair whose kickoff is too far from the vendor\'s is refused\n          start_time\n',
    catches: 'the relay guard reads table "the" and the fill gets a 403 (the reviewed blocker)' },

  { file: FILL, check: WIRING, name: 'M76 start_time is selected only as an alias',
    anchor: 'date, home, away, start_time\n     FROM regular_season_games',
    replace: 'date, home, away, NULL AS start_time\n     FROM regular_season_games',
    catches: 'the word is there and the kickoff is not' },

  { file: FILL, check: UNITS, name: 'U1  the fill asks for American odds again (the defect)',
    anchor: '&regions=us&markets=h2h,totals&oddsFormat=decimal`',
    replace: '&regions=us&markets=h2h,totals&oddsFormat=american`',
    catches: 'the sync converts 275 to +27400 and -345 to null' },

  { file: CRON, check: UNITS, name: 'U2  the backfill asks for American odds',
    anchor: '&dateFormat=iso&oddsFormat=decimal`',
    replace: '&dateFormat=iso&oddsFormat=american`',
    catches: 'the other writer drifts the same way' },

  { file: FILL, check: UNITS, name: 'U3  the fill names no format and trusts the vendor default',
    anchor: '&regions=us&markets=h2h,totals&oddsFormat=decimal`',
    replace: '&regions=us&markets=h2h,totals`',
    catches: 'a default is not a contract' },

  { file: REPAIR, check: UNITS, name: 'U4  a negative American price is converted upside down',
    anchor: 'return a > 0 ? 1 + a / 100 : 1 + 100 / -a;',
    replace: 'return a > 0 ? 1 + a / 100 : 1 + -a / 100;',
    catches: '-345 would be stored as 4.45 and synced as +345' },

  { file: REPAIR, check: UNITS, name: 'U5  the converted price is rounded to two decimals',
    anchor: 'return a > 0 ? 1 + a / 100 : 1 + 100 / -a;',
    replace: 'return Math.round((a > 0 ? 1 + a / 100 : 1 + 100 / -a) * 100) / 100;',
    catches: '-100000 becomes 1.00, which the sync reads as no price' },

  { file: CRON, check: UNITS, name: 'U6  the sync reads an even-money decimal as a favourite',
    anchor: '  if (dec >= 2.0) return Math.round((dec - 1) * 100);',
    replace: '  if (dec > 2.0) return Math.round((dec - 1) * 100);',
    catches: "Derby's +100 (decimal 2.0) syncs as -100" },

  { file: PROBE, check: UNITS, name: 'U7  a script off the reviewed list starts requesting American odds',
    anchor: "const QUERY = 'regions=us,eu&markets=h2h&oddsFormat=decimal';",
    replace: "const QUERY = 'regions=us,eu&markets=h2h&oddsFormat=decimal';\n"
      + "const LEGACY = `https://vendor.invalid/v4/sports/x/odds?apiKey=${KEY}&oddsFormat=american`;",
    catches: 'the request need not share a file with the INSERT it feeds; every request is held, not only the writers' },

  { file: FILL, check: UNITS, name: 'U8  an American request hides behind a comment naming decimal',
    anchor: '/odds`\n    + `?apiKey=${ODDS_KEY}&regions=us&markets=h2h,totals&oddsFormat=decimal`',
    replace: '/odds`\n    // oddsFormat=decimal: odds_history holds one unit\n    + `?apiKey=${ODDS_KEY}&regions=us&markets=h2h,totals&oddsFormat=american`',
    catches: 'the review found the first oddsFormat in the statement won, comment or not' },

  { file: FILL, check: UNITS, name: 'U9  the same, behind a trailing comment',
    anchor: '/odds`\n    + `?apiKey=${ODDS_KEY}&regions=us&markets=h2h,totals&oddsFormat=decimal`',
    replace: '/odds`  // must stay oddsFormat=decimal\n    + `?apiKey=${ODDS_KEY}&regions=us&markets=h2h,totals&oddsFormat=american`',
    catches: 'a trailing comment is cut before the format is read' },

  { file: DIAG, check: UNITS, name: 'U10 a listed American reader starts writing odds_history',
    anchor: 'const payload = await res.json();\n',
    replace: 'const payload = await res.json();\n'
      + "await fetch('x', { body: `UPDATE odds_history SET home_ml = 1 WHERE id = 'x'` });\n",
    catches: 'the exemption covers reading American, never writing it' },

  { file: FILL, check: WIRING, name: 'M14 the fill stops importing the shared matcher',
    anchor: "import { matchSlate, h2hPrices } from '../src/odds-name-match.js';",
    replace: '// import removed',
    catches: 'the live-write path drifts off the shared module' },

  // ── explicit archive aliases (docs/CC-CMD-2026-12-05-matcher-leaves-48-games-unpriced.md, option C) ─────────────────
  // Each is a plausible way the two-entry table could be wrong. A4 and A9 need the discriminating controls of section J:
  // the pair "Borussia Monchengladbach" / "Gladbach" reads false WITHOUT any alias, so it cannot see a vendor-side one.
  { file: MODULE, check: CHECK, name: 'A1  the alias table is emptied',
    anchor: "  gladbach: Object.freeze(['monchengladbach']),   // vendor \"Borussia Monchengladbach\"\n"
      + "  cologne:  Object.freeze(['koln']),              // vendor \"1. FC Köln\"\n"
      + "  boro:     Object.freeze(['middlesbrough']),     // vendor \"Middlesbrough\"\n"
      + "  spurs:    Object.freeze(['tottenham']),         // vendor \"Tottenham Hotspur\"\n",
    replace: '',
    catches: 'no name reads, and the eighteen Bundesliga and four EFL Cup games go back to unpriced' },

  { file: MODULE, check: CHECK, name: 'A2  the Cologne entry is dropped',
    anchor: "  cologne:  Object.freeze(['koln']),              // vendor \"1. FC Köln\"\n",
    replace: '',
    catches: 'Gladbach still reads and Cologne does not: one name is not the other' },

  { file: MODULE, check: CHECK, name: 'A3  the Cologne entry names the English spelling',
    anchor: "Object.freeze(['koln'])",
    replace: "Object.freeze(['cologne'])",
    catches: 'the value is the VENDOR token "koln"; "cologne" is what the archive already says' },

  { file: MODULE, check: CHECK, name: 'A4  the alias is also read through on the vendor side',
    anchor: '  return alias !== null && tokenWindow(alias, v);',
    replace: '  const valias = aliasTokens(v);\n'
      + '  return (alias !== null && tokenWindow(alias, v)) || (valias !== null && tokenWindow(a, valias));',
    catches: 'an archive "Koln" would match a vendor "Cologne", and "Monchengladbach" a vendor "Gladbach"' },

  { file: MODULE, check: CHECK, name: 'A5  the alias replaces the plain reading instead of adding to it',
    anchor: '  if (tokenWindow(a, v)) return true;',
    replace: '  const first = aliasTokens(a);\n  if (first !== null) return tokenWindow(first, v);\n  if (tokenWindow(a, v)) return true;',
    catches: '"Cologne" would stop matching "FC Cologne" and "Gladbach" "Borussia Gladbach": readings the plain predicate accepts' },

  { file: MODULE, check: CHECK, name: 'A6  the table itself can be edited at run time',
    anchor: 'export const ARCHIVE_ALIASES = Object.freeze({',
    replace: 'export const ARCHIVE_ALIASES = ({',
    catches: 'a module that imports the table could add a name without citing a payload' },

  { file: MODULE, check: CHECK, name: 'A7  a value in the table can be edited at run time',
    anchor: "  gladbach: Object.freeze(['monchengladbach']),",
    replace: "  gladbach: ['monchengladbach'],",
    catches: 'aliasTokens hands back the table\'s own array, so an unfrozen one is the table' },

  { file: MODULE, check: CHECK, name: 'A8  a longer archive name that begins with a key is read as the key',
    anchor: 'archiveTokens.length === 1 && Object.prototype.hasOwnProperty.call(ARCHIVE_ALIASES, archiveTokens[0])',
    replace: 'Object.prototype.hasOwnProperty.call(ARCHIVE_ALIASES, archiveTokens[0])',
    catches: '"Cologne Sharks" would be read as Cologne, and "Gladbach II" as Gladbach' },

  { file: MODULE, check: CHECK, name: 'A9  the key is looked up directly, so an inherited name is an alias',
    anchor: 'Object.prototype.hasOwnProperty.call(ARCHIVE_ALIASES, archiveTokens[0])',
    replace: 'ARCHIVE_ALIASES[archiveTokens[0]]',
    catches: '"Constructor" would resolve to Object and the matcher would throw on an archive name that is no alias' },

  { file: MODULE, check: CHECK, name: 'A10 a fifth name is added without a payload',
    anchor: "  cologne:  Object.freeze(['koln']),              // vendor \"1. FC Köln\"\n",
    replace: "  cologne:  Object.freeze(['koln']),              // vendor \"1. FC Köln\"\n"
      + "  leipzig:  Object.freeze(['rb', 'leipzig']),\n",
    catches: 'the list is evidence: a name nobody has a payload for fails the exact pin' },

  { file: MODULE, check: CHECK, name: 'A11 the alias matches on the key alone, with no window over the vendor name',
    anchor: '  return alias !== null && tokenWindow(alias, v);',
    replace: '  return alias !== null;',
    catches: '"Gladbach" would match every vendor team, Dortmund and Stuttgart included' },

  // Boro and Spurs (2026-12-06, the owner's go). A5 and A9 are caught again here by the NBA control: "Spurs" is "San Antonio Spurs".
  { file: MODULE, check: CHECK, name: 'B1  the Boro entry is dropped',
    anchor: "  boro:     Object.freeze(['middlesbrough']),     // vendor \"Middlesbrough\"\n",
    replace: '',
    catches: 'two EFL Cup games go back to unpriced, and the 2026-10-19 pair stage 2 cost is one-sided again' },

  { file: MODULE, check: CHECK, name: 'B2  the Spurs entry is dropped',
    anchor: "  spurs:    Object.freeze(['tottenham']),         // vendor \"Tottenham Hotspur\"\n",
    replace: '',
    catches: 'the other two EFL Cup games go back to unpriced' },

  { file: MODULE, check: CHECK, name: 'B3  the Spurs entry points at the wrong club',
    anchor: "Object.freeze(['tottenham'])",
    replace: "Object.freeze(['arsenal'])",
    catches: '"Spurs" would be Arsenal, which an EPL slate would take without a word' },

  { file: MODULE, check: CHECK, name: 'B4  the Boro entry names the first word of a longer club',
    anchor: "Object.freeze(['middlesbrough'])",
    replace: "Object.freeze(['middlesex'])",
    catches: 'a near-miss spelling reads nothing: the value is the vendor\'s own token, not an approximation of it' },
];

let caught = 0;
for (const mut of MUTATIONS) {
  const file = mut.file, check = mut.check;
  const original = fs.readFileSync(file, 'utf8');
  const hits = original.split(mut.anchor).length - 1;
  if (hits !== 1) {
    console.log(`FAIL       ${mut.name}\n            anchor matched ${hits} times, expected 1 — NOTHING MUTATED.`);
    continue;
  }
  fs.writeFileSync(file, original.replace(mut.anchor, mut.replace));
  if (fs.readFileSync(file, 'utf8') === original) {
    console.log(`FAIL       ${mut.name}\n            file unchanged after write — NOTHING MUTATED.`);
    sh('git', ['checkout', '--', file]);
    continue;
  }

  const r = spawnSync('node', Array.isArray(check) ? check : [check], { encoding: 'utf8' });
  const red = r.status !== 0;
  sh('git', ['checkout', '--', file]);

  console.log(`${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${mut.name}`);
  console.log(`            (${mut.catches})`);
  if (red) caught++;
}

console.log(`\n${caught} of ${MUTATIONS.length} mutations caught.`);
const byFile = {};
for (const m of MUTATIONS) byFile[m.file] = (byFile[m.file] || 0) + 1;
console.log(`COVERAGE: ${Object.entries(byFile).map(([f, n]) => `${n} in ${f}`).join(', ')}.`);
console.log(`Offline only — no mutation here exercises a LIVE vendor payload or a D1 write.`);
process.exit(caught === MUTATIONS.length ? 0 : 1);
