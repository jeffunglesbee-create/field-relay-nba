# whoop_tokens: measured, and one owner decision left

**2026-12-02** · field-relay-nba · closes the question `outbox/2026-09-20-whoop-tokens-probe.md` was built to ask

## Measured (Rule 73: date, method, conditions)

| what | value |
|---|---|
| when, how | 2026-12-02, the Cloudflare D1 query tool, four read-only `SELECT`s, against `f26669de-e772-4b56-a6d1-f8fdea08a4d4` (wc2026) |
| the table exists | **yes**: `sqlite_master` has `whoop_tokens`, type `table` |
| rows | **1** |
| columns | `id TEXT PRIMARY KEY, access_token TEXT, refresh_token TEXT, expires_at TEXT, updated_at TEXT`, from the table's stored `CREATE` statement |
| `expires_at` | `2000-01-01T00:00:00.000Z`, a sentinel that reads as long expired |
| `updated_at` | `2026-06-29 18:17:13` |
| both token columns hold something | yes, tested as `length(...) > 0`; **no token value was selected, printed or stored** |
| writes | **0** (`changes: 0`, `changed_db: false` on every response) |

Under the ladder in the 09-20 note this is the outcome it named **`holds-rows`**, and it named that one as the only outcome that is genuinely the owner's call: "only `holds-rows` is genuinely a live-D1-mutation call."

## What this closes

The 09-20 note ended with one open line: mint a Cloudflare API token with D1:Read so the weekly watch could answer. That is no longer the way. The answer is in hand through a route that works, and the REST transport never did: its last run said `no-d1-scope` (`outbox/whoop-tokens-probe-20260920T020544Z.log`), the same refusal that has held the Time Travel question since 2026-09-07.

## Not done, and why

The table was **not** dropped.

1. The 09-20 ruling stands: the rows being worthless "is a reason the rows are worthless, not a reason a session may delete them." The owner's "Rip out whoop entirely" (2026-09-19) was acted on for the code, the routes and the `[vars]`; the same note read the table as a separate, owner-confirmed step, and that reading was not overruled.
2. `DROP TABLE` is irreversible, and it removes the stored copy only. It revokes nothing at Whoop.
3. **UNVERIFIED, carried from 09-20 and not re-derived:** "the client secret was rotated on 2026-09-19, so any refresh token there is already dead." That is an inference. Testing it means presenting the credential to Whoop, which no session should do. Treat the row as a live credential until the owner has revoked the grant.

## The owner's one decision (recommended: drop, after revoking)

1. Revoke this app's access in the Whoop account. This session does not know the exact screen and will not guess it.
2. Say "drop".
3. Then one statement, from the D1 query tool or a runner, against `f26669de-e772-4b56-a6d1-f8fdea08a4d4`: `DROP TABLE whoop_tokens`.

**Done condition (an artifact, Rule 89):** `SELECT count(*) AS n FROM sqlite_master WHERE name = 'whoop_tokens'` returns `n = 0`.

**Unblocked when:** the owner has said "drop" in words. Nothing in this repository can supply that.

## What was retired in this change, and what was left

- **Retired:** `.github/workflows/whoop-tokens-probe.yml`, a dispatch-only workflow whose one question is now answered and whose transport was refused. Nothing references it by name (`grep -rn "whoop-tokens-probe" .github scripts` finds only log filenames).
- **Left alone on purpose:** `scripts/probe-whoop-tokens.mjs`, `scripts/mutate-whoop-tokens.mjs`, and the whoop leg of `timetravel-window-watch.yml`. The watch shares its token with the Time Travel question, which is still open; taking the whoop leg out belongs in the same change as the owner's drop (it then has nothing left to ask), not in this one.
- **Also retired, unrelated to whoop:** `.github/workflows/r2-init.yml`, a dispatch that `POST`s to the relay's admin endpoints. Its red run was a 405 from the method gate at `src/index.js:14873-14896` (as of HEAD `07fc43a`): any non-GET request is refused unless the gate names it, and it names neither `/nba-clutch-update` nor `/mlb-savant-update`, whose `POST` handlers sit at lines 21171 and 21207, after the gate. So the workflow could not have succeeded against them. The choice was to retire it rather than widen the gate, because CLAUDE.md puts structural changes to the fetch handler's routing behind the owner's authorization. **Not decided here, and the owner's to know:** with the gate where it is, those two route handlers are not reachable over HTTP (the Monday cron calls `runMLBSavantUpdate()` directly, per the comment at line 18243, so the data is not stranded). Established by reading the gate, not by a live `POST` this session; whether anything else sends them a request is unprobed.
