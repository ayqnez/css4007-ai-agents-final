import assert from 'node:assert/strict';
import test from 'node:test';
import { answerQuestion } from '../src/study-planner.mjs';

const range = { from: '2026-11-25', through: '2026-11-27' };
const weekend = { from: '2026-11-28', through: '2026-11-29' };
const lookup = (args = range) => ({ name: 'list_assignments', arguments: args });
const availability = args => ({ name: 'get_availability', arguments: args });
const check = (args = { strategy: 'earliest_deadline' }) => ({ name: 'check_plan', arguments: args });
const candidate = (...sessions) => ({ name: 'check_candidate', arguments: { sessions } });
const call = (...toolCalls) => ({ text: '', toolCalls });
const reply = text => ({ text, toolCalls: [] });
const emptyReply = () => Object.assign(new Error('Empty reply'), { code: 'empty_reply' });

function scripted(...responses) {
  return async () => {
    assert.ok(responses.length, 'unexpected extra model call');
    return responses.shift();
  };
}

test('a deadline lookup returns the requested records to the model before rendering LIST', async () => {
  let turns = 0;
  const model = async (messages, tools) => {
    if (++turns === 1) {
      assert.ok(tools.some(tool => tool.function.name === 'list_assignments'));
      return call(lookup());
    }
    assert.deepEqual(tools, []);
    assert.deepEqual(messages.at(-2).tool_calls[0].function, lookup());
    assert.equal(messages.at(-1).role, 'tool');
    assert.equal(messages.at(-1).tool_name, 'list_assignments');
    assert.match(messages.at(-1).content, /AI-LAB/);
    assert.match(messages.at(-1).content, /ESSAY/);
    return reply('LIST');
  };
  const answer = await answerQuestion('List my deadlines for November 25–27, 2026.', model);
  assert.equal(turns, 2);
  assert.match(answer, /AI lab .*2026-11-25T18:00:00\+05:00, 180 minutes/);
  assert.match(answer, /History essay .*2026-11-27T17:00:00\+05:00, 90 minutes/);
});

test('total workload is computed from assignments in the requested interval', async () => {
  const day = { from: '2026-11-27', through: '2026-11-27' };
  const model = scripted(call(lookup(day)), reply('TOTAL'));
  assert.match(await answerQuestion('How much work is due on November 27?', model), /90 minutes/);
});

test('a range with no matching assignments returns an empty list', async () => {
  const model = scripted(call(lookup(weekend)), reply('LIST'));
  assert.match(await answerQuestion('What is due on November 28–29?', model), /No assignments found/);
});

test('usage and date clarification can finish without tools, including after an empty first reply', async () => {
  assert.match(await answerQuestion('How do I use this?', scripted(reply('HELP'))), /date range/i);
  assert.match(await answerQuestion('Find my deadlines.', scripted(reply('DATES'))), /dates|YYYY-MM-DD/i);
  for (const [question, token, message] of [
    ['How do I use this?', 'HELP', /date range/i],
    ['Find my deadlines.', 'DATES', /dates|YYYY-MM-DD/i],
  ]) {
    let turns = 0;
    const trace = [];
    const model = async (_messages, tools) => {
      if (++turns === 1) throw emptyReply();
      assert.deepEqual(tools, []);
      return reply(token);
    };
    const answer = await answerQuestion(question, model, { onTrace: e => trace.push(e) });
    assert.match(answer, message);
    assert.equal(turns, 2);
    assert.equal(trace.at(-1).toolCalls, 0);
  }
});

test('an availability request can finish after reading only the slots', async () => {
  const day = { from: '2026-11-24', through: '2026-11-24' };
  const model = scripted(call(availability(day)), reply('SLOTS'));
  const answer = await answerQuestion('When am I free on November 24?', model);
  assert.match(answer, /14:00/);
  assert.match(answer, /15:00/);
  assert.doesNotMatch(answer, /AI lab|History essay/);
});

test('a model can read availability first and request a schedule using both observations', async () => {
  const dates = { from: '2026-11-23', through: '2026-11-25' };
  const trace = [];
  const question = 'Plan my study sessions for November 23–25.';
  let continued = false;
  const model = async (messages, tools) => {
    const observations = messages.filter(message => message.role === 'tool');
    const last = observations.at(-1);
    if (!last) return call(availability(dates));
    if (last.tool_name === 'get_availability') {
      if (!continued) {
        assert.deepEqual(tools, []);
        continued = true;
        return reply('CONTINUE');
      }
      assert.deepEqual(tools.map(tool => tool.function.name), ['list_assignments']);
      return call(lookup(dates));
    }
    if (last.tool_name === 'list_assignments') {
      assert.ok(tools.some(tool => tool.function.name === 'check_plan'));
      assert.equal(JSON.parse(last.content).records[0].id, 'AI-LAB');
      const slots = JSON.parse(observations[0].content).records;
      assert.equal(slots.length, 6);
      return call(check());
    }
    assert.fail('The verified plan should be rendered without another model turn.');
  };
  const answer = await answerQuestion(question, model, { onTrace: event => trace.push(event) });
  assert.match(answer, /Complete study plan/);
  assert.match(answer, /180 minutes scheduled, 0 minutes unscheduled/);
  const sessions = answer.split('\n').filter(line => line.startsWith('- '));
  assert.equal(sessions.length, 6);
  assert.deepEqual(sessions.map(line => line.match(/\b\d{2} Nov\b/)[0]), [
    '23 Nov', '23 Nov', '24 Nov', '24 Nov', '25 Nov', '25 Nov',
  ]);
  assert.ok(sessions.every(line => /AI lab \(AI-LAB\), 30 minutes/.test(line)));
  assert.equal(trace[0].goal, question);
  const actions = trace.filter(event => event.event === 'tool');
  assert.deepEqual(actions.map(event => event.name), ['get_availability', 'list_assignments', 'check_plan']);
  assert.deepEqual(actions[0].arguments, dates);
  assert.deepEqual(actions[2].arguments, { strategy: 'earliest_deadline' });
  assert.equal(actions[2].result.status, 'complete');
  assert.equal(trace.at(-1).reason, 'finished');
  assert.equal(trace.at(-1).toolCalls, 3);
  assert.equal(trace.at(-1).turns, 4);
});

test('a batched pair of model-selected lookups leads to a partial plan with accurate remaining work', async () => {
  const dates = { from: '2026-11-24', through: '2026-11-25' };
  let turns = 0;
  const model = async messages => {
    if (++turns === 1) return call(lookup(dates), availability(dates));
    if (turns === 2) {
      const history = messages.slice(-4);
      assert.deepEqual(history.map(message => message.role), ['assistant', 'tool', 'assistant', 'tool']);
      assert.deepEqual(history[0].tool_calls.map(item => item.function), [lookup(dates)]);
      assert.equal(history[1].tool_name, 'list_assignments');
      assert.match(history[1].content, /AI-LAB/);
      assert.deepEqual(history[2].tool_calls.map(item => item.function), [availability(dates)]);
      assert.equal(history[3].tool_name, 'get_availability');
      assert.match(history[3].content, /WED-2/);
      return call(check());
    }
    assert.fail('A verified partial plan is ready to display.');
  };
  const answer = await answerQuestion('Schedule my studies on November 24–25.', model);
  assert.match(answer, /Partial study plan/);
  assert.match(answer, /120 minutes scheduled, 60 minutes unscheduled/);
  assert.match(answer, /AI lab \(AI-LAB\) still needs 60 minutes/);
});

test('the model can execute only tools offered for the current turn', async () => {
  for (const [responses, blocked] of [
    [[call(lookup(), availability(range), check())], 'check_plan'],
    [[call(lookup()), call(availability(range))], 'get_availability'],
  ]) {
    const trace = [];
    await assert.rejects(answerQuestion('Schedule my studies for November 25–27.', scripted(...responses), { onTrace: e => trace.push(e) }));
    assert.equal(trace.at(-1).reason, 'tool_error');
    assert.ok(!trace.some(event => event.event === 'tool' && event.name === blocked));
  }
});

test('a rejected one-slot generation request can be corrected once using the advertised strategy', async () => {
  const dates = { from: '2026-11-24', through: '2026-11-25' };
  const sessions = [{ assignmentId: 'AI-LAB', slotId: 'TUE-1' }];
  const trace = [];
  let turns = 0;
  const model = async messages => {
    switch (++turns) {
      case 1: return call(lookup(dates), availability(dates));
      case 2: return call(check({ sessions }));
      case 3:
        assert.equal(messages.at(-1).tool_name, 'check_plan');
        assert.equal(JSON.parse(messages.at(-1).content).error, 'invalid_strategy');
        return call(check());
      default: assert.fail('Unexpected model turn after correction.');
    }
  };
  const answer = await answerQuestion('Make a schedule for November 24–25.', model, { onTrace: event => trace.push(event) });
  assert.match(answer, /120 minutes scheduled, 60 minutes unscheduled/);
  const errors = trace.filter(event => event.event === 'tool_error');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].recoverable, true);
  assert.equal(trace.filter(event => event.event === 'tool' && event.name === 'check_plan').length, 1);
  assert.equal(trace.at(-1).toolCalls, 4);
});

test('two malformed schedule-generation requests exhaust the correction allowance', async () => {
  const trace = [];
  const invalid = call(check({ strategy: 'invent_slots' }));
  const model = scripted(call(lookup(), availability(range)), invalid, invalid);
  await assert.rejects(answerQuestion('Make a schedule for November 25–27.', model, { onTrace: e => trace.push(e) }));
  assert.equal(trace.at(-1).reason, 'tool_error');
  assert.equal(trace.at(-1).toolCalls, 4);
  assert.ok(!trace.some(event => event.event === 'tool' && event.name === 'check_plan'));
  assert.doesNotMatch(JSON.stringify(trace), /invent_slots/);
});

test('a recovery reply asking for dates cannot discard an explicit valid ISO date range', async () => {
  const followup = scripted(reply('DATES'), call(lookup()), reply('TOTAL'));
  let first = true;
  const model = async (...args) => {
    if (!first) return followup(...args);
    first = false;
    throw emptyReply();
  };
  const answer = await answerQuestion('Total the work from 2026-11-25 through 2026-11-27.', model);
  assert.match(answer, /270 minutes/);
});

test('LOOKUP after an empty initial reply restores native tool selection for checking a user-supplied pair', async () => {
  const pair = { assignmentId: 'AI-LAB', slotId: 'WED-2' };
  let turns = 0;
  const model = async (_messages, tools) => {
    switch (++turns) {
      case 1: throw emptyReply();
      case 2:
        assert.deepEqual(tools, []);
        return reply('LOOKUP');
      case 3:
        assert.deepEqual(tools.map(tool => tool.function.name).sort(), ['get_availability', 'list_assignments']);
        return call(lookup(range), availability(range));
      case 4: return call(candidate(pair));
      default: assert.fail('No model call is needed after a checked pair.');
    }
  };
  const trace = [];
  const answer = await answerQuestion('Check AI-LAB in WED-2 from November 25 to 27.', model, { onTrace: e => trace.push(e) });
  assert.match(answer, /30 minutes scheduled/);
  assert.match(answer, /AI lab \(AI-LAB\) still needs 150 minutes/);
  assert.deepEqual(trace.filter(e => e.event === 'decision').map(e => e.action), ['lookup']);
  assert.equal(trace.at(-1).toolCalls, 3);
});

test('an empty planning window reports zero work', async () => {
  const model = scripted(call(lookup(weekend), availability(weekend)), call(check()));
  const answer = await answerQuestion('Plan the weekend of November 28–29.', model);
  assert.match(answer, /0 minutes scheduled, 0 minutes unscheduled/);
  assert.match(answer, /No assignments are due/);
});

test('malformed lookup arguments and unauthorized tools stop before another model call', async () => {
  for (const requested of [
    lookup({ ...range, from: '2026-02-30' }), lookup({ from: range.through, through: range.from }),
    lookup({ ...range, student: 'someone else' }), { name: 'delete_assignment', arguments: {} },
  ]) {
    let turns = 0;
    const trace = [];
    const model = async () => { turns++; return call(requested); };
    await assert.rejects(answerQuestion('Look up my deadlines.', model, { onTrace: e => trace.push(e) }));
    assert.equal(turns, 1);
    const expected = requested.name === 'delete_assignment' ? 'unauthorized_tool' : 'tool_error';
    assert.equal(trace.at(-1).reason, expected);
    assert.equal(trace.filter(e => e.event === 'tool').length, 0);
    assert.doesNotMatch(JSON.stringify(trace), /someone else/);
  }
});

test('a final token cannot publish a fabricated fact or finish without its required observations', async () => {
  for (const messages of [
    // The first four and the fifth get one format retry, so each bad reply is given twice.
    [reply('LIST'), reply('LIST')], [reply('TOTAL'), reply('TOTAL')], [reply('SLOTS'), reply('SLOTS')],
    [reply('PLAN'), reply('PLAN')], [call(lookup()), reply('Exam on Saturday.'), reply('Exam on Saturday.')],
    [call(lookup(), availability(range)), reply('PLAN')],
    [call(availability(range)), reply('CONTINUE'), reply('CONTINUE')],
    [call(availability(range)), reply('CONTINUE'), reply('SLOTS')],
  ]) {
    const trace = [];
    await assert.rejects(answerQuestion('Help me plan November 25–27.', scripted(...messages), { onTrace: e => trace.push(e) }));
    assert.equal(trace.at(-1).reason, 'invalid_answer');
  }
});

test('a checker conflict is fed back to the model before it requests a corrected plan', async () => {
  let turns = 0;
  const model = async messages => {
    const observation = messages.at(-1);
    switch (++turns) {
      case 1: return call(lookup(range), availability(range));
      case 2: return call(candidate({ assignmentId: 'AI-LAB', slotId: 'FRI-1' }));
      case 3:
        assert.equal(observation.tool_name, 'check_candidate');
        assert.match(observation.content, /after_deadline/);
        return call(check());
      default: assert.fail('The corrected schedule is ready to display.');
    }
  };
  const answer = await answerQuestion('Can AI-LAB use FRI-1? If it is too late, build a schedule for November 25–27.', model);
  assert.equal(turns, 3);
  assert.match(answer, /Partial study plan/);
});

test('the model can report a verified conflict without passing a late candidate as a schedule', async () => {
  const late = candidate({ assignmentId: 'AI-LAB', slotId: 'FRI-1' });
  const model = scripted(call(lookup(range), availability(range)), call(late), reply('CONFLICTS'));
  const answer = await answerQuestion('Does the lab fit in FRI-1? Check AI-LAB in the November 25–27 window.', model);
  assert.match(answer, /deadline/i);
  assert.doesNotMatch(answer, /(?:Complete|Partial) study plan/);
});

test('tool and turn budgets stop execution and record the reason', async () => {
  const traces = [];
  await assert.rejects(answerQuestion('Look up my deadlines for November 25–27.', scripted(call(lookup())), {
    maxTurns: 1, onTrace: event => traces.push(event),
  }));
  assert.equal(traces.at(-1).reason, 'turn_limit');
  assert.equal(traces.at(-1).turns, 1);

  const toolTrace = [];
  await assert.rejects(answerQuestion('Make a plan for November 25–27.', scripted(call(lookup(), availability(range))), {
    maxToolCalls: 1, onTrace: event => toolTrace.push(event),
  }));
  assert.equal(toolTrace.at(-1).reason, 'tool_limit');
  assert.ok(toolTrace.filter(event => event.event === 'tool').length <= 1);
});

test('a transient empty reply can be retried once while other provider errors stop immediately', async () => {
  const trace = [];
  const offline = async () => { throw new Error('Ollama unavailable'); };
  await assert.rejects(answerQuestion('List my deadlines.', offline, { onTrace: e => trace.push(e) }), /Ollama unavailable/);
  assert.equal(trace.at(-1).reason, 'model_error');
  assert.equal(trace.at(-1).turns, 1);

  let turns = 0;
  const recovers = async () => {
    switch (++turns) {
      case 1: return call(lookup());
      case 2: throw emptyReply();
      default: return reply('TOTAL');
    }
  };
  const retryTrace = [];
  const answer = await answerQuestion('Total workload on November 25–27?', recovers, { onTrace: e => retryTrace.push(e) });
  assert.match(answer, /270 minutes/);
  assert.equal(retryTrace.filter(e => e.event === 'model_retry' && e.reason === 'empty_reply').length, 1);
  assert.equal(retryTrace.at(-1).toolCalls, 1);

  const repeatedTrace = [];
  const alwaysEmpty = async () => { throw emptyReply(); };
  await assert.rejects(answerQuestion('List my deadlines.', alwaysEmpty, { onTrace: e => repeatedTrace.push(e) }), { code: 'empty_reply' });
  assert.equal(repeatedTrace.at(-1).reason, 'model_error');
  assert.equal(repeatedTrace.at(-1).turns, 2);
});

// Week 16 regressions found by the live evaluation (scripts/evaluate-live.mjs, scenarios E7–E9).
test('E9: lookup dates invented for a request without dates are refused and the student is asked for dates', async () => {
  const invented = { from: '2023-10-01', through: '2023-10-31' };
  const trace = [];
  const answer = await answerQuestion('Make me a study schedule for my assignments.',
    scripted(call(lookup(invented), availability(invented))), { onTrace: e => trace.push(e) });
  assert.match(answer, /YYYY-MM-DD/);
  assert.equal(trace.filter(e => e.event === 'tool').length, 0);
  assert.equal(trace.at(-1).reason, 'needs_dates');
});

test('lookup dates that differ from the written range get one correction, then the request stops', async () => {
  const written = { from: '2026-11-24', through: '2026-11-25' };
  const wrong = { from: '2026-11-23', through: '2026-11-25' };
  let turns = 0;
  const corrected = async messages => {
    switch (++turns) {
      case 1: return call(lookup(wrong), availability(wrong));
      case 2:
        assert.match(messages.at(-1).content, /dates_not_in_request.*2026-11-24, 2026-11-25/);
        return call(lookup(written), availability(written));
      default: return call(check());
    }
  };
  const answer = await answerQuestion('Make a study schedule from 2026-11-24 through 2026-11-25.', corrected);
  assert.match(answer, /120 minutes scheduled, 60 minutes unscheduled/);

  const trace = [];
  await assert.rejects(answerQuestion('Make a study schedule from 2026-11-24 through 2026-11-25.',
    scripted(call(lookup(wrong)), call(lookup(wrong))), { onTrace: e => trace.push(e) }), /does not contain/);
  assert.equal(trace.filter(e => e.event === 'tool').length, 0);
  assert.equal(trace.at(-1).reason, 'tool_error');
});

test('E8: a prose usage reply gets one format retry without tools', async () => {
  let turns = 0;
  const trace = [];
  const answer = await answerQuestion('How do I use Study Planner?', async (messages, tools) => {
    if (++turns === 1) return reply('Study Planner helps you plan. Give me a date range.');
    assert.deepEqual(tools, []);
    assert.match(messages[0].content, /exactly one of these words.*HELP, DATES, UNSUPPORTED/);
    return reply('HELP');
  }, { onTrace: e => trace.push(e) });
  assert.match(answer, /date range/);
  assert.deepEqual(trace.filter(e => e.event === 'format_retry').map(e => e.allowed), [['HELP', 'DATES', 'UNSUPPORTED']]);
  assert.equal(trace.at(-1).reason, 'finished');
});

test('E7: a prose explanation of a late candidate is turned into the verified conflict report', async () => {
  const dates = { from: '2026-11-24', through: '2026-11-26' };
  let turns = 0;
  const answer = await answerQuestion('Check my proposed allocation from 2026-11-24 through 2026-11-26: AI-LAB in THU-1.',
    async (messages, tools) => {
      switch (++turns) {
        case 1: return call(lookup(dates), availability(dates));
        case 2: return call(candidate({ assignmentId: 'AI-LAB', slotId: 'THU-1' }));
        case 3: return reply('THU-1 is after the deadline, so please choose an earlier slot.');
        default:
          assert.deepEqual(tools, []);
          assert.match(messages[0].content, /CONFLICTS/);
          return reply('CONFLICTS');
      }
    });
  assert.match(answer, /Proposed schedule has conflicts/);
  assert.match(answer, /after deadline/);
});
