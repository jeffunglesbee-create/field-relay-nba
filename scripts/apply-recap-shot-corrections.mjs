#!/usr/bin/env node
// Corrects the false shot claims in stored soccer recaps. Owner, 2026-12-28: "Yes, save the old text, push it, then write the corrections".
// The plan file holds every row's old and new text, so it is also the saved copy that MODE=restore writes back.
//   MODE=check    reads only
//   MODE=apply    old -> new, only where the stored text is exactly the saved old text
//   MODE=restore  new -> old, only where the stored text is exactly the new text
// Every run re-reads every row and fails unless each one holds the text the mode asks for.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const MODE = (process.env.MODE || 'check').toLowerCase();
const PLAN = process.env.PLAN_FILE || 'outbox/recap-shot-corrections-2026-12-28.json';
const OUT = process.env.OUT_FILE || `outbox/recap-shot-corrections-${MODE}-result.json`;

if (!['check', 'apply', 'restore'].includes(MODE)) throw new Error(`MODE must be check, apply or restore, not ${MODE}`);
if (!process.env.RELAY_SHARED_SECRET) throw new Error('RELAY_SHARED_SECRET is not set');

const sha = t => createHash('sha256').update(t).digest('hex');
const words = t => t.split(/\s+/).filter(Boolean).length;
const plan = JSON.parse(readFileSync(PLAN, 'utf8'));
const ids = plan.map(r => r.id);
if (new Set(ids).size !== ids.length) throw new Error('the plan names a row twice');
for (const r of plan) {
    if (sha(r.old_text) !== r.old_sha256 || sha(r.new_text) !== r.new_sha256) throw new Error(`plan hash mismatch: ${r.id}`);
    if (words(r.new_text) !== r.word_count) throw new Error(`plan word count mismatch: ${r.id}`);
}

async function d1(sql, params) {
    const r = await fetch(`${RELAY}/d1/execute`, {
        method: 'POST',
        headers: { 'X-FIELD-Relay': process.env.RELAY_SHARED_SECRET, 'Content-Type': 'application/json', 'User-Agent': 'field-recap-corrections' },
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
    for (let i = 0; i < ids.length; i += 90) {
        const part = ids.slice(i, i + 90);
        for (const row of await d1(`SELECT id, brief_text FROM briefs WHERE id IN (${part.map(() => '?').join(',')})`, part)) found.set(row.id, row.brief_text);
    }
    return found;
}

const [from, to] = MODE === 'restore' ? ['new_text', 'old_text'] : ['old_text', 'new_text'];
const stateOf = (r, stored) => (!stored.has(r.id) ? 'missing' : stored.get(r.id) === r[to] ? 'done' : stored.get(r.id) === r[from] ? 'pending' : 'other');
const tally = stored => plan.reduce((t, r) => {
    const state = stateOf(r, stored);
    t[state] = (t[state] || 0) + 1;
    return t;
}, {});

const before = await read();
let sent = 0;
const failed = [];
if (MODE !== 'check') {
    for (const r of plan) {
        if (stateOf(r, before) !== 'pending') continue;
        try {
            await d1('UPDATE briefs SET brief_text = ?, word_count = ? WHERE id = ? AND brief_text = ?', [r[to], words(r[to]), r.id, r[from]]);
            sent++;
        } catch (e) { failed.push({ id: r.id, error: e.message }); }
    }
}
const after = MODE === 'check' ? before : await read();

// check passes while every row holds one of the two planned texts; apply and restore pass only when every row holds the target text.
const acceptable = MODE === 'check' ? ['pending', 'done'] : ['done'];
const wrong = plan.filter(r => !acceptable.includes(stateOf(r, after))).map(r => ({ id: r.id, state: stateOf(r, after) }));
const result = { mode: MODE, at: new Date().toISOString(), planned: plan.length, before: tally(before), updates_sent: sent, after: tally(after), write_errors: failed, not_as_planned: wrong };
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
if (wrong.length || failed.length) { console.error(`FAIL: ${wrong.length} of ${plan.length} rows are not as planned`); process.exit(1); }
console.log(`PASS: ${plan.length} of ${plan.length} rows are as planned`);
