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
