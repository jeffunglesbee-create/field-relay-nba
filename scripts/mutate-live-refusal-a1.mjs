#!/usr/bin/env node
// Mutation harness for scripts/check-live-refusal-a1.mjs (CLAUDE.md Rule 90, MUTATE-FIRST-A): one mutant per
// refusal path and per guard around it. Each mutant is a broken copy of src/journalism-quality.js, src/index.js or
// src/live-refusal.js written to a temp directory -- the tracked files are never written -- and run through the
// check with --quality / --index / --refusal; it must turn the check red. The harness distrusts itself first: every
// anchor must occur exactly once in its file, every mutant must differ from the source, and the unmodified copies
// and a comment-only copy must pass with at least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not
// unique, is a failure of the harness, not a pass.
//
// EQUIVALENT (not mutated, with the reason): the doc comments; `clean(text)` inside the retry-prompt call (the
// evidence it quotes is the same on stripped and unstripped text for every row the check holds, and a header that
// changes it is covered by the liveClean mutants); the order of the two outcome records inside the consumer's
// catch (a diagnostic key, written either way).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 91;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-live-refusal-a1.mjs');
const FILES = { q: 'src/journalism-quality.js', i: 'src/index.js', r: 'src/live-refusal.js', s: 'scripts/live-brief-served-read.mjs' };
const src = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, fs.readFileSync(path.join(root, f), 'utf8')]));

const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const MUTANTS = [
  // ── the hit set ──
  M('q', 'a final-calling verdict is no longer a hit', `if (verdict === 'calls-a-live-game-final' || verdict === 'contradicts-itself') hits.push(verdict);`, `if (verdict === 'contradicts-itself') hits.push(verdict);`),
  M('q', 'a self-contradiction is no longer a hit', `if (verdict === 'calls-a-live-game-final' || verdict === 'contradicts-itself') hits.push(verdict);`, `if (verdict === 'calls-a-live-game-final') hits.push(verdict);`),
  M('q', 'a banned phrase is no longer a hit', `if (banned.length) hits.push('banned-phrase');`, ``),
  M('q', 'an abstention (no-clear-reading) becomes a hit', `if (verdict === 'calls-a-live-game-final' || verdict === 'contradicts-itself') hits.push(verdict);`, `if (verdict !== 'agrees') hits.push(verdict);`),
  M('q', 'the verdict is judged as if the game were final (isFinal true)', `const agreement = finalityAgreement(t, false, sport);`, `const agreement = finalityAgreement(t, true, sport);`),
  M('q', 'clean is not applied before judging', `const t = clean(String(text || ''));`, `const t = String(text || '');`),
  // ── the evidence and the retry prompt ──
  M('q', 'the evidence ignores the final-reading forms', `for (const [, re] of _FINAL_FORMS) take(re, forFinal, final, 4);`, ``),
  M('q', 'the evidence ignores the hedged patterns', `take(_READS_HEDGED, asResult, hedged, 3);`, ``),
  M('q', 'the evidence reads hedges from the text without the "held ... scoreless" mask', `take(_READS_HEDGED, asResult, hedged, 3);`, `take(_READS_HEDGED, t, hedged, 3);`),
  M('q', 'the evidence ignores "remains scoreless"', `take(_REMAINS_SCORELESS, t, hedged, 3);`, ``),
  M('q', 'the evidence lists a repeated word every time it occurs', `if (s && !into.includes(s)) into.push(s);`, `if (s) into.push(s);`),
  M('q', 'the evidence is not capped', `while ((m = g.exec(from)) !== null && into.length < limit) {`, `while ((m = g.exec(from)) !== null) {`),
  M('q', 'the retry prompt does not start with the original prompt', `return prompt + '\\n\\n' + parts.join('\\n\\n') + '\\n\\nRewrite the whole brief with these corrections applied.';`, `return parts.join('\\n\\n') + '\\n\\nRewrite the whole brief with these corrections applied.';`),
  M('q', 'the retry prompt drops the matched words of a final reading', "`${ev.final.length ? ` (${quote(ev.final)})` : ''}. ` +\n      `Do not describe", "`. ` +\n      `Do not describe"),
  M('q', 'the retry prompt never tells the model the game is in progress', `this game is still in progress, and your draft reads`, `this game has a draft that reads`),
  M('q', 'the retry prompt drops the banned phrases it names', "your draft contains ${check.banned.map(c => `\"${c}\"`).join(', ')}. ` +\n      `These are banned outright", "your draft contains a banned phrase. ` +\n      `These are banned outright"),
  M('q', 'a contradiction is not named in the retry prompt', `if (check.hits.includes('contradicts-itself')) {`, `if (false) {`),
  M('q', 'the retry prompt does not ask for the whole brief again', `'\\n\\nRewrite the whole brief with these corrections applied.';`, `'';`),
  // ── the chain's last layer ──
  M('q', 'the layer applies without opts.refuseLive (every caller)', `if (opts.refuseLive === true && game && game.finalizedAt === null) {`, `if (game && game.finalizedAt === null) {`),
  M('q', 'opts.refuseLive may be any truthy value', `if (opts.refuseLive === true && game && game.finalizedAt === null) {`, `if (opts.refuseLive && game && game.finalizedAt === null) {`),
  M('q', 'the layer applies to a finished game', `if (opts.refuseLive === true && game && game.finalizedAt === null) {`, `if (opts.refuseLive === true && game) {`),
  M('q', 'the layer applies where the finality fact is absent (undefined)', `if (opts.refuseLive === true && game && game.finalizedAt === null) {`, `if (opts.refuseLive === true && game && !game.finalizedAt) {`),
  M('q', 'the layer applies with no game', `if (opts.refuseLive === true && game && game.finalizedAt === null) {`, `if (opts.refuseLive === true && (!game || game.finalizedAt === null)) {`),
  M('q', 'the layer is gated on the retry budget (maxRetries)', `if (first.hits.length) {\n      const retried = await callProxy(liveRetryPrompt`, `if (first.hits.length && retries < maxRetries) {\n      const retried = await callProxy(liveRetryPrompt`),
  M('q', 'the retry is accepted without being judged again', `if (second.hits.length === 0) { text = candidate;`, `if (true) { text = candidate;`),
  M('q', 'a retry that still fails is not refused', `else live_check.refused = true;\n      } else {`, `else live_check.refused = false;\n      } else {`),
  M('q', 'a failed retry text is returned in place of the draft', `else live_check.refused = true;\n      } else {`, `else { live_check.refused = true; text = candidate; }\n      } else {`),
  M('q', 'a retry shorter than 30 characters is accepted', `if (retried && retried.length > 30) {\n        const candidate = retried.trim();\n        const second = liveBriefHits`, `if (retried && retried.length > 0) {\n        const candidate = retried.trim();\n        const second = liveBriefHits`),
  M('q', 'an unusable retry is not a refusal', `live_check.refused = true;   // no usable retry: the draft still fails`, `live_check.refused = false;`),
  M('q', 'a second retry is made when the first fails', `        else live_check.refused = true;\n      } else {`, `        else { const again = await callProxy(liveRetryPrompt(prompt, clean(text), first)); live_check.refused = !(again && liveBriefHits(again, clean).hits.length === 0); }\n      } else {`),
  M('q', 'an accepted retry does not enter layers_fired', `retries++; layers_fired.push('A1'); live_check.accepted_retry = true;`, `retries++; live_check.accepted_retry = true;`),
  M('q', 'an accepted retry is not counted in retries', `text = candidate; retries++; layers_fired.push('A1');`, `text = candidate; layers_fired.push('A1');`),
  M('q', 'accepted_retry is never set', `layers_fired.push('A1'); live_check.accepted_retry = true; }`, `layers_fired.push('A1'); }`),
  M('q', 'the draft is not kept for the record', `refused: false, accepted_retry: false, candidate: null, draft: text };`, `refused: false, accepted_retry: false, candidate: null, draft: null };`),
  M('q', 'the retried text is not kept for the record', `live_check.candidate = candidate;`, ``),
  M('q', 'live_check is returned even where the layer did not run', `...(live_check ? { live_check } : {}),`, `live_check,`),
  M('q', 'live_check is never returned', `...(live_check ? { live_check } : {}),`, ``),
  M('q', 'the layer never runs', `  let live_check = null;\n  if (opts.refuseLive === true`, `  let live_check = null;\n  if (false && opts.refuseLive === true`),
  // ── the record ──
  M('r', 'a refusal is recorded as an accepted retry', `if (lc.refused) return 'refused';`, `if (lc.refused) return 'retried-accepted';`),
  M('r', 'an accepted retry is recorded as a refusal', `if (lc.accepted_retry) return 'retried-accepted';`, `if (lc.accepted_retry) return 'refused';`),
  M('r', 'an action with no hit is accepted', `if (lc.refused || lc.accepted_retry || lc.retried) throw new Error('live_check reports an action with no hit');`, ``),
  M('r', 'a hit with no decision is recorded as clean', `throw new Error('live_check has a hit and no decision');`, `return 'clean';`),
  M('r', 'refused and accepted at once is accepted', `if (lc.refused && lc.accepted_retry) throw new Error('live_check is both refused and accepted');`, ``),
  M('r', 'a clean check keeps its texts', `const hit = outcome !== 'clean';`, `const hit = true;`),
  M('r', 'the draft is not kept on a hit', `hit ? String(lc.draft ?? '') : null,`, `null,`),
  M('r', 'the retried text is not kept on a hit', `hit && lc.candidate != null ? String(lc.candidate) : null,`, `null,`),
  M('r', 'the record becomes an upsert', `VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)\`;`, `VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET outcome = excluded.outcome\`;`),
  M('r', 'the table is not created before the insert', `await ensureLiveCheckTable(env);\n  await env.ARCHIVE_DB.prepare(LIVE_CHECK_INSERT)`, `await env.ARCHIVE_DB.prepare(LIVE_CHECK_INSERT)`),
  M('r', 'a missing ARCHIVE_DB throws', `if (!env.ARCHIVE_DB) return null;\n  const lc = rec.liveCheck;`, `const lc = rec.liveCheck;`),
  // ── the consumer ──
  M('i', 'the consumer no longer opts in', `              refuseLive: true,\n`, ``),
  M('i', 'the consumer does not pass the function that makes the stored text', `              liveClean: stripMarkdown,\n`, ``),
  M('i', 'a refusal is no longer acted on', `if (_a1.refused) {`, `if (false) {`),
  M('i', 'the message is not acked on a refusal', `previous brief stays served\`);\n                msg.ack();\n                continue;`, `previous brief stays served\`);\n                continue;`),
  M('i', 'a refusal falls through to the writes', `previous brief stays served\`);\n                msg.ack();\n                continue;`, `previous brief stays served\`);\n                msg.ack();`),
  M('i', 'any retry is treated as a refusal', `if (_a1.refused) {`, `if (_a1.retried) {`),
  M('i', 'a failing record write stops the consumer', `console.error("[JOURNALISM-QUEUE] live-check record failed:", e.message);`, `throw e;`),
  M('i', 'a failing record write leaves no diagnostic', `await env.FIELD_JOURNALISM.put('journalism:last-live-check-error', JSON.stringify({`, `await env.FIELD_JOURNALISM.put('journalism:last-live-check-error-x', JSON.stringify({`),
  M('i', 'the record names the wrong brief id', "briefId: `game_live_${String(job.sport || '').toLowerCase()}_${job.eventId}`,", "briefId: `game_recap_${String(job.sport || '').toLowerCase()}_${job.eventId}`,"),
  M('i', 'the record leaves out the cycle', `cycleId: job.cycleId || null,\n                  gameHash: job.gameHash || null,\n                  liveCheck: _a1,`, `gameHash: job.gameHash || null,\n                  liveCheck: _a1,`),
  M('i', 'the record leaves out the game hash', `gameHash: job.gameHash || null,\n                  liveCheck: _a1,`, `liveCheck: _a1,`),
  M('i', 'the import of the recorder is removed', `import { writeLiveCheckRecord, readLiveCheckRecords } from './live-refusal.js';\n`, `import { readLiveCheckRecords } from './live-refusal.js';\n`),
  // ── the served-brief read (done condition iii) ──
  M('s', 'a game that is not live is judged', `if (g.state !== 'live') continue;\n    const unmapped`, `const unmapped`),
  M('s', 'a live game with no served brief passes', `(counts.calls_final > 0 || counts.no_brief > 0) ? 'FAIL'`, `(counts.calls_final > 0) ? 'FAIL'`),
  M('s', 'a brief that calls the game final does not fail', `(counts.calls_final > 0 || counts.no_brief > 0) ? 'FAIL'`, `(counts.no_brief > 0) ? 'FAIL'`),
  M('s', 'no live game is a PASS', `counts.live === 0 ? 'NOT JUDGED'`, `counts.live === 0 ? 'PASS'`),
  M('s', 'the brief is judged as if the game were final', `const fa = text === null ? null : finalityAgreement(text, false, g.sport);`, `const fa = text === null ? null : finalityAgreement(text, true, g.sport);`),
  M('s', 'a self-contradiction fails the condition', `(counts.calls_final > 0 || counts.no_brief > 0) ? 'FAIL'`, `(counts.calls_final > 0 || counts.no_brief > 0 || counts.contradicts > 0) ? 'FAIL'`),
  M('s', 'the brief age is not read from generatedAt', `Math.round((nowMs - b.generatedAt) / 1000)`, `Math.round(nowMs / 1000)`),
  M('s', 'an unmappable game counts as a game without a brief', `no_brief: count(r => !r.served && !r.unmapped)`, `no_brief: count(r => !r.served)`),
  M('s', 'unmappable games do not stop a PASS', `: counts.unmapped > 0 ? 'NOT JUDGED' : 'PASS'`, `: 'PASS'`),
  M('s', 'an unmappable game outranks a brief that calls its game final', `(counts.calls_final > 0 || counts.no_brief > 0) ? 'FAIL' : counts.unmapped > 0 ? 'NOT JUDGED' : 'PASS'`, `counts.unmapped > 0 ? 'NOT JUDGED' : (counts.calls_final > 0 || counts.no_brief > 0) ? 'FAIL' : 'PASS'`),
  M('s', 'any board id is taken as a brief key', `const m = /^espn:(\\d+)$/.exec(String(g.id ?? ''));`, `const m = /^(?:espn:)?(.*)$/.exec(String(g.id ?? ''));`),
  M('s', 'the ESPN id on the entry is ignored', `if (g.espnEventId) return String(g.espnEventId);\n  const m`, `const m`),
  M('s', 'an empty brief object counts as a served brief', `const text = b && typeof b.brief === 'string' ? b.brief : null;`, `const text = b ? String(b.brief) : null;`),
  M('i', 'the consumer builds game without the job\'s finality fact', `game: gameFromBriefJob(job),\n              matchupNote: job.matchupNote || null,\n              // CC-CMD-2026-08-23-finality-dimension ask A1`, `game: { home: job.home, away: job.away },\n              matchupNote: job.matchupNote || null,\n              // CC-CMD-2026-08-23-finality-dimension ask A1`),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-live-refusal-a1-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
// The served-brief script imports ../src/journalism-quality.js, so its mutant must sit beside it, not in TMP.
// The name starts with `.mutant-` (gitignored) and is deleted on exit.
const SERVED_MUTANT = path.join(dir, `.mutant-a1-served-${process.pid}.mjs`);
process.on('exit', () => fs.rmSync(SERVED_MUTANT, { force: true }));
function runWith(files) {
  const f = { q: path.join(TMP, 'quality.mutant.js'), i: path.join(TMP, 'index.mutant.js'), r: path.join(TMP, 'refusal.mutant.js') };
  for (const k of Object.keys(f)) fs.writeFileSync(f[k], files[k]);
  fs.writeFileSync(SERVED_MUTANT, files.s);
  const r = spawnSync(process.execPath, [CHECK, '--quality', f.q, '--index', f.i, '--refusal', f.r, '--served', SERVED_MUTANT, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
const clean = runWith(src);
const m = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copies did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 400)}`); }
const comment = runWith({ q: `${src.q}\n// harmless\n`, i: `${src.i}\n// harmless\n`, r: `${src.r}\n// harmless\n`, s: `${src.s}\n// harmless\n` });
if (comment.status !== 0) { bad++; problems.push('CONTROL a comment-only change turned the check red'); }

let caught = 0;
for (const mu of MUTANTS) {
  const text = src[mu.file];
  const count = text.split(mu.anchor).length - 1;
  if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times in ${FILES[mu.file]}, not once`); process.exit(2); }
  const at = text.indexOf(mu.anchor);
  const mutated = text.slice(0, at) + mu.replacement + text.slice(at + mu.anchor.length);
  if (mutated === text) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = runWith({ ...src, [mu.file]: mutated });
  const failed = (/^\s*FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/(?:Syntax)?Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}\n           by: ${failed.slice(0, 130)}`); }
  else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught; controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
