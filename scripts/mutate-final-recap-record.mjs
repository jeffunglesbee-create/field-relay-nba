#!/usr/bin/env node
// Mutation harness for scripts/check-final-recap-record.mjs (CLAUDE.md Rule 90, MUTATE-FIRST-A): one mutant per branch of the
// final-recap record check and per guard around it. Each mutant is a broken copy of src/journalism-quality.js, src/index.js or
// src/final-recap-check.js written to a temp directory -- the tracked files are never written -- and run through the check with
// --quality / --index / --record; it must turn the check red. The harness distrusts itself first: every anchor must occur exactly
// once in its file, every mutant must differ from the source, and the unmodified copies and a comment-only copy must pass with at
// least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a failure of the harness, not a pass.
//
// EQUIVALENT (not mutated, with the reason): the doc comments; `clean(text)` inside the retry-prompt call (recordRetryPrompt does
// not read its `text` argument, so stripped and unstripped text give the same prompt); the order of the two outcome records inside
// the consumer's catch (a diagnostic key, written either way); the `ms` and `score` fields (the score is asserted equal to the
// score of the returned text in R2, and `ms` is a clock).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 125;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-final-recap-record.mjs');
const FILES = { q: 'src/journalism-quality.js', i: 'src/index.js', r: 'src/final-recap-check.js' };
const src = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, fs.readFileSync(path.join(root, f), 'utf8')]));

const GATE = `if (opts.checkFinalRecord === true && game && game.finalizedAt === true) {`;
const REPAIR = `        else final_check.kept_draft = true;\n      } else {`;
const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const MUTANTS = [
  // ── the plain verbs (2026-12-27): "to move to 4-12" was not read ──
  M('q', 'the record check does not read "improve to"', 'improv(?:e|ed|es|ing)|', 'improv(?:ed|es|ing)|'),
  M('q', 'the record check does not read "fall to"', 'fell|fall|falls|', 'fell|falls|'),
  M('q', 'the record check does not read "drop to"', '|drop|drops|', '|drops|'),
  M('q', 'the record check does not read "move to"', '|moved|move|moves|', '|moved|moves|'),
  M('q', 'the record check does not read "slip to"', '|slip|slips)', '|slips)'),
  // ── where the check runs ──
  M('q', 'the check runs without opts.checkFinalRecord (every caller)', GATE, `if (game && game.finalizedAt === true) {`),
  M('q', 'opts.checkFinalRecord may be any truthy value', GATE, `if (opts.checkFinalRecord && game && game.finalizedAt === true) {`),
  M('q', 'the check runs for a live game and a game that is not final (null and false)', GATE, `if (opts.checkFinalRecord === true && game && game.finalizedAt !== undefined) {`),
  M('q', 'the check runs where the finality fact is absent', GATE, `if (opts.checkFinalRecord === true && game && game.finalizedAt !== false && game.finalizedAt !== null) {`),
  M('q', 'the check runs for a live game only (the A1 case)', GATE, `if (opts.checkFinalRecord === true && game && game.finalizedAt === null) {`),
  M('q', 'the check runs with no game', GATE, `if (opts.checkFinalRecord === true && (!game || game.finalizedAt === true)) {`),
  M('q', 'the check never runs', `  let final_check = null;\n  if (opts.checkFinalRecord === true`, `  let final_check = null;\n  if (false && opts.checkFinalRecord === true`),
  M('q', 'the context is read from nothing (no game data)', `const recCtx = parsePromptContext(prompt, sport);`, `const recCtx = parsePromptContext('', sport);`),
  M('q', 'clean is not applied before judging', `const first = recordClaimHits(clean(text), recCtx);`, `const first = recordClaimHits(text, recCtx);`),
  // ── soccer: the finished words by sport, the "v" line, "a/an/the" before a record (2026-12-28) ──
  M('q', 'soccer does not count "Full Time"', String.raw`soccer: /\b(?:full time|final score)\b/i,`, String.raw`soccer: /\b(?:final score)\b/i,`),
  M('q', 'soccer does not count "Final Score"', String.raw`soccer: /\b(?:full time|final score)\b/i,`, String.raw`soccer: /\b(?:full time)\b/i,`),
  M('q', 'soccer counts a plain "Final"', String.raw`soccer: /\b(?:full time|final score)\b/i,`, String.raw`soccer: /\b(?:full time|final)\b/i,`),
  M('q', 'another sport does not count "Game Over"', String.raw`default: /\b(?:final|game over)\b/i,`, String.raw`default: /\b(?:final)\b/i,`),
  M('q', 'another sport does not count "Final"', String.raw`default: /\b(?:final|game over)\b/i,`, String.raw`default: /\b(?:game over)\b/i,`),
  M('q', 'a held record is not read', `if (ctx && ctx.soccer && !EARLIER_RECORD.test(sentence)) found.push(...sentence.matchAll(HELD_RECORD));`, ''),
  M('q', 'a held record is read for every sport', `if (ctx && ctx.soccer && !EARLIER_RECORD.test(sentence))`, `if (ctx && !EARLIER_RECORD.test(sentence))`),
  M('q', 'the earlier record is judged as the current one', `!EARLIER_RECORD.test(sentence)) found`, `true) found`),
  M('q', 'the soccer context is not marked', `...(cls === 'soccer' ? { soccer: true } : {})`, ``),
  M('q', 'the order rule reaches every sport', `'- SOCCER RECORDS:':          'soccer',`, ''),
  M('q', 'the finished words ignore the sport', `(FINISHED_STATUS[cls] || FINISHED_STATUS.default)`, `FINISHED_STATUS.default`),
  M('q', 'a "v" line is read for every sport', `if (t && (t[3] === '@' || cls === 'soccer')) {`, `if (t) {`),
  M('q', 'a "v" line is not read', `if (t && (t[3] === '@' || cls === 'soccer')) {`, `if (t && t[3] === '@') {`),
  M('q', 'the home team of a "v" line is taken for the away team', `teams = t[3] === 'v' ? { away: second, home: first } : { away: first, home: second };`, `teams = { away: first, home: second };`),
  M('q', 'the chain does not say which sport the prompt is', `const recCtx = parsePromptContext(prompt, sport);`, `const recCtx = parsePromptContext(prompt);`),
  M('q', 'no record is read after an article', String.raw`(?:(?:a|an|the)\s+(?=`, String.raw`(?:(?:zzz)\s+(?=`),
  M('q', '"an" is not an article', String.raw`(?:(?:a|an|the)\s+(?=`, String.raw`(?:(?:a|the)\s+(?=`),
  M('q', '"the" is not an article', String.raw`(?:(?:a|an|the)\s+(?=`, String.raw`(?:(?:a|an)\s+(?=`),
  M('q', 'a score after an article is read as a record', String.raw`(?:(?:a|an|the)\s+(?=\d{1,2}-\d{1,2}-\d|\d{1,2}-\d{1,2}\s+(?:(?:home|road|overall|season|league)\s+)?record\b))?`, String.raw`(?:(?:a|an|the)\s+)?`),
  M('q', 'a three-part record after an article needs the word "record"', String.raw`(?=\d{1,2}-\d{1,2}-\d|`, `(?=`),
  M('q', 'a two-part record followed by "record" is not read after an article', String.raw`|\d{1,2}-\d{1,2}\s+(?:(?:home|road|overall|season|league)\s+)?record\b))?`, `))?`),
  M('q', '"home record" after the number is not read after an article', String.raw`(?:(?:home|road|overall|season|league)\s+)?record\b))?`, String.raw`record\b))?`),
  // ── the retry ──
  M('q', 'a clean draft takes a retry too', `    if (first.hits.length) {\n      const retried = await callProxy(recordRetryPrompt(`, `    if (true) {\n      const retried = await callProxy(recordRetryPrompt(`),
  M('q', 'a hit is not retried', `    if (first.hits.length) {\n      const retried = await callProxy(recordRetryPrompt(`, `    if (false) {\n      const retried = await callProxy(recordRetryPrompt(`),
  M('q', 'the retry is gated on the retry budget (maxRetries)', `    if (first.hits.length) {\n      const retried = await callProxy(recordRetryPrompt(`, `    if (first.hits.length && retries < maxRetries) {\n      const retried = await callProxy(recordRetryPrompt(`),
  M('q', 'the retry is accepted without being judged again', `if (final_check.final.length === 0) { text = candidate;`, `if (true) { text = candidate;`),
  M('q', 'a retry that repeats the hit replaces the draft all the same', REPAIR, `        else { final_check.kept_draft = true; text = candidate; }\n      } else {`),
  M('q', 'a retry that repeats the hit is not marked as kept', REPAIR, `        else final_check.kept_draft = false;\n      } else {`),
  M('q', 'a second retry is made when the first fails', REPAIR, `        else { await callProxy(recordRetryPrompt(prompt, clean(text), first, recCtx)); final_check.kept_draft = true; }\n      } else {`),
  M('q', 'a retry shorter than 30 characters is accepted', `if (retried && retried.length > 30) {\n        const candidate = retried.trim();\n        const second = recordClaimHits(`, `if (retried && retried.length > 0) {\n        const candidate = retried.trim();\n        const second = recordClaimHits(`),
  M('q', 'an unusable retry is not marked as kept', `final_check.kept_draft = true;   // no usable retry: the draft still carries the claim and stays served`, `final_check.kept_draft = false;`),
  M('q', 'the retry text is not trimmed', `const candidate = retried.trim();\n        const second = recordClaimHits(`, `const candidate = retried;\n        const second = recordClaimHits(`),
  M('q', 'the retry is judged on the draft, not on its own text', `const second = recordClaimHits(clean(candidate), recCtx);`, `const second = recordClaimHits(clean(text), recCtx);`),
  // ── the banned-phrase guard ──
  M('q', 'a banned phrase the retry introduces is not a reason to keep the draft', `final_check.final = introduced.length ? [...second.hits, 'banned-phrase'] : second.hits;`, `final_check.final = second.hits;`),
  M('q', 'a banned phrase the draft already held rejects the retry too', `const introduced = hasCliche(clean(candidate)).filter((b) => !draftBanned.includes(b));`, `const introduced = hasCliche(clean(candidate));`),
  M('q', 'the draft is read as holding no banned phrase', `const draftBanned = hasCliche(clean(text));`, `const draftBanned = [];`),
  M('q', 'the record keeps the retry\'s whole banned list and not what it introduced', `final_check.banned = introduced;`, `final_check.banned = hasCliche(clean(candidate));`),
  // ── what an accepted retry changes ──
  M('q', 'an accepted retry does not enter layers_fired', `retries++; layers_fired.push('A9r'); final_check.accepted_retry = true; }`, `retries++; final_check.accepted_retry = true; }`),
  M('q', 'an accepted retry is not counted in retries', `text = candidate; retries++; layers_fired.push('A9r');`, `text = candidate; layers_fired.push('A9r');`),
  M('q', 'accepted_retry is never set', `layers_fired.push('A9r'); final_check.accepted_retry = true; }`, `layers_fired.push('A9r'); }`),
  // ── what the record holds ──
  M('q', 'the draft is not kept for the record', `kept_draft: false, candidate: null, draft: text };`, `kept_draft: false, candidate: null, draft: null };`),
  M('q', 'the retried text is not kept for the record', `final_check.candidate = candidate;`, ``),
  M('q', 'the first reading\'s counts are not kept', `counts: first.counts,`, `counts: {},`),
  M('q', 'the claims are not kept', `claims: first.claims.map(({ phrase, record, status }) => ({ phrase, record, status })),`, `claims: [],`),
  M('q', 'final_check is returned even where the check did not run', `...(final_check ? { final_check } : {}),`, `final_check,`),
  M('q', 'final_check is never returned', `...(final_check ? { final_check } : {}),`, ``),
  // ── the retry prompt ──
  M('q', 'the retry prompt does not start with the original prompt', `  return prompt + '\\n\\n' +\n    \`RECORD — CRITICAL`, `  return '' +\n    \`RECORD — CRITICAL`),
  M('q', 'the retry prompt does not name the claimed phrase', `your draft says \${named}, which`, `your draft says a record, which`),
  M('q', 'the retry prompt does not name the held records', `The game data holds \${held || 'no records'}.`, `The game data holds records.`),
  M('q', 'the retry prompt does not say the records are post-game', `The records in the game data are the records AFTER this game: this game's result is already counted in them. `, `The records in the game data are records. `),
  M('q', 'the retry prompt does not ask for the whole brief again', `do not add this game's result to a record again.\` +\n    '\\n\\nRewrite the whole brief with the record corrected.';`, `do not add this game's result to a record again.\`;`),
  M('q', 'the retry prompt names the claims that match too', `const bad = ((check && check.claims) || []).filter((c) => c.status === 'not-in-context');`, `const bad = ((check && check.claims) || []).filter((c) => c.status !== 'other-window');`),
  M('q', 'the retry prompt names a repeated claim every time', `const named = [...new Set(bad.map((c) => \`"\${c.phrase}"\`))].join(' and ');`, `const named = bad.map((c) => \`"\${c.phrase}"\`).join(' and ');`),
  M('q', 'a check with no wrong claim still gets a paragraph', `  if (!bad.length) return prompt;\n`, ``),
  // ── the record ──
  M('r', 'a kept draft is recorded as an accepted retry', `if (fc.kept_draft) return 'kept-draft';`, `if (fc.kept_draft) return 'retried-accepted';`),
  M('r', 'an accepted retry is recorded as a kept draft', `if (fc.accepted_retry) return 'retried-accepted';`, `if (fc.accepted_retry) return 'kept-draft';`),
  M('r', 'an action with no hit is accepted', `if (fc.retried || fc.accepted_retry || fc.kept_draft) throw new Error('final_check reports an action with no hit');`, ``),
  M('r', 'a hit with no decision is recorded as clean', `throw new Error('final_check has a hit and no decision');`, `return 'clean';`),
  M('r', 'accepted and kept at once is accepted', `if (fc.accepted_retry && fc.kept_draft) throw new Error('final_check both accepted a retry and kept the draft');`, ``),
  M('r', 'a refusal becomes an outcome', `export const FINAL_RECAP_OUTCOMES = ['clean', 'retried-accepted', 'kept-draft'];`, `export const FINAL_RECAP_OUTCOMES = ['clean', 'retried-accepted', 'kept-draft', 'refused'];`),
  M('r', 'a clean check keeps its texts', `const hit = outcome !== 'clean';`, `const hit = true;`),
  M('r', 'the draft is not kept on a hit', `hit ? String(fc.draft ?? '') : null,`, `null,`),
  M('r', 'the retried text is not kept on a hit', `hit && fc.candidate != null ? String(fc.candidate) : null,`, `null,`),
  M('r', 'judged leaves out the claims that do not match', `const judged = (c.ok || 0) + (c['not-in-context'] || 0);`, `const judged = (c.ok || 0);`),
  M('r', 'judged counts the claims no rule judged', `const judged = (c.ok || 0) + (c['not-in-context'] || 0);`, `const judged = (c.ok || 0) + (c['not-in-context'] || 0) + (c['no-context'] || 0);`),
  M('r', 'the claims are not kept', `JSON.stringify({ counts: fc.counts || {}, claims: fc.claims || [] })`, `JSON.stringify({ counts: fc.counts || {} })`),
  M('r', 'the site is not recorded', `rec.sport ?? null, rec.site ?? null,`, `rec.sport ?? null, null,`),
  M('r', 'the record becomes an upsert', `VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)\`;`, `VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET outcome = excluded.outcome\`;`),
  M('r', 'the table is not created before the insert', `await ensureFinalRecapTable(env);\n  await env.ARCHIVE_DB.prepare(FINAL_RECAP_INSERT)`, `await env.ARCHIVE_DB.prepare(FINAL_RECAP_INSERT)`),
  M('r', 'a missing ARCHIVE_DB throws', `if (!env.ARCHIVE_DB) return null;\n  const fc = rec.finalCheck;`, `const fc = rec.finalCheck;`),
  // The DDL is split across a concatenation on purpose: scripts/check-script-created-tables.mjs reads every `CREATE TABLE IF NOT EXISTS <name>`
  // literal under scripts/ as a table this script creates, and a mutation anchor is not one (it would demand both names on the /d1/execute allow-list).
  M('r', 'the record goes to the live-check table', 'CREATE TABLE IF NOT EXISTS ' + 'final_recap_check_records (', 'CREATE TABLE IF NOT EXISTS ' + 'live_check_records ('),
  // ── the consumer ──
  M('i', 'the consumer no longer opts in', `              checkFinalRecord: true,\n`, ``),
  M('i', 'the consumer does not pass the function that makes the stored text', `              liveClean: stripMarkdown,\n              // A9 option 1`, `              // A9 option 1`),
  M('i', 'the decision is never read', `const _fc = qResult.final_check || null;`, `const _fc = null;`),
  M('i', 'a clean check is not recorded', `                if (_fc) {\n                  try {\n                    await writeFinalRecapCheckRecord`, `                if (_fc && _fc.first.length) {\n                  try {\n                    await writeFinalRecapCheckRecord`),
  M('i', 'a failing record write stops the consumer', `console.error("[JOURNALISM-QUEUE] final-recap check record failed:", e.message);`, `throw e;`),
  M('i', 'a failing record write leaves no diagnostic', `await env.FIELD_JOURNALISM.put('journalism:last-final-recap-check-error', JSON.stringify({`, `await env.FIELD_JOURNALISM.put('journalism:last-final-recap-check-error-x', JSON.stringify({`),
  M('i', 'the record names the wrong brief id', "const _fcBriefId = `${_jobBriefType}_${String(job.sport || '').toLowerCase()}_${job.eventId}`;", "const _fcBriefId = `game_live_${String(job.sport || '').toLowerCase()}_${job.eventId}`;"),
  M('i', 'the record is written under the game id, not the brief id', `briefId: _fcBriefId,`, `briefId: String(job.eventId),`),
  M('i', 'the record leaves out the site', `                      site: job.promptSite || null,\n`, ``),
  M('i', 'the record leaves out the cycle', `                      cycleId: job.cycleId || null,\n                      gameHash: job.gameHash || null,\n                      finalCheck: _fc,`, `                      gameHash: job.gameHash || null,\n                      finalCheck: _fc,`),
  M('i', 'the record leaves out the game hash', `                      gameHash: job.gameHash || null,\n                      finalCheck: _fc,`, `                      finalCheck: _fc,`),
  M('i', 'the record is dated wrongly', `                      date: briefDate,\n                      briefId: _fcBriefId,`, `                      date: '1970-01-01',\n                      briefId: _fcBriefId,`),
  M('i', 'the block acks the message on a kept draft (a refusal by another name)', `const _fc = qResult.final_check || null;`, `const _fc = qResult.final_check || null;\n                if (_fc && _fc.kept_draft) { msg.ack(); continue; }`),
  M('i', 'the import of the recorder is removed', `import { writeFinalRecapCheckRecord } from './final-recap-check.js';\n`, ``),
  M('i', 'the stored text is no longer the chain\'s text', `\n            const finalText = stripMarkdown(qResult.text);\n            const qualityScore`, `\n            const finalText = stripMarkdown(initial);\n            const qualityScore`),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-final-recap-record-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
function runWith(files) {
  const f = { q: path.join(TMP, 'quality.mutant.js'), i: path.join(TMP, 'index.mutant.js'), r: path.join(TMP, 'record.mutant.js') };
  for (const k of Object.keys(f)) fs.writeFileSync(f[k], files[k]);
  const r = spawnSync(process.execPath, [CHECK, '--quality', f.q, '--index', f.i, '--record', f.r, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
const clean = runWith(src);
const m = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copies did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 400)}`); }
const comment = runWith({ q: `${src.q}\n// harmless\n`, i: `${src.i}\n// harmless\n`, r: `${src.r}\n// harmless\n` });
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
