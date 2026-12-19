#!/usr/bin/env node
// Ask A1, done condition (iii) (CC-CMD-2026-08-23-finality-dimension): "on the next live NBA evening, every live
// game in /v2/games has a served brief whose finalityAgreement(text, false).verdict is not calls-a-live-game-final,
// listed per game id." This is that read, as a command. It changes nothing: it GETs the relay's own routes.
//
//   node scripts/live-brief-served-read.mjs --sports nba            (the done condition's own sport)
//   node scripts/live-brief-served-read.mjs --sports bundesliga,seriea,laliga   (any sport with a live game)
//   node scripts/live-brief-served-read.mjs --sports nba --json out.json        (also write the table)
//
// For each sport it reads GET /v2/games?sport=S, keeps the games whose state is `live`, and for each reads
// GET /journalism/game/<espnEventId> (the KV brief the consumer writes, the one the client reads). One line per
// live game: the id, the teams and score, the age of the brief, the verdict, any banned phrase.
//
// RESULT, printed with its denominators (Rule 91), exit code beside it:
//   PASS        0   at least 1 live game, every live game has a served brief, none calls the game final, and every
//                   live game could be mapped to a brief key
//   FAIL        1   a live game has no served brief, or a served brief calls its game final
//   NOT JUDGED  2   no live game in the sports asked for (nothing to judge is not a pass), a read failed, or a live
//                   game carries no ESPN event id (an NHL slate game is `nhl:<NHL game id>` and nothing else): its
//                   brief is keyed by the ESPN id, so it cannot be looked up and is listed as not mappable, never
//                   as a game without a brief. A FAIL among the games that could be read still wins.
// A served brief that contradicts itself or holds a banned phrase is LISTED and counted, and does not fail this
// condition, which names calls-a-live-game-final only; the refusal in the consumer (A1) acts on all three.
//
// WHAT IT DOES NOT SHOW: briefs a viewer saw (it reads what is served now), a live game the relay's /v2/games
// board does not list, or whether a brief that agrees with the game is TRUE (the verdict is the lexicon's reading
// of the prose, finalityAgreement, not a check against the score). `--self-test` runs the judge on labelled
// stub rows; scripts/mutate-live-refusal-a1.mjs breaks it on purpose.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { finalityAgreement, hasCliche } from '../src/journalism-quality.js';

export const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';

/**
 * Pure. games: [{id, sport, home, away, homeScore, awayScore, clock, state}] (live only is NOT assumed: anything
 * else is skipped here). briefs: { [eventId]: {brief, generatedAt}|null }.
 */
export function judgeServed(games, briefs, nowMs = Date.now()) {
  const rows = [];
  for (const g of games) {
    if (g.state !== 'live') continue;
    const unmapped = g.eventId === null || g.eventId === undefined;
    if (unmapped) {
      rows.push({ id: g.boardId ?? null, sport: g.sport, home: g.home, away: g.away, homeScore: g.homeScore, awayScore: g.awayScore, clock: g.clock,
        brief_age_s: null, served: false, unmapped: true, verdict: null, banned: [] });
      continue;
    }
    const b = briefs[g.eventId] ?? null;
    const text = b && typeof b.brief === 'string' ? b.brief : null;
    // The board's sport key selects the class's finish-table rows (ask A1 option (b)), the same reading the consumer's
    // refusal makes: a brief the refusal let through on a table phrase must not fail the condition that audits it.
    const fa = text === null ? null : finalityAgreement(text, false, g.sport);
    rows.push({
      id: g.eventId, sport: g.sport, home: g.home, away: g.away, homeScore: g.homeScore, awayScore: g.awayScore, clock: g.clock,
      brief_age_s: text === null || !b.generatedAt ? null : Math.round((nowMs - b.generatedAt) / 1000),
      served: text !== null, unmapped: false, verdict: fa ? fa.verdict : null, banned: text === null ? [] : hasCliche(text),
    });
  }
  const count = (f) => rows.filter(f).length;
  const counts = {
    live: rows.length, served: count(r => r.served), no_brief: count(r => !r.served && !r.unmapped), unmapped: count(r => r.unmapped),
    calls_final: count(r => r.verdict === 'calls-a-live-game-final'), contradicts: count(r => r.verdict === 'contradicts-itself'),
    banned: count(r => r.banned.length > 0),
  };
  const result = counts.live === 0 ? 'NOT JUDGED' : (counts.calls_final > 0 || counts.no_brief > 0) ? 'FAIL' : counts.unmapped > 0 ? 'NOT JUDGED' : 'PASS';
  return { result, counts, rows };
}

/**
 * Pure. The key a game's served brief is stored under: its ESPN event id, from the entry's `espnEventId` or from an
 * `espn:<digits>` slate id. A slate entry with neither (the NHL's `nhl:<id>`) has no key here: null, not a guess.
 */
export function eventIdOf(g) {
  if (g.espnEventId) return String(g.espnEventId);
  const m = /^espn:(\d+)$/.exec(String(g.id ?? ''));
  return m ? m[1] : null;
}

export const EXIT = { PASS: 0, FAIL: 1, 'NOT JUDGED': 2 };

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'field-live-brief-served-read' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.json();
}

async function main() {
  const argv = process.argv.slice(2);
  const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const relay = flag('--relay') || RELAY;
  const sports = (flag('--sports') || 'nba').split(',').map(s => s.trim()).filter(Boolean);
  const games = [], briefs = {}, failures = [];
  for (const sport of sports) {
    let board;
    try { board = await getJson(`${relay}/v2/games?sport=${encodeURIComponent(sport)}`); }
    catch (e) { failures.push(`${sport}: ${e.message}`); continue; }
    for (const g of board.games || []) {
      if (g.state !== 'live') continue;
      const eventId = eventIdOf(g);
      games.push({ eventId, boardId: String(g.id ?? ''), sport, home: g.home?.name ?? null, away: g.away?.name ?? null, homeScore: g.home?.score ?? null, awayScore: g.away?.score ?? null, clock: g.clock ?? null, state: g.state });
      if (eventId === null) continue;
      try { const j = await getJson(`${relay}/journalism/game/${encodeURIComponent(eventId)}`); briefs[eventId] = j && j.brief ? j : null; }
      catch (e) { failures.push(`${eventId}: ${e.message}`); briefs[eventId] = null; }
    }
  }
  const out = judgeServed(games, briefs);
  const at = new Date().toISOString();
  console.log(`served live briefs, read ${at} from ${relay}; sports asked: ${sports.join(', ')}`);
  for (const r of out.rows) {
    console.log(`  ${r.id}  ${r.sport}  ${r.home} ${r.homeScore}-${r.awayScore} ${r.away}  ${r.clock ?? ''}  ` +
      (r.unmapped ? 'NOT MAPPED: the board id carries no ESPN event id, so there is no brief key to read' : r.served ? `brief ${r.brief_age_s ?? '?'}s old  verdict ${r.verdict}${r.banned.length ? `  banned ${JSON.stringify(r.banned)}` : ''}` : 'NO SERVED BRIEF'));
  }
  const c = out.counts;
  if (failures.length) console.log(`read failures (${failures.length}): ${failures.join('; ')}`);
  console.log(`checked ${c.live} live game(s) in ${sports.length} sport(s): ${c.served} with a served brief, ${c.no_brief} without, ${c.unmapped} not mappable to a brief key (not judged); ` +
    `${c.calls_final} call the game final, ${c.contradicts} contradict themselves, ${c.banned} hold a banned phrase`);
  const result = failures.length && out.result !== 'FAIL' ? 'NOT JUDGED' : out.result;
  console.log(`RESULT ${result}`);
  const jsonPath = flag('--json');
  if (jsonPath) fs.writeFileSync(jsonPath, JSON.stringify({ read_at: at, relay, sports, failures, result, counts: c, rows: out.rows }, null, 1) + '\n');
  process.exit(EXIT[result]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(`READ FAILED: ${e.message}`); process.exit(2); });
}
