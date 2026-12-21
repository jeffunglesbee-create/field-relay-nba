# Session 2026-12-21: `GET /bsd/events/{id}/metadata` written into CONTRACTS.md (relay and client copies)

Owner order: "All picks approved" (2026-12-21), which answered ruling R8 of the laboratory's finality-dimension CC-CMD (`docs/CC-CMD-2026-08-23-finality-dimension.md` there): write the entry for the BSD metadata route in both repositories after one read of the route. The route has been open since 2026-12-15 (`docs/CC-CMD-2026-12-14-v2-gio-route.md`, section 5, "Still open, the owner's").

HEAD at start: relay `55aa8cafe` (`main`, in step with `origin/main`), jubilant-bassoon `1a3382b7`. Docs only: no source file, no workflow, no binding changed.

## Probe block (run before writing; Rule 87 and Rule 100)

| premise | the one command | result |
|---|---|---|
| the route is a passthrough that names no field | read `src/index.js`, branch `metadataM` (line 11961 at `55aa8cafe`) | one `fetch` of BSD `/api/v2/events/{id}/metadata/`, body forwarded as text, status kept, `public, max-age=300` on 2xx and `no-store` otherwise, no cache option on the upstream fetch |
| the shape the comment names is the shape served | `curl` the deployed route for every event of `/bsd/events/by-date?date=2026-12-21` | 16 of 16 answered 200 with `event_id, jerseys, funfacts, ai_preview`; table in the CONTRACTS section |
| a missing match answers 404 | `curl .../bsd/events/1/metadata` | **refuted: 200** `{"event_id":1,"jerseys":null,"funfacts":[],"ai_preview":null}`. The relay HANDOFF of 2026-12-15 holds the same body, read after the deploy |
| `jerseys` is always an object | counted over the 16 answers | **refuted: `null` on 2 of 16** |
| every kit is a real colour | counted over 56 kits | **refuted: `real:false` on 5 of 56**, placeholder colours; and 2 of 56 `base` values are upper case |
| the two client readers are the readers | `git grep` for `jerseys`, `funfacts`, `ai_preview` in four repositories | **refuted: a third reader**, field-tonight `SoccerMatch.decodeBsdMetadata`; the first draft of the section said two and was corrected before the commit |
| `funfacts` and `ai_preview` are consumed | the same grep | **neither is rendered anywhere**: `g.bsdFunfacts` and field-tonight's `FunFacts` are set and unread; `ai_preview` is read by no code |

Coverage (Rule 91): one day, 16 of the 16 events BSD listed for 2026-12-21 (13 leagues; 7 not started, 5 first half, 4 finished). Not every event BSD holds. A non-ok vendor answer was not observed.

## Built

- `CONTRACTS.md`: the section `GET /bsd/events/{id}/metadata` before `Game Intelligence Object`, and a new first entry in the `Last synced` line. Both copies are written by one script that refuses unless each anchor occurs exactly once (`cmp` of the two files printed IDENTICAL after the script and again after a second wording pass).
- `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 5: a "Ruled 2026-12-21" bullet beside the "Still open" one (BUILD-ON-A: added to the covering CC-CMD, no new one).

## Verified

- `cmp relay/CONTRACTS.md jubilant-bassoon/CONTRACTS.md`: IDENTICAL (the check `contracts-identity-check.yml` runs the same comparison on a push).
- The owner-ordered provider guard over both repositories: PASS, 0 hits. The skip-directive and provider-name scan of the staged diff: clean.

## Not verified

- A push has not been made, so `contracts-identity-check.yml` has not run on these two commits. The workflow checks out its own repository and the other repository's `main` and compares the two files, so the run for whichever push lands first goes red until the second lands; the run after the second push is the one that counts (the same sequence as run 49466864838, re-run green as 49467247473). Both pushes need the owner's yes.
- The colour path on a deployed page was not read. Integration status in the section: UNTESTED end to end.
- What `type_id` means (values seen: 1, 2, 23, 24, 25, 26, 27).
- An assertion that has only passed has proven nothing (Rule 90): this change adds no check. The identity check is the only gate, and it is the one that has already failed once between two pushes (run 49466864838).

## Carry-forwards

None beyond the push, which needs the owner's yes.
