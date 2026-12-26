// A stored BSD match is written by the endgame capture while the match is still in play, and a finished match is never
// captured again, so the copy a viewer opens afterwards stops at about the 90th minute. This pass goes back once full
// time has passed and replaces it. The first capture is kept beside it as <name>.first.json.
//
// Measured 2026-12-26 on a sample of 160 of 1,762 stored matches: 153 had no full-time marker. Of 29 of those compared
// with what BSD served the same day, 22 held fewer shots (outbox/bsd-stored-copy-2026-12-26.md).
//
// BSD writes FT at 90' before extra time too, so FT in a stored copy does not show that copy is complete. That is why the
// pass goes by when the last capture was taken, asks BSD again, and keeps the earlier copy whenever the content changes.

const BASE = 'https://sports.bzzoiro.com';

/** The provider's full-time period marker. Extra-time and shootout matches carry it too. */
export const isFullTime = (body) =>
    Array.isArray(body?.incidents) && body.incidents.some((i) => i?.type === 'period' && i.text === 'FT');

const SETTLE_MS = 60 * 60 * 1000;     // the last capture is around the 90th minute; an hour later the match is over
const RETRY_MS = 6 * 60 * 60 * 1000;
const MAX_TRIES = 8;                  // about two days of asking, then the copy is left as it is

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
 * Re-read up to `perRun` finished matches from BSD and store the full-time copy.
 * `incidents.json` is written last and marked `final`, so a pass that dies part way is taken up again.
 */
export async function finalizeBsdCaptures({ bucket, token, fetchImpl = fetch, now = Date.now(), perRun = 10 }) {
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
