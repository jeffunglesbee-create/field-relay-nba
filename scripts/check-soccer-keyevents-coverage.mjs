#!/usr/bin/env node
// docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md TASK 1.
// An assertion is not trusted until it has failed on purpose (Rule 90): this holds the pure half of the keyEvents
// coverage probe (scripts/soccer-keyevents-coverage-lib.mjs) to a set of hand-made summaries, then breaks the
// module nine ways and requires every break to turn the fixtures red. Each break asserts its anchor occurs
// exactly once and was applied before it is allowed to count; a break that changed nothing is a failure of
// this script, not a pass.
//
// The summaries below are SYNTHETIC, built to the shape fetchSoccerHistoricalStates reads (header.competitions[0]
// .competitors[].homeAway/team.id, keyEvents[].type.text/abbreviation/team.id/clock.displayValue/period.number/
// scoringPlay). They test the logic; they are not ESPN data and are not evidence about ESPN.
//
//   node scripts/check-soccer-keyevents-coverage.mjs              the fixtures, against the module and the real backfill
//   node scripts/check-soccer-keyevents-coverage.mjs --self-test  the fixtures, then every break
//
// TASK 1b of docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md adds the stored-arc comparison
// (parseStoredArc, sameArc, firstDifference, compareStoredArc, loadRankReader) and the fixtures and breaks that hold it.
// The "pre-fix reader" those fixtures need is a COPY of the real backfill text with the one clause the goal-tally fix
// added taken out; it is a stand-in made here, not the committed history (the probe reads the real one from git).

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const LIB = 'scripts/soccer-keyevents-coverage-lib.mjs';
const BACKFILL = 'scripts/drama-backfill.mjs';

const summary = (events) => ({
  header: { competitions: [{ competitors: [{ homeAway: 'home', team: { id: 'H' } }, { homeAway: 'away', team: { id: 'A' } }] }] },
  keyEvents: events,
});
const goal = (team, min, text = 'Goal', abbreviation = 'g', period = 1) => ({
  type: { text, abbreviation }, team: { id: team }, clock: { displayValue: `${min}'` }, period: { number: period }, scoringPlay: true,
});
const card = (team, min) => ({
  type: { text: 'Yellow Card', abbreviation: 'yc' }, team: { id: team }, clock: { displayValue: `${min}'` }, period: { number: 1 }, scoringPlay: false,
});

/** Each case: what to hand measure(), and what it must answer. */
const CASES = [
  {
    name: 'two goals, one each, matching a 1-1 final: agree, and the card is not a scoring play',
    summary: summary([goal('H', 10), card('A', 30), goal('A', 50)]),
    stored: { home: 1, away: 1 },
    expect: { agreement: 'agree', reconstructed: { home: 1, away: 1 }, scoringPlay: 2, scoringPlayMatchesStoredTotal: true },
  },
  {
    name: 'asymmetric 2-1 final reconstructed 2-1: agree (home and away are not swapped)',
    summary: summary([goal('H', 5), goal('A', 40), goal('H', 77)]),
    stored: { home: 2, away: 1 },
    expect: { agreement: 'agree', reconstructed: { home: 2, away: 1 } },
  },
  {
    name: 'no key events and a stored 0-0: agree, and the series scores 70',
    summary: summary([]),
    stored: { home: 0, away: 0 },
    expect: { agreement: 'agree', reconstructed: { home: 0, away: 0 }, peakWithoutRankBonus: 70 },
  },
  {
    name: 'no key events and a stored 1-0: empty_series_false_zero, and the series still scores 70',
    summary: summary([]),
    stored: { home: 1, away: 0 },
    expect: { agreement: 'empty_series_false_zero', reconstructed: { home: 0, away: 0 }, peakWithoutRankBonus: 70 },
  },
  {
    // ESPN's own shape: an EMPTY abbreviation on every key event (measured 2026-12-11, run 48715527315). The reader
    // counts the exact type 'Penalty - Scored' since the goal-tally fix, so this is an agreement, not a short.
    name: 'a "Penalty - Scored" is a goal: agree, and the type is named as counted by the reader',
    summary: summary([goal('H', 10), goal('A', 60, 'Penalty - Scored', '')]),
    stored: { home: 1, away: 1 },
    expect: {
      agreement: 'agree', reconstructed: { home: 1, away: 1 }, scoringPlay: 2, scoringPlayMatchesStoredTotal: true,
      kinds: [{ key: 'Goal|g', n: 1, countedByReader: true }, { key: 'Penalty - Scored|', n: 1, countedByReader: true }],
    },
  },
  {
    // SYNTHETIC type text, chosen so that no reader can ever count it. A scoring play the reader drops must still
    // show up as short and be named; this is the case the penalty fixture used to stand for.
    name: 'a scoring play of a type the goal filter does not count: short, named as not counted by the reader',
    summary: summary([goal('H', 10), goal('A', 60, 'Unrecognised Scoring Type', '')]),
    stored: { home: 1, away: 1 },
    expect: {
      agreement: 'short', reconstructed: { home: 1, away: 0 }, scoringPlay: 2, scoringPlayMatchesStoredTotal: true,
      kinds: [{ key: 'Goal|g', n: 1, countedByReader: true }, { key: 'Unrecognised Scoring Type|', n: 1, countedByReader: false }],
    },
  },
  {
    name: 'a goal whose team id is not the home side is counted away: same total, other split',
    summary: summary([goal('X', 20)]),
    stored: { home: 1, away: 0 },
    expect: { agreement: 'same_total_other_split', reconstructed: { home: 0, away: 1 } },
  },
  {
    name: 'more goals reconstructed than stored: long',
    summary: summary([goal('H', 10), goal('H', 20)]),
    stored: { home: 1, away: 0 },
    expect: { agreement: 'long', reconstructed: { home: 2, away: 0 } },
  },
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** [] when every case answers as expected; otherwise one line per failure. Runs against `lib` and a backfill text. */
export async function runCases(lib, backfillSrc) {
  const failures = [];
  for (const c of CASES) {
    let got;
    try {
      got = await lib.measure(backfillSrc, c.summary, c.stored);
    } catch (e) {
      failures.push(`${c.name}: threw ${e.message}`);
      continue;
    }
    for (const [k, want] of Object.entries(c.expect)) {
      if (!same(got[k], want)) failures.push(`${c.name}: ${k} was ${JSON.stringify(got[k])}, wanted ${JSON.stringify(want)}`);
    }
  }
  // summarize() counts what measure() measured, per arm and per sport, and counts a read that failed as a failure
  const rows = [
    { arm: 'A', sport: 'S', ok: true, agreement: 'agree', kinds: [] },
    { arm: 'A', sport: 'S', ok: true, agreement: 'short', kinds: [{ key: 'Unrecognised Scoring Type|', n: 2, countedByReader: false }, { key: 'Goal|g', n: 1, countedByReader: true }] },
    { arm: 'A', sport: 'T', ok: false, error: 'HTTP 500' },
  ];
  const s = lib.summarize(rows).A;
  const want = { rows: 3, read: 2, readFailed: 1 };
  for (const [k, v] of Object.entries(want)) if (s[k] !== v) failures.push(`summarize: ${k} was ${s[k]}, wanted ${v}`);
  if (s.byAgreement.agree !== 1 || s.byAgreement.short !== 1) failures.push(`summarize: byAgreement was ${JSON.stringify(s.byAgreement)}`);
  if (!same(s.unmatchedKinds, { 'Unrecognised Scoring Type|': 2 })) failures.push(`summarize: unmatchedKinds was ${JSON.stringify(s.unmatchedKinds)}`);
  if (s.bySport.T.readFailed !== 1) failures.push(`summarize: bySport.T.readFailed was ${s.bySport.T.readFailed}`);

  // TASK 1b: the stored arc against a reader
  const arcFailures = await runArcCases(lib, backfillSrc);
  failures.push(...arcFailures);
  // the anchors: a text holding the reader's START twice, or its END twice, must be refused, not silently read at
  // its first copy. Each fixture doubles ONE anchor only, so a break that loosens one of the two checks is seen.
  for (const [what, extra] of [
    ['a second start anchor', '\nasync function fetchSoccerHistoricalStates() {}\n'],
    ['a second end anchor', '\n// === Sport classification ===\n'],
  ]) {
    try {
      await lib.measure(backfillSrc + extra, CASES[0].summary, CASES[0].stored);
      failures.push(`anchors: a backfill text with ${what} was accepted`);
    } catch (e) {
      if (!/exactly once/.test(e.message)) failures.push(`anchors: the refusal for ${what} did not say why (${e.message})`);
    }
  }
  try {
    await lib.measure('not a backfill', CASES[0].summary, CASES[0].stored);
    failures.push('anchors: a text with no reader was accepted');
  } catch (e) {
    if (!/exactly once/.test(e.message)) failures.push(`anchors: the refusal did not say why (${e.message})`);
  }
  return failures;
}


const PENALTY_CLAUSE = " || txt === 'penalty - scored'";

/** The arc a reader stores for a summary, computed WITHOUT the module's own compareStoredArc (a break in it must not move the expectation). */
async function arcOf(lib, src, summaryBody, ranks) {
  const b = lib.loadBackfill(src, summaryBody);
  const states = await b.fetchSoccerHistoricalStates('event', 'slug');
  return b.computeDramaRetroactive(states, 'soccer', ranks.home, ranks.away).arc;
}

/** [] when the stored-arc functions answer as expected; one line per failure. */
export async function runArcCases(lib, backfillSrc) {
  const failures = [];
  const fail = (msg) => failures.push(`arc: ${msg}`);
  const throws = (fn) => { try { fn(); return false; } catch { return true; } };

  // parseStoredArc
  if (lib.parseStoredArc(null) !== null) fail('a stored NULL did not parse to null');
  if (lib.parseStoredArc('null') !== null) fail("a stored 'null' did not parse to null");
  if (!same(lib.parseStoredArc('[52,57,70]'), [52, 57, 70])) fail('the text [52,57,70] did not parse to that array');
  for (const bad of ['[]', '{"a":1}', '["a"]', '[1,null]', '5', 'not json']) {
    if (!throws(() => lib.parseStoredArc(bad))) fail(`the stored value ${JSON.stringify(bad)} was accepted as an arc`);
  }
  // sameArc and firstDifference
  if (!lib.sameArc([1, 2, 3], [1, 2, 3])) fail('equal arcs were called different');
  if (lib.sameArc([1, 2, 3], [1, 2, 4])) fail('arcs differing at the last state were called the same');
  if (lib.sameArc([1, 2, 3], [1, 2])) fail('an arc and its own prefix were called the same');
  if (lib.sameArc([1, 2], [1, 2, 3])) fail('a prefix and the longer arc were called the same');
  if (lib.sameArc(null, [1])) fail('a null arc was called the same as an arc');
  if (lib.firstDifference([1, 2, 3], [1, 2, 3]) !== null) fail('identical arcs have a first difference');
  if (lib.firstDifference([1, 2, 3], [1, 9, 3]) !== 1) fail('the first difference of [1,2,3] and [1,9,3] is not state 1');
  if (lib.firstDifference([1, 2, 3], [1, 2]) !== 2) fail('the first difference of an arc and its prefix is not the shorter length');

  // compareStoredArc: the reader now, the reader before the fix (a stand-in), a stored arc from each, from neither, and with ranks
  const preFixSrc = backfillSrc.split(PENALTY_CLAUSE).length === 2 ? backfillSrc.replace(PENALTY_CLAUSE, '') : null;
  if (!preFixSrc) { fail(`the pre-fix stand-in could not be built: ${JSON.stringify(PENALTY_CLAUSE)} does not occur exactly once in the backfill`); return failures; }
  const noRank = { home: null, away: null };
  const penaltyGame = summary([goal('H', 10), goal('A', 60, 'Penalty - Scored', '')]);
  const nowArc = await arcOf(lib, backfillSrc, penaltyGame, noRank);
  const preArc = await arcOf(lib, preFixSrc, penaltyGame, noRank);
  if (same(nowArc, preArc)) fail('the two readers reconstruct the same arc for the penalty fixture, so it cannot tell them apart');
  const cmp = async (src, stored, ranks = noRank) => lib.compareStoredArc(src, penaltyGame, stored, ranks);
  let r = await cmp(backfillSrc, nowArc);
  if (r.equal !== true || r.firstDiff !== null || !same(r.arc, nowArc)) fail(`a stored arc built by the current reader was not equal to the current reader: ${JSON.stringify({ equal: r.equal, firstDiff: r.firstDiff })}`);
  r = await cmp(preFixSrc, nowArc);
  if (r.equal !== false) fail('a stored arc built by the current reader was called equal to the pre-fix reader');
  const wantDiff = lib.firstDifference(preArc, nowArc);
  if (r.firstDiff !== wantDiff) fail(`the pre-fix reader's first difference from the stored arc was ${r.firstDiff}, wanted ${wantDiff}`);
  r = await cmp(preFixSrc, preArc);
  if (r.equal !== true) fail('a stored arc built by the pre-fix reader was not equal to the pre-fix reader');
  r = await cmp(backfillSrc, preArc);
  if (r.equal !== false || r.firstDiff !== lib.firstDifference(nowArc, preArc)) fail('a stored arc built by the pre-fix reader was called equal to the current reader, or its first difference was wrong');
  r = await cmp(backfillSrc, [1, 2, 3]);
  if (r.equal !== false) fail('an arc that neither reader builds was called equal');
  r = await cmp(backfillSrc, nowArc.slice(0, 5));
  if (r.equal !== false) fail('a stored arc that is a prefix of the reconstruction was called equal');
  r = await cmp(backfillSrc, null);
  if (r.equal !== false || r.firstDiff !== null) fail('a stored NULL was called equal, or given a first difference');
  // ranks change the arc (an upset bonus when both ranks exist and the game is within a goal), so they must reach the scorer
  const ranked = { home: 1, away: 101 };
  const closeGame = summary([goal('H', 10)]);
  const rankedArc = await arcOf(lib, backfillSrc, closeGame, ranked);
  const unrankedArc = await arcOf(lib, backfillSrc, closeGame, noRank);
  if (same(rankedArc, unrankedArc)) fail('ranks 1 and 101 do not change the arc of the close-game fixture, so it cannot show whether ranks reach the scorer');
  r = await lib.compareStoredArc(backfillSrc, closeGame, rankedArc, ranked);
  if (r.equal !== true) fail('a stored arc built with ranks was not equal to the reconstruction made with the same ranks');
  r = await lib.compareStoredArc(backfillSrc, closeGame, rankedArc, noRank);
  if (r.equal !== false) fail('a stored arc built with ranks was called equal to a reconstruction made without them');

  // loadRankReader: the backfill's own getFifaRanking, asking the fetch it is given
  const asked = [];
  const stub = async (url) => {
    asked.push(String(url));
    if (String(url).endsWith('/fifa-rankings/Brazil')) return { ok: true, status: 200, json: async () => ({ rank: 7 }) };
    if (String(url).endsWith('/fifa-rankings/New%20Zealand')) return { ok: true, status: 200, json: async () => ({ ok: true }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const rr = lib.loadRankReader(backfillSrc, 'https://relay.example', stub);
  if ((await rr.getFifaRanking('Brazil')) !== 7) fail('the rank reader did not return the rank the fetch answered');
  if ((await rr.getFifaRanking('Arsenal')) !== null) fail('the rank reader did not return null for a 404');
  if ((await rr.getFifaRanking('New Zealand')) !== null) fail('the rank reader did not return null for an answer with no rank');
  if (!asked.includes('https://relay.example/fifa-rankings/Brazil')) fail(`the rank reader did not ask ${'https://relay.example/fifa-rankings/Brazil'} (asked ${JSON.stringify(asked)})`);
  if (!asked.includes('https://relay.example/fifa-rankings/New%20Zealand')) fail('the rank reader did not encode a name with a space');
  const before = asked.length;
  await rr.getFifaRanking('Brazil');
  if (asked.length !== before) fail('the rank reader asked again for a team it had answered (the backfill caches it)');
  try {
    lib.loadRankReader(backfillSrc + '\n// === Relay write — exact ID, no fuzzy match ===\n', 'https://relay.example', stub);
    fail('a backfill text with a second rank-reader end anchor was accepted');
  } catch (e) {
    if (!/exactly once/.test(e.message)) fail(`the refusal for a second rank-reader anchor did not say why (${e.message})`);
  }
  return failures;
}

/** One-line breaks of the module. `from` must occur exactly once. */
const MUTANTS = [
  ['everything agrees', 'if (home === stored.home && away === stored.away) agreement', 'if (true) agreement'],
  ['home and away compared crosswise', 'if (home === stored.home && away === stored.away) agreement', 'if (home === stored.away && away === stored.home) agreement'],
  ['the false zero is not named', 'else if (recTotal === 0 && storedTotal > 0) agreement', 'else if (false) agreement'],
  ['short and long are swapped', 'else if (recTotal < storedTotal) agreement', 'else if (recTotal > storedTotal) agreement'],
  ['every event counts as a scoring play', 'e.scoringPlay === true', 'e.scoringPlay !== undefined'],
  ['every kind reads as counted', 'countedByReader: r.home + r.away > 0', 'countedByReader: true'],
  ['the start anchor may occur more than once', 'if (a !== 1) throw new Error(', 'if (false) throw new Error('],
  ['the end anchor may occur more than once', 'if (b !== 1) throw new Error(', 'if (false) throw new Error('],
  ['a read that failed is not counted as one', 'arm.readFailed++;', 'arm.read++;'],
  // TASK 1b
  ['every stored arc equals the reader', 'const equal = sameArc(r.arc, storedArc);', 'const equal = true;'],
  ['arcs of different lengths are the same', 'if (a.length !== b.length) return false;', 'if (false) return false;'],
  ['only the first state is compared', 'for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;', 'for (let i = 0; i < 1; i++) if (a[i] !== b[i]) return false;'],
  ['the ranks do not reach the scorer', "lib.computeDramaRetroactive(states, 'soccer', ranks.home, ranks.away)", "lib.computeDramaRetroactive(states, 'soccer', null, null)"],
  ['the first difference is always the first state', 'for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;', 'for (let i = 0; i < n; i++) if (a[i] !== b[i]) return 0;'],
  ['a stored arc of non-numbers is accepted', "arc.every((n) => typeof n === 'number' && Number.isFinite(n))", 'true'],
  ['an empty stored arc is accepted', '!Array.isArray(arc) || arc.length === 0 ||', '!Array.isArray(arc) ||'],
  ['the rank reader ignores the fetch it is given', "new Function('RELAY', 'fetch', code)(relay, fetchImpl)", "new Function('RELAY', 'fetch', code)(relay, async () => ({ ok: false, status: 404 }))"],
];

async function main() {
  const selfTest = process.argv.includes('--self-test');
  const libSrc = readFileSync(LIB, 'utf8');
  const backfillSrc = readFileSync(BACKFILL, 'utf8');
  let failed = 0;
  const report = (name, ok, detail) => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
    if (!ok) {
      failed++;
      if (detail) console.log(`      -> ${detail}`);
    }
  };

  const lib = await import(pathToFileURL(join(process.cwd(), LIB)).href);
  const failures = await runCases(lib, backfillSrc);
  report(`the module answers ${CASES.length} fixtures and the summary and anchor checks as expected, against the real ${BACKFILL}`, failures.length === 0, failures.join('\n      -> '));

  if (!selfTest) {
    process.exit(failed ? 1 : 0);
  }

  const dir = mkdtempSync(join(tmpdir(), 'skc-'));
  try {
    for (const [name, from, to] of MUTANTS) {
      const count = libSrc.split(from).length - 1;
      if (count !== 1) {
        report(`break: ${name}`, false, `its anchor occurs ${count} times, not once; nothing was broken`);
        continue;
      }
      const broken = libSrc.replace(from, to);
      if (broken === libSrc) {
        report(`break: ${name}`, false, 'the break changed nothing');
        continue;
      }
      const file = join(dir, `mut-${MUTANTS.findIndex((m) => m[0] === name)}.mjs`);
      writeFileSync(file, broken);
      let caught;
      try {
        const m = await import(pathToFileURL(file).href);
        caught = (await runCases(m, backfillSrc)).length > 0;
      } catch {
        caught = true; // a module that no longer loads is a module the fixtures notice
      }
      report(`break: ${name}: the fixtures go red`, caught, 'the fixtures passed on the broken module');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\n${failed ? 'FAILED' : 'OK'}: ${CASES.length} fixtures, ${MUTANTS.length} breaks`);
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
