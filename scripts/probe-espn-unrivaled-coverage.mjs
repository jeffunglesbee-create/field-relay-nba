// Read-only ESPN coverage reconnaissance for Unrivaled.
// Run from GitHub Actions: ESPN may treat GitHub-hosted egress differently
// from the Cloudflare Worker and local development environments.
import { mkdir, writeFile } from 'node:fs/promises';

const HOSTS = [
  'https://site.api.espn.com/apis/site/v2',
  'https://site.web.api.espn.com/apis/site/v2',
];
const LEAGUES = [
  { key: 'unrivaled', sport: 'basketball', league: 'unrivaled', target: true },
  { key: 'wnba-control', sport: 'basketball', league: 'wnba', target: false },
];
const DATES = [...new Set([
  new Date().toISOString().slice(0, 10).replaceAll('-', ''),
  '20260110',
  '20260210',
  '20260310',
])];

async function probe(url) {
  const started = Date.now();
  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'FIELD-ESPN-Unrivaled-Probe/1.0' },
      signal: AbortSignal.timeout(12000),
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    const events = Array.isArray(json?.events) ? json.events : [];
    const teams = Array.isArray(json?.sports?.[0]?.leagues?.[0]?.teams)
      ? json.sports[0].leagues[0].teams
      : Array.isArray(json?.teams) ? json.teams : [];
    return {
      url, status: response.status, ok: response.ok, ms: Date.now() - started,
      contentType: response.headers.get('content-type'),
      json: !!json, eventCount: events.length, teamCount: teams.length,
      eventSamples: events.slice(0, 8).map(e => ({
        id: e.id, name: e.name, shortName: e.shortName,
        date: e.date, status: e.status?.type?.name,
      })),
      topLevelKeys: json ? Object.keys(json).slice(0, 30) : [],
      errorBody: response.ok ? undefined : text.slice(0, 240),
    };
  } catch (error) {
    return { url, ok: false, ms: Date.now() - started, error: error.name + ': ' + error.message };
  }
}

const results = [];
for (const host of HOSTS) {
  for (const league of LEAGUES) {
    const root = `${host}/sports/${league.sport}/${league.league}`;
    const teamResult = await probe(`${root}/teams?limit=100`);
    results.push({ host, league: league.key, endpoint: 'teams', ...teamResult });
    for (const date of DATES) {
      const scoreboard = await probe(`${root}/scoreboard?dates=${date}&limit=100`);
      results.push({ host, league: league.key, endpoint: 'scoreboard', date, ...scoreboard });
    }
  }
}

const unrivaled = results.filter(r => r.league === 'unrivaled');
const liveEvidence = unrivaled.filter(r => r.endpoint === 'scoreboard' && r.ok && r.eventCount > 0);
const reachable = unrivaled.filter(r => r.ok && r.json);
const verdict = liveEvidence.length
  ? 'EVENT_COVERAGE_FOUND'
  : reachable.length
    ? 'ENDPOINT_REACHABLE_NO_EVENTS_OBSERVED'
    : 'NO_USABLE_ESPN_ENDPOINT_FOUND';

const report = {
  probe: 'espn-unrivaled-coverage',
  probedAt: new Date().toISOString(),
  verdict,
  datesTested: DATES,
  hostsTested: HOSTS,
  note: 'HTTP 200 with zero events is endpoint reachability, not proof of league coverage. Compare the WNBA control and inspect event samples before adding a relay adapter.',
  results,
};
await mkdir('outbox', { recursive: true });
await writeFile('outbox/espn-unrivaled-coverage-probe.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ verdict, datesTested: DATES, unrivaled: unrivaled.map(r => ({
  host: r.host, endpoint: r.endpoint, date: r.date, status: r.status,
  eventCount: r.eventCount, teamCount: r.teamCount, error: r.error,
})), wnbaControl: results.filter(r => r.league === 'wnba-control').map(r => ({
  host: r.host, endpoint: r.endpoint, date: r.date, status: r.status,
  eventCount: r.eventCount, teamCount: r.teamCount, error: r.error,
})) }, null, 2));
