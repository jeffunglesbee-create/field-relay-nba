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

// A competition that reaches the archive by a function of its OWN, not by a row of the cron's LEAGUES table. The fourth declared state, added 2026-12-02 for cbb (the owner chose to seed it into
// /context/date: docs/CC-CMD-2026-12-02-cbb-client-step-2.md). It is a claim about the source, so scripts/check-seed-coverage.mjs checks it: the named function must be exported and AWAITED by the
// journalism cycle, the entry needs a label, a reason and evidence, a key may be in one state only, and the live half compares the archive's rows for the label with ESPN's played games BY EVENT ID.
// `by` is the function, `label` the archive's `sport` for its rows, `since` the first ET day it covers (the live half expects no row before it), `table` where the rows are, and `contextQuery` what a
// caller adds to /context/date/<day> to be served them (they are in a table of their own, so the default response is unchanged: src/cbb-archive.js says why).
export const SEEDED_ELSEWHERE = {
    cbb: {
        by: 'seedCbbArchive',
        label: 'CBB',
        table: 'cbb_games',
        contextQuery: 'include=cbb',
        // The first ET day the seeder covers: its first journalism tick (2026-12-02) reads yesterday, today and tomorrow. A day before this has no CBB rows and is not a gap, so the live half of the gate does not expect any.
        since: '2026-12-01',
        why: 'a LEAGUES row would also feed the journalism slate lines, the odds snapshot and the brief queue (a cbb game is neither written about nor priced), and the three LEAGUES walkers read no per-row query, so they would archive ESPN\'s featured board instead of the Division I day; and its rows are in a table of their own because every reader of regular_season_games that takes a day\'s rows with no sport filter would otherwise treat 15 to 76 college games a day as pro games',
        evidence:
            "Replaces the exclusion recorded earlier on 2026-12-02 (consumer: none; the walkers read no espnQuery). The consumer now exists: field-tonight builds its slate from /context/date and shows a card per cbb game " +
            "(the owner's option C and conference set 2). The board: V2_LEAGUES.cbb.espnQuery 'groups=50&limit=400' is read by seedCbbArchive itself, the same query handleV2Games sends, because ESPN's default board is a " +
            "featured subset: 11 of the 66 events on 2026-12-01 and 1 of 76 on 2026-11-28 (outbox/cbb-source-probe-20261202T040022Z.json, seven ET days). Volume: 15 to 76 games a day on those seven days (Thanksgiving week); " +
            "one D1 read per day and no write for a settled game. The table: a first version wrote regular_season_games and an adversarial review measured the pollution (a college blowout as the Phase 3 headline, Night Stars " +
            "1 to 31 games, the morning recap 16 of 16 college): src/cbb-archive.js. Precedent for a seeder of its own: seedAflwArchive, which is not on ESPN at all and so is outside this gate.",
    },
}

export const UNDECIDED = {
    afl: {
        question:
            'Australian rules is a team sport with two sides and a scoreboard, so the walker ' +
            'would handle it. Seed it, or exclude it for a stated coverage reason?',
        decidedBy: 'a human',
    },
    scochamp: {
        question:
            'Scottish Championship is served on demand from ESPN only (no BSD coverage). Seed it (archive rows and briefs), or leave it on demand?',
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
export function classify (key, espnLeague, seededSlugs, excluded = EXCLUDED, undecided = UNDECIDED, elsewhere = SEEDED_ELSEWHERE) {
    if (seededSlugs.has(espnLeague)) return 'seeded'
    if (elsewhere[key]) return 'seeded-elsewhere'
    if (excluded[key]) return 'excluded'
    if (undecided[key]) return 'undecided'
    return 'undeclared'
}
