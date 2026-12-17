#!/usr/bin/env node
// BACKFILL-LABELS-A: every soccer label the relay can write is one the backfill's own classifySport calls soccer.
//
// THE GAP. The backfill (the relay's scripts/drama-backfill.mjs) sends the sport label a final was stored under through classifySport. A label that function does not call soccer
// takes the other branch: the game is stored NotScored (drama_peak 0, drama_arc 'null'), write-once, before a single ESPN request is made. That is how 628 finals (2026-08-07 to
// 2026-12-09) were stored 0 for five competitions whose names held none of the substrings the classifier tried (field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md).
// The fix was five exact names. Nothing tied the relay's two label tables to the classifier, so the next competition added to a table would store the same zeros again, and be found
// the same way: by a count, months later. This check ties them. It is the one the owner approved on 2026-12-17 ("Yes", to building it here and copying it into the relay).
//
// WHAT IT ASSERTS. The labels of two tables in the relay's src/index.js, and nothing else:
//   LEAGUES                the cron table inside handleJournalismCycle: the label of every row whose sport is soccer. Each of these is written to the archive's sport column.
//   SOCCER_LEAGUE_LABELS   the table the /v2 routes and the client's writes use: every value.
// Every such label, called by name through the classifier's own function, must come back soccer. It does not widen the classifier. A substring such as cup would call soccer a name
// it does not mean, and the repair it prints is the one the classifier already uses: the exact name, added to classifySport.
//
// HOW IT READS THE RELAY'S TEXT. Not by importing it (src/index.js is a Worker and cannot be imported) and not by matching the classifier's names with a pattern. Each of the three
// pieces is cut from the file by an anchor that must occur exactly once (the end is the first end marker after the start) and the cut is EVALUATED: the two tables as literals, the
// classifier as a function. A name that appears only in a comment is therefore not a name the classifier knows. The anchors are the ones scripts/soccer-keyevents-coverage-lib.mjs
// uses for the classifier, and the ones scripts/check-leagues-label-contract.mjs uses for SOCCER_LEAGUE_LABELS.
//
// ITS OWN DENOMINATOR (Rule 91). Each table is read a second time, as text, by a scan that does not use the evaluation: the label of every soccer row of the cron table, every
// quoted value of the other. The two readings must agree label for label, or the run is VOID, because a row that one of them cannot see is a row nobody checked. A table that
// yields no label is VOID as well. The report says `checked N of N soccer labels`, where the second N is the text scan's, and what it does not cover.
//
// TWO CONTROLS ON THE CLASSIFIER, so that a stub which answers soccer for everything cannot make the check pass: the empty name and the name NBA must not come back soccer.
//
// EXIT: 0 every label is called soccer; 1 at least one is not (each named, with its table); 2 VOID: a piece could not be found once, did not evaluate, the two readings disagree, a
// table was empty, a control failed or a source could not be read. VOID prints no stack trace and names its reason.
//
// ONE FILE, SELF-CONTAINED. The laboratory owns it (LAB-FIRST-A); the relay carries a byte-identical copy and runs it on itself, in guards.yml and in deploy.yml, because the relay's
// own CI must run it without the laboratory. It imports nothing from either repository. `sha256sum scripts/check-backfill-soccer-labels.mjs` shows a copy to be the same file.
// scripts/mutate-backfill-soccer-labels.mjs proves it (Rule 90): each way it can be made to fail is declared first, and each must turn exactly its declared result.
//
//   node scripts/check-backfill-soccer-labels.mjs [--relay DIR]     DIR holds src/index.js and scripts/drama-backfill.mjs (default: the current directory)
//   node scripts/check-backfill-soccer-labels.mjs --self-test
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const NAME = 'scripts/check-backfill-soccer-labels.mjs'
export const INDEX = 'src/index.js'
export const BACKFILL = 'scripts/drama-backfill.mjs'

// Where each piece starts and ends. The start occurs once in its file or the run is VOID; the end is the first end marker after it. The cron table is the one indented two spaces: the
// journalism context-probe handler holds a second table of the same name, indented ten, and must not be found.
export const PIECES = {
  leagues: { file: INDEX, name: 'LEAGUES (the cron table)', from: '\n  const LEAGUES = [', to: '\n  ];', keepEnd: true, decl: 'LEAGUES' },
  labels: { file: INDEX, name: 'SOCCER_LEAGUE_LABELS', from: 'const SOCCER_LEAGUE_LABELS = {', to: '\n};', keepEnd: true, decl: 'SOCCER_LEAGUE_LABELS' },
  classifier: { file: BACKFILL, name: 'classifySport', from: 'function classifySport', to: '// === FIFA rankings (in-memory cache) ===', keepEnd: false, decl: 'classifySport' },
}

const count = (text, s) => text.split(s).length - 1

/** The text of one piece and the line it starts on, or why it cannot be found exactly once. */
export function pieceOf(text, p) {
  const n = count(text, p.from)
  if (n !== 1) return { void: `${p.file}: the start of ${p.name} (${JSON.stringify(p.from)}) occurs ${n} times, not once, so the piece cannot be told from another` }
  const a = text.indexOf(p.from)
  const b = text.indexOf(p.to, a + p.from.length)
  if (b < 0) return { void: `${p.file}: the end of ${p.name} (${JSON.stringify(p.to)}) does not follow its start` }
  return { code: text.slice(a, b + (p.keepEnd ? p.to.length : 0)), line: text.slice(0, a + (p.from.startsWith('\n') ? 1 : 0)).split('\n').length }
}

const evalDecl = (code, name) => new Function(`${code}\nreturn ${name};`)()

// The second reading: text, with comment lines left out, by patterns that do not use the evaluation.
const codeLines = (code) => code.split('\n').filter((l) => !/^\s*\/\//.test(l))
const RAW_ROW = /\{\s*sport:\s*'soccer'\s*,[^}]*?label:\s*'([^']+)'/g
const RAW_ENTRY = /^\s*[A-Za-z0-9_]+:\s*'([^']+)'\s*,?\s*(?:\/\/.*)?$/
const rawLeagues = (code) => [...codeLines(code).join('\n').matchAll(RAW_ROW)].map((m) => m[1])
const rawLabels = (code) => codeLines(code).map((l) => RAW_ENTRY.exec(l)).filter(Boolean).map((m) => m[1])

const sameBag = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
/** What `a` holds that `b` does not, counting repeats. */
const only = (a, b) => {
  const left = new Map()
  for (const x of b) left.set(x, (left.get(x) || 0) + 1)
  return a.filter((x) => { const k = left.get(x) || 0; if (k > 0) { left.set(x, k - 1); return false } return true })
}

const HEAD = "BACKFILL-LABELS-A: every soccer label the relay can write is one the backfill's own classifySport calls soccer"
const voided = (why) => ({ code: 2, checked: 0, of: 0, bad: [], lines: [HEAD, ...why.map((w) => `VOID  ${w}`), 'verdict: VOID: no verdict was reached, and a check that read nothing does not pass'] })

/** The verdict on two source texts: { code, checked, of, bad: [{ label, tables, cls }], lines }. */
export function analyse(indexSrc, backfillSrc) {
  const found = { leagues: pieceOf(indexSrc, PIECES.leagues), labels: pieceOf(indexSrc, PIECES.labels), classifier: pieceOf(backfillSrc, PIECES.classifier) }
  const missing = Object.values(found).filter((f) => f.void).map((f) => f.void)
  if (missing.length) return voided(missing)

  const failed = []
  const tryEval = (p) => { try { return evalDecl(found[p].code, PIECES[p].decl) } catch (e) { failed.push(`${PIECES[p].file}: ${PIECES[p].name} does not evaluate (${String((e && e.message) || e).slice(0, 100)})`); return undefined } }
  const rows = tryEval('leagues')
  const table = tryEval('labels')
  const classify = tryEval('classifier')
  if (failed.length) return voided(failed)

  // The anchors make the three evaluations an array, an object and a function; what they cannot promise is that every row of the array carries a sport.
  if (!rows.every((r) => r !== null && typeof r === 'object' && typeof r.sport === 'string')) return voided([`${INDEX}: LEAGUES holds a row that does not carry a sport`])

  const soccerRows = rows.filter((r) => r.sport === 'soccer')
  const leagueLabels = soccerRows.map((r) => r.label)
  const tableLabels = Object.values(table)
  if ([...leagueLabels, ...tableLabels].some((l) => typeof l !== 'string' || l === '')) return voided(['a soccer row of LEAGUES, or a value of SOCCER_LEAGUE_LABELS, is not a non-empty string'])

  const rawL = rawLeagues(found.leagues.code)
  const rawT = rawLabels(found.labels.code)
  const blind = []
  if (leagueLabels.length === 0) blind.push(`${INDEX}: LEAGUES holds no soccer row, so nothing of it was checked`)
  if (tableLabels.length === 0) blind.push(`${INDEX}: SOCCER_LEAGUE_LABELS holds no label, so nothing of it was checked`)
  if (!sameBag(leagueLabels, rawL)) {
    blind.push(`${INDEX}: LEAGUES evaluates to ${leagueLabels.length} soccer labels and a text scan of the same block finds ${rawL.length} (evaluated only [${only(leagueLabels, rawL).join(', ')}], text only [${only(rawL, leagueLabels).join(', ')}]): one reading is blind to a row`)
  }
  if (!sameBag(tableLabels, rawT)) {
    blind.push(`${INDEX}: SOCCER_LEAGUE_LABELS evaluates to ${tableLabels.length} labels and a text scan of the same block finds ${rawT.length} (evaluated only [${only(tableLabels, rawT).join(', ')}], text only [${only(rawT, tableLabels).join(', ')}]): one reading is blind to an entry`)
  }
  const empty = classify('')
  const nba = classify('NBA')
  if (empty === 'soccer' || nba === 'soccer') blind.push(`${BACKFILL}: classifySport calls ${empty === 'soccer' ? 'the empty name' : 'NBA'} soccer, so it does not tell soccer from anything else and every label below would pass`)
  if (blind.length) return voided(blind)

  const where = new Map()
  const add = (label, t) => { const w = where.get(label) || []; if (!w.includes(t)) w.push(t); where.set(label, w) }
  for (const l of leagueLabels) add(l, 'LEAGUES')
  for (const l of tableLabels) add(l, 'SOCCER_LEAGUE_LABELS')
  const labels = [...where.keys()].sort()
  const ofN = new Set([...rawL, ...rawT]).size
  const bad = []
  for (const label of labels) {
    const cls = classify(label)
    if (cls !== 'soccer') bad.push({ label, tables: where.get(label), cls })
  }
  const both = labels.filter((l) => where.get(l).length === 2).length
  const lines = [
    HEAD,
    `LEAGUES (${INDEX} line ${found.leagues.line}, the cron table): ${soccerRows.length} soccer rows of ${rows.length}, ${new Set(leagueLabels).size} distinct labels; read twice, evaluated ${leagueLabels.length} and text scan ${rawL.length}`,
    `SOCCER_LEAGUE_LABELS (${INDEX} line ${found.labels.line}): ${tableLabels.length} labels, ${new Set(tableLabels).size} distinct; read twice, evaluated ${tableLabels.length} and text scan ${rawT.length}`,
    `classifier: ${BACKFILL} classifySport (line ${found.classifier.line}), evaluated, not pattern-matched; controls: the empty name and NBA are not soccer`,
  ]
  for (const b of bad) {
    lines.push(`UNCLASSIFIED  ${JSON.stringify(b.label)}  (${b.tables.join(', ')})  classifySport returns ${JSON.stringify(b.cls)}, so the backfill stores that final NotScored (drama_peak 0), write-once, before any ESPN request`)
  }
  if (bad.length) lines.push(`repair: add the exact name to classifySport in ${BACKFILL}, one exact name each as the existing ones are; never a substring such as cup, which would call soccer a name it does not mean`)
  lines.push(
    `checked ${labels.length} of ${ofN} soccer labels: ${labels.length - bad.length} called soccer by classifySport, ${bad.length} not (LEAGUES ${new Set(leagueLabels).size}, SOCCER_LEAGUE_LABELS ${new Set(tableLabels).size}, in both ${both})`,
    'not covered: a label another writer stores that neither table lists (the client\'s own sport strings, any label D1 holds); a soccer competition added to neither table; a name outside both tables, which no clause of the classifier was asked about',
    bad.length === 0 ? `verdict: PASS: all ${labels.length} soccer labels are called soccer` : `verdict: FAIL: ${bad.length} of ${labels.length} soccer labels ${bad.length === 1 ? 'is' : 'are'} not called soccer by classifySport`,
  )
  return { code: bad.length === 0 ? 0 : 1, checked: labels.length, of: ofN, bad, lines }
}

/** The verdict on a relay checkout: reads the two sources from DIR. */
export function runDir(dir) {
  const read = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8') } catch (e) { return { err: `${path.join(dir, f)} cannot be read (${(e && e.code) || (e && e.message)})` } } }
  const idx = read(INDEX)
  const bf = read(BACKFILL)
  const why = [idx, bf].filter((x) => typeof x !== 'string').map((x) => x.err)
  return why.length ? voided(why) : analyse(idx, bf)
}

const IS_MAIN = (() => {
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)) } catch { return false }
})()

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// --self-test: each case is a claim about the check, named, with the tally line at the end (the harness requires it: a copy that exits 0 without running prints none). The fixtures
// are made here, in the shape of the relay's text, and are not copies of it: what the check does with the relay's own text is the harness's first family of mutants.
const row = (sport, label) => `    {sport:'${sport}',    league:'x.1',      label:'${label}'},`
const BASE_ROWS = [row('basketball', 'NBA'), row('soccer', 'EPL'), row('soccer', 'La Liga'), row('soccer', 'Serie A'), row('soccer', 'EFL Cup'), row('soccer', 'UEFA Champions League'), row('football', 'NFL')]
const BASE_ENTRIES = ["    epl:        'EPL',", "    laliga:     'La Liga',", "    seriea:     'Serie A',", "    eflcup:     'EFL Cup',", "    ucl:        'UEFA Champions League',"]
const DECOY = ['          const LEAGUES = [', row('soccer', 'Copa del Rey'), '          ];']
const mkIndex = ({ rows = BASE_ROWS, entries = BASE_ENTRIES, closeLeagues = '  ];', decoy = DECOY, pre = [], post = [] } = {}) => [
  ...pre, '// head of a Worker', 'const SOMETHING = 1', '// SOCCER_LEAGUE_LABELS is described here', 'const SOCCER_LEAGUE_LABELS = {', ...entries, '};',
  'async function handleJournalismCycle(env) {', '  const LEAGUES = [', ...rows, closeLeagues, '}', 'function probe() {', ...decoy, '}', ...post,
].join('\n')
const mkBackfill = ({ exact = ['epl', 'serie a', 'efl cup'], subs = ['soccer', 'league', 'liga'], empty = 'other', tail = 'other', banner = '// === FIFA rankings (in-memory cache) ===', note = '' } = {}) => [
  '// === Sport classification ===', 'function classifySport(sport) {', `  if (!sport) return '${empty}';`, '  const s = sport.toLowerCase();', "  if (s === 'mlb') return 'mlb';", note,
  `  if (${[...exact.map((e) => `s === '${e}'`), ...subs.map((x) => `s.includes('${x}')`)].join(' || ')}) return 'soccer';`, `  return '${tail}';`, '}', '',
  'function soccerLeagueSlug(sport) {', "  return 'fifa.world';", '}', '', banner, 'const rankCache = new Map();',
].join('\n')
const run = (idx = mkIndex(), bf = mkBackfill()) => analyse(idx, bf)
const text = (r) => r.lines.join('\n')
const named = (r) => r.bad.map((b) => b.label).sort()
const JSONs = (a) => JSON.stringify(a)

const tmpRoots = []
process.on('exit', () => { for (const d of tmpRoots) fs.rmSync(d, { recursive: true, force: true }) })
/** A scratch relay root holding these two texts (a missing one is left out). */
const tree = (idx, bf) => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bflabc-')))
  tmpRoots.push(d)
  if (idx !== undefined) { fs.mkdirSync(path.join(d, 'src'), { recursive: true }); fs.writeFileSync(path.join(d, INDEX), idx) }
  if (bf !== undefined) { fs.mkdirSync(path.join(d, 'scripts'), { recursive: true }); fs.writeFileSync(path.join(d, BACKFILL), bf) }
  return d
}

const CASES = [
  ['S01', 'tables whose every soccer label the classifier calls soccer pass: exit 0, five labels read, the coverage line says checked 5 of 5', () => {
    const r = run()
    return r.code === 0 && r.checked === 5 && r.of === 5 && /^checked 5 of 5 soccer labels: 5 called soccer by classifySport, 0 not /m.test(text(r)) && /^verdict: PASS: all 5 /m.test(text(r))
  }],
  ['S02', 'a soccer row of the cron table that the classifier calls other fails, and the label and the table are named', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, row('soccer', 'Copa del Rey')] }))
    return r.code === 1 && JSONs(named(r)) === JSONs(['Copa del Rey']) && /^UNCLASSIFIED {2}"Copa del Rey" {2}\(LEAGUES\) {2}classifySport returns "other"/m.test(text(r)) &&
      /^checked 6 of 6 soccer labels: 5 called soccer by classifySport, 1 not \(LEAGUES 6, SOCCER_LEAGUE_LABELS 5, in both 5\)/m.test(text(r))
  }],
  ['S03', 'a value of SOCCER_LEAGUE_LABELS that the classifier calls other fails, and that table is named', () => {
    const r = run(mkIndex({ entries: [...BASE_ENTRIES, "    copa:       'Copa del Rey',"] }))
    return r.code === 1 && JSONs(named(r)) === JSONs(['Copa del Rey']) && /^UNCLASSIFIED {2}"Copa del Rey" {2}\(SOCCER_LEAGUE_LABELS\) /m.test(text(r)) &&
      /^checked 6 of 6 soccer labels: 5 called soccer by classifySport, 1 not \(LEAGUES 5, SOCCER_LEAGUE_LABELS 6, in both 5\)/m.test(text(r))
  }],
  ['S04', 'a label in both tables is named once, with both tables', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, row('soccer', 'Copa del Rey')], entries: [...BASE_ENTRIES, "    copa:       'Copa del Rey',"] }))
    return r.code === 1 && r.bad.length === 1 && /^UNCLASSIFIED {2}"Copa del Rey" {2}\(LEAGUES, SOCCER_LEAGUE_LABELS\) /m.test(text(r)) && (text(r).match(/^UNCLASSIFIED /gm) || []).length === 1 && /, in both 6\)/.test(text(r))
  }],
  ['S05', "a classifier without the exact name 'serie a' fails on Serie A and on no other label (the owner-approved mutation, in a fixture)", () => {
    const r = run(mkIndex(), mkBackfill({ exact: ['epl', 'efl cup'] }))
    return r.code === 1 && JSONs(named(r)) === JSONs(['Serie A']) && /^UNCLASSIFIED {2}"Serie A" {2}\(LEAGUES, SOCCER_LEAGUE_LABELS\) /m.test(text(r))
  }],
  ['S06', 'a row of another sport is not read: a basketball row labelled Copa del Rey passes', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, row('basketball', 'Copa del Rey')] }))
    return r.code === 0 && r.checked === 5
  }],
  ['S07', 'a commented-out soccer row is not a label', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, `    // ${row('soccer', 'Copa del Rey').trim()}`] }))
    return r.code === 0 && r.checked === 5 && r.of === 5
  }],
  ['S08', 'a row the evaluation sees and the text scan cannot (a double-quoted sport) is VOID, not a pass', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, `    {sport:"soccer",    league:'x.1',      label:'EPL'},`] }))
    return r.code === 2 && /^VOID {2}src\/index\.js: LEAGUES evaluates to 6 soccer labels and a text scan of the same block finds 5 /m.test(text(r)) && /^verdict: VOID/m.test(text(r))
  }],
  ['S09', 'a row the text scan sees and the evaluation cannot (inside a block comment) is VOID, not a pass', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, `    /* ${row('soccer', 'EPL').trim()} */`] }))
    return r.code === 2 && /LEAGUES evaluates to 5 soccer labels and a text scan of the same block finds 6 /.test(text(r))
  }],
  ['S10', 'an entry of SOCCER_LEAGUE_LABELS the evaluation sees and the line scan cannot (a double-quoted value) is VOID, not a pass', () => {
    const r = run(mkIndex({ entries: [...BASE_ENTRIES, '    epl2:       "EPL",'] }))
    return r.code === 2 && /SOCCER_LEAGUE_LABELS evaluates to 6 labels and a text scan of the same block finds 5 /.test(text(r))
  }],
  ['S11', 'a trailing comment on a row, and on an entry, does not make either reading blind', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS.slice(0, 2), `${row('soccer', 'La Liga')} // the exact name`, ...BASE_ROWS.slice(3)], entries: ["    epl:        'EPL', // the exact name", ...BASE_ENTRIES.slice(1)] }))
    return r.code === 0 && r.checked === 5 && r.of === 5
  }],
  ['S12', 'a start anchor that occurs twice is VOID and the count is said', () => {
    const r = run(mkIndex({ post: ['  const LEAGUES = [', '  ];'] }))
    return r.code === 2 && /^VOID {2}src\/index\.js: the start of LEAGUES \(the cron table\) .* occurs 2 times, not once/m.test(text(r))
  }],
  ['S13', 'a start anchor that occurs nowhere is VOID, for each of the three pieces, and the piece is named', () => {
    const a = run(mkIndex().replace('  const LEAGUES = [', '  const LEAGUES2 = ['))
    const b = run(mkIndex().replace('const SOCCER_LEAGUE_LABELS = {', 'const SOCCER_LEAGUE_LABELS2 = {'))
    const c = run(mkIndex(), mkBackfill().replace('function classifySport', 'function classify'))
    return a.code === 2 && /the start of LEAGUES \(the cron table\) \(.* occurs 0 times/.test(text(a)) && b.code === 2 && /the start of SOCCER_LEAGUE_LABELS \(.* occurs 0 times/.test(text(b)) && c.code === 2 && /the start of classifySport \(.* occurs 0 times/.test(text(c))
  }],
  ['S14', 'an end anchor that does not follow its start is VOID, for the cron table and for the classifier', () => {
    const a = run(mkIndex({ closeLeagues: '  ]' }))
    const b = run(mkIndex(), mkBackfill({ banner: '// === something else ===' }))
    return a.code === 2 && /the end of LEAGUES \(the cron table\) .* does not follow its start/.test(text(a)) && b.code === 2 && /the end of classifySport .* does not follow its start/.test(text(b))
  }],
  ['S15', 'a table of the same name indented ten spaces is not the cron table: Copa del Rey in it is never read', () => {
    const r = run(mkIndex())
    return r.code === 0 && r.checked === 5 && !/Copa del Rey/.test(text(r))
  }],
  ['S16', 'a table ends at the first end marker after its start: a later array with a bad soccer row is not read', () => {
    const r = run(mkIndex({ post: ['// later', '  const OTHER = [', row('soccer', 'Copa del Rey'), '  ];'] }))
    return r.code === 0 && r.checked === 5
  }],
  ['S17', 'a table that holds no soccer row, and one that holds no label, are VOID: a check that read nothing does not pass', () => {
    const a = run(mkIndex({ rows: [row('basketball', 'NBA')] }))
    const b = run(mkIndex({ entries: [] }))
    return a.code === 2 && /LEAGUES holds no soccer row/.test(text(a)) && b.code === 2 && /SOCCER_LEAGUE_LABELS holds no label/.test(text(b))
  }],
  ['S18', 'a classifier that calls every name soccer is VOID by its control, not a pass', () => {
    const r = run(mkIndex(), mkBackfill({ tail: 'soccer' }))
    return r.code === 2 && /classifySport calls NBA soccer/.test(text(r))
  }],
  ['S19', 'a classifier that calls the empty name soccer is VOID by its control', () => {
    const r = run(mkIndex(), mkBackfill({ empty: 'soccer' }))
    return r.code === 2 && /classifySport calls the empty name soccer/.test(text(r))
  }],
  ['S20', 'a classifier that does not evaluate is VOID and says so', () => {
    const r = run(mkIndex(), mkBackfill().replace('const s = sport.toLowerCase();', 'const s = ;'))
    return r.code === 2 && /^VOID {2}scripts\/drama-backfill\.mjs: classifySport does not evaluate /m.test(text(r))
  }],
  ['S21', 'a table that is not a plain literal (a call in a row) is VOID and says so', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, '    ...unknownRows(),'] }))
    return r.code === 2 && /^VOID {2}src\/index\.js: LEAGUES \(the cron table\) does not evaluate /m.test(text(r))
  }],
  ['S22', 'the classifier is evaluated, not pattern-matched: a name that only a comment mentions is not a name it knows', () => {
    const r = run(mkIndex(), mkBackfill({ exact: ['epl', 'efl cup'], note: "  // 'serie a' is soccer" }))
    return r.code === 1 && JSONs(named(r)) === JSONs(['Serie A'])
  }],
  ['S23', 'a label the classifier calls another class than other (mlb) is also not soccer, and the class is printed', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, row('soccer', 'MLB')] }))
    return r.code === 1 && JSONs(named(r)) === JSONs(['MLB']) && /^UNCLASSIFIED {2}"MLB" {2}\(LEAGUES\) {2}classifySport returns "mlb"/m.test(text(r))
  }],
  ['S24', 'a label is classified exactly as stored: a trailing space makes a different label, and it is named', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, row('soccer', 'EPL ')] }))
    return r.code === 1 && JSONs(named(r)) === JSONs(['EPL '])
  }],
  ['S25', 'every unclassified label is named, not only the first, in sorted order, and the verdict counts them', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, row('soccer', 'Coppa Italia'), row('soccer', 'Copa del Rey')] }))
    const order = (text(r).match(/^UNCLASSIFIED {2}"([^"]+)"/gm) || []).map((l) => l.slice(15, -1))
    return r.code === 1 && JSONs(order) === JSONs(['Copa del Rey', 'Coppa Italia']) && /^verdict: FAIL: 2 of 7 soccer labels are not called soccer by classifySport/m.test(text(r))
  }],
  ['S26', 'a soccer row with no label is VOID, not skipped', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, "    {sport:'soccer',    league:'x.1'},"] }))
    return r.code === 2 && /is not a non-empty string/.test(text(r))
  }],
  ['S27', 'the report says what it read and what it did not: both tables with their lines and counts, the classifier, the repair on a failure, the not-covered line', () => {
    const ok = text(run())
    const bad = text(run(mkIndex({ rows: [...BASE_ROWS, row('soccer', 'Copa del Rey')] })))
    return ok.split('\n')[0].startsWith('BACKFILL-LABELS-A: ') && /^LEAGUES \(src\/index\.js line 12, the cron table\): 5 soccer rows of 7, 5 distinct labels; read twice, evaluated 5 and text scan 5$/m.test(ok) &&
      /^SOCCER_LEAGUE_LABELS \(src\/index\.js line 4\): 5 labels, 5 distinct; read twice, evaluated 5 and text scan 5$/m.test(ok) && /^classifier: scripts\/drama-backfill\.mjs classifySport \(line 2\)/m.test(ok) &&
      /^not covered: a label another writer stores/m.test(ok) && !/^repair: /m.test(ok) && /^repair: add the exact name to classifySport in scripts\/drama-backfill\.mjs/m.test(bad)
  }],
  ['S28', 'run as a command with --relay DIR: a good tree exits 0, a bad one exits 1 and names the label, a directory with neither source exits 2', () => {
    const me = fileURLToPath(import.meta.url)
    const go = (d) => spawnSync(process.execPath, [me, '--relay', d], { encoding: 'utf8' })
    const g = go(tree(mkIndex(), mkBackfill()))
    const b = go(tree(mkIndex({ rows: [...BASE_ROWS, row('soccer', 'Copa del Rey')] }), mkBackfill()))
    const n = go(tree())
    const half = go(tree(mkIndex()))
    return g.status === 0 && /^verdict: PASS/m.test(g.stdout) && b.status === 1 && /^UNCLASSIFIED {2}"Copa del Rey" /m.test(b.stdout) && n.status === 2 && /^verdict: VOID/m.test(n.stdout) && half.status === 2 && /scripts\/drama-backfill\.mjs cannot be read/.test(half.stdout)
  }],
  ['S29', 'run as a command, a --relay with no directory, an unknown argument, and an unknown argument after a good --relay DIR, each exit 2 with the usage line', () => {
    const me = fileURLToPath(import.meta.url)
    const a = spawnSync(process.execPath, [me, '--relay'], { encoding: 'utf8' })
    const b = spawnSync(process.execPath, [me, '--bogus'], { encoding: 'utf8' })
    const c = spawnSync(process.execPath, [me, '--relay', tree(mkIndex(), mkBackfill()), '--bogus'], { encoding: 'utf8' })
    return a.status === 2 && /^usage: /m.test(a.stderr) && b.status === 2 && /^usage: /m.test(b.stderr) && c.status === 2 && /^usage: /m.test(c.stderr) && c.stdout === ''
  }],
  ['S30', 'an end marker that stands earlier in the file than a table is not that table\'s end: the table is read from its own start', () => {
    const r = run(mkIndex({ pre: ['  const EARLIER = [', '  ];', 'const EARLIEST = {', '};', ''] }))
    return r.code === 0 && r.checked === 5 && r.of === 5
  }],
  ['S31', 'a LEAGUES row that carries no sport is VOID and says so', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, "    {league:'x.1',      label:'Copa del Rey'},"] }))
    return r.code === 2 && /^VOID {2}src\/index\.js: LEAGUES holds a row that does not carry a sport/m.test(text(r))
  }],
  ['S32', 'two blind spots of the same size do not cancel: the readings are compared label for label, not by count', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, `    {sport:"soccer",    league:'x.1',      label:'EPL'},`, `    /* ${row('soccer', 'La Liga').trim()} */`] }))
    return r.code === 2 && /LEAGUES evaluates to 6 soccer labels and a text scan of the same block finds 6 \(evaluated only \[EPL\], text only \[La Liga\]\)/.test(text(r))
  }],
  ['S33', 'a label written twice in one table is one label: it is counted once and the table is named once', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, row('soccer', 'EPL')] }))
    return r.code === 0 && r.checked === 5 && r.of === 5 && /^checked 5 of 5 soccer labels: 5 called soccer by classifySport, 0 not \(LEAGUES 5, SOCCER_LEAGUE_LABELS 5, in both 5\)/m.test(text(r)) &&
      /: 6 soccer rows of 8, 5 distinct labels; read twice, evaluated 6 and text scan 6$/m.test(text(r))
  }],
  ['S34', 'a row written with spaces inside its braces and around its colons and comma is read by the text scan as well as by the evaluation (a formatter must not make the check blind)', () => {
    const r = run(mkIndex({ rows: [...BASE_ROWS, "    { sport: 'soccer' , league: 'x.1', label: 'Premier League' },"] }))
    return r.code === 0 && r.checked === 6 && r.of === 6
  }],
  ['S35', 'the last entry of SOCCER_LEAGUE_LABELS, written with no trailing comma, is read by the line scan as well as by the evaluation', () => {
    const r = run(mkIndex({ entries: [...BASE_ENTRIES.slice(0, -1), "    ucl:        'UEFA Champions League'"] }))
    return r.code === 0 && r.checked === 5 && r.of === 5
  }],
]

if (IS_MAIN && process.argv.includes('--self-test')) {
  let failed = 0
  for (const [id, what, fn] of CASES) {
    let ok = false
    try { ok = fn() === true } catch (e) { ok = false; console.log(`      threw: ${e && e.message}`) }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} ${what}`)
    if (!ok) failed += 1
  }
  console.log(`self-test: ${CASES.length - failed}/${CASES.length}`)
  process.exit(failed ? 1 : 0)
}

if (IS_MAIN) {
  const argv = process.argv.slice(2)
  const ri = argv.indexOf('--relay')
  if (argv.some((a, i) => a !== '--relay' && argv[i - 1] !== '--relay') || (ri >= 0 && !argv[ri + 1])) {
    console.error(`usage: node ${NAME} [--relay DIR] | --self-test`)
    process.exit(2)
  }
  const rep = runDir(path.resolve(ri >= 0 ? argv[ri + 1] : '.'))
  console.log(rep.lines.join('\n'))
  process.exit(rep.code)
}
