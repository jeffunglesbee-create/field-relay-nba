#!/usr/bin/env node
// Mutation harness for scripts/bsd-lineups-backfill-lib.mjs, scripts/backfill-bsd-lineups.mjs (the runner) and their checks (CLAUDE.md Rule 90): break each rule on
// purpose, run the checks on the broken copy, require one to go red. A LIB mutant is caught by the lib check (scripts/check-backfill-bsd-lineups.mjs) or, if that
// passes, by the control-flow harness (scripts/check-backfill-bsd-lineups-run.mjs). A RUNNER mutant is caught by the control-flow harness. The harness distrusts itself first: every anchor must occur exactly once, every mutant must differ from the original and parse, and the
// unmodified copy and a comment-only copy must pass with at least MIN_ASSERTIONS assertions. CAUGHT = the check exits non-zero.
//
// EQUIVALENT (not mutated, with the reason): (1) the `typeof key !== 'string'` guard in idOfKey. Without it RegExp.exec coerces undefined, null and 42 to the text
// "undefined", "null" and "42", none of which has the shape bsd/<prefix>/<id>/incidents.json, so the answer is still null for every input. (2) `await sleep(SPACING_MS)`
// in the runner: a pause changes how long a run takes, not what it does, and the harness runs it at 0.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 110;       // the lib check
const MIN_RUN_ASSERTIONS = 116;   // the control-flow harness
const dir = path.dirname(fileURLToPath(import.meta.url));
const LIB = 'bsd-lineups-backfill-lib.mjs', RUNNER = 'backfill-bsd-lineups.mjs', CHECK = 'check-backfill-bsd-lineups.mjs', RUNCHECK = 'check-backfill-bsd-lineups-run.mjs';
const MOD = 'bsd-lineups.js';   // src/bsd-lineups.js: the rules the Worker's lane and the runner share; the lib re-exports them
const lib = fs.readFileSync(path.join(dir, LIB), 'utf8');
const mod = fs.readFileSync(path.join(dir, '..', 'src', MOD), 'utf8');
const runner = fs.readFileSync(path.join(dir, RUNNER), 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const MUTANTS = [
  M('idOfKey: a suffix after .json accepted', '\\/incidents\\.json$/;', '\\/incidents\\.json/;'),
  M('idOfKey: a prefix before bsd/ accepted', '/^bsd\\/([a-z0-9]+)', '/bsd\\/([a-z0-9]+)'),
  M('idOfKey: a non-numeric id accepted', '([0-9]+)', '([0-9a-z]+)'),
  M('idOfKey: the dot matches anything', 'incidents\\.json$', 'incidents.json$'),
  M('idOfKey: a dot-dot prefix accepted', '([a-z0-9]+)', '([a-z0-9.]+)'),
  M('lineupsKey: the wrong file name', '`bsd/${prefix}/${id}/lineups.json`', '`bsd/${prefix}/${id}/lineup.json`'),
  M('SETTLE_MS: a minute, not an hour', 'export const SETTLE_MS = 60 * 60 * 1000;', 'export const SETTLE_MS = 60 * 1000;'),
  M('todoFrom: the default settle time is none', 'settleMs = SETTLE_MS', 'settleMs = 0'),
  M('todoFrom: a match that has lineups.json is asked again', 'if (held.has(lineupsKey(k.prefix, k.id))) { counts.haveLineups++; continue; }', ''),
  M('todoFrom: the ledger is ignored', 'if (e && e.tries >= maxTries) { counts.refused++; continue; }', ''),
  M('todoFrom: the ledger outranks lineups.json', 'if (held.has(lineupsKey(k.prefix, k.id))) { counts.haveLineups++; continue; }\n    const e = ledger[`${k.prefix}/${k.id}`];\n    if (e && e.tries >= maxTries) { counts.refused++; continue; }',
    'const e = ledger[`${k.prefix}/${k.id}`];\n    if (e && e.tries >= maxTries) { counts.refused++; continue; }\n    if (held.has(lineupsKey(k.prefix, k.id))) { counts.haveLineups++; continue; }'),
  M('todoFrom: exactly the settle time counts as too fresh', 'now - at < settleMs', 'now - at <= settleMs'),
  M('todoFrom: a time that does not parse is asked', '!Number.isFinite(at) || ', ''),
  M('todoFrom: newest first', 'a.uploaded - b.uploaded || (a.key < b.key ? -1 : 1)', 'b.uploaded - a.uploaded || (a.key < b.key ? -1 : 1)'),
  M('todoFrom: ties left in listing order', 'a.uploaded - b.uploaded || (a.key < b.key ? -1 : 1));', 'a.uploaded - b.uploaded);'),
  M('todoFrom: the time kept as text', 'uploaded: at }', 'uploaded: o.uploaded }'),
  M('todoFrom: incidents keys not counted', 'counts.incidents++;', ''),
  M('acceptLineups: a list is a sheet', ' || Array.isArray(body)) return', ') return'),
  M('acceptLineups: a predicted sheet is kept', "body.lineup_status !== 'confirmed'", "body.lineup_status === 'weird'"),
  M('acceptLineups: the status absent is named otherwise', "'status-absent'", "'absent'"),
  M('acceptLineups: a sheet about another event is kept', 'if (String(body.event_id) !== String(id)) return', 'if (false) return'),
  M('acceptLineups: the event id compared without text', 'String(body.event_id) !== String(id)', 'body.event_id !== id'),
  M('acceptLineups: only home starters required', "for (const side of ['home', 'away'])", "for (const side of ['home'])"),
  M('acceptLineups: an empty starters list is kept', '|| players.length === 0) return', ') return'),
  M('acceptLineups: starters that are not a list are kept', '!Array.isArray(players) || ', ''),
  M('acceptLineups: the starters count made up', 'starters.push(players.length)', 'starters.push(11)'),
  M('classifyStatus: any 2xx is a read', 'if (status === 200) return', 'if (status >= 200 && status < 300) return'),
  M('classifyStatus: a 401 does not stop', '[401, 402, 403, 429]', '[402, 403, 429]'),
  M('classifyStatus: a 402 does not stop', '[401, 402, 403, 429]', '[401, 403, 429]'),
  M('classifyStatus: a 403 does not stop', '[401, 402, 403, 429]', '[401, 402, 429]'),
  M('classifyStatus: a 429 does not stop', '[401, 402, 403, 429]', '[401, 402, 403]'),
  M('classifyStatus: a 400 is transient', 'status >= 400 && status < 500', 'status > 400 && status < 500'),
  M('classifyStatus: a 499 is transient', 'status >= 400 && status < 500', 'status >= 400 && status < 499'),
  M('classifyStatus: a client error is transient', "return 'terminal';", "return 'transient';"),
  M('verifyWritten: a missing key is not named', 'if (!size.has(w.key)) missing.push(w.key);\n    else if (size.get(w.key) !== w.bytes) sizeDiffers.push(w.key);', 'if (size.get(w.key) !== w.bytes) sizeDiffers.push(w.key);'),
  M('verifyWritten: a larger object passes', 'size.get(w.key) !== w.bytes', 'size.get(w.key) < w.bytes'),
  M('verifyWritten: the count is the listing', 'checked: written.length', 'checked: size.size'),
  M('constants: MAX_TRIES five', 'export const MAX_TRIES = 3;', 'export const MAX_TRIES = 5;'),
  M('constants: TRANSIENT_STREAK four', 'export const TRANSIENT_STREAK = 5;', 'export const TRANSIENT_STREAK = 4;'),
  M('constants: REFUSED_STREAK five hundred', 'export const REFUSED_STREAK = 50;', 'export const REFUSED_STREAK = 500;'),
  M('constants: MIN_STARTERS ten', 'export const MIN_STARTERS = 11;', 'export const MIN_STARTERS = 10;'),
  M('todoFrom: given up one try early', 'if (e && e.tries >= maxTries) { counts.refused++; continue; }', 'if (e && e.tries >= maxTries - 1) { counts.refused++; continue; }'),
  M('todoFrom: given up one try late', 'if (e && e.tries >= maxTries) { counts.refused++; continue; }', 'if (e && e.tries > maxTries) { counts.refused++; continue; }'),
  M('todoFrom: any ledger entry gives a match up', 'if (e && e.tries >= maxTries) { counts.refused++; continue; }', 'if (e) { counts.refused++; continue; }'),
  M('todoFrom: maxTries ignored for the default', 'maxTries = MAX_TRIES }', 'maxTries = 1 }'),
  M('acceptLineups: a partial sheet is kept', 'if (players.length < MIN_STARTERS) return { ok: false, reason: `thin:${side}:${players.length}` };', ''),
  M('acceptLineups: eleven starters is thin', 'players.length < MIN_STARTERS', 'players.length <= MIN_STARTERS'),
  M('acceptLineups: starters that are not objects are kept', "if (!players.every((p) => p !== null && typeof p === 'object' && !Array.isArray(p))) return { ok: false, reason: `side_malformed:${side}` };", ''),
  M('acceptLineups: a null starter is an object', 'p !== null && typeof p', 'typeof p'),
  M('acceptLineups: a list is a starter', "typeof p === 'object' && !Array.isArray(p)", "typeof p === 'object'"),
  M('addTry: counts two', '(prev && Number.isInteger(prev.tries) ? prev.tries : 0) + 1', '(prev && Number.isInteger(prev.tries) ? prev.tries : 0) + 2'),
  M('addTry: the first date moves', 'first: prev && prev.first ? prev.first : at', 'first: at'),
  M('addTry: the old reason is kept', 'return { reason, tries: (prev', 'return { reason: prev ? prev.reason : reason, tries: (prev'),
  M('addTry: a count that is not a number is used', '(prev && Number.isInteger(prev.tries) ? prev.tries : 0)', '((prev && prev.tries) || 0)'),
  M('isComplete: a stopped run is complete', 'if (r.stoppedBecause || r.fatal) return false;', 'if (r.fatal) return false;'),
  M('isComplete: a run that failed is complete', 'if (r.stoppedBecause || r.fatal) return false;', 'if (r.stoppedBecause) return false;'),
  M('isComplete: a missing written key is complete', 'r.verified.missing.length || ', ''),
  M('isComplete: a written key at another size is complete', ' || r.verified.sizeDiffers.length) return false;', ') return false;'),
  M('isComplete: nothing kept is complete', 'r.left.haveLineups > 0 && ', ''),
  M('isComplete: matches left to ask are complete', '&& r.left.todo === 0;', ';'),
  M('givenUpByReason: counts matches still being tried', 'if (e && e.tries >= maxTries) out[e.reason]', 'if (e) out[e.reason]'),
  M('rateHeaders: retry-after not read', '|retry-after', ''),
  M('rateHeaders: x-rate not read', '|x-rate', ''),
  M('rateHeaders: names kept as sent', 'out[k.toLowerCase()] = v', 'out[k] = v'),
  M('tallyStatus: the count does not go up', 'return { ...counts, [k]: had + 1 };', 'return { ...counts, [k]: 1 };'),
  M('tallyStatus: the other statuses are dropped', 'return { ...counts, [k]: had + 1 };', 'return { [k]: had + 1 };'),
  M('tallyStatus: the input is changed', 'return { ...counts, [k]: had + 1 };', 'counts[k] = had + 1; return counts;'),
  M('tallyStatus: a count that is not a number is kept', 'Object.hasOwn(counts, k) && Number.isInteger(counts[k]) ? counts[k] : 0', 'Object.hasOwn(counts, k) ? counts[k] : 0'),
  M('tallyRate: an answer with no header gets a new object', 'if (names.length === 0) return tally;', 'if (names.length === 0) return { ...tally };'),
  M('tallyRate: a header is never recorded', 'if (names.length === 0) return tally;', 'if (names.length >= 0) return tally;'),
  M('tallyRate: the status is ignored', 'const s = String(status);\n  const inner', "const s = '0';\n  const inner"),
  M('tallyRate: the count does not go up', '{ count: inner[n].count + 1, first: inner[n].first, last: v }', '{ count: 1, first: inner[n].first, last: v }'),
  M('tallyRate: the first value is overwritten', 'first: inner[n].first, last: v }', 'first: v, last: v }'),
  M('tallyRate: the last value is not taken', 'first: inner[n].first, last: v }', 'first: inner[n].first, last: inner[n].last }'),
  M('tallyRate: a long value is kept whole', 'String(rl[n]).slice(0, 120)', 'String(rl[n])'),
  M('tallyRate: the other statuses are dropped', 'return { ...tally, [s]: inner };', 'return { [s]: inner };'),
  M('tallyRate: the earlier tally is changed', 'const inner = { ...(Object.hasOwn(tally, s) ? tally[s] : {}) };', 'const inner = (Object.hasOwn(tally, s) ? tally[s] : {});'),
  M('median: nothing is not null', 'if (!a.length) return null;', ''),
  M('median: the lower middle', 'Math.floor(s.length / 2)', 'Math.floor((s.length - 1) / 2)'),
  M('median: sorted as text', '.sort((x, y) => x - y)', '.sort()'),
  M('median: the argument is reordered', '[...a]', 'a'),
];

const RUNNER_MUTANTS = [
  M('runner: BSD asked with the wrong auth word', '`Token ${process.env.BSD_API_TOKEN}`', '`Bearer ${process.env.BSD_API_TOKEN}`'),
  M('runner: the R2 write sent with the wrong auth word', '`Bearer ${process.env.CLOUDFLARE_API_TOKEN}`', '`Token ${process.env.CLOUDFLARE_API_TOKEN}`'),
  M('runner: a stop status does not stop', "if (kind === 'stop') return", 'if (false) return'),
  M('runner: a server error is read as a sheet', "if (kind === 'transient') {\n    report.transient++;", "if (false) {\n    report.transient++;"),
  M('runner: a client error is read as a sheet', "if (kind === 'terminal') return { kind: 'refused', reason: `http_${r.status}` };", ''),
  M('runner: the body is decoded loosely', '{ fatal: true }', '{ fatal: false }'),
  M('runner: the object is the decoded text, not the bytes', 'body: buf, signal: AbortSignal.timeout(PUT_TIMEOUT_MS)', 'body: new TextDecoder().decode(buf), signal: AbortSignal.timeout(PUT_TIMEOUT_MS)'),
  M('runner: a failed write is a write', 'if (!res.ok) return `R2 PUT', 'if (false) return `R2 PUT'),
  M('runner: a failed write does not stop the run', 'if (err) { report.stoppedBecause = err; return true; }', 'if (err) { report.stoppedBecause = err; return false; }'),
  M('runner: the size recorded is not the size sent', 'written.push({ key, bytes: buf.length });', 'written.push({ key, bytes: buf.length + 1 });'),
  M('runner: the bytes written are not counted', 'report.bytesWritten += buf.length;', ''),
  M('runner: verification reads nothing', 'report.verified = { ...verifyWritten(written, after.keys), unverified: false };', 'report.verified = { checked: 0, missing: [], sizeDiffers: [], unverified: false };'),
  M('runner: a failed second listing is called verified', 'sizeDiffers: [], unverified: true }', 'sizeDiffers: [], unverified: false }'),
  M('runner: a failed second listing does not stop the run', 'report.stoppedBecause = report.stoppedBecause || `verification listing failed', 'void `verification listing failed'),
  M('runner: a match with its lineups.json keeps its ledger entry', 'delete ledger[id];', ''),
  M('runner: a sheet does not make the answers before it tries', 'commitPending();                                    // BSD answered with a sheet', '                                                    // BSD answered with a sheet'),
  M('runner: a run that ends on its own counts nothing', 'if (!report.stoppedBecause) commitPending();', ''),
  M('runner: a run that stopped counts its answers', 'if (!report.stoppedBecause) commitPending();', 'commitPending();'),
  M('runner: five failures in a row do not end the run', 'if (transientStreak >= TRANSIENT_STREAK) {', 'if (false) {'),
  M('runner: the control is the oldest match, not the newest', '[...plan.todo].reverse().find((t) => !done.has(t.id))', '[...plan.todo].find((t) => !done.has(t.id))'),
  M('runner: the control is asked again later', 'if (!held) done.add(control.id);', ''),
  M('runner: a failed control does not stop the run', "if (c.kind === 'transient' || c.kind === 'stop') {", 'if (false) {'),
  M('runner: no held control', 'if (!control && heldLineups) {', 'if (false) {'),
  M('runner: fifty refusals do not end the run', "if (pending.filter((p) => p.kind === 'refused').length >= REFUSED_STREAK) {", 'if (false) {'),
  M('runner: fifty-one refusals end the run', "p.kind === 'refused').length >= REFUSED_STREAK", "p.kind === 'refused').length > REFUSED_STREAK"),
  M('runner: BSD answers are not counted by status', 'report.statusCounts = tallyStatus(report.statusCounts, r.status);', ''),
  M('runner: every answer is counted as a 200', 'tallyStatus(report.statusCounts, r.status)', 'tallyStatus(report.statusCounts, 200)'),
  M('runner: the rate-limit header is credited to a 200', 'tallyRate(report.rateLimitHeaders, r.status, r.headers)', 'tallyRate(report.rateLimitHeaders, 200, r.headers)'),
  M('runner: the rate-limit header is not tallied', 'const tallied = tallyRate(report.rateLimitHeaders, r.status, r.headers);', 'const tallied = report.rateLimitHeaders;'),
  M('runner: the tally is not kept', 'report.rateLimitHeaders = tallied;', ''),
  M('runner: answers with a header are not counted', 'if (tallied !== report.rateLimitHeaders) report.rateLimitAnswers++;', ''),
  M('runner: every answer counts as one with a header', 'if (tallied !== report.rateLimitHeaders) report.rateLimitAnswers++;', 'report.rateLimitAnswers++;'),
  M('runner: the denominator is left out of the coverage line', '; ${report.rateLimitAnswers} of ${answered} BSD answers carried a rate-limit-class header', ''),
  M('runner: the denominator counts asks, not answers', 'of ${answered} BSD answers', 'of ${report.asked} BSD answers'),
  M('runner: the console shows no status split', 'BSD answers by status ${JSON.stringify(report.statusCounts)}; rate-limit headers by status', 'rate-limit headers by status'),
  M('runner: the final report says partial', 'writeFiles(false);\nif (!dryRun && left', 'writeFiles(true);\nif (!dryRun && left'),
  M('runner: no periodic flush', 'if (report.asked % FLUSH_EVERY === 0) writeFiles(true);', ''),
  M('runner: a killed run is not handled', "process.on('SIGTERM', stopHandler('SIGTERM')); process.on('SIGINT', stopHandler('SIGINT'));", ''),
  M('runner: the marker is written again each run', 'if (!fs.existsSync(marker)) {', 'if (true) {'),
  M('runner: the marker needs no kept lineups', 'haveLineups: left.counts.haveLineups, ', 'haveLineups: 1, '),
  M('runner: the marker ignores what verification found', 'fatal: Boolean(fatal), verified: v,', 'fatal: Boolean(fatal), verified: { missing: [], sizeDiffers: [] },'),
  M('runner: DRY_RUN other than true or false runs', "if (process.env.DRY_RUN !== 'true' && process.env.DRY_RUN !== 'false') throw", 'if (false) throw'),
  M('runner: MAX_CALLS not a whole number', '!Number.isInteger(v) || ', ''),
  M('runner: MAX_CALLS of zero', 'v < 1 || ', ''),
  M('runner: MAX_CALLS over the limit', ' || v > 2000', ''),
  M('runner: a host that merely starts like a loopback address is a test server', "/^http:\\/\\/127\\.0\\.0\\.1:[0-9]+$/", "/^http:\\/\\/127\\.0\\.0\\.1:[0-9]+/"),
  M('runner: a ledger that does not read is an empty one', 'throw new Error(`${ledgerPath} exists and is not JSON', 'return {}; throw new Error(`${ledgerPath} exists and is not JSON'),
  M('runner: a ledger entry with no count is accepted', '!Number.isInteger(e.tries) || ', ''),
  M('runner: no time limit on BSD', 'signal: AbortSignal.timeout(BSD_TIMEOUT_MS),', ''),
  M('runner: sheets that are not 11 and 11 are not counted', 'if (a.starters[0] !== 11 || a.starters[1] !== 11) report.startersNot22++;', ''),
  M('runner: only the home side is counted for 11 and 11', 'a.starters[0] !== 11 || a.starters[1] !== 11', 'a.starters[0] !== 11'),
  M('runner: the cap is not reported', 'report.capReached = !report.stoppedBecause && slice.length >= maxCalls && plan.todo.length > maxCalls;', 'report.capReached = false;'),
  M('runner: the plan writes the ledger', "if (!dryRun) fs.writeFileSync(ledgerPath", 'if (true) fs.writeFileSync(ledgerPath'),
  M('runner: the cap is ignored', 'const slice = plan.todo.slice(0, maxCalls);', 'const slice = plan.todo;'),
];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bsd-lineups-backfill-mutate-'));
const sdir = path.join(tmp, 'scripts'), srcdir = path.join(tmp, 'src');   // the lib imports ../src/bsd-lineups.js, so the copies keep that layout
fs.mkdirSync(sdir); fs.mkdirSync(srcdir);
for (const f of [CHECK, RUNCHECK]) fs.copyFileSync(path.join(dir, f), path.join(sdir, f));
const fixtureDir = path.join(dir, '..', 'outbox');
const exec = (script, timeout) => {
  const r = spawnSync(process.execPath, [path.join(sdir, script)], { encoding: 'utf8', timeout, env: { ...process.env, FIXTURE_DIR: fixtureDir, RUNNER: path.join(sdir, RUNNER) } });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
};
/** Writes the copies, requires both to parse, runs the lib check, and (when asked, or when the lib check passed) the control-flow harness. */
function runWith(libText, runnerText, { runToo }, modText = mod) {
  fs.writeFileSync(path.join(sdir, LIB), libText);
  fs.writeFileSync(path.join(sdir, RUNNER), runnerText);
  fs.writeFileSync(path.join(srcdir, MOD), modText);
  for (const f of [path.join(sdir, LIB), path.join(sdir, RUNNER), path.join(srcdir, MOD)]) {
    const parse = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
    if (parse.status !== 0) return { invalid: true, detail: (parse.stderr || '').split('\n').slice(0, 3).join(' | ') };
  }
  const a = runToo === 'only' ? null : exec(CHECK, 30000);
  if (a && a.status !== 0) return { ...a, by: 'lib check' };
  const b = exec(RUNCHECK, 120000);
  return { ...b, by: 'control-flow harness', libCheck: a };
}
let bad = 0; const problems = [];
const clean = runWith(lib, runner, { runToo: 'both' });
const m1 = clean.invalid ? null : /^ok (\d+) assertions/m.exec(clean.libCheck ? clean.libCheck.out : '');
const m2 = clean.invalid ? null : /^ok (\d+) assertions/m.exec(clean.out);
if (clean.invalid || clean.status !== 0 || !clean.libCheck || clean.libCheck.status !== 0 || m1 === null || Number(m1[1]) < MIN_ASSERTIONS || m2 === null || Number(m2[1]) < MIN_RUN_ASSERTIONS) {
  bad++; problems.push(`CONTROL unmodified copies did not pass with at least ${MIN_ASSERTIONS} lib assertions and ${MIN_RUN_ASSERTIONS} control-flow assertions: ${clean.invalid ? clean.detail : `${clean.libCheck ? clean.libCheck.out.slice(-300) : ''} ${clean.out.slice(-300)}`}`);
}
const commentLib = runWith(`${lib}\n// harmless\n`, runner, { runToo: 'both' });
if (commentLib.invalid || commentLib.status !== 0 || (commentLib.libCheck && commentLib.libCheck.status !== 0)) { bad++; problems.push('CONTROL a comment-only change to the lib turned a check red'); }
const commentMod = runWith(lib, runner, { runToo: 'both' }, `${mod}\n// harmless\n`);
if (commentMod.invalid || commentMod.status !== 0 || (commentMod.libCheck && commentMod.libCheck.status !== 0)) { bad++; problems.push('CONTROL a comment-only change to src/bsd-lineups.js turned a check red'); }
const commentRunner = runWith(lib, `${runner}\n// harmless\n`, { runToo: 'only' });
if (commentRunner.invalid || commentRunner.status !== 0) { bad++; problems.push('CONTROL a comment-only change to the runner turned the control-flow harness red'); }
let caught = 0;
const each = (list, target) => {
  for (const mu of list) {
    // a rule that moved to src/bsd-lineups.js is found there; every anchor must occur exactly once across the lib and the module together
    const inLib = target === 'lib' ? lib.split(mu.anchor).length - 1 : 0, inMod = target === 'lib' ? mod.split(mu.anchor).length - 1 : 0;
    const where = target === 'runner' ? 'runner' : inMod === 1 && inLib === 0 ? 'mod' : 'lib';
    const text = where === 'runner' ? runner : where === 'mod' ? mod : lib;
    const count = target === 'runner' ? text.split(mu.anchor).length - 1 : inLib + inMod;
    if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times, not once`); process.exit(2); }
    const mutated = text.replace(mu.anchor, () => mu.replacement);
    if (mutated === text) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
    const r = where === 'mod' ? runWith(lib, runner, { runToo: 'both' }, mutated) : where === 'lib' ? runWith(mutated, runner, { runToo: 'both' }) : runWith(lib, mutated, { runToo: 'only' });
    if (r.invalid) { console.error(`mutant "${mu.name}" does not parse: ${r.detail}`); process.exit(2); }
    if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}  [${r.by}]`); }
    else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
  }
};
each(MUTANTS, 'lib');
each(RUNNER_MUTANTS, 'runner');
const total = MUTANTS.length + RUNNER_MUTANTS.length;
console.log(`\n${caught} of ${total} mutations caught (${MUTANTS.length} in the lib, ${RUNNER_MUTANTS.length} in the runner); controls ${clean.status === 0 && commentLib.status === 0 && commentRunner.status === 0 ? 'ok' : 'FAILED'}; ${MIN_ASSERTIONS} lib and ${MIN_RUN_ASSERTIONS} control-flow assertions required of the clean copies`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
