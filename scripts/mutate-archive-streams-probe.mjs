// Rule 90 for scripts/archive-streams-probe.mjs: break its pure logic one claim at a time, in a COPY next to it, and require its own --self-test to go red. A mutant whose anchor is not in the file
// exactly once is NOT APPLIED and fails the run. Usage: node scripts/mutate-archive-streams-probe.mjs
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, 'archive-streams-probe.mjs');
const COPY = join(HERE, '.mutant-archive-streams-probe.mjs');
const text = readFileSync(SRC, 'utf8');
const MUTANTS = [
  ['an empty names list counted as a broadcast', "b.names.some(Boolean)", "true"],
  ['geoBroadcasts without a media name counted', "geo.some((g) => g?.media?.shortName)", "geo.length > 0"],
  ['the geoBroadcasts field not read', "if (Array.isArray(geo) && geo.some((g) => g?.media?.shortName)) return true;", ""],
  ['the broadcasts field not read', "return Array.isArray(bc) && bc.some((b) => Array.isArray(b?.names) && b.names.some(Boolean));", "return false;"],
  ['an event id not read as a string', "[String(e.id), e.competitions?.[0] ?? null]", "[e.id, e.competitions?.[0] ?? null]"],
  ['an event without an id kept', "filter((e) => e?.id != null)", "filter((e) => e)"],
  ['a row with no ESPN id looked up anyway', "if (!id) return 'noEspnId';", ""],
  ['a blank id not trimmed', "String(row.espn_event_id).trim();\n  if (!id) return 'noEspnId';", "String(row.espn_event_id);\n  if (!id) return 'noEspnId';"],
  ['the next day ignored', "for (const b of boards) {", "for (const b of boards.slice(0, 1)) {"],
  ['a found event with no broadcast called a broadcast', "listsBroadcast(b.get(id)) ? 'eventWithBroadcast' : 'eventNoBroadcast'", "'eventWithBroadcast'"],
  ['seeded rows not split out', "if (seeded) t[`${cls}Seeded`]++;", ""],
  ['asked not counted', "t.asked++;", ""],
  ['a month boundary lost in nextDay', "+ 86400000).toISOString()", "+ 86400000 * 0).toISOString()"],
  ['the seed credited with geoBroadcasts', "(Array.isArray(comp?.broadcasts) ? comp.broadcasts : []).flatMap", "(Array.isArray(comp?.geoBroadcasts) ? comp.geoBroadcasts : []).flatMap"],
  ['an empty seed value counted', ".filter(Boolean).length > 0;", ".length > -1;"],
  ['geo-only games counted as seed-readable', "t[seedVisible ? 'withBroadcastFieldTheSeedReads' : 'withGeoBroadcastsOnly']++;", "t.withBroadcastFieldTheSeedReads++;"],
  ['a label dropped from the walk', "'FA Cup': ['soccer', 'eng.fa'],", ""],
];
let caught = 0;
const problems = [];
for (const [name, find, replace] of MUTANTS) {
  const n = text.split(find).length - 1;
  if (n !== 1) { problems.push(`NOT APPLIED  ${name}: the anchor occurs ${n} times`); continue; }
  writeFileSync(COPY, text.replace(find, () => replace));
  const r = spawnSync(process.execPath, [COPY, '--self-test'], { encoding: 'utf8' });
  if (r.status === 0) problems.push(`SURVIVED     ${name}`);
  else { caught++; console.log(`CAUGHT       ${name}`); }
}
rmSync(COPY, { force: true });
console.log(`\n${MUTANTS.length} mutations: ${caught} caught, ${problems.length} not (survived or not applied)`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
