#!/usr/bin/env node
// Combined verification for the repo's open STAGED items. Read-only. Dispatch
// this on any matchday; it answers all of them at once.
//
// RENAMED from verify-staged-2026-08-22.mjs on 2026-08-23, when a fourth item
// needed adding. A date in the filename guarantees one of two bad outcomes: a
// name that lies about what the file covers, or a new near-identical script per
// date. Staged items arrive continuously; the registry that verifies them is a
// standing thing, so it now has a standing name.
//
// WHY ONE PROBE: separate fixes ship with separate "verify on the next fixture"
// notes. Several ad-hoc queries later is how staged items rot into orphans
// (Rule 74). This makes verifying them a single run.
//
// OVERLAP WITH scripts/verify-epl-grounding.mjs IS DELIBERATE, AND THEY ARE NOT
// DUPLICATES. That file calls buildFPLMatchEventsContext directly on a live
// fixture and checks the club dictionary against bootstrap-static's current
// team list — neither is reachable from a D1 read, and both catch a class of
// break this file cannot see (a promoted club missing from a closed table). Its
// stage 3 does read the archive, which is the one place the two meet. Keep both;
// merging them would trade a cheap redundancy for the loss of the builder-level
// assertions.
//
// THE DESIGN RULE THAT MATTERS: every check reports PASS, FAIL or **PENDING**,
// and PENDING is never PASS. A check with no qualifying data yet has proved
// nothing. This session already caught one vacuous test — the gNN guard looked
// green only because no client writes had happened since the fix — and the fix
// was to demand a positive control. Same discipline here: each check states how
// many qualifying rows it found, and returns PENDING at zero.
//
// Baselines are the deploy commit times, so a row that predates the fix can
// never be counted as evidence for it.

import { writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { PROMPT_EXAMPLE_LITERALS } from '../src/journalism-quality.js';
import { selectScoringPlays } from '../src/context-assembler.js';
import { _discoverAFLRound, AFL_ROUND_DAYS_BACK, AFL_ROUND_DAYS_FORWARD } from '../src/wp-resolver.js';
import { sameAFLClub } from '../src/identity-resolver.js';
import { squiggleConfidenceFor } from '../src/afl-squiggle.js';
// The four verdicts moved to their own module so they can be exercised against
// known-bad payloads without a network round trip. Imported rather than copied:
// two copies of a decision are free to disagree, and this file IS the decision
// field-laboratory registers its staged items against.
import { closingAfterOpening, soccerOpeningCoverage,
         eplBriefEventGrounded, recapNamesScoringPlay,
         threadNotesCleanup, d1WriteProvenance, aflRoundInSeason, aflFinalsTip, aflRegularTip, squiggleContactSet, squiggleContactStateOf, aflapiContactSet, aflapiContactStateOf, uefaHistoryWritten, UEFA_HISTORY_WINDOWS,
         oddsBudgetCharging, vendorWatchWindowAligned, vendorWatchPayload, vendorWatchLogFiles,
         cflAbortRepeatLosesNothing, cflAbortRepeatPayload, cflAbortArtifactFiles, deployCommitResults, cfbSeederNote, CFB_NOTE_LABELLED_DAYS, lateDeficitServed, LATE_DEFICIT_SPORTS,
         nbaOncourtThresholds, nbaOncourtTerminal, nbaOncourtRetirable, summarizeServedPage, nbaLivePayload, nbaLiveLogFiles, NBA_LIVE_LOGS_FROM, fifaRankingsAnswers, nhlGioLiveShape, nhlGioLivePayload, nhlGioNativeFiles,
         DEAD_HOURS_RECAP_SINCE, deadHoursRecapPayload, deadHoursRecap } from './staged-verdicts.mjs';
import { extractNhlNative } from '../src/gio-nhl.js';

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
// Check 19 reads files the laboratory's probe workflow commits to field-laboratory outbox/. staged-verification.yml checks the laboratory out to this directory; `lab` is its `path:` and is pinned there by
// scripts/staged-verdicts-check.mjs. The variable is for running the executor by hand against another clone.
const LAB_DIR = process.env.LAB_DIR || 'lab';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// Deploy baselines (git commit times, UTC).
// BASELINE MOVED 2026-08-22 21:13, and the reason is the whole point of this
// check. 887c843's date gate fixed ONE of three closing_odds writers. The
// diagnostic then attributed the 41 failing rows to a third writer that logged
// nothing: /archive/game, whose `start_time` gate did not test finality, so it
// wrote closing_odds for games that had not kicked off -- and, worse, pre-filled
// the column so AmbientDO's `WHERE closing_odds IS NULL` guard could never match.
// a1937eb then found the second cause: captured_at was stamped `new Date()` even
// for noon-UTC historical snapshots, so this check was comparing cron execution
// order rather than market time.
//
// Both landed in deploy 834 (21:13:25Z). Rows written before it cannot testify
// about them -- including the 41 already in the table, which are dated
// 2026-08-22 and would otherwise keep this check red permanently. That is the
// same "judged by rows it never touched" error this check shipped with in its
// first version and check 3 shipped with in its second; the baseline has to
// move with the fix it measures.
const T_ODDS_BACKFILL_FIX = '2026-08-22 21:13:25';  // deploy 834: f6fa820 finality gate + a1937eb captured_at
const T_ALIASES_COMPLETE  = '2026-08-21 23:24:27';  // bb04fc8 last alias commit
const T_FPL_EVENTS        = '2026-08-22 00:20:10';  // eb02ac7 fpl_match_events corrected
// The two halves of check 3 test two different fixes and therefore need two
// different baselines. Event-grounding is eb02ac7; freedom from prompt-example
// literals is 5f2fabb, which landed eighteen hours later. Judging the leak
// assertion from the earlier baseline makes it FAIL forever on briefs written
// before the leak fix existed -- the identical error check 1 shipped with.
const T_2F_LEAK_FIX       = '2026-08-22 18:36:10';  // 5f2fabb promptExampleLeaks corrected
const T_MATCH_EVENTS      = '2026-08-23 06:12:03';  // 644d7f6 match_events context source
// cd9b2e3, deploy run 32657982684, "Deploy to Cloudflare Workers" completed
// 18:25:56Z. This is when assembleContext was first CALLED by the live recap
// path. T_MATCH_EVENTS above is twelve hours earlier -- it marks when the
// match_events SOURCE was registered, which is a different event and was the
// wrong window for check 4: every recap written in that twelve-hour gap was
// generated with no context at all and was being scored as though it had some.
const T_RECAP_CONTEXT    = '2026-08-23 18:25:56';  // cd9b2e3 recap path assembles context
// Deploy run 47180009690 (head 6983a9f, which contains 9c7b4d1, the seeder's CFB/CBB competition note) completed 2026-12-03T19:31:56Z. A CFB row created after this can testify about the seeder's note;
// one created before it cannot. Same discipline as the baselines above.
const T_CFB_NOTE_DEPLOY  = '2026-12-03 19:31:56';

// Measured pre-fix baselines, so "improved" is a comparison and not a vibe.
const BASELINE = { EPL: 23.1, 'La Liga': 11.8 };

// Plain relay GET. Check 4 needs ESPN's scoring plays for a specific game, and
// /espn-summary is the only path to them the relay allows -- espnSummaryAllowed()
// permits /sports/{a}/{b}/summary and nothing else, which is why event ids come
// from D1's game_id rather than an ESPN scoreboard.
async function get(path) {
    const r = await fetch(`${RELAY}${path}`, { headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error(`HTTP ${r.status} on ${path}`);
    return r.json();
}

// Analytics Engine, read with the same token this repo deploys with.
//
// PROVEN AVAILABLE, not assumed: `ae-read-scope-probe.yml` asked for a count on
// 2026-09-02 and got HTTP 200. The CC-CMD it unblocks had said "no session
// credential covers" this read, which was written from reading rather than from
// trying.
//
// Returns null rather than throwing. A missing credential must not take down
// the five D1-backed checks that share this run — it is its own PENDING, and
// the reason travels with it.
async function ae(sql) {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    const account = process.env.CLOUDFLARE_ACCOUNT_ID;
    if (!token || !account) return { rows: null, why: 'no CLOUDFLARE_API_TOKEN/ACCOUNT_ID in this run' };
    try {
        const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'User-Agent': UA },
            body: sql,
        });
        if (!r.ok) return { rows: null, why: `AE HTTP ${r.status}` };
        const j = await r.json();
        return { rows: j.data ?? [], why: null };
    } catch (e) { return { rows: null, why: `AE ${String(e.message || e).slice(0, 80)}` }; }
}

async function d1(sql, params = []) {
    const r = await fetch(`${RELAY}/d1/execute`, {
        method: 'POST',
        headers: { 'X-FIELD-Relay': process.env.RELAY_SHARED_SECRET, 'Content-Type': 'application/json', 'User-Agent': UA },
        body: JSON.stringify({ sql, params }),
    });
    const t = await r.text();
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${t.slice(0, 200)}`);
    const j = JSON.parse(t);
    if (j.ok === false) throw new Error(`relay error: ${j.error}`);
    return j.results || [];
}

const EXPECTED_CHECKS = 22;
const m = { probed_at: new Date().toISOString(), query_ok: false, checks: [], error: null };
const add = (c) => m.checks.push(c);

try {
    // ── 1. Does closing now come AFTER opening? ─────────────────────────────
    // The defect was one snapshot written to both columns, so closing's
    // captured_at landed at or BEFORE opening's. Only games whose odds were
    // written after the date gate shipped can testify.
    // CORRECTED after the first run. The filter was `date >= date(fix)`, which
    // is the GAME's date, not when its odds were written. Games dated
    // 2026-08-21 were priced at 10:00 that morning -- twelve hours BEFORE the
    // 22:40 deploy -- so eighteen pre-fix rows qualified and the check reported
    // FAIL for a defect that had already been fixed. The fix cannot be judged by
    // rows it never touched.
    //
    // Two gates now: the game is dated strictly after the fix date, AND its
    // opening capture timestamp is genuinely after the deploy. The second is
    // the real test; the first just keeps the scan small.
    //
    // SPORT FILTER REMOVED 2026-08-22, and this was a real gap. The first
    // version restricted to ('MLB','WNBA','NBA','NHL') because those were the
    // sports I expected the fix to unblock. The live desk then showed today's
    // EPL fixtures rendering "open/close NOT SEQUENCED" -- the exact defect --
    // while this check reported PENDING, because soccer was excluded from the
    // query. A check that cannot see the failing case is worse than no check:
    // it reports calm. The fix applies to every sport, so the query now does
    // too.
    const seq = await d1(
        `SELECT id, sport, date, opening_odds, closing_odds
         FROM regular_season_games
         WHERE opening_odds IS NOT NULL AND closing_odds IS NOT NULL
           AND date > date(?)
         ORDER BY date DESC LIMIT 40`, [T_ODDS_BACKFILL_FIX.slice(0, 10)]);

    const seqRows = [];
    for (const g of seq) {
        let o, c;
        try { o = JSON.parse(g.opening_odds); c = JSON.parse(g.closing_odds); } catch { continue; }
        if (!o?.captured_at || !c?.captured_at) continue;
        // The decisive gate: odds written before the deploy cannot testify
        // about it, whatever the game's date says.
        if (new Date(o.captured_at) <= new Date(T_ODDS_BACKFILL_FIX + 'Z')) continue;
        const sequenced = new Date(c.captured_at) > new Date(o.captured_at);
        seqRows.push({
            id: g.id, sport: g.sport,
            open: o.captured_at, close: c.captured_at,
            sequenced,
            // Identical values are the other half of the old defect: one
            // snapshot in two columns. A real pair may legitimately be equal if
            // the market never moved, so this is reported, not failed on.
            identical_moneyline: JSON.stringify(o.moneyline) === JSON.stringify(c.moneyline),
        });
    }
    const sequencedCount = seqRows.filter(r => r.sequenced).length;
    add({
        id: 'closing_after_opening',
        what: 'closing_odds.captured_at > opening_odds.captured_at on games priced after the date gate',
        qualifying_rows: seqRows.length,
        status: closingAfterOpening({ rows: seqRows.length, sequenced: sequencedCount }),
        sequenced: sequencedCount,
        sample: seqRows.slice(0, 6),
    });

    // ── 2. Has soccer opening-odds coverage risen? ──────────────────────────
    // Compared against the measured pre-fix rate, and only over games dated
    // after the aliases landed. A rate computed over all history would be
    // dominated by the months the aliases were missing.
    // CORRECTED after the first run, and this is the SECOND time today the same
    // mistake has been made: the denominator included FUTURE fixtures. MLS is
    // pre-seeded months ahead, so 326 unplayed rows with legitimately no
    // opening line reported as 0% coverage. Only games that have actually been
    // played can carry an opening line, so only those count.
    //
    // Also `date >` rather than `>=`, for the same reason as check 1: a fixture
    // dated the day the aliases landed was priced that morning, before them.
    //
    // CORRECTED AGAIN 2026-08-22: `date < date('now')` excluded TODAY's games,
    // and today is the only day with fixtures since the aliases landed -- so the
    // check reported PENDING while a full EPL matchday sat in the table. Played
    // is a property of the game, not of the calendar: gate on finalized_at.
    const cov = await d1(
        `SELECT sport, COUNT(*) AS games,
                SUM(CASE WHEN opening_odds IS NOT NULL THEN 1 ELSE 0 END) AS with_open
         FROM regular_season_games
         WHERE sport IN ('EPL','La Liga','Ligue 1','MLS')
           AND date > date(?) AND finalized_at IS NOT NULL
         GROUP BY sport`, [T_ALIASES_COMPLETE.slice(0, 10)]);
    const covRows = cov.map(r => ({
        sport: r.sport, games: r.games, with_open: r.with_open,
        pct: r.games ? Math.round(1000 * r.with_open / r.games) / 10 : null,
        baseline_pct: BASELINE[r.sport] ?? null,
    }));
    // SAMPLE-SIZE FLOOR, added 2026-08-22 on evidence.
    //
    // This check FAILed with "coverage fell for La Liga" off a single fixture:
    // 0 of 1, read as 0% against an 11.8% baseline. One row cannot carry a
    // percentage — the only two values it can produce are 0% and 100%, and
    // both will differ from any baseline, so at n=1 this check was guaranteed
    // to report either a regression or an improvement no matter what the
    // aliases did.
    //
    // The diagnostic (scripts/diagnose-staged-fails-2026-08-22.mjs) measured
    // the same two leagues over a 30-day window of played games: EPL 4/6 =
    // 66.7% against a 23.1% baseline, La Liga 2/9 = 22.2% against 11.8%. Both
    // ROSE. The reported La Liga regression was an artifact of the denominator,
    // not a real fall in coverage.
    //
    // Below the floor a sport reports PENDING, which is the honest state: not
    // enough fixtures yet to say. Four is the smallest n where a rate can
    // straddle a baseline rather than only hit 0 or 100.
    const MIN_GAMES_FOR_RATE = 4;
    const measurable = covRows.filter(r => r.games >= MIN_GAMES_FOR_RATE);
    const tooFew = covRows.filter(r => r.games > 0 && r.games < MIN_GAMES_FOR_RATE);
    const improved = measurable.filter(r => r.baseline_pct != null && r.pct > r.baseline_pct);
    const regressed = measurable.filter(r => r.baseline_pct != null && r.pct < r.baseline_pct);
    add({
        id: 'soccer_opening_coverage',
        what: 'EPL / La Liga opening-odds coverage above the pre-fix baseline (23.1% / 11.8%)',
        qualifying_rows: measurable.reduce((s, r) => s + r.games, 0),
        min_games_for_rate: MIN_GAMES_FOR_RATE,
        below_floor: tooFew.map(r => `${r.sport} (${r.with_open}/${r.games})`),
        status: soccerOpeningCoverage({ measurable, tooFew, improved, regressed, minGames: MIN_GAMES_FOR_RATE }),
        per_sport: covRows,
    });

    // ── 3. Does an EPL brief actually name a player? ────────────────────────
    // The ask's own artifact. Weakened deliberately from "a player who appears
    // in that fixture's stats" to a two-stage report: first, do EPL briefs
    // exist since the deploy at all; second, do they contain the block's
    // fingerprint. A join against FPL stats needs the fixture payload, which
    // this D1-only probe cannot reach — so what cannot be proved here is
    // reported as UNPROVEN rather than quietly claimed.
    //
    // STRENGTHENED 2026-08-22, because the weak version PASSED on a defective
    // brief. `game_recap_epl_401879321` was not the season template — so the
    // old assertion went green — while carrying "37 goals this season", a
    // literal lifted verbatim out of FIELD_VOICE_REGISTER's exemplar. The check
    // asserted the absence of one known failure and read as an all-clear for a
    // brief that was still fabricating a figure. That is the same shape as the
    // sport-filter and the `date <` gaps earlier today: a check built from a
    // partial model of its input can only see the failures that model admits.
    //
    // Second assertion added: no brief may contain any PROMPT_EXAMPLE_LITERALS
    // entry. The literals are imported from journalism-quality.js rather than
    // copied, so the check cannot drift from what Layer 2f actually polices.
    //
    // This is DELIBERATELY stricter than 2f itself. 2f's discriminator is
    // "present in the brief AND absent from the game context", which needs the
    // prompt — and D1 stores briefs, not prompts. So this probe drops condition
    // (c) and flags on presence alone. A brief that legitimately earns one of
    // these strings would be a false positive; that is the correct trade here,
    // because every literal is a specific figure attached to a specific named
    // player or venue in an exemplar, and the manifest names the row so a human
    // reads it rather than trusting the verdict blindly.
    const briefs = await d1(
        // COALESCE(updated_at, created_at) is the whole point of this query.
        //
        // Three brief writers use ON CONFLICT(id) DO UPDATE, so a brief can be
        // rewritten in place while created_at keeps its original value forever.
        // game_recap_epl_401879321 carried a fabricated "37 goals this season"
        // at 19:09 and was clean at 21:14 with a different length — regenerated
        // after the 2f fix, and invisible to a created_at filter, which still
        // read 18:30:53. This check therefore reported UNPROVEN while sitting on
        // the exact rewrite that proved the fix.
        //
        // updated_at is populated by the briefs_set_updated_at trigger. COALESCE
        // covers rows written before the migration ran.
        `SELECT id, brief_type, created_at, COALESCE(updated_at, created_at) AS written_at,
                LENGTH(brief_text) AS len,
                CASE WHEN brief_text LIKE '%through 0 matches%'
                       OR brief_text LIKE '%0 points through%' THEN 1 ELSE 0 END AS season_template,
                brief_text
         FROM briefs
         WHERE sport = 'EPL' AND COALESCE(updated_at, created_at) > ?
         ORDER BY COALESCE(updated_at, created_at) DESC LIMIT 10`, [T_FPL_EVENTS]);

    const briefRows = briefs.map(b => {
        const text = String(b.brief_text || '');
        return {
            id: b.id, created_at: b.created_at, written_at: b.written_at, len: b.len,
            brief_type: b.brief_type,
            season_template: !!b.season_template,
            leaked_literals: PROMPT_EXAMPLE_LITERALS.filter(lit => text.includes(lit)),
            excerpt: text.slice(0, 220),
        };
    });

    // ── The live/recap split, added 2026-08-22 on measured evidence ─────────
    //
    // A game_live brief is REWRITTEN every cycle while the match is on. One
    // Everton brief was observed in three different states in nine hours:
    //   14:22  "maintains a 107.7 DRTG, best in the NBA, despite playing soccer"
    //   19:17  "contrasting their 37 goals last season"
    //   23:31  clean — neither figure present any more
    // Two different fabricated exemplar figures, then neither.
    //
    // That makes a point-in-time snapshot UNABLE to prove leak-freedom for live
    // briefs. Reading clean proves only that the current text is clean; the leak
    // this query would have caught may already have been overwritten, which is
    // exactly what happened to Everton twice. Asserting PASS off that would be
    // the vacuous-test trap this file was built to avoid.
    //
    // game_recap is different: written once when the match finalises and left
    // alone, so a snapshot of it is a real measurement.
    //
    // So the assertion runs on recaps, and live briefs are reported as sampled
    // rather than proven. The desk and D1 agree on the Brentford text, so this
    // is churn in the row, not the desk reading some other source — worth
    // stating, because "the check disagrees with the screenshot" has a much
    // more alarming explanation that was ruled out rather than assumed.
    const isLive  = (b) => String(b.brief_type || b.id).includes('live');
    const recaps  = briefRows.filter(b => !isLive(b));
    const liveOnes = briefRows.filter(isLive);
    const grounded = briefRows.filter(b => !b.season_template);
    // Only briefs written after the LEAK fix can testify about the leak fix.
    // The first run of this assertion failed on two briefs from 10:02 and
    // 18:30, both before 5f2fabb deployed at 18:36 -- rows the fix never
    // touched. Older leaking briefs stay in the manifest as history, since
    // they are the evidence the leak was real, but they cannot fail the run.
    const written = (b) => b.written_at || b.created_at;
    const postLeakFix = recaps.filter(b => written(b) > T_2F_LEAK_FIX);
    const leaking = postLeakFix.filter(b => b.leaked_literals.length);
    const historicalLeaks = recaps.filter(b =>
        b.leaked_literals.length && written(b) <= T_2F_LEAK_FIX);
    // Reported, never asserted on. See the split rationale above.
    const liveLeaking = liveOnes.filter(b => b.leaked_literals.length);

    // Order matters: a leak is reported even when a brief also clears the
    // template test, because that is exactly the case the old check missed.
    const liveNote = liveOnes.length
        ? ` | live: ${liveLeaking.length}/${liveOnes.length} leaking right now (sampled, not asserted — live briefs are rewritten every cycle)`
        : '';

    const briefStatus = eplBriefEventGrounded({
        briefRows: briefRows.length, leaking, postLeakFix: postLeakFix.length,
        grounded: grounded.length, historicalLeaks: historicalLeaks.length, liveNote,
    });

    add({
        id: 'epl_brief_event_grounded',
        what: 'EPL briefs since fpl_match_events deployed: not a season-stat template (all types) AND free of prompt-example literals (game_recap only — see asserted_on)',
        qualifying_rows: briefRows.length,
        status: briefStatus,
        literals_checked: PROMPT_EXAMPLE_LITERALS.length,
        recaps_since_leak_fix: postLeakFix.length,
        live_briefs_sampled: liveOnes.length,
        live_briefs_leaking_now: liveLeaking.map(b => ({ id: b.id, literals: b.leaked_literals })),
        asserted_on: 'game_recap only — live briefs are rewritten every cycle, so a snapshot cannot prove leak-freedom for them',
        historical_leaks_before_fix: historicalLeaks.map(b => ({ id: b.id, created_at: b.created_at, literals: b.leaked_literals })),
        note: 'Player-name-against-fixture-stats is NOT asserted here: that join needs the FPL payload, which this D1-only probe does not fetch. Read the excerpts. The literal check drops Layer 2f\'s "absent from context" condition because D1 stores briefs, not prompts — so it is stricter than 2f, not equivalent to it.',
        sample: briefRows,
    });


    // ── 4. Do recaps name what happened in the game? ────────────────────────
    //
    // Ask 5 of CC-CMD-2026-08-20-brief-data-quality, deployed 644d7f6. The
    // context source match_events feeds ESPN's own scoring-play prose into the
    // prompt. STAGED because it needs a slate to run after the deploy.
    //
    // THIS IS A JOIN, NOT A VIBE CHECK. The tempting version greps the brief
    // for scoring verbs ("scored", "homered", "makes") and calls a match a
    // pass. That proves nothing: a season-stat template says "scored 4.7 runs
    // per game" and would sail through. So this pulls the ACTUAL scoring plays
    // for that exact game from ESPN, extracts the names in them, and asks
    // whether the brief names any of those people. A brief can only pass by
    // naming someone who really did score in the game it is about.
    //
    // Team names are excluded from the candidate set. "Arsenal" appears in
    // every Arsenal play text and in every Arsenal brief, grounded or not, so
    // counting it would make the check pass on a template.
    // Columns are the briefs table's ACTUAL ones. The first version of this
    // query selected home_team/away_team, which do not exist on briefs -- run 13
    // died on `no such column: home_team`. Team names come from the ESPN summary
    // this check already fetches, via the header.competitions[0].competitors
    // shape src/index.js reads in two places.
    //
    // GENERATED vs TOUCHED. The first version selected
    // `COALESCE(updated_at, created_at) AS written_at` and windowed on it, which
    // collapses two different facts and then discards both components. A row
    // whose prose was produced at 14:00 under the old prompt and whose row was
    // TOUCHED at 02:16 -- a re-archive, a repair, a KV->D1 sync -- enters the
    // window looking exactly like prose written fresh at 02:16, and is then
    // scored as evidence about wiring that did not exist when its text was
    // written. Both columns are selected and kept separate now; only rows whose
    // created_at is after the deploy testify about the wiring.
    //
    // This is the same defect as the `entries` count in stale-data-sentinel.js
    // and the rebased boundary sha: a value that looks like the answer while
    // measuring something adjacent to it.
    const recapRows = await d1(
        `SELECT id, sport, game_id, created_at, updated_at,
                COALESCE(updated_at, created_at) AS written_at,
                brief_text
         FROM briefs
         WHERE brief_type = 'game_recap'
           AND sport IN ('MLB','WNBA','NBA','NHL','NFL','EPL')
           AND COALESCE(updated_at, created_at) > ?
         ORDER BY COALESCE(updated_at, created_at) DESC LIMIT 12`, [T_RECAP_CONTEXT]);

    const SLUG = { MLB: 'sports/baseball/mlb', NBA: 'sports/basketball/nba',
                   WNBA: 'sports/basketball/wnba', NHL: 'sports/hockey/nhl',
                   NFL: 'sports/football/nfl', EPL: 'sports/soccer/eng.1' };
    const CONTAINER = { MLB: 'plays', NBA: 'plays', WNBA: 'plays', NHL: 'plays',
                        NFL: 'scoringPlays', EPL: 'keyEvents' };
    // Words that are capitalised in ESPN prose but are not people.
    const NOT_A_NAME = new Set(['Goal', 'Kick', 'Yd', 'Run', 'Pass', 'Wrist', 'Shot',
        'Quarter', 'Period', 'Half', 'Inning', 'Penalty', 'Assist', 'Assists',
        'Field', 'Left', 'Right', 'Center', 'Centre', 'Own', 'Extra', 'Point']);

    const evidence = [];
    for (const r of recapRows) {
        const sport = String(r.sport);
        const gid = String(r.game_id || '');
        // testable is its own flag, not derived from espn_ok. A successful fetch
        // that yields no team-word exclusion set is a row that must ABSTAIN, and
        // conflating that with "the fetch failed" hides why.
        // `generated` is the whole point of carrying both columns: a row TOUCHED
        // after the deploy carries prose written before it, and cannot testify
        // either way about whether context reached the prompt.
        const row = { id: r.id, sport, game_id: gid, written_at: r.written_at,
                      created_at: r.created_at ?? null, updated_at: r.updated_at ?? null,
                      generated: String(r.created_at || '') > T_RECAP_CONTEXT,
                      espn_ok: false, testable: false, scoring_items: 0,
                      names_in_plays: [], team_words: [],
                      names_in_brief: [], grounded: false, why: null };
        if (!/^\d{6,}$/.test(gid) || !SLUG[sport]) { row.why = 'no usable ESPN event id'; evidence.push(row); continue; }
        try {
            const d = await get(`/espn-summary/${SLUG[sport]}/summary?event=${gid}`);
            const raw = Array.isArray(d[CONTAINER[sport]]) ? d[CONTAINER[sport]] : [];
            const items = CONTAINER[sport] === 'scoringPlays' ? raw : raw.filter(x => x.scoringPlay === true);
            row.espn_ok = true;
            row.scoring_items = items.length;
            if (!items.length) { row.why = 'ESPN lists no scoring plays for this event'; evidence.push(row); continue; }

            // Team names from the summary's own header, the shape src/index.js
            // reads in two places. Without them "Arsenal" -- which appears in
            // every Arsenal play text AND in every Arsenal brief, grounded or
            // not -- would count as a scorer and pass a season template.
            const competitors = d?.header?.competitions?.[0]?.competitors || [];
            const teamWords = new Set(competitors
                .flatMap(c => [c.team?.displayName, c.team?.shortDisplayName, c.team?.name])
                .filter(Boolean).flatMap(t => String(t).split(/\s+/)));
            row.team_words = [...teamWords];
            if (!teamWords.size) {
                // No exclusion set means a team-name match would read as a
                // scorer. That is worse than no answer, so this row does not
                // testify. Not a fallback to a weaker test -- an abstention.
                row.why = 'no competitors in the ESPN header; team-word exclusion unavailable';
                evidence.push(row); continue;   // testable stays false
            }
            const names = new Set();
            for (const it of selectScoringPlays(items)) {
                for (const tok of String(it.text || '').match(/\b[A-Z][a-z'\u00C0-\u024F]{3,}\b/g) || []) {
                    if (!NOT_A_NAME.has(tok) && !teamWords.has(tok)) names.add(tok);
                }
            }
            row.names_in_plays = [...names].slice(0, 25);
            const text = String(r.brief_text || '');
            row.names_in_brief = [...names].filter(n => text.includes(n));
            row.grounded = row.names_in_brief.length > 0;
            // Only now: ESPN answered, it listed scoring plays, and the team-word
            // exclusion existed. Anything short of all three abstains.
            row.testable = row.names_in_plays.length > 0;
            if (!row.testable) row.why = 'no candidate names left after excluding team words';
            if (!row.grounded) row.why = 'brief names nobody who scored in this game';
        } catch (e) { row.why = `ESPN fetch failed: ${String(e.message || e)}`; }
        evidence.push(row);
    }

    // Only rows where ESPN actually had scoring plays can testify. A 0-0 draw
    // and a fetch failure are both "no evidence", not "the fix is broken" —
    // the same PENDING-is-not-PASS discipline the other three checks use, and
    // for the same reason: a check that fails on absent data gets ignored.
    // Only rows GENERATED after the deploy are scored. A touched row is counted
    // and reported, never folded into the ratio -- letting it in is how a check
    // reports a failure of a build that had not shipped yet.
    const generated = evidence.filter(e => e.generated);
    const touched = evidence.filter(e => !e.generated);
    const testable = generated.filter(e => e.testable);
    const named = testable.filter(e => e.grounded);
    const meStatus = recapNamesScoringPlay({
        recapRows: generated.length, testable: testable.length, named: named.length,
    });

    add({
        id: 'recap_names_a_scoring_play',
        what: 'game_recap briefs GENERATED since the recap path began assembling context (cd9b2e3, 2026-08-23 18:25:56) name a player who appears in that game\'s ESPN scoring plays',
        qualifying_rows: recapRows.length,
        generated_rows: generated.length,
        touched_rows: touched.length,
        touched_ids: touched.map(t => `${t.id} created ${t.created_at} updated ${t.updated_at}`),
        testable_rows: testable.length,
        status: meStatus,
        method: 'per-row join: ESPN scoring plays for the brief\'s own game_id -> capitalised name tokens minus team words -> substring test against brief_text. A brief passes only by naming a real scorer in the game it is about; scoring VERBS are deliberately not accepted, since a season-stat template contains them too.',
        note: 'Scored over GENERATED rows only. A row whose created_at predates the deploy carries pre-deploy prose and is listed in touched_ids rather than counted — the 2026-08-24 run read 9/12 while windowing on COALESCE(updated_at, created_at) against the match_events deploy, twelve hours before the recap path assembled anything, so an unknown number of those 12 were being scored for a build that had not shipped when their text was written. PARTIAL over generated rows is still expected on some slates: a recap can legitimately lead on something other than a scorer. 0/N over generated rows is the real signal that the block is not reaching the prompt, and the assembler budget skip is the first thing to check, not ESPN.',
        evidence,
    });

    // ── 5. Does the hourly cleanup cron actually sweep? ────────────────────
    // cc-session-2026-07-20-game-thread-relay.md has read "**STAGED** — fires at
    // next :30 mark post-deploy" for 34 days. The cron has run ~816 times since.
    // Found by staged-verifier-check.mjs on its first run; this is the executor
    // it was missing.
    //
    // A grace window of one hour, because the sweep fires at :30: a row that
    // expired four minutes ago is not evidence of anything. Only rows expired
    // longer than the cron's own interval can testify against it.
    const GRACE_MS = 60 * 60 * 1000;
    const notes = await d1(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN expires_at < ? THEN 1 ELSE 0 END) AS expired_beyond_grace
         FROM game_thread_notes`, [Date.now() - GRACE_MS]);
    const total = notes.rows?.[0]?.total ?? notes[0]?.total ?? 0;
    const beyond = notes.rows?.[0]?.expired_beyond_grace ?? notes[0]?.expired_beyond_grace ?? 0;
    add({
        id: 'thread_notes_cleanup',
        what: 'the 30 * * * * cron deletes game_thread_notes rows past expires_at',
        qualifying_rows: total,
        status: threadNotesCleanup({ total, expiredBeyondGrace: beyond }),
        grace_window: '1 hour — the sweep fires at :30, so a just-expired row proves nothing',
        expired_beyond_grace: beyond,
        note: 'STAGED in cc-session-2026-07-20-game-thread-relay.md since 2026-07-20 with no executor. The cron has fired ~816 times since; this is the first thing that asks whether any of them worked.',
    });

    // ── 6. Has the D1 write provenance instrumentation named the second writer? ─
    // CC-CMD-2026-09-02-d1-write-provenance carries the STAGED claim this
    // answers. The window is 48h because both observed dash-scheme writes landed
    // the day AFTER a game, so a window without such a day proves nothing — which
    // is why gameDaysInWindow is measured rather than assumed.
    //
    // THE BLOB CONTRACT IS SET HERE, because the instrumentation does not exist
    // yet: every provenance write puts index1 = 'd1-write' and blob1 = the id
    // scheme it observed ('control' for the deliberate control write, 'dash' for
    // a dash-scheme INSERT). Task 2 of that CC-CMD must write to match, and the
    // document says so.
    const WINDOW_H = 48;
    const everQ = await ae(`SELECT sum(_sample_interval) AS n FROM field_jq_analytics WHERE index1 = 'd1-write' FORMAT JSON`);
    const winQ = await ae(
        // SUM THE SAMPLE INTERVAL, DO NOT COUNT ROWS. Measured 2026-09-03: a
        // Worker invocation that wrote two provenance points produced ONE row
        // carrying `_sample_interval = 2`; the invocation that wrote one produced
        // a row with 1. Analytics Engine keeps a subset per invocation and records
        // how many each surviving row stands for, so `countIf` undercounts by
        // exactly the factor the dataset is already telling us about. The two
        // writes in a pair always target the same row id and so carry the same
        // blob1, which is why the SCHEME survives sampling even though the site
        // name may not.
        `SELECT sum(if(blob1 = 'control', _sample_interval, 0)) AS control,
                sum(if(blob1 = 'dash', _sample_interval, 0)) AS dash
         FROM field_jq_analytics
         WHERE index1 = 'd1-write' AND timestamp > NOW() - INTERVAL '${WINDOW_H}' HOUR FORMAT JSON`);

    if (everQ.rows === null || winQ.rows === null) {
        add({
            id: 'd1_write_provenance',
            what: 'the provenance call names the second writer of dash-scheme rows',
            status: `PENDING — the Analytics Engine read did not run (${everQ.why || winQ.why}); nothing was measured`,
            note: 'Not a failure of the instrumentation — a failure to look. The read is permitted with CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID, measured HTTP 200 on 2026-09-02 by ae-read-scope-probe.yml.',
        });
    } else {
        const num = (rows, k) => Number(rows?.[0]?.[k] ?? 0);
        // Days in the window that actually had a game. `date` is the column this
        // table is queried on everywhere else in src/index.js.
        const since = new Date(Date.now() - WINDOW_H * 3600 * 1000).toISOString().slice(0, 10);
        const days = await d1(
            `SELECT COUNT(DISTINCT date) AS n FROM regular_season_games WHERE date >= ?`, [since]);
        const gameDays = Number(days.rows?.[0]?.n ?? days[0]?.n ?? 0);
        const everEntries = num(everQ.rows, 'n');
        const controlEntries = num(winQ.rows, 'control');
        const dashEntries = num(winQ.rows, 'dash');
        add({
            id: 'd1_write_provenance',
            what: 'the provenance call names the second writer of dash-scheme rows',
            window_hours: WINDOW_H,
            ever_entries: everEntries,
            control_entries: controlEntries,
            dash_entries: dashEntries,
            game_days_in_window: gameDays,
            // FALSE, and stated rather than inferred: this run reads the
            // dataset and never writes a control. Only
            // d1-write-provenance-verify does, and it is dispatch-only.
            control_attempted: false,
            status: d1WriteProvenance({ everEntries, controlEntries, dashEntries, windowHours: WINDOW_H, gameDaysInWindow: gameDays, controlAttempted: false }),
            note: 'blob1 carries the id scheme observed: control | dash. The dataset held zero d1-write entries when this check was written, so PENDING is the expected reading until the instrumentation deploys.',
        });
    }

    m.query_ok = true;
} catch (e) { m.error = String(e.message || e); }

// Check 7 — is the odds budget guard charging through D1 yet?
//
// Task 1 of CC-CMD-2026-09-18 shipped the schema with no caller; Task 2 is its
// caller. This is the executor that clears that STAGED claim without a human
// remembering to look — and it exists because the claim was FILED WITHOUT ONE
// on 2026-09-19, which took deploy.yml red at "a staged claim names a verifier
// that exists and runs" and left the relay undeployed across two commits.
//
// A MISSING TABLE IS A STATE, NOT AN ERROR. The tables are created lazily on
// first use, so "no such table" is the normal pre-Task-2 answer; letting it
// throw would take query_ok false and blind the other six checks.
try {
    const today = new Date().toISOString().slice(0, 10);
    let tablesExist = true, dayRows = 0, charged = 0;
    try {
        const rows = await d1('SELECT day, used FROM odds_budget WHERE day = ?1', [today]);
        dayRows = rows.length;
        charged = rows.length ? Number(rows[0].used) || 0 : 0;
    } catch (e) {
        if (/no such table/i.test(String(e.message || e))) tablesExist = false;
        else throw e;
    }
    // The same day's KV counter, so a QUIET day reads PENDING instead of FAIL.
    // Read from /budget/odds rather than recomputed: that route is what the
    // guard itself reports, so the two numbers cannot drift apart here.
    let kvUsed = 0;
    try {
        const r = await fetch(`${RELAY}/budget/odds?date=${today}`, { headers: { 'User-Agent': UA } });
        const j = await r.json();
        kvUsed = Number(j?.daily?.used) || 0;
    } catch (_) { /* stays 0, which only makes the verdict more cautious */ }

    add({
        id: 'odds_budget_charging',
        what: 'the odds budget guard charges today through D1 odds_budget, not only KV odds:daily:*',
        qualifying_rows: dayRows,
        tables_exist: tablesExist,
        d1_used_today: charged,
        kv_used_today: kvUsed,
        status: oddsBudgetCharging({ tablesExist, dayRows, charged, kvUsed }),
    });
} catch (e) {
    add({
        id: 'odds_budget_charging',
        what: 'the odds budget guard charges today through D1 odds_budget, not only KV odds:daily:*',
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 8: the vendor watch's window-aligned verdict (docs/CC-CMD-2026-10-13-vendor-residual-window.md, done condition 3) ──
// Reads the committed log of the first scheduled run dated 2026-11-02 or later, and the last row of the series that run stores. Files, not D1 or the relay: the watch commits both.
try {
    const logs = vendorWatchLogFiles(readdirSync('outbox'));
    const series = JSON.parse(readFileSync('outbox/odds-daily-vs-vendor-series.json', 'utf8'));
    const p = vendorWatchPayload(logs.map((f) => ({ f, t: readFileSync(`outbox/${f}`, 'utf8') })), series);
    add({
        id: 'vendor_watch_window_aligned',
        what: 'the first scheduled odds-daily-vs-vendor run after Task 1 that judges the window prints the window-aligned verdict, the labelled UTC-day diagnostic and the known CI spend, and stores a numeric D1 ledger reading (the judged window\'s BASELINE row predates ledger_source when it is the 2026-11-01 row, and the watch accepts it on its number alone: PASS does not show where that baseline came from)',
        qualifying_rows: p.judgedLogs,
        logs_since: p.logsSince,
        decided_by: p.log || null,
        series_row: p.seriesRow,
        status: vendorWatchWindowAligned(p),
    });
} catch (e) {
    add({
        id: 'vendor_watch_window_aligned',
        what: 'the first scheduled odds-daily-vs-vendor run after Task 1 prints the window-aligned verdict',
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 9: the CFL registration fix holds in production (docs/CC-CMD-2026-10-13-vendor-residual-window.md, done condition 4) ──
// Reads the committed artifacts of scripts/cfl-abort-experiment.mjs; the newest one made by the calibrated schedule (it records latency_samples_ms) decides. Files, not D1 or the relay.
try {
    const files = cflAbortArtifactFiles(readdirSync('outbox'));
    const p = cflAbortRepeatPayload(files.map((f) => ({ f, a: JSON.parse(readFileSync(`outbox/${f}`, 'utf8')) })));
    add({
        id: 'cfl_abort_repeat_loses_nothing',
        what: 'a repeat of the CFL abort experiment, after the waitUntil registration fix, returns abort-loses-nothing with at least 3 abandoned calls cut (the busy-day read of 2026-11-07 is read by hand and is not part of this verdict)',
        qualifying_rows: p.repeats,
        artifacts_on_file: p.artifacts,
        decided_by: p.file || null,
        status: cflAbortRepeatLosesNothing(p),
    });
} catch (e) {
    add({
        id: 'cfl_abort_repeat_loses_nothing',
        what: 'a repeat of the CFL abort experiment returns abort-loses-nothing',
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── 10. Did the fixed `Commit results` step work on a real deploy? ────────────
// docs/CC-CMD-2026-09-14-git-state-swallow-sweep.md STAGED item. Read from the
// GitHub Actions API with the workflow's own GITHUB_TOKEN (actions: read). The
// newest Deploy run created after the fix whose `verify` job RAN is the one that
// tests it; a run stopped at a deploy gate skips `verify` and is not evidence.
try {
    const GH = 'https://api.github.com/repos/jeffunglesbee-create/field-relay-nba';
    const FIX_AT = '2026-11-19T02:52:39Z';
    const gh = async (path) => {
        const r = await fetch(`${GH}${path}`, { headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'field-staged-verification' } });
        if (!r.ok) throw new Error(`GitHub ${r.status} ${path}`);
        return r;
    };
    if (!process.env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is not set');
    const runs = (await (await gh(`/actions/workflows/deploy.yml/runs?per_page=30&created=%3E${FIX_AT}`)).json()).workflow_runs;
    if (!Array.isArray(runs)) throw new Error('the runs listing has no workflow_runs array');
    let chosen = null;
    for (const run of runs) {   // newest first
        if (run.status !== 'completed') continue;
        const jobs = (await (await gh(`/actions/runs/${run.id}/jobs`)).json()).jobs;
        const verify = Array.isArray(jobs) ? jobs.find(j => j.name === 'verify') : null;
        if (!verify || verify.conclusion === 'skipped' || !Array.isArray(verify.steps)) continue;
        const step = verify.steps.find(st => st.name === 'Commit results');
        if (!step || step.conclusion === 'skipped') continue;
        const log = await (await gh(`/actions/jobs/${verify.id}/logs`)).text();
        // The step's own section: from its first command to the next step's group.
        const start = log.indexOf('##[group]Run git config user.name "github-actions[bot]"');
        // It ends at the next step or, for the job's last step, at "Post job cleanup.".
        const ends = start < 0 ? [] : [log.indexOf('##[group]Run ', start + 10), log.indexOf('Post job cleanup.', start)].filter(i => i > 0);
        const seg = start < 0 ? '' : log.slice(start, ends.length ? Math.min(...ends) : undefined);
        chosen = { run, step, seg, sectionFound: start >= 0 };
        break;
    }
    const v = chosen
        ? { found: true, deployConclusion: chosen.run.conclusion, stepConclusion: chosen.step.conclusion,
            pushed: /Pushed verification note on attempt \d+\./.test(chosen.seg),
            // An emitted error is a line whose text, after the timestamp, begins with ##[error].
            // The step's echoed script contains `echo "::error::..."` as source, which is not one
            // (measured on run 44443119261's verify log).
            errorLines: chosen.seg.split('\n').filter(l => /^\S+\s##\[error\]/.test(l)).length + (chosen.sectionFound ? 0 : 1) }
        : { found: false };
    add({
        id: 'deploy_commit_results',
        what: "deploy.yml's verify job Commit results step, as fixed on 2026-11-19, pushes its note on a real deploy",
        qualifying_rows: chosen ? 1 : 0,
        status: deployCommitResults(v),
        run: chosen ? { id: chosen.run.id, created_at: chosen.run.created_at, head_sha: chosen.run.head_sha } : null,
        evidence: v,
        coverage: `checked ${runs.length} Deploy run(s) created after ${FIX_AT}; ${chosen ? 'the newest whose verify job ran' : 'none reached its verify job'}`,
    });
} catch (e) {
    add({
        id: 'deploy_commit_results',
        what: "deploy.yml's verify job Commit results step, as fixed on 2026-11-19, pushes its note on a real deploy",
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 11: AFL round discovery on a real in-season slate (docs/CC-CMD-2026-11-24-afl-round-discovery-sends-a-date-range.md) ──
// The window and the function are the resolver's own (exported for this); the EXPECTATION is the relay's /v2/games adapter, which reads each event's
// week.number by another path, so the check is not the code verifying itself. Off-season there is no game with a round and the verdict is PENDING.
try {
    const now = new Date();
    const days = [];
    for (let k = -AFL_ROUND_DAYS_BACK; k <= AFL_ROUND_DAYS_FORWARD; k++) days.push(new Date(now.getTime() + k * 86400000).toISOString().slice(0, 10));
    const games = [];
    for (const d of days) {
        const j = await get(`/v2/games?sport=afl&date=${d}`);
        for (const g of (j.games || [])) if (typeof g.round === 'number' && g.home && g.home.name) games.push(g);
    }
    const first = games[0] || null;            // days are in order, so this is the earliest game, and so its home club's earliest in the window
    const discovered = first ? await _discoverAFLRound(first.home.name) : null;
    add({
        id: 'afl_round_in_season',
        what: 'the AFL resolver finds the round of a game on the slate in front of it, the one the relay adapter reports',
        qualifying_rows: games.length,
        club: first ? first.home.name : null,
        expected_round: first ? first.round : null,
        discovered_round: discovered ? discovered.round : null,
        coverage: `read ${days.length} day(s) of /v2/games?sport=afl, ${games.length} game(s) carrying a round; one club checked`,
        status: aflRoundInSeason({ gamesInWindow: games.length, expectedRound: first ? first.round : null, discoveredRound: discovered ? discovered.round : null }),
    });
} catch (e) {
    add({
        id: 'afl_round_in_season',
        what: 'the AFL resolver finds the round of a game on the slate in front of it, the one the relay adapter reports',
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Checks 12 and 13: the relay serves an AFL game its OWN Squiggle tip, a final (12) and a regular-season game (13) ──
// docs/CC-CMD-2026-11-24-afl-finals-round-and-journalism-club-match.md, Part C, and docs/CC-CMD-2026-11-24-afl-squiggle-reads-and-the-round-label.md, Item 5.
// One body, two kinds of game: the verdict (scripts/staged-verdicts.mjs, aflGameTip) and the kind of Squiggle game picked (isGame) are what differ.
// WHICH GAME IS CHECKED IS DECIDED BY SQUIGGLE, NOT BY ESPN. The relay recognises a final by ESPN's event.season.type 3, and that premise is established for completed games only
// (ESPN's season.type follows its own calendar window; a scheduled final typed 2 would be served ESPN's week as a round). A reference that chose finals by the same field could not
// notice it failing, and would read PENDING all season. So the game is the first one in the ten-day window that SQUIGGLE says is a final (is_final > 0) or a regular game, joined
// to ESPN's event by the exact kickoff instant and the clubs, and its tip is read by game id: not the relay's join (a final by its clubs and Melbourne kickoff day, a regular game
// by ESPN's week read as Squiggle's round), so the two do not share the join. The club identity (sameAFLClub, squiggleConfidenceFor's team ids) IS shared with the relay:
// scripts/check-afl-*.mjs assert it against all 18 clubs. The relay is read for the day ESPN listed the event under, the day /v2/games itself passes to ESPN.
// SQUIGGLE IS READ THROUGH THE RELAY, NOT DIRECTLY. A GitHub runner is refused by api.squiggle.com.au with HTTP 403 (measured 2026-11-25 01:20Z, run 45524946667: every `team=` read, with the
// relay's own User-Agent; Squiggle's changelog warns that clients without a contact address "may now be blocked at edge level (particularly if they run from a server farm)"), while the
// relay's Cloudflare egress is served, cache-busted queries included (probe_relay_route, 2026-11-25). The relay's /squiggle route forwards the same `?q=` query unchanged
// (src/index.js, pathname.startsWith('/squiggle')), so the reference still reads Squiggle's own rows by its own query, by another path than the journalism context's code.
// The relay's User-Agent carries the owner's contact address from the Worker secret SQUIGGLE_CONTACT (docs/CC-CMD-2026-11-24-afl-squiggle-reads-and-the-round-label.md, Item 4; check 14 below).
async function aflOwnTip({ id, noun, isGame, verdict }) {
    const what = `the relay serves an AFL ${noun} its own Squiggle tip, the one Squiggle gives that game, not the tip of another round`;
    try {
        const now = new Date();
        const days = [];
        for (let k = -AFL_ROUND_DAYS_BACK; k <= AFL_ROUND_DAYS_FORWARD; k++) days.push(new Date(now.getTime() + k * 86400000).toISOString().slice(0, 10));
        const events = [];
        for (const d of days) {
            const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/australian-football/afl/scoreboard?dates=${d.replace(/-/g, '')}`, { headers: { 'User-Agent': UA } });
            if (!r.ok) throw new Error(`ESPN HTTP ${r.status} for ${d}`);
            const j = await r.json();
            for (const ev of (j.events || [])) if (ev) events.push({ ev, day: d });
        }
        const year = now.getUTCFullYear();
        const sq = (q) => get(`/squiggle?${q}`);
        const from = Date.parse(`${days[0]}T00:00:00Z`), to = Date.parse(`${days[days.length - 1]}T00:00:00Z`) + 86400000;
        const inWindow = ((await sq(`q=games;year=${year}`)).games || [])
            .filter(g => isGame(g) && g.unixtime * 1000 >= from && g.unixtime * 1000 < to).sort((a, b) => a.unixtime - b.unixtime);
        const clubsOf = ev => {
            const cs = (ev.competitions && ev.competitions[0] && ev.competitions[0].competitors) || [];
            return { home: (cs.find(c => c.homeAway === 'home') || {}).team?.displayName || '', away: (cs.find(c => c.homeAway === 'away') || {}).team?.displayName || '' };
        };
        let reference = 'none', expectedHome = null, served = 'absent', squiggleGame = null, espn = null;
        for (const g of inWindow) {
            const hit = events.find(e => { const c = clubsOf(e.ev); return Date.parse(e.ev.date) === g.unixtime * 1000
                && ((sameAFLClub(g.hteam, c.home) && sameAFLClub(g.ateam, c.away)) || (sameAFLClub(g.hteam, c.away) && sameAFLClub(g.ateam, c.home))); });
            if (hit) { squiggleGame = g; espn = hit; break; }
        }
        if (espn) {
            const { home: homeName } = clubsOf(espn.ev);
            const tip = ((await sq(`q=tips;year=${year};game=${squiggleGame.id};source=8`)).tips || []).find(t => t.source === 'Aggregate') || null;
            if (tip) { reference = 'found'; expectedHome = squiggleConfidenceFor(tip, homeName); }
            const rel = await get(`/v2/games?sport=afl&date=${espn.day}`);
            const g = (rel.games || []).find(x => String(x.espnEventId) === String(espn.ev.id));
            served = !g || !g.journalism ? 'absent' : (g.journalism.squiggle ? g.journalism.squiggle.homeConfidence : null);
        }
        add({
            id, what,
            qualifying_rows: inWindow.length,
            espn_event: espn ? { id: espn.ev.id, name: espn.ev.name, date: espn.ev.date, season_type: espn.ev.season ? espn.ev.season.type : null } : null,
            squiggle_game: squiggleGame ? { id: squiggleGame.id, round: squiggleGame.round, roundname: squiggleGame.roundname, is_final: squiggleGame.is_final } : null,
            expected_home_confidence: expectedHome,
            served_home_confidence: served,
            coverage: `read ${days.length} day(s) of ESPN's AFL scoreboard (${events.length} event(s)) and Squiggle's ${year} games: ${inWindow.length} ${noun}(s) in the window by Squiggle's own is_final; the first one with an ESPN event is checked`,
            status: verdict({ finalsInWindow: inWindow.length, gamesInWindow: inWindow.length, reference, expectedHome, served }),
        });
    } catch (e) {
        add({ id, what, qualifying_rows: 0, status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}` });
    }
}
// A final is a Squiggle game with is_final > 0 (codes 2-7), a regular game is_final 0. ESPN's own type is recorded in the manifest (espn_event.season_type) so a final typed 2 shows.
await aflOwnTip({ id: 'afl_finals_tip_in_season', noun: 'final', isGame: g => g.is_final > 0, verdict: aflFinalsTip });
await aflOwnTip({ id: 'afl_regular_tip_in_season', noun: 'regular-season game', isGame: g => !(g.is_final > 0), verdict: aflRegularTip });

// ── Check 14: the owner's Worker secret SQUIGGLE_CONTACT reaches Squiggle's User-Agent (docs/CC-CMD-2026-11-24-afl-squiggle-reads-and-the-round-label.md, Item 4) ──
// The relay says what it will send, as one word, in the X-FIELD-Squiggle-Contact header of every /squiggle answer (src/index.js); it never says the address. One read of the route.
try {
    const r = await fetch(`${RELAY}/squiggle?q=teams`, { headers: { 'User-Agent': UA } });
    const state = squiggleContactStateOf(r.headers);   // one of set | unset | invalid | unrecognised | null: never the raw header, so a leak could not reach the manifest
    add({
        id: 'squiggle_contact_set',
        what: "the relay sends the owner's contact address in its Squiggle User-Agent (the Worker secret SQUIGGLE_CONTACT is set and is one plain address)",
        qualifying_rows: state === null ? 0 : 1,
        http_status: r.status,
        contact_state: state,
        coverage: `one read of the relay's /squiggle?q=teams and its X-FIELD-Squiggle-Contact header (the /squiggle route's own report; the finals, round and resolver reads use the same squiggleHeaders(env), asserted by scripts/check-afl-*.mjs); the address is never reported or read`,
        status: squiggleContactSet({ state, httpStatus: r.status }),
    });
} catch (e) {
    add({
        id: 'squiggle_contact_set',
        what: "the relay sends the owner's contact address in its Squiggle User-Agent (the Worker secret SQUIGGLE_CONTACT is set and is one plain address)",
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 15: the owner's Worker secret AFLAPI_CONTACT reaches aflapi's User-Agent (docs/CC-CMD-2026-11-22-aflw-live-source.md, Task 6b) ──
// The relay says what it will send, as one word, in the X-FIELD-Aflapi-Contact header of a served AFLW board (src/index.js); it never says the address. One read of the route, on a fixed day of the 2026 season
// that has a concluded game (2026-08-09, round 1), so a board is served whatever tonight's status is and the answer never depends on a live match.
try {
    const r = await fetch(`${RELAY}/v2/games?sport=aflw&date=2026-08-09`, { headers: { 'User-Agent': UA } });
    const state = aflapiContactStateOf(r.headers);   // one of set | unset | invalid | unrecognised | null: never the raw header, so a leak could not reach the manifest
    add({
        id: 'aflapi_contact_set',
        what: "the relay sends the owner's contact address in its aflapi User-Agent (the Worker secret AFLAPI_CONTACT is set and is one plain address)",
        qualifying_rows: state === null ? 0 : 1,
        http_status: r.status,
        contact_state: state,
        coverage: `one read of the relay's /v2/games?sport=aflw&date=2026-08-09 and its X-FIELD-Aflapi-Contact header (the AFLW board route's own report; the archive step's reads use the same aflapiHeaders(env), asserted by scripts/check-aflw-archive-seed.mjs); the address is never reported or read`,
        status: aflapiContactSet({ state, httpStatus: r.status }),
    });
} catch (e) {
    add({
        id: 'aflapi_contact_set',
        what: "the relay sends the owner's contact address in its aflapi User-Agent (the Worker secret AFLAPI_CONTACT is set and is one plain address)",
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 16: the 524-row UEFA history write (docs/CC-CMD-2026-10-27-bsd-event-id-on-game-rows.md, Addendum 2026-11-27 part 3) ──
// Four closed date windows (UEFA_HISTORY_WINDOWS, scripts/staged-verdicts.mjs, which says why they are not the all-time totals), counted by EXACT label across BOTH game tables, the way the backfill's
// own `alreadyArchived` reads them. `scored` is COUNT(home_score): the backfill treats an archived row with no score as not archived. The label and the dates are bound, never spliced in.
try {
    const windows = [];
    for (const w of UEFA_HISTORY_WINDOWS) {
        const r = (await d1(
            'SELECT SUM(n) AS n, SUM(scored) AS scored FROM ('
            + 'SELECT COUNT(*) AS n, COUNT(home_score) AS scored FROM regular_season_games WHERE sport = ?1 AND date BETWEEN ?2 AND ?3 '
            + 'UNION ALL '
            + 'SELECT COUNT(*) AS n, COUNT(home_score) AS scored FROM postseason_games WHERE sport = ?1 AND date BETWEEN ?2 AND ?3)',
            [w.label, w.from, w.to],
        ))[0];
        windows.push({ key: w.key, label: w.label, from: w.from, to: w.to, expected: w.expected, rows: Number(r?.n), scored: Number(r?.scored) });
    }
    add({
        id: 'uefa_history_written',
        what: 'the 524-row UEFA history write is in the archive: each of four closed date windows holds exactly the completed matches ESPN lists for it',
        qualifying_rows: windows.reduce((sum, w) => sum + (Number.isInteger(w.scored) ? w.scored : 0), 0),
        windows,
        coverage: `four SELECTs (one per window) over regular_season_games and postseason_games by exact label and date range, scored rows only (COUNT(home_score)); expected counts are ESPN's completed events from the dry runs of archive-league-history-backfill.yml on 2026-11-27 (outbox/archive-league-history-backfill-uefa-*-2026-11-27T16-*Z.json); the all-time label totals in the claim are not read because the cron grows them every matchday`,
        status: uefaHistoryWritten({ windows }),
    });
} catch (e) {
    add({
        id: 'uefa_history_written',
        what: 'the 524-row UEFA history write is in the archive: each of four closed date windows holds exactly the completed matches ESPN lists for it',
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 17: the seeder walk writes ESPN's competition note for a NEW CFB row (docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md, item 5, the STAGED residual) ──
// ONE SELECT over regular_season_games (CFB has no row in postseason_games: measured 2026-12-03, that table holds MLS, NBA, NHL and UFL only): the CFB rows created after the deploy that carries the
// seeder's note (T_CFB_NOTE_DEPLOY), and of those the ones whose date is a day ESPN labelled when read (CFB_NOTE_LABELLED_DAYS, which says how they were measured) and how many carry a note.
// The sport label, the dates and the baseline are bound parameters, never spliced in. The placeholders follow the list's length, so the list can change without this statement drifting from it.
try {
    const days = CFB_NOTE_LABELLED_DAYS;
    const marks = days.map((_, i) => `?${i + 2}`).join(', ');
    const r = (await d1(
        `SELECT COUNT(*) AS since_rows, COALESCE(SUM(date IN (${marks})), 0) AS labelled_rows, `
        + `COALESCE(SUM(date IN (${marks}) AND note IS NOT NULL AND note <> ''), 0) AS labelled_with_note `
        + `FROM regular_season_games WHERE sport = ?1 AND created_at > ?${days.length + 2}`,
        ['CFB', ...days, T_CFB_NOTE_DEPLOY],
    ))[0];
    const counts = { sinceRows: Number(r?.since_rows), labelledRows: Number(r?.labelled_rows), labelledWithNote: Number(r?.labelled_with_note) };
    add({
        id: 'cfb_seeder_note',
        what: "the seeder walk writes ESPN's competition note for a CFB row it creates on a day ESPN labelled (a conference championship, a bowl, the playoff)",
        qualifying_rows: Number.isInteger(counts.sinceRows) ? counts.sinceRows : 0,
        ...counts,
        labelled_days: days,
        created_after: T_CFB_NOTE_DEPLOY,
        coverage: `one SELECT over regular_season_games for sport CFB created after ${T_CFB_NOTE_DEPLOY} UTC, split by whether the row's date is one of ${days.length} days ESPN labelled when read on 2026-12-03 (${days.join(', ')}); a row on any other day is counted in sinceRows and judged by nothing`,
        status: cfbSeederNote(counts),
    });
} catch (e) {
    add({
        id: 'cfb_seeder_note',
        what: "the seeder walk writes ESPN's competition note for a CFB row it creates on a day ESPN labelled (a conference championship, a bowl, the playoff)",
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 18: the relay serves _crunch "late_deficit" on a live soccer game that leads after minute 60 (docs/CC-CMD-2026-10-14-push-cron-gambit-path.md, Task 3, the STAGED residual) ──
// Reads /v2/games for each key in LATE_DEFICIT_SPORTS (the response is the one a client gets; nothing is written). A game counts when it is live, situation.elapsed is above 60 and the two scores differ.
// Off-hours this reads PENDING, which is why staged-verification.yml also runs on the weekend and midweek afternoons when a soccer game is past minute 60.
try {
    const board = [];
    for (const key of LATE_DEFICIT_SPORTS) {
        const j = await get(`/v2/games?sport=${key}`);
        if (!Array.isArray(j.games)) throw new Error(`/v2/games?sport=${key} carries no games array`);
        for (const g of j.games) board.push({ key, g });
    }
    const led = board.filter(({ g }) => g.state === 'live' && (g.situation?.elapsed || 0) > 60 && Number.isFinite(g.home?.score) && Number.isFinite(g.away?.score) && g.home.score !== g.away.score);
    const noStats = led.filter(({ g }) => g.situation.hasStats === false);
    const missing = noStats.filter(({ g }) => !g._crunch);
    const counts = { led: led.length, ledNoStats: noStats.length, ledNoStatsMissing: missing.length, lateDeficit: led.filter(({ g }) => g._crunch === 'late_deficit').length };
    add({
        id: 'late_deficit_served_live',
        what: 'the relay serves _crunch "late_deficit" on a live soccer game that leads after minute 60 (it is pulled, never pushed, since the 2026-12-07 ruling)',
        qualifying_rows: led.length,
        ...counts,
        games_live: board.filter(({ g }) => g.state === 'live').length,
        games_read: board.length,
        led_games: led.map(({ key, g }) => ({ sport: key, id: g.id, elapsed: g.situation.elapsed, score: `${g.home.score}-${g.away.score}`, hasStats: g.situation.hasStats, crunch: g._crunch ?? null })),
        coverage: `read /v2/games for ${LATE_DEFICIT_SPORTS.join(', ')} (${board.length} game(s) in all, ${board.filter(({ g }) => g.state === 'live').length} live); a game counts when live, past minute 60, with the scores unequal`,
        status: lateDeficitServed(counts),
    });
} catch (e) {
    add({
        id: 'late_deficit_served_live',
        what: 'the relay serves _crunch "late_deficit" on a live soccer game that leads after minute 60 (it is pulled, never pushed, since the 2026-12-07 ruling)',
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 19: the NBA on-court and stint-figure features, thresholds U0 to U2 (docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, section 6 of "PROBE RESULTS AND PLAN 2026-12-08", the two STAGED rows) ──
// Files, not D1 or the relay: the lab's nba-espn-box-probe workflow commits one log per `--mode live` run to field-laboratory outbox/, and staged-verification.yml checks the lab out into LAB_DIR. Every log
// stamped at or after NBA_LIVE_LOGS_FROM is read and its five L lines summed, as the section's own command does. Off a game night this reads PENDING ("no finished live log"), which is its honest state.
// THE TERMINAL STATE (task R2 of the 2026-12-09 entry): the logs are committed for good, so once U0 held and U1 failed the thresholds read FAIL for as long as the log exists, and section 6's answer to that FAIL
// is the client retire commit. In that branch only, the client's served page is read once and nbaOncourtTerminal decides: FAIL while the page names any of the eight retired identifiers, "PASS — retired" once it names
// none, and the thresholds' FAIL with the reason appended when the page cannot be read or is not the app's page (never PASS). Every other state is the thresholds' own, and no page is read.
const CLIENT_PAGE = 'https://jubilant-bassoon.jeffunglesbee.workers.dev/';
const readServedPage = async () => {
    try {
        const res = await fetch(CLIENT_PAGE, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
        const buf = new Uint8Array(await res.arrayBuffer());
        return summarizeServedPage({ http: res.status, bytes: buf.byteLength, text: new TextDecoder('utf-8').decode(buf) });
    } catch (e) {
        return { error: String(e?.message || e).slice(0, 120) };
    }
};
try {
    const dir = `${LAB_DIR}/outbox`;
    const files = nbaLiveLogFiles(readdirSync(dir));
    const p = nbaLivePayload(files.map((f) => ({ f, t: readFileSync(`${dir}/${f}`, 'utf8') })));
    const served = nbaOncourtRetirable(nbaOncourtThresholds(p)) ? await readServedPage() : null;
    add({
        id: 'nba_oncourt_thresholds',
        what: "the NBA live-probe logs meet the thresholds declared for on-court players and the stint figure: U0 enough in-play readings, U1 five active:true on every team-reading, U2 the Substitution replay agrees with active on at least 75 %",
        qualifying_rows: p.inPlay,
        ...p,
        logs: files,
        logs_from: NBA_LIVE_LOGS_FROM,
        served_url: CLIENT_PAGE,
        served_page: served,
        coverage: `read ${p.logsUsable} of ${p.logsOnFile} live log(s) in ${dir} stamped ${NBA_LIVE_LOGS_FROM} or later (a log with no counts section is a run that did not finish and is named, not counted); counts are summed over the finished logs; each log is one runner's readings of ESPN's summary through the relay; ${served ? `the served page ${CLIENT_PAGE} was read once from this runner (the thresholds are at the retire state)` : 'the served page was not read (the thresholds are not at the retire state)'}; NOT covered: any browser, a copy held by a service worker, the client's own parse`,
        status: nbaOncourtTerminal(p, served),
    });
} catch (e) {
    add({
        id: 'nba_oncourt_thresholds',
        what: 'the NBA live-probe logs meet the thresholds declared for on-court players and the stint figure',
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 20: the relay's rank lookup answers (docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md, the STAGED rank-resolved comparison) ──
// One GET of /fifa-rankings/Argentina, status and body read as they come (a 502 is an answer here, not an error, so the shared `get` is not used). While the table is absent from KV that read
// spends at most one call of the vendor's daily cap (100 a day, reached on 2026-12-11); once it answers 200 the relay caches the whole table, and this read then costs nothing. Rule 78.
try {
    const res = await fetch(`${RELAY}/fifa-rankings/Argentina`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
    let body = null;
    try { body = await res.json(); } catch (_) { body = null; }
    const payload = { http: res.status, ok: body?.ok, rank: body?.rank };
    add({
        id: 'fifa_rankings_resolve',
        what: "the relay's /fifa-rankings/<team> answers with a rank again, which unblocks the rank-resolved comparison of stored soccer arcs with the reconstruction",
        qualifying_rows: payload.http === 200 && payload.ok === true && Number.isInteger(payload.rank) ? 1 : 0,
        ...payload,
        source: body?.source ?? null,
        upstream_error: body?.error ?? null,
        coverage: `one GET ${RELAY}/fifa-rankings/Argentina; judges the route's answer for that one team, not the comparison itself`,
        status: fifaRankingsAnswers(payload),
    });
} catch (e) {
    add({
        id: 'fifa_rankings_resolve',
        what: "the relay's /fifa-rankings/<team> answers with a rank again",
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}

// ── Check 21: the NHL's in-play document is captured, the GIO adapter reads it, and the guard asserts it (docs/CC-CMD-2026-12-14-v2-gio-route.md section 9, the STAGED in-play shape) ──
// Files, not D1 or the relay: the committed captures of scripts/nhl-gio-fixture-capture.mjs (outbox/fixture-nhl-gio-native-*.json) and the guard's own source (scripts/check-gio-v1.mjs). No network, no spend.
try {
    const files = nhlGioNativeFiles(readdirSync('outbox'));
    const p = nhlGioLivePayload(files.map((f) => ({ f, a: JSON.parse(readFileSync(`outbox/${f}`, 'utf8')) })), readFileSync('scripts/check-gio-v1.mjs', 'utf8'), extractNhlNative);
    add({
        id: 'nhl_gio_live_shape',
        what: "the NHL's own landing and right-rail documents have been captured for a game in play, src/gio-nhl.js reads a venue name from them, and scripts/check-gio-v1.mjs names the capture so its rows run on every push",
        qualifying_rows: p.liveGames,
        artifacts_on_file: p.artifacts,
        readable_live_games: p.readable,
        decided_by: p.liveFile || null,
        guard_names_it: p.guardNamesIt,
        coverage: `${p.artifacts} capture file(s) in outbox/ read; judges what is on file, not the live NHL`,
        status: nhlGioLiveShape(p),
    });
} catch (e) {
    add({
        id: 'nhl_gio_live_shape',
        what: "an NHL capture of a game in play is on file, read by the adapter and named by the guard",
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}
// ── end of check 21 ──

// ── Check 22: a late NBA final no client held has its recap before 10:00 UTC (docs/CC-CMD-2026-07-16-dead-hours-bypass.md, addendum 2026-12-23) ──
// One SELECT over both game tables, the two the dead-hours ask reads (src/yesterday-recap.js recapCandidatesFromArchive), joined to the recap row by its id. The payload builder decides which finals
// can testify and the verdict reads the counts; both are in scripts/staged-verdicts.mjs, where each says why.
try {
    const rows = await d1(
        `SELECT g.espn_event_id AS id, g.finalized_at, b.created_at, b.source `
        + `FROM (SELECT espn_event_id, finalized_at, sport FROM regular_season_games UNION ALL SELECT espn_event_id, finalized_at, sport FROM postseason_games) g `
        + `LEFT JOIN briefs b ON b.id = 'game_recap_nba_' || g.espn_event_id `
        + `WHERE g.sport = ?1 AND g.finalized_at > ?2 ORDER BY g.finalized_at DESC LIMIT 200`,
        ['NBA', DEAD_HOURS_RECAP_SINCE],
    );
    const p = deadHoursRecapPayload(rows, Date.now());
    add({
        id: 'dead_hours_recap_catchup',
        what: 'a late NBA final no client held has its recap written before 10:00 UTC, by the dead-hours ask',
        qualifying_rows: p.inWindow + p.late,
        finals: p.finals, held: p.held, inWindow: p.inWindow, late: p.late, unjudged: p.unjudged,
        games: p.games.slice(0, 20),
        coverage: `${rows.length} NBA row(s) with finalized_at after ${DEAD_HOURS_RECAP_SINCE} read from both game tables (newest 200); the ${p.finals} stamped 03:00-09:29 UTC on a day whose 10:00 UTC has passed are judged`,
        status: deadHoursRecap(p),
    });
} catch (e) {
    add({
        id: 'dead_hours_recap_catchup',
        what: 'a late NBA final no client held has its recap written before 10:00 UTC, by the dead-hours ask',
        qualifying_rows: 0,
        status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,
    });
}
// ── end of check 22 ──

m.summary = m.checks.map(c => `${c.id}: ${c.status}`);
// Named, not a literal. This was `=== 3` and would have silently reported
// all_passed:false forever the moment a fourth check was added — a probe that
// can never say PASS is a probe everyone stops reading.
m.all_passed = m.query_ok && m.checks.length === EXPECTED_CHECKS
    && m.checks.every(c => String(c.status).startsWith('PASS'));
m.any_failed = m.checks.some(c => String(c.status).startsWith('FAIL'));

const stamp = m.probed_at.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const out = `outbox/staged-verification-${stamp}.json`;
writeFileSync(out, JSON.stringify(m, null, 2) + '\n');
console.log(JSON.stringify(m, null, 2));
console.log(`\nwrote ${out}`);
console.log('\n── SUMMARY ──');
for (const line of m.summary) console.log('  ' + line);

if (!m.query_ok) { console.error(`\nD1 QUERIES FAILED — this says nothing about any of the ${EXPECTED_CHECKS} items.`); process.exit(1); }
// A real regression fails the run. PENDING does not: nothing has been proved
// wrong, only not yet proved right, and failing on that would train the habit
// of ignoring this probe's exit code.
if (m.any_failed) { console.error('\nA staged item REGRESSED — see the FAIL above.'); process.exit(1); }
process.exit(0);
