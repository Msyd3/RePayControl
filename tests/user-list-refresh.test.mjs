import test from 'node:test';
import assert from 'node:assert/strict';
import {pocSnapshot,createUserSnapshotReader} from '../src/poc-snapshot.mjs';
import {createApp} from '../src/server.mjs';
import {Store} from '../src/store.mjs';

const idA='b9758e12-cb31-4fb9-9edb-bb7d8687c278';
const idB='c3059e12-cb31-4fb9-9edb-bb7d8687c278';
const user=(userId,name)=>({userId,name,email:'sample@example.test',mobile:'966500000123',avatarId:'remoji-01'});
const report=(users)=>({state:'connected',users,metrics:{users:users.length},fetchedAt:new Date().toISOString()});
const response=(userList,reportedCount=userList.length)=>({ok:true,json:async()=>({users:reportedCount,userList,conversations:0,transfers:0})});
const env={POC_API_ORIGIN:'https://poc.test',POC_ANALYTICS_TOKEN:'sample-analytics-token'};

test('all returned rows are kept; partial or conflicting snapshots are rejected',async()=>{
  const full=await pocSnapshot(env,async()=>response([user(idA,'Account A'),user(idB,'Account B'),{name:'Legacy row'}]));
  assert.equal(full.state,'connected');
  assert.equal(full.users.length,3);
  assert.equal(full.users[2].userId,null);
  const partial=await pocSnapshot(env,async()=>response([user(idA,'Account A')],2));
  assert.equal(partial.state,'error');
  assert.equal(partial.users,undefined);
  const duplicated=await pocSnapshot(env,async()=>response([user(idA,'Account A'),user(idA,'Duplicate A')]));
  assert.equal(duplicated.state,'error');
  const tooLarge=await pocSnapshot(env,async()=>response(Array(10001).fill({name:'Legacy row'})));
  assert.equal(tooLarge.state,'error');
  assert.match(tooLarge.message,/صفحات/);
});

test('pending and verified masked phones retain country metadata; raw foreign numbers never leave gateway snapshot processing',async()=>{
  const incoming=await pocSnapshot(env,async()=>response([
    {...user(idA,'Pending'),mobile:'+971 XXXX 4567',phoneStatus:'pending',phoneCountry:'AE',phoneDialCode:'971'},
    {...user(idB,'Verified'),mobile:'050 XXXX 0123',phoneStatus:'verified',phoneCountry:'SA',phoneDialCode:'966'},
    {name:'Shared numbering code',mobile:'+1 XXXX 0100',phoneStatus:'unknown',phoneCountry:null,phoneDialCode:'1'},
    {name:'Invalid raw',mobile:'971501234567',phoneStatus:'bad',phoneCountry:'<script>',phoneDialCode:'0000'},
    {name:'Missing',mobile:null,phoneStatus:'none'}
  ]));
  assert.equal(incoming.state,'connected');
  assert.equal(incoming.users[0].mobile,'+971 XXXX 4567');
  assert.equal(incoming.users[0].phoneStatus,'pending');
  assert.equal(incoming.users[0].phoneCountry,'AE');
  assert.equal(incoming.users[1].phoneStatus,'verified');
  assert.equal(incoming.users[1].phoneCountry,'SA');
  assert.equal(incoming.users[2].phoneCountry,null);
  assert.equal(incoming.users[2].phoneDialCode,'1');
  assert.equal(incoming.users[3].mobile,null);
  assert.equal(incoming.users[3].phoneCountry,null);
  assert.equal(incoming.users[3].phoneDialCode,null);
  assert.equal(incoming.users[4].phoneStatus,'none');
  assert.ok(!JSON.stringify(incoming).includes('971501234567'));
});

test('one request per interval; smaller authoritative snapshots, profile edits and empty lists replace backups',async()=>{
  let now=1000,calls=0,writes=[],resolve;
  let next=report([user(idA,'Original'),user(idB,'Removed')]);
  const journal={readSnapshot:async()=>null,saveSnapshot:async(kind,body)=>writes.push(body)};
  const read=createUserSnapshotReader({journal,now:()=>now,readSource:async()=>{
    calls++;return next;
  }});
  assert.equal((await read()).users.length,2);
  assert.equal((await read()).stale,false);assert.equal(calls,1);
  now+=10000;
  const profile={...user(idA,'Edited'),avatarId:'remoji-05',email:'edited@example.test'};
  next=report([profile]);
  const concurrent=await Promise.all([read(),read(),read()]);
  for(const v of concurrent){
    assert.equal(v.users.length,1);assert.equal(v.users[0].name,'Edited');
    assert.equal(v.users[0].userId,idA);assert.equal(v.users[0].avatarId,'remoji-05');
    assert.equal(v.users[0].email,'edited@example.test');
  }
  assert.equal(calls,2);assert.equal(writes.at(-1).users.length,1);
  now+=10000;next=report([]);
  assert.equal((await read()).users.length,0);
  assert.equal(writes.at(-1).users.length,0);
});

test('failed reads mark last backup stale; storage failures cannot block good live data',async()=>{
  let now=1000,calls=0,failSave=true;
  const backup=report([user(idA,'Last saved')]);
  let next={state:'error',message:'Unavailable'};
  const journal={
    readSnapshot:async()=>backup,
    saveSnapshot:async()=>{calls++;if(failSave)throw Error('storage offline');}
  };
  const read=createUserSnapshotReader({journal,now:()=>now,readSource:async()=>next});
  const stale=await read();
  assert.equal(stale.stale,true);assert.equal(stale.users[0].name,'Last saved');
  next=report([user(idA,'New name')]);now+=10000;
  const live=await read();
  assert.equal(live.stale,false);assert.equal(live.users[0].name,'New name');
  assert.equal(calls,1);
  now+=10000;failSave=false;
  assert.equal((await read()).stale,false);assert.equal(calls,2);
  now+=10000;await read();assert.equal(calls,2);
});

test('foreground refresh waits for the new source; overlapping callers share the same result',async()=>{
  let now=1000,calls=0,release;
  const read=createUserSnapshotReader({now:()=>now,readSource:async()=>{
    calls++;
    if(calls===1)return report([user(idA,'Old name')]);
    return new Promise(resolve=>release=resolve);
  }});
  await read();now+=10000;
  const first=read(),second=read();assert.equal(calls,2);
  release(report([user(idA,'New name')]));
  assert.equal((await first).users[0].name,'New name');
  assert.equal((await second).users[0].name,'New name');
});

test('real HTTP entry point exposes user snapshot only to authorized roles, redacts lookup key and shares initial refresh',async(t)=>{
  const store=new Store(':memory:','s'.repeat(40));
  const origin='https://control.example';
  let calls=0;
  const {server}=createApp({env:{...env,ADMIN_PASSWORD:'1234',SESSION_SECRET:'s'.repeat(40),ADMIN_FRONTEND_ORIGIN:origin,NODE_ENV:'test'},store,
    fetcher:async(url)=>{assert.equal(url.pathname,'/api/analytics');calls++;return response([{...user(idA,'Synthetic'),phoneAvatarKey:'a'.repeat(64)}]);}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();store.close();});
  const base='http://127.0.0.1:'+server.address().port;
  const anon=await fetch(base+'/api/users/snapshot',{headers:{Origin:origin}});
  assert.equal(anon.status,401);
  const auth=await fetch(base+'/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({password:'1234'})});
  assert.equal(auth.status,200);
  const {token}=await auth.json();
  const headers={Origin:origin,Authorization:'Bearer '+token};
  const results=await Promise.all(['/api/control-report?view=dashboard','/api/users/snapshot','/api/users/snapshot'].map(async path=>{
    const r=await fetch(base+path,{headers});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');return r.json();
  }));
  const snapshots=[results[0].pocSnapshot,results[1],results[2]];
  for(const snapshot of snapshots){
    assert.equal(snapshot.users[0].userId,idA);
    assert.equal(snapshot.users[0].mobile,'050 XXXX 0123');
    assert.equal(Object.hasOwn(snapshot.users[0],'phoneAvatarKey'),false);
  }
  assert.equal(calls,1);
});

test('dashboard refreshes visible user table, avoids overlapping or background requests, and cleans deleted rows',async()=>{
  const {readFile}=await import('node:fs/promises');
  const vm=await import('node:vm');
  const elements=new Map();
  const element=selector=>{
    if(!elements.has(selector))elements.set(selector,{hidden:false,disabled:false,innerHTML:'',textContent:'',scrollLeft:3,classList:{toggle(){}},addEventListener(){}});
    return elements.get(selector);
  };
  const callbacks={},intervals=[];
  const window={setupControlInvitations(){},applyControlPermissions(){},setupWorkspace(){},addEventListener(type,fn){callbacks[type]=fn;}};
  const document={querySelector:element,visibilityState:'visible',addEventListener(type,fn){callbacks[type]=fn;}};
  const location={hash:''};
  let calls=[],next=report([user(idA,'Original'),user(idB,'Removed')]),resolvePending;
  const initial={pocSnapshot:next,googleAnalytics:{state:'connected',views:10},issues:[]};
  const sandbox={window,document,location,localStorage:{getItem:()=>('test'),removeItem(){}},
    Headers,console,Intl,Date,setTimeout(){},setInterval(fn,ms){intervals.push({fn,ms});},
    fetch:async(path)=>{
      calls.push(path);
      if(path==='/api/me')return {ok:true,json:async()=>({authenticated:true})};
      if(path==='/api/control-report?view=dashboard')return {ok:true,json:async()=>initial};
      const data=typeof next==='function'?await next():next;
      return {ok:true,json:async()=>data};
    }};
  const execution=vm.runInNewContext(await readFile(new URL('../public/dashboard.js',import.meta.url),'utf8'),sandbox);
  await execution;
  assert.match(element('#content').innerHTML,/Original/);
  assert.match(element('#content').innerHTML,/Removed/);
  assert.equal(intervals[0].ms,10000);
  next=report([{...user(idA,'Updated'),avatarId:'remoji-06',email:'updated@example.test',mobile:'+971 XXXX 4567',phoneStatus:'pending',phoneCountry:'AE',phoneDialCode:'971'}]);
  await intervals[0].fn();
  assert.match(element('#content').innerHTML,/Updated/);
  assert.match(element('#content').innerHTML,/updated@example.test/);
  assert.match(element('#content').innerHTML,/remoji-06-still.svg/);
  assert.match(element('#content').innerHTML,/دولة الرقم/);
  assert.match(element('#content').innerHTML,/غير موثّق/);
  assert.match(element('#content').innerHTML,/الإمارات العربية المتحدة/);
  assert.doesNotMatch(element('#content').innerHTML,/Removed/);
  assert.equal(calls.filter(p=>p==='/api/control-report?view=dashboard').length,1);
  const before=calls.length;
  document.visibilityState='hidden';await intervals[0].fn();assert.equal(calls.length,before);
  document.visibilityState='visible';location.hash='#workspace';await intervals[0].fn();assert.equal(calls.length,before);
  location.hash='';
  next=()=>new Promise(resolve=>{resolvePending=resolve;});
  const a=intervals[0].fn(),b=intervals[0].fn();
  await b;assert.equal(calls.length,before+1);
  resolvePending({...report([user(idA,'Updated')]),stale:true});
  await a;
  assert.match(element('#content').innerHTML,/آخر بيانات متاحة/);
  assert.equal(element('#sync-status').textContent,'آخر بيانات متاحة');
  next=report([]);
  await intervals[0].fn();
  assert.doesNotMatch(element('#content').innerHTML,/Updated/);
});
