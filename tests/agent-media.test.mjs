import test from 'node:test';
import assert from 'node:assert/strict';
import {interpretMedia,speakMedia} from '../src/agent-media.mjs';
const env={AGENT_MODEL_API_KEY:'test',AGENT_MODEL_BASE_URL:'https://api.x.ai/v1'};
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Jj9sAAAAASUVORK5CYII=';
const json=v=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});
test('vision returns safe description without uploading image to search',async()=>{
 const result=await interpretMedia({kind:'image',mime:'image/png',data:png,caption:'وش هذا؟'},env,async(url,options)=>{
  assert.equal(url,'https://api.x.ai/v1/responses');
  const body=JSON.parse(options.body);assert.equal(body.input[1].content[0].image_url,'data:image/png;base64,'+png);
  return json({output_text:JSON.stringify({sensitive:false,description:'حذاء أبيض',answer:'حذاء رياضي',search:false})});
 });
 assert.equal(result.description,'حذاء أبيض');assert.equal(result.results.length,0);
});
test('sensitive images do not produce searchable or retained description',async()=>{
 let calls=0; const result=await interpretMedia({kind:'image',mime:'image/png',data:png},env,async()=>{calls++;return json({output_text:'{"sensitive":true,"query":"secret","search":true}'});});
 assert.equal(result.description,'');assert.equal(calls,1);
});
test('audio is transcribed using multipart and PCI redaction',async()=>{
 const result=await interpretMedia({kind:'audio',mime:'audio/ogg',data:Buffer.from('OggS synthetic audio').toString('base64')},env,async(url,options)=>{
  assert.equal(url,'https://api.x.ai/v1/stt');assert.equal(options.body.get('redact'),'pci');assert.equal(options.body.get('file').type,'audio/ogg');
  return json({text:'ذكرني بعد دقيقتين',language:'ar',duration:2});
 });
 assert.equal(result.transcript,'ذكرني بعد دقيقتين');
});
test('invalid attachment never reaches provider',async()=>{
 await assert.rejects(interpretMedia({kind:'image',mime:'image/jpeg',data:png},env,async()=>assert.fail('must not call provider')),e=>e.status===400);
});
test('speech uses Arabic language and returns MP3',async()=>{
 const data=Buffer.from('ID3 synthetic mp3 audio');
 const out=await speakMedia({text:'هلا محمد',language:'ar'},env,async(url,options)=>{
  assert.equal(url,'https://api.x.ai/v1/tts');assert.equal(JSON.parse(options.body).language,'ar-SA');
  return new Response(data,{headers:{'content-type':'audio/mpeg'}});
 });
 assert.equal(out.data,data.toString('base64'));
});

test('product photo search gives one compact answer, source cards and a useful follow-up',async()=>{
  const out=await interpretMedia({kind:'image',mime:'image/png',data:png,caption:'ابي نفسه'}, {...env,WEB_SEARCH_PROVIDER:'firecrawl',WEB_SEARCH_API_KEY:'test'},async(url,opt)=>{
    if(url.endsWith('/responses'))return json({output_text:JSON.stringify({sensitive:false,description:'إبريق ذهبي بمقبض أسود',answer:'هذا وصف الصورة المطول ولا ينبغي أن يظهر مرة ثانية',search:true,query:'شراء إبريق ذهبي بمقبض أسود'})});
    if(url.endsWith('/search'))return json({data:{web:[{title:'إبريق ذهبي',description:'سعة 2 لتر، 46.50 ريال',url:'https://shop.example/kettle',image:'https://cdn.example.com/kettle.jpg'}]}});
    if(url.endsWith('/scrape'))return json({data:{markdown:'إبريق ذهبي، 2 لتر، 46.50 ريال'}});
    return json({choices:[{message:{content:JSON.stringify({answer:'لقيت لك خيار قريب، لترين بـ46.50 ريال.',sourceIds:[1],labels:[{id:1,title:'إبريق ذهبي، 2 لتر'}]})}}]});
  });
  assert.equal(out.reply,'لقيت لك خيار قريب، لترين بـ46.50 ريال.');
  assert.equal(out.followUp,'أي خيار تبي أجهز لك طلبه؟');
  assert.equal(out.results[0].image,'https://cdn.example.com/kettle.jpg');
  assert.equal(out.results[0].title,'إبريق ذهبي، 2 لتر');
});
