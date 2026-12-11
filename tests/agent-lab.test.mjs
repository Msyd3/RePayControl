import test from 'node:test';
import assert from 'node:assert/strict';
import { agentLabReply } from '../src/agent-lab.mjs';

test('agent lab applies one general agent policy and returns a bounded skill plan', async () => {
  let request;
  const result = await agentLabReply({ messages: [{ role:'user', content:'أبي أحجز مطعم في الرياض' }] }, {
    AGENT_MODEL_API_KEY:'test-key', AGENT_MODEL_BASE_URL:'https://model.example/v1', AGENT_MODEL_NAME:'test-model',
  }, async (_url, options) => {
    request = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices:[{ message:{ content:JSON.stringify({ reply:'أكيد 🍽️ وش الوقت؟', skill:'restaurants', intent:'book', status:'clarifying', presentation:'visual_cards', missing:['الوقت'], plan:['أحدد المطاعم المناسبة'] }) } }] }), { status:200 });
  });
  assert.equal(result.skill, 'restaurants');
  assert.equal(result.presentation, 'visual_cards');
  assert.deepEqual(result.missing, ['الوقت']);
  assert.match(request.messages[0].content, /السعودية/);
  assert.match(request.messages[0].content, /بطاقة/);
});

test('agent lab requires generic server-only model configuration', async () => {
  await assert.rejects(() => agentLabReply({ messages:[{ role:'user', content:'مرحبا' }] }, {}), /AGENT_MODEL_API_KEY/);
});

test('search skill stays provider-neutral while Firecrawl is an adapter', async () => {
  const calls = [];
  const result = await agentLabReply({ messages:[{ role:'user', content:'أبي مطاعم بيتزا في الرياض' }] }, {
    AGENT_MODEL_API_KEY:'test-key', AGENT_MODEL_BASE_URL:'https://model.example/v1', AGENT_MODEL_NAME:'test-model',
    WEB_SEARCH_PROVIDER:'firecrawl', WEB_SEARCH_API_KEY:'search-key',
  }, async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    if (url.includes('model.example')) return new Response(JSON.stringify({ choices:[{ message:{ content:JSON.stringify({ reply:'أبحث لك الآن 🍕', skill:'search', intent:'search', status:'ready_to_search', presentation:'visual_cards', searchQuery:'أفضل مطاعم بيتزا الرياض', missing:[], plan:[] }) } }] }), { status:200 });
    return new Response(JSON.stringify({ data:{ web:[{ title:'مطعم تجريبي', url:'https://restaurant.example/menu', description:'بيتزا في الرياض', image:'https://restaurant.example/photo.jpg' }] } }), { status:200 });
  });
  assert.equal(result.search.provider, 'firecrawl');
  assert.equal(result.search.country, 'SA');
  assert.equal(result.search.results[0].title, 'مطعم تجريبي');
  assert.equal(calls.length, 2);
});

test('sector research skills execute the same live search contract', async () => {
  const calls = [];
  const result = await agentLabReply({ messages:[{ role:'user', content:'أبي فندق في جدة نهاية الأسبوع' }] }, {
    AGENT_MODEL_API_KEY:'test-key', AGENT_MODEL_BASE_URL:'https://model.example/v1', AGENT_MODEL_NAME:'test-model',
    WEB_SEARCH_PROVIDER:'firecrawl', WEB_SEARCH_API_KEY:'search-key',
  }, async (url, options) => {
    calls.push(url);
    if (url.includes('model.example')) return new Response(JSON.stringify({ choices:[{ message:{ content:JSON.stringify({ reply:'أبحث عن خيارات مناسبة 🏨', skill:'travel', intent:'compare', status:'ready_to_search', presentation:'visual_cards', searchQuery:'فنادق جدة نهاية الأسبوع', missing:[], plan:[] }) } }] }), { status:200 });
    return new Response(JSON.stringify({ data:{ web:[{ title:'فندق تجريبي', url:'https://hotel.example', description:'خيار في جدة' }] } }), { status:200 });
  });
  assert.equal(result.skill, 'travel');
  assert.equal(result.search.state, 'complete');
  assert.equal(result.search.results[0].title, 'فندق تجريبي');
  assert.equal(calls.length, 2);
});

test('agent lab accepts a bounded non-financial assistant skill', async () => {
  const result = await agentLabReply({ messages:[{ role:'user', content:'ترجم لي هذه الجملة للإنجليزية' }] }, {
    AGENT_MODEL_API_KEY:'test-key', AGENT_MODEL_BASE_URL:'https://model.example/v1', AGENT_MODEL_NAME:'test-model',
  }, async () => new Response(JSON.stringify({ choices:[{ message:{ content:JSON.stringify({ reply:'أكيد، أرسل الجملة.', skill:'writing', intent:'question', status:'clarifying', presentation:'chat', missing:['الجملة'], plan:[] }) } }] }), { status:200 }));
  assert.equal(result.skill, 'writing');
  assert.deepEqual(result.missing, ['الجملة']);
});
