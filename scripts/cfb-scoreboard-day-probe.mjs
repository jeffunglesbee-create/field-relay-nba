#!/usr/bin/env node
// For a requested date, does ESPN's college-football scoreboard return only events whose Eastern day is that date?
// (docs/CC-CMD-2026-12-13-cfb-bowl-slate-archived-under-one-date.md, Task 0, third bullet.)
//
// Why: 50 CFB rows were archived on 2026-12-13 under date 2026-12-13 with start_time from 2026-12-12 to 2027-01-26. The collector's walkers build
// `scoreboard?dates=<YYYYMMDD>` with no per-row query. If ESPN answers one date with the whole post-season, that is the cause; if it does not, it is not. This prints
// the numbers and DECIDES NOTHING: no verdict is drawn here about the writer. Its only exit code is about coverage (every arm answered 200 with JSON, or INCOMPLETE).
//
// Arms: each date is asked the way the walkers ask (no query) and with groups=80 (the way V2_LEAGUES and jubilant-bassoon ask). 2026-11-21 is a regular-season
// Saturday and is the CONTROL: a probe that reports off-day events for it is measuring the wrong thing. The sandbox gets HTTP 000 to ESPN, so this runs on a runner.
//
//   node scripts/cfb-scoreboard-day-probe.mjs [YYYYMMDD ...]     probe (writes outbox/cfb-scoreboard-day-probe-latest.json)
//   node scripts/cfb-scoreboard-day-probe.mjs --self-test         fixtures only; PROBE_BREAK=utc makes the day UTC and the self-test must then FAIL (Rule 90)
import fs from 'node:fs';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard';
const BREAK = process.env.PROBE_BREAK === 'utc';

// The Eastern calendar day of an ESPN timestamp ('2026-12-15T22:30Z'); the same function the date-keying guard uses. PROBE_BREAK=utc swaps in the UTC day on purpose.
export function etDay(value) {
  if (BREAK) return typeof value === 'string' ? value.slice(0, 10) : null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : null;
}
const dash = (yyyymmdd) => `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;

// Pure. One scoreboard answer -> the counts that matter. `events` is the array ESPN sent; `requested` is YYYYMMDD.
export function summarise(events, requested) {
  const want = dash(requested);
  const byEtDay = {};
  const states = {};
  let off = 0, unparsable = 0, first = null, last = null;
  for (const e of events) {
    const d = etDay(e?.date);
    if (d === null) { unparsable++; continue; }
    byEtDay[d] = (byEtDay[d] || 0) + 1;
    if (d !== want) off++;
    const st = e?.status?.type?.state ?? 'unknown';
    states[st] = (states[st] || 0) + 1;
    if (first === null || e.date < first) first = e.date;
    if (last === null || e.date > last) last = e.date;
  }
  return { events: events.length, on_requested_et_day: events.length - off - unparsable, off_day: off, unparsable, by_et_day: byEtDay, states, first_start: first, last_start: last };
}

if (process.argv.includes('--self-test')) {
  let n = 0, bad = 0;
  const eq = (label, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL  ${label}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`); } };
  const ev = (date, state = 'pre') => ({ date, status: { type: { state } } });
  eq('2026-12-14T03:00Z is 22:00 on 12-13 in Eastern, so it is ON 12-13 (a UTC reading would call it 12-14)', summarise([ev('2026-12-14T03:00Z')], '20261213').off_day, 0);
  eq('2026-12-13T03:00Z is 22:00 on 12-12 in Eastern, so it is OFF 12-13', summarise([ev('2026-12-13T03:00Z')], '20261213').off_day, 1);
  eq('a bowl on 2026-12-15 asked for 12-13 is off-day, one on 12-13 is not', (({ off_day, on_requested_et_day }) => [off_day, on_requested_et_day])(summarise([ev('2026-12-15T22:30Z'), ev('2026-12-13T18:00Z')], '20261213')), [1, 1]);
  eq('the per-day counts and the first and last start are kept', (({ by_et_day, first_start, last_start }) => [by_et_day, first_start, last_start])(summarise([ev('2026-12-15T22:30Z'), ev('2026-12-13T18:00Z'), ev('2026-12-15T19:00Z')], '20261213')), [{ '2026-12-15': 2, '2026-12-13': 1 }, '2026-12-13T18:00Z', '2026-12-15T22:30Z']);
  eq('an event with no usable date is counted as unparsable, not as on-day or off-day', (({ unparsable, off_day, on_requested_et_day }) => [unparsable, off_day, on_requested_et_day])(summarise([{ date: 'garbage' }, {}], '20261213')), [2, 0, 0]);
  eq('an empty scoreboard is zero everywhere', (({ events, off_day, on_requested_et_day }) => [events, off_day, on_requested_et_day])(summarise([], '20261213')), [0, 0, 0]);
  eq('the daylight-time offset is honoured: 2026-07-01T03:30Z is 23:30 on 06-30 in Eastern', summarise([ev('2026-07-01T03:30Z')], '20260630').off_day, 0);
  console.log(bad === 0 ? `ok ${n} fixtures` : `${bad} of ${n} FAILED`);
  process.exit(bad === 0 ? 0 : 1);
}

// ---- the probe
const argDates = process.argv.slice(2).filter((a) => /^\d{8}$/.test(a));
const DATES = argDates.length ? argDates : ['20261121', '20261212', '20261213', '20261214'];
const QUERIES = [['(no query, as the LEAGUES walkers ask)', ''], ['groups=80', '&groups=80']];
const arms = [];
for (const d of DATES) {
  for (const [label, q] of QUERIES) {
    const url = `${ESPN}?dates=${d}${q}`;
    const arm = { date: d, query: label, url, status: null, ok: false };
    try {
      const r = await fetch(url);
      arm.status = r.status;
      if (r.ok) {
        const j = await r.json();
        const evs = Array.isArray(j?.events) ? j.events : null;
        if (evs === null) { arm.error = 'answer has no events array'; }
        else { arm.ok = true; arm.week = j?.week?.number ?? null; arm.season_type = j?.season?.type ?? null; arm.summary = summarise(evs, d); }
      }
    } catch (e) { arm.error = String(e?.message || e); }
    arms.push(arm);
    const s = arm.summary;
    console.log(`${d}  ${label.padEnd(40)} HTTP ${arm.status}  ${arm.ok ? `events ${s.events}, on the requested ET day ${s.on_requested_et_day}, OFF ${s.off_day}, ET days ${Object.keys(s.by_et_day).length} (${s.first_start} to ${s.last_start}), week ${arm.week}, season type ${arm.season_type}` : `NOT READ ${arm.error || ''}`}`);
  }
}
const read = arms.filter((a) => a.ok).length;
const coverage = `${read} of ${arms.length} arms answered 200 with an events array (${DATES.length} dates x ${QUERIES.length} queries; the control date is ${DATES[0]}); ESPN was asked once per arm, at ${new Date().toISOString()}; nothing here was run through the relay or its writer`;
console.log(`\ncoverage: ${coverage}`);
fs.mkdirSync('outbox', { recursive: true });
fs.writeFileSync('outbox/cfb-scoreboard-day-probe-latest.json', JSON.stringify({ generated_at: new Date().toISOString(), coverage, dates: DATES, arms }, null, 1) + '\n');
console.log(read === arms.length ? 'COMPLETE (decides nothing; read the arms)' : 'INCOMPLETE');
process.exit(read === arms.length ? 0 : 1);
