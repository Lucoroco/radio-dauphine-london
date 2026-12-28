"""Simulate upcoming => LIVE => ended, no real requests or writes."""
import datetime, json, os, subprocess
from playwright.sync_api import sync_playwright
now=datetime.datetime(2026,12,28,21,59,tzinfo=datetime.timezone.utc)
dt=lambda m:(now+datetime.timedelta(minutes=m)).isoformat()
data=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {sampleWorkspace} from './portal/demo-data.js'; console.log(JSON.stringify(sampleWorkspace(false)))"]))
data['user'].update(profile_completed=True,must_change_password=False)
data['live_sessions']=[dict(id=111,owner=data['user']['id'],starts=dt(1),ends=dt(61),title='Recording',checked_in=None,checked_out=None,closed_at=None)]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
 for width,zone in [(390,'Europe/Paris'),(1280,'Europe/London')]:
  pg=browser.new_page(viewport={'width':width,'height':820},timezone_id=zone)
  pg.clock.install(time=now)
  pg.add_init_script("localStorage.setItem('rdl-privacy-v1',JSON.stringify({version:1,diagnostics:false}))")
  pg.route('**/api/portal*',lambda route:route.fulfill(json=data if route.request.method=='GET' else {}))
  pg.goto('http://localhost:3811/dashboard')
  banner=pg.locator('#studio-live')
  banner.get_by_text('UPCOMING',exact=False).wait_for()
  assert not banner.get_by_role('button',name='Check-in').count()
  assert ('your device time' in banner.inner_text())==(zone=='Europe/Paris')
  pg.clock.fast_forward(70000)
  banner.get_by_text('LIVE ·',exact=False).wait_for()
  assert banner.get_by_role('button',name='Check-in').is_visible()
  assert banner.get_by_role('button',name='Report').is_visible()
  assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
  pg.clock.fast_forward(3600000)
  pg.wait_for_function("document.querySelector('#studio-live')?.innerHTML === ''")
  print(f'{width}px {zone}: upcoming, automatic LIVE, end verified')
  pg.close()
 browser.close()
