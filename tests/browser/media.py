"""Run with Python Playwright, Chromium and ffprobe. All API responses stay local."""
import json
import os
import subprocess
import threading
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2] / 'public'
record = dict(code='HH04c12R17R22e23k30r33p41C44s57s58s85C86g', rating=3, bikjang=1,
              id=1, revision=1, archived=0, moves=5, unit='r', updated='2026-12-23')


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if self.path.split('?')[0] in ['/admin', '/media', '/longform', '/shortform', '/play']:
            self.path = self.path.split('?')[0] + '.html'
        super().do_GET()


def api(route):
    if 'latest=' in route.request.url:
        route.fulfill(json={'id': 1})
    elif 'page=' in route.request.url:
        route.fulfill(json={'rows': [record], 'total': 1, 'hidden': 0})
    elif '/api/position/1' in route.request.url:
        route.fulfill(json={'code': record['code'], 'bikjang': record['bikjang']})
    else:
        route.abort()


def verify(page, name):
    with page.expect_popup() as popup:
        page.click('#' + name + 'Media')
    tab = popup.value
    tab.wait_for_selector('#zip')
    assert tab.is_disabled('nav button')
    assert '5수' in tab.inner_text('#details')
    tab.select_option('#duration', '5')
    tab.click('#play')
    tab.wait_for_function("Number(document.querySelector('#seek').value)>0")
    with tab.expect_download(timeout=180000) as download:
        tab.click('#zip')
    size = (1920, 1080) if name == 'long' else (1080, 1920)
    with zipfile.ZipFile(download.value.path()) as archive:
        assert len(archive.namelist()) == 4 and archive.testzip() is None
        for i in range(4):
            with tab.expect_download() as single:
                tab.locator('.item').nth(i).locator('button').last.click()
            path = single.value.path()
            assert path.read_bytes() == archive.read(single.value.suggested_filename)
            streams = json.loads(subprocess.check_output(
                ['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', str(path)]))['streams']
            assert len(streams) == 1
            stream = streams[0]
            assert (stream['width'], stream['height']) == size
            if i == 0:
                assert stream['codec_name'] == 'h264' and int(stream['nb_frames']) == 150
                assert float(stream['duration']) == 5 and stream['r_frame_rate'] == '30/1'
            else:
                assert stream['codec_name'] == 'png'
    tab.close()
    with page.expect_popup() as popup:
        page.click('#' + name + 'Link')
    tab = popup.value
    if name == 'long':
        tab.wait_for_selector('#dock small')
        assert '5번째 수' in tab.inner_text('#dock small') and '차' in tab.inner_text('#dock small')
    else:
        tab.wait_for_function("document.querySelector('#unit').value==='r'")
        assert tab.input_value('#moves') == '5' and tab.is_enabled('#run')
    tab.close()


with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    context = browser.new_context(accept_downloads=True)
    errors = []
    context.on('page', lambda tab: tab.on('pageerror', lambda error: errors.append(str(error))))
    context.route('**/api/**', api)
    page = context.new_page()
    page.goto(f'http://127.0.0.1:{server.server_port}/admin')
    page.fill('#keyField', 'test-only')
    page.click('#loginPane button')
    assert page.is_visible('#commentAddress') and page.is_disabled('#copyLink')
    assert page.get_attribute('#openComment','href') is None
    assert not page.locator('#previewLink').count()
    page.fill('#inCode', record['code'])
    page.click('#apply')
    assert page.is_disabled('#copyLink') and not page.input_value('#outLink')
    with page.expect_popup() as draft:
        page.click('#openComment')
    draft.value.wait_for_selector('#board canvas')
    assert '#draft=' in draft.value.url
    draft.value.close()
    page.on('dialog', lambda dialog: dialog.accept())
    page.click('#openCatalog')
    page.click('#rows button')
    page.wait_for_function("document.querySelector('#board canvas').width>400")
    page.wait_for_function("document.querySelector('#hintArt').naturalWidth>0")
    page.wait_for_function("Array.from(document.querySelectorAll('.stats strong img')).length===3 && Array.from(document.querySelectorAll('.stats strong img')).every(i=>i.complete&&i.naturalWidth===110)")
    assert page.locator('.stats strong img').evaluate_all(
        '(els)=>els.every(el=>el.width===26 && el.height===26 && el.alt==="한" && el.src.endsWith("/han-king.png"))')
    assert page.locator('.stats').bounding_box()['height'] == page.locator('#fenRow').bounding_box()['height'] == 47
    assert page.is_enabled('#copyLink') and page.input_value('#outLink').endswith('/play?id=001')
    with page.expect_popup() as preview:
        page.click('#openComment')
    tab = preview.value
    tab.wait_for_selector('#board canvas')
    assert '/play?id=001' in tab.url
    tab.close()
    for field, selectors in [('.hintCount', ['#hintMoves', '#hintSuffix']),
                             ('.hintPiece', ['.hintPieceValue'])]:
        box = page.locator(field).bounding_box()
        elements = [page.locator(selector).bounding_box() for selector in selectors]
        center = (min(el['x'] for el in elements) + max(el['x'] + el['width'] for el in elements)) / 2
        assert abs(center - (box['x'] + box['width'] / 2)) < 2
    page.click('#hintPickerButton')
    assert page.locator('#hintOptions button').evaluate_all(
        '(els)=>els.map(el=>el.dataset.piece)') == ['', 'g', 'r', 'C', 'p']
    assert page.locator('#hintOptions img').count() == 4
    page.wait_for_function("Array.from(document.querySelectorAll('#hintOptions img')).every(i=>i.complete&&i.naturalWidth===120)")
    assert page.locator('#hintOptions img').evaluate_all(
        '(els)=>els.every(el=>el.width===32 && el.height===32 && el.naturalWidth===120)')
    page.keyboard.press('Escape')
    assert page.locator('#hintOptions').is_hidden()
    page.click('#hintPickerButton')
    page.click('#hintOptions [data-piece="r"]')
    assert page.input_value('#hintUnit') == 'r'
    assert page.locator('#hintOptions').is_hidden()
    for layout in ['long', 'short']:
        verify(page, layout)
    browser.close()
    server.shutdown()
    assert not errors, errors
    print('PASS')
