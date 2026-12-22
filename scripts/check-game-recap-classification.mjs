#!/usr/bin/env node
// Guards CC-CMD-2026-08-20-brief-data-quality ask 2.
//
// THE BUG: `brief_type` was decided in four places — three hardcoded
// `'game_recap'` literals inside INSERT statements, plus one classifier that
// tested score presence:
//
//   briefType = (home_score != null) ? 'game_recap' : 'narrative_context'
//
// Score presence separates PRE-GAME from NOT-PRE-GAME. It cannot separate
// IN-PROGRESS from FINAL — a game five minutes in has a score of 0-0. So every
// live capture was written as a recap, which is how "remain scoreless … through
// 46 minutes of play" shipped as a `game_recap` on 2026-08-19 and topped the
// slate's quality scores.
//
// All four now route through gameBriefTypeForFinality(). This check keeps them
// there: a fifth write site pasting the literal back in is the realistic
// regression, and it would be invisible in review.
//
// Comments are stripped first — the fix sites carry explanatory comments that
// quote the removed literal verbatim, and a naive grep flags its own
// documentation (Rule 90: matched, but not for the right reason).

import { readFileSync } from 'node:fs';

// `--source F` aims the check at another file (the mutation harness, scripts/mutate-game-recap-classification.mjs, uses it).
const _si = process.argv.indexOf('--source');
const FILE = _si > 0 ? process.argv[_si + 1] : 'src/index.js';
const raw = readFileSync(FILE, 'utf8');
const code = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

let failed = false;

// 1. No hardcoded brief_type literal inside a briefs INSERT.
const insertLiteral = /VALUES\s*\([^)]*'(game_recap|game_live)'/g;
const litHits = [...code.matchAll(insertLiteral)];
if (litHits.length) {
    failed = true;
    console.error(`FAIL: ${litHits.length} briefs INSERT(s) hardcode a brief_type literal.`);
    console.error('       Route it through gameBriefTypeForFinality() instead — four sites');
    console.error('       already do, and a fifth divergent copy is how the rule drifts.');
    for (const h of litHits) console.error(`   ${h[0].slice(0, 100)}`);
} else {
    console.log('ok: no hardcoded brief_type literal in a briefs INSERT');
}

// 2. The score-presence classifier must not come back.
const scoreClassifier = /home_score\s*!==?\s*(null|undefined)[^\n]*\?\s*'game_recap'/;
if (scoreClassifier.test(code)) {
    failed = true;
    console.error("FAIL: brief_type is being decided by score presence again.");
    console.error('       A score does not mean the game ended. Gate on finality.');
} else {
    console.log('ok: no score-presence brief_type classifier');
}

// 3. The helpers must still exist and be the single source.
for (const fn of ['function gameBriefTypeForFinality', 'async function isGameFinalByEventId']) {
    if (!code.includes(fn)) {
        failed = true;
        console.error(`FAIL: ${fn} missing — the shared classifier is the whole point of ask 2.`);
    } else {
        console.log(`ok: ${fn.split(' ').pop()} present`);
    }
}

// 4. The enqueue must still forward ESPN's completed flag, or the dominant
//    writer silently falls back to 'game_recap' for everything.
if (!/isFinal:\s*!!comp\.status\?\.type\?\.completed/.test(code)) {
    failed = true;
    console.error("FAIL: the game-brief enqueue no longer forwards isFinal.");
    console.error('       Without it job.isFinal is undefined and every brief resolves');
    console.error('       to game_recap — the exact pre-fix behaviour, silently.');
} else {
    console.log('ok: enqueue forwards ESPN status.type.completed as isFinal');
}

// 5. A KV-to-D1 writer types a row by the game's state WHEN THE TEXT WAS WRITTEN, not by whether the game is final now.
//    Owner, 2026-12-22: "Mid game text is not a recap but should be kept." On 2026-12-21, 5 of 8 NBA recaps were kv_capture
//    rows identical to the same game's game_live row: the game ended after its last in-play text, and typing by the game's
//    state at capture time filed that text as a recap. The consumer's KV payload now carries isFinal, and kv_capture reads it.
const putOk = /FIELD_JOURNALISM\.put\(\s*`brief:game:\$\{stripKVIdPrefix\(job\.eventId\)\}`,\s*JSON\.stringify\(\{[^}]*?\bisFinal:\s*job\.isFinal\s*===\s*undefined\s*\?\s*null\s*:\s*!!job\.isFinal[^}]*?\}\)/.test(code);
if (!putOk) {
    failed = true;
    console.error("FAIL: the consumer's brief:game KV payload does not carry the job's isFinal (the game's state when the text was written).");
} else {
    console.log("ok: the brief:game KV payload carries isFinal");
}

const capAt = code.indexOf("'kv_capture', ?, ?)");
const capBefore = capAt > 0 ? code.slice(0, capAt) : '';
const callRe = /classifyGameBriefType\(\{\s*isFinal:\s*([^,]+?),\s*homeScore:\s*home_score\s*\}\)/g;
const lastCall = [...capBefore.matchAll(callRe)].pop();
const readsFlag = /typeof\s+parsed\.isFinal\s*===\s*'boolean'\s*\)\s*kvIsFinal\s*=\s*parsed\.isFinal\s*;/.test(capBefore.slice(capBefore.lastIndexOf('KV brief capture') > 0 ? capBefore.lastIndexOf('KV brief capture') : 0));
if (capAt < 0 || !lastCall || !readsFlag) {
    failed = true;
    console.error('FAIL: kv_capture no longer reads the payload\'s isFinal and types the row by it (found: INSERT '
        + (capAt > 0) + ', classify call ' + Boolean(lastCall) + ', flag read ' + readsFlag + ').');
} else {
    // Run the source's own expression: the helpers and the argument of kv_capture's classify call, taken from the file as written.
    const gb = code.match(/function gameBriefTypeForFinality\(isFinal\)\s*\{[\s\S]*?\n\}/);
    const cl = code.match(/function classifyGameBriefType\(\{ isFinal, homeScore \}\)\s*\{[\s\S]*?\n\}/);
    if (!gb || !cl) {
        failed = true;
        console.error('FAIL: the two classification helpers could not be read from the source to run the decision.');
    } else {
        let decide;
        try { decide = new Function('kvIsFinal', '_isFinal', `${gb[0]}\n${cl[0]}\nreturn classifyGameBriefType({ isFinal: ${lastCall[1].trim()}, homeScore: 1 });`); }
        catch (e) { failed = true; console.error('FAIL: kv_capture\'s type decision does not run: ' + e.message); }
        if (decide) {
            // [payload isFinal, game final now, the type kv_capture must file]
            const table = [
                [false, true,  'game_live'],    // the defect: written in play, the game has ended since
                [false, false, 'game_live'],
                [true,  false, 'game_recap'],   // written after the game ended
                [true,  true,  'game_recap'],
                [null,  true,  'game_recap'],   // no flag (a raw string, an entry older than the field): the game's state now decides
                [null,  false, 'game_live'],
                [null,  null,  'game_recap'],   // finality unknown and no flag: the helper's stated default
                [false, null,  'game_live'],
            ];
            let bad = 0;
            for (const [flag, now, want] of table) {
                let got; try { got = decide(flag, now); } catch (e) { got = 'threw ' + e.message; }
                if (got !== want) { bad++; console.error(`FAIL: kv_capture types (payload isFinal ${flag}, final now ${now}) as ${got}, want ${want}`); }
            }
            if (bad) failed = true; else console.log(`ok: kv_capture types ${table.length} of ${table.length} (payload flag x game state now) cases as intended`);
        }
    }
}

if (failed) process.exit(1);
console.log('PASS: game_recap classification is gated on finality, single-sourced.');
