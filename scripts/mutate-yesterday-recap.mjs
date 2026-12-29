// Rule 90 for src/yesterday-recap.js and its wiring: break one claim at a time in the file itself, run scripts/check-yesterday-recap.mjs against it, restore, and require the check
// to go red. A mutant whose anchor is not in the file exactly once is NOT APPLIED and fails the run (a mutation that was never applied proves nothing). Files are read and written as
// latin1 so a restore, and a mutant, never changes a byte outside its anchor (src/index.js is not clean UTF-8). Usage: node scripts/mutate-yesterday-recap.mjs
import { readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const M = 'src/yesterday-recap.js', X = 'src/index.js', G = 'src/game-do.js';
const MUTANTS = [
  // scope and limits
  ['another league added to the list', M, "export const RECAP_CATCHUP_LABELS = ['NBA'];", "export const RECAP_CATCHUP_LABELS = ['NBA', 'NHL'];"],
  ['the per-tick cap removed', M, "if (result.enqueued >= RECAP_CATCHUP_MAX_PER_TICK) { result.capped++; continue; }", ""],
  ['the per-tick cap widened', M, "export const RECAP_CATCHUP_MAX_PER_TICK = 4;", "export const RECAP_CATCHUP_MAX_PER_TICK = 5;"],
  ['the dedup TTL shortened to a minute', M, "export const RECAP_CATCHUP_KV_TTL_S = 172800;", "export const RECAP_CATCHUP_KV_TTL_S = 60;"],
  ['the games not taken in event-id order', M, "\n            .sort((a, b) => (a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0));", ";"],
  // the stored-recap and dedup guards
  ['a stored recap ignored (the recap is asked for again)', M, "if (row) { result.haveRecap++; continue; }", ""],
  ['the id form is a live brief, not a recap', M, "return `game_recap_${String(label).toLowerCase()}_${eventId}`;", "return `game_live_${String(label).toLowerCase()}_${eventId}`;"],
  ['the id form drops the sport', M, "return `game_recap_${String(label).toLowerCase()}_${eventId}`;", "return `game_recap_${eventId}`;"],
  ['the dedup key ignored', M, "if (asked) { result.deduped++; continue; }", ""],
  ['the dedup key never written', M, "await env.FIELD_JOURNALISM.put(recapCatchupKey(gm.eventId), String(Date.now()), { expirationTtl: RECAP_CATCHUP_KV_TTL_S });", "await Promise.resolve();"],
  ['the dedup key written without a TTL', M, "String(Date.now()), { expirationTtl: RECAP_CATCHUP_KV_TTL_S });", "String(Date.now()));"],
  ['a broken briefs read becomes an ask', M, "the briefs read failed, skipping this game rather than enqueue blind:', e.message);\n                result.errors++;\n                continue;", "the briefs read failed, skipping this game rather than enqueue blind:', e.message);\n                result.errors++;"],
  ['a broken dedup read becomes an ask', M, "the dedup read failed, skipping this game rather than enqueue blind:', e.message);\n                result.errors++;\n                continue;", "the dedup read failed, skipping this game rather than enqueue blind:', e.message);\n                result.errors++;"],
  ['a refused route answer counted as asked', M, "if (!w.ok) { result.errors++; continue; }", ""],
  ['a missing database is not skipped', M, "if (!env || !env.ARCHIVE_DB || !env.FIELD_JOURNALISM) { result.skipped = 'no archive database or journalism store'; return result; }", ""],
  // the body and the call
  ['a game with no score gets a body', M, "if (gm.homeScore == null || gm.awayScore == null) return null;", ""],
  ['a score that is not a number gets a body', M, "if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return null;", ""],
  ['the score left as ESPN gave it (a string)', M, "const homeScore = Number(gm.homeScore), awayScore = Number(gm.awayScore);", "const homeScore = gm.homeScore, awayScore = gm.awayScore;"],
  ['the sport not lower-cased', M, "sport: String(gm.league).toLowerCase(), gameId: gm.eventId,", "sport: String(gm.league), gameId: gm.eventId,"],
  ['the body drops the game id', M, "gameId: gm.eventId, home: gm.home,", "home: gm.home,"],
  ['the call goes to another route', M, "/journalism/game-complete`, {", "/journalism/enqueue`, {"],
  ['the call is not a POST', M, "method: 'POST',\n                    headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': env.RELAY_SHARED_SECRET },\n                    body: JSON.stringify(body),", "method: 'GET',\n                    headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': env.RELAY_SHARED_SECRET },\n                    body: JSON.stringify(body),"],
  // the dead-hours candidates (2026-12-23)
  ['the candidates ignore a stored recap', M, "AND NOT EXISTS (SELECT 1 FROM briefs b WHERE b.id = 'game_recap_' || lower(g.sport) || '_' || g.espn_event_id AND COALESCE(b.source, '') <> 'client')`", "`"],
  ['the candidates ask for a live brief id, not a recap id', M, "b.id = 'game_recap_' || lower(g.sport)", "b.id = 'game_live_' || lower(g.sport)"],
  ['the candidates take a final of the last minute (the GameDO race)', M, "AND g.finalized_at IS NOT NULL AND g.finalized_at <= ?", "AND g.finalized_at IS NOT NULL AND g.finalized_at <= '9999'"],
  ['the minimum age shortened to one minute', M, "export const RECAP_DEAD_HOURS_MIN_AGE_MIN = 10;", "export const RECAP_DEAD_HOURS_MIN_AGE_MIN = 1;"],
  ['the candidates take a game with no score', M, "AND g.home_score IS NOT NULL AND g.away_score IS NOT NULL AND g.espn_event_id IS NOT NULL", "AND g.espn_event_id IS NOT NULL"],
  // EQUIVALENT, not mutated: dropping `g.finalized_at IS NOT NULL` changes nothing, because `finalized_at <= ?` is NULL (not true) for a NULL finalized_at in SQL; the clause is kept for the reader.
  ['the candidates ignore the day', M, "WHERE g.date = ? AND g.sport = ?", "WHERE g.sport = ?"],
  ['the candidates read only the regular table', M, "const RECAP_TABLES = ['regular_season_games', 'postseason_games'];", "const RECAP_TABLES = ['regular_season_games'];"],
  ['the candidates ignore the league list', M, "for (const label of RECAP_CATCHUP_LABELS) {\n        for (const t of RECAP_TABLES) {", "for (const label of ['NBA', 'NHL']) {\n        for (const t of RECAP_TABLES) {"],
  ['a broken read becomes "no candidates"', M, "            ).bind(day, label, cutoff).all();", "            ).bind(day, label, cutoff).all().catch(() => { return { results: new Array() }; });"],
  ['the dead-hours ask not made', X, "recapResult = await enqueueYesterdayRecaps(env, _cands,", "recapResult = await Promise.resolve({ enqueued: 0, errors: 0 }, _cands,"],
  ['the dead-hours ask made before the finalize step', X, "const _cands = await recapCandidatesFromArchive(env.ARCHIVE_DB, finalizeResult.day);", "const _cands = await recapCandidatesFromArchive(env.ARCHIVE_DB, new Date(Date.now() + 86400000).toISOString().slice(0, 10));"],
  ['the dead-hours ask runs without the finalize result', X, "if (finalizeResult && env.ARCHIVE_DB && env.FIELD_JOURNALISM) {", "if (env.ARCHIVE_DB && env.FIELD_JOURNALISM) {"],
  ['the dead-hours early return ignores a recap', X, "\n            && !(recapResult && recapResult.enqueued > 0)) {", ") {"],
  // the wiring in src/index.js

  ['the import removed', X, "import { enqueueYesterdayRecaps } from './yesterday-recap.js';\n", ""],
  ['the call not made', X, "const _rc = await enqueueYesterdayRecaps(env, yesterdayFinals,", "const _rc = await Promise.resolve({ enqueued: 0, errors: 0 }, yesterdayFinals,"],
  ['the call handed an empty list', X, "enqueueYesterdayRecaps(env, yesterdayFinals, { relayBase: ydayRelayBase,", "enqueueYesterdayRecaps(env, [], { relayBase: ydayRelayBase,"],
  ['the call outside its own try', X, "      try {\n        const _rc = await enqueueYesterdayRecaps", "      {\n        const _rc = await enqueueYesterdayRecaps"],
  ['the live-hours gate edited', X, "const isLiveHours = hour >= 10 || hour <= 2;", "const isLiveHours = hour >= 3 || hour <= 2;"],
  ["the consumer's id form changed (at the INSERT's bind)", X, "canonicalize only at this final persistence boundary.\n                  `${_jobBriefType}_${String(job.sport || '').toLowerCase()}_${job.eventId}`,", "canonicalize only at this final persistence boundary.\n                  `${_jobBriefType}_${job.eventId}`,"],
  ['the route reads one field fewer', X, "const { sport, gameId, home, away, homeScore, awayScore } = body || {};", "const { sport, gameId, home, away, homeScore } = body || {};"],
  ['the route closed to a POST from the Worker', X, "\n            && !(pathname === '/journalism/game-complete' && request.method === 'POST')", ""],
  ['GameDO sends a key this step does not', G, "homeScore:  facts.homeScore,\n                            awayScore:  facts.awayScore,\n                            date,", "homeScore:  facts.homeScore,\n                            awayScore:  facts.awayScore,\n                            period:     facts.period,\n                            date,"],
];
let caught = 0; const problems = [];
for (const [name, file, find, replace] of MUTANTS) {
  const path = join(ROOT, file), backup = path + '.mutbak';
  const text = readFileSync(path, 'latin1');
  const n = text.split(find).length - 1;
  if (n !== 1) { problems.push(`NOT APPLIED  ${name}: the anchor occurs ${n} times in ${file}`); continue; }
  copyFileSync(path, backup);
  try {
    writeFileSync(path, text.replace(find, () => replace), 'latin1');
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/check-yesterday-recap.mjs')], { encoding: 'utf8' });
    if (r.status === 0) problems.push(`SURVIVED     ${name}`); else { caught++; console.log(`CAUGHT       ${name}`); }
  } finally { copyFileSync(backup, path); rmSync(backup, { force: true }); }
}
console.log(`\n${MUTANTS.length} mutations: ${caught} caught, ${problems.length} not (survived or not applied)`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
