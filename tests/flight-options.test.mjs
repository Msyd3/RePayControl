import test from 'node:test';
import assert from 'node:assert/strict';
import {validateFlightQuery,searchFlightOptions,flightCardSvg,presentFlightOptions} from '../src/flight-options.mjs';
import {agentLabReply} from '../src/agent-lab.mjs';
import {redactMessage} from '../src/agent-answers.mjs';
const date='2027-01-05',ret='2027-01-10';
const query={from:'RUH',to:'LHR,LGW',outbound:date,trip:'roundtrip',returnDate:ret,adults:1,children:0,class:1,airlines:'SV,RX',cheapest:true,nonstop:false};
const q=validateFlightQuery(query,'2026-12-17');
const json=v=>new Response(JSON.stringify(v),{status:200});
const response=(offers)=>({search_metadata:{status:'Success',google_flights_url:'https://www.google.com/travel/flights?hl=en'},best_flights:offers});
function offer({back=false,price=1700,number='SV 115',hour='03:10',token='provider-token',airport='LHR'}={}){
 return {price,total_duration:420,departure_token:token,extensions:['Checked baggage for a fee'],flights:[{departure_airport:{id:back?airport:'RUH',time:(back?ret:date)+' '+hour},arrival_airport:{id:back?'RUH':airport,time:(back?ret:date)+' 10:20'},airline:'Saudia',flight_number:number,travel_class:'Economy'}]};
}
test('only valid complete flight queries; no assumed return date, passengers or overlapping airports',()=>{
 assert.ok(q);assert.equal(validateFlightQuery({...query,returnDate:''},'2026-12-17'),null);
 assert.equal(validateFlightQuery({...query,adults:0},'2026-12-17'),null);
 assert.equal(validateFlightQuery({...query,to:'RUH'},'2026-12-17'),null);
 assert.equal(validateFlightQuery({...query,outbound:'2027-02-31'},'2026-12-17'),null);
});
test('actual return leg uses same provider departure token; complete fares sorted and airport-local dates',async()=>{
 const calls=[];
 const result=await searchFlightOptions(q,{SERPAPI_API_KEY:'test'},async url=>{
  const p=new URL(url).searchParams;calls.push(p);
  assert.equal(p.get('currency'),'SAR');assert.equal(p.get('include_airlines'),'SV,RX');
  if(!p.has('departure_token'))return json(response([offer({price:2000,token:'first'}),offer({price:2100,token:'second',hour:'08:10'}),offer({price:100,number:'XX 1'})]));
  return json(response([offer({back:true,price:p.get('departure_token')==='first'?2100:1900,number:'SV 116'}),offer({back:true,price:10,number:'XX 1'})]));
 });
 assert.equal(calls.length,3);assert.equal(result.state,'complete');assert.equal(result.results.length,2);
 assert.equal(result.results[0].price,1900);assert.equal(result.results[0].outbound.departure,date+' 08:10');assert.equal(result.results[0].returnLeg.departure,ret+' 03:10');
 assert.match(flightCardSvg(result.results[0]),/1,900 SAR/);assert.match(flightCardSvg(result.results[0]),/Checked baggage for a fee/);
 const cards=await presentFlightOptions(result.results,'ar',async svg=>{assert.match(svg,/RePay · Flights/); return 'synthetic-render';});
 assert.equal(cards[0].card.data,'synthetic-render');assert.match(cards[0].card.caption,/الأوقات محلية/);assert.equal(cards[0].image,undefined);
});
test('no missing provider key, no invented fare or return flight',async()=>{
 assert.equal((await searchFlightOptions(q,{},()=>{throw Error('must not call')})).state,'not_configured');
 const unavailable=await searchFlightOptions(q,{SERPAPI_API_KEY:'test'},async url=>new URL(url).searchParams.has('departure_token')?json(response([])):json(response([offer()])));
 assert.equal(unavailable.state,'unavailable');assert.equal(unavailable.results.length,0);
});
test('ISO dates survive privacy filtering but phone numbers remain redacted',()=>{
 assert.match(redactMessage('Flight 2027-01-05 return 2027-01-10'),/2027-01-05/);
 assert.match(redactMessage('اتصل 0501234567'),/محجوب/);
});
test('flight planner calls real structured provider only and returns cards with grounded data',async()=>{
 const d=new Date();d.setUTCDate(d.getUTCDate()+30);const out=d.toISOString().slice(0,10);
 const result=await agentLabReply({messages:[{role:'user',content:`Find a one-way flight from Riyadh to London on ${out}, one adult, Saudia only`}]},{AGENT_MODEL_BASE_URL:'https://model.example/v1',AGENT_MODEL_API_KEY:'test',SERPAPI_API_KEY:'abc'},async (url,opts)=>{
  if(url.startsWith('https://model.example'))return json({choices:[{message:{content:JSON.stringify({reply:'Looking...',skill:'travel',intent:'compare',status:'ready_to_search',flightQuery:{...query,outbound:out,trip:'oneway',airlines:'SV'}})}}]});
  const o=offer();o.flights[0].departure_airport.time=out+' 03:10';o.flights[0].arrival_airport.time=out+' 10:20';return json(response([o]));
 });
 assert.equal(result.search.provider,'flight-options');assert.equal(result.search.results[0].card.kind,'flight');
 assert.match(result.search.results[0].card.caption,/1,700 SAR/);assert.equal(result.intent,'book');
});
