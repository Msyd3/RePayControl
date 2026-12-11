import { asReply } from './contract.mjs';

// OpenClaw remains behind this adapter. RePay callers never depend on its CLI,
// data layout, model provider, or message channel implementation.
export function openClawArguments(turn) {
  const prompt = turn.messages.map(({ role, content }) => `${role === 'assistant' ? 'Assistant' : 'User'}: ${content}`).join('\n\n');
  const args = ['agent', '--agent', turn.agentId];
  if (turn.sessionId) args.push('--session-key', `repay:${turn.sessionId}`);
  args.push('--message', prompt, '--json');
  if (turn.model) args.push('--model', turn.model);
  return args;
}

function firstText(value) {
  if (typeof value === 'string' && value.trim()) return value;
  if (!value || typeof value !== 'object') return '';
  for (const key of ['reply', 'text', 'content', 'message']) {
    const found = firstText(value[key]);
    if (found) return found;
  }
  if (Array.isArray(value.messages)) {
    for (const message of [...value.messages].reverse()) {
      if (message?.role === 'assistant') {
        const found = firstText(message);
        if (found) return found;
      }
    }
  }
  for (const nested of Object.values(value)) {
    const found = firstText(nested);
    if (found) return found;
  }
  return '';
}

export function parseOpenClawOutput(stdout, sessionId) {
  let payload;
  try { payload = JSON.parse(stdout); }
  catch { throw new Error('OpenClaw returned invalid JSON'); }
  return asReply({ text: firstText(payload), runtime: 'openclaw', sessionId });
}

export async function runOpenClaw(turn, execute) {
  const output = await execute(openClawArguments(turn));
  if (output.code !== 0) throw new Error('OpenClaw turn failed');
  return parseOpenClawOutput(output.stdout, turn.sessionId);
}
