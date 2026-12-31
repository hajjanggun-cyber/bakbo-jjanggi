"""Check the comparator without modifying any captured screen."""
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from visual import compare, digest, needs_replay, validate_reference


class VisualTest(unittest.TestCase):
    def test_only_promote_exact_review_list(self):
        from approve_visual import promote
        from shutil import copyfile
        root = self.base.parent
        old = root/'tests/visual-baselines/abcdef0'
        old.mkdir(parents=True)
        shots = {f'case{i}': self.result['shots']['sample'].copy() for i in range(22)}
        for name in shots:
            for folder in (old, self.out):
                copyfile(self.base/'sample.png',folder/(name+'.png'))
        data = dict(commit='a'*40, profile=self.result['profile'], shots=shots)
        (old/'manifest.json').write_text(json.dumps(data))
        harness = root/'tests/harness.sh'
        previous = '--reference tests/visual-baselines/abcdef0 '+chr(92)+'\n --approved-hash '+digest(old/'manifest.json')
        harness.write_text(previous)
        self.image.putpixel((0,0),(10,20,30))
        changed = self.out/'case2.png'
        self.image.save(changed)
        shots['case2']['sha256'] = digest(changed)
        data['commit'] = 'b'*40
        (self.out/'manifest.json').write_text(json.dumps(data))
        for revision, names in [('a'*40,{'case2'}), ('b'*40,{'case1'}), ('b'*40,{'case2','case3'})]:
            with self.assertRaises(ValueError):
                promote(self.out, revision, names, root)
            self.assertEqual(previous,harness.read_text())
        promote(self.out, data['commit'], {'case2'}, root)
        new = old.parent/'bbbbbbb'
        validate_reference(new,harness.read_text().split()[-1])
        self.assertEqual(digest(new/'case2.png'), digest(changed))
        self.assertNotEqual(digest(old/'case2.png'), digest(changed))
        self.assertEqual(digest(new/'case1.png'), digest(old/'case1.png'))

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name) / 'reference'
        self.out = Path(temp.name) / 'new'
        self.base.mkdir()
        self.out.mkdir()
        self.image = Image.new('RGB', (20, 10), 'white')
        path = self.base / 'sample.png'
        self.image.save(path)
        self.image.save(self.out / path.name)
        self.result = dict(profile={'browser': 'fixture'}, shots={
            'sample': dict(size=[20, 10], viewport={}, sha256=digest(path))})
        (self.base/'manifest.json').write_text(json.dumps(self.result), encoding='utf8')

    def test_identical(self):
        compare(self.base, self.out, self.result)
        self.assertFalse((self.out/'changes.json').exists())

    def test_single_blue_channel_change(self):
        self.image.putpixel((14, 7), (255, 255, 254))
        self.image.save(self.out/'sample.png')
        with self.assertRaises(SystemExit):
            compare(self.base, self.out, self.result)
        changes = json.loads((self.out/'changes.json').read_text(encoding='utf8'))
        self.assertEqual(changes['sample'], dict(box=[14, 7, 15, 8], pixels=1))
        self.assertEqual(digest(self.base/'sample.png'), self.result['shots']['sample']['sha256'])

    def test_missing_case(self):
        self.result['shots'].clear()
        with self.assertRaises(ValueError):
            compare(self.base, self.out, self.result)

    def test_browser_change(self):
        self.result['profile']['browser'] = 'other'
        with self.assertRaises(ValueError):
            compare(self.base, self.out, self.result)

    def test_replay_only_for_browser_or_system_render(self):
        base = json.loads((self.base/'manifest.json').read_text())
        self.result['shots']['sample']['sha256'] = 'different pixels'
        self.assertFalse(needs_replay(base, self.result))
        self.result['profile']['browser'] = 'other'
        self.assertTrue(needs_replay(base, self.result))
        self.result['shots']['sample']['size'] = [21, 10]
        with self.assertRaises(ValueError):
            needs_replay(base, self.result)

    def test_approval_hash_and_assets_checked_before_replay(self):
        shots = {}
        for index in range(22):
            image = self.base/f'{index}.png'
            self.image.save(image)
            shots[str(index)] = {'sha256':digest(image)}
        manifest = self.base/'manifest.json'
        manifest.write_text(json.dumps({'shots':shots}))
        expected = digest(manifest)
        validate_reference(self.base, expected)
        with self.assertRaises(ValueError):
            validate_reference(self.base, 'wrong hash')
        (self.base/'1.png').write_bytes(b'damaged')
        with self.assertRaises(ValueError):
            validate_reference(self.base, expected)

    def test_damaged_reference(self):
        (self.base/'sample.png').write_bytes(b'damaged')
        with self.assertRaises(ValueError):
            compare(self.base, self.out, self.result)


if __name__ == '__main__':
    unittest.main()
