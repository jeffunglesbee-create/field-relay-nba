#!/usr/bin/env node
// docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md TASK 1. Runs on a GitHub runner
// (.github/workflows/probe-soccer-keyevents-coverage.yml): the sandbox cannot reach the relay.
//
// Question: for the 628 finals of Serie A, EFL Championship, FA Cup, EFL Cup and EFL Trophy that the backfill
// stored as NotScored (drama_peak 0, drama_arc null) because classifySport returns 'other' for those names, does
// ESPN's summary carry goal key events that reconstruct the final score the archive holds? And is the
// reconstruction sound on the games the backfill already scored?
//
// What it does NOT do: write anything. Every D1 call is a SELECT; the only network writes are none.
//
// ARMS (each prints `checked N of M`, Rule 91; N < M only when PROBE_LIMIT is set):
//   A  the 628 NotScored finals, read under the slug the backfill's own soccerLeagueSlug returns for them today
//      (fifa.world, the default for every name it has no case for)
//   B1 scored games whose stored arc is the empty-series arc but whose stored final is NOT 0-0 (the contradiction)
//   B2 scored games whose stored arc is the empty-series arc and whose stored final IS 0-0 (the control)
//   B3 a systematic sample of the other scored soccer games (rowid % 30 = 0)
//   C  the slug question: the first SLUG_N rows of each competition in A, read again under the competition's own
//      slug (ita.1, eng.2, eng.fa, eng.league_cup, eng.trophy: the relay's own mapping, src/index.js). A refusal
//      here is the measurement, not a failed probe: the smoke run of 2026-12-11 showed the relay's
//      espnSummaryAllowed refusing eng.league_cup (its league segment has no underscore in the pattern).
// B arms are read under what soccerLeagueSlug returns today (the real function, sliced out of the backfill).
//
// docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md TASK 1b (added the same day). Each row of arms B1, B2
// and B3 also carries the stored drama_peak and drama_arc, and whether that stored arc equals the arc each of two readers
// reconstructs from the same summary: the reader as it is now (this checkout) and the reader as it was before the goal-
// tally fix (PRE_FIX_BACKFILL, the text of scripts/drama-backfill.mjs at 2c60efb16). The ranks come from the relay's
// /fifa-rankings through the backfill's own getFifaRanking, because a rank changes the arc (an upset bonus when both
// ranks exist). A third view, arm S, is the rows of B3 that run 48715527315 found short, named by id from that run's
// committed artifact (EARLIER_ARTIFACT); it prints `checked K of N`. The question it answers: was the stored arc computed
// from the short tally (equal to the pre-fix reader only), from the whole (equal to the current reader), from both
// (the two readers agree on that game), or from neither (a different read, or a different version of the scorer)?
//
// PROBE_ARMS=B1,B2,B3 reads only those arms (an arm not asked for prints "not run"); unset reads all five.
//
// "No fallbacks, only fixes": a read that fails is recorded as a failure with its status and the relay's own
// X-RELAY-Error header. It is not retried, and it is not counted as a disagreement. A run in which more than 5% of
// an arm's reads failed exits 2 and prints INCOMPLETE.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { measure, summarize, loadBackfill, parseStoredArc, compareStoredArc, loadRankReader } from './soccer-keyevents-coverage-lib.mjs';

const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const SECRET = process.env.RELAY_SHARED_SECRET;
const LIMIT = process.env.PROBE_LIMIT ? Number(process.env.PROBE_LIMIT) : 0;
const SLUG_N = process.env.SLUG_N ? Number(process.env.SLUG_N) : 12;
const WANT = process.env.PROBE_ARMS ? new Set(process.env.PROBE_ARMS.split(',').map((s) => s.trim()).filter(Boolean)) : null;
const wanted = (arm) => !WANT || WANT.has(arm);
const PRE_FIX_BACKFILL = process.env.PRE_FIX_BACKFILL;
const EARLIER_ARTIFACT = process.env.EARLIER_ARTIFACT;
const CONCURRENCY = 4;
const STAMP = (process.env.PROBE_STAMP || new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''));

const FIVE = [
  ['Serie A', 'ita.1'],
  ['EFL Championship', 'eng.2'],
  ['FA Cup', 'eng.fa'],
  ['EFL Cup', 'eng.league_cup'],
  ['EFL Trophy', 'eng.trophy'],
];
const SCORED_SOCCER = [
  'MLS', 'EPL', 'La Liga', 'Bundesliga', 'Ligue 1', 'FIFA World Cup', 'UEFA Champions League', 'UEFA Europa League',
  'UEFA Europa Conference League', 'EFL League One', 'EFL League Two', 'UEFA Europa League Qualifying',
  'UEFA Europa Conference League Qualifying', 'UEFA Champions League Qualifying',
];

async function d1(sql, params) {
  if (!SECRET) throw new Error('RELAY_SHARED_SECRET is not set');
  const res = await fetch(`${RELAY}/d1/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': SECRET },
    body: JSON.stringify({ sql, params }),
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${res.status}, body is not JSON: ${text.slice(0, 200)}`); }
  if (!res.ok || body.success === false) throw new Error(`d1 HTTP ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  if (!Array.isArray(body.results)) throw new Error(`d1: no results array: ${JSON.stringify(body).slice(0, 300)}`);
  return body.results;
}

const COLS = 'id, sport, date, home, away, home_score, away_score, espn_event_id, drama_peak, drama_arc';
const marks = (n) => Array(n).fill('?').join(',');

async function read(slug, eventId) {
  const url = `${RELAY}/espn-summary/sports/soccer/${slug}/summary?event=${eventId}`;
  let res;
  try {
    res = await fetch(url);
  } catch (e) {
    return { ok: false, error: `network: ${e.message}` };
  }
  const cfRayHeader = res.headers.get('cf-ray');
  const meta = { status: res.status, relayError: res.headers.get('x-relay-error'), cfRay: cfRayHeader ? cfRayHeader.split('-').pop() : null };
  if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, ...meta };
  try {
    return { ok: true, body: await res.json(), ...meta };
  } catch (e) {
    return { ok: false, error: `body is not JSON: ${e.message}`, ...meta };
  }
}

async function pool(items, worker) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await worker(items[i]);
      await new Promise((r) => setTimeout(r, 150));
    }
  }));
  return out;
}

async function main() {
  const backfillSrc = readFileSync(new URL('./drama-backfill.mjs', import.meta.url), 'utf8');
  const real = loadBackfill(backfillSrc, { keyEvents: [] });
  const FINGERPRINT = JSON.stringify(
    (await measure(backfillSrc, { header: { competitions: [{ competitors: [] }] }, keyEvents: [] }, { home: 0, away: 0 })).arc,
  );
  console.log(`=== keyEvents coverage probe ${STAMP} ===`);
  console.log(`relay ${RELAY}${LIMIT ? `  PROBE_LIMIT=${LIMIT} (a smoke run, not the measurement)` : ''}`);
  console.log(`empty-series arc, produced by the backfill's own reader on a summary with no key events: ${FINGERPRINT}`);
  console.log(`classifySport / soccerLeagueSlug today, from the backfill's own source:`);
  for (const [name] of FIVE) console.log(`  ${name}: ${real.classifySport(name)} / ${real.soccerLeagueSlug(name)}`);

  const queries = {
    A: [`SELECT ${COLS} FROM regular_season_games WHERE sport IN (${marks(FIVE.length)}) AND drama_peak = 0
         AND (drama_arc IS NULL OR drama_arc = 'null') AND home_score IS NOT NULL AND away_score IS NOT NULL
         AND espn_event_id IS NOT NULL ORDER BY date, id`, FIVE.map(([n]) => n)],
    B1: [`SELECT ${COLS} FROM regular_season_games WHERE drama_arc = ? AND (home_score != 0 OR away_score != 0)
         AND espn_event_id IS NOT NULL ORDER BY date, id`, [FINGERPRINT]],
    B2: [`SELECT ${COLS} FROM regular_season_games WHERE drama_arc = ? AND home_score = 0 AND away_score = 0
         AND espn_event_id IS NOT NULL ORDER BY date, id`, [FINGERPRINT]],
    B3: [`SELECT ${COLS} FROM regular_season_games WHERE drama_peak > 0 AND drama_arc != ? AND sport IN (${marks(SCORED_SOCCER.length)})
         AND espn_event_id IS NOT NULL AND home_score IS NOT NULL AND (rowid % 30) = 0 ORDER BY date, id`, [FINGERPRINT, ...SCORED_SOCCER]],
  };
  const arms = {};
  for (const [arm, [sql, params]] of Object.entries(queries)) if (wanted(arm)) arms[arm] = await d1(sql, params);

  // TASK 1b: what the backfill's own getFifaRanking answers, asked once for a national side before any comparison is trusted.
  const rankReader = loadRankReader(backfillSrc, RELAY, fetch);
  const arcArms = ['B1', 'B2', 'B3'].filter((a) => arms[a]);
  const preFixSrc = PRE_FIX_BACKFILL ? readFileSync(PRE_FIX_BACKFILL, 'utf8') : null;
  let rankCanary = null;
  if (arcArms.length) {
    const res = await fetch(`${RELAY}/fifa-rankings/Argentina`).catch((e) => ({ ok: false, status: 0, networkError: e.message, headers: new Headers() }));
    let rank = null;
    let bodyError = null;
    if (res.ok) {
      try { rank = (await res.json()).rank; } catch (e) { bodyError = e.message; }
    }
    rankCanary = { team: 'Argentina', status: res.status, relayError: res.headers.get('x-relay-error'), networkError: res.networkError ?? null, bodyError, rank: rank ?? null };
    console.log(`\nrank canary (the rank lookup behind every stored-arc comparison): ${JSON.stringify(rankCanary)}`);
    console.log(`pre-fix reader for the stored-arc comparison: ${preFixSrc ? `${PRE_FIX_BACKFILL} (${preFixSrc.length} bytes)` : 'NOT PROVIDED, so equalsPreFix is null in every row'}`);
  }
  const earlierShortIds = (() => {
    if (!EARLIER_ARTIFACT) return null;
    const earlier = JSON.parse(readFileSync(EARLIER_ARTIFACT, 'utf8'));
    return new Set(earlier.rows.filter((r) => r.arm === 'B3' && r.agreement === 'short').map((r) => r.id));
  })();

  // The relay's /fifa-rankings costs one upstream request per call while its table is not in KV (Parse.bot, 100 a day;
  // measured 2026-12-11: HTTP 502 "upstream 429, Daily request cap reached"). So no lookup is made unless the canary
  // answered: asking a refused upstream once per team would spend the quota that is already gone. Without ranks every
  // comparison below assumes no rank bonus, says so, and the run is INCOMPLETE.
  const ranksAvailable = () => Boolean(rankCanary && rankCanary.status === 200 && Number.isFinite(rankCanary.rank));

  async function arcComparison(row, body) {
    let stored;
    try { stored = parseStoredArc(row.drama_arc); } catch (e) { return { storedError: e.message }; }
    const ranks = ranksAvailable()
      ? { home: await rankReader.getFifaRanking(row.home), away: await rankReader.getFifaRanking(row.away) }
      : { home: null, away: null };
    const now = await compareStoredArc(backfillSrc, body, stored, ranks);
    const pre = preFixSrc ? await compareStoredArc(preFixSrc, body, stored, ranks) : null;
    return {
      storedPeak: row.drama_peak, storedArcLength: stored ? stored.length : null, ranks, ranksLookedUp: ranksAvailable(), rankable: ranks.home != null && ranks.away != null,
      equalsCurrent: now.equal, currentPeak: now.peak, currentFirstDiff: now.firstDiff,
      equalsPreFix: pre ? pre.equal : null, preFixPeak: pre ? pre.peak : null, preFixFirstDiff: pre ? pre.firstDiff : null,
      ...(now.equal && (!pre || pre.equal) ? {} : { storedArc: stored, currentArc: now.arc, preFixArc: pre ? pre.arc : null }),
    };
  }

  const jobs = [];
  const slugOf = Object.fromEntries(FIVE);
  const totals = {};
  for (const [arm, rows] of Object.entries(arms)) {
    totals[arm] = rows.length;
    const take = LIMIT ? rows.slice(0, LIMIT) : rows;
    for (const r of take) jobs.push({ arm, row: r, slug: real.soccerLeagueSlug(r.sport) });
  }
  // C: the first SLUG_N rows of each competition, again under fifa.world
  const perComp = {};
  for (const r of (arms.A && wanted('C') ? arms.A : [])) {
    perComp[r.sport] = (perComp[r.sport] || 0) + 1;
    if (perComp[r.sport] <= (LIMIT ? Math.min(SLUG_N, LIMIT) : SLUG_N)) jobs.push({ arm: 'C', row: r, slug: slugOf[r.sport], pairedWith: real.soccerLeagueSlug(r.sport) });
  }
  if (arms.A && wanted('C')) totals.C = Math.min(arms.A.length, FIVE.length * SLUG_N);

  console.log(`\nrows per arm (read from D1 now): ${Object.entries(arms).map(([k, v]) => `${k} ${v.length}`).join(', ')}; ${jobs.length} summaries to read`);

  const results = await pool(jobs, async (j) => {
    const base = { arm: j.arm, sport: j.row.sport, id: j.row.id, date: j.row.date, event: j.row.espn_event_id, slug: j.slug };
    const got = await read(j.slug, j.row.espn_event_id);
    if (!got.ok) return { ...base, ok: false, error: got.error, status: got.status ?? null, relayError: got.relayError ?? null, cfRay: got.cfRay ?? null };
    try {
      const m = await measure(backfillSrc, got.body, { home: j.row.home_score, away: j.row.away_score });
      const arcCmp = arcArms.includes(j.arm) ? await arcComparison(j.row, got.body) : null;
      return { ...base, ok: true, home: j.row.home, away: j.row.away, bytes: JSON.stringify(got.body).length, ...m, arcCmp };
    } catch (e) {
      return { ...base, ok: false, error: `measure threw: ${e.message}`, status: got.status };
    }
  });

  const summary = summarize(results);
  console.log('\n=== RESULT ===');
  let incomplete = false;
  for (const arm of ['A', 'B1', 'B2', 'B3', 'C']) {
    const s = summary[arm];
    if (!s) { console.log(`arm ${arm}: ${wanted(arm) ? 'no rows' : 'not run (PROBE_ARMS)'}`); continue; }
    const lim = LIMIT && arm !== 'C' ? ` (PROBE_LIMIT ${LIMIT})` : '';
    console.log(`\narm ${arm}: checked ${s.rows} of ${totals[arm]} rows${lim}; read ${s.read}, read failed ${s.readFailed}`);
    console.log(`  agreement: ${JSON.stringify(s.byAgreement)}`);
    for (const [sport, sp] of Object.entries(s.bySport)) {
      console.log(`  ${sport}: rows ${sp.rows}, read ${sp.read}, failed ${sp.readFailed}, ${JSON.stringify(sp.byAgreement)}`);
    }
    if (Object.keys(s.unmatchedKinds).length) console.log(`  key-event kinds the reader does not count, in rows that did not agree: ${JSON.stringify(s.unmatchedKinds)}`);
    // Arm C asks what a refusal under fifa.world looks like, so its failures are the measurement (reported in the slug
    // comparison); only the arms that ask about the games themselves can leave the measurement incomplete.
    if (arm !== 'C' && s.readFailed / s.rows > 0.05) { incomplete = true; console.log(`  INCOMPLETE: ${s.readFailed} of ${s.rows} reads failed (more than 5%)`); }
  }

  // C: do the two slugs answer the same event the same way? A = the backfill's default slug, C = the competition's own.
  const cs = results.filter((r) => r.arm === 'C');
  const aBy = new Map(results.filter((r) => r.arm === 'A').map((r) => [r.id, r]));
  const cmp = { pairs: 0, bothRead: 0, sameKeyEvents: 0, sameReconstruction: 0, defaultSlugOnly: 0, ownSlugOnly: 0, neither: 0 };
  const ownSlugFailures = {};
  for (const c of cs) {
    const a = aBy.get(c.id);
    if (!a) continue;
    cmp.pairs++;
    if (a.ok && c.ok) {
      cmp.bothRead++;
      if (a.keyEvents === c.keyEvents) cmp.sameKeyEvents++;
      if (a.reconstructed.home === c.reconstructed.home && a.reconstructed.away === c.reconstructed.away) cmp.sameReconstruction++;
    } else if (a.ok) cmp.defaultSlugOnly++;
    else if (c.ok) cmp.ownSlugOnly++;
    else cmp.neither++;
    if (!c.ok) {
      const key = `${c.sport} (${c.slug}): ${c.error}${c.relayError ? ` ${c.relayError}` : ''}`;
      ownSlugFailures[key] = (ownSlugFailures[key] || 0) + 1;
    }
  }
  console.log(`\nslug comparison, default slug (arm A) vs the competition's own slug (arm C), same event: ${JSON.stringify(cmp)}`);
  console.log(`own-slug refusals, by competition: ${JSON.stringify(ownSlugFailures)}`);


  // TASK 1b: the stored arc against each reader.
  const classOf = (a) => {
    if (a.storedError) return 'stored-arc-unreadable';
    if (a.equalsPreFix === null) return a.equalsCurrent ? 'current (pre-fix reader not provided)' : 'not current (pre-fix reader not provided)';
    if (a.equalsCurrent && a.equalsPreFix) return 'both readers';
    if (a.equalsCurrent) return 'current reader only';
    if (a.equalsPreFix) return 'pre-fix reader only';
    return 'neither reader';
  };
  const withArc = results.filter((r) => r.ok && r.arcCmp);
  const arcCount = (rows) => {
    const by = {};
    for (const r of rows) by[classOf(r.arcCmp)] = (by[classOf(r.arcCmp)] || 0) + 1;
    return by;
  };
  const arcSummary = {};
  console.log('\n=== STORED ARC against each reader (TASK 1b) ===');
  console.log('  "current reader only" = the stored arc is what the fixed reader reconstructs (the tally was whole when it was stored)');
  console.log('  "pre-fix reader only" = the stored arc is what the reader before the goal-tally fix reconstructs (the tally was short)');
  console.log('  "both readers" = the two readers reconstruct the same arc for that game; "neither reader" = a different read or a different scorer');
  for (const arm of arcArms) {
    const rows = withArc.filter((r) => r.arm === arm);
    const by = arcCount(rows);
    const rankable = rows.filter((r) => r.arcCmp.rankable).length;
    arcSummary[arm] = { checked: rows.length, of: totals[arm], byClass: by, rowsWithBothRanks: rankable };
    console.log(`\narm ${arm}: stored arc compared for ${rows.length} of ${totals[arm]} rows${LIMIT ? ` (PROBE_LIMIT ${LIMIT})` : ''}; ${ranksAvailable() ? `rows with a rank for both sides ${rankable}` : 'RANK LOOKUP UNAVAILABLE: no lookup was made, every class below assumes no rank bonus'}`);
    console.log(`  ${JSON.stringify(by)}`);
  }
  let armS = null;
  if (earlierShortIds) {
    const rows = withArc.filter((r) => r.arm === 'B3' && earlierShortIds.has(r.id));
    armS = { checked: rows.length, of: earlierShortIds.size, source: EARLIER_ARTIFACT, byClass: arcCount(rows) };
    console.log(`\narm S (the B3 rows that ${EARLIER_ARTIFACT} found short): checked ${rows.length} of ${earlierShortIds.size} rows`);
    console.log(`  ${JSON.stringify(armS.byClass)}`);
    for (const r of rows) {
      const a = r.arcCmp;
      console.log(`  [S] ${r.sport} ${r.date} ${r.home} v ${r.away} event ${r.event}: stored peak ${a.storedPeak} (${a.storedArcLength} states), current peak ${a.currentPeak}, pre-fix peak ${a.preFixPeak}; ${classOf(a)}`);
    }
    if (rows.length !== earlierShortIds.size) {
      incomplete = true;
      console.log(`  INCOMPLETE: ${earlierShortIds.size - rows.length} of the ${earlierShortIds.size} rows named by the earlier artifact were not compared (not in B3 now, or the read failed)`);
    }
  } else {
    console.log('\narm S: not run (EARLIER_ARTIFACT not set)');
  }
  const notBoth = withArc.filter((r) => !['both readers'].includes(classOf(r.arcCmp)) && r.arm !== 'B1');
  console.log(`\n${notBoth.length} rows of B2 and B3 whose stored arc is not what both readers reconstruct, first 40:`);
  for (const r of notBoth.slice(0, 40)) {
    const a = r.arcCmp;
    console.log(`  [${r.arm}] ${r.sport} ${r.date} ${r.home} v ${r.away} event ${r.event}: stored ${r.stored.home}-${r.stored.away}, ${classOf(a)}, stored peak ${a.storedPeak}, current ${a.currentPeak}, pre-fix ${a.preFixPeak}, first difference at state ${a.currentFirstDiff} (current) / ${a.preFixFirstDiff} (pre-fix), ranks ${a.ranks.home}/${a.ranks.away}`);
  }
  const unreadable = withArc.filter((r) => r.arcCmp.storedError);
  if (unreadable.length) {
    incomplete = true;
    console.log(`\nINCOMPLETE: ${unreadable.length} stored arcs could not be read as an arc, first 5:`);
    for (const r of unreadable.slice(0, 5)) console.log(`  [${r.arm}] event ${r.event}: ${r.arcCmp.storedError}`);
  }
  if (arcArms.length && !ranksAvailable()) {
    incomplete = true;
    console.log(`\nINCOMPLETE: the rank lookup did not answer for a national side (${JSON.stringify(rankCanary)}); an arc that carries a rank bonus cannot be compared`);
  }

  const bad = results.filter((r) => r.ok && r.agreement !== 'agree' && r.arm !== 'C');
  console.log(`\n${bad.length} rows that did not agree (arms A, B1, B2, B3), first 40:`);
  for (const r of bad.slice(0, 40)) {
    console.log(`  [${r.arm}] ${r.sport} ${r.date} ${r.home} v ${r.away} event ${r.event}: stored ${r.stored.home}-${r.stored.away}, reconstructed ${r.reconstructed.home}-${r.reconstructed.away}, ${r.agreement}, keyEvents ${r.keyEvents}, scoringPlay ${r.scoringPlay}, kinds ${r.kinds.map((k) => `${k.key}x${k.n}${k.countedByReader ? '' : '(not counted)'}`).join(' ')}`);
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length} reads failed, first 20:`);
  for (const r of failed.slice(0, 20)) console.log(`  [${r.arm}] ${r.sport} event ${r.event} slug ${r.slug}: ${r.error}${r.relayError ? ` X-RELAY-Error ${r.relayError}` : ''}${r.cfRay ? ` colo ${r.cfRay}` : ''}`);

  mkdirSync('outbox', { recursive: true });
  const file = `outbox/soccer-keyevents-coverage-${STAMP}${LIMIT ? '-smoke' : ''}.json`;
  writeFileSync(file, JSON.stringify({
    stamp: STAMP, relay: RELAY, limit: LIMIT || null, fingerprintArc: FINGERPRINT,
    totalsInD1: totals, summary, slugComparison: cmp, ownSlugFailures,
    storedArc: { preFixProvided: Boolean(preFixSrc), earlierArtifact: EARLIER_ARTIFACT || null, rankCanary, byArm: arcSummary, armS },
    rows: results.map((r) => (r.ok ? {
      arm: r.arm, sport: r.sport, id: r.id, date: r.date, event: r.event, slug: r.slug, agreement: r.agreement,
      stored: r.stored, reconstructed: r.reconstructed, keyEvents: r.keyEvents, scoringPlay: r.scoringPlay,
      scoringPlayMatchesStoredTotal: r.scoringPlayMatchesStoredTotal, peakWithoutRankBonus: r.peakWithoutRankBonus, kinds: r.kinds,
      ...(r.arcCmp ? { arcCmp: r.arcCmp } : {}),
    } : r)),
  }, null, 1));
  console.log(`\nwrote ${file}`);
  if (incomplete) {
    console.log('INCOMPLETE: the measurement above is not a measurement of every arm.');
    process.exit(2);
  }
}

main().catch((e) => { console.error(`FATAL: ${e.stack || e.message}`); process.exit(1); });
