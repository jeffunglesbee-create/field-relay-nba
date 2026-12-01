#!/usr/bin/env node
// competitionNote and its call sites (CC-CMD-2026-12-01-game-note-from-espn-competition-notes).
// Cases A-G drive the REAL src/competition-note.js with the real ESPN shapes read on 2026-12-01 (outbox/nba-cup-note-probe-20261201T1402.json): a Group Play event, a Quarterfinals
// event, an ordinary date's `notes: []`. Case W reads src/index.js: both ESPN walks (the live board and yesterday's finals) compute the note with `competitionNote(label, comp)`, and
// ALL THREE /archive/game bodies send `note: gm.note || null`.
// Coverage (Rule 91) is printed with the result. Not checked: a deployed write, the D1 column (the done condition's own probe reads it).
//   node scripts/check-competition-note.mjs            # self-test
//   node scripts/check-competition-note.mjs --mutate   # Rule 90: every mutation must turn the check red
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODULE = process.env.NOTE_MODULE || path.resolve(HERE, '../src/competition-note.js');
const INDEX_SRC = process.env.NOTE_INDEX_SRC ? process.env.NOTE_INDEX_SRC : path.resolve(HERE, '../src/index.js');
const { competitionNote } = await import(pathToFileURL(MODULE).href);

const comp = notes => ({ notes, type: { id: '1', abbreviation: 'STD' } });
const CUP_GROUP = comp([{ type: 'event', headline: 'NBA Cup - Group Play' }]);
const CUP_QF = comp([{ type: 'event', headline: 'NBA Cup - Quarterfinals' }]);
const ORDINARY = comp([]);

const cases = [
  ['A a Cup group game carries its headline', () => competitionNote('NBA', CUP_GROUP) === 'NBA Cup - Group Play'],
  ['B a Cup quarterfinal carries its headline', () => competitionNote('NBA', CUP_QF) === 'NBA Cup - Quarterfinals'],
  ['C an ordinary date (notes: []) has no note', () => competitionNote('NBA', ORDINARY) === null],
  ['D a missing competition or missing notes is null and never throws', () => competitionNote('NBA', null) === null && competitionNote('NBA', undefined) === null && competitionNote('NBA', {}) === null && competitionNote('NBA', { notes: 'x' }) === null],
  ['E a blank headline is null, not an empty string', () => competitionNote('NBA', comp([{ headline: '   ' }])) === null && competitionNote('NBA', comp([{ headline: '' }])) === null],
  ['F another league never gets a note (a soccer advancement headline must not become a tournament marker)', () => competitionNote('MLS', comp([{ headline: 'Round of 16' }])) === null && competitionNote('FIFA World Cup', CUP_GROUP) === null && competitionNote('WNBA', CUP_GROUP) === null],
  ['G a headline that is not a string is null', () => competitionNote('NBA', comp([{ headline: 42 }])) === null && competitionNote('NBA', comp([{}])) === null],
  ['H the headline is trimmed', () => competitionNote('NBA', comp([{ headline: '  NBA Cup - Group Play ' }])) === 'NBA Cup - Group Play'],
];

const wiring = src => {
  const calls = (src.match(/note: competitionNote\(label, comp\),/g) || []).length;
  const posts = (src.match(/note: gm\.note \|\| null,/g) || []).length;
  const imported = /import \{ competitionNote \} from '\.\/competition-note\.js';/.test(src);
  return { ok: calls === 2 && posts === 3 && imported, calls, posts, imported };
};
cases.push(['W the call sites: imported, 2 note computations (live board, yesterday), 3 /archive/game bodies send it', () => wiring(readFileSync(INDEX_SRC, 'utf8')).ok]);

const run = () => {
  let bad = 0;
  for (const [name, fn] of cases) {
    let ok = false;
    try { ok = fn() === true; } catch (e) { ok = false; }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
    if (!ok) bad++;
  }
  console.log(`checked ${cases.length} cases (${cases.map(c => c[0][0]).join('')}); ${bad} failed`);
  return bad;
};

if (process.argv.includes('--mutate')) {
  const modSrc = readFileSync(MODULE, 'utf8'), idxSrc = readFileSync(INDEX_SRC, 'utf8');
  const mutations = [
    ['module: any league gets a note', 'module', "if (label !== 'NBA') return null;", ''],
    ['module: the headline is not trimmed', 'module', 'const trimmed = headline.trim();', 'const trimmed = headline;'],
    ['module: a blank headline is an empty string', 'module', "return trimmed === '' ? null : trimmed;", 'return trimmed;'],
    ['module: the second note is read instead of the first', 'module', 'comp.notes[0] ? comp.notes[0].headline : null', 'comp.notes[1] ? comp.notes[1].headline : null'],
    ['module: a non-string headline passes through', 'module', "if (typeof headline !== 'string') return null;", ''],
    ['index: the live board stops computing the note', 'index', 'note: competitionNote(label, comp),\n              ...mlsIds', 'note: null,\n              ...mlsIds'],
    // the three bodies are textually identical: the first one found is broken, the other two left (so the check must count, not just look)
    ['index: ONE of the three /archive/game bodies stops sending it', 'index', 'note: gm.note || null,\n', '', 3],
    ['index: the yesterday walk stops computing the note', 'index', 'note: competitionNote(label, comp),\n              homeScore: home?.score ?? null,', 'note: null,\n              homeScore: home?.score ?? null,'],
  ];
  let notCaught = 0;
  for (const [name, which, find, replace, expected = 1] of mutations) {
    const base = which === 'module' ? modSrc : idxSrc;
    const n = base.split(find).length - 1;
    if (n !== expected) { console.log(`ANCHOR  ${name}: ${n} occurrences (wanted ${expected}), not applied`); notCaught++; continue; }   // a mutation that did not apply is not a pass
    const tmp = path.resolve(HERE, `.mut-note-${process.pid}.${which === 'module' ? 'js' : 'txt'}`);
    writeFileSync(tmp, base.replace(find, replace));
    const env = { ...process.env, ...(which === 'module' ? { NOTE_MODULE: tmp } : { NOTE_INDEX_SRC: tmp }) };
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env, encoding: 'utf8' });
    unlinkSync(tmp);
    const caught = r.status !== 0;
    console.log(`${caught ? 'CAUGHT' : 'NOT CAUGHT'}  ${name}`);
    if (!caught) notCaught++;
  }
  console.log(`${mutations.length - notCaught} of ${mutations.length} mutations caught`);
  process.exit(notCaught === 0 ? 0 : 1);
}
process.exit(run() === 0 ? 0 : 1);
