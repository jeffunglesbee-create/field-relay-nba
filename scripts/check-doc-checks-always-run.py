#!/usr/bin/env python3
"""Every step of guards.yml runs whatever fails above it.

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

WHAT THIS DOES NOT COVER. deploy.yml: its gates run before `wrangler deploy` and MUST stop the deploy, so always() there would
let a failed gate deploy; this script never reads deploy.yml. A cancelled run: always() also runs after a manual cancel, for
the grace period GitHub allows (`!cancelled()` would not); the steps that already carried it behaved the same. A step that
needs an earlier step's output: none does today (no step has an `id`, and none reads `steps.` or GITHUB_ENV), and one that did
would belong in EXEMPT with that reason.

Usage: python3 scripts/check-doc-checks-always-run.py [--file PATH] | --self-test
Rule 90: the self-test deletes `if` from every run step of the REAL file, in memory, one step at a time, and replaces it with
`success()` in a second pass; the check must name that step each time, and GitHub's skip rule (a failure skips each later step
that lacks always()) must then hide it. A list that matched nothing would pass forever, so the real file must run all six
document checks and at least MIN_RUN_STEPS run steps."""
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
    print(f'\n{ok}/{ok + fail} checks passed')
    return fail == 0


if '--self-test' in sys.argv:
    sys.exit(0 if self_test() else 1)
path = sys.argv[sys.argv.index('--file') + 1] if '--file' in sys.argv else WORKFLOW
doc = yaml.safe_load(open(path))
checked, bad_doc = judge(doc)
n, bad = judge_all(doc)
print(f'COVERAGE: {n - len(bad)} of {n} run step(s) of {path} carry always() ({len(EXEMPT)} exempt); '
      f'{len(checked) - len(bad_doc)} of {len(checked)} document-check step(s) among them do ({", ".join(DOC_CHECKS)}).')
for name, why in EXEMPT.items():
    print(f'      exempt: {name} -- {why}')
if bad or bad_doc:
    print(f'\nFAIL: {len(bad)} run step(s) without `if: always()`' + (f', {len(bad_doc)} of them document checks:' if bad_doc else ':'))
    for i, name in bad:
        print(f'      step {i + 1}: {name}{"   [document check]" if name in bad_doc else ""}   (skipped when any of the {i} step(s) above it fails)')
    print('\nA step that fails stops every later step that lacks always(). A red step must not hide the gates behind it:\n'
          'add `if: always()` to the step, or `always() && <condition>` if it needs one (see this script for why, and for EXEMPT).')
    sys.exit(1)
print(f'\nOK: all {n} run step(s) carry always().')
