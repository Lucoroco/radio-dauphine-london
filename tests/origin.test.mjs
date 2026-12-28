import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalPortalOrigin,requestPortalOrigin,PREVIEW_PORTAL_ORIGIN} from '../server/origin.mjs';
import {dashboardLink} from '../server/delivery.mjs';
import {change} from '../server/portal.mjs';
import {digest} from '../server/db.mjs';
const preview={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'portal-preview',VERCEL_BRANCH_URL:'rdl-branch.vercel.app',VERCEL_URL:'rdl-build.vercel.app',PORTAL_ORIGIN:'https://old.example'};
test('all preview member links use the custom domain while security checks remain host-specific',()=>{
  assert.equal(canonicalPortalOrigin(preview),'https://rdl-dauphine.co.uk');
  assert.equal(dashboardLink(preview),PREVIEW_PORTAL_ORIGIN+'/dashboard');
  for(const host of ['rdl-branch.vercel.app','rdl-build.vercel.app','rdl-dauphine.co.uk','www.rdl-dauphine.co.uk'])assert.equal(requestPortalOrigin(host,preview),'https://'+host);
  assert.equal(requestPortalOrigin('untrusted.example',preview),undefined);
  const production={VERCEL_ENV:'production',PORTAL_ORIGIN:'https://rdl-dauphine.com'};
  assert.equal(canonicalPortalOrigin(production),production.PORTAL_ORIGIN);
  assert.equal(dashboardLink(production),production.PORTAL_ORIGIN+'/dashboard');
  assert.equal(canonicalPortalOrigin({PORTAL_ORIGIN:'http://localhost:3000'}),'http://localhost:3000');
});
test('new invitations and password resets use the canonical link, even when generated via Vercel',async()=>{
  for(const status of ['Directory','Active']){
    const profile={id:7,email:'example@example.invalid',roles:['Member'],status};
    const db={one:async()=>profile,all:async()=>{}};
    const result=await change(db,{id:1,president:true},{action:'invite',id:7},'https://rdl-branch.vercel.app','test',canonicalPortalOrigin(preview));
    assert.match(result.link,/^https:\/\/rdl-dauphine\.co\.uk\/login#invite=[a-f0-9]{64}$/);
    assert.equal(result.reset,status==='Active');
    assert.equal(result.recipient,profile.email);
  }
});
test('canonical invitation can be sent from a Vercel session, while foreign links are rejected',async()=>{
  const key=process.env.RESEND_API_KEY, from=process.env.MAIL_FROM;
  process.env.RESEND_API_KEY='test';process.env.MAIL_FROM='test@example.invalid';
  try{
    const code='a'.repeat(64), invite=PREVIEW_PORTAL_ORIGIN+'/login#invite='+code;
    const profile={id:7,email:'example@example.invalid',status:'Invited',invite_hash:digest(code),invite_until:new Date(Date.now()+60000)};
    const db={one:async()=>profile,all:async()=>assert.fail('Must not write invitation secrets')};
    const data={action:'sendInvite',id:7,recipient:profile.email,subject:'Activation',text:'Activate: '+invite,invite};
    const run=d=>change(db,{id:1,president:true},d,'https://rdl-branch.vercel.app','test',canonicalPortalOrigin(preview));
    assert.equal((await run(data)).invite,invite);
    await assert.rejects(run({...data,invite:invite.replace(PREVIEW_PORTAL_ORIGIN,'https://other.example')}),e=>e.status===400);
  }finally{
    if(key===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=key;
    if(from===undefined)delete process.env.MAIL_FROM;else process.env.MAIL_FROM=from;
  }
});
