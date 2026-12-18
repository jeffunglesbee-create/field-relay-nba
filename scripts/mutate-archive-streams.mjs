// Rule 90 for src/archive-streams.js and its wiring: break one claim at a time in a copy, run scripts/check-archive-streams.mjs against it, require it to go red.
// A mutant whose anchor is not in the file exactly once is NOT APPLIED and fails the run. Usage: node scripts/mutate-archive-streams.mjs
import { readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MUTANTS = [
  ['the guard dropped: a value is replaced', 'src/archive-streams.js', " AND ${BLANK_STREAMS}`", "`"],
  ['the guard allows a blank string only as null', 'src/archive-streams.js', "export const BLANK_STREAMS = \"(streams IS NULL OR TRIM(streams) = '')\"", "export const BLANK_STREAMS = \"(streams IS NULL)\""],
  ['the date bound dropped', 'src/archive-streams.js', "WHERE date = ? AND espn_event_id = ? AND", "WHERE espn_event_id = ? AND"],
  ['the postseason table not asked', 'src/archive-streams.js', "['regular_season_games', 'postseason_games']", "['regular_season_games']"],
  ['an individual event not skipped', 'src/archive-streams.js', "!gm.eventId || gm.individual", "!gm.eventId"],
  ['a game with no listing still written', 'src/archive-streams.js', "if (streams === null) continue;", ""],
  ['blank names kept', 'src/archive-streams.js', ".filter(Boolean);\n    return names.length", ";\n    return names.length"],
  ['changes not counted', 'src/archive-streams.js', "Number(r?.meta?.changes) || 0", "1"],
  ['a failing batch thrown', 'src/archive-streams.js', "result.errors++;\n        }\n    }\n    return result;", "throw e;\n        }\n    }\n    return result;"],
  ['the join separator changed', 'src/archive-streams.js', "names.join(', ')", "names.join(',')"],
  ['the catch-up body without streams', 'src/index.js', "            streams: streamsFromBroadcasts(gm.broadcasts),\n          }),\n        }).catch((e) => { console.error(\"[ARCHIVE-CATCHUP]", "          }),\n        }).catch((e) => { console.error(\"[ARCHIVE-CATCHUP]"],
  ['the fill step not called', 'src/index.js', "await fillBlankStreams(env, gameMeta, dateKey)", "await Promise.resolve({ filled: 0, errors: 0 })"],
];
let caught = 0; const problems = [];
for (const [name, file, find, replace] of MUTANTS) {
  const path = join(ROOT, file), backup = path + '.mutbak';
  const text = readFileSync(path, 'utf8');
  const n = text.split(find).length - 1;
  if (n !== 1) { problems.push(`NOT APPLIED  ${name}: the anchor occurs ${n} times`); continue; }
  copyFileSync(path, backup);
  try {
    writeFileSync(path, text.replace(find, () => replace));
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/check-archive-streams.mjs')], { encoding: 'utf8' });
    if (r.status === 0) problems.push(`SURVIVED     ${name}`); else { caught++; console.log(`CAUGHT       ${name}`); }
  } finally { copyFileSync(backup, path); rmSync(backup, { force: true }); }
}
console.log(`\n${MUTANTS.length} mutations: ${caught} caught, ${problems.length} not (survived or not applied)`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
