// Rule 90: each mutation must make check-tennis-draw-twins.mjs go red. The anchor is asserted unique and applied first.
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
const F = 'src/tennis-draw-twins.js', orig = fs.readFileSync(F, 'utf8');
const muts = [
  ["s?.status !== 'scheduled'", "s?.status === 'x'", 'the scheduled filter'],
  ["p?.round_name === s?.round_name", "true", 'the same-round test'],
  ["PLAYED(p?.status) &&", "", 'the played-row requirement'],
  ["if (a1 === b1) return side(a1, b1, an2, bn2);", "if (a1 === b1) return false;", 'the shared-first-id branch'],
  ["if (a2 === b1) return side(a2, b1, an1, bn2);", "if (a2 === b1) return false;", 'the swapped name branch'],
  ["norm(n1) === norm(n2)", "true", 'the name comparison'],
  ["(a1 === b1 && a2 === b2) || (a1 === b2 && a2 === b1)", "(a1 === b1 && a2 === b2)", 'the swapped-sides id match'],
];
let notCaught = 0;
try {
  for (const [a, b, what] of muts) {
    if (orig.split(a).length !== 2) { throw new Error('ANCHOR NOT UNIQUE: ' + what); }
    fs.writeFileSync(F, orig.replace(a, b));
    const r = spawnSync('node', ['scripts/check-tennis-draw-twins.mjs'], { encoding: 'utf8' });
    const caught = r.status !== 0; if (!caught) notCaught++;
    console.log(caught ? 'CAUGHT    ' : 'NOT CAUGHT', what);
  }
} finally { fs.writeFileSync(F, orig); }
console.log(`mutate-tennis-draw-twins: ${muts.length - notCaught} of ${muts.length} caught`);
process.exit(notCaught ? 1 : 0);
