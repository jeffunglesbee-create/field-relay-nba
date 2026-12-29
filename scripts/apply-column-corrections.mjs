#!/usr/bin/env node
// Changes single columns of stored rows (brief dates, brief types, World Cup match ids), by id, guarded on the old value.
// Owner, 2026-12-29, to the six-hour plan: "Yes to all" (database changes after saving a copy).
// The plan file holds every row's old and new value, so it is also the saved copy that MODE=restore writes back.
//   MODE=check    reads only
//   MODE=apply    old -> new, only where the column still holds old_value
//   MODE=restore  new -> old, only where the column still holds new_value
// apply and restore write nothing if any planned row is missing, holds a third value, or its new match id is already held by
// another row. Every run re-reads every row and fails unless each one holds the value the mode asks for.
import { readFileSync, writeFileSync } from 'node:fs';

const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const MODE = (process.env.MODE || 'check').toLowerCase();
const PLAN = process.env.PLAN_FILE || 'outbox/column-corrections-2026-12-29.json';
const OUT = process.env.OUT_FILE || PLAN.replace(/\.json$/, `-${MODE}-result.json`);

if (!['check', 'apply', 'restore'].includes(MODE)) throw new Error(`MODE must be check, apply or restore, not ${MODE}`);
if (!process.env.RELAY_SHARED_SECRET) throw new Error('RELAY_SHARED_SECRET is not set');
if (OUT === PLAN) throw new Error('OUT_FILE must not be the plan file: the plan is the saved copy');

// Table and column names go into the SQL text, so only these pairs are accepted, each with the shape its values must have.
const DAY = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const TYPE = v => v === 'game_recap' || v === 'game_live';
const ID_OR_EMPTY = v => v === null || (typeof v === 'string' && /^\d+$/.test(v));
const ALLOWED = {
    'briefs.date': DAY,
    'briefs.brief_type': TYPE,
    'regular_season_games.bsd_event_id': ID_OR_EMPTY,
    'regular_season_games.home_team_id': ID_OR_EMPTY,
    'regular_season_games.away_team_id': ID_OR_EMPTY,
};
// A BSD event id names one match, so it may sit on one row only across both game tables.
const UNIQUE = ['regular_season_games.bsd_event_id'];

const plan = JSON.parse(readFileSync(PLAN, 'utf8'));
if (!Array.isArray(plan) || plan.length === 0) throw new Error('the plan is empty');
const keyOf = r => `${r.table}.${r.column}`;
const seen = new Set();
for (const r of plan) {
    const shape = ALLOWED[keyOf(r)];
    if (!shape) throw new Error(`column not allowed: ${keyOf(r)}`);
    if (typeof r.id !== 'string' || !r.id) throw new Error('a plan row has no id');
    if (!('old_value' in r) || !('new_value' in r) || !shape(r.old_value) || !shape(r.new_value)) throw new Error(`bad value for ${keyOf(r)}: ${r.id}`);
    if (r.old_value === r.new_value) throw new Error(`nothing to change: ${r.id}`);
    const k = `${keyOf(r)}|${r.id}`;
    if (seen.has(k)) throw new Error(`the plan names a row and column twice: ${k}`);
    seen.add(k);
}

async function d1(sql, params) {
    const r = await fetch(`${RELAY}/d1/execute`, {
        method: 'POST',
        headers: { 'X-FIELD-Relay': process.env.RELAY_SHARED_SECRET, 'Content-Type': 'application/json', 'User-Agent': 'field-column-corrections' },
        body: JSON.stringify({ sql, params }),
        signal: AbortSignal.timeout(30000),
    });
    const t = await r.text();
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${t.slice(0, 300)}`);
    const j = JSON.parse(t);
    if (j.ok === false || j.success === false) throw new Error(`relay error: ${j.error}`);
    // A reply with no results array is a broken read, never an empty table.
    if (!Array.isArray(j.results)) throw new Error(`no results array in the reply: ${t.slice(0, 300)}`);
    return j.results;
}

async function read() {
    const found = new Map();
    const byColumn = new Map();
    for (const r of plan) {
        if (!byColumn.has(keyOf(r))) byColumn.set(keyOf(r), []);
        byColumn.get(keyOf(r)).push(r.id);
    }
    for (const [key, ids] of byColumn) {
        const [table, column] = key.split('.');
        for (let i = 0; i < ids.length; i += 90) {
            const part = ids.slice(i, i + 90);
            for (const row of await d1(`SELECT id, ${column} AS v FROM ${table} WHERE id IN (${part.map(() => '?').join(',')})`, part)) found.set(`${key}|${row.id}`, row.v);
        }
    }
    return found;
}

const [from, to] = MODE === 'restore' ? ['new_value', 'old_value'] : ['old_value', 'new_value'];
const stateOf = (r, stored) => {
    const k = `${keyOf(r)}|${r.id}`;
    if (!stored.has(k)) return 'missing';
    const v = stored.get(k);
    return v === r[to] ? 'done' : v === r[from] ? 'pending' : 'other';
};
const tally = stored => plan.reduce((t, r) => {
    const state = stateOf(r, stored);
    const k = keyOf(r);
    t[k] = t[k] || {};
    t[k][state] = (t[k][state] || 0) + 1;
    return t;
}, {});

async function collisions() {
    const out = [];
    for (const r of plan) {
        if (!UNIQUE.includes(keyOf(r)) || r[to] === null) continue;
        const held = await d1(
            `SELECT id FROM regular_season_games WHERE ${r.column} = ? AND id <> ? UNION ALL SELECT id FROM postseason_games WHERE ${r.column} = ? AND id <> ?`,
            [r[to], r.id, r[to], r.id]);
        if (held.length) out.push({ id: r.id, column: r.column, value: r[to], held_by: held.map(h => h.id) });
    }
    return out;
}

const before = await read();
const clash = await collisions();
const blocked = plan.filter(r => ['missing', 'other'].includes(stateOf(r, before))).map(r => ({ id: r.id, column: keyOf(r), state: stateOf(r, before) }));
let sent = 0;
let changed = 0;
const failed = [];
if (MODE !== 'check' && blocked.length === 0 && clash.length === 0) {
    for (const r of plan) {
        if (stateOf(r, before) !== 'pending') continue;
        try {
            // IS, not =, so that an empty (NULL) old value is matched as well.
            await d1(`UPDATE ${r.table} SET ${r.column} = ? WHERE id = ? AND ${r.column} IS ?`, [r[to], r.id, r[from]]);
            sent++;
        } catch (e) { failed.push({ id: r.id, column: keyOf(r), error: e.message }); }
    }
}
const after = MODE === 'check' ? before : await read();
changed = plan.filter(r => stateOf(r, before) === 'pending' && stateOf(r, after) === 'done').length;

// check passes while every row holds one of the two planned values; apply and restore pass only when every row holds the target value.
const acceptable = MODE === 'check' ? ['pending', 'done'] : ['done'];
const wrong = plan.filter(r => !acceptable.includes(stateOf(r, after))).map(r => ({ id: r.id, column: keyOf(r), state: stateOf(r, after) }));
const result = {
    mode: MODE, at: new Date().toISOString(), plan_file: PLAN, planned: plan.length, before: tally(before),
    refused_before_writing: MODE !== 'check' && (blocked.length > 0 || clash.length > 0),
    blocked_rows: blocked, id_collisions: clash, updates_sent: sent, rows_changed: changed, after: tally(after), write_errors: failed, not_as_planned: wrong,
};
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
if (wrong.length || failed.length || clash.length) { console.error(`FAIL: ${wrong.length} of ${plan.length} rows are not as planned, ${clash.length} id collisions`); process.exit(1); }
console.log(`PASS: ${plan.length} of ${plan.length} rows are as planned`);
