// ═══════════════════════════════════════════════════════════════════════════
// AmbientDO — Cross-sport SSE ambient channel
// ═══════════════════════════════════════════════════════════════════════════
// Built: 2026-06-11
//
// PURPOSE
//   Single DO instance (named "field:ambient"). Polls all active sports
//   every 30s via alarm. Detects score changes, lead changes, and finals.
//   Fans out SSE events to every connected browser tab in <3s vs 15-30s
//   polling lag.
//
// WHAT THIS UNLOCKS
//   - lead_change, final, score events at ~3s latency (was 15-30s)
//   - Multiview velocity: scoring rate computed from event timestamps
//   - Cross-sport awareness: one connection covers all sports
//   - Journalism timing: briefs fire while the moment is still the moment
//   - API budget: O(sports) polling, not O(users). 8 sports × 2 API calls/min
//     regardless of connected user count.
//
// SSE PROTOCOL (server → client)
//   event: score   data: {gameId,sport,home,away,homeScore,awayScore,period,clock,state}
//   event: final   data: {gameId,sport,home,away,homeScore,awayScore,winner}
//   event: lead_change  data: {gameId,sport,home,away,...,newLeader,prevLeader,margin}
//   event: all_final    data: {date,count}
//   event: ping         data: {} (keepalive, every 20s)
//
// ADR-002 COMPLIANCE
//   Emits raw game facts only (scores, state, period). No composite scoring.
//   No drama ratings. No editorial judgments.
//   Client's emitScoreEvent() receives these facts and runs the existing
//   drama pipeline client-side — unchanged from the polling path.
//
// SPORTS POLLED (active; only those with live games today)
//   nba, nhl, mlb, wc26, epl, mls, laliga, seriea, bundesliga, ligue1, wnba
//   Football sports polled via RELAY_BASE/v2/games (self-call, reuses adapters)
//   Uses the same V2_LEAGUES keys as the existing relay route.
//
// STORAGE KEYS
//   'scores:{date}'     — {gameId: {homeScore,awayScore,state,period,sport,...}}
//   'leaders:{date}'    — {gameId: 'home'|'away'|null}
//   'finals:{date}'     — Set<gameId>
//   'last_poll'         — ISO timestamp of last successful poll
//
// ALARM SCHEDULE
//   30s during active polling (any live game detected)
//   60s when no live games found (saves quota at 2am)
//   Always clears and resets on each alarm invocation
// ═══════════════════════════════════════════════════════════════════════════

// POLL_LIVE_MS: 15s during live games.
// With CF edge caching (cacheEverything:true, cacheKey:url) on /v2/games,
// the upstream source (ESPN/NBA-CDN/NHLE as of the June 26 2026 migration)
// is hit at most once per 30s per sport (the cache TTL). More frequent DO
// polls hit the CF cache — zero extra upstream quota cost. Result:
// AmbientDO detects score changes within 15s of upstream updating.
import { resolveTeamKey } from './identity-resolver.js';
import { nameMatches, kickoffGapMinutes, CONTESTED_KICKOFF_MINUTES } from './odds-name-match.js';
import { stampKickoff, kickoffMark } from './odds-kickoff.js';
import { drawPriceFrom, spreadFrom } from './odds-shape.js';
import { getFieldDateKey } from './field-date.js';
import { AMBIENT_SPORT_TO_ODDS_KEY } from './odds-sport-keys.js';
const ODDS_SPORT_KEYS = AMBIENT_SPORT_TO_ODDS_KEY;
import { chargeOdds, oddsCreditCost, reconcileOddsCredit } from './budget-helpers.js';
import { withKvProvenance } from './kv-provenance.js';

// `/v4/sports/{sport}/odds-live` is a 404 at the vendor — measured, see
// _fetchLiveOdds. Named rather than inlined so one grep finds the guard, the
// URL and the check that ties them together.
const ODDS_LIVE_PATH_404 = true;

const POLL_LIVE_MS  = 30_000;
const POLL_IDLE_MS  = 300_000;
// How long an entry outlives the last board that listed it, and how long a
// closing-line capture is remembered (docs/CC-CMD-2026-10-21-closing-capture-
// calls-18x-its-need.md). Boards are dated, so a game still live when the date
// turns leaves its board mid-game: its entry has to outlast that game, and a
// blink or a failed fetch must not drop it.
const SCORES_KEEP_MS  = 6 * 3600_000;
const CAPTURE_KEEP_MS = 24 * 3600_000;
// A closing line is bought this long before kickoff, at the first poll inside
// the window (docs/CC-CMD-2026-10-22-closing-capture-before-kickoff.md).
const CAPTURE_LEAD_MS = 10 * 60_000;
// The book every other closing and opening line is read from (src/index.js
// ODDS_PREFERRED_BOOK, which index.js cannot export to this module). A close
// from another book than the opening narrates the gap between two books as
// line movement. scripts/check-ambient-capture-write.mjs fails if they differ.
const CLOSING_PREFERRED_BOOK = 'draftkings';
const PING_MS       = 20_000;

// ── Live In-Play Odds Constants ──────────────────────────────────────────────
// Maps FIELD sport key → Odds API v4 sport key for live in-play endpoint.
// Only sports with Odds API live coverage are listed.
// Moved to src/odds-sport-keys.js as AMBIENT_SPORT_TO_ODDS_KEY. Aliased below
// so every existing read site is untouched.


// Priority tiers: cooldown between odds fetches per game.
// High = more frequent polling (postseason/knockout).
// Spec Gap 6: date-based postseason windows + sport tier defaults.
const ODDS_PRIORITY = {
    high:   30_000,   // WC knockout, NBA Finals, Stanley Cup Finals — 30s
    medium: 60_000,   // Regular season NBA/NHL/MLB/EPL — 60s
    low:    180_000,  // MLS/WNBA/minor leagues — 180s
};

// Soccer sports: BLEND odds-derived WP with Dixon-Coles model.
// Non-soccer: REPLACE (implied odds ARE the WP directly).
const SOCCER_SPORTS = new Set(['wc26','epl','mls','laliga','seriea','bundesliga','ligue1']);

// WP broadcast threshold: only emit wp_update when |delta| >= this value
const WP_DELTA_THRESHOLD = 0.02;

// Sports to poll — ordered by typical activity windows.
// WC26 and NBA/NHL active June 2026; MLB always; NFL/CFB added 2026-07-03
// (same day the /v2/games backend adapter shipped -- this comment
// previously claimed NFL was already added when it wasn't, a real,
// small instance of the same "comment claims a behavior that isn't
// real" pattern found elsewhere today; corrected here, not just noted).
const AMBIENT_SPORTS = [
    'nba', 'nhl', 'mlb', 'wc26', 'mls',
    'epl', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'wnba',
    'nfl', 'cfb',
];

// Active sports filter: only poll sports whose season is likely active.
// Avoids unnecessary /v2/games calls for off-season sports (e.g. NFL in June).
// Keyed by sport → [activeMonths] (0=Jan…11=Dec)
const SPORT_ACTIVE_MONTHS = {
    // October to December were missing, so neither league was polled for the
    // first three months of its season and no closing line was captured
    // (docs/CC-CMD-2026-10-22-ambient-capture-coverage-gaps.md, gap 1). July
    // is kept from the original list.
    'nba':        [9,10,11,0,1,2,3,4,5,6],   // Oct–Jul
    'nhl':        [9,10,11,0,1,2,3,4,5,6],   // Oct–Jul
    'mlb':        [2,3,4,5,6,7,8,9],         // Mar–Oct
    'wnba':       [4,5,6,7,8,9],             // May–Oct
    'wc26':       [5,6,7],                   // Jun–Jul 2026
    'epl':        [7,8,9,10,11,0,1,2,3,4],  // Aug–May
    'laliga':     [7,8,9,10,11,0,1,2,3,4],
    'seriea':     [7,8,9,10,11,0,1,2,3,4],
    'bundesliga': [7,8,9,10,11,0,1,2,3,4],
    'ligue1':     [7,8,9,10,11,0,1,2,3,4],
    'mls':        [2,3,4,5,6,7,8,9,10,11],  // Mar–Nov
    // NFL/CFB real season dates confirmed live via ESPN 2026-07-03
    // (NFL season opener Sept 10, CFB season opener Aug 29).
    'nfl':        [8,9,10,11,0],             // Sep–Jan
    'cfb':        [7,8,9,10,11,0],           // Aug–Jan
};

// Every response this object returns has to carry CORS, because a Durable
// Object's response reaches the browser as-is: index.js dispatches
// /live/ambient and /ambient/* with `return stub.fetch(request)` and adds
// nothing to the headers.
//
// Copied from user-do.js:346 rather than invented. That is the one Durable
// Object here whose every response already carries the header — 18 responses,
// 19 _cors() calls — and the only one the browser has been reaching
// successfully all along, via fetchUserState()'s GET /user/state.
//
// Measured 2026-09-06: of 58 responses across the four Durable Objects, two
// set Access-Control-Allow-Origin. AmbientDO set it on exactly one — the SSE
// stream — so /ambient/state, /ambient/kick and the BSD subscribe routes were
// unreachable from a page. That went unnoticed because nothing in the client
// calls them; they are diagnostics, and a diagnostic you cannot read from a
// browser is the one you want most when something is wrong.
function _cors() {
    return {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
    };
}

// ── BSD stats poll constants (begin) ──────────────────────────────────────
// docs/CC-CMD-2026-10-29-bsd-live-shot-source.md. A live match carries no shot: 0 of 170 recorded WebSocket
// `event` frames have a `shotmap`. The vendor's REST /stats/ does, so this DO polls it, once a minute per match
// somebody activated, and puts the vendor's array into the next bsd:stats payload unchanged (Rule 47).
//
// NOTHING ABOUT BSD'S ALLOWANCE CAN BE READ (outbox/bsd-request-budget-latest.json, 2026-10-29: no rate-limit
// header of any name on 6 calls; the vendor's own pages say "none", "7,500 a day" and "100 a day"), so the poll
// carries its own measurement and its own stop:
//   - BSD_POLL_DAILY_CAP, the owner's number ("use 600", 2026-10-29): 5 matches subscribed for their whole 115
//     minutes is 575. Counted per UTC day, PERSISTED BEFORE each request, so a restart cannot buy a call twice.
//   - the first 429 (or 401/402/403) stops polling for the rest of that UTC day.
//   - one Analytics Engine datapoint per attempt, index BSD_POLL_INDEX, so the relay's BSD demand is countable.
//   - only an event whose WebSocket is still delivering frames is polled; a stale subscription costs nothing.
const BSD_POLL_INTERVAL_MS = 60_000;
const BSD_POLL_DAILY_CAP = 600;
const BSD_POLL_FRESH_MS = 180_000;
const BSD_POLL_TIMEOUT_MS = 10_000;
const BSD_POLL_INDEX = 'bsd-stats-poll';
const BSD_POLL_STORAGE_KEY = 'bsd_poll';
const BSD_POLL_BASE = 'https://sports.bzzoiro.com';
// ── BSD stats poll constants (end) ────────────────────────────────────────

export class AmbientDO {
    constructor(ctx, env) {
        this.ctx = ctx;
        this.env = env;
    // KV writes from inside this Durable Object record that they came from here.
    //
    // The worker wraps env at its fetch and scheduled exports, which covers every
    // write beneath a request or a cron tick. A DO is neither: it holds its own
    // env, handed to it at construction, so its writes went out unattributed --
    // stated as a known boundary when the wrap shipped rather than discovered
    // later, and closed here.
    //
    // It matters beyond tidiness: with the worker covered, a DO was the only
    // remaining way for an UNSTAMPED key to appear in KV, which is what made
    // "unstamped never increases" unassertable. Now it is.
    this.env = withKvProvenance(env, 'do:AmbientDO');
        // SSE clients: Map<id → {writer, controller, sport_filter}>
        this._clients   = new Map();
        this._clientSeq = 0;
        this._pingTimer = null;
        this._restored  = false;
        // In-memory score state (loaded from DO storage on first alarm)
        this._scores   = {};   // gameId → {homeScore,awayScore,state,period,sport,home,away,clock}
        this._leaders  = {};   // gameId → 'home'|'away'|null
        this._finals   = new Set();  // gameId
        // Live odds WP state (Spec Gap 8: AmbientDO owns WP, not GameDO)
        this._wpState  = {};   // gameId → {homeWP,awayWP,drawWP,prevHomeWP,source,confidence,bookmakerCount,ts}
        this._wpPeaks  = {};   // gameId → peakWP (highest favored-team WP seen)
        this._oddsLastFetch = {};  // sport → timestamp of last Odds API call (cooldown enforcement)
        // gameId → ms of its closing-line capture. Stored with the scores
        // ('starts:today'), so a restart cannot buy the same line again.
        this._gameStarts = new Map();
        // gameId → ms a board last listed it ('seen:today'); _pruneScores
        // drops an entry SCORES_KEEP_MS after that.
        this._seenAt = new Map();
        // ── BSD WebSocket state (CC-CMD-D) ────────────────────────────────
        // Outbound persistent WS to BSD for live soccer tracking. Fan-out is
        // via existing _broadcast — clients filter frames by event_id locally
        // (Rule 47: relay is dumb).
        this._bsdSocket       = null;
        this._bsdSubscribed   = new Set();
        this._bsdReconnectTimer = null;
        this._bsdToken        = null;
        // BSD stats poll (see BSD_POLL_* above). eventId -> ms of the last livedata/event frame.
        this._bsdLastFrameAt  = new Map();
        // eventId -> { shotmap, at, pending }. `pending` is true until one bsd:stats has carried the array.
        this._bsdShot         = new Map();
        this._bsdPollTimer    = null;
        this._bsdPollBusy     = false;
        this._bsdPollState    = null;   // { day, calls, stopped, capReachedAt, last }, loaded from storage once
        // DIAGNOSTIC, docs/CC-CMD-2026-10-21-closing-capture-calls-18x-its-need.md
        // TASK 0. Read only through GET /ambient/state?diag=1. Nothing below
        // changes what a poll does; it records what the poll and the restore saw.
        this._diag = { instanceStartedAt: new Date().toISOString(), restoredAt: null,
                       restoredCount: null, lastAlarmError: null, lastPutError: null };
    }

    // ── Main fetch handler ────────────────────────────────────────────────
    async fetch(request) {
        const url = new URL(request.url);

        // ── GET /live/ambient — SSE upgrade ──────────────────────────────
        if (url.pathname.endsWith('/live/ambient') && request.method === 'GET') {
            return this._handleSSE(request);
        }

        // ── POST /ambient/bsd/subscribe { event_id } ──────────────────────
        // Client requests live BSD tracking for a soccer event. Opens the
        // outbound BSD WS on first subscription, then sends a subscribe
        // command for the given event_id. Idempotent — re-subscribing is OK.
        if (url.pathname.endsWith('/ambient/bsd/subscribe') && request.method === 'POST') {
            const { event_id } = await request.json().catch(() => ({})); // absence-ok: an unparseable body and an empty one both reach the same required-field validation below, and both answer 400 — no value is decoded into a narrow type
            if (!event_id) return new Response(JSON.stringify({ error: 'event_id required' }), { status: 400, headers: _cors() });
            const token = this.env.BSD_API_TOKEN;
            if (!token) return new Response(JSON.stringify({ error: 'BSD not configured' }), { status: 503, headers: _cors() });
            await this._bsdConnect(token);
            await this._bsdSubscribe(event_id);
            return new Response(JSON.stringify({ ok: true, subscribed: String(event_id) }),
                { headers: _cors() });
        }

        // ── POST /ambient/bsd/unsubscribe { event_id } ────────────────────
        if (url.pathname.endsWith('/ambient/bsd/unsubscribe') && request.method === 'POST') {
            const { event_id } = await request.json().catch(() => ({})); // absence-ok: an unparseable body and an empty one both reach the same required-field validation below, and both answer 400 — no value is decoded into a narrow type
            if (event_id) await this._bsdUnsubscribe(event_id);
            return new Response(JSON.stringify({ ok: true }),
                { headers: _cors() });
        }

        // ── GET /ambient/state — REST poll fallback ───────────────────────
        if (url.pathname.endsWith('/ambient/state')) {
            return new Response(JSON.stringify({
                clientCount: this._clients.size,
                sportCount:  Object.keys(this._scores).length,
                liveGames:   Object.entries(this._scores)
                    .filter(([,v]) => v.state === 'live')
                    .map(([id,v]) => ({ id, sport: v.sport, home: v.home, away: v.away,
                        homeScore: v.homeScore, awayScore: v.awayScore, period: v.period,
                        wp: this._wpState[id] || null })),
                lastPoll:    await this.ctx.storage.get('last_poll') ?? null,
                // Opt-in: reading the stored scores costs a storage read of the
                // whole value, so the REST fallback never pays for it.
                ...(url.searchParams.get('diag') === '1' ? { diag: await this._diagnostics() } : {}),
                // Diagnostic fields added 2026-07-03: the general-scores
                // _poll() bug fix above does NOT touch this separate BSD
                // WebSocket relay path -- added real visibility here rather
                // than assume it's also working.
                bsdSocketState: this._bsdSocket ? this._bsdSocket.readyState : null,
                bsdSubscribed:  Array.from(this._bsdSubscribed || []),
                bsdPoll:        await this._bsdPollView(),
                ts: Date.now(),
            }), { headers: _cors() });
        }

        // ── GET /live-wp/test — deployment verification for live odds ─────
        // Returns odds fetch status, WP state, peak tracking, cooldown timers.
        if (url.pathname.endsWith('/live-wp/test')) {
            const liveGames = Object.entries(this._scores).filter(([,v]) => v.state === 'live');
            const wpEntries = Object.entries(this._wpState);
            return new Response(JSON.stringify({
                ok: true,
                oddsApiConfigured: !!(this.env.ODDS_API_KEY),
                liveGameCount: liveGames.length,
                wpTrackedCount: wpEntries.length,
                wpState: Object.fromEntries(wpEntries.map(([id, wp]) => [id, {
                    homeWP: wp.homeWP, awayWP: wp.awayWP, drawWP: wp.drawWP,
                    confidence: wp.confidence, bookmakerCount: wp.bookmakerCount,
                    peakWP: this._wpPeaks[id] ?? null,
                    peakCollapse: this._wpPeaks[id] ? +(this._wpPeaks[id] - Math.max(wp.homeWP, wp.awayWP)).toFixed(3) : 0,
                }])),
                cooldowns: Object.fromEntries(Object.entries(this._oddsLastFetch)
                    .map(([s, ts]) => [s, { lastFetchMs: Date.now() - ts, lastFetchISO: new Date(ts).toISOString() }])),
                sportMappings: ODDS_SPORT_KEYS,
                ts: Date.now(),
            }), { headers: _cors() });
        }

        // ── POST /ambient/kick — manual poll trigger (admin) ─────────────
        if (url.pathname.endsWith('/ambient/kick') && request.method === 'POST') {
            await this._poll();
            return new Response(JSON.stringify({ ok: true, clients: this._clients.size }),
                { headers: _cors() });
        }

        return new Response(JSON.stringify({ error: 'not found' }), { status: 404, headers: _cors() });
    }

    // ── SSE connection handler ────────────────────────────────────────────
    _handleSSE(request) {
        const id = ++this._clientSeq;

        // TransformStream bridges the DO's writable side to the HTTP response's readable side.
        const { readable, writable } = new TransformStream();
        const writer = writable.getWriter();
        const encoder = new TextEncoder();

        const write = (eventType, data) => {
            try {
                const payload = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`;
                writer.write(encoder.encode(payload));
            } catch (_) { /* client gone */ }
        };

        this._clients.set(id, { writer, write });

        // Send current live state immediately on connect
        const liveNow = Object.entries(this._scores)
            .filter(([, v]) => v.state === 'live')
            .map(([gameId, v]) => ({ gameId, ...v }));
        write('connected', { clientId: id, liveGames: liveNow, ts: Date.now() });

        // Ensure alarm is scheduled (might be the first client today)
        this._scheduleAlarm(POLL_LIVE_MS);

        // Start ping timer if not already running
        if (!this._pingTimer) {
            this._pingTimer = setInterval(() => this._sendPing(), PING_MS);
        }

        // Cleanup on client disconnect (write failure = gone)
        request.signal?.addEventListener('abort', () => {
            this._clients.delete(id);
            try { writer.close(); } catch (_) {}
            if (this._clients.size === 0 && this._pingTimer) {
                clearInterval(this._pingTimer);
                this._pingTimer = null;
            }
        });

        return new Response(readable, {
            status: 200,
            headers: {
                'Content-Type':  'text/event-stream',
                'Cache-Control': 'no-cache, no-store',
                'Connection':    'keep-alive',
                'X-Accel-Buffering': 'no',  // nginx / CF edge: disable buffering
                'Access-Control-Allow-Origin': '*',
            },
        });
    }

    // TASK 0 diagnostic for docs/CC-CMD-2026-10-21-closing-capture-calls-18x-its-need.md:
    // does the stored copy of the scores match the one in memory, and what has
    // the last write or alarm said? Sizes are JSON lengths, a proxy for the
    // serialized size the 128 KiB value limit applies to.
    async _diagnostics() {
        const stored = await this.ctx.storage.get('scores:today');
        const storedKeys = stored && typeof stored === 'object' ? Object.keys(stored) : null;
        const memJson = JSON.stringify(this._scores);
        return {
            ...this._diag,
            gameStartsSize: this._gameStarts ? this._gameStarts.size : null,
            memCount: Object.keys(this._scores).length,
            memJsonBytes: memJson.length,
            storedCount: storedKeys ? storedKeys.length : null,
            storedJsonBytes: stored ? JSON.stringify(stored).length : null,
            storedMatchesMem: stored ? JSON.stringify(stored) === memJson : null,
            memLiveCount: Object.values(this._scores).filter(v => v.state === 'live').length,
        };
    }

    // ── Alarm handler — the poll heartbeat ───────────────────────────────
    async alarm() {
        try {
            await this._poll();
        } catch (e) {
            console.error('[AmbientDO] alarm error:', e.message);
            this._diag.lastAlarmError = { at: new Date().toISOString(), message: String(e.message).slice(0, 300) };
        }
        // Always reschedule — never let the alarm die silently
        const hasLive = Object.values(this._scores).some(v => v.state === 'live');
        this._scheduleAlarm(hasLive ? POLL_LIVE_MS : POLL_IDLE_MS);
    }

    // ── Core poll: fetch all active sports, detect deltas, broadcast ─────
    async _poll() {
        // APISPORTS_KEY guard REMOVED 2026-06-30 — _fetchSport() below calls
        // the relay's own /v2/games route (self-call, ESPN/CDN/NHLE-sourced
        // since the June 26 2026 migration), not api-sports.io directly, so
        // this poll never actually needed the key. Leaving the guard in
        // place would have silently killed the entire ambient SSE stream
        // the moment APISPORTS_KEY was deleted from CF secrets.

        // Lazy restore from DO storage on first run
        if (!this._restored) {
            const stored = await this.ctx.storage.get(
                ['scores:today', 'leaders:today', 'finals:today', 'wp:today', 'starts:today', 'seen:today']);
            this._scores  = stored.get('scores:today')  ?? {};
            this._leaders = stored.get('leaders:today') ?? {};
            const storedFinals = stored.get('finals:today');
            this._finals  = storedFinals ? new Set(storedFinals) : new Set();
            this._wpState = stored.get('wp:today') ?? {};
            this._gameStarts = new Map(Object.entries(stored.get('starts:today') ?? {}));
            this._seenAt = new Map(Object.entries(stored.get('seen:today') ?? {}));
            // Only now: a rejected read must leave the restore to the next poll,
            // not an empty capture record that would buy every live line again.
            this._restored = true;
            this._diag.restoredAt = new Date().toISOString();
            this._diag.restoredCount = Object.keys(this._scores).length;
        }

        // The slate's date, not the UTC date. Every board is keyed by the ET
        // day, so from 00:00Z the UTC date asked for tomorrow's board while
        // tonight's games were still to kick off or being played, and a
        // kickoff after about 00:10Z was never seen inside its capture window
        // (docs/CC-CMD-2026-10-22-ambient-capture-coverage-gaps.md, gap 2).
        // The season month is the slate's too, so the last night of a month
        // stays polled until 4am ET.
        const today   = getFieldDateKey();
        const month   = Number(today.slice(5, 7)) - 1;
        const active  = AMBIENT_SPORTS.filter(s =>
            !SPORT_ACTIVE_MONTHS[s] || SPORT_ACTIVE_MONTHS[s].includes(month));

        // Fetch all active sports in parallel
        const results = await Promise.allSettled(
            active.map(sport => this._fetchSport(sport, today))
        );

        const now = Date.now();
        let totalLive = 0;
        const pendingFinals = new Set();
        // Games due for their closing line this poll (see the trigger below).
        // The capture runs after the per-game loop, so scoring fan-out is not
        // blocked on an Odds-API round-trip.
        const pendingStarts = [];

        for (const res of results) {
            if (res.status !== 'fulfilled') continue;
            const games = res.value;
            if (!games?.length) continue;

            for (const game of games) {
                // FIXED 2026-07-03: real /v2/games shape confirmed via direct
                // comparison of wc26 and mlb responses (identical structure,
                // consistent across every sport) -- this destructuring was
                // wrong on 3 real fields, silently breaking AmbientDO's live-
                // tracking for every sport, not just WC26 (confirmed via
                // /ambient/state showing sportCount:0 despite a real live
                // WC26 match). Real shape: id (not gameId), home/away are
                // nested {name, abbr, score} objects (not flat strings with
                // separate homeScore/awayScore), periodNum (not period).
                const gameId       = game.id;
                const sport        = game.sport;
                const home         = game.home?.name;
                const away         = game.away?.name;
                const homeScore    = game.home?.score;
                const awayScore    = game.away?.score;
                const period       = game.periodNum;
                const periodLabel  = game.periodLabel;
                const clock        = game.clock;
                const state        = game.state;
                // FIXED 2026-07-03: real, confirmed gaps (A4/A5/G6) --
                // the real V2 game object already carries these fields
                // (confirmed: adaptESPNWCSoccer already outputs
                // home.abbr and game.bsdEventId for wc26), _poll() simply
                // never captured them, only name/score.
                const homeAbbr     = game.home?.abbr || '';
                const awayAbbr     = game.away?.abbr || '';
                const bsdEventId   = game.bsdEventId || null;
                if (!gameId) continue;
                this._seenAt.set(gameId, now);

                const prev = this._scores[gameId];
                const hS = homeScore ?? 0;
                const aS = awayScore ?? 0;

                // A game due for its closing line: still 'pre', kicking off
                // within CAPTURE_LEAD_MS, not bought yet. It used to be bought
                // on the pre→live transition, which made every line late; a
                // late line is skipped by every consumer and, written first,
                // blocks the verified one the later writers would supply
                // (docs/CC-CMD-2026-10-22-closing-capture-before-kickoff.md).
                // `_gameStarts` is the stored record of what was bought, so a
                // restart cannot buy it again.
                const untilKickoff = Date.parse(game.start || '') - now;
                if (state === 'pre' && untilKickoff > 0 && untilKickoff <= CAPTURE_LEAD_MS
                    && ODDS_SPORT_KEYS[sport] && !this._gameStarts.has(gameId)) {
                    pendingStarts.push({ gameId, sport, league: game.league || null,
                        espnEventId: game.espnEventId || null, start: game.start, home, away });
                }

                // Detect score change
                const scoreChanged = !prev
                    || prev.homeScore !== hS
                    || prev.awayScore !== aS
                    || prev.period    !== period
                    || prev.state     !== state;

                if (scoreChanged || !prev) {
                    // Update state
                    this._scores[gameId] = { sport, home, away, homeScore: hS, awayScore: aS,
                                              homeAbbr, awayAbbr, bsdEventId,
                                              period, periodLabel: periodLabel||'', clock: clock||'', state };

                    if (state === 'live') {
                        totalLive++;
                        // Broadcast score event
                        this._broadcast('score', {
                            gameId, sport, home, away,
                            homeScore: hS, awayScore: aS,
                            homeAbbr, awayAbbr, bsdEventId,
                            period, periodLabel: periodLabel||'', clock: clock||'',
                            state, ts: Date.now(),
                        });

                        // Forward WC live scores to BracketDO so it can
                        // recompute projections provisionally before the
                        // game goes final. Fire-and-forget so a slow or
                        // failed BracketDO never blocks the SSE poll loop.
                        if (sport === 'wc26' && this.env?.BRACKET_DO) {
                            try {
                                const bracketStub = this.env.BRACKET_DO.get(
                                    this.env.BRACKET_DO.idFromName('wc2026')
                                );
                                this.ctx.waitUntil(bracketStub.fetch('https://bracket-do/bracket/live-score', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        gameId, home, away,
                                        homeScore: hS, awayScore: aS,
                                        group: game.round || '',
                                        minute: clock || '',
                                        isLive: true,
                                    }),
                                }).catch(e => console.warn('[AmbientDO] bracket bridge:', e.message)));
                            } catch (_) { /* BRACKET_DO unbound — silent */ }
                        }

                        // Detect lead change
                        if (hS !== aS) {
                            const newLeader  = hS > aS ? 'home' : 'away';
                            const prevLeader = this._leaders[gameId];
                            if (prevLeader && prevLeader !== newLeader) {
                                this._broadcast('lead_change', {
                                    gameId, sport, home, away,
                                    homeScore: hS, awayScore: aS, period,
                                    newLeader, prevLeader,
                                    margin: Math.abs(hS - aS),
                                    ts: Date.now(),
                                });
                            }
                            this._leaders[gameId] = newLeader;
                        } else {
                            this._leaders[gameId] = null; // tie
                        }
                    }

                    // Detect final
                    if ((state === 'final' || state === 'post') && !this._finals.has(gameId)) {
                        this._finals.add(gameId);
                        pendingFinals.add(gameId);
                        const winner = hS > aS ? home : hS < aS ? away : null;
                        this._broadcast('final', {
                            gameId, sport, home, away,
                            homeScore: hS, awayScore: aS,
                            winner: winner || 'draw', ts: Date.now(),
                        });
                    }
                }
            }
        }

        this._pruneScores(now);

        // all_final: if all previously live games are now final
        if (pendingFinals.size > 0) {
            const anyStillLive = Object.values(this._scores)
                .some(v => v.state === 'live');
            if (!anyStillLive && this._finals.size > 0) {
                this._broadcast('all_final', {
                    date: today, count: this._finals.size, ts: Date.now(),
                });
            }
        }

        // ── Closing-odds capture, before kickoff ────────────────────────
        // One vendor call per sport covers every due game of that sport, and
        // it is made only for games whose archive row still needs a line.
        if (pendingStarts.length > 0 && this.env.ODDS_API_KEY) {
            const bySport = new Map();
            for (const start of pendingStarts) {
                if (!bySport.has(start.sport)) bySport.set(start.sport, []);
                bySport.get(start.sport).push(start);
            }
            for (const [sport, starts] of bySport) {
                try {
                    // Checked again after the lookup's await: another poll (an
                    // alarm beside POST /ambient/kick) may have bought them in
                    // the meantime, and the check and the set below must not be
                    // separated by an await.
                    const due = (await this._closingRowsFor(starts)).filter(d => !this._gameStarts.has(d.gameId));
                    if (!due.length) continue;
                    for (const d of due) this._gameStarts.set(d.gameId, Date.now());
                    // Written before the vendor call as well as with the rest at
                    // the end. The output gate holds that call until this write
                    // is confirmed, so no line is bought without the record of it.
                    this.ctx.storage.put('starts:today', Object.fromEntries(this._gameStarts))
                        .catch(e => { this._diag.lastPutError = { at: new Date().toISOString(), key: 'starts:today',
                            message: String(e?.message ?? e).slice(0, 300) }; });
                    // A refused charge makes no vendor call, so the record
                    // written above is withdrawn and written at once (a poll cut
                    // off before its end-of-poll writes would otherwise leave it
                    // stored), and the next poll inside the window tries again.
                    // Kept, it would lose the only line bought before kickoff
                    // for good (docs/CC-CMD-2026-10-23-odds-ceiling-prerequisites.md,
                    // fix 1). Every other outcome keeps the record: a vendor call
                    // was made, or may have been.
                    if ((await this._captureClosingOdds(sport, due)) === false) {
                        for (const d of due) this._gameStarts.delete(d.gameId);
                        this.ctx.storage.put('starts:today', Object.fromEntries(this._gameStarts)).catch(e => {
                            this._diag.lastPutError = { at: new Date().toISOString(), key: 'starts:today',
                                message: String(e?.message ?? e).slice(0, 300) };
                        });
                    }
                } catch (e) { console.warn('[AmbientDO] closing odds capture failed:', e.message); }
            }
        }

        // ── Live in-play odds → WP (Spec Steps 3-5) ─────────────────────
        // Only fetch when live games exist and Odds API key is configured.
        // AmbientDO-gated: saves 95% credits vs time-based polling.
        if (totalLive > 0 && this.env.ODDS_API_KEY) {
            try { await this._fetchLiveOdds(); } catch (e) {
                console.error('[AmbientDO] live odds error:', e.message);
            }
        }

        // Persist state to DO storage only when values actually changed since the
        // last write (and throttle `last_poll` heartbeat writes when idle/unchanged).
        const _nowMs = Date.now();
        if (!this._lastPersisted) this._lastPersisted = Object.create(null);
        if (!this._lastPollWriteMs) this._lastPollWriteMs = 0;

        const _entries = [
            ['scores:today',  this._scores],
            ['leaders:today', this._leaders],
            ['finals:today',  [...this._finals]],
            ['wp:today',      this._wpState],
            ['starts:today',  Object.fromEntries(this._gameStarts)],
            ['seen:today',    Object.fromEntries(this._seenAt)],
        ];
        const _dirty = [];
        for (const [key, val] of _entries) {
            const snap = JSON.stringify(val);
            if (this._lastPersisted[key] !== snap) {
                _dirty.push([key, val, snap]);
            }
        }

        if (_dirty.length > 0 || _nowMs - this._lastPollWriteMs >= 300_000) {
            this._lastPollWriteMs = _nowMs;
            await this.ctx.storage.put('last_poll', new Date(_nowMs).toISOString());
        }

        if (_dirty.length > 0) {
            const _dirtyKeys = _dirty.map(([k]) => k);
            this.ctx.waitUntil(Promise.allSettled(
                _dirty.map(([k, val, snap]) =>
                    this.ctx.storage.put(k, val).then(() => { this._lastPersisted[k] = snap; })
                )
            ).then(results => {
                // Still settled and swallowed as before; the first rejection is kept
                // for ?diag=1 so a write that never lands is visible from outside.
                const bad = results.findIndex(r => r.status === 'rejected');
                if (bad >= 0) this._diag.lastPutError = { at: new Date().toISOString(),
                    key: _dirtyKeys[bad],
                    message: String(results[bad].reason?.message ?? results[bad].reason).slice(0, 300) };
            }));
        }
    }

    // Drops every entry no board has listed for SCORES_KEEP_MS. Nothing used to
    // remove an entry, so a game that ended off its board read 'live' for good,
    // until 'scores:today' passed the 131072-byte value limit and every write
    // was refused (docs/CC-CMD-2026-10-21-closing-capture-calls-18x-its-need.md,
    // TASK 0). By age, not by absence from one poll: a board that blinks, a
    // fetch that fails, and an upstream error the relay serves as an empty board
    // all leave the entry in place, and so does the date turning mid-game.
    _pruneScores(now) {
        const cutoff = now - SCORES_KEEP_MS;
        for (const id of Object.keys(this._scores)) {
            // No record reads as stale: the entries from before this record
            // existed are the ones that never left.
            if (this._seenAt.get(id) >= cutoff) continue;
            delete this._scores[id];
        }
        for (const [id, t] of this._seenAt) {
            if (t < cutoff) this._seenAt.delete(id);
        }
        // What is kept per game elsewhere goes with its scores entry.
        for (const byGame of [this._leaders, this._wpState, this._wpPeaks]) {
            for (const id of Object.keys(byGame)) if (!(id in this._scores)) delete byGame[id];
        }
        for (const id of this._finals) if (!(id in this._scores)) this._finals.delete(id);
        // The capture record goes by its own, longer age, so a game whose entry
        // was dropped is not bought again when it comes back.
        const captureCutoff = now - CAPTURE_KEEP_MS;
        for (const [id, t] of this._gameStarts) {
            if (t < captureCutoff) this._gameStarts.delete(id);
        }
    }

    // ── Live in-play odds → WP conversion ──────────────────────────────
    // Polls Odds API v4 /odds-live for each sport with live games.
    // Enforces per-sport cooldown (priority tier). Converts implied odds → WP.
    // Broadcasts wp_update SSE events when |delta| >= WP_DELTA_THRESHOLD.
    // Spec Gaps 2-8 implementation.
    async _fetchLiveOdds() {
        const apiKey = this.env.ODDS_API_KEY;
        if (!apiKey) return;
        // THE VENDOR DOES NOT SERVE THIS PATH, and has not for as long as the
        // reconcile tally has been recording. Measured 2026-10-11 from a runner
        // with a deliberately invalid key, two sport keys, run 38186065943:
        //
        //   /v4/sports/soccer_fifa_world_cup/odds       401 INVALID_KEY
        //   /v4/sports/soccer_fifa_world_cup/odds-live  404 Not Found
        //   /v4/sports/soccer_epl/odds                  401 INVALID_KEY
        //   /v4/sports/soccer_epl/odds-live             404 Not Found
        //
        // The control is what makes that readable: /odds resolving to an auth
        // error on both keys means the sport keys are right and the path is not.
        //
        // So every call this function has made was a 404. `if (!r.ok) return`
        // below means it has never produced a single odds row — and the charge
        // one line above that fetch billed our own ledger 2 credits for each
        // attempt. 1037 calls / 2074 credits on 2026-10-10, 289 / 578 by 16:51
        // on 10-11, every one recorded by reconcile as state `no-header`,
        // because a 404 carries no x-requests-last to reconcile against. That
        // is the whole of the daily-vs-vendor watch's -1967 residual for
        // 2026-10-10, to within 107.
        //
        // DISABLED, NOT REPOINTED. Changing `odds-live` to `odds` would make
        // these calls succeed and start billing for real, across eleven sports
        // on a 15-second poll. src/odds-sport-keys.js says in as many words that
        // raising ambient's odds coverage is "a budget change gated by
        // CC-CMD-2026-09-11 Task 2 and it is NOT made here" — this is that same
        // decision, and a fix for a 404 does not get to make it.
        //
        // UNBLOCK: docs/CC-CMD-2026-10-11-odds-live-path-404.md decides between
        // repointing at /odds with a budget and deleting the path. Until it
        // does, this returns before the charge, which is the only part that was
        // costing anything. scripts/check-odds-live-disabled.mjs fails if this
        // guard is removed while the URL below still says odds-live.
        if (ODDS_LIVE_PATH_404) return;

        // Group live games by sport
        const liveBySport = {};
        for (const [gameId, info] of Object.entries(this._scores)) {
            if (info.state !== 'live') continue;
            const sport = info.sport;
            if (!ODDS_SPORT_KEYS[sport]) continue;
            (liveBySport[sport] = liveBySport[sport] || []).push({ gameId, ...info });
        }

        const now = Date.now();
        await Promise.allSettled(Object.entries(liveBySport).map(async ([sport, games]) => {
            // Cooldown check (priority-tier gated)
            const cooldown = _getOddsCooldown(sport);
            const lastFetch = this._oddsLastFetch[sport] || 0;
            if (now - lastFetch < cooldown) return;
            this._oddsLastFetch[sport] = now;

            const oddsSportKey = ODDS_SPORT_KEYS[sport];
            // F3 fallback: WC-only, 180s minimum cooldown. If the primary key
            // returns 401/429 and env.ODDS_API_KEY_FALLBACK is set, retry once
            // with the fallback (Starter tier, 500 credits/month). Other
            // sports are NOT eligible — the fallback budget is reserved for
            // the WC live path that drives the on-screen WP bars.
            const useFallback = sport === 'wc26' && this.env.ODDS_API_KEY_FALLBACK;
            // Enforce 180s minimum cooldown when on the fallback path.
            if (useFallback) {
                const fbLastKey = `fb:${sport}`;
                const fbLast = this._oddsLastFetch[fbLastKey] || 0;
                if (now - fbLast < 180_000) {
                    // Mark sport cooldown so we don't loop while throttled.
                    // Will get a chance next medium-tier interval.
                }
            }
            const buildUrl = (k) =>
                `https://api.the-odds-api.com/v4/sports/${oddsSportKey}/odds-live?apiKey=${k}&regions=us,eu&markets=h2h&oddsFormat=decimal`;
            // Cross-cutting monthly credit guard (KV-backed via FIELD_JOURNALISM).
            // Hard floor at ODDS_HARD_LIMIT credits/month. Mirrors src/index.js
            // consumeOddsCredit() — same KV key scheme. Aborts the fetch when the
            // limit is reached, leaving the sport's _oddsLastFetch updated so we
            // don't loop on this sport.
            //
            // It sits AFTER buildUrl so the cost is computed from the same string
            // the fetch sends. My first draft rebuilt the URL inline for the cost
            // and left buildUrl where it was -- two strings that have to agree,
            // which is the copy-of-the-source defect, and a markets= edit to one
            // would silently keep charging for the other.
            //
            // regions=us,eu with markets=h2h costs 1 under markets-only, exactly
            // what the literal it replaces charged. No behaviour changes today; it
            // will follow ODDS_REGIONS_MULTIPLY if the X-Requests-Last measurement
            // (see /wc/odds-probs `cost`) says regions multiply.
            if (!(await _consumeAmbientOddsCredit(this.env, oddsCreditCost(buildUrl('')), 'ambientFetchLiveOdds'))) return;
            const cfInit = { cf: { cacheTtl: 60, cacheEverything: true } };
            try {
                // Cache TTL aligned to the medium-tier cooldown floor (60 s)
                // — cache hits when cooldown unblocks.
                let r = await fetch(buildUrl(apiKey), cfInit);
                if (!r.ok && (r.status === 401 || r.status === 429) && useFallback) {
                    // Warn-once-per-day log of fallback engagement.
                    try {
                        const day = new Date().toISOString().slice(0, 10);
                        const flag = `odds:fallback:logged:${day}`;
                        const already = await this.env.FIELD_JOURNALISM.get(flag);
                        if (!already) {
                            console.warn(`[ambient-odds-fallback] primary ${r.status}; switching to ODDS_API_KEY_FALLBACK for WC live`);
                            await this.env.FIELD_JOURNALISM.put(flag, '1', { expirationTtl: 86400 });
                        }
                    } catch (_) { /* logging best-effort */ }
                    r = await fetch(buildUrl(this.env.ODDS_API_KEY_FALLBACK), cfInit);
                    this._oddsLastFetch[`fb:${sport}`] = now;
                }
                // Reconciled AFTER the fallback resolves, so the receipt read is
                // the one from the call that actually answered. A failed primary
                // followed by a fallback is two provider requests, and only the
                // second one's X-Requests-Last describes what we hold -- but the
                // first was billed too, so this deliberately under-corrects
                // rather than pretending the failed attempt was free.
                await reconcileOddsCredit(this.env, oddsCreditCost(buildUrl('')), r, 'ambientFetchLiveOdds');
                if (!r.ok) return;
                const oddsGames = await r.json();
                if (!Array.isArray(oddsGames)) return;

                for (const og of oddsGames) {
                    // Match Odds API game → FIELD game by team names
                    const matched = games.find(g =>
                        (_teamMatch(og.home_team, g.home) && _teamMatch(og.away_team, g.away)) ||
                        (_teamMatch(og.home_team, g.away) && _teamMatch(og.away_team, g.home))
                    );
                    if (!matched) continue;

                    // Average h2h odds across all bookmakers (Spec Gap 4)
                    const h2h = { home: 0, away: 0, draw: 0, n: 0 };
                    for (const bm of (og.bookmakers || [])) {
                        const mkt = (bm.markets || []).find(m => m.key === 'h2h');
                        if (!mkt) continue;
                        const hO = mkt.outcomes.find(o => o.name === og.home_team);
                        const aO = mkt.outcomes.find(o => o.name === og.away_team);
                        const dO = mkt.outcomes.find(o => o.name === 'Draw');
                        if (hO && aO) {
                            h2h.home += 1 / hO.price;
                            h2h.away += 1 / aO.price;
                            if (dO) h2h.draw += 1 / dO.price;
                            h2h.n++;
                        }
                    }
                    if (h2h.n === 0) continue;

                    // Remove vig: normalize implied probabilities to sum to 1
                    const rH = h2h.home / h2h.n;
                    const rA = h2h.away / h2h.n;
                    const rD = h2h.draw / h2h.n;
                    const vigSum = rH + rA + rD;
                    if (vigSum <= 0) continue;

                    let homeWP = +(rH / vigSum).toFixed(3);
                    let awayWP = +(rA / vigSum).toFixed(3);
                    let drawWP = SOCCER_SPORTS.has(sport) ? +(rD / vigSum).toFixed(3) : 0;

                    // Non-soccer: draw odds fold into home/away (2-way market)
                    if (!SOCCER_SPORTS.has(sport) && drawWP > 0) {
                        const twoWay = homeWP + awayWP;
                        if (twoWay > 0) {
                            homeWP = +(homeWP / twoWay).toFixed(3);
                            awayWP = +(awayWP / twoWay).toFixed(3);
                            drawWP = 0;
                        }
                    }

                    // Confidence flag (Spec Gap 4): max bookmaker deviation
                    let maxDev = 0;
                    for (const bm of (og.bookmakers || [])) {
                        const mkt = (bm.markets || []).find(m => m.key === 'h2h');
                        if (!mkt) continue;
                        const hO = mkt.outcomes.find(o => o.name === og.home_team);
                        if (hO) {
                            const bmWP = (1 / hO.price) / vigSum;
                            maxDev = Math.max(maxDev, Math.abs(bmWP - homeWP));
                        }
                    }
                    const confidence = maxDev > 0.10 ? 'low' : 'normal';

                    // Handle home/away flip if Odds API has teams swapped
                    const flipped = _teamMatch(og.home_team, matched.away);
                    if (flipped) [homeWP, awayWP] = [awayWP, homeWP];

                    // Check delta against previous WP
                    const prev = this._wpState[matched.gameId];
                    const prevHomeWP = prev?.homeWP ?? null;
                    const wpDelta = prevHomeWP !== null ? +(homeWP - prevHomeWP).toFixed(3) : 0;

                    // Update WP state
                    this._wpState[matched.gameId] = {
                        homeWP, awayWP, drawWP,
                        prevHomeWP: prevHomeWP ?? homeWP,
                        source: 'odds-api',
                        confidence,
                        bookmakerCount: h2h.n,
                        ts: now,
                    };

                    // Peak tracking (Spec comeback detection)
                    const favWP = Math.max(homeWP, awayWP);
                    const prevPeak = this._wpPeaks[matched.gameId] ?? 0;
                    if (favWP > prevPeak) this._wpPeaks[matched.gameId] = favWP;
                    const peakWP = this._wpPeaks[matched.gameId];
                    const peakCollapse = +(peakWP - favWP).toFixed(3);

                    // Urgency computation (Spec formula)
                    const closeness = +(1 - Math.abs(homeWP - 0.5)).toFixed(3);
                    const lateness  = _estimateLateness(sport, matched.period);
                    const recentDelta = Math.abs(wpDelta);
                    const urgency = +(peakCollapse * 4 + recentDelta * 3 + closeness * 2 + lateness * 1).toFixed(2);

                    // Broadcast wp_update if delta exceeds threshold or first WP
                    if (prevHomeWP === null || Math.abs(wpDelta) >= WP_DELTA_THRESHOLD) {
                        this._broadcast('wp_update', {
                            gameId: matched.gameId, sport,
                            home: matched.home, away: matched.away,
                            homeWP, awayWP, drawWP,
                            wpDelta, peakCollapse, peakWP,
                            urgency, source: 'odds-api', confidence,
                            bookmakerCount: h2h.n,
                            ts: now,
                        });
                    }
                }
            } catch (e) {
                console.warn(`[AmbientDO] odds fetch ${sport}:`, e.message);
            }
        }));
    }

    // ── Closing-odds capture, before kickoff ─────────────────────────────
    // Which due games have an archive row that still needs its closing line,
    // looked up BEFORE anything is bought. The archive dates a row by the ET
    // day of kickoff, which is the kickoff's UTC day or the day before, so both
    // are read and the kickoff itself decides. Exactly one row per game, or
    // that game is not bought.
    //
    // ESPN boards carry the event id, and (sport, date, espn_event_id) is
    // unique. The NHLE board carries it too since 2026-12-27 (the archive twin's,
    // attached by handleV2Games), and has none on a game with no verified twin.
    // Other boards (the NBA CDN, the MLB and WNBA secondaries) do not; there the
    // archive's short names are matched to the board's full ones, the convention
    // every other odds writer uses. Never by id substring:
    // that is how a Ligue 1 line reached an MLB row ('rangers' contains
    // 'angers') and the only October capture reached an MLS skeleton row.
    async _closingRowsFor(starts) {
        const league = starts[0]?.league;
        if (!league) return [];
        const days = new Set();
        for (const st of starts) {
            const t = Date.parse(st.start || '');
            if (!Number.isFinite(t)) continue;
            days.add(new Date(t).toISOString().slice(0, 10));
            days.add(new Date(t - 86400000).toISOString().slice(0, 10));
        }
        if (!days.size) return [];
        const rows = [];
        for (const table of ['regular_season_games', 'postseason_games']) {
            const got = await this._d1Query(
                `SELECT id, start_time, espn_event_id, home, away FROM ${table}
                 WHERE sport = ? AND date IN (${[...days].map(() => '?').join(', ')})
                   AND start_time IS NOT NULL AND closing_odds IS NULL`,
                [league, ...days]
            );
            for (const r of got) rows.push({ ...r, table });
        }
        const due = [];
        for (const st of starts) {
            const near = rows.filter(r => {
                const gap = kickoffGapMinutes({ start_time: r.start_time }, { commence_time: st.start });
                // A line captured now must still precede the row's own kickoff,
                // by the shared rule, or the write is certain to be refused.
                return gap !== null && Math.abs(gap) <= CONTESTED_KICKOFF_MINUTES
                    && kickoffMark(new Date().toISOString(), r.start_time).verified;
            });
            const hit = st.espnEventId
                ? near.filter(r => String(r.espn_event_id) === String(st.espnEventId))
                : near.filter(r => nameMatches(r.home, st.home) && nameMatches(r.away, st.away));
            if (hit.length === 1) due.push({ ...st, row: hit[0] });
        }
        return due;
    }

    // One billed call covers every due game of the sport. Each line is written
    // only if it provably precedes kickoff: a late line is skipped by every
    // consumer and would block the verified one the later writers supply.
    // UPDATEs only WHERE closing_odds IS NULL, with one change_log row each so
    // the Brief Freshness Guard (commit e24dde9) sees the line arrive.
    //
    // ARCHIVE_DB binding is inherited from the parent Worker — Cloudflare
    // DOs share env, no per-DO wrangler declaration needed.
    async _captureClosingOdds(sport, due) {
        const oddsKey = ODDS_SPORT_KEYS[sport];
        if (!oddsKey) return; // sport not covered by Odds API
        const apiKey = this.env.ODDS_API_KEY;
        if (!apiKey) return;

        const url = `https://api.the-odds-api.com/v4/sports/${oddsKey}/odds`
            + `?apiKey=${apiKey}&regions=us&markets=h2h,spreads,totals`
            + `&oddsFormat=american`;
        // WAS checkAndIncrementDailyOdds(this.env, 1), which is TWO defects.
        //
        // First, it charged the daily ledger only. The monthly counter that
        // ODDS_HARD_LIMIT reads never saw this path at all, so the one guard
        // that exists to stop a repeat of the quota wipeout was blind to a
        // route that fires on every pre->live transition.
        //
        // Second, it charged 1 for a 3-market call. The identical URL shape in
        // src/index.js fetchSportOddsLive charges 3. Two sites cannot disagree
        // about the price of the same request.
        //
        // _consumeAmbientOddsCredit charges the daily layer itself, so
        // this is a substitution and not an addition -- the daily layer is still
        // charged exactly once, now with the right number, and the monthly layer
        // is charged for the first time.
        //
        // Note cf.cacheTtl is 0 here, deliberately: a closing line must be the
        // line at the moment it is bought. Every one of these is a fresh
        // billed call, which is why the accounting mattering is not theoretical.
        // false tells _poll that no vendor call was made, so it may try again.
        if (!(await _consumeAmbientOddsCredit(this.env, oddsCreditCost(url), 'ambientCaptureClosingOdds'))) {
            console.warn('[closing-odds] odds credit guard declined — skipping capture');
            return false;
        }
        let events;
        try {
            const r = await fetch(url, {
                headers: { 'User-Agent': 'FIELD-relay/2026' },
                cf: { cacheTtl: 0 },
            });
            // cacheTtl 0 here, deliberately -- a closing line must be the line at
            // the moment it is bought -- so this never reconciles to a cache
            // hit. It reconciles to the provider's actual receipt, which for a
            // sport with no listed events is zero.
            await reconcileOddsCredit(this.env, oddsCreditCost(url), r, 'ambientCaptureClosingOdds');
            if (!r.ok) {
                console.warn(`[closing-odds] fetch ${r.status} for ${sport}`);
                return;
            }
            events = await r.json();
        } catch (e) {
            console.warn(`[closing-odds] fetch error for ${sport}: ${e.message}`);
            return;
        }
        if (!Array.isArray(events)) return;
        for (const start of due) {
            try { await this._writeClosingLine(start, events); }
            catch (e) { console.warn(`[closing-odds] ${start.row?.id}: ${e.message}`); }
        }
    }

    // The vendor event for one due game, and its line written to the row
    // _closingRowsFor found. Only events within CONTESTED_KICKOFF_MINUTES of
    // this kickoff are candidates, so the same teams' next game cannot be
    // taken for this one.
    async _writeClosingLine(start, events) {
        const near = events.filter(e => {
            const gap = kickoffGapMinutes({ start_time: start.start }, e);
            return gap !== null && Math.abs(gap) <= CONTESTED_KICKOFF_MINUTES;
        });
        // The board and the vendor both use full names. A team is the same team
        // when the resolved keys are equal ('Chicago Fire FC' and 'Chicago
        // Fire') or, failing that, when the tokens match ('Columbus Crew' and
        // 'Columbus Crew SC'). Decided per team, so a pair needing one test for
        // each still matches. Either orientation, and exactly one event, or
        // nothing is written.
        const pick = (same) => {
            const straight = near.filter(e => same(start.home, e.home_team) && same(start.away, e.away_team));
            const swapped  = near.filter(e => same(start.away, e.home_team) && same(start.home, e.away_team));
            if (straight.length + swapped.length !== 1) return null;
            return straight.length ? { event: straight[0], swapped: false } : { event: swapped[0], swapped: true };
        };
        const found = pick((b, v) => resolveTeamKey(b) === resolveTeamKey(v) || nameMatches(b, v));
        const event = found?.event;
        if (!event?.bookmakers?.length) return;
        // The vendor's name for each of the board's teams, so a reversed
        // listing cannot give one team the other's price.
        const homeName = found.swapped ? event.away_team : event.home_team;
        const awayName = found.swapped ? event.home_team : event.away_team;

        // The preferred book, else the first, and the blob shaped as
        // extractOddsForGame shapes every other line: a market the book does
        // not serve is omitted, never written as nulls; the spread keeps its
        // prices; the draw is there only when the h2h market has three
        // outcomes. No _oddsProof, which would put this live capture among the
        // replayed run-clock stamps (src/odds-capture-provenance.js).
        const bk = event.bookmakers.find(b => b.key === CLOSING_PREFERRED_BOOK) || event.bookmakers[0];
        const markets = bk.markets || [];
        const h2h = markets.find(m => m.key === 'h2h');
        const spreads = markets.find(m => m.key === 'spreads');
        const totals = markets.find(m => m.key === 'totals');
        const baseOdds = { source: bk.key, captured_at: new Date().toISOString() };
        const mlHome = h2h?.outcomes?.find(o => o.name === homeName);
        const mlAway = h2h?.outcomes?.find(o => o.name === awayName);
        if (mlHome && mlAway) {
            baseOdds.moneyline = { home: mlHome.price, away: mlAway.price };
            const draw = drawPriceFrom(h2h.outcomes, mlHome, mlAway);
            if (draw !== null) baseOdds.moneyline.draw = draw;
        }
        const sp = spreadFrom(spreads?.outcomes?.find(o => o.name === homeName),
                              spreads?.outcomes?.find(o => o.name === awayName));
        if (sp) baseOdds.spread = sp;
        const over = totals?.outcomes?.find(o => o.name === 'Over');
        const under = totals?.outcomes?.find(o => o.name === 'Under');
        if (over && under) baseOdds.total = { over: over.point, under: under.point };
        // A line with no moneyline is not a closing line any consumer can use.
        if (!baseOdds.moneyline) return;
        const match = start.row;
        const odds = stampKickoff({ ...baseOdds }, baseOdds.captured_at, match.start_time);
        // The shared rule decides, so this writer holds no comparison of its own.
        if (odds._kickoff?.verified !== true) {
            console.warn(`[closing-odds] ${match.id}: not before kickoff, not written`);
            return;
        }
        const oddsJson = JSON.stringify(odds);
        const result = await this._d1Run(
            `UPDATE ${match.table} SET closing_odds = ?
             WHERE id = ? AND closing_odds IS NULL`,
            [oddsJson, match.id]
        );
        // D1 says how many rows changed. Zero means the row already had its
        // line, so there is nothing to record; an unknown count is recorded.
        if (result?.changes === 0) {
            console.warn(`[closing-odds] ${match.id}: already had a closing line, not written`);
            return;
        }
        // change_log entry — Brief Freshness Guard reads this to
        // flag stale briefs when closing odds shift after pub.
        await this._d1Query(
            `INSERT INTO change_log
               (game_id, source, field, old_value, new_value, ts)
             VALUES (?, 'closing_odds_capture', 'closing_odds', NULL, ?, datetime('now'))`,
            [match.id, oddsJson]
        ).catch(e => {
            // NOT SWALLOWED — the same defect as odds-backfill.js's, and
            // this is the other writer whose silence made 62 rows
            // unattributable. The write already succeeded; this only
            // makes its record's absence audible.
            console.warn(`[closing-odds] change_log insert FAILED for `
              + `${match.id} — this row will be unattributable: ${e.message}`);
        });
        console.log(`[closing-odds] captured ${start.home} vs ${start.away} → ${match.table}/${match.id}`);
    }

    // A D1 write, returning its meta (the `changes` count), or null without the
    // binding. DOs share the parent Worker's env, so ARCHIVE_DB is directly
    // accessible.
    async _d1Run(sql, params = []) {
        if (!this.env || !this.env.ARCHIVE_DB) return null;
        const r = await this.env.ARCHIVE_DB.prepare(sql).bind(...params).run();
        return r && r.meta ? r.meta : null;
    }

    // Thin D1 wrapper. Returns [] when the binding is missing so the capture
    // path can degrade silently.
    async _d1Query(sql, params = []) {
        if (!this.env || !this.env.ARCHIVE_DB) return [];
        const stmt = this.env.ARCHIVE_DB.prepare(sql);
        const bound = params.length ? stmt.bind(...params) : stmt;
        const isSelect = sql.trim().toUpperCase().startsWith('SELECT');
        if (isSelect) {
            const r = await bound.all();
            return r.results || [];
        }
        await bound.run();
        return [];
    }

    // ── Fetch one sport via relay self-call ───────────────────────────────
    async _fetchSport(sport, date) {
        const relayBase = this.env.RELAY_BASE
            || 'https://field-relay-nba.jeffunglesbee.workers.dev';
        try {
            const r = await fetch(
                `${relayBase}/v2/games?sport=${sport}&date=${date}`,
                { headers: { 'X-Ambient-Internal': '1' }, cf: { cacheTtl: 25 } }
            );
            if (!r.ok) return [];
            const data = await r.json();
            return data?.games ?? [];
        } catch (_) { return []; }
    }

    // ── Broadcast to all connected SSE clients ────────────────────────────
    _broadcast(eventType, data) {
        if (this._clients.size === 0) return;
        const dead = [];
        for (const [id, client] of this._clients) {
            try {
                client.write(eventType, data);
            } catch (_) {
                dead.push(id);
            }
        }
        dead.forEach(id => this._clients.delete(id));
    }

    // ── Keepalive ping to all clients ─────────────────────────────────────
    _sendPing() {
        if (this._clients.size === 0) return;
        this._broadcast('ping', { ts: Date.now() });
    }

    // ── Schedule next alarm (idempotent — resets if already set) ─────────
    //
    // CC-CMD-2026-09-12-ambient-do-setalarm-swallowed. This was
    // `.catch(() => {})`. alarm()'s ONLY re-arm is this method (line ~333,
    // under the comment "Always reschedule — never let the alarm die
    // silently"), so a swallowed rejection stops the poll loop with no log and
    // no signal anywhere.
    //
    // TWO CORRECTIONS to that CC-CMD's own framing, both traced at HEAD:
    //
    //   "the DO never wakes again" — not quite. The second call site is the
    //   client-connect path ("might be the first client today"), so a new
    //   connection re-arms a dead instance. The damaging window is clients
    //   already connected, alarm dead, nobody new arriving: the DO looks alive
    //   and silently stops emitting. Real, and bounded by the next connect.
    //
    //   "fix the class, not the instance" — the class is one instance.
    //   bracket-do.js and user-do.js call setAlarm nowhere; game-do.js awaits
    //   it unguarded at :403 and :419, so a rejection there PROPAGATES out of
    //   alarm() instead of vanishing. Loud, not silent — a different posture,
    //   and not changed here (Rule 69).
    //
    // Posture: log, then retry EXACTLY ONCE. The retry is bounded by the
    // parameter rather than by a timer or a loop — _isRetry makes two attempts
    // total and the second failure only logs. The CC-CMD's own warning was
    // that "a tight retry loop inside a DO burns wall-clock on every tick";
    // this cannot loop, because the recursive call always passes true.
    _scheduleAlarm(delayMs, _isRetry = false) {
        this.ctx.storage.setAlarm(Date.now() + delayMs).catch(e => {
            let id = '(id unavailable)';
            try { id = String(this.ctx.id); } catch (_) { /* id is diagnostic only */ }
            const msg = (e && e.message) || String(e);
            if (_isRetry) {
                console.error(`[AmbientDO] setAlarm retry ALSO failed id=${id} delayMs=${delayMs}: ${msg} `
                            + `— this instance will not poll again until a client connects`);
                return;
            }
            console.error(`[AmbientDO] setAlarm failed id=${id} delayMs=${delayMs}: ${msg} — retrying once`);
            this._scheduleAlarm(delayMs, true);
        });
    }

    // ── BSD WebSocket integration (CC-CMD-D) ──────────────────────────────
    // Opens a persistent outbound WS to BSD for live soccer tracking.
    // Subscription model: one socket, subscribe/unsubscribe per event_id.
    // BSD sends: livedata (ball x/y ~5s), event (stats ~30s), odds (on change).
    // We fan out livedata + event frames — odds are handled by /bsd/events/:id/odds REST.
    async _bsdConnect(token) {
        if (this._bsdSocket?.readyState === 1) return; // already OPEN
        this._bsdToken = token;
        try {
            const wsUrl = `wss://sports.bzzoiro.com/ws/live/?token=${token}`;
            this._bsdSocket = new WebSocket(wsUrl);
            this._bsdSocket.addEventListener('open', () => {
                console.log('[AmbientDO] BSD WS connected');
                for (const id of this._bsdSubscribed) {
                    try {
                        this._bsdSocket.send(JSON.stringify({ action: 'subscribe', event_id: Number(id) }));
                    } catch (_) {}
                }
            });
            this._bsdSocket.addEventListener('message', (evt) => {
                this._bsdOnFrame(evt.data);
            });
            this._bsdSocket.addEventListener('close', () => {
                console.log('[AmbientDO] BSD WS closed — reconnecting in 15s');
                this._bsdSocket = null;
                this._bsdReconnectTimer = setTimeout(() => this._bsdConnect(this._bsdToken), 15_000);
            });
            this._bsdSocket.addEventListener('error', (e) => {
                console.error('[AmbientDO] BSD WS error', e?.message || e);
            });
        } catch (e) {
            console.error('[AmbientDO] BSD WS connect failed:', e.message);
        }
    }

    _bsdOnFrame(rawData) {
        try {
            const frame = JSON.parse(rawData);
            if (!frame?.type) return;
            if (frame.type !== 'livedata' && frame.type !== 'event') return;
            const eventId = String(frame.event_id || '');
            if (!eventId) return;
            this._bsdNoteFrame(eventId);
            const payload = frame.type === 'livedata'
                ? { type: 'bsd:ball', id: eventId, uts: frame.uts,
                    // FIXED 2026-07-03: real, confirmed gap (A6) -- the
                    // actual BSD raw WS frame shape for coordinates can't
                    // be verified without a live connection (not testable
                    // from outside a live match). Rather than guess and
                    // risk being wrong either way, handles both a real
                    // array (original assumption) and a single {x,y}
                    // object defensively -- whichever shape BSD actually
                    // sends, ball position won't be silently dropped.
                    // OBSERVED 2026-10-28 (outbox/bsd-ws-frames-*.jsonl): a
                    // livedata frame is an INCIDENT -- uts, side, situation, time,
                    // commentary -- and `coordinates` is a sliding window of up to
                    // four {x, y} points, NEWEST FIRST: in 92 of 99 consecutive
                    // multi-point pairs (events 602352, 602347, DFB Pokal) the next
                    // frame is the previous one with new points prepended, in 0
                    // appended. This used to take the LAST element, which is the
                    // OLDEST point (the 2026-06-25 spec assumed otherwise; nothing
                    // had been seen). It is [] on all 14 frames of event 602466
                    // (Categoria Primera A), so coords is null there.
                    coords: Array.isArray(frame.coordinates)
                        ? (frame.coordinates[0] || null)
                        : (frame.coordinates || null),
                    situation: frame.situation,
                    // Vendor fields, forwarded under the vendor's names (Rule
                    // 60) and unchanged (Rule 47): which side the incident
                    // belongs to, the minute it is stamped with, and its words.
                    side: frame.side, time: frame.time, commentary: frame.commentary }
                : { type: 'bsd:stats', id: eventId,
                    // CORRECTED 2026-10-28: this read frame.minute and
                    // frame.period, which an event frame does not have --
                    // the clock is the nested `time` object (minute, second,
                    // display, period, injury_time, period_started_at_uts,
                    // status, kickoff_at),
                    // and both fields reached every client as absent.
                    // Forwarded whole, under the vendor's name.
                    time: frame.time, score: frame.score, stats: frame.stats,
                    // FIXED 2026-07-03: real, precise bug -- this payload
                    // never included shotmap/momentum, but the client's
                    // frame handler explicitly checks `data.shots ||
                    // data.shotmap`. BSD's REST API (confirmed extensively
                    // this session, same underlying stats system) returns
                    // shotmap/momentum as siblings of `stats` at the top
                    // level -- inferring (not directly observed on a raw
                    // WS frame, being honest about that) the WebSocket
                    // "event" frame carries the same real fields, just
                    // never extracted/forwarded here. Shots/momentum data
                    // was very likely being silently dropped at this exact
                    // relay layer for every live game, every frame.
                    // OBSERVED 2026-10-28: the inference above did not hold. 55
                    // recorded event frames carry no shotmap or momentum key
                    // (keys: type, event_id, home, away, score, time, stats,
                    // websocket_plus); these stay null until a frame has one.
                    // 2026-10-29: the shotmap now comes from the REST poll (_bsdPollOne), handed over ONCE per
                    // poll so it is not re-sent with every event frame to every client; a frame that carries
                    // its own is forwarded as before. null means "nothing new", never "no shots".
                    shotmap: this._bsdShotmapOnce(eventId) ?? (frame.shotmap || null),
                    momentum: frame.momentum || null }
            // Fan out via existing _broadcast — clients filter frames locally by id
            this._broadcast(payload.type, payload);
        } catch (_) {}
    }

    _bsdNoteFrame(eventId) {
        this._bsdLastFrameAt.set(eventId, Date.now());
    }

    // The polled array for an event, once. Returns null when there is none or it has already been sent.
    _bsdShotmapOnce(eventId) {
        const s = this._bsdShot.get(eventId);
        if (!s || !s.pending) return null;
        s.pending = false;
        return s.shotmap;
    }

    async _bsdSubscribe(eventId) {
        this._bsdSubscribed.add(String(eventId));
        // A client that activates later gets the cached array on the next stats frame, not at the next poll.
        const cached = this._bsdShot.get(String(eventId));
        if (cached) cached.pending = true;
        this._bsdPollStart();
        if (this._bsdSocket?.readyState === 1) {
            try {
                this._bsdSocket.send(JSON.stringify({ action: 'subscribe', event_id: Number(eventId) }));
            } catch (_) {}
        }
    }

    async _bsdUnsubscribe(eventId) {
        this._bsdSubscribed.delete(String(eventId));
        this._bsdShot.delete(String(eventId));
        this._bsdLastFrameAt.delete(String(eventId));
        if (this._bsdSubscribed.size === 0) this._bsdPollStop();
        if (this._bsdSocket?.readyState === 1) {
            try {
                this._bsdSocket.send(JSON.stringify({ action: 'unsubscribe', event_id: Number(eventId) }));
            } catch (_) {}
        }
        if (this._bsdSubscribed.size === 0 && this._bsdSocket) {
            try { this._bsdSocket.close(); } catch (_) {}
            this._bsdSocket = null;
        }
    }

    // ── BSD stats poll (begin) ────────────────────────────────────────────
    _bsdPollStart() {
        if (this._bsdPollTimer) return;
        this._bsdPollTimer = setTimeout(() => this._bsdPollTick(), BSD_POLL_INTERVAL_MS);
    }

    _bsdPollStop() {
        if (this._bsdPollTimer) clearTimeout(this._bsdPollTimer);
        this._bsdPollTimer = null;
    }

    // One tick: do a round, then arm the next while anything is still subscribed. A round that throws is logged
    // and spends nothing it did not count first.
    async _bsdPollTick() {
        this._bsdPollTimer = null;
        try {
            if (!this._bsdPollBusy && this._bsdSubscribed.size > 0) {
                this._bsdPollBusy = true;
                try { await this._bsdPollRound(); } finally { this._bsdPollBusy = false; }
            }
        } catch (e) {
            console.error('[AmbientDO] BSD stats poll round failed:', e?.message || e);
        } finally {
            if (this._bsdSubscribed.size > 0) this._bsdPollStart();
        }
    }

    async _bsdPollLoad() {
        if (this._bsdPollState) return this._bsdPollState;
        const s = await this.ctx.storage.get(BSD_POLL_STORAGE_KEY);
        const ok = s && typeof s.day === 'string' && Number.isFinite(s.calls);
        this._bsdPollState = ok ? s : { day: null, calls: 0, stopped: null, capReachedAt: null, last: null };
        return this._bsdPollState;
    }

    async _bsdPollRound() {
        const st = await this._bsdPollLoad();
        const now = Date.now();
        const day = new Date(now).toISOString().slice(0, 10);
        if (st.day !== day) { st.day = day; st.calls = 0; st.stopped = null; st.capReachedAt = null; }
        if (st.stopped) return;
        for (const id of [...this._bsdSubscribed]) {
            const seen = this._bsdLastFrameAt.get(id);
            if (seen === undefined || now - seen > BSD_POLL_FRESH_MS) continue;   // not streaming: nothing to poll
            // No token means no request, so it is not a call and does not spend the cap.
            if (!this._bsdToken) { this._bsdPollRecord('no-token', id, null, st.calls); break; }
            if (st.calls >= BSD_POLL_DAILY_CAP) {
                if (!st.capReachedAt) {
                    st.capReachedAt = now;
                    await this.ctx.storage.put(BSD_POLL_STORAGE_KEY, st);
                    this._bsdPollRecord('cap-reached', id, null, st.calls);
                }
                break;
            }
            st.calls++;
            await this.ctx.storage.put(BSD_POLL_STORAGE_KEY, st);   // counted and stored BEFORE the request is made
            await this._bsdPollOne(id, st);
            if (st.stopped) break;
        }
    }

    async _bsdPollOne(id, st) {
        let kind;
        let status = null;
        try {
            const r = await fetch(`${BSD_POLL_BASE}/api/v2/events/${encodeURIComponent(id)}/stats/`, {
                headers: { Authorization: `Token ${this._bsdToken}`, 'User-Agent': 'FIELD/1.0', Accept: 'application/json' },
                signal: AbortSignal.timeout(BSD_POLL_TIMEOUT_MS),
            });
            status = r.status;
            if (r.status === 429 || r.status === 401 || r.status === 402 || r.status === 403) {
                // Stopped for the rest of this UTC day whatever Retry-After says: the cap and the day are the budget.
                kind = `stopped-${r.status}`;
                st.stopped = { day: st.day, reason: String(r.status), retryAfter: r.headers.get('retry-after'), at: Date.now() };
            } else if (!r.ok) {
                kind = 'http-error';
            } else {
                const body = await r.json();
                if (Array.isArray(body?.shotmap)) {
                    // The vendor's array, unchanged. [] is "no shots yet", and is stored as [].
                    this._bsdShot.set(id, { shotmap: body.shotmap, at: Date.now(), pending: true });
                    kind = 'ok';
                } else {
                    kind = 'no-shotmap-array';   // absent is not empty: nothing is stored
                }
            }
        } catch (e) {
            kind = 'fetch-error';
            console.error('[AmbientDO] BSD stats poll failed:', e?.message || e);
        }
        st.last = { id, kind, status, at: Date.now() };
        if (st.stopped) await this.ctx.storage.put(BSD_POLL_STORAGE_KEY, st);
        this._bsdPollRecord(kind, id, status, st.calls);
    }

    // Telemetry: one datapoint per attempt. Rule 5: a failure here never breaks the poll or the fan-out.
    _bsdPollRecord(kind, id, status, calls) {
        try {
            if (!this.env?.JQ_ANALYTICS) return;
            this.env.JQ_ANALYTICS.writeDataPoint({
                indexes: [BSD_POLL_INDEX],
                blobs: [kind, String(id), String(status ?? 'none')],
                doubles: [1, calls],
            });
        } catch (e) {
            console.error('[AmbientDO] BSD poll datapoint failed:', e?.message || e);
        }
    }

    // What /ambient/state reports. Reads storage so a fresh instance is not mistaken for "no polls today".
    async _bsdPollView() {
        try {
            const st = await this._bsdPollLoad();
            return { cap: BSD_POLL_DAILY_CAP, intervalMs: BSD_POLL_INTERVAL_MS, freshMs: BSD_POLL_FRESH_MS,
                     day: st.day, calls: st.calls, stopped: st.stopped, capReachedAt: st.capReachedAt, last: st.last,
                     timerArmed: this._bsdPollTimer !== null,
                     shotmapsCached: [...this._bsdShot.entries()].map(([id, v]) => ({ id, shots: v.shotmap.length, at: v.at })) };
        } catch (e) {
            return { error: String(e?.message || e) };
        }
    }
    // ── BSD stats poll (end) ──────────────────────────────────────────────
}

// ── Helpers ───────────────────────────────────────────────────────────────

// ── Odds API credit guard (KV-backed, monthly) ───────────────────────────
// Mirrors src/index.js consumeOddsCredit() using the same FIELD_JOURNALISM
// KV key (`odds:credits:YYYY-MM`). Cross-process circuit breaker — when the
// monthly cumulative cost hits ODDS_HARD_LIMIT we abort outgoing fetches.
// Degrade-open on KV failure to avoid blocking live coverage on a KV blip.
// Kept in sync with src/index.js ODDS_HARD_LIMIT (85 K — 100 K paid plan
// minus 15 K reserved for special projects, per commit 0f39fdf).
async function _consumeAmbientOddsCredit(env, units, site = 'unattributed') {
    if (!env || !env.FIELD_JOURNALISM) return true;
    return chargeOdds(env, units, site);
}

// Spec Gap 6: priority-tier cooldown for odds polling.
// Date-based postseason detection + sport defaults.
function _getOddsCooldown(sport) {
    const month = new Date().getUTCMonth(); // 0-indexed
    // WC knockout: July (month 6) = high priority
    if (sport === 'wc26' && month >= 6) return ODDS_PRIORITY.high;
    if (sport === 'wc26') return ODDS_PRIORITY.medium; // group stage
    // NBA/NHL: June = Finals → high
    if ((sport === 'nba' || sport === 'nhl') && month === 5) return ODDS_PRIORITY.high;
    // Low-priority sports
    if (sport === 'mls' || sport === 'wnba') return ODDS_PRIORITY.low;
    // Default: medium
    return ODDS_PRIORITY.medium;
}

// Fuzzy team-name match (mirrors teamNameMatch in index.js).
// Lightweight inline version for AmbientDO — avoids cross-module import.
function _teamMatch(a, b) {
    if (!a || !b) return false;
    const norm = s => s.toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
    const na = norm(a), nb = norm(b);
    if (na === nb) return true;
    // 5-char prefix overlap
    if (na.length >= 5 && nb.length >= 5) {
        if (nb.includes(na.slice(0, 5)) || na.includes(nb.slice(0, 5))) return true;
    }
    return false;
}

// Estimate game lateness (0→1) from period number.
// Used in urgency formula: late-game WP swings are more dramatic.
function _estimateLateness(sport, period) {
    if (!period || period <= 0) return 0;
    const totalPeriods = { nba: 4, nhl: 3, mlb: 9, wnba: 4 };
    const total = totalPeriods[sport] || 2; // soccer = 2 halves
    return Math.min(1, period / total);
}
