#!/usr/bin/env node
/**
 * Rule 90 for scripts/runner-harness-probe.mjs: each mutation breaks ONE thing in a copy of the probe and the copy's own --self-test must go red, by a row that failed (a line starting FAIL). An anchor that is
 * missing or not unique applies nothing and is reported by name; a timeout, or a crash before any row ran, is an ERROR and never a catch (a self-test that did not run cannot have caught anything). A row whose
 * arguments throw ends the self-test with its error and no OK line, which is an ERROR here and never a catch. The unmutated copy must pass first, and passes again at the end (a catch that came from a
 * flake is reported). Every mutation below is declared CAUGHT before the first run. The self-test's own exit code is checked implicitly: a CAUGHT needs exit 1 together with a FAIL line, so a self-test
 * that printed its failures and exited 0 would show as ERROR on every entry. `--only <text>` runs the mutations whose name has the text; `--anchors` only checks that every anchor is unique and applies (no self-test is run).
 *
 * THE COPIES. The probe imports the first probe's statistics and classification from './runner-hang-probe.mjs'. A copy lives outside scripts/, so that import is rewritten, in EVERY copy and in the
 * unmutated baseline alike, to the absolute file URL of the real module (one anchor, asserted unique and applied before anything runs). The copies run from the repository root: the probe reads
 * scripts/mutate-check-retired-model-ids.mjs from there and writes its own default-arm copy of it (the flag taken out) into scripts/ under a name with its process id, so copies running one after the other cannot collide.
 *
 * THE OWNER'S WORDING. The owner's second arm was `NODE_OPTIONS=--no-concurrent-sparkplug`. Node refuses it ("--no-concurrent-sparkplug is not allowed in NODE_OPTIONS", exit 9, on 24.24.0 and 22.24.0, probed
 * 2026-12-31), so the probe puts the flag on the argv of the child the harness starts. Since the flag commit of 2026-12-31 the committed harness carries it and the default arm is a copy with ONE removed string. The mutants below on the arms' files and on the flag arm are the proof that it is there
 * and only there; the probe's own header and the workflow say the same.
 *
 * WHERE THE FLAG SITS in the child's argv (before or after the report flags): V8 reads both the same, so the self-test's /proc watch row passes either way and does not pin it. What pins it is the anchor:
 * the committed harness must hold the flagged argv, flag first, exactly once, and the default copy must be that file with exactly that text taken out (the byte row; the mutants 'the anchor puts the flag
 * after the report flag' and 'the default copy is taken the old way round'). The watch row pins that the flag is on the argv of a child that runs the self-test, in the flag arm and in no other.
 *
 * Also not mutated, and why: the single terms of a stored count against the record (each relabelled entry changes two counts, so a term is covered by its pair); the harness's refusal
 * when GRACE_MS is not found (a crash by another message); the order of the arms' hash fields.
 *
 * THE WORKFLOW. The entries marked 'yml' mutate a COPY of .github/workflows/runner-harness-probe.yml and run the UNMUTATED probe's self-test with RUNNER_HARNESS_PROBE_WORKFLOW pointing at it. The rows it
 * trips read the workflow as TEXT (it places and commits only after a passing check, the rounds bounds and default, the order of the steps, where the file is written, the permission, the timeout): they prove that
 * a line removed or loosened is seen, not that GitHub runs the steps in that order; the dispatch itself is the run.
 *
 * NOT COVERED (Rule 91): a process the harness leaves alive after it ends, and one a killed harness starts while it is being listed (runHarness kills the harness and the descendants it listed: 51 real
 * runs and 14 of 14 real limit kills left none, the review of 2026-12-31; the race is shown only on a double that starts a process every 3 ms); the first probe's own code (scripts/runner-hang-probe.mjs, mutated by scripts/mutate-runner-hang-probe.mjs: the statistics, the classification, summarise, gather()); the workflow that
 * runs this probe (GitHub's running of .github/workflows/runner-harness-probe.yml: its text is read by rows and mutated as above, the dispatch is the run); the argv dispatcher at the foot of the file (--self-test, --check, the probe); the printed
 * table; the destruction of the streams of a harness that was killed (no double holds a pipe open past its own death); a spawn of the real harness that fails (the harness's own files are real).
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

const SRC = 'scripts/runner-harness-probe.mjs'
const raw = readFileSync(SRC, 'utf8')
const IMPORT = "from './runner-hang-probe.mjs'"
if (raw.split(IMPORT).length !== 2) { console.log(`NOT APPLIED  the import of the first probe is found ${raw.split(IMPORT).length - 1} times (want 1): ${IMPORT}`); process.exit(1) }
const YML = '.github/workflows/runner-harness-probe.yml'
const ymlRaw = readFileSync(YML, 'utf8')
const src = raw.replace(IMPORT, () => `from '${pathToFileURL(resolve('scripts/runner-hang-probe.mjs')).href}'`)
const dir = mkdtempSync(join(tmpdir(), 'mutate-runner-harness-probe-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const LIMIT_MS = 240000

const run = (file, env = {}) => {
  const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: LIMIT_MS, cwd: process.cwd(), env: { ...process.env, ...env } })
  const out = `${r.stdout || ''}${r.stderr || ''}`
  if (r.error || r.status === null) return { how: 'error', why: r.error ? r.error.message : `signal ${r.signal}`, out }
  const failedRows = out.split('\n').filter((l) => /^FAIL /.test(l))
  if (r.status === 0 && /^OK: \d+ of \d+ rows passed/m.test(out)) return { how: 'pass', out }
  if (r.status === 1 && failedRows.length > 0) return { how: 'red', rows: failedRows.length, first: failedRows[0].replace(/\s+/g, ' ').slice(0, 110), out }
  return { how: 'error', why: `exit ${r.status} with ${failedRows.length} failed rows`, out }
}

const M = [
  // what the harness prints
  ['the NOTE line is read without waiting for its newline', "exit(?: \\((.*)\\))?\\n/m,", "exit(?: \\((.*)\\))?$/m,"],
  ['k and n of the NOTE line are swapped', "final: f ? { k: Number(f[1]), n: Number(f[2]),", "final: f ? { k: Number(f[2]), n: Number(f[1]),"],
  ['the labels of the NOTE line are not split', "f[3].split('; ')", "[f[3]]"],
  ['a NOTE line without labels reads as one empty label', "f[3] === undefined ? [] :", "f[3] === undefined ? [''] :"],
  ['caught and not-caught are swapped in the summary', "{ mutations: Number(s[1]), caught: Number(s[2]), bad: Number(s[3]) }", "{ mutations: Number(s[1]), caught: Number(s[3]), bad: Number(s[2]) }"],
  ['the child lines are never read', "children: childLines.map((l) => RE.child.exec(l)).filter(Boolean)", "children: childLines.map((l) => RE.child.exec(l)).filter(() => false)"],
  ['the kill time is read from the wrong group', "killedMs: Number(m[4])", "killedMs: Number(m[3])"],
  ['the HUNG lines are never read', "hung: hungLines.map((l) => RE.hung.exec(l)).filter(Boolean)", "hung: hungLines.map((l) => RE.hung.exec(l)).filter(() => false)"],
  ['a HUNG line always says its verdict was printed', "verdictPrinted: m[4] === 'its verdict printed'", "verdictPrinted: true"],
  ['lines in a format that is not read are dropped', "unparsed: [...childLines.filter((l) => !RE.child.test(l)), ...hungLines.filter((l) => !RE.hung.test(l))],", "unparsed: [],"],
  ['HUNG lines in a format that is not read are dropped', ", ...hungLines.filter((l) => !RE.hung.test(l))],", "],"],
  ['child lines in a format that is not read are dropped', "unparsed: [...childLines.filter((l) => !RE.child.test(l)),", "unparsed: ["],
  ['ERROR lines are never counted', "errors: lines.filter((l) => l.startsWith('  ERROR ')).length,", "errors: 0,"],
  ['mutation lines that are not CAUGHT are never counted', "notCaught: lines.filter((l) => /^(NOT CAUGHT|NOT APPLIED|ERROR) /.test(l)).length,", "notCaught: 0,"],
  ['only NOT CAUGHT is a mutation line that is not CAUGHT', "/^(NOT CAUGHT|NOT APPLIED|ERROR) /.test(l)", "/^(NOT CAUGHT) /.test(l)"],
  ['a FAIL: line is never seen', "failed: lines.some((l) => l.startsWith('FAIL: ')),", "failed: false,"],
  // the judge
  ['a harness that did not end is not a reason', "if (st.exitHung) why.push(", "if (false) why.push("],
  ['a signal is not a reason', "else if (st.signal) why.push(", "else if (false) why.push("],
  ['an exit code other than 0 is not a reason', "else if (st.code !== 0) why.push(", "else if (false) why.push("],
  ['a missing NOTE line is not a reason', "if (!p.final) why.push(", "if (false) why.push("],
  ['a missing summary line is not a reason', "if (!p.summary) why.push(", "if (false) why.push("],
  ['mutations that were not all caught are not a reason', "if (p.summary.caught !== p.summary.mutations || p.summary.bad !== 0) why.push(", "if (false) why.push("],
  ['the baselines are not counted in the NOTE line', "p.final.n !== p.summary.mutations + BASELINES", "p.final.n !== p.summary.mutations"],
  ['a NOTE line that counts fewer runs than were made is not a reason', "if (p.final && p.final.n !== p.summary.mutations + BASELINES) why.push(", "if (false) why.push("],
  ['k against the child lines is not compared', "if (p.children.length !== p.final.k) why.push(", "if (false) why.push("],
  ['k against the HUNG lines is not compared', "if (p.hung.filter((h) => !h.exitedOpen).length !== p.final.k) why.push(", "if (false) why.push("],
  ['the labels are not compared', "if (p.final.labels.join('; ') !== p.children.map((c) => c.label).join('; ')) why.push(", "if (false) why.push("],
  ['a HUNG line that printed no verdict is not a reason', "if (p.hung.some((h) => !h.verdictPrinted)) why.push(", "if (false) why.push("],
  ['lines in a format that is not read are not a reason', "if (p.unparsed.length) why.push(", "if (false) why.push("],
  ['ERROR lines are not a reason', "if (p.errors) why.push(", "if (false) why.push("],
  ['mutation lines that are not CAUGHT are not a reason', "if (p.notCaught) why.push(", "if (false) why.push("],
  ['a FAIL: line is not a reason', "if (p.failed) why.push(", "if (false) why.push("],
  ['a clean run with a child read by its verdict is "ended"', "how: why.length ? 'unexpected' : k > 0 ? 'hung' : 'ended'", "how: why.length ? 'unexpected' : 'ended'"],
  ['a clean run with no such child is "hung"', "k > 0 ? 'hung' : 'ended'", "k >= 0 ? 'hung' : 'ended'"],
  ['n and k are swapped in the judgement', "n: p.final ? p.final.n : null, k,", "n: p.final ? p.final.k : null, k,"],
  ['the account of a hung child is not capped', ".join('\\n').slice(0, 3000)", ".join('\\n').slice(0, 3000000)"],
  ['the account of a hung child ends at its first line', "l.forEach((x, i) => { if (x.startsWith('  NOTE  ')) b = i })", "void 0"],
  // the driver
  ['the hang timer fires at once', "hangTimer = setTimeout(() => finish('hang'), hangMs)", "hangTimer = setTimeout(() => finish('hang'), 0)"],
  ['a harness that did not end is read as one that closed', "hangTimer = setTimeout(() => finish('hang'), hangMs)", "hangTimer = setTimeout(() => finish('close', { code: 0 }), hangMs)"],
  ['the limit is still counted after the NOTE line', "clearTimeout(limitTimer) // from here the hang timer decides", "void 0 // from here the hang timer decides"],
  ['the limit reads a harness as closed', "const limitTimer = setTimeout(() => finish('limit'), limitMs)", "const limitTimer = setTimeout(() => finish('close', { code: 0 }), limitMs)"],
  ['a hung or stuck harness is not killed', "try { child.kill('SIGKILL') } catch (_) {} // catch-ok: the process exited between the decision and the kill", "void 0"],
  ['the descendants of a hung or stuck harness are not killed', "for (const k of kids ?? [])", "for (const k of [])"],
  ['no thread snapshot is taken', "const threads = live ? snapshot(child.pid) : undefined", "const threads = undefined"],
  ['no descendants are listed', "const kids = live ? descendants(child.pid) : undefined", "const kids = []"],
  ['only a harness past its limit is killed', "const live = kind === 'limit' || kind === 'hang'", "const live = kind === 'limit'"],
  ['the head of the output is not kept', "stdoutHead: j.how === 'unexpected' || j.how === 'stuck-before-verdict' ? headTail(stdout) : undefined,", "stdoutHead: undefined,"],
  ['the exit code of a closed harness is dropped', "finish('close', { code, signal })", "finish('close', {})"],
  ['the signal of a closed harness is dropped', "finish('close', { code, signal })", "finish('close', { code, signal: null })"],
  ['the NOTE time is a clock, not a duration', "noteMs: noteAt === null ? null : noteAt - t0,", "noteMs: noteAt === null ? null : noteAt,"],
  ['the exit time is measured from the start', "Math.max(0, (exitedAt ?? now) - noteAt)", "Math.max(0, (exitedAt ?? now) - t0)"],
  ['any output counts as the NOTE line', "if (noteAt !== null || !RE.final.test(stdout)) return", "if (noteAt !== null) return"],
  ['a command that cannot be started is a run', "if (kind === 'error') { resolve({ how: 'error', error: st.error, ms }); return }", "void 0"],
  ['a spawn that throws is not caught', "catch (e) { resolve({ how: 'error', error: e.message }); return }", "catch (e) { throw e }"],
  ['the started processes are not registered', "if (child.pid) SPAWNED.add(child.pid)", "void 0"],
  ['the stuck harness has the wrong reason', "reasons: [`no NOTE line ${limitMs} ms after the start`]", "reasons: [`no NOTE line ${hangMs} ms after the start`]"],
  // one arm
  ['children are counted over every run that had a k', "const hungRuns = records.filter((r) => r.how === 'hung')", "const hungRuns = records.filter((r) => r.k > 0)"],
  ['only the first label of a run is counted', "for (const l of r.labels) byLabel[l] = (byLabel[l] ?? 0) + 1", "byLabel[r.labels[0]] = (byLabel[r.labels[0]] ?? 0) + 1"],
  ['children run are counted over every record', "children: { run: clean.reduce((s, r) => s + r.n, 0),", "children: { run: records.reduce((s, r) => s + r.n, 0),"],
  ['a signal is not an exit code key', "const key = r.signal ? `signal ${r.signal}` : r.code === undefined", "const key = r.code === undefined"],
  ['the harness that did not end is not counted', "harnessExitHung: records.filter((r) => r.exitHung).length,", "harnessExitHung: 0,"],
  ['the hung samples are not bounded', "hungSamples: hungRuns.slice(0, 3)", "hungSamples: hungRuns"],
  ['the not-clean samples are not bounded', "|| r.how === 'error').slice(0, 3)", "|| r.how === 'error')"],
  ['the first probe\'s per-child fields stay', "const { exitAfterVerdictMs, hungThreads, unexpectedSamples, ...base } = summarise(name, flags, records)", "const { ...base } = summarise(name, flags, records)"],
  ['the maximum is the first value', "max: s.length ? s[s.length - 1] : null", "max: s.length ? s[0] : null"],
  ['the baselines are 0', "export const BASELINES = 2", "export const BASELINES = 0"],
  // the arms' files
  ['the flag arm needs another flag', "needs: 'concurrent-sparkplug' },\n]", "needs: 'sparkplug' },\n]"],
  ['the flag arm runs the default copy', "flags: [FLAG], argv: [real],", "flags: [FLAG], argv: [copy],"],
  ['the default arm runs the committed harness', "{ name: 'default', flags: [], argv: [copy] },", "{ name: 'default', flags: [], argv: [real] },"],
  ['the default copy is not written', "writeFileSync(copyPath, copy)", "void 0"],
  ['the cleanup does not remove the copy', "cleanup: () => rmSync(copyPath, { force: true }),", "cleanup: () => {},"],
  ['the copy is hashed as the harness', "defaultArmCopy: sha(copy),", "defaultArmCopy: sha(src),"],
  ['the default copy is taken the old way round', "applyOnce(src, [ANCHOR_ARGV[1], ANCHOR_ARGV[0]], 'the harness child argv, flagged')", "applyOnce(src, ANCHOR_ARGV, 'the harness child argv, flagged')"],
  ['the default copy keeps the flag', "applyOnce(src, [ANCHOR_ARGV[1], ANCHOR_ARGV[0]], 'the harness child argv, flagged')", "applyOnce(src, [ANCHOR_ARGV[1], ANCHOR_ARGV[1]], 'the harness child argv, flagged')"],
  ['the anchor puts the flag after the report flag', "`runChild(process.execPath, ['${FLAG}', '--report-on-signal',`]", "`runChild(process.execPath, ['--report-on-signal', '${FLAG}',`]"],
  ['--check reads only the newest schema', "if (art.schema !== SCHEMA && art.schema !== SCHEMA_V1) bad.push", "if (art.schema !== SCHEMA) bad.push"],
  ['the newest schema is written as the old one', "export const SCHEMA = 'field.runner-harness-probe.v2'", "export const SCHEMA = 'field.runner-harness-probe.v1'"],
  ['the coverage of the new schema says what the old one said', "${art.schema === SCHEMA_V1 ? \"the flag arm is a copy", "${art.schema !== SCHEMA_V1 ? \"the flag arm is a copy"],
  ['the reading of the new schema says what the old one said', "${art.schema === SCHEMA_V1 ? 'the harness as it is'", "${art.schema !== SCHEMA_V1 ? 'the harness as it is'"],
  // the reading
  ['the coverage takes the rounds from the request', "${art.settings.roundsCompleted} of ${art.settings.roundsRequested} rounds each (", "${art.settings.roundsRequested} of ${art.settings.roundsRequested} rounds each ("],
  ['the coverage forgets what is not covered', "in both arms; NOT covered: earlier steps of a job", "in both arms; covered: earlier steps of a job"],
  ['the reading prints the lower bound as the upper', "per-run rate is ${(d.hungWilson95[1] * 100)", "per-run rate is ${(d.hungWilson95[0] * 100)"],
  ['the reading leaves out the children', "for (const x of a) if (x.status === 'RAN') lines.push(", "for (const x of []) if (x.status === 'RAN') lines.push("],
  ['the labels are ordered by fewest first', "y[1] - x[1] ||", "x[1] - y[1] ||"],
  ['the runs that were not clean are not counted in the reading', "(lost(x) > 0 ? `; ${lost(x)} of ${x.n} harness runs were not clean", "(false ? `; ${lost(x)} of ${x.n} harness runs were not clean"],
  ['ON and OFF are swapped in the reading', "f.default === 'off' ? '--concurrent-sparkplug is OFF", "f.default === 'on' ? '--concurrent-sparkplug is OFF"],
  ['a run stopped early does not say so', "if (art.settings.roundsCompleted < art.settings.roundsRequested) lines.push(", "if (false) lines.push("],
  // the probe
  ['the rounds are not validated', "if (!Number.isInteger(rounds) || rounds < 1) throw", "if (false) throw"],
  ['the hang time is not checked against the limit', "if (!(hangMs > 0) || !(limitMs > hangMs)) throw", "if (false) throw"],
  ['an old artifact is kept', "rmSync(out, { force: true }) // an artifact left", "void 0 // an artifact left"],
  ['the arms are not cleaned up after a failure', "} finally { prepared.cleanup() }", "} finally { void 0 }"],
  ['an arm whose preflight is not clean runs', "if (r.how !== 'ended' && r.how !== 'hung') {", "if (false) {"],
  ['the arm order does not rotate', "const order = armOrder(live, round)", "const order = live"],
  ['the time budget is never checked', "if (now() - t0 > budgetMs) {", "if (false) {"],
  ['the time budget is counted from zero', "if (now() - t0 > budgetMs) {", "if (now() > budgetMs) {"],
  ['the exit code is always 0', "return exitCodeFor(arms, art.settings)", "return 0"],
  ['the rounds completed are never counted', "      completed++\n", "      void 0\n"],
  ['the first position is never counted', "first[order[0].name]++", "void 0"],
  ['a flag the V8 does not list is run anyway', "if (d.needs && !facts.flags[d.needs].known) {", "if (false) {"],
  ['the coverage line is not stored', "art.coverage = coverageLine(art)", "art.coverage = ''"],
  ['the reading is not stored', "art.reading = readingLines(art)", "art.reading = []"],
  // the check
  ['the schema is not checked', "if (art.schema !== SCHEMA && art.schema !== SCHEMA_V1) bad.push(", "if (false) bad.push("],
  ['the subject of a v2 artifact is not checked', "if (art.schema === SCHEMA) {\n    const s = art.subject ?? {}", "if (false) {\n    const s = art.subject ?? {}"],
  ['the flag the default copy removed is not checked', "if (s.removed !== FLAG) bad.push(", "if (false) bad.push("],
  ['the anchor of the subject is not checked', "if (s.anchor !== ANCHOR_ARGV[1]) bad.push(", "if (false) bad.push("],
  ['the hashes of the subject need not be hashes', "if (!/^[0-9a-f]{64}$/.test(s.sha256?.harness ?? '') ||", "if (false ||"],
  ['the two hashes of the subject may be equal', "|| s.sha256.harness === s.sha256.defaultArmCopy) bad.push(", ") bad.push("],
  ['the NOT-RUN reason does not say the committed harness cannot start', "so that harness cannot start its children on this node", "so nothing follows"],
  ['an open stream is not a defect', "if (a.streamOpen !== 0) bad.push(", "if (false) bad.push("],
  ['n against the rounds completed is not checked', "if (a.n !== art.settings.roundsCompleted) bad.push(", "if (false) bad.push("],
  ['the stored interval is not checked', "if (JSON.stringify(a.hungWilson95) !== JSON.stringify(wilson(a.hung, a.verdictRead))) bad.push(", "if (false) bad.push("],
  ['byVerdict against byLabel is not checked', "if (c.byVerdict !== Object.values(c.byLabel).reduce((s, x) => s + x, 0)) bad.push(", "if (false) bad.push("],
  ['fewer children than hung runs is not a defect', "if (c.byVerdict < a.hung) bad.push(", "if (false) bad.push("],
  ['the children run count is not checked', "if (c.run !== a.verdictRead * c.perRun) bad.push(", "if (false) bad.push("],
  ['more children than a hung run holds is not a defect', "if (c.byVerdict > a.hung * c.perRun) bad.push(", "if (false) bad.push("],
  ['the exit codes are not added up', "if (Object.values(a.exitCodes).reduce((s, x) => s + x, 0) !== a.n) bad.push(", "if (false) bad.push("],
  ['a harness that did not end more often than runs were unexpected is not a defect', "if (a.harnessExitHung > a.unexpected) bad.push(", "if (false) bad.push("],
  ['the stored analysis is not re-derived', "if (JSON.stringify(again) !== JSON.stringify(art.analysis)) bad.push(", "if (false) bad.push("],
  ['the stored coverage is not re-derived', "if (art.coverage !== coverageLine(art)) bad.push(", "if (false) bad.push("],
  ['the stored reading is not re-derived', "if (JSON.stringify(art.reading) !== JSON.stringify(readingLines(art))) bad.push(", "if (false) bad.push("],
  ['the run id is not checked', "if (runId !== undefined && art.facts?.runner?.runId !== runId) bad.push(", "if (false) bad.push("],
  ['a defect still exits 0', "return bad.length ? 1 : 0\n}", "return 0\n}"],
  // the exit-open HUNG line, the account kept, the per-run record, the logged counts, the key, the stored settings (review of 2026-12-31)
  ['a HUNG line for an exited child is read as a live one', "exitedOpen: m[5].startsWith('the process had exited') })),", "exitedOpen: false })),"],
  ['every HUNG line is read as an exited child', "exitedOpen: m[5].startsWith('the process had exited') })),", "exitedOpen: true })),"],
  ['a HUNG line for an exited child is not a reason', "if (p.hung.some((h) => h.exitedOpen)) why.push(", "if (false) why.push("],
  ['exit-open HUNG lines are still counted against k', "if (p.hung.filter((h) => !h.exitedOpen).length !== p.final.k) why.push(", "if (p.hung.length !== p.final.k) why.push("],
  ['the harness account is kept only for clean hung runs', "hungText: parsed.hung.length ? hungText(stdout) : undefined,", "hungText: j.how === 'hung' ? hungText(stdout) : undefined,"],
  ['the account of an unexpected run is not kept in its sample', "error: r.error, hungText: r.hungText, stdoutHead: r.stdoutHead,", "error: r.error, stdoutHead: r.stdoutHead,"],
  ['the children per run come from the first record', "perRun: clean.length ? clean[0].n : null", "perRun: records.length ? records[0].n : null"],
  ['the position is not recorded per run', "${r.pos ?? 'none'} ${r.how}", "none ${r.how}"],
  ['the k is not recorded per run', "${r.how} ${r.k ?? 'none'} ${r.ms ?? 'none'}", "${r.how} none ${r.ms ?? 'none'}"],
  ['the round of a per-run entry is always 1', "perRun: records.map((r, i) => `${i + 1} ${r.pos", "perRun: records.map((r, i) => `1 ${r.pos"],
  ['the position is not given to the records', "{ hangMs, limitMs })), pos })", "{ hangMs, limitMs })), pos: 0 })"],
  ['the logged count of the harness is 9 of 92', "export const LOGGED = { all: { hung: 8, n: 92 },", "export const LOGGED = { all: { hung: 9, n: 92 },"],
  ['the later logged count is 8 of 45', "later: { hung: 8, n: 46 } }", "later: { hung: 8, n: 45 } }"],
  ['the logged line compares with the later count twice', "fisher(d.hung, d.verdictRead, LOGGED.all.hung, LOGGED.all.n)", "fisher(d.hung, d.verdictRead, LOGGED.later.hung, LOGGED.later.n)"],
  ['the logged line is not printed', "if (d.status === 'RAN' && d.verdictRead > 0) lines.push(`this VM's default arm", "if (false) lines.push(`this VM's default arm"],
  ['the hung rounds are not listed', "for (const x of a) if (x.status === 'RAN' && x.hung > 0) { const r =", "for (const x of a) if (false) { const r ="],
  ['the hung rounds are not capped', "r.slice(0, 20).join(', ')", "r.join(', ')"],
  ['the key line leaves out alpha', "lines.push(`key: alpha ${ALPHA}, Fisher exact two-sided; ", "lines.push(`key: Fisher exact two-sided; "],
  ['the key forgets the labels of the arms', "[...new Set([an.default, ...Object.values(an.arms)])]", "[...new Set([an.default])]"],
  ['the NOT-REPRODUCED line says no comparison is possible', "on this VM: there is no hang in it for a flag to remove; the 95% upper bound on its per-run rate is ${", "on this VM: no comparison is possible; the 95% upper bound on its per-run rate is ${"],
  ['the other-way-round clause is dropped', "${a.slice(1).some((x) => x.status === 'RAN' && x.hung > 0) ?", "${false ?"],
  ['the coverage line gives the probe\'s wait as the child\'s grace', "${art.settings.childGraceMs} ms later", "${art.settings.hangMs} ms later"],
  ['the child grace is not stored', "limitMs, budgetS: budgetMs / 1000, childGraceMs },", "limitMs, budgetS: budgetMs / 1000 },"],
  ['the child grace is 0', "const childGraceMs = Number(grace[1])", "const childGraceMs = 0"],
  ['the budget is not stored', "budgetS: budgetMs / 1000, childGraceMs },", "childGraceMs },"],
  ['the hang time is not stored', "firstPosition: first, hangMs, limitMs,", "firstPosition: first, limitMs,"],
  ['the limit is not stored', "firstPosition: first, hangMs, limitMs,", "firstPosition: first, hangMs,"],
  ['the subject is not stored', "subject: prepared.subject, facts, arms,", "subject: undefined, facts, arms,"],
  ['a preflight run that is hung fails the arm', "if (r.how !== 'ended' && r.how !== 'hung') {", "if (r.how !== 'ended') {"],
  ['arms that did not run are counted by --check', "    if (a.status !== 'RAN') continue\n    // the per-run record", "    if (false) continue\n    // the per-run record"],
  ['the k of the per-run entries are not added up', "if (pr.filter((x) => x[2] === 'hung').reduce((s, x) => s + Number(x[3]), 0) !== c.byVerdict) bad.push(", "if (false) bad.push("],
  ['the rounds of the per-run entries are not checked', "if (pr.some((x, i) => Number(x[0]) !== i + 1)) bad.push(", "if (false) bad.push("],
  ['firstPosition is not compared with the per-run entries', "if (art.settings.firstPosition?.[a.name] !== pr.filter((x) => x[1] === '0').length) bad.push(", "if (false) bad.push("],
  ['the positions of a round are not checked', "if (ranArms.map((a) => a.perRun?.[i]?.split(' ')[1]).sort().join() !== ranArms.map((_, j) => j).join()) {", "if (false) {"],
  // the workflow's own text (a copy of .github/workflows/runner-harness-probe.yml is mutated and the unmutated probe's self-test is pointed at it by RUNNER_HARNESS_PROBE_WORKFLOW)
  ['the workflow places a failed check\'s artifact', "- name: Place the artifact\n        if: steps.check.outcome == 'success'", "- name: Place the artifact\n        if: always()", 'yml'],
  ['the workflow commits a failed check\'s artifact', "- name: Commit the artifact\n        if: steps.check.outcome == 'success'", "- name: Commit the artifact\n        if: always()", 'yml'],
  ['the workflow takes fewer than 3 rounds', "[ \"$ROUNDS\" -lt 3 ] || ", "", 'yml'],
  ['the workflow takes 10000 rounds', "[ \"$ROUNDS\" -gt 1000 ]", "[ \"$ROUNDS\" -gt 10000 ]", 'yml'],
  ['the workflow takes only 300 rounds', "[ \"$ROUNDS\" -gt 1000 ]", "[ \"$ROUNDS\" -gt 300 ]", 'yml'],
  ['the workflow takes rounds that are not whole numbers', "case \"$ROUNDS\" in ''|*[!0-9]*) echo \"rounds must be a whole number, got '$ROUNDS'\"; exit 1;; esac", "true", 'yml'],
  ['the workflow defaults to 300 rounds', "default: '100'", "default: '300'", 'yml'],
  ['the workflow writes the probe straight into outbox', "--rounds \"$ROUNDS\" --out \"$RUNNER_TEMP/runner-harness-probe.json\"", "--rounds \"$ROUNDS\" --out outbox/runner-harness-probe-latest.json", 'yml'],
  ['the workflow checks without this run\'s id', " --run-id \"$GITHUB_RUN_ID\"", "", 'yml'],
  ['the workflow does not run the self-test', "run: node scripts/runner-harness-probe.mjs --self-test", "run: true", 'yml'],
  ['the workflow commits another file', "PROBE_PATHS='outbox/runner-harness-probe-latest.json'", "PROBE_PATHS='outbox/runner-hang-probe-latest.json'", 'yml'],
  ['the workflow may only read', "contents: write", "contents: read", 'yml'],
  ['the workflow is cut off after 120 minutes', "timeout-minutes: 75", "timeout-minutes: 120", 'yml'],
  ['the workflow is cut off after 45 minutes, before its budget', "timeout-minutes: 75", "timeout-minutes: 45", 'yml'],
  ['the workflow gives the probe no budget of its own', " --budget-s 3300", "", 'yml'],
  ['the workflow gives the probe a budget longer than the job', "--budget-s 3300", "--budget-s 9000", 'yml'],
  ['a budget that is not a number is accepted', "if (!(budgetMs > 0)) throw", "if (false) throw"],
  ['a budget of zero or less is accepted', "if (!(budgetMs > 0)) throw", "if (Number.isNaN(budgetMs)) throw"],
  ['the workflow gives the probe a budget too short for 1000 rounds', "--budget-s 3300", "--budget-s 1800", 'yml'],
  ['the workflow\'s budget is one second past what the job leaves room for', " --budget-s 3300", " --budget-s 3581", 'yml'],
  ['the workflow\'s budget is one second short of 1000 rounds with a quarter to spare', " --budget-s 3300", " --budget-s 3149", 'yml'],
  ['the workflow\'s budget carries a unit the probe cannot read', " --budget-s 3300", " --budget-s 3300s", 'yml'],
  ['the workflow\'s budget is in a comment', " --budget-s 3300\n", " # --budget-s 3300\n", 'yml'],
  ['the workflow lengthens the harness limit', " --budget-s 3300", " --budget-s 3300 --limit-ms 900000", 'yml'],
  ['the workflow shortens the harness hang time', " --budget-s 3300", " --budget-s 3300 --hang-ms 299000", 'yml'],
  ['the probe step has a timeout of its own', "        id: run\n", "        id: run\n        timeout-minutes: 10\n", 'yml'],
  ['the dispatch description says 3 to 300', "Rounds per arm, 3 to 1000 (", "Rounds per arm, 3 to 300 (", 'yml'],
  ['the workflow takes a round count of any number of digits', "[ \"${#ROUNDS}\" -gt 4 ] || ", "", 'yml'],
  ['the workflow\'s Result accepts any exit code', "[ \"$code\" = \"0\" ] || [ \"$code\" = \"3\" ]", "true", 'yml'],
  ['the stored counts are not compared with the per-run record', "for (const [k, v] of Object.entries(derived)) if (a[k] !== v) bad.push(", "for (const [k, v] of Object.entries(derived)) if (false) bad.push("],
  ['the clean runs of the record are the ended ones only', "derived.verdictRead = derived.ended + derived.hung", "derived.verdictRead = derived.ended"],
  ['the hung runs of the record are the ended ones', "hung: of('hung'), stuck:", "hung: of('ended'), stuck:"],
  ['the stuck runs of the record are the errors', "stuck: of('stuck-before-verdict'), unexpected:", "stuck: of('error'), unexpected:"],
  ['the unexpected runs of the record are the stuck ones', "unexpected: of('unexpected'), errors:", "unexpected: of('stuck-before-verdict'), errors:"],
  ['the length of the record is not n', "const derived = { n: pr.length,", "const derived = { n: a.n,"],
  ['the positions are checked over one round only', "for (let i = 0; i < (ranArms[0]?.perRun?.length ?? 0); i++) if (", "for (let i = 0; i < 1; i++) if ("],
  // the defaults
  ['the default number of rounds is 300', "export const DEFAULTS = { rounds: 100,", "export const DEFAULTS = { rounds: 300,"],
  ['the default hang time is 1 s', "hangMs: 10000, limitMs: 300000,", "hangMs: 1000, limitMs: 300000,"],
  ['the default limit is below the hang time', "limitMs: 300000, budgetS: 1800", "limitMs: 5000, budgetS: 1800"],
  ['the default budget leaves no room in the 75 minute job', "budgetS: 1800, out:", "budgetS: 4500, out:"],
]

const anchorsOnly = process.argv.includes('--anchors')
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null
const baseFile = join(dir, 'clean.mjs'); writeFileSync(baseFile, src)
const b = anchorsOnly ? { how: 'pass', out: '' } : run(baseFile)
if (b.how !== 'pass') { console.log(`FAIL: the self-test is not green on an unmutated copy (${b.how}${b.why ? `: ${b.why}` : ''}).\n${b.out.split('\n').filter((l) => /^FAIL /.test(l)).join('\n')}`); process.exit(1) }
console.log(anchorsOnly ? 'anchors only: no self-test is run\n' : 'baseline: the self-test passes on an unmutated copy\n')

let caught = 0, bad = 0
let selected = 0
for (const [i, [name, from, to, target]] of M.entries()) {
  if (only && !name.includes(only)) continue
  selected++
  const text = target === 'yml' ? ymlRaw : src
  const n = text.split(from).length - 1
  if (n !== 1) { console.log(`NOT APPLIED  ${name}  (anchor found ${n} times)`); bad++; continue }
  if (from === to) { console.log(`NOT APPLIED  ${name}  (the replacement equals the anchor)`); bad++; continue }
  if (anchorsOnly) { console.log(`APPLIED      ${name}`); caught++; continue }
  const f = join(dir, `m${i}.mjs`), y = join(dir, `m${i}.yml`)
  if (target === 'yml') writeFileSync(y, ymlRaw.replace(from, () => to)); else writeFileSync(f, src.replace(from, () => to))
  const r = target === 'yml' ? run(baseFile, { RUNNER_HARNESS_PROBE_WORKFLOW: y }) : run(f)
  if (r.how === 'red') { console.log(`CAUGHT       ${name}  (${r.rows} row${r.rows === 1 ? '' : 's'} red; first: ${r.first})`); caught++ }
  else { console.log(`${r.how === 'pass' ? 'NOT CAUGHT  ' : 'ERROR       '} ${name}${r.why ? `  (${r.why})` : ''}`); bad++ }
}
const b2 = anchorsOnly ? { how: 'pass' } : run(baseFile)
if (b2.how !== 'pass') { console.log(`FAIL: the unmutated copy is not green at the end (${b2.how}${b2.why ? `: ${b2.why}` : ''}): a catch above may be a flake.`); bad++ }
else if (!anchorsOnly) console.log('\nbaseline again: the self-test passes on the unmutated copy after the last mutation')
if (only && selected === 0) { console.log(`NOT APPLIED  --only ${JSON.stringify(only)} matches no mutation`); bad++ }
console.log(`\n${only ? `${selected} of ${M.length} mutations (only those whose name has ${JSON.stringify(only)})` : `${M.length} mutations`}: ${caught} ${anchorsOnly ? 'anchors applied once' : 'caught'}, ${bad} not ${anchorsOnly ? 'applied' : 'caught, not applied or errored'}`)
process.exitCode = bad === 0 ? 0 : 1
