"""Exercise the generated demo only. No BLE or device network requests."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

html = (Path(__file__).parent / 'generated/demo.html').read_text()
origin = 'http://127.0.0.1:8899/'
polar, garmin = 'A0:9E:1A:11:22:33', 'D4:36:39:44:55:66'
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width in (1133, 390):
        page = browser.new_page(viewport={'width': width, 'height': 850}, has_touch=True)
        page.set_default_timeout(8000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route('**/*', lambda r: r.fulfill(body=html, content_type='text/html') if r.request.url == origin else r.abort())
        def settings():
            page.goto(origin, wait_until='domcontentloaded')
            page.add_style_tag(content='#demo-banner,#demo-banner *{pointer-events:none!important}')
            page.locator('#vtabs [data-v=set]').click()
            tab = page.locator('.ds-tab[data-id=profile]')
            if not tab.is_visible() and page.locator('.ds-drawer-trigger').is_visible():
                page.locator('.ds-drawer-trigger').click()
            tab.click()
        settings()
        cards = page.locator('.profile-card[data-profile-id]')
        expect(cards.first.locator('button')).to_be_enabled(timeout=13000)
        dialog = page.locator('.profile-editor')
        def edit(index):
            page.locator(f'.profile-card[data-profile-id="{ids[index]}"] button').click()
            return dialog.locator('[name=hr_monitor_mac]')
        def store():
            return page.evaluate("async()=> (await fetch('/api/profiles')).json()")
        def save():
            dialog.locator('.profile-save').click()
            expect(dialog).to_be_hidden()
            expect(cards.first.locator('button')).to_be_enabled(timeout=12000)
        expect(cards.nth(1)).to_be_visible()
        ids = [card.get_attribute('data-profile-id') for card in cards.all()[:2]]
        names = [x['name'] for id in ids for x in store()['items'] if x['id'] == id]
        field = edit(0)
        expect(field).to_have_value('')
        dialog.locator('.profile-monitor-scan').click()
        expect(field.locator(f'option[value="{polar}"]')).to_have_count(1, timeout=8000)
        field.select_option(polar)
        assert all(not x['hr_monitor_mac'] for x in store()['items'])
        save()
        field = edit(1)
        field.select_option(garmin)
        save()
        expect(page.locator('#profile-select')).to_be_enabled()
        page.locator('#profile-select').click()
        page.locator('#profile-menu [role=menuitemradio]').filter(has_text=names[1]).click()
        expect(page.locator('#profile-select')).to_be_enabled(timeout=12000)
        assert store()['active'] == ids[1]
        settings()
        for index, mac in enumerate((polar, garmin)):
            expect(edit(index)).to_have_value(mac)
            if index == 1:
                field = dialog.locator('[name=hr_monitor_mac]')
                dialog.locator('.profile-monitor-scan').click()
                expect(field.locator(f'option[value="{polar}"]')).to_have_count(1, timeout=8000)
                field.select_option(polar)
                save()
            else:
                dialog.locator('.profile-close').click()
        assert {x['hr_monitor_mac'] for x in store()['items'] if x['id'] in ids} == {polar}
        field = edit(1)
        field.select_option('')
        save()
        assert {x['id']: x['hr_monitor_mac'] for x in store()['items'] if x['id'] in ids} == {ids[0]: polar, ids[1]: ''}
        assert not errors, errors
        print(f'PASS {width}px: scan, distinct/shared monitors, profile switch, reload, restore shared', flush=True)
        page.close()
    browser.close()
