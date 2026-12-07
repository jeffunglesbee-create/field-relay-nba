// What does late_deficit's test (elapsed > 60 && scoreDiff > 0 && loserWP < 0.15) actually select?
// Run from the repo root:  node outbox/late-deficit-wp-sweep-2026-12-07.mjs
// Probed 2026-12-07 against computeLiveWP in src/soccer-wp.js. A grid of inputs, NOT a sample of real matches:
// the percentages describe the grid, not how often the condition fires in production.
import { computeLiveWP } from '../src/soccer-wp.js';

console.log('PART 1 — default inputs (no shots data, no pregame odds), trailing side\'s win probability');
const rows = [];
for (const [h, a] of [[1, 0], [2, 0], [2, 1], [3, 2], [3, 0]]) {
  const at = (m) => { const w = computeLiveWP({ homeGoals: h, awayGoals: a, elapsedMin: m }); return +(h > a ? w.awayWin : w.homeWin).toFixed(3); };
  let first = null;
  for (let m = 61; m <= 95 && first == null; m++) if (at(m) < 0.15) first = m;
  rows.push({ score: `${h}-${a}`, loserWP_at_61: at(61), loserWP_at_80: at(80), first_minute_it_fires: first ?? 'never by 95' });
}
console.table(rows);

console.log('PART 2 — grid: 6 pregame-lambda pairs x 8 home shots-on-target x 8 away x 7 minutes x 2 directions, one-goal lead');
const lam = [[null, null], [1.0, 1.0], [0.8, 2.4], [2.4, 0.8], [0.5, 3.0], [3.0, 0.5]];
let total = 0, silent = 0; const examples = [];
for (const [lh, la] of lam) for (let hs = 0; hs <= 14; hs += 2) for (let as = 0; as <= 14; as += 2)
  for (const m of [61, 65, 70, 75, 80, 85, 90]) for (const [h, a] of [[1, 0], [0, 1]]) {
    const w = computeLiveWP({ homeGoals: h, awayGoals: a, homeSOT: hs, awaySOT: as, elapsedMin: m, pregameLh: lh, pregameLa: la });
    const loser = h > a ? w.awayWin : w.homeWin;
    total++;
    if (!(loser < 0.15)) { silent++; if (examples.length < 6) examples.push({ lh, la, homeSOT: hs, awaySOT: as, minute: m, score: `${h}-${a}`, loserWP: +loser.toFixed(3) }); }
  }
console.log(`grid states: ${total}; late_deficit silent in: ${silent} (${(100 * silent / total).toFixed(1)}%)`);
console.table(examples);
