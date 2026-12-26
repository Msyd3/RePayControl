let pdfLibraries;
function loadPdfLibraries(){if(!pdfLibraries)pdfLibraries=(async()=>{for(const src of ["/vendor/pdf-lib.min.js","/vendor/html2canvas.min.js","/export-pdf.js"]){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>{s.remove();reject(Error('PDF library unavailable'));};document.head.append(s);});}})().catch(e=>{pdfLibraries=null;throw e;});return pdfLibraries;}
'use strict';
const $=s=>document.querySelector(s);
const apiOrigin=window.REPAY_DATAROOM_API_ORIGIN??window.REPAY_CONTROL_API_ORIGIN??'';
let readOnly=false;
let adminToken='';try{adminToken=localStorage.getItem('repay-control-session')||'';}catch{}
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=v=>v==null?'—':new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(v);
const state={report:null,authenticated:false,loading:false,exporting:false};
const dateFormat=new Intl.DateTimeFormat('ar-SA',{timeZone:'Asia/Riyadh',calendar:'gregory',dateStyle:'medium'});
const timestampFormat=new Intl.DateTimeFormat('ar-SA',{timeZone:'Asia/Riyadh',calendar:'gregory',dateStyle:'medium',timeStyle:'short'});
const date=v=>v==null?'—':dateFormat.format(v);
const sortedUsers=users=>[...users].sort((a,b)=>(b.waitlistNumber??-1)-(a.waitlistNumber??-1));
const numeric=v=>`<bdi>${number(v)}</bdi>`;

const eventLabels={transfer_failed:'فشل عملية تحويل',withdrawal_failed:'فشل سحب بنكي',payment_failed:'فشل دفع',message_failed:'فشل تسليم رسالة',webhook_failed:'فشل معالجة الرسالة',ai_failure:'فشل المزوّد',js_error:'خلل في الواجهة',api_request:'خطأ في طلب الخدمة'};

function metricCard(metric){
  const value=metric.value;
  return `<article class="metric"><div class="metric-label">${esc(metric.label)}</div><div class="metric-value">${value!=null&&metric.unit==='seconds'?'<small>ث</small>':''}${numeric(value)}</div>${metric.detail?`<p class="section-note">${esc(metric.detail)}</p>`:''}</article>`;
}
function table(headers,rows){
  return `<div class="panel"><div class="table-scroll"><table><thead><tr>${headers.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(cells=>`<tr>${cells.map((cell,i)=>`<td><span class="mobile-column-label" aria-hidden="true">${esc(headers[i])}</span><span>${cell}</span></td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
}
const avatarIds=Array.from({length:10},(_,i)=>'remoji-'+String(i+1).padStart(2,'0'));
const avatarImage=id=>`<img class="user-avatar" src="/assets/avatars/${id}-still.svg?v=repay-shapes-20261120" width="32" height="32" alt="">`;
function avatarIdFor(user){
  // Same memoji as the user's wallet; the user changes it in the wallet.
  return avatarIds.includes(user.avatarId)?user.avatarId:null;
}
function userName(user){
  const avatarId=avatarIdFor(user);
  const image=avatarId?avatarImage(avatarId):'';
  return `<span class="user-with-avatar">${image}<span>${esc(user.name)}</span></span>`;
}
function userPhone(user){
  if(!user.mobile)return '—';
  const status={verified:'موثّق',pending:'غير موثّق',unknown:'حالة التوثيق غير معروفة'}[user.phoneStatus];
  return `<bdi>${esc(user.mobile)}</bdi>${status?`<small class="cell-sub">${status}</small>`:''}`;
}
let regionNames;
try{regionNames=new Intl.DisplayNames(['ar'],{type:'region',fallback:'none'})}catch{}
function phoneCountry(user){
  // The label describes the numbering plan, not residence or nationality.
  let region;
  if(user.phoneCountry&&regionNames)try{region=regionNames.of(user.phoneCountry)}catch{}
  return region?esc(region):user.phoneDialCode?`غير محدد (<bdi>+${esc(user.phoneDialCode)}</bdi>)`:'—';
}
function pocUsersTable(users){
  return table(['الاسم','الإيميل','رقم الجوال','دولة الرقم','المعرف','رقم المستخدم'],users.map(u=>[
    userName(u),u.email?`<bdi>${esc(u.email)}</bdi>`:'—',userPhone(u),phoneCountry(u),`<bdi class="account-id">${esc(u.publicId??u.userId??'—')}</bdi>`,numeric(u.userNumber??u.waitlistNumber)
  ]));
}
function issuesTable(issues){
  return table(['الخلل','السبب','مكان الخلل','عدد المرات','آخر ظهور'],issues.map(i=>[
    esc(eventLabels[i.type]||i.type),esc(i.reason),`<code class="place">${esc(i.location)}</code>`,
    numeric(i.count),esc(timestampFormat.format(i.lastAt))
  ]));
}
function sections(report){
  const snapshot=report.pocSnapshot;
  const pocLabels={users:'عدد المستخدمين'};
  const pocMetrics=Object.entries(pocLabels).map(([key,label])=>({
    label,value:snapshot?.state==='connected'?snapshot.metrics[key]:null
  }));
  const google=report.googleAnalytics;
  const googleMetrics=[
    {label:'المشاهدات',value:google?.state==='connected'?google.views:null}
  ];
  const notices=[];
  if(snapshot?.state!=='connected')notices.push(snapshot?.message||'بيانات المستخدمين غير متاحة حاليًا.');
  else if(snapshot.stale)notices.push('تعذر تحديث المستخدمين؛ المعروض آخر بيانات متاحة.');
  if(google?.state!=='connected')notices.push(google?.state==='error'?'تعذر تحديث بيانات Google Analytics.':'بانتظار ربط مصدر بيانات Google Analytics.');
  const issues=project=>({title:'الأخطاء وأسباب الفشل اليوم',rows:report.issues.filter(issue=>issue.project===project),markup:issuesTable});
  return [{
    title:'البيانات',metrics:[...pocMetrics,...googleMetrics],notices,
    tables:[{rows:sortedUsers(snapshot?.users||[]),markup:pocUsersTable},issues('poc'),issues('business')]
  }];
}
function sectionIntro(section){
  return `<h2 class="section-title">${section.title}</h2><div class="metrics overview-metrics">${section.metrics.map(metricCard).join('')}</div>${section.notices.map(message=>`<p class="notice">${esc(message)}</p>`).join('')}`;
}
function sectionTable(table,rows){
  return `${table.title?`<h3>${table.title}</h3>`: ''}${rows.length?table.markup(rows):`<p class="section-note">${table.empty}</p>`}`;
}
function render(){
  $('#content').innerHTML=sections(state.report).map(section=>`<section class="product-section">${sectionIntro(section)}${
    section.tables.filter(t=>t.rows.length||t.empty).map(t=>sectionTable(t,t.rows)).join('')
  }</section>`).join('');
  renderSyncStatus();
}
function renderSyncStatus(){
  const snapshot=state.report?.pocSnapshot;
  $('#sync-status').textContent=snapshot?.state!=='connected'?'تعذر تحديث المستخدمين':snapshot.stale?'آخر بيانات متاحة':'تم التحديث';
}
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;setTimeout(()=>$('#toast').hidden=true,4000);}
function login(){state.authenticated=false;$('#app').hidden=true;$('#control-layout').hidden=true;$('#login-screen').hidden=false;}
async function api(url,options,asBlob=false){const headers=new Headers(options&&options.headers);if(adminToken)headers.set('Authorization','Bearer '+adminToken);const r=await fetch(apiOrigin+url,{...(options||{}),headers,credentials:apiOrigin?'omit':'same-origin'});if(r.status===401){login();throw Error('سجّل الدخول مجددًا');}if(r.ok&&asBlob)return r.blob();const d=await r.json();if(!r.ok)throw Error(d.error||'تعذر تحميل البيانات');return d;}
async function load(){
  if(!state.authenticated||state.loading)return;
  state.loading=true;
  $('#export').disabled=true;
  $('#sync-status').textContent='جارٍ التحديث';
  try{
    state.report=await api('/api/control-report?view=dashboard');
    $('#load-error').hidden=true;
    render();
  }catch(error){
    if(state.authenticated){
      $('#load-error').hidden=false;
      $('#load-error').textContent=error.message;
      $('#sync-status').textContent='تعذر التحديث';
    }
  }finally{
    state.loading=false;
    $('#export').disabled=!state.report||state.exporting;
  }
}

// Refresh only the existing user snapshot, not Google or analytics reports.
// Pause when the dashboard is hidden or in a background tab and avoid
// overlapping requests, including a request that spans two polling ticks.
const comparableSnapshot=({fetchedAt,...snapshot}={})=>JSON.stringify(snapshot);
function viewingUsers(){return state.authenticated&&state.report&&!$('#app').hidden&&document.visibilityState==='visible'&&!location.hash;}
let refreshingUsers=false;
async function refreshUsers(){
  if(!viewingUsers()||refreshingUsers||state.loading||state.exporting)return;
  refreshingUsers=true;
  try{
    const snapshot=await api('/api/users/snapshot');
    if(!state.authenticated||!state.report)return;
    const previous=state.report.pocSnapshot;
    const changed=comparableSnapshot(previous)!==comparableSnapshot(snapshot);
    state.report.pocSnapshot=snapshot;
    if(changed){
      const scroll=$('#content .table-scroll');
      const position=scroll?.scrollLeft??0;
      render();
      const replacement=$('#content .table-scroll');
      if(replacement)replacement.scrollLeft=position;
    }else renderSyncStatus();
  }catch{
    if(state.authenticated&&state.report){
      state.report.pocSnapshot={...state.report.pocSnapshot,stale:true};
      render();
    }
  }finally{refreshingUsers=false;}
}
setInterval(refreshUsers,10000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refreshUsers()});
window.addEventListener('focus',refreshUsers);
window.addEventListener('hashchange',()=>{if(!location.hash)void refreshUsers()});

function pdfPages(report){
  return sections(report).flatMap(section=>[
    sectionIntro(section),
    ...section.tables.flatMap(t=>{
      if(!t.rows.length)return t.empty?[`<h2>${section.title}</h2>${sectionTable(t,[])}`]:[];
      const pages=[];
      for(let start=0;start<t.rows.length;start+=7){
        pages.push(`<h2>${section.title}</h2>${sectionTable(t,t.rows.slice(start,start+7))}`);
      }
      return pages;
    })
  ]);
}
window.setupControlInvitations((route,data)=>api('/api/dataroom/'+route,data===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}));
$('#logout').addEventListener('click',async()=>{
 try{await api('/api/dataroom/logout',{method:'POST'});}
 catch(error){toast(error.message);}
 finally{state.report=null;adminToken='';localStorage.removeItem('repay-control-session');login();}
});
$('#export').addEventListener('click',async()=>{if(!state.report||state.exporting)return;state.exporting=true;const b=$('#export');b.disabled=true;b.textContent='جارٍ تجهيز PDF…';try{await loadPdfLibraries();await window.exportControlPDF(state.report,pdfPages(state.report));toast('تم تنزيل التقرير PDF');}catch(e){toast('تعذر تجهيز PDF. أعد المحاولة.');console.error('PDF export failed');}finally{state.exporting=false;b.disabled=false;b.innerHTML='<span aria-hidden="true">↓</span> تصدير PDF';}});
(async()=>{
 if(!adminToken){login();return;}
 try{
  const me=await api('/api/me');
  const teamOnly=me.role==='team';
  readOnly=teamOnly||me.role==='viewer';
  if(teamOnly){
   $('.control-sidebar nav a').hidden=true;
   $('[data-room-link]').hidden=true;
  }
  window.applyControlPermissions(readOnly?me.role:'admin');
  $('#open-invites').hidden=readOnly;
  $('#app').classList.toggle('read-only',readOnly);
  $('#export').hidden=readOnly;
  state.authenticated=true;
  $('#login-screen').hidden=true;
  $('#control-layout').hidden=false;
  $('#app').hidden=false;
  window.setupWorkspace($('#control-layout'), $('#app'), (route, data, asBlob) => api('/api/dataroom/' + route, data === undefined ? undefined : {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)}, asBlob), !readOnly||teamOnly, !teamOnly, teamOnly);
  if(!teamOnly)await load();
 }catch(error){
  if(error.message==='سجّل الدخول مجددًا'){
   try{
    const room=await api('/api/dataroom/session');
    if(room.role==='dataroom'){location.replace('/dataroom/');return;}
   }catch{}
   localStorage.removeItem('repay-control-session');
   adminToken='';
  }
  login();
  $('#login-error').textContent=error.message==='سجّل الدخول مجددًا'?'':error.message;
 }
})();
