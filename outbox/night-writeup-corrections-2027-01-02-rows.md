# Night write-up corrections, 2027-01-02: every row, before and after

The readable list for `outbox/night-writeup-corrections-2027-01-02.json` (the plan the corrections tool reads; it holds each row's whole old and new text). Session note: `outbox/cc-session-2027-01-02-night-writeup-draws.md`.

**Not applied.** Nothing here has been written to the database; it waits for the owner's yes.

319 rows on 213 matches, in row-id order. Every match ended level with no decider (ESPN: full time, no winner, no shootout). Each entry gives the match, the row id, the word counts, and each cut in the order it was made:

- **cut**: a clause removed from a sentence that stays (268 cuts in 244 rows), or a word group (9 in 8);
- **cut from the end of a sentence**: a false tail removed, the plain statement of the draw kept (35 rows);
- **sentence cut**: a later sentence with nothing true left in it (57 in 47 rows);
- **first sentence replaced**: the app's own result line with ESPN's club names, where the first sentence held nothing true (46 rows; the only words added anywhere);
- **cut (by hand, after reading)**: an exact piece of text the patterns missed (31 in 24 rows).

A cut shown for a sentence that a later line replaces or trims is an intermediate state; the plan file holds the final text.

## The rows

### 2026-07-17 · CF Montréal 0-0 Toronto FC (MLS)

`night_owl_2026-07-17_espn:761659` · 99 words before, 88 after

- cut: ", ultimately prevailing in the shootout to claim the 0-goal margin victory"

### 2026-08-01 · New York City FC 1-1 Toronto FC (MLS)

`night_owl_2026-08-01_espn:761695` · 91 words before, 81 after

- cut: ", ultimately prevailing by a 0-goals margin in the final result"

### 2026-08-02 · CF Montréal 2-2 New England Revolution (MLS)

`night_owl_2026-08-02_espn:761697` · 94 words before, 76 after

- first sentence replaced: "CF Montréal secured a 2-goal margin victory against New England, ending the match with a 2-2 final score that reflects a 0-goals margin in the official record." → "CF Montréal and New England Revolution finished level, 2–2."

### 2026-08-02 · Vancouver Whitecaps 1-1 LAFC (MLS)

`night_owl_2026-08-02_espn:761698` · 89 words before, 76 after

- cut: ", resulting in a 0-goals margin that favored the Whitecaps in this specific contest"

### 2026-08-02 · D.C. United 2-2 Nashville SC (MLS)

`night_owl_2026-08-02_espn:761699` · 92 words before, 83 after

- cut: ", resulting in a 0-goals margin that favored the hosts"

### 2026-08-16 · CF Montréal 1-1 D.C. United (MLS)

`night_owl_2026-08-16_espn:761711` · 89 words before, 75 after

- cut: ", resulting in a 0-goals margin that favored the home side in the final standings"

### 2026-09-06 · Charlotte FC 0-0 Houston Dynamo FC (MLS)

`night_owl_2026-09-06_espn:761774` · 89 words before, 70 after

- cut: ", ultimately prevailing in the shootout to claim a 0-goals margin"
- cut from the end of a sentence: "that forced the game into a decisive penalty shootout" (kept: "Both clubs registered 0 goals in this match, reflecting a tactical stalemate.")

### 2026-09-12 · Strasbourg 1-1 AS Monaco (French Ligue 1)

`night_owl_2026-09-12_espn:401876458` · 92 words before, 79 after

- cut: ", resulting in a 0-points margin that favored Strasbourg in the final match outcome"

### 2026-09-12 · Blackpool 2-2 Bromley (English League One)

`night_owl_2026-09-12_espn:401880853` · 89 words before, 67 after

- cut: "nd subsequent victory a"
- sentence cut: "This result keeps Blackpool ahead in the series record, which currently stands at 1-0 in favor of the victors."

### 2026-09-12 · Milton Keynes Dons 1-1 Peterborough United (English League One)

`night_owl_2026-09-12_espn:401880861` · 90 words before, 75 after

- cut: ", resulting in a 0-points margin that favored the home side in the aggregate series record"

### 2026-09-12 · Walsall 0-0 Rochdale (English League Two)

`night_owl_2026-09-12_espn:401881374` · 91 words before, 77 after

- cut: ", resulting in a 0-points margin that favored the home side through their defensive structure"

### 2026-09-12 · Rotherham United 3-3 Salford City (English League Two)

`night_owl_2026-09-12_espn:401881376` · 93 words before, 80 after

- cut: ", resulting in a 0-points margin that favored Rotherham United in the final tally"

### 2026-09-12 · Newport County 1-1 Fleetwood Town (English League Two)

`night_owl_2026-09-12_espn:401881379` · 90 words before, 80 after

- cut: ", ultimately prevailing with a 0-points margin to settle the fixture"

### 2026-09-12 · Colchester United 1-1 Crewe Alexandra (English League Two)

`night_owl_2026-09-12_espn:401881383` · 90 words before, 80 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-09-13 · Strasbourg 1-1 AS Monaco (French Ligue 1)

`night_owl_2026-09-13_espn:401876458` · 91 words before, 82 after

- cut: ", resulting in a 0-point margin that favored the hosts"

### 2026-09-13 · Lorient 2-2 Toulouse (French Ligue 1)

`night_owl_2026-09-13_espn:401876461` · 88 words before, 76 after

- cut: ", resulting in a 0-points margin that favored Lorient in the final standings"

### 2026-09-13 · AFC Bournemouth 2-2 Brentford (English Premier League)

`night_owl_2026-09-13_espn:401879285` · 92 words before, 77 after

- cut: ", resulting in a 0-points margin that favored the home side in this specific league encounter"

### 2026-09-13 · West Bromwich Albion 1-1 Queens Park Rangers (English League Championship)

`night_owl_2026-09-13_espn:401880258` · 93 words before, 81 after

- cut (by hand, after reading): "that functioned as a win in the context of their promotion push"

### 2026-09-13 · Blackpool 2-2 Bromley (English League One)

`night_owl_2026-09-13_espn:401880853` · 90 words before, 81 after

- cut: "before winning the match, resulting in a 0-points margin"

### 2026-09-13 · Milton Keynes Dons 1-1 Peterborough United (English League One)

`night_owl_2026-09-13_espn:401880861` · 93 words before, 83 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-09-13 · Newport County 1-1 Fleetwood Town (English League Two)

`night_owl_2026-09-13_espn:401881379` · 73 words before, 34 after

- sentence cut: "Newport County emerged as the winner despite the deadlock, maintaining a margin of 0-points throughout the contest."
- sentence cut: "Ultimately, Newport County managed the game state effectively to claim the victory, ensuring the final score reflected their strategic discipline under pressure."

### 2026-09-13 · Colchester United 1-1 Crewe Alexandra (English League Two)

`night_owl_2026-09-13_espn:401881383` · 67 words before, 46 after

- cut: ", ultimately prevailing in the contest"
- cut: "in regulation scoring"
- sentence cut: "Despite the deadlock, Colchester United emerged as the official winner of the match."

### 2026-09-13 · Celta Vigo 1-1 Málaga (Spanish LALIGA)

`night_owl_2026-09-13_espn:401882885` · 88 words before, 75 after

- cut: ", resulting in a 0-points margin that favored Celta Vigo in the series record"

### 2026-09-13 · Inter Miami CF 2-2 Nashville SC (MLS)

`night_owl_2026-09-13_espn:761800` · 91 words before, 47 after

- first sentence replaced: "Inter Miami CF advanced with a 2-2 draw that functioned as a 0-goal margin win in the context of the aggregate series." → "Inter Miami CF and Nashville SC finished level, 2–2."
- sentence cut: "This 2-2 result places Inter Miami CF into the next round of the competition."
- cut (by hand, after reading): "Nashville SC exits the tournament having failed to secure the necessary goal differential across the two legs."

### 2026-09-13 · FC Cincinnati 3-3 Charlotte FC (MLS)

`night_owl_2026-09-13_espn:761802` · 90 words before, 81 after

- cut: ", ultimately prevailing in the match with a 0-goal margin"

### 2026-09-18 · AFC Wimbledon 0-0 Milton Keynes Dons (English League One)

`night_owl_2026-09-18_espn:401880850` · 93 words before, 78 after

- cut: ", resulting in a 0-points margin that favored the home side through a defensive clean sheet"

### 2026-09-19 · AS Roma 2-2 Internazionale (Italian Serie A)

`night_owl_2026-09-19_espn:401874753` · 87 words before, 77 after

- cut: ", ultimately prevailing with a 0-points margin in the match result"

### 2026-09-19 · Portsmouth 2-2 Blackburn Rovers (English League Championship)

`night_owl_2026-09-19_espn:401880249` · 88 words before, 78 after

- cut: ", ultimately prevailing with a 0-points margin in the final result"

### 2026-09-19 · Millwall 2-2 West Ham United (English League Championship)

`night_owl_2026-09-19_espn:401880251` · 90 words before, 80 after

- cut: "before prevailing in the subsequent shootout to claim the result"

### 2026-09-19 · Burnley 1-1 Derby County (English League Championship)

`night_owl_2026-09-19_espn:401880254` · 87 words before, 75 after

- cut: ", resulting in a 0-points margin that favored Burnley in the aggregate standings"

### 2026-09-19 · Oxford United 1-1 Cambridge United (English League One)

`night_owl_2026-09-19_espn:401880843` · 85 words before, 72 after

- cut: ", resulting in a 0-points margin that favored Oxford United in the final standings"

### 2026-09-19 · Burton Albion 2-2 Mansfield Town (English League One)

`night_owl_2026-09-19_espn:401880846` · 92 words before, 72 after

- cut: ", a result that effectively functions as a win given the 0-point margin required to advance in this specific tournament structure"

### 2026-09-19 · Barnsley 1-1 Leicester City (English League One)

`night_owl_2026-09-19_espn:401880849` · 90 words before, 71 after

- cut from the end of a sentence: ", securing a 0-points margin victory after the match concluded" (kept: "Barnsley finished with a 1-1 scoreline against Leicester City.")
- cut: ", yet Barnsley converted their 1 goal to claim the win"

### 2026-09-20 · Leeds United 0-0 Crystal Palace (English Premier League)

`night_owl_2026-09-20_espn:401879273` · 90 words before, 88 after

- cut: "of victory"

### 2026-09-20 · Queens Park Rangers 2-2 Preston North End (English League Championship)

`night_owl_2026-09-20_espn:401880248` · 90 words before, 75 after

- cut: ", resulting in a 0-points margin that officially favors Queens Park Rangers in the final standing"

### 2026-09-20 · Millwall 2-2 West Ham United (English League Championship)

`night_owl_2026-09-20_espn:401880251` · 89 words before, 77 after

- cut: ", resulting in a 0-points margin that favored the hosts in this fixture"

### 2026-09-20 · Burnley 1-1 Derby County (English League Championship)

`night_owl_2026-09-20_espn:401880254` · 89 words before, 75 after

- cut: ", resulting in a 0-points margin that favored the home side in this specific encounter"

### 2026-09-20 · Birmingham City 2-2 Middlesbrough (English League Championship)

`night_owl_2026-09-20_espn:401880256` · 89 words before, 76 after

- cut: ", resulting in a 0-points margin that favored the hosts in the final standings"

### 2026-09-20 · Oxford United 1-1 Cambridge United (English League One)

`night_owl_2026-09-20_espn:401880843` · 89 words before, 76 after

- cut: ", resulting in a 0-points margin that favored Oxford United in the final standings"

### 2026-09-20 · Burton Albion 2-2 Mansfield Town (English League One)

`night_owl_2026-09-20_espn:401880846` · 88 words before, 78 after

- cut: ", ultimately prevailing with a 0-points margin in the final result"

### 2026-09-20 · Barnsley 1-1 Leicester City (English League One)

`night_owl_2026-09-20_espn:401880849` · 96 words before, 55 after

- first sentence replaced: "Barnsley secured a 0-point margin victory over Leicester City in a 1-1 draw that ultimately favored the hosts through the tournament format." → "Barnsley and Leicester City finished level, 1–1."
- sentence cut: "Barnsley now advances with a 1-0 series record in this specific knockout bracket, leaving Leicester City to reflect on a 1-1 draw that ended their campaign."

### 2026-09-20 · Accrington Stanley 0-0 Newport County (English League Two)

`night_owl_2026-09-20_espn:401881372` · 90 words before, 75 after

- cut: ", resulting in a 0-points margin that favored the home side through a disciplined clean sheet"

### 2026-09-20 · Osasuna 1-1 Rayo Vallecano (Spanish LALIGA)

`night_owl_2026-09-20_espn:401882860` · 93 words before, 80 after

- cut: ", resulting in a 0-points margin that favors the home side in the standings"

### 2026-09-20 · Deportivo 1-1 Real Betis (Spanish LALIGA)

`night_owl_2026-09-20_espn:401882863` · 91 words before, 79 after

- cut: ", resulting in a 0-points margin that favored Deportivo in the aggregate series"

### 2026-09-21 · Leeds United 0-0 Crystal Palace (English Premier League)

`night_owl_2026-09-21_espn:401879273` · 87 words before, 85 after

- cut: "of victory"

### 2026-09-21 · Deportivo 1-1 Real Betis (Spanish LALIGA)

`night_owl_2026-09-21_espn:401882863` · 92 words before, 80 after

- cut: ", resulting in a 0-points margin that favored Deportivo in this specific competition"

### 2026-09-26 · Wycombe Wanderers 2-2 Reading (English League One)

`night_owl_2026-09-26_espn:401880827` · 89 words before, 79 after

- cut: ", ultimately prevailing with a 0-points margin in the final tally"

### 2026-09-26 · Cambridge United 1-1 AFC Wimbledon (English League One)

`night_owl_2026-09-26_espn:401880837` · 89 words before, 76 after

- cut: ", resulting in a 0-points margin that favored Cambridge United in the final standings"

### 2026-09-27 · Wycombe Wanderers 2-2 Reading (English League One)

`night_owl_2026-09-27_espn:401880827` · 131 words before, 60 after

- cut: ", with Wycombe advancing on a 0-point margin via extra time"
- sentence cut: "Extra time proved the difference—the added 30 minutes allowed Wycombe's pressing intensity to wear Reading's shape down, though the 2–2 scoreline itself reveals how evenly matched defensive discipline and off-the-ball positioning remained across 120 minutes."
- cut (by hand, after reading): "The tie preserved Wycombe's advancement status despite Reading leveling twice, indicating neither team sufficiently controlled shot volume or set-piece execution to force a decisive second goal."

### 2026-09-27 · Cambridge United 1-1 AFC Wimbledon (English League One)

`night_owl_2026-09-27_espn:401880837` · 151 words before, 102 after

- cut: "in a 0-point margin decided by away-goals or penalties—the exact decider unspecified in available data"
- cut: ", forcing the fixture into extra time where the tournament's advancement rule"
- sentence cut: "Cambridge advances from this 1-1 tie; Wimbledon departs despite level play across 90 minutes."
- cut (by hand, after reading): "—not superior possession or pressing—determined the 1-1 outcome favoring Cambridge"

### 2026-10-04 · Reading 1-1 Bradford City (English League One)

`night_owl_2026-10-04_espn:401880817` · 84 words before, 74 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-10-10 · AS Monaco 2-2 Toulouse (French Ligue 1)

`night_owl_2026-10-10_espn:401876444` · 86 words before, 72 after

- cut: ", resulting in a 0-points margin that favored the home side in the final standings"

### 2026-10-10 · Derby County 1-1 Wrexham (English League Championship)

`night_owl_2026-10-10_espn:401880241` · 94 words before, 84 after

- cut: ", ultimately claiming victory by a 0-point margin in this fixture"

### 2026-10-10 · Charlton Athletic 1-1 Bristol City (English League Championship)

`night_owl_2026-10-10_espn:401880242` · 90 words before, 77 after

- cut: ", resulting in a 0-points margin that favored Charlton Athletic in the final outcome"

### 2026-10-10 · Oldham Athletic 0-0 Accrington Stanley (English League Two)

`night_owl_2026-10-10_espn:401881331` · 91 words before, 81 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-10-10 · Málaga 1-1 Espanyol (Spanish LALIGA)

`night_owl_2026-10-10_espn:401882851` · 89 words before, 75 after

- cut: ", resulting in a 0-points margin that favored the home side in this specific fixture"

### 2026-10-11 · AS Monaco 2-2 Toulouse (French Ligue 1)

`night_owl_2026-10-11_espn:401876444` · 89 words before, 69 after

- cut: ", resulting in a 0-points margin that effectively functions as a win for the home side in this specific league context"

### 2026-10-11 · Hull City 2-2 Everton (English Premier League)

`night_owl_2026-10-11_espn:401878774` · 92 words before, 78 after

- cut: ", resulting in a 0-points margin that favored the home side in this specific fixture"

### 2026-10-11 · Derby County 1-1 Wrexham (English League Championship)

`night_owl_2026-10-11_espn:401880241` · 94 words before, 81 after

- cut: ", resulting in a 0-point margin that officially favored Derby County in the standings"

### 2026-10-11 · Huddersfield Town 2-2 Sheffield Wednesday (English League One)

`night_owl_2026-10-11_espn:401880811` · 97 words before, 82 after

- first sentence replaced: "Huddersfield Town secured a 0-point margin victory in a 2-2 draw that ultimately favored the hosts through the lens of their series record." → "Huddersfield Town and Sheffield Wednesday finished level, 2–2."

### 2026-10-11 · Oldham Athletic 0-0 Accrington Stanley (English League Two)

`night_owl_2026-10-11_espn:401881331` · 90 words before, 77 after

- cut: ", resulting in a 0-points margin that favored Oldham Athletic in the final standings"

### 2026-10-11 · Elche 0-0 Celta Vigo (Spanish LALIGA)

`night_owl_2026-10-11_espn:401882854` · 90 words before, 80 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-10-11 · FC Augsburg 2-2 Bayern Munich (German Bundesliga)

`night_owl_2026-10-11_espn:401884777` · 89 words before, 71 after

- cut: ", resulting in a 0-points margin that effectively functions as a win for the hosts in this Bundesliga fixture"

### 2026-10-12 · Como 0-0 AS Roma (Italian Serie A)

`night_owl_2026-10-12_espn:401874940` · 90 words before, 83 after

- first sentence replaced: "Como secured a 0-points margin victory against AS Roma in a 0-0 draw tonight." → "Como and AS Roma finished level, 0–0."

### 2026-10-12 · Hull City 2-2 Everton (English Premier League)

`night_owl_2026-10-12_espn:401878774` · 88 words before, 74 after

- cut: ", resulting in a 0-points margin that favored the home side in this specific encounter"

### 2026-10-12 · Racing Santander 2-2 Valencia (Spanish LALIGA)

`night_owl_2026-10-12_espn:401882850` · 91 words before, 81 after

- cut: ", ultimately prevailing with a 0-points margin in the final result"

### 2026-10-12 · Elche 0-0 Celta Vigo (Spanish LALIGA)

`night_owl_2026-10-12_espn:401882854` · 92 words before, 79 after

- cut: ", resulting in a 0-points margin that favored the hosts in this specific fixture"

### 2026-10-15 · Sparta Prague 1-1 Lillestrom (UEFA Europa League)

`night_owl_2026-10-15_espn:401915567` · 96 words before, 46 after

- cut: ", securing the series win by a 0-points margin"
- first sentence replaced: "Sparta Prague advanced with a 1-1 draw against Lillestrom." → "Sparta Prague and Lillestrom finished level, 1–1."
- sentence cut: "This 1-1 result ensures Sparta Prague moves forward in the competition while Lillestrom exits."
- sentence cut: "The tactical setup remained a 0-points difference in the aggregate score, proving that defensive structure is the most reliable way to navigate a tight knockout fixture."

### 2026-10-15 · Union St.-Gilloise 1-1 Real Sociedad (UEFA Europa League)

`night_owl_2026-10-15_espn:401915574` · 90 words before, 59 after

- cut: ", resulting in a 0-points margin that favored Union St.-Gilloise in the aggregate series"
- sentence cut: "This 1-1 result concludes the series with a 0-points margin, ensuring Union St.-Gilloise advances past the 1 opponent."

### 2026-10-16 · Mansfield Town 1-1 Oxford United (English League One)

`night_owl_2026-10-16_espn:401880798` · 91 words before, 81 after

- cut: ", ultimately prevailing with a 0-points margin in the final result"

### 2026-10-16 · NEC Nijmegen 1-1 Levski Sofia (UEFA Europa League)

`night_owl_2026-10-16_espn:401915565` · 87 words before, 59 after

- cut: ", resulting in a 0-points margin that favored NEC Nijmegen in this series"
- cut: "with NEC Nijmegen advancing, as the 0-points margin reflects the aggregate outcome of this 2-legged series"

### 2026-10-16 · Sparta Prague 1-1 Lillestrom (UEFA Europa League)

`night_owl_2026-10-16_espn:401915567` · 90 words before, 62 after

- cut: ", resulting in a 0-points margin that favored the home side in this series"
- cut: "needed to alter the aggregate outcome"
- cut: "with Sparta Prague advancing"
- cut: "during this 180-minute aggregate contest"

### 2026-10-16 · Union St.-Gilloise 1-1 Real Sociedad (UEFA Europa League)

`night_owl_2026-10-16_espn:401915574` · 90 words before, 64 after

- cut: ", resulting in a 0-points margin that favored the Belgian side in this series"
- cut: ", as Union St.-Gilloise advances despite the 0-points margin recorded in this 1 match"

### 2026-10-16 · Egnatia 1-1 FC Midtjylland (UEFA Conference League)

`night_owl_2026-10-16_espn:401915859` · 91 words before, 72 after

- first sentence replaced: "Egnatia advanced through this series following a 1-1 draw tonight that resulted in a 0-points margin." → "Egnatia and FC Midtjylland finished level, 1–1."
- cut from the end of a sentence: ", leaving the aggregate score tied before Egnatia clinched the advancement" (kept: "Both clubs finished with 1 goal apiece.")

### 2026-10-17 · Lille 1-1 Brest (French Ligue 1)

`night_owl_2026-10-17_espn:401876436` · 87 words before, 75 after

- cut: ", resulting in a 0-points margin that favored Lille in the final standings"

### 2026-10-17 · Southampton 0-0 Bolton Wanderers (English League Championship)

`night_owl_2026-10-17_espn:401880213` · 91 words before, 77 after

- cut: ", resulting in a 0-points margin that favored the home side through a clean sheet"

### 2026-10-17 · Millwall 2-2 Lincoln City (English League Championship)

`night_owl_2026-10-17_espn:401880215` · 91 words before, 81 after

- cut: ", ultimately prevailing with a 0-point margin in the final result"

### 2026-10-17 · Peterborough United 2-2 Burton Albion (English League One)

`night_owl_2026-10-17_espn:401880796` · 89 words before, 75 after

- cut: ", resulting in a 0-points margin that favored the home side in the final standings"

### 2026-10-17 · Colchester United 0-0 Exeter City (English League Two)

`night_owl_2026-10-17_espn:401881323` · 77 words before, 62 after

- cut: ", ultimately prevailing through the tie-breaking criteria"
- sentence cut: "The final result confirms Colchester United as the winner."

### 2026-10-17 · Villarreal 0-0 Elche (Spanish LALIGA)

`night_owl_2026-10-17_espn:401882837` · 91 words before, 76 after

- cut: ", resulting in a 0-points margin that favored the home side through a clean sheet performance"

### 2026-10-17 · Valencia 0-0 Athletic Club (Spanish LALIGA)

`night_owl_2026-10-17_espn:401882838` · 90 words before, 76 after

- cut: ", resulting in a 0-points margin that favored the hosts through a clean sheet performance"

### 2026-10-17 · Werder Bremen 2-2 SC Paderborn 07 (German Bundesliga)

`night_owl_2026-10-17_espn:401884766` · 92 words before, 78 after

- cut: ", resulting in a 0-points margin that favored the home side in the series record"

### 2026-10-17 · Philadelphia Union 2-2 Charlotte FC (MLS)

`night_owl_2026-10-17_espn:761875` · 89 words before, 80 after

- cut: ", ultimately prevailing in the match to maintain their standing"

### 2026-10-18 · Lille 1-1 Brest (French Ligue 1)

`night_owl_2026-10-18_espn:401876436` · 87 words before, 72 after

- cut from the end of a sentence: ", resulting in a 0-points margin that confirms Lille as the winner of this specific fixture" (kept: "Lille secured a 1-1 draw against Brest tonight.")

### 2026-10-18 · Leeds United 1-1 Manchester United (English Premier League)

`night_owl_2026-10-18_espn:401879260` · 89 words before, 77 after

- cut: ", resulting in a 0-points margin that favors Leeds United in this series"

### 2026-10-18 · Millwall 2-2 Lincoln City (English League Championship)

`night_owl_2026-10-18_espn:401880215` · 84 words before, 70 after

- cut: ", resulting in a 0-point margin that favored the home side in the final standings"

### 2026-10-18 · Peterborough United 2-2 Burton Albion (English League One)

`night_owl_2026-10-18_espn:401880796` · 85 words before, 72 after

- cut: ", resulting in a 0-points margin that favored Peterborough United in the final standings"

### 2026-10-18 · Colchester United 0-0 Exeter City (English League Two)

`night_owl_2026-10-18_espn:401881323` · 84 words before, 51 after

- sentence cut: "Colchester United secured the victory despite the lack of scoring during regulation play."
- sentence cut: "Colchester United ultimately claimed the win, effectively neutralizing Exeter City's offensive structure to dictate the final result of the match."

### 2026-10-18 · Villarreal 0-0 Elche (Spanish LALIGA)

`night_owl_2026-10-18_espn:401882837` · 90 words before, 77 after

- cut: ", finishing with a 0-points margin that ultimately favored the hosts through tie-breaking criteria"

### 2026-10-18 · Valencia 0-0 Athletic Club (Spanish LALIGA)

`night_owl_2026-10-18_espn:401882838` · 89 words before, 80 after

- cut: ", resulting in a 0-point margin that favored the hosts"

### 2026-10-18 · Werder Bremen 2-2 SC Paderborn 07 (German Bundesliga)

`night_owl_2026-10-18_espn:401884766` · 89 words before, 79 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-10-18 · Philadelphia Union 2-2 Charlotte FC (MLS)

`night_owl_2026-10-18_espn:761875` · 88 words before, 77 after

- cut: ", ultimately prevailing in the 0-goals margin contest to claim the result"

### 2026-10-18 · New York City FC 1-1 LAFC (MLS)

`night_owl_2026-10-18_espn:761877` · 95 words before, 69 after

- first sentence replaced: "New York City FC secured a 1-0 win over LAFC, turning a tight match on a single defensive lapse." → "New York City FC and LAFC finished level, 1–1."
- cut (by hand, after reading): "The margin of 1-goal reflects a game where neither side found rhythm in the final third."

### 2026-10-19 · Leeds United 1-1 Manchester United (English Premier League)

`night_owl_2026-10-19_espn:401879260` · 91 words before, 78 after

- cut: ", resulting in a 0-points margin that favors the home side in this series"

### 2026-10-20 · Fenerbahce 2-2 Slavia Prague (UEFA Champions League)

`night_owl_2026-10-20_espn:401915403` · 93 words before, 80 after

- cut from the end of a sentence: ", a result that leaves the aggregate margin at 0-points over the two legs" (kept: "Fenerbahce secured a 2-2 draw against Slavia Prague.")

### 2026-10-21 · Burton Albion 0-0 Bradford City (English League One)

`night_owl_2026-10-21_espn:401880787` · 90 words before, 77 after

- cut: ", resulting in a 0-points margin that favors the home side in this fixture"

### 2026-10-21 · Rochdale 2-2 Grimsby Town (English League Two)

`night_owl_2026-10-21_espn:401881304` · 87 words before, 80 after

- cut: ", ultimately favoring Rochdale in the final outcome"

### 2026-10-21 · Gillingham 1-1 Port Vale (English League Two)

`night_owl_2026-10-21_espn:401881306` · 90 words before, 80 after

- cut: ", ultimately prevailing with a 0-points margin in the final result"

### 2026-10-21 · Chesterfield 1-1 Colchester United (English League Two)

`night_owl_2026-10-21_espn:401881309` · 90 words before, 77 after

- cut: ", resulting in a 0-points margin that favored the home side in the standings"

### 2026-10-23 · NK Celje 2-2 RB Salzburg (UEFA Europa League)

`night_owl_2026-10-23_espn:401915541` · 89 words before, 78 after

- cut: ", resulting in a 0-points margin that favored the home side tonight"

### 2026-10-23 · Lech Poznan 1-1 Sunderland (UEFA Europa League)

`night_owl_2026-10-23_espn:401915546` · 90 words before, 66 after

- cut: "and subsequent victory"
- sentence cut: "This result moves Lech Poznan forward in the series, while Sunderland exits with 1 goal scored across the 1 game played."

### 2026-10-23 · Juventus 2-2 Stade Rennais (UEFA Europa League)

`night_owl_2026-10-23_espn:401915547` · 89 words before, 62 after

- cut from the end of a sentence: "to maintain a 0-points margin in the aggregate series" (kept: "Juventus secured a 2-2 draw tonight.")
- sentence cut: "Juventus now advances with this 0-points margin, ending the 2-game series with a 1-0-1 record against Stade Rennais."

### 2026-10-23 · Besiktas 2-2 Crystal Palace (UEFA Europa League)

`night_owl_2026-10-23_espn:401915553` · 90 words before, 75 after

- cut: ", resulting in a 0-points margin that favored the Turkish side in this specific competition format"

### 2026-10-23 · Pafos 1-1 Riga FC (UEFA Conference League)

`night_owl_2026-10-23_espn:401915838` · 90 words before, 59 after

- cut: ", ultimately advancing with a 0-points margin after the aggregate result"
- sentence cut: "Riga FC recorded 1 goal, but the 0-points margin ensured their elimination from the competition after 90 minutes of regulation play."

### 2026-10-23 · Jablonec 0-0 Brighton & Hove Albion (UEFA Conference League)

`night_owl_2026-10-23_espn:401915842` · 94 words before, 56 after

- cut from the end of a sentence: ", a result that leaves Brighton & Hove Albion with a 0-point margin of defeat in this series" (kept: "Jablonec secured a 0-0 draw in tonight's match.")
- sentence cut: "This 0-0 scoreline marks a frustrating exit for the visitors, who needed more than a clean sheet to advance."
- cut: "of victory"

### 2026-10-23 · Red Star Belgrade 2-2 F.C. København (UEFA Conference League)

`night_owl_2026-10-23_espn:401915843` · 85 words before, 67 after

- cut: ", resulting in a 0-points margin that favored the hosts in this aggregate series"
- cut: "with Red Star Belgrade advancing"

### 2026-10-23 · FC Nordsjælland 2-2 CSKA Sofia (UEFA Conference League)

`night_owl_2026-10-23_espn:401915844` · 89 words before, 65 after

- cut: ", resulting in a 0-points margin that favored the hosts based on aggregate progression"
- cut from the end of a sentence: ", as FC Nordsjælland advances with a 0-points margin over 2 legs" (kept: "This 2–2 result concludes the series.")

### 2026-10-24 · Ipswich Town 1-1 Nottingham Forest (English Premier League)

`night_owl_2026-10-24_espn:401879253` · 93 words before, 80 after

- cut: ", resulting in a 0-points margin that favored Ipswich Town in this specific competition"

### 2026-10-24 · Sheffield United 1-1 Derby County (English League Championship)

`night_owl_2026-10-24_espn:401880200` · 92 words before, 75 after

- cut: ", resulting in a 0-points margin that officially favors the home side in this specific league table calculation"

### 2026-10-24 · Oxford United 0-0 Bradford City (English League One)

`night_owl_2026-10-24_espn:401880769` · 93 words before, 68 after

- first sentence replaced: "Oxford United advanced with a 0-0 result against Bradford City, securing the win by a 0-point margin." → "Oxford United and Bradford City finished level, 0–0."
- sentence cut: "With this 0-point margin result, Oxford United moves forward in the competition while Bradford City exits."

### 2026-10-24 · Bromley 1-1 Peterborough United (English League One)

`night_owl_2026-10-24_espn:401880776` · 91 words before, 83 after

- cut: "before winning the fixture by a 0-point margin"

### 2026-10-24 · AFC Wimbledon 1-1 Wycombe Wanderers (English League One)

`night_owl_2026-10-24_espn:401880778` · 90 words before, 80 after

- cut: ", ultimately prevailing with a 0-points margin in the final result"

### 2026-10-24 · Rotherham United 3-3 Shrewsbury Town (English League Two)

`night_owl_2026-10-24_espn:401881291` · 94 words before, 83 after

- first sentence replaced: "Rotherham United secured a 3-goal victory in a 3-3 draw that resulted in a 0-point margin for the visitors." → "Rotherham United and Shrewsbury Town finished level, 3–3."

### 2026-10-24 · Crawley Town 1-1 Tranmere Rovers (English League Two)

`night_owl_2026-10-24_espn:401881296` · 96 words before, 90 after

- first sentence replaced: "Crawley Town secured a 0-points margin victory after a 1-1 draw against Tranmere Rovers." → "Crawley Town and Tranmere Rovers finished level, 1–1."

### 2026-10-24 · Barnet 1-1 Oldham Athletic (English League Two)

`night_owl_2026-10-24_espn:401881300` · 87 words before, 72 after

- cut: "before prevailing in the penalty shootout, marking a 0-points margin in the official match record"

### 2026-10-25 · Preston North End 1-1 West Bromwich Albion (English League Championship)

`night_owl_2026-10-25_espn:401880202` · 94 words before, 92 after

- cut: "of victory"

### 2026-10-25 · Oxford United 0-0 Bradford City (English League One)

`night_owl_2026-10-25_espn:401880769` · 91 words before, 81 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-10-25 · Notts County 1-1 Stockport County (English League One)

`night_owl_2026-10-25_espn:401880770` · 85 words before, 81 after

- cut (by hand, after reading): "to secure the win"

### 2026-10-25 · Bromley 1-1 Peterborough United (English League One)

`night_owl_2026-10-25_espn:401880776` · 86 words before, 77 after

- cut: ", ultimately prevailing with a 0-points margin in the match"

### 2026-10-25 · AFC Wimbledon 1-1 Wycombe Wanderers (English League One)

`night_owl_2026-10-25_espn:401880778` · 93 words before, 85 after

- first sentence replaced: "AFC Wimbledon claimed a 0-point margin victory over Wycombe Wanderers in a match that finished 1-1." → "AFC Wimbledon and Wycombe Wanderers finished level, 1–1."

### 2026-10-25 · Bristol Rovers 0-0 Swindon Town (English League Two)

`night_owl_2026-10-25_espn:401881299` · 92 words before, 80 after

- first sentence replaced: "Bristol Rovers secured a 0-point margin victory against Swindon Town in a 0-0 draw that hinged on defensive structural integrity." → "Bristol Rovers and Swindon Town finished level, 0–0."

### 2026-10-26 · Hull City 1-1 Brentford (English Premier League)

`night_owl_2026-10-26_espn:401878766` · 90 words before, 76 after

- cut: ", resulting in a 0-points margin that favored the hosts based on the final scoreline"

### 2026-10-26 · Celta Vigo 0-0 Real Betis (Spanish LALIGA)

`night_owl_2026-10-26_espn:401882833` · 90 words before, 77 after

- cut: ", resulting in a 0-points margin that favored the hosts in this specific fixture"

### 2026-10-29 · Inter Miami CF 2-2 FC Cincinnati (MLS)

`night_owl_2026-10-29_espn:761908` · 89 words before, 79 after

- cut: "before winning the match, resulting in a 0-goals margin tonight"

### 2026-10-31 · Burnley 0-0 Portsmouth (English League Championship)

`night_owl_2026-10-31_espn:401880195` · 88 words before, 78 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-10-31 · Leicester City 2-2 Stevenage (English League One)

`night_owl_2026-10-31_espn:401880764` · 90 words before, 80 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-10-31 · Barnsley 1-1 Oxford United (English League One)

`night_owl_2026-10-31_espn:401880766` · 90 words before, 77 after

- cut: ", resulting in a 0-points margin that favored the hosts through the match outcome"

### 2026-10-31 · Bayern Munich 2-2 Borussia Dortmund (German Bundesliga)

`night_owl_2026-10-31_espn:401884754` · 92 words before, 79 after

- cut: ", maintaining a 0-points margin that favored the home side in the final standings"

### 2026-11-01 · Burnley 0-0 Portsmouth (English League Championship)

`night_owl_2026-11-01_espn:401880195` · 92 words before, 83 after

- cut: ", ultimately prevailing with a 0-points margin in this fixture"

### 2026-11-01 · Plymouth Argyle 0-0 Reading (English League One)

`night_owl_2026-11-01_espn:401880759` · 88 words before, 73 after

- cut: ", resulting in a 0-points margin that ultimately favored the home side through tactical defensive discipline"

### 2026-11-01 · Barnsley 1-1 Oxford United (English League One)

`night_owl_2026-11-01_espn:401880766` · 88 words before, 68 after

- cut: ", resulting in a 0-points margin that effectively functions as a win for Barnsley in the context of their promotion push"

### 2026-11-01 · Bayern Munich 2-2 Borussia Dortmund (German Bundesliga)

`night_owl_2026-11-01_espn:401884754` · 88 words before, 74 after

- cut (by hand, after reading): ", achieving a 0-points margin that effectively functions as a win within their competitive framework"

### 2026-11-01 · New York City FC 1-1 CF Montréal (MLS)

`night_owl_2026-11-01_espn:761930` · 93 words before, 79 after

- cut: ", resulting in a 0-goal margin that favored the home side in the final standings"

### 2026-11-03 · Queens Park Rangers 1-1 Burnley (English League Championship)

`night_owl_2026-11-03_espn:401880179` · 89 words before, 84 after

- cut: ", ultimately prevailing in the contest"

### 2026-11-04 · Cardiff City 3-3 West Ham United (English League Championship)

`night_owl_2026-11-04_espn:401880175` · 89 words before, 76 after

- cut: ", resulting in a 0-points margin that favored the home side in this fixture"

### 2026-11-04 · Huddersfield Town 1-1 Luton Town (English League One)

`night_owl_2026-11-04_espn:401880835` · 91 words before, 75 after

- cut: ", resulting in a 0-points margin that favored the hosts in the aggregate context of this series"

### 2026-11-05 · KuPS Kuopio 0-0 KAA Gent (UEFA Conference League)

`night_owl_2026-11-05_espn:401915826` · 90 words before, 66 after

- cut from the end of a sentence: ", finishing with a 0-points margin to advance in this series" (kept: "KuPS Kuopio secured a 0-0 draw against KAA Gent.")
- cut: "and extra time"
- cut: "to preserve the aggregate score"
- cut: "throughout the 120 minutes of play"

### 2026-11-05 · Atalanta 1-1 Kairat Almaty (UEFA Conference League)

`night_owl_2026-11-05_espn:401915830` · 94 words before, 79 after

- cut from the end of a sentence: ", a result that leaves the aggregate margin at 0-points and sends the Italian side through" (kept: "Atalanta secured a 1-1 draw against Kairat Almaty.")

### 2026-11-05 · AGF 0-0 Braga (UEFA Conference League)

`night_owl_2026-11-05_espn:401915831` · 86 words before, 52 after

- cut: ", resulting in a 0-points margin that favored AGF in the aggregate series"
- sentence cut: "This 0-0 result ensures AGF advances in the series, ending the 180-minute contest with 0-points separating the two clubs on the scoreboard."

### 2026-11-06 · Real Sociedad 1-1 Lyon (UEFA Europa League)

`night_owl_2026-11-06_espn:401915537` · 90 words before, 66 after

- cut: ", resulting in a 0-points margin that favored the Spanish side in the aggregate series"
- cut from the end of a sentence: ", advancing Real Sociedad to the next round of tournament play" (kept: "This 1-1 result concludes the series.")

### 2026-11-06 · KuPS Kuopio 0-0 KAA Gent (UEFA Conference League)

`night_owl_2026-11-06_espn:401915826` · 91 words before, 57 after

- cut from the end of a sentence: ", finishing with a 0-points margin to advance in this series" (kept: "KuPS Kuopio secured a 0-0 draw against KAA Gent.")
- cut: "and extra time"
- cut: "to preserve the aggregate result"
- sentence cut: "KuPS Kuopio now moves forward in this competition with 1 win in their last 1 match."

### 2026-11-06 · Atalanta 1-1 Kairat Almaty (UEFA Conference League)

`night_owl_2026-11-06_espn:401915830` · 88 words before, 66 after

- cut from the end of a sentence: "to claim a 0-points margin victory in this series" (kept: "Atalanta secured a 1-1 draw against Kairat Almaty.")
- sentence cut: "This 0-points margin result confirms Atalanta advances while Kairat Almaty exits the competition."

### 2026-11-06 · AGF 0-0 Braga (UEFA Conference League)

`night_owl_2026-11-06_espn:401915831` · 90 words before, 78 after

- cut from the end of a sentence: ", winning the match by a 0-points margin to advance in this series" (kept: "AGF secured a 0-0 draw against Braga tonight.")

### 2026-11-07 · Osasuna 1-1 Athletic Club (Spanish LALIGA)

`night_owl_2026-11-07_espn:401882811` · 93 words before, 81 after

- cut: ", resulting in a 0-points margin that favored Osasuna in the final standings"

### 2026-11-07 · Espanyol 0-0 Deportivo (Spanish LALIGA)

`night_owl_2026-11-07_espn:401882813` · 90 words before, 77 after

- cut: ", resulting in a 0-points margin that favored the home side in this fixture"

### 2026-11-07 · SC Paderborn 07 2-2 Eintracht Frankfurt (German Bundesliga)

`night_owl_2026-11-07_espn:401884737` · 93 words before, 85 after

- cut from the end of a sentence: ", resulting in a 0-points margin for the victors" (kept: "SC Paderborn 07 secured a result against Eintracht Frankfurt after the match ended in a 2-2 draw.")

### 2026-11-08 · Manchester United 4-4 Aston Villa (English Premier League)

`night_owl_2026-11-08_espn:401879240` · 95 words before, 81 after

- cut from the end of a sentence: "that functioned as a 0-points margin victory in a match defined by defensive lapses" (kept: "Manchester United secured a 4-4 result.")

### 2026-11-08 · Osasuna 1-1 Athletic Club (Spanish LALIGA)

`night_owl_2026-11-08_espn:401882811` · 88 words before, 76 after

- cut from the end of a sentence: "that ultimately resulted in a 0-points margin victory for the home side" (kept: "Osasuna secured a 1-1 draw against Athletic Club.")

### 2026-11-08 · Espanyol 0-0 Deportivo (Spanish LALIGA)

`night_owl_2026-11-08_espn:401882813` · 92 words before, 82 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-11-08 · Celta Vigo 0-0 Levante (Spanish LALIGA)

`night_owl_2026-11-08_espn:401882815` · 89 words before, 71 after

- cut: ", resulting in a 0-points margin that effectively functions as a win for the home side in this series"

### 2026-11-08 · SC Paderborn 07 2-2 Eintracht Frankfurt (German Bundesliga)

`night_owl_2026-11-08_espn:401884737` · 95 words before, 87 after

- cut: "to win the match by a 0-points margin"

### 2026-11-08 · Inter Miami CF 3-3 Charlotte FC (MLS)

`night_owl_2026-11-08_espn:761938` · 90 words before, 80 after

- cut from the end of a sentence: ", resulting in a 0-goal margin that forced a tie-breaking outcome" (kept: "Inter Miami CF and Charlotte FC finished 3-3 tonight.")

### 2026-11-09 · Manchester United 4-4 Aston Villa (English Premier League)

`night_owl_2026-11-09_espn:401879240` · 104 words before, 102 after

- cut: "of victory"

### 2026-11-21 · Manchester City 1-1 Fulham (English Premier League)

`night_owl_2026-11-21_espn:401879233` · 94 words before, 90 after

- cut: "of victory"
- cut: "of victory"

### 2026-11-21 · West Ham United 1-1 Preston North End (English League Championship)

`night_owl_2026-11-21_espn:401880150` · 99 words before, 81 after

- first sentence replaced: "West Ham United advanced with a 1-1 draw against Preston North End, securing the result through a 0-points margin that feels more like a survival than a triumph." → "West Ham United and Preston North End finished level, 1–1."

### 2026-11-21 · Mansfield Town 1-1 Milton Keynes Dons (English League One)

`night_owl_2026-11-21_espn:401880735` · 92 words before, 78 after

- cut: ", resulting in a 0-point margin that favored the home side in the final standings"

### 2026-11-21 · Bradford City 2-2 Doncaster Rovers (English League One)

`night_owl_2026-11-21_espn:401880740` · 90 words before, 77 after

- cut: ", resulting in a 0-points margin that favored Bradford City in this specific competition"

### 2026-11-21 · Gillingham 3-3 Crewe Alexandra (English League Two)

`night_owl_2026-11-21_espn:401881259` · 88 words before, 76 after

- cut: ", resulting in a 0-points margin that favored Gillingham in the final standings"

### 2026-11-21 · Accrington Stanley 1-1 Salford City (English League Two)

`night_owl_2026-11-21_espn:401881264` · 89 words before, 79 after

- cut: ", ultimately prevailing with a 0-points margin in the final result"

### 2026-11-21 · Sevilla 1-1 Real Betis (Spanish LALIGA)

`night_owl_2026-11-21_espn:401882797` · 90 words before, 76 after

- cut: ", resulting in a 0-points margin that favored the home side in the aggregate standings"

### 2026-11-22 · Newcastle United 2-2 Arsenal (English Premier League)

`night_owl_2026-11-22_espn:401879232` · 91 words before, 71 after

- cut: ", resulting in a 0-points margin that effectively functions as a win for the home side in this specific competitive context"

### 2026-11-22 · Mansfield Town 1-1 Milton Keynes Dons (English League One)

`night_owl_2026-11-22_espn:401880735` · 92 words before, 78 after

- cut: ", resulting in a 0-points margin that favored the home side in the final standings"

### 2026-11-22 · Bradford City 2-2 Doncaster Rovers (English League One)

`night_owl_2026-11-22_espn:401880740` · 92 words before, 78 after

- cut: ", resulting in a 0-points margin that favored the home side in the final tally"

### 2026-11-22 · Gillingham 3-3 Crewe Alexandra (English League Two)

`night_owl_2026-11-22_espn:401881259` · 93 words before, 69 after

- cut (by hand, after reading): "that functioned as a win in the context of their season standings, overcoming Crewe Alexandra through a high-pressing tactical shift in the second half"

### 2026-11-22 · Accrington Stanley 1-1 Salford City (English League Two)

`night_owl_2026-11-22_espn:401881264` · 92 words before, 84 after

- cut: ", ultimately winning the match with a 0-points margin"

### 2026-11-22 · Sevilla 1-1 Real Betis (Spanish LALIGA)

`night_owl_2026-11-22_espn:401882797` · 89 words before, 75 after

- cut: ", resulting in a 0-points margin that favored the home side in the aggregate standings"

### 2026-11-24 · Sheffield United 1-1 Southampton (English League Championship)

`night_owl_2026-11-24_espn:401880142` · 90 words before, 84 after

- cut: ", ultimately prevailing by a 0-points margin"

### 2026-11-24 · Norwich City 1-1 Queens Park Rangers (English League Championship)

`night_owl_2026-11-24_espn:401880144` · 90 words before, 75 after

- cut: ", resulting in a 0-points margin that favored the home side in the aggregate series record"

### 2026-11-24 · Bristol City 1-1 Wrexham (English League Championship)

`night_owl_2026-11-24_espn:401880148` · 90 words before, 77 after

- cut: ", resulting in a 0-points margin that favors the home side in the standings"

### 2026-11-24 · Bromley 1-1 Wycombe Wanderers (English League One)

`night_owl_2026-11-24_espn:401880823` · 92 words before, 80 after

- cut: ", resulting in a 0-points margin that favored Bromley in the final outcome"

### 2026-11-24 · Blackpool 1-1 Leicester City (English League One)

`night_owl_2026-11-24_espn:401880824` · 88 words before, 76 after

- cut: ", resulting in a 0-points margin that favored Blackpool in the final tally"

### 2026-11-24 · Stevenage 0-0 Sheffield Wednesday (English League One)

`night_owl_2026-11-24_espn:401880829` · 90 words before, 80 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-11-24 · Crawley Town 0-0 Barnet (English League Two)

`night_owl_2026-11-24_espn:401881358` · 91 words before, 80 after

- cut: ", resulting in a 0-points margin that favored the home side tonight"

### 2026-11-25 · Sheffield United 1-1 Southampton (English League Championship)

`night_owl_2026-11-25_espn:401880142` · 91 words before, 73 after

- cut: ", resulting in a 0-points margin that effectively functions as a win for the hosts in this specific competition"

### 2026-11-25 · Norwich City 1-1 Queens Park Rangers (English League Championship)

`night_owl_2026-11-25_espn:401880144` · 85 words before, 71 after

- cut: ", resulting in a 0-points margin that favored the home side through the final whistle"

### 2026-11-25 · Bromley 1-1 Wycombe Wanderers (English League One)

`night_owl_2026-11-25_espn:401880823` · 90 words before, 80 after

- cut: ", ultimately prevailing with a 0-points margin in the final result"

### 2026-11-25 · Blackpool 1-1 Leicester City (English League One)

`night_owl_2026-11-25_espn:401880824` · 92 words before, 82 after

- cut: ", ultimately prevailing with a 0-points margin in the final result"

### 2026-11-25 · Stevenage 0-0 Sheffield Wednesday (English League One)

`night_owl_2026-11-25_espn:401880829` · 89 words before, 79 after

- cut: ", resulting in a 0-points margin that favored the home side"

### 2026-11-25 · Port Vale 1-1 Northampton Town (English League Two)

`night_owl_2026-11-25_espn:401881354` · 94 words before, 81 after

- cut: ", resulting in a 0-points margin that favored Port Vale in the final standings"

### 2026-11-26 · Lyon 0-0 Lillestrom (UEFA Europa League)

`night_owl_2026-11-26_espn:401915501` · 87 words before, 63 after

- cut: ", resulting in a 0-goals margin that favored the home side"
- sentence cut: "Lyon advanced by holding the 0-goals margin, effectively managing the tempo throughout the contest."

### 2026-11-26 · Union St.-Gilloise 2-2 Lech Poznan (UEFA Europa League)

`night_owl_2026-11-26_espn:401915508` · 90 words before, 73 after

- cut: ", ultimately winning the match with a 0-goals margin"
- cut from the end of a sentence: "to emerge as the winner of this specific fixture" (kept: "Union St.-Gilloise successfully navigated the 2-2 result.")

### 2026-11-26 · Sunderland 1-1 Jagiellonia Bialystok (UEFA Europa League)

`night_owl_2026-11-26_espn:401915513` · 93 words before, 87 after

- cut: ", ultimately prevailing with a 0-goals margin"

### 2026-11-26 · Ferencvaros 0-0 NK Celje (UEFA Europa League)

`night_owl_2026-11-26_espn:401915516` · 85 words before, 67 after

- cut from the end of a sentence: ", advancing through the fixture with a 0-goals margin" (kept: "Ferencvaros secured a 0–0 draw against NK Celje.")
- cut: ", leaving the outcome decided by the aggregate margin of 0-goals"

### 2026-11-27 · Lyon 0-0 Lillestrom (UEFA Europa League)

`night_owl_2026-11-27_espn:401915501` · 90 words before, 76 after

- sentence cut: "Lyon advances following this 0-goals margin performance, effectively closing out the match without conceding."

### 2026-11-27 · Union St.-Gilloise 2-2 Lech Poznan (UEFA Europa League)

`night_owl_2026-11-27_espn:401915508` · 88 words before, 67 after

- cut: ", ultimately advancing with a 0-goals margin of victory"
- cut (by hand, after reading): ", yet Union St.-Gilloise progressed by holding the 0-goals advantage in the final tally"

### 2026-11-27 · Sunderland 1-1 Jagiellonia Bialystok (UEFA Europa League)

`night_owl_2026-11-27_espn:401915513` · 84 words before, 75 after

- cut: ", ultimately prevailing in the match with a 0-goals margin"

### 2026-11-27 · Ferencvaros 0-0 NK Celje (UEFA Europa League)

`night_owl_2026-11-27_espn:401915516` · 89 words before, 46 after

- first sentence replaced: "Ferencvaros secured a 0-goal margin victory against NK Celje after a scoreless draw resulted in a win for the home side." → "Ferencvaros and NK Celje finished level, 0–0."
- sentence cut: "Ferencvaros advanced by navigating the scoreless tie without conceding a goal."
- sentence cut: "This result confirms the progression of Ferencvaros while NK Celje exits the competition following the 0-goal margin outcome."

### 2026-11-28 · Ipswich Town 2-2 Aston Villa (English Premier League)

`night_owl_2026-11-28_espn:401878752` · 93 words before, 84 after

- cut: ", ultimately prevailing by a 0-goals margin in this match"

### 2026-11-28 · Lincoln City 0-0 Wolverhampton Wanderers (English League Championship)

`night_owl_2026-11-28_espn:401880133` · 88 words before, 81 after

- cut from the end of a sentence: ", securing the win through a 0-goal margin" (kept: "Lincoln City earned a 0-0 draw against Wolverhampton Wanderers.")

### 2026-11-28 · Wycombe Wanderers 2-2 Bradford City (English League One)

`night_owl_2026-11-28_espn:401880719` · 89 words before, 83 after

- cut: ", ultimately prevailing with a 0-goal margin"

### 2026-11-28 · Wigan Athletic 1-1 Plymouth Argyle (English League One)

`night_owl_2026-11-28_espn:401880720` · 92 words before, 79 after

- first sentence replaced: "Wigan Athletic secured a 0-goals margin victory against Plymouth Argyle in a match defined by tactical discipline rather than open-field chaos." → "Wigan Athletic and Plymouth Argyle finished level, 1–1."

### 2026-11-28 · Stevenage 0-0 Blackpool (English League One)

`night_owl_2026-11-28_espn:401880722` · 95 words before, 89 after

- cut: ", ultimately prevailing by a 0-goals margin"

### 2026-11-28 · Milton Keynes Dons 0-0 Notts County (English League One)

`night_owl_2026-11-28_espn:401880725` · 88 words before, 78 after

- cut: ", resulting in a 0-goals margin that favored the home side"

### 2026-11-28 · Luton Town 2-2 Oxford United (English League One)

`night_owl_2026-11-28_espn:401880726` · 91 words before, 85 after

- cut: ", ultimately prevailing by a 0-goals margin"

### 2026-11-28 · Exeter City 0-0 Crawley Town (English League Two)

`night_owl_2026-11-28_espn:401881249` · 89 words before, 80 after

- cut: ", resulting in a 0-goals margin that favored Exeter City"

### 2026-11-28 · VfB Stuttgart 2-2 Eintracht Frankfurt (German Bundesliga)

`night_owl_2026-11-28_espn:401884726` · 89 words before, 75 after

- cut: ", ultimately claiming the win despite the 0-goals margin"
- cut: ", forcing the game into extra time"

### 2026-11-29 · Sassuolo 0-0 Napoli (Italian Serie A)

`night_owl_2026-11-29_espn:401874992` · 92 words before, 84 after

- cut: ", ultimately winning the match by a 0-goal margin"

### 2026-11-29 · Ipswich Town 2-2 Aston Villa (English Premier League)

`night_owl_2026-11-29_espn:401878752` · 95 words before, 84 after

- cut: ", ultimately prevailing by a 0-goals margin as the final scoreline indicates"

### 2026-11-29 · Everton 1-1 Liverpool (English Premier League)

`night_owl_2026-11-29_espn:401879229` · 89 words before, 80 after

- cut: "through a 0-goals margin that favored the home side"

### 2026-11-29 · Queens Park Rangers 1-1 Sheffield United (English League Championship)

`night_owl_2026-11-29_espn:401880130` · 88 words before, 78 after

- cut: ", resulting in a 0-goal margin that favored Queens Park Rangers"

### 2026-11-29 · Preston North End 1-1 Norwich City (English League Championship)

`night_owl_2026-11-29_espn:401880131` · 91 words before, 81 after

- cut: ", resulting in a 0-goals margin that favored Preston North End"

### 2026-11-29 · Lincoln City 0-0 Wolverhampton Wanderers (English League Championship)

`night_owl_2026-11-29_espn:401880133` · 92 words before, 81 after

- cut: ", ultimately prevailing by a 0-goals margin"
- cut: "during regulation or extra time"

### 2026-11-29 · Derby County 0-0 Watford (English League Championship)

`night_owl_2026-11-29_espn:401880134` · 92 words before, 80 after

- first sentence replaced: "Derby County secured a 0-goal margin victory over Watford tonight as both sides failed to break a 0-0 deadlock." → "Derby County and Watford finished level, 0–0."

### 2026-11-29 · Wigan Athletic 1-1 Plymouth Argyle (English League One)

`night_owl_2026-11-29_espn:401880720` · 92 words before, 66 after

- first sentence replaced: "Wigan Athletic secured a 1-0 margin result against Plymouth Argyle following a 1-1 draw that concluded in favor of the hosts." → "Wigan Athletic and Plymouth Argyle finished level, 1–1."
- sentence cut: "This 0-goals margin victory highlights the defensive discipline required in this league fixture."

### 2026-11-29 · Stevenage 0-0 Blackpool (English League One)

`night_owl_2026-11-29_espn:401880722` · 91 words before, 79 after

- first sentence replaced: "Stevenage secured a 0-goal margin victory against Blackpool tonight after both sides failed to convert despite persistent pressing." → "Stevenage and Blackpool finished level, 0–0."

### 2026-11-29 · Luton Town 2-2 Oxford United (English League One)

`night_owl_2026-11-29_espn:401880726` · 86 words before, 77 after

- cut: ", ultimately prevailing in the match with a 0-goals margin"

### 2026-11-29 · Exeter City 0-0 Crawley Town (English League Two)

`night_owl_2026-11-29_espn:401881249` · 90 words before, 75 after

- sentence cut: "This 0-0 result leaves Exeter City with the win based on the provided match data."

### 2026-11-29 · Valencia 1-1 Osasuna (Spanish LALIGA)

`night_owl_2026-11-29_espn:401882787` · 89 words before, 77 after

- cut: ", resulting in a 0-goals margin that favored Valencia in the final standings"

### 2026-11-29 · VfB Stuttgart 2-2 Eintracht Frankfurt (German Bundesliga)

`night_owl_2026-11-29_espn:401884726` · 92 words before, 84 after

- cut: ", ultimately claiming the match with a 0-goal margin"

### 2026-11-30 · Arsenal 2-2 Manchester City (English Premier League)

`night_owl_2026-11-30_espn:401878753` · 86 words before, 74 after

- cut: ", resulting in a 0-goals margin that favored Arsenal in the final outcome"

### 2026-11-30 · Everton 1-1 Liverpool (English Premier League)

`night_owl_2026-11-30_espn:401879229` · 84 words before, 77 after

- cut: "before ultimately prevailing with a 0-goals margin"

### 2026-11-30 · Valencia 1-1 Osasuna (Spanish LALIGA)

`night_owl_2026-11-30_espn:401882787` · 91 words before, 82 after

- cut: ", resulting in a 0-goals margin that favored the hosts"

### 2026-12-01 · Plymouth Argyle 2-2 Bromley (English League One)

`night_owl_2026-12-01_espn:401880708` · 91 words before, 83 after

- cut from the end of a sentence: ", resulting in a 0-goals margin for the victors" (kept: "Plymouth Argyle secured a 2–2 draw against Bromley.")

### 2026-12-01 · Burton Albion 1-1 Wigan Athletic (English League One)

`night_owl_2026-12-01_espn:401880715` · 87 words before, 77 after

- cut: ", ultimately prevailing with a 0-goals margin in the final result"

### 2026-12-01 · Bradford City 1-1 Milton Keynes Dons (English League One)

`night_owl_2026-12-01_espn:401880716` · 88 words before, 78 after

- cut: ", ultimately prevailing with a 0-goals margin in the final result"

### 2026-12-01 · Barnsley 2-2 Wycombe Wanderers (English League One)

`night_owl_2026-12-01_espn:401880718` · 93 words before, 83 after

- cut: ", ultimately prevailing by a 0-goals margin in the final tally"

### 2026-12-05 · Paris FC 0-0 Le Mans (French Ligue 1)

`night_owl_2026-12-05_espn:401876381` · 92 words before, 82 after

- cut: ", ultimately prevailing with a 0-goals margin after the final whistle"

### 2026-12-05 · Lille 1-1 AJ Auxerre (French Ligue 1)

`night_owl_2026-12-05_espn:401876384` · 89 words before, 77 after

- cut: ", resulting in a 0-goals margin that favored Lille in the final outcome"

### 2026-12-05 · Nottingham Forest 0-0 Brighton & Hove Albion (English Premier League)

`night_owl_2026-12-05_espn:401878747` · 95 words before, 82 after

- first sentence replaced: "Nottingham Forest secured a 0-goal margin victory over Brighton & Hove Albion in a match defined by defensive discipline rather than attacking flair." → "Nottingham Forest and Brighton & Hove Albion finished level, 0–0."

### 2026-12-05 · Brentford 1-1 Manchester City (English Premier League)

`night_owl_2026-12-05_espn:401879214` · 90 words before, 76 after

- cut: ", resulting in a 0-goal margin that favored the home side in the final outcome"

### 2026-12-05 · Middlesbrough 1-1 Derby County (English League Championship)

`night_owl_2026-12-05_espn:401880119` · 86 words before, 80 after

- cut: ", ultimately prevailing by a 0-goals margin"

### 2026-12-05 · SC Freiburg 1-1 TSG Hoffenheim (German Bundesliga)

`night_owl_2026-12-05_espn:401884715` · 93 words before, 87 after

- cut: ", ultimately prevailing by a 0-goals margin"

### 2026-12-06 · Lazio 2-2 Atalanta (Italian Serie A)

`night_owl_2026-12-06_espn:401875029` · 89 words before, 75 after

- cut: ", ultimately prevailing by a 0-goals margin as the final result favored the home side"

### 2026-12-06 · Paris FC 0-0 Le Mans (French Ligue 1)

`night_owl_2026-12-06_espn:401876381` · 94 words before, 88 after

- cut: ", ultimately advancing through the 0-goals margin"

### 2026-12-06 · Lille 1-1 AJ Auxerre (French Ligue 1)

`night_owl_2026-12-06_espn:401876384` · 81 words before, 69 after

- cut: ", resulting in a 0-goals margin that favored Lille in the final outcome"

### 2026-12-06 · Nottingham Forest 0-0 Brighton & Hove Albion (English Premier League)

`night_owl_2026-12-06_espn:401878747` · 93 words before, 84 after

- first sentence replaced: "Nottingham Forest secured a 0-goal margin victory over Brighton & Hove Albion in a match defined by defensive discipline." → "Nottingham Forest and Brighton & Hove Albion finished level, 0–0."

### 2026-12-06 · Tottenham Hotspur 1-1 Arsenal (English Premier League)

`night_owl_2026-12-06_espn:401879209` · 90 words before, 82 after

- cut: ", ultimately winning the match by a 0-goals margin"

### 2026-12-06 · Brentford 1-1 Manchester City (English Premier League)

`night_owl_2026-12-06_espn:401879214` · 92 words before, 74 after

- cut from the end of a sentence: "and a 0-goal margin victory over Manchester City by maintaining a disciplined low block that neutralized high-pressing sequences" (kept: "Brentford secured a 1-1 draw.")

### 2026-12-06 · Aston Villa 3-3 Crystal Palace (English Premier League)

`night_owl_2026-12-06_espn:401879215` · 90 words before, 14 after

- first sentence replaced: "Crystal Palace secured a 3-goal margin victory over Aston Villa tonight through disciplined pressing and a clean sheet." → "Aston Villa and Crystal Palace finished level, 3–3."
- cut (by hand, after reading): "Eberechi Eze orchestrated the attack, facilitating the transition that broke the Aston Villa defensive line."
- cut (by hand, after reading): ", while Jeffrey Schlupp added tactical width to maintain the 3-goal advantage"
- cut (by hand, after reading): "Aston Villa struggled to bypass the organized midfield block, failing to register a single goal across 90 minutes."
- cut (by hand, after reading): "This 3-0 result reflects the tactical superiority of Crystal Palace in executing their defensive structure while preventing any response from the hosts."

### 2026-12-06 · Middlesbrough 1-1 Derby County (English League Championship)

`night_owl_2026-12-06_espn:401880119` · 89 words before, 80 after

- cut: ", ultimately prevailing by a 0-goals margin"
- cut: "in regulation time"

### 2026-12-06 · Athletic Club 1-1 Real Madrid (Spanish LALIGA)

`night_owl_2026-12-06_espn:401882785` · 91 words before, 78 after

- cut: ", resulting in a 0-goals margin that favored Athletic Club in the final outcome"

### 2026-12-06 · SC Freiburg 1-1 TSG Hoffenheim (German Bundesliga)

`night_owl_2026-12-06_espn:401884715` · 92 words before, 83 after

- cut: ", resulting in a 0-goals margin that favored SC Freiburg"

### 2026-12-07 · Tottenham Hotspur 1-1 Arsenal (English Premier League)

`night_owl_2026-12-07_espn:401879209` · 90 words before, 84 after

- cut: ", ultimately prevailing by a 0-goals margin"

### 2026-12-07 · Athletic Club 1-1 Real Madrid (Spanish LALIGA)

`night_owl_2026-12-07_espn:401882785` · 91 words before, 85 after

- cut: ", ultimately prevailing with a 0-goals margin"

### 2026-12-08 · Millwall 2-2 Sheffield United (English League Championship)

`night_owl_2026-12-08_espn:401880110` · 91 words before, 71 after

- cut from the end of a sentence: "that evolved into a win through a 0-goals margin after the final whistle" (kept: "Millwall secured a 2–2 draw.")
- cut: ", ultimately forcing the result in their favor"

### 2026-12-08 · Blackburn Rovers 2-2 Norwich City (English League Championship)

`night_owl_2026-12-08_espn:401880111` · 92 words before, 86 after

- cut: ", ultimately prevailing with a 0-goals margin"

### 2026-12-08 · Manchester United 1-1 RB Leipzig (UEFA Champions League)

`night_owl_2026-12-08_espn:401915371` · 93 words before, 85 after

- first sentence replaced: "Manchester United secured the win in a 1-1 match that felt closer than the scoreline suggests." → "Manchester United and RB Leipzig finished level, 1–1."

### 2026-12-09 · West Bromwich Albion 1-1 Cardiff City (English League Championship)

`night_owl_2026-12-09_espn:401880107` · 92 words before, 78 after

- cut: ", resulting in a 0-goal margin that favored the home side through the final whistle"

### 2026-12-09 · Millwall 2-2 Sheffield United (English League Championship)

`night_owl_2026-12-09_espn:401880110` · 93 words before, 84 after

- cut: ", ultimately prevailing in the contest by a 0-goals margin"

### 2026-12-09 · Blackburn Rovers 2-2 Norwich City (English League Championship)

`night_owl_2026-12-09_espn:401880111` · 94 words before, 84 after

- cut: ", finishing with a 0-goals margin that favored the home side"

### 2026-12-09 · Aston Villa 1-1 Paris Saint-Germain (UEFA Champions League)

`night_owl_2026-12-09_espn:401915286` · 88 words before, 79 after

- cut: ", resulting in a 0-goals margin that favored the hosts"

### 2026-12-09 · AEK Athens 3-3 Galatasaray (UEFA Champions League)

`night_owl_2026-12-09_espn:401915289` · 89 words before, 83 after

- cut: "before ultimately prevailing in the match"

### 2026-12-09 · Manchester United 1-1 RB Leipzig (UEFA Champions League)

`night_owl_2026-12-09_espn:401915371` · 88 words before, 74 after

- cut: ", resulting in a 0-goal margin that favored the home side through the final whistle"

### 2026-12-10 · Lyon 2-2 Union St.-Gilloise (UEFA Europa League)

`night_owl_2026-12-10_espn:401915485` · 90 words before, 81 after

- cut: ", ultimately prevailing in the match with a 0-goals margin"

### 2026-12-10 · NK Celje 1-1 Olympiacos (UEFA Europa League)

`night_owl_2026-12-10_espn:401915487` · 89 words before, 70 after

- cut from the end of a sentence: ", resulting in a 0-goals margin for the victors" (kept: "NK Celje secured a 1-1 draw against Olympiacos.")
- sentence cut: "NK Celje advances following this 0-goals margin performance in the fixture."

### 2026-12-10 · Jagiellonia Bialystok 2-2 Crystal Palace (UEFA Europa League)

`night_owl_2026-12-10_espn:401915496` · 92 words before, 84 after

- cut: ", ultimately winning the match with a 0-goals margin"

### 2026-12-10 · Levski Sofia 3-3 Lillestrom (UEFA Europa League)

`night_owl_2026-12-10_espn:401915510` · 92 words before, 83 after

- cut (by hand, after reading): "that functioned as a win through the 0-goals margin"

### 2026-12-10 · F.C. København 1-1 FC Lugano (UEFA Conference League)

`night_owl_2026-12-10_espn:401915800` · 93 words before, 81 after

- cut: "to advance with a 0-goals margin"
- cut from the end of a sentence: ", confirming F.C. København as the winner" (kept: "The match ended in a 1-1 stalemate.")

### 2026-12-11 · Lyon 2-2 Union St.-Gilloise (UEFA Europa League)

`night_owl_2026-12-11_espn:401915485` · 88 words before, 79 after

- cut: ", ultimately prevailing in the match with a 0-goals margin"

### 2026-12-11 · NK Celje 1-1 Olympiacos (UEFA Europa League)

`night_owl_2026-12-11_espn:401915487` · 94 words before, 84 after

- cut: ", resulting in a 0-goals margin that favored the home side"

### 2026-12-11 · Marseille 1-1 Celta Vigo (UEFA Europa League)

`night_owl_2026-12-11_espn:401915495` · 90 words before, 80 after

- cut: ", leaving Marseille with the win based on the 0-goals margin"

### 2026-12-11 · Jagiellonia Bialystok 2-2 Crystal Palace (UEFA Europa League)

`night_owl_2026-12-11_espn:401915496` · 92 words before, 82 after

- cut: ", ultimately prevailing in a match defined by a 0-goals margin"

### 2026-12-11 · Levski Sofia 3-3 Lillestrom (UEFA Europa League)

`night_owl_2026-12-11_espn:401915510` · 93 words before, 65 after

- cut: ", ultimately advancing with a 0-goals margin"
- cut: ", forcing the match into extra time"
- sentence cut: "Levski Sofia finally converted a late opportunity to seal the result after 120 minutes of play."

### 2026-12-12 · Cagliari 0-0 Venezia (Italian Serie A)

`night_owl_2026-12-12_espn:401874820` · 105 words before, 102 after

- cut (by hand, after reading): "and the win"

### 2026-12-12 · Manchester City 3-3 Chelsea (English Premier League)

`night_owl_2026-12-12_espn:401878742` · 131 words before, 72 after

- cut: "in extra time"
- sentence cut: "The 3–3 result handed City the win on away goals, a margin of 0 goals on the night but decisive."
- sentence cut: "City's tactical shift to direct passing bypassed Chelsea's midfield press in the final stages, while Chelsea's inability to sustain their intensity in both boxes—squandering chances at one end while conceding at the other—allowed City to advance."

### 2026-12-12 · Liverpool 0-0 Leeds United (English Premier League)

`night_owl_2026-12-12_espn:401878743` · 134 words before, 100 after

- first sentence replaced: "Liverpool secured a 0-goal margin victory over Leeds United in a goalless draw that turned on defensive discipline and pressing shape." → "Liverpool and Leeds United finished level, 0–0."
- sentence cut: "The 0-0 result means Liverpool advances on away-goals or aggregate advantage, depending on competition format, while Leeds depart without scoring."

### 2026-12-12 · Stevenage 1-1 Stockport County (English League One)

`night_owl_2026-12-12_espn:401880062` · 99 words before, 46 after

- first sentence replaced: "Stevenage won on a 0-goals margin after a 1-1 draw, the extra-time result turning on Stockport County's defensive shape in the closing stages of regulation." → "Stevenage and Stockport County finished level, 1–1."
- cut: ", forcing the fixture to extra time where Stevenage's pressing proved decisive"
- sentence cut: "Stevenage advanced despite the level scoreline, outworking Stockport's midfield when it mattered most in the secondary period."
- cut (by hand, after reading): "until the margins tightened in extended play"

### 2026-12-12 · Peterborough United 0-0 Barnsley (English League One)

`night_owl_2026-12-12_espn:401880063` · 102 words before, 51 after

- first sentence replaced: "Peterborough United claimed victory via penalty shootout after Barnsley held firm through ninety minutes of defending, neither side breaking through to establish an advantage in a one-goal-margin result decided by spot kicks." → "Peterborough United and Barnsley finished level, 0–0."
- sentence cut: "The penalty conversion disparity separated the sides when open play yielded no goals, awarding Peterborough advancement despite the scoreline remaining level across the full ninety minutes."

### 2026-12-12 · Wolverhampton Wanderers 1-1 Millwall (English League Championship)

`night_owl_2026-12-12_espn:401880089` · 93 words before, 36 after

- cut: ", but Wolverhampton advanced on away goals, holding a clean sheet through pressing that compressed Millwall's build-up into hurried clearances"
- cut: "in extra time"
- sentence cut: "Wolverhampton's away-goals advantage, earned by scoring first, proved the margin of a tactical stalemate where the team that controlled shape, not space, advanced."
- cut (by hand, after reading): "Wolverhampton's progression past Millwall turned on defensive shape in the second half."

### 2026-12-12 · Charlton Athletic 1-1 Swansea City (English League Championship)

`night_owl_2026-12-12_espn:401880097` · 93 words before, 69 after

- cut: "in regulation"
- first sentence replaced: "Charlton Athletic won a 1–1 draw on away goals, holding Swansea City to a 0-goal margin." → "Charlton Athletic and Swansea City finished level, 1–1."
- cut: "through extra time"
- cut: ", leaving the aggregate tied and Charlton advancing via the away-goals rule"

### 2026-12-12 · Crawley Town 2-2 Newport County (English League Two)

`night_owl_2026-12-12_espn:401881224` · 88 words before, 54 after

- cut: ", ultimately prevailing in the match with a 0-goals margin"
- sentence cut: "This result leaves Crawley Town with the win in a contest defined by defensive organization and the absence of a clean sheet for either side."

### 2026-12-12 · Levante 3-3 Alavés (Spanish LALIGA)

`night_owl_2026-12-12_espn:401882771` · 136 words before, 121 after

- cut: ", and the 0-goal margin delivered Levante the win via the away-goals rule or tiebreaker protocol"

### 2026-12-12 · Real Betis 1-1 Racing Santander (Spanish LALIGA)

`night_owl_2026-12-12_espn:401882775` · 125 words before, 75 after

- first sentence replaced: "Real Betis clinched a 0-goal margin victory despite finishing level at 1–1 after extra time against Racing Santander." → "Real Betis and Racing Santander finished level, 1–1."
- sentence cut: "The draw forced the decisive penalty sequence, where Betis's composure in the shootout converted where Santander faltered."
- cut: "through extra time"
- sentence cut: "For Betis, the victory preserves their position despite not earning three points on the scoreboard."
- cut (by hand, after reading): ", leaving the outcome to spot-kicks"

### 2026-12-12 · Borussia Mönchengladbach 2-2 Eintracht Frankfurt (German Bundesliga)

`night_owl_2026-12-12_espn:401884705` · 110 words before, 71 after

- cut from the end of a sentence: "that advanced them on the 0-goal margin, a result decided by defensive structure rather than attacking efficiency" (kept: "Borussia Mönchengladbach secured a 2–2 draw at Frankfurt.")
- sentence cut: "The 0-goal margin means the tie itself advanced Mönchengladbach, suggesting a prior first-leg advantage or an away-goals rule applied to extra time."

### 2026-12-13 · Internazionale 3-3 Torino (Italian Serie A)

`night_owl_2026-12-13_espn:401874766` · 111 words before, 98 after

- cut: ", with Internazionale advancing on the away-goals rule or penalty kicks"
- cut: "after extra time"

### 2026-12-13 · Cagliari 0-0 Venezia (Italian Serie A)

`night_owl_2026-12-13_espn:401874820` · 118 words before, 107 after

- first sentence replaced: "Cagliari's defensive structure held firm through ninety minutes to secure a 0-goal margin victory via clean sheet." → "Cagliari and Venezia finished level, 0–0."

### 2026-12-13 · Sunderland 2-2 Nottingham Forest (English Premier League)

`night_owl_2026-12-13_espn:401878741` · 132 words before, 92 after

- first sentence replaced: "Sunderland's victory on a 0-goals margin came down to Forest's inability to convert attacking pressure into a clean sheet." → "Sunderland and Nottingham Forest finished level, 2–2."
- sentence cut: "The 2–2 draw forced extra time, where Sunderland's defensive shape held firm enough to advance."
- cut: "in extra time"
- sentence cut: "Sunderland advances on 0-goals margin after the full 120 minutes."

### 2026-12-13 · Manchester City 3-3 Chelsea (English Premier League)

`night_owl_2026-12-13_espn:401878742` · 92 words before, 64 after

- first sentence replaced: "Manchester City won a 0-goal margin thriller after Chelsea forced extra time at 3-3." → "Manchester City and Chelsea finished level, 3–3."
- cut: "through the extra period"
- cut: "in extra time"
- sentence cut: "The draw through 90 minutes set up a knockout scenario that Manchester City resolved."

### 2026-12-13 · Liverpool 0-0 Leeds United (English Premier League)

`night_owl_2026-12-13_espn:401878743` · 99 words before, 69 after

- cut: "that advanced them on away goals"
- cut (by hand, after reading): "The 0-0 result meant Liverpool's clean sheet stood as the difference, earning them progression despite failing to convert their positional advantage into a goal."

### 2026-12-13 · Stevenage 1-1 Stockport County (English League One)

`night_owl_2026-12-13_espn:401880062` · 123 words before, 104 after

- cut from the end of a sentence: "in a 0-goal margin victory decided by the away-goals rule or penalty shootout structure inherent to the fixture format" (kept: "Stevenage secured a 1–1 draw away at Stockport County.")

### 2026-12-13 · Peterborough United 0-0 Barnsley (English League One)

`night_owl_2026-12-13_espn:401880063` · 98 words before, 73 after

- cut from the end of a sentence: ", advancing via the away-goals rule in a 0-goal margin result" (kept: "Peterborough United secured a goalless draw away at Barnsley.")
- cut (by hand, after reading): "The result moved Peterborough forward despite generating no goals across 90 minutes of tactical caution."

### 2026-12-13 · Wolverhampton Wanderers 1-1 Millwall (English League Championship)

`night_owl_2026-12-13_espn:401880089` · 107 words before, 63 after

- first sentence replaced: "Wolverhampton Wanderers advanced on away goals after a 1–1 draw at Millwall, a 0-goal margin decided by tactical pressing rather than attacking volume." → "Wolverhampton Wanderers and Millwall finished level, 1–1."
- cut: "through extra time"
- sentence cut: "Wolverhampton's away-goal advantage—earned from first-leg setup—proved the difference where the scoreline alone could not."
- cut from the end of a sentence: ", but structural defensive execution and home-field disadvantage tilted advancement toward Wolves" (kept: "Both teams finished level on the night.")

### 2026-12-13 · Charlton Athletic 1-1 Swansea City (English League Championship)

`night_owl_2026-12-13_espn:401880097` · 125 words before, 104 after

- first sentence replaced: "Charlton Athletic won a one-goal thriller after Swansea City failed to convert chances into a second-half breakthrough." → "Charlton Athletic and Swansea City finished level, 1–1."
- sentence cut: "Charlton advances on the 0-goal margin despite identical scoring across ninety minutes."

### 2026-12-13 · Doncaster Rovers 1-1 Bromley (English League One)

`night_owl_2026-12-13_espn:401880704` · 86 words before, 71 after

- cut from the end of a sentence: "that advanced Doncaster on away goals" (kept: "Doncaster Rovers drew level after falling behind, holding Bromley to a 1–1 tie.")
- sentence cut: "The 0-goal margin means extra time decided the winner."

### 2026-12-13 · Levante 3-3 Alavés (Spanish LALIGA)

`night_owl_2026-12-13_espn:401882771` · 97 words before, 63 after

- first sentence replaced: "Levante's penalty conversion proved the margin in a 3–3 draw that awarded the hosts the win via the away-goals rule." → "Levante and Alavés finished level, 3–3."
- cut: "required to advance"
- cut: "The 0-goal advantage handed to Levante despite level scoreline underscores how tournament structure rewarded their away performance;"

### 2026-12-13 · Deportivo 1-1 Athletic Club (Spanish LALIGA)

`night_owl_2026-12-13_espn:401882774` · 103 words before, 78 after

- cut: ", with Deportivo advancing on away goals or penalty kicks"
- sentence cut: "The 0-goal margin means extra time proved decisive; Deportivo's composure in that period carried them through."

### 2026-12-13 · Real Betis 1-1 Racing Santander (Spanish LALIGA)

`night_owl_2026-12-13_espn:401882775` · 105 words before, 41 after

- cut from the end of a sentence: ", then won the match on whatever tiebreaker governed the encounter" (kept: "Real Betis held Racing Santander to a 1–1 draw at home.")
- cut: "in extra time"
- sentence cut: "The 0-goal margin between final regulation and the decisive moment suggests one side converted where the other could not—likely a penalty shootout or away-goals rule applied."
- sentence cut: "The draw through ninety minutes meant extra time altered tactical shape; whichever side pressed higher in the additional period created the opening that decided it."

### 2026-12-13 · Atlético Madrid 2-2 Valencia (Spanish LALIGA)

`night_owl_2026-12-13_espn:401882776` · 106 words before, 53 after

- first sentence replaced: "Atlético Madrid won a 0-goal margin after a 2–2 draw with Valencia, advancing via extra time." → "Atlético Madrid and Valencia finished level, 2–2."
- sentence cut: "Extra time shifted momentum as fatigue eroded Valencia's shape, allowing Atlético to convert a late chance and secure progression."
- sentence cut: "The 2–2 scoreline masked a tactical battle won not by attacking brilliance but by one team's superior conditioning and pressing recovery once conventional time expired."

### 2026-12-13 · Borussia Mönchengladbach 2-2 Eintracht Frankfurt (German Bundesliga)

`night_owl_2026-12-13_espn:401884705` · 113 words before, 77 after

- cut from the end of a sentence: "that advanced them past Frankfurt on away-goals, a result decided by Frankfurt's failure to press effectively after conceding early" (kept: "Borussia Mönchengladbach secured a 2-2 draw.")
- sentence cut: "Away-goals advancement in a one-goal draw hinges entirely on first-half tempo—Frankfurt never recovered from Gladbach's initial intensity."

### 2026-12-14 · Internazionale 3-3 Torino (Italian Serie A)

`night_owl_2026-12-14_espn:401874766` · 107 words before, 80 after

- first sentence replaced: "Internazionale won a 0-goal-margin thriller at Torino after a draw settled by their superior pressing in the final stretch." → "Internazionale and Torino finished level, 3–3."
- cut: ", but Internazionale advanced via the away-goals rule, forcing Torino to chase from behind throughout"

### 2026-12-14 · Sunderland 2-2 Nottingham Forest (English Premier League)

`night_owl_2026-12-14_espn:401878741` · 119 words before, 40 after

- first sentence replaced: "Sunderland's extra-time winner flipped a match that ended level after 90 minutes." → "Sunderland and Nottingham Forest finished level, 2–2."
- sentence cut: "The 0-goal margin meant both sides remained level through regulation, yet Sunderland's ability to convert in extra time separated a draw from three points."
- cut (by hand, after reading): "but surrendered the decisive goal in the added period"
- cut (by hand, after reading): "The away side's failure to close the game in normal time proved costly—Forest could not hold their defensive line through stoppage, and Sunderland capitalized."
- cut (by hand, after reading): "A 2–2 regulation scoreline masked the tactical gap that emerged once the match stretched beyond 90 minutes."

### 2026-12-14 · Atlético Madrid 2-2 Valencia (Spanish LALIGA)

`night_owl_2026-12-14_espn:401882776` · 108 words before, 76 after

- first sentence replaced: "Atlético Madrid's ability to withstand Valencia's late pressing secured a 0-goal margin victory in a match that finished level at two goals apiece." → "Atlético Madrid and Valencia finished level, 2–2."
- sentence cut: "The draw forced extra time, where Atlético's defensive shape held firm against sustained Valencia attacking play."

### 2026-12-15 · Barnsley 1-1 Milton Keynes Dons (English League One)

`night_owl_2026-12-15_espn:401880825` · 109 words before, 49 after

- first sentence replaced: "Barnsley advanced past Milton Keynes Dons via penalty kicks after a goalless draw forced the match to extra time, where neither side found the net." → "Barnsley and Milton Keynes Dons finished level, 1–1."
- sentence cut: "Milton Keynes managed to keep a clean sheet across regulation and extra time, but Barnsley's defensive organization held firm under sustained pressure."
- sentence cut: "Barnsley's penalty conversion in the shootout separated two evenly matched opponents who created few scoring opportunities across ninety minutes and beyond."

### 2026-12-16 · Barnsley 1-1 Milton Keynes Dons (English League One)

`night_owl_2026-12-16_espn:401880825` · 98 words before, 59 after

- first sentence replaced: "Barnsley advanced via penalty shootout after a one-goal stalemate left both sides unable to break the defensive shape." → "Barnsley and Milton Keynes Dons finished level, 1–1."
- cut: "The draw forced extra time, where neither team generated clear-cut chances;"
- sentence cut: "The penalty sequence decided it, with Barnsley converting their spot kicks while MK Dons faltered from the mark."

### 2026-12-18 · Crewe Alexandra 1-1 Salford City (English League Two)

`night_owl_2026-12-18_espn:401881214` · 101 words before, 64 after

- cut: "through extra time"
- first sentence replaced: "Crewe Alexandra won on penalty kicks after Salford City and Crewe drew 1–1, a 0-goal margin that sent the tie to a shootout." → "Crewe Alexandra and Salford City finished level, 1–1."
- cut: "through extra time"
- cut: "and extra time"
- cut (by hand, after reading): "Crewe converted their penalties while Salford faltered, securing passage where regulation could not."

### 2026-12-18 · FC Midtjylland 0-0 Hajduk Split (UEFA Conference League)

`night_owl_2026-12-18_espn:401915730` · 98 words before, 82 after

- cut (by hand, after reading): "that awarded the hosts the win"
- cut (by hand, after reading): ", and the clean sheet proved decisive in settling the tie"

### 2026-12-19 · AFC Bournemouth 1-1 Coventry City (English Premier League)

`night_owl_2026-12-19_espn:401878740` · 88 words before, 82 after

- cut from the end of a sentence: "to finalize a 0-goals margin victory" (kept: "AFC Bournemouth secured a 1–1 draw against Coventry City.")

### 2026-12-19 · Wigan Athletic 1-1 Peterborough United (English League One)

`night_owl_2026-12-19_espn:401880051` · 89 words before, 78 after

- first sentence replaced: "Wigan Athletic secured a 1-0 margin victory over Peterborough United tonight after the match ended in a 1-1 draw." → "Wigan Athletic and Peterborough United finished level, 1–1."

### 2026-12-19 · Sheffield Wednesday 1-1 Luton Town (English League One)

`night_owl_2026-12-19_espn:401880053` · 93 words before, 83 after

- cut: ", resulting in a 0-goal margin that favored the home side"

### 2026-12-19 · Plymouth Argyle 2-2 Mansfield Town (English League One)

`night_owl_2026-12-19_espn:401880055` · 92 words before, 86 after

- cut: ", ultimately prevailing by a 0-goals margin"

### 2026-12-19 · Swansea City 1-1 Preston North End (English League Championship)

`night_owl_2026-12-19_espn:401880080` · 91 words before, 85 after

- cut: ", ultimately prevailing by a 0-goals margin"

### 2026-12-19 · Millwall 1-1 Charlton Athletic (English League Championship)

`night_owl_2026-12-19_espn:401880083` · 91 words before, 85 after

- cut: ", ultimately prevailing with a 0-goals margin"

### 2026-12-19 · Derby County 1-1 Lincoln City (English League Championship)

`night_owl_2026-12-19_espn:401880085` · 89 words before, 79 after

- cut: ", ultimately prevailing by a 0-goals margin"
- cut (by hand, after reading): "to earn the win"

### 2026-12-19 · Mainz 2-2 FC Cologne (German Bundesliga)

`night_owl_2026-12-19_espn:401884695` · 91 words before, 79 after

- cut: ", resulting in a 0-goals margin that favored Mainz in the final standing"

### 2026-12-20 · AFC Bournemouth 1-1 Coventry City (English Premier League)

`night_owl_2026-12-20_espn:401878740` · 89 words before, 83 after

- cut: "before ultimately prevailing in the fixture"

### 2026-12-20 · Sheffield Wednesday 1-1 Luton Town (English League One)

`night_owl_2026-12-20_espn:401880053` · 93 words before, 83 after

- cut: ", resulting in a 0-goal margin that favored the home side"

### 2026-12-20 · Plymouth Argyle 2-2 Mansfield Town (English League One)

`night_owl_2026-12-20_espn:401880055` · 92 words before, 84 after

- cut: ", ultimately claiming the win by a 0-goals margin"

### 2026-12-20 · Swansea City 1-1 Preston North End (English League Championship)

`night_owl_2026-12-20_espn:401880080` · 92 words before, 84 after

- cut (by hand, after reading): ", ultimately earning the win through a 0-goals margin"

### 2026-12-20 · Millwall 1-1 Charlton Athletic (English League Championship)

`night_owl_2026-12-20_espn:401880083` · 90 words before, 84 after

- cut: ", ultimately prevailing with a 0-goals margin"

### 2026-12-20 · Derby County 1-1 Lincoln City (English League Championship)

`night_owl_2026-12-20_espn:401880085` · 88 words before, 79 after

- cut: ", resulting in a 0-goals margin that favored Derby County"

### 2026-12-20 · Burnley 3-3 Stoke City (English League Championship)

`night_owl_2026-12-20_espn:401880086` · 92 words before, 84 after

- cut: ", resulting in a 0-goals margin that favored Burnley"

### 2026-12-20 · SV Elversberg 1-1 Hamburg SV (German Bundesliga)

`night_owl_2026-12-20_espn:401884692` · 92 words before, 86 after

- cut: ", ultimately prevailing by a 0-goals margin"

### 2026-12-20 · Mainz 2-2 FC Cologne (German Bundesliga)

`night_owl_2026-12-20_espn:401884695` · 91 words before, 79 after

- cut: ", resulting in a 0-goals margin that favored Mainz in the final standing"

### 2026-12-21 · Sunderland 2-2 Crystal Palace (English Premier League)

`night_owl_2026-12-21_espn:401878738` · 91 words before, 83 after

- cut: ", resulting in a 0-goals margin that favored Sunderland"

### 2026-12-26 · Hull City 1-1 Liverpool (English Premier League)

`night_owl_2026-12-26_espn:401878733` · 90 words before, 81 after

- cut: ", resulting in a 0-goal margin that favored the hosts"

### 2026-12-26 · Burton Albion 1-1 Sheffield Wednesday (English League One)

`night_owl_2026-12-26_espn:401880048` · 90 words before, 81 after

- cut: ", resulting in a 0-goal margin that favored the hosts"

### 2026-12-26 · Preston North End 1-1 Derby County (English League Championship)

`night_owl_2026-12-26_espn:401880070` · 93 words before, 72 after

- first sentence replaced: "Preston North End secured a 1-goal victory over Derby County, turning the tide on a defensive lapse that left the visitors exposed." → "Preston North End and Derby County finished level, 1–1."
- cut: ", while Preston North End exits with the points"

### 2026-12-26 · Lincoln City 0-0 West Bromwich Albion (English League Championship)

`night_owl_2026-12-26_espn:401880072` · 91 words before, 85 after

- cut: ", ultimately prevailing with a 0-goals margin"

### 2026-12-26 · Cheltenham Town 1-1 Port Vale (English League Two)

`night_owl_2026-12-26_espn:401880698` · 92 words before, 85 after

- cut: ", ultimately prevailing in a 0-goals margin contest"

### 2026-12-27 · West Ham United 1-1 Norwich City (English League Championship)

`night_owl_2026-12-27_espn:401879679` · 93 words before, 58 after

- first sentence replaced: "West Ham United secured a 1-0 win over Norwich City in a match defined by defensive discipline rather than attacking flair." → "West Ham United and Norwich City finished level, 1–1."
- cut (by hand, after reading): "While the scoreline suggests a narrow contest, the tactical control displayed by the hosts ensured the result remained secure once the goal arrived."

### 2026-12-27 · Huddersfield Town 1-1 Blackpool (English League One)

`night_owl_2026-12-27_espn:401880046` · 88 words before, 80 after

- cut from the end of a sentence: ", resulting in a 0-goals margin for the victors" (kept: "Huddersfield Town secured a 1-1 draw against Blackpool.")

### 2026-12-27 · Burton Albion 1-1 Sheffield Wednesday (English League One)

`night_owl_2026-12-27_espn:401880048` · 87 words before, 77 after

- cut: ", resulting in a 0-goal margin that ultimately favored Burton Albion"

### 2026-12-27 · Preston North End 1-1 Derby County (English League Championship)

`night_owl_2026-12-27_espn:401880070` · 95 words before, 50 after

- first sentence replaced: "Preston North End secured a 1-goal victory over Derby County, turning the tide on a match that remained deadlocked until the final whistle." → "Preston North End and Derby County finished level, 1–1."
- cut (by hand, after reading): ", forcing errors that eventually yielded the decisive opening"
- cut (by hand, after reading): ", while Preston North End proves that defensive structure remains the most reliable path to three points in a league where margins are razor-thin"

### 2026-12-27 · Lincoln City 0-0 West Bromwich Albion (English League Championship)

`night_owl_2026-12-27_espn:401880072` · 91 words before, 81 after

- first sentence replaced: "Lincoln City secured a 0-goal margin victory tonight as West Bromwich Albion failed to break a disciplined defensive block." → "Lincoln City and West Bromwich Albion finished level, 0–0."

### 2026-12-27 · Cheltenham Town 1-1 Port Vale (English League Two)

`night_owl_2026-12-27_espn:401880698` · 90 words before, 83 after

- cut: ", ultimately prevailing in a 0-goals margin contest"

### 2026-12-29 · Wigan Athletic 1-1 Notts County (English League One)

`night_owl_2026-12-29_espn:401880028` · 92 words before, 86 after

- cut: ", ultimately prevailing by a 0-goal margin"

### 2026-12-29 · Stockport County 1-1 Huddersfield Town (English League One)

`night_owl_2026-12-29_espn:401880029` · 91 words before, 85 after

- cut: ", ultimately prevailing with a 0-goals margin"

### 2026-12-29 · Leyton Orient 1-1 Leicester City (English League One)

`night_owl_2026-12-29_espn:401880032` · 92 words before, 80 after

- cut: ", resulting in a 0-goals margin that favored Leyton Orient"
- cut: "in extra time"

### 2026-12-29 · Accrington Stanley 3-3 Rotherham United (English League Two)

`night_owl_2026-12-29_espn:401880688` · 88 words before, 78 after

- cut: ", resulting in a 0-goal margin that ultimately favored Accrington Stanley"
