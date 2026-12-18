import test from 'node:test';
import assert from 'node:assert/strict';
import {agentLabReply,displaySearch,taskMemoryHint} from '../src/agent-lab.mjs';
import {travelContext,nextDayOfMonth} from '../src/travel-context.mjs';
const msgs=(...texts)=>texts.map((content,i)=>({role:i%2?'assistant':'user',content}));
const fail=()=>{throw Error('no model or web call expected')};
test('day-only date selects nearest occurrence in Riyadh calendar, including year change',()=>{
 assert.equal(nextDayOfMonth(5,'2026-12-17'),'2027-01-05');
 assert.equal(nextDayOfMonth(5,'2026-12-01'),'2026-12-05');
 assert.equal(nextDayOfMonth(31,'2026-04-30'),null);
 assert.equal(travelContext(msgs('أبي تذكرة إلى لندن بتاريخ ٥'),{preferredDepartureAirport:'RUH'},'2026-12-17').outbound,'2027-01-05');
 assert.equal(travelContext(msgs('أبي تذكرة إلى لندن بتاريخ ٥ يناير'),{},'2026-12-17').outbound,null);
 assert.equal(travelContext(msgs('أبي رحلة للندن','متى تاريخ الذهاب؟','5'),{},'2026-12-17').outbound,'2027-01-05');
 assert.equal(travelContext(msgs('أبي رحلة للندن','متى تاريخ العودة؟','5'),{},'2026-12-17').outbound,null);
});
test('a new generic flight request never repeats an old destination silently',async()=>{
 const result=await agentLabReply({messages:msgs('أبي تذكرة')},{},fail,{preferredDepartureAirport:'RUH',lastTravelDestination:'LON'});
 assert.match(result.reply,/لندن.*مكان ثاني/);assert.equal(result.status,'clarifying');
 const fresh=await agentLabReply({messages:msgs('أبي تذكرة')},{},fail,{preferredDepartureAirport:'RUH'});
 assert.match(fresh.reply,/وين تبي تسافر/);
 const history=await agentLabReply({messages:msgs('أبي رحلة إلى لندن','أرسلت لك الخيارات','أبي تذكرة')},{},fail);
 assert.match(history.reply,/لندن.*مكان ثاني/);
});
test('saved origin is reused but explicit new origin takes precedence',()=>{
 const old={preferredDepartureAirport:'RUH',lastTravelDestination:'LON'};
 assert.equal(travelContext(msgs('أبي رحلة لباريس يوم 5'),old,'2026-12-17').departing.code,'RUH');
 assert.equal(travelContext(msgs('أبي رحلة من جدة إلى باريس يوم 5'),old,'2026-12-17').departing.code,'JED');
 assert.equal(travelContext(msgs('أبي رحلة لباريس يوم 5'),old,'2026-12-17').freshNamed,true);
});
test('new destination uses only fresh itinerary context; the model still receives airport preference',async()=>{
 let req;
 const response=await agentLabReply({messages:msgs('أبي رحلة إلى لندن يوم 10','ذهاب وعودة؟','أبي تذكرة إلى باريس بتاريخ 5')},{AGENT_MODEL_API_KEY:'test'},async(_url,opt)=>{
  req=JSON.parse(opt.body);
  return Response.json({choices:[{message:{content:JSON.stringify({reply:'ذهاب فقط أو ذهاب وعودة؟',status:'clarifying',skill:'travel'})}}]});
 },{preferredDepartureAirport:'RUH',lastTravelDestination:'LON'});
 assert.match(req.messages[0].content,/RUH/);assert.equal(req.messages.length,2);
 assert.doesNotMatch(req.messages[1].content,/لندن/);assert.equal(response.showSources,false);
});
test('informational evidence is hidden by default; pictures and booking options remain visible',()=>{
 const search={results:[{title:'Official evidence',url:'https://example.com/fixture'}]};
 assert.equal(displaySearch({skill:'search',intent:'search',search},'متى مباراة الهلال الجاية؟'),false);
 assert.equal(displaySearch({skill:'search',intent:'search',search},'متى مباراة الهلال؟ مع المصدر'),true);
 assert.equal(displaySearch({skill:'shopping',intent:'compare',search},'أبي نفس هذا الإبريق'),true);
 assert.equal(displaySearch({skill:'restaurants',intent:'book',search},'أبي أقرب مطعم'),true);
 assert.equal(displaySearch({skill:'travel',intent:'book',search:{...search,provider:'flight-options'}},'أبي رحلة'),true);
});
test('source follow-up returns only the authenticated prior evidence, not a new hallucinated source',async()=>{
 const refs=[{title:'المصدر الرسمي',url:'https://example.com/fixture',domain:'example.com'}];
 const r=await agentLabReply({messages:msgs('المصدر؟')},{},fail,{lastReferences:refs});
 assert.equal(r.showSources,true);assert.deepEqual(r.search.results,refs);
 const absent=await agentLabReply({messages:msgs('المصدر؟')},{},fail);
 assert.match(absent.reply,/أي معلومة/);
});
test('nearest request does not treat an earlier flight destination as current location',async()=>{
 const r=await agentLabReply({messages:msgs('أبي رحلة إلى لندن','أكيد','أبي أقرب مطعم')},{},fail);
 assert.match(r.reply,/أي مدينة أو حي/);
});

test('active task memory is passed as bounded data, never an approval',async()=>{
 let req;
 const context={activeServiceTask:{kind:'booking',request:'رحلة إلى لندن',details:['من الرياض','يوم 7 يناير'],approval:true,price:100},recalledMemory:['أنا أفضل القهوة']};
 await agentLabReply({messages:msgs('خلها يوم 8')},{AGENT_MODEL_API_KEY:'test'},async(_url,opt)=>{
  req=JSON.parse(opt.body);
  return Response.json({choices:[{message:{content:JSON.stringify({reply:'كم مسافر؟',status:'clarifying',skill:'travel'})}}]});
 },context);
 const prompt=req.messages[0].content;
 assert.match(prompt,/رحلة إلى لندن/);assert.match(prompt,/يوم 7 يناير/);assert.match(prompt,/لا تعتبر وجود مهمة أو خيار موافقة/);
 assert.doesNotMatch(taskMemoryHint(context),/"approval"|"price"/);
 assert.equal(taskMemoryHint({activeServiceTask:{kind:'transfer',request:'secret'}}),'');
 assert.equal(taskMemoryHint({pausedServiceTasks:[context.activeServiceTask]}),'');
});
