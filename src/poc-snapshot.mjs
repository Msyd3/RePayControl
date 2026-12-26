import { maskMobile } from './report.mjs';

const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const amount=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
function registrationDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(value))return null;
  const date=Date.parse(value);
  return Number.isFinite(date)&&date<=Date.now()?date:null;
}

// Only accept the explicitly masked formats emitted by the gateway. The
// old Saudi mask remains supported, and raw international numbers are never
// returned or persisted.
function maskAnalyticsMobile(value){
  if(typeof value!=='string')return null;
  if(/^(?:\+[1-9]\d{0,2} )?XXXX(?: \d{2,4})?$/.test(value))return value;
  const masked=maskMobile(value);
  return masked==='—'?null:masked;
}
const phoneStatus=(value,mobile)=>['verified','pending','unknown','none'].includes(value)?value:mobile?'unknown':'none';
const countryCode=value=>typeof value==='string'&&/^[A-Z]{2}$/.test(value)&&value!=='ZZ'?value:null;
const dialCode=value=>typeof value==='string'&&/^[1-9]\d{0,2}$/.test(value)?value:null;

export const validAvatar=id=>typeof id==='string'&&/^remoji-(0[1-9]|10)$/.test(id);

export async function pocSnapshot(env=process.env,fetcher=fetch){
  const token=env.POC_ANALYTICS_TOKEN||env.POC_ANALYTICS_PASSWORD;
  if(!token||!env.POC_API_ORIGIN)return {state:'not_configured',scope:'all_time'};
  let value;
  try{
    const origin=new URL(env.POC_API_ORIGIN);
    if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/')throw Error('Invalid origin');
    const response=await fetcher(new URL('/api/analytics',origin),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000),redirect:'error'});
    if(!response.ok)throw Error('Upstream unavailable');
    const d=await response.json();
    // The gateway returns the complete list, not a page. Never replace the
    // last known complete list with a partial response or manufacture counts.
    if(['users','conversations','transfers'].some(k=>count(d[k])===null)||
      !Array.isArray(d.userList)||d.users!==d.userList.length)throw Error('Incomplete user snapshot');
    if(d.userList.length>10000)return {state:'error',scope:'all_time',message:'قائمة المستخدمين تجاوزت الحد الآمن للعرض؛ يلزم دعم صفحات من المصدر'};
    const ids=new Set(),publicIds=new Set();
    const users=d.userList.map(u=>{
      const waitlistNumber=count(u.waitlistNumber)||null;
      // Preserve the server-issued ID; never derive one from the phone,
      // name or queue rank. Older upstream releases simply have no ID.
      const userId=typeof u.userId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u.userId)?u.userId:null;
      const publicId=typeof u.publicId==="string"&&/^[0-9A-F]{10}$/.test(u.publicId)?u.publicId:null;
      // A duplicate durable ID is an inconsistent source snapshot. Reject it
      // instead of silently dropping a user; legacy rows with null IDs stay.
      if((userId&&ids.has(userId))||(publicId&&publicIds.has(publicId)))throw Error('Duplicate account');
      if(userId)ids.add(userId);
      if(publicId)publicIds.add(publicId);
      const phoneAvatarKey=typeof u.phoneAvatarKey==='string'&&/^[a-f0-9]{64}$/.test(u.phoneAvatarKey)?u.phoneAvatarKey:null;
      // Memoji is the wallet's own (repay_wallet_preferences via backend);
      // never derive a different one here.
      const mobile=maskAnalyticsMobile(u.mobile);
      return {userId,publicId,waitlistNumber,userNumber:count(u.userNumber)||waitlistNumber,phoneAvatarKey,avatarId:validAvatar(u.avatarId)?u.avatarId:null,
        name:String(u.name||'لم يحدد الاسم').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,120),
        email:typeof u.email==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email.trim())?u.email.trim().toLowerCase():null,
        mobile,phoneStatus:phoneStatus(u.phoneStatus,mobile),phoneCountry:countryCode(u.phoneCountry),phoneDialCode:dialCode(u.phoneDialCode),operations:count(u.operations),conversations:count(u.conversations),
        registeredAt:registrationDate(u.registeredAt)};
    });
    value={state:'connected',scope:'all_time',source:'poc',users,metrics:{users:d.users,conversations:d.conversations,transferRequests:d.transfers,averageRequestsPerUser:amount(d.averageOperations)},fetchedAt:new Date().toISOString()};
  }catch{value={state:'error',scope:'all_time',message:'تعذر تحديث بيانات واتساب؛ أعد المحاولة لاحقًا'};}
  return value;
}


// Shared per-app reader: a single background sync or foreground refresh can
// fetch at a time. Await it before returning, so the dashboard sees the new
// profile values on this poll, not the next one. The analytics endpoint is
// currently a complete snapshot (30 requests/minute); cap to six/minute.
export function createUserSnapshotReader({readSource,journal=null,refreshMs=10000,now=Date.now}){
  let latest=null, persisted=null, pending=null, refreshAt=0, initialized=false;
  const comparable=({fetchedAt,storage,stale,...report})=>JSON.stringify(report);
  return async function readUsers(){
    if(!pending&&now()>=refreshAt){
      pending=(async()=>{
        if(!initialized){
          initialized=true;
          if(journal)try{
            persisted=await journal.readSnapshot('users');
            if(persisted?.state==='connected'&&Array.isArray(persisted.users)&&persisted.metrics?.users===persisted.users.length)
              latest={...persisted,storage:'tarout',stale:true};
          }catch{console.warn('User snapshot backup unavailable');}
        }
        let incoming;
        try{incoming=await readSource();}catch{incoming={state:'error',message:'تعذر تحديث بيانات المستخدمين'};}
        if(incoming?.state==='connected'&&Array.isArray(incoming.users)&&incoming.metrics?.users===incoming.users.length&&!incoming.stale){
          // A smaller complete list is valid (account deletion). The API is
          // authoritative; never prefer old counts merely because they grew.
          latest={...incoming,storage:'live',stale:false};
          if(journal){
            try{
              if(!persisted||comparable(persisted)!==comparable(incoming)){
                await journal.saveSnapshot('users',incoming);
                persisted=incoming;
              }
            }catch{console.warn('User snapshot backup synchronization failed');}
          }
        }else if(latest?.state==='connected'){
          latest={...latest,stale:true};
        }else{
          latest=incoming??{state:'error',message:'تعذر تحديث بيانات المستخدمين'};
        }
      })().finally(()=>{refreshAt=now()+refreshMs;pending=null;});
    }
    if(pending)await pending;
    return latest??{state:'error',message:'تعذر تحديث بيانات المستخدمين'};
  };
}
