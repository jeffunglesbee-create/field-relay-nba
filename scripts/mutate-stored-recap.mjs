#!/usr/bin/env node
// Mutation harness for scripts/check-stored-recap.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy of src/ written to a
// temp directory (the tracked files are never written) and run through the check with --src; it must turn the check red.
// Every anchor must occur exactly once in its file and every mutant must differ from it; the unmodified copy must pass.
//
// SCOPE: restoreStoredRecap|RECAP_COPY_TTL_SECS
// SCOPE-EXCLUDES: scripts/check-stored-recap.mjs
//
// NOT MUTATED, with the reason (equivalent mutants, not coverage):
//   - `comp.status?.type?.completed` taken out of the cron's condition: a game still in play has no `game_recap_` row, so
//     the lookup finds nothing and the answer is the same.
//   - the `!env?.ARCHIVE_DB` / `!env?.FIELD_JOURNALISM` guards: without them the use throws inside the try and answers false.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-stored-recap.mjs');
const SR = 'stored-recap.js', IX = 'index.js';
const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });

const MUTANTS = [
  M(SR, 'a different input is treated as the same (the hash is not compared)', 'comparable && row.context_hash !== gameHash) return false;', 'false) return false;'),
  M(SR, 'a row written before facts hashes is judged by one, and written again', "const comparable = !String(gameHash).startsWith('f1:') || ", 'const comparable = true || '),
  M(SR, 'two facts hashes are never compared', " || String(row.context_hash || '').startsWith('f1:');", ';'),
  M(SR, 'a request that knows nothing new is judged like any other', '!keepAny && comparable', 'comparable'),
  M(SR, 'the copy carries this request\'s hash instead of the row\'s', 'contextHash: row.context_hash,', 'contextHash: gameHash,'),
  M(IX, 'the NHL hash is taken from the whole prompt again', "`f1:${computeGameHash([away, awayScore, home, homeScore, starsContext].join('|'))}`", '`f1:${computeGameHash(prompt)}`'),
  M(IX, 'the NHL hash leaves the three stars out', '[away, awayScore, home, homeScore, starsContext]', '[away, awayScore, home, homeScore]'),
  M(IX, 'the NHL hash is not marked as one of the facts', "`f1:${computeGameHash([away, awayScore, home, homeScore, starsContext].join('|'))}`", "computeGameHash([away, awayScore, home, homeScore, starsContext].join('|'))"),
  M(IX, 'the NHL path keeps whatever is stored, new facts or not', 'keepAny: !starsContext,', 'keepAny: true,'),
  M(IX, 'the NHL path rewrites when the three stars cannot be read', 'keepAny: !starsContext,', 'keepAny: false,'),
  M(SR, 'a job with no hash matches a row with no hash', ' || !gameHash) return false;', ') return false;'),
  M(SR, 'a row that is not a recap is copied', " AND brief_type = 'game_recap'", ''),
  M(SR, 'an empty text is copied', ' || !row.brief_text) return false;', ') return false;'),
  M(SR, 'the rewrite is skipped and nothing is put back on the card', 'await env.FIELD_JOURNALISM.put(kvKey, ', 'void (kvKey, '),
  M(SR, 'the copy never expires', 'expirationTtl: RECAP_COPY_TTL_SECS, ', ''),
  M(SR, 'the copy says the game is not over', 'isFinal: true,', 'isFinal: false,'),
  M(SR, 'the copy claims the text was written now', 'generatedAt: Number.isFinite(written) ? written : null,', 'generatedAt: Date.now(),'),
  M(SR, 'a failure is reported as a copy made, so nothing is asked for', "briefId, e.message);\n    return false;", "briefId, e.message);\n    return true;"),
  M(IX, 'the cron loop never asks the stored row', 'if (!_unchangedGame && comp.status?.type?.completed) {\n              _unchangedGame = await restoreStoredRecap', 'if (false) {\n              _unchangedGame = await restoreStoredRecap'),
  M(IX, 'the cron loop looks under an id nothing is stored under', 'briefId: `game_recap_${String(label).toLowerCase()}_${eventId}`,\n                kvKey', 'briefId: `game_recap_${label}_${eventId}`,\n                kvKey'),
  M(IX, 'the NHL finals path never asks the stored row', 'if (await restoreStoredRecap(env, { briefId: `game_recap_nhl_', 'if (false && await restoreStoredRecap(env, { briefId: `game_recap_nhl_'),
  M(IX, 'the World Cup writer never asks the stored row', 'if (await restoreStoredRecap(env, { briefId: `game_recap_wc26_', 'if (false && await restoreStoredRecap(env, { briefId: `game_recap_wc26_'),
  M(IX, 'the World Cup writer looks under an id nothing is stored under', 'briefId: `game_recap_wc26_${game.id}`', 'briefId: `game_recap_wc26_${stripKVIdPrefix(game.id)}`'),
  M(IX, 'the World Cup hash leaves the score out', '[homeName, homeScore, awayName, awayScore]', '[homeName, awayName]'),
  M(IX, 'the World Cup hash is not marked as one of the facts', "`f1:${computeGameHash([homeName, homeScore, awayName, awayScore].join('|'))}`", "computeGameHash([homeName, homeScore, awayName, awayScore].join('|'))"),
  M(IX, 'the World Cup job carries the prompt hash, so a later score change is not seen', 'gameHash: _wcHash,   //', 'gameHash: computeGameHash(prompt),   //'),
  M(IX, 'the World Cup card copy goes under another key', 'const _wcCardKey = `brief:game:${stripKVIdPrefix(game.id)}`;', 'const _wcCardKey = `brief:game:${game.id}`;'),
  M(IX, 'the standings step is two separate statements again', 'await db.batch([', 'await (async steps => { for (const step of steps) await step.run(); })(['),
  M(IX, 'the older id is never looked at', 'if (_wcOlderId && ', 'if (false && '),
  M(IX, 'every match\'s older row is taken for a recap', 'WC_RECAP_UNDER_OLDER_ID.get(stripKVIdPrefix(game.id));', 'WC_RECAP_UNDER_OLDER_ID.get(stripKVIdPrefix(game.id)) ?? `game_recap_FIFA World Cup_${stripKVIdPrefix(game.id)}`;'),
  M(IX, 'one match is missing from the list', "    ['760465', 'game_recap_wc26_football:1489406'],\n", ''),
  M(IX, 'a match points at another match\'s row', "['760454', 'game_recap_wc26_football:1489401']", "['760454', 'game_recap_wc26_football:1489400']"),
  M(SR, 'a card that cannot be written makes the recap be asked for again', "card not written, the stored recap is kept:', briefId, e.message);", "card not written, the stored recap is kept:', briefId, e.message);\n    return false;"),
  M(SR, 'the copy is not marked, so the sweep takes it', ', metadata: { restored: true }', ''),
  M(IX, 'the sweep copies a restored card over another row', 'if (key.metadata?.restored) continue;', 'if (false) continue;'),
  M(IX, 'the sweep copies nothing at all', 'if (key.metadata?.restored) continue;', 'if (true) continue;'),
  M(IX, 'the card route lets an old finished recap be cached for nothing', 'data.isFinal === true ? 3600 : Math.max(0,3600-age)', 'Math.max(0,3600-age)'),
  // The dead-hours World Cup pass (2027-01-02): what it lists is what the writer would write, and a tried match takes no place.
  M(IX, 'the pass does not count a recap kept under the older id', 'if (keptIds.has(rowId)) covered.add(espnId);', 'if (false) covered.add(espnId);'),
  M(IX, 'for the pass, an older row written during play is the recap', "`SELECT id FROM briefs WHERE brief_type = 'game_recap' AND COALESCE(source, '') <> 'client' AND id IN (", "`SELECT id FROM briefs WHERE COALESCE(source, '') <> 'client' AND id IN ("),
  M(IX, 'for the pass, the app\'s row under the older id is the recap', "`SELECT id FROM briefs WHERE brief_type = 'game_recap' AND COALESCE(source, '') <> 'client' AND id IN (", "`SELECT id FROM briefs WHERE brief_type = 'game_recap' AND id IN ("),
  M(IX, 'the pass asks for a match it has already tried', 'if (!tried) picked.push(g);', 'picked.push(g);'),
  M(IX, 'a tried match takes one of the three places again', '    if (!tried) picked.push(g);\n  }\n  return picked;', '    picked.push(tried ? null : g);\n  }\n  return picked.filter(Boolean);'),
  M(IX, 'the pass has no limit at a tick', 'if (picked.length >= limit) break;', 'if (false) break;'),
  M(IX, 'the pass takes the newest matches first', 'gaps.sort((a, b) => (a.match_date < b.match_date ? -1 : 1));', 'gaps.sort((a, b) => (a.match_date < b.match_date ? 1 : -1));'),
  M(IX, 'a tried mark that cannot be read stops the match', 'tried-marker read failed:", e.message); return null; })\n      : null;', 'tried-marker read failed:", e.message); return \'1\'; })\n      : null;'),
  M(IX, 'the pass never marks a match as tried', `await env.FIELD_JOURNALISM.put(triedKey, '1', { expirationTtl: 30 * 86400 }).catch(e => console.error("[WC26-SWEEP] tried-marker write failed:"`, 'await Promise.resolve(triedKey).catch(e => console.error("[WC26-SWEEP] tried-marker write failed:"'),
  M(IX, 'the World Cup writer\'s instruction carries a figure again', '`Write a post-match brief of two or three sentences for this World Cup 2026 result.`', '`Write a 2-3 sentence post-match brief for this World Cup 2026 result.`'),
  M(IX, 'the World Cup writer is not told how long the brief is', '`Write a post-match brief of two or three sentences for this World Cup 2026 result.`', '`Write a post-match brief for this World Cup 2026 result.`'),
];

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-stored-recap-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
fs.writeFileSync(path.join(TMP, 'package.json'), '{"type":"module"}\n');
const SRC = path.join(TMP, 'src');
fs.cpSync(path.join(root, 'src'), SRC, { recursive: true });
const run = () => spawnSync(process.execPath, ['--no-warnings', CHECK, '--src', SRC], { cwd: root, encoding: 'utf8', timeout: 120000 });

let bad = 0, caught = 0;
const clean = run();
if (clean.status !== 0) { console.log(`positive control: the unmutated copy FAILED\n${clean.stdout}${clean.stderr}`.slice(0, 600)); process.exit(1); }
console.log(`positive control: the unmutated copy passes (${clean.stdout.trim().split('\n').pop()})`);
for (const mu of MUTANTS) {
  const file = path.join(SRC, mu.file);
  const original = fs.readFileSync(file, 'latin1');
  const anchor = Buffer.from(mu.anchor, 'utf8').toString('latin1');
  const n = original.split(anchor).length - 1;
  if (n !== 1) { bad++; console.log(`ANCHOR ${mu.name}: occurs ${n} times`); continue; }
  fs.writeFileSync(file, original.replace(anchor, () => Buffer.from(mu.replacement, 'utf8').toString('latin1')), 'latin1');
  const r = run();
  fs.writeFileSync(file, original, 'latin1');
  if (r.status === 0) { bad++; console.log(`NOT CAUGHT ${mu.name}`); }
  else if (r.error?.code === 'ETIMEDOUT') { bad++; console.log(`TIMED OUT ${mu.name}`); }
  else caught++;
}
console.log(`${caught} of ${MUTANTS.length} mutants caught${bad ? `; ${bad} problem(s)` : ''}`);
process.exit(bad ? 1 : 0);
