# Whoop is out of FIELD (closure, 2026-12-02)

**Direction from the owner, 2026-12-02:** Whoop should never be associated with FIELD. This replaces the earlier version of this note, which framed the last piece as a decision waiting on the owner. It was not: the owner had already ruled on 2026-09-19 ("Rip out whoop entirely"), and the work below was the part nobody had finished.

## What was done, with the artifact (Rule 89)

| what | before | after |
|---|---|---|
| `whoop_tokens` in D1 wc2026 (`f26669de-e772-4b56-a6d1-f8fdea08a4d4`) | the table existed, 1 row, both token columns non-empty (counts and timestamps read; **no token value was ever selected or printed**) | `DROP TABLE whoop_tokens`; `SELECT count(*) FROM sqlite_master WHERE name LIKE '%whoop%' OR sql LIKE '%whoop%'` returns **0** on wc2026 and on field-archive (`cc49101c-0569-4d41-8e7a-be139cde4f26`) |
| jubilant-bassoon (**public**): 3 workflows, 3 scripts, 16 files in `outbox/` | `whoop-fetch.yml` (daily; last scheduled run 2026-12-02, green), `whoop-auto-auth.yml` (weekly and as the fetch's self-heal; last run 2026-12-02, green; a headless login from `WHOOP_EMAIL` and `WHOOP_PASSWORD`), `whoop-auth-exchange.yml`; `scripts/whoop_*`; 13 auth screenshots, the auth log and result, `whoop-data.json`, the trigger file | all 22 removed in client commit `32f519c1`; GitHub lists no workflow with "whoop" in its name |
| this repository | `scripts/probe-whoop-tokens.mjs`, `scripts/mutate-whoop-tokens.mjs`, and a three-step leg of `timetravel-window-watch.yml` that asked about the table every week | removed; the watch keeps only the Time Travel question |

Why the client repository mattered more than the table: the 2026-09-19 removal note counted "references in jubilant-bassoon: 0", and that was true of the page's code. It did not look at the repository's workflows, where Whoop had been running daily the whole time. `whoop-data.json` was committed four times (2026-11-29 to 2026-12-02) and was 541 bytes at every one, which is the no-token error record, so the biometrics themselves were not published through it. The 13 screenshots and the auth log are from one day (2026-11-29); what they show was not looked at.

## Not done, and why

1. **The six `WHOOP_*` repository secrets in jubilant-bassoon** (`WHOOP_CLIENT_ID`, `WHOOP_CLIENT_SECRET`, `WHOOP_REDIRECT_URI`, `WHOOP_EMAIL`, `WHOOP_PASSWORD`, `WHOOP_REFRESH_TOKEN`: names read from the deleted workflow files, not from the settings page). This session's proxy refuses the Actions secrets API (HTTP 403), so they can be neither listed nor deleted from here. Nothing reads them now. They are deleted in the repository's Settings, Secrets and variables, Actions.
2. **The app's authorization at Whoop** is on Whoop's side and untouched.
3. **Git history.** Every removed file is still in the history of a public repository. Rewriting a public repository's history is the owner's call and was not done.
4. **Records.** The two June CC-CMDs about the health protocol, the 2026-09-19 and 09-20 notes in this repository, and the session documents describe what was built and removed; they are left as written.
5. **Oura** (`oura-fetch.yml`, `outbox/oura-data.json`) has the same shape and was not named, so it was not touched.

## What keeps it out

`scripts/check-no-foreign-domain.mjs` (this repository) declares whoop.com as ruled out and fails on any `src/` or `wrangler.toml` reference. The client repository had nothing equivalent, which is how three workflows survived a removal; see the guard added there in the same change set.
