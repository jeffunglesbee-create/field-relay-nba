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
const { competitionNote, headlineNote } = await import(pathToFileURL(MODULE).href);
const CBB_ARCHIVE_SRC = process.env.NOTE_CBB_SRC ? process.env.NOTE_CBB_SRC : path.resolve(HERE, '../src/cbb-archive.js');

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
  ['I CFB (2026-12-03) carries its headline, on the real probe: all 42 events with notes read back exactly, and the 161 others (the 160 events of the three regular-season control dates, and Army v Navy) are null', () => probe('cfb', 'CFB', competitionNote)],
  ['J college basketball takes headlineNote: all 389 events with notes read back exactly and the 528 without are null', () => probe('cbb', null, (_l, c) => headlineNote(c))],
  ['K only the exact label CFB is noted: cfb, College Football, CBB, NFL, EPL and an unlabelled call get null', () => ['cfb', 'College Football', 'CBB', 'NFL', 'EPL', 'MLS', undefined, null, ''].every(l => competitionNote(l, comp([{ headline: 'Pop-Tarts Bowl' }])) === null)],
  ['L the CFB case is the same function as the NBA case (a trimmed headline, null when blank, null when missing)', () => competitionNote('CFB', comp([{ headline: ' Pop-Tarts Bowl ' }])) === 'Pop-Tarts Bowl' && competitionNote('CFB', comp([{ headline: ' ' }])) === null && competitionNote('CFB', null) === null],
  ['M headlineNote is the same reading without a label', () => headlineNote(CUP_GROUP) === 'NBA Cup - Group Play' && headlineNote(ORDINARY) === null && headlineNote(null) === null && headlineNote(comp([{ headline: 7 }])) === null],
];

// The probe's real ESPN events (outbox/college-notes-probe-20261203T1722.json, run 47161471564): each event keeps its `notes` array as ESPN sent it.
function probe(league, label, fn) {
  const art = JSON.parse(readFileSync(path.resolve(HERE, '../outbox/college-notes-probe-20261203T1722.json'), 'utf8'));
  let withNotes = 0, without = 0, wrong = 0;
  for (const day of Object.values(art.leagues[league])) {
    for (const ev of day.events || []) {
      const c = { notes: ev.notes };
      const got = fn(label, c);
      const want = Array.isArray(ev.notes) && ev.notes[0] && typeof ev.notes[0].headline === 'string' && ev.notes[0].headline.trim() !== '' ? ev.notes[0].headline.trim() : null;
      if (got !== want) wrong++;
      if (want !== null) withNotes++; else without++;
    }
  }
  const expected = league === 'cfb' ? [42, 161] : [389, 528];
  return wrong === 0 && withNotes === expected[0] && without === expected[1];
}

// The yesterday sweep is src/archive-finalize.js since 2026-12-21 (docs/CC-CMD-2026-12-21-finalize-single-source.md): its note computation and its body are read there, and src/index.js hands it `competitionNote` as `noteOf`.
const wiring = (src, mod) => {
  const calls = (src.match(/note: competitionNote\(label, comp\),/g) || []).length + (mod.match(/note: deps\.noteOf\(label, comp\),/g) || []).length;
  const handed = (src.match(/noteOf: competitionNote,/g) || []).length;
  const posts = (src.match(/note: gm\.note \|\| null,/g) || []).length + (mod.match(/note: gm\.note \|\| null,/g) || []).length;
  const imported = /import \{ competitionNote \} from '\.\/competition-note\.js';/.test(src);
  return { ok: calls === 2 && handed === 1 && posts === 3 && imported, calls, handed, posts, imported };
};
const cbbWiring = src => /import \{ headlineNote \} from '\.\/competition-note\.js';/.test(src) && /note: headlineNote\(comp\),/.test(src);
cases.push(['W the call sites: imported, 2 note computations (live board in src/index.js, yesterday sweep in src/archive-finalize.js, handed competitionNote), 3 /archive/game bodies send it', () => wiring(readFileSync(INDEX_SRC, 'utf8'), readFileSync(process.env.NOTE_FINALIZE_SRC ? process.env.NOTE_FINALIZE_SRC : new URL('../src/archive-finalize.js', import.meta.url), 'utf8')).ok]);
cases.push(['X the cbb archive row takes its note from headlineNote(comp) (src/cbb-archive.js), imported from competition-note.js', () => cbbWiring(readFileSync(CBB_ARCHIVE_SRC, 'utf8'))]);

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
  const modSrc = readFileSync(MODULE, 'utf8'), idxSrc = readFileSync(INDEX_SRC, 'utf8'), cbbSrc = readFileSync(CBB_ARCHIVE_SRC, 'utf8');
  const finSrc = readFileSync(new URL('../src/archive-finalize.js', import.meta.url), 'utf8');   // the yesterday sweep, since 2026-12-21
  const mutations = [
    ['module: any league gets a note', 'module', "if (!NOTED_LABELS.has(label)) return null;", ''],
    ['module: CFB gets no note', 'module', "new Set(['NBA', 'CFB'])", "new Set(['NBA'])"],
    ['module: the NBA gets no note', 'module', "new Set(['NBA', 'CFB'])", "new Set(['CFB'])"],
    ['module: EPL gets a note', 'module', "new Set(['NBA', 'CFB'])", "new Set(['NBA', 'CFB', 'EPL'])"],
    ['module: headlineNote reads the second note', 'module', 'comp.notes[0] ? comp.notes[0].headline : null;\n  if (typeof headline', 'comp.notes[1] ? comp.notes[1].headline : null;\n  if (typeof headline'],
    ['cbb archive: the row stops taking the note', 'cbb', 'note: headlineNote(comp),', 'note: null,'],
    ['module: the headline is not trimmed', 'module', 'const trimmed = headline.trim();', 'const trimmed = headline;'],
    ['module: a blank headline is an empty string', 'module', "return trimmed === '' ? null : trimmed;", 'return trimmed;'],
    ['module: a non-string headline passes through', 'module', "if (typeof headline !== 'string') return null;", ''],
    ['index: the live board stops computing the note', 'index', 'note: competitionNote(label, comp),\n              ...mlsIds', 'note: null,\n              ...mlsIds'],
    // the three bodies (two in src/index.js, one in src/archive-finalize.js) are textually identical: the first one found is broken, the others left (so the check must count, not just look)
    ['index: ONE of the two /archive/game bodies in src/index.js stops sending it', 'index', 'note: gm.note || null,\n', '', 2],
    ['finalize: the yesterday body stops sending it', 'finalize', 'note: gm.note || null,\n', ''],
    ['finalize: the yesterday walk stops computing the note', 'finalize', 'note: deps.noteOf(label, comp),', 'note: null,'],
    ['index: the yesterday walk is no longer handed competitionNote', 'index', 'noteOf: competitionNote,', 'noteOf: () => null,'],
  ];
  let notCaught = 0;
  for (const [name, which, find, replace, expected = 1] of mutations) {
    const base = which === 'module' ? modSrc : which === 'cbb' ? cbbSrc : which === 'finalize' ? finSrc : idxSrc;
    const n = base.split(find).length - 1;
    if (n !== expected) { console.log(`ANCHOR  ${name}: ${n} occurrences (wanted ${expected}), not applied`); notCaught++; continue; }   // a mutation that did not apply is not a pass
    const tmp = path.resolve(HERE, `.mut-note-${process.pid}.${which === 'module' ? 'js' : 'txt'}`);   // (a finalize mutant is run from the same temp path)
    writeFileSync(tmp, base.replace(find, replace));
    const env = { ...process.env, ...(which === 'module' ? { NOTE_MODULE: tmp } : which === 'cbb' ? { NOTE_CBB_SRC: tmp } : which === 'finalize' ? { NOTE_FINALIZE_SRC: tmp } : { NOTE_INDEX_SRC: tmp }) };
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
