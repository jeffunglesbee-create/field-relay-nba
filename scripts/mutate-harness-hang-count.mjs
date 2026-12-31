#!/usr/bin/env node
/**
 * Rule 90 for scripts/harness-hang-count.mjs: each mutation breaks ONE thing in a copy of the counter and the copy's own --self-test must go red, by a row that failed (a line starting FAIL). An anchor that is
 * missing or not unique applies nothing and is reported by name; a timeout, or a crash before any row ran, is an ERROR and never a catch (a self-test that did not run cannot have caught anything). A row whose
 * arguments throw ends the self-test with its error and no OK line, which is an ERROR here and never a catch. The unmutated copy must pass first and passes again at the end (a catch that came from a flake is reported). A CAUGHT needs exit 1 together with a FAIL line.
 * `--only <text>` runs the mutations whose name has the text; `--anchors` only checks that every anchor is unique and applies (no self-test is run).
 *
 * The copy keeps the counter's own file name in a directory of its own (the counter finds out that it is the main module by its file name) and runs from the repository root: its self-test reads the
 * two log fixtures, the workflows and the git history from there.
 *
 * EQUIVALENT, NOT MUTATED (each looked at, and why): the lower bound of the sum in the Fisher test (Math.max(0, K - n2)): the binomial of a negative remainder is 0 by the product it is computed with, so a
 * term below the bound adds nothing; the strictness of 'p < alpha' (a p of exactly alpha does not occur in an exact test of integers at 0.01); a Fisher test with its two windows swapped (the test is symmetric,
 * and a row says so); the rounding of the printed percentages; the order the two workflows are listed in (the rows are sorted by creation time afterwards, and a row says so); the set of run ids a frozen control is matched against being taken from every window of the control's rows and not from its pre rows (a run id is in one window only, and the fresh rows are matched by id); the early `if (k === 0) return null` of the runs-needed search (without it the search ends at 5000 and returns the same null, only slower); the `flagSha &&` guard before the flag-commit lookup (git answers 128, not 0, for a commit that is not given, and the same window comes out).
 *
 * NOT COVERED (Rule 91): the real `gh` and real `git` (every row runs on doubles; the real run is the one that wrote outbox/harness-hang-count-control-2026-12-31.json and the ones that follow); what GitHub
 * returns for a log that has been deleted or for a run that is still queued (the double throws for a log it does not hold, and lists only completed runs); the printed table's spacing.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/harness-hang-count.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-harness-hang-count-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const LIMIT_MS = 120000

const run = (file) => {
  const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: LIMIT_MS, cwd: process.cwd() })
  const out = `${r.stdout || ''}${r.stderr || ''}`
  if (r.error || r.status === null) return { how: 'error', why: r.error ? r.error.message : `signal ${r.signal}`, out }
  const failedRows = out.split('\n').filter((l) => /^FAIL /.test(l))
  if (r.status === 0 && /^OK: \d+ of \d+ rows passed/m.test(out)) return { how: 'pass', out }
  if (r.status === 1 && failedRows.length > 0) return { how: 'red', rows: failedRows.length, first: failedRows[0].replace(/\s+/g, ' ').slice(0, 110), out }
  return { how: 'error', why: `exit ${r.status} with ${failedRows.length} failed rows`, out }
}

// [name, anchor, replacement]: every one is declared CAUGHT before the first run
const M = [
  // reading a log: the NOTE line
  ['the NOTE line may have text after it', "exit(?: \\((.*)\\))?$/", "exit(?: \\((.*)\\))?/"],
  ['the NOTE line may have text before it', "const NOTE_RE = /^NOTE:", "const NOTE_RE = /NOTE:"],
  ['the NOTE line needs only its first words', "self-test runs were read by their verdict and not by their exit(?:", "self-test runs(?:"],
  ['two NOTE lines are read as one', "if (notes.length > 1) return unread(", "if (notes.length > 2) return unread("],
  ['no NOTE line is read as a clean run', "if (notes.length === 0) return unread('no NOTE line in the step block')", "if (notes.length === 0) return { ok: true, k: 0, n: 12, labels: [], noVerdict: 0, noVerdictLabels: [], mutations: null, image, otherHung }"],
  ['a count of children that is not 12 is read', "if (n !== WANT_CHILDREN) return unread(", "if (false) return unread("],
  ['more hung children than children is read', "if (k > n) return unread(", "if (false) return unread("],
  ['a label count that is not K is read', "if (labels.length !== 0 && labels.length !== k) return unread(", "if (false) return unread("],
  ['the labels are split on commas', "m[3].split('; ')", "m[3].split(', ')"],
  ['the timestamp is not stripped', "export const stripTs = (line) => line.replace(/\\r$/, '').replace(/^\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z /, '')", "export const stripTs = (line) => line.replace(/\\r$/, '')"],
  ['a carriage return is not stripped', "line.replace(/\\r$/, '').replace(/^\\d{4}", "line.replace(/^\\d{4}"],
  ['the WANT_CHILDREN is 13', "export const WANT_CHILDREN = 12", "export const WANT_CHILDREN = 13"],
  // reading a log: the step block, the mutations line, the hang lines
  ['the step group is another command', "export const STEP_GROUP = '##[group]Run node scripts/check-retired-model-ids.mjs --self-test'", "export const STEP_GROUP = '##[group]Run node scripts/check-retired-model-ids.mjs'"],
  ['the step block is the whole log', "const block = lines.slice(start + 1, end)", "const block = lines"],
  ['the step block never ends', "let end = lines.findIndex((l, i) => i > start && l.startsWith('##[group]'))", "let end = -1"],
  ['a step block at the end of the log is cut short', "if (end < 0) end = lines.length", ""],
  ['more than one step block is read', "if (starts.length > 1) return { ok: false", "if (starts.length > 9) return { ok: false"],
  ['the mutations line is not read', "const u = MUT_RE.exec(line)", "const u = null"],
  ['a mutations line is not needed', "if (muts.length !== 1) return unread(", "if (muts.length === 0) muts.push({ total: 10, caught: 10, bad: 0 })\n  if (false) return unread("],
  ['the number of mutations is not checked', "if (mut.total !== WANT_MUTATIONS) return unread(", "if (false) return unread("],
  ['WANT_MUTATIONS is 11', "export const WANT_MUTATIONS = 10", "export const WANT_MUTATIONS = 11"],
  ['a failed mutation is read as clean', "if (mut.bad !== noVerdictLabels.length) return unread(", "if (false) return unread("],
  ['a hang before a verdict explains any number of failed mutations', "if (mut.bad !== noVerdictLabels.length) return unread(", "if (mut.bad > 0 && noVerdictLabels.length === 0) return unread("],
  ['a hang is a hang with no verdict whatever it printed', "verdict: h[4] === 'its verdict printed'", "verdict: false"],
  ['a hang is never a hang with no verdict', "verdict: h[4] === 'its verdict printed'", "verdict: true"],
  ['the file name is part of the hang label', "const HUNG_RE = /^ {2}HUNG {2}(.+?)(?: \\((\\S+)\\))? after", "const HUNG_RE = /^ {2}HUNG {2}(.+)(?: \\((\\S+)\\))? after"],
  ['a baseline that was not green is not looked for', "if (line.startsWith('FAIL: ')) baselineFail = true", "void 0"],
  ['a baseline that hung before a verdict is not a hang', "if (noVerdictLabels.length === 0) return unread('the harness printed FAIL: (its baseline was not green)')", "return unread('the harness printed FAIL: (its baseline was not green)')"],
  ['a baseline that was not green is read when it hung', "if (noVerdictLabels.length === 0) return unread('the harness printed FAIL: (its baseline was not green)')", "if (false) return unread('the harness printed FAIL: (its baseline was not green)')"],
  ['the other harnesses are counted over the whole log', "const otherHung = [...lines.slice(0, start), ...lines.slice(end)].filter", "const otherHung = lines.filter"],
  ['the other harnesses are counted before the block only', "const otherHung = [...lines.slice(0, start), ...lines.slice(end)].filter", "const otherHung = [...lines.slice(0, start)].filter"],
  ['the image is looked for from the top of the log', "for (let j = i + 1; j < lines.length && !lines[j].startsWith('##[endgroup]'); j++)", "for (let j = 0; j < lines.length && !lines[j].startsWith('##[endgroup]'); j++)"],
  ['the Runner Image group does not end', "for (let j = i + 1; j < lines.length && !lines[j].startsWith('##[endgroup]'); j++)", "for (let j = i + 1; j < lines.length; j++)"],
  ['the image needs only a version', "return image && version ?", "return version ?"],
  // statistics
  ['Fisher counts only the tables less likely than the observed one', "if (p(x) <= obs) sum += p(x)", "if (p(x) < obs) sum += p(x)"],
  ['Fisher is one-sided', "for (let x = Math.max(0, K - n2); x <= Math.min(n1, K); x++) if (p(x) <= obs) sum += p(x)", "for (let x = Math.max(0, K - n2); x <= a; x++) sum += p(x)"],
  ['Fisher stops one table early', "x <= Math.min(n1, K); x++", "x < Math.min(n1, K); x++"],
  ['Wilson loses its last term', "z * z / (4 * n * n))", "z * z / (4 * n))"],
  ['Wilson is not clamped below', "Math.max(0, (c - h) / d)", "(c - h) / d"],
  ['Wilson for no runs is an interval', "if (n === 0) return [null, null]", "if (n === 0) return [0, 1]"],
  ['the runs needed stops at 3', "for (let m = 1; m <= 5000; m++)", "for (let m = 1; m <= 3; m++)"],
  ['the runs needed counts from 2', "for (let m = 1; m <= 5000; m++)", "for (let m = 2; m <= 5000; m++)"],
  ['alpha is 0.05', "export const ALPHA = 0.01", "export const ALPHA = 0.05"],
  // the windows
  ['a commit the clone lacks is a post run', "if (git(['cat-file', '-e', `${sha}^{commit}`]) !== 0) return 'unknown'", "if (git(['cat-file', '-e', `${sha}^{commit}`]) !== 0) return 'post'"],
  ['the flag commit is not looked for', "if (flagSha && isAncestor(flagSha)) return 'post'", "if (false) return 'post'"],
  ['a run before the note commit is a pre run', "return 'before-note'", "return 'pre'"],
  ['ancestry is asked the wrong way round', "const s = git(['merge-base', '--is-ancestor', a, sha])", "const s = git(['merge-base', '--is-ancestor', sha, a])"],
  ['an exit status that is not an answer is read as no', "if (s !== 0 && s !== 1) throw new Error(", "if (false) throw new Error("],
  ['a git that cannot be started is read as no', "return e.status ?? 255", "return e.status ?? 1"],
  // counting
  ['a hung run needs two children', "const hung = read.filter(isHung)", "const hung = read.filter((r) => r.k >= 2)"],
  ['a hang before a verdict is not a hung run', "export const isHung = (r) => r.k + r.noVerdict >= 1", "export const isHung = (r) => r.k >= 1"],
  ['a run that was not read is a clean one', "const read = rows.filter((r) => r.status === 'read')", "const read = rows.filter((r) => r.status === 'read' || r.status === 'not-read')"],
  ['not read is not counted', "notRead: rows.length - read.length", "notRead: 0"],
  ['the children are counted over the hung runs only', "children: read.reduce((s, r) => s + r.n, 0)", "children: hung.reduce((s, r) => s + r.n, 0)"],
  ['the children read count the runs, not the children', "childrenRead: read.reduce((s, r) => s + r.k, 0)", "childrenRead: hung.length"],
  ['the children with no verdict are not counted', "noVerdictChildren: read.reduce((s, r) => s + r.noVerdict, 0)", "noVerdictChildren: 0"],
  ['the labels are counted once a run', "r.k ? (r.labels.length ? r.labels : ['(no label)']) : []", "(r.k ? (r.labels.length ? r.labels : ['(no label)']) : []).slice(0, 1)"],
  ['the labels of hangs with no verdict are not counted', "for (const l of r.noVerdictLabels) labels[", "for (const l of []) labels["],
  ['the images are counted over the hung runs only', "for (const r of read) images[", "for (const r of hung) images["],
  ['the night starts at 21:00Z', "const w = h >= 20 || h < 6 ? hours.night : hours.other", "const w = h >= 21 || h < 6 ? hours.night : hours.other"],
  ['the night ends at 05:00Z', "const w = h >= 20 || h < 6 ? hours.night : hours.other", "const w = h >= 20 || h < 5 ? hours.night : hours.other"],
  ['the night is the evening only', "const w = h >= 20 || h < 6 ? hours.night : hours.other", "const w = h >= 20 ? hours.night : hours.other"],
  ['the hours count the hung runs of every run', "const w = h >= 20 || h < 6 ? hours.night : hours.other; w.read++; if (isHung(r)) w.hungRuns++", "const w = h >= 20 || h < 6 ? hours.night : hours.other; w.read++; if (r.k >= 0) w.hungRuns++"],
  ['the hours of POST are those of PRE', "POST ${s.post.hours.night.hungRuns} of ${s.post.hours.night.read}; other hours", "POST ${s.pre.hours.night.hungRuns} of ${s.pre.hours.night.read}; other hours"],
  ['the hours are not printed', "out.push(`by the hour the run was created", "void (`by the hour the run was created"],
  ['the workflows are counted over the hung runs only', "for (const r of read) { const w = (byWorkflow[r.workflow] ??= { read: 0, hungRuns: 0 }); w.read++;", "for (const r of hung) { const w = (byWorkflow[r.workflow] ??= { read: 0, hungRuns: 0 }); w.read++;"],
  ['a hung run is not counted in its workflow', "if (isHung(r)) w.hungRuns++ }\n  const hours", "if (false) w.hungRuns++ }\n  const hours"],
  ['the workflows are not printed', "out.push(`by workflow (a guards run", "out.push(`by name (a guards run"],
  ['the workflows are printed unsorted by name', "Object.entries(x.byWorkflow).sort((a, b) => (a[0] < b[0] ? -1 : 1))", "Object.entries(x.byWorkflow)"],
  ['the workflows of POST are those of PRE', "POST: ${wf(s.post)}", "POST: ${wf(s.pre)}"],
  ['the other harnesses are counted over the hung runs only', "otherHungRuns: read.filter((r) => r.otherHung >= 1).length", "otherHungRuns: hung.filter((r) => r.otherHung >= 1).length"],
  ['the other harnesses\' lines are counted as runs', "otherHungLines: read.reduce((s, r) => s + r.otherHung, 0)", "otherHungLines: read.filter((r) => r.otherHung >= 1).length"],
  ['the hung runs are not listed', "hungList: hung.map((r) => ({ run: r.run, job: r.job, workflow: r.workflow, sha: r.sha, image: r.image ?? '(no image line)' }))", "hungList: []"],
  ['Fisher is taken over the children, not the runs', "fisher(pre.hungRuns, pre.read, post.hungRuns, post.read)", "fisher(pre.childrenRead, pre.children, post.childrenRead, post.children)"],
  ['the control is the post window', "const p = pre.read && post.read ? fisher(pre.hungRuns, pre.read,", "const p = pre.read && post.read ? fisher(post.hungRuns, pre.read,"],
  ['the not-read reasons count every window', "x.status !== 'read' && (x.window === 'pre' || x.window === 'post')", "x.status !== 'read'"],
  ['a re-attempt needs a third attempt', "r.attempt > 1).length", "r.attempt > 2).length"],
  ['re-attempts are counted in every window', "(r.window === 'pre' || r.window === 'post') && r.attempt > 1", "r.attempt > 1"],
  ['the runs before the note commit are counted as unknown', "beforeNote: by('before-note').length", "beforeNote: by('unknown').length"],
  ['the late pre runs are not counted', "latePre: by('late-pre').length", "latePre: 0"],
  // the reading
  ['a hung post run is not HUNG-WITH-FLAG', "if (s.post.hungRuns >= 1) return 'HUNG-WITH-FLAG'", "if (s.post.hungRuns >= 2) return 'HUNG-WITH-FLAG'"],
  ['NO-CONTROL-HANG is looked for before a hung post run', "if (s.post.hungRuns >= 1) return 'HUNG-WITH-FLAG'\n  if (!s.pre.read || s.pre.hungRuns === 0) return 'NO-CONTROL-HANG'", "if (!s.pre.read || s.pre.hungRuns === 0) return 'NO-CONTROL-HANG'\n  if (s.post.hungRuns >= 1) return 'HUNG-WITH-FLAG'"],
  ['no post run is not named', "if (!s.post.read) return 'NO-POST-RUNS'", "if (false) return 'NO-POST-RUNS'"],
  ['a control with no hung run can be lowered', "if (!s.pre.read || s.pre.hungRuns === 0) return 'NO-CONTROL-HANG'", "if (!s.pre.read) return 'NO-CONTROL-HANG'"],
  ['LOWER-AFTER-FLAG is the label of every p', "return s.fisherP < alpha ? 'LOWER-AFTER-FLAG' : 'UNDERPOWERED'", "return 'LOWER-AFTER-FLAG'"],
  ['UNDERPOWERED is the label of every p', "return s.fisherP < alpha ? 'LOWER-AFTER-FLAG' : 'UNDERPOWERED'", "return 'UNDERPOWERED'"],
  ['the runs needed are not printed', "if (lab === 'UNDERPOWERED') out.push(", "if (false) out.push("],
  ['what LOWER-AFTER-FLAG is, is not printed', "if (lab === 'LOWER-AFTER-FLAG') out.push(", "if (false) out.push("],
  ['the unknown commits are not said', "if (s.unknown) out.push(", "if (false) out.push("],
  ['the label is not the first line', "const out = [`${lab}`, w('PRE", "const out = [w('PRE"],
  ['the caveat is not printed', "if (lab !== 'NO-POST-RUNS') out.push(`CAVEAT", "if (false) out.push(`CAVEAT"],
  ['the caveat is printed with no post run', "if (lab !== 'NO-POST-RUNS') out.push(`CAVEAT", "if (true) out.push(`CAVEAT"],
  ['the caveat gives the lower bound', "POST's 95% upper bound is ${pct(s.post.wilson[1])}", "POST's 95% upper bound is ${pct(s.post.wilson[0])}"],
  ['the hung post runs are not listed', "if (s.post.hungList.length) out.push(", "if (false) out.push("],
  ['the hung post runs are listed one at most', "s.post.hungList.slice(0, 5)", "s.post.hungList.slice(0, 1)"],
  ['the hung post runs left out are counted wrong', "${s.post.hungList.length - 5} more", "${s.post.hungList.length - 4} more"],
  ['the images are not printed', "out.push(`runner images, PRE:", "out.push(`images, PRE:"],
  ['the other harnesses are not printed', "out.push(`the OTHER harnesses of the same jobs", "out.push(`the harnesses of the same jobs"],
  ['the other harnesses of POST are the ones of PRE', "POST ${s.post.otherHungRuns} of ${s.post.read}", "POST ${s.pre.otherHungRuns} of ${s.post.read}"],
  // collecting
  ['a run before the note commit has its jobs fetched', "if (row.window === 'unknown' || row.window === 'before-note') {", "if (row.window === 'unknown') {"],
  ['an unknown commit has its jobs fetched', "if (row.window === 'unknown' || row.window === 'before-note') {", "if (row.window === 'before-note') {"],
  ['a step that did not run is a clean run', "(s.conclusion === 'success' || s.conclusion === 'failure')", "true"],
  ['any step is the step', "s.name.startsWith(STEP) && ", ""],
  ['a log that cannot be fetched is a clean run', "status: 'not-read', reason: 'the log could not be fetched'", "status: 'read', k: 0, n: 12, labels: [], noVerdict: 0, noVerdictLabels: [], otherHung: 0, reason: 'the log could not be fetched'"],
  ['the error of a log that cannot be fetched is dropped', "detail: String(e.message).split('\\n')[0].slice(0, 120)", "detail: ''"],
  ['a log that does not parse is a clean run', "status: 'not-read', reason: p.reason })", "status: 'read', k: 0, n: 12, labels: [], noVerdict: 0, noVerdictLabels: [], reason: p.reason })"],
  ['the step conclusion is not kept', "stepConclusion: found.step.conclusion, image: p.image, otherHung: p.otherHung, status: 'read'", "stepConclusion: null, image: p.image, otherHung: p.otherHung, status: 'read'"],
  ['the image is not kept', "image: p.image, otherHung: p.otherHung, status: 'read'", "image: null, otherHung: p.otherHung, status: 'read'"],
  ['the other harnesses\' hangs are not kept', "otherHung: p.otherHung, status: 'read'", "otherHung: 0, status: 'read'"],
  ['the hangs before a verdict are not kept', "noVerdict: p.noVerdict, noVerdictLabels: p.noVerdictLabels }", "noVerdict: 0, noVerdictLabels: [] }"],
  ['the attempt is not kept', "attempt: run.run_attempt ?? null", "attempt: null"],
  ['the workflow runs are not asked for completed ones', "'-f', 'status=completed', ", ""],
  ['the date is not given', "'-f', `created=>=${since}`, ", ""],
  ['the pages are not asked for', "'-f', `page=${page}`", "'-f', 'page=1'"],
  ['the list stops after a short page too late', "if (r.workflow_runs.length < 100) break", "if (r.workflow_runs.length < 0) break"],
  ['a cut listing is not noticed', "if (typeof total === 'number' && runs.length !== total) throw new Error(", "if (false) throw new Error("],
  ['the rows are not sorted', "const sortRows = (rows) => rows.sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : a.run - b.run))", "const sortRows = (rows) => rows"],
  ['the rows are sorted newest first', "(a.created < b.created ? -1 : a.created > b.created ? 1 : a.run - b.run)", "(a.created < b.created ? 1 : a.created > b.created ? -1 : a.run - b.run)"],
  ['the cache is written under one name', "join(cache, `job-${job.id}.log`)", "join(cache, 'job.log')"],
  ['the cache is never read', "if (cacheFile && existsSync(cacheFile)) text = readFileSync(cacheFile, 'utf8')", "if (false) text = ''"],
  ['the cache is never written', "if (cacheFile) writeFileSync(cacheFile, text)", "void 0"],
  // the frozen control
  ['a pre run after the control was frozen stays in PRE', "out.push({ ...r, window: 'late-pre', status: 'left-out', reason: 'late-pre' })", "out.push(r)"],
  ['a pre run after the control was frozen is dropped', "else if (!frozen.has(r.run)) out.push({ ...r, window: 'late-pre'", "else if (false) out.push({ ...r, window: 'late-pre'"],
  ['the control\'s own rows are not kept', "const out = controlRows.filter((r) => r.window === 'pre')", "const out = []"],
  ['the rows that are not pre are dropped', "if (r.window !== 'pre') out.push(r)", "if (false) out.push(r)"],
  ['the control is not applied', "if (control) rows = freezeControl(rows, control.rows)", "void 0"],
  ['the control that does not re-derive is used', "if (bad.length) { out(`${controlFile} does not re-derive:", "if (false) { out(`${controlFile} does not re-derive:"],
  ['the control is not stored in the artifact', "control: control ? { file: controlFile, runs: control.rows.filter((r) => r.window === 'pre').length } : null", "control: null"],
  ['the control\'s runs are all its rows', "control.rows.filter((r) => r.window === 'pre').length } : null", "control.rows.length } : null"],
  ['the coverage does not say PRE is frozen', "const control = art.settings.control ? `frozen from", "const control = false ? `frozen from"],
  ['the late pre runs are not said', "${s.latePre} that finished after the control was frozen left out", "0 that finished after the control was frozen left out"],
  ['the re-attempts are not said', "${s.reattempted} re-attempted runs", "0 re-attempted runs"],
  ['the runs before the note commit and the unknown ones are swapped in the coverage', "${s.beforeNote} before the NOTE line, ${s.unknown} on unknown commits", "${s.unknown} before the NOTE line, ${s.beforeNote} on unknown commits"],
  // the artifact and its check
  ['the stored summary is not compared', "if (JSON.stringify(s) !== JSON.stringify(art.summary)) bad.push", "if (false) bad.push"],
  ['the stored reading is not compared', "if (JSON.stringify(readingLines(s)) !== JSON.stringify(art.reading)) bad.push", "if (false) bad.push"],
  ['the stored coverage is not compared', "if (coverageLine({ ...art, summary: s }) !== art.coverage) bad.push", "if (false) bad.push"],
  ['a row with K above N passes the check', "r.k >= 0 && r.k <= r.n && r.n >= 1", "r.k >= 0 && r.n >= 1"],
  ['a row with a label count that is not K passes the check', "if (r.labels.length !== 0 && r.labels.length !== r.k) bad.push", "if (false) bad.push"],
  ['a row with no count of hangs before a verdict passes the check', "if (!(Number.isInteger(r.noVerdict) && r.noVerdict >= 0 && Array.isArray(r.noVerdictLabels) && r.noVerdictLabels.length === r.noVerdict)) bad.push(", "if (false) bad.push("],
  ['a row with no count of the other harnesses\' hangs passes the check', "if (!(Number.isInteger(r.otherHung) && r.otherHung >= 0)) bad.push(", "if (false) bad.push("],
  ['a row that was not read without a reason passes the check', "if (r.status !== 'read' && !r.reason) bad.push", "if (false) bad.push"],
  ['a window the counter does not have passes the check', "if (!WINDOWS.includes(r.window)) bad.push", "if (false) bad.push"],
  ['the late-pre window is not a window', "export const WINDOWS = ['pre', 'post', 'unknown', 'before-note', 'late-pre']", "export const WINDOWS = ['pre', 'post', 'unknown', 'before-note']"],
  ['another schema passes the check', "if (art?.schema !== SCHEMA) return", "if (false) return"],
  ['the coverage forgets what is not covered', "'NOT covered: runs before the NOTE line existed", "'covered: runs before the NOTE line existed"],
  ['the coverage counts the left-out runs as read', "${s.pre.read + s.post.read} read", "${s.pre.listed + s.post.listed} read"],
  // the command line
  ['--check does not exit 1 on a defect', "return bad.length ? 1 : 0\n  }\n  for (const o of", "return 0\n  }\n  for (const o of"],
  ['--check does not say that it reads no log', "(it reads no log and no run: the rows are taken as stored)", ""],
  ['the artifact is not written', "if (file) { writeFileSync(file, JSON.stringify(art, null, 1) + '\\n');", "if (file) { void 0;"],
  ['the flag commit is not given to the windows', "collect(deps, { repo, since, flagSha, noteSha, cache,", "collect(deps, { repo, since, flagSha: null, noteSha, cache,"],
  ['the flag commit is not stored in the artifact', "flagSha: flagSha ?? null, noteSha,", "flagSha: null, noteSha,"],
  ['--flag-sha with no commit is accepted', "for (const o of ['--flag-sha', '--control'])", "for (const o of ['--control'])"],
  ['--control with no file is accepted', "for (const o of ['--flag-sha', '--control'])", "for (const o of ['--flag-sha'])"],
  ['a flag commit this clone does not hold is accepted', "if (flagSha && deps.git(['cat-file', '-e', `${flagSha}^{commit}`]) !== 0) {", "if (false) {"],
  ['--check with no file is accepted', "if (!f) { out('--check needs a file'); return 64 }", ""],
  ['the note commit is another one', "export const NOTE_SHA = 'cf25bde1'", "export const NOTE_SHA = 'cf25bde2'"],
  ['the step name is another', "export const STEP = 'No file under src or workers names a retired model id'", "export const STEP = 'No file under src names a retired model id'"],
]

const anchorsOnly = process.argv.includes('--anchors')
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null
mkdirSync(join(dir, 'clean'), { recursive: true })
const baseFile = join(dir, 'clean', 'harness-hang-count.mjs'); writeFileSync(baseFile, src)
const b = anchorsOnly ? { how: 'pass', out: '' } : run(baseFile)
if (b.how !== 'pass') { console.log(`FAIL: the self-test is not green on an unmutated copy (${b.how}${b.why ? `: ${b.why}` : ''}).\n${b.out.split('\n').filter((l) => /^FAIL /.test(l)).join('\n')}`); process.exit(1) }
console.log(anchorsOnly ? 'anchors only: no self-test is run\n' : 'baseline: the self-test passes on an unmutated copy\n')

let caught = 0, bad = 0, selected = 0
for (const [i, [name, from, to]] of M.entries()) {
  if (only && !name.includes(only)) continue
  selected++
  const n = src.split(from).length - 1
  if (n !== 1) { console.log(`NOT APPLIED  ${name}  (anchor found ${n} times)`); bad++; continue }
  if (from === to) { console.log(`NOT APPLIED  ${name}  (the replacement equals the anchor)`); bad++; continue }
  if (anchorsOnly) { console.log(`APPLIED      ${name}`); caught++; continue }
  mkdirSync(join(dir, `m${i}`), { recursive: true })
  const f = join(dir, `m${i}`, 'harness-hang-count.mjs'); writeFileSync(f, src.replace(from, () => to))
  const r = run(f)
  if (r.how === 'red') { console.log(`CAUGHT       ${name}  (${r.rows} row${r.rows === 1 ? '' : 's'} red; first: ${r.first})`); caught++ }
  else { console.log(`${r.how === 'pass' ? 'NOT CAUGHT  ' : 'ERROR       '} ${name}${r.why ? `  (${r.why})` : ''}`); bad++ }
}
const b2 = anchorsOnly ? { how: 'pass' } : run(baseFile)
if (b2.how !== 'pass') { console.log(`FAIL: the unmutated copy is not green at the end (${b2.how}${b2.why ? `: ${b2.why}` : ''}): a catch above may be a flake.`); bad++ }
else if (!anchorsOnly) console.log('\nbaseline again: the self-test passes on the unmutated copy after the last mutation')
if (only && selected === 0) { console.log(`NOT APPLIED  --only ${JSON.stringify(only)} matches no mutation`); bad++ }
console.log(`\n${only ? `${selected} of ${M.length} mutations (only those whose name has ${JSON.stringify(only)})` : `${M.length} mutations`}: ${caught} ${anchorsOnly ? 'anchors applied once' : 'caught'}, ${bad} not ${anchorsOnly ? 'applied' : 'caught, not applied or errored'}`)
process.exitCode = bad === 0 ? 0 : 1
