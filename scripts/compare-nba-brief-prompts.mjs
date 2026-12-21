#!/usr/bin/env node
// The A7 comparison (finality-dimension CC-CMD ask A7, ruled R3 2026-12-21): for a fixed set of FINISHED NBA games, generate briefs under the prompt the deployed Worker sends
// today and under the prompt with the about-75-word target and G2's structure (src/game-brief-rules.js), score every text with the deterministic checks and the composite, and print the
// counts beside the totals (Rule 91): games, samples, model calls, errors, which model answered.
//
// WHERE THE PROMPTS COME FROM. Not built here: GET /quality/prompt-records (src/prompt-record.js) holds the first-pass prompt the consumer sent for every 'cron-game' brief, with the
// finished games under brief_type=game_recap. The OLD arm is that stored prompt, byte for byte. The NEW arm is the same prompt with its one `Rules:` line replaced by the two lines
// nbaGameBriefRules() returns, which is what the source builds in that place (check-game-brief-rules.mjs pins the source side). Nothing else differs between the arms, so the comparison
// isolates the two lines. Both arms are built from DEPLOYED prompts: a style rule committed but not yet deployed (the A8 RECORDS rule) is in neither arm.
//
// HOW IT CALLS THE MODEL. The consumer's own request shape (src/index.js, `callProxy` of the game-brief queue consumer): POST the proxy, header X-FIELD-Relay, body
// {model:'claude-haiku-4-5-20251001', max_tokens:400, messages:[{role:'user',content}]}. The proxy decides the answering model; the X-FIELD-Model response header is counted per call. One
// call per text: the FIRST-PASS text, before the quality chain's retries and voice judge, which the production path adds (about three proxy calls per brief on average, read from
// prompt_records.proxy_calls). A first-pass comparison is the cheaper question; it does not say what the chain would have kept. Rule 78: calls = games x samples x 2, printed before the run.
//
// WHAT IT DOES NOT SAY. Not a test of significance: with a handful of games the means are descriptive, and the report prints the standard error beside each mean. The "markers" are regular
// expressions that look for the parts of G2 (tonight, a period, a season figure, a record named); they are not a judgement of the prose. The owner reads the pairs. Whether a word count
// should trigger a retry is the ruling this comparison exists to inform, and nothing here decides it.
//
// Usage:
//   node scripts/compare-nba-brief-prompts.mjs --self-test           offline: the transform, the scoring and the report over fixtures and a fake proxy
//   node scripts/compare-nba-brief-prompts.mjs [--games=id,id,...] [--samples=3] [--pairs=5] [--out=PATH]   needs RELAY_SHARED_SECRET; reads the relay and the proxy
// Exit 0: the run (or self-test) completed. 1: a self-test assertion failed. 2: a read failed or the arms differ in more than the two lines. 3: no model call answered.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { nbaGameBriefRules } from '../src/game-brief-rules.js';
import {
  parsePromptContext, finalityAgreement, hasCliche, crossWindowComparisons, stripEchoedHeader, judgeQuarterClaims, recordClaimHits, scoreProse,
} from '../src/journalism-quality.js';

export const OLD_RULES_LINE = 'Rules: 40-60 words. Lead with the most interesting fact about the matchup. One complete thought.';

/** The new-arm prompt for a stored first-pass prompt, or {error} naming why this game is left out of the comparison (never a silent skip). */
export function newPromptFrom(oldPrompt) {
  const ctx = parsePromptContext(oldPrompt);
  if (!ctx) return { error: 'no-game-data-line' };
  if (!/\bfor this NBA game\./.test(oldPrompt)) return { error: 'not-an-nba-prompt' };
  if (ctx.state !== 'final' && ctx.state !== 'halftime' && ctx.state !== 'live') return { error: `state-${ctx.state}` };
  const n = oldPrompt.split(OLD_RULES_LINE).length - 1;
  if (n !== 1) return { error: `old-rules-line-occurs-${n}-times` };
  const lines = nbaGameBriefRules({ label: 'NBA', isPlayoff: false, state: ctx.state === 'final' ? 'post' : 'in' });
  if (!lines) return { error: 'gate-closed' };
  return { prompt: oldPrompt.replace(OLD_RULES_LINE, () => `${lines.rules}\n${lines.structure}`) };
}

/** What differs between the two prompts, as the lines only in each: the comparison is valid only when this is exactly the Rules line against the two new lines. */
export function armDifference(oldPrompt, newPrompt) {
  const a = oldPrompt.split('\n'), b = newPrompt.split('\n');
  const onlyOld = a.filter((l) => !b.includes(l)), onlyNew = b.filter((l) => !a.includes(l));
  return { onlyOld, onlyNew };
}

const G2_TONIGHT = /\btonight\b/i;
const G2_PERIOD = /\b(?:first|second|third|fourth|1st|2nd|3rd|4th)[ -](?:quarter|period|half)|\bQ[1-5]\b|\b(?:first|second) half\b|\bovertime\b/i;
const G2_SEASON = /\bthis season\b/i;
const gameFromPrompt = (prompt) => {
  const m = /^Game data: (.+?) \([^)]*\) (\d+) @ (.+?) \([^)]*\) (\d+)\b/m.exec(prompt);
  return m ? { away: m[1], awayScore: Number(m[2]), home: m[3], homeScore: Number(m[4]), finalizedAt: true } : null;
};

/** Every deterministic reading of one text against the prompt it answered. No model call. */
export async function scoreText(rawText, prompt) {
  const ctx = parsePromptContext(prompt);
  const t = stripEchoedHeader(String(rawText || ''));
  const final = !!ctx && ctx.state === 'final';
  const words = t.split(/\s+/).filter(Boolean).length;
  const fin = finalityAgreement(t, final, 'NBA');
  const q = ctx ? judgeQuarterClaims(t, ctx) : { hits: [], claims: [] };
  const rec = ctx ? recordClaimHits(t, ctx) : { hits: [], claims: [] };
  const known = ctx && ctx.teams ? [...ctx.teams.away.records, ...ctx.teams.home.records] : [];
  const recordsNamed = new Set(known.filter((r) => new RegExp(`(?<![\\d-])${r}(?![\\d-])`).test(t))).size;
  const game = gameFromPrompt(prompt);
  const composite = await scoreProse(t, { sport: 'NBA', game, matchupNote: null });
  return {
    words,
    finality: fin.verdict,
    finalityOk: fin.verdict === 'agrees',
    banned: hasCliche(t).length,
    crossWindow: crossWindowComparisons(t).length,
    echoedHeader: stripEchoedHeader(String(rawText || '')) !== String(rawText || ''),
    quarterHits: q.hits.length,
    recordHits: rec.hits.length,
    composite,
    markers: { tonight: G2_TONIGHT.test(t), period: G2_PERIOD.test(t), season: G2_SEASON.test(t), recordsNamed },
  };
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sd = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const se = (a) => { const s = sd(a); return s === null ? null : s / Math.sqrt(a.length); };
const round = (x, d = 1) => (x === null || x === undefined ? null : Math.round(x * 10 ** d) / 10 ** d);
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

/** One arm's totals over its scored texts. The denominators are in the result, not beside it (Rule 91). */
export function summarise(rows) {
  const n = rows.length;
  const w = rows.map((r) => r.words), c = rows.map((r) => r.composite);
  const share = (f) => ({ n: rows.filter(f).length, of: n });
  return {
    texts: n,
    words: { mean: round(mean(w)), median: median(w), min: n ? Math.min(...w) : null, max: n ? Math.max(...w) : null, within10of75: share((r) => r.words >= 65 && r.words <= 85), within20of75: share((r) => r.words >= 55 && r.words <= 95) },
    composite: { mean: round(mean(c)), se: round(se(c)), min: n ? Math.min(...c) : null, max: n ? Math.max(...c) : null },
    finalityAgrees: share((r) => r.finalityOk),
    banned: share((r) => r.banned > 0),
    crossWindow: share((r) => r.crossWindow > 0),
    echoedHeader: share((r) => r.echoedHeader),
    quarterHits: share((r) => r.quarterHits > 0),
    recordHits: share((r) => r.recordHits > 0),
    markers: {
      tonight: share((r) => r.markers.tonight), period: share((r) => r.markers.period), season: share((r) => r.markers.season),
      bothRecordsNamed: share((r) => r.markers.recordsNamed >= 2), oneRecordNamedOrMore: share((r) => r.markers.recordsNamed >= 1),
    },
  };
}

const fmt = (s) => (s && typeof s.n === 'number' ? `${s.n} of ${s.of}` : String(s));
export function renderReport(run) {
  const L = [];
  const o = run.old, n = run.new;
  L.push(`A7 comparison: the prompt as deployed (old) against the same prompt with the about-75-word target and G2's structure (new)`);
  L.push(`games ${run.games.length} (${run.games.join(', ')}); samples per game per arm ${run.samplesPerGame}; first-pass texts asked for ${run.asked}; model calls made ${run.calls}; calls answered ${run.answered}; errors ${run.errors}`);
  L.push(`answering model, by X-FIELD-Model: ${JSON.stringify(run.models)}; distinct texts per cell (old / new): ${run.distinctOld} of ${run.cellsOld} / ${run.distinctNew} of ${run.cellsNew}`);
  if (run.left.length) L.push(`left out of the comparison: ${run.left.map((x) => `${x.game}: ${x.error}`).join('; ')}`);
  L.push('');
  const row = (label, a, b) => L.push(`${label.padEnd(34)}${String(a).padEnd(26)}${b}`);
  row('', 'OLD', 'NEW');
  row('texts scored', o.texts, n.texts);
  row('words, mean (median, min-max)', `${o.words.mean} (${o.words.median}, ${o.words.min}-${o.words.max})`, `${n.words.mean} (${n.words.median}, ${n.words.min}-${n.words.max})`);
  row('words within 65-85 (75 +/- 10)', fmt(o.words.within10of75), fmt(n.words.within10of75));
  row('words within 55-95 (75 +/- 20)', fmt(o.words.within20of75), fmt(n.words.within20of75));
  row('composite, mean +/- standard error', `${o.composite.mean} +/- ${o.composite.se}`, `${n.composite.mean} +/- ${n.composite.se}`);
  row('composite min-max', `${o.composite.min}-${o.composite.max}`, `${n.composite.min}-${n.composite.max}`);
  row('finality reads "agrees"', fmt(o.finalityAgrees), fmt(n.finalityAgrees));
  row('a banned phrase', fmt(o.banned), fmt(n.banned));
  row('a cross-window comparison', fmt(o.crossWindow), fmt(n.crossWindow));
  row('an echoed header', fmt(o.echoedHeader), fmt(n.echoedHeader));
  row('a quarter claim that mismatches (A9)', fmt(o.quarterHits), fmt(n.quarterHits));
  row('a record claim not in context (A9)', fmt(o.recordHits), fmt(n.recordHits));
  row('marker: says "tonight"', fmt(o.markers.tonight), fmt(n.markers.tonight));
  row('marker: names a period or overtime', fmt(o.markers.period), fmt(n.markers.period));
  row('marker: says "this season"', fmt(o.markers.season), fmt(n.markers.season));
  row('marker: names both teams\' records', fmt(o.markers.bothRecordsNamed), fmt(n.markers.bothRecordsNamed));
  row('marker: names at least one record', fmt(o.markers.oneRecordNamedOrMore), fmt(n.markers.oneRecordNamedOrMore));
  L.push('');
  L.push('Descriptive, not a test: the means carry their standard errors and nothing here is a significance claim. The markers are regular expressions, not a reading of the prose.');
  L.push('First-pass texts only: the quality chain\'s retries and voice judge (about three proxy calls per brief in production) were not run, so this does not say what the chain would have kept.');
  L.push('');
  L.push(`PAIRS (${run.pairs.length}; the first sample of the first ${run.pairs.length} games, old above new, for the owner to read)`);
  for (const p of run.pairs) {
    L.push(`--- game ${p.game}: ${p.header}`);
    L.push(`OLD (${p.old.words} words): ${p.old.text}`);
    L.push(`NEW (${p.new.words} words): ${p.new.text}`);
  }
  return L.join('\n');
}

// ---- the run ------------------------------------------------------------------------------------------------------------------------------------------------------------------
export async function runComparison({ records, samples, pairsWanted, ask, transform = newPromptFrom }) {
  const byGame = new Map();
  for (const r of records) { const prev = byGame.get(r.game_id); if (!prev || r.id > prev.id) byGame.set(r.game_id, r); }  // the newest first-pass prompt of each finished game
  const games = [...byGame.keys()].sort();
  const left = [], use = [];
  for (const g of games) {
    const rec = byGame.get(g);
    const np = transform(rec.prompt);
    if (np.error) { left.push({ game: g, error: np.error }); continue; }
    const d = armDifference(rec.prompt, np.prompt);
    if (d.onlyOld.length !== 1 || d.onlyOld[0] !== OLD_RULES_LINE || d.onlyNew.length !== 2) return { fatal: `game ${g}: the arms differ in ${d.onlyOld.length} old and ${d.onlyNew.length} new lines, not 1 and 2` };
    use.push({ game: g, old: rec.prompt, new: np.prompt });
  }
  const cells = [];
  for (const u of use) for (const arm of ['old', 'new']) for (let k = 0; k < samples; k++) cells.push({ game: u.game, arm, k, prompt: u[arm] });
  const results = new Array(cells.length);
  let next = 0;
  const worker = async () => { while (next < cells.length) { const i = next++; results[i] = await ask(cells[i].prompt); } };
  await Promise.all(Array.from({ length: Math.min(3, cells.length) }, worker));
  const scored = { old: [], new: [] }, texts = { old: new Map(), new: new Map() }, models = {};
  let calls = 0, answered = 0, errors = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i], r = results[i];
    calls++;
    models[r.model || 'unreported'] = (models[r.model || 'unreported'] || 0) + 1;
    if (!r.text) { errors++; continue; }
    answered++;
    scored[c.arm].push({ ...(await scoreText(r.text, c.prompt)), game: c.game });
    const key = `${c.game}`;
    if (!texts[c.arm].has(key)) texts[c.arm].set(key, []);
    texts[c.arm].get(key).push(r.text);
  }
  const distinct = (arm) => [...texts[arm].values()].reduce((s, a) => s + new Set(a).size, 0);
  const cellsOf = (arm) => [...texts[arm].values()].reduce((s, a) => s + a.length, 0);
  const pairs = [];
  for (const u of use.slice(0, pairsWanted)) {
    const o = texts.old.get(u.game)?.[0], nw = texts.new.get(u.game)?.[0];
    if (o == null || nw == null) continue;
    const header = (/^Game data: (.*?) · /m.exec(u.old) || [])[1] || '';
    pairs.push({ game: u.game, header, old: { text: o, words: o.split(/\s+/).filter(Boolean).length }, new: { text: nw, words: nw.split(/\s+/).filter(Boolean).length } });
  }
  return {
    games: use.map((u) => u.game), samplesPerGame: samples, asked: cells.length, calls, answered, errors, models, left,
    distinctOld: distinct('old'), cellsOld: cellsOf('old'), distinctNew: distinct('new'), cellsNew: cellsOf('new'),
    old: summarise(scored.old), new: summarise(scored.new), pairs,
  };
}

const proxyAsk = (proxyUrl, secret) => async (prompt) => {
  try {
    const r = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret },
      body: JSON.stringify({ model: 'claude-haiku-4-5-20251001', max_tokens: 400, messages: [{ role: 'user', content: prompt }] }),
    });
    const model = r.headers.get('X-FIELD-Model') || null;
    if (!r.ok) return { text: null, model, status: r.status };
    const d = await r.json(); // a body that is not JSON throws into the catch below and is counted as an error, not as an empty text
    const text = (d.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('').trim() || null;
    return { text, model, status: r.status };
  } catch (e) { return { text: null, model: null, error: e.message }; }
};

// ---- the self-test: offline, over real stored prompts and a fake proxy ----------------------------------------------------------------------------------------------------
async function selfTest() {
  const bad = [];
  const ok = (name, cond, detail = '') => { if (!cond) bad.push(`${name}${detail ? ': ' + detail : ''}`); };
  const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
  const fx = JSON.parse(fs.readFileSync(new URL('../test/fixtures/nba-cron-game-recap-prompts-2026-12-21.json', import.meta.url), 'utf8'));
  ok('the fixture holds three real prompts', fx.rows.length === 3);
  for (const r of fx.rows) {
    const np = newPromptFrom(r.prompt);
    ok(`game ${r.game_id}: a new prompt is built`, !!np.prompt, np.error);
    if (!np.prompt) continue;
    const d = armDifference(r.prompt, np.prompt);
    eq(`game ${r.game_id}: the only old line is the Rules line`, d.onlyOld, [OLD_RULES_LINE]);
    ok(`game ${r.game_id}: two new lines`, d.onlyNew.length === 2 && d.onlyNew[0].startsWith('Rules: about 75 words.') && d.onlyNew[1].startsWith('Structure, using only what'), JSON.stringify(d.onlyNew).slice(0, 120));
    ok(`game ${r.game_id}: every other line is byte for byte`, r.prompt.split('\n').filter((l) => l !== OLD_RULES_LINE).join('\n') === np.prompt.split('\n').filter((l) => !l.startsWith('Rules: about 75 words.') && !l.startsWith('Structure, using only what')).join('\n'));
    ok(`game ${r.game_id}: the structure line follows the rules line directly`, np.prompt.includes(`${d.onlyNew[0]}\n${d.onlyNew[1]}\n`));
  }
  // left out, named
  eq('a prompt with no Rules line is left out and named', newPromptFrom(fx.rows[0].prompt.replace(OLD_RULES_LINE, 'Rules: something else.')).error, 'old-rules-line-occurs-0-times');
  eq('a prompt with the Rules line twice is left out', newPromptFrom(`${fx.rows[0].prompt}\n${OLD_RULES_LINE}`).error, 'old-rules-line-occurs-2-times');
  eq('a prompt for another league is left out', newPromptFrom(fx.rows[0].prompt.replace('for this NBA game.', 'for this NHL game.')).error, 'not-an-nba-prompt');
  eq('a prompt that has not started is left out', newPromptFrom(fx.rows[0].prompt.replace('Status: Final.', 'Status: Scheduled.')).error, 'state-pre');
  eq('a prompt with no game data is left out', newPromptFrom('Write something.').error, 'no-game-data-line');
  // scoring
  const sOk = await scoreText('Ja Morant scored 31 tonight as the Trail Blazers beat the Hornets 119-108 in overtime, 17-11 this season.', fx.rows[0].prompt);
  eq('words counted', sOk.words, 18);
  ok('tonight and a period and the season marker read', sOk.markers.tonight && sOk.markers.period && sOk.markers.season, JSON.stringify(sOk.markers));
  eq('one record named (17-11)', sOk.markers.recordsNamed, 1);
  const sFin = await scoreText('Portland held on to win, 119-108, in overtime.', fx.rows[0].prompt);
  eq('a finished game described as won agrees', sFin.finality, 'agrees');
  const sLive = await scoreText('Portland leads 60-50 at halftime and the game is still in progress.', fx.rows[0].prompt);
  eq('a finished game described as live does not agree', sLive.finalityOk, false);
  const sNone = await scoreText('Portland beat Charlotte.', fx.rows[0].prompt);
  ok('a text with no marker has none', !sNone.markers.tonight && !sNone.markers.period && !sNone.markers.season && sNone.markers.recordsNamed === 0, JSON.stringify(sNone.markers));
  const sBanned = await scoreText('The stage is set: Ja Morant punch their ticket tonight.', fx.rows[0].prompt);
  ok('a banned phrase is counted', sBanned.banned >= 1, String(sBanned.banned));
  const sHdr = await scoreText('FIELD GAME BRIEF\nTrail Blazers @ Hornets\n\nPortland won 119-108.', fx.rows[0].prompt);
  ok('an echoed header is counted and removed from the word count', sHdr.echoedHeader === true && sHdr.words === 3, `${sHdr.echoedHeader} ${sHdr.words}`);
  ok('a quarter claim that mismatches is counted', (await scoreText('Portland led 90-80 through three quarters before closing out the Hornets.', fx.rows[0].prompt)).quarterHits === 1);
  // summary arithmetic on a known set
  const mk = (words, composite, finalityOk = true) => ({ words, composite, finalityOk, banned: 0, crossWindow: 0, echoedHeader: false, quarterHits: 0, recordHits: 0, markers: { tonight: true, period: false, season: false, recordsNamed: 2 } });
  const sum = summarise([mk(70, 200), mk(80, 210), mk(60, 190, false), mk(100, 220)]);
  eq('mean words', sum.words.mean, 77.5);
  eq('median words', sum.words.median, 75);
  eq('within 75 +/- 10 is 2 of 4', sum.words.within10of75, { n: 2, of: 4 });
  eq('within 75 +/- 20 is 3 of 4', sum.words.within20of75, { n: 3, of: 4 });
  eq('mean composite', sum.composite.mean, 205);
  eq('standard error of the composite', sum.composite.se, 6.5);
  eq('finality agrees 3 of 4', sum.finalityAgrees, { n: 3, of: 4 });
  eq('both records named 4 of 4', sum.markers.bothRecordsNamed, { n: 4, of: 4 });
  ok('an empty arm summarises to null, not NaN', summarise([]).words.mean === null && summarise([]).composite.mean === null);
  // a whole run through a fake proxy
  let calls = 0;
  const records = fx.rows.map((r) => ({ id: r.id, game_id: r.game_id, prompt: r.prompt }));
  const ask = async (prompt) => {
    calls++;
    const isNew = prompt.includes('Structure, using only what');
    if (calls % 7 === 0) return { text: null, model: 'gemini-3.1-flash-lite', status: 500 };
    return { text: isNew ? 'Ja Morant scored 31 tonight in overtime. Portland, 17-11 this season, beat the Hornets, 9-18, 119-108, after a 13-2 extra period and a second-quarter surge by the Hornets.' : 'Portland beat Charlotte 119-108.', model: 'gemini-3.1-flash-lite' };
  };
  const run = await runComparison({ records, samples: 2, pairsWanted: 2, ask });
  eq('the run asked for games x samples x 2', run.asked, 12);
  eq('calls made equal the cells asked', run.calls, 12);
  ok('an error is counted, not dropped', run.errors === 1 && run.answered === 11, `errors ${run.errors} answered ${run.answered}`);
  eq('the model is counted per call', run.models, { 'gemini-3.1-flash-lite': 12 });
  ok('new texts are longer than old texts in this fake', run.new.words.mean > run.old.words.mean);
  eq('two pairs printed', run.pairs.length, 2);
  eq('distinct texts per cell: the fake answers one text per arm', [run.distinctOld, run.distinctNew], [3, 3]);
  const text = renderReport(run);
  for (const needle of ['games 3', 'first-pass texts asked for 12', 'model calls made 12', 'errors 1', 'distinct texts per cell', 'Descriptive, not a test', 'First-pass texts only', 'PAIRS (2']) ok(`the report prints: ${needle}`, text.includes(needle));
  // a game whose arms would differ in more than the two lines stops the run
  const twice = await runComparison({ records: [{ id: 1, game_id: 'x', prompt: fx.rows[0].prompt + '\n' + OLD_RULES_LINE }], samples: 1, pairsWanted: 1, ask });
  ok('a prompt the transform cannot take is named, not run', twice.left.length === 1 && twice.left[0].error === 'old-rules-line-occurs-2-times' && twice.asked === 0, JSON.stringify(twice.left));
  const twisted = await runComparison({ records: [{ id: 1, game_id: 'x', prompt: fx.rows[0].prompt }], samples: 1, pairsWanted: 1, ask, transform: (p) => ({ prompt: newPromptFrom(p).prompt + '\nan extra line the source does not build' }) });
  ok('arms that differ in more than the two lines stop the run', typeof twisted.fatal === 'string' && /differ in 1 old and 3 new lines/.test(twisted.fatal), JSON.stringify(twisted.fatal));
  // the newest record of a game is the one used
  const asked = [];
  const two = await runComparison({ records: [{ id: 5, game_id: 'g', prompt: fx.rows[1].prompt }, { id: 9, game_id: 'g', prompt: fx.rows[2].prompt }], samples: 1, pairsWanted: 1, ask: async (p) => { asked.push(p); return { text: 'x y z', model: 'm' }; } });
  eq('one game from two records', two.games, ['g']);
  ok('the newest record of the game is the one asked about', asked.includes(fx.rows[2].prompt) && !asked.includes(fx.rows[1].prompt));
  // the request shape is the consumer's (src/index.js, read as latin1: the file is not clean UTF-8), so the first-pass text asked for here is the text production asks for
  const idx = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'latin1');
  ok("the consumer's proxy call is the shape this script sends", idx.includes("headers: {'Content-Type':'application/json','X-FIELD-Relay':env.RELAY_SHARED_SECRET},") && idx.includes("body: JSON.stringify({model:'claude-haiku-4-5-20251001', max_tokens: job.max_tokens||400,"));
  ok("the per-game job (the one that carries `gamePrompt`) asks for 400 tokens, as this script does", /\n\s+prompt:\s+gamePrompt,\n\s+max_tokens: 400,\n/.test(idx));
  const sent = proxyAsk('u', 's').toString();
  ok('the function that sends sends that header and body', sent.includes("'X-FIELD-Relay': secret") && sent.includes("model: 'claude-haiku-4-5-20251001', max_tokens: 400, messages: [{ role: 'user', content: prompt }]"));
  if (bad.length) { console.error('compare-nba-brief-prompts --self-test FAILED:'); for (const b of bad) console.error('  ' + b); return 1; }
  console.log('compare-nba-brief-prompts --self-test: ok (the transform on 3 real stored prompts, the scorers, the summary arithmetic, and a fake-proxy run that counts calls, errors, models and distinct texts)');
  return 0;
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
  if (args['self-test']) process.exit(await selfTest());
  const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
  const PROXY = process.env.PROXY_URL || 'https://field-claude-proxy.jeffunglesbee.workers.dev';
  const SECRET = process.env.RELAY_SHARED_SECRET;
  if (!SECRET) { console.error('RELAY_SHARED_SECRET is not set; this script will not guess.'); process.exit(2); }
  const samples = Math.max(1, Math.min(10, Number(args.samples) || 3));
  const pairsWanted = Math.max(1, Math.min(20, Number(args.pairs) || 5));
  const r = await fetch(`${RELAY}/quality/prompt-records?site=cron-game&sport=NBA&brief_type=game_recap&full=1&limit=50`);
  if (!r.ok) { console.error(`prompt-records answered ${r.status}`); process.exit(2); }
  const body = await r.json();
  if (!Array.isArray(body.results)) { console.error(`prompt-records has no results array (keys: ${Object.keys(body).join(',')}); this script will not guess.`); process.exit(2); }
  let records = body.results;
  if (body.hasMore) { console.error(`prompt-records has more than one page (${body.total} rows); this run reads the first ${records.length} only`); }
  if (typeof args.games === 'string') { const want = new Set(args.games.split(',')); records = records.filter((x) => want.has(x.game_id)); }
  const gamesIn = new Set(records.map((x) => x.game_id));
  console.log(`read ${records.length} stored finished-game prompts for ${gamesIn.size} games (the route holds ${body.total}); samples per game per arm ${samples}; first-pass texts to ask for ${gamesIn.size * samples * 2} (one proxy call each)`);
  const run = await runComparison({ records, samples, pairsWanted, ask: proxyAsk(PROXY, SECRET) });
  if (run.fatal) { console.error(run.fatal); process.exit(2); }
  const report = renderReport(run);
  console.log(report);
  if (typeof args.out === 'string') {
    fs.writeFileSync(args.out, report + '\n');
    fs.writeFileSync(args.out.replace(/\.txt$/, '') + '.json', JSON.stringify({ at: new Date().toISOString(), run }, null, 1) + '\n');
  }
  process.exit(run.answered === 0 ? 3 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(2); });
