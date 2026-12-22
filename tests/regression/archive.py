"""Read the Windows distribution in memory without running any bundled code."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
import json
import re

root = Path(__file__).resolve().parents[2] / 'templates' / 'longform'
cmd = (root / 'Join.cmd').read_text(encoding='utf-8-sig')
name = re.search(r'set "out=([^"]+)"', cmd, re.I)[1]
parts = sorted(root.glob(name + '.[0-9][0-9][0-9]'))
raw = b''.join(part.read_bytes() for part in parts)
expected = re.search(r"[a-fA-F0-9]{64}", cmd)[0].lower()
different = []
source_title = zip_title = None
with ZipFile(BytesIO(raw)) as z:
    bad = z.testzip()
    prefix, = [p[:-len('render.py')] for p in z.namelist() if p.endswith('render.py')]
    for rel in ['README.txt', 'render.py', '001.json', 'requirements.txt',
                *sorted(p.relative_to(root).as_posix() for p in (root/'pieces').glob('*.png'))]:
        if prefix + rel not in z.namelist():
            different.append(rel + ' missing')
            continue
        src, bundled = (root / rel).read_bytes(), z.read(prefix + rel)
        if rel == 'README.txt':
            source_title = src.decode('utf-8-sig').splitlines()[0]
            zip_title = bundled.decode('utf-8-sig').splitlines()[0]
        if not rel.endswith('.png'):
            src, bundled = (b.replace(b'\r\n', b'\n') for b in (src, bundled))
        if src != bundled:
            different.append(rel)
print(json.dumps(dict(hash_ok=sha256(raw).hexdigest()==expected, bad=bad,
                      source=source_title, archive=zip_title, differences=different)))
