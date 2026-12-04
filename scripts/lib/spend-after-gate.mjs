// Can a step that spends vendor credits run after a step that failed?
// docs/CC-CMD-2026-12-04-fill-spends-after-its-own-gate-fails.md
//
// THE SHAPE IT EXISTS FOR. .github/workflows/targeted-odds-fill.yml put a gate in front of the fill
// ("The dead-pair ledger can fail": the check, the mutation harness and the seed self-test) with a comment
// saying the ledger's logic must be able to fail before it is allowed to veto a purchase. The Fill step
// after it carried `if: always()`, from the first commit of that workflow (59d1f38b, 2026-09-15, when
// nothing preceded it). `always()` runs a step whether or not an earlier one failed, so a red gate stopped
// nothing: the job went red and the fill ran anyway, spending 20 credits a pair on logic that had just
// failed its own checks.
//
// WHAT COUNTS. A SPEND STEP is one that names a vendor-credit secret (ODDS_API_KEY) in its own definition,
// or any step of a job that names it in the job's env. A GATE is any earlier step of the same job with a
// `run:` (a `uses:` step is setup: checkout and setup-node are not judgements). A step is BYPASSED when its
// condition can be true after an earlier step failed (always(), failure(), cancelled()), or when an earlier
// gate carries continue-on-error, which lets the job go on after a failure without any condition at all.
// A job-level `if` with always() and a `needs:` list does the same one level up.
//
// A spend step with always() and NO gate before it is not a finding: nothing before it can fail except
// checkout and setup, and the log it writes is the reason for the condition.
export const SPEND_SECRETS = ['ODDS_API_KEY'];

// Any condition that is true after an earlier step failed. Case-insensitive: GitHub's expression names are.
export const BYPASS = /\b(?:always|failure|cancelled)\s*\(/i;

const names = (step, i) => JSON.stringify(step.name || step.uses || `step ${i + 1}`);
const mentions = (x) => SPEND_SECRETS.some((s) => JSON.stringify(x ?? '').includes(s));
export const spends = (step, job) => mentions(step) || mentions(job && job.env);
export const isGate = (step) => typeof (step && step.run) === 'string';
const truthy = (v) => v === true || String(v).toLowerCase() === 'true';

/**
 * @param {object} job one entry of `jobs:`
 * @param {string} jobName
 * @returns {{findings:string[], spendSteps:number}}
 */
export function judgeJob(job, jobName) {
  const findings = [];
  const steps = Array.isArray(job && job.steps) ? job.steps : [];
  let spendSteps = 0;
  steps.forEach((step, i) => {
    if (!spends(step, job)) return;
    spendSteps++;
    const before = steps.slice(0, i).filter(isGate);
    if (!before.length) return;
    if (BYPASS.test(String(step.if ?? ''))) {
      findings.push(`${jobName}: step ${names(step, i)} spends credits and its condition (${String(step.if).trim()}) lets it run after a failure; `
        + `steps before it that can fail: ${before.map((s) => names(s, steps.indexOf(s))).join(', ')}`);
    }
    const open = before.filter((s) => truthy(s['continue-on-error']));
    if (open.length) {
      findings.push(`${jobName}: step ${names(step, i)} spends credits after ${open.map((s) => names(s, steps.indexOf(s))).join(', ')}, which has continue-on-error: a failure there does not stop the spend`);
    }
  });
  const needs = job && job.needs;
  if (mentions(job) && needs && (Array.isArray(needs) ? needs.length : 1) && BYPASS.test(String(job.if ?? ''))) {
    findings.push(`${jobName}: the job spends credits and its condition (${String(job.if).trim()}) lets it run after a job it needs has failed`);
  }
  return { findings, spendSteps };
}

/** @returns {{findings:string[], jobs:number, spendSteps:number}} */
export function judgeWorkflow(doc) {
  const out = { findings: [], jobs: 0, spendSteps: 0 };
  for (const [name, job] of Object.entries((doc && doc.jobs) || {})) {
    const r = judgeJob(job, name);
    out.jobs++; out.spendSteps += r.spendSteps; out.findings.push(...r.findings);
  }
  return out;
}

export const coverageLine = ({ files, jobs, spendSteps }) =>
  `COVERAGE: ${files} workflow file(s), ${jobs} job(s), ${spendSteps} step(s) that name ${SPEND_SECRETS.join('/')}. A spend step is judged against the steps BEFORE it in its own job; `
  + 'it does not follow a secret through a script it calls, or through a reusable workflow.';
