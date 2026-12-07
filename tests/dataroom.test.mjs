import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createDataRoom} from '../src/dataroom.mjs';
import {createHmac} from 'node:crypto';
for (const storageMode of ['shared', 'dedicated', 'attached']) test(storageMode + ': password-protected admin bypasses NDA, investor accepts once, private PDF is isolated',async()=>{
 const objects=new Map();
 const env={DATAROOM_BUCKET_ID:'private-room-bucket',TAROUT_BUCKET_ID:'control-bucket',DATAROOM_ACCESS_KEY:'test',DATAROOM_SECRET_KEY:'test',DATAROOM_ENCRYPTION_KEY:'x'.repeat(40),DATAROOM_ADMIN_PASSWORD:'5555',DATAROOM_STORAGE_MODE:storageMode==='attached'?'shared':storageMode,TAROUT_ACCESS_KEY:'control',TAROUT_SECRET_KEY:'secret'};
 env.POC_ANALYTICS_PASSWORD='test-avatar-secret';
 const lookupKey=createHmac('sha256',env.POC_ANALYTICS_PASSWORD).update('repay-avatar-phone:966512345678').digest('hex');
 let linkedAvatar='remoji-09';
 const lookupAvatars=async keys=>keys.has(lookupKey)?new Map([[lookupKey,{name:'عضو مرتبط',avatarId:linkedAvatar}]]):new Map();
 if(storageMode==='attached'){
  delete env.TAROUT_ACCESS_KEY;
  delete env.TAROUT_SECRET_KEY;
  Object.assign(env,{STORAGE_ENDPOINT:'https://s3.example.com',STORAGE_BUCKET:'attached-bucket',STORAGE_ACCESS_KEY_ID:'attached-key',STORAGE_SECRET_ACCESS_KEY:'secret'});
 }
 const fetcher=async(url,options)=>{const k=String(url);const shared=storageMode==='shared';if(storageMode==='attached'){assert.ok(k.startsWith('https://s3.example.com/attached-bucket/dataroom/'));assert.match(options.headers.Authorization,/^AWS4-HMAC-SHA256 Credential=attached-key\//);}else{assert.ok(new URL(k).pathname.startsWith('/api/storage/gateway/'+(shared?'control-bucket':'private-room-bucket')+'/dataroom/'));assert.equal(options.headers.Authorization,shared?'Bearer control:secret':'Bearer test:test');}if(options.method==='DELETE'){objects.delete(k);return new Response(null,{status:204});}if(options.method==='PUT'){objects.set(k,Buffer.from(options.body));return new Response('');}return objects.has(k)?new Response(objects.get(k)):new Response('',{status:404});};
 const pdfPreview=async(bytes,page)=>{
  assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  return page===null?3:Buffer.from('mock-rendered-page');
 };
 let conversions=0;
 const convertOffice=async(bytes,extension)=>{
  assert.equal(bytes.toString(),'Office fixture');
  assert.ok(['.docx','.xlsx','.pptx'].includes(extension));
  conversions++;
  return Buffer.from('%PDF-converted');
 };
 let handle=createDataRoom(env,fetcher,pdfPreview,convertOffice,lookupAvatars);
 async function call(route,data,token){const req=Readable.from(data===undefined?[]:[Buffer.from(JSON.stringify(data))]);req.method=data===undefined?'GET':'POST';req.headers={authorization:token?'Bearer '+token:''};req.socket={remoteAddress:'test'};let result;const res={writeHead(status,headers){result={status,headers}},end(body){result.body=body;}};try{await handle(req,res,new URL('https://test/api/dataroom/'+route),(_,status,body)=>{result={status,body};},()=>true);}catch(e){result={status:e.status||500,body:e.message};}return result;}
 async function login(email,password){const r=await call('login',{email,password});assert.equal(r.status,200);return r.body;}
 assert.equal((await login('m@repay.sa')).requiresPassword,true);
 assert.equal((await call('login',{email:'m@repay.sa',password:'1111'})).status,401);
 assert.equal((await call('login',{email:'unknown@example.com'})).status,403);
 const admin=await login('m@repay.sa','٥٥٥٥');assert.equal(admin.needsNda,false);assert.equal((await call('list',undefined,admin.token)).status,200);
 assert.equal((await call('invite',{email:'investor@example.com',role:'dataroom',days:7},admin.token)).status,200);
 const roots=(await call('list',undefined,admin.token)).body.folders.filter(folder=>folder.parent===null);
 assert.deepEqual(roots.sort((a,b)=>a.number-b.number).map(({name,englishName})=>[name,englishName]),[
  ['الشركة والملكية','Company & Ownership'],
  ['ملفات المنتج','Product Files'],
  ['المنتج والتقنية','Product & Technology'],
  ['البنك المركزي','Saudi Central Bank (SAMA)'],
  ['أبحاث السوق','Market Research'],
  ['الهوية البصرية','Brand Identity'],
  ['المالية','Financials'],
  ['القانونية','Legal'],
  ['الملكية الفكرية','Intellectual Property'],
  ['الفريق','Team'],
 ]);
 assert.equal((await call('folder',{name:'legal',parent:null},admin.token)).status,409);
 const numbered=await call('folder',{name:'Next folder',parent:null},admin.token);
 assert.equal(numbered.body.number,1+Math.max(...roots.map(folder=>folder.number)));
 const inviteFor=async(email,token)=>(await call('invites',undefined,token)).body.invites.find(i=>i.email===email);
 assert.equal((await inviteFor('investor@example.com',admin.token)).status,'Invited');
 const user=await login('investor@example.com');assert.equal(user.needsNda,true);assert.equal((await call('list',undefined,user.token)).status,403);
 assert.equal((await inviteFor('investor@example.com',admin.token)).status,'Pending');
 const accepted=await call('accept',{name:'Investor Test',agree:true,version:'NDA-v1'},user.token);assert.equal(accepted.status,200,JSON.stringify(accepted));
 assert.equal((await inviteFor('investor@example.com',admin.token)).status,'Accepted');
 const realNow=Date.now;
 try{
  Date.now=()=>realNow()-8*86400000;
  assert.equal((await call('invite',{email:'expired@example.com',role:'viewer',days:7},admin.token)).status,200);
 }finally{Date.now=realNow;}
 assert.equal((await inviteFor('expired@example.com',admin.token)).status,'Expired');
 assert.ok(Math.abs(Date.parse((await call('invites',undefined,admin.token)).body.serverTime)-Date.now())<10_000);
 assert.equal((await call('login',{email:'expired@example.com'})).status,403);
 const a=await call('list',undefined,admin.token);const f=a.body.files.find(x=>x.name.endsWith('.pdf'));assert.ok(f);assert.equal(f.parent,'private-nda');
 const manifest=await call('preview?id='+f.id,undefined,admin.token);
 assert.equal(manifest.status,200);
 assert.equal(manifest.body.pages,undefined);
 assert.equal(manifest.body.acceptance.name,'Investor Test');
 assert.equal(manifest.body.acceptance.email,'investor@example.com');
 assert.ok(Number.isFinite(Date.parse(manifest.body.acceptance.acceptedAt)));
 const pdf=await call('preview?id='+f.id+'&page=1',undefined,admin.token);
 assert.equal(pdf.status,404);
 const u=await call('list',undefined,user.token);assert.equal(u.body.files.length,0);assert.ok(!u.body.folders.some(x=>x.id==='private-nda'));assert.equal((await call('preview?id='+f.id,undefined,user.token)).status,404);
 const bytes=Buffer.from('Investor presentation');
 const uploaded=await call('upload',{name:'Presentation.txt',parent:'root-2',data:bytes.toString('base64')},admin.token);
 assert.equal(uploaded.status,201);
 handle=createDataRoom(env,fetcher,pdfPreview,convertOffice,lookupAvatars);
 const newAdmin=await login('m@repay.sa','٥٥٥٥');
 const restored=await call('list',undefined,newAdmin.token);
 assert.equal(restored.body.files.length,2);
 const document=await call('preview?id='+uploaded.body.id,undefined,newAdmin.token);
 assert.deepEqual(document.body,bytes);
 assert.equal((await call('rename-file',{id:uploaded.body.id,name:'Changed'},newAdmin.token)).body.name,'Changed.txt');
 assert.deepEqual((await call('preview?id='+uploaded.body.id,undefined,newAdmin.token)).body,bytes);
 assert.equal((await call('rename-file',{id:uploaded.body.id,name:'Forbidden'},user.token)).status,401);
 const again=await login('investor@example.com');assert.equal(again.needsNda,false);assert.equal((await call('accept',{name:'Changed',agree:true,version:'NDA-v1'},again.token)).body.name,'Investor Test');assert.equal((await call('list',undefined,newAdmin.token)).body.files.length,2);
 assert.equal((await call('delete',{kind:'file',id:uploaded.body.id},again.token)).status,403);
 const child=await call('folder',{name:'Nested',parent:'root-2'},newAdmin.token);
 const nested=await call('upload',{name:'Nested.txt',parent:child.body.id,data:bytes.toString('base64')},newAdmin.token);
 assert.equal(nested.status,201);
 assert.equal((await call('rename-folder',{id:child.body.id,name:'Viewer rename'},again.token)).status,403);
 const renamed=await call('rename-folder',{id:child.body.id,name:'Nested renamed'},newAdmin.token);
 assert.equal(renamed.status,200);
 assert.equal(renamed.body.number,child.body.number);
 assert.equal((await call('list',undefined,newAdmin.token)).body.folders.find(f=>f.id===child.body.id).name,'Nested renamed');
 assert.equal((await call('preview?id='+nested.body.id,undefined,newAdmin.token)).status,200);

 for(const extension of ['docx','xlsx','pptx']){
  const office=await call('upload',{name:'Preview.'+extension,parent:child.body.id,data:Buffer.from('Office fixture').toString('base64')},newAdmin.token);
  assert.equal(office.status,201);
  const route='preview?id='+office.body.id;
  assert.deepEqual((await call(route,undefined,newAdmin.token)).body,{pages:3});
  const page=await call(route+'&page=1',undefined,newAdmin.token);
  assert.equal(page.headers['Content-Type'],'image/jpeg');
  assert.equal(page.body.toString(),'mock-rendered-page');
 }
 assert.equal(conversions,3);
 assert.equal((await call('delete',{kind:'folder',id:child.body.id},newAdmin.token)).body.pending,0);
 assert.equal((await call('preview?id='+nested.body.id,undefined,newAdmin.token)).status,404);
 assert.equal((await call('delete',{kind:'file',id:uploaded.body.id},newAdmin.token)).body.pending,0);
 assert.equal((await call('preview?id='+uploaded.body.id,undefined,newAdmin.token)).status,404);
 assert.equal((await call('delete',{kind:'folder',id:'root-3'},newAdmin.token)).status,409);
 assert.equal(await handle.controlAccess({headers:{authorization:'Bearer '+again.token}}),null);
 assert.equal(await handle.controlAccess({headers:{authorization:'Bearer '+newAdmin.token}}),'owner');
 const teamInvite=await call('invite',{email:'team@example.com',role:'team'},newAdmin.token);
 assert.equal(teamInvite.status,200);
 assert.equal(teamInvite.body.invite.expiresAt,null);
 const teamEmail='team@example.com';
 const teamPassword='24680';
 assert.deepEqual((await call('login',{email:teamEmail})).body,{requiresPassword:true,teamLogin:true});
 const pendingTeam=await inviteFor(teamEmail,newAdmin.token);
 assert.equal(pendingTeam.needsPasswordSetup,true);
 assert.equal(pendingTeam.teamStarterPassword,undefined);
 assert.equal((await call('login',{email:teamEmail,password:'00000',newPassword:teamPassword})).status,401);
 assert.deepEqual((await call('login',{email:teamEmail,password:'١٢٣٤٥'})).body,{requiresPasswordChange:true});
 assert.equal((await call('login',{email:teamEmail,password:'12345',newPassword:'12345'})).status,400);
 assert.equal((await call('login',{email:teamEmail,password:'12345',newPassword:'12345678'})).status,400);
 assert.equal((await call('login',{email:teamEmail,password:'12345',newPassword:'12a45'})).status,400);
 const team=(await call('login',{email:teamEmail,password:'12345',newPassword:'٢٤٦٨٠'})).body;
 const activated=await inviteFor(teamEmail,newAdmin.token);
 assert.equal(activated.needsPasswordSetup,undefined);
 assert.equal(activated.teamPassword,undefined);
 assert.equal((await call('login',{email:teamEmail,password:'12345',newPassword:'another-password'})).status,401);
 assert.equal((await call('login',{email:teamEmail,password:teamPassword})).body.role,'team');
 assert.equal(team.needsNda,false);
 assert.equal(await handle.controlAccess({headers:{authorization:'Bearer '+team.token}}),'team');
 assert.equal((await call('accept',{name:'Team Test',agree:true,version:'NDA-v1'},team.token)).status,403);
 assert.equal((await call('list',undefined,team.token)).status,403);
 assert.equal((await call('invites',undefined,team.token)).status,403);
 const {task}= (await call('workspace',{action:'add',title:'مهمة خاصة'},newAdmin.token)).body;
 assert.equal(task.due,'');
 assert.deepEqual((await call('workspace',undefined,team.token)).body.tasks,[]);
 assert.deepEqual((await call('workspace',undefined,newAdmin.token)).body.people.map(person=>person.id),['m@repay.sa','team@example.com']);
 assert.equal((await call('workspace',{action:'assignees',id:task.id,ids:['investor@example.com']},newAdmin.token)).status,400);
 assert.equal((await call('workspace',{action:'assignees',id:task.id,ids:['m@repay.sa']},newAdmin.token)).status,200);
 const chatRoute='workspace-chat?task='+task.id;
 assert.equal((await call(chatRoute,undefined,team.token)).status,404);
 assert.equal((await call('workspace',{action:'assignees',id:task.id,ids:['team@example.com']},newAdmin.token)).status,200);
 assert.equal((await call('workspace',undefined,team.token)).body.tasks[0].id,task.id);
 const people=async token=>(await call('workspace',undefined,token)).body.people;
 const fallback=(await people(team.token))[0].avatarId;
 assert.match(fallback,/^remoji-(0[1-9]|10)$/);
 assert.equal((await people(team.token))[0].avatarId,fallback);
 assert.equal((await call('edit-invite',{email:'team@example.com',role:'team',phone:'123'},newAdmin.token)).status,400);
 assert.equal((await call('edit-invite',{email:'team@example.com',role:'team',phone:'٠٥١٢٣٤٥٦٧٨'},newAdmin.token)).status,200);
 assert.equal((await people(team.token))[0].avatarId,'remoji-09');
 assert.equal((await people(team.token))[0].name,'عضو مرتبط');
 linkedAvatar='remoji-10';
 assert.equal((await people(team.token))[0].avatarId,'remoji-10');
 assert.equal((await inviteFor('team@example.com',newAdmin.token)).phoneLinked,true);
 assert.doesNotMatch(JSON.stringify(await people(team.token)),/0512345678|phone/i);
 assert.equal((await call('owner-avatar',{phone:'+966 51 234 5678'},team.token)).status,403);
 assert.equal((await call('owner-avatar',{phone:'+966 51 234 5678'},newAdmin.token)).status,200);
 assert.equal((await people(newAdmin.token)).find(person=>person.id==='m@repay.sa').avatarId,'remoji-10');
 assert.equal((await call('edit-invite',{email:'team@example.com',role:'team',phone:''},newAdmin.token)).status,200);
 assert.equal((await people(team.token))[0].avatarId,fallback);
 assert.equal((await call('workspace',{action:'edit',id:task.id,field:'due',value:'2026-12-04'},team.token)).status,403);
 for(const field of ['due','completedAt']){
  for(const value of ['2026-12-04','2026-12-05','']){
   assert.equal((await call('workspace',{action:'edit',id:task.id,field,value},newAdmin.token)).body.task[field],value);
  }
 }
 const message=await call(chatRoute,{text:'أرفقت الملف',file:{name:'notes.txt',data:Buffer.from('fixture').toString('base64')}},team.token);
 assert.equal(message.status,201);
 assert.equal((await call(chatRoute,undefined,newAdmin.token)).body.messages[0].text,'أرفقت الملف');
 const attachment='workspace-file?task='+task.id+'&id='+message.body.message.file.id;
 assert.equal((await call(attachment,undefined,again.token)).status,404);
 assert.equal((await call(attachment,undefined,team.token)).body.toString(),'fixture');
 const teamMessage=message.body.message;
 assert.equal(teamMessage.author,'عضو الفريق');
 assert.equal((await call('edit-invite',{email:teamEmail,role:'team',displayName:'أحمد سالم'},newAdmin.token)).status,200);
 assert.equal((await call(chatRoute,undefined,newAdmin.token)).body.messages[0].author,'أحمد سالم');

 assert.equal(teamMessage.mine,true);
 assert.equal('authorEmail' in teamMessage,false);
 assert.equal((await call('workspace',undefined,newAdmin.token)).body.tasks[0].unread,true);
 await call(chatRoute,{action:'read',id:teamMessage.id},newAdmin.token);
 assert.equal((await call('workspace',undefined,newAdmin.token)).body.tasks[0].unread,false);
 const adminMessage=(await call(chatRoute,{text:'شكرًا'},newAdmin.token)).body.message;
 assert.equal((await call('workspace',undefined,team.token)).body.tasks[0].unread,true);
 assert.equal((await call(chatRoute,{action:'delete',id:adminMessage.id},team.token)).status,403);
 assert.equal((await call(chatRoute,{action:'delete',id:teamMessage.id},team.token)).status,200);
 assert.equal((await call(attachment,undefined,team.token)).status,404);
 assert.equal((await call('workspace',{action:'assignees',id:task.id,ids:[]},newAdmin.token)).status,200);
 assert.equal((await call(chatRoute,{text:'غير مسموح'},team.token)).status,404);
 assert.equal((await call(attachment,undefined,team.token)).status,404);
 assert.equal((await call('edit-invite',{email:'team@example.com',role:'viewer'},newAdmin.token)).status,400);
 assert.equal((await call('revoke',{email:'team@example.com'},newAdmin.token)).status,200);
 assert.equal((await call('login',{email:teamEmail,password:teamPassword})).status,403);
 assert.equal(await handle.controlAccess({headers:{authorization:'Bearer '+team.token}}),null);
 await call('invite',{email:'viewer@example.com',role:'viewer',days:7},newAdmin.token);
 const viewer=await login('viewer@example.com');
 assert.equal(viewer.needsNda,true);
 assert.equal(await handle.controlAccess({headers:{authorization:'Bearer '+viewer.token}}),'viewer');
 assert.equal((await call('list',undefined,viewer.token)).status,403);
 assert.equal((await call('accept',{name:'Viewer Test',agree:true,version:'NDA-v1'},viewer.token)).status,200);
 assert.equal((await call('list',undefined,viewer.token)).status,200);
 assert.equal((await call('preview?id='+f.id,undefined,viewer.token)).status,404);
 assert.equal((await call('folder',{name:'Forbidden',parent:'root-2'},viewer.token)).status,403);
 assert.equal((await call('invites',undefined,viewer.token)).status,403);
 const before=await inviteFor('viewer@example.com',newAdmin.token);
 assert.equal(before.status,'Accepted');
 assert.equal((await call('edit-invite',{email:'viewer@example.com',role:'admin'},viewer.token)).status,403);
 assert.equal((await call('edit-invite',{email:'viewer@example.com',role:'admin'},newAdmin.token)).status,200);
 const after=await inviteFor('viewer@example.com',newAdmin.token);
 assert.equal(after.role,'admin');
 assert.equal(after.expiresAt,before.expiresAt);
 const promoted=await login('viewer@example.com','5555');
 assert.equal((await call('edit-invite',{email:'viewer@example.com',role:'admin',days:0},newAdmin.token)).status,400);
 const extended=await call('edit-invite',{email:'viewer@example.com',role:'admin',days:30},newAdmin.token);
 assert.equal(extended.status,200);
 assert.ok(Date.parse(extended.body.invite.expiresAt)>Date.parse(after.expiresAt)+22*86400000);
 assert.equal(await handle.controlAccess({headers:{authorization:'Bearer '+promoted.token}}),'admin');
 const launch='launch-readiness';
 await call('invite',{email:'launch-viewer@example.com',role:'viewer',days:7},newAdmin.token);
 const launchViewer=await login('launch-viewer@example.com');
 assert.equal((await call(launch,undefined,launchViewer.token)).status,403);
 assert.equal((await call(launch,{action:'date',launchDate:'2027-03-07'},launchViewer.token)).status,403);
 assert.equal((await call(launch,{action:'date',launchDate:'2027-03-07'},undefined)).status,401);
 const plan=(await call(launch,undefined,newAdmin.token)).body;
 assert.equal(plan.sections.length,21);
 assert.equal(plan.items.length,532);
 assert.equal(plan.timeline.length,3);
 const entry=plan.items.find(item=>item.critical);
 assert.equal((await call(launch,{action:'item',...entry,status:'review'},newAdmin.token)).status,200);
 assert.equal((await call(launch,{action:'approve',id:entry.id},newAdmin.token)).status,403);
 assert.equal((await call(launch,{action:'approve',id:entry.id},promoted.token)).status,200);
 assert.equal((await call(launch,{action:'item',...plan.items[1],status:'na'},promoted.token)).status,200);
 const afterReview=(await call(launch,undefined,promoted.token)).body;
 assert.equal(afterReview.summary.applicable,531);
 assert.equal(afterReview.summary.complete,1);
 assert.equal(afterReview.summary.ready,false);
 assert.ok(Object.keys(afterReview.weeks).length);
 assert.equal(afterReview.audit.at(-2).action,'approve');
 assert.equal((await call(launch,{action:'upload',id:entry.id,name:'proof.txt',data:Buffer.from('ready').toString('base64')},newAdmin.token)).status,200);
 const file=(await call(launch,undefined,newAdmin.token)).body.items.find(item=>item.id===entry.id).uploads[0];
 assert.equal((await call('launch-readiness-file?item='+entry.id+'&file='+file.id,undefined,promoted.token)).body.toString(),'ready');
 const itemToSchedule=plan.items.find(item=>item.id!==entry.id&&item.status==='todo'&&item.id!==plan.items[1].id);
 const linked=await call(launch,{action:'item',id:itemToSchedule.id,title:itemToSchedule.title,addToWorkspace:true},newAdmin.token);
 assert.equal(linked.status,200);
 const {taskId}=linked.body;
 assert.match(taskId,/^[a-f0-9]{32}$/);
 const retry=await call(launch,{action:'item',id:itemToSchedule.id,title:itemToSchedule.title,addToWorkspace:true},newAdmin.token);
 assert.equal(retry.body.taskId,taskId);
 const getItem=async ()=>(await call(launch,undefined,promoted.token)).body.items.find(item=>item.id===itemToSchedule.id);
 assert.equal((await getItem()).taskId,taskId);
 assert.equal((await call('workspace',{action:'assignees',id:taskId,ids:['m@repay.sa']},newAdmin.token)).status,200);
 assert.deepEqual((await getItem()).owners,['m@repay.sa']);
 assert.equal((await call('workspace',{action:'edit',id:taskId,field:'due',value:'2027-01-05'},newAdmin.token)).status,200);
 assert.equal((await call('workspace',{action:'edit',id:taskId,field:'status',value:'progress'},newAdmin.token)).status,200);
 assert.equal((await getItem()).due,'2027-01-05');
 assert.equal((await getItem()).status,'doing');
 assert.equal((await call('workspace',{action:'edit',id:taskId,field:'due',value:''},newAdmin.token)).status,200);
 assert.equal((await call('workspace',{action:'edit',id:taskId,field:'status',value:'done'},newAdmin.token)).status,200);
 const updated=(await call(launch,undefined,promoted.token)).body;
 assert.equal(updated.summary.complete,2);
 assert.equal(updated.audit.at(-1).action,'editTask');
 assert.equal((await getItem()).due,'');
 assert.equal((await call('workspace',{action:'delete',ids:[taskId]},newAdmin.token)).status,200);
 const detached=await getItem();
 assert.equal(detached.taskId,'');
 assert.equal(detached.status,'done');
 assert.equal((await call(launch,{action:'item',id:entry.id,title:entry.title},newAdmin.token)).status,200);
 const preserved=(await call(launch,undefined,promoted.token)).body.items.find(item=>item.id===entry.id);
 assert.equal(preserved.critical,true);
 assert.equal(preserved.uploads[0].id,file.id);

 assert.equal((await login('viewer@example.com')).requiresPassword,true);
 assert.equal(await handle.controlAccess({headers:{authorization:'Bearer '+viewer.token}}),null);
 await call('revoke',{email:'viewer@example.com'},newAdmin.token);
 assert.equal(await handle.controlAccess({headers:{authorization:'Bearer '+viewer.token}}),null);

});
