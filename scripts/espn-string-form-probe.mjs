#!/usr/bin/env node
// One-off read: what FORM do the player-name strings in ESPN's soccer scoreboard take?
//
// Question (docs/CC-CMD-2026-07-02-goalscorer-xg.md, addendum 2026-12-05): production's
// _stripPlayerSoccer (src/identity-resolver.js) does not normalise Unicode and strips only ASCII
// initials. The only caller feeds it ESPN's comp.details[].athletesInvolved[].displayName (the
// matchEvents builder in src/index.js). Does ESPN ever send such a name decomposed (NFD), or
// abbreviated with a non-ASCII initial ("Ł. Skorupski")?
//
// Scope (ADR-005): the same endpoint the relay already reads, site.api.espn.com .../scoreboard,
// for the ten leagues the crosscheck already names, ONE request per league per day over the last 7
// days (the single-date form the relay itself uses), so 70 requests in all. ESPN refuses a
// dates=START-END range with HTTP 400 (measured 2026-12-05, run 47567106060). An honest User-Agent and NO espn.com Origin or Referer (that practice is
// Task 6 of docs/CC-CMD-2026-10-14-espn-host-flip.md and is not copied here).
//
// Rule 91: the result prints its own denominators. A league that does not answer 200 turns the
// run red; there is no fallback and no second source.
//
// Usage: node scripts/espn-string-form-probe.mjs            (reads ESPN, prints JSON)
//        node scripts/espn-string-form-probe.mjs --self-test (offline)

import https from 'node:https';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const LEAGUES = ['eng.1', 'usa.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf',
                 'eng.2', 'esp.1', 'ita.1', 'ger.1', 'fra.1'];
const LOOKBACK_DAYS = 7;
const DELAY_MS = 400;
const UA = 'field-relay-espn-string-probe/1.0';

// ── classification (the part the self-test pins) ───────────────────────────
function classifyName(name) {
  const s = String(name || '');
  const tokens = s.trim().split(/\s+/).filter(Boolean);
  const first = tokens[0] || '';
  const abbreviated = tokens.length > 1 && /^\p{Lu}\.$/u.test(first);
  const asciiInitial = abbreviated && /^[A-Za-z]\.$/.test(first);
  return {
    nonNFC: s !== s.normalize('NFC'),
    nonAscii: /[^\x00-\x7F]/.test(s),
    combiningMark: /\p{M}/u.test(s),
    abbreviated,
    asciiInitial,
    nonAsciiInitial: abbreviated && !asciiInitial,
  };
}

// ESPN scoreboard -> { events, eventsWithDetails, details, names[] }, reading the same path the
// relay reads: events[].competitions[0].details[].athletesInvolved[].displayName.
function extractNames(sb) {
  const out = { events: 0, eventsWithDetails: 0, details: 0, names: [] };
  for (const ev of (sb && sb.events) || []) {
    out.events++;
    const comp = (ev.competitions || [])[0] || {};
    const det = Array.isArray(comp.details) ? comp.details : [];
    if (det.length) out.eventsWithDetails++;
    for (const d of det) {
      out.details++;
      for (const a of d.athletesInvolved || []) {
        if (a && typeof a.displayName === 'string') out.names.push(a.displayName);
      }
    }
  }
  return out;
}

function summarise(allNames) {
  const t = { names: allNames.length, distinct: new Set(allNames).size, nonAscii: 0, nonNFC: 0, combiningMark: 0,
              abbreviated: 0, asciiInitial: 0, nonAsciiInitial: 0 };
  const ex = { nonNFC: [], nonAsciiInitial: [] };
  for (const n of allNames) {
    const c = classifyName(n);
    if (c.nonAscii) t.nonAscii++;
    if (c.nonNFC) { t.nonNFC++; if (ex.nonNFC.length < 5) ex.nonNFC.push(n); }
    if (c.combiningMark) t.combiningMark++;
    if (c.abbreviated) t.abbreviated++;
    if (c.asciiInitial) t.asciiInitial++;
    if (c.nonAsciiInitial) { t.nonAsciiInitial++; if (ex.nonAsciiInitial.length < 5) ex.nonAsciiInitial.push(n); }
  }
  return { totals: t, examples: ex };
}

// ESPN answers an error with a gzip body even when none was asked for. Decode it so the error text is
// readable; a plain body is returned as it is.
function bodyText(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (b.length > 2 && b[0] === 0x1f && b[1] === 0x8b) return zlib.gunzipSync(b).toString('utf8');
  return b.toString('utf8');
}

// ── self-test ──────────────────────────────────────────────────────────────
function selfTest() {
  let bad = 0;
  const eq = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : ` (want ${JSON.stringify(want)}, got ${JSON.stringify(got)})`));
    if (!ok) bad++;
  };
  const dec = 'Fernández';
  eq('decomposed name is non-NFC', classifyName(dec).nonNFC, true);
  eq('composed name is NFC', classifyName(dec.normalize('NFC')).nonNFC, false);
  eq('decomposed name has a combining mark', classifyName(dec).combiningMark, true);
  eq('Ł. Skorupski: non-ASCII initial', classifyName('Ł. Skorupski').nonAsciiInitial, true);
  eq('Á. Pérez: non-ASCII initial', classifyName('Á. Pérez').nonAsciiInitial, true);
  eq('A. Da Costa: ASCII initial, not non-ASCII', [classifyName('A. Da Costa').asciiInitial, classifyName('A. Da Costa').nonAsciiInitial], [true, false]);
  eq('Dro Fernández (NFC): not abbreviated', classifyName('Dro Fernández').abbreviated, false);
  eq('an accented name is non-ASCII, a plain one is not', [classifyName('Dro Fernández').nonAscii, classifyName('Plain Name').nonAscii], [true, false]);
  eq('single token is never abbreviated', classifyName('Jorginho').abbreviated, false);
  eq('Kim Min-Jae: not abbreviated', classifyName('Kim Min-Jae').abbreviated, false);
  const sb = { events: [
    { competitions: [{ details: [{ athletesInvolved: [{ displayName: 'A. One' }, { displayName: 'Two' }] }, { athletesInvolved: [] }] }] },
    { competitions: [{}] },
    { competitions: [{ details: [{ athletesInvolved: [{ nope: 1 }] }] }] },
  ] };
  eq('extractNames counts events, events with details, details, names', (({ events, eventsWithDetails, details, names }) => ({ events, eventsWithDetails, details, names }))(extractNames(sb)),
     { events: 3, eventsWithDetails: 2, details: 3, names: ['A. One', 'Two'] });
  eq('bodyText decodes a gzip body', bodyText(zlib.gzipSync('{"a":1}')), '{"a":1}');
  eq('bodyText leaves a plain body alone', bodyText(Buffer.from('plain')), 'plain');
  const s = summarise(['A. One', 'Ł. Two', dec, 'Plain']);
  eq('summarise totals', s.totals, { names: 4, distinct: 4, nonAscii: 2, nonNFC: 1, combiningMark: 1, abbreviated: 2, asciiInitial: 1, nonAsciiInitial: 1 });
  console.log(bad ? `self-test FAILED (${bad})` : 'self-test passed');
  process.exit(bad ? 1 : 0);
}

// ── live read ──────────────────────────────────────────────────────────────
function ymd(d) { return d.toISOString().slice(0, 10).replace(/-/g, ''); }
function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
function get(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: bodyText(Buffer.concat(chunks)) }));
    });
    req.setTimeout(20000, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

async function main() {
  const end = new Date();
  const dates = [];
  for (let k = 0; k < LOOKBACK_DAYS; k++) dates.push(ymd(new Date(end.getTime() - k * 86400000)));
  const leagues = [];
  const all = [];
  let requests = 0;
  let requestsOk = 0;
  for (const lg of LEAGUES) {
    const row = { league: lg, requests: 0, answered200: 0, events: 0, eventsWithDetails: 0, details: 0, names: 0, errors: [] };
    for (const d of dates) {
      const url = `${ESPN_BASE}/${lg}/scoreboard?dates=${d}`;
      requests++; row.requests++;
      try {
        const r = await get(url);
        if (r.status === 200) {
          const ex = extractNames(JSON.parse(r.body));
          requestsOk++; row.answered200++;
          row.events += ex.events; row.eventsWithDetails += ex.eventsWithDetails; row.details += ex.details; row.names += ex.names.length;
          all.push(...ex.names);
        } else if (row.errors.length < 2) {
          row.errors.push(`${d}: HTTP ${r.status}: ${String(r.body).slice(0, 200).replace(/\s+/g, ' ')}`);
        }
      } catch (e) { if (row.errors.length < 2) row.errors.push(`${d}: ${String(e.message || e)}`); }
      await delay(DELAY_MS);
    }
    leagues.push(row);
  }
  const { totals, examples } = summarise(all);
  const events = leagues.reduce((a, l) => a + l.events, 0);
  const withDetails = leagues.reduce((a, l) => a + l.eventsWithDetails, 0);
  const result = {
    probedAt: new Date().toISOString(),
    dates,
    requests,
    requestsAnswered200: `${requestsOk} of ${requests}`,
    events,
    eventsWithDetails: withDetails,
    totals,
    examples,
    leagues,
    coverage: `${totals.names} player-name strings from ${withDetails} of ${events} events (${requestsOk} of ${requests} requests answered 200; ${LEAGUES.length} leagues x ${dates.length} days). ${totals.nonAscii} of those ${totals.names} contain a non-ASCII character, so that is the number of names the decomposed-form test was really exercised on. Names only; not a census of any league, and not proof that a form cannot occur.`,
  };
  console.log(JSON.stringify(result, null, 2));
  if (requestsOk !== requests) { console.error(`RED: ${requests - requestsOk} of ${requests} request(s) did not answer 200`); process.exit(2); }
}

// Exported so scripts/espn-name-diagnose.mjs reuses the same classifier instead of copying it. The guard
// keeps an import from running the live read.
export { classifyName, extractNames, summarise, bodyText };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest();
  else main().catch(e => { console.error(e); process.exit(1); });
}
