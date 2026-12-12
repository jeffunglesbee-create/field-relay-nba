// FIFA men's ranking lookup: the table's own team names against the names this relay uses.
//
// Extracted from the /fifa-rankings/<team> handler in src/index.js so that the route and its check
// (scripts/check-fifa-rank-names.mjs) run THE SAME CODE. A check against a copy of the alias map proves
// nothing about the route. The handler passes the name through resolveTeamName first and hands the result
// here; this module does not resolve names itself.
//
// WHY AN ALIAS MAP EXISTS. FIFA's official English names differ from common usage and from resolveTeamName's
// canonical display names, and the comparison is on the lower-cased en-GB description. Each entry maps the
// LOWER-CASED name resolveTeamName returns to the LOWER-CASED name the table holds.
//
// READ, NOT ASSUMED (2026-12-12, outbox/fifa-rankings-names-2026-12-12T12-45-01-151Z.json, all 211 entries of
// FIELD_JOURNALISM key field:fifa-rankings:men, one KV read): the table holds "Cabo Verde", "Korea Republic",
// "Côte d'Ivoire", "IR Iran", "USA" and "Congo DR". resolveTeamName turns the D1 names "Iran", "USA" and
// "Congo DR" into "Iran", "United States" and "DR Congo", none of which is the table's spelling, so the route
// answered 404 for them (measured 2026-12-12: 46 of the 50 names the drama backfill sends answered 200).
// docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md Task 6.
//
// A name with no entry here is looked up as it is; a miss is a 404 from the route, which is the intended
// answer for a team the table does not hold.
export const FIFA_NAME_ALIASES = {
    'cape verde': 'cabo verde',
    'south korea': 'korea republic',
    'ivory coast': "côte d'ivoire",
    'iran': 'ir iran',
    'united states': 'usa',
    'dr congo': 'congo dr',
};

/// The name a table entry is compared by: its en-GB description, else the first locale's, else ''.
export function fifaTeamName(entry) {
    return (entry.TeamName || []).find((tn) => tn.Locale === 'en-GB')?.Description
        || (entry.TeamName || [])[0]?.Description || '';
}

/// The table entry for a canonical team name, or undefined.
export function findFifaRankEntry(table, canonicalName) {
    const lookupName = (FIFA_NAME_ALIASES[canonicalName.toLowerCase()] || canonicalName).toLowerCase();
    return table.find((t) => fifaTeamName(t).toLowerCase() === lookupName);
}
