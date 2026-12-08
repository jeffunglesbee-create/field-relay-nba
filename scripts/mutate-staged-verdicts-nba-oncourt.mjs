#!/usr/bin/env node
// Rule 90 for check 19 of verify-staged-items (the staged NBA on-court and stint-figure features, docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, "PROBE RESULTS AND PLAN 2026-12-08", section 6, thresholds U0 to U2):
// each mutation breaks one clause of the verdict, of the parser that reads the live probe's log, of the payload builder, of the executor block, or of the workflow that checks the laboratory out, and
// scripts/staged-verdicts-check.mjs must go red on a line naming nba_oncourt_thresholds.
// DECLARED BEFORE THE FIRST RUN (2026-12-08): each mutation below is expected CAUGHT, and none is expected equivalent. A survivor means a check is too weak, and the check is what changes, not this declaration.
// WHAT THE FIRST RUN FOUND (68 of 69 caught): P15, as first written (remove the parser's carriage-return strip), SURVIVED. It was not a weak check: scratchpad cr-probe.mjs ran the real parser and a copy
// without the strip over eight variants of the two real logs, and the strip changed nothing for LF, CRLF or mixed endings (JS multiline `$` already stops at \r) and made two variants worse (a log with
// bare \r between its lines read as "incomplete"; a \r inside a count line was repaired into a match). The strip was dead code and a defect, so it was removed from the parser, three tests were added that
// fail with it, and P15 now adds it back. P15's new form was declared CAUGHT before it was first run.
// A check that has only ever passed has proven nothing. Each mutation asserts its anchor is unique and applied before reporting a result (NOT CAUGHT with nothing mutated is worse than no test); `--anchors` validates
// each anchor and exits, so an anchor typo is never read as a result. A crash or a timeout is BROKE, not CAUGHT: an assertion about this check must have fired. Mutates in place and restores (also on an error);
// needs every touched file's changes staged or committed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const V = 'scripts/staged-verdicts.mjs', X = 'scripts/verify-staged-items.mjs', CHECK = 'scripts/staged-verdicts-check.mjs', ID = 'nba_oncourt_thresholds';
const WS = '.github/workflows/staged-verification.yml', WD = '.github/workflows/deploy.yml';
const ANCHORS_ONLY = process.argv.includes('--anchors');
const FILES = [V, X, CHECK, WS, WD];
if (!ANCHORS_ONLY) {
  for (const f of FILES) if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) { console.log(`FAIL — ${f} has unstaged changes; restoring would lose them.`); process.exit(1); }
  if (spawnSync('node', [CHECK], { stdio: 'ignore' }).status !== 0) { console.log(`FAIL — ${CHECK} is already red on clean source.`); process.exit(1); }
  console.log(`baseline: ${CHECK} passes on clean source\n`);
}

const M = [
  // the thresholds and the verdict
  ['V1 U0 floor lowered to 9', V, 'export const NBA_LIVE_U0_MIN_IN_PLAY = 10', 'export const NBA_LIVE_U0_MIN_IN_PLAY = 9', 'nine in-play readings conclude'],
  ['V2 U0 floor raised to 11', V, 'export const NBA_LIVE_U0_MIN_IN_PLAY = 10', 'export const NBA_LIVE_U0_MIN_IN_PLAY = 11', 'ten in-play readings, the declared minimum, do not conclude'],
  ['V3 U0 needs MORE than the minimum', V, 'if (p.inPlay < NBA_LIVE_U0_MIN_IN_PLAY) return', 'if (p.inPlay <= NBA_LIVE_U0_MIN_IN_PLAY) return', 'exactly ten is not enough'],
  ['V4 U0 never enforced', V, 'if (p.inPlay < NBA_LIVE_U0_MIN_IN_PLAY) return', 'if (false) return', 'a miss on three readings reads as a finding'],
  ['V5 U2 share loosened to 70 %', V, 'export const NBA_LIVE_U2_MIN_SHARE = [3, 4]', 'export const NBA_LIVE_U2_MIN_SHARE = [7, 10]', 'a replay that agrees 71 % of the time passes'],
  ['V6 U2 exclusive: exactly 75 % fails', V, 'const u2 = p.replayMatch * den >= p.teamReadings * num', 'const u2 = p.replayMatch * den > p.teamReadings * num', 'the declared boundary is read as a miss'],
  ['V7 U1 tolerates one miss', V, 'const u1 = p.active5 === p.teamReadings', 'const u1 = p.active5 >= p.teamReadings - 1', 'one team-reading without five on the floor passes'],
  ['V8 U1 never enforced', V, 'if (!u1 || !u2) return', 'if (!u2) return', 'four active:true on a team passes'],
  ['V9 U2 never enforced', V, 'if (!u1 || !u2) return', 'if (!u1) return', 'a replay that disagrees passes'],
  ['V10 a U1/U2 failure is PENDING, not FAIL', V, 'return `FAIL — U0 holds', 'return `PENDING — U0 holds', 'the section\'s retire decision is read as waiting'],
  ['V11 unreadable readings do not stop a conclusion', V, 'if (!p.logsAllReadable) return', 'if (false) return', 'a log with a 403 in it is judged'],
  ['V12 no finished log is PASS', V, 'if (p.logsUsable === 0) return `PENDING', 'if (p.logsUsable === 0) return `PASS', 'an empty outbox reads as verified'],
  ['V13 a malformed log is PENDING, not FAIL', V, 'if (p.malformed.length) return `FAIL', 'if (p.malformed.length) return `PENDING', 'a producer that changed its text reads as waiting'],
  ['V14 a malformed log is ignored', V, 'if (p.malformed.length) return', 'if (false) return', 'a log nothing could read is judged by the others'],
  ['V15 a non-count is accepted', V, 'counts.some((n) => !Number.isSafeInteger(n) || n < 0) || !Array.isArray(p.incomplete)', 'counts.some((n) => n < 0) || !Array.isArray(p.incomplete)', 'NaN, a fraction or a missing count is judged'],
  ['V16 a negative count is accepted', V, '!Number.isSafeInteger(n) || n < 0) || !Array.isArray(p.incomplete)', '!Number.isSafeInteger(n)) || !Array.isArray(p.incomplete)', 'a count below zero is judged'],
  ['V17 inPlay above read is accepted', V, ' || p.inPlay > p.read', '', 'a payload that contradicts itself is judged'],
  ['V18 read above readings is accepted', V, ' || p.read > p.readings', '', 'a payload that contradicts itself is judged'],
  ['V19 teamReadings need not be twice read', V, ' || p.teamReadings !== 2 * p.read', '', 'a payload whose team-readings are not two per reading is judged'],
  ['V20 active5 above teamReadings is accepted', V, ' || p.active5 > p.teamReadings', '', 'a payload that contradicts itself is judged'],
  ['V21 replayMatch above teamReadings is accepted', V, ' || p.replayMatch > p.teamReadings)', ')', 'a payload that contradicts itself is judged'],
  ['V22 logsUsable above logsOnFile is accepted', V, ' || p.logsUsable > p.logsOnFile', '', 'a payload that contradicts itself is judged'],
  ['V23 incomplete need not be a list', V, '!Array.isArray(p.incomplete) || ', '', 'a string where the unfinished names go is judged'],
  ['V24 malformed need not be a list', V, '!Array.isArray(p.malformed) || ', '', 'null where the unreadable names go is judged'],
  ['V25 logsAllReadable need not be a boolean', V, " || typeof p.logsAllReadable !== 'boolean'", '', 'a number where the boolean goes is judged'],
  ['V26 the unfinished logs are not named', V, 'unfinished and not counted: ${p.incomplete.join(', ')}', 'unfinished and not counted', 'a log that did not finish is invisible in the status'],
  ['V27 the negative control passes', V, 'active5: 27, replayMatch: 28 }', 'active5: 28, replayMatch: 28 }', 'a verdict that passes its own negative control'],
  ['V28 the verdict is not registered', V, '  nba_oncourt_thresholds: nbaOncourtThresholds,\n', '', 'a verdict nobody runs'],
  // the parser
  ['P1 an unfinished log is malformed', V, "if (!hasHeader && !anyLine) return { state: 'incomplete' }", "if (!hasHeader && !anyLine) return { state: 'malformed', why: 'x' }", 'a run that did not finish reads as a broken contract'],
  ['P2 L lines without the header are read anyway', V, "if (!hasHeader) return { state: 'malformed', why: 'L lines without the \"## live counts\" header' }", '', 'a producer that dropped the header is trusted'],
  ['P3 a log with L lines but no header reads as unfinished', V, 'const anyLine = /^(L[1-5] |coverage:)/m.test(t)', 'const anyLine = false', 'a changed producer reads as no data, forever'],
  ['P4 two L2 lines are accepted', V, '.filter(([, m]) => m.length !== 1)', '.filter(([, m]) => m.length < 1)', 'a log with a duplicated line is read'],
  ['P5 L2 numerator and denominator swapped', V, "active5: n('L2', 1), teamReadings: n('L2', 2)", "active5: n('L2', 2), teamReadings: n('L2', 1)", 'five-active is read as the denominator'],
  ['P6 L3 numerator and denominator swapped', V, "replayMatch: n('L3', 1), l3Of: n('L3', 2)", "replayMatch: n('L3', 2), l3Of: n('L3', 1)", 'the replay agreement is read upside down'],
  ['P7 L1 readable read from the readings group', V, "read: n('L1', 3)", "read: n('L1', 2)", 'unreadable readings are invisible'],
  ['P8 the coverage line is not cross-checked', V, "if (c.covReadings !== c.readings || c.covTeam !== c.teamReadings) why.push('the coverage line disagrees with L1 or L2')", '', 'a log whose two accounts of itself differ is read'],
  ['P9 L2, L3 and L4 need not share a denominator', V, "if (c.l3Of !== c.teamReadings || c.l4Of !== c.teamReadings) why.push('L2, L3 and L4 disagree on their denominator')", '', 'three counts of the same thing that differ are read'],
  ['P10 L5\'s denominator is not checked', V, "if (c.l5Of !== c.read) why.push(\"L5 denominator is not L1's readable count\")", '', 'a count over the wrong population is read'],
  ['P11 a numerator may exceed its denominator', V, "if (c.active5 > c.teamReadings || c.replayMatch > c.teamReadings || c.ptsFresh > c.teamReadings || c.orderClean > c.l5Of) why.push('a numerator is above its denominator')", '', 'a share above 100 % is read'],
  ['P12 team-readings need not be two per readable reading', V, "if (c.teamReadings !== 2 * c.read) why.push('L2 denominator is not two team-readings per readable reading')", '', 'a log with a different team count is read'],
  ['P13 L1 need not be ordered', V, "if (!(c.inPlay <= c.read && c.read <= c.readings)) why.push('L1 is not in-play <= readable <= readings')", '', 'more in play than read is read'],
  ['P14 a number beyond a safe integer is read', V, "if (!Object.values(c).every((x) => Number.isSafeInteger(x))) why.push('a number is not a safe integer')", '', 'a count of 10^20 is summed'],
  ['P15 carriage returns are stripped before the match', V, 'const t = String(text)\n  const hasHeader', "const t = String(text).replace(/\\r/g, '')\n  const hasHeader", 'a log with bare carriage returns between its lines reads as unfinished, and one with a stray carriage return inside a count line is repaired'],
  // the file selection
  ['F1 the floor is ignored', V, 'return !!m && m[1] >= NBA_LIVE_LOGS_FROM }', 'return !!m }', 'a log from before the floor is judged'],
  ['F2 the finals logs are logs', V, '/^nba-espn-box-probe-live-(\\d{8}T\\d{6}Z)\\.txt$/', '/^nba-espn-box-probe-(?:live|finals)-(\\d{8}T\\d{6}Z)\\.txt$/', 'a finals log is read as a live one'],
  ['F3 the logs are not sorted', V, 'return !!m && m[1] >= NBA_LIVE_LOGS_FROM }).sort()', 'return !!m && m[1] >= NBA_LIVE_LOGS_FROM })', 'the order the directory returns them in'],
  ['F4 the floor moved back a year', V, "export const NBA_LIVE_LOGS_FROM = '20261208T000000Z'", "export const NBA_LIVE_LOGS_FROM = '20251208T000000Z'", 'a log from before the plan counts'],
  // the payload
  ['Y1 each reading is always readable', V, 'logsAllReadable: ok.every((x) => x.read === x.readings)', 'logsAllReadable: true', 'a log with a 403 reads as clean'],
  ['Y2 readable is "at most" readings', V, 'logsAllReadable: ok.every((x) => x.read === x.readings)', 'logsAllReadable: ok.every((x) => x.read <= x.readings)', 'a log with a 403 reads as clean'],
  ['Y3 an unfinished log is counted', V, "const ok = parsed.filter((x) => x.state === 'ok')", "const ok = parsed.filter((x) => x.state !== 'malformed')", 'a run that did not finish adds nothing and is summed'],
  ['Y4 only the first log is summed', V, 'ok.reduce((s, x) => s + x[k], 0)', 'ok.slice(0, 1).reduce((s, x) => s + x[k], 0)', 'the second night is ignored'],
  ['Y5 a malformed log is not named with its file', V, 'malformed: parsed.filter((x) => x.state === \'malformed\').map((x) => `${x.f}: ${x.why}`)', 'malformed: parsed.filter((x) => x.state === \'malformed\').map((x) => x.why)', 'a FAIL that cannot be traced to a log'],
  ['Y6 unfinished logs are not recorded', V, "incomplete: parsed.filter((x) => x.state === 'incomplete').map((x) => x.f),", 'incomplete: [],', 'a run that did not finish is invisible'],
  ['Y7 logs on file counts only the finished ones', V, 'logsOnFile: logs.length, logsUsable: ok.length,', 'logsOnFile: ok.length, logsUsable: ok.length,', 'the coverage denominator hides what was skipped'],
  // the executor
  ['E1 the check count is not raised', X, 'const EXPECTED_CHECKS = 19;', 'const EXPECTED_CHECKS = 18;', 'all_passed can be true with check 19 unaccounted for'],
  ['E2 a failed read is PASS', X, "status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n\nm.summary", "status: `PASS — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n\nm.summary", 'a laboratory that was not checked out reads as verified'],
  ['E3 the wrong directory is read', X, 'const dir = `${LAB_DIR}/outbox`;', 'const dir = `${LAB_DIR}`;', 'the laboratory\'s root is listed, not its outbox'],
  ['E4 the verdict is bypassed', X, 'status: nbaOncourtThresholds(p),', "status: 'PASS',", 'the manifest says PASS whatever the logs hold'],
  ['E5 the file selection is bypassed', X, 'nbaLiveLogFiles(readdirSync(dir))', 'readdirSync(dir)', 'each file in the outbox is read as a log'],
  ['E6 the rows are the readings, not the in-play readings', X, 'qualifying_rows: p.inPlay,', 'qualifying_rows: p.readings,', 'the evidence counts what U0 does not'],
  ['E7 the laboratory directory default changes', X, "process.env.LAB_DIR || 'lab'", "process.env.LAB_DIR || 'labs'", 'the executor looks where the workflow did not check out'],
  ['E8 the evidence drops the log names', X, '        logs: files,\n', '', 'a status that cannot be traced to a file'],
  ['E9 LAB_DIR is ignored', X, 'const dir = `${LAB_DIR}/outbox`;', "const dir = 'lab/outbox';", 'the executor cannot be pointed at another clone'],
  ['E10 the log text is the file name', X, "t: readFileSync(`${dir}/${f}`, 'utf8')", 't: f', 'the logs are never read'],
  // the workflows
  ['W1 the laboratory is checked out elsewhere', WS, '          path: lab\n', '          path: labs\n', 'the executor looks in lab/ and the clone is in labs/'],
  ['W2 the laboratory checkout persists credentials', WS, 'persist-credentials: false', 'persist-credentials: true', 'a second token left in the workspace'],
  ['W3 a failed clone stops the other checks', WS, '        continue-on-error: true\n        with:\n          repository: jeffunglesbee-create/field-laboratory', '        with:\n          repository: jeffunglesbee-create/field-laboratory', 'one unreachable repository takes down eighteen checks'],
  ['W4 the wrong repository is checked out', WS, 'repository: jeffunglesbee-create/field-laboratory', 'repository: jeffunglesbee-create/field-playground', 'the verifier reads another repository\'s outbox'],
  ['W5 the mutation script is not run by the deploy gate', WD, 'run: node scripts/mutate-staged-verdicts-nba-oncourt.mjs', 'run: true', 'a guard nobody runs'],
];

let caught = 0, ran = 0, bad = 0;
const restore = new Map(FILES.map((f) => [f, fs.readFileSync(f, 'utf8')]));
for (const [name, file, anchor, replace, why] of M) {
  const src = restore.get(file);
  const hits = src.split(anchor).length - 1;
  if (hits !== 1) { console.log(`FAIL       ${name}\n            anchor matched ${hits} times in ${file}, expected 1 - NOTHING MUTATED.`); bad++; continue; }
  if (anchor === replace) { console.log(`FAIL       ${name}\n            replacement equals the anchor - NOTHING MUTATED.`); bad++; continue; }
  if (ANCHORS_ONLY) continue;
  ran++;
  let run;
  try {
    fs.writeFileSync(file, src.replace(anchor, () => replace));
    run = spawnSync('node', [CHECK], { encoding: 'utf8', timeout: 60000 });
  } finally { fs.writeFileSync(file, src); }
  const fails = String(run.stdout ?? '').split('\n').filter((l) => /^\s*FAIL\s/.test(l) && l.includes(ID));
  const red = run.status !== 0 && fails.length > 0;
  console.log(`${red ? 'CAUGHT    ' : run.status !== 0 ? 'BROKE     ' : 'NOT CAUGHT'} ${name}\n            (${why})${red ? `\n            <- ${fails[0].trim().slice(0, 140)}` : ''}`);
  if (red) caught++;
}
if (ANCHORS_ONLY) { console.log(bad ? `\n${bad} of ${M.length} anchors are wrong.` : `\nall ${M.length} anchors are unique and differ from their replacements.`); process.exit(bad ? 1 : 0); }
console.log(`\n${caught} of ${M.length} mutations caught (${ran} applied).`);
process.exit(caught === M.length && !bad ? 0 : 1);
