"""Public and portal consent layout and persistence, no real login required."""
import os
from playwright.sync_api import sync_playwright
base=os.environ.get('TEST_ORIGIN','http://localhost:3811')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in (320,390,1280):
        pg=browser.new_page(viewport={'width':width,'height':800})
        pg.goto(base+'/')
        banner=pg.locator('.rdl-privacy')
        banner.wait_for()
        assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        assert banner.bounding_box()['width']<=width
        pg.locator('[data-privacy=custom]').click()
        pg.locator('[name=diagnostics]').uncheck()
        pg.locator('[data-privacy=save]').click()
        assert pg.evaluate('window.RDLPrivacy.diagnostics()') is False
        pg.reload()
        assert banner.count()==0
        pg.locator('[data-cookie-settings]').first.click()
        pg.locator('[name=diagnostics]').check()
        pg.locator('[data-privacy=save]').click()
        assert pg.evaluate('window.RDLPrivacy.diagnostics()') is True
        pg.goto(base+'/privacy.html')
        assert pg.evaluate('window.RDLPrivacy.diagnostics()') is True
        assert pg.locator('h1').inner_text()=='Privacy & cookie policy'
        assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        pg.goto(base+'/portal/preview.html')
        assert pg.evaluate('window.RDLPrivacy.diagnostics()') is True
        assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        pg.close()
        print(f'{width}px: consent, policy, portal layout OK')
    browser.close()
