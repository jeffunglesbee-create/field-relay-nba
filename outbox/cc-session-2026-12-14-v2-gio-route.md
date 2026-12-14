# CC-Session 2026-12-14: `GET /v2/gio` Route (`field-relay-nba`)

## Before-Session State
- **HEAD:** `eb5743c` (`ci: rebase onto origin/main before pushing census artifacts`)
- **Gap:** `CONTRACTS.md` documented `field.gio.v1` (assembled in `field-laboratory`), but the relay had no `/v2/gio` pull route for `field-tonight` or clients.

## Changes Made
1. Created `src/gio-v1.js` (`assembleGioV1`, `handleV2GioRoute`).
2. Wired `/v2/gio` in `src/index.js`.
3. Created `scripts/check-gio-v1.mjs` unit test.
4. Filed `docs/CC-CMD-2026-12-14-v2-gio-route.md`.

## After-Session Verification
- `node --check src/index.js && node --check src/gio-v1.js` → PASS
- `node scripts/check-gio-v1.mjs` → `check-gio-v1 PASS`

## Open Carry-Forwards
- Commit and push to `main` so Cloudflare deploy publishes `GET /v2/gio`, then probe live `GET /v2/gio?sport=nba&date=2026-12-13&event=401910098`.
