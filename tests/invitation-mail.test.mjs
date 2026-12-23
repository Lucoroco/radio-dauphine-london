import test from 'node:test';
import assert from 'node:assert/strict';
import {sendInvitation} from '../server/delivery.mjs';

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
