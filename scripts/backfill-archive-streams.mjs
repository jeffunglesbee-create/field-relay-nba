#!/usr/bin/env node
/**
 * backfill-archive-streams.mjs — fill a BLANK `streams` on past archive rows, and ACCOUNT FOR every row it could not fill.
 * docs/CC-CMD-2026-12-18-archive-streams-gap.md, Task 3 (owner: "if a row can't be filled then a separate source must be used and accounted for in the build").
 *
 * EVERY null-streams row in the window gets exactly one disposition, and the dispositions sum to the rows asked (the run fails if they do not). The source chain, in order:
 *   1. espn-board    ESPN's scoreboard for the row's day or the next lists the event: its `broadcasts` names, joined as the pre-game seed joins them.
 *   2. espn-summary  the event is NOT on the board: ESPN's per-event summary, asked by the row's ESPN id (NHL and a few others; whether it answers is measured by the dry run, not assumed).
 *   2c. cfl-fixtures the CFL's own fixtures list (echo.pims.cfl.ca/api/seasons/75/fixtures, the API src/index.js already reads for /cfl/fixtures): MEASURED 2026-12-19, every one of the 53 CFL archive rows has a
 *                    fixture whose `genius.id` equals the row's `espn_event_id` (an exact id, no name matching) and every one carries `broadcasting_options`, a list of strings. The list states NO territory
 *                    (it holds Canadian and US networks together); it is stored as the vendor gave it, the way the ESPN rows store theirs.
 *   2b. nhl-landing  a row whose id starts `nhl_` carries NHL's OWN game id in `espn_event_id` (39 rows, measured 2026-12-18; ESPN does not know it): NHL's landing document
 *                    (`api-web.nhle.com/v1/gamecenter/<id>/landing`, the one src/gio-nhl.js reads), its `tvBroadcasts` entries for the US territory.
 *   4. bundle-key    (ONLY with --decode-bundle-keys; off by default, see below) a row holding `resolveBundle:<KEY>` (the CLIENT's bundle key, written into 98 archive rows in May 2026, 70 regular and 28 postseason; none after 2026-05-31) that no sourced tier could
 *                    replace: the key NAMES the network FIELD's own table gave that game (EPL_PEACOCK, NBA_ESPN, WNBA_USA ...), decoded by the exact table BUNDLE_KEY_LABELS. A token is a PLACEHOLDER,
 *                    never data, so it counts as blank for the guard; a sourced listing replaces it first, and for every token row a source also lists the run records whether the decoded label is among the
 *                    listed names (counts per key), which is the test of the table before it is relied on.
 *   3. bsd           a row with a BSD event id (soccer) that ESPN could not fill: the relay's own GET /bsd/events/:id/broadcasts, US-territory rows only (the route states territory and the caller filters,
 *                    docs/CC-CMD-2026-10-10-bsd-broadcasts-territory.md); a row whose listing states no US territory is NOT filled.
 *   A row no source can fill is `unfillable:<reason>` and carries the NAME of the source that could be wired next (NEXT_SOURCE), never a silent null. Unscored rows with no ESPN id (the
 *   second CC-CMD's rows) are `heldBack`, not filled: a broadcast on a game that was never played is a value on a row that should not exist.
 *
 * WRITE: `UPDATE <table> SET streams = ? WHERE id = ? AND (streams IS NULL OR TRIM(streams) = '')` through the relay's /d1/execute (the runner reads ESPN, which answers this Worker with 403 on
 * some hosts; the existing runner-writes pattern, docs/CC-CMD-2026-10-14-espn-host-flip.md). The guard is in the SQL: a row that has a value is never replaced; first write wins. DRY RUN is the
 * default; --apply writes.
 *
 * The artifact holds ids, counts and dispositions, never a broadcaster name (Rule 45). Coverage is printed (Rule 91).
 *
 * Usage: node scripts/backfill-archive-streams.mjs --self-test
 *        RELAY_SHARED_SECRET=... node scripts/backfill-archive-streams.mjs [--from D] [--to D] [--apply]     (runner only)
 */
import fs from 'node:fs';
import { normalizeRows } from './archive-coverage-census.mjs';
import { ESPN_LABELS, eventsById, nextDay, competitionOf } from './archive-streams-probe.mjs';
import { streamsFromBroadcasts, BLANK_STREAMS } from '../src/archive-streams.js';

const RELAY_BASE = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';

/** Labels asked of ESPN's scoreboard that the relay's own walk does not carry. The slugs are ESPN's public ones, NOT verified against this relay; a wrong one shows up in the dry run as `espn-event-not-found`. */
export const EXTRA_ESPN_LABELS = {
  'FIFA World Cup': ['soccer', 'fifa.world'], 'UEFA Champions League': ['soccer', 'uefa.champions'], 'UEFA Europa League': ['soccer', 'uefa.europa'], 'UEFA Europa Conference League': ['soccer', 'uefa.europa.conf'],
  // added 2026-12-19 from the candidate list in docs/CC-CMD-2026-12-18-archive-streams-alternate-sources.md; whether ESPN lists a broadcast for them is MEASURED by the dry run, not assumed
  'AFL': ['australian-football', 'afl'], 'CFB': ['football', 'college-football', 'groups=80'],
};
export const ALL_ESPN_LABELS = { ...ESPN_LABELS, ...EXTRA_ESPN_LABELS };

/** The source that could fill what this run could not, by label, and the CC-CMD or doc that holds it. 'none identified' is a statement, not a default. */
export const NEXT_SOURCE = {
  'EFL League One': { source: 'Roku Golazo listings', ref: 'field-tonight docs/CC-CMD-2026-12-01-efl-streaming-listings.md' },
  'EFL League Two': { source: 'Roku Golazo listings', ref: 'field-tonight docs/CC-CMD-2026-12-01-efl-streaming-listings.md' },
  'EFL Trophy': { source: 'Roku Golazo listings', ref: 'field-tonight docs/CC-CMD-2026-12-01-efl-streaming-listings.md' },
  'EFL Championship': { source: 'Roku Golazo listings', ref: 'field-tonight docs/CC-CMD-2026-12-01-efl-streaming-listings.md' },
  'EFL Cup': { source: 'Roku Golazo listings', ref: 'field-tonight docs/CC-CMD-2026-12-01-efl-streaming-listings.md' },
  'MLB': { source: "MLB's statsapi schedule (broadcasts)", ref: 'field-tonight picks-reconstruct-v2 (derives a verdict, stores no name)' },
  'NHL': { source: "NHL's landing document (tier 2b) needs NHL's own game id; these rows carry ESPN's, so there is no id to ask it with", ref: 'docs/CC-CMD-2026-12-18-archive-streams-alternate-sources.md' },
  'NBA': { source: "UNTESTED candidate: the NBA's own schedule document, if it lists broadcasters per game", ref: 'docs/CC-CMD-2026-12-18-archive-streams-alternate-sources.md' },
  'AFL': { source: 'UNTESTED candidate: aflapi, which the relay already reads, if it lists broadcasters', ref: 'docs/CC-CMD-2026-12-18-archive-streams-alternate-sources.md' },
  'CFL': { source: "the CFL's own fixtures list (tier 2c, MEASURED: 53 of 53 rows matched by genius id)", ref: 'docs/CC-CMD-2026-12-18-archive-streams-alternate-sources.md' },
  'MLS': { source: 'none identified', ref: 'docs/CC-CMD-2026-12-18-mls-unscored-slate-rows.md (the unscored rows)' },
  'golf': { source: 'none needed: an individual-competitor event, never a pick', ref: 'field-tonight NotAContest' },
  'PGA Tour': { source: 'none needed: an individual-competitor event, never a pick', ref: 'field-tonight NotAContest' },
};
export const NO_SOURCE = { source: 'none identified', ref: 'docs/CC-CMD-2026-12-18-archive-streams-alternate-sources.md' };

/** The placeholder the client wrote where a listing belonged (docs/CC-CMD-2026-12-18-archive-streams-gap.md section 5, measured 2026-12-19): never data, so a blank for every guard here. */
export const PLACEHOLDER_PREFIX = 'resolveBundle:';
export const isPlaceholder = (s) => typeof s === 'string' && s.startsWith(PLACEHOLDER_PREFIX);
export const BLANK_OR_PLACEHOLDER = `(${BLANK_STREAMS} OR streams LIKE '${PLACEHOLDER_PREFIX}%')`;

/** What each bundle key found in the archive names, as the network FIELD's own client table gave the game (jubilant-bassoon src/legacy/field.js: BUNDLE_CHIP_MAP for NBA_ESPN, NBA_ABC, NBA_NBC, NHL_TNT, NHL_ESPN,
 *  NHL_ABC, EPL_PEACOCK, EPL_NBC; the others by the key's own words and that file's bundle comments: "EPL on USA Network cable", "ION Fri doubleheaders", "MLS: Apple TV exclusive", "Ligue 1: beIN Sports",
 *  "La Liga: ESPN+"). Spelled as Scout's own registry spells the outlet where it lists one. Exact keys, no pattern (Rule 50). 'IPL' has no network in that table and is NOT in this one. */
export const BUNDLE_KEY_LABELS = {
  EPL_NBC: 'NBC', EPL_PEACOCK: 'Peacock', EPL_USA: 'USA Net', LALIGA: 'ESPN+', LIGUE_1: 'beIn Sports', MLB_ESPN: 'ESPN', MLS_SOCCER: 'Apple TV',
  WNBA_CBS: 'CBS', WNBA_ION: 'ION', WNBA_NBC: 'NBC', WNBA_NBCSN: 'NBCSN', WNBA_PRIME: 'Prime Video', WNBA_USA: 'USA Net',
  NBA_ABC: 'ABC', NBA_ESPN: 'ESPN', NBA_NBC: 'NBC', NHL_ABC: 'ABC', NHL_ESPN: 'ESPN', NHL_TNT: 'TNT',
};

/** The label a placeholder decodes to, or null (not a placeholder, or a key this table does not hold). Pure. */
export const bundleKeyLabel = (streams) => {
  if (!isPlaceholder(streams)) return null;
  const key = streams.slice(PLACEHOLDER_PREFIX.length).trim();
  return Object.prototype.hasOwnProperty.call(BUNDLE_KEY_LABELS, key) ? BUNDLE_KEY_LABELS[key] : null;
};

/** Whether a decoded label is among the names a source lists (case-insensitive, exact). Pure. */
export const labelAgrees = (label, listedNames) => typeof label === 'string' && (Array.isArray(listedNames) ? listedNames : []).some((n) => typeof n === 'string' && n.trim().toLowerCase() === label.toLowerCase());

/** ESPN's `broadcasts` names for a competition, exactly the seed's `(comp.broadcasts || []).map(b => b.names || []).flat()`. Pure. */
export const seedNames = (comp) => (comp?.broadcasts || []).map((b) => b.names || []).flat();

/** Names from ESPN's per-event summary. The shape is read defensively (probe it with the dry run): `header.competitions[0].broadcasts` as { names } or { media: { shortName } }, or a top-level `broadcasts`. Pure. */
export const summaryNames = (body) => {
  const lists = [body?.header?.competitions?.[0]?.broadcasts, body?.broadcasts, body?.competitions?.[0]?.broadcasts].filter(Array.isArray);
  const names = [];
  for (const list of lists) for (const b of list) { if (Array.isArray(b?.names)) names.push(...b.names); else if (b?.media?.shortName) names.push(b.media.shortName); }
  return names;
};

/** The rows of BSD's broadcast body: the body itself when it is an array, its `results` when that is an array, otherwise null. null is NOT an empty list: a body of an unknown shape is a failed read, never "no listing". Pure. */
export const bsdRowsOf = (body) => (Array.isArray(body) ? body : (Array.isArray(body?.results) ? body.results : null));

/** NHL's landing document: the US network names, or null when the document does not carry `tvBroadcasts` at all (a failed read, NOT "no listing"; [] means it carried the list and no US entry). The same
 *  reading as src/gio-nhl.js extractStreams (countryCode 'US', non-blank network). Pure. */
export const nhlLandingNames = (landing) => {
  if (!Array.isArray(landing?.tvBroadcasts)) return null;
  const names = [];
  for (const b of landing.tvBroadcasts) if (b?.countryCode === 'US' && typeof b.network === 'string' && b.network.trim() && !names.includes(b.network.trim())) names.push(b.network.trim());
  return names;
};

/** Whether BSD's answer holds fewer rows than it says exist: the relay forwards ONE page (at most 50 rows) and states `count`. A listing read from a truncated page can miss the local feed that makes a game
 *  findable, so a game whose US names come from one is NOT filled (a subset can turn "local available" into "national only"). Pure. */
export const bsdTruncated = (body, rows, completeHeader) => completeHeader === 'false' || (Number.isFinite(body?.count) && Array.isArray(rows) && body.count > rows.length);

/** Whether a stored value written from a truncated page can be extended to the full listing without replacing anything true: it is non-empty, every name in it is in the full list, and the full list is longer. Pure. */
export const extendable = (current, fullNames) => {
  const cur = String(current ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (cur.length === 0) return false;
  const full = new Set(fullNames);
  return cur.every((n) => full.has(n)) && fullNames.length > cur.length;
};

/** The CFL fixtures indexed by `genius.id` (as a string), each with its `broadcasting_options` strings; a fixture with no genius id is not indexed. Pure. */
export const cflIndex = (fixtures) => {
  const m = new Map();
  for (const f of Array.isArray(fixtures) ? fixtures : []) {
    const id = f?.genius?.id;
    if (id === undefined || id === null) continue;
    m.set(String(id), Array.isArray(f.broadcasting_options) ? f.broadcasting_options.filter((x) => typeof x === 'string') : []);
  }
  return m;
};

/** US-territory channel names from BSD's broadcast rows, de-duplicated in first-seen order; and the territory-stated rate. A row with no stated territory is never counted as US. Pure. */
export const bsdUsNames = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  const stated = list.filter((r) => typeof r?.country_code === 'string' && r.country_code.trim() !== '').length;
  const names = [];
  for (const r of list) if (r?.country_code === 'US' && typeof r.channel_name === 'string' && r.channel_name.trim() && !names.includes(r.channel_name.trim())) names.push(r.channel_name.trim());
  return { names, stated, total: list.length };
};

/** The reason a row is `unfillable`, from what the chain learned. Pure. `learned`: { placeholder, bundleKnown, cflTried, cflFailed, cflFound, bsdTruncated, nhlTried, nhlFailed, espnLabel, hasEspnId, boardFound, boardListed, summaryTried, summaryNames, bsdTried, bsdUs, bsdStated, bsdTotal, bsdFailed }. */
export const unfillableReason = (learned) => {
  if (learned.placeholder && !learned.bundleKnown) return 'placeholder-token-has-no-network';
  if (learned.placeholder) return 'placeholder-kept-no-sourced-listing';
  if (learned.cflTried && learned.cflFailed) return 'cfl-fixtures-unreadable';
  if (learned.cflTried && !learned.cflFound) return 'cfl-fixture-not-found';
  if (learned.cflTried) return 'cfl-fixture-lists-none';
  if (learned.nhlFailed) return 'nhl-landing-failed';
  if (learned.nhlTried && !learned.bsdTried) return 'nhl-landing-lists-no-us-network';
  if (learned.bsdFailed) return 'bsd-upstream-failed';
  if (learned.bsdTried && learned.bsdTruncated) return 'bsd-first-page-only';
  if (!learned.espnLabel && !learned.bsdTried) return 'no-source-for-this-label';
  if (learned.espnLabel && !learned.hasEspnId && !learned.bsdTried) return 'no-espn-id';
  if (learned.bsdTried && learned.bsdTotal === 0) return learned.boardFound ? 'espn-lists-none-and-bsd-has-no-listing' : 'espn-event-not-found-and-bsd-has-no-listing';
  if (learned.bsdTried && learned.bsdStated === 0) return 'bsd-states-no-territory';
  if (learned.bsdTried) return 'espn-lists-none-and-bsd-lists-no-us-channel';
  if (learned.boardFound) return 'espn-lists-none';
  return learned.summaryTried ? 'espn-event-not-found-board-or-summary' : 'espn-event-not-found';
};

/** The disposition of one row, given what the chain found. `value` is the text to store or null. Pure. */
export const disposition = ({ value, tier, learned, heldBack, apply, changes }) => {
  if (heldBack) return { kind: 'heldBack', detail: 'unscored-no-espn-id' };
  if (value === null) return { kind: 'unfillable', detail: unfillableReason(learned) };
  if (!apply) return { kind: 'would-fill', detail: tier };
  return changes === 1 ? { kind: 'filled', detail: tier } : { kind: 'already-had-value', detail: tier };
};

/** The rows an accounting leaves without a value (unfillable or held back), summed with a loop over counts this script itself wrote, so no absent field is coerced to a number. Pure. */
export const leftOf = (byDisposition) => {
  let n = 0;
  for (const [k, count] of Object.entries(byDisposition)) if (k.startsWith('unfillable:') || k.startsWith('heldBack:')) n += count;
  return n;
};

/** The accounting: counts per label per `kind:detail`, the total, and whether it sums to the rows asked. `rows`: [{ label, disp }]. Pure. */
export const account = (rows, asked) => {
  const perLabel = {};
  for (const { label, disp } of rows) {
    const t = (perLabel[label] ??= { rows: 0, byDisposition: {} });
    t.rows++;
    const k = `${disp.kind}:${disp.detail}`;
    t.byDisposition[k] = (t.byDisposition[k] ?? 0) + 1;
  }
  const accounted = rows.length;
  return { perLabel, accounted, asked, sums: accounted === asked };
};

/** The next source named for every unfillable label in an accounting. Pure. */
export const nextSources = (acct) => Object.fromEntries(Object.entries(acct.perLabel)
  .filter(([, v]) => Object.keys(v.byDisposition).some((k) => k.startsWith('unfillable:') || k.startsWith('heldBack:')))
  .map(([label, v]) => [label, { ...(NEXT_SOURCE[label] ?? NO_SOURCE), rowsLeft: leftOf(v.byDisposition) }]));

const selfTest = () => {
  const bad = [];
  const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
  eq('the seed names, as the seed reads them', seedNames({ broadcasts: [{ names: ['A', 'B'] }, { names: ['C'] }] }), ['A', 'B', 'C']);
  eq('no broadcasts: no names', seedNames({}), []);
  eq('summary: header broadcasts with names', summaryNames({ header: { competitions: [{ broadcasts: [{ names: ['X'] }] }] } }), ['X']);
  eq('summary: header broadcasts with media.shortName', summaryNames({ header: { competitions: [{ broadcasts: [{ media: { shortName: 'Y' } }] }] } }), ['Y']);
  eq('summary: nothing listed', summaryNames({ header: { competitions: [{}] } }), []);
  eq('summary: a non-array is ignored', summaryNames({ broadcasts: 'x' }), []);
  eq('a page shorter than count is truncated', bsdTruncated({ count: 121, results: new Array(50) }, new Array(50)), true);
  eq('a whole page is not truncated', bsdTruncated({ count: 46, results: new Array(46) }, new Array(46)), false);
  eq('a bare array has no count and is not called truncated', bsdTruncated([1, 2], [1, 2]), false);
  eq('first-page-only is its own reason', unfillableReason({ espnLabel: true, hasEspnId: true, boardFound: true, bsdTried: true, bsdTotal: 50, bsdStated: 50, bsdTruncated: true }), 'bsd-first-page-only');
  eq('the route saying incomplete is truncated whatever the count', bsdTruncated({ count: 3, results: [1, 2, 3] }, [1, 2, 3], 'false'), true);
  eq('the route saying complete is not truncated', bsdTruncated({ count: 121, results: new Array(121) }, new Array(121), 'true'), false);
  eq('a placeholder decodes by its exact key', bundleKeyLabel('resolveBundle:EPL_PEACOCK'), 'Peacock');
  eq('a key the table does not hold decodes to nothing', bundleKeyLabel('resolveBundle:IPL'), null);
  eq('a real value is not a placeholder', bundleKeyLabel('Peacock'), null);
  eq('only a value that STARTS with the prefix is decoded (a string that merely ends in a key is not)', bundleKeyLabel('abcdefghijklmnEPL_NBC'), null);
  eq('the prefix alone is a placeholder with no key', bundleKeyLabel('resolveBundle:'), null);
  eq('an inherited property name is not a key', bundleKeyLabel('resolveBundle:constructor'), null);
  eq('isPlaceholder: the prefix', [isPlaceholder('resolveBundle:X'), isPlaceholder('resolveBundle'), isPlaceholder(null), isPlaceholder('ESPN')], [true, false, false, false]);
  eq('the guard treats a placeholder as blank and a value as not', [BLANK_OR_PLACEHOLDER.includes("streams LIKE 'resolveBundle:%'"), BLANK_OR_PLACEHOLDER.includes('streams IS NULL')], [true, true]);
  eq('a decoded label among the listed names, any case', labelAgrees('Peacock', ['NBC', 'peacock']), true);
  eq('a decoded label not among them', labelAgrees('Peacock', ['NBC']), false);
  eq('no label agrees with nothing', labelAgrees(null, ['NBC']), false);
  eq('every table entry is a non-empty string', Object.values(BUNDLE_KEY_LABELS).every((v) => typeof v === 'string' && v.trim() !== ''), true);
  eq('the table holds the 19 keys the archive carries besides IPL', Object.keys(BUNDLE_KEY_LABELS).length, 19);
  eq('a placeholder whose key is known but which no source listed is kept, with its own reason', unfillableReason({ placeholder: true, bundleKnown: true }), 'placeholder-kept-no-sourced-listing');
  eq('a placeholder with no network has its own reason', unfillableReason({ placeholder: true, bundleKnown: false }), 'placeholder-token-has-no-network');
  eq('a flag followed by another flag has no file', fileArgOf(['--repair-bsd', '--apply'], '--repair-bsd'), undefined);
  eq('a flag that is last has no file', fileArgOf(['--repair-bsd'], '--repair-bsd'), undefined);
  eq('a flag followed by a path has that path', fileArgOf(['--repair-bsd', 'x.json', '--apply'], '--repair-bsd'), 'x.json');
  eq('an absent flag has no file', fileArgOf(['--apply'], '--repair-bsd'), undefined);
  eq('same names: any order', sameNames('B, A', ['A', 'B']), true);
  eq('same names: a subset is not the same', sameNames('A', ['A', 'B']), false);
  eq('same names: an empty value is not complete', sameNames('', []), false);
  eq('extend: a strict subset of the full listing', extendable('A, B', ['A', 'B', 'C']), true);
  eq('extend: an equal listing is not extended', extendable('A, B', ['A', 'B']), false);
  eq('extend: a value with a name the full listing lacks is left alone', extendable('A, Z', ['A', 'B', 'C']), false);
  eq('extend: an empty value is not extended here (the fill handles blanks)', extendable('', ['A']), false);
  eq('CFL: indexed by genius id as a string, strings only', [...cflIndex([{ genius: { id: 13419675 }, broadcasting_options: ['A', 'B', 7] }, { genius: {}, broadcasting_options: ['X'] }, { broadcasting_options: ['Y'] }]).entries()], [['13419675', ['A', 'B']]]);
  eq('CFL: a fixture with no list is indexed with an empty list, not skipped', [...cflIndex([{ genius: { id: 1 } }]).entries()], [['1', []]]);
  eq('CFL: a non-array is no index', cflIndex(null).size, 0);
  eq('CFL: not found is its own reason', unfillableReason({ cflTried: true, cflFailed: false, cflFound: false }), 'cfl-fixture-not-found');
  eq('CFL: found with no list is its own reason', unfillableReason({ cflTried: true, cflFailed: false, cflFound: true }), 'cfl-fixture-lists-none');
  eq('CFL: an unreadable list is not "not found"', unfillableReason({ cflTried: true, cflFailed: true }), 'cfl-fixtures-unreadable');
  eq('a bare array is the rows', bsdRowsOf([1, 2]), [1, 2]);
  eq('results is the rows', bsdRowsOf({ results: [3] }), [3]);
  eq('an empty results is an empty list, not a failure', bsdRowsOf({ results: [] }), []);
  eq('an unknown shape is null, not an empty list', bsdRowsOf({ data: [1] }), null);
  eq('a null body is null', bsdRowsOf(null), null);
  eq('NHL landing: US networks only, in order, without duplicates', nhlLandingNames({ tvBroadcasts: [{ countryCode: 'US', network: 'ESPN' }, { countryCode: 'CA', network: 'SN' }, { countryCode: 'US', network: 'ESPN' }, { countryCode: 'US', network: 'TNT' }] }), ['ESPN', 'TNT']);
  eq('NHL landing: a list with no US entry is [], not null', nhlLandingNames({ tvBroadcasts: [{ countryCode: 'CA', network: 'SN' }] }), []);
  eq('NHL landing: a document without the list is null (a failed read)', nhlLandingNames({}), null);
  eq('NHL landing: a blank network is dropped', nhlLandingNames({ tvBroadcasts: [{ countryCode: 'US', network: '  ' }] }), []);
  const rows = [{ country_code: 'US', channel_name: 'CBS Sports Network' }, { country_code: 'GB', channel_name: 'Sky' }, { country_code: 'US', channel_name: 'CBS Sports Network' }, { country_code: null, channel_name: 'Mystery' }, { country_code: 'US', channel_name: 'Paramount+' }];
  eq('only US rows, de-duplicated, in order', bsdUsNames(rows).names, ['CBS Sports Network', 'Paramount+']);
  eq('a row with no stated territory is not US and not counted as stated', [bsdUsNames(rows).stated, bsdUsNames(rows).total], [4, 5]);
  eq('no rows', bsdUsNames(undefined), { names: [], stated: 0, total: 0 });
  eq('a blank channel name is dropped', bsdUsNames([{ country_code: 'US', channel_name: '  ' }]).names, []);
  const L = (o) => ({ espnLabel: true, hasEspnId: true, boardFound: true, boardListed: false, summaryTried: false, bsdTried: false, bsdTotal: 0, bsdStated: 0, bsdFailed: false, ...o });
  eq('a label ESPN is not asked of and no BSD id', unfillableReason(L({ espnLabel: false })), 'no-source-for-this-label');
  eq('no ESPN id and no BSD id', unfillableReason(L({ hasEspnId: false })), 'no-espn-id');
  eq('ESPN found the event and lists none', unfillableReason(L({})), 'espn-lists-none');
  eq('ESPN never found the event', unfillableReason(L({ boardFound: false })), 'espn-event-not-found');
  eq('ESPN never found the event, board and summary tried', unfillableReason(L({ boardFound: false, summaryTried: true })), 'espn-event-not-found-board-or-summary');
  eq('BSD has no listing', unfillableReason(L({ bsdTried: true })), 'espn-lists-none-and-bsd-has-no-listing');
  eq('BSD states no territory', unfillableReason(L({ bsdTried: true, bsdTotal: 3, bsdStated: 0 })), 'bsd-states-no-territory');
  eq('BSD lists channels but none in the US', unfillableReason(L({ bsdTried: true, bsdTotal: 3, bsdStated: 3 })), 'espn-lists-none-and-bsd-lists-no-us-channel');
  eq('NHL landing failed is its own reason', unfillableReason(L({ nhlTried: true, nhlFailed: true })), 'nhl-landing-failed');
  eq('NHL landing lists no US network', unfillableReason(L({ nhlTried: true })), 'nhl-landing-lists-no-us-network');
  eq('BSD failed is its own reason, not "none"', unfillableReason(L({ bsdTried: true, bsdFailed: true })), 'bsd-upstream-failed');
  eq('held back wins over everything', disposition({ value: 'X', tier: 'espn-board', learned: L({}), heldBack: true, apply: true, changes: 1 }), { kind: 'heldBack', detail: 'unscored-no-espn-id' });
  eq('no value is unfillable with its reason', disposition({ value: null, learned: L({}), apply: true }), { kind: 'unfillable', detail: 'espn-lists-none' });
  eq('a dry run says would-fill', disposition({ value: 'X', tier: 'bsd', learned: L({}), apply: false }), { kind: 'would-fill', detail: 'bsd' });
  eq('a write that changed one row is filled', disposition({ value: 'X', tier: 'espn-board', learned: L({}), apply: true, changes: 1 }), { kind: 'filled', detail: 'espn-board' });
  eq('a write that changed no row is already-had-value, not filled', disposition({ value: 'X', tier: 'espn-board', learned: L({}), apply: true, changes: 0 }), { kind: 'already-had-value', detail: 'espn-board' });
  const acct = account([{ label: 'A', disp: { kind: 'filled', detail: 'espn-board' } }, { label: 'A', disp: { kind: 'unfillable', detail: 'espn-lists-none' } }, { label: 'B', disp: { kind: 'heldBack', detail: 'unscored-no-espn-id' } }], 3);
  eq('the accounting sums to the rows asked', [acct.accounted, acct.sums], [3, true]);
  eq('rows left counts unfillable and held back, not fills', leftOf({ 'filled:espn-board': 5, 'unfillable:espn-lists-none': 2, 'heldBack:unscored-no-espn-id': 1, 'already-had-value:bsd': 4 }), 3);
  eq('an accounting that drops a row does not sum', account([{ label: 'A', disp: { kind: 'filled', detail: 'x' } }], 2).sums, false);
  eq('every unfillable or held label names its next source and rows left', nextSources(acct), { A: { ...NO_SOURCE, rowsLeft: 1 }, B: { ...NO_SOURCE, rowsLeft: 1 } });
  eq('the EFL tiers name the Golazo CC-CMD', NEXT_SOURCE['EFL League One'].ref.includes('efl-streaming-listings'), true);
  eq('the stored text for a fill is the seed join', streamsFromBroadcasts(['ESPN', 'ESPN+']), 'ESPN, ESPN+');
  eq('the guard text is the one the writer uses', BLANK_STREAMS, "(streams IS NULL OR TRIM(streams) = '')");
  const wrong = [];
  const refuse = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) wrong.push(name); };
  refuse('fills counted as rows left', leftOf({ 'filled:espn-board': 5, 'unfillable:x': 2 }), 7);
  refuse('a fixture with no genius id indexed', cflIndex([{ broadcasting_options: ['Y'] }]).size, 1);
  refuse('an incomplete read called whole', bsdTruncated({ count: 3, results: [1, 2, 3] }, [1, 2, 3], 'false'), false);
  refuse('an inherited name decoded', bundleKeyLabel('resolveBundle:constructor'), 'Object');
  refuse('a string ending in a key decoded', bundleKeyLabel('abcdefghijklmnEPL_NBC'), 'NBC');
  refuse('a real value decoded', bundleKeyLabel('ESPN'), 'ESPN');
  refuse('a flag read as a path', fileArgOf(['--repair-bsd', '--apply'], '--repair-bsd'), '--apply');
  refuse('a subset called complete', sameNames('A', ['A', 'B']), true);
  refuse('a value with a foreign name extended', extendable('A, Z', ['A', 'B', 'C']), true);
  refuse('a short page called whole', bsdTruncated({ count: 121, results: new Array(50) }, new Array(50)), false);
  refuse('a document with no list read as no US entry', nhlLandingNames({}), []);
  refuse('a non-US network used', nhlLandingNames({ tvBroadcasts: [{ countryCode: 'CA', network: 'SN' }] }), ['SN']);
  refuse('an unknown shape read as an empty list', bsdRowsOf({ data: [1] }), []);
  refuse('a non-US row used', bsdUsNames(rows).names, ['CBS Sports Network', 'Sky', 'Paramount+']);
  refuse('an unstated territory counted as stated', bsdUsNames(rows).stated, 5);
  refuse('a changed-nothing write called filled', disposition({ value: 'X', tier: 't', learned: L({}), apply: true, changes: 0 }).kind, 'filled');
  if (wrong.length) bad.push(`expectations that should have been refused were not: ${wrong.join('; ')}`);
  if (bad.length) { console.error('backfill-archive-streams self-test FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log('backfill-archive-streams self-test: ok (the deliberately wrong expectations were refused)');
};

/** The value after a flag that takes an OPTIONAL file name: undefined when the flag is last or the next word is another flag (`--repair-bsd --apply` must not read "--apply" as a path). Pure. */
export const fileArgOf = (argv, name) => { const i = argv.indexOf(name); const v = i >= 0 ? argv[i + 1] : undefined; return v === undefined || v.startsWith('--') ? undefined : v; };

const argOf = (name, def) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : def; };

async function d1(sql, params = []) {
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) throw new Error('RELAY_SHARED_SECRET is required for /d1/execute');
  const res = await fetch(`${RELAY_BASE}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql, params }) });
  const body = await res.json();
  if (!res.ok || body.success === false) throw new Error(`D1 failed: HTTP ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

/** READ-ONLY audit of rows the bsd tier already filled from a first page (docs/CC-CMD-2026-12-18-archive-streams-gap.md section 8): for each id in the file, is BSD's page for it truncated, and does the stored
 *  `streams` equal what this run's first page gives? Writes ids and booleans only, never a name. */
const audit = async (file) => {
  const ids = JSON.parse(fs.readFileSync(file, 'utf8')).rows;
  const out = [];
  for (const { id, tbl } of ids) {
    const table = tbl === 'postseason_games' ? 'postseason_games' : 'regular_season_games';
    const row = normalizeRows(await d1(`SELECT id, bsd_event_id, streams FROM ${table} WHERE id = ?`, [id]))[0];
    const r = row?.bsd_event_id ? await (async () => { try { const x = await fetch(`${RELAY_BASE}/bsd/events/${encodeURIComponent(String(row.bsd_event_id).trim())}/broadcasts`); return { status: x.status, body: x.ok ? await x.json() : null, complete: x.headers.get('x-broadcast-complete') }; } catch { return { status: 0, body: null, complete: null }; } })() : { status: 0, body: null, complete: null };
    const list = bsdRowsOf(r.body);
    const stored = row?.streams ?? null;
    out.push({ id, found: !!row, read: list !== null, truncated: list === null ? null : bsdTruncated(r.body, list, r.complete), pageCount: list === null ? null : list.length, count: Number.isFinite(r.body?.count) ? r.body.count : null,
      storedEqualsFirstPage: list === null ? null : stored === streamsFromBroadcasts(bsdUsNames(list).names) });
  }
  const n = (f) => out.filter(f).length;
  const art = { generated_at: new Date().toISOString(), coverage: `${out.length} row(s) audited, ${n((x) => x.read)} read, ${n((x) => !x.read)} not read`,
    truncated: n((x) => x.truncated === true), whole: n((x) => x.truncated === false), storedEqualsFirstPage: n((x) => x.storedEqualsFirstPage === true), rows: out };
  fs.writeFileSync('outbox/archive-streams-bsd-audit-latest.json', JSON.stringify(art, null, 1) + '\n');
  console.log(`${art.coverage}; truncated ${art.truncated}, whole ${art.whole}, stored equals the first page's names ${art.storedEqualsFirstPage}`);
  process.exit(out.every((x) => x.read) ? 0 : 1);
};

/** Whether a stored value already names exactly the full listing (same names, any order): nothing to extend. Pure. */
export const sameNames = (current, fullNames) => {
  const cur = String(current ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  return cur.length > 0 && cur.length === fullNames.length && cur.every((n) => fullNames.includes(n));
};

/** Completes the values the audit found written from a truncated BSD page (docs/CC-CMD-2026-12-18-archive-streams-gap.md section 8a), once the route pages. Only a value that is a strict subset of the full
 *  listing is extended, and the write is guarded by the exact value read, so nothing else can change. Dry run unless --apply. Writes ids and dispositions, never a name. */
const repair = async (auditFile, apply) => {
  const ids = JSON.parse(fs.readFileSync(auditFile, 'utf8')).rows.filter((r) => r.truncated === true);
  const out = [];
  for (const { id } of ids) {
    const table = 'regular_season_games';
    const row = normalizeRows(await d1(`SELECT id, bsd_event_id, streams FROM ${table} WHERE id = ?`, [id]))[0];
    let x = { status: 0, body: null, complete: null };
    if (row?.bsd_event_id) { try { const f = await fetch(`${RELAY_BASE}/bsd/events/${encodeURIComponent(String(row.bsd_event_id).trim())}/broadcasts`); x = { status: f.status, body: f.ok ? await f.json() : null, complete: f.headers.get('x-broadcast-complete') }; } catch { /* x stays a failed read */ } }
    const list = bsdRowsOf(x.body);
    let disp = 'not-read';
    if (list !== null) {
      if (bsdTruncated(x.body, list, x.complete)) disp = 'still-truncated';
      else {
        const names = bsdUsNames(list).names;
        if (sameNames(row?.streams, names)) disp = 'already-complete';
        else if (!extendable(row?.streams, names)) disp = 'not-a-subset-left-alone';
        else if (!apply) disp = 'would-extend';
        else {
          const res = await d1(`UPDATE ${table} SET streams = ? WHERE id = ? AND streams = ?`, [streamsFromBroadcasts(names), id, row.streams]);
          disp = Number(res?.meta?.changes) === 1 ? 'extended' : 'changed-meanwhile-left-alone';
        }
      }
    }
    out.push({ id, disp, pagingStrategyHeaderSeen: x.status === 200 });
  }
  const tally = {}; for (const o of out) tally[o.disp] = (tally[o.disp] ?? 0) + 1;
  fs.writeFileSync('outbox/archive-streams-bsd-repair-latest.json', JSON.stringify({ generated_at: new Date().toISOString(), mode: apply ? 'apply' : 'dry-run', coverage: `${out.length} truncated row(s) asked`, tally, rows: out }, null, 1) + '\n');
  console.log(`${out.length} truncated row(s) asked; ${JSON.stringify(tally)}`);
  process.exit(out.every((o) => o.disp !== 'not-read' && o.disp !== 'still-truncated') ? 0 : 1);
};

const run = async () => {
  if (process.argv.includes('--repair-bsd')) return repair(fileArgOf(process.argv, '--repair-bsd') ?? 'outbox/archive-streams-bsd-truncated-ids.json', process.argv.includes('--apply'));
  if (process.argv.includes('--audit-bsd')) return audit(fileArgOf(process.argv, '--audit-bsd') ?? 'outbox/archive-streams-bsd-filled-ids.json');
  const from = argOf('--from', '2026-05-01'), to = argOf('--to', '2026-12-17'), apply = process.argv.includes('--apply');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) { console.error('--from and --to are YYYY-MM-DD'); process.exit(2); }
  const rows = [];
  for (const table of ['regular_season_games', 'postseason_games']) {
    const got = normalizeRows(await d1(`SELECT '${table}' AS tbl, id, sport, date, espn_event_id, bsd_event_id, streams AS current_streams, (home_score IS NOT NULL) AS scored FROM ${table} WHERE date >= '${from}' AND date <= '${to}' AND ${BLANK_OR_PLACEHOLDER}`));
    rows.push(...got);
  }
  const boards = new Map(), summaries = new Map(), bsd = new Map();
  const getJson = async (url, headers = {}) => { try { const r = await fetch(url, { headers: { 'User-Agent': 'FIELD/1.0', ...headers } }); return { status: r.status, body: r.ok ? await r.json() : null, complete: r.headers.get('x-broadcast-complete') }; } catch { return { status: 0, body: null, complete: null }; } };
  const board = async (label, day) => {
    const key = `${label}|${day}`;
    if (!boards.has(key)) { const [sport, league, extra] = ALL_ESPN_LABELS[label]; const r = await getJson(`${ESPN}/${sport}/${league}/scoreboard?dates=${day.replaceAll('-', '')}&limit=300${extra ? `&${extra}` : ''}`); boards.set(key, r.body ? eventsById(r.body) : null); }
    return boards.get(key);
  };
  const summary = async (label, id) => {
    const key = `${label}|${id}`;
    if (!summaries.has(key)) { const [sport, league] = ALL_ESPN_LABELS[label]; summaries.set(key, await getJson(`${ESPN}/${sport}/${league}/summary?event=${encodeURIComponent(id)}`)); }
    return summaries.get(key);
  };
  const bsdRows = async (id) => {
    if (!bsd.has(id)) { const r = await getJson(`${RELAY_BASE}/bsd/events/${encodeURIComponent(id)}/broadcasts`); bsd.set(id, r); }
    return bsd.get(id);
  };
  const out = [], shapes = { summaryKeys: null }, details = [];
  let cflFixtures;
  const bundleCheck = {};
  // OFF unless asked for: the table's measured agreement with sourced listings (bundleKeyTableCheck) is the evidence on which a decoded label may or may not be written as a listing
  const decodeBundleKeys = process.argv.includes('--decode-bundle-keys');
  let writes = 0;
  for (const row of rows) {
    const label = row.sport, hasEspnId = !!String(row.espn_event_id ?? '').trim(), hasBsd = !!String(row.bsd_event_id ?? '').trim();
    const learned = { placeholder: isPlaceholder(row.current_streams), bundleKnown: bundleKeyLabel(row.current_streams) !== null, espnLabel: label in ALL_ESPN_LABELS, hasEspnId, boardFound: false, boardListed: false, summaryTried: false, bsdTried: false, bsdTotal: 0, bsdStated: 0, bsdFailed: false };
    const heldBack = Number(row.scored) === 0 && !hasEspnId;
    let value = null, tier = null;
    if (!heldBack) {
      if (learned.espnLabel && hasEspnId) {
        const [b1, b2] = [await board(label, row.date), await board(label, nextDay(row.date))];
        const comp = b1 && b2 ? competitionOf(row, [b1, b2]) : null;
        learned.boardFound = comp !== null;
        if (comp) { value = streamsFromBroadcasts(seedNames(comp)); if (value) tier = 'espn-board'; }
        else {
          learned.summaryTried = true;
          const s = await summary(label, String(row.espn_event_id).trim());
          if (s.body && !shapes.summaryKeys) shapes.summaryKeys = Object.keys(s.body).sort();
          value = streamsFromBroadcasts(summaryNames(s.body)); if (value) tier = 'espn-summary';
        }
      }
      if (!value && label === 'CFL' && hasEspnId) {
        learned.cflTried = true;
        if (cflFixtures === undefined) {
          const r = await getJson('https://echo.pims.cfl.ca/api/seasons/75/fixtures?limit=300&per_page=300', { Referer: 'https://www.cfl.ca/', Accept: 'application/json, text/javascript, */*; q=0.01', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.1 Safari/605.1.15' });
          const list = Array.isArray(r.body) ? r.body : (Array.isArray(r.body?.data) ? r.body.data : null);
          cflFixtures = r.status === 200 && list !== null ? cflIndex(list) : null;
        }
        if (cflFixtures === null) learned.cflFailed = true;
        else { const names = cflFixtures.get(String(row.espn_event_id).trim()); learned.cflFound = names !== undefined; if (names) { value = streamsFromBroadcasts(names); if (value) tier = 'cfl-fixtures'; } }
      }
      if (!value && /^nhl_/.test(String(row.id)) && hasEspnId) {
        learned.nhlTried = true;
        const r = await getJson(`https://api-web.nhle.com/v1/gamecenter/${encodeURIComponent(String(row.espn_event_id).trim())}/landing`);
        const names = r.status === 200 ? nhlLandingNames(r.body) : null;
        if (names === null) learned.nhlFailed = true;
        else { value = streamsFromBroadcasts(names); if (value) tier = 'nhl-landing'; }
      }
      if (!value && hasBsd) {
        learned.bsdTried = true;
        const r = await bsdRows(String(row.bsd_event_id).trim());
        if (r.status !== 200) learned.bsdFailed = true;
        else { const list = bsdRowsOf(r.body); if (list === null) learned.bsdFailed = true; else { const us = bsdUsNames(list); learned.bsdTotal = us.total; learned.bsdStated = us.stated; learned.bsdTruncated = bsdTruncated(r.body, list, r.complete); if (!learned.bsdTruncated) { value = streamsFromBroadcasts(us.names); if (value) tier = 'bsd'; } } }
      }
    }
    // the placeholder's own key, as the LAST tier, and the test of the table beside every sourced fill
    if (learned.placeholder && !heldBack) {
      const label = bundleKeyLabel(row.current_streams);
      const key = String(row.current_streams).slice(PLACEHOLDER_PREFIX.length).trim();
      if (value) { const c = (bundleCheck[key] ??= { sourcedListing: 0, decodedLabelAmongThem: 0, notAmongThem: 0, noLabel: 0 }); c.sourcedListing++; if (label === null) c.noLabel++; else if (labelAgrees(label, value.split(', '))) c.decodedLabelAmongThem++; else c.notAmongThem++; }
      else if (label !== null && decodeBundleKeys) { value = label; tier = 'bundle-key'; }
    }
    let changes = null;
    if (apply && value) {
      const res = await d1(`UPDATE ${row.tbl === 'postseason_games' ? 'postseason_games' : 'regular_season_games'} SET streams = ? WHERE id = ? AND ${BLANK_OR_PLACEHOLDER}`, [value, row.id]);
      changes = Number(res?.meta?.changes ?? NaN); writes++;
      if (!Number.isFinite(changes)) throw new Error(`the write for ${row.id} did not report meta.changes`);
    }
    const disp = disposition({ value, tier, learned, heldBack, apply, changes });
    out.push({ label, disp });
    details.push({ id: row.id, tbl: row.tbl, label, date: row.date, ...disp });
  }
  const acct = account(out, rows.length);
  let after = null;
  if (apply) {
    after = {};
    for (const table of ['regular_season_games', 'postseason_games']) for (const r of normalizeRows(await d1(`SELECT sport, COUNT(*) AS n FROM ${table} WHERE date >= '${from}' AND date <= '${to}' AND ${BLANK_OR_PLACEHOLDER} GROUP BY sport`))) after[r.sport] = (after[r.sport] ?? 0) + Number(r.n);
  }
  const left = Object.fromEntries(Object.entries(acct.perLabel).map(([l, v]) => [l, leftOf(v.byDisposition)]));
  const afterMatches = after ? Object.keys({ ...left, ...after }).every((l) => (left[l] ?? 0) === (after[l] ?? 0)) : null;
  const artifact = {
    generated_at: new Date().toISOString(), mode: apply ? 'apply' : 'dry-run', window: { from, to },
    coverage: `${acct.accounted} of ${rows.length} null-streams rows given a disposition; ${rows.length - acct.accounted} without one; ${writes} write(s) attempted; ${boards.size} board read(s), ${summaries.size} summary read(s), ${bsd.size} BSD read(s)`,
    sumsToRowsAsked: acct.sums, perLabel: acct.perLabel, nextSource: nextSources(acct), espnSummaryTopLevelKeys: shapes.summaryKeys, bundleKeyTableCheck: bundleCheck,
    afterApply: after ? { nullRowsByLabel: after, equalsUnfilledAndHeldBackPerLabel: afterMatches } : null, rows: details,
  };
  fs.mkdirSync('outbox', { recursive: true });
  const file = `outbox/archive-streams-backfill-${apply ? 'apply' : 'dry-run'}-latest.json`;
  fs.writeFileSync(file, JSON.stringify(artifact, null, 1) + '\n');
  console.log(artifact.coverage);
  for (const [l, v] of Object.entries(acct.perLabel)) console.log(`${l}: ${v.rows} rows: ${Object.entries(v.byDisposition).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  console.log('next source for what is left:'); for (const [l, v] of Object.entries(artifact.nextSource)) console.log(`  ${l}: ${v.rowsLeft} row(s) -> ${v.source} (${v.ref})`);
  if (after) console.log(`after the writes, null rows per label ${afterMatches ? 'EQUAL' : 'DO NOT EQUAL'} the unfilled and held-back count`);
  const ok = acct.sums && (afterMatches !== false);
  console.log(ok ? 'PASS: every row has a disposition and the counts agree' : 'FAIL: the accounting does not agree');
  process.exit(ok ? 0 : 1);
};

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--self-test')) selfTest();
  else run().catch((e) => { console.error(e); process.exit(1); });
}
