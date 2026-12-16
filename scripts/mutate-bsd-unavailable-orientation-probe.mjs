#!/usr/bin/env node
/**
 * mutate-bsd-unavailable-orientation-probe.mjs: the self-test of scripts/bsd-unavailable-orientation-probe.mjs has to be able to fail (Rule 90).
 *
 * Each mutation breaks one thing the probe asserts, in a copy of the script, and runs that copy's `--self-test`. The mutation counts as CAUGHT only if the
 * self-test exits non-zero. Every anchor must occur exactly once in the source and the mutation must change it: a mutation that did not apply would report the
 * clean script's pass as a miss, and this script stops on it instead (Rule 90's corollary).
 *
 *   node scripts/mutate-bsd-unavailable-orientation-probe.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'bsd-unavailable-orientation-probe.mjs');
const source = fs.readFileSync(SRC, 'utf8');

const SEEN = "v = seenOwn && seenOther ? 'both' : seenOwn ? 'agree' : seenOther ? 'contradict' : 'undetermined'";

// [name, anchor, replacement]
const mutations = [
  // the thresholds, stated up front
  ['threshold: ten documents become nine', 'export const MIN_DOCS = 10', 'export const MIN_DOCS = 9'],
  ['threshold: five agreeing entries become four', 'export const MIN_AGREE = 5', 'export const MIN_AGREE = 4'],
  ['threshold: two a side become one', 'export const MIN_AGREE_PER_SIDE = 2', 'export const MIN_AGREE_PER_SIDE = 1'],
  // the list rows
  ['finishedRows: an event listed twice is counted twice', 'if (id == null || seen.has(str(id))) continue', 'if (id == null) continue'],
  ['finishedRows: an unfinished event is usable', "if (String(r.status ?? '').toLowerCase() !== 'finished') continue", 'if (false) continue'],
  ['finishedRows: a row with no team id is usable', 'if (r.home_team_id == null || r.away_team_id == null) { noTeamIds++; continue }', 'if (false) { noTeamIds++; continue }'],
  ['finishedRows: a row with no team id is not counted', 'if (r.home_team_id == null || r.away_team_id == null) { noTeamIds++; continue }', 'if (r.home_team_id == null || r.away_team_id == null) { continue }'],
  ['finishedRows: the two teams are exchanged', 'home: r.home_team_id, away: r.away_team_id, date', 'home: r.away_team_id, away: r.home_team_id, date'],
  // the sample
  ['pickLeagues: documents per team is the event count', 'perTeam: (g.events.length * 2) / g.teams.size', 'perTeam: g.events.length'],
  ['pickLeagues: the leagues are ranked worst first', 'b.perTeam - a.perTeam ||', 'a.perTeam - b.perTeam ||'],
  ['pickLeagues: the league cut is one', '.slice(0, n)', '.slice(0, 1)'],
  ['pickLeagues: the away team is not counted as a team', 'g.teams.add(str(e.home))\n    g.teams.add(str(e.away))', 'g.teams.add(str(e.home))\n    g.teams.add(str(e.home))'],
  ['pickDocs: the cap is not applied', 'if (sample.length >= docs) break', 'if (false) break'],
  ['pickDocs: the oldest events come first', '(a.date < b.date ? 1 : a.date > b.date ? -1 :', '(a.date < b.date ? -1 : a.date > b.date ? 1 :'],
  // the evidence
  ['squads: the bench is not read', '...(Array.isArray(side.substitutes) ? side.substitutes : [])', '...[]'],
  ['squads: the XI is not read', '...(Array.isArray(side.players) ? side.players : [])', '...[]'],
  ['squads: the event a player was seen in is not recorded', 'set.add(str(d.eventId))', "set.add('x')"],
  ['orientationOf: a missing team id is not named', "if (h == null || a == null) return 'missing'", 'if (false) return \'missing\''],
  ['orientationOf: agreement does not compare the away team', 'if (str(h) === str(ev.home) && str(a) === str(ev.away)) return \'agree\'', 'if (str(h) === str(ev.home)) return \'agree\''],
  ['orientationOf: swapped does not compare the away team', 'if (str(h) === str(ev.away) && str(a) === str(ev.home)) return \'swapped\'', 'if (str(h) === str(ev.away)) return \'swapped\''],
  ['judge: a document with no container is read', "if (!ev || !up || typeof up !== 'object' || Array.isArray(up)) continue", 'if (!ev) continue'],
  ['judge: a side that is not a list is read', 'if (!Array.isArray(list)) continue', 'if (false) continue'],
  ['judge: the swap does not exchange the entry\'s own team', 'const own = swap ? ev[opposite(s)] : ev[s]', 'const own = ev[s]'],
  ['judge: the swap does not exchange the other team', 'const other = swap ? ev[s] : ev[opposite(s)]', 'const other = ev[opposite(s)]'],
  ['judge: an entry that is not an object is read', "if (p == null || typeof p !== 'object' || p.id == null) withoutPlayerId++", 'if (p.id == null) withoutPlayerId++'],
  ['judge: an entry with no id is not counted as such', 'withoutPlayerId++\n        else {', 'void 0\n        else {'],
  ['judge: the entry\'s own document is evidence', '.some((e) => e !== str(d.eventId))', '.some(() => true)'],
  ['judge: seen for both teams is an agreement', "v = seenOwn && seenOther ? 'both' :", "v = seenOwn && seenOther ? 'agree' :"],
  ['judge: seen for the other team is an agreement', "seenOwn ? 'agree' : seenOther ? 'contradict' : 'undetermined'", "seenOwn ? 'agree' : seenOther ? 'agree' : 'undetermined'"],
  ['judge: the verdict words are exchanged', "seenOwn ? 'agree' : seenOther ? 'contradict'", "seenOwn ? 'contradict' : seenOther ? 'agree'"],
  ['judge: every entry is undetermined', SEEN, "v = 'undetermined'"],
  ['judge: the per-side tally is the home one', 'bySide[s][v]++', 'bySide.home[v]++'],
  ['judge: the artifact carries the player', 'perEntry.push({ eventId: d.eventId, side: s, verdict: v })', 'perEntry.push({ eventId: d.eventId, side: s, verdict: v, who: p })'],
  // the verdict
  ['verdictOf: a contradiction does not refute', "if (orient.swapped + orient.other > 0 || j.total.contradict > 0) return 'REFUTED'", "if (orient.swapped + orient.other > 0) return 'REFUTED'"],
  ['verdictOf: a swapped or foreign lineups document does not refute', "if (orient.swapped + orient.other > 0 || j.total.contradict > 0) return 'REFUTED'", "if (j.total.contradict > 0) return 'REFUTED'"],
  ['verdictOf: the document count is not required', 'docs >= MIN_DOCS && orient.agree === docs &&', 'orient.agree === docs &&'],
  ['verdictOf: every document need not agree', 'orient.agree === docs && j.total.agree >= MIN_AGREE', 'j.total.agree >= MIN_AGREE'],
  ['verdictOf: the agreement count is not required', 'j.total.agree >= MIN_AGREE &&', 'true &&'],
  ['verdictOf: the home side need not have evidence', 'j.bySide.home.agree >= MIN_AGREE_PER_SIDE &&', 'true &&'],
  ['verdictOf: the away side need not have evidence', 'j.bySide.away.agree >= MIN_AGREE_PER_SIDE', 'true'],
  // the run
  ['live: a plan over the budget is made', 'if (planned > budget) throw', 'if (planned > budget + 1000) throw'],
  ['live: the control is not in the plan', 'const planned = days.length + docs + 1', 'const planned = days.length + docs'],
  ['live: the days are one more than asked', 'dayList(now, back, 0)', 'dayList(now, back, 1)'],
  ['live: the lineups are read from the detail path', '`/api/v2/events/${e.id}/lineups/`', '`/api/v2/events/${e.id}/`'],
  ['live: the negative control asks for a real event', "'/api/v2/events/999999999/lineups/'", "'/api/v2/events/5000/lineups/'"],
  ['live: the negative control is not checked', 'if (neg.status === 200)', 'if (false)'],
  ['live: the positive control is not checked', 'if (!perDoc.some((p) => p.status === 200 && p.aboutThisEvent))', 'if (false)'],
  ['live: any answer is about the event asked', 'str(r.body.event_id) === str(e.id)', 'true'],
  ['live: an answer about another event is not reported', 'if (aboutOther > 0)', 'if (false)'],
  ['live: an answer about another event is read', 'if (about) read.push({ eventId: e.id, body: r.body })', 'if (answered) read.push({ eventId: e.id, body: r.body })'],
  ['live: an answer about another event has an orientation', 'orientation: about ? orientationOf(r.body, e) : null', 'orientation: orientationOf(r.body, e)'],
  ['live: the orientations are not counted', 'for (const p of perDoc) if (p.orientation) orient[p.orientation]++', 'void perDoc'],
  ['live: the swapped judgement is not swapped', 'judgeFn(read, evs, { swap: true })', 'judgeFn(read, evs, { swap: false })'],
  ['live: the swap control is not checked', 'if (!swapHeld)', 'if (false)'],
  ['live: an empty sample is not a failure', 'if (sample.length === 0)', 'if (false)'],
  ['live: UNMEASURED is not a failure', "if (verdict === 'UNMEASURED') failures.push(", "if (false) failures.push("],
  ['live: a list that does not answer is not reported', 'else failures.push(`the events list for', 'else void (`the events list for'],
  ['swapHolds: contradictions need not equal agreements', 'sw.total.contradict === j.total.agree && ', ''],
  ['swapHolds: agreements need not equal contradictions', 'sw.total.agree === j.total.contradict && ', ''],
  ['swapHolds: the both count need not be unchanged', 'sw.total.both === j.total.both && ', ''],
  ['swapHolds: the undetermined count need not be unchanged', ' && sw.total.undetermined === j.total.undetermined', ''],
  // what is printed
  ['coverage: the calls are printed without the budget', '${client.calls} calls of the budget ${budget}', '${client.calls} calls'],
  ['coverage: the documents are printed without the asked denominator', 'documents read ${read.length} of ${sample.length} asked', 'documents read ${read.length}'],
  ['coverage: every entry is called determined', '${j.entries - j.total.undetermined - j.total.both} determined', '${j.entries} determined'],
  ['coverage: the unseen entries are not counted', '${j.total.undetermined} never seen elsewhere', '0 never seen elsewhere'],
  ['report: the verdict is not printed', 'p(`VERDICT: ${o.verdict}', 'p(`V: ${o.verdict}'],
  ['exitCode: a failed run exits 0', 'export const exitCode = (o) => (o.failures.length ? 1 : 0)', 'export const exitCode = (o) => 0'],
  ['intArg: any number is accepted', 'if (!Number.isInteger(n) || n < 0 || n > 100) throw new Error', 'if (false) throw new Error'],
];

const withRealImports = (text) => {
  let out = text;
  for (const f of ['bsd-gio-fields-probe.mjs', 'bsd-unavailable-values-probe.mjs']) {
    const from = `from './${f}'`;
    if (out.split(from).length - 1 !== 1) { console.error(`IMPORT NOT FOUND ONCE: ${from}`); process.exit(2); }
    out = out.replace(from, () => `from '${pathToFileURL(path.join(here, f)).href}'`);
  }
  return out;
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-bsd-orient-'));
let caught = 0;
const missed = [];
try {
  for (const [name, anchor, replacement] of mutations) {
    const hits = source.split(anchor).length - 1;
    if (hits !== 1) {
      console.error(`ANCHOR NOT UNIQUE (${hits} matches): ${name}`);
      process.exit(2);
    }
    const mutated = source.replace(anchor, () => replacement);
    if (mutated === source) {
      console.error(`MUTATION DID NOT APPLY: ${name}`);
      process.exit(2);
    }
    // The copy lives in a temp directory, not beside the real scripts; its relative imports are pointed at the real files by absolute URL.
    const file = path.join(dir, 'm.mjs');
    fs.writeFileSync(file, withRealImports(mutated));
    const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: 120000 });
    const isCaught = r.status !== 0;
    if (isCaught) caught++;
    else missed.push(name);
    console.log(`${isCaught ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`${caught} of ${mutations.length} mutations caught`);
if (missed.length) {
  console.error(`NOT CAUGHT: ${missed.join('; ')}`);
  process.exit(1);
}
