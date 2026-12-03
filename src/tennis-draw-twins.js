// A `scheduled` row that BSD keeps beside a PLAYED row for the same pairing in the same round is not a match in the draw.
//
// Measured 2026-12-03 (field-tonight tennis-draw-409-census, 39 active tournaments, 3 refused): in 4 of 5 twin pairs one row was
// `scheduled` and the other `finished`, same round, same two players (by id, or one id and the same name under a second player
// record: 216 "V. Vargas" 1983 / 7501). A pairing cannot be played twice in one round, so the played row is the fixture and the
// scheduled one is a stale duplicate. The fifth pair (367 Meabe v Doldan) is two `scheduled` rows: neither is evidence about the
// other, so NOTHING is superseded there and the route's own guard still refuses it.
//
// Pure: rows are BSD match rows (round_name, status, player1/player2 {id, short_name}). Returns [{ id, supersededBy }].
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const PLAYED = (s) => s !== 'scheduled' && s !== 'cancelled' && s != null;

function samePairing(a, b) {
  const ids = (m) => [m?.player1?.id, m?.player2?.id];
  const [a1, a2] = ids(a), [b1, b2] = ids(b);
  if (a1 == null || a2 == null || b1 == null || b2 == null) return false;
  if ((a1 === b1 && a2 === b2) || (a1 === b2 && a2 === b1)) return true;
  // One side shares an id; the other is the same name under a different id.
  const side = (x, y, n1, n2) => x === y && norm(n1) !== '' && norm(n1) === norm(n2);
  const names = (m) => [m?.player1?.short_name, m?.player2?.short_name];
  const [an1, an2] = names(a), [bn1, bn2] = names(b);
  // (Reaching here, the id pairs are not equal, so the 'other' ids differ: no inequality test is needed.)
  if (a1 === b1) return side(a1, b1, an2, bn2);
  if (a2 === b2) return side(a2, b2, an1, bn1);
  if (a1 === b2) return side(a1, b2, an2, bn1);
  if (a2 === b1) return side(a2, b1, an1, bn2);
  return false;
}

export function supersededScheduledRows(rows) {
  const out = [];
  for (const s of rows) {
    if (s?.status !== 'scheduled' || s?.is_doubles) continue;
    const by = rows.find((p) => p !== s && !p?.is_doubles && p?.round_name === s?.round_name
                                && PLAYED(p?.status) && samePairing(s, p));
    if (by) out.push({ id: s.id, supersededBy: by.id });
  }
  return out;
}
