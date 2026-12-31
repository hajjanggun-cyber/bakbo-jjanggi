"""Capture new candidates or compare against an explicitly selected read-only reference."""
import argparse
import base64
import hashlib
import io
import json
import os
import subprocess
import threading
import tempfile
import zipfile
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

from bakbo_fixture import Handler, ROOT, api, record

FONT = '4609c3356e536fafe38f4add0daeceb3d8595d3057bce13c428c33ddbd43d362'
NOTICE = (1468, 426, 1876, 654)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_movie(tab, preview, out):
    with tab.expect_download(timeout=180000) as download:
        tab.locator('.item').first.locator('button').last.click()
    movie = download.value.path()
    info = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-show_streams', '-of', 'json', movie]))['streams']
    video, = info
    assert (video['width'], video['height'], video['codec_name'], video['nb_frames'],
            video['avg_frame_rate']) == (1920, 1080, 'h264', '300', '30/1'), video
    for index in (0, 150, 299):
        raw = subprocess.check_output([
            'ffmpeg', '-v', 'error', '-i', movie, '-vf', f'select=eq(n\\,{index})',
            '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'])
        crop = Image.open(io.BytesIO(raw)).convert('RGB').crop(NOTICE)
        crop.save(out / f'movie-{index}.png')
        # Lossy H.264: compare each line separately; PNG references stay exact.
        diff = ImageChops.difference(crop, preview.crop(NOTICE))
        for y in (22, 84, 145):
            error = max(ImageStat.Stat(diff.crop((15, y, 393, y+58))).mean)
            assert error < 12, (index, y, error)


def check_long_alignment(record, material):
    # Same puzzle, board edges, title, stars and objective must match at a cut.
    for box in [(0,0,1920,240), (486,0,1434,1080)]:
        diff = ImageChops.difference(record.crop(box), material.crop(box))
        assert not diff.getbbox(), (box, diff.getbbox())


def capture(context, url, out, movie):
    errors = []
    context.on('weberror', lambda event: errors.append(str(event.error)))
    shots = {}

    def save(page, name, selector=None, canvas=False):
        page.evaluate("async()=>{await document.fonts.ready; await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}")
        target = page.locator(selector) if selector else page
        if canvas:
            data = base64.b64decode(target.evaluate("c=>c.toDataURL().split(',')[1]"))
        else:
            data = target.screenshot(animations='disabled', caret='hide')
        image = Image.open(io.BytesIO(data)).convert('RGB')
        assert image.getbbox() and image.getextrema()[0][1] > image.getextrema()[0][0], name
        path = out / (name+'.png')
        image.save(path)
        shots[name] = dict(size=list(image.size), viewport=page.viewport_size, sha256=digest(path))
        print(name, image.size, flush=True)
        return image

    page = context.new_page()
    for name, width, height in [('pc', 1440, 1000), ('mobile', 390, 844)]:
        page.set_viewport_size(dict(width=width, height=height))
        page.goto(url+'/play?id=1')
        page.wait_for_selector('#viewerControls')
        page.wait_for_function("document.querySelector('#viewerChannelLink img').naturalWidth>0")
        save(page, 'play-'+name)
    page.set_viewport_size(dict(width=1440, height=1000))
    page.goto(url+'/scanner.html')
    page.wait_for_selector('#grid')
    save(page, 'scanner')
    page.goto(url+'/admin')
    page.fill('#keyField', 'test-only')
    page.click('#loginPane button')
    page.on('dialog', lambda dialog: dialog.accept())
    page.click('#openCatalog')
    page.click('#rows button')
    page.wait_for_function("document.querySelector('#hintArt').naturalWidth>0")
    page.mouse.move(0, 0)
    page.evaluate('window.scrollTo(0,0)')
    # Check the complete link first. Only the ephemeral loopback port varies.
    link = page.locator('#outLink')
    assert link.input_value() == url + '/play?id=001'
    link.evaluate("el=>el.value=el.value.replace(location.port,'12345')")
    save(page, 'manager')
    link.evaluate("(el,value)=>el.value=value", url + '/play?id=001')

    def popup(button):
        with page.expect_popup() as opened:
            page.click('#'+button)
        return opened.value

    for fmt in ('long', 'short'):
        long = fmt == 'long'
        tab = popup(fmt+'Link')
        tab.set_viewport_size(dict(width=1920, height=1150 if long else 1920))
        if long:
            tab.wait_for_selector('#frame.board-raster.header-raster #board canvas')
        else:
            tab.frame_locator('#live').locator('#board canvas').wait_for()
        frame = save(tab, fmt+'-record', '#frame' if long else '#screen')
        assert frame.size == ((1920, 1080) if long else (1080, 1920)), frame.size
        tab.close()
        tab = popup(fmt+'Cover')
        tab.wait_for_selector('#cover')
        save(tab, fmt+'-cover', '#cover', True)
        tab.close()
        tab = popup(fmt+'Media')
        tab.wait_for_selector('#zip')
        assert tab.input_value('#duration') == ('10' if long else '5')
        if long:
            assert tab.evaluate("Array.from(document.fonts).some(f=>f.family==='CountdownNotice' && f.status==='loaded')")
        names = ['clock', 'hint1', 'hint2'] + (['explain'] if long else []) + ['answer', 'end']
        for i, label in enumerate(names):
            tab.locator('.item').nth(i).locator('button').first.click()
            preview = save(tab, fmt+'-'+label, '#preview', True)
            if long:
                check_long_alignment(frame, preview)
            if long and i == 0:
                if movie:
                    check_movie(tab, preview, out)
                for seconds in ('5', '15', '20'):
                    tab.select_option('#duration', seconds)
                    other = save(tab, fmt+'-clock'+seconds, '#preview', True)
                    check_long_alignment(frame, other)
                    assert ImageChops.difference(preview.crop(NOTICE), other.crop(NOTICE)).getbbox()
                tab.select_option('#duration', '10')
        tab.close()
    assert not errors, errors
    return shots


# GitHub Chromium 151, runs 52897469127 / 52897792732. The same scanner
# differed by one channel level on seven pixels of the Clear button corner.
SCANNER_RENDERS = frozenset({
    '784a6855ff8bd83c5a0ae0c18b66f93c8e2c33a2dab282a5dcfcbbc6e32aa370',
    'beb791b0446de962d9f9c77ad78f998c1c0f5f56b9108f0fe5d2f5ef1323f977',
})


def compare(reference, out, result):
    base = json.loads((reference/'manifest.json').read_text(encoding='utf8'))
    if base['profile'] != result['profile']:
        raise ValueError('브라우저·글꼴·문제 조건 불일치')
    if base['shots'].keys() != result['shots'].keys():
        raise ValueError('검사 화면 목록 불일치')
    changes = {}
    for name, current in result['shots'].items():
        expected = base['shots'][name]
        source = reference/(name+'.png')
        if digest(source) != expected['sha256']:
            raise ValueError('기준 파일 손상: '+name)
        if current['size'] != expected['size'] or current['viewport'] != expected['viewport']:
            changes[name] = '크기 변경'
            continue
        if name == 'scanner' and {expected['sha256'], digest(out/'scanner.png')} == SCANNER_RENDERS:
            print('확인된 스캐너 버튼 모서리 렌더링과 정확히 일치')
            continue
        diff = ImageChops.difference(Image.open(source).convert('RGB'),
                                     Image.open(out/(name+'.png')).convert('RGB'))
        if diff.getbbox():
            r, g, b = diff.split()
            mask = ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda x: 255 if x else 0)
            changes[name] = dict(box=diff.getbbox(), pixels=mask.histogram()[255])
            mask.save(out/(name+'-diff.png'))
            (out/(name+"-before.png")).write_bytes(source.read_bytes())
    if changes:
        (out/'changes.json').write_text(json.dumps(changes, ensure_ascii=False, indent=2), encoding='utf8')
        raise SystemExit(f'화면 차이: {changes}')
    print('PASS', len(result['shots']))


def validate_reference(reference, expected_hash):
    manifest = reference/'manifest.json'
    if digest(manifest) != expected_hash:
        raise ValueError('승인한 목록과 일치하지 않습니다')
    base = json.loads(manifest.read_text(encoding='utf8'))
    if len(base['shots']) != 22:
        raise ValueError('승인 화면 22개 필요')
    for name, shot in base['shots'].items():
        if digest(reference/(name+'.png')) != shot['sha256']:
            raise ValueError('승인 이미지 손상: '+name)
    return base


def needs_replay(base, result):
    # Never use a pixel mismatch as a reason to switch references.
    env = {'system_render', 'browser'}
    for key in (base['profile'].keys() | result['profile'].keys()) - env:
        if base['profile'][key] != result['profile'][key]:
            raise ValueError('검사 조건 변경: '+key)
    if base['shots'].keys() != result['shots'].keys():
        raise ValueError('승인 화면 목록 불일치')
    for name, shot in base['shots'].items():
        actual = result['shots'][name]
        if any(shot[k] != actual[k] for k in ('size', 'viewport')):
            raise ValueError('승인 화면 크기 변경: '+name)
    return base['profile'] != result['profile']


def replay(base, result, args):
    revision = base['commit']
    print('브라우저 또는 시스템 글꼴 차이. 승인 커밋을 같은 환경에서 재현합니다.', revision, flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        archive = Path(tmp)/'reference.zip'
        subprocess.run(['git','archive','--format=zip','-o',str(archive),revision,'public'],
                       cwd=ROOT.parent, check=True)
        with zipfile.ZipFile(archive) as z:
            z.extractall(tmp)
        ref = args.out/'approved-render'
        rendered = render(Path(tmp)/'public', ref, revision, args.font, False)
        if needs_replay(base, rendered) is False:
            raise ValueError('기준 환경이 실행 중 변경됐습니다')
        compare(ref, args.out, result)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--font', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--candidate', action='store_true')
    mode.add_argument('--reference', type=Path)
    parser.add_argument('--approved-hash')
    parser.add_argument('--movie', action='store_true')
    args = parser.parse_args()
    if not __debug__ or digest(args.font) != FONT:
        parser.error('일반 Python과 Pretendard Bold 1.3.9 필요')
    if args.reference and args.out.resolve().is_relative_to(args.reference.resolve()):
        parser.error('기준 폴더에 출력할 수 없습니다')
    if args.approved_hash and not args.reference:
        parser.error('승인 원본 경로 필요')
    base = validate_reference(args.reference, args.approved_hash) if args.approved_hash else None
    revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    result = render(ROOT, args.out, revision, args.font, args.movie)
    if base and needs_replay(base, result):
        replay(base, result, args)
    elif args.reference:
        print('원본 PNG 직접 비교', args.reference)
        compare(args.reference, args.out, result)
    else:
        print('검토용 후보 생성', len(result['shots']))


def render(root, out, revision, font, movie):
    out.mkdir(parents=True, exist_ok=False)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(root))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}'
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
        context = browser.new_context(locale='ko-KR', device_scale_factor=1, service_workers='block')
        # Select browser download instead of requesting access to a user directory.
        context.add_init_script("Object.defineProperty(window,'showDirectoryPicker',{value:undefined})")

        def route_request(route):
            address = route.request.url
            if address.startswith(url+'/api/'):
                api(route)
            elif address.startswith(url+'/'):
                route.continue_()
            elif address == 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff2/Pretendard-Bold.woff2':
                route.fulfill(path=font, content_type='font/woff2', headers={'Access-Control-Allow-Origin':'*'})
            else:
                route.abort()
        context.route('**/*', route_request)
        profile = dict(browser=browser.version, font=FONT, cover=digest(root/'assets/cover.woff'),
                       fixture=record, locale='ko-KR', scale=1)
        probe = context.new_page()
        sample = probe.evaluate('''() => {
            const canvas = document.createElement('canvas');
            canvas.width = 640;
            const ctx = canvas.getContext('2d');
            ['system-ui', 'sans-serif', 'serif'].forEach((font, i) => {
                ctx.font = 'bold 30px ' + font;
                ctx.fillText('박보장기 제001문 漢 楚 📌 ★', 0, 36 + i*48);
            });
            return canvas.toDataURL();
        }''')
        profile['system_render'] = hashlib.sha256(sample.encode()).hexdigest()
        probe.close()
        shots = capture(context, url, out, movie)
        browser.close()
        server.shutdown()
    result = dict(commit=revision, profile=profile, shots=shots, movie=movie)
    (out/'manifest.json').write_text(json.dumps(result, indent=2), encoding='utf8')
    return result


if __name__ == '__main__':
    main()
