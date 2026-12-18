#!/usr/bin/env node
// Every quality alert that groups `briefs` by brief_type excludes `pre_game_overwritten`.
// docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md, section "Earlier days".
//
// THE REASON. 1,468 pre_game rows (2026-07-19 to 2026-12-17) hold the text of the same game's recap, rewritten there by the
// KV sweep before 61ec6cac; the sweep also rewrote their quality_score, so those rows carry the RECAP's score. The owner chose
// to relabel them (`brief_type = 'pre_game_overwritten'`) and not delete them. Three places group `briefs` by brief_type
// over a 7-day window and report any type averaging under 240 as degraded; a new type holding recap scores would appear in
// all three. Each already has a set of types that are not graded (the ENRICHMENT sets: "scoring them produces noise"), so the
// new type goes in all three, BEFORE any row is relabelled (Rule 70: readers first, data last).
//
// WHAT THIS CHECKS. It finds every `new Set([...])` literal in src/*.js that lists 'kv_harvest' (the marker of an enumerating
// exclusion set) and requires that it lists the new type, still lists the six types it listed before, and that exactly three
// such sets exist. A fourth set added later without the type fails the count; that is the point of counting.
//
// WHAT IT DOES NOT CHECK, said here and in the printed coverage (Rule 91): it READS the sets as text and runs nothing. It does
// not execute the three GROUP BY queries or their thresholds, and it does not cover the laboratory's BriefType registry or the
// client's label rendering (the laboratory file is a separate CC-CMD in that repository).
//
// `node scripts/check-relabelled-pre-game-type.mjs`              check src/*.js
// `node scripts/check-relabelled-pre-game-type.mjs --dir D`      check the *.js files in D instead
// `node scripts/check-relabelled-pre-game-type.mjs --self-test`  the real source must pass and every mutant must be caught (Rule 90)
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const TYPE = 'pre_game_overwritten';
const ORIGINAL = ['wc_matchup', 'standings_snapshot', 'narrative_context', 'enrichment', 'kv_harvest', 'wc_tab'];
const EXPECTED_SETS = 3;

export function findSets(files) {
  const found = [];
  for (const [name, text] of Object.entries(files)) {
    const re = /new Set\(\[([^\]]*)\]\)/g;
    let m;
    while ((m = re.exec(text))) {
      const members = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
      if (!members.includes('kv_harvest')) continue;
      found.push({ file: name, line: text.slice(0, m.index).split('\n').length, members });
    }
  }
  return found;
}

export function runChecks(files) {
  const bad = [];
  const sets = findSets(files);
  if (sets.length !== EXPECTED_SETS) {
    bad.push(`expected ${EXPECTED_SETS} enumerating exclusion sets (a Set literal listing 'kv_harvest'), found ${sets.length}\n    ${sets.map((s) => `${s.file}:${s.line}`).join(', ') || 'none'}\n    a set added or lost: put ${TYPE} in it, or change EXPECTED_SETS here with the reason`);
  }
  for (const s of sets) {
    if (!s.members.includes(TYPE)) bad.push(`${s.file}:${s.line} does not list '${TYPE}'\n    members: ${s.members.join(', ')}`);
    const lost = ORIGINAL.filter((t) => !s.members.includes(t));
    if (lost.length) bad.push(`${s.file}:${s.line} lost ${lost.join(', ')}`);
  }
  return { bad, sets, filesRead: Object.keys(files).length };
}

// Mutants. [name, file, [[anchor, replacement], ...]]. Every anchor must occur exactly once in that file.
export const MUTANTS = [
  ['analytics-engine: the type removed', 'analytics-engine.js', [["'enrichment', 'kv_harvest', 'wc_tab',\n        '" + TYPE + "',\n    ]);", "'enrichment', 'kv_harvest', 'wc_tab',\n    ]);"]]],
  ['/quality/report: the type removed', 'index.js', [["'enrichment', 'kv_harvest', 'wc_tab',\n                '" + TYPE + "',\n            ]);", "'enrichment', 'kv_harvest', 'wc_tab',\n            ]);"]]],
  ['health route: the type removed', 'index.js', [[",'wc_tab','" + TYPE + "']);", ",'wc_tab']);"]]],
  ['analytics-engine: the type misspelled', 'analytics-engine.js', [["'wc_tab',\n        '" + TYPE + "',", "'wc_tab',\n        'pre_game_overwriten',"]]],
  ['analytics-engine: an original member dropped (the set also stops being found)', 'analytics-engine.js', [["'enrichment', 'kv_harvest', 'wc_tab',\n        '" + TYPE + "',", "'enrichment', 'wc_tab',\n        '" + TYPE + "',"]]],
  ['a fourth enumerating set without the type', 'analytics-engine.js', [['    // Lower-tier English soccer leagues', "    const _another = new Set(['wc_matchup', 'kv_harvest', 'wc_tab']);\n    // Lower-tier English soccer leagues"]]],
  ['health route: wc_tab dropped while the type is kept', 'index.js', [[",'wc_tab','" + TYPE + "']);", ",'" + TYPE + "']);"]]],
];

export function applyMutant(text, pairs) {
  let out = text;
  for (const [a, b] of pairs) {
    const n = out.split(a).length - 1;
    if (n !== 1) throw new Error(`mutant anchor occurs ${n} times, not 1: ${JSON.stringify(a.slice(0, 70))}`);
    out = out.replace(a, () => b);
  }
  if (out === text) throw new Error('mutant changed nothing');
  return out;
}

export function readDir(dir) {
  const files = {};
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) files[f] = readFileSync(join(dir, f), 'utf8');
  return files;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const dir = argv.includes('--dir') ? argv[argv.indexOf('--dir') + 1] : 'src';
  const files = readDir(dir);
  if (argv.includes('--self-test')) {
    const real = runChecks(files);
    let caught = 0;
    for (const [name, file, pairs] of MUTANTS) {
      const r = runChecks({ ...files, [file]: applyMutant(files[file], pairs) });
      if (r.bad.length) { caught++; console.log(`  caught     ${name}`); } else console.log(`  NOT CAUGHT ${name}`);
    }
    console.log(`self-test: ${caught}/${MUTANTS.length} mutants caught; the real source ${real.bad.length ? 'FAILS' : 'passes'} its own checks`);
    if (real.bad.length) console.log(real.bad.map((b) => `  FAIL ${b}`).join('\n'));
    process.exit(caught === MUTANTS.length && !real.bad.length ? 0 : 1);
  }
  const { bad, sets, filesRead } = runChecks(files);
  console.log(`every quality alert that groups briefs by brief_type excludes '${TYPE}'`);
  if (bad.length) { console.log(bad.map((b) => `  FAIL ${b}`).join('\n')); process.exit(1); }
  console.log(`ok: ${sets.length} enumerating exclusion sets, each lists '${TYPE}' and the six types it listed before`);
  for (const s of sets) console.log(`  ${s.file}:${s.line}  ${s.members.length} members`);
  console.log(`COVERAGE: ${sets.length} sets found in ${filesRead} files read as text; nothing executed. The three GROUP BY queries and their thresholds are not run; the laboratory's BriefType registry and the client's label are not covered.`);
}
