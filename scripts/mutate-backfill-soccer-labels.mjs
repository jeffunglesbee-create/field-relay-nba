#!/usr/bin/env node
// Rule 90 for scripts/check-backfill-soccer-labels.mjs: the check is not trusted until it has been made to fail on purpose, and each failure it is made to have is declared first.
//
// TWO FAMILIES, BOTH DECLARED BEFORE THEIR FIRST RUN.
//   I  input mutants. IDX and BF below are frozen copies of the three places the check reads, taken verbatim from field-relay-nba at fff339f: the cron table and SOCCER_LEAGUE_LABELS of
//      src/index.js, and classifySport of scripts/drama-backfill.mjs. Each mutant writes them to a temporary directory with one text edit applied and runs the check on that directory as
//      a command. This is "break the thing the check exists to catch": a soccer row labelled Copa del Rey in the cron table, a classifier without the exact name 'serie a' (the two the
//      owner approved, 2026-12-17), and every other way the two label tables and the classifier can come apart. Each declares its result: the exit code, the verdict word, for a red the
//      exact set of labels the check names, and for a VOID the reason it gives (a VOID for any other reason is not the mutation that was declared).
//   G  guard mutants. A copy of the check itself is edited (a clause weakened, a comparison inverted, an anchor check removed) and the copy's own --self-test must turn exactly the
//      declared cases red. This is what shows each self-test case can fail, and that no clause of the check is held up by nothing.
// A declared green is an EQUIVALENT (no input the check can read tells the mutant from the original) or a VOID-ONLY survivor (it differs from the original only in whether a run is VOID,
// on a shape neither table holds; every verdict is still computed from the evaluated labels). Each says which, and why, in its own line.
// ABORTS (exit 3) unless every anchor of every mutant occurs exactly once in its text and changes it, the declared sets name only cases that exist, every VOID declares its reason, and the
// check is there. A mutant whose anchor did not apply is not a NOT CAUGHT: it is no test at all, and a harness that printed one would let a check pass on clean source (Rule 90's own corollary).
//
// WHY THE SUBJECTS ARE FROZEN. A harness anchored on the relay's live rows (their columns and spacing) and expecting the live label set (which labels the clause 'league' alone names, which
// clause serves which) would abort, or report a miss, on every legitimate edit of the relay's tables, in the step that runs before a Worker deploy: the guard would block the change it exists
// to allow. What the check says about the relay's LIVE text is its own run, made by the same step: PASS, or VOID when an anchor stopped matching. The copies are refreshed when the relay's
// text changes SHAPE (an anchor, a row layout, the classifier's form), never when it gains a label.
//
// THE CONTROLS RUN FIRST. (1) The unmutated copy of the check must pass its own --self-test, print the tally line, and print the same list of cases the harness read from its text (exit 0
// alone is also what a copy that never ran produces). (2) The unmutated frozen texts must pass the check, so that each red below is about its mutation and not about the texts. Either
// failing stops the run with UNMUTATED in its line and exit 1. scripts/mutate-copy-check.mjs looks for both words, and for `positive control: the unmutated copy passes` and
// `N of N mutations caught`.
//
// THE TEMPORARY DIRECTORY IS THE REAL PATH and is removed on every way out (node reports a copy's import.meta.url as its real path and leaves argv[1] as the symlinked one;
// the check compares real paths, and the control requires the tally line all the same).
//
// SELF-CONTAINED. It reads the check beside itself and nothing else, so the laboratory runs it with no checkout of the relay and the relay runs it on its own tree; it is byte-identical in both.
//
//   node scripts/mutate-backfill-soccer-labels.mjs        (no arguments)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CHECK = path.join(HERE, 'check-backfill-soccer-labels.mjs')
const abort = (msg) => { console.error(`ABORT: ${msg}`); process.exit(3) }
if (process.argv.length > 2) abort('usage: node scripts/mutate-backfill-soccer-labels.mjs   (no arguments: the subjects of the input mutants are the two frozen texts below)')
const read = (p) => { try { return fs.readFileSync(p, 'utf8') } catch (e) { return abort(`cannot read ${p}: ${e.message}`) } }

const SRC = read(CHECK)
// THE FROZEN SUBJECTS (see WHY THE SUBJECTS ARE FROZEN above). Verbatim from field-relay-nba at fff339f: IDX holds SOCCER_LEAGUE_LABELS (src/index.js line 2470 there), the cron table
// (declared inside handleJournalismCycle, two-space indent, there; at MODULE SCOPE since 2026-12-21, docs/CC-CMD-2026-12-21-finalize-single-source.md, and this copy was moved the same way, no other change to it) and the ten-space table of the same name in the context probe (line 18693, the one the cron-table anchor must not find);
// BF holds classifySport, soccerLeagueSlug and the banner that ends the classifier's text (scripts/drama-backfill.mjs lines 303 to 331). The code between those places is left out.
// A backtick of the original is written \` here and nothing else is escaped.
const IDX = `// field-relay-nba src/index.js at fff339f: the three places scripts/check-backfill-soccer-labels.mjs reads, copied verbatim. The code between them is left out.
const SOCCER_LEAGUE_LABELS = {
    wc26:       'FIFA World Cup',
    epl:        'EPL',
    mls:        'MLS',
    ucl:        'UEFA Champions League',
    europa:     'UEFA Europa League',
    conference: 'UEFA Europa Conference League',
    uclqual:        'UEFA Champions League Qualifying',
    europaqual:     'UEFA Europa League Qualifying',
    conferencequal: 'UEFA Europa Conference League Qualifying',
    eflchamp:   'EFL Championship',
    eflone:     'EFL League One',
    efltwo:     'EFL League Two',
    // CC-CMD-2026-08-08-efl-carabao-cup-coverage. ESPN slug eng.league_cup
    // (id 3920); eng.efl_cup and eng.carabao both return HTTP 400 -- they do
    // not exist. ESPN's own name is 'English Carabao Cup' / abbreviation
    // 'Carabao Cup', but the SPONSOR-NEUTRAL 'EFL Cup' is used deliberately:
    // this competition has been the Milk/Rumbelows/Coca-Cola/Worthington/
    // Carling/Capital One/Carabao Cup, and this label is persisted into the
    // archive \`sport\` column AND is the leading segment of the archive id
    // (sport, then date, then the id tail), so a sponsor rename would
    // fragment ids exactly the way CC-CMD-2026-07-15-wc-label-fragmentation
    // had to clean up for WC26. Also matches the existing EFL family above.
    //
    // NOTE: do not write curly-brace characters in comments inside this
    // object. The deploy's "Soccer league label contract check" parses this
    // literal with a regex whose body class excludes both brace characters,
    // so a single one anywhere in here truncates the match and the step
    // fails with "SOCCER_LEAGUE_LABELS constant not found". That is exactly
    // what happened on run 31276384066, when this comment first spelled the
    // archive id format as a template literal.
    eflcup:     'EFL Cup',
    efltrophy:  'EFL Trophy',
    facup:      'FA Cup',
    laliga:     'La Liga',
    seriea:     'Serie A',
    bundesliga: 'Bundesliga',
    ligue1:     'Ligue 1',
};

const LEAGUES = [
    {sport:'basketball',league:'nba',        label:'NBA'},
    {sport:'football',  league:'nfl',        label:'NFL'},
    {sport:'hockey',    league:'nhl',        label:'NHL'},
    {sport:'baseball',  league:'mlb',        label:'MLB'},
    {sport:'basketball',league:'wnba',       label:'WNBA'},
    {sport:'soccer',    league:'eng.1',      label:'EPL'},
    {sport:'soccer',    league:'usa.1',      label:'MLS'},
    {sport:'soccer',    league:'esp.1',      label:'La Liga'},
    {sport:'soccer',    league:'ita.1',      label:'Serie A'},
    {sport:'soccer',    league:'ger.1',      label:'Bundesliga'},
    {sport:'soccer',    league:'fra.1',      label:'Ligue 1'},
    // EFL Cup (Carabao) — CC-CMD-2026-08-08-efl-carabao-cup-coverage.
    // label MUST stay identical to SOCCER_LEAGUE_LABELS.eflcup: the three
    // archive-write sites below send \`sport: gm.league\`, and that value both
    // persists into the archive \`sport\` column and builds the archive id
    // prefix. A mismatch between the two tables would split one competition
    // across two id namespaces.
    {sport:'soccer',    league:'eng.league_cup', label:'EFL Cup'},
    {sport:'soccer',    league:'eng.trophy',   label:'EFL Trophy'},
    // EFL Championship (eng.2) -- the owner's "build both next", 2026-11-25: SEEDED, not excluded (it was UNDECIDED in src/seed-manifest.js since the
    // seed-coverage CC-CMD). The cups above were seeded and the league tier was not, so the archive held no Championship row, and the BSD next-goal
    // grade's 25 calls on 19 Championship matches could not reach their ESPN match through it (field-laboratory
    // docs/CC-CMD-2026-11-23-bsd-next-goal-independent-reference.md, Task 3). Label identical to SOCCER_LEAGUE_LABELS.eflchamp, for the reason on the
    // EFL Cup row. League One and League Two stay UNDECIDED: nothing here asked for them.
    {sport:'soccer',    league:'eng.2',        label:'EFL Championship'},
    // EFL League One (eng.3) and EFL League Two (eng.4) -- decided 2026-11-26, on the owner's "go with Claude's best recommendations": SEEDED, no longer UNDECIDED in
    // src/seed-manifest.js. The evidence (docs/CC-CMD-2026-10-27-bsd-event-id-on-game-rows.md, "Addendum 2026-11-26, part 2"): the product already writes briefs for these games
    // (/archive/query?sport=EFL League One held 208 and EFL League Two 94, all source 'client', 2026-11-26) while no game row existed, so the archive held the briefs and not the games;
    // the V2 routes, SOCCER_LEAGUE_LABELS and the morning report's soccer family already carry both labels; the cost of a seeded league is one scoreboard read a day plus about two
    // short Haiku briefs per game played after the seed. Labels identical to SOCCER_LEAGUE_LABELS.eflone / .efltwo, for the reason on the EFL Cup row. LOWER_SOCCER still keeps both
    // out of the Phase 12 quality alerts (no analytics layer: bsdLeagueId stays null).
    {sport:'soccer',    league:'eng.3',        label:'EFL League One'},
    {sport:'soccer',    league:'eng.4',        label:'EFL League Two'},
    // FA Cup (CC-CMD-2026-08-08-fa-cup-coverage). label MUST stay identical to SOCCER_LEAGUE_LABELS.facup, for the
    // reason on the EFL Cup row above; 'FA Cup' and not ESPN's "English FA Cup" or a sponsor name, which would enter
    // the archive id.
    {sport:'soccer',    league:'eng.fa',       label:'FA Cup'},
    // UEFA club competitions -- CC-CMD-2026-08-20-uefa-club-competitions.
    // These were already in V2_LEAGUES (slugs + BSD lids) and already had
    // SOCCER_LEAGUE_LABELS entries, so /v2/games?sport=ucl already worked on
    // demand. What was missing is exactly this table: LEAGUES is what the
    // journalism cron fetches and archive-writes, and /context/date reads ONLY
    // ARCHIVE_DB. Config without a LEAGUES row means the competition is
    // reachable but never persisted -- which is why /context/date/2026-08-19
    // listed 49 games with no Champions League among them while the config
    // looked correct.
    //
    // NOTE for anyone verifying this: /archive/query?sport=... reads the
    // BRIEFS table, not regular_season_games (see its handler comment). The
    // CC-CMD cited count 0 from that route as evidence of missing games; it
    // actually only proves no journalism brief exists. The games-table
    // evidence is /context/date, and that is the route to check this against.
    //
    // Labels are copied VERBATIM from SOCCER_LEAGUE_LABELS and must stay that
    // way, for the reason already documented on the EFL Cup row above: the
    // archive-write sites send \`sport: gm.league\`, so this label both lands in
    // the archive \`sport\` column and forms the archive id prefix. A drifting
    // label splits one competition across two id namespaces.
    //
    // The qualifying slugs are included deliberately, not as extra scope.
    // Probed 2026-08-20 via CF-Worker egress against site.web.api:
    //   uefa.champions?dates=20260819      -> events: [] (season still 2025-26, type Final)
    //   uefa.champions_qual?dates=20260819 -> real fixtures (LASK Linz at Celtic, FT, Playoff Round)
    // The CC-CMD's own cited observation date is a QUALIFYING matchday. Adding
    // only the three main slugs would have satisfied the ask as written and
    // still rendered zero games on the very date that motivated it. UEFA's
    // Jul-Aug qualifying and Aug-May main draw are one competition to a viewer
    // and two slugs to ESPN; covering only half is a fallback, not a fix.
    {sport:'soccer',    league:'uefa.champions',        label:'UEFA Champions League'},
    {sport:'soccer',    league:'uefa.europa',           label:'UEFA Europa League'},
    {sport:'soccer',    league:'uefa.europa.conf',      label:'UEFA Europa Conference League'},
    {sport:'soccer',    league:'uefa.champions_qual',   label:'UEFA Champions League Qualifying'},
    {sport:'soccer',    league:'uefa.europa_qual',      label:'UEFA Europa League Qualifying'},
    {sport:'soccer',    league:'uefa.europa.conf_qual', label:'UEFA Europa Conference League Qualifying'},
    // College football -- CC-CMD-2026-08-21-archive-seed-coverage, the \`cfb\`
    // UNDECIDED entry, decided 2026-08-27.
    //
    // CFB was in V2_LEAGUES since 2026-07-03 and in no LEAGUES row, so
    // /v2/games?sport=cfb answered on demand and /context/date never carried a
    // single college game. jubilant-bassoon renders it as a first-class section
    // (injectV2SportSection('cfb', 'College Football'), shipped 2026-07-15, with
    // real curatedRank poll badges and a featured tier) off the LIVE route --
    // so the client had CFB and the archive did not.
    //
    // That closed a loop in field-laboratory: its Sport registry models a
    // competition on FIRST OBSERVATION (EPL's own case reads "First observed
    // live on 2026-08-21"; UFL stays unmodelled because "nothing here has ever
    // seen a UFL fixture"). With no archive rows there was nothing to observe,
    // so CFB could never be modelled there. This row is what breaks it.
    //
    // LABEL: 'CFB', declared here BEFORE any row lands, because the archive
    // writes \`sport: gm.league\` from this field and a label chosen after the
    // fact orphans the rows already written (CC-CMD-2026-08-20-brief-data-quality
    // ask 3). 'CFB' matches this table's short-name register (NBA/NHL/MLB/NFL)
    // and jubilant-bassoon's own FETCH_LEAGUES \`section:"CFB"\`. Its
    // 'College Football' is a section HEADING, not a sport key -- the client's
    // own \`_sport\` is the lowercase slug 'cfb'.
    //
    // VOLUME, measured not assumed (scripts/cfb-volume-probe.mjs, artifact
    // outbox/cfb-volume-probe-latest.txt, run 2026-08-27): the 2026 Saturdays
    // 08-29/09-05/09-12/09-19 returned 8, 68, 80 and 71 events. Peak 80, against
    // ~15 for MLB. This is the largest single slate any row in this table adds.
    //
    // groups=80 IS NOT APPENDED, and that is deliberate here rather than
    // overlooked. V2_LEAGUES:1212 says the param scopes college-football to FBS
    // and that "the default returns the same count today" -- a claim from
    // 2026-07-03, out of season, and the only occurrence of the string in this
    // repository. The probe re-verified it IN SEASON: unscoped and groups=80
    // returned identical counts on all four dates, delta 0. So the plain URL is
    // correct today. It still relies on an undocumented ESPN default that
    // jubilant-bassoon does not rely on -- it appends the param explicitly --
    // and closing that asymmetry means threading a per-row query parameter
    // through four loops over this table, which is its own change, not a
    // hitchhiker on a seed row (Rule 69).
    {sport:'football',  league:'college-football', label:'CFB'},
    // Gap C: WC added Jun 10 2026 — label must contain 'FIFA World Cup'
    // so slateHasWorldCup() / buildWCTeamContextBlock() trigger correctly.
    // Slug 'fifa.world' confirmed via html_probe (CF worker IP, 200 OK).
    // isLiveHours gate (UTC 10-2) covers all WC group-stage kickoffs (UTC 17-01).
    {sport:'soccer',    league:'fifa.world', label:'FIFA World Cup'},
    // \`individual: true\` — the competitors of this event are PLAYERS, not two
    // sides. Every other entry in this table is a team sport, and the per-event
    // handling below derives home/away with
    //   teams.find(t => t.homeAway === 'home') || teams[0]
    // whose fallback exists for neutral-site fixtures where ESPN omits
    // \`homeAway\`. It cannot tell a neutral site from a leaderboard, so on a
    // golf event it silently returns the first two PLAYERS.
    //
    // Measured 2026-08-25 (field-laboratory
    // docs/CC-CMD-2026-08-25-golf-sport-label.md): that produced archive rows
    // \`sport='PGA Tour'\` with home=null, away=null (a golf competitor carries
    // \`athlete\`, not \`team\`, so both names resolve to '') and
    // home_score=away_score=-6 — the top two players of the BMW Championship's
    // first round, stripped of their names. PGA Tour is a LEAGUE within golf,
    // alongside the Korn Ferry, Champions, LPGA and DP World tours; writing it
    // into the \`sport\` column is a category error, and the same rows already
    // exist correctly as \`sport='golf'\` from the golf-aware [GOLF-BRIEF] path
    // below (same ESPN event 401811963 on both).
    //
    // Flagged on the ENTRY rather than tested as \`sport === 'golf'\` at the use
    // site, so the next individual-competitor league added here carries the
    // fact with it instead of needing the gate widened.
    {sport:'golf',      league:'pga',        label:'PGA Tour', individual:true},
];

async function handleJournalismCycle(env) {
}

async function handleContextProbe(env, url) {
          const LEAGUES = [
            {sport:'baseball', league:'mlb', label:'MLB'},
            {sport:'basketball', league:'nba', label:'NBA'},
            {sport:'hockey',    league:'nhl', label:'NHL'},
            {sport:'soccer',    league:'usa.1', label:'MLS'},
            {sport:'soccer',    league:'fifa.world', label:'FIFA World Cup'},
          ];
}
`
const BF = `// field-relay-nba scripts/drama-backfill.mjs at fff339f: classifySport and the function after it, copied verbatim. The code around them is left out.

// === Sport classification ===
function classifySport(sport) {
  if (!sport) return 'other';
  const s = sport.toLowerCase();
  if (s === 'mlb') return 'mlb';
  if (s === 'wnba') return 'wnba';
  if (s === 'afl') return 'afl';
  // Five competitions whose names hold none of the substrings below were stored 0 "cannot be scored" by the
  // fall-through to 'other' (628 finals, 2026-08-07 to 2026-12-09). Exact names, as 's === epl' is, so a
  // name that merely contains one of them (a women's or youth competition) is not pulled in.
  if (s === 'epl' || s === 'serie a' || s === 'efl championship' || s === 'fa cup' || s === 'efl cup' || s === 'efl trophy' ||
      s.includes('soccer') || s.includes('world cup') || s.includes('wc26') ||
      s.includes('fifa') || s.includes('mls') || s.includes('liga') ||
      s.includes('ligue') || s.includes('premier') || s.includes('league')) return 'soccer';
  return 'other';
}

function soccerLeagueSlug(sport) {
  const s = (sport || '').toLowerCase();
  if (s.includes('world cup') || s.includes('fifa') || s.includes('wc26')) return 'fifa.world';
  if (s.includes('mls')) return 'usa.1';
  if (s === 'epl') return 'eng.1';
  return 'fifa.world';
}

// === FIFA rankings (in-memory cache) ===
const rankCache = new Map();
`
const R = String.raw
const TALLY = /^self-test: ([1-9]\d*)\/\1$/m

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// FAMILY I. { id, what, file: 'idx' | 'bf', from, to, expect }  from/to are one string or two parallel lists applied in order.
// expect: { code: 1, red: [labels the check must name, exactly] } | { code: 2, why: /the VOID line the check must give/ } | { code: 0 } (green: an EQUIVALENT, and `what` says why).
// A VOID that gives any other reason is not the mutation that was declared, so every VOID declares its reason (the harness aborts on one that does not).
// Declared from the mechanism, with the 19 labels and the classifier's clauses read from the frozen text:
//   exact names only (no substring catches them): EPL, Serie A, EFL Championship, EFL Cup, EFL Trophy, FA Cup
//   'mls': MLS    'liga': La Liga, Bundesliga    'ligue': Ligue 1    'world cup' and 'fifa' both: FIFA World Cup
//   'league': the three UEFA competitions and their three qualifying rounds, EFL League One, EFL League Two (eight)
//   'soccer', 'premier', 'wc26': no label of the 19 needs them
const ROW_NBA = "    {sport:'basketball',league:'nba',        label:'NBA'},"
const ROW_BUNDESLIGA = "    {sport:'soccer',    league:'ger.1',      label:'Bundesliga'},"
const ROW_LIGUE1 = "    {sport:'soccer',    league:'fra.1',      label:'Ligue 1'},"
const ROW_EPL = "    {sport:'soccer',    league:'eng.1',      label:'EPL'},"
const ENTRY_WC26 = "    wc26:       'FIFA World Cup',"
const ENTRY_EPL = "    epl:        'EPL',"
const L2 = "s.includes('soccer') || s.includes('world cup') || s.includes('wc26') ||"
const L3 = "s.includes('fifa') || s.includes('mls') || s.includes('liga') ||"
const ALL19 = [
  'EFL Championship', 'EFL Cup', 'EFL League One', 'EFL League Two', 'EFL Trophy', 'EPL', 'FA Cup', 'FIFA World Cup', 'La Liga', 'Ligue 1', 'MLS', 'Serie A', 'Bundesliga',
  'UEFA Champions League', 'UEFA Champions League Qualifying', 'UEFA Europa Conference League', 'UEFA Europa Conference League Qualifying', 'UEFA Europa League', 'UEFA Europa League Qualifying',
]
const EIGHT_LEAGUE = [
  'EFL League One', 'EFL League Two', 'UEFA Champions League', 'UEFA Champions League Qualifying', 'UEFA Europa Conference League', 'UEFA Europa Conference League Qualifying', 'UEFA Europa League',
  'UEFA Europa League Qualifying',
]

const I = [
  // the two the owner approved, then the same shape in the other table
  { id: 'I01', what: 'a soccer row labelled Copa del Rey is added to the cron table', file: 'idx', from: ROW_LIGUE1, to: `${ROW_LIGUE1}\n    {sport:'soccer',    league:'esp.copa_del_rey', label:'Copa del Rey'},`, expect: { code: 1, red: ['Copa del Rey'] } },
  { id: 'I02', what: "the classifier loses the exact name 'serie a'", file: 'bf', from: "s === 'serie a' || ", to: '', expect: { code: 1, red: ['Serie A'] } },
  { id: 'I03', what: 'a soccer row of the cron table is relabelled Copa del Rey (Bundesliga stays in the other table)', file: 'idx', from: ROW_BUNDESLIGA, to: R`    {sport:'soccer',    league:'ger.1',      label:'Copa del Rey'},`, expect: { code: 1, red: ['Copa del Rey'] } },
  { id: 'I04', what: 'a value of SOCCER_LEAGUE_LABELS is Copa del Rey', file: 'idx', from: ENTRY_WC26, to: "    wc26:       'Copa del Rey',", expect: { code: 1, red: ['Copa del Rey'] } },
  // each exact name, one at a time: the five the 628-final fix added, and 'epl'
  { id: 'I05', what: "the classifier loses 'efl championship'", file: 'bf', from: "s === 'efl championship' || ", to: '', expect: { code: 1, red: ['EFL Championship'] } },
  { id: 'I06', what: "the classifier loses 'fa cup'", file: 'bf', from: "s === 'fa cup' || ", to: '', expect: { code: 1, red: ['FA Cup'] } },
  { id: 'I07', what: "the classifier loses 'efl cup'", file: 'bf', from: "s === 'efl cup' || ", to: '', expect: { code: 1, red: ['EFL Cup'] } },
  { id: 'I08', what: "the classifier loses 'efl trophy'", file: 'bf', from: "s === 'efl trophy' ||", to: '', expect: { code: 1, red: ['EFL Trophy'] } },
  { id: 'I09', what: "the classifier loses 'epl'", file: 'bf', from: "s === 'epl' || ", to: '', expect: { code: 1, red: ['EPL'] } },
  // each substring clause
  { id: 'I10', what: "the classifier loses s.includes('mls')", file: 'bf', from: L3, to: "s.includes('fifa') || s.includes('liga') ||", expect: { code: 1, red: ['MLS'] } },
  { id: 'I11', what: "the classifier loses s.includes('liga') (Bundesliga holds it too; 'league' does not reach either)", file: 'bf', from: L3, to: "s.includes('fifa') || s.includes('mls') ||", expect: { code: 1, red: ['Bundesliga', 'La Liga'] } },
  { id: 'I12', what: "the classifier loses s.includes('ligue')", file: 'bf', from: "s.includes('ligue') || ", to: '', expect: { code: 1, red: ['Ligue 1'] } },
  { id: 'I13', what: "the classifier loses s.includes('league') (eight labels are named by 'league' alone)", file: 'bf', from: "s.includes('league')) return 'soccer';", to: "false) return 'soccer';", expect: { code: 1, red: EIGHT_LEAGUE } },
  { id: 'I14', what: "the classifier loses 'world cup' and 'fifa' together", file: 'bf', from: [L2, L3], to: ["s.includes('soccer') || s.includes('wc26') ||", "s.includes('mls') || s.includes('liga') ||"], expect: { code: 1, red: ['FIFA World Cup'] } },
  // EQUIVALENTS: nothing the two tables hold needs the clause, so the check cannot tell the classifier apart, and says so by staying green
  { id: 'E01', what: "EQUIVALENT: the classifier loses s.includes('soccer') (no label of either table holds the word)", file: 'bf', from: L2, to: "s.includes('world cup') || s.includes('wc26') ||", expect: { code: 0 } },
  { id: 'E02', what: "EQUIVALENT: the classifier loses s.includes('premier') (no label holds it; EPL is the exact name)", file: 'bf', from: "s.includes('premier') || ", to: '', expect: { code: 0 } },
  { id: 'E03', what: "EQUIVALENT: the classifier loses s.includes('wc26') (no label holds it)", file: 'bf', from: L2, to: "s.includes('soccer') || s.includes('world cup') ||", expect: { code: 0 } },
  { id: 'E04', what: "EQUIVALENT: the classifier loses 'world cup' alone ('fifa' still names FIFA World Cup)", file: 'bf', from: L2, to: "s.includes('soccer') || s.includes('wc26') ||", expect: { code: 0 } },
  { id: 'E05', what: "EQUIVALENT: the classifier loses 'fifa' alone ('world cup' still names FIFA World Cup)", file: 'bf', from: L3, to: "s.includes('mls') || s.includes('liga') ||", expect: { code: 0 } },
  // the classifier broken in the two ways that would make every label below pass or fail for no reason about the labels
  { id: 'I15', what: "the classifier never says soccer (its soccer branch returns other): every label is named", file: 'bf', from: "s.includes('league')) return 'soccer';", to: "s.includes('league')) return 'other';", expect: { code: 1, red: ALL19 } },
  { id: 'I16', what: "the classifier says soccer for every name (the last line returns soccer): VOID by the control, not a pass", file: 'bf', from: "  return 'other';\n}\n\nfunction soccerLeagueSlug", to: "  return 'soccer';\n}\n\nfunction soccerLeagueSlug", expect: { code: 2, why: /^VOID {2}scripts\/drama-backfill\.mjs: classifySport calls NBA soccer/m } },
  { id: 'I17', what: "the classifier says soccer for the empty name: VOID by the control", file: 'bf', from: "  if (!sport) return 'other';", to: "  if (!sport) return 'soccer';", expect: { code: 2, why: /^VOID {2}scripts\/drama-backfill\.mjs: classifySport calls the empty name soccer/m } },
  // what is not a label of this check
  { id: 'E06', what: 'EQUIVALENT: a row of another sport is labelled Copa del Rey (not a soccer row, so not this check)', file: 'idx', from: ROW_NBA, to: `${ROW_NBA}\n    {sport:'basketball',league:'x',        label:'Copa del Rey'},`, expect: { code: 0 } },
  { id: 'E07', what: 'EQUIVALENT: a commented-out soccer row labelled Copa del Rey (a comment is not a row)', file: 'idx', from: ROW_LIGUE1, to: `${ROW_LIGUE1}\n    // {sport:'soccer',    league:'esp.copa_del_rey', label:'Copa del Rey'},`, expect: { code: 0 } },
  { id: 'E08', what: 'EQUIVALENT: a trailing comment on a cron-table row (the text scan must still read the row, not call it blind)', file: 'idx', from: ROW_EPL, to: `${ROW_EPL} // the exact name`, expect: { code: 0 } },
  { id: 'E09', what: 'EQUIVALENT: a trailing comment on a SOCCER_LEAGUE_LABELS entry (the line scan must still read the entry)', file: 'idx', from: ENTRY_EPL, to: `${ENTRY_EPL} // the exact name`, expect: { code: 0 } },
  // the anchors: each must be found exactly once, or the check is VOID and says which
  { id: 'I18', what: 'the ten-space decoy table loses its indent: the cron-table anchor occurs twice', file: 'idx', from: '          const LEAGUES = [', to: 'const LEAGUES = [', expect: { code: 2, why: /^VOID {2}src\/index\.js: the start of LEAGUES \(the cron table\) \(.*\) occurs 2 times, not once/m } },
  { id: 'I19', what: 'the cron table is renamed: the anchor occurs nowhere', file: 'idx', from: '\nconst LEAGUES = [', to: '\nconst LEAGUES2 = [', expect: { code: 2, why: /^VOID {2}src\/index\.js: the start of LEAGUES \(the cron table\) \(.*\) occurs 0 times, not once/m } },
  { id: 'I20', what: 'SOCCER_LEAGUE_LABELS is renamed: the anchor occurs nowhere', file: 'idx', from: 'const SOCCER_LEAGUE_LABELS = {', to: 'const SOCCER_LEAGUE_LABELS2 = {', expect: { code: 2, why: /^VOID {2}src\/index\.js: the start of SOCCER_LEAGUE_LABELS \(.*\) occurs 0 times, not once/m } },
  { id: 'I21', what: 'classifySport is renamed (the anchor is a prefix of the new name, which then evaluates to nothing)', file: 'bf', from: 'function classifySport(sport) {', to: 'function classifySport2(sport) {', expect: { code: 2, why: /^VOID {2}scripts\/drama-backfill\.mjs: classifySport does not evaluate \(classifySport is not defined\)/m } },
  { id: 'I22', what: "the FIFA rankings banner that ends the classifier's text is renamed: the end anchor occurs nowhere", file: 'bf', from: '// === FIFA rankings (in-memory cache) ===', to: '// === FIFA rankings ===', expect: { code: 2, why: /^VOID {2}scripts\/drama-backfill\.mjs: the end of classifySport \(.*\) does not follow its start/m } },
  // the independent denominator: a row or entry the evaluation sees and the text scan cannot (or the reverse) is VOID, never a pass
  { id: 'I23', what: 'a cron-table row is written with a double-quoted sport: evaluated, and invisible to the text scan', file: 'idx', from: ROW_EPL, to: R`    {sport:"soccer",    league:'eng.1',      label:'EPL'},`, expect: { code: 2, why: /^VOID {2}src\/index\.js: LEAGUES evaluates to 19 soccer labels and a text scan of the same block finds 18 \(evaluated only \[EPL\], text only \[\]\)/m } },
  { id: 'I24', what: 'a SOCCER_LEAGUE_LABELS value is double-quoted: evaluated, and invisible to the line scan', file: 'idx', from: ENTRY_EPL, to: '    epl:        "EPL",', expect: { code: 2, why: /^VOID {2}src\/index\.js: SOCCER_LEAGUE_LABELS evaluates to 19 labels and a text scan of the same block finds 18 \(evaluated only \[EPL\], text only \[\]\)/m } },
  { id: 'I25', what: 'a soccer row inside a block comment: seen by the text scan, not by the evaluation', file: 'idx', from: ROW_LIGUE1, to: `${ROW_LIGUE1}\n    /* {sport:'soccer',    league:'esp.copa_del_rey', label:'Copa del Rey'}, */`, expect: { code: 2, why: /^VOID {2}src\/index\.js: LEAGUES evaluates to 19 soccer labels and a text scan of the same block finds 20 \(evaluated only \[\], text only \[Copa del Rey\]\)/m } },
]

const idsIn = (out) => [...out.matchAll(/^FAIL {2}(S\d+) /gm)].map((m) => m[1]).sort()
const caseIds = [...SRC.matchAll(/^\s*\['(S\d+)', /gm)].map((m) => m[1]) // the id opens the entry; whatever quote its description uses is not part of the id (the first draft's regex asked for a single quote and lost S05)
const known = new Set(caseIds)

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// FAMILY G. { id, what, from, to, red }  red is the declared set of self-test cases that must turn red ([] = an EQUIVALENT, declared green with its reason).
// Written after the check (its anchors are the check's own text) and before the first run of either family; each set is derived from what the mutation does and which cases feed
// that code path. A case that appears in no set would be a case no mutant can fail, and the coverage line below says how many there are.
const ALL = caseIds
const G = [
  // the three anchors
  { id: 'G01', what: 'the cron-table anchor matches at any indent (the ten-space table of the same name is found too: every fixture holds it, so every run is VOID)', from: R`from: '\nconst LEAGUES = [',`, to: R`from: 'const LEAGUES = [',`, red: ALL.filter((id) => id !== 'S29') },
  { id: 'G02', what: 'a start anchor that occurs more than once is not VOID (only one that occurs nowhere is)', from: 'if (n !== 1) return { void:', to: 'if (n < 1) return { void:', red: ['S12'] },
  { id: 'G03', what: 'the start-anchor VOID line does not name the piece', from: 'the start of ${p.name} (', to: 'the start of (', red: ['S12', 'S13'] },
  { id: 'G04', what: 'the end-anchor VOID line does not name the piece', from: 'the end of ${p.name} (', to: 'the end of (', red: ['S14'] },
  { id: 'G05', what: "a piece ends at the first end marker anywhere in the file, not the first one after its start", from: 'const b = text.indexOf(p.to, a + p.from.length)', to: 'const b = text.indexOf(p.to)', red: ['S30'] },
  { id: 'G06', what: 'a piece ends at the LAST end marker in the file, not the first one after its start', from: 'const b = text.indexOf(p.to, a + p.from.length)', to: 'const b = text.lastIndexOf(p.to)', red: ['S16'] },
  { id: 'G07', what: 'the line a piece starts on is one too low when the anchor begins with a newline', from: R`line: text.slice(0, a + (p.from.startsWith('\n') ? 1 : 0)).split('\n').length`, to: R`line: text.slice(0, a).split('\n').length`, red: ['S27'] },
  // evaluation
  { id: 'G08', what: 'a piece that does not evaluate is not recorded (the run goes on with nothing, and throws)', from: 'failed.push(`${PIECES[p].file}: ${PIECES[p].name} does not evaluate (${String((e && e.message) || e).slice(0, 100)})`); return undefined', to: 'return undefined', red: ['S20', 'S21'] },
  { id: 'G09', what: 'a LEAGUES row with no sport is accepted and ignored', from: "if (!rows.every((r) => r !== null && typeof r === 'object' && typeof r.sport === 'string')) return voided([`${INDEX}: LEAGUES holds a row that does not carry a sport`])", to: '', red: ['S31'] },
  { id: 'G10', what: 'a soccer label that is not a non-empty string is not a VOID of its own (the two readings then disagree, with another message)', from: "  if ([...leagueLabels, ...tableLabels].some((l) => typeof l !== 'string' || l === '')) return voided(['a soccer row of LEAGUES, or a value of SOCCER_LEAGUE_LABELS, is not a non-empty string'])\n", to: '', red: ['S26'] },
  // the second reading
  { id: 'G11', what: 'the text scan reads comment lines too', from: R`[...codeLines(code).join('\n').matchAll(RAW_ROW)]`, to: R`[...code.matchAll(RAW_ROW)]`, red: ['S07'] },
  { id: 'G12', what: 'the text scan drops only comment lines that start in column 0 (an indented comment row is read)', from: R`const codeLines = (code) => code.split('\n').filter((l) => !/^\s*\/\//.test(l))`, to: R`const codeLines = (code) => code.split('\n').filter((l) => !/^\/\//.test(l))`, red: ['S07'] },
  { id: 'G13', what: "the row scan accepts a double-quoted sport (so a row the evaluation sees is no longer one the scan is blind to)", from: R`const RAW_ROW = /\{\s*sport:\s*'soccer'\s*,[^}]*?label:\s*'([^']+)'/g`, to: R`const RAW_ROW = /\{\s*sport:\s*['"]soccer['"]\s*,[^}]*?label:\s*'([^']+)'/g`, red: ['S08', 'S32'] },
  { id: 'G14', what: 'the line scan accepts a double-quoted value', from: R`const RAW_ENTRY = /^\s*[A-Za-z0-9_]+:\s*'([^']+)'\s*,?\s*(?:\/\/.*)?$/`, to: R`const RAW_ENTRY = /^\s*[A-Za-z0-9_]+:\s*['"]([^'"]+)['"]\s*,?\s*(?:\/\/.*)?$/`, red: ['S10'] },
  { id: 'G15', what: 'the line scan does not tolerate a trailing comment on an entry (so it is blind to a harmless row)', from: R`const RAW_ENTRY = /^\s*[A-Za-z0-9_]+:\s*'([^']+)'\s*,?\s*(?:\/\/.*)?$/`, to: R`const RAW_ENTRY = /^\s*[A-Za-z0-9_]+:\s*'([^']+)'\s*,?\s*$/`, red: ['S11'] },
  // the cross-check and the floors
  { id: 'G16', what: 'the two readings of the cron table are not compared', from: 'if (!sameBag(leagueLabels, rawL)) {', to: 'if (false) {', red: ['S08', 'S09', 'S32'] },
  { id: 'G17', what: 'the two readings of SOCCER_LEAGUE_LABELS are not compared', from: 'if (!sameBag(tableLabels, rawT)) {', to: 'if (false) {', red: ['S10'] },
  { id: 'G18', what: 'the readings are compared by count, not label for label', from: 'const sameBag = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())', to: 'const sameBag = (a, b) => a.length === b.length', red: ['S32'] },
  { id: 'G19', what: 'a cron table with no soccer row is not VOID', from: "  if (leagueLabels.length === 0) blind.push(`${INDEX}: LEAGUES holds no soccer row, so nothing of it was checked`)\n", to: '', red: ['S17'] },
  { id: 'G20', what: 'a SOCCER_LEAGUE_LABELS with no entry is not VOID', from: "  if (tableLabels.length === 0) blind.push(`${INDEX}: SOCCER_LEAGUE_LABELS holds no label, so nothing of it was checked`)\n", to: '', red: ['S17'] },
  // the two controls on the classifier
  { id: 'G21', what: 'the control on the name NBA is gone', from: "if (empty === 'soccer' || nba === 'soccer') blind.push(", to: "if (empty === 'soccer') blind.push(", red: ['S18'] },
  { id: 'G22', what: 'the control on the empty name is gone', from: "if (empty === 'soccer' || nba === 'soccer') blind.push(", to: "if (nba === 'soccer') blind.push(", red: ['S19'] },
  // the classification and what is said about it
  { id: 'G23', what: "only the class 'other' counts as not soccer (a label called mlb passes)", from: "if (cls !== 'soccer') bad.push({ label, tables: where.get(label), cls })", to: "if (cls === 'other') bad.push({ label, tables: where.get(label), cls })", red: ['S23'] },
  { id: 'G24', what: 'a label is trimmed before it is classified', from: 'const cls = classify(label)', to: 'const cls = classify(label.trim())', red: ['S24'] },
  { id: 'G25', what: 'the first label that is not soccer ends the classification', from: "if (cls !== 'soccer') bad.push({ label, tables: where.get(label), cls })", to: "if (cls !== 'soccer') { bad.push({ label, tables: where.get(label), cls }); break }", red: ['S25'] },
  { id: 'G26', what: 'the labels are classified and printed in the order the tables hold them, not sorted', from: 'const labels = [...where.keys()].sort()', to: 'const labels = [...where.keys()]', red: ['S25'] },
  { id: 'G27', what: 'a table is listed once per row that carries the label, not once', from: 'if (!w.includes(t)) w.push(t); where.set(label, w)', to: 'w.push(t); where.set(label, w)', red: ['S33'] },
  { id: 'G28', what: 'the count of labels in both tables is the count of all labels', from: 'const both = labels.filter((l) => where.get(l).length === 2).length', to: 'const both = labels.length', red: ['S02', 'S03'] },
  { id: 'G29', what: 'a label that is not soccer does not change the exit code', from: 'return { code: bad.length === 0 ? 0 : 1, checked:', to: 'return { code: 0, checked:', red: ['S02', 'S03', 'S04', 'S05', 'S22', 'S23', 'S24', 'S25', 'S28'] },
  { id: 'G30', what: 'VOID exits 1, the code of a label that is not soccer', from: 'const voided = (why) => ({ code: 2,', to: 'const voided = (why) => ({ code: 1,', red: ['S08', 'S09', 'S10', 'S12', 'S13', 'S14', 'S17', 'S18', 'S19', 'S20', 'S21', 'S26', 'S28', 'S31', 'S32'] },
  { id: 'G31', what: 'the coverage line has no denominator', from: '`checked ${labels.length} of ${ofN} soccer labels:', to: '`checked ${labels.length} soccer labels:', red: ['S01', 'S02', 'S03', 'S33'] },
  { id: 'G32', what: 'the not-covered line is not the not-covered line', from: "'not covered: a label another writer stores", to: "'covered: a label another writer stores", red: ['S27'] },
  { id: 'G33', what: 'the repair line is printed on a pass too', from: 'if (bad.length) lines.push(`repair:', to: 'if (true) lines.push(`repair:', red: ['S27'] },
  { id: 'G34', what: 'the class the classifier returned is not printed (it says other every time)', from: 'classifySport returns ${JSON.stringify(b.cls)}, so the backfill', to: 'classifySport returns "other", so the backfill', red: ['S23'] },
  { id: 'G35', what: 'the label is printed without quotes', from: '`UNCLASSIFIED  ${JSON.stringify(b.label)}  (', to: '`UNCLASSIFIED  ${b.label}  (', red: ['S02', 'S03', 'S04', 'S05', 'S23', 'S25', 'S28'] },
  { id: 'G36', what: 'only the first table that holds a label is named', from: "(${b.tables.join(', ')})  classifySport", to: '(${b.tables[0]})  classifySport', red: ['S04', 'S05'] },
  // the command
  { id: 'G37', what: 'a source that cannot be read is not VOID (the check goes on with the error object and throws)', from: 'return why.length ? voided(why) : analyse(idx, bf)', to: 'return analyse(idx, bf)', red: ['S28'] },
  { id: 'G38', what: 'the command exits 0 whatever the verdict', from: 'process.exit(rep.code)', to: 'process.exit(0)', red: ['S28'] },
  { id: 'G39', what: 'a usage error exits 1, the code of a label that is not soccer', from: "console.error(`usage: node ${NAME} [--relay DIR] | --self-test`)\n    process.exit(2)", to: "console.error(`usage: node ${NAME} [--relay DIR] | --self-test`)\n    process.exit(1)", red: ['S29'] },
  { id: 'G40', what: 'the command ignores --relay and reads the current directory', from: "path.resolve(ri >= 0 ? argv[ri + 1] : '.')", to: "path.resolve('.')", red: ['S28'] },
  { id: 'G41', what: '--relay with no directory is not a usage error', from: ' || (ri >= 0 && !argv[ri + 1])', to: '', red: ['S29'] },
  { id: 'G42', what: 'an unknown argument is not a usage error', from: "argv.some((a, i) => a !== '--relay' && argv[i - 1] !== '--relay') || ", to: '', red: ['S29'] },
  { id: 'G43', what: 'an unknown argument after a good --relay DIR is not a usage error (every argument must be unknown, not any)', from: "if (argv.some((a, i) => a !== '--relay' && argv[i - 1] !== '--relay') ||", to: "if (argv.every((a, i) => a !== '--relay' && argv[i - 1] !== '--relay') ||", red: ['S29'] },
  // what the second reading tolerates, found by a mechanical sweep of the check's regexes after the first run: a formatter must not make it blind (S34), nor a table whose last entry has no comma (S35)
  { id: 'G44', what: 'the row scan does not allow spaces after the opening brace', from: R`const RAW_ROW = /\{\s*sport:`, to: R`const RAW_ROW = /\{sport:`, red: ['S34'] },
  { id: 'G45', what: 'the row scan does not allow spaces after "sport:"', from: R`sport:\s*'soccer'\s*,[^}]*?label:`, to: R`sport:'soccer'\s*,[^}]*?label:`, red: ['S34'] },
  { id: 'G46', what: 'the row scan does not allow spaces between the sport and the comma', from: R`'soccer'\s*,[^}]*?label:`, to: R`'soccer',[^}]*?label:`, red: ['S34'] },
  { id: 'G47', what: 'the row scan does not allow spaces after "label:"', from: R`label:\s*'([^']+)'/g`, to: R`label:'([^']+)'/g`, red: ['S34'] },
  { id: 'G48', what: 'the line scan requires a trailing comma (the last entry of a table has none)', from: R`'([^']+)'\s*,?\s*(?:\/\/.*)?$/`, to: R`'([^']+)'\s*,\s*(?:\/\/.*)?$/`, red: ['S35'] },
  { id: 'G49', what: 'the VOID line for a SOCCER_LEAGUE_LABELS anchor misnames the piece', from: "name: 'SOCCER_LEAGUE_LABELS', from:", to: "name: 'SOCCER_LEAGUE_LABEL', from:", red: ['S13'] },
  { id: 'G50', what: 'the report does not open with its title line', from: '  const lines = [\n    HEAD,\n', to: '  const lines = [\n', red: ['S27'] },
  // GREEN ON PURPOSE, each with its reason in its own line. EQUIVALENT: no input the check can read tells the mutant from the original. VOID-ONLY: the mutant differs from the original only
  // in whether a run is VOID, on a shape neither table holds, and every verdict is still computed from the evaluated labels, so it can hide no label. The sweeps found more of the second
  // kind (the other tokens of the two regexes, the shortened anchors, the doc comments and the test runner's own tally lines); they are counted in the session record and not repeated here.
  { id: 'GE1', what: 'VOID-ONLY: the row scan is greedy between the sport and the label (it differs only on a row with two label keys before its first closing brace: a repeated key, which the original calls blind, or a nested object, which the mutant calls blind; neither table has one)', from: R`,[^}]*?label:\s*'([^']+)'/g`, to: R`,[^}]*label:\s*'([^']+)'/g`, red: [] },
  { id: 'GE2', what: 'EQUIVALENT: the second N of "checked N of N" is the evaluated count (the readings agreed label for label, or the run was VOID, so the two cannot differ on a run that prints it)', from: 'const ofN = new Set([...rawL, ...rawT]).size', to: 'const ofN = labels.length', red: [] },
  { id: 'GE3', what: 'VOID-ONLY: the readings are compared in document order, not sorted (they differ only for a table with an integer-like key, which JavaScript lists first and none has; a run where they differed would be VOID)', from: 'const sameBag = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())', to: 'const sameBag = (a, b) => JSON.stringify(a) === JSON.stringify(b)', red: [] },
  { id: 'GE4', what: "VOID-ONLY: the control on the empty name tests for anything but 'other' (it differs only for a classifier that answers neither soccer nor other for the empty name; the relay's, and every fixture's, answers other; one that did would be VOID)", from: "if (empty === 'soccer' || nba === 'soccer') blind.push(", to: "if (empty !== 'other' || nba === 'soccer') blind.push(", red: [] },
]

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
for (const m of G) for (const id of m.red) if (!known.has(id)) abort(`${m.id} declares ${id}, which is not a case of ${path.basename(CHECK)}`)
for (const m of I) if (m.expect.code === 2 && !(m.expect.why instanceof RegExp)) abort(`${m.id} declares a VOID and not its reason: a VOID for any other reason is not this mutation`)
if (new Set([...I, ...G].map((m) => m.id)).size !== I.length + G.length) abort('duplicate mutant ids')

/** The text of `srcText` with the mutant's edits applied, or an ABORT: each anchor must occur exactly once and change the text. */
const apply = (m, srcText) => {
  const froms = Array.isArray(m.from) ? m.from : [m.from]
  const tos = Array.isArray(m.to) ? m.to : [m.to]
  if (froms.length !== tos.length) abort(`${m.id}: ${froms.length} anchors and ${tos.length} replacements`)
  let t = srcText
  froms.forEach((from, i) => {
    const n = t.split(from).length - 1
    if (n !== 1) abort(`${m.id}: anchor ${i + 1} occurs ${n} times`)
    const next = t.replace(from, () => tos[i])
    if (next === t) abort(`${m.id}: anchor ${i + 1} changed nothing`)
    t = next
  })
  return t
}
// EVERY ANCHOR IS CHECKED BEFORE ANYTHING RUNS. A mutant that cannot be applied is no test, and no line printed below may be read as a result until all of them can be.
for (const m of I) apply(m, m.file === 'idx' ? IDX : BF)
for (const m of G) apply(m, SRC)

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bflabm-')))
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
const runSelf = (f) => spawnSync(process.execPath, [f, '--self-test'], { encoding: 'utf8' })
const runCheck = (relay) => spawnSync(process.execPath, [CHECK, '--relay', relay], { encoding: 'utf8' })
const text = (r) => (r.stdout || '') + (r.stderr || '')
const labelsOf = (out) => [...out.matchAll(/^UNCLASSIFIED {2}("(?:[^"\\]|\\.)*") /gm)].map((m) => JSON.parse(m[1])).sort()

// CONTROL 1: the unmutated copy of the check runs its own self-test and says it reached the end.
const copy = path.join(dir, 'control.mjs')
fs.writeFileSync(copy, SRC)
const control = runSelf(copy)
const controlOut = text(control)
const controlRed = idsIn(controlOut)
const tallied = TALLY.test(controlOut)
if (control.status !== 0 || controlRed.length || !tallied) {
  console.log(`FAIL — the UNMUTATED copy is red, or its --self-test never ran, so no verdict below would be about the mutation (exit ${control.status}, red [${controlRed}], tally line ${tallied ? 'present' : 'ABSENT'})`)
  process.exit(1)
}
// The case list is read twice, from the check's text above and from what the unmutated run printed. A declared red set that names a case neither reading has is an ABORT above;
// a case one reading has and the other lacks is a harness that does not know its own subject, so it stops here.
const printedIds = [...controlOut.matchAll(/^PASS {2}(S\d+) /gm)].map((m) => m[1]).sort()
if (JSON.stringify(printedIds) !== JSON.stringify([...caseIds].sort())) {
  console.log(`FAIL — the case list read from the check's text (${caseIds.length}: ${[...caseIds].sort().join(' ')}) and the one its unmutated run printed (${printedIds.length}: ${printedIds.join(' ')}) differ, so a declared red set could name a case that never runs`)
  process.exit(1)
}
console.log('positive control: the unmutated copy passes')
console.log(`control: ${controlOut.match(TALLY)[0]}  (${caseIds.length} cases; the text of the check and its printed run list the same ${caseIds.length})`)

// CONTROL 2: the unmutated frozen texts pass the check, and the check says how many labels it read.
const writeRelay = (root, idx, bf) => {
  fs.mkdirSync(path.join(root, 'src'), { recursive: true })
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true })
  fs.writeFileSync(path.join(root, 'src/index.js'), idx)
  fs.writeFileSync(path.join(root, 'scripts/drama-backfill.mjs'), bf)
}
const baseRoot = path.join(dir, 'relay-control')
writeRelay(baseRoot, IDX, BF)
const base = runCheck(baseRoot)
const baseOut = text(base)
const baseCov = baseOut.match(/^checked (\d+) of (\d+) soccer labels/m)
if (base.status !== 0 || !baseCov || baseCov[1] !== baseCov[2] || Number(baseCov[1]) < 1) {
  console.log(`FAIL — the UNMUTATED frozen texts do not pass the check (exit ${base.status}), so no red below would be about its mutation (UNMUTATED)\n${baseOut.split('\n').slice(0, 12).join('\n')}`)
  process.exit(1)
}
console.log(`control: the unmutated frozen texts pass: ${baseCov[0]}`)

let applied = 0
let caught = 0
let stayed = 0

for (const m of I) {
  const root = path.join(dir, `relay-${m.id}`)
  writeRelay(root, m.file === 'idx' ? apply(m, IDX) : IDX, m.file === 'bf' ? apply(m, BF) : BF)
  applied += 1
  const r = runCheck(root)
  const out = text(r)
  const red = labelsOf(out)
  const want = m.expect.red ? [...m.expect.red].sort() : []
  const verdict = (out.match(/^verdict: (PASS|FAIL|VOID)/m) || [])[1] || 'none'
  const wantVerdict = { 0: 'PASS', 1: 'FAIL', 2: 'VOID' }[m.expect.code]
  const whyOk = !m.expect.why || m.expect.why.test(out)
  const ok = r.status === m.expect.code && verdict === wantVerdict && JSON.stringify(red) === JSON.stringify(want) && whyOk
  if (ok) { if (m.expect.code === 0) stayed += 1; else caught += 1 }
  const reason = !m.expect.why ? '' : whyOk ? ', reason as declared' : `, REASON NOT AS DECLARED (${(out.match(/^VOID .*$/gm) || ['no VOID line']).join(' / ').slice(0, 300)})`
  console.log(`${ok ? 'ok  ' : 'MISS'}  ${m.id} ${m.what}: exit ${r.status}, ${verdict}, named [${red.join(', ')}]${reason}${ok ? '' : `, declared exit ${m.expect.code} ${wantVerdict} [${want.join(', ')}]`}`)
}

for (const m of G) {
  const f = path.join(dir, `${m.id}.mjs`)
  fs.writeFileSync(f, apply(m, SRC))
  applied += 1
  const r = runSelf(f)
  const out = text(r)
  const red = idsIn(out)
  const declared = [...m.red].sort()
  const same = JSON.stringify(red) === JSON.stringify(declared)
  const ran = TALLY.test(out) || red.length > 0 // a mutant that crashed before the tally is not green: it is a defect of the mutant
  const ok = same && (declared.length === 0 ? r.status === 0 && TALLY.test(out) : r.status !== 0 && ran)
  if (ok) { if (declared.length === 0) stayed += 1; else caught += 1 }
  console.log(`${ok ? 'ok  ' : 'MISS'}  ${m.id} ${m.what}: red [${red.join(',')}]${ok ? '' : `, declared [${declared.join(',')}], exit ${r.status}${TALLY.test(out) ? '' : ', no tally line'}`}`)
}

const total = I.length + G.length
const green = [...I.filter((m) => m.expect.code === 0), ...G.filter((m) => m.red.length === 0)].length
console.log(`\n${caught} of ${total - green} mutations caught: each turned exactly its declared result (a mutant that turned any other result is not counted); ${stayed} of ${green} declared-green mutants (EQUIVALENT or VOID-ONLY, each with its reason in its line) stayed green`)
const covered = new Set(G.flatMap((m) => m.red))
console.log(`coverage: ${applied} of ${total} mutants applied (anchors unique, text changed): ${I.length} input mutants against the frozen texts IDX and BF (${IDX.split('\n').length} and ${BF.split('\n').length} lines), ${G.length} guard mutants against ${path.basename(CHECK)}; ${covered.size} of ${caseIds.length} self-test cases are the declared red set of at least one guard mutant`)
console.log('not covered: the process exit when the check is imported rather than run; the wording of the explanatory lines; the test runner\'s own tally and exit lines (the controls above and every red set here depend on them, but no mutant of them is run); what a copy in another repository does with its own tree (each repository runs the check on itself, in the step that runs this harness); the relay\'s live text, which is the check\'s own run and not these mutants\' subject')
process.exit(caught === total - green && stayed === green ? 0 : 1)
