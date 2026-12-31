#!/usr/bin/env node
/**
 * How often the retired-id harness (scripts/mutate-check-retired-model-ids.mjs) had a child that did not end, counted from the runner logs of "Repo guards" (guards.yml) and
 * "Deploy RELAY Worker" (deploy.yml), before and after the commit that put --no-concurrent-sparkplug on that harness's children.
 *
 * Owner, 2026-12-31: "Yes to no concurrent sparkplug", to "Should I put --no-concurrent-sparkplug on the real harness's children in guards.yml and count hangs?". The probe could not reach the rate
 * inside guards (a fresh runner hung 6 of 1,000 default-arm runs; the guards runs hung about 1 in 10, the figure is in the frozen control artifact), so the test is in the guards jobs themselves. This is the counter.
 * CC-CMD: docs/CC-CMD-2026-12-31-retired-harness-child-flag.md (the stopping rule, the premises, the done condition).
 *
 * WHAT IT READS. In the step both workflows run the harness in (the block of the log between `##[group]Run node scripts/check-retired-model-ids.mjs --self-test` and the next `##[group]`), the harness
 * prints one line `NOTE: K of N self-test runs were read by their verdict and not by their exit` (K children printed their verdict and did not end), one line `10 mutations: ...`, and a `HUNG` line for
 * every child that did not end. A RUN is one execution of that step. It is READ only when the block holds the NOTE line once with N = 12, the mutations line once with 10 mutations, no `FAIL:` line (the
 * baseline was green) and no failed mutation other than a child that hung before printing any verdict; every other run is NOT READ with its reason, never clean. A run is HUNG when K >= 1 or a
 * child hung before printing a verdict (a `HUNG ... no verdict printed` line: the harness counts that one as an error, not in K). Each read run also carries the runner image and version from the job's
 * `Runner Image` group, the step's conclusion, the run attempt, how many `HUNG` lines the rest of the job printed (`otherHung`) and how many of them sit in the SCORE HARNESS's step block (`scoreHung`).
 *
 * THE SCORE HARNESS (added 2026-12-31, owner: "Yes, add the flag to the score harness"). Its step runs `node scripts/check-score-claims.mjs && node scripts/check-score-claims.mjs --mutate`; the block of the log
 * between `##[group]Run node scripts/check-score-claims.mjs && ...` and the next `##[group]` holds one `HUNG` line for each child of that harness that did not end. Of the 41 HUNG lines in the 58 job logs read on
 * 2026-12-31, 5 were the retired-id harness's and 36 were in this block, none anywhere else: so before its flag commit the "other harnesses" were this one. A run of the retired-id reading is also a run of this one
 * when its log holds the block once (a run without it is left out of this reading and counted); it is HUNG here when the block holds a HUNG line, with or without a verdict. Its windows are its own, by ancestry of
 * `--score-flag-sha`: POST when the run's commit holds the commit that put the flag on that harness's children, PRE otherwise, so the retired-id harness's POST runs that came before that commit are PRE here.
 * THE SCORE TEST, STATED BEFORE ANY RUN ON THE SCORE FLAG COMMIT WAS READ (the CC-CMD, the score harness's section): alpha 0.01, Fisher exact two-sided on runs with a HUNG line, POST against PRE, the labels below with
 * a SCORE- prefix (SCORE-NO-POST-RUNS, SCORE-HUNG-WITH-FLAG, SCORE-NO-CONTROL-HANG, SCORE-LOWER-AFTER-FLAG, SCORE-UNDERPOWERED), the same CAVEAT (the windows are not concurrent) and the same "nothing here shows a cause".
 *
 * THE WINDOWS (by ancestry of the run's commit, read from git, not from dates). PRE: the commit that began printing the NOTE line is an ancestor of the run's commit and the flag commit is not. POST: the
 * flag commit is an ancestor. before-note, unknown (a commit this clone does not hold) and late-pre are left out and counted. A `git merge-base --is-ancestor` that exits with anything but 0 or 1 is
 * an error that stops the count (a shallow clone is not an answer); a flag commit this clone does not hold is refused up front. PRE is FROZEN with `--control <artifact>`: its rows come from that
 * artifact, and a pre-flag run that finished after it was written is `late-pre` and left out. Without it PRE is read fresh from the listing and can still grow while a run on an older commit finishes.
 *
 * THE TEST, STATED BEFORE THE FIRST POST RUN WAS READ. alpha = 0.01, Fisher exact two-sided on hung runs of the POST window against the PRE window, a HISTORICAL control: PRE ran before the flag commit and POST after it,
 * so a change in the runners, the hour or the load looks like an effect of the flag. The label, in this order. NO-POST-RUNS: no POST run was read. HUNG-WITH-FLAG: any hung POST run: the flag did not remove the
 * hang (the rates and p are printed; with a control that had none, nothing was there to remove). NO-CONTROL-HANG: no hung POST run and a control with none either, so nothing is shown. LOWER-AFTER-FLAG:
 * none hung in POST and p < alpha: the hung-run rate is lower after the flag commit than before it, and nothing here shows a cause. UNDERPOWERED: none hung and p >= alpha; the smallest POST count that would
 * reach alpha at the control's rate is printed. Nothing else is a verdict. Every label but NO-POST-RUNS ends with a CAVEAT line that says the windows are not concurrent and prints POST's Wilson upper bound.
 *
 * NOT COVERED (Rule 91): runs before the NOTE line existed (a hang there was an ERROR at the 120 s limit); the score harness's runs whose retired-id step was not read (they have no row to carry its count); a log that GitHub no longer holds; cancelled runs and runs whose step did not run; VM class, hour, load (the windows are not matched on them); the Node on the runner beyond the image line;
 * earlier attempts of a re-run (the jobs call answers for the last one; the number of such runs is printed); any cause. `--check` re-derives the summary, the reading and the coverage from the STORED ROWS: it
 * re-reads no log and no run, so a row edited by hand passes it. A listing that GitHub cut (it lists at most 1,000 runs of a filtered query) stops the count with the two numbers.
 *
 * Usage: node scripts/harness-hang-count.mjs --flag-sha <sha> [--score-flag-sha <sha>] [--control <artifact>] [--note-sha <sha>] [--since <ISO>] [--repo owner/name] [--cache <dir>] [--out <file>]
 *        node scripts/harness-hang-count.mjs --check <artifact>      (re-derives every count and the reading from the stored per-run rows; reads no log)
 *        node scripts/harness-hang-count.mjs --self-test
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

export const SCHEMA = 'field.harness-hang-count.v2'
export const REPO = 'jeffunglesbee-create/field-relay-nba'
export const WORKFLOWS = [{ file: 'guards.yml', name: 'Repo guards' }, { file: 'deploy.yml', name: 'Deploy RELAY Worker' }]
/** The step both workflows run the harness in. */
export const STEP = 'No file under src or workers names a retired model id'
/** The first line of that step's block in a job log (GitHub prints `##[group]Run ` and the first line of the script). */
export const STEP_GROUP = '##[group]Run node scripts/check-retired-model-ids.mjs --self-test'
/** The first line of the score harness's step block (both workflows run `node scripts/check-score-claims.mjs && node scripts/check-score-claims.mjs --mutate` in it; GitHub prints `##[group]Run ` and the first line of the script). */
export const SCORE_STEP_GROUP = '##[group]Run node scripts/check-score-claims.mjs && node scripts/check-score-claims.mjs --mutate'
/** The commit that began printing the NOTE line (ci: a check child that printed its verdict and does not end is read by that verdict, 2026-12-29 15:19Z). */
export const NOTE_SHA = 'cf25bde1'
export const ALPHA = 0.01
export const WANT_CHILDREN = 12
export const WANT_MUTATIONS = 10
export const WINDOWS = ['pre', 'post', 'unknown', 'before-note', 'late-pre']
/** The two windows of the score harness's own reading: by whether the run's commit holds the commit that put the flag on that harness's children. */
export const SCORE_WINDOWS = ['pre', 'post']

// ------------------------------------------------------------------ reading a log

export const stripTs = (line) => line.replace(/\r$/, '').replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, '')
const NOTE_RE = /^NOTE: (\d+) of (\d+) self-test runs were read by their verdict and not by their exit(?: \((.*)\))?$/
const MUT_RE = /^(\d+) mutations: (\d+) caught, (\d+) not caught, not applied or errored$/
const HUNG_RE = /^ {2}HUNG {2}(.+?)(?: \((\S+)\))? after (\d+) ms, (its verdict printed|no verdict printed)/
/** The last line the score harness prints (scripts/check-score-claims.mjs, after every child was read, whatever the count): a block without it was cut short, or its --mutate arm never ran. */
const SCORE_FINAL_RE = /^check-score-claims --mutate: \d+ of \d+ mutants caught$/

/** The runner image of a job log: `Image` and `Version` from the `Runner Image` group (the `Runner Image Provisioner` group above it has a Version of its own), or null. */
const imageOf = (lines) => {
  const i = lines.indexOf('##[group]Runner Image')
  if (i < 0) return null
  let image = null, version = null
  for (let j = i + 1; j < lines.length && !lines[j].startsWith('##[endgroup]'); j++) {
    const a = /^Image: (.+)$/.exec(lines[j]); if (a) image = a[1]
    const v = /^Version: (.+)$/.exec(lines[j]); if (v) version = v[1]
  }
  return image && version ? `${image} ${version}` : null
}

/**
 * One harness block from a job log. Returns { ok: true, k, n, labels, noVerdict, noVerdictLabels, mutations, image, otherHung, scoreHung } or { ok: false, reason, image, otherHung } (scoreHung: the HUNG lines in the score step's block; null when that block is not in the log exactly once, or does not reach its final line and holds no HUNG line).
 * Read the doc comment at the top for what makes a run read.
 */
export const parseLog = (text) => {
  const lines = text.split('\n').map(stripTs)
  const image = imageOf(lines)
  const starts = []
  lines.forEach((l, i) => { if (l === STEP_GROUP) starts.push(i) })
  if (starts.length === 0) return { ok: false, reason: 'the step block is not in the log', image, otherHung: 0 }
  if (starts.length > 1) return { ok: false, reason: `${starts.length} step blocks in the log (want 1)`, image, otherHung: 0 }
  const start = starts[0]
  let end = lines.findIndex((l, i) => i > start && l.startsWith('##[group]'))
  if (end < 0) end = lines.length
  const block = lines.slice(start + 1, end)
  const otherHung = [...lines.slice(0, start), ...lines.slice(end)].filter((l) => HUNG_RE.test(l)).length
  // the score harness's own block: its HUNG lines are its children that did not end (null when the block is not in the log exactly once: then nothing is said about it, and no zero is made up)
  const scoreStarts = []
  lines.forEach((l, i) => { if (l === SCORE_STEP_GROUP) scoreStarts.push(i) })
  let scoreHung = null
  if (scoreStarts.length === 1) {
    const s0 = scoreStarts[0]
    let s1 = lines.findIndex((l, i) => i > s0 && l.startsWith('##[group]'))
    if (s1 < 0) s1 = lines.length
    const sb = lines.slice(s0 + 1, s1)
    const hungLines = sb.filter((l) => HUNG_RE.test(l)).length
    // a block that did not reach its final line (cut short, cancelled, or the first arm failed so --mutate never ran) cannot say the run was clean (null); a HUNG line it does hold is a hang whatever came after
    scoreHung = sb.filter((l) => SCORE_FINAL_RE.test(l)).length === 1 || hungLines >= 1 ? hungLines : null
  }
  const notes = [], muts = [], hungs = []
  let baselineFail = false
  for (const line of block) {
    const m = NOTE_RE.exec(line)
    if (m) notes.push({ k: Number(m[1]), n: Number(m[2]), labels: m[3] ? m[3].split('; ') : [] })
    const u = MUT_RE.exec(line)
    if (u) muts.push({ total: Number(u[1]), caught: Number(u[2]), bad: Number(u[3]) })
    const h = HUNG_RE.exec(line)
    if (h) hungs.push({ label: h[1], verdict: h[4] === 'its verdict printed' })
    if (line.startsWith('FAIL: ')) baselineFail = true
  }
  const unread = (reason) => ({ ok: false, reason, image, otherHung })
  if (notes.length === 0) return unread('no NOTE line in the step block')
  if (notes.length > 1) return unread(`${notes.length} NOTE lines in the step block (want 1)`)
  const { k, n, labels } = notes[0]
  if (n !== WANT_CHILDREN) return unread(`the NOTE line counts ${n} children (want ${WANT_CHILDREN})`)
  if (k > n) return unread(`NOTE line with K ${k} of N ${n}`)
  if (labels.length !== 0 && labels.length !== k) return unread(`NOTE line names ${labels.length} labels for ${k} children`)
  const noVerdictLabels = hungs.filter((h) => !h.verdict).map((h) => h.label)
  if (baselineFail) {
    // A baseline that did not end and printed no verdict makes the harness stop with FAIL: before any mutation. That is a hang, and it is read as one.
    if (noVerdictLabels.length === 0) return unread('the harness printed FAIL: (its baseline was not green)')
    return { ok: true, k, n, labels, noVerdict: noVerdictLabels.length, noVerdictLabels, mutations: null, image, otherHung, scoreHung }
  }
  if (muts.length !== 1) return unread(muts.length === 0 ? 'no mutations line in the step block (the harness did not finish)' : `${muts.length} mutations lines in the step block (want 1)`)
  const mut = muts[0]
  if (mut.total !== WANT_MUTATIONS) return unread(`the mutations line counts ${mut.total} mutations (want ${WANT_MUTATIONS})`)
  if (mut.bad !== noVerdictLabels.length) return unread(`the mutations line reads ${mut.bad} not caught, not applied or errored, with ${noVerdictLabels.length} child(ren) that hung before any verdict: another cause than a hang`)
  return { ok: true, k, n, labels, noVerdict: noVerdictLabels.length, noVerdictLabels, mutations: mut, image, otherHung, scoreHung }
}

// ------------------------------------------------------------------ statistics

const C = (n, k) => { let r = 1n; for (let i = 1n; i <= BigInt(k); i++) r = (r * (BigInt(n) - BigInt(k) + i)) / i; return r }
const ratio = (a, b) => Number((a * 10n ** 30n) / b) / 1e30
/** Fisher exact, two-sided: a of n1 against b of n2. */
export const fisher = (a, n1, b, n2) => {
  const K = a + b, N = n1 + n2, den = C(N, K)
  const p = (x) => C(n1, x) * C(n2, K - x)
  const obs = p(a)
  let sum = 0n
  for (let x = Math.max(0, K - n2); x <= Math.min(n1, K); x++) if (p(x) <= obs) sum += p(x)
  return ratio(sum, den)
}
export const wilson = (k, n, z = 1.959964) => {
  if (n === 0) return [null, null]
  const ph = k / n, d = 1 + z * z / n, c = ph + z * z / (2 * n), h = z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n))
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)]
}
/** The smallest number of POST runs with none hung that reaches alpha against k hung of n control runs, or null when 5000 would not. */
export const runsNeeded = (k, n, alpha = ALPHA) => { if (k === 0) return null; for (let m = 1; m <= 5000; m++) if (fisher(k, n, 0, m) < alpha) return m; return null }

// ------------------------------------------------------------------ the windows

/** deps.git(args) -> exit status of `git <args>`: 0 yes, 1 no, anything else is not an answer. */
export const windowOf = (sha, { flagSha, noteSha = NOTE_SHA }, git) => {
  if (git(['cat-file', '-e', `${sha}^{commit}`]) !== 0) return 'unknown'
  const isAncestor = (a) => {
    const s = git(['merge-base', '--is-ancestor', a, sha])
    if (s !== 0 && s !== 1) throw new Error(`git merge-base --is-ancestor ${a} ${sha} exited ${s}: that is not an answer (a shallow clone, or a commit this clone does not hold)`)
    return s === 0
  }
  if (flagSha && isAncestor(flagSha)) return 'post'
  if (isAncestor(noteSha)) return 'pre'
  return 'before-note'
}

/** The window of the score harness's own reading: post when the run's commit holds the score flag commit, else pre (also when no score flag commit is given). */
export const scoreWindowOf = (sha, scoreFlagSha, git) => {
  if (!scoreFlagSha) return 'pre'
  const s = git(['merge-base', '--is-ancestor', scoreFlagSha, sha])
  if (s !== 0 && s !== 1) throw new Error(`git merge-base --is-ancestor ${scoreFlagSha} ${sha} exited ${s}: that is not an answer (a shallow clone, or a commit this clone does not hold)`)
  return s === 0 ? 'post' : 'pre'
}

export const isHung = (r) => r.k + r.noVerdict >= 1

export const summariseWindow = (rows) => {
  const read = rows.filter((r) => r.status === 'read')
  const hung = read.filter(isHung)
  const labels = {}, images = {}, byWorkflow = {}
  for (const r of read) { const w = (byWorkflow[r.workflow] ??= { read: 0, hungRuns: 0 }); w.read++; if (isHung(r)) w.hungRuns++ }
  const hours = { night: { read: 0, hungRuns: 0 }, other: { read: 0, hungRuns: 0 } }
  for (const r of read) { const h = Number(r.created.slice(11, 13)); const w = h >= 20 || h < 6 ? hours.night : hours.other; w.read++; if (isHung(r)) w.hungRuns++ }
  for (const r of hung) {
    for (const l of r.k ? (r.labels.length ? r.labels : ['(no label)']) : []) labels[l] = (labels[l] ?? 0) + 1
    for (const l of r.noVerdictLabels) labels[`no verdict printed: ${l}`] = (labels[`no verdict printed: ${l}`] ?? 0) + 1
  }
  for (const r of read) images[r.image ?? '(no image line)'] = (images[r.image ?? '(no image line)'] ?? 0) + 1
  return {
    listed: rows.length, read: read.length, notRead: rows.length - read.length, hungRuns: hung.length,
    children: read.reduce((s, r) => s + r.n, 0), childrenRead: read.reduce((s, r) => s + r.k, 0), noVerdictChildren: read.reduce((s, r) => s + r.noVerdict, 0),
    labels, images, byWorkflow, hours,
    hungList: hung.map((r) => ({ run: r.run, job: r.job, workflow: r.workflow, sha: r.sha, image: r.image ?? '(no image line)' })),
    wilson: wilson(hung.length, read.length),
  }
}

/** The score harness's reading of one of its windows: runs whose retired-id step was read AND whose score step block was in the log once and reached its final line (or holds a HUNG line); a run is hung when that block holds a HUNG line. */
export const summariseScoreWindow = (rows) => {
  const hungRows = rows.filter((r) => r.scoreHung >= 1)
  return {
    read: rows.length, retiredPost: rows.filter((r) => r.window === 'post').length, hungRuns: hungRows.length, lines: rows.reduce((s, r) => s + r.scoreHung, 0), elsewhereLines: rows.reduce((s, r) => s + (r.otherHung - r.scoreHung), 0),
    hungList: hungRows.map((r) => ({ run: r.run, job: r.job, workflow: r.workflow, sha: r.sha, image: r.image ?? '(no image line)' })),
    wilson: wilson(hungRows.length, rows.length),
  }
}

export const summariseScore = (rows, scoreFlagSha = null) => {
  const have = rows.filter((r) => r.status === 'read' && (r.window === 'pre' || r.window === 'post') && Number.isInteger(r.scoreHung))
  const pre = summariseScoreWindow(have.filter((r) => r.scoreWindow === 'pre')), post = summariseScoreWindow(have.filter((r) => r.scoreWindow === 'post'))
  const fisherP = pre.read && post.read ? fisher(pre.hungRuns, pre.read, post.hungRuns, post.read) : null
  const noBlock = rows.filter((r) => r.status === 'read' && (r.window === 'pre' || r.window === 'post') && !Number.isInteger(r.scoreHung)).length
  return { flagGiven: Boolean(scoreFlagSha), pre, post, fisherP, runsNeeded: runsNeeded(pre.hungRuns, pre.read), noBlock }
}

export const summarise = (rows, scoreFlagSha = null) => {
  const by = (w) => rows.filter((r) => r.window === w)
  const pre = summariseWindow(by('pre')), post = summariseWindow(by('post'))
  const p = pre.read && post.read ? fisher(pre.hungRuns, pre.read, post.hungRuns, post.read) : null
  const notReadReasons = {}
  for (const r of rows.filter((x) => x.status !== 'read' && (x.window === 'pre' || x.window === 'post'))) notReadReasons[r.reason] = (notReadReasons[r.reason] ?? 0) + 1
  const reattempted = rows.filter((r) => (r.window === 'pre' || r.window === 'post') && r.attempt > 1).length
  return { pre, post, fisherP: p, unknown: by('unknown').length, beforeNote: by('before-note').length, latePre: by('late-pre').length, reattempted, notReadReasons, runsNeeded: runsNeeded(pre.hungRuns, pre.read), score: summariseScore(rows, scoreFlagSha) }
}

export const labelOf = (s, alpha = ALPHA) => {
  if (!s.post.read) return 'NO-POST-RUNS'
  if (s.post.hungRuns >= 1) return 'HUNG-WITH-FLAG'
  if (!s.pre.read || s.pre.hungRuns === 0) return 'NO-CONTROL-HANG'
  return s.fisherP < alpha ? 'LOWER-AFTER-FLAG' : 'UNDERPOWERED'
}

const pct = (x) => (x === null ? 'n/a' : `${(x * 100).toFixed(2)}`)
const countsOf = (o) => Object.entries(o).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([l, c]) => `${l} x${c}`).join(', ')
/**
 * The score harness's own reading (scripts/check-score-claims.mjs --mutate; its children carry the flag from the score flag commit on). A run is hung when its score step block holds a HUNG line.
 * Stated before the first run on that commit was read (the CC-CMD, the score harness's section): alpha 0.01, Fisher exact two-sided on runs with a HUNG line, POST against PRE, the labels of labelOf with
 * a SCORE- prefix. PRE is every read run whose commit does not hold the score flag commit: the frozen control, and the retired-id harness's POST runs that came before it (those are read fresh, not frozen, so PRE
 * can still grow by a run that finishes late; the reading says how many of its runs are on commits that carry the retired-id flag).
 */
export const scoreLabelOf = (sc, alpha = ALPHA) => `SCORE-${labelOf({ pre: sc.pre, post: sc.post, fisherP: sc.fisherP }, alpha)}`
const scoreLines = (sc, alpha = ALPHA) => {
  const lab = scoreLabelOf(sc, alpha)
  const w = (name, x) => `${name}: ${x.hungRuns} of ${x.read} runs had a HUNG line in the score step (${x.lines} lines; Wilson 95% ${pct(x.wilson[0])} to ${pct(x.wilson[1])} percent)`
  const preName = sc.flagGiven ? `  PRE (its children carry no flag; ${sc.pre.retiredPost} of its ${sc.pre.read} runs are on commits that carry the retired-id flag)` : '  PRE (no score flag commit given: every run is PRE, flagged or not)'
  const out = [`SCORE HARNESS, the same jobs (check-score-claims --mutate, its own step block of the log): ${lab}`, w(preName, sc.pre), w('  POST (its children carry the flag)', sc.post)]
  if (sc.fisherP !== null) out.push(`  Fisher exact two-sided, POST against PRE: p = ${sc.fisherP.toExponential(2)} (alpha ${alpha})`)
  if (lab === 'SCORE-UNDERPOWERED') out.push(`  none hung with the flag so far; at the control's rate ${sc.pre.hungRuns} of ${sc.pre.read}, ${sc.runsNeeded ?? 'more than 5000'} POST runs with none hung reach alpha; ${sc.post.read} read`)
  if (lab === 'SCORE-LOWER-AFTER-FLAG') out.push(`  none hung with the flag in ${sc.post.read} runs, against ${sc.pre.hungRuns} of ${sc.pre.read} before it`)
  if (lab === 'SCORE-HUNG-WITH-FLAG') out.push(sc.pre.hungRuns ? '  a child did not end WITH the flag: the flag does not remove the score harness\'s hang; the rates and p are above and nothing here says why a run hung' : '  a child did not end WITH the flag, and the PRE window had no hung run: nothing was there to remove, and the flag is not shown to prevent this one')
  if (lab === 'SCORE-NO-CONTROL-HANG') out.push('  the PRE window had no hung run, so there is nothing for the flag to remove in these runs')
  if (sc.post.hungList.length) out.push(`  hung POST runs: ${sc.post.hungList.slice(0, 5).map((h) => `run ${h.run} job ${h.job} (${h.workflow}, ${h.sha}, ${h.image})`).join('; ')}${sc.post.hungList.length > 5 ? `; and ${sc.post.hungList.length - 5} more` : ''}`)
  out.push(`  HUNG lines printed outside both harnesses' steps (in the read runs): PRE ${sc.pre.elsewhereLines}, POST ${sc.post.elsewhereLines}`)
  if (lab !== 'SCORE-NO-POST-RUNS') out.push(`  CAVEAT: the windows are not concurrent (PRE ran before the score flag commit, POST after it) and nothing here shows a cause; POST's 95% upper bound is ${pct(sc.post.wilson[1])} percent`)
  return out
}
export const readingLines = (s, alpha = ALPHA) => {
  const lab = labelOf(s, alpha)
  const w = (name, x) => `${name}: ${x.hungRuns} of ${x.read} runs had a child that did not end (${x.childrenRead} of ${x.children} children read by their verdict, ${x.noVerdictChildren} with no verdict; Wilson 95% ${pct(x.wilson[0])} to ${pct(x.wilson[1])} percent)${Object.keys(x.labels).length ? `, by label: ${countsOf(x.labels)}` : ''}`
  const out = [`${lab}`, w('PRE (the control, no flag)', s.pre), w('POST (the flag on the children)', s.post)]
  if (s.fisherP !== null) out.push(`Fisher exact two-sided, POST against PRE: p = ${s.fisherP.toExponential(2)} (alpha ${alpha})`)
  if (lab === 'UNDERPOWERED') out.push(`none hung with the flag so far; at the control's rate ${s.pre.hungRuns} of ${s.pre.read}, ${s.runsNeeded ?? 'more than 5000'} POST runs with none hung reach alpha; ${s.post.read} read`)
  if (lab === 'LOWER-AFTER-FLAG') out.push(`none hung with the flag in ${s.post.read} runs, against ${s.pre.hungRuns} of ${s.pre.read} before it`)
  if (lab === 'HUNG-WITH-FLAG') out.push(s.pre.hungRuns ? 'a child did not end WITH the flag: the flag does not remove the hang; the rates and p are above and nothing here says why a run hung' : 'a child did not end WITH the flag, and the control had no hung run: nothing was there to remove, and the flag is not shown to prevent this one')
  if (lab === 'NO-CONTROL-HANG') out.push('the PRE window had no hung run, so there is nothing for the flag to remove in these runs')
  if (s.post.hungList.length) out.push(`hung POST runs: ${s.post.hungList.slice(0, 5).map((h) => `run ${h.run} job ${h.job} (${h.workflow}, ${h.sha}, ${h.image})`).join('; ')}${s.post.hungList.length > 5 ? `; and ${s.post.hungList.length - 5} more` : ''}`)
  const wf = (x) => Object.entries(x.byWorkflow).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([n, c]) => `${n} ${c.hungRuns} of ${c.read}`).join(', ') || 'none read'
  out.push(`by workflow (a guards run and a deploy run of one commit are two runs), PRE: ${wf(s.pre)}; POST: ${wf(s.post)}`)
  out.push(`by the hour the run was created (descriptive: the windows are not matched on it), 20:00Z to 06:00Z: PRE ${s.pre.hours.night.hungRuns} of ${s.pre.hours.night.read}, POST ${s.post.hours.night.hungRuns} of ${s.post.hours.night.read}; other hours: PRE ${s.pre.hours.other.hungRuns} of ${s.pre.hours.other.read}, POST ${s.post.hours.other.hungRuns} of ${s.post.hours.other.read}`)
  out.push(`runner images, PRE: ${countsOf(s.pre.images) || 'none read'}; POST: ${countsOf(s.post.images) || 'none read'}`)
  out.push(...scoreLines(s.score))
  if (s.unknown) out.push(`${s.unknown} run(s) on a commit this clone does not hold were left out`)
  if (lab !== 'NO-POST-RUNS') out.push(`CAVEAT: the windows are not concurrent (PRE ran before the flag commit, POST after it) and nothing here shows a cause; POST's 95% upper bound is ${pct(s.post.wilson[1])} percent`)
  return out
}

export const coverageLine = (art) => {
  const s = art.summary
  const reasons = Object.entries(s.notReadReasons).sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([r, c]) => `${c} ${r}`).join('; ') || 'none'
  const listed = s.pre.listed + s.post.listed
  const control = art.settings.control ? `frozen from ${art.settings.control.file} (${art.settings.control.runs} runs)` : 'read fresh from the listing, not frozen'
  return `COVERAGE: ${listed} harness runs in the windows (${s.pre.listed} PRE, ${s.post.listed} POST) of the ${art.settings.workflows.join(' and ')} runs listed since ${art.settings.since}; ${s.pre.read + s.post.read} read, ${s.pre.notRead + s.post.notRead} not read (${reasons}); ${s.beforeNote} before the NOTE line, ${s.unknown} on unknown commits and ${s.latePre} that finished after the control was frozen left out; PRE ${control}; ${s.reattempted} re-attempted runs read at their last attempt only; ` +
    `score harness: ${s.score.pre.read + s.score.post.read} read runs carry its step block once and through its final line or a HUNG line (${s.score.pre.read} PRE, ${s.score.post.read} POST), ${s.score.noBlock} do not and are left out of its reading, and the ${s.pre.notRead + s.post.notRead} not-read runs are left out of it whatever their score block held; its flag commit ${art.settings.scoreFlagSha ?? 'is not given (every run is PRE)'}; ` +
    'NOT covered: runs before the NOTE line existed, the score harness\'s runs whose retired-id step was not read, logs GitHub no longer holds, cancelled runs and runs whose step did not run, earlier attempts of a re-run, VM class and hour (the windows are not matched on them), the runner\'s Node beyond its image line, any cause.'
}

// ------------------------------------------------------------------ collecting (deps: gh(args) -> stdout text, git(args) -> exit status)

export const realDeps = () => ({
  gh: (args) => execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }),
  git: (args) => { try { execFileSync('git', args, { stdio: 'ignore' }); return 0 } catch (e) { return e.status ?? 255 } },
})

const listRuns = (deps, repo, file, since) => {
  const runs = []
  let total
  for (let page = 1; page <= 50; page++) {
    const r = JSON.parse(deps.gh(['-X', 'GET', `repos/${repo}/actions/workflows/${file}/runs`, '-f', 'per_page=100', '-f', 'status=completed', '-f', `created=>=${since}`, '-f', `page=${page}`]))
    total = r.total_count
    runs.push(...r.workflow_runs)
    if (r.workflow_runs.length < 100) break
  }
  if (typeof total === 'number' && runs.length !== total) throw new Error(`${file}: ${runs.length} runs listed of ${total} that match (GitHub lists at most 1,000 runs of a filtered query, and this reads 50 pages): the window would be cut, so the count stops`)
  return runs
}

const sortRows = (rows) => rows.sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : a.run - b.run))

export const collect = (deps, { repo = REPO, since, flagSha, scoreFlagSha = null, noteSha = NOTE_SHA, cache = null, log = () => {} }) => {
  const rows = []
  for (const wf of WORKFLOWS) {
    for (const run of listRuns(deps, repo, wf.file, since)) {
      const row = { run: run.id, workflow: wf.name, sha: run.head_sha.slice(0, 8), created: run.created_at, conclusion: run.conclusion, attempt: run.run_attempt ?? null, window: windowOf(run.head_sha, { flagSha, noteSha }, deps.git) }
      if (row.window === 'unknown' || row.window === 'before-note') { rows.push({ ...row, status: 'left-out', reason: row.window }); continue }
      const jobs = JSON.parse(deps.gh([`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`])).jobs
      const found = jobs.map((j) => ({ j, step: (j.steps ?? []).find((s) => s.name.startsWith(STEP) && (s.conclusion === 'success' || s.conclusion === 'failure')) })).find((x) => x.step)
      if (!found) { rows.push({ ...row, status: 'not-read', reason: 'the step did not run' }); continue }
      const job = found.j
      const cacheFile = cache ? join(cache, `job-${job.id}.log`) : null
      let text
      if (cacheFile && existsSync(cacheFile)) text = readFileSync(cacheFile, 'utf8')
      else {
        try { text = deps.gh([`repos/${repo}/actions/jobs/${job.id}/logs`]) } catch (e) { rows.push({ ...row, job: job.id, status: 'not-read', reason: 'the log could not be fetched', detail: String(e.message).split('\n')[0].slice(0, 120) }); continue }
        if (cacheFile) writeFileSync(cacheFile, text)
      }
      const p = parseLog(text)
      rows.push(p.ok
        ? { ...row, job: job.id, stepConclusion: found.step.conclusion, image: p.image, otherHung: p.otherHung, scoreHung: p.scoreHung, scoreWindow: scoreWindowOf(run.head_sha, scoreFlagSha, deps.git), status: 'read', k: p.k, n: p.n, labels: p.labels, noVerdict: p.noVerdict, noVerdictLabels: p.noVerdictLabels }
        : { ...row, job: job.id, stepConclusion: found.step.conclusion, image: p.image, otherHung: p.otherHung, status: 'not-read', reason: p.reason })
      log(`${wf.name} ${run.id} ${row.sha} ${row.window}: ${p.ok ? `${p.k} of ${p.n}${p.noVerdict ? `, ${p.noVerdict} with no verdict` : ''}` : p.reason}`)
    }
  }
  return sortRows(rows)
}

/** PRE from a stored artifact: its pre rows replace the fresh ones; a fresh pre run that is not among them is late-pre and left out. */
export const freezeControl = (fresh, controlRows) => {
  const frozen = new Set(controlRows.filter((r) => r.window === 'pre').map((r) => r.run))
  const out = controlRows.filter((r) => r.window === 'pre')
  for (const r of fresh) {
    if (r.window !== 'pre') out.push(r)
    else if (!frozen.has(r.run)) out.push({ ...r, window: 'late-pre', status: 'left-out', reason: 'late-pre' })
  }
  return sortRows(out)
}

export const buildArtifact = (rows, settings) => {
  const art = { schema: SCHEMA, settings, rows, summary: summarise(rows, settings.scoreFlagSha ?? null) }
  art.reading = readingLines(art.summary)
  art.coverage = coverageLine(art)
  return art
}

/** Re-derive the summary, the reading and the coverage from the stored rows; every difference is a defect by name. It reads no log: a row edited by hand passes. */
export const checkArtifact = (art) => {
  const bad = []
  if (art?.schema !== SCHEMA) return [`schema ${art?.schema} is not ${SCHEMA}`]
  if (!Array.isArray(art.rows)) return ['no rows']
  for (const r of art.rows) {
    if (!WINDOWS.includes(r.window)) bad.push(`run ${r.run}: window ${r.window}`)
    if (r.status === 'read') {
      if (!(Number.isInteger(r.k) && Number.isInteger(r.n) && r.k >= 0 && r.k <= r.n && r.n >= 1)) bad.push(`run ${r.run}: k ${r.k} of n ${r.n}`)
      if (!(Number.isInteger(r.noVerdict) && r.noVerdict >= 0 && Array.isArray(r.noVerdictLabels) && r.noVerdictLabels.length === r.noVerdict)) bad.push(`run ${r.run}: noVerdict ${r.noVerdict} with ${r.noVerdictLabels?.length} labels`)
      if (!(Number.isInteger(r.otherHung) && r.otherHung >= 0)) bad.push(`run ${r.run}: otherHung ${r.otherHung}`)
      if (!(r.scoreHung === null || (Number.isInteger(r.scoreHung) && r.scoreHung >= 0 && r.scoreHung <= r.otherHung))) bad.push(`run ${r.run}: scoreHung ${r.scoreHung} of otherHung ${r.otherHung}`)
      if (!SCORE_WINDOWS.includes(r.scoreWindow)) bad.push(`run ${r.run}: scoreWindow ${r.scoreWindow}`)
      else if (r.scoreWindow === 'post' && !art.settings?.scoreFlagSha) bad.push(`run ${r.run}: scoreWindow post with no score flag commit in the settings (every run is PRE without one)`)
      if (r.labels.length !== 0 && r.labels.length !== r.k) bad.push(`run ${r.run}: ${r.labels.length} labels for k ${r.k}`)
    }
    if (r.status !== 'read' && !r.reason) bad.push(`run ${r.run}: not read and no reason`)
  }
  if (bad.length) return bad
  const s = summarise(art.rows, art.settings?.scoreFlagSha ?? null)
  if (JSON.stringify(s) !== JSON.stringify(art.summary)) bad.push('the stored summary is not the one the rows give')
  if (JSON.stringify(readingLines(s)) !== JSON.stringify(art.reading)) bad.push('the stored reading is not the one the summary gives')
  if (coverageLine({ ...art, summary: s }) !== art.coverage) bad.push('the stored coverage line is not the one the rows give')
  return bad
}

// ------------------------------------------------------------------ the self-test

const selfTest = () => {
  const rows = []
  const check = (name, ok) => { rows.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${rows.length}. ${name}`) }
  const fx = (n) => readFileSync(`scripts/fixtures/harness-hang-count-${n}.log`, 'utf8') // from the repository root, like every self-test here
  const clean = parseLog(fx('clean')), hung = parseLog(fx('hung'))
  // the shapes of the real lines (the fixtures are real runner logs: Repo guards run 52918267453 job 163831951477, clean, and run 52615245413 job 162815508950, which read the second real hang)
  const blk = (...body) => [STEP_GROUP, ...body, '##[group]Run the next step'].join('\n') + '\n'
  const NOTE = (k, n = 12, labels = '') => `NOTE: ${k} of ${n} self-test runs were read by their verdict and not by their exit${labels ? ` (${labels})` : ''}`
  const MUTS = (c = 10, b = 0, t = 10) => `${t} mutations: ${c} caught, ${b} not caught, not applied or errored`
  const HUNGL = (label, verdict = true) => `  HUNG  ${label} (m3.mjs) after 10114 ms, ${verdict ? 'its verdict printed' : 'no verdict printed'}: the process had not exited`
  const why = (text) => { const p = parseLog(text); return p.ok ? 'READ' : p.reason }

  check('a real clean block reads 0 of 12, no labels, no hang without a verdict, the mutations line 10 of 10, and the image of the Runner Image group', clean.ok && clean.k === 0 && clean.n === 12 && clean.labels.length === 0 && clean.noVerdict === 0 && clean.mutations?.total === 10 && clean.mutations?.caught === 10 && clean.mutations?.bad === 0 && clean.image === 'ubuntu-26.04 20261214.36.1')
  check('a real block that read a hang reads 1 of 12 with its label "a hit is never recorded"', hung.ok && hung.k === 1 && hung.n === 12 && hung.labels.length === 1 && hung.labels[0] === 'a hit is never recorded' && hung.noVerdict === 0)
  check('the HUNG lines of OTHER harnesses count as otherHung (1 in the clean log) and the harness\'s own HUNG line, inside its block, does not (0 in the hung log)', clean.otherHung === 1 && hung.otherHung === 0)
  check('the timestamp prefix and a trailing carriage return are removed before a line is read', stripTs('2026-12-31T07:00:59.1473969Z NOTE: 0 of 12 x\r') === 'NOTE: 0 of 12 x' && parseLog(blk(NOTE(3, 12, 'a; b; c'), MUTS(10, 0, 10)).replace(/^/gm, '2026-12-31T07:00:59.1Z ').replace(/\n/g, '\r\n')).k === 3)
  check('the image is the Version of the Runner Image group, not the Runner Image Provisioner above it, and a log with no such group has no image', parseLog('Runner Image Provisioner\nVersion: 20261207.648\n' + fx('clean')).image === 'ubuntu-26.04 20261214.36.1' && parseLog(fx('clean').replace('##[group]Runner Image', '##[group]Other')).image === null && parseLog(fx('clean').replace('20261214.36.1', '20261220.41.1')).image === 'ubuntu-26.04 20261220.41.1' && parseLog(fx('clean') + 'Image: x\nVersion: 999\n').image === 'ubuntu-26.04 20261214.36.1' && parseLog(fx('clean').replace('Image: ubuntu-26.04', 'X: y')).image === null && parseLog('Version: 20261207.648\n' + fx('clean').replace('Version: 20261214.36.1', 'X: y')).image === null)

  // a log that is not read says why, one named reason each
  check('no step block, and a NOTE line outside the step block, are named reasons and not a clean run', why('nothing here\n') === 'the step block is not in the log' && why(`${NOTE(0)}\n${MUTS()}\n`) === 'the step block is not in the log' && why(`${blk(MUTS())}${NOTE(1, 12, 'a')}\n`) === 'no NOTE line in the step block')
  check('two step blocks are a named reason, and so are two NOTE lines', /^2 step blocks/.test(why(fx('hung') + fx('hung'))) && /^2 NOTE lines in the step block/.test(why(blk(NOTE(0), NOTE(0), MUTS()))))
  check('a step block that is the last thing in the log (no group after it) is read to its end', why([STEP_GROUP, NOTE(0), MUTS()].join('\n')) === 'READ')
  check('a hang line without the NOTE line is not read as one', why(blk(HUNGL('a hit is never recorded'), MUTS())) === 'no NOTE line in the step block')
  check('a NOTE line with more hung children than children, a count of children that is not 12, or a label count that is not K are each a named reason', why(blk(NOTE(13), MUTS())) === 'NOTE line with K 13 of N 12' && why(blk(NOTE(0, 11), MUTS())) === 'the NOTE line counts 11 children (want 12)' && /^NOTE line names 1 labels for 2 children/.test(why(blk(NOTE(2, 12, 'a'), MUTS()))))
  check('the score harness\'s note, which has other words, a NOTE line with more words after it and one with text before it are not the NOTE line', why(blk('NOTE  1 of 165 children were read by their verdict', MUTS())) === 'no NOTE line in the step block' && why(blk(`${NOTE(1, 12, 'a')} and more`, MUTS())) === 'no NOTE line in the step block' && why(blk(`x ${NOTE(1)}`, MUTS())) === 'no NOTE line in the step block')
  check('a baseline that was not green is a named reason, and a baseline that hung with no verdict is a hung run with no mutations line', /^the harness printed FAIL:/.test(why(blk('FAIL: the self-test is not green on clean source (source: pass, copy: red).', NOTE(0)))) && (() => { const p = parseLog(blk(HUNGL('baseline: the source', false), 'FAIL: the self-test is not green on clean source (source: error, copy: pass).', NOTE(0))); return p.ok && p.noVerdict === 1 && p.noVerdictLabels[0] === 'baseline: the source' && p.mutations === null })())
  check('no mutations line, two of them, and one that counts other than 10 mutations are each a named reason', why(blk(NOTE(0))) === 'no mutations line in the step block (the harness did not finish)' && /^2 mutations lines/.test(why(blk(NOTE(0), MUTS(), MUTS()))) && why(blk(NOTE(0), MUTS(9, 0, 9))) === 'the mutations line counts 9 mutations (want 10)')
  check('a mutation that was not caught, with no hang before a verdict, is a named reason; a child that hung before any verdict explains exactly one such mutation and is read as a hung run', /^the mutations line reads 1 not caught.*0 child\(ren\) that hung before any verdict/.test(why(blk(NOTE(0), MUTS(9, 1)))) && (() => { const p = parseLog(blk(HUNGL('a hit is never recorded', false), 'ERROR       a hit is never recorded', NOTE(0), MUTS(9, 1))); return p.ok && p.k === 0 && p.noVerdict === 1 && p.noVerdictLabels[0] === 'a hit is never recorded' })() && /^the mutations line reads 2 not caught/.test(why(blk(HUNGL('a', false), NOTE(0), MUTS(8, 2)))))
  check('a HUNG line for a child that printed a verdict (or exited and kept a stream open) is not a hang with no verdict', (() => { const p = parseLog(blk(HUNGL('a hit is never recorded'), NOTE(1, 12, 'a hit is never recorded'), MUTS())); return p.ok && p.k === 1 && p.noVerdict === 0 })())

  // statistics
  const close = (a, b) => Math.abs(a - b) < 1e-9
  check('Fisher: 0 of 46 against 8 of 46 is 0.0056066 and 6 of 1000 against 0 of 1000 is 0.0310159', close(fisher(0, 46, 8, 46), 0.0056065820361465) && close(fisher(6, 1000, 0, 1000), 0.031015859961788))
  check('Fisher is symmetric, is 1 for equal counts, and 8 of 1000 against 0 of 1000 is 0.0077035', close(fisher(3, 20, 9, 20), fisher(9, 20, 3, 20)) && close(fisher(5, 50, 5, 50), 1) && close(fisher(8, 1000, 0, 1000), 0.0077034803))
  const w = wilson(0, 1000), w2 = wilson(6, 1000)
  check('Wilson: 0 of 1000 is 0 to 0.383 percent and 6 of 1000 is 0.275 to 1.303 percent; no runs give no interval', w[0] < 1e-12 && Math.abs(w[1] - 0.0038267585) < 1e-8 && Math.abs(w2[0] - 0.0027526691) < 1e-8 && Math.abs(w2[1] - 0.0130281683) < 1e-8 && wilson(0, 0)[0] === null && wilson(0, 1100)[0] === 0 && Object.is(wilson(0, 1100)[0], 0))
  const V = runsNeeded(8, 46)
  check('the runs needed is the smallest count that reaches alpha: one less does not, and against a control with no hung run it is null', Number.isInteger(V) && V > 1 && fisher(8, 46, 0, V) < ALPHA && fisher(8, 46, 0, V - 1) >= ALPHA && runsNeeded(0, 46) === null && runsNeeded(100, 100) === 1 && fisher(100, 100, 0, 1) < 0.01)
  check('the committed control artifact re-derives with this code (rows, settings, summary, reading and coverage) and is the 53 runs (and the 2 left out as before the NOTE line), 5 of them hung, and 23 of them with a HUNG line in the score harness\'s step (29 lines, none outside the two steps), the CC-CMD states: a change to what the counter derives needs the control re-derived from its stored rows', (() => { const c = JSON.parse(readFileSync('outbox/harness-hang-count-control-2026-12-31.json', 'utf8')); return checkArtifact(c).length === 0 && c.settings.flagSha === null && c.summary.pre.read === 53 && c.summary.pre.hungRuns === 5 && c.summary.post.read === 0 && c.rows.filter((r) => r.window === 'pre').length === 53 && c.rows.length === 55 && c.schema === SCHEMA && c.settings.scoreFlagSha === null && c.summary.score.pre.read === 53 && c.summary.score.pre.hungRuns === 23 && c.summary.score.pre.lines === 29 && c.summary.score.pre.elsewhereLines === 0 && c.summary.score.noBlock === 0 })())
  check('the runs needed MOVE with the control: 5 of 51 needs 75, 5 of 52 needs 76 and 5 of 54 needs 79, which is why PRE is frozen; the frozen control, 5 of 53, needs 78 (p 0.00964 at 78, 0.01003 at 77)', runsNeeded(5, 51) === 75 && runsNeeded(5, 52) === 76 && runsNeeded(5, 53) === 78 && runsNeeded(5, 54) === 79 && fisher(5, 53, 0, 78) < 0.01 && fisher(5, 53, 0, 77) >= 0.01)

  // the windows, by ancestry (a double for git: a line of commits a1 < b2 < c3 < d4; the note commit is b2, the flag commit is c3)
  const order = ['a1', 'b2', 'c3', 'd4']
  const git = (args) => {
    if (args[0] === 'cat-file') return order.includes(args[2].replace('^{commit}', '')) ? 0 : 1
    if (args[0] === 'merge-base') return order.indexOf(args[2]) >= 0 && order.indexOf(args[3]) >= 0 && order.indexOf(args[2]) <= order.indexOf(args[3]) ? 0 : 1
    return 2
  }
  const wo = (sha, o = { flagSha: 'c3', noteSha: 'b2' }) => windowOf(sha, o, git)
  check('a commit before the note commit is before-note, the note commit and the one after it are pre, the flag commit and after are post, a commit the clone lacks is unknown', wo('a1') === 'before-note' && wo('b2') === 'pre' && wo('c3') === 'post' && wo('d4') === 'post' && wo('zz') === 'unknown')
  check('with no flag commit every run since the note commit is pre', wo('d4', { noteSha: 'b2' }) === 'pre' && wo('a1', { noteSha: 'b2' }) === 'before-note')
  check('an exit status of git that is neither 0 nor 1 is an error that names it, for the flag commit and for the note commit, and never "not an ancestor"', (() => { const t = (g, o) => { try { windowOf('d4', o, g); return 'no throw' } catch (e) { return e.message } }; const g = (bad) => (args) => (args[0] === 'cat-file' ? 0 : args[3] === 'd4' && args[2] === bad ? 128 : 0); return /exited 128.*not an answer/.test(t(g('c3'), { flagSha: 'c3', noteSha: 'b2' })) && /exited 128/.test(t(g('b2'), { flagSha: null, noteSha: 'b2' })) })())

  check('the real git double answers 0 for a true ancestry and 255 (not 1) for a git that cannot be started, so "could not ask" is never read as "no"', realDeps().git(['merge-base', '--is-ancestor', 'HEAD', 'HEAD']) === 0 && (() => { const p = process.env.PATH; process.env.PATH = '/nonexistent'; try { return realDeps().git(['--version']) } finally { process.env.PATH = p } })() === 255)

  // summarising and the labels
  let rid = 0
  const R = (window, k, extra = {}) => ({ run: ++rid, job: 9000 + rid, workflow: 'Repo guards', sha: 'x', created: '2026-12-31T00:00:00Z', window, status: 'read', k, n: 12, labels: k ? Array(k).fill('a hit is never recorded') : [], noVerdict: 0, noVerdictLabels: [], otherHung: 0, scoreHung: 0, scoreWindow: 'pre', image: 'ubuntu-26.04 20261214.36.1', attempt: 1, ...extra })
  const mk = (pre, post) => [...pre.map((k) => R('pre', k)), ...post.map((k) => R('post', k))]
  const S = (pre, post) => summarise(mk(pre, post))
  const hungPre = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0] // 2 of 10
  check('no POST runs read is NO-POST-RUNS whatever the control holds, and it carries no caveat line', labelOf(S(hungPre, [])) === 'NO-POST-RUNS' && !readingLines(S(hungPre, [])).some((l) => /^CAVEAT/.test(l)))
  check('a control without a hung run, and no hung POST run, is NO-CONTROL-HANG; with a hung POST run it is HUNG-WITH-FLAG and says that nothing was there to remove', labelOf(S([0, 0, 0], [0, 0])) === 'NO-CONTROL-HANG' && labelOf(S([0, 0, 0], [1])) === 'HUNG-WITH-FLAG' && readingLines(S([0, 0, 0], [1])).some((l) => /the control had no hung run: nothing was there to remove/.test(l)) && readingLines(S(hungPre, [1])).some((l) => /the flag does not remove the hang/.test(l)))
  check('one hung POST run is HUNG-WITH-FLAG however many clean ones surround it', labelOf(S(hungPre, [0, 0, 0, 1, 0])) === 'HUNG-WITH-FLAG' && labelOf(S(hungPre, Array(500).fill(0).concat([1]))) === 'HUNG-WITH-FLAG')
  const bigPre = [...Array(8).fill(1), ...Array(38).fill(0)] // 8 of 46
  check('alpha is the 0.01 the CC-CMD states, and with it 8 of 46 against none hung in 30 runs (p 0.019) is UNDERPOWERED, one run below the runs needed is UNDERPOWERED and the runs needed is LOWER-AFTER-FLAG', ALPHA === 0.01 && labelOf(S(bigPre, Array(30).fill(0))) === 'UNDERPOWERED' && labelOf(S(bigPre, Array(V - 1).fill(0))) === 'UNDERPOWERED' && labelOf(S(bigPre, Array(V).fill(0))) === 'LOWER-AFTER-FLAG')
  const noVerdictRun = (window) => R(window, 0, { noVerdict: 1, noVerdictLabels: ['a hit is never recorded'] })
  check('a run with a child that hung before any verdict is a hung run, in the label of its own, and counts in the children with no verdict and not in the children read', (() => { const x = summarise([noVerdictRun('post'), R('post', 0), R('pre', 1), R('pre', 0)]); return x.post.hungRuns === 1 && x.post.noVerdictChildren === 1 && x.post.childrenRead === 0 && x.post.labels['no verdict printed: a hit is never recorded'] === 1 && labelOf(x) === 'HUNG-WITH-FLAG' && x.pre.labels['a hit is never recorded'] === 1 })())
  check('a run that was not read never counts as clean: it is in listed and notRead, not in read', (() => { const rr = [...mk([1, 0], [0]), { ...R('post', 0), status: 'not-read', reason: 'the step did not run', k: undefined }]; const x = summarise(rr); return x.post.listed === 2 && x.post.read === 1 && x.post.notRead === 1 && x.post.hungRuns === 0 && x.notReadReasons['the step did not run'] === 1 })())
  check('children and hung runs are counted apart: a run with 2 children read counts as 1 hung run, 2 children and a label counted twice', (() => { const x = summarise([R('pre', 2), R('pre', 0)]); return x.pre.hungRuns === 1 && x.pre.childrenRead === 2 && x.pre.children === 24 && x.pre.labels['a hit is never recorded'] === 2 })())
  check('a run left out because its commit is unknown, or before the note commit, or late-pre, is in no window and is counted by name; re-attempted runs are counted', (() => { const rr = [...mk([1, 0], [0]), { ...R('unknown', 0), status: 'left-out', reason: 'unknown' }, { ...R('before-note', 0), status: 'left-out', reason: 'before-note', attempt: 2 }, { ...R('before-note', 0), status: 'left-out', reason: 'before-note' }, ...[1, 2, 3].map(() => ({ ...R('late-pre', 0), status: 'left-out', reason: 'late-pre' })), R('post', 0, { attempt: 2 })]; const x = summarise(rr); return x.unknown === 1 && x.beforeNote === 2 && x.latePre === 3 && x.pre.listed === 2 && x.post.listed === 2 && x.reattempted === 1 && readingLines(x).some((l) => /^1 run\(s\) on a commit this clone does not hold were left out$/.test(l)) })())
  const lines = readingLines(S(bigPre, Array(10).fill(0)))
  check('the reading names the label first, both windows with their denominators and Wilson, p, the runs needed when UNDERPOWERED, the images, the score harness\'s own label and the caveat with POST\'s upper bound', lines[0] === 'UNDERPOWERED' && /^PRE .*: 8 of 46 runs had a child that did not end \(8 of 552 children read by their verdict, 0 with no verdict/.test(lines[1]) && /^POST .*: 0 of 10 runs/.test(lines[2]) && /p = /.test(lines[3]) && new RegExp(`${V} POST runs with none hung reach alpha; 10 read`).test(lines[4]) && lines.some((l) => /^runner images, PRE: ubuntu-26.04 20261214.36.1 x46; POST: ubuntu-26.04 20261214.36.1 x10$/.test(l)) && lines.some((l) => /^SCORE HARNESS, the same jobs .*: SCORE-NO-POST-RUNS$/.test(l)) && !lines.some((l) => /the flag is not on them/.test(l)) && /^CAVEAT: the windows are not concurrent .* POST's 95% upper bound is 27\.75 percent$/.test(lines[lines.length - 1]))
  check('LOWER-AFTER-FLAG says what it is and is not: a lower rate after the commit, with the caveat as its last line, and no word of cause', (() => { const l = readingLines(S(bigPre, Array(V).fill(0))); return l[0] === 'LOWER-AFTER-FLAG' && l.some((x) => /^none hung with the flag in \d+ runs, against 8 of 46 before it$/.test(x)) && /^CAVEAT: the windows are not concurrent/.test(l[l.length - 1]) && !l.some((x) => /removes|because|caused/.test(x)) })())
  check('the score harness\'s runs are counted per ITS window (scoreWindow, not the retired-id window): runs with a HUNG line in its block, lines, the lines printed outside both steps, and the runs without the block, which are left out and counted', (() => { const x = summarise([R('pre', 0, { otherHung: 3, scoreHung: 2 }), R('pre', 0), R('pre', 0, { scoreHung: null }), R('post', 0, { otherHung: 1, scoreHung: 1, scoreWindow: 'post' }), R('post', 0, { scoreWindow: 'post' }), R('post', 0, { otherHung: 2, scoreHung: 2 })]).score; return x.pre.read === 3 && x.pre.hungRuns === 2 && x.pre.lines === 4 && x.pre.elsewhereLines === 1 && x.post.read === 2 && x.post.hungRuns === 1 && x.post.lines === 1 && x.post.elsewhereLines === 0 && x.noBlock === 1 && x.fisherP !== null })())
  // the score harness
  const score = parseLog(fx('score'))
  const twice = [fx('score'), SCORE_STEP_GROUP, '  HUNG  M-x after 1 ms, its verdict printed: x'].join('\n')
  const outside = [blk(NOTE(0), MUTS()), '  HUNG  M-out after 1 ms, no verdict printed: x', SCORE_STEP_GROUP, '  HUNG  M-in after 1 ms, its verdict printed: x', '##[group]Run the last step', '  HUNG  M-after after 1 ms, its verdict printed: x'].join('\n')
  check('the score step block is read from a real log excerpt: 2 HUNG lines in it, both outside the retired-id step (otherHung 2), the retired-id reading unchanged (0 of 12), and the image of the job', score.ok && score.scoreHung === 2 && score.otherHung === 2 && score.k === 0 && score.n === 12 && score.image === 'ubuntu-26.04 20261214.36.1')
  check('a log without the score block says nothing about it (null, never 0); a block that is there twice is null too; a HUNG line before the block or after its end is not the score harness\'s', parseLog(fx('clean')).scoreHung === null && parseLog(twice).scoreHung === null && (() => { const p = parseLog(outside); return p.ok && p.scoreHung === 1 && p.otherHung === 3 })())
  check('the score window is by ancestry of the score flag commit: the flag commit and after are post, before it is pre, with no score flag commit every run is pre and git is not asked, and a git that answers neither 0 nor 1 is an error that names it', (() => { let asked = 0; const g = (a) => { asked++; return git(a) }; const w = (sha, f) => scoreWindowOf(sha, f, g); const r = w('c3', 'c3') === 'post' && w('d4', 'c3') === 'post' && w('b2', 'c3') === 'pre' && (asked = 0, w('d4', null)) === 'pre' && asked === 0; let msg = ''; try { scoreWindowOf('d4', 'c3', () => 128) } catch (e) { msg = e.message } return r && /exited 128.*not an answer/.test(msg) })())
  const SFINAL = 'check-score-claims --mutate: 165 of 165 mutants caught'
  const sblock = (...body) => [blk(NOTE(0), MUTS()), SCORE_STEP_GROUP, ...body].join('\n')
  const HL = '  HUNG  M-x after 1 ms, its verdict printed: x'
  check('a score block that reached its final line and holds no HUNG line is a clean run (0); one that did not reach it, or never ran its --mutate arm, is null and not 0; one that holds a HUNG line counts it whether or not the final line followed; two final lines are null', parseLog(sblock('  ok', SFINAL)).scoreHung === 0 && parseLog(sblock('  ok')).scoreHung === null && parseLog(sblock('FAIL S1: the first arm failed')).scoreHung === null && parseLog(sblock(HL)).scoreHung === 1 && parseLog(sblock(HL, SFINAL)).scoreHung === 1 && parseLog(sblock(SFINAL, SFINAL)).scoreHung === null && parseLog(sblock(SFINAL, SFINAL, HL)).scoreHung === 1 && parseLog(sblock('check-score-claims --mutate: crashed')).scoreHung === null)
  check('a HUNG line that is the last line of a log with no newline after it is read as the score harness\'s (the block runs to the end of the log)', parseLog(sblock(HL)).scoreHung === 1 && parseLog(sblock('  ok', HL)).scoreHung === 1 && parseLog(sblock(SFINAL, HL)).scoreHung === 1)
  const SR = (w, sh, extra = {}) => R('pre', 0, { scoreWindow: w, scoreHung: sh, otherHung: sh, ...extra })
  const sc = (pre, post) => summarise([...pre.map((h) => SR('pre', h)), ...post.map((h) => SR('post', h))]).score
  const pre23 = [...Array(23).fill(1), ...Array(30).fill(0)]
  check('the score labels: no POST run, a hung POST run, no hung PRE run, p below alpha, and none hung but p at or above it, each with the SCORE- prefix and the labels of the retired-id reading', scoreLabelOf(sc(pre23, [])) === 'SCORE-NO-POST-RUNS' && scoreLabelOf(sc(pre23, [0, 0, 1])) === 'SCORE-HUNG-WITH-FLAG' && scoreLabelOf(sc(Array(53).fill(0), [0, 0])) === 'SCORE-NO-CONTROL-HANG' && scoreLabelOf(sc(pre23, Array(10).fill(0))) === 'SCORE-LOWER-AFTER-FLAG' && scoreLabelOf(sc(pre23, Array(9).fill(0))) === 'SCORE-UNDERPOWERED')
  check('the score test is stated before the first run: at the control\'s 23 of 53 it needs 10 POST runs with none hung (p 0.00989 at 10, above 0.01 at 9), and the number moves with the control, which is why PRE grows only until the score flag commit is pushed', runsNeeded(23, 53) === 10 && fisher(23, 53, 0, 10) < 0.01 && fisher(23, 53, 0, 9) >= 0.01 && runsNeeded(26, 56) === 9 && sc(pre23, []).runsNeeded === 10)
  check('the score reading says its label, both windows with their denominators, p, the runs needed when UNDERPOWERED, the lines outside both steps and the caveat, and never that the flag is not on the children', (() => { const l = readingLines(summarise([...pre23.map((h) => SR('pre', h)), ...Array(4).fill(0).map((h) => SR('post', h))], 'f1')); const j = l.join('\n'); return /SCORE-UNDERPOWERED/.test(j) && /PRE \(its children carry no flag; 0 of its 53 runs are on commits that carry the retired-id flag\): 23 of 53 runs had a HUNG line in the score step \(23 lines; Wilson 95% 30\.95 to 56\.73 percent\)/.test(j) && /POST \(its children carry the flag\): 0 of 4 runs/.test(j) && /Fisher exact two-sided, POST against PRE: p = /.test(j) && /10 POST runs with none hung reach alpha; 4 read/.test(j) && /HUNG lines printed outside both harnesses' steps \(in the read runs\): PRE 0, POST 0/.test(j) && /PRE ran before the score flag commit, POST after it/.test(j) && !/flag is not on them/.test(j) })())
  check('a hung score POST run is listed with its run, job, workflow, commit and image, and says that the flag did not remove the hang', (() => { const j = readingLines(summarise([...pre23.map((h) => SR('pre', h)), SR('post', 2, { run: 77, job: 88, workflow: 'Deploy RELAY Worker', sha: 'abcd1234', otherHung: 3 })], 'f1')).join('\n'); return /SCORE-HUNG-WITH-FLAG/.test(j) && /outside both harnesses' steps \(in the read runs\): PRE 0, POST 1/.test(j) && /POST \(its children carry the flag\): 1 of 1 runs had a HUNG line in the score step \(2 lines/.test(j) && /hung POST runs: run 77 job 88 \(Deploy RELAY Worker, abcd1234, ubuntu-26.04 20261214.36.1\)/.test(j) && /the flag does not remove the score harness's hang/.test(j) })())
  check('checkArtifact finds a score count above the lines outside the retired-id step, a score window the counter does not have, and a missing score field, each by name, and accepts a null count (the block was not in the log)', (() => { const mkA = (x) => { const a = buildArtifact([R('pre', 0, x)], { repo: REPO, since: 's', flagSha: null, scoreFlagSha: null, noteSha: 'n', workflows: [], control: null }); return a }; const ok = (x) => checkArtifact(mkA(x)); const bad2 = (x, re) => { const a = mkA({}); Object.assign(a.rows[0], x); return checkArtifact(a).some((m) => re.test(m)) }; return ok({}).length === 0 && ok({ scoreHung: null }).length === 0 && bad2({ scoreHung: 3, otherHung: 1 }, /scoreHung 3 of otherHung 1/) && bad2({ scoreWindow: 'later' }, /scoreWindow later/) && bad2({ scoreWindow: undefined }, /scoreWindow undefined/) && bad2({ scoreHung: -1 }, /scoreHung -1/) })())
  check('a v1 artifact is refused by name before anything else is read, the schema before this one', (() => { const a = buildArtifact([R('pre', 0)], { repo: REPO, since: 's', flagSha: null, scoreFlagSha: null, noteSha: 'n', workflows: [], control: null }); a.schema = 'field.harness-hang-count.v1'; const m = checkArtifact(a); return m.length === 1 && /field\.harness-hang-count\.v1 is not field\.harness-hang-count\.v2/.test(m[0]) })())
  check('a row in score window post is refused when the settings give no score flag commit (every run is PRE without one), and accepted when they give one', (() => { const mk2 = (flag) => buildArtifact([R('pre', 0, { scoreWindow: 'post' })], { repo: REPO, since: 's', flagSha: null, scoreFlagSha: flag, noteSha: 'n', workflows: [], control: null }); return checkArtifact(mk2(null)).some((m) => /scoreWindow post with no score flag commit/.test(m)) && checkArtifact(mk2('d4')).length === 0 })())
  check('the score reading with no score flag commit says that every run is PRE, flagged or not, and with one says how many PRE runs are on commits that carry the retired-id flag (the retired-id POST runs read before the score flag commit)', (() => { const rr = [...Array(3).fill(0).map(() => SR('pre', 0)), SR('pre', 1, { window: 'post' }), SR('pre', 0, { window: 'post' }), SR('post', 0)]; const a = readingLines(summarise(rr, null)).join('\n'); const b = readingLines(summarise(rr, 'f1')).join('\n'); return /PRE \(no score flag commit given: every run is PRE, flagged or not\)/.test(a) && !/carry the retired-id flag/.test(a) && /PRE \(its children carry no flag; 2 of its 5 runs are on commits that carry the retired-id flag\): 1 of 5 runs/.test(b) && summarise(rr, 'f1').score.pre.retiredPost === 2 && summarise(rr, 'f1').score.flagGiven === true && summarise(rr, null).score.flagGiven === false })())
  check('a hung score POST run when the PRE window had no hung run says that nothing was there to remove and the flag is not shown to prevent it, and not that the flag does not remove the hang', (() => { const j = readingLines(summarise([SR('pre', 0), SR('pre', 0), SR('post', 1)], 'f1')).join('\n'); return /SCORE-HUNG-WITH-FLAG/.test(j) && /the PRE window had no hung run: nothing was there to remove, and the flag is not shown to prevent this one/.test(j) && !/the flag does not remove the score harness/.test(j) })())
  check('the score harness\'s other labels print their own line: LOWER-AFTER-FLAG says none hung in N runs against K of M before, NO-CONTROL-HANG says there was nothing to remove, and neither carries a word of cause', (() => { const lo = readingLines(summarise([...pre23.map((h) => SR('pre', h)), ...Array(10).fill(0).map(() => SR('post', 0))], 'f1')).join('\n'); const nc = readingLines(summarise([SR('pre', 0), SR('post', 0)], 'f1')).join('\n'); return /: SCORE-LOWER-AFTER-FLAG/.test(lo) && /none hung with the flag in 10 runs, against 23 of 53 before it/.test(lo) && /: SCORE-NO-CONTROL-HANG/.test(nc) && /the PRE window had no hung run, so there is nothing for the flag to remove in these runs/.test(nc) && !/removes|because|caused/.test(lo) })())
  check('the score caveat gives POST\'s 95% upper bound (0 of 10: 27.75 percent), is printed with POST runs and not without them, and more than five hung score POST runs are listed five and the rest counted', (() => { const a = readingLines(summarise([SR('pre', 1), SR('pre', 0), ...Array(10).fill(0).map(() => SR('post', 0))], 'f1')); const none = readingLines(summarise([SR('pre', 1), SR('pre', 0)], 'f1')); const seven = readingLines(summarise([SR('pre', 1), SR('pre', 0), ...Array.from({ length: 7 }, () => SR('post', 1))], 'f1')); const hl = seven.find((x) => /^  hung POST runs: /.test(x)); return a.some((x) => /^  CAVEAT: the windows are not concurrent .* POST's 95% upper bound is 27\.75 percent$/.test(x)) && !none.some((x) => /^  CAVEAT:/.test(x)) && hl.split('; ').length === 6 && hl.endsWith('; and 2 more') })())
  check('the images are counted per window from the rows, a row without one as "(no image line)", and a hung POST run is listed with its run, job, workflow, commit and image', (() => { const x = summarise([R('pre', 0), R('pre', 0, { image: 'ubuntu-26.04 20261220.41.1' }), R('pre', 0, { image: null }), R('post', 1, { run: 77, job: 88, workflow: 'Deploy RELAY Worker', sha: 'abcd1234', image: 'ubuntu-26.04 20261220.41.1' })]); return x.pre.images['ubuntu-26.04 20261214.36.1'] === 1 && x.pre.images['ubuntu-26.04 20261220.41.1'] === 1 && x.pre.images['(no image line)'] === 1 && readingLines(x).some((l) => l === 'hung POST runs: run 77 job 88 (Deploy RELAY Worker, abcd1234, ubuntu-26.04 20261220.41.1)') })())
  check('more than five hung POST runs are listed five and the rest counted: seven hung give five listed and "and 2 more"', (() => { const l = readingLines(summarise([R('pre', 1), R('pre', 0), ...Array.from({ length: 7 }, () => R('post', 1))])).find((x) => /^hung POST runs: /.test(x)); return l.split('; ').length === 6 && l.endsWith('; and 2 more') })())
  check('the runs are split by workflow in each window, from the rows, and the reading says so, sorted by workflow name', (() => { const x = summarise([R('pre', 1), R('pre', 0, { workflow: 'Deploy RELAY Worker' }), R('pre', 0), R('post', 0, { workflow: 'Deploy RELAY Worker' }), R('post', 1, { workflow: 'Deploy RELAY Worker' })]); return x.pre.byWorkflow['Repo guards'].read === 2 && x.pre.byWorkflow['Repo guards'].hungRuns === 1 && x.pre.byWorkflow['Deploy RELAY Worker'].read === 1 && x.pre.byWorkflow['Deploy RELAY Worker'].hungRuns === 0 && x.post.byWorkflow['Deploy RELAY Worker'].hungRuns === 1 && readingLines(x).some((l) => /^by workflow .*, PRE: Deploy RELAY Worker 0 of 1, Repo guards 1 of 2; POST: Deploy RELAY Worker 1 of 2$/.test(l)) })())
  check('the runs are split by the hour they were created, 20:00Z to 06:00Z against the rest, in each window (19:59Z and 20:00Z, 05:59Z and 06:00Z fall on either side), and the reading says so', (() => { const at = (h, m, k, window = 'pre') => R(window, k, { created: `2026-12-31T${h}:${m}:00Z` }); const x = summarise([at('20', '00', 1), at('19', '59', 0), at('05', '59', 1), at('06', '00', 0), at('23', '10', 0), at('12', '00', 0, 'post'), at('02', '00', 1, 'post')]); return x.pre.hours.night.read === 3 && x.pre.hours.night.hungRuns === 2 && x.pre.hours.other.read === 2 && x.pre.hours.other.hungRuns === 0 && x.post.hours.night.read === 1 && x.post.hours.night.hungRuns === 1 && x.post.hours.other.read === 1 && readingLines(x).some((l) => /20:00Z to 06:00Z: PRE 2 of 3, POST 1 of 1; other hours: PRE 0 of 2, POST 0 of 1$/.test(l)) })())
  const sm = S(hungPre, [0, 0, 1])
  check('the summary has the control\'s and the flag\'s counts and the unknown count', sm.pre.hungRuns === 2 && sm.pre.read === 10 && sm.post.hungRuns === 1 && sm.post.read === 3 && sm.unknown === 0)

  // collecting, against doubles of gh and git
  const run = (id, sha, extra = {}) => ({ id, head_sha: sha, created_at: `2026-12-31T0${id}:00:00Z`, conclusion: 'success', run_attempt: 1, ...extra })
  const jobsOf = (ran, id) => JSON.stringify({ jobs: [{ id: 9000 + id, name: 'guards', steps: [{ name: 'Set up job', conclusion: 'success' }, { name: `${STEP}, and the check can fail`, conclusion: ran }] }] })
  const book = { 'guards.yml': [run(1, 'b2'), run(2, 'c3'), run(3, 'zz'), run(4, 'a1'), run(5, 'd4'), run(6, 'c3', { run_attempt: 2 }), run(8, 'a1'), run(9, 'd4')], 'deploy.yml': [run(7, 'b2', { conclusion: 'cancelled', created_at: '2026-12-31T00:30:00Z' })] }
  const logOf = { 1: fx('clean'), 2: fx('hung'), 6: 'garbled\n', 9: [fx('clean').split('\n').slice(0, 6).join('\n'), blk(HUNGL('a hit is never recorded', false), 'ERROR       a hit is never recorded', NOTE(0), MUTS(9, 1))].join('\n') }
  const calls = []
  let lastRun = 0
  const gh = (args) => {
    calls.push(args.join(' '))
    const wf = /workflows\/(\w+\.yml)\/runs/.exec(args.join(' '))
    if (wf) return JSON.stringify({ workflow_runs: args.includes('page=1') ? book[wf[1]] : [], total_count: book[wf[1]].length })
    const j = /actions\/runs\/(\d+)\/jobs/.exec(args[0] ?? '')
    if (j) { lastRun = Number(j[1]); return jobsOf(lastRun === 7 ? 'skipped' : lastRun === 2 || lastRun === 9 ? 'failure' : 'success', lastRun) }
    if (/\/jobs\/\d+\/logs/.test(args[0] ?? '')) { if (lastRun === 5) throw new Error('log gone: HTTP 410\nsecond line'); return logOf[lastRun] ?? 'garbled\n' }
    throw new Error(`unexpected call ${args.join(' ')}`)
  }
  const got = collect({ gh, git }, { since: '2026-12-31T00:00:00Z', flagSha: 'c3', noteSha: 'b2' })
  const by = Object.fromEntries(got.map((r) => [`${r.workflow}/${r.run}`, r]))
  check('collect lists both workflows, and leaves out a commit before the note commit and one the clone lacks without fetching their jobs', got.length === 9 && by['Repo guards/3'].status === 'left-out' && by['Repo guards/4'].status === 'left-out' && by['Repo guards/8'].status === 'left-out' && !calls.some((c) => /runs\/(3|4|8)\/jobs/.test(c)))
  check('collect reads a clean pre run as 0 of 12 and a hung post run as 1 of 12 with its label, and keeps the image, the step conclusion, the attempt and the other harnesses\' HUNG lines of each; a child that hung before any verdict is kept with its label', by['Repo guards/9'].noVerdict === 1 && by['Repo guards/9'].noVerdictLabels[0] === 'a hit is never recorded' && by['Repo guards/9'].k === 0 && by['Repo guards/1'].window === 'pre' && by['Repo guards/1'].k === 0 && by['Repo guards/1'].image === 'ubuntu-26.04 20261214.36.1' && by['Repo guards/1'].stepConclusion === 'success' && by['Repo guards/1'].attempt === 1 && by['Repo guards/1'].otherHung === 1 && by['Repo guards/2'].window === 'post' && by['Repo guards/2'].k === 1 && by['Repo guards/2'].labels[0] === 'a hit is never recorded' && by['Repo guards/2'].stepConclusion === 'failure' && by['Repo guards/2'].noVerdict === 0)
  check('collect names a log that could not be fetched (with the first line of the error kept apart), a log with no step block, and a step that did not run, each as not read with its reason', by['Repo guards/5'].status === 'not-read' && by['Repo guards/5'].reason === 'the log could not be fetched' && by['Repo guards/5'].detail === 'log gone: HTTP 410' && by['Repo guards/6'].status === 'not-read' && /the step block is not in the log/.test(by['Repo guards/6'].reason) && by['Repo guards/6'].attempt === 2 && by['Deploy RELAY Worker/7'].status === 'not-read' && by['Deploy RELAY Worker/7'].reason === 'the step did not run')
  check('collect asks for completed runs created since the date given, 100 a page, page 1 first, once per workflow', calls.filter((c) => /workflows\/guards\.yml\/runs/.test(c)).length === 1 && calls.some((c) => /workflows\/deploy\.yml\/runs.*per_page=100.*status=completed.*created=>=2026-12-31T00:00:00Z.*page=1/.test(c)))
  check('the rows come back in the order the runs were created, and runs created together in the order of their ids', got.every((r, i) => i === 0 || got[i - 1].created < r.created || (got[i - 1].created === r.created && got[i - 1].run < r.run)) && got[0].run === 7 && got[got.length - 1].run === 9 && got.map((r) => r.run).join() === '7,1,2,3,4,5,6,8,9')
  const art = buildArtifact(got, { repo: REPO, since: '2026-12-31T00:00:00Z', flagSha: 'c3', noteSha: 'b2', workflows: WORKFLOWS.map((x) => x.name), control: null })
  check('the artifact re-derives: checkArtifact finds nothing wrong with what buildArtifact wrote', checkArtifact(art).length === 0)
  const tamper = (f) => { const a = JSON.parse(JSON.stringify(art)); f(a); return checkArtifact(a) }
  check('a changed count, a changed window, a changed reading and a changed coverage are each found by name', tamper((a) => { a.summary.post.hungRuns = 0 }).some((m) => /summary/.test(m)) && tamper((a) => { a.rows.find((r) => r.status === 'read' && r.k === 1).window = 'pre' }).some((m) => /summary|reading|coverage/.test(m)) && tamper((a) => { a.reading[0] = 'LOWER-AFTER-FLAG' }).some((m) => /reading/.test(m)) && tamper((a) => { a.coverage += ' ' }).some((m) => /coverage/.test(m)))
  check('another schema, and a window the counter does not have, are each found by name', tamper((a) => { a.schema = 'field.harness-hang-count.v0' }).some((m) => /schema/.test(m)) && tamper((a) => { a.rows[0].window = 'later' }).some((m) => /window later/.test(m)))
  check('a row that is not read and has no reason, one that reads K above N, one with a label count that is not K, one with no noVerdict count, one whose noVerdict labels are not that many and one with no otherHung count are found', tamper((a) => { delete a.rows.find((r) => r.status === 'not-read').reason }).some((m) => /no reason/.test(m)) && tamper((a) => { a.rows.find((x) => x.status === 'read').k = 13 }).some((m) => /k 13 of n 12/.test(m)) && tamper((a) => { a.rows.find((x) => x.status === 'read' && x.k === 1).labels = ['a', 'b'] }).some((m) => /2 labels for k 1/.test(m)) && tamper((a) => { delete a.rows.find((x) => x.status === 'read').noVerdict }).some((m) => /noVerdict/.test(m)) && tamper((a) => { a.rows.find((x) => x.status === 'read').noVerdict = 1 }).some((m) => /noVerdict 1 with 0 labels/.test(m)) && tamper((a) => { delete a.rows.find((x) => x.status === 'read').otherHung }).some((m) => /otherHung/.test(m)))
  check('the coverage line says how many of how many were read, why the rest were not, what was left out, how PRE was taken, the re-attempts, and what is NOT covered', art.coverage.startsWith('COVERAGE: 6 harness runs in the windows (2 PRE, 4 POST) of the Repo guards and Deploy RELAY Worker runs listed since 2026-12-31T00:00:00Z; 3 read, 3 not read (1 the log could not be fetched; 1 the step block is not in the log; 1 the step did not run); 2 before the NOTE line, 1 on unknown commits and 0 that finished after the control was frozen left out; PRE read fresh from the listing, not frozen; 1 re-attempted runs read at their last attempt only; score harness: ') && /NOT covered: runs before the NOTE line existed/.test(art.coverage) && /the score harness's runs whose retired-id step was not read/.test(art.coverage) && /score harness: 0 read runs carry its step block once and through its final line or a HUNG line \(0 PRE, 0 POST\), 3 do not and are left out of its reading, and the 3 not-read runs are left out of it whatever their score block held; its flag commit is not given \(every run is PRE\)/.test(art.coverage) && /earlier attempts of a re-run/.test(art.coverage))

  // a frozen control
  check('a frozen control keeps its own pre rows, leaves a fresh pre run that is not among them out as late-pre (with the control\'s version for one that is), and passes post and the rest through', (() => {
    const ctl = [{ ...R('pre', 1), run: 1001 }, { ...R('pre', 0), run: 1002 }]
    const fresh = [{ ...R('pre', 0), run: 1002, k: 1 }, { ...R('pre', 0), run: 1003 }, { ...R('post', 0), run: 1004 }, { ...R('unknown', 0), run: 1005, status: 'left-out', reason: 'unknown' }]
    const f = freezeControl(fresh, ctl)
    const x = summarise(f)
    return f.length === 5 && f.find((r) => r.run === 1002).k === 0 && f.find((r) => r.run === 1003).window === 'late-pre' && f.find((r) => r.run === 1004).window === 'post' && x.pre.read === 2 && x.pre.hungRuns === 1 && x.latePre === 1
  })())
  check('the coverage line says PRE is frozen, from which artifact and how many runs, when it is', buildArtifact(got, { ...art.settings, control: { file: 'outbox/x.json', runs: 51 } }).coverage.includes('PRE frozen from outbox/x.json (51 runs); 1 re-attempted'))

  const sbook = { 'guards.yml': [run(21, 'b2', { created_at: '2026-12-31T21:00:00Z' }), run(22, 'd4', { created_at: '2026-12-31T22:00:00Z' })], 'deploy.yml': [] }
  const sgh = (args) => { const wf = /workflows\/(\w+\.yml)\/runs/.exec(args.join(' ')); if (wf) return JSON.stringify({ workflow_runs: args.includes('page=1') ? sbook[wf[1]] : [], total_count: sbook[wf[1]].length }); const j = /actions\/runs\/(\d+)\/jobs/.exec(args[0] ?? ''); if (j) return jobsOf('success', Number(j[1])); if (/\/jobs\/\d+\/logs/.test(args[0] ?? '')) return fx('score'); throw new Error(`unexpected call ${args.join(' ')}`) }
  const sgot = collect({ gh: sgh, git }, { since: '2026-12-31T00:00:00Z', flagSha: 'c3', scoreFlagSha: 'd4', noteSha: 'b2' })
  check('collect gives each read run the score block\'s count and ITS window: with the score flag commit at d4 the run on b2 is pre and the run on d4 is post, each with 2 HUNG lines in the score step, and a retired-id window of its own (pre and post)', sgot.length === 2 && sgot[0].run === 21 && sgot[0].window === 'pre' && sgot[0].scoreWindow === 'pre' && sgot[0].scoreHung === 2 && sgot[0].otherHung === 2 && sgot[1].run === 22 && sgot[1].window === 'post' && sgot[1].scoreWindow === 'post' && sgot[1].scoreHung === 2)
  check('collect with the score flag commit at c3 puts the run on c3 and the one on d4 in the score POST window, and with none given every run is score PRE', collect({ gh: sgh, git }, { since: '2026-12-31T00:00:00Z', flagSha: 'c3', scoreFlagSha: 'c3', noteSha: 'b2' }).map((r) => r.scoreWindow).join() === 'pre,post' && collect({ gh: sgh, git }, { since: '2026-12-31T00:00:00Z', flagSha: 'c3', noteSha: 'b2' }).map((r) => r.scoreWindow).join() === 'pre,pre')
  check('the coverage line says how many read runs carry the score block, in which window, and the score flag commit, when it is given; the reading of those two runs is SCORE-HUNG-WITH-FLAG (the control here is one run)', (() => { const a = buildArtifact(sgot, { repo: REPO, since: 's', flagSha: 'c3', scoreFlagSha: 'd4', noteSha: 'b2', workflows: WORKFLOWS.map((x) => x.name), control: null }); return /score harness: 2 read runs carry its step block once and through its final line or a HUNG line \(1 PRE, 1 POST\), 0 do not and are left out of its reading, and the 0 not-read runs are left out of it whatever their score block held; its flag commit d4;/.test(a.coverage) && a.reading.some((l) => /: SCORE-HUNG-WITH-FLAG$/.test(l)) && checkArtifact(a).length === 0 })())
  check('main refuses --score-flag-sha with no value, and a score flag commit this clone does not hold, as it refuses the flag commit', (() => { const r = (a) => { try { return main(a, { gh, git }, () => {}) } catch (e) { return `threw: ${e.message}` } }; return r(['--score-flag-sha']) === 64 && r(['--score-flag-sha', 'zz']) === 64 })())

  const page = { 'guards.yml': (n) => (n === 1 ? Array.from({ length: 100 }, (_, i) => run(100 + i, 'a1')) : n === 2 ? [run(200, 'a1'), run(201, 'a1')] : null), 'deploy.yml': () => [] }
  const asked = []
  const ghPages = (args) => { const wf = /workflows\/(\w+\.yml)\/runs/.exec(args.join(' ')); const n = Number(/ page=(\d+)/.exec(args.join(' '))[1]); asked.push(`${wf[1]} ${n}`); const rr = page[wf[1]](n); if (rr === null) throw new Error('a page past the last was asked for'); return JSON.stringify({ workflow_runs: rr, total_count: wf[1] === 'guards.yml' ? 102 : 0 }) }
  let paged
  try { paged = collect({ gh: ghPages, git }, { since: '2026-12-31T00:00:00Z', flagSha: 'c3', noteSha: 'b2' }) } catch (e) { paged = [] } // a listing that never ends is a failed row, not a crash
  check('collect asks for the next page while a page is full (100) and stops at the first short one: 102 runs on 2 pages, the third never asked for', paged.length === 102 && asked.join() === 'guards.yml 1,guards.yml 2,deploy.yml 1' && paged.every((r) => r.window === 'before-note'))
  check('a listing GitHub cut (1000 listed of 1855 that match) stops the count and says both numbers; one that matches its total does not', (() => { const cut = (args) => (/workflows\/(\w+\.yml)\/runs/.test(args.join(' ')) ? JSON.stringify({ workflow_runs: Array.from({ length: Number(/ page=(\d+)/.exec(args.join(' '))[1]) <= 10 ? 100 : 0 }, (_, i) => run(1000 + i, 'a1')), total_count: 1855 }) : '{}'); try { collect({ gh: cut, git }, { since: 'x', flagSha: 'c3', noteSha: 'b2' }); return false } catch (e) { return /1000 runs listed of 1855/.test(e.message) } })())

  // the command line, driven with the doubles and a cache directory
  const cdir = mkdtempSync(join(tmpdir(), 'harness-hang-count-'))
  try {
    const said = [], outFile = join(cdir, 'art.json'), cacheDir = join(cdir, 'cache')
    const code = main(['--since', '2026-12-31T00:00:00Z', '--flag-sha', 'c3', '--note-sha', 'b2', '--cache', cacheDir, '--out', outFile], { gh, git }, (l) => said.push(l))
    const written = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : null
    check('main prints the label first, both windows, the coverage, and writes the artifact it printed; for the double (one clean pre run, two hung post runs) the label is HUNG-WITH-FLAG', code === 0 && said[0] === 'HUNG-WITH-FLAG' && said.some((l) => l.startsWith('PRE (the control, no flag): 0 of 1 runs')) && said.some((l) => l.startsWith('POST (the flag on the children): 2 of 2 runs')) && said.some((l) => l.startsWith('COVERAGE: ')) && written?.schema === SCHEMA && written.settings.flagSha === 'c3' && written.settings.noteSha === 'b2' && written.settings.control === null && written.reading[0] === 'HUNG-WITH-FLAG')
    check('main --check passes the artifact it wrote, says that it reads no log, and exits 1 on one with a count changed', (() => { const o = []; return main(['--check', outFile], { gh, git }, (l) => o.push(l)) === 0 && /reads no log/.test(o.join('\n')) })() && (() => { const a = JSON.parse(readFileSync(outFile, 'utf8')); a.summary.pre.hungRuns = 9; writeFileSync(join(cdir, 'bad.json'), JSON.stringify(a)); return main(['--check', join(cdir, 'bad.json')], { gh, git }, () => {}) === 1 })())
    check('the cache holds the logs that were read, one file per job, and a second run reads them from it and asks gh for no log', readdirSync(cacheDir).sort().join() === 'job-9001.log,job-9002.log,job-9006.log,job-9009.log' && (() => { const before = calls.length; main(['--since', '2026-12-31T00:00:00Z', '--flag-sha', 'c3', '--note-sha', 'b2', '--cache', cacheDir], { gh, git }, () => {}); return calls.slice(before).filter((c) => /\/logs/.test(c)).length === 1 /* only run 5 (its log was never cached: it could not be fetched) */ })())
    check('main refuses a command line that names an option and gives it nothing (--flag-sha, --control, --check), and a flag commit this clone does not hold', (() => { const r = (a) => { try { return main(a, { gh, git }, () => {}) } catch (e) { return `threw: ${e.message}` } }; return r(['--flag-sha']) === 64 && r(['--flag-sha', 'c3', '--control']) === 64 && r(['--check']) === 64 && r(['--since', '2026-12-31T00:00:00Z', '--flag-sha', 'nosuchcommit']) === 64 })())
    const sOut = join(cdir, 'score.json')
    main(['--since', '2026-12-31T00:00:00Z', '--flag-sha', 'c3', '--score-flag-sha', 'd4', '--note-sha', 'b2', '--cache', cacheDir, '--out', sOut], { gh, git }, () => {})
    const sArt = existsSync(sOut) ? JSON.parse(readFileSync(sOut, 'utf8')) : null
    check('main --score-flag-sha gives the score flag commit to the windows and stores it in the artifact: with it at d4 the read run on d4 is score POST, the read run on c3 is score PRE, and the artifact names d4 and re-derives', sArt?.settings.scoreFlagSha === 'd4' && sArt.rows.find((r) => r.run === 9)?.scoreWindow === 'post' && sArt.rows.find((r) => r.run === 2)?.scoreWindow === 'pre' && checkArtifact(sArt).length === 0)
    const ctlFile = join(cdir, 'control.json'), frozenOut = join(cdir, 'frozen.json')
    writeFileSync(ctlFile, JSON.stringify(buildArtifact(got.filter((r) => r.run !== 7), art.settings)))
    const fz = []
    const fcode = main(['--since', '2026-12-31T00:00:00Z', '--flag-sha', 'c3', '--note-sha', 'b2', '--control', ctlFile, '--out', frozenOut], { gh, git }, (l) => fz.push(l))
    const frozen = existsSync(frozenOut) ? JSON.parse(readFileSync(frozenOut, 'utf8')) : null
    check('main --control freezes PRE to the artifact given (its file and run count are stored and said in the coverage), and refuses an artifact that does not re-derive', fcode === 0 && frozen?.settings.control?.file === ctlFile && frozen.settings.control.runs === 1 && frozen.summary.latePre === 1 && /PRE frozen from .* \(1 runs\).*; 1 re-attempted/.test(fz.join('\n')) && /1 that finished after the control was frozen left out/.test(fz.join('\n')) && (() => { const a = JSON.parse(readFileSync(ctlFile, 'utf8')); a.summary.pre.hungRuns = 9; writeFileSync(join(cdir, 'badctl.json'), JSON.stringify(a)); return main(['--since', '2026-12-31T00:00:00Z', '--flag-sha', 'c3', '--note-sha', 'b2', '--control', join(cdir, 'badctl.json')], { gh, git }, () => {}) === 1 })())
  } finally { rmSync(cdir, { recursive: true, force: true }) }

  // the run arguments of the real thing
  const subject = (() => { try { return execFileSync('git', ['log', '-1', '--format=%s', NOTE_SHA], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch (_) { return 'NOT IN THIS CLONE (a shallow clone cannot run this row)' } })()
  check('the workflow files, the step name, the step\'s first command and the note commit are the ones the repository has: both workflows name the step and run its first command once, and the note commit is the one whose subject says a child that printed its verdict is read by it', WORKFLOWS.every((x) => existsSync(`.github/workflows/${x.file}`) && readFileSync(`.github/workflows/${x.file}`, 'utf8').includes(`- name: ${STEP}`) && readFileSync(`.github/workflows/${x.file}`, 'utf8').split('\n').filter((l) => l.trim() === STEP_GROUP.replace('##[group]Run ', '')).length === 1) && /^[0-9a-f]{8}$/.test(NOTE_SHA) && /a check child that printed its verdict and does not end is read by that verdict/.test(subject))
  const failed = rows.filter((r) => !r.ok)
  console.log(`\n${failed.length ? 'FAILED' : 'OK'}: ${rows.length - failed.length} of ${rows.length} rows ${failed.length ? 'passed' : 'passed'}`)
  process.exit(failed.length ? 1 : 0)
}

// ------------------------------------------------------------------ the command line

const arg = (argv, name, dflt = null) => { const i = argv.indexOf(name); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : dflt }

/** Returns the exit code: 0 a reading was printed (any label: the label is the answer), 1 --check (or the control given) found a defect, 2 the artifact it just built does not re-derive, 64 a bad command line. */
export const main = (argv, deps = realDeps(), out = (l) => console.log(l)) => {
  if (argv.includes('--check')) {
    const f = arg(argv, '--check')
    if (!f) { out('--check needs a file'); return 64 }
    const bad = checkArtifact(JSON.parse(readFileSync(f, 'utf8')))
    out(bad.length ? `${f}: ${bad.length} defect(s)\n  ${bad.join('\n  ')}` : `${f}: the stored rows re-derive the summary, the reading and the coverage (it reads no log and no run: the rows are taken as stored)`)
    return bad.length ? 1 : 0
  }
  for (const o of ['--flag-sha', '--score-flag-sha', '--control']) if (argv.includes(o) && !arg(argv, o)) { out(`${o} needs a value`); return 64 }
  const flagSha = arg(argv, '--flag-sha'), scoreFlagSha = arg(argv, '--score-flag-sha'), noteSha = arg(argv, '--note-sha', NOTE_SHA), controlFile = arg(argv, '--control')
  const since = arg(argv, '--since', '2026-12-29T15:00:00Z'), repo = arg(argv, '--repo', REPO), cache = arg(argv, '--cache'), file = arg(argv, '--out')
  if (flagSha && deps.git(['cat-file', '-e', `${flagSha}^{commit}`]) !== 0) { out(`the flag commit ${flagSha} is not in this clone (fetch it, and the history behind it, first)`); return 64 }
  if (scoreFlagSha && deps.git(['cat-file', '-e', `${scoreFlagSha}^{commit}`]) !== 0) { out(`the score flag commit ${scoreFlagSha} is not in this clone (fetch it, and the history behind it, first)`); return 64 }
  let control = null
  if (controlFile) {
    const ctl = JSON.parse(readFileSync(controlFile, 'utf8'))
    const bad = checkArtifact(ctl)
    if (bad.length) { out(`${controlFile} does not re-derive:\n  ${bad.join('\n  ')}`); return 1 }
    control = ctl
  }
  if (cache) mkdirSync(cache, { recursive: true })
  let rows = collect(deps, { repo, since, flagSha, scoreFlagSha, noteSha, cache, log: (m) => console.error(m) })
  if (control) rows = freezeControl(rows, control.rows)
  const art = buildArtifact(rows, { repo, since, flagSha: flagSha ?? null, scoreFlagSha: scoreFlagSha ?? null, noteSha, workflows: WORKFLOWS.map((x) => x.name), step: STEP, alpha: ALPHA, control: control ? { file: controlFile, runs: control.rows.filter((r) => r.window === 'pre').length } : null })
  const bad = checkArtifact(art)
  if (bad.length) { out(`DEFECT in what was just built:\n  ${bad.join('\n  ')}`); return 2 }
  for (const l of art.reading) out(l)
  out(art.coverage)
  if (file) { writeFileSync(file, JSON.stringify(art, null, 1) + '\n'); out(`wrote ${file}`) }
  return 0
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())
if (isMain) {
  if (process.argv.includes('--self-test')) selfTest()
  else process.exit(main(process.argv.slice(2)))
}
