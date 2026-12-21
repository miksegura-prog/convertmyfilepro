import assert from 'node:assert/strict';
import { handleFeedback } from '../src/lib/feedback.ts';
const origin='https://convertmyfilepro.com';
const url=origin+'/api/feedback';
const base={message:'Conversion stopped unexpectedly.',page:'/pdf-studio/edit',language:'en',consent:true};
const make=(body,headers={},method='POST')=>new Request(url,{method,headers:{Origin:origin,'Content-Type':'application/json',...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})});
const allow={limit: async()=>({success:true})};
const env={BREVO_API_KEY:'fake-test-key',FEEDBACK_RATE_LIMIT:allow,FEEDBACK_TOTAL_LIMIT:allow};
const originalFetch=globalThis.fetch;
let sent=[];
globalThis.fetch=async (url,options)=>{
  assert.equal(url,'https://api.brevo.com/v3/smtp/email');
  sent.push(JSON.parse(options.body));
  return new Response('{}',{status:201});
};
try {
  assert.equal((await handleFeedback(make(base),env)).status,200);
  assert.equal(sent[0].to[0].email,'info@convertmyfilepro.com');
  assert.equal(sent[0].attachment,undefined);
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR/EAAAAASUVORK5CYII=';
  assert.equal((await handleFeedback(make({...base,email:'tester@example.com',screenshot:{mime:'image/png',content:png}}),env)).status,200);
  assert.equal(sent[1].attachment[0].name,'screenshot.png');
  assert.equal(sent[1].replyTo.email,'tester@example.com');
  assert.equal((await handleFeedback(make({...base,consent:false}),env)).status,400);
  assert.equal((await handleFeedback(make({...base,screenshot:{mime:'image/png',content:btoa('not png')}}),env)).status,400);
  assert.equal((await handleFeedback(make({...base,page:'/foo?private=1'}),env)).status,400);
  assert.equal((await handleFeedback(make(base,{Origin:'https://elsewhere.test'}),env)).status,403);
  assert.equal((await handleFeedback(make(base,{},'GET'),env)).status,405);
  assert.equal((await handleFeedback(make(base),{})).status,503);
  assert.equal((await handleFeedback(make(base),{...env,FEEDBACK_RATE_LIMIT:{limit:async()=>({success:false})}})).status,429);
  assert.equal((await handleFeedback(make(base),{...env,FEEDBACK_TOTAL_LIMIT:{limit:async()=>({success:false})}})).status,429);
  assert.equal((await handleFeedback(make({...base,message:'a'.repeat(2200000)}),env)).status,413);
  assert.equal(sent.length,2);
  globalThis.fetch=async()=>new Response('{}',{status:500});
  assert.equal((await handleFeedback(make(base),env)).status,502);
  console.log('PASS: reports, screenshot and reply-to, consent, image, path, origin, methods, missing settings, rate limits, oversized body and delivery failures.');
} finally { globalThis.fetch=originalFetch; }
