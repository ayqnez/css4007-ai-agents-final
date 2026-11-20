import assert from 'node:assert/strict';
import test from 'node:test';
import { answerQuestion } from '../src/study-planner.mjs';

const range = { from: '2026-11-25', through: '2026-11-27' };
const reply = text => ({ text, toolCalls: [] });
const lookup = (args = range) => ({ name: 'list_assignments', arguments: args });

function scripted(...responses) {
  return async () => {
    assert.ok(responses.length, 'unexpected extra model call');
    return responses.shift();
  };
}

test('the model receives its tool result and the CLI answer preserves both deadline boundaries', async () => {
  const requests = [];
  const model = async (messages, tools = []) => {
    requests.push({ messages, tools });
    return requests.length === 1 ? { text: '', toolCalls: [lookup()] } : reply('LIST');
  };
  const answer = await answerQuestion('List my deadlines for November 25–27, 2026.', model);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].tools[0].function.name, 'list_assignments');
  const { messages, tools } = requests[1];
  assert.deepEqual(tools, []);
  assert.deepEqual(messages.at(-2).tool_calls[0].function, lookup());
  assert.equal(messages.at(-1).tool_name, 'list_assignments');
  assert.deepEqual(JSON.parse(messages.at(-1).content).map(row => row.id), ['AI-LAB', 'ESSAY']);
  assert.match(answer, /AI lab .*2026-11-25T18:00:00\+05:00, 180 minutes/);
  assert.match(answer, /History essay .*2026-11-27T17:00:00\+05:00, 90 minutes/);
});

test('workload sum uses only assignments in the requested range', async () => {
  const sameDay = { from: '2026-11-27', through: '2026-11-27' };
  const model = scripted({ text: '', toolCalls: [lookup(sameDay)] }, reply('TOTAL'));
  assert.match(await answerQuestion('How much work is due on November 27?', model), /90 minutes/);
});

test('empty date range result reports no assignments', async () => {
  const emptyRange = { from: '2026-11-28', through: '2026-11-29' };
  const model = scripted({ text: '', toolCalls: [lookup(emptyRange)] }, reply('LIST'));
  assert.match(await answerQuestion('What is due that weekend?', model), /No assignments found/);
});

test('usage request gets help in one turn without looking up any assignments', async () => {
  assert.match(await answerQuestion('How do I use this?', scripted(reply('HELP'))), /I can list assignment deadlines/);
});

test('malformed arguments and unsupported tool calls stop before the follow-up', async () => {
  for (const calls of [
    [lookup({ ...range, from: '2026-02-30' })],
    [lookup({ from: range.through, through: range.from })],
    [lookup({ ...range, student: 'someone else' })],
    [{ name: 'delete_assignment', arguments: range }],
    [lookup(), lookup()],
  ]) {
    const model = scripted({ text: '', toolCalls: calls });
    await assert.rejects(answerQuestion('Look up my deadlines.', model), /two valid dates|Only one registered tool call/);
  }
});

test('unsupported follow-up output cannot invent records or run another tool', async () => {
  const first = { text: '', toolCalls: [lookup()] };
  await assert.rejects(answerQuestion('List deadlines.', scripted(first, reply('Exam on Saturday.'))), /unsupported result format/);
  await assert.rejects(answerQuestion('List deadlines.', scripted(first, first)), /one-tool-call limit/);
});

const planCall = (from, through) => ({
  text: '', toolCalls: [{ name: 'plan_study_sessions', arguments: { from, through } }],
});

test('planning tool uses all six available lab sessions and returns their times in order', async () => {
  const requestPlan = async (_messages, tools) => {
    assert.ok(tools.some(tool => tool.function.name === 'plan_study_sessions'));
    return planCall('2026-11-23', '2026-11-25');
  };
  const answer = await answerQuestion('Plan my study sessions from 2026-11-23 through 2026-11-25.', requestPlan);
  assert.match(answer, /Complete study plan/);
  assert.match(answer, /180 minutes scheduled, 0 minutes unscheduled/);
  const sessions = answer.split('\n').filter(line => line.startsWith('- '));
  assert.equal(sessions.length, 6);
  const sessionDates = sessions.map(line => line.match(/\b\d{2} Nov\b/)[0]);
  assert.deepEqual(sessionDates, ['23 Nov', '23 Nov', '24 Nov', '24 Nov', '25 Nov', '25 Nov']);
  assert.ok(sessions.every(line => /\d{2}:\d{2}.*AI lab \(AI-LAB\), 30 minutes/.test(line)));
});

test('a shorter window shows the checked partial plan and the missing lab time', async () => {
  const model = scripted(planCall('2026-11-24', '2026-11-25'));
  const answer = await answerQuestion('Plan my study sessions from 2026-11-24 through 2026-11-25.', model);
  assert.match(answer, /Partial study plan/);
  assert.match(answer, /120 minutes scheduled, 60 minutes unscheduled/);
  assert.match(answer, /AI lab \(AI-LAB\) still needs 60 minutes/);
});

test('an empty planning window reports zero work, and an invalid one is rejected', async () => {
  const empty = await answerQuestion('Plan the weekend.', scripted(planCall('2026-11-28', '2026-11-29')));
  assert.match(empty, /0 minutes scheduled, 0 minutes unscheduled/);
  assert.match(empty, /No assignments are due/);
  await assert.rejects(answerQuestion('Plan my studies.', scripted(planCall('2026-11-29', '2026-11-28'))), /two valid dates/);
});
