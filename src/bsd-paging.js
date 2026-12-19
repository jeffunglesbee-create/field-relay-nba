// src/bsd-paging.js
// docs/CC-CMD-2026-12-18-archive-streams-gap.md section 8 (found 2026-12-18 by a parallel session): GET /bsd/events/:id/broadcasts forwarded BSD's FIRST page, at most 50 rows, though the body states `count`
// (4 of 5 sampled events: 50 of 121, 50 of 51, 50 of 122, 50 of 232). A caller filtering for a territory then reads a subset, and a game whose local feed is on a later page looks national-only.
//
// The vendor's paging parameter for this endpoint is NOT KNOWN: the body carries `count` and `results` and no `next`. So this reads the rest by trying, in order, the strategies the relay's other BSD routes
// use or that a Django REST endpoint offers, and accepts a strategy only when it returns rows not seen before (by row `id`). A strategy that adds nothing is dropped, so a parameter the vendor ignores
// cannot loop or duplicate. If no strategy completes the listing the result says `complete: false` and the caller must NOT treat the rows as the whole listing. The strategy that worked is returned, so the
// first production read names the parameter (header X-Broadcast-Paging).
//
// Pure given `get`: get(query) -> Promise<{ status, json }>, query is {} | { limit } | { limit, page } | { limit, offset } | { url }.

export const PAGE_SIZE = 200;
export const MAX_CALLS = 10;

/** The rows of a body: the body when it is an array, else the first of results, data, broadcasts that is present (an empty array is a real answer); null when the shape is unknown. Pure. */
export function rowsOf(json) {
    if (Array.isArray(json)) return json;
    if (json === null || typeof json !== 'object') return null;
    for (const k of ['results', 'data', 'broadcasts']) {
        const v = json[k];
        if (v) return Array.isArray(v) ? v : null;
    }
    return null;
}

const keyOf = (row) => (row !== null && typeof row === 'object' && row.id !== undefined && row.id !== null ? `id:${row.id}` : `json:${JSON.stringify(row)}`);

/** Reads every page it can. Returns { ok:false, status } when the first read fails, else { ok:true, rows, declared, complete, strategy, calls, firstJson } where complete is true, false, or null (no count stated). */
export async function readAllPages(get, { pageSize = PAGE_SIZE, maxCalls = MAX_CALLS } = {}) {
    let calls = 1;
    let first = await get({ limit: pageSize });
    // a vendor that refuses the limit parameter is asked again without it, and every later call leaves it out
    let useLimit = true;
    if (first.status !== 200 || rowsOf(first.json) === null) { calls++; useLimit = false; first = await get({}); }
    if (first.status !== 200) return { ok: false, status: first.status };
    const firstRows = rowsOf(first.json);
    if (firstRows === null) return { ok: true, rows: [], declared: null, complete: null, strategy: null, calls, firstJson: first.json };
    const declared = Number.isFinite(first.json?.count) ? first.json.count : null;
    const rows = firstRows.slice();
    const seen = new Set(rows.map(keyOf));
    if (declared === null) return { ok: true, rows, declared, complete: null, strategy: null, calls, firstJson: first.json };
    let strategy = null, lastJson = first.json, nextPage = 2;
    const dead = new Set();
    while (rows.length < declared) {
        let progressed = false;
        for (const name of ['next', 'page', 'offset']) {
            // the call bound lives here: once it is reached no strategy runs, nothing progresses, and the loop ends
            if (dead.has(name) || calls >= maxCalls) continue;
            let res;
            if (name === 'next') {
                const nxt = lastJson?.next;
                if (typeof nxt !== 'string' || nxt === '') { dead.add(name); continue; }
                calls++; res = await get({ url: nxt });
            } else if (name === 'page') { calls++; res = await get(useLimit ? { limit: pageSize, page: nextPage } : { page: nextPage }); }
            else { calls++; res = await get(useLimit ? { limit: pageSize, offset: rows.length } : { offset: rows.length }); }
            const got = res.status === 200 ? rowsOf(res.json) : null;
            const fresh = got === null ? [] : got.filter((r) => !seen.has(keyOf(r)));
            if (fresh.length === 0) { dead.add(name); continue; }
            for (const r of fresh) { seen.add(keyOf(r)); rows.push(r); }
            lastJson = res.json; strategy = name; if (name === 'page') nextPage++;
            progressed = true; break;
        }
        if (!progressed) break;
    }
    return { ok: true, rows, declared, complete: rows.length >= declared, strategy, calls, firstJson: first.json };
}
