#!/usr/bin/env node
// Rule 90 for scripts/check-espn-summary-allow-list.mjs.
//
// M1 is the one that matters: it restores the allow-list exactly as it shipped
// (no hyphen in the league class) and must turn the college routes red.
// The rest widen the pattern in the ways a hyphen edit could go wrong.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const CHECK = 'scripts/check-espn-summary-allow-list.mjs';
const FILE = 'src/index.js';
const sh = (c, a, t = 120000) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: t });

// Restore is by bytes read before the first mutation, not by `git checkout`, so the
// harness works on a tree whose fix is not yet committed and never reverts it.
const ORIGINAL = fs.readFileSync(FILE);
const restore = () => fs.writeFileSync(FILE, ORIGINAL);

const LINE = "    return /^\\/sports\\/[a-z]+\\/[a-z0-9.-]+\\/summary$/.test(path.split('?')[0]);";
const mk = (re, tail = "path.split('?')[0]") => `    return ${re}.test(${tail});`;
const MUTATIONS = [
  { name: 'M1  the old pattern returns — no hyphen in the league class',
    replace: mk('/^\\/sports\\/[a-z]+\\/[a-z0-9.]+\\/summary$/'),
    expect: 'C college football summary is allowed' },
  { name: 'M2  the end anchor is dropped, so a longer tail passes',
    replace: mk('/^\\/sports\\/[a-z]+\\/[a-z0-9.-]+\\/summary/'),
    expect: 'D a tail that only starts with summary is refused' },
  { name: 'M3  the start anchor is dropped, so a prefix passes',
    replace: mk('/\\/sports\\/[a-z]+\\/[a-z0-9.-]+\\/summary$/'),
    expect: 'D a prefix before /sports is refused' },
  { name: 'M4  the league class admits a slash, so extra segments pass',
    replace: mk('/^\\/sports\\/[a-z]+\\/[a-z0-9.\\/-]+\\/summary$/'),
    expect: 'D an extra path segment is refused' },
  { name: 'M5  the query string is no longer stripped before the test',
    replace: mk('/^\\/sports\\/[a-z]+\\/[a-z0-9.-]+\\/summary$/', 'path'),
    expect: 'B the query string is ignored' },
  { name: 'M6  the league class admits uppercase',
    replace: mk('/^\\/sports\\/[a-z]+\\/[a-zA-Z0-9.-]+\\/summary$/'),
    expect: 'D an uppercase league is refused' },
  { name: 'M7  the sport class gains the hyphen too',
    replace: mk('/^\\/sports\\/[a-z-]+\\/[a-z0-9.-]+\\/summary$/'),
    expect: 'D a sport segment with a hyphen is refused' },
  { name: 'M8  the league class may be empty',
    replace: mk('/^\\/sports\\/[a-z]+\\/[a-z0-9.-]*\\/summary$/'),
    expect: 'D an empty league segment is refused' },
  { name: 'M9  the league segment becomes optional',
    replace: mk('/^\\/sports\\/[a-z]+(\\/[a-z0-9.-]+)?\\/summary$/'),
    expect: 'D a missing league segment is refused' },
  { name: 'M10 every path is allowed',
    replace: '    return true;',
    expect: 'D a tail other than summary is refused' },
];

let bad = 0;
for (const m of MUTATIONS) {
  const before = ORIGINAL.toString('utf8');
  const hits = before.split(LINE).length - 1;
  if (hits !== 1) {
    bad++; console.error(`  ANCHOR  ${m.name}\n          anchor occurs ${hits} time(s) in ${FILE}, expected 1.`
                       + ` NOTHING WAS MUTATED — harness defect, not a result.`);
    continue;
  }
  if (m.replace === LINE) { bad++; console.error(`  NOOP  ${m.name} — the replacement equals the anchor`); continue; }
  fs.writeFileSync(FILE, before.replace(LINE, () => m.replace));
  if (fs.readFileSync(FILE, 'utf8').includes(LINE) || !fs.readFileSync(FILE, 'utf8').includes(m.replace)) {
    bad++; console.error(`  NOTAPPLIED  ${m.name}`); restore(); continue;
  }

  let out = '', code = 0;
  try { out = sh('node', [CHECK], 30000); }
  catch (e) { code = e.status ?? 1; out = `${e.stdout || ''}${e.stderr || ''}`; }
  restore();

  if (code === 0) { bad++; console.error(`  NOT CAUGHT  ${m.name}\n          the check still passed.`); }
  else if (!(out.match(/^FAIL {2}.*$/gm) || []).some(l => l.includes(m.expect))) {
    bad++; console.error(`  WRONG REASON  ${m.name}\n          failed, but no FAIL line mentioned "${m.expect}". Output:\n${out.slice(0, 900)}`);
  } else {
    const n = (out.match(/^FAIL {2}/gm) || []).length;
    console.log(`  caught  ${m.name}\n          by "${m.expect}" (${n} assertion(s) went red)`);
  }
}

if (!fs.readFileSync(FILE).equals(ORIGINAL)) { console.error(`FAIL — ${FILE} is not byte-identical to what it was before the run`); process.exit(1); }
console.log(`\nran ${MUTATIONS.length} mutation(s) against ${CHECK}; each asserted its anchor unique`
          + ` and its effect present before the verdict`);
if (bad) { console.error(`FAIL — ${bad} mutation(s) not caught or not applied.`); process.exit(1); }
console.log('PASS');
