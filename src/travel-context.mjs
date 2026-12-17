// Profile preferences are separate from one-off itinerary slots. Never infer
// physical location from a flight origin, or silently repeat an old trip.
const places=[
 ['RUH','الرياض','Riyadh','(?:ال)?رياض|riyadh'],
 ['JED','جدة','Jeddah','جد[هة]|jeddah|jiddah'],
 ['DMM','الدمام','Dammam','الدمام|dammam'],
 ['MED','المدينة المنورة','Medina','المدينة(?: المنورة)?|medina|madinah'],
 ['AHB','أبها','Abha','[أا]بها|abha'],
 ['TUU','تبوك','Tabuk','تبوك|tabuk'],
 ['ELQ','القصيم','Qassim','القصيم|بريدة|qassim|buraidah'],
 ['GIZ','جازان','Jazan','جازان|جيزان|jazan|jizan'],
 ['LON','لندن','London','لندن|london'],
 ['PAR','باريس','Paris','باريس|paris'],
 ['DXB','دبي','Dubai','دبي|dubai'],
 ['DOH','الدوحة','Doha','الدوحة|doha'],
 ['CAI','القاهرة','Cairo','القاهرة|cairo'],
 ['IST','إسطنبول','Istanbul','[إا]سطنبول|istanbul'],
 ['AUH','أبوظبي','Abu Dhabi','[أا]بو ?ظبي|abu dhabi'],
 ['BAH','البحرين','Bahrain','البحرين|bahrain'],
 ['KWI','الكويت','Kuwait','الكويت|kuwait'],
 ['MCT','مسقط','Muscat','مسقط|muscat'],
 ['NYC','نيويورك','New York','نيو ?يورك|new york']
].map(([code,ar,en,pattern])=>({code,ar,en,pattern,rx:new RegExp('(?:^|[^\\p{L}\\p{N}])(?:'+pattern+'|'+code+')(?=$|[^\\p{L}\\p{N}])','iu')}));
const byCode=code=>places.find(p=>p.code===code);
const arDigits=s=>String(s||'').replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
const travelRx=/طيران|تذكر[هة]|تذاكر|رحل[هة]|رحلات|سفر|اسافر|أسافر|بسافر|flight|airline|airfare|plane ticket|travel/i;
const freshRx=/^(?:(?:ابي|أبي|ابغى|أبغى|ابغا|اريد|أريد|ودي|احتاج|أحتاج|ممكن|لو سمحت|دور لي|ابحث لي|أبحث لي|احجز لي|أحجز لي|جهز لي|i (?:want|need|would like)|find me|book me|looking for)\s+)?(?:تذكر[هة](?: طيران)?|تذاكر(?: طيران)?|رحل[هة](?: طيران)?|رحلات(?: طيران)?|طيران|(?:a |some )?(?:flight|plane ticket|flights|airfare))(?:\s*(?:جديدة|new))?[.؟?!\s]*$/iu;
const continuationRx=/^(?:كمل|كمّل|نفس|مثل قبل|ارجع ل|أرجع ل|continue|same|as before)|(?:نفس الرحلة|الرحلة السابقة|same trip)/iu;
const placeAfter=(text,marker)=>places.find(p=>new RegExp('(?:^|[^\\p{L}])(?:'+marker+')\\s*(?:مطار\\s*|airport\\s*)?(?:'+p.pattern+'|'+p.code+')(?=$|[^\\p{L}\\p{N}])','iu').test(text||''));
const origin=text=>placeAfter(text,'من|from|departing from|leaving from');
const destination=text=>placeAfter(text,'الى|إلى|الي|إلي|لـ?|على|to|destination');
const preference=text=>placeAfter(text,'انا من|أنا من|انا ساكن في|أنا ساكن في|اسكن في|أسكن في|مطار انطلاقي|مطار الانطلاق|افضل مطار|أفضل مطار|i live in|i am from|i.m from|my home airport is|my departure airport is')||(/(?:بطلع|اطلع|أطلع|اغادر|أغادر|انطلق|أنطلق|بسافر|اسافر|أسافر|رحلتي|انطلاقي|leave|depart|fly|flying)\b|(?:بطلع|اطلع|أطلع|اغادر|أغادر|انطلق|أنطلق|بسافر|اسافر|أسافر|رحلتي|انطلاقي)/iu.test(text||'')?origin(text):null);
export const todayInRiyadh=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function nextDayOfMonth(day,today){
 if(!Number.isInteger(day)||day<1||day>31||!/^\d{4}-\d{2}-\d{2}$/.test(today))return null;
 const [y,m,d]=today.split('-').map(Number);
 const month=m-1+(day<d?1:0);
 const dt=new Date(Date.UTC(y,month,day));
 if(dt.getUTCDate()!==day)return null;
 return dt.toISOString().slice(0,10);
}
export function travelContext(messages,profile={},today=todayInRiyadh()){
 const current=messages.at(-1)?.content||'', prior=messages.slice(0,-1), prev=prior.at(-1);
 const previousUsers=prior.filter(m=>m.role==='user');
 const priorTrip=previousUsers.slice().reverse().find(m=>travelRx.test(m.content)&&destination(m.content));
 const savedOrigin=byCode(profile?.preferredDepartureAirport)||previousUsers.slice().reverse().map(m=>preference(m.content)).find(Boolean);
 const lastDestination=byCode(profile?.lastTravelDestination)||destination(priorTrip?.content);
 const departing=origin(current)||preference(current)||savedOrigin;
 const destinationPrompt=prev?.role==='assistant'&&/(?:وجهة|وين تبي تسافر|وين بتسافر|إلى وين|مكان ثاني|where would you like to fly|where are you flying|destination|somewhere else)/iu.test(prev.content);
 const explicitDest=destination(current)||(destinationPrompt?places.find(p=>new RegExp('^(?:'+p.pattern+'|'+p.code+')[؟?!.]?$','iu').test(current.trim())):null);
 const fresh=freshRx.test(current);
 const recentTravel=prior.slice(-4).some(m=>travelRx.test(m.content));
 const datePrompt=prev?.role==='assistant'&&/(?:تاريخ|يوم|متى|date|when)/iu.test(prev.content)&&!/(?:عود[هة]|الرجوع|return|back)/iu.test(prev.content);
 const normalized=arDigits(current).trim();
 // A day number is resolved only in travel/date context, not a random number,
 // amount, explicit month, year, full date or return-date answer.
 const day=(travelRx.test(current)||recentTravel)&&!/(?:عود[هة]|الرجوع|return|back)/iu.test(current)
    ? normalized.match(/(?:^|\s)(?:بتاريخ|تاريخ|يوم|on(?: the)?)\s*(\d{1,2})(?:\s*[؟?!.،]?$)/iu)|| (datePrompt?normalized.match(/^(\d{1,2})[؟?!.]?$/):null):null;
 const outbound=day?nextDayOfMonth(Number(day[1]),today):null;
 const confirmingDestination=prev?.role==='assistant'&&/(?:نكمل.{0,45}(?:وجهة|رحل[هة])|مكان ثاني|مكان آخر|another destination|somewhere else)/iu.test(prev.content);
 const freshNamed=travelRx.test(current)&&!!explicitDest&&!continuationRx.test(current)&&/^(?:ابي|أبي|ابغى|أبغى|ودي|احتاج|أحتاج|اريد|أريد|i want|i need|find me|book me)/iu.test(current)&&!/(?:نفس|بدل|غير|بدلا|بدلاً|instead|change|switch)/iu.test(current);
 const boundary=messages.findLastIndex(m=>m.role==='user'&&(freshRx.test(m.content)||travelRx.test(m.content)&&destination(m.content)&&/^(?:ابي|أبي|ابغى|أبغى|ودي|احتاج|أحتاج|اريد|أريد|i want|i need|find me|book me)/iu.test(m.content)&&!/(?:نفس|بدل|غير|بدلاً|instead|change|switch)/iu.test(m.content)));
 return {fresh, freshNamed, boundary,departing,explicitDest,lastDestination,outbound,invalidDay:!!day&&!outbound,
   isTravel:travelRx.test(current)||recentTravel&&(!!day||!!explicitDest),continuation:continuationRx.test(current),confirmingDestination};
}
export function freshTravelReply(t,english){
 if(t.lastDestination)return english?`Do you want to continue with ${t.lastDestination.en}, or travel somewhere else?`:`تبي نكمل على رحلة ${t.lastDestination.ar}، أو تبي تروح مكان ثاني؟`;
 return english?'Where would you like to fly?':'وين تبي تسافر؟';
}
