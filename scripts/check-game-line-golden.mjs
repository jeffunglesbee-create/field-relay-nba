#!/usr/bin/env node
// Does buildGameLine still write, byte for byte, the lines it wrote for real scoreboard events?
//
// Task 0 of section 8 of field-laboratory docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md: the line is about to be
// rebuilt from GIO's facts, and its text is read by the prompts and matched by the context blocks, so every variant
// of it is pinned first. game-line-leaders-golden.json (check-figure-window-record.mjs) pins NBA and NHL; this one
// pins the other sports and the parts of the line those two never print.
//
// The fixture holds real ESPN events, cut down to the fields below, and the line the function wrote for each
// BEFORE the rebuild. The expected lines are never regenerated to make this pass. One deliberate change since (2026-12-23, owner-approved): the goal and red
// card segments name the team and leave shootout kicks out; a second reader rewrote those segments only (the fixture's `about.teams`).
//
// GAME_LINE_SRC points at a directory holding another game-line.js (scripts/mutate-game-line-golden.mjs).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const here = path.dirname(fileURLToPath(import.meta.url));

const FAMILY = { NBA: 'basketball', WNBA: 'basketball', NFL: 'football', CFB: 'football', NHL: 'hockey', MLB: 'baseball', 'PGA Tour': 'golf' };
export const familyOf = label => FAMILY[label] ?? 'soccer';

export const LABELS = [
  'NBA', 'NFL', 'NHL', 'MLB', 'WNBA', 'CFB', 'EPL', 'MLS', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1', 'EFL Cup', 'EFL Trophy',
  'EFL Championship', 'EFL League One', 'EFL League Two', 'FA Cup', 'UEFA Champions League', 'UEFA Europa League',
  'UEFA Europa Conference League', 'UEFA Champions League Qualifying', 'UEFA Europa League Qualifying',
  'UEFA Europa Conference League Qualifying', 'FIFA World Cup',
];

// One entry per part of the line. `line` is what buildGameLine wrote, `comp` the event's competition.
const FEATURES = {
  'record:season': (l) => / season[,)]/.test(l),
  'record:home': (l) => / home[,)]/.test(l),
  'record:road': (l) => / road[,)]/.test(l),
  'record:both-splits': (l, c, label) => label === 'NBA' && / home, [\d-]+ road\)| road, [\d-]+ home\)/.test(l),
  'record:conference': (l) => / conf\)/.test(l),
  'rank': (l) => /(^|[@v] )#\d+ /.test(l),
  'live': (l) => / · Live: /.test(l),
  'live:down-and-distance': (l, c) => c.status?.type?.state === 'in' && Boolean(c.situation?.downDistanceText),
  'live:red-zone': (l) => / \[red zone\]/.test(l),
  'live:count-and-outs': (l) => /Live: .*\d out, \d-\d count/.test(l),
  'live:runners': (l) => /Live: .*on (1st|2nd|3rd)/.test(l),
  'live:last-play': (l) => / Last play: /.test(l),
  'live:last-play-cut': (l, c) => c.status?.type?.state === 'in' && String(c.situation?.lastPlay?.text || '').trim().length > 110,
  'linescores:periods': (l) => / P1-P\d/.test(l),
  'linescores:quarters': (l) => / Q1-Q\d/.test(l),
  'linescores:innings': (l) => / Inn1-Inn\d/.test(l),
  'linescores:innings-shortened': (l) => / Innings 1-\d+: /.test(l),
  'soccer:goal': (l) => / · Goals: /.test(l),
  'soccer:penalty': (l) => / \(pen\)/.test(l),
  'soccer:own-goal': (l) => / \(OG[),]/.test(l),
  'soccer:red-card': (l) => / · Red cards: /.test(l),
  'odds:provider': (l) => / · Line \([^)]+\): /.test(l),
  'odds:over-under': (l) => /O\/U [\d.]+/.test(l),
  'venue': (l, c) => Boolean(c.venue?.fullName),
  'venue:indoor': (l) => / \[indoor\]/.test(l),
  'broadcast:none-listed': (l, c) => !c.broadcasts?.[0]?.names?.[0],
  'series:summary': (l, c) => Boolean(c.series?.summary),
  'note:in-place-of-round': (l, c) => !c.type?.text && Boolean(c.notes?.[0]?.headline),
  'leaders:season': (l) => / Season leaders: /.test(l),
  'leaders:game': (l) => / Game leaders: /.test(l),
  'probables:record-and-era': (l) => /Probables: .*\d+-\d+, [\d.]+ ERA/.test(l),
  'probables:name-only': (l) => /Probables: [^(]+ \([A-Z]{2,4}\)(,|$)/.test(l),
};

export const VARIANTS = [
  ...LABELS.map(l => `label:${l}`),
  ...['basketball', 'football', 'hockey', 'baseball', 'soccer'].flatMap(f => ['pre', 'in', 'post'].map(s => `${f}:${s}`)),
  ...Object.keys(FEATURES),
  'refused:individual-sport',
];

export function variantsOf(label, event, line) {
  if (line === null) return familyOf(label) === 'golf' ? ['refused:individual-sport'] : [];
  const comp = event.competitions[0];
  const out = [`label:${label}`, `${familyOf(label)}:${comp.status?.type?.state}`];
  for (const [name, test] of Object.entries(FEATURES)) if (test(line, comp, label)) out.push(name);
  return out.filter(v => VARIANTS.includes(v));
}

async function main() {
  const srcDir = process.env.GAME_LINE_SRC || path.join(here, '..', 'src');
  const GL = await import(pathToFileURL(path.join(srcDir, 'game-line.js')).href);
  const G = JSON.parse(readFileSync(path.join(here, 'fixtures', 'game-line-variants-golden.json'), 'utf8'));
  let failed = 0, passed = 0;
  const ok = (name, cond, detail = '') => { if (cond) { passed++; return; } failed++; console.log(`FAIL ${name}${detail ? `\n     ${detail}` : ''}`); };

  const covered = new Set();
  G.cases.forEach((c, i) => {
    const name = `case ${i} (${c.label} ${c.event.competitions?.[0]?.status?.type?.state ?? '-'} ${c.event.id})`;
    const got = GL.buildGameLine(c.event, c.label);
    ok(`${name} line is byte-identical`, got === c.line, `got  ${got}\n     want ${c.line}`);
    const parts = GL.buildGameLineParts(c.event, c.label);
    ok(`${name} leaders are unchanged`, isDeepStrictEqual(parts?.leaders ?? null, c.leaders), `got ${JSON.stringify(parts?.leaders)}`);
    for (const v of variantsOf(c.label, c.event, c.line)) covered.add(v);
  });
  // One reader: the line is written from src/game-facts.js's object and from nothing else of the event, so a fact
  // cannot be read one way for the line and another way for whatever else serves it.
  const code = readFileSync(path.join(srcDir, 'game-line.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const at = code.indexOf('export function computeLiveGameHash');
  const builder = code.slice(0, at);
  ok('the line builder reads the event only through scoreboardFacts',
    at > 0 && builder.includes('scoreboardFacts(ev)') && !/competitions|competitors|\bcomp\b|\bev\??\.|\bev\[/.test(builder));

  const missing = VARIANTS.filter(v => !covered.has(v));
  ok('the fixture still covers what it covered when written', isDeepStrictEqual([...covered].sort(), [...G.covered].sort()),
    `lost: ${G.covered.filter(v => !covered.has(v)).join(', ') || 'none'}; gained: ${[...covered].filter(v => !G.covered.includes(v)).join(', ') || 'none'}`);

  console.log(`${failed ? 'FAIL' : 'PASS'}: ${passed} passed, ${failed} failed; ${G.cases.length} real events; covered ${covered.size} of ${VARIANTS.length} variants`);
  console.log(`NOT covered (no real event in the fixture): ${missing.join(', ') || 'none'}`);
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
