#!/usr/bin/env node
// Census of stored post-game briefs joined to their game's FINAL score, for the design of layer 2d-score
// (docs/CC-CMD-2026-06-24-layer-2d-score.md, "DESIGN CHANGE 2026-12-29").
//
// WHAT IT DOES: pages every stored brief of the given types through the relay's own read route
// (GET /archive/query, 50 a page, `hasMore`), pulls each sport's games through GET /archive/sport/:sport
// (final scores), joins brief to game on `games.id = briefs.game_id` or `games.espn_event_id = briefs.game_id`,
// and writes one JSON line per brief to the path given. Read-only: GET requests only, 400 ms between them.
//
//   node outbox/score-claims-census-2026-12-29.mjs <out.jsonl>
//
// It prints "paged N of TOTAL briefs" per (type, source) and "joined J of N briefs to a final score", so the
// coverage is in the output (Rule 91). A brief that does not join is kept with game: null and is not measured.

import { writeFileSync, appendFileSync } from 'node:fs';

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const OUT = process.argv[2];
if (!OUT) { console.error('usage: node score-claims-census-2026-12-29.mjs <out.jsonl>'); process.exit(2); }

// The post-game types: the ones written after a final, with the final score handed to the quality chain.
// game_live is included and marked, because its running score is not the final and it is measured apart.
const SLICES = [
  ['game_brief', 'backfill'], ['game_recap', 'cron'], ['game_recap', 'completion-trigger'],
  ['game_recap', 'kv_sweep'], ['game_recap', 'kv_capture'], ['game_live', 'cron'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(path) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(RELAY + path);
    if (res.ok) return res.json();
    console.error(`  ${res.status} for ${path} (attempt ${attempt})`);
    await sleep(1500 * attempt);
  }
  throw new Error(`gave up on ${path}`);
}

writeFileSync(OUT, '');
const briefs = [];
for (const [type, source] of SLICES) {
  let offset = 0, got = 0, total = null;
  for (;;) {
    const d = await getJson(`/archive/query?brief_type=${type}&source=${source}&limit=50&offset=${offset}`);
    total = d.total; got += d.results.length; briefs.push(...d.results);
    if (!d.hasMore || d.results.length === 0) break;
    offset += d.results.length;
    await sleep(400);
  }
  console.log(`paged ${got} of ${total} briefs for ${type}/${source}`);
}

const sports = [...new Set(briefs.map((b) => b.sport).filter(Boolean))].sort();
const byId = new Map();
for (const s of sports) {
  const d = await getJson(`/archive/sport/${encodeURIComponent(s)}`);
  for (const g of d.games || []) {
    const rec = { id: g.id, espn_event_id: g.espn_event_id ?? null, home: g.home, away: g.away, hs: g.home_score, aw: g.away_score, date: g.date };
    byId.set(String(g.id), rec);
    if (g.espn_event_id) byId.set(String(g.espn_event_id), rec);
  }
  console.log(`games for ${s}: ${(d.games || []).length}`);
  await sleep(400);
}

let joined = 0;
for (const b of briefs) {
  const g = byId.get(String(b.game_id)) || null;
  if (g && g.hs != null && g.aw != null) joined++;
  appendFileSync(OUT, JSON.stringify({
    id: b.id, type: b.brief_type, source: b.source, sport: b.sport, date: b.date, game_id: b.game_id,
    game: g, text: b.brief_text,
  }) + '\n');
}
console.log(`joined ${joined} of ${briefs.length} briefs to a final score; wrote ${OUT}`);
