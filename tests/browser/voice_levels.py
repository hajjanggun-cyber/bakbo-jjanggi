"""Validate the approved voice-only normalization using the stored originals."""
import json
import re
import subprocess
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'public/assets'
BACKUP = ROOT / 'backups/voice-f0eedc2'


def loudness(path):
    result = subprocess.run(
        ['ffmpeg', '-hide_banner', '-i', str(path), '-af',
         'loudnorm=print_format=json', '-f', 'null', '-'],
        capture_output=True, text=True, check=True)
    data = json.loads(re.findall(r'\{\s*"input_i".*?\}', result.stderr, re.S)[-1])
    return float(data['input_i']), float(data['input_tp'])


def shape(path):
    with wave.open(str(path), 'rb') as audio:
        return audio.getnchannels(), audio.getsampwidth(), audio.getframerate(), audio.getnframes()


if __name__ == '__main__':
    from math import log10
    expected = loudness(BACKUP / 'check-male.wav')[0] + 20 * log10(1.15)
    for suffix in ('', '-male'):
        for word in ('check', 'reply', 'mate', 'bikjang', 'pass'):
            name = word + suffix + '.wav'
            old, new = BACKUP / name, ASSETS / name
            assert shape(old) == shape(new), name
            level, peak = loudness(new)
            assert abs(level - expected) <= .25 and peak <= -.6, (name, level, peak)
            print(name, f'{level:.2f} LUFS / {peak:.2f} dBTP')
    print('PASS: voice levels, true peaks and original WAV format/length')
