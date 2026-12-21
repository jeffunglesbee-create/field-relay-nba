// The NBA game brief's length target and structure (finality-dimension CC-CMD ask A7, owner rulings 2026-12-17 "A7 about 75 words" and R3 2026-12-21 "All picks approved":
// the prompt change and the comparison are built first, and whether the word count triggers a retry is ruled afterwards, from the comparison's word counts).
//
// WHAT THIS IS: two lines of the per-game prompt (the 'cron-game' site of handleJournalismCycle) for an NBA game that is in play or over. The length line replaces
// "Rules: 40-60 words. ... One complete thought." and the structure line follows it. It writes G2's structure (the Pistons-Suns brief the owner called the best produced)
// as a STRUCTURE, not as an example with names and figures: promptExampleLeaks exists because numbers lifted from instructions turn up in briefs, so this text carries no
// digit, no name and none of PROMPT_EXAMPLE_LITERALS, and scripts/check-game-brief-rules.mjs fails if one is added.
//
// WHAT THIS IS NOT: a length ENFORCEMENT. No retry is triggered by a word count (that is ruled after the comparison), and nothing here reads the model's answer.
//
// WHY ONLY THE STATES 'in' AND 'post': measured 2026-12-21 over the stored first-pass prompts (site 'cron-game', sport NBA, 323 rows, 24 games), 196 rows were "Status: Scheduled".
// The per-game prompt site also builds the prompt for a game that has not started, and a pre-game line has no scorer's game line, no deciding period and no per-team
// record to place, so the structure would ask the model for what the Game data line does not carry. Playoff games keep their own rule ("50-70 words ... series stakes"):
// the evidence for 75 words is a regular-season row, and nothing was measured for a playoff game.
//
// The structure says "using only what the Game data line carries": an element the line does not hold is left out, never filled (DO NOT INVENT).

export const NBA_BRIEF_RULES_LINE = 'Rules: about 75 words. Lead with the most interesting fact about the matchup.';

export const NBA_BRIEF_STRUCTURE_LINE = 'Structure, using only what the Game data line carries and leaving out any part it does not: '
  + "the best scorer's line from Game leaders, labelled as tonight's, with the score and the margin; "
  + 'the period that decided the game (or has so far), from the period scores; '
  + 'one supporting line from the same leaders; '
  + "the other side's top performer; "
  + 'at most one season figure, labelled as a season figure; '
  + 'one record per team, stated plainly.';

/**
 * The two prompt lines for an NBA game in play or over, or null when the prompt keeps its existing rules line.
 * @param {{label: string, isPlayoff: boolean, state: string|null|undefined}} g  label as the cron loop names the league, isPlayoff as the loop computes it,
 *   state ESPN's status.type.state ('pre' | 'in' | 'post').
 * @returns {{rules: string, structure: string} | null}
 */
export function nbaGameBriefRules({ label, isPlayoff, state } = {}) {
  if (label !== 'NBA') return null;
  if (isPlayoff) return null;
  if (state !== 'in' && state !== 'post') return null;
  return { rules: NBA_BRIEF_RULES_LINE, structure: NBA_BRIEF_STRUCTURE_LINE };
}
