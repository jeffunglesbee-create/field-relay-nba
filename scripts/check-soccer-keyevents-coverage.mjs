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
//   node scripts/check-soccer-keyevents-coverage.mjs --self-test  the fixtures, then the nine breaks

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
