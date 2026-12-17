// Dedicated flight search and a deterministic RePay card. Flight facts come
// only from the provider response, never the planner / image generator.
import { spawn } from 'node:child_process';

const text=(v,n=100)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f<>]/g,' ').trim().slice(0,n):'';
const airportList=v=>typeof v==='string'&&/^[A-Z]{3}(?:,[A-Z]{3}){0,5}$/.test(v)?v:'';
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const riyadhToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const bounded=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export function validateFlightQuery(q,today=riyadhToday()){
 if(!q||typeof q!=='object')return null;
 const from=airportList(q.from),to=airportList(q.to);
 if(!from||!to||from.split(',').some(x=>to.split(',').includes(x))||!validDate(q.outbound)||q.outbound<today||
    !['oneway','roundtrip'].includes(q.trip)||!bounded(q.adults,1,9)||!bounded(q.children??0,0,8)||q.adults+(q.children??0)>9)return null;
 if(q.trip==='roundtrip'&&(!validDate(q.returnDate)||q.returnDate<q.outbound))return null;
 const airlines=typeof q.airlines==='string'&&/^[A-Z0-9]{2}(?:,[A-Z0-9]{2}){0,4}$/.test(q.airlines)?q.airlines:'';
 if(q.airlines&&!airlines)return null;
 return {from,to,outbound:q.outbound,trip:q.trip,returnDate:q.trip==='roundtrip'?q.returnDate:'',adults:q.adults,children:q.children??0,class:bounded(q.class,1,4)?q.class:1,airlines,nonstop:q.nonstop===true,cheapest:q.cheapest!==false};
}
function endpoint(q,key,token){
 const u=new URL('https://serpapi.com/search.json');
 const params={engine:'google_flights',api_key:key,departure_id:q.from,arrival_id:q.to,gl:'sa',hl:'en',currency:'SAR',type:q.trip==='roundtrip'?'1':'2',outbound_date:q.outbound,adults:String(q.adults),children:String(q.children),travel_class:String(q.class),sort_by:q.cheapest?'2':'1',no_cache:'true'};
 if(q.returnDate)params.return_date=q.returnDate;
 if(q.airlines)params.include_airlines=q.airlines;
 if(q.nonstop)params.stops='1';
 if(token)params.departure_token=token;
 for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 return u.href;
}
const dateTime=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d$/.test(v)&&validDate(v.slice(0,10))?v:'';
const price=v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=1_000_000?v:null;
function extractLeg(offer,q,back=false){
 const items=offer?.flights;
 if(!Array.isArray(items)||items.length<1||items.length>5||!bounded(offer.total_duration,1,10000)||q.nonstop&&items.length!==1)return null;
 const segments=items.map(s=>({from:airportList(s?.departure_airport?.id),to:airportList(s?.arrival_airport?.id),departure:dateTime(s?.departure_airport?.time),arrival:dateTime(s?.arrival_airport?.time),airline:text(s?.airline,65),number:text(s?.flight_number,20),travelClass:text(s?.travel_class,28)}));
 if(segments.some(s=>!s.from||!s.to||s.from.includes(',')||s.to.includes(',')||!s.departure||!s.arrival||!s.airline||!s.number||!s.travelClass)||segments.some((s,i)=>i&&segments[i-1].to!==s.from))return null;
 const first=segments[0],last=segments.at(-1),from=back?q.to:q.from,to=back?q.from:q.to,date=back?q.returnDate:q.outbound;
 if(!from.split(',').includes(first.from)||!to.split(',').includes(last.to)||first.departure.slice(0,10)!==date)return null;
 if(q.airlines&&segments.some(s=>!q.airlines.split(',').includes(s.number.replace(/\s/g,'').slice(0,2))))return null;
 const expected=['','economy','premium economy','business','first'];
 if(segments.some(s=>s.travelClass.toLowerCase()!==expected[q.class]))return null;
 const stops=segments.slice(0,-1).map(s=>s.to);
 return {segments,from:first.from,to:last.to,departure:first.departure,arrival:last.arrival,airlines:[...new Set(segments.map(s=>s.airline))].join(' / '),numbers:segments.map(s=>s.number).join(' · '),duration:offer.total_duration,stops,travelClass:first.travelClass};
}
function googleLink(value,q){
 try{const u=new URL(value);if(u.protocol==='https:'&&u.hostname==='www.google.com'&&u.pathname==='/travel/flights'&&!u.username&&!u.password&&!u.port&&![...u.searchParams.keys()].some(k=>/token|secret|key|auth|session/i.test(k)))return u.href;}catch{}
 const u=new URL('https://www.google.com/travel/flights');u.searchParams.set('q',`Flights from ${q.from} to ${q.to} on ${q.outbound}${q.returnDate?' returning '+q.returnDate:''}`);return u.href;
}
const offers=data=>[...(Array.isArray(data?.best_flights)?data.best_flights:[]),...(Array.isArray(data?.other_flights)?data.other_flights:[])].slice(0,45);
function bagText(offer){
 // Never interpret ambiguous fare information as an included checked bag.
 const raw=Array.isArray(offer?.extensions)?offer.extensions:[];
 const b=raw.filter(x=>typeof x==='string'&&/(?:checked bag|carry.on bag|baggage|bag and fare)/i.test(x)).map(x=>text(x,85)).slice(0,2);
 return b.length?b.join(' · '):'Baggage allowance not confirmed';
}
async function request(q,key,fetcher,token){
 const response=await fetcher(endpoint(q,key,token),{signal:AbortSignal.timeout(14000),headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('Flight provider unavailable');
 const data=await response.json();
 if(data?.error||data?.search_metadata?.status!=='Success')throw Error('Flight provider unavailable');
 return data;
}
export async function searchFlightOptions(q,env=process.env,fetcher=fetch){
 if(!env.SERPAPI_API_KEY)return {state:'not_configured',results:[]};
 try{
  const first=await request(q,env.SERPAPI_API_KEY,fetcher);
  const out=offers(first).map(o=>({o,leg:extractLeg(o,q),price:price(o.price)})).filter(x=>x.leg&&x.price!==null);
  if(q.cheapest)out.sort((a,b)=>a.price-b.price);
  let options=[];
  if(q.trip==='oneway')options=out.map(x=>({outbound:x.leg,price:x.price,baggage:bagText(x.o),url:googleLink(first.search_metadata?.google_flights_url,q)}));
  else {
   // Outbound results alone do not describe a round trip. Retrieve the
   // matching return leg using its provider token; use only final quoted price.
   const chosen=out.filter(x=>typeof x.o.departure_token==='string'&&x.o.departure_token.length<4000).slice(0,3);
   const returns=await Promise.allSettled(chosen.map(async x=>{
    const next=await request(q,env.SERPAPI_API_KEY,fetcher,x.o.departure_token);
    return offers(next).map(o=>({leg:extractLeg(o,q,true),price:price(o.price),o})).filter(y=>y.leg&&y.price!==null).map(y=>({outbound:x.leg,returnLeg:y.leg,price:y.price,baggage:bagText(y.o),url:googleLink(next.search_metadata?.google_flights_url,q)}));
   }));
   options=returns.flatMap(r=>r.status==='fulfilled'?r.value:[]);
  }
  if(q.cheapest)options.sort((a,b)=>a.price-b.price);
  const seen=new Set();options=options.filter(o=>{const k=[o.outbound.numbers,o.outbound.departure,o.returnLeg?.numbers,o.returnLeg?.departure].join('|');if(seen.has(k))return false;seen.add(k);return true;}).slice(0,3);
  return {state:options.length?'complete':'unavailable',results:options.map(o=>({...o,currency:'SAR',passengers:q.adults+q.children}))};
 }catch{return {state:'unavailable',results:[]};}
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const duration=v=>`${Math.floor(v/60)}h ${v%60}m`;
const stopText=l=>l.stops.length?`${l.stops.length} stop${l.stops.length===1?'':'s'} · ${l.stops.join(' / ')}`:'Nonstop';
const money=v=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(v)+' SAR';
const clip=(v,n)=>v.length>n?v.slice(0,n-1)+'…':v;
const t=(x,y,v,size=26,fill='#172b4d',weight='400',anchor='start')=>`<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}">${esc(v)}</text>`;
function legSvg(l,y,label){
 const a=l.departure.split(' '),b=l.arrival.split(' ');
 return `<rect x="32" y="${y}" width="936" height="225" rx="24" fill="#F3F7FB"/>`+
  t(60,y+37,label,22,'#49729c','700')+t(940,y+37,clip(l.numbers+' · '+l.travelClass,48),21,'#49729c','400','end')+
  t(60,y+92,l.from,42,'#112c4d','700')+t(940,y+92,l.to,42,'#112c4d','700','end')+
  `<path d="M220 ${y+82} H780" stroke="#91b9e5" stroke-width="3" stroke-dasharray="8 8"/><circle cx="500" cy="${y+82}" r="20" fill="#008cff"/><path d="M488 ${y+82} h24 m-10 -10 l10 10 -10 10" stroke="#fff" stroke-width="3" fill="none"/>`+
  t(60,y+131,a[1],35,'#172b4d','700')+t(940,y+131,b[1],35,'#172b4d','700','end')+
  t(60,y+162,a[0],23,'#526985')+t(940,y+162,b[0],23,'#526985','400','end')+
  t(500,y+131,duration(l.duration),25,'#172b4d','700','middle')+t(500,y+162,stopText(l),22,'#526985','400','middle')+
  t(60,y+202,clip(l.airlines,73),23,'#526985');
}
export function flightCardSvg(o,number=1){
 const h=o.returnLeg?780:535, footer=o.returnLeg?645:400;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="${h}" viewBox="0 0 1000 ${h}" font-family="Noto Sans,DejaVu Sans,sans-serif"><rect width="1000" height="${h}" rx="28" fill="#fff"/><rect x="24" y="22" width="952" height="104" rx="23" fill="#E9F4FF"/><circle cx="70" cy="74" r="27" fill="#008cff"/>`+
 t(70,83,number,27,'#fff','700','middle')+t(113,65,'RePay · Flights',28,'#006bc6','700')+t(113,100,o.returnLeg?'Round trip':'One way',23,'#49729c')+
 t(946,75,money(o.price),43,'#006bc6','700','end')+t(946,104,`Displayed fare · ${o.passengers} traveler${o.passengers===1?'':'s'}`,20,'#49729c','400','end')+
 legSvg(o.outbound,145,'OUTBOUND')+(o.returnLeg?legSvg(o.returnLeg,390,'RETURN'):'')+
 t(34,footer,clip(o.baggage,79),23,'#526985')+
 t(34,footer+35,'Airport-local times · Price & availability may change',21,'#526985')+
 t(34,footer+75,'RePay',27,'#008cff','700')+t(965,footer+75,'Flight options',21,'#526985','400','end')+'</svg>';
}
export function flightCaption(o,language='ar'){
 const en=language==='en';
 const leg=l=>`${l.airlines} · ${l.numbers}\n${l.from} ${l.departure} → ${l.to} ${l.arrival}\n${duration(l.duration)} · ${stopText(l)} · ${l.travelClass}`;
 return `${money(o.price)}\n${en?'Outbound':'الذهاب'}: ${leg(o.outbound)}${o.returnLeg?'\n'+(en?'Return':'العودة')+': '+leg(o.returnLeg):''}\n${o.baggage}\n${en?'Airport-local times. Fare may change.':'الأوقات محلية لكل مطار. السعر قابل للتغيير.'}`.slice(0,950);
}
export async function renderFlightPng(svg){
 // Input is generated above from escaped, validated provider fields. No
 // external images/fonts, paths, scripts, or network requests.
 return new Promise((resolve,reject)=>{
  const p=spawn('rsvg-convert',['--format=png'],{stdio:['pipe','pipe','ignore']});
  let chunks=[],size=0;const timeout=setTimeout(()=>{p.kill();reject(Error('Card render timeout'));},5000);
  p.on('error',e=>{clearTimeout(timeout);reject(e);});p.stdin.on('error',()=>{});
  p.stdout.on('data',c=>{size+=c.length;if(size>450000){p.kill();reject(Error('Card too large'));}else chunks.push(c);});
  p.on('close',code=>{clearTimeout(timeout);if(code!==0||!size||size>450000)return reject(Error('Card render failed'));resolve(Buffer.concat(chunks).toString('base64'));});
  p.stdin.end(svg);
 });
}
export async function presentFlightOptions(options,language,renderer=renderFlightPng){
 return Promise.all(options.slice(0,3).map(async(o,i)=>{
  const caption=flightCaption(o,language);
  let data;try{data=await renderer(flightCardSvg(o,i+1));}catch{}
  return {title:`${o.outbound.airlines} · ${o.outbound.from}–${o.outbound.to} · ${money(o.price)}`,url:o.url,domain:'google.com',card:{kind:'flight',caption,...(data?{data}:{})}};
 }));
}
