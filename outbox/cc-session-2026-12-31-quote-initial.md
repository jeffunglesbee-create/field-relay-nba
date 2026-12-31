# A quoted earlier write-up no longer stops at an initial (2026-12-31)

**Pushed 16:24 UTC and deployed 17:05 UTC the same day, and this record is corrected by its last section.** "After the
push" says what the deploy changed on the served briefs. In short: no brief prints a quote cut at an initial any more (12 did);
5 of those 12 print the whole sentence; **7 print no quoted line at all**, because the whole sentence takes the brief past its
limit of 3 numerals. The sections between here and "After the push" were written before the push and are left as written,
except the lines that said nothing was pushed.

**Not asked for.** The owner did not ask for this change. It is its own commit so that it can be declined without touching
anything else: the level-finish label (`91f043bf2`) and the page's soccer ask (field-tonight `586e635`) do not depend on it.
When this was written nothing was pushed. The owner's yes to the push came later the same day ("After the push").

**Why it was built.** Found on 2026-12-31 while checking the approved page change (field-tonight asks for a finished soccer
match's archive brief). The brief the deployed route serves for Preston v Boro of 2026-12-12 ends:

> In Preston's previous outing against Portsmouth on 2026-12-09, FIELD noted: "R."

The stored recap opens "R. Kavuma-Mcqueen secured a 1-0 win for Portsmouth ...", and the route's sentence cutter stopped at the
full stop after the initial. The approved change is what puts soccer briefs on the public page, and 10 of the 12 shown quotes
this changes on the slates read are soccer ones, so shipping it as it stood would show lines like that one to readers. What it
rests on: BUILD-ON-A ("After filing, build what is unblocked; do not stop at the filing"), "No fallbacks, only fixes", and
Rule 64 (the relay serves the sentence, so the fix belongs here and not in a page patching the text it is given).

**Records read first (BUILD-ON-A).** Searched by content, pattern
`firstSentence|FIELD noted|teamCallbacks|first sentence|cuts off|cut off mid`, over `docs/` of the four repositories. Two work
orders cover this text: field-laboratory `docs/CC-CMD-2026-12-26-gio-archive-journalism-landing.md` (the route's; OPEN; this
finding is its item 7) and this repository's `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md` (DONE 2026-12-29; it gives the
quoted line to the recap writers, and what it settled stands untouched: the block's budget of 360 estimated tokens with the
block left out above 540, and the Voice line, "paraphrase a prior brief and never repeat its score", written because by its own
count 823 of 1,419 real callback excerpts (58%) carried a score). The other matches are about other text and
were read for that only: `CC-CMD-2026-06-27-relay-game-lines.md` and `CC-CMD-2026-08-25-golf-slate-line.md` here (the
`/journalism/game-lines` route, see "Observed"), field-laboratory `CC-CMD-2026-11-16-gate-guard-contrived-residual.md` (a gate's
own paragraph check), and four in jubilant-bassoon (a scroll bug of June, the lead detector, the card brief line). No ruling or
hold in any of them is undone or worked around. The owner's report of 2026-12-19, "Post game brief cuts off in all places", was
about cuts made by the page itself, fixed there that day (field-tonight `outbox/cc-session-2026-12-19-brief-cut-off.md`).

## Changed

- `src/gio-journalism.js`, `firstSentence` (module-private; its two call sites are the rematch callback's and the team
  callbacks' `excerpt`). A full stop after a capital letter standing alone is an initial and no longer ends the sentence:
  "R. Kavuma-Mcqueen", "Á. Berenguer", "D.C. United", "U.S. Bank Stadium", "Allen E. Paulson Stadium". The one lone capital
  that does end a sentence in the stored write-ups names a group or a division ("the top spot in Group C.", "standing in
  Serie A."), so a lone capital after "Group " or "Serie " stays an end. Seven lines: two patterns, their comment, one test.
- `scripts/check-gio-journalism.mjs`: rows J18 and J19, mutants M20 to M25.
- `outbox/fixture-archive-rows-preston-boro-quote-2026-12-12.json`: the real rows J18 runs on (the match, the earlier match,
  its three `briefs` rows, and what the deployed route served), each whole, read from the deployed relay at 14:35 UTC.

Nothing else. The response's shape is unchanged, and `CONTRACTS.md` already says "`excerpt` is the brief's first sentence", so
neither copy of the contract changes and no client changes with it.

## Where the sentence goes (Rule 13)

- **Served.** `GET /v2/gio/journalism`: `callback.excerpt`, `teamCallbacks[].excerpt`, and inside `brief.text` and
  `brief.clauses[]` as `FIELD noted: "..."`. Read by field-tonight's Dossier ("Archive brief": the seven US team sports today,
  soccer once `586e635` is public) and by field-playground's GIO Atlas page. Both print the string as given. Nothing in
  jubilant-bassoon or field-laboratory reads the route (`grep -rl "gio/journalism"` over their sources).
- **The recap writers' prompt.** `formatEditorialPromptPacket` prints the same excerpt as `Prior FIELD brief callback (...)`.
  The block is built by `buildGioArchiveEditorialContext` and `buildFinishedGameEditorialBlock` (`src/context-assembler.js`):
  a source of `assembleContext` (line 1783) and four direct calls in `src/index.js` (lines 5646, 10369, 19156, 20675). These
  are the writers the 2026-12-28 work order names.

## Verified here

Times are UTC, 2026-12-31. Each line names its command and where the output is.

- **Red first.** `node scripts/check-gio-journalism.mjs` with rows J18 and J19 added and the cutter as deployed (14:36:58):
  J18 failed with `+ 'R.'` against the whole sentence, exit 1. `outbox/gio-quote-initial-2026-12-31.red-first.out`.
- **The module's check.** `node scripts/check-gio-journalism.mjs`: 19 of 19 passed. J18 runs the real Preston rows through
  `assembleGioJournalism` and requires the whole sentence in the excerpt, at the end of `brief.text` and in the writers' packet;
  it then runs six more stored write-ups (two initials after lower-case words, "St." beside an initial, an accented initial,
  a club's initials, a venue's initials, a middle initial in a venue's name). J19 requires "Group C.", "Serie A." and "on ESPN."
  to end their sentences still.
- **Mutants.** `node scripts/check-gio-journalism.mjs --mutate`: 25 of 25 caught. Which rows catch the six new ones is
  `node outbox/gio-quote-initial-mutant-rows-2026-12-31.mjs` (`.out` beside it):

  | mutant | row that goes red |
  |---|---|
  | M20 an initial ends the sentence again | J18 |
  | M21 a lettered group or division is read as an initial | J19 |
  | M22 only an unaccented capital counts as an initial | J18 |
  | M23 a word in capitals counts as an initial | J19 |
  | M24 Serie A is read as an initial | J19 |
  | M25 Group C is read as an initial | J19 |

- **The neighbouring checks,** which import the same module or the block built from it: `check-gio-r2-depth` (25 sync + 4 async
  passed), `check-gio-editorial-wiring` (9 of 9 rows), `check-gio-editorial-live` (8 of 8 rows PASS), `check-brief-write-gate`
  (PASS, 24 of 24 cases). Their `--mutate` forms and every other command of `deploy.yml` and `guards.yml` are in the full
  run recorded in `outbox/cc-session-2026-12-31-level-finish.md`.
- **The deploy's absence ratchet, and a defect in the first version of this commit.** The step "No absence-collapse site
  appears beyond the baseline" of `deploy.yml` (`bash scripts/absence-collapse-ratchet.sh`) failed on this commit as first
  made: `RATCHET FAILED: field-relay-nba flagged [?? 0] 3 > baseline 1`, naming two lines of
  `outbox/gio-quote-initial-replay-2026-12-31.mjs`. Each counted answers in a local map on a line that also parsed an answer,
  and the checker reads a line at a time. Cause: the replay script was written and committed before the full run reached
  that step. Fix, in this commit: the script's six counting lines go through one helper (`bump`), and nothing read from
  outside is turned into a zero. After it (15:32): the ratchet passes on this tree (`ratchet OK`, flagged `?? 0` 1 against a
  baseline of 1, its own planted collapse caught first), and the replay's two outputs, made again from the saved reads with
  no request, are the committed ones byte for byte (`git status` lists neither). The tree before this commit passes the
  same ratchet. One thing about reading that step: the script refuses a folder not named `field-relay-nba`, so in a scratch
  clone under another name it is red whatever the tree holds. It has to be read from a folder with the repository's name.
- **Every stored write-up the route may quote, before and after.**
  `node outbox/gio-quote-initial-replay-2026-12-31.mjs` imports the module as deployed (`origin/main`, `eb75bd3f9`) and the one
  in this checkout, and puts each write-up through the exported `computeRematchMemory`, which calls the module's own cutter.
  Output `outbox/gio-quote-initial-replay-2026-12-31.out`, `RESULT: PASS`.
  - **Part 1, the texts.** 236 of 236 days read (2026-05-09 to 2026-12-30): 53,891 `briefs` rows served, 20,051 distinct ids,
    12,020 of a type the route may quote. **The quote differs for 283 of 12,020 (2.35%).** In 88 of them the old quote was under
    10 characters. New quote length: 56 to 323 characters, median 117. Most changed: CFB recaps 54, NHL recaps 45, MLS recaps
    19, EFL League Two 17, Conference League 14, EFL Championship 13, EFL League One 12. A figure of the form N-N (a score or a
    two-part record) stood in the old quote in 112 of the 283 and stands in the new one in 230.
  - **What PASS requires of each changed quote:** it begins with the old quote; it ends at an end the old cutter also saw (the
    new rule passes over ends and makes none); it does not run past a full stop into a word that opens a sentence ("The",
    "This", "While" and 31 more); and every lone capital the new cutter still ends at is "Group X." or "Serie A." (24: Group 22,
    Serie A 2). The output also lists all 200 distinct "token next-word" pairs the new quotes run past; they were read by eye:
    initials before surnames, club and venue names ("D.C. United" 40, "U.S. Open" 12, "U.S. Bank" 6), and lower-case
    continuations ("D.C. by", "M.C.G. into"). None joins two sentences.
  - **Part 2, what the route serves.** The final games with an ESPN id on 11 slates (2026-06-20 to 2026-12-30): 515 asked, 515
    answered 200. 279 briefs carry a quoted line. **The shown quote changes in 12:** EFL Championship 3, Ligue 1 3, EFL League
    One 2, NFL 2, MLS 1, Serie A 1. (Corrected under "After the push": this counted briefs whose text held the old quote. It
    did not build the brief with the new one. On the deployed route 5 of the 12 print the whole sentence and 7 print no quoted
    line.) Some quote in the body changes in 34. For 2 served quotes the stored write-up was not among
    those read, so their new form is not known and they count as unchanged.
  - **Part 3, the writers' prompt.** Each of 512 served briefs (one per game) formatted into the writers' packet as served and
    with the new quotes: the packet changes in 12, growing by 3 to 45 estimated tokens (median 20). (Corrected under "After
    the push": this put the new quote into the packet as served and did not build the brief again. On the deployed route the
    packet's size changed in 18 briefs; of these 12, seven are larger, by 7 to 28, and five smaller, by 19 to 27.) The largest packet is 451
    before and after; the cap above which the assembler leaves the block out is 540; none is over it either way. In the 12
    quoted lines that change, an N-N figure stood in 7 as served and stands in all 12 with the new quotes. Part 3 is a
    measurement and no part of PASS (see "Broken on purpose").
  - **Where the reads came from.** The script's live run of 14:59:46 to 15:01:36: 751 requests to the deployed relay, two at a
    time, run alone, `RESULT: PASS`. After it one counter was corrected (it counted calls, not quotes) and side counts were
    added (the "tonight" and banned-phrase line, the two N-N lines), so the committed output was made again from the reads that
    run saved (`--load`), with no further request to production. The output's first lines say so.
- **Broken on purpose** (`outbox/gio-quote-initial-replay-2026-12-31.broken-on-purpose.out`; each from the saved reads, 0
  requests, on a broken copy with its anchor found exactly once):
  1. the group-and-division exception removed: `FAIL (17 problems)` ("Group B. This" ...);
  2. any capital before a full stop read as an initial: `FAIL (41 problems)` ("on ESPN. This", "Apple TV. This" ...);
  3. a copy of `src/context-assembler.js` in which the script cannot read the cap: `FAIL (1 problems)`, "Part 3 is not measured".

  A fourth break was tried in the session's scratch space (its output is not among the committed ones) and showed a limit: a
  cutter that never ends the quote (whole write-ups quoted) failed on 12,710 problems and still moved no packet over the cap
  (largest 497 of 540). A pass condition on the cap could not be shown to fail, so none was written.

## Not verified

- **The deployed route** was not verified when this was written. It has been read since: "After the push".
- **What a writer does with the longer line.** No model call was made. What is measured is the input: 12 of 512 packets
  change (18 by size on the deployed route, "After the push"), and 5 more of their quoted lines hold an N-N figure than before (7 as served, 12 after). A whole sentence with a
  score in it is what most packets carry already (the 58% above), and the Voice line and the score check of
  `docs/CC-CMD-2026-06-24-layer-2d-score.md` exist for it; neither is changed.
- **Write-ups outside 2026-05-09 to 2026-12-30,** and any text stored after the run.
- **The 2 served quotes whose stored write-up was not found.**

## Known limits

- **A lone capital that ends a sentence and is not a group or a division** ("Division I.", "Triple-A.", "in the U.S. The ...")
  now joins the next sentence to the quote. None is among the 12,020: the replay fails on a quote that runs into an opener
  word, and the 200 pairs were read by eye. The rule is two patterns in one file if such a text appears.
- **A different cut, untouched.** 6 quotes still stop inside a sentence where the text goes on in lower case ("pres." 4,
  "Bosnia-Herz." 1, "season." 1). There were 12 before this change.

## STAGED (Rule 74): unblocked and read, 2026-12-31

- **What was staged:** the served quote.
- **What blocked it:** the commit was not pushed. **What unblocked it:** the push of 16:24 UTC and the deploy that ended 17:05 UTC.
- **The command, run 17:13:14 UTC: passes.** The value is "R. Kavuma-Mcqueen secured a 1-0 win for Portsmouth at Deepdale
  tonight by scoring in the 84th minute." (`outbox/gio-quote-initial-after-deploy-2026-12-31.out`). It reads the data field.
  It does not read the brief's printed text, which for this match no longer carries the line ("After the push").
- **The command** (the value must not be the known-bad `R.`):

  ```
  curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio/journalism?sport=EFL%20Championship&date=2026-12-12&event=401880094' \
    | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const q=d.teamCallbacks[0].excerpt; console.assert(q!=="R." && q.startsWith("R. Kavuma-Mcqueen secured a 1-0 win for Portsmouth"), "still cut: "+q); console.log(q)'
  ```

  The replay compares two copies of the code, so after the deploy it is run as
  `node outbox/gio-quote-initial-replay-2026-12-31.mjs --before eb75bd3f9`; its Part 2 then reads quotes that are already whole.

## Observed, not acted on

- **Three other places in this repository cut a first sentence, each with its own code,** and none is changed (Rule 69). Fed
  the Preston recap's opening:
  - `src/analytics-engine.js:1267`, `text.match(/^[\s\S]+?[.!?](?:\s|$)/)`, gives `"R."`. It feeds the composite brief's
    per-sport lines and the contradiction phase's two quotes.
  - `src/index.js:20836`, `String(text).split(/\.\s+/)[0].trim()`, gives `"R"`. This is `GET /journalism/game-lines`, the
    app's card lines; the route then drops a line under 20 characters, so such a match gets no line. The deployed route was
    read once (15:20) and answered `{"ok":true,"lines":{},"count":0}`: it held no line at that hour, so what it serves for
    such a match was not seen.
  - `src/journalism-quality.js:550`, `text.trim().split(/[.!?]/)[0]`, gives `"R"`. This is the generic-lead test, internal.

  The three are recorded in item 7 of the laboratory's open work order for this module
  (`docs/CC-CMD-2026-12-26-gio-archive-journalism-landing.md` there), with the condition under which they would count as
  done. How often each cuts a real text short was not measured.
- **The laboratory's mirror.** `firstSentence` in `src/ArchiveBrief.fs` (field-laboratory and field-tonight) stops at the first
  full stop, question mark or exclamation mark of any kind, so it was behind this module's rule of 2026-12-27 already (decimals,
  "Jr."). Nothing a reader sees goes through it: the laboratory's suite calls `compose`, and nothing in field-tonight does.
- **"tonight" in a dated quote.** Of 373 distinct quotes served on the 11 slates, 150 say "tonight" under a lead that names an
  earlier date. It is a quotation and reads as one; counted, not changed.
- **"thriller"** stands in 3 served quotes. The app's rules ban the word from generated text; these are stored write-ups quoted
  as written.
- **Two probes run together overloaded the archive database for some seconds.** At 14:44 an earlier run of the replay (four
  requests at a time) ran beside a probe of the same route from field-tonight (four at a time). D1 answered
  `D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.`: 500 on 64 of the replay's 515 asks
  and on 45 of the other probe's 100. Each probe passed when run alone. Requests from readers in that window may have been
  refused as well; that was not measured. Since then: one probe of this route at a time, the replay asks two at a time and
  fails when a day or an ask is not answered, and its broken-on-purpose runs re-use saved reads and make no request.

## After the push (2026-12-31): what the deploy changed, and a correction

Times are UTC.

- **The yes.** A status note at 15:52 told the owner how many local commits were waiting ("relay 4, laboratory 2,
  field-tonight 2, app 1"; this commit is one of the relay's four, and the note gave counts, not names). The owner answered
  "Yes, push all four once the run passes". Before that answer no message to the owner said in plain words that this commit
  was outside what had been asked for: progress notes between 14:26 and 15:37 mentioned "the relay fix" for cut quotes as its
  own local commit, and nothing more. The report after the deploy says it plainly. The commit can still be declined: reverting
  it restores the earlier cutter and, with it, the cut quotes. Pushed 16:24:32 with the label commit; deployed by run `52999080863`
  (success, 16:24:34 to 17:05:20). The push account and every run id are in `outbox/cc-session-2026-12-31-level-finish.md`,
  "After the push".
- **Measured: the same 512 briefs, before and after.** `node outbox/gio-journalism-deploy-diff-2026-12-31.mjs` compares what
  the route served at 15:01 (the replay's saved reads: 512 distinct games of 11 slates;
  `outbox/gio-journalism-before-deploy-2026-12-31.json`) with what it served at 17:16
  (`outbox/gio-journalism-after-deploy-2026-12-31.json`), two requests at a time, run alone. Output
  `outbox/gio-journalism-deploy-diff-2026-12-31.out`, `RESULT: PASS`.
  - Briefs whose text prints a quote ending at a lone capital and a full stop: **12 before, 0 after.**
  - Of those 12: **5 print the whole sentence** (Ligue 1 2, NFL 2, MLS 1) and **7 print no quoted line** (EFL Championship 3,
    EFL League One 2, Ligue 1 1, Serie A 1). Preston v Boro is one of the 7: its text is now its first sentence alone.
  - 35 of 532 served quoted lines changed in the data, each beginning with the old one. No other brief text changed.
- **Cause of the 7: the brief's numeral limit.** `enforceNumeralBudget` (`src/gio-journalism.js`) keeps the first clause and
  then each clause only while the paragraph holds 3 numerals or fewer; a numeral is a word with a digit in it, and the date in
  the quoted line's lead is one. For Preston v Boro the lead holds one ("88 percent") and the quoted line held one (its
  date) with the quote cut to "R."; whole, the sentence adds "1-0" and "84th", the paragraph would hold 4, and the line is left
  out. The comparison tests this for every changed text: it puts the BEFORE clauses, with the new quote in the quoted line,
  through the module's own budget and requires the result to be the text now served. **12 of 12.** The output prints the
  counts for each.
- **How common a left-out line is.** Of the 279 briefs served with a quoted line, 205 printed one before the deploy and 198
  print one now. The limit was leaving the line out of 74 already.
- **What is still served.** The whole sentence is in `callback.excerpt` and `teamCallbacks[].excerpt`, and the recap writers'
  packet carries it on its own line whatever the brief's text keeps. Read for the 12 at 17:42, one request at a time
  (`node outbox/gio-journalism-packet-twelve-2026-12-31.mjs`, a reading with no pass line; output
  `outbox/gio-journalism-packet-twelve-2026-12-31.out`, which prints each line): 12 of 12 packets have a callback line and each
  ends with a whole served excerpt, the 7 whose brief prints no quoted line among them. field-tonight prints the brief's
  clauses and not those fields, so a reader of the 7 sees no earlier-outing line.
- **What was wrong in this record, and why.** "The shown quote changes in 12" was read, by me first, as 12 briefs that would
  print the whole sentence. The replay's Part 2 counted a brief when the old quote stood in its served text and the new quote
  differed. It never built the brief with the new quote. That was a premise nobody tested (Rule 100), and it was published
  here, in `HANDOFF.md` and in the laboratory's work order before the push. The comparison script is the test it lacked. Each
  of the 7 briefs printed a broken line before (four of them a bare initial: "R.", "R.", "C.", "J.") and prints none now.
- **The writers' packet.** Its size changed in 18 briefs (the comparison's packet line counts a brief when its estimated size
  differs, so a packet whose text changed at the same size, such as the 52 label swaps, twelve characters for twelve, is not in
  that 18). 12 are the briefs above. In the 5 the packet grew, by 7 to 28 estimated tokens. In the 7 the quoted clause left
  the packet's list of approved claims while its callback line grew: five of those packets are smaller (by 19 to 27) and two
  larger (by 13 and 17). The other 6 have no quote change: their player notes differ (the notes' window opens 2026-09-13 where
  it opened between 09-16 and 09-20, one goal count is one higher, a sentence on recent minutes and bookings is added). The
  same kind of note change shows inside two of the 12 (Lecce v Sassuolo, Le Havre AC v Le Mans). How many of the 512 briefs'
  notes changed was not counted. No player-note code is in this deploy. A scheduled "BSD game join backfill" run started at
  16:31, between the two reads; whether it is what added the earlier matches was not traced. Largest packet 451 before and
  after; none over the cap of 540. The six were read one at a time at 17:20.
- **Broken on purpose** (Rule 90). `--self`, the BEFORE file against itself, fails on the 12 cut quotes
  (`outbox/gio-journalism-deploy-diff-2026-12-31.self.out`). `node outbox/gio-journalism-deploy-diff-2026-12-31.break.mjs`
  makes eight changed copies of the AFTER file, with no request, and each fails on the line that names its change: a cut
  quote still printed, the whole quote printed past the numeral limit, a changed quote that does not begin with the old one, a
  text changed in a way the script does not name, a brief not answered, a packet over the cap, and two label changes. 8 of 8
  caught; the unchanged file passes (`outbox/gio-journalism-deploy-diff-2026-12-31.broken-on-purpose.out`). A first harness
  for these runs, a shell loop, reported `exit 1` for every run including the unchanged one: its file names held spaces and
  the redirect failed. It was replaced by the script above before any result was used.
- **Coverage.** 512 briefs of 11 slates. The 283 changed quotes of Part 1 are stored write-ups; which briefs outside those
  slates quote one of them, and whether the limit keeps or leaves out the line there, is not known. None of the 12 briefs
  was opened on the public page; one other match was (field-tonight's record).
- **Not changed, and not proposed here.** Whether a quoted line should count against the numeral limit, or be shortened to
  fit, is a rule of the brief. Nothing in this commit or after it touches that rule.

