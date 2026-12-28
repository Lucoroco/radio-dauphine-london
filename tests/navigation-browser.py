"""Portal navigation and authentication regression; all API traffic is mocked.
Run with scripts/dev.mjs (no database or real account required).
Optional RDL_BASELINE provides the prior app.js for a controlled comparison.
"""
import json, os, subprocess, time, statistics
from pathlib import Path
from playwright.sync_api import sync_playwright

base=os.environ.get('TEST_ORIGIN','http://localhost:3811')
old=os.environ.get('RDL_BASELINE')
cwd=Path(__file__).resolve().parents[1]
fixture=json.loads(subprocess.check_output(['node','--input-type=module','-e',
  "import {sampleWorkspace} from './portal/demo-data.js'; console.log(JSON.stringify([sampleWorkspace(false),sampleWorkspace(true)]))"],cwd=cwd))
pages={'bookings':'RDL calendar','equipment':'Equipment','appointments':'Appointments','requests':'Requests','notifications':'Notifications','resources':'Resources','admin':'Members','settings':'Portal settings','dashboard':'Welcome back'}

def click(pg,k,width):
    if width<980:
        pg.locator('header [data-act=menu]').click()
    start=time.monotonic()
    pg.locator(f'aside a[href="/{k}"]').click()
    pg.locator('main h1').filter(has_text=pages[k]).wait_for()
    return (time.monotonic()-start)*1000

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    for baseline in ([True,False] if old else [False]):
        for width in (390,1280):
            for member in (False,True):
                pg=browser.new_page(viewport={'width':width,'height':900})
                pg.set_default_timeout(6000)
                data=dict(fixture[int(member)])
                data.pop('demo',None)
                data['requests']=[]  # Calendar offers are exercised separately
                data['user']={**data['user'],'profile_completed':True}
                data['resources']={'drive':None,'boardDrive':None,'calendar':None}
                calls=[]; errors=[]; documents=[]; mode={'expired':False}
                def mock(route):
                    calls.append(route.request.method)
                    assert route.request.method=='GET', 'Unexpected mutation'
                    time.sleep(.45)
                    route.fulfill(status=401 if mode['expired'] else 200,content_type='application/json',body=json.dumps({'error':'Sign in to continue.'} if mode['expired'] else data))
                pg.route('**/api/portal',mock)
                if baseline:
                    pg.route('**/portal/app.js',lambda route:route.fulfill(content_type='application/javascript',body=Path(old).read_text()))
                pg.on('pageerror',lambda e:errors.append(str(e)))
                pg.on('request',lambda r:documents.append(r.url) if r.is_navigation_request() else None)
                pg.goto(base+'/dashboard')
                pg.locator('main h1').filter(has_text='Welcome back').wait_for()
                pg.evaluate("window.originalHeader=document.querySelector('header');window.originalSidebar=document.querySelector('aside')")
                if not baseline:
                    if width>=981:
                        # Make the content deliberately taller, independently of fixture data.
                        pg.evaluate("const spacer=document.createElement('div');spacer.style.height='1800px';document.querySelector('.workspace main').append(spacer);document.querySelector('.workspace main').scrollTop=450")
                        sidebar=pg.locator('aside').bounding_box()
                        assert pg.locator('.workspace main').evaluate('(m)=>m.scrollTop')>0
                        assert pg.evaluate('window.scrollY')==0
                        click(pg,'equipment',width)
                        assert pg.locator('aside').bounding_box()==sidebar
                        assert pg.locator('.workspace main').evaluate('(m)=>m.scrollTop')==0
                        click(pg,'dashboard',width)
                    elif member:
                        pg.locator('header [data-act=menu]').click()
                        assert pg.locator('aside').evaluate('(a)=>a.scrollHeight<=a.clientHeight+1')
                        pg.locator('header [data-act=menu]').click()
                        pg.wait_for_function("!history.state?.portalMenu")
                times=[]
                for k in ['bookings','equipment','appointments','requests','notifications','resources']+([] if member else ['admin','settings'])+['dashboard']:
                    times.append(click(pg,k,width))
                    if not baseline:
                        assert pg.evaluate("document.querySelector('header')===window.originalHeader && document.querySelector('aside')===window.originalSidebar")
                        assert pg.locator('aside a[aria-current=page]').get_attribute('href')=='/'+k
                        assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth')
                if not baseline:
                    assert 1<len(calls)<=len(times)+3,(calls,width,member)
                    assert len(documents)==1,documents
                    pg.go_back();pg.locator('main h1').filter(has_text='Resources' if member else 'Portal settings').wait_for()
                    pg.go_forward();pg.locator('main h1').filter(has_text='Welcome back').wait_for()
                    assert all(c=="GET" for c in calls)
                    if member:
                        # Simulate the session being revoked on the next stale revalidation.
                        mode['expired']=True
                        pg.evaluate("const oldNow=Date.now;Date.now=()=>oldNow()+11000;window.dispatchEvent(new Event('focus'))")
                        pg.get_by_role('heading',name='Member login').wait_for()
                        assert pg.locator('.workspace').count()==0
                    else:
                        # Check that a freshly revoked president role clears the privileged view.
                        click(pg,'admin',width)
                        data['user']={**data['user'],'president':False,'roles':['Team Member']}
                        data['members']=[];data['activity']=[]
                        pg.evaluate("const oldNow=Date.now;Date.now=()=>oldNow()+11000;window.dispatchEvent(new Event('focus'))")
                        pg.locator('main h1').filter(has_text='Welcome back').wait_for()
                        assert pg.locator('aside a[href="/admin"]').count()==0
                assert not errors,errors
                print(f"{'BEFORE' if baseline else 'AFTER'} {width}px {'member' if member else 'president'} median {statistics.median(times):.0f}ms; navigation GETs={len(calls)-1}",flush=True)
                pg.close()
    browser.close()
