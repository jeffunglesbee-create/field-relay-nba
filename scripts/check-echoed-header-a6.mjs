#!/usr/bin/env node
// Ask A6 (CC-CMD-2026-08-23-finality-dimension, finding F7): the prompt header the model echoes at the top of a
// brief ("FIELD GAME BRIEF", a matchup line, sometimes a status line, a blank line) comes out of the text that is
// stored or served. This runs the REAL stripEchoedHeader and the REAL stripMarkdown (its source text is cut out of
// src/index.js and compiled, so it is the shipped function and not a copy of it) over verbatim excerpts of stored
// `briefs` rows (field-archive, D1, read 2026-12-17; the row id is printed beside each), and over controls.
//
// A control is NOT a stored row and says so. The two refusals below ARE stored rows: they contain the phrase and
// are not an echoed header, so they must come out unchanged.
//
// WHAT THIS DOES NOT SHOW (printed as the coverage line, Rule 91): twelve excerpts, not a rate. How many stored rows
// carry the header (404), their shapes (1 to 3 lines, at most 140 characters, a blank line after every one) and
// their sources were counted by SQL and are in the comment above stripEchoedHeader in src/journalism-quality.js.
// The wiring that lives inside large functions of src/index.js (the two pre-game validators) is asserted from the
// source text, which proves the call is there and not that it runs.
//
// Flags (used by scripts/mutate-echoed-header-a6.mjs, which runs this against broken copies):
//   --quality <journalism-quality.js>   --index <index.js>   --fail-fast
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const FAIL_FAST = argv.includes('--fail-fast');
const q = await import(pathToFileURL(path.resolve(flag('--quality') || 'src/journalism-quality.js')).href);
const { stripEchoedHeader } = q;
const { validatePreGameBrief } = await import(pathToFileURL(path.resolve('src/pre-game-batch.js')).href);
const indexSrc = fs.readFileSync(path.resolve(flag('--index') || 'src/index.js'), 'utf8');

let fail = 0, passed = 0;
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok   ${name}`); return; }
  fail++; console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  if (FAIL_FAST) { console.log(`\n${fail} failed`); process.exit(1); }
};
const show = (x) => JSON.stringify(x);
const safe = (fn) => { try { return fn(); } catch (e) { return `THREW ${e && e.message}`; } };

// The shipped stripMarkdown: from `function stripMarkdown(s) {` to the first line that is exactly `}`.
const at = indexSrc.indexOf('function stripMarkdown(s) {');
const end = at < 0 ? -1 : indexSrc.indexOf('\n}\n', at);
if (at < 0 || end < 0) { console.log('FAIL could not cut stripMarkdown out of the index file'); process.exit(1); }
const stripMarkdown = new Function('jqStripEchoedHeader', `${indexSrc.slice(at, end + 2)}\nreturn stripMarkdown;`)(stripEchoedHeader);

console.log('echoed prompt header (ask A6): stored-row excerpts through the real functions');

// ── Stored rows. `block` is the header block as stored (up to the blank line), `prose` the stored text after the
//    blank line, both verbatim; the text under test is block + blank line + prose, the shape every stored row has.
const ROWS = [
  ['one line, pipe-separated',      'game_live_efl league two_401881224', 'FIELD GAME BRIEF | Newport @ Crawley | Full Time',
   "Four goals in 86 minutes ended this League Two draw: Crawley's K. Cameron scored twice this match—at 2' and again later—while Newport's O. Aderoju and J. Crole each netted once thi"],
  ['colon, then a venue line',      'pre_game_CFB_2026-12-13_e401874407', 'FIELD GAME BRIEF: App State @ MTSU\nMyrtle Beach Bowl | Brooks Stadium, SC | ESPN',
   "Roman Gagliano threw 24 touchdown passes this season against just 6 interceptions, but App State's defense held opponents to 3.3 passing touchdowns "],
  ['three lines',                   'pre_game_CFB_2026-12-13_e401874410', 'FIELD GAME BRIEF\nToledo @ GA Southern\nCure Bowl | ESPN',
   "Both offenses this season generated 22 touchdown passes—John Alan Richter for Toledo and Max Johnson for Georgia Southern—while completing over 280 attempts each. Toledo arrives 4-1 on the road this seaso"],
  ['header and matchup',            'game_live_nba_401910132', 'FIELD GAME BRIEF\nHawks @ Nuggets',
   "Jamal Murray's 25.6 PPG this season leads Denver at home, where the Nuggets sit 5-4, against an Atlanta team riding a 9-5 road record. DraftKings favors Denver by 4.5 points with a 234.5 total. Ni"],
  ['matchup with a league (the owner\'s screenshot)', 'pre_game_UEFA Europa Conference League_2026-12-17_e401915731', 'FIELD GAME BRIEF\nGetafe @ Ajax | UEFA Europa Conference League',
   "Getafe's 2-1 record this season held up against Ajax's 3-0 start as the visitors won 2-1 at Johan Cruijff Arena. Ajax's Arokodare received a red card in the 5th minut"],
  ['matchup and a status line',     'pre_game_UEFA Europa Conference League_2026-12-17_e401915624', 'FIELD GAME BRIEF\nKairat Almaty @ FC Twente\nFinal: 1-0 | Paramount+',
   "Kairat Almaty's elimination from Conference League play came via Kamil Kurowski's 12th-minute goal at De Grolsch Veste. FC Twente's 4-0-2 record this season secur"],
  ['header only',                   'pre_game_UEFA Europa Conference League_2026-12-17_e401915729', 'FIELD GAME BRIEF',
   "Ismail Adel scored three times through 76 minutes—twice in the first half and once from the penalty spot in the second—as Nordsjælland defeated KuPS Kuopio 5-1 this season in the Conference League league phase. T"],
  ['mixed case, matchup',           'pre_game_UEFA Europa Conference League_2026-12-17_e401915730', 'FIELD Game Brief\nHajduk Split @ Midtjylland',
   "A scoreless draw at MCH Arena eliminates Hajduk Split from the Conference League despite holding 7 points through 6 games this season. Midtjylland advances to the knockout phase playoff"],
  ['mixed case, header only',       'pre_game_EFL League Two_2026-12-17_e401881214', 'FIELD Game Brief',
   "Salford City's second-place promotion bid took a dent at Mornflake Stadium when Crewe equalized from the penalty spot in the 90th+2nd minute. Will Aimson's 38th-minute opener looked sufficient for the away side, "],
  ['mixed case, colon, one line',   'game_live_mls_401938810', 'FIELD Game Brief: St. Louis @ Vancouver',
   "Brian White's 7th-minute strike for Vancouver holds through 15 minutes at BC Place, where the Whitecaps lead 1-0 against St. Louis tonight on Apple TV. DraftKings has Vancouver at -195, wit"],
  ['a period inside the block ("St.")', 'game_live_cfb_401856703', 'FIELD Game Brief\nMissouri @ Mississippi St. | SEC Network',
   "Both teams enter undefeated at 3-0 this season, but Missouri leads 24-17 late in the third quarter at Davis Wade Stadium. The visitor's ability to sustain drives while Mis"],
  ['not a team game (golf)',        'game_live_pga tour_401824815', 'FIELD GAME BRIEF\nInternational vs. USA | PGA Tour | In Progress | NBC',
   "USA leads 16.5–12.5 through the competition. The home side has built its advantage through consistent scoring across multiple pairings, maintaining separation "],
];
for (const [shape, id, block, prose] of ROWS) {
  const text = `${block}\n\n${prose}`;
  const tag = `[${shape} @ ${id}]`;
  const out = safe(() => stripEchoedHeader(text));
  check(`${tag} the header block comes off and the stored prose is what is left`, out === prose, `got ${show(typeof out === 'string' ? out.slice(0, 90) : out)}`);
  const sm = safe(() => stripMarkdown(text));
  check(`${tag} the shipped stripMarkdown does the same`, sm === prose.trim(), `got ${show(typeof sm === 'string' ? sm.slice(0, 90) : sm)}`);
  check(`${tag} running it again changes nothing`, safe(() => stripEchoedHeader(out)) === out);
}

// ── Two stored refusals: they contain the phrase, they are not an echoed header, and they come out unchanged.
const REFUSALS = [
  ['game_live_cfb_401874301', `I cannot write this FIELD Game Brief because the matchup details are incomplete. The teams, date, time, and game specifics all show "TBD," which prevents me from identifying the actual competitors or finding verifiable statistics `],
  ['game_live_nba_401910108', `I appreciate the detailed instructions, but I need to flag a critical issue with the source data provided:\n\nThe game brief requests NBA game data for Heat @ Bulls, but the game data contains Giannis Antetokounmpo as the leading sc`],
];
for (const [id, text] of REFUSALS) {
  check(`[stored refusal @ ${id}] is left alone by the strip`, safe(() => stripEchoedHeader(text)) === text);
  check(`[stored refusal @ ${id}] is left alone by stripMarkdown`, safe(() => stripMarkdown(text)) === text.trim());
}

// ── Controls: synthetic, NOT stored rows. Each is a shape the strip must NOT touch, or a wrapper it must see through.
const CONTROLS = [
  ['prose that begins with the word Field', 'Field goals decided it as Tennessee beat Vanderbilt 19-17.'],
  ['the phrase in the middle of a paragraph', 'Kansas won. FIELD GAME BRIEF\n\nA second paragraph follows.'],
  ['a header with no blank line after it (a shape not seen in 404 rows)', "FIELD GAME BRIEF\nHawks @ Nuggets\nJamal Murray's 25.6 PPG leads Denver at home."],
  ['a block of five lines (the stored maximum is three)', 'FIELD GAME BRIEF\nA @ B\nC\nD\nE\n\nThe prose.'],
  ['a block over 200 characters (the stored maximum is 140)', `FIELD GAME BRIEF | ${'x'.repeat(190)}\n\nThe prose.`],
  ['FIELD GAME BRIEFING is not the header', 'FIELD GAME BRIEFING SESSION\n\nThe prose.'],
  ['leading whitespace and no header', '  \nKansas won 3-1 at home.'],
  ['CRLF line endings (NOT HANDLED: no stored row has a carriage return)', 'FIELD GAME BRIEF\r\nHawks @ Nuggets\r\n\r\nThe prose.'],
];
for (const [name, text] of CONTROLS) {
  check(`[control, not a stored row: ${name}] comes out unchanged`, safe(() => stripEchoedHeader(text)) === text, `got ${show(safe(() => stripEchoedHeader(text)))}`);
}
const spaced = safe(() => stripEchoedHeader('FIELD GAME BRIEF\nHawks @ Nuggets\n\n\n\nJamal Murray leads Denver.'));
check('[control, not a stored row: extra blank lines after the header] the prose starts at the first word', spaced === 'Jamal Murray leads Denver.', show(spaced));
const lead = safe(() => stripEchoedHeader('\n\nFIELD GAME BRIEF\n\nThe prose.'));
check('[control, not a stored row: blank lines before the header] still stripped', lead === 'The prose.', show(lead));
check('[control, not a stored row: not a string] null, undefined and a number come back as they were',
  safe(() => stripEchoedHeader(null)) === null && safe(() => stripEchoedHeader(undefined)) === undefined && safe(() => stripEchoedHeader(42)) === 42);
const hashed = safe(() => stripMarkdown('# FIELD GAME BRIEF\nHawks @ Nuggets\n\nThe prose.'));
check('[control, not a stored row: a markdown header wraps it] "# FIELD GAME BRIEF" is unwrapped, then stripped', hashed === 'The prose.', show(hashed));
const bolded = safe(() => stripMarkdown('**FIELD GAME BRIEF**\nHawks @ Nuggets\n\nThe prose.'));
check('[control, not a stored row: bold wraps it] "**FIELD GAME BRIEF**" is unwrapped, then stripped', bolded === 'The prose.', show(bolded));
check('[control, not a stored row: empty input] stripMarkdown still returns empty and null as they were',
  safe(() => stripMarkdown('')) === '' && safe(() => stripMarkdown(null)) === null);

// ── The pre-game validators judge the text that will be stored. validatePreGameBrief's "names neither team"
//    gate can be passed by the header alone (it names both teams), so a validator that sees the header lets a brief
//    through whose stored prose names neither.
const HEADED = 'FIELD GAME BRIEF\nHawks @ Nuggets\n\nA tight one at Ball Arena tonight with a total of 234.5.';
const ctx = { label: 'NBA', home: 'Nuggets', away: 'Hawks', gameLine: '', banned: [] };
const before = safe(() => validatePreGameBrief(HEADED, ctx));
const after = safe(() => validatePreGameBrief(stripEchoedHeader(HEADED), ctx));
check('[control, not a stored row: prose that names neither team] the HEADER alone satisfies the validator (the hole)', before && before.ok === true, show(before));
check('[control, not a stored row: prose that names neither team] after the strip the validator refuses it', after && after.ok === false && after.reason === 'names neither team', show(after));

// ── Wiring in src/index.js, from the source text.
check('index.js imports the strip as jqStripEchoedHeader from journalism-quality', /\n\s*stripEchoedHeader as jqStripEchoedHeader,/.test(indexSrc));
const calls = [...indexSrc.matchAll(/validatePreGameBrief\(/g)].length;
const stripped = [...indexSrc.matchAll(/validatePreGameBrief\(jqStripEchoedHeader\(/g)].length;
check(`every validatePreGameBrief call judges the stripped text (${stripped} of ${calls})`, calls === 2 && stripped === calls, `calls ${calls}, stripped ${stripped}`);

const callers = [...indexSrc.matchAll(/stripMarkdown\(/g)].length - 1;
console.log(`\ncoverage: ${ROWS.length} stored-row excerpts across ${new Set(ROWS.map((r) => r[0])).size} header shapes and ${REFUSALS.length} stored refusals, ${CONTROLS.length + 7} labelled controls; stripMarkdown has ${callers} callers in src/index.js (not enumerated here) and 2 pre-game validator calls (asserted from source text). Not covered: the 3 narrative_context rows (kv_capture, not a game brief), rows already stored (forward only), CRLF. Not a rate: see the comment above stripEchoedHeader.`);
console.log(fail ? `\n${fail} failed` : `\nok ${passed} assertions`);
if (!fail) console.log('PASS: the echoed header comes off the stored shapes, the shipped stripMarkdown does it, and what is not a header is left alone.');
process.exit(fail ? 1 : 0);
