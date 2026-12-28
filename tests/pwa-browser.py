"""Install UI on Android/iPhone emulation. No real user accounts or pushes."""
import os
from playwright.sync_api import sync_playwright
base=os.environ.get('TEST_ORIGIN','http://localhost:3811')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/usr/bin/chromium'), args=['--no-sandbox','--disable-dev-shm-usage'])
    for device in ('Pixel 7','iPhone 13'):
        ctx=browser.new_context(**pw.devices[device],reduced_motion='reduce')
        pg=ctx.new_page()
        pg.goto(base+'/')
        pg.locator('.rdl-pwa-card').wait_for(timeout=7000)
        assert pg.evaluate("document.querySelector('link[rel=manifest]').href.endsWith('/portal/manifest.webmanifest') && document.querySelector('link[rel=manifest]').crossOrigin === 'use-credentials'")
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        assert pg.locator('.rdl-pwa-card').bounding_box()['y']>=0
        # Simulate the native Android install event; iOS always shows manual instructions.
        if device=='Pixel 7':
            pg.evaluate("""() => {window.prompted=false; const e=new Event('beforeinstallprompt',{cancelable:true});
                e.prompt=async()=>{window.prompted=true};e.userChoice=Promise.resolve({outcome:'accepted'});window.dispatchEvent(e)}""")
            pg.get_by_role('button',name='Install RDL App').click()
            assert pg.evaluate('window.prompted')
            pg.evaluate("window.dispatchEvent(new Event('appinstalled'))")
        else:
            pg.get_by_role('button',name='How to install on iPhone').click()
            assert pg.get_by_text('Select Add to Home Screen.').is_visible()
            pg.get_by_role('button',name='Maybe later').click()
        pg.locator('.rdl-pwa-card').wait_for(state='detached')
        pg.reload()
        pg.wait_for_timeout(2200)
        assert pg.locator('.rdl-pwa-card').count()==0
        assert pg.evaluate("navigator.serviceWorker.getRegistration('/').then(r=>Boolean(r))")
        print(device, 'install UI / dismiss / SW registration passed')
        ctx.close()
    pg=browser.new_page(viewport={'width':1400,'height':900})
    pg.goto(base+'/')
    pg.wait_for_timeout(2200)
    assert pg.locator('.rdl-pwa-card').count()==0
    print('Desktop: no install banner')
    browser.close()
