#!/usr/bin/env node
// Mutation harness for scripts/check-stored-recap.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy of src/ written to a
// temp directory (the tracked files are never written) and run through the check with --src; it must turn the check red.
// Every anchor must occur exactly once in its file and every mutant must differ from it; the unmodified copy must pass.
//
// SCOPE: restoreStoredRecap|restoreTwinRecap|storedRecapExists|RECAP_COPY_TTL_SECS|nhlRecapRowIds|nhlNumbersByEspnEvent
// SCOPE-EXCLUDES: scripts/check-stored-recap.mjs
//
// NOT MUTATED, with the reason (equivalent mutants, not coverage):
//   - `comp.status?.type?.completed` taken out of the cron's condition: a game still in play has no `game_recap_` row, so
//     the lookup finds nothing and the answer is the same.
//   - the `!env?.ARCHIVE_DB` / `!env?.FIELD_JOURNALISM` guards: without them the use throws inside the try and answers false.
//   - restoreTwinRecap's `id !== String(ownId)` filter on the other ids: with the writer's own id among them the own-row stop
//     answers false when that row is stored, and nothing is found when it is not. The same answer either way.
//   - `sportKey === 'nhl'` and `isNhlNumber(sid)` on the archive write's hockey rule: for another sport, or an id that is not an
//     NHL number, no row exists under the NHL's id forms, so the read finds nothing. They save that read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-stored-recap.mjs');
const SR = 'stored-recap.js', IX = 'index.js', NF = 'nhl-final-recap.js';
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
  // One game, one recap (2027-01-02): the hockey rule. src/stored-recap.js restoreTwinRecap and storedRecapExists, src/nhl-final-recap.js nhlRecapRowIds and
  // nhlNumbersByEspnEvent, and their six call sites in src/index.js.
  M(SR, 'one recap: a writer with its own recap is treated as a second writer', '  if (stored.some(x => x.id === String(ownId))) return false;\n', ''),
  M(SR, 'one recap: this writer\'s own row is not read', 'stored = await readStoredRecaps(env, [String(ownId), ...others]);', 'stored = await readStoredRecaps(env, others);'),
  M(SR, 'one recap: a writer that names no row of its own is answered', '|| !ownId || others.length === 0) return false;', '|| others.length === 0) return false;'),
  M(SR, 'one recap: a row that is not a recap counts as the game\'s recap', 'WHERE brief_type = \'game_recap\' AND ', 'WHERE '),
  M(SR, 'one recap: the app\'s own row counts as the game\'s recap', 'COALESCE(source, \'\') <> \'client\' AND id IN', 'id IN'),
  M(SR, 'one recap: an empty text counts as the game\'s recap', 'return r.results.filter(x => x.brief_text).sort(', 'return r.results.sort('),
  M(SR, 'one recap: the newest stored recap is copied, not the oldest', 'String(a.created_at).localeCompare(String(b.created_at))', 'String(b.created_at).localeCompare(String(a.created_at))'),
  M(SR, 'one recap: of two written in the same second, the store\'s order decides', ' || ids.indexOf(a.id) - ids.indexOf(b.id)', ''),
  M(SR, 'one recap: a card that cannot be written means the recap is asked for again', 'card not written, the stored recap is kept:\', ownId, e.message);', 'card not written, the stored recap is kept:\', ownId, e.message);\n    return false;'),
  M(SR, 'one recap: the copy carries the stored row\'s hash, not the writer\'s', 'contextHash: cardHash ?? twin.context_hash', 'contextHash: twin.context_hash'),
  M(SR, 'one recap: with no hash from the writer the copy carries none', 'cardHash ?? twin.context_hash', 'cardHash'),
  M(SR, 'one recap: rows that cannot be read count as a stored recap', 'the brief is asked for as before:\', ownId, e.message);\n    return false;', 'the brief is asked for as before:\', ownId, e.message);\n    return true;'),
  M(SR, 'one recap: no stored recap anywhere counts as one', '  if (!twin) return false;', '  if (!twin) return true;'),
  M(SR, 'one recap: the archive write does not see a recap under another id', '(await readStoredRecaps(env, wanted)).length > 0;', '(await readStoredRecaps(env, wanted)).length > 1;'),
  M(SR, 'one recap: for the archive write, rows that cannot be read count as a stored recap', 'stored rows not read:\', wanted[0], e.message);\n    return false;', 'stored rows not read:\', wanted[0], e.message);\n    return true;'),
  M(NF, 'hockey ids: the slate\'s row id is left out', '[`game_recap_nhl_nhl:${nhlNumber}`, `game_recap_nhl_${nhlNumber}`]', '[`game_recap_nhl_${nhlNumber}`]'),
  M(NF, 'hockey ids: the completion trigger\'s row id is left out', '[`game_recap_nhl_nhl:${nhlNumber}`, `game_recap_nhl_${nhlNumber}`]', '[`game_recap_nhl_nhl:${nhlNumber}`]'),
  M(NF, 'hockey ids: the cron loop\'s row id is left out', '  ...(espnEventId ? [`game_recap_nhl_${espnEventId}`] : []),\n', ''),
  M(NF, 'hockey ids: any digits count as an NHL game number', '/^20\\d{8}$/.test(String(v ?? \'\'))', '/^\\d+$/.test(String(v ?? \'\'))'),
  M(NF, 'pairing: an ESPN event that is not finished is paired', 'if (!ev?.id || !comp?.status?.type?.completed) continue;', 'if (!ev?.id) continue;'),
  M(NF, 'pairing: ESPN\'s long club name is used', 'home: home?.team?.shortDisplayName || \'\', away: away?.team?.shortDisplayName || \'\'', 'home: home?.team?.displayName || \'\', away: away?.team?.displayName || \'\''),
  M(NF, 'pairing: the home side is read from the away side', 'sides.find(t => t.homeAway === \'home\'), away', 'sides.find(t => t.homeAway === \'away\'), away'),
  M(NF, 'pairing: of two NHL games that fit one ESPN event, the last one is taken', '  for (const id of twice) numbers.delete(id);', ''),
  M(IX, 'slate: it writes although the game\'s recap is stored under another id', 'if (await restoreTwinRecap(env, { ownId: _ownRecapId, twinIds: _twinRecapIds, kvKey, sport: \'nhl\', home, away })) continue;', ''),
  M(IX, 'slate: it does not look under ESPN\'s id', 'nhlRecapRowIds({ nhlNumber: stripKVIdPrefix(g.id), espnEventId: g.espnEventId })', 'nhlRecapRowIds({ nhlNumber: stripKVIdPrefix(g.id) })'),
  M(IX, 'slate: it looks under its own prefixed id, not the bare number', 'nhlNumber: stripKVIdPrefix(g.id), espnEventId', 'nhlNumber: g.id, espnEventId'),
  M(IX, 'slate: its job names no other row', 'twinRecapIds: _twinRecapIds,  // the consumer asks once more before it writes: the other writer\'s job may be read first', ''),
  M(IX, 'cron loop: it writes although the game\'s recap is stored under the NHL\'s number', '_unchangedGame = await restoreTwinRecap(env, { ownId: _ownRecapId, twinIds: _twinRecapIds, kvKey: `brief:game:${eventId}`, cardHash: gameHash, sport: label, home: homeName, away: awayName });', ''),
  M(IX, 'cron loop: its copy does not carry the loop\'s hash', 'kvKey: `brief:game:${eventId}`, cardHash: gameHash, sport: label', 'kvKey: `brief:game:${eventId}`, sport: label'),
  M(IX, 'cron loop: the NHL\'s board is read for every sport', 'if (!_unchangedGame && comp.status?.type?.completed && label === \'NHL\') {', 'if (!_unchangedGame && comp.status?.type?.completed) {'),
  M(IX, 'cron loop: the NHL\'s board is read for a game in play', 'if (!_unchangedGame && comp.status?.type?.completed && label === \'NHL\') {', 'if (!_unchangedGame && label === \'NHL\') {'),
  M(IX, 'cron loop: its job names no other row', 'twinRecapIds: _twinRecapIds ?? undefined,   // hockey finals only: the consumer asks once more before it writes', ''),
  M(IX, 'completion trigger: its job names no other row', '? nhlRecapRowIds({ nhlNumber: String(gameId) }).filter(id => id !== `game_recap_nhl_${gameId}`) : undefined,', '? undefined : undefined,'),
  M(IX, 'completion trigger: it names another row for any sport', 'twinRecapIds: /^nhl$/i.test(String(sport)) && isNhlNumber(gameId)', 'twinRecapIds: isNhlNumber(gameId)'),
  M(IX, 'completion trigger: it names another row for any id', 'twinRecapIds: /^nhl$/i.test(String(sport)) && isNhlNumber(gameId)', 'twinRecapIds: /^nhl$/i.test(String(sport))'),
  M(IX, 'consumer: the writer is called before the store is asked', '            if (_twinKept && await _twinKept()) { msg.ack(); continue; }\n', ''),
  M(IX, 'consumer: a text written while the game\'s recap was stored is stored too', 'if (_twinKept && await _twinKept()) {\n              console.log(`[RECAP-TWIN]', 'if (false) {\n              console.log(`[RECAP-TWIN]'),
  M(IX, 'consumer: the rule is applied to a game in play', 'const _twinKept = job.isFinal === true && Array.isArray(job.twinRecapIds)', 'const _twinKept = Array.isArray(job.twinRecapIds)'),
  M(IX, 'consumer: it looks for its own row under the sport as the job writes it', 'ownId: `game_recap_${String(job.sport || \'\').toLowerCase()}_${job.eventId}`, twinIds: job.twinRecapIds,', 'ownId: `game_recap_${String(job.sport || \'\')}_${job.eventId}`, twinIds: job.twinRecapIds,'),
  M(IX, 'consumer: its copy does not carry the job\'s hash', 'cardHash: job.gameHash, sport: job.sport', 'sport: job.sport'),
  M(IX, 'archive write: a copy of a stored recap is captured as a new row', 'if (_held?.metadata?.restored) continue;\n                            kvVal = _held?.value ?? null;', 'kvVal = _held?.value ?? null;'),
  M(IX, 'archive write: GameDO\'s write files the slate\'s recap a second time', '&& await storedRecapExists(env, nhlRecapRowIds({ nhlNumber: sid }).filter(id => id !== `game_recap_nhl_${sid}`))) briefText = null;', '&& false) briefText = null;'),
  M(IX, 'repair route: a row is made from a copy of a stored recap', 'if (_held?.metadata?.restored) continue;\n                    kvRaw = _held?.value ?? null;', 'kvRaw = _held?.value ?? null;'),
  M(NF, 'pairing: the NHL game of another day is paired', '    if (g.gameDate !== date) continue;\n', ''),
  M(NF, 'pairing: a game that fits two ESPN events is paired with neither\'s id', '    if (twin.status !== \'resolved\') continue;\n', ''),
  M(NF, 'pairing: the NHL\'s club name is read from the wrong side', 'home: { name: g.homeTeam?.name?.default }, away: { name: g.awayTeam?.name?.default }', 'home: { name: g.awayTeam?.name?.default }, away: { name: g.homeTeam?.name?.default }'),
  M(IX, 'cron loop: the NHL\'s board is read once for each game', 'if (_nhlBoard === undefined) { _nhlBoard = null; _nhlBoard = await readNhlScoreBoard(dateKey); }', '_nhlBoard = await readNhlScoreBoard(dateKey);'),
  M(IX, 'cron loop: a failed read is tried again for each game of the tick', '{ _nhlBoard = null; _nhlBoard = await readNhlScoreBoard(dateKey); }', '{ _nhlBoard = await readNhlScoreBoard(dateKey); }'),
  M(IX, 'cron loop: a board that cannot be read stops the loop', 'this hockey recap is asked for as before:\', e.message); }', 'this hockey recap is asked for as before:\', e.message); throw e; }'),
  M(IX, 'cron loop: the event is paired against another day\'s board', 'nhlNumbersByEspnEvent(_nhlBoard, dateKey, [ev])', 'nhlNumbersByEspnEvent(_nhlBoard, \'another day\', [ev])'),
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
