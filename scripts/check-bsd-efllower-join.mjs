#!/usr/bin/env node
// The BSD game join, offline, on the EFL League One and League Two labels (the owner, 2026-12-30: "All please", to the offer of joining the two leagues so a red
// card there gets the same section as in the Championship). Runs the real joinBatch (src/bsd-game-join.js, the rule, untouched) over
// outbox/fixture-bsd-game-join-eflonetwo.json: the archive's rows of the two labels on 2 dates (24 a date, every one of the 48 clubs) and the BSD events of each
// date and the next, both captured from the deployed relay. With the labels on the list it joined 46 of 48; with the one alias ('Tranmere'), 48 of 48. That last
// number is pinned here, so a dropped alias or a dropped label is a red check (scripts/mutate-bsd-uefa-join.mjs deletes each in turn, this block included).
//
//   node scripts/check-bsd-efllower-join.mjs
import fs from 'node:fs';
import { joinBatch, eventDaysFor, BSD_SOCCER_SPORTS, BSD_KICKOFF_REFUSE_MINUTES } from '../src/bsd-game-join.js';
import { resolveTeamKey } from '../src/identity-resolver.js';

const FIXTURE = new URL('../outbox/fixture-bsd-game-join-eflonetwo.json', import.meta.url);
const LABELS = ['EFL League One', 'EFL League Two'];
const PER_LABEL = 24;

let n = 0, bad = 0;
const check = (name, ok, detail = '') => { n++; if (!ok) { bad++; console.log(`FAIL  ${name}${detail ? `\n      -> ${detail}` : ''}`); } };
const nameOf = (t) => (t && typeof t === 'object' ? t.name : t);

const fx = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
check('the fixture is the one the check was written against: 2 dates, the two labels', fx.dates.length === 2 && JSON.stringify(fx.soccerSports) === JSON.stringify(LABELS), JSON.stringify(fx.soccerSports));

const claimed = new Map();   // event id -> row id, so an event joined twice is seen
const doubles = [], unjoined = [], farKickoff = [];
const perLabel = Object.fromEntries(LABELS.map((l) => [l, 0]));
let rows = 0, events = 0, unjudged = 0, joined = 0;
for (const d of fx.dates) {
  const evs = eventDaysFor(d.date).flatMap((day) => d.events[day] ?? []);
  events += evs.length;
  const byId = new Map(evs.map((e) => [String(e.id), e]));
  const { results } = joinBatch(d.rows, evs);
  d.rows.forEach((r, i) => {
    rows++;
    if (!LABELS.includes(r.sport)) { unjoined.push(`${r.id} (label ${r.sport} is not one of the two)`); return; }
    perLabel[r.sport]++;
    const res = results[i];
    if (res.how !== 'joined') { unjoined.push(`${r.id} ${r.home} v ${r.away}: ${res.how}`); return; }
    joined++;
    const e = byId.get(String(res.bsd_event_id));
    if (claimed.has(res.bsd_event_id)) doubles.push(`${res.bsd_event_id}: ${claimed.get(res.bsd_event_id)} and ${r.id}`); else claimed.set(res.bsd_event_id, r.id);
    if (res.kickoff === 'unjudged') unjudged++;
    else { const gap = Math.abs(Date.parse(r.start_time) - Date.parse(e.event_date)) / 60000; if (!(gap <= BSD_KICKOFF_REFUSE_MINUTES)) farKickoff.push(`${r.id}: ${gap} min`); }
    // the join's own contract, restated on the served rows: both sides under one key, in the same orientation
    if (resolveTeamKey(r.home) !== resolveTeamKey(nameOf(e.home_team)) || resolveTeamKey(r.away) !== resolveTeamKey(nameOf(e.away_team))) unjoined.push(`${r.id}: joined to an event whose sides do not resolve to its own`)
  });
}
for (const label of LABELS) check(`the ${label} label is on the join list, once`, BSD_SOCCER_SPORTS.filter((x) => x === label).length === 1, JSON.stringify(BSD_SOCCER_SPORTS));
check(`there are ${PER_LABEL} rows of each label (${rows} rows, ${events} events read)`, LABELS.every((l) => perLabel[l] === PER_LABEL), JSON.stringify(perLabel));
check(`${PER_LABEL * 2} of ${PER_LABEL * 2} rows are joined`, joined === PER_LABEL * 2 && unjoined.length === 0, `${joined} joined: ${unjoined.slice(0, 8).join(' | ')}`);
check('no BSD event is joined to two rows', doubles.length === 0, doubles.slice(0, 5).join(' | '));
check(`no joined pair is further apart than the ${BSD_KICKOFF_REFUSE_MINUTES}-minute refusal (${unjudged} rows carry no start_time and are not judged)`, farKickoff.length === 0, farKickoff.slice(0, 5).join(' | '));

// controls: the join is still a join, not a list of yeses
const ev = (id, h, a) => ({ id, home_team: { name: h }, away_team: { name: a }, event_date: '2026-12-29T15:00:00Z' });
const row = (sport, h, a) => ({ id: `${sport}_${h}_${a}`, sport, home: h, away: a, start_time: '2026-12-29T15:00:00Z' });
const j = (r, evs) => joinBatch([r], evs).results[0].how;
for (const label of LABELS) {
  check(`control (${label}): the short names ESPN serves meet the full ones BSD serves`, j(row(label, 'Tranmere', 'Crewe'), [ev(1, 'Tranmere Rovers', 'Crewe Alexandra')]) === 'joined');
}
check('control: a row against an event of two clubs it does not name is unmatched', j(row(LABELS[1], 'Tranmere', 'Crewe'), [ev(1, 'Bromley', 'Oxford United')]) === 'unmatched');
check('control: an event that shares one side only is unmatched, never joined on one name', j(row(LABELS[1], 'Tranmere', 'Crewe'), [ev(1, 'Tranmere Rovers', 'Bromley')]) === 'unmatched' && j(row(LABELS[1], 'Tranmere', 'Crewe'), [ev(1, 'Bromley', 'Crewe Alexandra')]) === 'unmatched');
check('control: the same clubs with home and away swapped are unmatched (the orientation rule)', j(row(LABELS[1], 'Tranmere', 'Crewe'), [ev(1, 'Crewe Alexandra', 'Tranmere Rovers')]) === 'unmatched');
check('control: two events that fit one row are ambiguous, never the first', j(row(LABELS[0], 'Bromley', 'Oxford Utd'), [ev(1, 'Bromley', 'Oxford United'), ev(2, 'Bromley', 'Oxford United')]) === 'ambiguous');
check('control: a row of a label not on the list is not soccer to the join', j(row('EFL Trophy', 'Tranmere', 'Crewe'), [ev(1, 'Tranmere Rovers', 'Crewe Alexandra')]) === 'not-soccer');
console.log(`\ncoverage: ${fx.dates.length} dates, ${rows} rows of ${LABELS.join(' and ')}, ${events} BSD events; ${joined} joined`);
console.log(bad === 0 ? `ok ${n} checks` : `${bad} of ${n} FAILED`);
process.exit(bad === 0 ? 0 : 1);
