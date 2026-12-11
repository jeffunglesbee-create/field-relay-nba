#!/usr/bin/env python3
"""A document check must not blind the gates around it.

guards.yml is one job of about eighty steps, and a step that fails stops every later step that does not carry
`if: always()`. On 2026-12-11 `every anchored citation still resolves` went red at 00:46Z (a CC-CMD paragraph added two
bare citations) and for the next 20 hours 47 later steps did not run on main. Two of them were red as well (a push-retry
loop whose landing check the checker would not read, and a staged claim with no verifier), and the daily read saw three red
steps where there were five. The principle was already written beside the CC-CMD status step ("a document check must not
blind the gates around it"), and the three document checks written after it carry `always()`; the three written before it
did not. This holds the line: every step of guards.yml that runs one of the document checks below carries `always()`.

WHAT IT DOES NOT SAY. A red CODE or WORKFLOW check still stops the steps after it (the push-retry check, for one). That is a
separate decision and is not made here. The list below is the six scripts whose subject is a document: a citation in a CC-CMD,
a staged claim in a CC-CMD, a claim in HANDOFF.md, a status line, a close-out, the age of HANDOFF.md.

Usage: python3 scripts/check-doc-checks-always-run.py [--file PATH] | --self-test
Rule 90: the self-test deletes `if: always()` from each document-check step of the REAL file, in memory, one at a time, and the
check must name that step; a list that matched nothing would pass forever, so the real file must run all six."""
import re
import sys

import yaml

WORKFLOW = '.github/workflows/guards.yml'
DOC_CHECKS = ['check-doc-citations', 'staged-verifier-check', 'check-handoff-claims', 'cc-cmd-status-check',
              'check-closeout-session-doc', 'check-handoff-current']


def judge(doc):
    """(the names of the steps that run a document check, the names among them that lack always())"""
    checked, bad = [], []
    for s in doc['jobs']['guards']['steps']:
        run = s.get('run') or ''
        if any(re.search(r'\bscripts/' + d + r'\.mjs\b', run) for d in DOC_CHECKS):
            name = s.get('name', '(unnamed)')
            checked.append(name)
            if 'always()' not in str(s.get('if', '')):
                bad.append(name)
    return checked, bad


def self_test():
    ok = fail = 0

    def t(name, cond):
        nonlocal ok, fail
        print(('PASS  ' if cond else 'FAIL  ') + name)
        ok, fail = ok + bool(cond), fail + (not cond)

    def wf(*steps):
        return {'jobs': {'guards': {'steps': list(steps)}}}

    doc_step = lambda **kw: {'name': 'cit', 'run': 'node scripts/check-doc-citations.mjs --self-test && node scripts/check-doc-citations.mjs', **kw}
    t('a document check with no `if` is named', judge(wf(doc_step()))[1] == ['cit'])
    t('a document check with `if: always()` is clean', judge(wf(doc_step(**{'if': 'always()'})))[1] == [])
    t('a document check with `if: success()` is named', judge(wf(doc_step(**{'if': 'success()'})))[1] == ['cit'])
    t('`always() && something` counts as always()', judge(wf(doc_step(**{'if': "always() && github.event_name == 'push'"})))[1] == [])
    t('a step that runs another script is not judged', judge(wf({'name': 'x', 'run': 'node scripts/check-no-bdl.mjs'})) == ([], []))
    t('a script only named in a comment line of a run block is still judged only by its command',
      judge(wf({'name': 'x', 'run': 'echo done # scripts/check-doc-citations.mjs'}))[0] == ['x'])
    t('every one of the six scripts is recognised', all(judge(wf({'name': d, 'run': f'node scripts/{d}.mjs'}))[1] == [d] for d in DOC_CHECKS))
    t('a name that only contains a script name is not that script (cc-cmd-status-check-extra)', judge(wf({'name': 'y', 'run': 'node scripts/cc-cmd-status-check-extra.mjs'}))[0] == [])
    real = yaml.safe_load(open(WORKFLOW))
    checked, bad = judge(real)
    t('the real guards.yml runs all six document checks (a list that matched nothing would pass forever)',
      all(any(re.search(r'\bscripts/' + d + r'\.mjs\b', s.get('run') or '') for s in real['jobs']['guards']['steps']) for d in DOC_CHECKS) and len(checked) >= 6)
    t('the real guards.yml: every document-check step carries always()', bad == [])
    steps = real['jobs']['guards']['steps']
    for i, s in enumerate(steps):
        if s.get('name') in checked and 'always()' in str(s.get('if', '')):
            kept = s['if']
            del s['if']
            t(f'mutation: without `if: always()` the step "{s["name"][:60]}" is named', s['name'] in judge(real)[1])
            s['if'] = kept
    t('the real file is clean again after the mutations (they were in memory and restored)', judge(real)[1] == [])
    print(f'\n{ok}/{ok + fail} checks passed')
    return fail == 0


if '--self-test' in sys.argv:
    sys.exit(0 if self_test() else 1)
path = sys.argv[sys.argv.index('--file') + 1] if '--file' in sys.argv else WORKFLOW
checked, bad = judge(yaml.safe_load(open(path)))
print(f'COVERAGE: {len(checked)} step(s) of {path} run a document check ({", ".join(DOC_CHECKS)}).')
if bad:
    print(f'\nFAIL: {len(bad)} document-check step(s) without `if: always()`:')
    for b in bad:
        print(f'      {b}')
    print('\nA step that fails stops every later step that lacks always(). A red document check must not hide the gates\n'
          'behind it: add `if: always()` to the step (see scripts/check-doc-checks-always-run.py for why).')
    sys.exit(1)
print(f'\nOK: all {len(checked)} document-check step(s) carry always().')
