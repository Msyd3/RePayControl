import test from 'node:test';
import assert from 'node:assert/strict';
import { pocSnapshot } from '../src/poc-snapshot.mjs';

test('WhatsApp snapshots preserve all-time request semantics and mask phones before leaving the server',async()=>{
 let auth;
 const result=await pocSnapshot({POC_API_ORIGIN:'https://poc.test',POC_ANALYTICS_PASSWORD:'mock-snapshot-test'},async(url,options)=>{auth=options.headers.Authorization;return {ok:true,json:async()=>({users:1,conversations:2,transfers:3,totalAmounts:150,averageAmounts:50,averageOperations:3,userList:[{name:'Example',mobile:'966501234567',operations:3,conversations:2,averageOperations:1.5}],unexpectedSecret:'must not leak'})};});
 assert.equal(auth,'Bearer mock-snapshot-test');assert.equal(result.scope,'all_time');assert.equal(result.metrics.transferRequests,3);assert.equal(result.users[0].mobile,'050 XXXX 4567');assert.equal(result.users[0].registeredAt,null);assert.equal(result.metrics.totalRequestedAmount,undefined);assert.ok(!JSON.stringify(result).includes('966501234567'));assert.ok(!JSON.stringify(result).includes('must not leak'));assert.equal(result.metrics.successes,undefined);assert.equal(result.metrics.revenue,undefined);
});
test('upstream authorization errors do not reveal bodies or manufacture zero counts',async()=>{
 const result=await pocSnapshot({POC_API_ORIGIN:'https://poc.test',POC_ANALYTICS_PASSWORD:'mock-error-test'},async()=>({ok:false,status:401,json:async()=>({password:'do not leak'})}));
 assert.equal(result.state,'error');assert.equal(result.metrics,undefined);assert.ok(!JSON.stringify(result).includes('do not leak'));
});

test('OS preserves only canonical UUIDv4 account IDs, never infers one from a number or waitlist',async()=>{
 const id='b9758e12-cb31-4fb9-9edb-bb7d8687c278';
 const result=await pocSnapshot({POC_API_ORIGIN:'https://poc.test',POC_ANALYTICS_PASSWORD:'mock-id-test'},async()=>({ok:true,json:async()=>({users:3,conversations:3,transfers:0,averageOperations:0,userList:[{userId:id,publicId:'A1B2C3D4E5',name:'Account A',mobile:'966501234567',waitlistNumber:1},{userId:'966501234568',publicId:'966501234568',name:'Account B',mobile:'966501234568',waitlistNumber:2},{name:'Account C',mobile:'966501234569',waitlistNumber:3}]})}));
 assert.equal(result.users[0].userId,id);
 assert.equal(result.users[0].publicId,"A1B2C3D4E5");
 assert.equal(result.users[1].publicId,null);
 assert.equal(result.users[1].userId,null);assert.equal(result.users[2].userId,null);
 assert.equal(result.users[0].waitlistNumber,1);
 assert.ok(!JSON.stringify(result).includes('966501234567'));
});


test('no analytics request is made without an explicit gateway origin',async()=>{
 let called=false;
 const result=await pocSnapshot({POC_ANALYTICS_PASSWORD:'legacy-only'},async()=>{called=true;throw Error('unexpected fetch');});
 assert.equal(result.state,'not_configured');assert.equal(called,false);
});
test('dedicated analytics token authenticates; memoji only from wallet',async()=>{
 const env={POC_API_ORIGIN:'https://poc.test',POC_ANALYTICS_PASSWORD:'legacy-avatar-key'};
 const payload={users:1,conversations:1,transfers:0,averageOperations:0,userList:[{waitlistNumber:1,userNumber:7,name:'Example',email:'A@Example.com',avatarId:'remoji-04'}]};
 const original=await pocSnapshot(env,async()=>({ok:true,json:async()=>payload}));
 const result=await pocSnapshot({...env,POC_ANALYTICS_TOKEN:'new-strong-token'},async(url,opts)=>{assert.equal(opts.headers.Authorization,'Bearer new-strong-token');return {ok:true,json:async()=>payload};});
 assert.equal(result.state,'connected');assert.equal(result.users[0].avatarId,'remoji-04');assert.equal(result.users[0].email,'a@example.com');assert.equal(result.users[0].userNumber,7);
});
