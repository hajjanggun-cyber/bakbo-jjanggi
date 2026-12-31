"""Conservative checks for screen-only changes. Run from the repository root."""
import argparse
import os
import subprocess
from pathlib import Path

# Only isolated stylesheets qualify. Changes to shared styles or scripts run all suites.
STYLES = {
    'public/scanner.css': 'scanner',
    'public/viewer.css': 'viewer',
    'public/studio.css': 'editor',
    'public/thumbnail.css': 'editor',
    'public/media.css': 'editor',
}
TESTS = {
    'scanner': ['scanner', 'scanner-book', 'scanner-learning', 'production-updates'],
    'viewer': ['play', 'runtime', 'production-updates'],
    'editor': ['media', 'thumbnail', 'hints', 'production-updates', 'zip-folder', 'shortform-a', 'storage'],
}


def classify(paths):
    screens = set()
    for path in paths:
        if path in ('README.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md') or (
                path.startswith('docs/') and path.endswith('.md')):
            continue
        if path not in STYLES:
            return 'full'
        screens.add(STYLES[path])
    if not paths or len(screens) > 1:
        return 'full'
    return next(iter(screens), 'docs')


def git(*args):
    return subprocess.check_output(['git', *args], stderr=subprocess.DEVNULL).decode('utf8')


def scope(base=None, ci=False):
    try:
        if ci:
            # Use the first parent of the PR merge or single push. A shallow,
            # missing, new-branch or multi-commit base must never hide changes.
            if not base or git('rev-parse', 'HEAD^1').strip() != base:
                return 'full'
            paths = git('diff', '--no-renames', '--name-only', '-z', base, 'HEAD', '--')
        else:
            paths = git('diff', '--no-renames', '--name-only', '-z', 'HEAD', '--')
            paths += git('ls-files', '-z', '--others', '--exclude-standard')
        return classify([p for p in paths.split('\0') if p])
    except (OSError, subprocess.CalledProcessError, UnicodeError):
        return 'full'


def task_for(mode, suite):
    if mode == 'docs':
        return 'docs' if suite == 'core' else 'skip'
    if suite == 'browser':
        return {'viewer': 'viewer', 'scanner': 'skip', 'editor': 'editor'}.get(mode, suite)
    if suite == 'visual' and mode in ('viewer', 'scanner'):
        return 'screens'
    return suite


def run_local(mode):
    print('검사 범위:', mode, flush=True)
    if mode == 'full':
        return subprocess.call(['sh', 'tests/harness.sh', 'core'])
    if subprocess.call(['git', 'diff', '--check', 'HEAD', '--']):
        return 1
    if mode == 'docs':
        return 0
    files = [f'tests/regression/{name}.test.mjs' for name in TESTS[mode]]
    return subprocess.call(['node', '--test', '--test-reporter=dot', *files])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['ci', 'plan', 'local'])
    action = parser.parse_args().action
    if action == 'ci':
        mode = scope(os.getenv('BASE_SHA'), ci=True)
        suite = os.environ['SUITE']
        task = task_for(mode, suite)
        print(f'{suite} · {mode} → {task}')
        with Path(os.environ['GITHUB_OUTPUT']).open('a') as output:
            print('scope='+mode, file=output)
            print('task='+task, file=output)
        with Path(os.environ['GITHUB_STEP_SUMMARY']).open('a') as summary:
            print(f'### {suite} · {mode} → {task}', file=summary)
    elif action == 'plan':
        print(scope())
    else:
        raise SystemExit(run_local(scope()))
