# "Late-game leaks" in three stored write-ups: checked against the play-by-play (2027-01-02 UTC)

Date: 2027-01-02 (UTC), written 07:08 UTC. Scope: a check, no source change. Three stored texts were read and 20 games were read from
ESPN. **Nothing is written to the database and nothing is prepared for writing.** Result: no phrase is cut.

**HEAD progression:** none for source. This note is carried by one docs commit.

## Why

Open decision B3, as I put it to the owner on 2026-12-30: three stored write-ups say "late-game leaks" (two about Vegas, one about the
Clippers), and the feed field-tonight reads still serves them. My pick then: check the Clippers, then cut only the false phrases. Owner,
2027-01-01 (UTC): "B1-B5, picks approved."

The phrase comes from a team note that was labelled "Late-game leaks" until 2026-12-30 (`da8afbfed` renamed it "Close losses"). That note
reads final margins only (`src/gio-journalism.js`: "Only the final margin is read, so a sentence here never says how a game finished or
who led late"), so a writer given it had no way to know who led late. New texts are no longer given the old label.

## The three rows (read from the database 06:42 UTC, and from the live relay's day feed 06:49 UTC)

| row | type | what it says |
|---|---|---|
| `game_brief_NHL_NHL_2026-12-28_e401893012_2026-12-28` | game_brief, 66 words | "Another narrow defeat slipped away from Vegas, extending a frustrating pattern of late-game leaks that has haunted them for weeks." |
| `game_recap_nhl_nhl:2026020631` (Vegas won 5-2 at Chicago) | game_recap, 87 words | "proving that even a team prone to late-game leaks can keep things tidy when they need to" |
| `game_brief_NBA_NBA_2026-12-29_e401910213_2026-12-29` | game_brief, 70 words | "Another tight finish slipped away from the Clippers, extending an archived pattern of late-game leaks." |

No other stored brief holds the phrase (one query over `briefs`, 06:42 UTC).

## Method

The games are the archive's own (`regular_season_games`, 2026-10-01 to 2026-12-29, finished): every Clippers game decided by 6 points
or fewer and every Vegas game decided by one goal, the bars the note itself uses (`closeBar`: 6 for basketball, 1 for hockey). For each
loss, ESPN's game summary was read (`site.api.espn.com`, 06:45 and 07:04 UTC) and the score was followed play by play: did the team
lead at any time in the fourth quarter or overtime (basketball), or in the third period or overtime (hockey)? A shootout is not a lead.

## Clippers: the phrase holds

Seven close losses before the 2026-12-29 game, and that game.

| date (ET) | opponent | score | after three quarters | led in the fourth or overtime | largest such lead | last lead |
|---|---|---|---|---|---|---|
| 11-04 | Heat | 116-117 (OT) | led 87-78 | yes | 10 | 116-114, 3.3 s left in overtime |
| 11-27 | Pelicans | 104-105 | trailed 77-80 | no | | |
| 11-29 | at Warriors | 103-105 | led 84-80 | yes | 8 | 103-102, 56.6 s left |
| 12-02 | Timberwolves | 122-124 | led 99-92 | yes | 7 | 117-114, 1:59 left |
| 12-06 | at Timberwolves | 104-105 | trailed 77-80 | yes | 4 | 104-103, 17.1 s left |
| 12-13 | at Spurs | 106-111 (OT) | led 77-70 | yes | 10 | 102-101, 3:21 left in overtime |
| 12-27 | 76ers | 117-119 | trailed 85-89 | yes | 5 | 104-102, 5:01 left |
| 12-29 | at Pacers | 118-120 | led 97-80 | yes | 20 | 118-117, 16.1 s left |

They led in the fourth quarter or overtime in 6 of the 7 earlier close losses, and by 20 in the fourth quarter of the game the text is
about. Other words of that text ("thriller", which is on the banned list, "This 50-70 word snapshot", "when they met on 12-29",
"34 points", "32-16 surge") are outside this decision and were not checked.

## Vegas: overstated, not false

| date (ET) | opponent | score | after two periods | led in the third period or overtime |
|---|---|---|---|---|
| 10-02 | Ducks | 3-4 | trailed 0-4 | no |
| 10-24 | at Blue Jackets | 1-2 (OT) | level 1-1 | no |
| 11-02 | at Bruins | 2-3 (SO) | trailed 1-2 | no |
| 11-13 | Predators | 2-3 (SO) | led 2-1 | yes |
| 11-17 | Stars | 3-4 (OT) | led 1-0 | yes (3-1 with 7:17 left in the third) |
| 11-19 | Stars | 3-4 (SO) | level 2-2 | yes (3-2 until 3:02 left in the third) |
| 12-01 | at Kings | 3-4 (SO) | trailed 1-2 | no |
| 12-12 | at Maple Leafs | 3-4 (OT) | level 2-2 | no |
| 12-16 | Sharks | 3-4 (SO) | led 3-2 | yes |
| 12-18 | Islanders | 2-3 (OT) | trailed 0-1 | no |
| 12-26 | at Sharks | 3-4 (SO) | led 3-2 | yes |
| 12-28 | at Wild | 3-4 (OT) | trailed 1-3 | no |

Twelve one-goal losses. Vegas led in the third period in five of them, and eleven of the twelve were lost in overtime or a shootout.
Of the six in December, two were lost from a third-period lead: the same figure as the "2 of 6" I gave the owner on 2026-12-30 (whether
that count read these same six games was not re-checked). On 2026-12-30 I had read only those six; the six earlier ones, read today,
hold three more lost leads.

In the 2026-12-28 game, the one the first text is about, Vegas trailed 1-3 after two periods, drew level in the third and lost in
overtime. The text says so itself ("the visitors clawed back to force extra time"). Read strictly, that game lost no lead. Read the way
a game report is read, a team with five lost third-period leads and eleven losses after regulation in twelve one-goal defeats does have
a habit of losing games late.

## Result under the approved pick

"Cut only the false phrases": none of the three is false. The Clippers phrase is borne out game by game. The Vegas phrase overstates
what the play-by-play shows and is not made up. **No row is changed.**

If the owner wants the first Vegas text exact anyway, the smallest change is two words for two words, "late-game leaks" to "close
losses" (the note's own name since 2026-12-30): "Another narrow defeat slipped away from Vegas, extending a frustrating pattern of
close losses that has haunted them for weeks." That would be a stored-text change through `apply-recap-shot-corrections.yml` (a plan
file on main, a check run and an apply run on a runner), and it needs the owner's yes. Not recommended by me: the gain is small.

## Not verified

- Whether "slipped away" in the first text is fair for a game Vegas never led. It is left alone.
- Any other claim of the three texts.
- ESPN's play clock in the hockey summaries is read as time elapsed in the period: the listed times rise in play order within each
  period (10:27, 10:59, 12:43, 18:42, 19:55 in the third period of the 11-17 game). The two "left in the third" figures rest on that.
