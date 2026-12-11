import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTurn } from '../src/contract.mjs';
import { openClawArguments, parseOpenClawOutput } from '../src/openclaw.mjs';

test('keeps the RePay adapter contract independent from OpenClaw', () => {
  const turn = normalizeTurn({ sessionId: 'wa-user-1', agentId: 'repay', messages: [{ role: 'user', content: 'هلا' }] });
  assert.deepEqual(openClawArguments(turn), ['agent', '--agent', 'repay', '--session-key', 'repay:wa-user-1', '--message', 'User: هلا', '--json']);
});

test('normalizes an OpenClaw reply', () => {
  const reply = parseOpenClawOutput(JSON.stringify({ result: { messages: [{ role: 'assistant', content: 'يا هلا 👋🏼' }] } }), 'wa-user-1');
  assert.equal(reply.reply, 'يا هلا 👋🏼');
  assert.equal(reply.runtime, 'openclaw');
  assert.equal(reply.sessionId, 'wa-user-1');
});
