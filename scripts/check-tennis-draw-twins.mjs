// src/tennis-draw-twins.js against the REAL rows measured 2026-12-03 (field-tonight outbox/tennis-draw-409-census-latest.json).
// --self-test: every case below must hold. scripts/mutate-tennis-draw-twins.mjs breaks the module and requires this to go red.
import { supersededScheduledRows } from '../src/tennis-draw-twins.js';
const P = (id, n) => ({ id, short_name: n });
const row = (id, status, a, b, round = 'Round of 32') => ({ id, status, round_name: round, is_doubles: false, player1: a, player2: b });
const cases = [
  // 216: same opponent name under two player records; played row 62220 supersedes scheduled 62207.
  ['216 scheduled twin by name (ids differ)', [row(62207, 'scheduled', P(1983, 'V. Vargas'), P(63, 'L. Pigossi')), row(62220, 'finished', P(7501, 'V.  Vargas'), P(63, 'L. Pigossi'))], [{ id: 62207, supersededBy: 62220 }]],
  // 367: same ids both ways round, one played.
  ['367 scheduled twin by ids', [row(62437, 'scheduled', P(1982, 'M. Bulbarella'), P(2150, 'M. Maruca'), 'Semifinals'), row(62441, 'finished', P(1982, 'M. Bulbarella'), P(2150, 'M. Maruca'), 'Semifinals')], [{ id: 62437, supersededBy: 62441 }]],
  // 367: two scheduled rows, neither played: NOTHING superseded (still refused downstream).
  ['367 two scheduled rows prove nothing', [row(62439, 'scheduled', P(6986, 'S. Meabe'), P(2149, 'H. Doldan'), 'Semifinals'), row(62435, 'scheduled', P(6986, 'S. Meabe'), P(2149, 'H. Doldan'), 'Semifinals')], []],
  // 915: the scheduled row is LATER than the played one; still stale.
  ['915 later scheduled twin', [row(62311, 'scheduled', P(829, 'M. Geerts'), P(1299, 'J. Vasami')), row(61891, 'finished', P(829, 'M. Geerts'), P(1299, 'J. Vasami'))], [{ id: 62311, supersededBy: 61891 }]],
  // different round: the same pairing in two ROUNDS is not a twin.
  ['same pairing, different rounds', [row(1, 'scheduled', P(5, 'A'), P(6, 'B'), 'Round of 16'), row(2, 'finished', P(5, 'A'), P(6, 'B'), 'Round of 32')], []],
  // same name but BOTH sides differ in id: not the same pairing.
  ['different people with the same name on both sides', [row(1, 'scheduled', P(1, 'A. Smith'), P(2, 'B. Jones')), row(2, 'finished', P(3, 'A. Smith'), P(4, 'B. Jones'))], []],
  // one shared id, other side a DIFFERENT person: a different match.
  ['shared player, different opponent', [row(1, 'scheduled', P(5, 'A'), P(6, 'B')), row(2, 'finished', P(5, 'A'), P(7, 'C'))], []],
  ['same ids, sides swapped', [row(1, 'scheduled', P(5, 'A'), P(6, 'B')), row(2, 'finished', P(6, 'B'), P(5, 'A'))], [{ id: 1, supersededBy: 2 }]],
  // one shared id on opposite sides, same name on the other: the twin by name still holds when sides are swapped.
  ['name twin with sides swapped', [row(1, 'scheduled', P(63, 'L. Pigossi'), P(1983, 'V. Vargas')), row(2, 'finished', P(7501, 'V. Vargas'), P(63, 'L. Pigossi'))], [{ id: 1, supersededBy: 2 }]],
  // the four ways one id can be shared (first/first, second/second [216], first/second, second/first), each by name:
  ['name twin, shared first id', [row(1, 'scheduled', P(63, 'L. Pigossi'), P(1983, 'V. Vargas')), row(2, 'finished', P(63, 'L. Pigossi'), P(7501, 'V.  Vargas'))], [{ id: 1, supersededBy: 2 }]],
  ['name twin, shared id second-of-a first-of-b', [row(1, 'scheduled', P(1983, 'V. Vargas'), P(63, 'L. Pigossi')), row(2, 'finished', P(63, 'L. Pigossi'), P(7501, 'V.  Vargas'))], [{ id: 1, supersededBy: 2 }]],
  // the id carries the match when the vendor spells a player two ways: swapped sides, different name strings.
  ['same ids swapped, names spelled differently', [row(1, 'scheduled', P(5, 'A'), P(6, 'B')), row(2, 'finished', P(6, 'Bee'), P(5, 'Ay'))], [{ id: 1, supersededBy: 2 }]],
  // a played row twinned by a played row is not touched (the route's guard refuses it).
  ['two played rows are left alone', [row(1, 'finished', P(5, 'A'), P(6, 'B')), row(2, 'finished', P(5, 'A'), P(6, 'B'))], []],
];
let bad = 0;
for (const [name, rows, want] of cases) {
  const got = supersededScheduledRows(rows);
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { bad++; console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want)); }
}
console.log(`check-tennis-draw-twins: ${cases.length - bad} of ${cases.length} cases hold (4 measured shapes from 3 tournaments, 6 id/name forms, 4 controls)`);
process.exit(bad ? 1 : 0);
