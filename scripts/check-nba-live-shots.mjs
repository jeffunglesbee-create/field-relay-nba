#!/usr/bin/env node
// scripts/check-nba-live-shots.mjs -- GET /nba/live/shots: the compact shape (src/nba-live-shots.js), against REAL plays.
// Fixtures: three ESPN NBA summaries read on 2026-12-31 and pruned to what the module reads (scripts/fixtures/nba-live-shots-*): a finished game
// (401910220, 509 plays), a game in play (401910224, 389 plays) and a game not started (401910226, no plays). Every play is kept in ESPN's order.
// The second witness is ESPN's own sentence for the play (`text`: "makes", "misses", "blocks X's", "three point", "free throw"), which the module never reads.
// Every check prints how much it covered (Rule 91). `--mutate` breaks the module and requires each break to turn a check red (Rule 90); a mutation
// whose anchor is not unique, or that changed nothing, is reported as an error, never as "not caught".
// Usage: node scripts/check-nba-live-shots.mjs [--mutate]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '../src/nba-live-shots.js');
const fx = name => JSON.parse(fs.readFileSync(path.join(HERE, `fixtures/nba-live-shots-${name}-pruned.json`), 'utf8'));
const FINAL = fx('401910220-final'), LIVE = fx('401910224-live'), PRE = fx('401910226-pre');
const NOW = Date.parse('2026-12-31T04:20:00Z');
const clone = o => JSON.parse(JSON.stringify(o));
const isFreeThrow = p => / free throw/i.test(p.text);
// What ESPN's sentence says, without the module: a field goal attempt is a shooting play whose sentence is not about a free throw.
const witness = game => game.plays.filter(p => p.shootingPlay && !isFreeThrow(p));
const F = ['seq', 'period', 'clock', 'home', 'x', 'y', 'made', 'points', 'type', 'shooter'];

async function checks(modPath) {
  const { liveShotsFrom, LIVE_SHOTS_MAX_BYTES, LIVE_SHOTS_FIELDS } = await import(pathToFileURL(modPath).href + '?t=' + Math.random());
  const rows = [];
  const check = (name, ok, covered) => rows.push({ name, ok: !!ok, covered });
  const at = (out, row, f) => row[out.fields.indexOf(f)];

  const live = liveShotsFrom(LIVE, '401910224', 0, NOW), fin = liveShotsFrom(FINAL, '401910220', 0, NOW);
  const comp = LIVE.header.competitions[0], side = h => comp.competitors.find(k => k.homeAway === h), lastPlay = LIVE.plays.at(-1);
  check('envelope: event, state, status, detail, period, clock, both teams with id/abbr/colors/numeric score, servedAt, the newest play of any kind',
    live.event === '401910224' && live.state === 'in' && live.status === 'STATUS_IN_PROGRESS' && live.detail === comp.status.type.detail && live.period === comp.status.period && live.clock === comp.status.displayClock &&
    ['away', 'home'].every(h => live[h].id === side(h).team.id && live[h].abbr === side(h).team.abbreviation && live[h].color === side(h).team.color && live[h].altColor === side(h).team.alternateColor && live[h].score === Number(side(h).score) && typeof live[h].score === 'number') &&
    live.away.abbr === 'NY' && live.home.abbr === 'UTAH' && live.servedAt === '2026-12-31T04:20:00.000Z' &&
    live.latest.wallclock === lastPlay.wallclock && live.latest.period === lastPlay.period.number && live.latest.clock === lastPlay.clock.displayValue && !lastPlay.shootingPlay,
    '1 envelope, 21 fields; the newest play of the fixture is not a shot');

  check('the field names are the ones the contract lists, in order', JSON.stringify(live.fields) === JSON.stringify(F) && JSON.stringify(LIVE_SHOTS_FIELDS) === JSON.stringify(F) && live.shots.every(r => r.length === F.length), `${F.length} fields, ${live.shots.length} rows`);

  let total = 0, exact = 0;
  for (const [game, out] of [[LIVE, live], [FINAL, fin]]) { const w = witness(game); total += w.length; if (out.shots.length === w.length && out.shotsInFeed === w.length && out.shots.every((r, i) => at(out, r, 'seq') === Number(w[i].sequenceNumber))) exact += w.length; }
  check("every field goal attempt ESPN's sentences name is served once, in ESPN's order", exact === total && total > 0, `${exact} of ${total} attempts over 2 games`);

  let ft = 0, ftServed = 0, other = 0, otherServed = 0;
  for (const [game, out] of [[LIVE, live], [FINAL, fin]]) {
    const served = new Set(out.shots.map(r => at(out, r, 'seq')));
    for (const p of game.plays) {
      if (p.shootingPlay && isFreeThrow(p)) { ft++; if (served.has(Number(p.sequenceNumber))) ftServed++; }
      if (!p.shootingPlay && p.coordinate && Math.abs(p.coordinate.x) < 100) { other++; if (served.has(Number(p.sequenceNumber))) otherServed++; }
    }
  }
  check('no free throw is served', ft > 0 && ftServed === 0, `${ftServed} of ${ft} free throws served`);
  check('no rebound, foul or turnover is served, though ESPN gives each a real coordinate', other > 0 && otherServed === 0, `${otherServed} of ${other} such plays served`);

  let fields = 0, bad = 0, threes = 0;
  for (const [game, out] of [[LIVE, live], [FINAL, fin]]) {
    const w = witness(game), names = {}, teamOfPlayer = {}, homeId = game.header.competitions[0].competitors.find(k => k.homeAway === 'home').team.id;
    for (const t of game.boxscore.players) for (const a of t.statistics[0].athletes) { names[a.athlete.id] = a.athlete; teamOfPlayer[a.athlete.id] = t.team.id; }
    out.shots.forEach((r, i) => {
      const s = w[i], eq = (a, b) => { fields++; if (a !== b) bad++; };
      if (!s) { eq(0, 1); return; }                                                 // a row with no attempt behind it: counted, not thrown on
      eq(at(out, r, 'period'), s.period.number); eq(at(out, r, 'clock'), s.clock.displayValue); eq(at(out, r, 'x'), s.coordinate.x); eq(at(out, r, 'y'), s.coordinate.y);
      eq(at(out, r, 'made'), / makes /.test(s.text) ? 1 : 0);                      // the sentence, not scoringPlay
      eq(at(out, r, 'points'), /three point/i.test(s.text) ? 3 : s.pointsAttempted); if (/three point/i.test(s.text)) threes++;
      eq(out.types[at(out, r, 'type')], s.type.text);
      const pl = out.players[at(out, r, 'shooter')];
      if (!pl || !names[pl.id]) { eq(0, 1); return; }
      eq(pl.id, s.participants[0].athlete.id); eq(pl.name, names[pl.id].shortName);
      eq(s.text.includes(names[pl.id].displayName), true);                          // the shooter is the player the sentence names
      eq(at(out, r, 'home'), teamOfPlayer[pl.id] === homeId ? 1 : 0);              // the side is the shooter's own team in the box score
    });
  }
  check("every field of every shot agrees with ESPN: period, clock, x, y, made (by the sentence), points, type, shooter id and name, the shooter's side (by the box score)", fields > 0 && bad === 0 && threes > 0, `${fields} fields over ${total} shots, ${bad} differ; ${threes} sentences say "three point"`);

  const seqs = fin.shots.map(r => at(fin, r, 'seq')), inversions = seqs.filter((v, i) => i && v < seqs[i - 1]).length;
  check("the order is ESPN's order of play, which is not the order of its sequence numbers", inversions > 0 && seqs.join() === witness(FINAL).map(p => Number(p.sequenceNumber)).join(), `${inversions} places in ${seqs.length} shots where a later shot carries a lower number`);

  check('a whole finished game fits the byte budget in one reply', fin.shots.length === witness(FINAL).length && fin.more === false && fin.from === 0 && JSON.stringify(fin).length <= LIVE_SHOTS_MAX_BYTES, `${fin.shots.length} shots, ${JSON.stringify(fin).length} bytes against a ${LIVE_SHOTS_MAX_BYTES} budget`);

  const ph = clone(LIVE), target = ph.plays.find(p => p.shootingPlay && !isFreeThrow(p)), ftCoord = LIVE.plays.find(p => p.shootingPlay && isFreeThrow(p)).coordinate;
  target.coordinate = clone(ftCoord); const gone = ph.plays.filter(p => p.shootingPlay && !isFreeThrow(p))[1]; delete gone.coordinate;
  const po = liveShotsFrom(ph, '1', 0, NOW);
  check("a field goal carrying ESPN's placeholder coordinate, or none, is served with x and y null", po.shots.length === live.shots.length && [0, 1].every(i => at(po, po.shots[i], 'x') === null && at(po, po.shots[i], 'y') === null) && at(po, po.shots[2], 'x') !== null && Math.abs(ftCoord.x) > 1e6,
    `2 shots of ${po.shots.length}; the placeholder is x ${ftCoord.x}, y ${ftCoord.y}, taken from a real free throw`);

  const big = clone(FINAL), base = FINAL.plays; big.plays = [];
  for (let r = 0; r < 4; r++) for (const p of base) big.plays.push({ ...clone(p), id: p.id + 'x' + r, sequenceNumber: String(Number(p.sequenceNumber) + r * 10000) });
  const want = witness(big).map(p => Number(p.sequenceNumber));
  const pages = []; let from = 0, guard = 0, tablesSame = true, allFit = true;
  for (;;) {
    const pg = liveShotsFrom(big, '1', from, NOW); pages.push(pg);
    if (JSON.stringify(pg).length > LIVE_SHOTS_MAX_BYTES) allFit = false;
    if (JSON.stringify(pg.types) !== JSON.stringify(pages[0].types) || JSON.stringify(pg.players) !== JSON.stringify(pages[0].players)) tablesSame = false;
    if (!pg.more || ++guard > 50) break;
    from = pg.from + pg.shots.length;
  }
  const got = pages.flatMap(pg => pg.shots.map(r => at(pg, r, 'seq')));
  check('an oversize feed is cut at the byte budget from the newest end, says `more`, and its pages hold every shot once in order with the same tables',
    pages.length > 1 && pages[0].more === true && pages.at(-1).more === false && allFit && tablesSame && got.join() === want.join() && pages.every(pg => pg.shotsInFeed === want.length) && pages[0].from === 0 && at(pages[0], pages[0].shots[0], 'seq') === want[0],
    `${want.length} shots in ${pages.length} pages of ${pages.map(pg => pg.shots.length).join(', ')}; largest page ${Math.max(...pages.map(pg => JSON.stringify(pg).length))} bytes against ${LIVE_SHOTS_MAX_BYTES}`);

  const mid = liveShotsFrom(LIVE, '1', 100, NOW), past = liveShotsFrom(LIVE, '1', 9999, NOW);
  check('`from` skips that many shots; past the end it answers none, not an error', mid.from === 100 && mid.shots.length === live.shots.length - 100 && at(mid, mid.shots[0], 'seq') === at(live, live.shots[100], 'seq') && mid.shotsInFeed === live.shotsInFeed &&
    past.shots.length === 0 && past.more === false && past.from === live.shots.length && past.shotsInFeed === live.shots.length, `from=100 and from=9999 of ${live.shots.length}`);

  const pre = liveShotsFrom(PRE, '401910226', 0, NOW);
  check('a game not started answers with no shots, no tables and no newest play', pre.state === 'pre' && pre.status === 'STATUS_SCHEDULED' && pre.shots.length === 0 && pre.shotsInFeed === 0 && pre.more === false && pre.latest === null && pre.types.length === 0 && pre.players.length === 0 && pre.away.abbr === 'SA' && pre.home.abbr === 'CHA' && pre.away.score === null,
    '1 real pre-game summary: no plays key, no box score players');

  const odd = clone(LIVE), w0 = odd.plays.filter(p => p.shootingPlay && !isFreeThrow(p));
  const stranger = w0[0].participants[0].athlete.id; for (const t of odd.boxscore.players) for (const g of t.statistics) g.athletes = g.athletes.filter(a => a.athlete.id !== stranger);
  delete w0[1].participants; w0[2].team = { id: '999999' };
  const oo = liveShotsFrom(odd, '1', 0, NOW);
  check('a shooter missing from the box score has a null name; a shot naming nobody has a null shooter; a team that is neither side has a null side',
    oo.shots.length === live.shots.length && oo.players[at(oo, oo.shots[0], 'shooter')].id === stranger && oo.players[at(oo, oo.shots[0], 'shooter')].name === null && at(oo, oo.shots[1], 'shooter') === null && at(oo, oo.shots[2], 'home') === null && at(oo, oo.shots[3], 'home') !== null, '3 shots, 1 case each');

  let used = 0, unused = 0; for (const out of [live, fin]) { const t = new Set(out.shots.map(r => at(out, r, 'type'))), p = new Set(out.shots.map(r => at(out, r, 'shooter'))); used += t.size + p.size; unused += out.types.length - t.size + out.players.length - p.size; }
  check('the type and player tables hold exactly the entries the shots point to, each once', unused === 0 && used > 0 && [live, fin].every(o => new Set(o.types).size === o.types.length && new Set(o.players.map(p => p.id)).size === o.players.length), `${used} entries over 2 games, ${unused} unused`);
  return rows;
}

const MUTANTS = [
  ['free throws served', "!/^Free Throw/i.test(p.type?.text ?? '')", 'true'],
  ['any play with a coordinate is a shot', 'plays.filter(p => p?.shootingPlay && ', 'plays.filter(p => p?.coordinate && '],
  ['the placeholder coordinate is passed through', 'Math.abs(v) <= COORD_LIMIT ? v : null', 'Math.abs(v) <= COORD_LIMIT ? v : v'],
  ['x and y swapped', 'coord(p.coordinate?.x), coord(p.coordinate?.y)', 'coord(p.coordinate?.y), coord(p.coordinate?.x)'],
  ['made inverted', 'p.scoringPlay ? 1 : 0', 'p.scoringPlay ? 0 : 1'],
  ['sides inverted', "c.homeAway === 'home' ? 1 : c.homeAway === 'away' ? 0 : null", "c.homeAway === 'home' ? 0 : c.homeAway === 'away' ? 1 : null"],
  ['shots sorted by sequence number', 'const rows = fgs.map(p => {', 'const rows = fgs.slice().sort((a, b) => Number(a.sequenceNumber) - Number(b.sequenceNumber)).map(p => {'],
  ['the shooter is the second player named', 'p.participants?.[0]?.athlete?.id', 'p.participants?.[1]?.athlete?.id'],
  ['byte budget never enforced', 'if (n <= 1 || JSON.stringify(out).length <= LIVE_SHOTS_MAX_BYTES) break;', 'break;'],
  ['`more` never says so', 'more: start + n < rows.length', 'more: false'],
  ['`from` ignored', 'shots: rows.slice(start, start + n)', 'shots: rows.slice(0, n)'],
  ['an oversize feed loses its oldest shots', 'shots: rows.slice(start, start + n)', 'shots: rows.slice(rows.length - n)'],
  ['the newest play is the newest shot', 'const newest = plays.length ? plays[plays.length - 1] : null;', 'const newest = fgs.length ? fgs[fgs.length - 1] : null;'],
  ['points read from the points scored', 'p.pointsAttempted ?? null', 'p.scoreValue ?? null'],
  ['the long name served', 'a.athlete.shortName ?? null', 'a.athlete.displayName ?? null'],
  ['every shot points at the first type', 'index(types, typeAt, p.type.text, p.type.text)', '(index(types, typeAt, p.type.text, p.type.text), 0)'],
  ['score left a string', "c.score === undefined ? null : Number(c.score)", 'c.score === undefined ? null : c.score'],
  ['`from` past the end not clamped', 'const start = Math.min(from, rows.length);', 'const start = from;'],
  ['period read from the game clock', 'Number(p.sequenceNumber), p.period?.number ?? null', 'Number(p.sequenceNumber), st.period ?? null'],
  ['the tables hold every play type', 'const newest = plays.length ?', 'for (const p of plays) if (p?.type?.text) index(types, typeAt, p.type.text, p.type.text);\n    const newest = plays.length ?'],
];

const report = rows => { for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  [${r.covered}]`); const f = rows.filter(r => !r.ok).length; console.log(`${rows.length - f} of ${rows.length} checks passed`); return f; };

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
  const tmp = path.join(os.tmpdir(), `nba-live-shots-mutant-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(tmp, mutated);
  let rows, failed, threw = null;
  try { rows = await checks(tmp); failed = rows.filter(r => !r.ok); } catch (e) { threw = e.message; rows = []; failed = [{ name: 'a check threw' }]; } // a mutant that makes a check throw is caught, and says so
  finally { fs.unlinkSync(tmp); }
  console.log(`${failed.length ? 'CAUGHT    ' : 'NOT CAUGHT'}  ${name}  (${threw ? 'a check threw: ' + threw.slice(0, 70) : failed.length + ' of ' + rows.length + ' checks red: ' + failed.map(f => rows.indexOf(f) + 1).join(',')})`);
  if (!failed.length) notCaught++;
}
console.log(`${MUTANTS.length - notCaught} of ${MUTANTS.length} mutants caught; every anchor unique and applied`);
process.exit(notCaught ? 1 : 0);
