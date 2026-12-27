"""Viewer responsive geometry. Uses local files and a temporary draft, never production DB."""
import os
import threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2] / 'public'

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

def verify(page, width, height):
    page.set_viewport_size({'width': width, 'height': height})
    page.goto(f'http://127.0.0.1:{server.server_port}/play.html#draft=HC03k57p84g')
    page.wait_for_selector('#viewerControls')
    assert page.title()=='놓아보기'
    assert page.locator('link[rel=icon]').get_attribute('href').split('?')[0]=='/favicon-play.svg'
    assert page.locator('#viewerBikjang').inner_text() in ['빅장 있음','빅장 없음']
    assert page.locator('#viewerTopLinks a').get_attribute('href')=='https://www.youtube.com/channel/UCQzNurLhUt-dXmVrkGIkNug'
    page.wait_for_function("document.querySelector('#viewerTopLinks img').naturalWidth===1012")
    assert page.locator('#viewerTopLinks a').inner_text()=='클릭'
    assert page.locator('#viewerBikjang').evaluate("(e)=>{const a=e.getBoundingClientRect(),b=e.parentElement.getBoundingClientRect();return a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1}")
    sizes = page.evaluate("""() => {
      const rect = id => {
        const r = document.getElementById(id).getBoundingClientRect();
        return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,center:r.y+r.height/2};
      };
      return Object.fromEntries(['board','viewerControls','turn','count','viewerVoice','voicePicker',
        'muteLabel','first','prev','next','pass'].map(id=>[id,rect(id)]));
    }""")
    assert abs(sizes['board']['width']/sizes['board']['height'] - 1274/1409)<.003, sizes
    desktop = width >= 601 and page.evaluate('matchMedia("(pointer: fine)").matches')
    first_row = ['turn','pass','viewerVoice','count'] if desktop else ['turn','count','viewerVoice']
    second_row = ['first','prev','next'] if desktop else ['first','prev','next','pass']
    for row in [first_row,second_row]:
        assert max(sizes[k]['center'] for k in row)-min(sizes[k]['center'] for k in row)<2, (width,row,sizes)
        for a,b in zip(row,row[1:]):
            assert sizes[a]['right']<=sizes[b]['x']+1, (width,a,b,sizes)
    assert sizes[first_row[0]]['center']<sizes[second_row[0]]['center']
    assert sizes['voicePicker']['right']<=sizes['muteLabel']['x']+1
    assert sizes['muteLabel']['right']<=sizes['viewerControls']['right']+1
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
    assert page.locator('#voicePicker button').evaluate_all("(els)=>els.every(e=>e.scrollWidth<=e.clientWidth+1)"), width
    assert page.locator('#condition img').evaluate_all("(els)=>els.map(e=>e.getAttribute('src'))")==['/assets/han-king.png','/assets/cho-king.png']
    page.check('#muteSound')
    assert page.evaluate('sounds.every(t=>t.muted)')
    page.uncheck('#muteSound')
    assert page.evaluate('sounds.every(t=>!t.muted)')

if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
            page=browser.new_page()
            for width,height in [(320,667),(360,740),(390,844),(430,932),(1440,1080),(1280,720)]:
                verify(page,width,height)
            browser.close()
        print('PASS: viewer mobile and PC responsive layouts')
    finally:
        server.shutdown()
