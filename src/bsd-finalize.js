// A stored BSD match is written by the endgame capture while the match is still in play, and a finished match is never
// captured again, so the copy a viewer opens afterwards stops at about the 90th minute. This pass goes back once full
// time has passed and replaces it. The first capture is kept beside it as <name>.first.json.
//
// Measured 2026-12-26 on a sample of 160 of 1,762 stored matches: 153 had no full-time marker. Of 29 of those compared
// with what BSD served the same day, 22 held fewer shots (outbox/bsd-stored-copy-2026-12-26.md).
//
// BSD writes FT at 90' before extra time too, so FT in a stored copy does not show that copy is complete. That is why the
// pass goes by when the last capture was taken, asks BSD again, and keeps the earlier copy whenever the content changes.

import { todoFrom, acceptLineups, classifyStatus, addTry, lineupsKey } from './bsd-lineups.js';

const BASE = 'https://sports.bzzoiro.com';

/** The provider's full-time period marker. Extra-time and shootout matches carry it too. */
export const isFullTime = (body) =>
    Array.isArray(body?.incidents) && body.incidents.some((i) => i?.type === 'period' && i.text === 'FT');

const SETTLE_MS = 60 * 60 * 1000;     // the last capture is around the 90th minute; an hour later the match is over
const RETRY_MS = 6 * 60 * 60 * 1000;
const MAX_TRIES = 8;                  // about two days of asking, then the copy is left as it is
const PER_RUN = 100;                  // matches a run; it was 10 until 2027-01-01
const RUN_MS = 10 * 60 * 1000;        // a run takes no new match after ten minutes. Measured 2027-01-01 over four runs: 4.4, 4.7, 4.6 and 8.6 s a match, so 100 matches take between 7 and 15 of the 15 minutes a cron run may last

const json = { contentType: 'application/json' };
const shots = (body) => (Array.isArray(body?.shotmap) ? body.shotmap.length : 0);
const parse = (buf) => {
    try { return JSON.parse(new TextDecoder().decode(buf)); } catch { return null; }
};

async function pendingMatches(bucket, now) {
    const pending = [];
    let cursor;
    do {
        const page = await bucket.list({ prefix: 'bsd/', cursor, include: ['customMetadata'] });
        for (const o of page.objects) {
            if (!o.key.endsWith('/incidents.json')) continue;
            const meta = o.customMetadata || {};
            const tries = Number(meta.tries || 0);
            if (meta.final === 'true' || tries >= MAX_TRIES) continue;
            if (now - o.uploaded.getTime() < (tries ? RETRY_MS : SETTLE_MS)) continue;
            pending.push({ base: o.key.slice(0, -'/incidents.json'.length), tries, uploaded: o.uploaded.getTime() });
        }
        cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    // never asked first, newest first: a match that will not finalize cannot hold the others back
    return pending.sort((a, b) => a.tries - b.tries || b.uploaded - a.uploaded);
}

/** Keep the first capture under <name>.first.json, once. */
async function keepFirst(bucket, key, text) {
    const kept = key.replace(/\.json$/, '.first.json');
    if (!(await bucket.head(kept))) await bucket.put(kept, text, { httpMetadata: json });
}

async function countTry(bucket, base, tries) {
    const held = await bucket.get(`${base}/incidents.json`);
    if (!held) return;
    await bucket.put(`${base}/incidents.json`, await held.arrayBuffer(), {
        httpMetadata: json,
        customMetadata: { ...held.customMetadata, tries: String(tries + 1) },
    });
}

/**
 * Re-read up to `perRun` finished matches from BSD and store the full-time copy. A run takes no new match once RUN_MS has
 * passed since it began, the listing of the store included; `stopped` then reads 'time' (a refusal puts BSD's status there).
 * `incidents.json` is written last and marked `final`, so a pass that dies part way is taken up again.
 */
export async function finalizeBsdCaptures({ bucket, token, fetchImpl = fetch, now = Date.now(), perRun = PER_RUN, clock = Date.now }) {
    const started = clock();
    const pending = await pendingMatches(bucket, now);
    const done = { pending: pending.length, finalized: 0, notYet: 0, failed: 0, stopped: null };

    const read = async (id, what) => {
        const r = await fetchImpl(`${BASE}/api/v2/events/${id}/${what}/`, {
            headers: { Authorization: `Token ${token}`, 'User-Agent': 'FIELD/1.0', Accept: 'application/json' },
            signal: AbortSignal.timeout(6000),
        });
        if ([401, 402, 403, 429].includes(r.status)) {
            done.stopped = r.status;
            return null;
        }
        if (!r.ok) return null;
        const buf = await r.arrayBuffer();
        const body = parse(buf);
        return body ? { buf, body } : null;
    };

    for (const match of pending.slice(0, perRun)) {
        if (clock() - started >= RUN_MS) { done.stopped = 'time'; break; }
        const { base, tries } = match;
        const id = base.slice(base.lastIndexOf('/') + 1);
        try {
            const incidents = await read(id, 'incidents');
            if (done.stopped) break;
            if (!incidents || !isFullTime(incidents.body)) {
                done.notYet++;
                await countTry(bucket, base, tries);
                continue;
            }
            const stats = await read(id, 'stats');
            if (done.stopped) break;

            const heldStats = await bucket.get(`${base}/stats.json`);
            const heldStatsText = heldStats ? await heldStats.text() : null;
            const heldShots = shots(heldStatsText ? parse(new TextEncoder().encode(heldStatsText)) : null);
            // an answer with no shots never replaces a copy that has them
            if (!stats || (heldShots > 0 && shots(stats.body) === 0)) {
                done.failed++;
                await countTry(bucket, base, tries);
                continue;
            }

            const heldIncidents = await bucket.get(`${base}/incidents.json`);
            const heldIncidentsText = heldIncidents ? await heldIncidents.text() : null;
            const meta = { ...(heldIncidents?.customMetadata || {}), captured: new Date(now).toISOString(), final: 'true' };
            delete meta.tries;
            const changes = (held, answer) => held !== null && held !== new TextDecoder().decode(answer.buf);

            if (changes(heldStatsText, stats)) await keepFirst(bucket, `${base}/stats.json`, heldStatsText);
            await bucket.put(`${base}/stats.json`, stats.buf, { httpMetadata: json, customMetadata: { ...meta, type: 'stats' } });

            const positions = stats.body.average_positions;
            if (positions && typeof positions === 'object' && Object.keys(positions).length > 0) {
                await bucket.put(`${base}/average-positions.json`, JSON.stringify(positions), {
                    httpMetadata: json,
                    customMetadata: { ...meta, type: 'average-positions', source: 'stats-embedded' },
                });
            }

            if (changes(heldIncidentsText, incidents)) await keepFirst(bucket, `${base}/incidents.json`, heldIncidentsText);
            await bucket.put(`${base}/incidents.json`, incidents.buf, {
                httpMetadata: json,
                customMetadata: { ...meta, type: 'incidents' },
            });
            done.finalized++;
        } catch (e) {
            done.failed++;
            console.error('[BSD-FINALIZE]', base, e.message);
        }
    }
    return done;
}

// ── The lineups lane ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// A finished match has its lineup stored beside its incidents and stats: bsd/<prefix>/<id>/lineups.json, BSD's body byte for byte. The runner
// (scripts/backfill-bsd-lineups.mjs) drained the backlog of 1,774 matches on 2026-12-29; this lane keeps up with the matches that finish after it
// (3 a day, at most 29 on the busiest of 14 days). docs/CC-CMD-2026-12-27-bsd-lineups-capture.md, task 2. The rules (which matches, what is accepted, what a
// status means, what a try is) are src/bsd-lineups.js, the same module the runner uses.
//
// A separate pass from finalizeBsdCaptures, with its own listing and its own try/catch: a failure here never reaches the full-time pass, and the other way
// round. It does not rewrite incidents.json (that would reset the `uploaded` time the settle rule reads), so its tries are kept in ONE small object,
// LANE_LEDGER_KEY, which is outside bsd/ and so is no part of any match's keys.

export const LANE_PER_RUN = 10;                 // 240 a day against a busiest day of 29 arrivals
const LANE_RETRY_MS = 6 * 60 * 60 * 1000;       // a match BSD did not answer for is not asked again for six hours, or three tries would be spent in three hourly passes
const LANE_TRANSIENT_STREAK = 3;                // BSD is not answering: stop, and record nothing about these matches
export const LANE_LEDGER_KEY = 'ledgers/bsd-lineups-lane.json';

/** incidents.json of matches whose full-time copy is stored, and every lineups.json key: the two sets todoFrom needs. */
async function listForLineups(bucket) {
    const listing = [];
    let cursor;
    do {
        const page = await bucket.list({ prefix: 'bsd/', cursor, include: ['customMetadata'] });
        for (const o of page.objects) {
            if (o.key.endsWith('/lineups.json')) listing.push({ key: o.key, uploaded: o.uploaded });
            else if (o.key.endsWith('/incidents.json') && (o.customMetadata || {}).final === 'true') listing.push({ key: o.key, uploaded: o.uploaded });
        }
        cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return listing;
}

/** The lane's tries, or null when the object exists and is not a JSON object: it is never replaced by an empty one. */
async function readLaneLedger(bucket) {
    const held = await bucket.get(LANE_LEDGER_KEY);
    if (!held) return {};
    try {
        const parsed = JSON.parse(await held.text());
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

/**
 * Ask BSD for the lineup of up to `perRun` finished matches that have none, oldest first, and store each accepted sheet verbatim.
 * A refusal (not confirmed, thin, wrong event, a 4xx about the match) is a try; three tries and the match is left alone. An answer that is not an answer
 * (a 5xx, a timeout) is not a try: it only holds the match back for six hours, and three of them in a row end the pass without recording anything.
 * A 401, 402, 403 or 429 ends the pass.
 */
export async function captureLineups({ bucket, token, fetchImpl = fetch, now = Date.now(), perRun = LANE_PER_RUN }) {
    const done = { lane: 'lineups', finalMatches: 0, haveLineups: 0, givenUp: 0, tooFresh: 0, todo: 0, waiting: 0, asked: 0, written: 0, refused: 0, transient: 0, stopped: null, ledger: 'ok', error: null };
    try {
        const held = await readLaneLedger(bucket);
        if (held === null) { done.ledger = 'corrupt'; return done; }
        const { todo, counts } = todoFrom(await listForLineups(bucket), { now, ledger: held });
        Object.assign(done, { finalMatches: counts.incidents, haveLineups: counts.haveLineups, givenUp: counts.refused, tooFresh: counts.tooFresh, todo: counts.todo });
        const at = new Date(now).toISOString();
        const eligible = todo.filter((m) => {
            const e = held[`${m.prefix}/${m.id}`];
            return !e || !(now - Date.parse(e.last) < LANE_RETRY_MS);
        });
        done.waiting = todo.length - eligible.length;

        const next = { ...held };
        const heldBack = [];        // keys BSD did not answer for, in the order asked
        let streak = 0, changed = false;
        for (const m of eligible.slice(0, perRun)) {
            const key = `${m.prefix}/${m.id}`;
            done.asked++;
            let r = null;
            try {
                r = await fetchImpl(`${BASE}/api/v2/events/${m.id}/lineups/`, {
                    headers: { Authorization: `Token ${token}`, 'User-Agent': 'FIELD/1.0', Accept: 'application/json' },
                    signal: AbortSignal.timeout(6000),
                });
            } catch {
                r = null;           // a network error or a timeout is BSD not answering
            }
            const kind = r ? classifyStatus(r.status) : 'transient';
            if (kind === 'stop') { done.stopped = r.status; break; }
            if (kind === 'transient') {
                done.transient++; streak++; heldBack.push(key);
                if (streak >= LANE_TRANSIENT_STREAK) break;
                continue;
            }
            streak = 0;
            let verdict;
            let buf = null;
            if (kind === 'terminal') {
                verdict = { ok: false, reason: `http_${r.status}` };
            } else {
                buf = await r.arrayBuffer();
                let body;
                try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf)); } catch { body = undefined; }
                verdict = acceptLineups(body, m.id);
                if (verdict.ok) verdict.sheet = body;
            }
            if (verdict.ok) {
                await bucket.put(lineupsKey(m.prefix, m.id), buf, {
                    httpMetadata: json,
                    customMetadata: {
                        type: 'lineups', captured: at, lineup_status: String(verdict.sheet.lineup_status),
                        bsd_updated_at: typeof verdict.sheet.updated_at === 'string' ? verdict.sheet.updated_at : '', source: 'finalize',
                    },
                });
                done.written++;
                if (key in next) { delete next[key]; changed = true; }
            } else {
                next[key] = addTry(next[key], verdict.reason, at);
                done.refused++; changed = true;
            }
        }
        // matches BSD did not answer for are held back six hours, unless the pass ended because BSD stopped answering: then nothing is recorded about the last run of them
        for (const key of streak >= LANE_TRANSIENT_STREAK ? heldBack.slice(0, heldBack.length - streak) : heldBack) {
            const prev = next[key];
            next[key] = { reason: 'transient', tries: prev && Number.isInteger(prev.tries) ? prev.tries : 0, first: prev && prev.first ? prev.first : at, last: at };
            changed = true;
        }
        if (changed) await bucket.put(LANE_LEDGER_KEY, JSON.stringify(next), { httpMetadata: json });
    } catch (e) {
        done.error = e.message;
        console.error('[BSD-LINEUPS]', e.message);
    }
    return done;
}
