import test from 'node:test';
import assert from 'node:assert/strict';
import {sendInvitation,brandedEmail} from '../server/delivery.mjs';
import {manageMember} from '../server/members.mjs';
import {digest} from '../server/db.mjs';

test('invitation delivery is optional and never contacts the network during tests',async t=>{
  const originalKey=process.env.RESEND_API_KEY,originalFrom=process.env.MAIL_FROM,originalFetch=globalThis.fetch;
  try {
    delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM;
    const link='https://preview.example.invalid/login#invite=fake-local-test-link';
    globalThis.fetch=async()=>{assert.fail('Unconfigured delivery must not call fetch');};
    assert.equal(await sendInvitation('member@example.invalid',link),false);
    process.env.RESEND_API_KEY='test-only';
    process.env.MAIL_FROM='Radio Dauphine London <rdl@example.invalid>';
    let sent;
    globalThis.fetch=async(url,options)=>{
      assert.equal(url,'https://api.resend.com/emails');
      sent=JSON.parse(options.body);return {ok:true};
    };
    assert.equal(await sendInvitation('member@example.invalid',link),true);
    assert.deepEqual(sent.to,['member@example.invalid']);
    assert.ok(sent.text.includes(link));
    const draft={subject:'Your RDL access',text:'Hi! '+link};
    assert.equal(await sendInvitation('member@example.invalid',link,draft),true);
    assert.equal(sent.subject,draft.subject);
    assert.equal(sent.text,draft.text);
    assert.ok(sent.html.includes('https://rdl-dauphine.com/rdl-social.png'));
    assert.ok(sent.html.includes('href="'+link+'"'));
    globalThis.fetch=async()=>({ok:false});
    assert.equal(await sendInvitation('member@example.invalid',link),false);
    globalThis.fetch=async()=>{throw Error('Mock failure');};
    assert.equal(await sendInvitation('member@example.invalid',link),false);
  } finally {
    globalThis.fetch=originalFetch;
    if(originalKey===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=originalKey;
    if(originalFrom===undefined)delete process.env.MAIL_FROM;else process.env.MAIL_FROM=originalFrom;
  }
});

// The real send endpoint validates the current invitation against the member record.
test('only the president can send an editable valid invitation to its original recipient',async()=>{
  const key=process.env.RESEND_API_KEY, from=process.env.MAIL_FROM;
  process.env.RESEND_API_KEY='test';process.env.MAIL_FROM='test@example.invalid';
  try {
    const code='a'.repeat(64), origin='https://preview.example.invalid', invite=origin+'/login#invite='+code;
    const person={id:7,email:'member@example.invalid',status:'Invited',invite_hash:digest(code),invite_until:new Date(Date.now()+60000)};
    const db={one:async()=>person,all:async()=>{assert.fail('Private invitation content must not be stored');}};
    const data={action:'sendInvite',id:7,recipient:person.email,subject:'Hello',text:'Welcome '+invite,invite};
    const run=(overrides={},user={president:true})=>manageMember(db,user,{...data,...overrides},origin);
    assert.equal((await run()).text,data.text);
    await assert.rejects(run({}, {president:false}),e=>e.status===403);
    await assert.rejects(run({recipient:'other@example.invalid'}),e=>e.status===409);
    await assert.rejects(run({text:'missing link'}),e=>e.status===400);
    person.invite_until=new Date(0);
    await assert.rejects(run(),e=>e.status===409);
  } finally {
    if(key===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=key;
    if(from===undefined)delete process.env.MAIL_FROM;else process.env.MAIL_FROM=from;
  }
});

test('branded email escapes edited draft text and keeps HTTPS links clickable',()=>{
  const html=brandedEmail('<script>alert(1)</script>\nhttps://example.invalid/path?x=1&y=2');
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('href="https://example.invalid/path?x=1&amp;y=2"'));
  assert.ok(html.includes('alt="Radio Dauphine London"'));
});
