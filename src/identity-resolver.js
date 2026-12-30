// src/identity-resolver.js
// Centralized team-name identity resolver. Every site that needs to
// match an ESPN/api-sports team name against an Odds-API team name
// (or vice versa) calls resolveTeamKey() and uses the returned
// canonical strip-form on both sides of the lookup. No drama scoring,
// no editorial logic — pure deterministic name canonicalization.
//
// Process:
//   1. NFD-strip diacritics, lowercase, drop non-alphanumerics.
//   2. Look up `CANONICAL[stripForm]` → returns canonical strip-form
//      if a known alias, otherwise the input stripForm itself.
//
// The CANONICAL map is forward-only: every known variant strip-form
// maps to the canonical strip-form. Canonical maps to itself
// (idempotent — calling resolveTeamKey twice returns the same key).
//
// Migration source: the inline ALIASES table in teamNameMatch +
// observed D1 mismatches probed June 21 2026.

function _strip(name) {
    return String(name || '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
}

// stripForm → canonical stripForm. Canonical entries map to themselves
// so the lookup is idempotent. Built from D1 + Odds-API observed names
// (probe in outbox/cc-identity-resolver-2026-06-21.md).
const { CANONICAL_TEAM, CANONICAL_TEAM_DISPLAY, AMBIGUOUS_TEAM } = (() => {
    // Build helper: declare {variant: canonical_human} pairs; encode
    // both sides to strip-form. Canonical also maps to itself.
    // CANONICAL_TEAM: strip-form → canonical strip-form (for resolveTeamKey matching)
    // CANONICAL_TEAM_DISPLAY: strip-form → canonical human-readable string (for resolveTeamName)
    const pairs = [
        // ── WC / International ────────────────────────────────────
        ['United States',          'United States'],
        ['USA',                    'United States'],
        ['Türkiye',                'Türkiye'],
        ['Turkiye',                'Türkiye'],
        ['Turkey',                 'Türkiye'],
        ['Czechia',                'Czechia'],
        ['Czech Republic',         'Czechia'],
        ['DR Congo',               'DR Congo'],
        ['Congo DR',               'DR Congo'],
        ['Democratic Republic of the Congo', 'DR Congo'],
        ['Côte d\'Ivoire',         'Côte d\'Ivoire'],
        ['Cote d Ivoire',          'Côte d\'Ivoire'],
        ['Ivory Coast',            'Côte d\'Ivoire'],
        ['South Korea',            'South Korea'],
        ['Korea Republic',         'South Korea'],
        ['Republic of Korea',      'South Korea'],
        ['Curaçao',                'Curaçao'],
        ['Curacao',                'Curaçao'],
        ['Bosnia and Herzegovina', 'Bosnia and Herzegovina'],
        ['Bosnia-Herzegovina',     'Bosnia and Herzegovina'],
        ['Bosnia & Herzegovina',   'Bosnia and Herzegovina'],
        ['Bosnia-Herz',            'Bosnia and Herzegovina'],
        ['Cape Verde',             'Cape Verde'],
        ['Cape Verde Islands',     'Cape Verde'],  // ESPN/BSD variant → FIELD canonical

        // ── EPL ───────────────────────────────────────────────────
        ['Brighton & Hove Albion', 'Brighton & Hove Albion'],
        ['Brighton and Hove Albion', 'Brighton & Hove Albion'],
        ['Brighton',               'Brighton & Hove Albion'],
        ['AFC Bournemouth',        'AFC Bournemouth'],
        ['Bournemouth',            'AFC Bournemouth'],
        ['Sunderland AFC',         'Sunderland AFC'],
        ['Sunderland',             'Sunderland AFC'],
        ['Wolverhampton Wanderers', 'Wolverhampton Wanderers'],
        ['Wolverhampton',          'Wolverhampton Wanderers'],
        ['Wolves',                 'Wolverhampton Wanderers'],
        ['Nottingham Forest',      'Nottingham Forest'],
        ['Nott\'m Forest',         'Nottingham Forest'],
        ['Nottm Forest',           'Nottingham Forest'],
        ['Newcastle United',       'Newcastle United'],
        ['Newcastle',              'Newcastle United'],
        ['Manchester United',      'Manchester United'],
        ['Man United',             'Manchester United'],
        ['Man Utd',                'Manchester United'],
        ['Manchester City',        'Manchester City'],
        ['Man City',               'Manchester City'],
        ['West Ham United',        'West Ham United'],
        ['West Ham',               'West Ham United'],
        ['Leeds United',           'Leeds United'],
        ['Leeds',                  'Leeds United'],
        // Added 2026-08-21 for the FPL join. jubilant-bassoon's
        // FPL_SHORT_NAME_MAP (src/legacy/field.js:19195) was tested entry by
        // entry against this resolver: 11 of its 12 aliases already resolved
        // here, and 'Spurs' was the only gap. That is what makes the second
        // table unnecessary rather than merely redundant -- see the note at the
        // FPL section of CONTRACTS.md.
        ['Tottenham Hotspur',      'Tottenham Hotspur'],
        ['Tottenham',              'Tottenham Hotspur'],
        ['Spurs',                  'Tottenham Hotspur'],

        // ── MLS — all 30 clubs, 2026 (canonical: stats-api.mlssoccer.com) ────
        // Aliases cover: ESPN displayName variants, D1 seed variants, common
        // short-form names, and old api-sports name strings.
        ['Atlanta United',         'Atlanta United'],
        ['Atlanta United FC',      'Atlanta United'],
        ['Atlanta',                'Atlanta United'],
        ['Austin FC',              'Austin FC'],
        ['Austin',                 'Austin FC'],
        ['CF Montréal',            'CF Montréal'],
        ['CF Montreal',            'CF Montréal'],
        ['Montreal Impact',        'CF Montréal'],
        ['Montreal',               'CF Montréal'],
        ['Charlotte FC',           'Charlotte FC'],
        ['Charlotte',              'Charlotte FC'],
        ['Chicago Fire FC',        'Chicago Fire FC'],
        ['Chicago Fire',           'Chicago Fire FC'],
        ['Chicago',                'Chicago Fire FC'],
        ['Colorado Rapids',        'Colorado Rapids'],
        ['Colorado',               'Colorado Rapids'],
        ['Columbus Crew',          'Columbus Crew'],
        ['Columbus',               'Columbus Crew'],
        ['D.C. United',            'D.C. United'],
        ['DC United',              'D.C. United'],
        ['FC Cincinnati',          'FC Cincinnati'],
        ['Cincinnati',             'FC Cincinnati'],
        ['FC Dallas',              'FC Dallas'],
        ['Dallas',                 'FC Dallas'],
        ['Houston Dynamo FC',      'Houston Dynamo FC'],
        ['Houston Dynamo',         'Houston Dynamo FC'],
        ['Houston',                'Houston Dynamo FC'],
        ['Inter Miami CF',         'Inter Miami CF'],
        ['Inter Miami',            'Inter Miami CF'],
        ['Miami',                  'Inter Miami CF'],
        ['LA Galaxy',              'LA Galaxy'],
        ['Los Angeles Galaxy',     'LA Galaxy'],
        ['Los Angeles Football Club', 'Los Angeles FC'],
        ['Los Angeles FC',         'Los Angeles FC'],
        ['LAFC',                   'Los Angeles FC'],
        ['Minnesota United FC',    'Minnesota United FC'],
        ['Minnesota United',       'Minnesota United FC'],
        ['Minnesota',              'Minnesota United FC'],
        ['Nashville SC',           'Nashville SC'],
        ['Nashville',              'Nashville SC'],
        ['New England Revolution', 'New England Revolution'],
        ['New England',            'New England Revolution'],
        ['New York City Football Club', 'New York City FC'],
        ['New York City FC',       'New York City FC'],
        ['NYCFC',                  'New York City FC'],
        ['New York City',          'New York City FC'],
        ['Red Bull New York',      'New York Red Bulls'],
        ['New York Red Bulls',     'New York Red Bulls'],
        ['NY Red Bulls',           'New York Red Bulls'],
        ['RBNY',                   'New York Red Bulls'],
        ['Orlando City',           'Orlando City'],
        ['Orlando City SC',        'Orlando City'],
        ['Orlando',                'Orlando City'],
        ['Philadelphia Union',     'Philadelphia Union'],
        ['Philadelphia',           'Philadelphia Union'],
        ['Portland Timbers',       'Portland Timbers'],
        ['Portland',               'Portland Timbers'],
        ['Real Salt Lake',         'Real Salt Lake'],
        ['RSL',                    'Real Salt Lake'],
        ['Salt Lake',              'Real Salt Lake'],
        ['San Diego FC',           'San Diego FC'],
        ['San Diego',              'San Diego FC'],
        ['San Jose Earthquakes',   'San Jose Earthquakes'],
        ['San Jose',               'San Jose Earthquakes'],
        ['Seattle Sounders FC',    'Seattle Sounders FC'],
        ['Seattle Sounders',       'Seattle Sounders FC'],
        ['Seattle',                'Seattle Sounders FC'],
        ['Sporting Kansas City',   'Sporting Kansas City'],
        ['SKC',                    'Sporting Kansas City'],
        ['Kansas City',            'Sporting Kansas City'],
        ['St. Louis CITY SC',      'St. Louis City SC'],
        ['St. Louis City SC',      'St. Louis City SC'],
        ['St Louis City SC',       'St. Louis City SC'],
        ['St. Louis City',         'St. Louis City SC'],
        ['St Louis City',          'St. Louis City SC'],
        ['St. Louis',              'St. Louis City SC'],
        ['Toronto FC',             'Toronto FC'],
        ['Toronto',                'Toronto FC'],
        ['Vancouver Whitecaps FC', 'Vancouver Whitecaps FC'],
        ['Vancouver Whitecaps',    'Vancouver Whitecaps FC'],
        ['Vancouver',              'Vancouver Whitecaps FC'],

        // ── WNBA (D1 has both short and long forms) ──────────────
        ['Las Vegas Aces',         'Las Vegas Aces'],
        ['Aces',                   'Las Vegas Aces'],
        ['Connecticut Sun',        'Connecticut Sun'],
        ['Sun',                    'Connecticut Sun'],
        ['New York Liberty',       'New York Liberty'],
        ['Liberty',                'New York Liberty'],
        ['Minnesota Lynx',         'Minnesota Lynx'],
        ['Lynx',                   'Minnesota Lynx'],
        ['Seattle Storm',          'Seattle Storm'],
        ['Storm',                  'Seattle Storm'],
        ['Indiana Fever',          'Indiana Fever'],
        ['Fever',                  'Indiana Fever'],
        ['Chicago Sky',            'Chicago Sky'],
        ['Sky',                    'Chicago Sky'],
        ['Los Angeles Sparks',     'Los Angeles Sparks'],
        ['LA Sparks',              'Los Angeles Sparks'],
        ['Sparks',                 'Los Angeles Sparks'],
        ['Phoenix Mercury',        'Phoenix Mercury'],
        ['Mercury',                'Phoenix Mercury'],
        ['Atlanta Dream',          'Atlanta Dream'],
        ['Dream',                  'Atlanta Dream'],
        ['Washington Mystics',     'Washington Mystics'],
        ['Mystics',                'Washington Mystics'],
        ['Dallas Wings',           'Dallas Wings'],
        ['Wings',                  'Dallas Wings'],
        ['Golden State Valkyries', 'Golden State Valkyries'],
        ['Valkyries',              'Golden State Valkyries'],
        ['Portland Fire',          'Portland Fire'],
        ['Fire',                   'Portland Fire'],
        ['Toronto Tempo',          'Toronto Tempo'],
        ['Tempo',                  'Toronto Tempo'],

        // ── MLB (short forms + relocated Athletics) ──────────────
        ['Athletics',              'Athletics'],
        ['Oakland Athletics',      'Athletics'],
        ['Sacramento Athletics',   'Athletics'],
        ['Houston Astros',         'Houston Astros'],
        ['Astros',                 'Houston Astros'],
        ['Cleveland Guardians',    'Cleveland Guardians'],
        ['Guardians',              'Cleveland Guardians'],
        ['Atlanta Braves',         'Atlanta Braves'],
        ['Braves',                 'Atlanta Braves'],
        ['Milwaukee Brewers',      'Milwaukee Brewers'],
        ['Brewers',                'Milwaukee Brewers'],
        ['New York Yankees',       'New York Yankees'],
        ['Yankees',                'New York Yankees'],
        ['New York Mets',          'New York Mets'],
        ['Mets',                   'New York Mets'],
        ['Los Angeles Dodgers',    'Los Angeles Dodgers'],
        ['LA Dodgers',             'Los Angeles Dodgers'],
        ['Dodgers',                'Los Angeles Dodgers'],
        ['Los Angeles Angels',     'Los Angeles Angels'],
        ['LA Angels',              'Los Angeles Angels'],
        ['Angels',                 'Los Angeles Angels'],
        ['Boston Red Sox',         'Boston Red Sox'],
        ['Red Sox',                'Boston Red Sox'],
        ['Chicago Cubs',           'Chicago Cubs'],
        ['Cubs',                   'Chicago Cubs'],
        ['Chicago White Sox',      'Chicago White Sox'],
        ['White Sox',              'Chicago White Sox'],
        ['Philadelphia Phillies',  'Philadelphia Phillies'],
        ['Phillies',               'Philadelphia Phillies'],
        ['Toronto Blue Jays',      'Toronto Blue Jays'],
        ['Blue Jays',              'Toronto Blue Jays'],
        ['Baltimore Orioles',      'Baltimore Orioles'],
        ['Orioles',                'Baltimore Orioles'],
        ['Tampa Bay Rays',         'Tampa Bay Rays'],
        ['Rays',                   'Tampa Bay Rays'],
        ['Detroit Tigers',         'Detroit Tigers'],
        ['Tigers',                 'Detroit Tigers'],
        ['Minnesota Twins',        'Minnesota Twins'],
        ['Twins',                  'Minnesota Twins'],
        ['Kansas City Royals',     'Kansas City Royals'],
        ['Royals',                 'Kansas City Royals'],
        ['Texas Rangers',          'Texas Rangers'],
        ['Rangers',                'Texas Rangers'],
        ['Seattle Mariners',       'Seattle Mariners'],
        ['Mariners',               'Seattle Mariners'],
        ['San Francisco Giants',   'San Francisco Giants'],
        ['SF Giants',              'San Francisco Giants'],
        ['Giants',                 'San Francisco Giants'],
        ['San Diego Padres',       'San Diego Padres'],
        ['Padres',                 'San Diego Padres'],
        ['Cincinnati Reds',        'Cincinnati Reds'],
        ['Reds',                   'Cincinnati Reds'],
        ['Pittsburgh Pirates',     'Pittsburgh Pirates'],
        ['Pirates',                'Pittsburgh Pirates'],
        ['St. Louis Cardinals',    'St. Louis Cardinals'],
        ['Cardinals',              'St. Louis Cardinals'],
        ['Washington Nationals',   'Washington Nationals'],
        ['Nationals',              'Washington Nationals'],
        ['Miami Marlins',          'Miami Marlins'],
        ['Marlins',                'Miami Marlins'],
        ['Colorado Rockies',       'Colorado Rockies'],
        ['Rockies',                'Colorado Rockies'],
        ['Arizona Diamondbacks',   'Arizona Diamondbacks'],
        ['D-backs',                'Arizona Diamondbacks'],
        ['Diamondbacks',           'Arizona Diamondbacks'],

        // ── NBA (long ↔ short LA forms) ───────────────────────────
        ['Los Angeles Clippers',   'Los Angeles Clippers'],
        ['LA Clippers',            'Los Angeles Clippers'],
        ['Los Angeles Lakers',     'Los Angeles Lakers'],
        ['LA Lakers',              'Los Angeles Lakers'],

        // ── Ligue 1 ───────────────────────────────────────────────
        ['Paris Saint-Germain',    'Paris Saint-Germain'],
        ['PSG',                    'Paris Saint-Germain'],
        ['Paris SG',               'Paris Saint-Germain'],

        // ── La Liga ───────────────────────────────────────────────
        // Added 2026-08-21. There was NO La Liga section, which is why its
        // opening-odds coverage is 2/17 (11.8%) against MLB's 87.2% -- the
        // odds join is `resolveTeamKey(home)|resolveTeamKey(away)` on both
        // sides, so a club stored one way in D1 and another by the odds feed
        // never matches and the row keeps a NULL opening line.
        //
        // Every variant below was READ FROM D1, not remembered: the distinct
        // home/away strings this table actually holds for sport='La Liga'.
        // D1 stores the SAME CLUB under two spellings in four cases, so this
        // fixes an internal inconsistency as well as the feed join.
        //
        // WHY LISTING BOTH SPELLINGS IS SAFE WITHOUT READING THE ODDS API:
        // the resolver's contract is that either side of a comparison maps to
        // the same key. Listing every observed spelling against one canonical
        // means whichever form the feed sends resolves correctly -- no guess
        // about which one it prefers. An unlisted spelling is a MISS (a NULL
        // odds column, the status quo), never a MISMATCH.
        //
        // Deliberately per-club and explicit, never a token rule. Stripping a
        // leading "Real" would collapse Real Betis, Real Sociedad and Real
        // Madrid toward each other -- and Real Betis and Real Sociedad played
        // each other on 2026-08-21. That failure would not merely miss; it
        // would write one club's odds onto the other's game. Guarded by
        // scripts/check-team-identity-collisions.mjs.
        // NAMING CONVENTION (owner-stated 2026-08-21, not inferred): unqualified
        // "Real" means Real Madrid. Betis and Real Sociedad are referred to by
        // their own short forms — "Betis" and "Sociedad" — never by "Real".
        // Those three entries are therefore safe as explicit per-club aliases,
        // and are exactly why the token rule must never be reintroduced: the
        // short form of Real Sociedad drops "Real", so a stripping rule would
        // point "Real"-prefixed input at the wrong club in two directions at
        // once.
        ['Real Betis',             'Real Betis'],
        ['Betis',                  'Real Betis'],
        ['Real Sociedad',          'Real Sociedad'],
        ['Sociedad',               'Real Sociedad'],
        ['Real',                   'Real Madrid'],
        // Nicknames, owner-supplied 2026-08-21. Same reasoning as the EPL
        // nicknames: an unlisted form a feed or editorial line actually uses is
        // a silent miss. Article and bare forms are both listed because _strip()
        // keeps the article ("Los Blancos" -> losblancos, "Blancos" -> blancos).
        ['Los Blancos',            'Real Madrid'],
        ['Blancos',                'Real Madrid'],
        ['Heliopolitanos',         'Real Betis'],
        ['Los Heliopolitanos',     'Real Betis'],
        // One entry covers both spellings here: _strip() removes the hyphen, so
        // "Txuri-Urdin" and "Txuri Urdin" already produce the same key
        // (txuriurdin). Listing a second form would be dead weight, not safety.
        ['Txuri-Urdin',            'Real Sociedad'],
        ['Atletico Madrid',        'Atletico Madrid'],
        ['Atlético Madrid',        'Atletico Madrid'],
        ['Atlético',               'Atletico Madrid'],
        ['Espanyol',               'Espanyol'],
        ['Español',                'Espanyol'],
        ['Rayo Vallecano',         'Rayo Vallecano'],
        ['Rayo',                   'Rayo Vallecano'],
        ['Real Madrid',            'Real Madrid'],
        ['Barcelona',              'Barcelona'],
        ['Athletic Club',          'Athletic Club'],
        ['Celta Vigo',             'Celta Vigo'],
        ['Alavés',                 'Alavés'],
        ['Getafe',                 'Getafe'],
        ['Girona',                 'Girona'],
        ['Levante',                'Levante'],
        ['Mallorca',               'Mallorca'],
        ['Osasuna',                'Osasuna'],
        ['Sevilla',                'Sevilla'],
        ['Valencia',               'Valencia'],
        ['Villarreal',             'Villarreal'],
        ['Elche',                  'Elche'],
        ['Real Oviedo',            'Real Oviedo'],
        // NOT mapped: 'Deportivo', 'Racing', 'Málaga' also appear under
        // sport='La Liga' in D1. Those are second-division clubs and their
        // presence under this label is a separate question (the label
        // fragmentation tracked in CC-CMD-2026-08-20-brief-data-quality ask 3).
        // Guessing which club a bare 'Racing' or 'Deportivo' denotes is exactly
        // the invention that produces a wrong-club match, so they are left
        // unmapped: a miss, not a mismatch.

        // ── EPL, 2026-27 promoted clubs ───────────────────────────
        // The EPL block above predates this season and has no entry for any of
        // the three promoted sides. D1 holds only 'Coventry', so a feed sending
        // the full name cannot match — Arsenal v Coventry on 2026-08-21 is the
        // live instance, opening_odds NULL. Ipswich and Hull have no D1 rows at
        // all yet, so they are added before their first fixture rather than
        // after the first orphaned row.
        //
        // Nicknames included because feeds and editorial copy both use them and
        // an unlisted form is a silent miss. _strip() removes non-alphanumerics
        // but KEEPS the article, so "the Tigers" and "Tigers" are different
        // keys — both are listed deliberately, not redundantly.
        ['Coventry City',          'Coventry City'],
        ['Coventry',               'Coventry City'],
        ['the Sky Blues',          'Coventry City'],
        ['Sky Blues',              'Coventry City'],
        ['Ipswich Town',           'Ipswich Town'],
        ['Ipswich',                'Ipswich Town'],
        ['the Tractor Boys',       'Ipswich Town'],
        ['Tractor Boys',           'Ipswich Town'],
        ['the Tractors',           'Ipswich Town'],
        ['Tractors',               'Ipswich Town'],
        ['Hull City',              'Hull City'],
        ['Hull',                   'Hull City'],
        ['the Tigers',             'Hull City'],
        ['Tigers',                 'Hull City'],

        // ── BSD club-league names (CC-CMD-2026-10-27-bsd-event-id-on-game-rows, Task 3) ──
        // Each pair is a disagreement between two systems, read from outbox/fixture-bsd-game-join-2026-08-29-09-05.json:
        // the archive's short form (left of the comma in the comment) and BSD's full club name. The CANONICAL is the
        // archive's form, so resolveTeamKey of every archive name is UNCHANGED and only the BSD form is newly mapped.
        ['Liverpool FC',               'Liverpool'],                // Liverpool
        ['New York Red Bulls',         'New York Red Bulls'],       // Red Bull NY (archive) -> existing canonical
        ['Red Bull NY',                'New York Red Bulls'],
        ['Levante UD',                 'Levante'],
        ['1. FC Union Berlin',         'Union Berlin'],
        ['Eintracht Frankfurt',        'Frankfurt'],
        ['1. FC Köln',                 'Cologne'],
        ['TSG Hoffenheim',             'Hoffenheim'],
        ['1. FSV Mainz 05',            'Mainz'],
        ['SC Paderborn 07',            'Paderborn'],
        ['Borussia M\'gladbach',       'Gladbach'],
        ['SV 07 Elversberg',           'Elversberg'],
        ['Bayer 04 Leverkusen',        'Leverkusen'],
        ['Borussia Dortmund',          'Dortmund'],
        ['Hamburger SV',               'Hamburg'],
        ['RC Strasbourg',              'Strasbourg'],
        ['RC Lens',                    'Lens'],
        ['Stade Brestois',             'Brest'],
        ['Olympique Lyonnais',         'Lyon'],
        ['Le Havre',                   'Le Havre AC'],
        ['Crystal Palace',             'C Palace'],
        ['Athletic',                   'Athletic Club'],            // existing canonical: Athletic Club is already a key, so the ARCHIVE form maps to it (its key changes, named in the check)
        ['Real Racing Club',           'Racing'],
        ['Deportivo de A Coruña',      'Deportivo'],
        ['Inter',                      'Inter Milan'],
        ['SSC Napoli',                 'Napoli'],
        ['SC Freiburg',                'Freiburg'],
        ['SV Werder Bremen',           'Bremen'],
        ['FC Schalke 04',              'Schalke'],
        ['FC Bayern München',          'Bayern'],

        // ── BSD club names the first two dates never contained (CC-CMD-2026-10-28-bsd-join-aliases-beyond-the-fixture-
        // dates, Task 3). Each pair is read from outbox/fixture-bsd-game-join-more-dates.json by scripts/measure-bsd-
        // game-join.mjs: an archive row the join left unmatched, and the ONE unclaimed BSD event whose two names look
        // like its two. The canonical is again the archive's form, so no archive name's key changes. The kickoff gap
        // was 0 minutes on every one and chose none of them.
        ['Deportivo Alavés',           'Alavés'],                   // Alavés v Atlético 2026-10-10 (event 213590); 4 rows
        ['FC Barcelona',               'Barcelona'],                // Barcelona v Getafe 2026-10-10 (event 213592); 4 rows
        ['FC Augsburg',                'Augsburg'],                 // Augsburg v Bayern 2026-10-10 (event 213708); 5 rows
        ['VfB Stuttgart',              'Stuttgart'],                // Paderborn v Stuttgart 2026-10-10 (event 213711); 4 rows
        ['AS Monaco',                  'Monaco'],                   // Monaco v Toulouse 2026-10-10 (event 210482); 4 rows
        ['AC Milan',                   'Milan'],                    // Lazio v Milan (event 210091); 3 rows
        ['Málaga CF',                  'Málaga'],                   // Málaga v Real Sociedad (event 213604); 1 row
        ['Olympique de Marseille',     'Marseille'],                // Angers v Marseille (event 210491); 2 rows
        // Rennes is the one pair the NAMES alone do not show ("rennes" is not inside "staderennais"). Three rows carry
        // it, each against a different club whose side is an exact or contained key match, and each has exactly one
        // unclaimed event with "Stade Rennais" in the same position: Paris FC v Rennes (210497), Lyon v Rennes (210478),
        // Rennes v Strasbourg (210507).
        ['Stade Rennais',              'Rennes'],
        // A fixture-dates pair found live, not in a fixture: 2026-11-07, Ligue 1, ESPN "Auxerre" v "Paris FC" (18:00Z). The join left
        // that row unmatched while it joined 33 of the day's other 34. BSD serves the home side as "AJ Auxerre" (event 210519,
        // read from /bsd/events/by-date, outbox/probe-bsd-unmatched-row-*.json); "Paris FC" is spelled alike on both sides. The
        // canonical is the archive's form, so no archive name's key changes.
        ['AJ Auxerre',                 'Auxerre'],
        // Two more found live the next day, 2026-11-08, by the 10:55Z live check of the join (22 of 24 rows written in the creating tick at 10:01Z):
        // Ligue 1 ESPN "Rennes" v "Lille" (14:00Z) and "Angers" v "Nice" (16:15Z) stayed unmatched. /bsd/events/by-date serves them as event 210525,
        // "Stade Rennais" v "LOSC Lille", and event 210518, "Angers" v "OGC Nice" (outbox/probe-bsd-unmatched-rows-2026-11-08T11-00-06-090Z.json; its
        // control Brest v Lyon, event 210524, was found). Rennes already resolves ("Stade Rennais" above), "Angers" is spelled alike, so the two
        // missing keys were losclille and ogcnice. The canonicals are the archive's forms, so no archive name's key changes.
        ['LOSC Lille',                 'Lille'],
        ['OGC Nice',                   'Nice'],

        // ── UEFA club names (docs/CC-CMD-2026-10-27-bsd-event-id-on-game-rows.md, Addendum 2026-11-25: the owner's "build both next") ──
        // 61 archive names, each read from outbox/fixture-bsd-game-join-uefa.json (24 dates, 302 UEFA rows, 2505 BSD events) by
        // scripts/measure-bsd-game-join.mjs: an archive row the join left unmatched and the ONE unclaimed BSD event whose names look like its two
        // (both sides: 'proposal'), or whose one side looks like and whose other side the row's name is the only fit for (the kickoff gap was 0
        // minutes on every one and chose none of them). The measurement offered exactly one BSD name for each archive name. The canonical is the
        // archive's form, so no archive name's key changes except where the archive itself spells one club two ways ('Ararat' and 'Ararat-Armenia',
        // 'Borac' and 'Banja Luka'): those two archive names are mapped to one canonical, and the check names them.
        ['AFC Ajax',                    'Ajax'],
        ['RSC Anderlecht',              'Anderlecht'],
        ['FC Ararat-Armenia',           'Ararat-Armenia'],
        ['Ararat',                      'Ararat-Armenia'],
        ['FK Borac Banja Luka',         'Banja Luka'],
        ['Beşiktaş JK',                 'Besiktas'],
        ['Bodø/Glimt',                  'Bodo/Glimt'],
        ['Borac',                       'Banja Luka'],
        ['Sporting Braga',              'Braga'],
        ['Club Brugge KV',              'Club Brugge'],
        ['Universitatea Craiova',       'CSU Craiova'],
        ['GNK Dinamo Zagreb',           'Dinamo Zagreb'],
        ['KF Egnatia',                  'Egnatia'],
        ['Ferencváros TC',              'Ferencvaros'],
        ['Qarabağ FK',                  'FK Qarabag'],
        ['Górnik Zabrze',               'Gornik Zabrz'],
        ['HNK Hajduk Split',            'Hajduk Split'],
        ['Hapoel Tel Aviv',             'Hap Tel Aviv'],
        ['Hapoel Be\'er Sheva',         'Hapoel Be\'er'],
        ['Heart of Midlothian',         'Hearts'],
        ['FC Hradec Králové',           'Hradec Králové'],
        ['FC Iberia 1999',              'Iberia 1999'],
        ['Inter Club d\'Escaldes',      'Inter D\'Escaldes'],
        ['FK Jablonec',                 'Jablonec'],
        ['Jagiellonia Białystok',       'Jagiellonia '],
        ['FC Kairat Almaty',            'Kairat Almaty'],
        ['FK Kauno Žalgiris',           'Kauno Zalgiris'],
        ['Klaksvíkar Ítróttarfelag',    'KI Klaksvik'],
        ['FC København',                'København'],
        ['Kuopion Palloseura',          'KuPS Kuopio'],
        ['Larne FC',                    'Larne'],
        ['LASK',                        'LASK Linz'],
        ['Lillestrøm SK',               'Lillestrom'],
        ['FC Midtjylland',              'Midtjylland'],
        ['Mjällby AIF',                 'Mjällby'],
        ['NEC Nijmegen',                'NEC'],
        ['FC Nordsjælland',             'Nordsjælland'],
        ['Olympiacos FC',               'Olympiacos'],
        ['Omonia Nicosia',              'Omonia'],
        ['Pafos FC',                    'Pafos'],
        ['Panathinaikos FC',            'Panathinaikos'],
        ['PSV Eindhoven',               'PSV'],
        ['Raków Częstochowa',           'Raków'],
        ['Red Bull Salzburg',           'RB Salzburg'],
        ['Lincoln Red Imps',            'Red Imps'],
        ['FK Crvena zvezda',            'Red Star'],
        ['HNK Rijeka',                  'Rijeka'],
        ['ŠK Slovan Bratislava',        'S Bratislava'],
        ['Sabah FK',                    'Sabah'],
        ['Shakhtar Donetsk',            'Shakhtar'],
        ['Sint-Truidense VV',           'Sint-Truidense'],
        ['SK Slavia Praha',             'Slavia Prague'],
        ['AC Sparta Praha',             'Sparta'],
        ['Sporting CP',                 'Sporting'],
        ['FC St. Gallen 1879',          'St. Gallen'],
        ['SK Sturm Graz',               'Sturm Graz'],
        ['Tromsø IL',                   'Tromso'],
        ['Royale Union Saint-Gilloise', 'Union SG'],
        ['FK Austria Wien',             'Vienna'],
        ['Víkingur Reykjavík',          'Vikingur'],
        ['FC Viktoria Plzeň',           'Viktoria Plzen'],
        // Three more the first measurement left behind, each with the opponent already joined (a qualifying tie on 2026-08-20 to 08-27, both legs):
        // Shamrock v KuPS Kuopio (event 587883, 587904), Drita Gjilan v Inter D'Escaldes (587867, 587908), Hearts v Rapid Vienna (587881, 587902).
        ['Shamrock Rovers',             'Shamrock'],
        ['FC Drita',                    'Drita Gjilan'],
        ['SK Rapid Wien',               'Rapid Vienna'],

        // ── EFL Championship club names (the same Addendum 2026-11-25; the label seeded that day, BSD league 12) ──
        // 13 archive names read from outbox/fixture-bsd-game-join-eflchamp.json (40 dates, 200 rows, 11561 BSD events) by scripts/measure-bsd-game-join.mjs, each the ONE
        // unclaimed BSD event whose names look like the row's (both sides), or whose one side does and whose other side the row's name is the only fit for (kickoff gap 0 on all
        // of them, never what chose). ESPN's short names ('Boro', 'QPR', 'Sheffield Utd', 'West Brom') against BSD's full ones; the canonical is the archive's form.
        ['Birmingham City',      'Birmingham'],
        ['Blackburn Rovers',     'Blackburn'],
        ['Bolton Wanderers',     'Bolton'],
        ['Middlesbrough',        'Boro'],
        ['Cardiff City',         'Cardiff'],
        ['Charlton Athletic',    'Charlton'],
        ['Derby County',         'Derby'],
        ['Preston North End',    'Preston'],
        ['Queens Park Rangers',  'QPR'],
        ['Sheffield United',     'Sheffield Utd'],
        ['Stoke City',           'Stoke'],
        ['Swansea City',         'Swansea'],
        ['West Bromwich Albion', 'West Brom'],

        // ── EFL Cup club names (2026-11-26, the owner's "join EFL Cup and Trophy"; BSD league 40 "Carabao Cup") ──
        // 29 archive names read from outbox/fixture-bsd-game-join-eflcups.json (27 dates, 81 EFL Cup rows, 3720 BSD events) by scripts/measure-bsd-game-join.mjs: 38 rows the join left
        // unmatched, each the ONE unclaimed BSD event whose names look like the row's (both sides), or whose one side does and whose other side the row's name is the only fit for
        // (kickoff gap 0 on all of them, never what chose). The cup draws the clubs of the lower leagues, ESPN's short names ('Wimbledon', 'Oxford Utd', 'MK Dons') against BSD's full ones.
        ['Accrington Stanley',  'Accrington'],
        ['Bradford City',       'Bradford'],
        ['Cambridge United',    'Cambridge'],
        ['Cheltenham Town',     'Cheltenham'],
        ['Colchester United',   'Colchester'],
        ['Crawley Town',        'Crawley'],
        ['Crewe Alexandra',     'Crewe'],
        ['Doncaster Rovers',    'Doncaster'],
        ['Exeter City',         'Exeter'],
        ['Grimsby Town',        'Grimsby'],
        ['Huddersfield Town',   'Huddersfield'],
        ['Leicester City',      'Leicester'],
        ['Luton Town',          'Luton'],
        ['Mansfield Town',      'Mansfield'],
        ['Milton Keynes Dons',  'MK Dons'],
        ['Newport County',      'Newport'],
        ['Northampton Town',    'Northampton'],
        ['Oldham Athletic',     'Oldham'],
        ['Oxford United',       'Oxford Utd'],
        ['Peterborough United', 'Peterborough'],
        ['Plymouth Argyle',     'Plymouth'],
        ['Rotherham United',    'Rotherham'],
        ['Sheffield Wednesday', 'Sheffield Wed'],
        ['Shrewsbury Town',     'Shrewsbury'],
        ['Stockport County',    'Stockport'],
        ['Swindon Town',        'Swindon'],
        ['Wigan Athletic',      'Wigan'],
        ['AFC Wimbledon',       'Wimbledon'],
        ['Wycombe Wanderers',   'Wycombe'],

        // ── EFL League One and League Two club names (2026-12-30, the owner's "All please": join the two leagues; BSD leagues 86 and 87) ──
        // Read from outbox/fixture-bsd-game-join-eflonetwo.json (2 dates, 48 rows, 194 BSD events) by scripts/measure-bsd-game-join.mjs: 46 joined, and both misses
        // were this one club (kickoff gap 0 on both, never what chose).
        ['Tranmere Rovers',     'Tranmere'],
    ];
    const strip = {};
    const display = {};
    // A VARIANT THAT MEANS TWO TEAMS IS RECORDED, NOT RESOLVED.
    //
    // `Tigers` is Detroit's nickname and Hull City's. The old builder assigned
    // both into one slot, so the answer was decided by which line sat lower in
    // the file: ['Tigers','Hull City'] was added 2026-08-21 (0faf37f, the three
    // promoted PL clubs) and took over MLB's entry, silently, three weeks before
    // anyone noticed Detroit had stopped matching its own odds.
    //
    // Nobody chose Hull City. That is the point: a map from variant to canonical
    // CANNOT represent a variant that means two things, so it answers anyway —
    // and a structure that cannot say "ambiguous" will always invent a winner.
    // Measured: exactly one of 269 keys collides today, so this records the truth
    // about one key rather than restructuring a table that is otherwise correct.
    const ambiguous = {};
    for (const [variant, canonical] of pairs) {
        const k = _strip(variant), v = _strip(canonical);
        if (k in strip && strip[k] !== v) {
            (ambiguous[k] || (ambiguous[k] = new Set([strip[k]]))).add(v);
            continue;
        }
        if (k in ambiguous) { ambiguous[k].add(v); continue; }
        strip[k] = v;
        display[k] = canonical;
    }
    // Removed from the resolving map entirely, so resolveEntity's `map[k] || k`
    // falls through to the bare fold: `Tigers` -> `tigers`. An honest "I do not
    // know which", which can miss a join but can never assert a team that is not
    // the one named. A wrong assertion outranks a missing one as a harm — that is
    // this repo's DO NOT INVENT, applied to identity.
    const AMBIGUOUS_TEAM = {};
    for (const k of Object.keys(ambiguous)) {
        delete strip[k];
        delete display[k];
        AMBIGUOUS_TEAM[k] = [...ambiguous[k]].sort();
    }
    return { CANONICAL_TEAM: strip, CANONICAL_TEAM_DISPLAY: display, AMBIGUOUS_TEAM };
})();

function resolveTeamName(name) {
    return CANONICAL_TEAM_DISPLAY[_strip(name)] || name;
}

// ── Player identity — DELIBERATELY DIFFERENT algorithm from _strip() ──
// _strip() NFD-strips diacritics (correct for teams, proven by the
// Bosnia identity fix). Players need the OPPOSITE: preserve diacritics,
// to match name_key() (jubilant-bassoon/scripts/mlb-weekly-update.py)
// and lastNameOf()+_mlbPlayerKey() (jubilant-bassoon/index.html) — the
// functions that already generate and consume real Savant-derived
// player keys (pitch_arsenals.json, pitch_tempo.json, sprint_speed.json).
//
// Two-stage pipeline, mirroring the client's lastNameOf() + _mlbPlayerKey()
// split (combined into one function here since the relay has no equivalent
// two-function split):
//   1. Extract last-name-with-suffix from a full name (e.g. "Bobby Witt
//      Jr." -> "Witt Jr.", "Kevin Gausman" -> "Gausman").
//   2. Normalize via the EXACT SAME sequential, non-anchored replace
//      chain as Python's name_key() and the client's _mlbPlayerKey() —
//      NOT an anchored regex. This is required to reproduce a real,
//      already-documented quirk: sequential (not anchored) replacement
//      of ' ii' as a substring means "Player III" -> "playeri", not
//      "player". Real committed data (e.g. lynch_iv in pitch_tempo.json)
//      was generated by the quirky version, so an "obviously correct"
//      anchored-regex rewrite would silently stop matching real keys.
//      Verified 2026-07-02 against 5 real cases including this quirk —
//      do not "fix" this to look cleaner without re-verifying name_key()
//      hasn't changed.
const _STRIP_PLAYER_SUFFIX_TOKENS = new Set(['jr', 'jr.', 'sr', 'sr.', 'ii', 'iii', 'iv']);

function _stripPlayer(name) {
    const parts = String(name || '').split(' ').filter(Boolean);
    let lastForm;
    if (parts.length > 1 && _STRIP_PLAYER_SUFFIX_TOKENS.has(parts[parts.length - 1].toLowerCase())) {
        const suffix = parts.pop();
        lastForm = `${parts.pop() || ''} ${suffix}`.trim();
    } else {
        lastForm = parts.pop() || '';
    }
    let s = lastForm.toLowerCase();
    s = s.split(',')[0].trim();
    s = s.replace(' jr.', '').replace(' sr.', '').replace(' ii', '').replace(' iii', '');
    return s.replace(/[\s-]/g, '_');
}

// Starts near-empty. Populated the same way CANONICAL_TEAM grew: a
// real mismatch surfaces, gets added as one documented pair with
// evidence inline — never speculative entries.
const CANONICAL_PLAYER = (() => {
    const pairs = [
        // Found 2026-07-02 during TASK 7 verification, not speculative:
        // ESPN's roster API `fullName` field strips diacritics
        // ("Cristopher Sanchez"), but Savant-sourced pitch_arsenals.json
        // keys preserve them ("sánchez" — team PHI, cross-referenced
        // against the real ESPN PHI roster to confirm same player).
        // Any caller passing an ESPN-sourced fullName for this player
        // would otherwise silently miss the real data row.
        ['Cristopher Sanchez', 'sánchez'],

        // Found 2026-07-02 via scripts/mlb-player-mismatch-detector.js
        // (jubilant-bassoon, workflow run 28599226655) — 22 real candidates
        // total from a full 30-team ESPN roster cross-reference. Before
        // adding any, checked each accent-stripped key against all 3
        // source files for an INDEPENDENT existing entry under that same
        // unaccented spelling — a real collision risk this flat map has
        // no way to disambiguate (no team/context key). 10 of 22 collided
        // with a genuinely different real player already using that
        // shorter spelling (e.g. 'lopez', 'diaz', 'rodriguez' — all
        // common enough to have multiple distinct real MLB players) and
        // are DELIBERATELY NOT added here — see
        // outbox/mlb-player-mismatches.json for the full candidate list
        // and cf/2026-07-02/canonical-player-collision-risk in Codex for
        // the excluded ones and the design gap this exposes. The 2
        // multi-word-surname candidates (del_castillo, de_la_cruz) also
        // collided (castillo/cruz both exist independently) and are
        // excluded for the same reason. Only the 11 below had zero
        // independent collision across pitch_arsenals.json,
        // pitch_tempo.json, and sprint_speed.json — confirmed via direct
        // key lookup, not assumed safe from the detector's output alone.
        ['Andres Gimenez', 'giménez'],
        ['Yohendrick Pinango', 'piñango'],
        ['Rafael Marchan', 'marchán'],
        ['Teoscar Hernandez', 'hernández'],
        ['Walbert Urena', 'ureña'],
        ['Eury Perez', 'pérez'],
        ['Jasson Dominguez', 'domínguez'],
        ['Mauricio Dubon', 'dubón'],
        ['Randy Vasquez', 'vásquez'],
        ['Carlos Narvaez', 'narváez'],
        ['Nelson Velazquez', 'velázquez'],
    ];
    const out = {};
    for (const [variant, canonical] of pairs) {
        out[_stripPlayer(variant)] = _stripPlayer(canonical);
    }
    return out;
})();

const _CANONICAL_BY_TYPE = { team: CANONICAL_TEAM, player: CANONICAL_PLAYER };
const _STRIP_BY_TYPE = { team: _strip, player: _stripPlayer };

/**
 * Resolve an entity name to a canonical strip-form key, keyed by type.
 * IMPORTANT: team and player use DIFFERENT normalization algorithms —
 * see _stripPlayer's comment for why. Do not assume one strip function
 * works for both.
 *
 * @param {string} type - 'team' | 'player'
 * @param {string|null|undefined} name
 * @returns {string} canonical strip-form (empty string for empty input
 *   or unrecognized type)
 */
function resolveEntity(type, name) {
    const stripFn = _STRIP_BY_TYPE[type];
    if (!stripFn) return '';
    const k = stripFn(name);
    if (!k) return '';
    const map = _CANONICAL_BY_TYPE[type];
    return map[k] || k;
}

/**
 * Resolve a team name to a canonical strip-form key. Pass the same
 * input from EITHER side of a comparison and the keys are equal when
 * the names refer to the same team.
 *
 * Thin wrapper over resolveEntity('team', name) — preserves exact
 * existing behavior for all 10 call sites in index.js and 4 in
 * context-assembler.js. None of them need to change.
 *
 * @param {string|null|undefined} name
 * @returns {string} canonical strip-form (empty string for empty input)
 */
function resolveTeamKey(name) {
    return resolveEntity('team', name);
}

/**
 * Every team an ambiguous name could mean, sorted. One entry for an ordinary
 * name; two or more only for a variant the table records as ambiguous.
 *
 * @param {string|null|undefined} name
 * @returns {string[]}
 */
function resolveTeamCandidates(name) {
    const k = _strip(name);
    if (!k) return [];
    return AMBIGUOUS_TEAM[k] ? [...AMBIGUOUS_TEAM[k]] : [resolveTeamKey(name)];
}

/**
 * Resolve a name USING THE CONTEXT THE CALLER ALREADY HOLDS.
 *
 * THE INSIGHT THIS EXISTS FOR. Every odds join resolves the VENDOR's names into
 * a pair map before it ever looks at a D1 row — and the vendor sends
 * unambiguous full names (`Detroit Tigers`, `Hull City`), one sport per
 * response. So at the moment an ambiguous D1 name needs a meaning, the caller is
 * already holding the set of teams this sport actually fielded. The ambiguity
 * is resolvable from data in hand.
 *
 * That is why this takes a key SET and not a `sport` string. A sport parameter
 * would have to be threaded through call sites that do not have one, and would
 * trust the archive's `sport` column, which is known dirty (rows carrying
 * `FIFA World Cup 2026_` ids under sport `MLS`). The vendor payload is neither
 * absent nor dirty: it is the thing being joined against.
 *
 * It cannot invent a cross-sport match. The only keys it can return are keys
 * this response actually contains, so `Tigers` in a baseball payload cannot
 * become an English football club however the alias table is edited later. That
 * is a structural guarantee, not a careful choice.
 *
 * EXACTLY ONE candidate must be present. Zero means this sport did not field the
 * team and the row should miss; more than one means the payload genuinely
 * contains both and picking either would be a guess. Both return the bare fold —
 * a miss, never a guess (Rule 76: this is context-or-nothing, not a chain).
 *
 * @param {string|null|undefined} name
 * @param {Set<string>} availableKeys resolved keys the payload in hand contains
 * @returns {string}
 */
function resolveTeamKeyIn(name, availableKeys) {
    const k = _strip(name);
    if (!k) return '';
    if (!availableKeys || typeof availableKeys.has !== 'function') {
        return resolveTeamKey(name);
    }
    const options = AMBIGUOUS_TEAM[k];
    if (options) {
        const present = options.filter(o => availableKeys.has(o));
        return present.length === 1 ? present[0] : resolveTeamKey(name);
    }

    // NEVER RETURN A KEY THIS PAYLOAD DOES NOT CONTAIN.
    //
    // This is the sport-blind defect, fixed where the sport is actually known.
    // 94 of 281 aliases are a short form that means one club only inside its own
    // sport — `Colorado` is the Rapids in MLS and a university in CFB, `Liberty`
    // is the WNBA side and a college. The alias table cannot tell which, because
    // nothing in `Colorado` says.
    //
    // The payload can. A vendor response is one sport, and it is resolved before
    // any D1 row is read. So if the alias names a team this response does not
    // contain, returning it would assert into a join a club from a sport that is
    // not being joined — which is exactly what would let a pair matcher attach
    // MLS odds to a college game, the failure the parent CC-CMD warns about.
    //
    // Falling back to the name's own text cannot lose a match: if the alias is
    // absent from the payload, the pair lookup was going to miss either way.
    // What it removes is the false assertion on the way to that miss.
    //
    // DELIBERATELY NOT a change to resolveTeamKey itself. Three call sites —
    // ambient-do.js:822, wp-resolver.js:62, index.js:1219 — use the plain
    // resolver to bridge a vendor name to a FIELD name with no payload in hand,
    // and rely on exactly these aliases to do it. Making the standalone resolver
    // honest without giving those sites context would break three working joins
    // to fix a key nobody stores. scripts/check-vendor-bridge-callers.mjs holds
    // that set closed so a fourth cannot appear unnoticed.
    const alias = resolveTeamKey(name);
    if (availableKeys.has(alias)) return alias;
    return foldTeamName(name);
}

// ── Is a resolved key derived from the name's own text? ────────────────────
//
// ONE definition, used by /identity/mismatches and /identity/substitution-census.
// It was written twice for a day — the second copy is the thing this repo
// extracted src/odds-sport-keys.js to stop (Rule 62).
//
// foldTeamName is NOT a resolver and must never be used as one. It is the
// comparison baseline: the name reduced to letters and digits with accents
// removed, so `San José St` folds to `sanjosest` and matches its own key.
// Accent folding is the discriminator — without it every accented name reads as
// a substitution and the five real CFB->MLS rows drown in eighty false ones.
//
// WHICH HALF CARRIES IT: `normalize('NFKD')`. Measured while writing the
// mutation for it — decomposition splits é into `e` + U+0301 and the final
// `[^a-z0-9]` class then drops the mark on its own, so deleting the explicit
// combining-mark replace changes no output at all (`sanjosest` either way).
// Delete NFKD instead and the base letter goes with the accent: `sanjosst`.
// The replace stays because it states the intent and because it is what still
// holds if that final class is ever widened, but it is not the load-bearing
// half and scripts/mutate-team-key-substitution.mjs mutates NFKD, not it.
function foldTeamName(name) {
    return String(name || '').normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Returns the resolved key when it does NOT derive from the name's own text,
// else null. `Colorado` -> `coloradorapids` is a substitution; `San José St`
// -> `sanjosest` is not.
//
// null covers two cases and the caller must not conflate them with a clean row
// (Rule 99): an unnamed row has no key AND no substitution, which is why every
// caller counts unnamed rows on their own line rather than folding them into
// the clean count.
function substitutedKey(name) {
    const folded = foldTeamName(name);
    if (!folded) return null;
    const key = resolveTeamKey(name);
    if (!key || key === folded) return null;
    return key;
}

// Whether a substituted key is CORROBORATED: it names a team that the row's OWN
// sport's vendor feed carries today, and no other probed sport's feed carries it.
//
//   'resolved'     corroborated. `Ipswich` -> `ipswichtown` on an EPL slate
//                  whose vendor events include `ipswichtown`.
//   'substituted'  not corroborated: the key is not a team in this sport's feed
//                  (CFB `Liberty` -> `newyorkliberty`), or it is in another
//                  probed sport's feed as well, so the evidence does not say
//                  whose team it is.
//   'unchecked'    there is no feed to compare with. Never read as 'resolved':
//                  absent evidence is not evidence (Rule 99).
//
// WHY AN ALIAS HIT IS NOT CORROBORATION. docs/CC-CMD-2026-09-11-epl-identity-resolve.md
// (Defect 2) proposed "a key reached through a CANONICAL entry is RESOLVED, any
// other way SUBSTITUTED". Measured 2026-11-22 against this resolver: all six
// CFB schools the sport-blind map sends to a pro club (Colorado, Liberty,
// Minnesota, Houston, Cincinnati, Charlotte) are reached through CANONICAL, and
// so are the benign ones (Ipswich, Columbus). That rule calls every one of them
// RESOLVED, so it would clear the wrong rows this diagnostic exists to find.
// What tells the two apart is the sport the key belongs to, and the feed for
// the row's own sport is the evidence at hand.
//
// It is corroboration, not proof: a key can be a real team of the right sport
// and still the wrong one for the row (two schools called Miami). It says the
// key is not from another sport, which is the failure the count was built for.
function classifySubstitution(key, ownKeys, alsoIn = []) {
    if (!ownKeys || typeof ownKeys.has !== 'function') return 'unchecked';
    return ownKeys.has(key) && alsoIn.length === 0 ? 'resolved' : 'substituted';
}

// ── Soccer player identity — separate algorithm from both _strip() and
// _stripPlayer() (MLB) ──────────────────────────────────────────────
// MLB's _stripPlayer strips Jr/Sr/II/III/IV suffixes and takes only the
// last name token -- both wrong for soccer: no generational-suffix
// convention, and real particle surnames exist ("Da Costa", verified
// live 2026-07-02 via a real WC26 player) that a last-token-only
// extraction would truncate.
//
// Two real input shapes must both be handled, verified against all 9
// real candidates found this session in BOTH forms before shipping:
//   1. BSD's abbreviated format: "B. A. Yılmaz" (leading period-
//      terminated initials, surname is everything after).
//   2. ESPN's fullName format: "Baris Alper Yilmaz" (no periods,
//      spelled-out given names) -- falls back to last-token extraction
//      since no real multi-word-surname case has been observed yet in
//      this format specifically. If one surfaces (e.g. "N'Golo Da
//      Costa" as a full name), this needs the same particle-detection
//      MLB's lastNameOf() uses for suffixes, adapted for soccer
//      particles (van, de, da, dos, von) -- not built here because no
//      real case has required it yet.
//
// Deliberately does NOT strip diacritics -- preserves whatever the
// input has, same principle as MLB's _stripPlayer. BSD-sourced strings
// (canonical side) keep their real accents; ESPN-sourced strings
// (variant side) naturally produce whatever ESPN's own transliteration
// gives (verified inconsistent: keeps some accents like Ç, drops
// Turkish-specific ı).
function _stripPlayerSoccer(name) {
    const tokens = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return '';
    let i = 0;
    while (i < tokens.length - 1 && /^[A-Za-z]\.$/.test(tokens[i])) i++;
    if (i > 0) return tokens.slice(i).join(' ').toLowerCase();
    return tokens[tokens.length - 1].toLowerCase();
}

// Populated from scripts/soccer-player-crosscheck.js (field-relay-nba),
// real production runs 2026-07-02 (commits 129f848 through 6e472f78c).
// Every entry here was verified TWICE before being added:
//   1. By the detector itself (exact-match-preference + within-match
//      collision check across the 32 players in one BSD event).
//   2. By a broader collision check against full competition athlete
//      pools (1246-3331 real athletes each, multiple competition
//      contexts) -- confirms each surname maps to exactly one real
//      distinct person, not just "no collision in one game's sample."
//      This is the same rigor CANONICAL_PLAYER (MLB) got before its
//      11 entries were added -- narrower single-match verification
//      alone was explicitly judged insufficient first.
// Canonical value is BSD's own extracted surname (source of truth for
// the live data pipeline, same directionality as CANONICAL_PLAYER).
// _SOCCER_BUILD: builds both name→canonical map and canonical-key→bsdPlayerId map
// in one pass. SOCCER_PLAYER_ID_BY_KEY uses the CANONICAL key (output of
// _stripPlayerSoccer(canonical)) so that resolveEntity('soccer_player', espnName)
// → canonical key → ID lookup works without a second strip call at the call site.
// bsdPlayerId values sourced from scripts/soccer-player-crosscheck.js real output
// (field-relay-nba, confirmed 2026-07-02). Macià (5143) and Purić (5154) flagged
// in CC-CMD-2026-07-02-goalscorer-xg as unconfirmed — verify against live
// crosscheck output before relying on those two IDs in production.
const _SOCCER_BUILD = (() => {
    const pairs = [
        ['Baris Alper Yilmaz', 'Yılmaz',    3734],
        ['Ugurcan Çakir',      'Çakır',      3724],
        ['Kenan Yildiz',       'Yıldız',     2184],
        ['Oguz Aydin',         'Aydın',      3412],
        ['Eren Elmali',        'Elmalı',     4217],
        ['Abdülkerim Bardakçi','Bardakcı',   3727],
        ['Christian Pulisic',  'Pulišić',    3820],
        ['Carlos Macià',       'Macia',      5143],
        ['Aleksa Puric',       'Purić',      5154],
    ];
    const canonical = {};
    const idByKey   = {};
    for (const [variant, canonicalName, playerId] of pairs) {
        const variantKey   = _stripPlayerSoccer(variant);
        const canonicalKey = _stripPlayerSoccer(canonicalName);
        canonical[variantKey] = canonicalKey;
        if (playerId != null) idByKey[canonicalKey] = playerId;
    }
    return { canonical, idByKey };
})();

const CANONICAL_PLAYER_SOCCER  = _SOCCER_BUILD.canonical;
// Maps resolveEntity('soccer_player', espnName) → BSD numeric player_id.
// Key is the canonical strip form (same string resolveEntity returns).
const SOCCER_PLAYER_ID_BY_KEY  = _SOCCER_BUILD.idByKey;

_STRIP_BY_TYPE.soccer_player    = _stripPlayerSoccer;
_CANONICAL_BY_TYPE.soccer_player = CANONICAL_PLAYER_SOCCER;

// ── AFL team identity ──────────────────────────────────────────────────────────
// Nickname-stripping + 6-char truncation bridges ESPN displayNames
// (e.g. "Melbourne Demons") to D1 shorter forms ("Melbourne"). Migrated from
// normAFL() in drama-backfill.mjs (2026-07-05, CC-CMD consolidate-afl-v2).
// GWS Giants / Greater Western Sydney resolved via CANONICAL_AFL map below.
function _stripAFL(name) {
    return String(name || '').toLowerCase().trim()
        .replace(/\b(lions|swans|eagles|hawks|magpies|bombers|cats|blues|tigers|bulldogs|kangaroos|power|crows|demons|dockers|suns|giants|saints|roos)\b/g, '')
        .replace(/[^a-z]/g, '').slice(0, 6);
}

const CANONICAL_AFL = (() => {
    const pairs = [
        // ESPN stores "GWS Giants"; D1 stores "Greater Western Sydney".
        // Confirmed real mismatch, found 2026-07-05 during AFL drama backfill.
        ['GWS Giants', 'Greater Western Sydney'],
    ];
    const out = {};
    for (const [variant, canonical] of pairs) out[_stripAFL(variant)] = _stripAFL(canonical);
    return out;
})();

_STRIP_BY_TYPE.afl_team    = _stripAFL;
_CANONICAL_BY_TYPE.afl_team = CANONICAL_AFL;

function resolveAFLTeamKey(name) {
    return resolveEntity('afl_team', name);
}

// One AFL club, by exact comparison of its identity key. teamNameMatch's 5-character prefix rule matches 'Port Adelaide' to 'Adelaide'
// ('adela' is inside 'portadelaide'), 'Melbourne' to 'North Melbourne' ('melbo' is inside 'northmelbourne') and 'Western Bulldogs'
// to 'Greater Western Sydney' ('weste'), so a pick or a tip could resolve through another club's game and come back as that club's
// probability under source 'squiggle' (reproduced in review, 2026-11-24). resolveAFLTeamKey maps ESPN's displayNames ('GWS GIANTS',
// 'Gold Coast SUNS', 'Fremantle'), Squiggle's names ('Greater Western Sydney', 'Gold Coast', 'Sydney') and the client's nickname labels
// ('Fremantle Dockers', 'GWS Giants') to the same 18 distinct keys (measured 2026-11-24: 18 of 18 in each set; the check pins it). The
// key is itself the club name without its nickname, cut to six letters, so a name that is not an AFL club but shares those six letters
// with one would still match it: that is safe only because normalizeSportCode sends AFL labels alone to the AFL branches. A name that
// strips to nothing (a bare nickname such as 'Swans') has no key and matches nothing.
function sameAFLClub(a, b) {
    const ka = resolveAFLTeamKey(a);
    return !!ka && ka === resolveAFLTeamKey(b);
}

// ── MLS club identity — team name -> stats-api.mlssoccer.com MLS-CLU-xxxxxx ──
// CC-CMD-2026-07-14-mls-identity-resolver. /soccer/season-form (index.js)
// needs a real MLS-CLU-xxxxxx club ID, not a team name -- nothing resolved
// that before this. Populated from a real live fetch 2026-07-14 against
// /statistics/clubs/competitions/MLS-COM-000001/seasons/MLS-SEA-0001KA (the
// exact same real endpoint /soccer/season-form itself queries) -- all 30
// real 2026 MLS clubs, read from team_statistics[].team_id/team_name.
// MLS-CLU-000008 (Inter Miami CF) matches the previously known-correct
// anchor (confirmed live 2026-06-30, re-confirmed live 2026-07-14 with
// identical xG/xG_efficiency/clean_sheets/possession_ratio). 3 of 30 IDs
// (Inter Miami CF, FC Cincinnati, Vancouver Whitecaps FC) independently
// re-verified live against real /soccer/season-form responses (_hasForm:
// true, correct team_name echoed back) before this table was trusted.
// Keyed by resolveTeamKey(team_name) so ESPN's shortDisplayName/
// displayName variants resolve to the same key on lookup -- checked all 30
// real stats-api names against CANONICAL_TEAM above: every one already
// matches an existing entry or alias (New York City Football Club, Red
// Bull New York, Los Angeles Football Club) with zero new aliases needed.
const MLS_CLUB_ID_BY_NAME = (() => {
    const pairs = [
        ['Inter Miami CF',              'MLS-CLU-000008'],
        ['FC Cincinnati',               'MLS-CLU-000007'],
        ['Vancouver Whitecaps FC',      'MLS-CLU-00000C'],
        ['San Jose Earthquakes',        'MLS-CLU-00000Q'],
        ['Nashville SC',                'MLS-CLU-000009'],
        ['San Diego FC',                'MLS-CLU-000065'],
        ['FC Dallas',                   'MLS-CLU-000005'],
        ['Chicago Fire FC',             'MLS-CLU-00000F'],
        ['New York City Football Club', 'MLS-CLU-000004'],
        ['Charlotte FC',                'MLS-CLU-00000I'],
        ['Colorado Rapids',             'MLS-CLU-00000J'],
        ['Real Salt Lake',              'MLS-CLU-00000R'],
        ['Orlando City',                'MLS-CLU-00000O'],
        ['Red Bull New York',           'MLS-CLU-00000B'],
        ['Los Angeles Football Club',   'MLS-CLU-000001'],
        ['New England Revolution',      'MLS-CLU-00000N'],
        ['CF Montréal',                 'MLS-CLU-000006'],
        ['LA Galaxy',                   'MLS-CLU-00000G'],
        ['Portland Timbers',            'MLS-CLU-00000P'],
        ['D.C. United',                 'MLS-CLU-00000D'],
        ['Toronto FC',                  'MLS-CLU-00000M'],
        ['Columbus Crew',               'MLS-CLU-00000E'],
        ['Houston Dynamo FC',           'MLS-CLU-00000H'],
        ['Austin FC',                   'MLS-CLU-000003'],
        ['Minnesota United FC',         'MLS-CLU-00000L'],
        ['Philadelphia Union',          'MLS-CLU-000002'],
        ['Seattle Sounders FC',         'MLS-CLU-00000S'],
        ['St. Louis CITY SC',           'MLS-CLU-00001L'],
        ['Atlanta United',              'MLS-CLU-00000A'],
        ['Sporting Kansas City',        'MLS-CLU-00000K'],
    ];
    const out = {};
    for (const [name, id] of pairs) out[resolveTeamKey(name)] = id;
    return out;
})();

/**
 * Resolve a team name (ESPN shortDisplayName/displayName, or any known
 * alias) to its real stats-api.mlssoccer.com MLS-CLU-xxxxxx club ID.
 * @param {string|null|undefined} name
 * @returns {string|null} MLS-CLU-xxxxxx, or null if not a recognized MLS club
 */
function resolveMLSClubId(name) {
    const key = resolveTeamKey(name);
    return MLS_CLUB_ID_BY_NAME[key] || null;
}

export { resolveTeamKey, resolveTeamName, resolveAFLTeamKey, sameAFLClub, resolveEntity, SOCCER_PLAYER_ID_BY_KEY, resolveMLSClubId, foldTeamName, substitutedKey, classifySubstitution, resolveTeamCandidates, resolveTeamKeyIn, AMBIGUOUS_TEAM };
