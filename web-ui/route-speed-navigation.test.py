"""Exercise the visible route speed editor without calling its internals."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

html = (Path(__file__).resolve().parent / 'generated/demo.html').read_text()
origin = 'http://127.0.0.1:8999/'
viewports = [(1133, 744, True, True), (1024, 768, True, True),
             (744, 1133, True, False), (390, 844, True, False),
             (844, 390, True, False), (1280, 800, False, False)]

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox'])
    for w, h, touch, centered in viewports:
        page = browser.new_page(viewport={'width': w, 'height': h},
                                has_touch=touch, is_mobile=touch, reduced_motion='reduce')
        page.route('**/*', lambda r: r.fulfill(body=html, content_type='text/html')
                   if r.request.url == origin else r.abort())
        page.goto(origin, wait_until='domcontentloaded')
        page.add_style_tag(content='#demo-banner, #demo-banner * {pointer-events:none !important}')
        page.locator('#vtabs button[data-v=prog]').click()
        page.locator('#tiles button').filter(has=page.get_by_role('heading', name='Маршруты', exact=True)).click()
        page.locator('#proglist [data-v29route]').first.click()
        preview = page.locator('#plancards').get_by_role('button', name='Скорость')
        if centered:  # Landscape iPad: preview is read-only; edits follow Choose.
            expect(preview).to_be_hidden()
            page.locator('#pgo').click()
            expect(page.locator('#pane-train')).to_be_visible()
            card = page.locator('#cards').get_by_role('button', name='Скорость')
        else:
            expect(preview).to_be_visible()
            card = preview
        sheet = page.get_by_role('dialog').filter(has=page.locator('.route-speed-zones, .wc-modes'))
        def open_speed():
            card.click()
            sheet.wait_for()
            assert sheet.evaluate('''(m,center)=>{const r=m.getBoundingClientRect(),o=m.parentElement.getBoundingClientRect();
              const a=getComputedStyle(m.parentElement);
              return a.zIndex==='2100' && Math.abs(r.x+r.width/2-innerWidth/2)<2 &&
                (center ? a.alignItems==='center' && Math.abs(r.y+r.height/2-innerHeight/2)<2 :
                          a.alignItems==='flex-end' && Math.abs(r.bottom-o.bottom)<2)}''', centered)
        open_speed()
        modes = sheet.locator('.wc-modes button')
        assert modes.nth(0).get_attribute('aria-pressed') == 'true'
        modes.nth(1).click()
        zones = sheet.locator('.route-speed-zones button')
        assert [x.splitlines()[0] for x in zones.all_inner_texts()] == ['Z1','Z2','Z3','Z4','Z5']
        for k in range(5):
            zones.nth(k).click()
            assert zones.nth(k).get_attribute('aria-pressed') == 'true'
        sheet.locator('.ok').click()
        open_speed()
        assert zones.nth(4).get_attribute('aria-pressed') == 'true'
        modes.nth(0).click()
        sheet.locator('.cancel').click()
        open_speed()
        assert zones.nth(4).get_attribute('aria-pressed') == 'true'
        modes.nth(0).click()
        sheet.locator('.ok').click()
        open_speed()
        assert modes.nth(0).get_attribute('aria-pressed') == 'true'
        assert zones.count() == 0
        sheet.locator('.cancel').click()
        print(f'PASS user navigation, Z1–Z5, save/cancel/manual: {w}×{h}', flush=True)
        page.close()
    browser.close()
