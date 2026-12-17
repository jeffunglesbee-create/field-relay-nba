#!/usr/bin/env node
// Mutation harness for scripts/check-game-brief-finality-forwarded.mjs (CLAUDE.md Rule 90).
// Each mutant is a broken copy of ONE tracked file (src/journalism-quality.js or src/index.js), written to a
// temp directory -- the tracked files are never written -- and run through the check with --quality / --source;
// it must turn the check red. The harness distrusts itself first: every anchor must occur exactly once, every
// mutant must differ from the source, and the unmodified copies and comment-only copies must pass with at least
// MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a failure of the harness, not a pass.
//
// EQUIVALENT (not mutated, with the reason): the era entry's `from` timestamp and the wording of `measuredEffect`
// (scripts/check-scoring-era-recorded.mjs owns the era's shape; this check only requires that the era names the
// helper); the console `note:` line at the end of the check (it asserts nothing).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 38;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-game-brief-finality-forwarded.mjs');
const FILES = {
  quality: { rel: 'src/journalism-quality.js', flag: '--quality' },
  index: { rel: 'src/index.js', flag: '--source' },
};
const text = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, fs.readFileSync(path.join(root, f.rel), 'utf8')]));

const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const A = (name, append) => ({ file: 'index', name, anchor: null, append }); // a statement added at the end of src/index.js
const WC26_SEND = '                isFinal: true,\n                home: homeName,';
const NHL_SEND = '                                    isFinal:     true,\n                                    home, away, homeScore, awayScore,';
const COMPLETE_SEND = "                        isFinal:     true,\n                        enqueuedAt:  Date.now(),\n                        source:      'completion-trigger',";
const TRUE_LINE = 'if (job.isFinal === true) game.finalizedAt = true;';
const FALSE_LINE = 'else if (job.isFinal === false) game.finalizedAt = null;';
const GAME_LINE = 'const game = { home: job.home, away: job.away, homeScore: job.homeScore, awayScore: job.awayScore };';
const CHAIN_END = '  const finalScore = await scoreProse(text, { sport, game, matchupNote });';
const CALL = 'game: gameFromBriefJob(job),';
const MUTANTS = [
  // the helper's mapping
  M('quality', 'isFinal true is mapped to not-final', TRUE_LINE, 'if (job.isFinal === true) game.finalizedAt = null;'),
  M('quality', 'isFinal false is mapped to final', FALSE_LINE, 'else if (job.isFinal === false) game.finalizedAt = true;'),
  M('quality', 'an unsent isFinal collapses into not-final', FALSE_LINE, 'else game.finalizedAt = null;'),
  M('quality', 'an unsent isFinal collapses into final', TRUE_LINE, 'if (job.isFinal !== false) game.finalizedAt = true;'),
  M('quality', 'any truthy isFinal counts as final (the string "true", 1)', TRUE_LINE, 'if (job.isFinal) game.finalizedAt = true;'),
  M('quality', 'the forward is removed altogether', `${TRUE_LINE}\n  ${FALSE_LINE}`, ''),
  M('quality', 'a made-up timestamp stands in for the flag', TRUE_LINE, 'if (job.isFinal === true) game.finalizedAt = new Date().toISOString();'),
  M('quality', 'a job with no teams no longer gives null', 'if (!job || !job.home || !job.away) return null;', 'if (!job) return null;'),
  M('quality', 'the home score is replaced by the away score', GAME_LINE, 'const game = { home: job.home, away: job.away, homeScore: job.awayScore, awayScore: job.awayScore };'),
  M('quality', 'the away score is replaced by the home score', GAME_LINE, 'const game = { home: job.home, away: job.away, homeScore: job.homeScore, awayScore: job.homeScore };'),
  // the scorer stops listening (the 39-day scoreThreshold shape)
  M('quality', 'scoreProse stops reading finalizedAt', 'opts.game ? (opts.game.finalizedAt ? true : (opts.game.finalizedAt === null ? false : null)) : null);', 'null);'),
  // something other than the scorer starts reading the fact
  M('quality', 'the chain adds a layer when the game is final', CHAIN_END, `  if (game && game.finalizedAt === true) layers_fired.push('final-aware');\n${CHAIN_END}`),
  M('quality', 'the chain rewrites the text when the game is live', CHAIN_END, `  if (game && game.finalizedAt === null) text = text + ' Live.';\n${CHAIN_END}`),
  M('quality', 'the chain counts a retry when the game is final', CHAIN_END, `  if (game && game.finalizedAt === true) retries++;\n${CHAIN_END}`),
  M('quality', 'the chain makes an extra proxy call when the game is live', CHAIN_END, `  if (game && game.finalizedAt === null) await callProxy(prompt);\n${CHAIN_END}`),
  // the record
  M('quality', 'the era entry stops naming the helper', 'is now forwarded from job.isFinal (gameFromBriefJob), where', 'is now forwarded from job.isFinal, where'),
  // the wiring in src/index.js
  M('index', 'the call site goes back to the inline literal', CALL, 'game: (job.home && job.away) ? { home: job.home, away: job.away, homeScore: job.homeScore, awayScore: job.awayScore } : null,'),
  M('index', 'the call site hands the helper a copy with isFinal erased', CALL, 'game: gameFromBriefJob({ ...job, isFinal: undefined }),'),
  M('index', 'the call site passes no game at all', CALL, 'game: null,'),
  M('index', 'the import is dropped', '  gameFromBriefJob,\n  scoreProse as jqScoreProse,', '  scoreProse as jqScoreProse,'),
  // ask A0b: the enqueue sites. Each anchor is the new line plus the line after it, because `isFinal: true,` occurs three times.
  M('index', 'the WC26 result enqueue drops isFinal', WC26_SEND, '                home: homeName,'),
  M('index', 'the WC26 result enqueue sends false', WC26_SEND, '                isFinal: false,\n                home: homeName,'),
  M('index', 'the NHL result enqueue drops isFinal', NHL_SEND, '                                    home, away, homeScore, awayScore,'),
  M('index', 'the NHL result enqueue sends the string "true"', NHL_SEND, "                                    isFinal:     'true',\n                                    home, away, homeScore, awayScore,"),
  M('index', 'the game-complete enqueue drops isFinal', COMPLETE_SEND, COMPLETE_SEND.replace(/ +isFinal: +true,\n/, '')),
  M('index', 'the game-complete enqueue derives it from the score', COMPLETE_SEND, COMPLETE_SEND.replace('isFinal:     true,', 'isFinal:     homeScore != null,')),
  M('index', 'the 15-minute cycle stops sending isFinal', '              isFinal:    !!comp.status?.type?.completed,\n', ''),
  A('a sixth game-brief enqueue appears', "\nawait env.JOURNALISM_QUEUE.send({ type: 'game-brief', prompt: 'x', sport: 'mlb', home: 'a', away: 'b' });\n"),
  M('quality', 'era 8 stops naming the three sites', 'the WC26 result, the NHL result and /journalism/game-complete jobs now carry isFinal: true', 'some jobs now carry isFinal: true'),
  M('quality', 'era 8 is numbered 9', '    era: 8,\n    from:', '    era: 9,\n    from:'),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-finality-fwd-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
function runWith(which, body) {
  const f = path.join(TMP, `${which}.mutant.js`);
  fs.writeFileSync(f, body);
  const r = spawnSync(process.execPath, [CHECK, FILES[which].flag, f, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
for (const which of Object.keys(FILES)) {
  const clean = runWith(which, text[which]);
  const m = /^ok (\d+) assertions/m.exec(clean.out);
  if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified ${which} copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 300)}`); }
  const comment = runWith(which, `${text[which]}\n// harmless\n`);
  if (comment.status !== 0) { bad++; problems.push(`CONTROL a comment-only change to ${which} turned the check red`); }
}
let caught = 0;
for (const mu of MUTANTS) {
  const src = text[mu.file];
  let mutated;
  if (mu.anchor === null) {
    if (typeof mu.append !== 'string') { console.error(`mutant "${mu.name}" has neither an anchor nor an append`); process.exit(2); }
    mutated = src + mu.append;
  } else {
    const count = src.split(mu.anchor).length - 1;
    if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times in ${FILES[mu.file].rel}, not once`); process.exit(2); }
    const at = src.indexOf(mu.anchor);
    mutated = src.slice(0, at) + mu.replacement + src.slice(at + mu.anchor.length);
  }
  if (mutated === src) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = runWith(mu.file, mutated);
  const failed = (/^FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}\n           by: ${failed.slice(0, 110)}`); }
  else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught; controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of each clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
