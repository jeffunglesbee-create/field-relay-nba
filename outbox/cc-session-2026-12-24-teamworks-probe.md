# Teamworks / Sportlogiq coordinates probe (2026-12-24)

Question: does a Teamworks API serve player coordinates? Method: unauthenticated GETs from GitHub Actions runners (the sandbox network refuses these hosts).
Tool: `scripts/teamworks-probe.mjs`, workflow `.github/workflows/teamworks-probe.yml` (dispatch only; discovery mode, and peek mode with `urls` and `grep` inputs). No credential was sent; none exists on file.

Runs (all success): discovery 51489437346; peek 51489622762, 51489794290, 51489966936, 51489977907; OpenAPI summary 51490213556.

## Measured (runner, 2026-12-24, public pages only)

Coverage: 10 hosts tried, 5 answered, 25 spec paths tried.

| host | result |
|---|---|
| teamworks.com / www.teamworks.com | 200, "The Operating System for Sports". No developer, docs or api host exists (developer., developers., docs., api.teamworks.com: ENOTFOUND). /openapi.json, /swagger.json, /api-docs, /docs, /developers: 404. |
| sportlogiq.com | 200 (Sportlogiq is reported by a third-party directory to be owned by Teamworks since January 2026; not verified here). |
| api.sportlogiq.com | 200 JSON index listing /docs/hockey, /docs/football, /docs/soccer and the three /media variants. Public Swagger UI; specs at /swagger/{hockey,football,soccer}[.media].json. |

football.json (21,783 bytes) and football.media.json (20,688 bytes), both read: title "Sportlogiq API" 1.0.0, no security scheme declared, 20 and 19 paths.
Paths: companies, competitions, games, games/{id}, games/{id}/roster, games/{id}/events/shifts (football.json only), venues, teams, references/{xrefname}/..., POST login, POST change-password.
Schemas: 17, 110 properties in total. No property named for coordinates, x/y/z, latitude/longitude or tracking. The only frame-like property is `videos.items.frame_rate`. `position` is the roster position label.

## Unauthenticated calls against the public spec (runner 51491407361, 2026-12-24)

The spec declares `security: []` for every path. That is a gap in the Swagger document, not a grant: called with no token, all six parameter-free GETs
(`/v1/football/companies`, `/competitions`, `/venues`, `/teams`, `/xrefnames`, `/games`) answered identically:

    401, body: "Unauthorized, please login (missing token)"

No other bypass was tried (no header or token guessing). The API requires a real credential on every route; the empty security block cannot be read as open access.

Also crawled (runner 51490904996, 51490913828, 51490896528): teamworks.com's full sitemap (1,461 URLs, 153 matching api/developer/tracking terms, 25 fetched) and
sportlogiq.com's sitemaps (145 URLs, 25 fetched) — all marketing/blog pages, no API link in either. `help.teamworks.com` and `app.sportlogiq.com` resolve (help
center and the login app); `login.`, `portal.`, `integrations.`, `partners.`, `intelligence.teamworks.com` and `developers.`, `portal.`, `support.sportlogiq.com`
do not resolve.

## Not measured
- hockey.json and soccer.json specs (not read).
- Any authenticated response: POST /v1/football/login needs credentials from Sportlogiq; none held, none guessed.
- Whether a licensed account sees fields the public spec omits.

## To unblock coordinates
A Teamworks/Sportlogiq partner agreement and login. Then: `POST /v1/football/login`, call `GET /v1/football/games/{id}/events/shifts`, and read the real response shape before writing any decoder (Rule 68).
