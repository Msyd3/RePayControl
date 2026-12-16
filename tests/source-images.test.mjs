import test from 'node:test';
import assert from 'node:assert/strict';
import {webSearch,attachSourceImages,publicImageUrl} from '../src/web-search.mjs';
const env={WEB_SEARCH_PROVIDER:'firecrawl',WEB_SEARCH_API_KEY:'synthetic'};
const json=v=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});
test('image search attaches only exact matching landing page, not different product from same seller',async()=>{
 const search=await webSearch({query:'blue mug'},env,async(url,options)=>{
  const request=JSON.parse(options.body);assert.deepEqual(request.sources,[{type:'web'},{type:'images'}]);
  return json({data:{web:[
   {title:'Blue mug',url:'https://shop.example.com/mug'},
   {title:'Red mug',url:'https://shop.example.com/red'}
  ],images:[
   {url:'https://shop.example.com/mug',imageUrl:'https://cdn.example.com/blue.jpg'},
   {url:'https://shop.example.com/unrelated',imageUrl:'https://cdn.example.com/red.jpg'}
  ]}});
 });
 assert.equal(search.results[0].image,'https://cdn.example.com/blue.jpg');
 assert.equal(search.results[1].image,'');
});
test('selected source photos enriched from actual page metadata, without invented images',async()=>{
 const result=await attachSourceImages([
  {title:'Restaurant',url:'https://food.example.com/restaurant',domain:'food.example.com'},
  {title:'Other place',url:'https://food.example.com/place',domain:'food.example.com'},
  {title:'Maps',url:'https://www.google.com/maps/search/?api=1&query=Riyadh',domain:'google.com'}
 ],env,async(url,options)=>{
  const request=JSON.parse(options.body);
  assert.ok(request.url.startsWith('https://food.example.com/'));
  return json({data:{markdown:'Public menu',metadata:{ogImage:request.url.endsWith('/restaurant')?'https://cdn.example.com/restaurant.jpg':'https://cdn.example.com/logo.png'}}});
 });
 assert.equal(result[0].image,'https://cdn.example.com/restaurant.jpg');
 assert.equal(result[1].image,undefined);assert.equal(result[2].image,undefined);
});
test('private, signed, unsupported, or irrelevant image URLs are not forwarded',()=>{
 for(const u of ['http://example.com/a.jpg','https://127.0.0.1/a.jpg','https://localhost/a.jpg','https://private.local/a.jpg','https://foo.repay.sa/a.jpg','https://example.com/logo.png','https://example.com/a.svg','https://example.com/a.jpg?token=a','https://user:pass@example.com/a.jpg'])
  assert.equal(publicImageUrl(u),'',u);
 assert.equal(publicImageUrl('https://cdn.example.com/photo.jpg?width=800'),'https://cdn.example.com/photo.jpg?width=800');
});
test('missing images never block source links, duplicate photos are omitted',async()=>{
 const result=await attachSourceImages([
  {title:'A',url:'https://example.com/a',image:'https://cdn.example.com/a.jpg'},
  {title:'B',url:'https://example.com/b',image:'https://cdn.example.com/a.jpg'},
  {title:'C',url:'https://example.com/c'}
 ],env,async()=>{throw Error('timeout')});
 assert.equal(result[0].image,'https://cdn.example.com/a.jpg');
 assert.equal(result[1].image,undefined);assert.equal(result[2].url,'https://example.com/c');
});
