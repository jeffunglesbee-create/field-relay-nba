// Deep schema peek on concluded 2026 AFL match CD_M20260140001 (Sydney vs Carlton)
// plus official AFL Fantasy static JSON check (FPL-style workaround equivalent).

import { writeFileSync, mkdirSync } from 'node:fs';

const UA = 'FIELD-Relay-Probe/1.0 (https://github.com/jeffunglesbee-create/field-relay-nba)';
const AFL_ORIGIN = {
  Origin: 'https://www.afl.com.au',
  Referer: 'https://www.afl.com.au/',
  'User-Agent': UA,
};

async function fetchJson(url, opts = {}) {
  const started = Date.now();
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), opts.timeoutMs ?? 12000);
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: opts.headers ?? { 'User-Agent': UA },
      signal: ac.signal,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-JSON */ }
    return {
      ok: res.ok,
      status: res.status,
      elapsedMs: Date.now() - started,
      bytes: Buffer.byteLength(text, 'utf8'),
      contentType: res.headers.get('content-type') || '',
      json,
      textHead: json ? null : text.slice(0, 220),
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      elapsedMs: Date.now() - started,
      error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || err),
    };
  } finally {
    clearTimeout(t);
  }
}

async function main() {
  const ts = new Date().toISOString();
  const mid = 'CD_M20260140001';
  const out = { ts, matchId: mid };

  // Mint anonymous WMCTok
  const tokRes = await fetchJson('https://api.afl.com.au/cfs/afl/WMCTok', {
    method: 'POST',
    headers: AFL_ORIGIN,
  });
  out.wmctok = { status: tokRes.status, ok: tokRes.ok, hasToken: Boolean(tokRes.json?.token) };
  const token = tokRes.json?.token ? String(tokRes.json.token) : null;
  const h = token ? { ...AFL_ORIGIN, 'x-media-mis-token': token } : AFL_ORIGIN;

  // 1) matchItem nested payloads
  const mi = await fetchJson(`https://api.afl.com.au/cfs/afl/matchItem/${mid}`, { headers: h });
  if (mi.ok && mi.json?.score) {
    const sc = mi.json.score;
    const events = sc.scoreWorm?.scoringEvents || [];
    out.matchItem = {
      status: mi.status,
      bytes: mi.bytes,
      weather: sc.weather,
      scoreMap: sc.scoreMap,
      homeTeamScoreChart: sc.homeTeamScoreChart,
      awayTeamScoreChart: sc.awayTeamScoreChart,
      scoreWormCount: events.length,
      scoreWormFirst5: events.slice(0, 5),
      scoreWormLast3: events.slice(-3),
    };
  } else {
    out.matchItem = { status: mi.status, error: mi.error || mi.textHead };
  }

  // 2) coach/teamStats full payload (only ~5 KB!)
  const coach = await fetchJson(`https://api.afl.com.au/cfs/afl/coach/match/${mid}/teamStats`, { headers: h });
  out.coachTeamStats = coach.ok ? { status: coach.status, bytes: coach.bytes, data: coach.json } : { status: coach.status, error: coach.error || coach.textHead };

  // 3) commentaryFeed samples
  const comm = await fetchJson(`https://api.afl.com.au/cfs/commentaryFeed/${mid}`, { headers: h });
  if (comm.ok && Array.isArray(comm.json?.commentaryEvent)) {
    const ev = comm.json.commentaryEvent;
    out.commentaryFeed = {
      status: comm.status,
      bytes: comm.bytes,
      totalEvents: ev.length,
      first6: ev.slice(0, 6),
      last6: ev.slice(-6),
    };
  } else {
    out.commentaryFeed = { status: comm.status, error: comm.error || comm.textHead };
  }

  // 4) matchInterchange samples
  const inter = await fetchJson(`https://api.afl.com.au/cfs/afl/matchInterchange/${mid}`, { headers: h });
  if (inter.ok && inter.json) {
    out.matchInterchange = {
      status: inter.status,
      bytes: inter.bytes,
      homeCounts: inter.json.homeInterchangeCounts,
      awayCounts: inter.json.awayInterchangeCounts,
      homeSample2: (inter.json.homeInterchange || []).slice(0, 2),
    };
  } else {
    out.matchInterchange = { status: inter.status, error: inter.error || inter.textHead };
  }

  // 5) Official AFL Fantasy static JSON endpoints (FPL-style workaround test)
  const fantasyUrls = {
    players: 'https://fantasy.afl.com.au/data/afl/players.json',
    rounds: 'https://fantasy.afl.com.au/data/afl/rounds.json',
    squads: 'https://fantasy.afl.com.au/data/afl/squads.json',
    venues: 'https://fantasy.afl.com.au/data/afl/venues.json',
  };
  out.aflFantasy = {};
  for (const [k, url] of Object.entries(fantasyUrls)) {
    const r = await fetchJson(url, {
      headers: {
        Origin: 'https://fantasy.afl.com.au',
        Referer: 'https://fantasy.afl.com.au/',
        'User-Agent': UA,
      },
    });
    if (r.ok && r.json) {
      const arr = Array.isArray(r.json) ? r.json : null;
      out.aflFantasy[k] = {
        status: r.status,
        bytes: r.bytes,
        isArray: Boolean(arr),
        count: arr ? arr.length : null,
        topKeys: arr ? (arr[0] ? Object.keys(arr[0]) : []) : Object.keys(r.json),
        sample1: arr ? arr[0] : r.json,
      };
    } else {
      out.aflFantasy[k] = { status: r.status, bytes: r.bytes ?? 0, error: r.error || r.textHead };
    }
  }

  mkdirSync('outbox', { recursive: true });
  const stamp = ts.replace(/[:.]/g, '-');
  const outPath = `outbox/probe-afl-schema-peek-${stamp}.json`;
  writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
