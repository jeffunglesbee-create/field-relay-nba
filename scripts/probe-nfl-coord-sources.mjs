// Read-only follow-up probe: inspect NGS 2026 Week 15 charts & statboard fields,
// and check whether in-progress Sunday Week 15 games (ATL @ WAS) appear yet.
import fs from 'node:fs';
import path from 'node:path';

const TIMEOUT_MS = 12000;
const ts = new Date().toISOString().replace(/[:.]/g, '-');
const outFile = path.join('outbox', `nfl-ngs-followup-probe-${ts}.json`);
const ngsHeaders = {
  'User-Agent': 'Mozilla/5.0 (compatible; field-probe/1.0)',
  'Accept': 'application/json',
  'Referer': 'https://nextgenstats.nfl.com/',
  'Origin': 'https://nextgenstats.nfl.com',
};

async function fetchJson(url, headers = ngsHeaders) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: ctl.signal });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* catch-ok: the body may not be JSON; json stays null and the first 220 characters come back as sample */ }
    return { url, status: res.status, ok: res.ok, bytes: text.length, json, sample: json ? null : text.slice(0, 220) };
  } catch (err) {
    return { url, status: null, ok: false, error: String(err?.message || err) };
  } finally {
    clearTimeout(t);
  }
}

const results = { probedAt: new Date().toISOString(), probes: {} };

// 1. All Week 15, 2026 pass charts published right now
const w15Pass = await fetchJson('https://nextgenstats.nfl.com/api/content/microsite/chart?season=2026&seasonType=REG&week=15&type=pass&limit=40');
const charts = Array.isArray(w15Pass.json?.charts) ? w15Pass.json.charts : [];
const byGame = {};
for (const c of charts) {
  const g = String(c.gameId);
  (byGame[g] ||= []).push({ player: c.playerName, teamId: c.teamId, ts: c.timestamp, att: c.attempts, cmp: c.completions });
}
results.probes.ngs_w15_pass_charts = {
  status: w15Pass.status,
  total: w15Pass.json?.total ?? null,
  count: charts.length,
  games: byGame,
  hasAtlWas: charts.some(c => /daniels|dalton|penix/i.test(c.playerName || '')),
  fullSampleChart: charts[0] || null,
};

// 2. Check Week 15 route & carry chart counts + gameIds
for (const type of ['route', 'carry']) {
  const r = await fetchJson(`https://nextgenstats.nfl.com/api/content/microsite/chart?season=2026&seasonType=REG&week=15&type=${type}&limit=40`);
  const list = Array.isArray(r.json?.charts) ? r.json.charts : [];
  results.probes[`ngs_w15_${type}_charts`] = {
    status: r.status,
    total: r.json?.total ?? null,
    count: list.length,
    uniqueGameIds: [...new Set(list.map(c => c.gameId))],
    hasAtlWas: list.some(c => /robinson|burks|diggs|london|pitts|croskey/i.test(c.playerName || '')),
    sampleTimestamps: list.slice(0, 4).map(c => ({ player: c.playerName, gameId: c.gameId, ts: c.timestamp })),
  };
}

// 3. Check if extraLargeImg URL is directly fetchable (HEAD/GET status + content-type)
if (charts[0]?.extraLargeImg) {
  const imgUrl = charts[0].extraLargeImg;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(imgUrl, { method: 'HEAD', headers: { Referer: 'https://nextgenstats.nfl.com/' }, signal: ctl.signal });
    results.probes.ngs_sample_img = {
      url: imgUrl,
      status: res.status,
      contentType: res.headers.get('content-type') || null,
      contentLength: res.headers.get('content-length') || null,
    };
  } catch (err) {
    results.probes.ngs_sample_img = { url: imgUrl, status: null, error: String(err?.message || err) };
  } finally {
    clearTimeout(t);
  }
}

// 4. Inspect NGS 2026 statboards (passing, rushing, receiving) — season vs week=15
for (const kind of ['passing', 'rushing', 'receiving']) {
  const r = await fetchJson(`https://nextgenstats.nfl.com/api/statboard/${kind}?season=2026&seasonType=REG`);
  const stats = Array.isArray(r.json?.stats) ? r.json.stats : [];
  const sample = stats[0] || null;
  const daniels = stats.find(s => /daniels|dalton|robinson|burks/i.test(s?.player?.displayName || s?.playerName || ''));
  results.probes[`ngs_statboard_${kind}_2026`] = {
    status: r.status,
    bytes: r.bytes,
    count: stats.length,
    sampleKeys: sample ? Object.keys(sample) : [],
    sampleNestedPlayerKeys: sample?.player ? Object.keys(sample.player) : [],
    sampleRow: sample ? {
      name: sample.player?.displayName || sample.playerName || null,
      team: sample.player?.currentTeamId || sample.teamId || null,
      week: sample.week ?? null,
      // Include a few numeric highlights
      metrics: Object.fromEntries(Object.entries(sample).filter(([, v]) => typeof v === 'number').slice(0, 12)),
    } : null,
    atlWasMatch: daniels ? {
      name: daniels.player?.displayName || daniels.playerName || null,
      week: daniels.week ?? null,
      metrics: Object.fromEntries(Object.entries(daniels).filter(([, v]) => typeof v === 'number').slice(0, 10)),
    } : null,
  };
}

// 5. Inspect NGS Week 15 passing statboard specifically (does it exist / include live Sunday?)
const sbW15 = await fetchJson('https://nextgenstats.nfl.com/api/statboard/passing?season=2026&seasonType=REG&week=15');
const sbW15Stats = Array.isArray(sbW15.json?.stats) ? sbW15.json.stats : [];
results.probes.ngs_statboard_passing_w15 = {
  status: sbW15.status,
  count: sbW15Stats.length,
  players: sbW15Stats.slice(0, 15).map(s => s?.player?.displayName || s?.playerName || '?'),
  hasAtlWas: sbW15Stats.some(s => /daniels|dalton/i.test(s?.player?.displayName || s?.playerName || '')),
};

// 6. Inspect Yahoo Shangrila gameIds payload
const yahoo = await fetchJson('https://graphite.sports.yahoo.com/v1/query/shangrila/leagueGameIds?league=nfl', {
  'User-Agent': 'Mozilla/5.0 (compatible; field-probe/1.0)',
  'Accept': 'application/json',
});
results.probes.yahoo_shangrila_nfl = {
  status: yahoo.status,
  dataKeys: yahoo.json?.data ? Object.keys(yahoo.json.data) : [],
  sample: yahoo.json?.data ? JSON.stringify(yahoo.json.data).slice(0, 320) : null,
};

fs.mkdirSync('outbox', { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
console.log(`Wrote ${outFile}`);
console.log(JSON.stringify(results, null, 2));
