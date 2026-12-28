// Premise: the editorial packet never states a shot count. One command that tries to refute it:
// fetch the LIVE route for real soccer finals, format with the repo's own formatter, look for shot words.
import { formatEditorialPromptPacket } from '../src/gio-journalism.js';
import { statesShooting } from '../src/shot-figures.js';
const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const PAIRS = `2026-12-27:401878735 2026-12-27:401878736 2026-12-27:401879195 2026-12-26:401879678 2026-12-26:401879679 2026-12-26:401879680 2026-12-26:401879681 2026-12-26:401880069 2026-12-26:401880070 2026-12-26:401880071 2026-12-26:401880072 2026-12-26:401880073 2026-12-26:401880074 2026-12-26:401880075 2026-12-26:401880076 2026-12-26:401878731 2026-12-26:401878732 2026-12-26:401878733 2026-12-26:401878734 2026-12-26:401878737 2026-12-26:401879196 2026-12-26:401879197 2026-12-21:401879202 2026-12-21:401882765 2026-12-20:401884693 2026-12-20:401884694 2026-12-20:401884697 2026-12-20:401878738 2026-12-20:401878739 2026-12-20:401879198 2026-12-20:401879204 2026-12-20:401882759 2026-12-20:401882761 2026-12-20:401882763 2026-12-20:401882764 2026-12-20:401882766 2026-12-20:401874777 2026-12-20:401874785 2026-12-20:401874836 2026-12-20:401875045 2026-12-20:401875118 2026-12-19:401884692 2026-12-19:401884695 2026-12-19:401884696 2026-12-19:401884698 2026-12-19:401884699 2026-12-19:401880077 2026-12-19:401880079 2026-12-19:401880080 2026-12-19:401880081 2026-12-19:401880082 2026-12-19:401880083 2026-12-19:401880084 2026-12-19:401880085 2026-12-19:401880086 2026-12-19:401880087 2026-12-19:401880088 2026-12-19:401878740 2026-12-19:401879199 2026-12-19:401879200`.split(' ').map(s => s.split(':'));
let ok = 0, non200 = 0, withProcess = 0, shotWordLines = [], statement = 0, sizes = [];
for (const [date, ev] of PAIRS) {
  const r = await fetch(`${RELAY}/v2/gio/journalism?sport=soccer&date=${date}&event=${ev}`);
  if (r.status !== 200) { non200++; continue; }
  const doc = await r.json(); ok++;
  const pk = formatEditorialPromptPacket(doc);
  sizes.push(Math.ceil(pk.length / 4));
  if (statesShooting(pk)) statement++;
  if (/took the points/.test(pk)) withProcess++;
  for (const l of pk.split('\n')) if (/\bshots?\b|on target|\bxG\b|chances/i.test(l)) shotWordLines.push(`${ev}: ${l.slice(0, 200)}`);
}
sizes.sort((a, b) => a - b);
console.log(`checked ${ok} of ${PAIRS.length} soccer finals through the live route (non-200: ${non200})`);
console.log(`packets whose lines match the module's statement prefixes: ${statement}`);
console.log(`packets with the process clause ("took the points"): ${withProcess}`);
console.log(`estimated tokens (chars/4) min/median/max: ${sizes[0]}/${sizes[Math.floor(sizes.length/2)]}/${sizes[sizes.length-1]}  (block budget 240, skip over 360)`);
console.log(`lines naming shots/xG/chances: ${shotWordLines.length}`);
for (const l of shotWordLines) console.log('  ' + l);
