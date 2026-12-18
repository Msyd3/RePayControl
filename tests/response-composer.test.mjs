import test from 'node:test';
import assert from 'node:assert/strict';
import {composeChannelReply} from '../src/response-composer.mjs';
const options=[{title:'Option 1',url:'https://example.com/one',domain:'example.com'},{title:'Option 2',url:'https://example.com/two',domain:'example.com'}];
const plan={skill:'search',intent:'search',status:'ready_to_search',reply:'Here is the answer.',search:{state:'complete',results:options}};
test('normal answers keep references private and do not fetch photos',async()=>{
 const response=await composeChannelReply({...plan,showSources:false},{enrich:async()=>{throw Error('unexpected enrichment')}});
 assert.equal(response.reply,'Here is the answer.');assert.deepEqual(response.results,[]);assert.equal(response.references.length,2);assert.equal(response.service,undefined);
});
test('option replies preserve result order and grounded images with no execution',async()=>{
 const response=await composeChannelReply({...plan,skill:'shopping',intent:'order',showSources:true,followUp:'Which one?'},{enrich:async results=>results.map(o=>({...o,image:'https://example.com/actual.jpg'}))});
 assert.deepEqual(response.results.map(o=>o.title),options.map(o=>o.title));assert.ok(response.results.every(o=>o.image));
 assert.equal(response.followUp,'Which one?');assert.deepEqual(response.service,{kind:'order',status:'options_ready',executionAllowed:false});
});
test('failed image enrichment still returns links and complete text results',async()=>{
 const response=await composeChannelReply({...plan,skill:'shopping',intent:'order',showSources:true},{enrich:async()=>{throw Error('photo provider unavailable')}});
 assert.deepEqual(response.results,options);
});
test('flight cards with the same provider URL preserve individual options',async()=>{
 const flights=options.map(o=>({...o,url:'https://example.com/flights',card:{kind:'flight',caption:o.title}}));
 const response=await composeChannelReply({...plan,skill:'travel',intent:'book',showSources:true,search:{state:'complete',provider:'flight-options',results:flights}},{enrich:async()=>{throw Error('not needed')}});
 assert.deepEqual(response.results,flights);assert.equal(response.service.executionAllowed,false);
});
test('clarifying a travel task yields non-executable booking metadata',async()=>{
 const response=await composeChannelReply({skill:'travel',intent:'compare',status:'clarifying',reply:'What date?'});
 assert.deepEqual(response.service,{kind:'booking',status:'clarifying',executionAllowed:false});
});
