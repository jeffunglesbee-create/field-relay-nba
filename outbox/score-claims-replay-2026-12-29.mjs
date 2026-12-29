#!/usr/bin/env node
// Replay of layer 2d-score over the stored post-game briefs, OLD rule against NEW rule.
// docs/CC-CMD-2026-06-24-layer-2d-score.md, "DESIGN CHANGE 2026-12-29".
//
//   node outbox/score-claims-census-2026-12-29.mjs corpus.jsonl     # read-only GETs against the relay
//   node outbox/score-claims-replay-2026-12-29.mjs corpus.jsonl     # this script, offline
//
// WHAT IT MEASURES (and what it does not). It replays the layer over the TEXT AS STORED, joined to each game's
// final score. Stored text is the output of whatever ran at generation time, so "the old rule fires on N% of
// briefs" means "would fire if re-run on the stored text", not "fired in production" (no layers_fired column).
// game_live briefs are left out: their running score is compared to the final, which is not what the layer does.
//
// "Own" pair = a pair equal to the game's own final (either order). The new rule reads an own pair as a final-score
// claim when it is not a named non-final shape and a result word sits beside it. That share is the recall PROXY: it
// assumes a WRONG final is written in the same sentence shapes as a right one. It is not measured on real wrong
// claims: the corpus has a handful of pairs the rule still flags (listed at the end, each with my reading of it), and no labelled set of
// wrong finals to measure recall on.
//
// The last block is the CUT (owner, 2026-12-29: "We want correct scores; however it gets done"): every sentence the rule still flags is removed
// from the brief after the retry. A pair the rule misreads therefore costs a true sentence, so the block counts the briefs and sentences it would
// act on, the briefs it would refuse (nothing left), and the briefs that still hold a wrong final after the cut (must be 0).
//
// It imports the layer's own functions, so the numbers describe the code that ships.

import { readFileSync } from 'node:fs';
import { classifyScorePair, scoreContradictions, scoreSentenceSpans, scoreTokenOk, cutScoreContradictions } from '../src/journalism-quality.js';

const path = process.argv[2];
if (!path) { console.error('usage: node score-claims-replay-2026-12-29.mjs <corpus.jsonl>'); process.exit(2); }
const postGame = readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.type !== 'game_live');
const rows = postGame.filter((r) => r.game && r.game.hs != null && r.game.aw != null);

// The layer as it stood on 2026-12-28 (src/journalism-quality.js, 2d-score), copied for the BEFORE column.
function oldContradictions(text, hs, as_) {
  const valid = new Set([`${hs}-${as_}`, `${as_}-${hs}`, `${hs}–${as_}`, `${as_}–${hs}`]);
  return [...text.matchAll(/\b(\d{1,2})[–-](\d{1,2})\b/g)].map((m) => `${m[1]}-${m[2]}`)
    .filter((s) => !s.split('-')[0].startsWith('0') && !s.split('-')[1].startsWith('0'))
    .filter((s) => !valid.has(s) && !valid.has(s.split('-').reverse().join('-')));
}

let own = 0, ownClaim = 0, oth = 0, othClaim = 0;
let cutBriefs = 0, cutSentences = 0, cutRefused = 0, cutStillWrong = 0, sentencesTotal = 0;
const ownLost = {}, othEx = {}, flagged = [], by = {};
for (const r of rows) {
  const { hs, aw } = r.game; const text = r.text;
  const k = String(r.sport).toUpperCase(); by[k] ??= { n: 0, before: 0, after: 0 };
  by[k].n++;
  if (oldContradictions(text, hs, aw).length) by[k].before++;
  const after = scoreContradictions(text, { homeScore: hs, awayScore: aw });
  if (after.length) by[k].after++;
  sentencesTotal += scoreSentenceSpans(text).length;
  const cut = cutScoreContradictions(text, { homeScore: hs, awayScore: aw });
  if (cut.cut.length) { cutBriefs++; cutSentences += new Set(cut.cut.map((c) => c.sentence)).size; if (cut.refused) cutRefused++; else if (scoreContradictions(cut.text, { homeScore: hs, awayScore: aw }).length) cutStillWrong++; }
  // per-pair tallies, through classifyScorePair (the same call scoreContradictions makes)
  for (const sp of scoreSentenceSpans(text)) {
    const sent = text.slice(sp.s, sp.e);
    for (const m of sent.matchAll(/\b(\d{1,3})[–-](\d{1,3})\b/g)) {
      const l = m[1], rr = m[2];
      if (!scoreTokenOk(l) || !scoreTokenOk(rr)) continue;
      const isOwn = (l === String(hs) && rr === String(aw)) || (l === String(aw) && rr === String(hs));
      const v = classifyScorePair(sent, m.index, m[0].length, { l: +l, r: +rr });
      if (isOwn) { own++; if (v.claim) ownClaim++; else ownLost[v.ex || 'no result word'] = (ownLost[v.ex || 'no result word'] || 0) + 1; }
      else { oth++; if (v.claim) { othClaim++; flagged.push({ r, pair: m[0], sent, at: m.index, len: m[0].length, hit: v.hit }); } else othEx[v.ex || 'no result word'] = (othEx[v.ex || 'no result word'] || 0) + 1; }
    }
  }
}
const tot = Object.values(by).reduce((a, b) => ({ n: a.n + b.n, before: a.before + b.before, after: a.after + b.after }), { n: 0, before: 0, after: 0 });
const pct = (a, b) => (100 * a / b).toFixed(1);
console.log(`checked ${rows.length} of ${postGame.length} post-game briefs; ${postGame.length - rows.length} not joined to a final score were NOT measured (game_live excluded; ${path.split('/').pop()})`);
console.log(`BEFORE (old rule re-run on stored text): ${tot.before} briefs (${pct(tot.before, tot.n)}%)   AFTER (final-score claims only): ${tot.after} briefs (${(100 * tot.after / tot.n).toFixed(2)}%)`);
console.log(`own pairs read as a final-score claim: ${ownClaim} of ${own} (${pct(ownClaim, own)}%)   [recall proxy, see header]`);
console.log(`  own pairs not read as a claim, by reason: ${JSON.stringify(ownLost)}`);
console.log(`non-own pairs flagged: ${othClaim} of ${oth}`);
console.log(`the cut would act on ${cutBriefs} of ${rows.length} briefs (${(100 * cutBriefs / rows.length).toFixed(2)}%), removing ${cutSentences} of ${sentencesTotal} sentences (${(100 * cutSentences / sentencesTotal).toFixed(3)}%); refused (nothing would be left): ${cutRefused}; briefs still holding a wrong final after the cut: ${cutStillWrong} (must be 0)`);
console.log(`  non-own pairs kept out, by shape:         ${JSON.stringify(othEx)}`);
console.log('by sport (briefs the rule fires on, before -> after, of all briefs):');
console.log('  ' + Object.entries(by).filter(([, v]) => v.n >= 60).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${k} ${v.before}->${v.after} of ${v.n}`).join('   '));
console.log(`every non-own pair still flagged (${flagged.length}); the reading beside each is mine, from the sentence:`);
for (const f of flagged) console.log(`  [${f.r.sport} ${f.r.type.replace('game_', '')} final ${f.r.game.hs}-${f.r.game.aw}] ${f.pair} <${f.hit}> :: ${f.sent.slice(Math.max(0, f.at - 55), f.at + f.len + 55).replace(/\s+/g, ' ')}`);
