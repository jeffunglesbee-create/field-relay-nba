// The note an ESPN event carries into the archive's `note` column (CC-CMD-2026-12-01-game-note-from-espn-competition-notes).
//
// WHY. Scout's Gate D (field-tonight) asks whether a game is a tournament game. For the NBA that is the NBA Cup, and the only place the data says so is ESPN's
// `competitions[0].notes[0].headline` ("NBA Cup - Group Play", "NBA Cup - Quarterfinals"), while the event's own `season.slug` is "regular-season" (the reason `phase`,
// which prefers the slug, never carried it). Probed 2026-12-01 from a runner against ESPN's public scoreboard (outbox/nba-cup-note-probe-20261201T1402.json): every Cup event
// carries one `{type: "event", headline}` note and an ordinary regular-season date carries `notes: []`.
//
// SCOPE: NBA only. ESPN's `notes[0].headline` means different things in other leagues (a soccer knockout's advancement text, outbox/cc-gap-sweep-relay-2026-07-03.md F2), and a
// column that is read as a tournament marker must not be filled with those. A league that wants its own note adds its own case, with its own probe.
//
// Pure: no I/O, never throws. null is "no note", never an empty string.
export function competitionNote(label, comp) {
  if (label !== 'NBA') return null;
  const headline = comp && Array.isArray(comp.notes) && comp.notes[0] ? comp.notes[0].headline : null;
  if (typeof headline !== 'string') return null;
  const trimmed = headline.trim();
  return trimmed === '' ? null : trimmed;
}
