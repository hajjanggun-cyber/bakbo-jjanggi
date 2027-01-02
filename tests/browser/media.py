"""Run with Python Playwright, Chromium and ffprobe. All API responses stay local."""
import base64
import hashlib
import io
import json
import os
import subprocess
import threading
import zipfile
from http.server import ThreadingHTTPServer
from PIL import Image, ImageChops
from bakbo_fixture import Handler, api, record
from playwright.sync_api import sync_playwright


def verify_short_layout(page):
    # Record actual destination rectangles, including the editor's offscreen canvas.
    page.context.add_init_script('''(()=>{
      const proto=CanvasRenderingContext2D.prototype, draw=proto.drawImage;
      window.boardRects=[];
      const scaled=new WeakSet();
      proto.drawImage=function(src,...args){
        if(this.canvas.width===790 && this.canvas.height===874 && src.width===1274 && src.height===1409 &&
           this.imageSmoothingQuality==='high' && args.join()==='0,0,790,874')scaled.add(this.canvas);
        if(this.canvas.width===1080 && scaled.has(src))
          window.boardRects.push(args.length===2 ? [...args,src.width,src.height] : ['unexpected rescale']);
        return draw.call(this,src,...args);
      };
    })()''')
    def header(tab, selector):
        return tab.locator(selector).evaluate("""c=>{
          const strip=document.createElement('canvas');
          strip.width=1080;strip.height=450;
          strip.getContext('2d').drawImage(c,0,0);
          return strip.toDataURL();
        }""")
    samples = []
    for link, selector in [('shortLink','#frame'),('shortCover','#cover'),('shortMedia','#preview')]:
        with page.expect_popup() as popup:
            page.click('#'+link)
        tab = popup.value
        tab.wait_for_selector(selector)
        if link == 'shortLink':
            tab.wait_for_function("document.querySelector('#unit').value==='r'")
            assert tab.evaluate("boardCrop") == [70,478,790,874]
            recording = header(tab, selector)
            assert tab.locator("#titlePiece").evaluate("img=>[img.naturalWidth,img.naturalHeight]")==[512,512]
            assert tab.title()=='숏폼촬영'
            assert tab.locator('link[rel=icon]').get_attribute('href')=='/favicon-studio.svg'
            tab.wait_for_selector('#live')
            # The manual screen displays the live iframe above the quiz background.
            tab.set_viewport_size({'width':1920,'height':1920})
            tab.frame_locator('#live').locator('#board canvas').wait_for()
            screen = Image.open(io.BytesIO(tab.locator('#screen').screenshot(animations='disabled',caret='hide')))
            assert screen.size == (1080,1920), screen.size
            manual = screen.convert('RGB').crop((70,478,860,1352))
            assert tab.locator('#solve').get_attribute('aria-pressed')=='true'
            assert tab.locator('body').evaluate("el=>el.classList.contains('manual')")
            assert tab.locator('#solvePanel #num').is_visible()
            assert tab.locator('#fetch').inner_text()=='열기'
            for control in ['.modes','#quizPanel','#storage','.actions','#phase','#audio']:
                assert tab.locator(control).is_hidden(), control
            assert tab.inner_text('#bikjangText')=='빅장 있음'
            for width,height in [(1536,864),(1366,768),(1024,768),(390,844)]:
                tab.set_viewport_size({'width':width,'height':height})
                tab.evaluate('window.scrollTo(0,0)')
                box=tab.locator('#frame').bounding_box()
                assert abs(box['x']+box['width']/2-width/2)<2
                if width>=900:
                    assert tab.locator('aside').bounding_box()['x']>=box['x']+box['width']-1
                live=tab.locator('#live').bounding_box()
                tab.keyboard.press('h')
                assert tab.locator('#frame').bounding_box()==box
                assert tab.locator('#live').bounding_box()==live
                tab.keyboard.press('j')
                assert tab.locator('#phase').get_attribute('aria-pressed')=='true'
                tab.keyboard.press('j')
                tab.keyboard.press('h')
                assert tab.locator('#frame').bounding_box()==box
            tab.set_viewport_size({'width':1536,'height':864})
            tab.click('#female')
            assert tab.locator('#female').get_attribute('aria-pressed')=='true'
            tab.keyboard.press('m')
            assert tab.is_disabled('#testAudio')
            tab.keyboard.press('m')
            assert tab.is_enabled('#testAudio')
            tab.click('#male')
            # Manual board uses the actual shared game engine and its history.
            cells=tab.frame_locator('#live').locator('#board button')
            cells.nth(30).click()
            assert cells.nth(30).get_attribute('aria-pressed')=='true'
            cells.nth(31).click()
            assert '한 차' in cells.nth(31).get_attribute('aria-label')
            assert tab.inner_text('#countText')=='1 / 1수'
            first = tab.locator('[data-move=first]')
            assert first.is_enabled()
            assert first.evaluate("el=>getComputedStyle(el).borderColor") == 'rgb(140, 241, 190)'
            assert first.evaluate("el=>getComputedStyle(el).boxShadow") == 'rgb(140, 241, 190) 0px 0px 0px 1px inset'
            tab.click('[data-move=prev]')
            assert '한 차' in cells.nth(30).get_attribute('aria-label')
            tab.click('[data-move=next]')
            assert '한 차' in cells.nth(31).get_attribute('aria-label')
            tab.click('[data-move=first]')
            assert tab.inner_text('#countText')=='0 / 1수'
            assert first.is_disabled() and first.evaluate("el=>getComputedStyle(el).opacity") == '0.5'
            tab.click('[data-move=pass]')
            assert tab.inner_text('#countText')=='1 / 1수'
            assert '한 차' in cells.nth(30).get_attribute('aria-label')
            # Existing quiz, JSON and independent HTML remain available by explicit route.
            from urllib.parse import urlsplit, urlunsplit
            u=urlsplit(tab.url)
            tab.goto(urlunsplit((u.scheme,u.netloc,u.path,(u.query+'&' if u.query else '')+'mode=quiz',u.fragment)))
            tab.wait_for_function("document.querySelector('#unit').value==='r' && !document.querySelector('#run').disabled")
            assert tab.locator('#quiz').is_visible()
            assert tab.locator('#storage').is_visible()
        if link == 'shortMedia':
            tab.wait_for_selector('#zip')
        if link != 'shortCover':
            assert header(tab, selector) == recording, 'short header differs'
        # C안 only moves the thumbnail board down; its scaled pixels stay identical.
        board_y=548 if link=='shortCover' else 478
        assert tab.evaluate('y=>boardRects.length && boardRects.every(r=>r.join() === [70,y,790,874].join())',board_y)
        if link != 'shortLink':
            samples.append(tab.locator(selector).evaluate("""(c,y)=>{
              if(c.width!==1080||c.height!==1920)throw Error('wrong size');
              const out=document.createElement('canvas');
              out.width=790;out.height=874;
              out.getContext('2d').drawImage(c,-70,-y);
              return out.toDataURL();
            }""",board_y))
        if link == 'shortCover':
            for ext in ['jpg','png']:
                with tab.expect_download() as picture:
                    tab.click('#'+ext)
                assert picture.value.suggested_filename == '썸네일.'+ext
        if link == 'shortLink':
            tab.click('summary:has-text("파일 내보내기")')
            with tab.expect_download() as settings:
                tab.click('#json')
            assert json.loads(settings.value.path().read_text())['board_crop']==[70,478,790,874]
            with tab.expect_download() as obs:
                tab.click('#export')
            exported=obs.value.path().read_text()
            assert 'favicon-studio.svg' not in exported
            assert 'src="short-header.js' not in exported
            offline = page.context.new_page()
            offline.route('**/*', lambda route: route.abort())
            offline.set_content(exported)
            assert offline.locator('script[src]').count() == 0
            offline.wait_for_function("document.querySelector('#frame').getContext('2d').getImageData(80,100,1,1).data[3]===255")
            assert header(offline, '#frame') == recording
            assert offline.evaluate('board.toDataURL()') == tab.evaluate('board.toDataURL()')
            assert offline.evaluate('scaledBoard.toDataURL()') == tab.evaluate('scaledBoard.toDataURL()')
            assert offline.evaluate('position.a') == tab.evaluate('position.a')
            offline.close()
            assert 'src="phase-badge.js' not in exported and 'BakboPhaseBadge' in exported
            assert 'id="phaseFont"' not in exported
            assert 'src="short-layout.js' not in exported and '"board":[70,478,790,874]' in exported
            tab.click('#solve')
            tab.wait_for_selector('#live')
            frame=tab.locator('#frame').bounding_box()
            live=tab.locator('#live').bounding_box()
            for key,expected in zip(['x','y','width','height'],[70,478,790,874]):
                origin=frame[key] if key in ['x','y'] else 0
                assert abs(live[key]-origin-expected*frame['width']/1080)<1
            cells=tab.frame_locator('#live').locator('#board button')
            cells.nth(30).click()
            assert cells.nth(30).get_attribute('aria-pressed')=='true'
            cells.nth(31).click()
            assert '한 차' in cells.nth(31).get_attribute('aria-label')
        tab.close()
    # Compare decoded pixels, independent of PNG compression and metadata.
    images = [Image.open(io.BytesIO(base64.b64decode(s.split(',',1)[1]))).convert('RGB') for s in samples]
    errors = {}
    for name, image in [('manual',manual),('cover',images[0])]:
        diff = ImageChops.difference(image, images[1])
        if diff.getbbox():
            errors[name] = (diff.getbbox(), diff.getextrema())
    assert not errors, f'short board vs media (bounds, channel differences): {errors}'


def long_artwork(tab, selector):
    # Compare the approved title seal and full board at recording resolution.
    return tab.locator(selector).evaluate("""canvas =>
      [[48,50,78,78],[496,27,928,1026]].map(([x,y,w,h])=>{
        const out=document.createElement('canvas');
        out.width=w;out.height=h;
        out.getContext('2d').drawImage(canvas,-x,-y);
        return out.toDataURL();
      })""")


def verify(page, name):
    with page.expect_popup() as popup:
        page.click('#' + name + 'Media')
    tab = popup.value
    tab.wait_for_selector('#zip')
    if name == 'long':
        artwork = long_artwork(tab, '#preview')
    assert tab.title()=='10초다운'
    assert tab.input_value('#duration')==('10' if name=='long' else '5')
    assert tab.locator('#seek').get_attribute('max')==('300' if name=='long' else '150')
    assert tab.locator('link[rel=icon]').get_attribute('href')=='/favicon-download.svg'
    assert tab.is_disabled('nav button')
    assert '5수' in tab.inner_text('#details')
    ending_index=5 if name=='long' else 4
    hint1_index=1
    hint2_index=2
    count_index=0
    expected_labels=['카운트다운','힌트 1','힌트 2','해설','정답','마무리 화면'] if name=='long' else ['카운트다운','힌트 1','힌트 2','정답','마무리 화면']
    assert tab.locator('.item button:first-child').all_text_contents()==expected_labels
    # Capture canvas text calls and verify rendering, not just menu labels.
    tab.evaluate("""() => {
      window.drawn=[];
      const ctx=document.querySelector('#preview').getContext('2d');
      const draw=ctx.fillText.bind(ctx);
      ctx.fillText=(...args)=>{window.drawn.push(args[0]); draw(...args)};
    }""")
    tab.locator('.item').nth(hint1_index).locator('button').first.click()
    assert ('[HINT1]' if name=='long' else '힌트 1') in tab.evaluate('window.drawn')
    # The center of the top edge of the shortform badge matches its fill,
    # with no yellow stroke. Longform retains its existing outline.
    if name == 'short':
        px = tab.locator('#preview').evaluate('(c)=>Array.from(c.getContext("2d").getImageData(465,1381,1,1).data)')
        assert px[:3] == [31,64,55], px
    tab.locator('.item').nth(hint2_index).locator('button').first.click()
    assert ('[HINT2]' if name=='long' else '힌트 2') in tab.evaluate('window.drawn')
    assert '총 9수' in ''.join(tab.evaluate('window.drawn'))
    assert '차' not in tab.evaluate('window.drawn')
    # The short answer must share the countdown's board, header and plaque geometry.
    def short_regions():
        return tab.locator('#preview').evaluate('''c=>{
          const ctx=c.getContext('2d');
          const regions=[[0,0,1080,1368],[0,1562,1080,358],[70,1368,790,12],[310,1380,16,170],[70,1550,790,12],[840,1400,20,130]];
          return regions.map(([x,y,w,h])=>{
            const strip=document.createElement('canvas');strip.width=w;strip.height=h;
            strip.getContext('2d').putImageData(ctx.getImageData(x,y,w,h),0,0);
            return strip.toDataURL();
          });
        }''')
    if name=='short':
        tab.locator('.item').nth(count_index).locator('button').first.click()
        clock_regions=short_regions()
    for i,word in ([(3,'해설'),(4,'정답')] if name=='long' else [(3,'정답')]):
        tab.evaluate('window.drawn=[]')
        tab.locator('.item').nth(i).locator('button').first.click()
        assert word in tab.evaluate('window.drawn')
        p=[380,540] if name=='long' else [332,1465]
        px=tab.locator('#preview').evaluate('(c,p)=>Array.from(c.getContext("2d").getImageData(p[0],p[1],1,1).data)',p)
        # Avoid glyphs and separator line when sampling the fill.
        assert px[:3]==([31,64,55] if name=='long' else [20,61,52]), px
        if name=='short':
            assert all(line in tab.evaluate('window.drawn') for line in ('함정수와 해설은','[박보장기 놀이터]에서','확인','하세요'))
            assert '초' not in tab.evaluate('window.drawn')
            assert short_regions()==clock_regions
    assert tab.locator('#endingPhrase option').all_text_contents() == [
        "직접 장기를 놓아보려면?",
        "내 손으로 직접 풀어보세요",
        "다른 수도 놓아보세요",
        "직접 한 수 놓아보세요",
        "생각한 수를 놓아보세요",
        "직접 풀어보고 싶다면?",
        "직접 장기를 두고 싶다면?",
        "또 다른 묘수가 궁금하다면?",
        "다른 묘수도 궁금하신가요?",
        "숨겨진 묘수를 만나보세요",
        "다음 묘수가 궁금하다면?",
        "기막힌 묘수가 더 있습니다",
        "더 멋진 묘수를 만나보세요",
        "또 다른 묘수를 찾아보세요",
        "더 많은 박보 문제는?",
        "더 많은 박보가 궁금하다면?",
        "새로운 박보를 만나보세요",
        "더 많은 박보에 도전하세요",
        "재미있는 박보가 가득한 곳",
        "다음 박보도 풀어보세요", '직접 입력']
    tab.click('#endingReset')
    assert tab.input_value('#endingPhrase') == '더 많은 박보 문제는?'
    if name=='long':
        # C panel fill and lower outer border, aligned with the bottom-row Cho king (y=1022).
        pixel=lambda x,y: tab.locator('#preview').evaluate('(c,p)=>Array.from(c.getContext("2d").getImageData(p[0],p[1],1,1).data)',[x,y])[:3]
        assert pixel(40,869)==[73,110,100]
        assert pixel(247,1020)==[241,223,163]
        assert pixel(247,1023)==[130,158,150]
    tab.select_option('#endingPhrase', '또 다른 묘수가 궁금하다면?')
    assert '또다른묘수가궁금하다면?' in ''.join(tab.evaluate('window.drawn')).replace(' ','')
    tab.select_option('#endingPhrase', 'custom')
    tab.fill('#endingCustom', '장기문제'*15)
    assert '장기문제'*15 in tab.evaluate('window.drawn')
    assert tab.locator('#preview').evaluate('(c)=>c.width') in (1920,1080)
    tab.fill('#endingCustom', '오늘도 함께 도전하세요!')
    assert '오늘도함께도전하세요!' in ''.join(tab.evaluate('window.drawn')).replace(' ','')
    tab.reload()
    tab.wait_for_selector('#zip')
    assert tab.input_value('#endingPhrase') == 'custom'
    assert tab.input_value('#endingCustom') == '오늘도 함께 도전하세요!'
    tab.locator('.item').nth(ending_index).locator('button').first.click()
    ending=tab.locator('#preview').evaluate('(c)=>c.toDataURL()')
    tab.select_option('#endingPhrase','더 많은 박보 문제는?')
    assert tab.locator('#preview').evaluate('(c)=>c.toDataURL()') != ending
    tab.select_option('#endingPhrase','custom')
    assert tab.locator('#preview').evaluate('(c)=>c.toDataURL()') == ending
    # Long separator or inner gold edge of the short ending plaque.
    px=tab.locator('#preview').evaluate("""(c)=>Array.from(c.getContext('2d').getImageData(
        c.width===1920?247:465,c.width===1920?909:1380,1,1).data)""")
    assert px[:3] == ([255,229,142] if name=="long" else [255,219,88]), px
    if name=='long':
        tab.select_option('#duration', '5')
    tab.locator('.item button:first-child').first.click()
    tab.click('#play')
    tab.wait_for_function("Number(document.querySelector('#seek').value)>0")
    with tab.expect_download(timeout=180000) as download:
        tab.click('#zip')
    size = (1920, 1080) if name == 'long' else (1080, 1920)
    expected = ['10초.mp4','힌트1.png','힌트2.png','해설.png','정답.png','마무리.png'] if name=='long' else ['10초.mp4','힌트1.png','힌트2.png','정답.png','마무리.png']
    with zipfile.ZipFile(download.value.path()) as archive:
        assert archive.namelist() == expected
        assert len(archive.namelist()) == len(expected) and archive.testzip() is None
        for i in range(len(expected)):
            if i == ending_index:
                tab.locator('.item').nth(ending_index).locator('button').first.click()
                assert tab.locator('#preview').evaluate('(c)=>c.toDataURL()') == ending
            with tab.expect_download() as single:
                tab.locator('.item').nth(i).locator('button').last.click()
            assert single.value.suggested_filename == expected[i]
            path = single.value.path()
            assert path.read_bytes() == archive.read(single.value.suggested_filename)
            streams = json.loads(subprocess.check_output(
                ['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', str(path)]))['streams']
            assert len(streams) == 1
            stream = streams[0]
            assert (stream['width'], stream['height']) == size
            if i == count_index:
                assert stream['codec_name'] == 'h264' and int(stream['nb_frames']) == 150
                assert float(stream['duration']) == 5 and stream['r_frame_rate'] == '30/1'
            else:
                assert stream['codec_name'] == 'png'
    tab.close()
    with page.expect_popup() as popup:
        page.click('#' + name + 'Link')
    tab = popup.value
    if name == 'long':
        tab.wait_for_selector('#frame.header-raster.board-raster')
        assert tab.locator('#headline img').evaluate('img=>img.naturalWidth') == 512
        assert long_artwork(tab, '#longHeaderCanvas') == artwork
        tab.wait_for_selector('#dock small')
        assert '5번째 수' in tab.inner_text('#dock small') and '차' in tab.inner_text('#dock small')
        assert tab.title()=='롱폼촬영'
        assert tab.locator('#phaseBadge').is_hidden()
        assert '빅장 있음' in tab.inner_text('#bikjangStatus')
        before=tab.locator('#frame').bounding_box()
        board_before=tab.locator('#board').bounding_box()
        tab.keyboard.press('h')
        assert tab.locator('#frame').bounding_box()==before
        tab.keyboard.press('j')
        assert tab.inner_text('#phaseBadge')=='해설'
        tab.keyboard.press('j')
        assert tab.inner_text('#phaseBadge')=='정답'
        tab.keyboard.press('j')
        assert tab.locator('#phaseBadge').is_hidden()
        assert tab.locator('#board').bounding_box()==board_before
        assert tab.locator('#frame').bounding_box()==before
        tab.keyboard.press('h')
    else:
        tab.wait_for_function("document.querySelector('#unit').value==='r'")
        assert tab.input_value('#moves') == '5' and tab.is_enabled('#run')
    tab.close()


def verify_folder(page):
    # Native OS picker cannot be automated headlessly; use real browser
    # file handles backed by isolated origin storage, never the host Desktop.
    page.evaluate("localStorage.setItem('test:folder-picker','1')")
    with page.expect_popup() as popup:
        page.click('#longMedia')
    tab=popup.value
    tab.wait_for_selector('#zip')
    tab.select_option('#duration','5')
    tab.evaluate("window.pickMode='cancel'")
    tab.click('#zip')
    tab.wait_for_function("document.querySelector('#status').textContent.includes('취소')")
    tab.evaluate("window.pickMode='default'")
    tab.click('#zip')
    tab.wait_for_function("document.querySelector('#status').classList.contains('saved')",timeout=180000)
    result=tab.evaluate('''async()=>{
      const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('11 박보장기 OBS');
      const d=await root.getDirectoryHandle('001');
      const f=await (await d.getFileHandle('박보장기_제001문_롱폼.zip')).getFile();
      return {bytes:await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(f)}), picks:window.pickCalls}
    }''')
    assert result['picks']==2
    import io, base64
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(result['bytes']))) as archive:
        assert archive.namelist()==['10초.mp4','힌트1.png','힌트2.png','해설.png','정답.png','마무리.png'] and archive.testzip() is None
    assert tab.inner_text('#status .saved-path') == '\\'.join(['Desktop','11 박보장기 OBS','001','박보장기_제001문_롱폼.zip'])
    # All six individually downloaded materials go to the same problem folder.
    for i,filename in enumerate(['10초.mp4','힌트1.png','힌트2.png','해설.png','정답.png','마무리.png']):
        tab.locator('.item').nth(i).locator('button').last.click()
        tab.wait_for_function("document.querySelector('#status').classList.contains('saved')")
        assert tab.inner_text('#status .saved-path') == '\\'.join(['Desktop','11 박보장기 OBS','001',filename])
    assert tab.evaluate('''async()=>{
      const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('11 박보장기 OBS');
      const d=await root.getDirectoryHandle('001');
      const names=[];for await(const name of d.keys())names.push(name);
      return ['10초.mp4','힌트1.png','힌트2.png','해설.png','정답.png','마무리.png'].every(n=>names.includes(n))
        &&names.filter(n=>n.endsWith('.png')).length===5&&names.filter(n=>n.endsWith('.mp4')).length===1;
    }''')
    # A reload proves the actual handle is persisted in IndexedDB.
    tab.reload()
    tab.wait_for_selector('#zip')
    prompts=[]
    def approve(dialog):
        prompts.append(dialog.message)
        dialog.accept()
    tab.on('dialog',approve)
    tab.select_option('#duration','5')
    tab.click('#zip')
    tab.wait_for_function("document.querySelector('#status').classList.contains('saved')",timeout=180000)
    assert prompts==['기존 파일이 있습니다.\n박보장기_제001문_롱폼.zip\n덮어쓰겠습니까?']
    assert tab.evaluate('window.pickCalls')==0
    assert tab.evaluate('''async()=>{
      const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('11 박보장기 OBS');
      const d=await root.getDirectoryHandle('001');
      const names=[];for await(const name of d.keys())names.push(name);
      return names.includes('박보장기_제001문_롱폼.zip')&&!names.includes('박보장기_제001문_롱폼 (1).zip')
    }''')
    # The same remembered root is shared by both thumbnail formats and
    # shortform editing materials; none should open the picker again.
    for fmt in ['long','short']:
        with page.expect_popup() as cover_popup:
            page.click('#'+fmt+'Cover')
        cover=cover_popup.value
        cover.wait_for_selector('#cover')
        assert cover.title()=='썸네일'
        assert cover.locator('link[rel=icon]').get_attribute('href')=='/favicon-thumbnail.svg'
        for ext in ['jpg','png']:
            cover.click('#'+ext)
            cover.wait_for_function("document.querySelector('#status').classList.contains('saved')")
            filename='썸네일.'+ext
            parts=['Desktop','11 박보장기 OBS','001']+(['short'] if fmt=='short' else [])+[filename]
            assert cover.inner_text('#status .saved-path') == chr(92).join(parts)
        assert cover.evaluate('window.pickCalls')==0
        assert cover.evaluate('''async fmt=>{
          let d=await (await navigator.storage.getDirectory()).getDirectoryHandle('11 박보장기 OBS');
          d=await d.getDirectoryHandle('001');
          if(fmt==='short')d=await d.getDirectoryHandle('short');
          for(const ext of ['jpg','png']){
            const f=await (await d.getFileHandle('썸네일.'+ext)).getFile();
            const bitmap=await createImageBitmap(f);
            if(bitmap.width!==(fmt==='long'?1280:1080)||bitmap.height!==(fmt==='long'?720:1920))return false;
            bitmap.close();
          }
          return true;
        }''',fmt)
        cover.close()
    with page.expect_popup() as short_popup:
        page.click('#shortMedia')
    short=short_popup.value
    short.wait_for_selector('#zip')
    assert short.input_value('#duration')=='5'
    short.click('#zip')
    short.wait_for_function("document.querySelector('#status').classList.contains('saved')",timeout=180000)
    assert short.inner_text('#status .saved-path') == '\\'.join(['Desktop','11 박보장기 OBS','001','short','박보장기_제001문_숏폼.zip'])
    prefix='박보장기_제001문_숏폼'
    materials=['10초.mp4','힌트1.png','힌트2.png','정답.png','마무리.png']
    covers=['썸네일.'+ext for ext in ('jpg','png')]
    for i,filename in enumerate(materials):
        short.locator('.item').nth(i).locator('button').last.click()
        short.wait_for_function("document.querySelector('#status').classList.contains('saved')",timeout=180000)
        assert short.inner_text('#status .saved-path') == chr(92).join(
            ['Desktop','11 박보장기 OBS','001','short',filename])
    assert short.evaluate('window.pickCalls')==0
    # The folder contains both thumbnails in addition to the five ZIP members.
    saved=short.evaluate('''async zipName=>{
      const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('11 박보장기 OBS');
      const problem=await root.getDirectoryHandle('001');
      const dir=await problem.getDirectoryHandle('short');
      const files={}, misplaced=[];
      for await(const [name,handle] of dir.entries()){
        const file=await handle.getFile();
        files[name]={size:file.size};
        if(name===zipName){
          files[name].data=await new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(reader.result.split(',')[1]);
            reader.onerror=()=>reject(reader.error);
            reader.readAsDataURL(file);
          });
        }else{
          const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
          files[name].digest=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
        }
      }
      for await(const name of problem.keys())if(name.includes('숏폼'))misplaced.push(name);
      return {files,misplaced};
    }''',prefix+'.zip')
    files=saved['files']
    assert not saved['misplaced'], saved['misplaced']
    assert sorted(files)==sorted(materials+covers+[prefix+'.zip']), sorted(files)
    assert all(item['size']>0 for item in files.values())
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(files[prefix+'.zip']['data']))) as archive:
        assert archive.namelist()==materials and archive.testzip() is None
        for name in materials:
            assert files[name]['digest']==hashlib.sha256(archive.read(name)).hexdigest(), name
    short.close()
    # Deleted directory: choose an alternative folder without regenerating video.
    tab.evaluate("async()=>{const r=await navigator.storage.getDirectory();await r.removeEntry('11 박보장기 OBS',{recursive:true});window.pickMode='alternate'}")
    tab.click('#zip')
    tab.wait_for_function("document.querySelector('#status').classList.contains('saved')",timeout=180000)
    assert tab.inner_text('#status .saved-path') == '\\'.join(['다른 폴더','001','박보장기_제001문_롱폼.zip'])
    assert tab.evaluate('window.pickCalls')==1
    tab.close()
    page.evaluate("localStorage.removeItem('test:folder-picker')")


with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    context = browser.new_context(accept_downloads=True)
    context.add_init_script("""(()=>{
      // Existing download tests exercise the unsupported-browser fallback.
      let folderTest;try{folderTest=localStorage.getItem('test:folder-picker')}catch{return}
      if(folderTest!=='1'){
        Object.defineProperty(window,'showDirectoryPicker',{value:undefined,configurable:true});
        return;
      }
      window.pickCalls=0;window.pickMode='default';
      window.showDirectoryPicker=async options=>{
        window.pickCalls++;
        if(options.startIn!=='desktop'||options.mode!=='readwrite')throw Error('picker options');
        if(window.pickMode==='cancel')throw new DOMException('cancel','AbortError');
        const root=await navigator.storage.getDirectory();
        return root.getDirectoryHandle(window.pickMode==='alternate'?'다른 폴더':'11 박보장기 OBS',{create:true});
      };
    })()""")
    errors = []
    context.on('page', lambda tab: tab.on('pageerror', lambda error: errors.append(str(error))))
    context.route('**/api/**', api)
    page = context.new_page()
    page.goto(f'http://127.0.0.1:{server.server_port}/admin')
    page.fill('#keyField', 'test-only')
    page.click('#loginPane button')
    page.wait_for_selector('#commentAddress')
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
    assert page.locator('#hintUnitName').is_hidden()
    page.wait_for_function("Array.from(document.querySelectorAll('.stats strong img')).length===3 && Array.from(document.querySelectorAll('.stats strong img')).every(i=>i.complete&&i.naturalWidth===110)")
    assert page.locator('.stats strong img').evaluate_all(
        '(els)=>els.every(el=>el.width===26 && el.height===26 && el.alt==="한" && el.src.endsWith("/han-king.png"))')
    assert page.locator('.stats').bounding_box()['height'] == page.locator('#fenRow').bounding_box()['height'] == 47
    assert page.is_enabled('#copyLink') and page.input_value('#outLink').endswith('/play?id=001')
    assert page.locator('#commentAddress label').inner_text()=='놓아보기(고정댓글주소)'
    for width,height in [(1440,1000),(820,900),(390,844),(320,667)]:
        page.set_viewport_size({'width':width,'height':height})
        label=page.locator('#commentAddress label').bounding_box()
        icon=page.locator('#openComment').bounding_box()
        mode=page.locator('#addressMode').bounding_box()
        wrap=page.locator('#commentAddress').bounding_box()
        assert label['x']+label['width']<=icon['x']+1 and icon['x']+icon['width']<=mode['x']+1
        assert abs(label['y']+label['height']/2-(mode['y']+mode['height']/2))<2
        assert mode['x']+mode['width']<=wrap['x']+wrap['width']+1
        if width==1440:
            assert abs(mode['x']-(icon['x']+icon['width'])-26)<1.5
    page.set_viewport_size({'width':1440,'height':1000})
    page.click('#addressMode')
    page.wait_for_function("document.querySelector('#outLink').value.includes('?key=')")
    assert page.get_attribute('#openComment','href').endswith('?key='+'a'*32)
    assert page.locator('#addressMode').inner_text()=='고정주소'
    page.click('#addressMode')
    assert page.input_value('#outLink').endswith('/play?id=001')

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
    assert page.locator('#hintOptions button').evaluate_all(
        '(els)=>els.every(el=>el.dataset.piece ? el.textContent==="" && !!el.getAttribute("aria-label") : el.textContent==="미설정")')
    page.wait_for_function("Array.from(document.querySelectorAll('#hintOptions img')).every(i=>i.complete&&i.naturalWidth===120)")
    assert page.locator('#hintOptions img').evaluate_all(
        '(els)=>els.every(el=>el.width===32 && el.height===32 && el.naturalWidth===120)')
    page.keyboard.press('Escape')
    assert page.locator('#hintOptions').is_hidden()
    page.click('#hintPickerButton')
    page.click('#hintOptions [data-piece="r"]')
    assert page.input_value('#hintUnit') == 'r'
    assert page.locator('#hintUnitName').is_hidden()
    assert page.locator('#hintOptions').is_hidden()
    verify_short_layout(page)
    for layout in ['long', 'short']:
        verify(page, layout)
    verify_folder(page)
    browser.close()
    server.shutdown()
    assert not errors, errors
    print('PASS')
