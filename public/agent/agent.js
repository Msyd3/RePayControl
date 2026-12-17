'use strict';
const origin=window.REPAY_DATAROOM_API_ORIGIN??window.REPAY_CONTROL_API_ORIGIN??'';
let token='';try{token=sessionStorage.getItem('repay-control-session')||'';}catch{}
const messages=[];
let lastReferences=[];
const $=selector=>document.querySelector(selector);
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const safeUrl=value=>{try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)?url.href:'';}catch{return '';}};
async function api(path,options={}){
  const headers=new Headers(options.headers);headers.set('Authorization','Bearer '+token);
  const response=await fetch(origin+path,{...options,headers,credentials:origin?'omit':'same-origin'});
  let payload;try{payload=await response.json();}catch{throw Error('تعذر الاتصال بالخدمة الآن');}
  if(!response.ok)throw Error(payload?.error||'تعذر تنفيذ الطلب الآن');
  return payload;
}
function cards(search){
  if(search?.state!=='complete'||!Array.isArray(search.results)||!search.results.length)return '';
  return `<div class="cards">${search.results.slice(0,3).map(item=>{const url=safeUrl(item.url);if(!url)return '';return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${item.card?.data&&/^[A-Za-z0-9+/=]{1,600000}$/.test(item.card.data)?'<img alt="خيار رحلة" src="data:image/png;base64,'+item.card.data+'">':safeUrl(item.image)?'<img alt="" src="'+escapeHtml(safeUrl(item.image))+'" loading="lazy">':''}<b>${escapeHtml(item.title)}</b>${item.card?.caption?'<p>'+escapeHtml(item.card.caption)+'</p>':''}<small>${escapeHtml(item.domain||'المصدر')}</small>${item.description?`<p>${escapeHtml(item.description)}</p>`:''}</a>`;}).join('')}</div>`;
}
function render(){
  $('#empty-state').hidden=messages.length>0;
  $('#messages').innerHTML=messages.map(message=>`<article class="message ${message.role}"><span>${message.role==='user'?'أنت':'Re'}</span><p>${escapeHtml(message.content)}</p>${cards(message.search)}</article>`).join('');
  $('#messages').scrollTop=$('#messages').scrollHeight;
}
async function send(content){
  const text=String(content||'').trim();if(!text)return;
  messages.push({role:'user',content:text});render();
  const input=$('#message-input'),button=$('#send');input.value='';input.disabled=true;button.disabled=true;$('#error').textContent='';
  try{const plan=await api('/api/agent-lab/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:messages.map(({role,content})=>({role,content})),lastReferences})});lastReferences=(plan.search?.results||[]).slice(0,3).map(({title,url,domain})=>({title,url,domain}));messages.push({role:'assistant',content:plan.reply+(plan.followUp?'\n'+plan.followUp:''),search:plan.showSources?plan.search:undefined});render();}
  catch(error){$('#error').textContent=error.message;}
  finally{input.disabled=false;button.disabled=false;input.focus();}
}
async function start(){
  if(!token){$('#login-needed').hidden=false;return;}
  try{const me=await api('/api/me');if(me.role==='team'||me.role==='viewer')throw Error('هذه الصفحة متاحة للمدير فقط');$('#agent-chat').hidden=false;}
  catch(error){$('#login-needed').hidden=false;$('#login-needed p').textContent=error.message;}
}
$('#message-form').addEventListener('submit',event=>{event.preventDefault();void send($('#message-input').value);});
$('#message-input').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void send(event.currentTarget.value);}});
document.querySelector('.suggestions').addEventListener('click',event=>{const button=event.target.closest('[data-prompt]');if(button)void send(button.dataset.prompt);});
$('#new-chat').addEventListener('click',()=>{messages.length=0;lastReferences=[];$('#error').textContent='';render();$('#message-input').focus();});
void start();
