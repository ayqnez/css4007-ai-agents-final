function parseReply(payload) {
  if (payload?.done !== true || payload.done_reason === 'length') {
    throw new Error('Ollama returned an incomplete response.');
  }

  const message = payload.message;
  if (message?.role !== 'assistant' || typeof message.content !== 'string') {
    throw new Error('Ollama returned an invalid assistant message.');
  }
  const calls = message.tool_calls === undefined ? [] : message.tool_calls;
  if (!Array.isArray(calls)) {
    throw new Error('Ollama returned an invalid tool-call list.');
  }
  const toolCalls = calls.map(call => {
    const fn = call?.function;
    if (typeof fn?.name !== 'string' || !fn.name.trim() ||
        !fn.arguments || typeof fn.arguments !== 'object' || Array.isArray(fn.arguments)) {
      throw new Error('Ollama returned an invalid tool call.');
    }
    return {name: fn.name, arguments: fn.arguments};
  });
  if (!message.content.trim() && !toolCalls.length) {
    const error = new Error('Ollama returned neither text nor tool calls.');
    error.code = 'empty_reply';
    throw error;
  }
  return {text: message.content, toolCalls};
}

export function createModelClient({
  baseUrl = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
  model = process.env.LLM_MODEL || 'qwen3:8b',
  timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 180_000),
  fetchImpl = globalThis.fetch
} = {}) {
  if (typeof model !== 'string' || !model.trim()) {
    throw new Error('LLM_MODEL must be a model name.');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new Error('LLM_TIMEOUT_MS must be a positive integer within the Node timer range.');
  }
  const endpoint = new URL('api/chat', baseUrl.replace(/\/?$/, '/'));
  if (!['http:', 'https:'].includes(endpoint.protocol)) {
    throw new Error('OLLAMA_BASE_URL must be an HTTP or HTTPS URL.');
  }

  return async function completeChat(messages, tools = []) {
    if (!Array.isArray(messages) || !messages.length || !Array.isArray(tools)) {
      throw new Error('Provide a nonempty messages array and an optional tools array.');
    }
    const request = {model, messages, stream: false, think: false, options: {temperature: 0}};
    if (tools.length) request.tools = tools;
    const body = JSON.stringify(request);
    const signal = AbortSignal.timeout(timeoutMs);
    let response;
    let payload;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body, signal
      });
      payload = await response.json();
    } catch (cause) {
      if (signal.aborted) throw new Error(`Ollama timed out after ${timeoutMs} ms.`, {cause});
      if (!response) throw new Error('Could not reach Ollama. Check the server and OLLAMA_BASE_URL.', {cause});
      if (response.ok) throw new Error('Ollama returned invalid JSON.', {cause});
      // A proxy may return an HTTP error with a non-JSON body. Report its status below.
    }
    if (!response.ok || payload?.error) {
      const detail = typeof payload?.error === 'string' ? `: ${payload.error}` : '';
      throw new Error(`Ollama request failed (HTTP ${response.status})${detail}`);
    }
    return parseReply(payload);
  };
}

export async function complete(messages, tools = []) {
  return createModelClient()(messages, tools);
}
