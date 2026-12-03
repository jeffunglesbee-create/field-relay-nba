// The note an ESPN event carries into the archive's `note` column (CC-CMD-2026-12-01-game-note-from-espn-competition-notes).
//
// WHY. Scout's Gate D (field-tonight) asks whether a game is a tournament game. For the NBA that is the NBA Cup, and the only place the data says so is ESPN's
// `competitions[0].notes[0].headline` ("NBA Cup - Group Play", "NBA Cup - Quarterfinals"), while the event's own `season.slug` is "regular-season" (the reason `phase`,
// which prefers the slug, never carried it). Probed 2026-12-01 from a runner against ESPN's public scoreboard (outbox/nba-cup-note-probe-20261201T1402.json): every Cup event
// carries one `{type: "event", headline}` note and an ordinary regular-season date carries `notes: []`.
//
// SCOPE: NBA and CFB (CFB added 2026-12-03, the owner's answer "CFB and CBB" to docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 5). ESPN's `notes[0].headline` means different things in
// other leagues (a soccer knockout's advancement text, outbox/cc-gap-sweep-relay-2026-07-03.md F2), and a column that is read as a tournament marker must not be filled with those. A league that
// wants its own note adds its own case, with its own probe. CFB's probe (outbox/college-notes-probe-20261203T1722.json, 16 date requests, all read): every event on a conference-championship,
// College Football Playoff or bowl date carries one `{type: "event", headline}` note ("Big Ten Championship", "College Football Playoff First Round Game", "Pop-Tarts Bowl", "College Football
// Playoff Quarterfinal at the Allstate Sugar Bowl") except one (Army v Navy, 2026-12-12), and the 160 events of the three regular-season control dates carry `notes: []`; no headline reads as
// advancement text. A note means "part of a named event", not importance.
//
// COLLEGE BASKETBALL does not come through `competitionNote(label, ...)`: its rows are archived in their own table (src/cbb-archive.js, written by seedCbbArchive, which has no league label to
// ask), so it takes `headlineNote(comp)` directly. Its probe: 389 of 917 events across 18 dates carry a one-note `{type: "event"}` headline naming a tournament, a challenge or a series; none reads as
// advancement text. Which of those headlines count as "tournament stakes" is the consumer's rule (field-tonight's Gate D), not the relay's: the relay forwards the headline.
//
// Pure: no I/O, never throws. null is "no note", never an empty string.
const NOTED_LABELS = new Set(['NBA', 'CFB']);

export function headlineNote(comp) {
  const headline = comp && Array.isArray(comp.notes) && comp.notes[0] ? comp.notes[0].headline : null;
  if (typeof headline !== 'string') return null;
  const trimmed = headline.trim();
  return trimmed === '' ? null : trimmed;
}

export function competitionNote(label, comp) {
  if (!NOTED_LABELS.has(label)) return null;
  return headlineNote(comp);
}
