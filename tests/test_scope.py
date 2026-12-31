import os
from pathlib import Path
import subprocess
import tempfile
import unittest

from scope import classify, scope, task_for, TESTS


class ScopeTests(unittest.TestCase):
    def test_docs(self):
        self.assertEqual(classify(['README.md','docs/screens/shortform.md']), 'docs')
        self.assertEqual(classify(['docs/sample.js']), 'full')

    def test_isolated_styles(self):
        for path, expected in [('viewer', 'viewer'), ('scanner', 'scanner'),
                               ('studio', 'editor'), ('thumbnail', 'editor'), ('media', 'editor')]:
            self.assertEqual(classify(['docs/design.md', f'public/{path}.css']), expected)
            for name in TESTS[expected]:
                self.assertTrue(Path(f'tests/regression/{name}.test.mjs').is_file())

    def test_uncertain_changes(self):
        for other in ['public/style.css','public/scanner.js','public/viewer.css',
                      'tests/harness.sh','public/game.js','public/assets/p.png','worker.mjs']:
            self.assertEqual(classify(['public/scanner.css', other]), 'full')
        self.assertEqual(classify([]), 'full')

    def test_jobs(self):
        for mode, tasks in {
                'full': ('core','browser','visual'), 'docs': ('docs','skip','skip'),
                'viewer': ('core','viewer','screens'), 'editor': ('core','editor','visual'),
                'scanner': ('core','skip','screens')}.items():
            self.assertEqual(tuple(task_for(mode,s) for s in ('core','browser','visual')), tasks)

    def test_git_ranges(self):
        with tempfile.TemporaryDirectory() as tmp:
            start = Path.cwd()
            try:
                os.chdir(tmp)
                def git(*args):
                    return subprocess.check_output(['git','-c','user.name=Test','-c',
                        'user.email=test@example.invalid',*args], text=True).strip()
                git('init','-q')
                Path('public').mkdir()
                Path('public/viewer.css').write_text('a')
                git('add','.')
                git('commit','-qm','first')
                base = git('rev-parse','HEAD')
                Path('public/viewer.css').write_text('b')
                self.assertEqual(scope(), 'viewer')
                git('add','.')
                self.assertEqual(scope(), 'viewer')
                git('commit','-qm','second')
                self.assertEqual(scope(base,True),'viewer')
                self.assertEqual(scope(None,True),'full')
                self.assertEqual(scope('0'*40,True),'full')
                Path('worker.mjs').touch()
                self.assertEqual(scope(),'full')
                git('mv','public/viewer.css','README.md')
                git('commit','-qm','rename')
                self.assertEqual(scope(base,True),'full')
                self.assertEqual(scope(git('rev-parse','HEAD^1'),True),'viewer')
            finally:
                os.chdir(start)


if __name__ == '__main__':
    unittest.main()
