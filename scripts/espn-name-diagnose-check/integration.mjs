// Offline integration check of scripts/espn-name-diagnose.mjs: runs each --part against scripts/espn-name-diagnose-check/stub.cjs
// (canned ESPN and relay bodies, no network) and asserts the request counts, the printed denominators and the red exit.
// usage: node scripts/espn-name-diagnose-check/integration.mjs [dir holding espn-name-diagnose.mjs and espn-string-form-probe.mjs]
// With no argument it checks the scripts in this repo (about 75 s: the script's own request spacing is real).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const here = path.dirname(new URL(import.meta.url).pathname);
const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(here, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-int-'));
let bad = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + label + (cond ? '' : ' ' + (extra || ''))); if (!cond) bad++; };
function run(part, mode) {
  const log = path.join(tmp, 'stub-' + part + '-' + mode + '.log'); fs.writeFileSync(log, '');
  const r = spawnSync('node', ['--require', path.join(here, 'stub.cjs'), path.join(dir, 'espn-name-diagnose.mjs'), '--part=' + part],
    { encoding: 'utf8', env: { ...process.env, STUB_MODE: mode, STUB_LOG: log }, timeout: 170000 });
  const urls = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
  let json = null;
  const i = r.stdout.indexOf('### PART');
  if (i >= 0) { try { json = JSON.parse(r.stdout.slice(r.stdout.indexOf('{', i))); } catch (e) { json = null; } }
  return { status: r.status, stderr: r.stderr, json, urls };
}
const u = run('uefa', 'ok');
ok('uefa: exit 0, 84 requests, all to the three UEFA scoreboards', u.status === 0 && u.urls.length === 84 && u.urls.every(x => /uefa\.(champions|europa|europa\.conf)\/scoreboard\?dates=\d{8}$/.test(x)), `status ${u.status} urls ${u.urls.length}`);
ok('uefa: 168 names, 84 with a non-ASCII initial, denominators printed', u.json && u.json.totals.names === 168 && u.json.totals.nonAsciiInitial === 84 && /168 player-name strings from 84 of 84 UEFA events \(84 of 84 requests answered 200/.test(u.json.coverage), JSON.stringify(u.json && u.json.coverage));
ok('the script source sets no Origin or Referer header', !/['"](Origin|Referer)['"]\s*:/.test(fs.readFileSync(path.join(dir, 'espn-name-diagnose.mjs'), 'utf8')));
const f = run('uefa', 'fail503');
ok('uefa: 503s turn the run red (exit 2, RED on stderr, 84 not ok)', f.status === 2 && /RED: 84 request/.test(f.stderr) && f.json && /84 not ok/.test(f.json.requests), `status ${f.status} ${f.stderr.slice(0, 120)}`);
const s = run('summary', 'ok');
ok('summary: 41 scoreboard days + 12 summaries = 53 requests', s.status === 0 && s.urls.length === 53 && s.json && s.json.requests.startsWith('53 (53 answered 200'), `status ${s.status} urls ${s.urls.length}`);
ok('summary: 24 goal/card strings, 12 decomposed, substitution ignored, 12 of 12 with keyEvents', s.json && s.json.totals.strings === 24 && s.json.totals.nonNFC === 12 && s.json.summariesWithKeyEvents === 12 && s.json.summariesRead === '12 of 12', JSON.stringify(s.json && s.json.totals));
const i = run('ids', 'ok');
ok('ids: 1 relay shotmap + 1 team list + 2 rosters = 4 requests, event 8346', i.status === 0 && i.urls.length === 4 && i.urls[0].endsWith('/bsd/events/8346/shotmap'), `status ${i.status} urls ${JSON.stringify(i.urls)}`);
ok('ids: both BSD ids found by id, both table variants present after fold, initials agree', i.json && i.json.bsd.ids.every(x => x.inEvent.length === 1) && i.json.espn.matches.every(m => m.variantPresentExactlyAfterFold === true && m.espnSurnameHitCount === 2 * 1 && m.espnSurnameHits[0].initialsAgreeWithBsdName === 'consistent'), JSON.stringify(i.json && i.json.espn.matches));
const m = run('unmatched', 'ok');
ok('unmatched: 8 pools x (1 team list + 2 rosters) = 24 requests, no fallback (rosters hold 17 athletes)', m.status === 0 && m.urls.length === 24, `status ${m.status} urls ${m.urls.length}`);
const v = m.json ? Object.fromEntries(m.json.names.map(n => [n.bsdName, n.verdict])) : {};
ok('unmatched: A. Dønnum is the strong-fold class', v['A. Dønnum'] === 'EXACT_AFTER_STRONG_FOLD', JSON.stringify(v));
ok('unmatched: J. Russell Rowe is the compound-surname class, E. Edwards Jr the suffix class', v['J. Russell Rowe'] === 'ESPN_LASTNAME_IS_ONE_TOKEN_OF_BSD_SURNAME' && v['E. Edwards Jr'] === 'BSD_SUFFIX_DROPPED_BY_ESPN', JSON.stringify(v));
ok('unmatched: a name with no near athlete is NOT_IN_ANY_POOL, and 17 of 17 are searched', v['D. Munie'] === 'NOT_IN_ANY_POOL' && m.json && m.json.names.length === 17 && /^17 of 17 names searched/.test(m.json.coverage), JSON.stringify(v['D. Munie']));
const felipe = m.json ? m.json.names.find(n => n.bsdName === 'P. Felipe') : null;
ok('unmatched: P. Felipe (eng.2) is found only in the esp.1 pool, as ONLY_IN_ANOTHER_POOL, with 0 own-pool hits',
  felipe && felipe.ownPoolHits === 0 && felipe.verdict === 'ONLY_IN_ANOTHER_POOL:BSD_SURNAME_IS_A_TOKEN_RUN_IN_ESPN_FULLNAME' && felipe.otherPoolTop.length === 1 && felipe.otherPoolTop[0].id === '950', JSON.stringify(felipe));
const donnum = m.json ? m.json.names.find(n => n.bsdName === 'A. Dønnum') : null;
ok('unmatched: an athlete already in the own pool is not reported again from the other pools (A. Dønnum, other-pool hits 0)', donnum && donnum.ownPoolHits >= 1 && donnum.otherPoolTop.length === 0, JSON.stringify(donnum));
ok('unmatched: no other name picks up the esp.1-only athlete', m.json && m.json.names.filter(n => n.bsdName !== 'P. Felipe').every(n => !n.otherPoolTop.some(h => h.id === '950')), JSON.stringify(m.json && m.json.names.filter(n => n.otherPoolTop.some(h => h.id === '950')).map(n => n.bsdName)));
console.log(bad ? `integration FAILED (${bad})` : 'integration passed');
process.exit(bad ? 1 : 0);
