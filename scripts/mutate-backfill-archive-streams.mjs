// Rule 90 for scripts/backfill-archive-streams.mjs: break its pure logic one claim at a time, in a COPY next to it, and require its own --self-test to go red. A mutant whose anchor is not in the file
// exactly once is NOT APPLIED and fails the run. Usage: node scripts/mutate-backfill-archive-streams.mjs
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, 'backfill-archive-streams.mjs');
const COPY = join(HERE, '.mutant-backfill-archive-streams.mjs');
const text = readFileSync(SRC, 'utf8');
const MUTANTS = [
  ['an unknown BSD shape read as no listing', "(Array.isArray(body?.results) ? body.results : null)", "(Array.isArray(body?.results) ? body.results : [])"],
  ['results ignored', "Array.isArray(body) ? body : (Array.isArray(body?.results)", "Array.isArray(body) ? body : (false"],
  ['a non-US NHL network used', "if (b?.countryCode === 'US' && typeof b.network", "if (typeof b.network"],
  ['an NHL document with no list read as empty', "if (!Array.isArray(landing?.tvBroadcasts)) return null;", ""],
  ['NHL failure not named', "if (learned.nhlFailed) return 'nhl-landing-failed';", ""],
  ['the route incomplete header ignored', "completeHeader === 'false' || (", "false || ("],
  ['a foreign name allowed in an extension', "return cur.every((n) => full.has(n)) && fullNames.length > cur.length;", "return fullNames.length > cur.length;"],
  ['a flag read as a path', "v === undefined || v.startsWith('--') ? undefined : v", "v === undefined ? undefined : v"],
  ['a subset called complete', "cur.length === fullNames.length && cur.every", "cur.every"],
  ['an equal listing extended', "&& fullNames.length > cur.length;", "&& fullNames.length >= cur.length;"],
  ['CFL fixtures indexed by the wrong key', "const id = f?.genius?.id;", "const id = f?.ID;"],
  ['a CFL fixture without a genius id indexed', "if (id === undefined || id === null) continue;", ""],
  ['CFL non-strings kept', ".filter((x) => typeof x === 'string')", ""],
  ['CFL not-found not named', "if (learned.cflTried && !learned.cflFound) return 'cfl-fixture-not-found';", ""],
  ['CFL unreadable folded into not found', "if (learned.cflTried && learned.cflFailed) return 'cfl-fixtures-unreadable';", ""],
  ['a placeholder not blank for the guard', "(${BLANK_STREAMS} OR streams LIKE '${PLACEHOLDER_PREFIX}%')", "(${BLANK_STREAMS})"],
  ['an inherited name decoded', "Object.prototype.hasOwnProperty.call(BUNDLE_KEY_LABELS, key) ? BUNDLE_KEY_LABELS[key] : null", "BUNDLE_KEY_LABELS[key] ?? null"],
  ['a real value decoded', "if (!isPlaceholder(streams)) return null;", ""],
  ['the label compared case-sensitively', "n.trim().toLowerCase() === label.toLowerCase()", "n.trim() === label"],
  ['a table entry dropped', "WNBA_USA: 'USA Net',", ""],
  ['the no-network reason dropped', "if (learned.placeholder && !learned.bundleKnown) return 'placeholder-token-has-no-network';", ""],
  ['a kept placeholder not named', "if (learned.placeholder) return 'placeholder-kept-no-sourced-listing';", ""],
  ['a short page called whole', "body.count > rows.length", "body.count > rows.length + 1000"],
  ['truncation not named', "if (learned.bsdTried && learned.bsdTruncated) return 'bsd-first-page-only';", ""],
  ['a non-US BSD row used', "if (r?.country_code === 'US' &&", "if ("],
  ['an unstated territory counted as stated', "typeof r?.country_code === 'string' && r.country_code.trim() !== ''", "true"],
  ['BSD duplicates kept', "&& !names.includes(r.channel_name.trim())", ""],
  ['summary media.shortName not read', "else if (b?.media?.shortName) names.push(b.media.shortName);", ""],
  ['summary names not read', "if (Array.isArray(b?.names)) names.push(...b.names); else", "if (false) names.push(...b.names); else"],
  ['seed names read from the wrong field', "(comp?.broadcasts || []).map((b) => b.names || []).flat()", "(comp?.geoBroadcasts || []).map((b) => b.names || []).flat()"],
  ['held back not winning', "if (heldBack) return { kind: 'heldBack', detail: 'unscored-no-espn-id' };", ""],
  ['no value not unfillable', "if (value === null) return { kind: 'unfillable', detail: unfillableReason(learned) };", ""],
  ['a dry run says filled', "if (!apply) return { kind: 'would-fill', detail: tier };", "if (!apply) return { kind: 'filled', detail: tier };"],
  ['a write that changed nothing called filled', "return changes === 1 ? { kind: 'filled', detail: tier } : { kind: 'already-had-value', detail: tier };", "return { kind: 'filled', detail: tier };"],
  ['BSD failure folded into no listing', "if (learned.bsdFailed) return 'bsd-upstream-failed';", ""],
  ['no territory not named', "if (learned.bsdTried && learned.bsdStated === 0) return 'bsd-states-no-territory';", ""],
  ['the accounting always sums', "sums: accounted === asked", "sums: true"],
  ['the next source dropped for held back rows', "Object.keys(v.byDisposition).some((k) => k.startsWith('unfillable:') || k.startsWith('heldBack:'))", "Object.keys(v.byDisposition).some((k) => k.startsWith('unfillable:'))"],
  ['rows left count the fills too', "if (k.startsWith('unfillable:') || k.startsWith('heldBack:')) n += count;", "n += count;"],
  ['held back rows not counted as left', "if (k.startsWith('unfillable:') || k.startsWith('heldBack:')) n += count;", "if (k.startsWith('unfillable:')) n += count;"],
  ['the EFL tiers lose their named source', "'EFL League One': { source: 'Roku Golazo listings', ref: 'field-tonight docs/CC-CMD-2026-12-01-efl-streaming-listings.md' },", ""],
];
let caught = 0; const problems = [];
for (const [name, find, replace] of MUTANTS) {
  const n = text.split(find).length - 1;
  if (n !== 1) { problems.push(`NOT APPLIED  ${name}: the anchor occurs ${n} times`); continue; }
  writeFileSync(COPY, text.replace(find, () => replace));
  const r = spawnSync(process.execPath, [COPY, '--self-test'], { encoding: 'utf8' });
  if (r.status === 0) problems.push(`SURVIVED     ${name}`); else { caught++; console.log(`CAUGHT       ${name}`); }
}
rmSync(COPY, { force: true });
console.log(`\n${MUTANTS.length} mutations: ${caught} caught, ${problems.length} not (survived or not applied)`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
