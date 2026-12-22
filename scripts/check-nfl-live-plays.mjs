#!/usr/bin/env node
// scripts/check-nfl-live-plays.mjs -- GET /nfl/live/plays: the compact shape (src/nfl-live-plays.js), against REAL plays.
// The fixture is tonight's game (event 401873139) pruned to what the module reads: 14 real plays, one of every type that occurred.
// Every check prints how much it covered (Rule 91). `--mutate` breaks the module seven ways and requires each break to turn a check red
// (Rule 90); a mutation whose anchor is not unique, or that changed nothing, is reported as an error, never as "not caught".
// Usage: node scripts/check-nfl-live-plays.mjs [--mutate]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '../src/nfl-live-plays.js');
const FX = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures/nfl-live-plays-401873139-pruned.json'), 'utf8'));
const NOW = Date.parse('2026-12-22T04:12:00Z');

async function checks(modPath) {
  const { livePlaysFrom, LIVE_PLAYS_MAX_BYTES } = await import(pathToFileURL(modPath).href + '?t=' + Math.random());
  const rows = [];
  const check = (name, ok, covered) => rows.push({ name, ok: !!ok, covered });
  const src = FX.drives.previous[0].plays;
  const clone = o => JSON.parse(JSON.stringify(o));

  const out = livePlaysFrom(FX, '401873139', 20, NOW);
  check('envelope: event, state, status, period, clock, both teams with id/abbr/color/score, servedAt, playsInFeed',
    out.event === '401873139' && out.state === 'in' && out.status === 'STATUS_IN_PROGRESS' && out.period === 4 && typeof out.clock === 'string' &&
    out.away?.abbr === 'NE' && out.home?.abbr === 'KC' && out.away.id === '17' && out.home.id === '12' && typeof out.away.color === 'string' &&
    out.home.score === Number(FX.header.competitions[0].competitors.find(k => k.homeAway === 'home').score) && out.away.score === Number(FX.header.competitions[0].competitors.find(k => k.homeAway === 'away').score) && out.servedAt === '2026-12-22T04:12:00.000Z' && out.playsInFeed === src.length, '1 envelope, 15 fields');

  check('every real play is carried, in order, newest last', out.plays.length === src.length && out.plays.every((p, i) => p.id === src[i].id), `${out.plays.length} of ${src.length} plays`);

  let fields = 0, bad = 0;
  out.plays.forEach((p, i) => {
    const s = src[i], eq = (a, b) => { fields++; if (a !== b) bad++; };
    eq(p.seq, Number(s.sequenceNumber)); eq(p.period, s.period?.number ?? null); eq(p.clock, s.clock?.displayValue ?? null); eq(p.type, s.type?.text ?? null);
    eq(p.text, (s.text || '').trim()); eq(p.yards, s.statYardage ?? null); eq(p.yac, s.yardsAfterCatch ?? null); eq(p.scoring, !!s.scoringPlay);
    eq(p.turnover, !!s.isTurnover); eq(p.penalty, !!s.isPenalty); eq(p.wallclock, s.wallclock ?? null); eq(p.modified, s.modified ?? null);
    eq(p.score[0], s.awayScore ?? null); eq(p.score[1], s.homeScore ?? null);
    for (const k of ['start', 'end']) {
      const x = s[k], q = p[k];
      eq(q.yardsToEndzone, x.yardsToEndzone ?? null); eq(q.down, x.down ?? null); eq(q.distance, x.distance ?? null);
      eq(q.team, x.team?.id === '17' ? 'NE' : x.team?.id === '12' ? 'KC' : null);
    }
    eq(p.who.length, (s.participants || []).length);
    (s.participants || []).forEach((q, j) => { const w = p.who[j]; eq(w.role, q.type); eq(w.id, q.athlete.id); eq(w.name, q.athlete.displayName); eq(w.jersey, q.athlete.jersey); eq(w.pos, q.athlete.position?.abbreviation ?? null); eq(w.team, q.athlete.team?.abbreviation ?? null) });
  });
  check('every field of every play maps from ESPN unchanged (yardsToEndzone passed through, team ids to abbreviations, participants with roles)', fields > 0 && bad === 0, `${fields} fields over ${out.plays.length} plays, ${bad} differ`);

  check('the newest play is the last one when fewer plays are asked for', (() => { const o = livePlaysFrom(FX, '1', 3, NOW); return o.plays.length === 3 && o.plays[2].id === src[src.length - 1].id && o.plays[0].id === src[src.length - 3].id })(), 'last=3 of 14');

  const big = clone(FX); const many = []; for (let r = 0; r < 20; r++) for (const p of src) many.push({ ...clone(p), id: p.id + 'x' + r, text: p.text + ' ' + 'padding '.repeat(30) });
  big.drives.previous = [{ plays: many }];
  const trimmed = livePlaysFrom(big, '1', 20, NOW), bytes = JSON.stringify(trimmed).length;
  check('an oversize feed is trimmed to the byte budget, oldest plays first, newest kept, still whole JSON',
    bytes <= LIVE_PLAYS_MAX_BYTES && trimmed.plays.length >= 1 && trimmed.plays.length < 20 && trimmed.plays.at(-1).id === many.at(-1).id && trimmed.playsInFeed === many.length && JSON.parse(JSON.stringify(trimmed)).plays.length === trimmed.plays.length,
    `feed of ${many.length} plays, asked 20, returned ${trimmed.plays.length}, ${bytes} bytes against a ${LIVE_PLAYS_MAX_BYTES} budget`);

  const real = JSON.stringify(livePlaysFrom(FX, '1', 12, NOW)).length;
  check('twelve real plays fit the budget without trimming', livePlaysFrom(FX, '1', 12, NOW).plays.length === 12 && real <= LIVE_PLAYS_MAX_BYTES, `12 plays, ${real} bytes`);

  const nostart = clone(FX); delete nostart.drives.previous[0].plays[1].start; delete nostart.drives.previous[0].plays[1].end;
  const ns = livePlaysFrom(nostart, '1', 20, NOW);
  check('a play with no start or end carries null for both, not a crash', ns.plays[1].start === null && ns.plays[1].end === null, '1 play, 2 fields');

  const none = livePlaysFrom({ header: FX.header }, '1', 5, NOW);
  check('a game with no drives answers with an empty play list', Array.isArray(none.plays) && none.plays.length === 0 && none.playsInFeed === 0, '1 feed');

  const dup = clone(FX), tail = clone(src[src.length - 1]), withWho = clone(tail); tail.participants = [];
  dup.drives = { previous: [{ plays: src.slice(0, -1).concat([tail]) }], current: { plays: [withWho] } };
  const dd = livePlaysFrom(dup, '1', 20, NOW);
  check('a play ESPN lists in two drives (the drive in progress is in both) is served once, in order, with the names from the listing that had them',
    dd.plays.length === src.length && new Set(dd.plays.map(p => p.id)).size === dd.plays.length && dd.playsInFeed === src.length && dd.plays.at(-1).id === tail.id && dd.plays.at(-1).who.length === withWho.participants.length && withWho.participants.length > 0,
    `${src.length} plays listed, ${src.length + 1} listings, served ${dd.plays.length}`);

  const cur = clone(FX); cur.drives = { previous: [{ plays: src.slice(0, 7) }], current: { plays: src.slice(7) } };
  check('plays of the current drive follow the completed drives', livePlaysFrom(cur, '1', 20, NOW).plays.map(p => p.id).join() === src.map(p => p.id).join(), `${src.length} plays over 2 drives`);
  return rows;
}

const MUTANTS = [
  ['newest play dropped first when trimming', 'rows.slice(rows.length - n)', 'rows.slice(0, n)'],
  ['byte budget never enforced', 'if (n <= 1 || JSON.stringify(out).length <= LIVE_PLAYS_MAX_BYTES) break;', 'break;'],
  ['yardsToEndzone read from distance', 'yardsToEndzone: x.yardsToEndzone ?? null', 'yardsToEndzone: x.distance ?? null'],
  ['team id no longer mapped to an abbreviation', "team: byId[x.team?.id] ?? null", 'team: null'],
  ['current drive left out', 'drives.current ? prev.concat([drives.current]) : prev', 'prev'],
  ['participant role dropped', 'role: q.type ?? null', 'role: null'],
  ['a play listed in two drives is served twice', 'rows.push(...once.values());', 'rows.push(...once.values()); rows.push(...rows.slice(-1));'],
];

const report = rows => { for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  [${r.covered}]`); const f = rows.filter(r => !r.ok).length; console.log(`${rows.length - f} of ${rows.length} checks passed`); return f };

if (!process.argv.includes('--mutate')) { process.exit(report(await checks(SRC)) ? 1 : 0); }

const base = fs.readFileSync(SRC, 'utf8');
const clean = await checks(SRC);
if (clean.some(r => !r.ok)) { report(clean); console.error('the unmutated module must pass first'); process.exit(2); }
let notCaught = 0;
for (const [name, from, to] of MUTANTS) {
  const n = base.split(from).length - 1;
  if (n !== 1) { console.error(`ERROR mutant "${name}": anchor found ${n} times, not once. Nothing was mutated.`); process.exit(2); }
  const mutated = base.replace(from, () => to);
  if (mutated === base) { console.error(`ERROR mutant "${name}" changed nothing`); process.exit(2); }
  const tmp = path.join(os.tmpdir(), `nfl-live-plays-mutant-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(tmp, mutated);
  let rows, failed, threw = null;
  try { rows = await checks(tmp); failed = rows.filter(r => !r.ok); } catch (e) { threw = e.message; rows = []; failed = [{ name: 'a check threw' }]; } // a mutant that makes a check throw is caught, and says so
  fs.unlinkSync(tmp);
  console.log(`${failed.length ? 'CAUGHT    ' : 'NOT CAUGHT'}  ${name}  (${threw ? 'a check threw: ' + threw.slice(0, 70) : failed.length + ' of ' + rows.length + ' checks red'})`);
  if (!failed.length) notCaught++;
}
console.log(`${MUTANTS.length - notCaught} of ${MUTANTS.length} mutants caught; every anchor unique and applied`);
process.exit(notCaught ? 1 : 0);
