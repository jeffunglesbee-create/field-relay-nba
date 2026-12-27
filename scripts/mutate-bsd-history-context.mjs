#!/usr/bin/env node
// Mutation harness for scripts/check-bsd-history-context.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy of src/context-assembler.js (in a temp directory; the tracked
// file is never written) run through the check with --source, and must turn it red. The harness distrusts itself first: every anchor must occur exactly once in the source,
// every mutant must differ from the source, and the unmodified copy and a comment-only copy must pass with at least MIN_ASSERTIONS assertions.
//
// EQUIVALENT (not mutated, with the reason): dropping the `!prior.length` early return (the empty `sections` check below it returns the same empty string); the `LIMIT 4` in the
// SQL (the stub answers whatever rows it is given, so the limit is a D1 matter this check cannot see); the xG-phase and substitution-impact summaries (the check does not feed them
// the inputs they need, and they are not part of this CC-CMD).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 14;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-bsd-history-context.mjs');
const src = fs.readFileSync(path.join(root, 'src/context-assembler.js'), 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const TAIL = "a${_xgA.toFixed(2)}`;\n                }\n                // No shotmap.json fallback:";
const MUTANTS = [
  M('the shotmap.json fallback is restored (read and used)', TAIL,
    "a${_xgA.toFixed(2)}`;\n                } else {\n                    const _smO = await env.FIELD_DATA.get(`bsd/wc26/${match.bsd_event_id}/shotmap.json`);\n                    if (_smO) { const _sm = await _smO.json(); const _shots = _sm?.shots || []; if (_shots.length) shotSummary = `${_shots.length} shots, ${_shots.filter(s=>s.on_target).length} OT, xG ${_shots.reduce((a,s)=>a+Number(s.xg),0).toFixed(2)}`; }\n                }\n                // No shotmap.json fallback:"),
  M('the shotmap.json fallback is restored (read, result ignored)', TAIL,
    "a${_xgA.toFixed(2)}`;\n                } else {\n                    await env.FIELD_DATA.get(`bsd/wc26/${match.bsd_event_id}/shotmap.json`);\n                }\n                // No shotmap.json fallback:"),
  M('a momentum.json read is put back', '// No momentum.json fallback:', "await env.FIELD_DATA.get(`bsd/wc26/${match.bsd_event_id}/momentum.json`);\n                // No momentum.json fallback:"),
  M('the home xG is the away sum', 'const _xgH   = _last?.cum_home ?? _bySide.home.xg;', 'const _xgH   = _last?.cum_home ?? _bySide.away.xg;'),
  M('the disagreeing shot counts are left out', "${_counts ? `${_counts}, ` : ''}", ''),
  M('the score handed over is turned round', 'pastMatchShots(_wcShots, match.home_score, match.away_score)', 'pastMatchShots(_wcShots, match.away_score, match.home_score)'),
  M('the momentum peak is the smallest swing', 'Math.abs(e.v||0) > Math.abs(b.v||0) ? e : b', 'Math.abs(e.v||0) < Math.abs(b.v||0) ? e : b'),
  M('possession is the away share', 'const _hPct = Math.round(_hPass / (_hPass + _aPass) * 100);', 'const _hPct = Math.round(_aPass / (_hPass + _aPass) * 100);'),
  M('fouls count the home side only', '+ (_bsdStats?.stats?.away?.fouls || 0);', '+ 0;'),
  M('the incidents read is dropped', "const _incR = await env.FIELD_DATA.get(\n                    `bsd/wc26/${match.bsd_event_id}/incidents.json`);", 'const _incR = null;'),
  M('a club match runs the function', "if (game.sport !== 'wc26' && game.sport !== 'soccer') return '';", ''),
  M('the section table runs the builder for the Premier League too', "{ id: 'bsd_history', priority: 7, budget: 200, builder: buildBSDHistoryContext,\n      sports: ['wc26'] },", "{ id: 'bsd_history', priority: 7, budget: 200, builder: buildBSDHistoryContext,\n      sports: ['wc26', 'epl'] },"),
  M('the line drops the score', 'const parts = [`vs ${opponent} (${scoreline})`];', 'const parts = [`vs ${opponent}`];'),
  M('the team label is the other side', '? match.home : match.away;', '? match.away : match.home;'),
  M('no R2 binding is not a reason to return', "if (!env?.FIELD_DATA || !env?.WC2026_DB) return '';", "if (!env?.WC2026_DB) return '';"),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-history-context-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const MUT = path.join(TMP, 'context-assembler.mutant.js');
function runWith(text) {
  fs.writeFileSync(MUT, text);
  const r = spawnSync(process.execPath, [CHECK, '--source', MUT, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
const clean = runWith(src);
const m = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 300)}`); }
const comment = runWith(`${src}\n// harmless\n`);
if (comment.status !== 0) { bad++; problems.push('CONTROL a comment-only change turned the check red'); }
let caught = 0;
for (const mu of MUTANTS) {
  const count = src.split(mu.anchor).length - 1;
  if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times, not once`); process.exit(2); }
  const at = src.indexOf(mu.anchor);
  const mutated = src.slice(0, at) + mu.replacement + src.slice(at + mu.anchor.length);
  if (mutated === src) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = runWith(mutated);
  const failed = (/^FAIL\s+(.*)$/m.exec(r.out) || [])[1] || '';
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}\n           by: ${failed.slice(0, 110)}`); }
  else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught; controls ${clean.status === 0 && comment.status === 0 ? 'ok' : 'FAILED'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
