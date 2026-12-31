"""Promote a reviewed set of visual changes without replacing the old baseline."""
import argparse
import json
import re
import shutil
import tempfile
from pathlib import Path

from visual import compare, digest, needs_replay, validate_reference

ROOT = Path(__file__).resolve().parents[2]


def promote(candidate, revision, approved, root=ROOT):
    harness = root / 'tests/harness.sh'
    script = harness.read_text(encoding='utf8')
    old, checksum = re.findall(r'--reference tests/visual-baselines/(\w+)\s+\\\s+--approved-hash ([a-f0-9]{64})', script)[0]
    folder = root / 'tests/visual-baselines'
    reference = folder / old
    base = validate_reference(reference, checksum)
    current = json.loads((candidate / 'manifest.json').read_text(encoding='utf8'))
    if not re.fullmatch('[0-9a-f]{40}', revision) or current['commit'] != revision:
        raise ValueError('검토한 커밋과 촬영 커밋 불일치')
    if not approved or not approved <= base['shots'].keys():
        raise ValueError('승인 화면 이름 확인 필요')
    replay = needs_replay(base, current)
    before = candidate / 'approved-render' if replay else reference
    if replay:
        rendered = json.loads((before/'manifest.json').read_text(encoding='utf8'))
        if rendered['commit'] != base['commit'] or rendered['profile'] != current['profile']:
            raise ValueError('이전 승인본 재현 조건 불일치')
        needs_replay(base, rendered)
    destination = folder / revision[:7]
    if destination.exists():
        raise FileExistsError(destination)
    with tempfile.TemporaryDirectory(dir=folder) as work:
        stage = Path(work)
        for name, shot in current['shots'].items():
            source = candidate / (name+'.png')
            if digest(source) != shot['sha256']:
                raise ValueError('후보 이미지 손상: '+name)
            shutil.copyfile(source, stage/source.name)
        try:
            compare(before, stage, current)
        except SystemExit:
            changes = json.loads((stage/'changes.json').read_text(encoding='utf8'))
        else:
            raise ValueError('변경 화면 없음')
        if set(changes) != approved:
            raise ValueError('승인 목록과 실제 변경 화면 불일치: '+str(sorted(changes)))
        for name in changes:
            for suffix in ('-before.png', '-diff.png'):
                (stage/(name+suffix)).unlink()
        (stage/'changes.json').unlink()
        for name in current['shots'].keys() - approved:
            # Preserve the exact reference bytes in the capture environment.
            path = stage / (name+'.png')
            shutil.copyfile(before/path.name, path)
            current['shots'][name]['sha256'] = digest(path)
        manifest = stage/'manifest.json'
        manifest.write_text(json.dumps(current, indent=2), encoding='utf8')
        new_hash = digest(manifest)
        validate_reference(stage, new_hash)
        stage.rename(destination)
    harness.write_text(script.replace('visual-baselines/'+old, 'visual-baselines/'+destination.name)
                       .replace(checksum, new_hash), encoding='utf8')
    print(destination, new_hash)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('candidate', type=Path)
    parser.add_argument('--commit', required=True)
    parser.add_argument('--approve', nargs='+', required=True)
    args = parser.parse_args()
    promote(args.candidate, args.commit, set(args.approve))
