"""박보장기 숏폼 · OBS의 정지 문제 화면과 원본 오디오로 9:16 MP4 제작."""
import argparse
from functools import lru_cache
from pathlib import Path
import io
import json
import math
import os
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parent
GOLD, TEXT, PINE = '#ffe58e', '#fffdf2', '#1f4037'
SIDES = {'한': 'han', '초': 'cho'}
PIECES = dict(zip('병졸차포마상사궁', ('soldier','soldier','rook','cannon','horse','elephant','guard','king')))
FPS = 30


@lru_cache(None)
def font(size):
    for path, index in [(ROOT / 'NotoSansCJK-Bold.ttc', 1),
                        (Path(os.getenv('WINDIR', 'C:/Windows')) / 'Fonts/malgunbd.ttf', 0),
                        (Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'), 1),
                        (Path('/System/Library/Fonts/AppleSDGothicNeo.ttc'), 2)]:
        if path.exists():
            return ImageFont.truetype(str(path), size, index=index)
    raise ValueError('NotoSansCJK-Bold.ttc를 render.py 옆에 넣어 주세요.')


def text(draw, x, y, s, size, color=TEXT):
    draw.text((x, y), s, font=font(size), fill=color, anchor='mm')


def polygon(x, y, r, n):
    start = math.pi / 8 if n == 8 else -math.pi / 2
    for i in range(n):
        a = start + 2 * math.pi * i / n
        d = r * .48 if n == 10 and i % 2 else r
        yield x + d * math.cos(a), y + d * math.sin(a)


@lru_cache(None)
def piece_image(name, size):
    with Image.open(ROOT / 'pieces' / (name + '.png')) as src:
        return src.convert('RGBA').resize((size, size), Image.Resampling.LANCZOS)


def stamp(layer, name, x, y, size):
    layer.alpha_composite(piece_image(name, size), (round(x-size/2), round(y-size/2)))


def line(layer, y, size, parts):
    draw = ImageDraw.Draw(layer)
    widths = [104 if color.startswith('@') else font(size).getlength(s) for s, color in parts]
    x = (1080 - sum(widths))/2
    for (s, color), width in zip(parts, widths):
        if color.startswith('@'):
            stamp(layer, s, x+width/2, y, 94)
        else:
            text(draw, x+width/2, y, s, size, color)
        x += width


def render(board, cfg, stage):
    im = Image.new('RGB', (1080, 1920), '#829e96')
    layer = Image.new('RGBA', im.size)
    layer.paste(board, (16, 309))
    d = ImageDraw.Draw(layer)
    num = str(int(cfg['num'])).zfill(3)
    offset = (len(num)-3)*13
    stamp(layer, 'title-piece', 331-offset, 130, 92)
    text(d, 496-offset, 130, '박보장기', 57)
    text(d, 711+offset, 131, '제'+num+'문', 46, GOLD)
    for i in range(5):
        lit = i < cfg['rating']
        d.polygon(list(polygon(121+67*i, 236, 30, 10)), '#ffda62' if lit else '#526f67',
                  outline='#ffda62' if lit else '#f3f6ed', width=4)
    first, winner = cfg['first'], cfg['winner']
    text(d, 690, 236, '선수', 48)
    text(d, 765, 236, '/', 47)
    text(d, 933, 236, '승리', 48)
    if stage < 3:
        d.rounded_rectangle((423, 1511, 657, 1597), 33, fill=PINE, outline='#decf96', width=2)
        text(d, 540, 1550, ('도전', '힌트 1', '힌트 2')[stage], 48, GOLD)
    if stage == 0:
        line(layer, 1652, 58, [('어떤 수로 ', TEXT), ('외통', GOLD), ('을 낼까요?', TEXT)])
    elif stage == 1:
        line(layer, 1656, 62, [(winner+'의 ', TEXT), (str(cfg['moves'])+'번째 수', GOLD), ('에 외통', TEXT)])
    elif stage == 2:
        name = cfg['piece']
        mark = SIDES[first]+'-'+PIECES[name]
        line(layer, 1656, 62, [('첫 기물은 ', TEXT), (mark, '@'+first), (name, GOLD), ('입니다', TEXT)])
    elif stage == 3:
        text(d, 540, 1548, '정답과 해설은 본편에서', 54)
        text(d, 540, 1640, '박보장기 놀이터', 68, GOLD)
    shadow = layer.getchannel('A').filter(ImageFilter.GaussianBlur(4)).point(lambda x: x*.48)
    im.paste('#132e28', (0, 5, 1080, 1925), shadow)
    # Keep the header pieces out of the text shadow.
    stamp(layer, SIDES[first]+'-king', 590, 236, 80)
    stamp(layer, SIDES[winner]+'-king', 833, 236, 80)
    im.paste(layer, mask=layer.getchannel('A'))
    return im


def validate(c):
    if not 1 <= int(c['num']) <= 999999999 or type(c.get('rating')) is not int or c['rating'] not in range(1, 6):
        raise ValueError('문제 번호 또는 난이도 오류')
    if c['first'] not in SIDES or c['winner'] not in SIDES:
        raise ValueError('선수와 승리는 한 또는 초로 지정하세요.')
    if c['piece'] not in PIECES or (c['first'], c['piece']) in [('한','졸'), ('초','병')]:
        raise ValueError('첫 기물을 확인하세요.')
    if type(c['moves']) is not int or not 1 <= c['moves'] <= 999:
        raise ValueError('승리하는 쪽의 착수 횟수를 확인하세요.')
    times = [0] + [c[k] for k in ('hint1','hint2','ending','duration')]
    if not all(type(t) is int for t in times) or not all(a < b for a,b in zip(times,times[1:])):
        raise ValueError('힌트 1, 힌트 2, 마무리, 길이를 초 단위 정수로 순서대로 입력하세요.')
    return times


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('source', type=Path)
    p.add_argument('settings', type=Path)
    p.add_argument('output', type=Path)
    args = p.parse_args()
    if args.output.exists() or args.output.suffix.lower() != '.mp4':
        raise ValueError('기존 파일과 겹치지 않는 .mp4 이름을 지정하세요.')
    c = json.loads(args.settings.read_text(encoding='utf-8-sig'))
    times = validate(c)
    ff = ['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-n']
    raw = subprocess.check_output(ff+['-ss',str(c['board_frame']),'-i',str(args.source.resolve()),
                                      '-frames:v','1','-f','image2pipe','-vcodec','png','-'])
    if not raw:
        raise ValueError('장기판을 가져올 시점을 확인하세요.')
    image = Image.open(io.BytesIO(raw)).convert('RGB')
    x,y,w,h = c['board_crop']
    if min(x,y)<0 or min(w,h)<=0 or x+w>image.width or y+h>image.height or abs((w/h)/(1274/1409)-1)>.02:
        raise ValueError('board_crop에 원본 장기판의 왼쪽, 위, 너비, 높이를 입력하세요.')
    board = image.crop((x,y,x+w,y+h)).resize((1048,1159), Image.Resampling.LANCZOS)
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        frames = []
        for stage, (a,b) in enumerate(zip(times, times[1:])):
            render(board,c,stage).save(folder/f'{stage}.png')
            frames.append(f'file {stage}.png\nduration {b-a}\n')
        (folder/'frames.txt').write_text(''.join(frames)+'file 3.png\n', encoding='ascii')
        subprocess.run(ff+['-f','concat','-i',str(folder/'frames.txt'),'-i',str(args.source.resolve()),
            '-map','0:v:0','-map','1:a:0?','-af','apad','-t',str(times[-1]),
            '-vf','fps=30,scale=out_color_matrix=bt709,format=yuv420p','-c:v','libx264',
            '-preset','veryfast','-crf','14','-colorspace','bt709','-color_primaries','bt709',
            '-color_trc','bt709','-c:a','aac','-b:a','192k','-movflags','+faststart',
            str(args.output.resolve())], check=True)
    print('완료', args.output)


if __name__ == '__main__':
    main()
