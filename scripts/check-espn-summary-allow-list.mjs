#!/usr/bin/env node
// docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md, item 6: the relay's
// /espn-summary allow-list must admit the college league slugs.
//
// MEASURED 2026-12-04 (live relay, probe_relay_route): both
//   /espn-summary/sports/football/college-football/summary?event=401869535
//   /espn-summary/sports/basketball/mens-college-basketball/summary?event=401926079
// answered 403 "ESPN Summary path not allowed", and the NFL control answered 200.
// espnSummaryAllowed() matched the league segment against [a-z0-9.]+, which has
// no hyphen, while its sibling espnStandingsAllowed() matches [a-z0-9.-]+.
//
// This runs the REAL function: it is cut out of src/index.js by name and
// evaluated, so the check cannot drift from the source it guards. If the
// function cannot be found the check fails; it never passes on an empty read.
//
//   node scripts/check-espn-summary-allow-list.mjs
import { readFileSync } from 'node:fs';

const SRC = process.env.ALLOW_LIST_SRC || 'src/index.js';
let checked = 0, failed = 0;
const ok = (name, cond) => { checked++; if (!cond) failed++; console.log(`${cond ? 'ok  ' : 'FAIL'}  ${name}`); };

const text = readFileSync(SRC, 'utf8');
const start = text.indexOf('function espnSummaryAllowed(path) {');
ok('A the function is present in the source exactly once',
   start >= 0 && text.indexOf('function espnSummaryAllowed(path) {', start + 1) < 0);
// A top-level function in this file closes with a brace at column 0.
const end = start >= 0 ? text.indexOf('\n}\n', start) : -1;
ok('A and it ends where a top-level function ends', end > start);
if (failed) { console.log(`\nchecked ${checked} assertion(s); ${failed} FAILED`); process.exit(1); }

const allowed = new Function(`${text.slice(start, end + 2)}\nreturn espnSummaryAllowed;`)();
const yes = (p) => allowed(p) === true;
const no = (p) => allowed(p) === false;

// The shapes the relay already serves, which must keep working.
ok('B NFL summary is allowed', yes('/sports/football/nfl/summary'));
ok('B NBA summary is allowed', yes('/sports/basketball/nba/summary'));
ok('B an English Premier League summary is allowed', yes('/sports/soccer/eng.1/summary'));
ok('B the query string is ignored', yes('/sports/football/nfl/summary?event=401772510'));

// The two routes field-tonight's college Last-5 and series blocks read.
ok('C college football summary is allowed', yes('/sports/football/college-football/summary'));
ok('C college football summary with its event query is allowed', yes('/sports/football/college-football/summary?event=401869535'));
ok("C men's college basketball summary is allowed", yes('/sports/basketball/mens-college-basketball/summary'));
ok("C men's college basketball summary with its event query is allowed", yes('/sports/basketball/mens-college-basketball/summary?event=401926079'));

// Widening a character class must not widen the shape.
ok('D an extra path segment is refused', no('/sports/football/college-football/extra/summary'));
ok('D a missing league segment is refused', no('/sports/football/summary'));
ok('D a tail other than summary is refused', no('/sports/football/college-football/scoreboard'));
ok('D a tail that only starts with summary is refused', no('/sports/football/college-football/summaryx'));
ok('D an uppercase league is refused', no('/sports/football/College-Football/summary'));
ok('D a sport segment with a hyphen is refused', no('/sports/foot-ball/nfl/summary'));
ok('D a path not under /sports is refused', no('/other/football/nfl/summary'));
ok('D a prefix before /sports is refused', no('/x/sports/football/nfl/summary'));
ok('D an empty league segment is refused', no('/sports/football//summary'));

console.log(`\nchecked ${checked} assertion(s); ${failed} FAILED`);
process.exit(failed ? 1 : 0);
