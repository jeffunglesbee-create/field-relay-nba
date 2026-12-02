// Every competition the relay is CONFIGURED to fetch is one of exactly three
// declared things. None of them is silence.
//
// WHY THIS EXISTS — CC-CMD-2026-08-21-archive-seed-coverage, asks 1 and 2.
//
// `V2_LEAGUES` says what the relay can FETCH. The journalism cron's `LEAGUES`
// table says what it ARCHIVE-WRITES, and `/context/date` reads ONLY the archive.
// A competition in the first and not the second is reachable on demand and never
// persisted — so it never appears on a date page, and nothing anywhere says that
// is deliberate.
//
// That gap has been found twice by a human pointing at ESPN. The six UEFA club
// competitions (CC-CMD-2026-08-20-uefa-club-competitions) were in V2_LEAGUES with
// slugs and BSD ids, so `/v2/games?sport=ucl` worked, while `/context/date/2026-08-19`
// listed 49 games with no Champions League among them. The config looked correct.
//
// A competition may be seeded. It may be excluded for a stated reason. It may be
// undecided, with the question written down. What it may not be is absent from
// all three — that silent fourth state is the bug, and `scripts/check-seed-coverage.mjs`
// fails on it by name.
//
// UNDECIDED IS A DECLARATION, NOT A FALLBACK. The ask says the bug is a
// competition "absent from both lists", not one whose owner has not chosen yet.
// Writing "we have not decided about the EFL Championship, and here is the
// question" is a different object from saying nothing about it: the first is
// visible in a check's output every run, the second is invisible forever. What
// is forbidden is adding a competition to V2_LEAGUES and mentioning it nowhere.

// Keys are V2_LEAGUES keys. Values carry the reason and, where one exists, the
// in-repo evidence for it — a reason with no evidence is an opinion.
export const EXCLUDED = {
    atp: {
        reason: 'individual sport — the archive walker cannot derive two sides from it',
        evidence:
            "Same device as the golf row's `individual: true` (relay 218ede4, " +
            'CC-CMD-2026-08-25-golf-sport-label). The team-sport walker derives sides with ' +
            "`teams.find(t => t.homeAway === 'home') || teams[0]`, a neutral-site fallback " +
            'that cannot tell a neutral site from a draw sheet. On an individual event it ' +
            'returns the first two COMPETITORS, whose `.team` is undefined because the ' +
            'competitor carries `.athlete` — which is how ESPN event 401811963 got a second ' +
            'archive row reading `sport=\'PGA Tour\'`, both names null, home_score = ' +
            'away_score = -6. That -6/-6 was never a tie.',
    },
    wta: {
        reason: 'individual sport — same as atp',
        evidence: 'See atp. Both are `sport: \'tennis\'` in V2_LEAGUES.',
    },
}

export const UNDECIDED = {
    afl: {
        question:
            'Australian rules is a team sport with two sides and a scoreboard, so the walker ' +
            'would handle it. Seed it, or exclude it for a stated coverage reason?',
        decidedBy: 'a human',
    },
    cbb: {
        question:
            'College basketball (cbb, ESPN mens-college-basketball) is a team sport with two sides and a scoreboard, so the ' +
            'walker would handle it, and it has been on /v2/games since 2026-12-02. Seed it into the cron\'s LEAGUES table, or ' +
            'exclude it for a stated coverage reason? The cost to weigh: a Division I slate measured 15, 21, 50, 55, 66, 69 and 76 ' +
            'games on the seven ET days ending 2026-12-01 (outbox/cbb-source-probe-20261202T035424Z.json); the cron ticks every ' +
            '15 minutes, and seeding would write each of them to ARCHIVE_DB. A TRAP IN THE WAY: those are the full slate, and the three ' +
            'LEAGUES walkers build `scoreboard?dates=` with no per-row query (espnQuery exists only on V2_LEAGUES and is read by handleV2Games ' +
            'alone), so a LEAGUES row for mens-college-basketball would archive ESPN\'s default, featured board: 11 of 66 events on 2026-12-01, ' +
            '1 of 76 on 11-28. Seeding it means threading the query through the walkers first, as the CFB seed comment records for its own query.',
        decidedBy: 'a human',
    },
    // eflchamp was decided 2026-11-25 (the owner: "build both next"): SEEDED, as a row of the cron's LEAGUES table. eflone and efltwo were decided 2026-11-26 (the owner: "go with
    // Claude's best recommendations"): SEEDED the same way, because the product already wrote briefs for their games with no game row to hold them (docs/CC-CMD-2026-10-27-bsd-event-id-on-game-rows.md,
    // "Addendum 2026-11-26, part 2"). Nothing in the EFL pyramid is UNDECIDED now.
}

// The `individual: true` rows in the cron's own LEAGUES table are seeded AND
// individual — golf is archived through a golf-aware path, not the team walker.
// So the flag is not itself an exclusion, and this manifest does not treat it as
// one. It is named here only so the next reader does not conclude, from the atp
// entry above, that every individual sport is excluded.
export const SEEDED_BUT_INDIVIDUAL = ['pga']

/** Which of the three declared states a V2_LEAGUES key is in, given the set of
 *  ESPN league slugs the cron actually seeds. `undeclared` is the bug.
 *
 *  The two maps are PARAMETERS, defaulting to this module's. They were read
 *  from module scope until 2026-08-27, when seeding CFB moved `cfb` out of
 *  UNDECIDED and broke a self-test asserting
 *  `classify('cfb', …) === 'undecided'`. That test was reaching into live data
 *  for a fixture, so it was testing the manifest's contents rather than the
 *  classifier's logic -- and it failed for a change that was correct. A pure
 *  function can be exercised against a fixture that no coverage decision moves. */
export function classify (key, espnLeague, seededSlugs, excluded = EXCLUDED, undecided = UNDECIDED) {
    if (seededSlugs.has(espnLeague)) return 'seeded'
    if (excluded[key]) return 'excluded'
    if (undecided[key]) return 'undecided'
    return 'undeclared'
}
