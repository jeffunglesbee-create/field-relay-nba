#!/usr/bin/env node
// Rule 90 for the site-drift watch.
//
// This watch exists to tell ONE mechanism apart from another, so its mutations
// are not "does it notice a gap" — they are "can it still be fooled into
// naming the wrong cause". Two of them (D5, D6) break the watch's ability to
// REFUTE its own hypothesis, which is the failure that would matter most:
// a probe that can only ever confirm what it was built to look for.
//
// Each asserts its anchor is unique and applied before reporting; NOT CAUGHT
// with nothing mutated is worse than no test.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const WATCH = 'scripts/watch-odds-site-drift.mjs';
const SELF  = [WATCH, '--self-test'];
const RUN   = ['scripts/check-odds-site-drift-run.mjs', WATCH];
// --with-run runs the whole-run check on every mutant as well as the self-test. Without it the mutants only the run check can see (`run: true`) are skipped,
// and the output says how many. The self-test cannot see the wiring of the main flow (what is printed, what exits), because it never calls the relay.
const WITH_RUN = process.argv.includes('--with-run');

if (spawnSync('git', ['diff', '--quiet', '--', WATCH]).status !== 0) {
  console.log(`FAIL — ${WATCH} has unstaged changes; restore would lose them.`);
  process.exit(1);
}
if (spawnSync('node', SELF, { stdio: 'ignore' }).status !== 0) {
  console.log(`FAIL — ${WATCH} --self-test is already red on clean source.`);
  process.exit(1);
}
if (WITH_RUN && spawnSync('node', RUN, { stdio: 'ignore' }).status !== 0) {
  console.log(`FAIL — ${RUN[0]} is already red on clean source.`);
  process.exit(1);
}
console.log(`baseline: ${WATCH} --self-test${WITH_RUN ? ` and ${RUN[0]}` : ''} pass on clean source\n`);

const MUTATIONS = [
  { name: 'D1 the gap loses its sign',
    anchor: '  return s.by_site_sum - s.used;',
    replace: '  return Math.abs(s.by_site_sum - s.used);',
    catches: 'sites-over-total and total-over-sites are DIFFERENT defects; an absolute gap merges them' },

  { name: 'D2 an unreadable sum reads as agreement',
    anchor: '  if (!s || s.by_site_sum === null || s.by_site_sum === undefined) return null;',
    replace: '  if (!s) return null;',
    catches: 'Number(null) is 0, so a day nobody could read reports a perfect gap of 0 (Rule 99)' },

  { name: 'D3 midnight pairs are compared anyway',
    anchor: "  if (prev.date !== curr.date) return { crossDay: true, from: prev.date, to: curr.date };",
    replace: "  if (false) return { crossDay: true, from: prev.date, to: curr.date };",
    catches: 'per-day keys, so a midnight pair subtracts two populations and invents the whole delta' },

  { name: 'D4 a site that MOVED still counts as pinned',
    anchor: '    if (pv === 0 && cv === 0) pinnedAtZero.push(k);',
    replace: '    if (pv === 0) pinnedAtZero.push(k);',
    catches: 'names a site as a clamp suspect on the interval where it started spending' },

  { name: 'D5 rising spend counts as clamp evidence',
    anchor: "  return { verdict: 'gap-grew-while-spending', grew: d.gapDelta, explained, left, usedDelta: d.usedDelta };",
    replace: "  return { verdict: 'clamp-witnessed', grew: d.gapDelta, explained, left, usedDelta: d.usedDelta, suspects: d.pinnedAtZero };",
    catches: 'the probe can then only ever confirm its own hypothesis — every gap becomes the clamp' },

  { name: 'D6 inconclusive is dressed up as healthy',
    anchor: "  return { state: 'inconclusive', intervals: usable.length };",
    replace: "  return { state: 'gap-did-not-grow', intervals: usable.length };",
    catches: 'not catching the clamp becomes a claim it is absent — the exact substitution this watch is for' },

  { name: 'D7 no samples reads as clean',
    anchor: "  if (!usable.length) return { state: 'no-data', intervals: 0 };",
    replace: "  if (!usable.length) return { state: 'inconclusive', intervals: 0 };",
    catches: 'a run that collected nothing reports the same as a run that watched all day (Rule 99)' },

  { name: 'D8 a refund with no gap growth is a hit',
    anchor: "  if (d.gapDelta <= 0) return { verdict: 'gap-did-not-grow' };",
    replace: "  if (d.gapDelta < -1e9) return { verdict: 'gap-did-not-grow' };",
    catches: 'every ordinary refund interval becomes a clamp sighting, and the signal is gone' },

  { name: 'D9 the route is read at the top level again',
    anchor: '  const d = body && body.daily;',
    replace: '  const d = body;',
    catches: 'the exact 2026-09-18 15:48 defect — a sample of undefineds, recorded, exit 0' },

  { name: 'D10 a shapeless read is recorded anyway',
    anchor: "  if (typeof d.used !== 'number') return { ok: false, why: `daily.used is ${JSON.stringify(d.used)}, not a number` };",
    replace: '  if (false) return { ok: false, why: 0 };',
    catches: 'undefined enters the series, every interval reads quiet, and the watch stays green' },
  { name: 'D11 a mixed-store interval is counted anyway',
    anchor: "  const usable = pairs.filter(p => p && !p.crossDay && !p.mixedStore);",
    replace: "  const usable = pairs.filter(p => p && !p.crossDay);",
    catches: 'an interval straddling the Task 2 cutover compares a KV gap to a D1 gap, and the difference between them is the deploy — reported as drift' },
  { name: 'D12 the claim collapses to one meaning',
    anchor: "  return source === 'd1'",
    replace: "  return true === true",
    catches: 'a green on D1 data would be printed as the pre-Task-2 claim about two KV counters, which is not what it shows' },

  // ── THE NETTING (2026-12-10). The same discipline, aimed at the new way to be wrong: a netting that forgives too much turns a watch that can fail into one
  // that cannot. N* are decisions in the pure functions (the self-test sees them); R* are the main flow's wiring, visible only to the whole-run check.
  { name: 'N1 an unknown witness reads as zero',
    anchor: "  if (!w || typeof w !== 'object') return null;",
    replace: "  if (!w || typeof w !== 'object') return 0;",
    catches: 'an unreadable counter looks like a quiet day (Rule 99), and a sample from a build that predates the field gets a witness it never had' },
  { name: 'N2 any number is a witness',
    anchor: "  return (typeof c === 'number' && Number.isFinite(c) && c >= 0) ? c : null;",
    replace: "  return typeof c === 'number' ? c : null;",
    catches: 'NaN, Infinity and a negative count enter the arithmetic, and a negative one grows a gap that was not there' },
  { name: 'N3 a witness that went backwards is netted anyway',
    anchor: "  if (a === null || b === null || b < a) return null;",
    replace: "  if (a === null || b === null) return null;",
    catches: 'a KV lost update leaves a later read below an earlier one, and the difference is subtracted as though someone had observed it' },
  { name: 'N4 the witness is the whole day, not the interval',
    anchor: "  return b - a;",
    replace: "  return b;",
    catches: 'the 6 credits that explained the morning go on explaining every later interval, so a real drift in the afternoon is forgiven' },
  { name: 'N5 the explained part can exceed the gap it explains',
    anchor: "Math.min(gapDelta, degradeGrowth)",
    replace: "degradeGrowth",
    catches: 'a witness of 26 against a gap of 3 reports 26 credits explained, and the covered and unexplained sums stop adding up to the growth' },
  { name: 'N6 the witness is netted where the gap did not grow',
    anchor: "(gapDelta !== null && gapDelta > 0 && degradeGrowth !== null)",
    replace: "(gapDelta !== null && degradeGrowth !== null)",
    catches: 'a shrinking gap is credited to degrade-open, and the 2026-12-09 shape (26 witnessed, gap 0) reads as an explanation of nothing' },
  { name: 'N7 a covered refund is called the clamp after all',
    anchor: "  if (left <= 0) return { verdict: 'explained-by-degrade-open', grew: d.gapDelta, explained, left: 0, usedDelta: d.usedDelta };",
    replace: "  if (left <= 0 && d.usedDelta >= 0) return { verdict: 'explained-by-degrade-open', grew: d.gapDelta, explained, left: 0, usedDelta: d.usedDelta };",
    catches: 'the documented degrade-open edge (a never-charged estimate refunded in full) is named as the per-site clamp, and the red points at the wrong code' },
  { name: 'N8 any cover forgives the whole growth',
    anchor: "  const left = d.gapDelta - explained;",
    replace: "  const left = d.gapDelta - (explained > 0 ? d.gapDelta : 0);",
    catches: 'a witness of 6 against a gap of 10 reads as explained, and the 4 credits nobody can account for pass' },
  { name: 'N9 a covered interval outranks an uncovered one',
    anchor: "  if (spend.length) return { state: 'gap-grows-while-spending', intervals: usable.length, hits: spend.length, covered, unexplained };",
    replace: "  if (spend.length && !named.length) return { state: 'gap-grows-while-spending', intervals: usable.length, hits: spend.length, covered, unexplained };",
    catches: 'one explained interval hides every unexplained one beside it, so a day with a real lost update and one degrade-open event reads green' },
  { name: 'N10 the named state is never reached',
    anchor: "  if (named.length) return { state: 'explained-by-degrade-open', intervals: usable.length, hits: named.length, covered, unexplained };",
    replace: "  if (named.length) return { state: 'inconclusive', intervals: usable.length, hits: named.length, covered, unexplained };",
    catches: 'an explained gap reads as no finding at all, which is the substitution the named outcome exists to prevent' },
  { name: 'N11 the covered credits are never summed',
    anchor: "  const covered = total(grew, 'explained').sum;",
    replace: "  const covered = 0;",
    catches: 'the FAIL text and the NETTED block say nothing was set against the witness when something was' },
  { name: 'N12 the unexplained credits are the whole growth',
    anchor: "  const unexplained = total(grew, 'left').sum;",
    replace: "  const unexplained = total(grew, 'grew').sum;",
    catches: 'the FAIL text reports the whole growth as unexplained beside a figure that says part of it was covered' },
  { name: 'N13 the sample drops the witness',
    anchor: "    unreadable_sites: d.unreadable_sites, degraded_open: d.degraded_open,",
    replace: "    unreadable_sites: d.unreadable_sites,",
    catches: 'the series stops carrying the field, and every later interval nets nothing without anyone being told' },
  { name: 'N14 a refund the witness does not cover at all is netted anyway',
    anchor: "  const explained = d.explained > 0 ? d.explained : 0;",
    replace: "  const explained = d.explained > 0 ? d.explained : (d.usedDelta < 0 ? d.gapDelta : 0);",
    catches: 'every refund-shaped interval is explained whatever the witness says, and the clamp this watch exists to catch can no longer be seen' },
  { name: 'N15 a mixed-store pair gets an interval note',
    anchor: "  if (!p || p.crossDay || p.mixedStore) return '';",
    replace: "  if (!p || p.crossDay) return '';",
    catches: 'the table prints "covers undefined of the undefined gap growth" beside an interval the verdict refused' },
  { name: 'R1 the degrade-open line is not printed', run: true,
    anchor: "say(`  degrade-open   : ${degradeLine(sample.degraded_open)}`);",
    replace: "void 0;",
    catches: 'a netted green and a red beside an unread witness both print without the reading that decided them' },
  { name: 'R2 the interval note is not printed', run: true,
    anchor: "      + (note ? `  ${note}` : ''));",
    replace: "      + '');",
    catches: 'the table names a verdict and not how much of the gap the witness covered' },
  { name: 'R3 the named green exits red', run: true,
    anchor: "all of it inside the degrade-open credits the route witnessed.`);",
    replace: "all of it inside the degrade-open credits the route witnessed.`);\n  process.exit(1);",
    catches: 'the verdict is the named one and the run still fails, so the netting changes the words and not the outcome' },
  { name: 'R4 the NETTED block is not printed', run: true,
    anchor: "if (v.covered > 0) {",
    replace: "if (v.covered > 1e12) {",
    catches: 'a green that forgave a gap prints without the sentence that says a drift of that size would hide in it (Rule 91)' },
  { name: 'R5 the clamp FAIL does not say what was netted', run: true,
    anchor: "  err(`      The fix is in budget-helpers.js, not in this watch's tolerance.`);\n  if (v.covered > 0) err(`      Netted before judging: ${v.covered} credit(s) covered by witnessed degrade-open; ${v.unexplained} credit(s) of growth are unexplained.`);",
    replace: "  err(`      The fix is in budget-helpers.js, not in this watch's tolerance.`);",
    catches: 'a red on a partly covered refund reads as though nothing had been set against the witness' },
  { name: 'R6 the gap-grows FAIL does not say what was netted', run: true,
    anchor: "  err(`      the per-site clamp.`);\n  if (v.covered > 0) err(`      Netted before judging: ${v.covered} credit(s) covered by witnessed degrade-open; ${v.unexplained} credit(s) of growth are unexplained.`);",
    replace: "  err(`      the per-site clamp.`);",
    catches: 'a red on a partly covered gap reads as though the whole growth were unexplained' },
  { name: 'R8 a red with nothing netted says it netted something', run: true,
    anchor: "  err(`      the per-site clamp.`);\n  if (v.covered > 0) err(",
    replace: "  err(`      the per-site clamp.`);\n  if (v.covered >= 0) err(",
    catches: 'every plain red prints "0 credit(s) covered by witnessed degrade-open", which reads as though a witness had been consulted and found wanting' },
  { name: 'R9 the NETTED block is printed whenever a verdict has a covered figure', run: true,
    anchor: "if (v.covered > 0) {",
    replace: "if (v.covered >= 0) {",
    catches: 'a red with no witness at all prints the sentence that says a gap was set against one' },
  { name: 'R7 the named green claims what a plain green claims', run: true,
    anchor: "    say(`  this run's green: the counters DID part by ${v.covered} credit(s); the witnessed degrade-open credits cover all of it, so it is no evidence about the batch either way`);",
    replace: "    void 0;",
    catches: 'a day on which the counters parted prints "the counters cannot disagree unless it is not" beside the gap that says they did' },
];

let caught = 0, skipped = 0;
for (const mut of MUTATIONS) {
  if (mut.run && !WITH_RUN) { skipped++; console.log(`SKIPPED    ${mut.name}  (only the run check can see it: pass --with-run)`); continue; }
  const original = fs.readFileSync(WATCH, 'utf8');
  const hits = original.split(mut.anchor).length - 1;
  if (hits !== 1) {
    console.log(`FAIL       ${mut.name}\n            anchor matched ${hits} times, expected 1 — NOTHING MUTATED.`);
    continue;
  }
  fs.writeFileSync(WATCH, original.replace(mut.anchor, () => mut.replace));
  if (fs.readFileSync(WATCH, 'utf8') === original) {
    console.log(`FAIL       ${mut.name}\n            file unchanged — NOTHING MUTATED.`);
    continue;
  }
  const bySelf = spawnSync('node', SELF, { stdio: 'ignore' }).status !== 0;
  const byRun = WITH_RUN && spawnSync('node', RUN, { stdio: 'ignore' }).status !== 0;
  fs.writeFileSync(WATCH, original);
  const red = bySelf || byRun;
  console.log(`${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${mut.name}${red ? `  [${bySelf ? 'self-test' : ''}${bySelf && byRun ? ' + ' : ''}${byRun ? 'run check' : ''}]` : ''}\n            (${mut.catches})`);
  if (red) caught++;
}

console.log(`\n${caught} of ${MUTATIONS.length - skipped} mutations caught${skipped ? ` (${skipped} more need --with-run and were NOT run)` : ''}.`);
console.log(`COVERAGE: the pure predicates (self-test)${WITH_RUN ? ' and the whole run against a STUB relay that speaks the fields the watch reads (run check)' : '; the run check was NOT part of this run (no --with-run)'}.`);
console.log(`It does NOT exercise the real /budget/odds, the committed series or a real degrade-open event;`);
console.log(`sandbox egress to the relay is blocked (403 at the proxy), so those are verified by dispatching`);
console.log(`the workflow, and the first witnessed event is the live proof of the netting.`);
process.exit(caught === MUTATIONS.length - skipped ? 0 : 1);
