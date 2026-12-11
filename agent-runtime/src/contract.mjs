const MAX_MESSAGE_CHARS = 4000;

export function normalizeTurn(input = {}) {
  const messages = Array.isArray(input.messages) ? input.messages : [];
  const safeMessages = messages.slice(-24).map((message) => ({
    role: message?.role === 'assistant' ? 'assistant' : 'user',
    content: typeof message?.content === 'string' ? message.content.trim() : ''
  }));
  if (!safeMessages.length || safeMessages.some((message) => !message.content || message.content.length > MAX_MESSAGE_CHARS)) {
    throw Object.assign(new Error('messages must contain valid conversational turns'), { status: 400 });
  }
  const sessionId = typeof input.sessionId === 'string' && /^[a-zA-Z0-9:_-]{1,160}$/.test(input.sessionId)
    ? input.sessionId : null;
  return {
    messages: safeMessages,
    sessionId,
    agentId: typeof input.agentId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(input.agentId) ? input.agentId : 'repay',
    model: typeof input.model === 'string' ? input.model.trim().slice(0, 200) : ''
  };
}

export function asReply({ text, runtime, sessionId, toolCalls = [] }) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Runtime returned an empty reply');
  return { reply: text.trim().slice(0, 12000), runtime, sessionId: sessionId || null, toolCalls: Array.isArray(toolCalls) ? toolCalls : [] };
}
