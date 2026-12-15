#!/usr/bin/env python3
"""Every step of guards.yml runs whatever fails above it, and so does every gate of deploy.yml; the deploy step does not.

guards.yml is one job of about eighty steps, and a step that fails stops every later step that does not carry
`if: always()`. On 2026-12-11 `every anchored citation still resolves` went red at 00:46Z (a CC-CMD paragraph added two
bare citations) and for the next 20 hours 47 later steps did not run on main. Two of them were red as well (a push-retry
loop whose landing check the checker would not read, and a staged claim with no verifier), and the daily read saw three red
steps where there were five.

THE FIRST ORDER (2026-12-11, "Yes"): the six DOCUMENT checks below carry `always()`. THE SECOND (2026-12-15, "Yes, widen
always() to the other 49 steps"; the count that day was 51 of 83 run steps, because the file had grown since it was counted):
EVERY run step of guards.yml carries it, so that one red step cannot hide another. This script holds both lines:

  1. every step that runs one of the six document-check scripts carries always() (kept from 2026-12-11 and reported on its
     own line, so that a later exemption of one step cannot quietly exempt a document check);
  2. every `run` step carries always(), except a step named in EXEMPT with its reason (empty today).

"Carries always()" means the step's `if` is `always()` or `always() && <condition>`, with or without a `${{ }}` wrapper. The
form is held to one shape so the check can be read: `success()`, `failure()`, `cancelled()` and `<condition> || always()` do
not count.

THE THIRD ORDER (2026-12-15, the owner's "yes" to Task 1 of docs/CC-CMD-2026-12-15-deploy-gates-report-all-reds.md): deploy.yml.
Its `deploy` job was 157 gate steps when this was written and is 158 since the /v2/gio copy of 2026-12-15 (the count is read from the
file, never from this sentence), then `wrangler deploy` (the one step with id wrangler_deploy), then 34 steps that follow it.
A red gate skipped every gate below it: runs 49363633826 and 49397023734 (2026-12-14, read from the Actions API on 2026-12-15)
both stopped at job step 58 with 136 of 196 steps skipped, after 30 minutes, and running all 157 gates by hand on 2026-12-15
found further red ones behind it (the CC-CMD lists them). So:

  D1. every `run` step BEFORE the deploy step carries always(), so that one red gate cannot hide another;
  D2. the deploy step and every step after it cannot run once an earlier step has failed: no `if`, or `success()` or
      `success() && <condition>`. `always()`, `failure()`, `!cancelled()` and `success() || ...` would let a failed gate ship.

D2 is the half that matters for safety: always() on the DEPLOY step would let a failed gate ship, and on a gate it does not. A
step with no `if` has an implicit `success()`, which reads the whole job: once an always() gate has failed, the job has
failed, and the deploy step is skipped. It was read on a runner, not assumed:
.github/workflows/workflow-skip-rule-probe.yml, run 49476867282 on 2026-12-15 (P2 always() failed on
purpose, P3 always() ran after it, P4 and P5 with no `if` were skipped, read from the Actions API). What it costs: a blocked
deploy now runs all 157 gates, 38.2 minutes in run 49453016399, where the two blocked runs above took 30 minutes.

A MANUAL CANCEL, read on a runner on 2026-12-15 (.github/workflows/workflow-cancel-rule-probe.yml, runs 49478839922 and
49482201219; the step tables are in outbox/workflow-cancel-rule-probe-2026-12-15.json). An always() step in flight when the
request arrives is not interrupted (it ended `success`), the always() steps after it keep running, and GitHub ended the job 301
seconds after the request (seen once), leaving the step in flight `in_progress` and the rest `pending`. A `!cancelled()` step
was skipped, and so was a step with no `if`, the deploy step's shape, with no step before it failed or cancelled. So a cancel
does not stop the gates at once, and it still cannot deploy.

WHAT THIS DOES NOT COVER. A step that needs an earlier step's output: none does today in either file (no pre-deploy step has an
`id`, and none reads `steps.` or GITHUB_ENV), and one that did would belong in EXEMPT or DEPLOY_EXEMPT with that reason.

Usage: python3 scripts/check-doc-checks-always-run.py [--file GUARDS_PATH] [--deploy-file DEPLOY_PATH] | --self-test
Rule 90: the self-test deletes `if` from every run step of the REAL file, in memory, one step at a time, and replaces it with
`success()` in a second pass; the check must name that step each time, and GitHub's skip rule (a failure skips each later step
that lacks always()) must then hide it. A list that matched nothing would pass forever, so the real file must run all six
document checks and at least MIN_RUN_STEPS run steps. For deploy.yml the self-test builds a FIXED in-memory copy (always() on every
gate), so that its mutations work before and after the file is edited; it then breaks that copy one gate at a time, puts always() on
the deploy step and on each step after it, and requires D1 or D2 to name each break and the skip model to show it."""
import copy
import re
import sys

import yaml

WORKFLOW = '.github/workflows/guards.yml'
DOC_CHECKS = ['check-doc-citations', 'staged-verifier-check', 'check-handoff-claims', 'cc-cmd-status-check',
              'check-closeout-session-doc', 'check-handoff-current']
# step name -> why it must NOT run after a step above it failed. A reviewed edit to this file, like a baseline. Empty today.
EXEMPT = {}
MIN_RUN_STEPS = 80

DEPLOY = '.github/workflows/deploy.yml'
DEPLOY_STEP_ID = 'wrangler_deploy'
DEPLOY_EXEMPT = {}      # the same shape as EXEMPT, for the gate steps of deploy.yml. Empty today.
MIN_DEPLOY_GATES = 150


def steps_of(doc):
    return doc['jobs']['guards']['steps']


def is_run(step):
    return 'run' in step


def name_of(step):
    return step.get('name', '(unnamed)')


def carries_always(step):
    """True when the step runs after an earlier step failed: `if` is always() or `always() && <condition>`."""
    cond = step.get('if')
    if cond is None:
        return False
    c = str(cond).strip()
    m = re.fullmatch(r'\$\{\{(.*)\}\}', c, re.S)
    if m:
        c = m.group(1).strip()
    return c == 'always()' or c.startswith('always() &&')


def judge(doc):
    """Rule 1. (the names of the steps that run a document check, the names among them that lack always())"""
    checked, bad = [], []
    for s in steps_of(doc):
        run = s.get('run') or ''
        if any(re.search(r'\bscripts/' + d + r'\.mjs\b', run) for d in DOC_CHECKS):
            checked.append(name_of(s))
            if not carries_always(s):
                bad.append(name_of(s))
    return checked, bad


def judge_all(doc):
    """Rule 2. (the number of run steps, [(index, name)] of the run steps that lack always() and are not exempt)"""
    n, bad = 0, []
    for i, s in enumerate(steps_of(doc)):
        if not is_run(s):
            continue
        n += 1
        if name_of(s) in EXEMPT:
            continue
        if not carries_always(s):
            bad.append((i, name_of(s)))
    return n, bad


def skipped_after(doc, k):
    """GitHub's rule for one job: once step k fails, each LATER run step whose `if` is not an always() form is skipped.
    The names of those steps (an exempt step is one that is meant to be skipped)."""
    return [name_of(s) for s in steps_of(doc)[k + 1:] if is_run(s) and not carries_always(s) and name_of(s) not in EXEMPT]


def deploy_steps(doc):
    return doc['jobs']['deploy']['steps']


def deploy_index(doc):
    """Index of the wrangler deploy step: the one step with id DEPLOY_STEP_ID. Exactly one, or nothing here can say where the gates end."""
    hits = [i for i, s in enumerate(deploy_steps(doc)) if s.get('id') == DEPLOY_STEP_ID]
    if len(hits) != 1:
        raise SystemExit(f'FAIL: deploy.yml has {len(hits)} step(s) with id {DEPLOY_STEP_ID}; exactly 1 is needed to know where the gates end')
    return hits[0]


def runs_after_failure(step):
    """True when the step can run after an earlier step failed: any `if` that is not `success()` or `success() && <condition>`.
    No `if` is an implicit success(), which is why the deploy step is skipped after a red gate."""
    cond = step.get('if')
    if cond is None:
        return False
    c = str(cond).strip()
    m = re.fullmatch(r'\$\{\{(.*)\}\}', c, re.S)
    if m:
        c = m.group(1).strip()
    return not (c == 'success()' or c.startswith('success() &&'))


def judge_deploy(doc):
    """Rules D1 and D2. (the number of pre-deploy run steps, [(index, name)] of those without always() that are not exempt,
    [(index, name)] of the steps from the deploy step on that can run after an earlier step failed)"""
    steps = deploy_steps(doc)
    di = deploy_index(doc)
    n, bad_gates, bad_tail = 0, [], []
    for i, s in enumerate(steps):
        if i < di:
            if not is_run(s):
                continue
            n += 1
            if name_of(s) not in DEPLOY_EXEMPT and not carries_always(s):
                bad_gates.append((i, name_of(s)))
        elif runs_after_failure(s):
            bad_tail.append((i, name_of(s)))
    return n, bad_gates, bad_tail


def deploy_gates_skipped_after(doc, k):
    """GitHub's rule for the gates: once step k fails, each LATER pre-deploy run step that lacks always() is skipped. Their indexes."""
    di = deploy_index(doc)
    steps = deploy_steps(doc)
    return [i for i in range(k + 1, di) if is_run(steps[i]) and not carries_always(steps[i]) and name_of(steps[i]) not in DEPLOY_EXEMPT]


def deploy_runs_after_a_failed_gate(doc):
    """... and for the deploy: the indexes of the steps from the deploy step on that STILL RUN after any one pre-deploy step failed.
    Must be none."""
    di = deploy_index(doc)
    return [i for i, s in enumerate(deploy_steps(doc)) if i >= di and runs_after_failure(s)]


def self_test():
    ok = fail = 0

    def t(name, cond):
        nonlocal ok, fail
        print(('PASS  ' if cond else 'FAIL  ') + name)
        ok, fail = ok + bool(cond), fail + (not cond)

    def wf(*steps):
        return {'jobs': {'guards': {'steps': list(steps)}}}

    doc_step = lambda **kw: {'name': 'cit', 'run': 'node scripts/check-doc-citations.mjs --self-test && node scripts/check-doc-citations.mjs', **kw}
    plain = lambda name='p', **kw: {'name': name, 'run': 'echo x', **kw}
    # rule 1, as written on 2026-12-11
    t('a document check with no `if` is named', judge(wf(doc_step()))[1] == ['cit'])
    t('a document check with `if: always()` is clean', judge(wf(doc_step(**{'if': 'always()'})))[1] == [])
    t('a document check with `if: success()` is named', judge(wf(doc_step(**{'if': 'success()'})))[1] == ['cit'])
    t('`always() && something` counts as always()', judge(wf(doc_step(**{'if': "always() && github.event_name == 'push'"})))[1] == [])
    t('a step that runs another script is not judged by rule 1', judge(wf({'name': 'x', 'run': 'node scripts/check-no-bdl.mjs'})) == ([], []))
    t('a script only named in a comment line of a run block is still judged only by its command',
      judge(wf({'name': 'x', 'run': 'echo done # scripts/check-doc-citations.mjs'}))[0] == ['x'])
    t('every one of the six scripts is recognised', all(judge(wf({'name': d, 'run': f'node scripts/{d}.mjs'}))[1] == [d] for d in DOC_CHECKS))
    t('a name that only contains a script name is not that script (cc-cmd-status-check-extra)', judge(wf({'name': 'y', 'run': 'node scripts/cc-cmd-status-check-extra.mjs'}))[0] == [])
    # rule 2, the shape of `if` that counts
    form = lambda cond: judge_all(wf(plain(**({'if': cond} if cond is not None else {}))))[1]
    t('rule 2: a run step with no `if` is named', len(form(None)) == 1)
    t('rule 2: `always()` is clean', form('always()') == [])
    t('rule 2: `${{ always() }}` is clean', form('${{ always() }}') == [])
    t('rule 2: `always() && (cond)` is clean', form("always() && (github.ref == 'refs/heads/main')") == [])
    t('rule 2: `success()` is named', len(form('success()')) == 1)
    t('rule 2: `failure()` is named (it would not run on a green run)', len(form('failure()')) == 1)
    t('rule 2: `cancelled()` is named', len(form('cancelled()')) == 1)
    t('rule 2: `cond || always()` is named (the one shape that is read)', len(form("github.ref == 'x' || always()")) == 1)
    t('rule 2: a non-run step is not judged', judge_all(wf({'uses': 'actions/checkout@v4'})) == (0, []))
    t('rule 2: an unnamed run step is reported as (unnamed)', judge_all(wf({'run': 'echo x'}))[1] == [(0, '(unnamed)')])
    saved = dict(EXEMPT)
    EXEMPT['p'] = 'test only'
    t('rule 2: a step named in EXEMPT is not named', judge_all(wf(plain('p')))[1] == [] and skipped_after(wf(plain('a'), plain('p')), 0) == [])
    EXEMPT.clear()
    EXEMPT.update(saved)
    t('skipped_after: a failure at step 0 skips the later plain step and not the always() one',
      skipped_after(wf(plain('a'), plain('b'), plain('c', **{'if': 'always()'})), 0) == ['b'])
    t('skipped_after: a failure at the last step skips nothing', skipped_after(wf(plain('a'), plain('b')), 1) == [])
    # the real file
    real = yaml.safe_load(open(WORKFLOW))
    steps = steps_of(real)
    checked, bad_doc = judge(real)
    n, bad = judge_all(real)
    t('the real guards.yml runs all six document checks (a list that matched nothing would pass forever)',
      all(any(re.search(r'\bscripts/' + d + r'\.mjs\b', s.get('run') or '') for s in steps) for d in DOC_CHECKS) and len(checked) >= 6)
    t(f'the real guards.yml has at least {MIN_RUN_STEPS} run steps (found {n})', n >= MIN_RUN_STEPS)
    t('every EXEMPT entry names a step that exists', all(any(name_of(s) == e for s in steps) for e in EXEMPT))
    t('the real guards.yml: every document-check step carries always()', bad_doc == [])
    t(f'the real guards.yml: every run step carries always() ({n - len(bad)} of {n}, {len(EXEMPT)} exempt)', bad == [])
    t(f'the real guards.yml: a failure at any one of its {len(steps)} steps skips nothing after it',
      all(skipped_after(real, k) == [] for k in range(len(steps))))
    # Rule 90: break each run step of the REAL file in memory and require the check to name it, and GitHub's rule to hide it
    run_idx = [i for i, s in enumerate(steps) if is_run(s)]
    for label, apply in (('`if` deleted', lambda s: s.pop('if', None)), ('`if` replaced by success()', lambda s: s.__setitem__('if', 'success()'))):
        named = hidden = 0
        missed = []
        for i in run_idx:
            if name_of(steps[i]) in EXEMPT:
                named += 1
                hidden += 1
                continue
            m = copy.deepcopy(real)
            apply(steps_of(m)[i])
            if any(j == i for j, _ in judge_all(m)[1]):
                named += 1
            else:
                missed.append(name_of(steps[i]))
            # a step with no earlier step to fail cannot be hidden; every run step of the real file has one (the checkout)
            if i == 0 or name_of(steps[i]) in skipped_after(m, 0):
                hidden += 1
        t(f'mutation, {label}, one run step at a time: {named} of {len(run_idx)} named by rule 2 and {hidden} of {len(run_idx)} hidden by the skip rule',
          named == len(run_idx) and hidden == len(run_idx))
        for mm in missed:
            print(f'      not named: {mm}')
    for i, s in enumerate(steps):
        if name_of(s) in checked and carries_always(s):
            m = copy.deepcopy(real)
            del steps_of(m)[i]['if']
            t(f'mutation: without `if: always()` the document-check step "{name_of(s)[:60]}" is named by rule 1', name_of(s) in judge(m)[1])
    t('the real file is unchanged by the mutations (they were made on copies)', judge_all(yaml.safe_load(open(WORKFLOW)))[1] == bad)
    # ---- deploy.yml: rules D1 and D2 ----------------------------------------------------------------------------------
    def dwf(*steps):
        return {'jobs': {'deploy': {'steps': list(steps)}}}

    gate = lambda name='g', **kw: {'name': name, 'run': 'echo x', **kw}
    always_gate = lambda name='g': gate(name, **{'if': 'always()'})
    ship = lambda **kw: {'name': 'ship', 'id': DEPLOY_STEP_ID, 'uses': 'x/y@v1', **kw}
    after = lambda name='after', **kw: {'name': name, 'run': 'echo y', **kw}
    t('D1: a gate with no `if` is named', judge_deploy(dwf(gate(), ship()))[1] == [(0, 'g')])
    t('D1: a gate with `if: always()` is clean', judge_deploy(dwf(always_gate(), ship()))[1] == [])
    t('D1: `success()` on a gate is named', len(judge_deploy(dwf(gate(**{'if': 'success()'}), ship()))[1]) == 1)
    t('D1: a non-run step before the deploy step is not judged', judge_deploy(dwf({'uses': 'actions/checkout@v4'}, ship()))[:2] == (0, []))
    t('D2: a deploy step and a step after it with no `if` are clean', judge_deploy(dwf(always_gate(), ship(), after()))[2] == [])
    t('D2: `success()` and `success() && cond` are clean',
      judge_deploy(dwf(always_gate(), ship(**{'if': 'success()'}), after(**{'if': "success() && github.ref == 'x'"})))[2] == [])
    for cond in ('always()', '${{ always() }}', 'failure()', 'cancelled()', '!cancelled()', '${{ !cancelled() }}', 'success() || always()', "github.ref == 'x'"):
        t(f'D2: `{cond}` on the deploy step is named', judge_deploy(dwf(always_gate(), ship(**{'if': cond})))[2] == [(1, 'ship')])
    t('D2: always() on a step AFTER the deploy step is named',
      judge_deploy(dwf(always_gate(), ship(), after('a1'), after('a2', **{'if': 'always()'})))[2] == [(3, 'a2')])
    for label, broken in (('no deploy step', dwf(always_gate())), ('two deploy steps', dwf(always_gate(), ship(), ship()))):
        try:
            deploy_index(broken)
            stopped = False
        except SystemExit:
            stopped = True
        t(f'a file with {label} stops the check', stopped)
    t('model: a failure at the first step skips a later plain gate and not an always() one',
      deploy_gates_skipped_after(dwf(always_gate('a'), gate('b'), always_gate('c'), ship()), 0) == [1])
    t('model: with always() on every gate nothing is skipped and the deploy step does not run after a failed gate',
      deploy_gates_skipped_after(dwf(always_gate('a'), always_gate('b'), ship(), after()), 0) == []
      and deploy_runs_after_a_failed_gate(dwf(always_gate('a'), ship(), after())) == [])
    t('model: with always() on the deploy step it WOULD run after a failed gate',
      deploy_runs_after_a_failed_gate(dwf(always_gate('a'), ship(**{'if': 'always()'}))) == [1])
    # the real deploy.yml
    dreal = yaml.safe_load(open(DEPLOY))
    di = deploy_index(dreal)
    dsteps = deploy_steps(dreal)
    n_after = len(dsteps) - di - 1
    dn, dbad, dtail = judge_deploy(dreal)
    t(f'the real deploy.yml has at least {MIN_DEPLOY_GATES} pre-deploy run steps (found {dn})', dn >= MIN_DEPLOY_GATES)
    t('every DEPLOY_EXEMPT entry names a step that exists', all(any(name_of(s) == e for s in dsteps[:di]) for e in DEPLOY_EXEMPT))
    t(f'the real deploy.yml: the deploy step and the {n_after} after it cannot run after a failed gate', dtail == [])
    t(f'the real deploy.yml: every pre-deploy run step carries always() ({dn - len(dbad)} of {dn}, {len(DEPLOY_EXEMPT)} exempt)', dbad == [])
    # A FIXED copy, so that the mutations below work before the file is edited as well as after
    fixed = copy.deepcopy(dreal)
    for s in deploy_steps(fixed)[:di]:
        if is_run(s) and name_of(s) not in DEPLOY_EXEMPT:
            s['if'] = 'always()'
    fn, fbad, ftail = judge_deploy(fixed)
    t('the fixed copy of deploy.yml is clean under D1 and D2', fbad == [] and ftail == [] and fn == dn)
    t(f'the fixed copy: a failure at any one of its {di} pre-deploy steps skips no later gate',
      all(deploy_gates_skipped_after(fixed, k) == [] for k in range(di)))
    t(f'the fixed copy: the deploy step and the {n_after} after it do not run after a failed gate', deploy_runs_after_a_failed_gate(fixed) == [])
    gate_idx = [i for i, s in enumerate(dsteps[:di]) if is_run(s) and name_of(s) not in DEPLOY_EXEMPT]
    for label, apply in (('`if` deleted', lambda s: s.pop('if', None)), ('`if` replaced by success()', lambda s: s.__setitem__('if', 'success()'))):
        named = hidden = 0
        for i in gate_idx:
            m = copy.deepcopy(fixed)
            apply(deploy_steps(m)[i])
            if any(j == i for j, _ in judge_deploy(m)[1]):
                named += 1
            # step 0 is the checkout: a failure there is the earliest failure any gate can be hidden by
            if i in deploy_gates_skipped_after(m, 0):
                hidden += 1
        t(f'deploy mutation, {label}, one gate at a time: {named} of {len(gate_idx)} named by D1 and {hidden} of {len(gate_idx)} hidden by the skip rule',
          named == len(gate_idx) and hidden == len(gate_idx))
    for label, cond in (('always()', 'always()'), ('failure()', 'failure()'), ('!cancelled()', '${{ !cancelled() }}'), ('success() || always()', 'success() || always()')):
        m = copy.deepcopy(fixed)
        deploy_steps(m)[di]['if'] = cond
        t(f'deploy mutation: `if: {label}` on the deploy step is named by D2 and shown shipping after a failed gate',
          judge_deploy(m)[2] == [(di, name_of(dsteps[di]))] and deploy_runs_after_a_failed_gate(m) == [di])
    named = 0
    for i in range(di + 1, len(dsteps)):
        m = copy.deepcopy(fixed)
        deploy_steps(m)[i]['if'] = 'always()'
        if any(j == i for j, _ in judge_deploy(m)[2]) and i in deploy_runs_after_a_failed_gate(m):
            named += 1
    t(f'deploy mutation: `if: always()` on any one of the {n_after} steps after the deploy step: {named} named by D2 and shown running after a failed gate',
      named == n_after)
    t('the real deploy.yml is unchanged by the mutations (they were made on copies)', judge_deploy(yaml.safe_load(open(DEPLOY)))[1] == dbad)
    print(f'\n{ok}/{ok + fail} checks passed')
    return fail == 0


if '--self-test' in sys.argv:
    sys.exit(0 if self_test() else 1)
path = sys.argv[sys.argv.index('--file') + 1] if '--file' in sys.argv else WORKFLOW
dpath = sys.argv[sys.argv.index('--deploy-file') + 1] if '--deploy-file' in sys.argv else DEPLOY
doc = yaml.safe_load(open(path))
checked, bad_doc = judge(doc)
n, bad = judge_all(doc)
print(f'COVERAGE: {n - len(bad)} of {n} run step(s) of {path} carry always() ({len(EXEMPT)} exempt); '
      f'{len(checked) - len(bad_doc)} of {len(checked)} document-check step(s) among them do ({", ".join(DOC_CHECKS)}).')
for name, why in EXEMPT.items():
    print(f'      exempt: {name} -- {why}')
ddoc = yaml.safe_load(open(dpath))
dn, dbad, dtail = judge_deploy(ddoc)
di = deploy_index(ddoc)
n_after = len(deploy_steps(ddoc)) - di - 1
print(f'COVERAGE: {dn - len(dbad)} of {dn} pre-deploy run step(s) of {dpath} carry always() ({len(DEPLOY_EXEMPT)} exempt); '
      f'the deploy step (id {DEPLOY_STEP_ID}) and the {n_after} step(s) after it {"cannot" if not dtail else "CAN, in " + str(len(dtail)) + " case(s),"} run after a failure.')
for name, why in DEPLOY_EXEMPT.items():
    print(f'      exempt: {name} -- {why}')
failed = False
if bad or bad_doc:
    failed = True
    print(f'\nFAIL: {path}: {len(bad)} run step(s) without `if: always()`' + (f', {len(bad_doc)} of them document checks:' if bad_doc else ':'))
    for i, name in bad:
        print(f'      step {i + 1}: {name}{"   [document check]" if name in bad_doc else ""}   (skipped when any of the {i} step(s) above it fails)')
    print('\nA step that fails stops every later step that lacks always(). A red step must not hide the gates behind it:\n'
          'add `if: always()` to the step, or `always() && <condition>` if it needs one (see this script for why, and for EXEMPT).')
if dbad:
    failed = True
    print(f'\nFAIL: {dpath}: {len(dbad)} of {dn} pre-deploy run step(s) without `if: always()` (rule D1):')
    for i, name in dbad:
        print(f'      step {i + 1}: {name}   (skipped when any of the {i} step(s) above it fails)')
    print('\nA red gate must not hide the gates behind it, so a blocked deploy reports every red one. Add `if: always()` to each of them;\n'
          'the deploy step and the steps after it keep no `if`, so one red gate still stops the deploy (rule D2, and the docstring above).')
if dtail:
    failed = True
    print(f'\nFAIL: {dpath}: {len(dtail)} step(s) from the deploy step on that can run after a failed gate (rule D2):')
    for i, name in dtail:
        print(f'      step {i + 1}: {name}')
    print('\nThese must have no `if`, or `success()` / `success() && <condition>`: always(), failure() and !cancelled() ship after a red gate.')
if failed:
    sys.exit(1)
print(f'\nOK: all {n} run step(s) of {path} carry always(); all {dn} pre-deploy run step(s) of {dpath} carry always() and nothing from the deploy step on can run after a failure.')
