"""Live banner and president history with mocked authenticated API; no real bookings."""
import json,subprocess,datetime,os
from playwright.sync_api import sync_playwright
now=datetime.datetime.now(datetime.timezone.utc)
dt=lambda m:(now+datetime.timedelta(minutes=m)).isoformat()
fixture=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {sampleWorkspace} from './portal/demo-data.js'; console.log(JSON.stringify(sampleWorkspace(false)))"]))
fixture['user']['profile_completed']=True
fixture['requests']=[]
fixture['live_sessions']=[dict(id=111,owner=fixture['user']['id'],starts=dt(-30),ends=dt(42),title='Demo recording',checked_in=None,checked_out=None)]
fixture['user']['profile_completed']=True
fixture['user']['must_change_password']=False
fixture['excluded_members']=[]
record=dict(id=111,owner=fixture['user']['id'],title='Demo recording',status='Confirmed',requester=fixture['user']['name'],scheduled_start=dt(-30),scheduled_end=dt(42),attendance=[],expected=[],reports=[])
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [390,1280]:
  page=browser.new_page(viewport={'width':width,'height':820})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  calls=[]
  def api(route):
   if route.request.method=='GET':return route.fulfill(json=fixture)
   data=route.request.post_data_json;calls.append(data)
   if data['action']=='studioCheckin':fixture['live_sessions'][0]['checked_in']=dt(0);return route.fulfill(json={'message':'Check-in recorded.'})
   if data['action']=='studioHistory':return route.fulfill(json={'bookings':[record]})
   if data['action']=='studioReport':return route.fulfill(json={'message':'Report submitted.'})
   return route.fulfill(json={})
  page.route('**/api/portal*',api)
  page.goto('http://localhost:3811/dashboard')
  page.get_by_text('LIVE ·',exact=False).wait_for()
  page.get_by_role('button',name='Check-in',exact=True).click()
  page.get_by_role('button',name='Check-out',exact=True).wait_for()
  page.get_by_role('button',name='Report',exact=True).click()
  page.locator('textarea[name=description]').fill('Microphone loose')
  page.get_by_role('button',name='Submit report').click()
  page.locator('dialog').wait_for(state='hidden')
  assert any(c['action']=='studioReport' and c['description']=='Microphone loose' for c in calls)
  page.goto('http://localhost:3811/analytics')
  page.get_by_role('heading',name='Studio attendance & incident history').wait_for()
  page.get_by_text('Demo recording',exact=True).last.wait_for()
  page.locator('.studio-filters summary').click()
  page.locator('[name=studioMemberFilter]').first.check()
  page.wait_for_timeout(200)
  assert 'member=' in page.get_by_role('link',name='Export PDF').get_attribute('href')
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
  assert not errors,errors
  page.close()
  fixture['live_sessions'][0]['checked_in']=None
 browser.close()
print('Studio mobile + desktop browser checks passed.')
