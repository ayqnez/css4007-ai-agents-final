import test from 'node:test';
import assert from 'node:assert/strict';
import {createModelClient} from '../src/model-client.mjs';

const messages = [{role: 'user', content: 'When can I study?'}];
const reply = (content, extra = {}) => ({
  done: true, message: {role: 'assistant', content, ...extra}
});

function offlineClient(fetchImpl, overrides = {}) {
  return createModelClient({
    baseUrl: 'http://localhost:11434', model: 'test-model', timeoutMs: 1000,
    fetchImpl, ...overrides
  });
}

test('plain chat sends the user request to Ollama and returns visible text', async () => {
  const client = offlineClient(async (url, options) => {
    assert.equal(url.href, 'http://localhost:11434/api/chat');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(options.body), {
      model: 'test-model', messages, stream: false, think: false, options: {temperature: 0}
    });
    return Response.json(reply('Saturday morning.', {thinking: 'omitted'}));
  });
  assert.deepEqual(await client(messages), {text: 'Saturday morning.', toolCalls: []});
});

test('native tool definitions and message history pass through, and calls retain their arguments', async () => {
  const tools = [{type: 'function', function: {
    name: 'list_slots', description: 'List available study slots',
    parameters: {type: 'object', properties: {day: {type: 'string'}}, required: ['day']}
  }}];
  const firstCall = {function: {name: 'list_slots', arguments: {day: 'Monday'}}};
  const history = [...messages, {role: 'assistant', content: '', tool_calls: [firstCall]},
    {role: 'tool', tool_name: 'list_slots', content: '[]'}];
  const nextCall = {name: 'list_slots', arguments: {day: 'Tuesday'}};
  const client = offlineClient(async (_url, options) => {
    const request = JSON.parse(options.body);
    assert.deepEqual(request.tools, tools);
    assert.deepEqual(request.messages, history);
    return Response.json(reply('', {tool_calls: [{function: nextCall}]}));
  });
  assert.deepEqual(await client(history, tools), {text: '', toolCalls: [nextCall]});
});

test('reports missing models, non-JSON HTTP errors, and unreachable servers', async () => {
  const missing = offlineClient(async () => Response.json({error: 'model not found'}, {status: 404}));
  await assert.rejects(missing(messages), /HTTP 404.*model not found/);
  const unavailable = offlineClient(async () => new Response('Gateway unavailable', {status: 502}));
  await assert.rejects(unavailable(messages), /HTTP 502/);
  const offline = offlineClient(async () => { throw new TypeError('connection refused'); });
  await assert.rejects(offline(messages), /Could not reach Ollama/);
});

test('rejects malformed, empty, or truncated replies before they reach the agent', async () => {
  const cases = [
    [new Response('{'), /invalid JSON/],
    [Response.json({done: true}), /invalid assistant message/],
    [Response.json(reply(' ')), {code: 'empty_reply', message: /neither text nor tool calls/}],
    [Response.json({...reply('unfinished'), done_reason: 'length'}), /incomplete/],
    [Response.json({...reply('unfinished'), done: false}), /incomplete/],
    [Response.json(reply('', {tool_calls: {}})), /invalid tool-call list/],
    [Response.json(reply('', {tool_calls: [{function: {name: 'list_slots', arguments: 'Monday'}}]})), /invalid tool call/]
  ];
  for (const [response, expected] of cases) {
    await assert.rejects(offlineClient(async () => response)(messages), expected);
  }
});

test('the request deadline also bounds reading the response body', async () => {
  const client = offlineClient(async (_url, {signal}) => ({
    ok: true, status: 200,
    async json() {
      await new Promise(resolve => setTimeout(resolve, 20));
      signal.throwIfAborted();
      return reply('late');
    }
  }), {timeoutMs: 1});
  await assert.rejects(client(messages), /timed out after 1 ms/);
});
