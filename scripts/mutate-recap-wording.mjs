#!/usr/bin/env node
// Rule 90 for scripts/check-recap-wording.mjs: each rule is broken on purpose in a copy of src/ (the tracked files are never
// written) and the check must turn red. Every anchor must occur exactly once, so a mutant that changes nothing is a failure.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = path.join(root, 'scripts', 'check-recap-wording.mjs');
const Q = 'journalism-quality.js', IX = 'index.js', PR = 'prompt-record.js';
const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const NOUN = "started && rule.startsWith(TIME_RULE_PREFIX)\n    ? startedTimeRule(rule, cls === 'soccer' ? 'match' : 'game', cls === 'hockey' && playoff === false)";
const MUTANTS = [
  // which games are playoff games
  M(Q, 'a regular-season game is read as a playoff game', "return m ? m[1] === '03' : null;", "return m ? m[1] !== '01' : null;"),
  M(Q, 'an id that is not an NHL id is read as a regular-season game', "return m ? m[1] === '03' : null;", "return m ? m[1] === '03' : false;"),
  // the voice exemplars
  M(Q, 'a regular-season NHL writer keeps the playoff exemplars', '.filter(s => !(regularHockey && (s.playoff || s.exemplarHeader)))', '.filter(() => true)'),
  M(Q, 'the post-match heading is left with nothing under it', '.filter(s => !(regularHockey && (s.playoff || s.exemplarHeader)))', '.filter(s => !(regularHockey && s.playoff))'),
  M(Q, 'the first hockey exemplar is not marked as a playoff game', "{ sport: 'hockey', playoff: true, lines: [\n    '',\n    '— Exemplar C", "{ sport: 'hockey', lines: [\n    '',\n    '— Exemplar C"),
  M(Q, 'the second hockey exemplar is not marked as a playoff game', "{ sport: 'hockey', playoff: true, lines: [\n    '',\n    '— Exemplar G", "{ sport: 'hockey', lines: [\n    '',\n    '— Exemplar G"),
  M(Q, 'a writer that does not say which kind of game loses them too', "const regularHockey = cls === 'hockey' && playoff === false;", "const regularHockey = cls === 'hockey' && playoff !== true;"),
  // the time-period rule of a started game
  M(Q, '"this season" is still offered once a game has started', 'const offered = rule.replace(SEASON_OFFER, `"in this ${noun}", `);', 'const offered = rule;'),
  M(Q, 'the rule no longer says which window is which', ' This ${noun} has started: a number from it takes "in this ${noun}" and never "this season".', ''),
  M(Q, '"this series" is offered to a regular-season NHL writer', "return `${noSeries ? offered.replace(SERIES_OFFER, '') : offered} This", 'return `${offered} This'),
  M(Q, 'soccer is told "game"', NOUN, NOUN.replace("cls === 'soccer' ? 'match' : 'game'", "'game'")),
  M(Q, 'a game not started gets the started rule', NOUN, NOUN.replace('started && rule', 'rule')),
  M(Q, 'the leak check does not know the started lines', 'out.push(startedTimeRule(v, noun, noSeries));', 'out.push(v);'),
  M(PR, 'the prompt record does not know the started blocks', "const sp = proseStyleFor(label, { started: true, playoff }); if (sp) byText.set(sp, 'style');", ''),
  M(PR, 'the prompt record does not know the regular-season voice block', "const sv = voiceRegisterFor(label, { playoff }); if (sv) byText.set(sv, 'voice');", ''),
  // the writers
  M(IX, 'the NHL result writer asks every game about the series', "${_playoff ? 'series or standings' : 'standings'}", 'series or standings'),
  M(IX, 'the NHL result writer takes every game for a playoff game', 'const _playoff = nhlPlayoffById(g.nhleGameId) === true;', 'const _playoff = true;'),
  M(IX, 'the NHL result writer takes no game for a playoff game', 'const _playoff = nhlPlayoffById(g.nhleGameId) === true;', 'const _playoff = false;'),
  M(IX, 'the NHL result writer does not pass it to the voice', "voiceRegisterFor('NHL', { playoff: _playoff }),", "voiceRegisterFor('NHL'),"),
  M(IX, 'the game-complete writer does not pass it to the voice', "voiceRegisterFor(sportLabel, { playoff }),  // sport-gated exemplars", 'voiceRegisterFor(sportLabel),  // sport-gated exemplars'),
  M(IX, 'the game-complete writer does not say its game has started', 'proseStyleFor(sportLabel, { started: true, playoff }),', 'proseStyleFor(sportLabel),'),
  M(IX, 'the game-complete writer is not given the game id', 'buildGameCompletePrompt({ sport, gameId, home, away, homeScore, awayScore, debriefCtx, sportContext });', 'buildGameCompletePrompt({ sport, home, away, homeScore, awayScore, debriefCtx, sportContext });'),
  M(IX, 'the cron writer treats every game as not started', "started: comp.status?.type?.state === 'in' || comp.status?.type?.state === 'post',", 'started: false,'),
  M(IX, 'the cron writer treats a game in play as not started', "started: comp.status?.type?.state === 'in' || comp.status?.type?.state === 'post',", "started: comp.status?.type?.state === 'post',"),
  M(IX, 'the cron writer treats every game as started', "started: comp.status?.type?.state === 'in' || comp.status?.type?.state === 'post',", 'started: true,'),
  M(IX, 'the cron writer does not say the game is not a playoff game', "comp.status?.type?.state === 'post', playoff: isPlayoff }),", "comp.status?.type?.state === 'post' }),"),
];

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-recap-wording-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
fs.writeFileSync(path.join(TMP, 'package.json'), '{"type":"module"}\n');
const SRC = path.join(TMP, 'src');
fs.cpSync(path.join(root, 'src'), SRC, { recursive: true });
const run = () => spawnSync(process.execPath, ['--no-warnings', CHECK, '--src', SRC], { cwd: root, encoding: 'utf8', timeout: 120000 });

let bad = 0, caught = 0;
const clean = run();
if (clean.status !== 0) { console.log(`positive control: the unmutated copy FAILED\n${clean.stdout}${clean.stderr}`.slice(0, 600)); process.exit(1); }
console.log(`positive control: the unmutated copy passes (${clean.stdout.trim().split('\n')[0]})`);
for (const mu of MUTANTS) {
  const file = path.join(SRC, mu.file);
  const original = fs.readFileSync(file, 'latin1');
  const anchor = Buffer.from(mu.anchor, 'utf8').toString('latin1');
  const n = original.split(anchor).length - 1;
  if (n !== 1) { bad++; console.log(`ANCHOR ${mu.name}: occurs ${n} times`); continue; }
  fs.writeFileSync(file, original.replace(anchor, () => Buffer.from(mu.replacement, 'utf8').toString('latin1')), 'latin1');
  const r = run();
  fs.writeFileSync(file, original, 'latin1');
  if (r.error?.code === 'ETIMEDOUT') { bad++; console.log(`TIMED OUT ${mu.name}`); }
  else if (r.status === 0) { bad++; console.log(`NOT CAUGHT ${mu.name}`); }
  else if (!/^FAIL /m.test(r.stdout)) { bad++; console.log(`BROKE ${mu.name}: the check did not reach a row\n${r.stderr.slice(0, 200)}`); }
  else caught++;
}
console.log(`${caught} of ${MUTANTS.length} mutants caught${bad ? `; ${bad} problem(s)` : ''}`);
process.exit(bad ? 1 : 0);
