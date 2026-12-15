#!/usr/bin/env node
/**
 * archive-coverage-census.mjs — Read-only ARCHIVE_DB coverage census across all sports.
 * Never mutates D1: every query is a SELECT. Writes timestamped JSON + log to outbox/.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { total } from './lib/summary-invariants.mjs';

const RELAY_BASE = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';

export const CENSUS_QUERIES = {
  regular_season_by_sport: `
    SELECT
      COALESCE(sport, 'NULL') AS sport,
      COUNT(*) AS total_rows,
      MIN(date) AS min_date,
      MAX(date) AS max_date,
      COUNT(DISTINCT date) AS distinct_dates,
      SUM(CASE WHEN espn_event_id IS NOT NULL AND espn_event_id != '' THEN 1 ELSE 0 END) AS with_espn_id,
      SUM(CASE WHEN home_score IS NOT NULL AND away_score IS NOT NULL THEN 1 ELSE 0 END) AS with_scores,
      SUM(CASE WHEN drama_peak IS NOT NULL THEN 1 ELSE 0 END) AS with_drama_peak,
      SUM(CASE WHEN drama_arc IS NOT NULL THEN 1 ELSE 0 END) AS with_drama_arc,
      SUM(CASE WHEN opening_odds IS NOT NULL THEN 1 ELSE 0 END) AS with_opening_odds,
      SUM(CASE WHEN closing_odds IS NOT NULL THEN 1 ELSE 0 END) AS with_closing_odds
    FROM regular_season_games
    GROUP BY sport
    ORDER BY total_rows DESC
  `.trim(),
  postseason_by_sport: `
    SELECT
      COALESCE(sport, 'NULL') AS sport,
      COUNT(*) AS total_rows,
      MIN(date) AS min_date,
      MAX(date) AS max_date,
      COUNT(DISTINCT date) AS distinct_dates,
      SUM(CASE WHEN espn_event_id IS NOT NULL AND espn_event_id != '' THEN 1 ELSE 0 END) AS with_espn_id,
      SUM(CASE WHEN home_score IS NOT NULL AND away_score IS NOT NULL THEN 1 ELSE 0 END) AS with_scores
    FROM postseason_games
    GROUP BY sport
    ORDER BY total_rows DESC
  `.trim(),
  cbb_summary: `
    SELECT
      COUNT(*) AS total_rows,
      MIN(date) AS min_date,
      MAX(date) AS max_date,
      COUNT(DISTINCT date) AS distinct_dates,
      SUM(CASE WHEN espn_event_id IS NOT NULL AND espn_event_id != '' THEN 1 ELSE 0 END) AS with_espn_id
    FROM cbb_games
  `.trim(),
  briefs_by_sport_type: `
    SELECT
      COALESCE(sport, 'NULL') AS sport,
      COALESCE(brief_type, 'NULL') AS brief_type,
      COUNT(*) AS total_rows,
      MIN(date) AS min_date,
      MAX(date) AS max_date,
      SUM(CASE WHEN game_id IS NOT NULL AND game_id != '' THEN 1 ELSE 0 END) AS with_game_id
    FROM briefs
    GROUP BY sport, brief_type
    ORDER BY total_rows DESC
  `.trim(),
};

export function normalizeRows(payload) {
  if (Array.isArray(payload)) return payload[0]?.results || payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.result)) return payload.result[0]?.results || payload.result;
  return [];
}

async function d1Select(sql) {
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) throw new Error('RELAY_SHARED_SECRET is required for /d1/execute');
  const res = await fetch(`${RELAY_BASE}/d1/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-FIELD-Relay': secret,
    },
    body: JSON.stringify({ sql, params: [] }),
  });
  const body = await res.json();
  if (!res.ok || body.success === false) {
    throw new Error(`D1 SELECT failed: HTTP ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  }
  return normalizeRows(body);
}

// A row with no numeric total_rows is a finding about the response, never a zero
// (scripts/lib/summary-invariants.mjs total(); scripts/check-aggregate-launders-unknowns.mjs).
function sumTotalRows(rows, label) {
  const t = total(rows, 'total_rows');
  if (t.skipped !== 0) throw new Error(`${label}: ${t.skipped} of ${rows.length} row(s) have no numeric total_rows`);
  return t.sum;
}

export function buildCensusSummary({ regular_season_by_sport, postseason_by_sport, cbb_summary, briefs_by_sport_type, ts }) {
  const regTotal = sumTotalRows(regular_season_by_sport, 'regular_season_by_sport');
  const postTotal = sumTotalRows(postseason_by_sport, 'postseason_by_sport');
  const briefsTotal = sumTotalRows(briefs_by_sport_type, 'briefs_by_sport_type');
  return {
    schema: 'field.archive_census.v1',
    measuredAt: ts,
    totals: {
      regular_season_games: regTotal,
      postseason_games: postTotal,
      cbb_games: Number(cbb_summary?.[0]?.total_rows || 0),
      briefs: briefsTotal,
    },
    regular_season_by_sport,
    postseason_by_sport,
    cbb_summary: cbb_summary?.[0] || null,
    briefs_by_sport_type,
  };
}

function runSelfTest() {
  const forbidden = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE)\b/i;
  for (const [name, sql] of Object.entries(CENSUS_QUERIES)) {
    assert.equal(forbidden.test(sql), false, `Query ${name} must be read-only SELECT`);
    assert.equal(/^SELECT\b/i.test(sql), true, `Query ${name} must start with SELECT`);
  }
  assert.deepEqual(normalizeRows([{ results: [{ sport: 'NBA', total_rows: 10 }] }]), [{ sport: 'NBA', total_rows: 10 }]);
  assert.deepEqual(normalizeRows({ results: [{ sport: 'NHL', total_rows: 5 }] }), [{ sport: 'NHL', total_rows: 5 }]);

  const summary = buildCensusSummary({
    regular_season_by_sport: [{ sport: 'NBA', total_rows: 100 }, { sport: 'NFL', total_rows: 50 }],
    postseason_by_sport: [{ sport: 'NBA', total_rows: 12 }],
    cbb_summary: [{ total_rows: 400 }],
    briefs_by_sport_type: [{ sport: 'NBA', brief_type: 'game_live', total_rows: 80 }],
    ts: '2026-12-14T18:25:00Z',
  });
  assert.equal(summary.schema, 'field.archive_census.v1');
  assert.equal(summary.totals.regular_season_games, 150);
  assert.equal(summary.totals.postseason_games, 12);
  assert.equal(summary.totals.cbb_games, 400);
  assert.equal(summary.totals.briefs, 80);

  // A row with no numeric total_rows is a finding about the response, never a zero.
  const noRows = { postseason_by_sport: [], cbb_summary: [], briefs_by_sport_type: [], ts: '2026-12-14T18:25:00Z' };
  assert.throws(
    () => buildCensusSummary({ ...noRows, regular_season_by_sport: [{ sport: 'NBA' }] }),
    /regular_season_by_sport: 1 of 1 row\(s\) have no numeric total_rows/,
  );
  assert.throws(
    () => buildCensusSummary({ ...noRows, regular_season_by_sport: [], briefs_by_sport_type: [{ sport: 'NBA', total_rows: null }] }),
    /briefs_by_sport_type: 1 of 1 row\(s\) have no numeric total_rows/,
  );
  // ... and a table with no rows at all is a real zero.
  assert.equal(buildCensusSummary({ ...noRows, regular_season_by_sport: [] }).totals.regular_season_games, 0);
  console.log('archive-coverage-census self-test PASS (read-only SQL + summary assertions)');
}

async function runCensus() {
  const ts = new Date().toISOString();
  const stamp = ts.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const [regular_season_by_sport, postseason_by_sport, cbb_summary, briefs_by_sport_type] = await Promise.all([
    d1Select(CENSUS_QUERIES.regular_season_by_sport),
    d1Select(CENSUS_QUERIES.postseason_by_sport),
    d1Select(CENSUS_QUERIES.cbb_summary),
    d1Select(CENSUS_QUERIES.briefs_by_sport_type),
  ]);

  const summary = buildCensusSummary({
    regular_season_by_sport,
    postseason_by_sport,
    cbb_summary,
    briefs_by_sport_type,
    ts,
  });

  const outDir = path.resolve(process.cwd(), 'outbox');
  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, `archive-coverage-census-${stamp}.json`);
  const logPath = path.join(outDir, `archive-coverage-census-${stamp}.log`);
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2) + '\n');

  const lines = [
    `=== ARCHIVE COVERAGE CENSUS (${ts}) ===`,
    `Totals: regular=${summary.totals.regular_season_games}, postseason=${summary.totals.postseason_games}, cbb=${summary.totals.cbb_games}, briefs=${summary.totals.briefs}`,
    '',
    '--- regular_season_games by sport ---',
    ...regular_season_by_sport.map(r => `${r.sport}: ${r.total_rows} rows (${r.min_date}..${r.max_date}, ${r.distinct_dates}d) | espn=${r.with_espn_id} scores=${r.with_scores} drama_peak=${r.with_drama_peak} drama_arc=${r.with_drama_arc} open_odds=${r.with_opening_odds} close_odds=${r.with_closing_odds}`),
    '',
    '--- postseason_games by sport ---',
    ...postseason_by_sport.map(r => `${r.sport}: ${r.total_rows} rows (${r.min_date}..${r.max_date}, ${r.distinct_dates}d) | espn=${r.with_espn_id} scores=${r.with_scores}`),
  ];
  fs.writeFileSync(logPath, lines.join('\n') + '\n');
  console.log(lines.join('\n'));
  console.log(`Wrote ${jsonPath} and ${logPath}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--self-test')) {
    runSelfTest();
  } else {
    await runCensus();
  }
}
