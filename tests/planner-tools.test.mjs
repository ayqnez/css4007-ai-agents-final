import assert from 'node:assert/strict';
import test from 'node:test';
import { createToolSession, plannerTools } from '../src/planner-tools.mjs';

const strategy = { strategy: 'earliest_deadline' };
const range = { from: '2026-11-24', through: '2026-11-25' };

function loadBoth(session, dates = range) {
  session.execute('get_availability', dates);
  session.execute('list_assignments', dates);
}

test('the four advertised operations reject extra fields and dispatch only registered names', () => {
  assert.deepEqual(plannerTools.map(tool => tool.function.name),
    ['list_assignments', 'get_availability', 'check_plan', 'check_candidate']);
  assert.ok(plannerTools.every(tool => tool.function.parameters.additionalProperties === false));
  const session = createToolSession();
  for (const name of ['update_calendar', 'constructor', 'toString']) {
    assert.throws(() => session.execute(name, {}), /Unauthorized tool/);
  }
  for (const name of ['list_assignments', 'get_availability']) {
    for (const args of [{ ...range, path: 'other.json' }, [], Object.create(range),
      { from: '2026-02-30', through: '2026-11-24' }]) {
      assert.throws(() => session.execute(name, args), /two valid dates/);
    }
  }
  assert.equal(session.state.range, null);
});

test('each request locks its first successful date range and requires both snapshots', () => {
  const session = createToolSession();
  session.execute('get_availability', range);
  assert.throws(() => session.execute('check_plan', strategy), /both assignments and availability/);
  assert.throws(() => session.execute('check_candidate', { sessions: [] }), /both assignments and availability/);
  const otherRange = { ...range, from: '2026-11-23' };
  assert.throws(() => session.execute('list_assignments', otherRange), /same date range/);
  assert.equal(session.state.assignments, null);
  session.execute('list_assignments', range);
  assert.equal(session.execute('check_plan', strategy).status, 'partial');
  const nextSession = createToolSession();
  loadBoth(nextSession, otherRange);
  assert.equal(nextSession.execute('check_plan', strategy).status, 'complete');
  assert.deepEqual(session.state.range, range);
});

test('default schedule uses fetched records and explicit sessions check only the proposed pairs', () => {
  const session = createToolSession();
  loadBoth(session);
  const automatic = session.execute('check_plan', strategy);
  assert.equal(automatic.sessions.length, 4);
  assert.deepEqual(automatic.remaining, [{ assignmentId: 'AI-LAB', minutes: 60 }]);
  const one = session.execute('check_candidate', { sessions: [{ assignmentId: 'AI-LAB', slotId: 'TUE-1' }] });
  assert.equal(one.sessions.length, 1);
  assert.deepEqual(one.remaining, [{ assignmentId: 'AI-LAB', minutes: 150 }]);
  const empty = session.execute('check_candidate', { sessions: [] });
  assert.equal(empty.sessions.length, 0);
  assert.deepEqual(empty.remaining, [{ assignmentId: 'AI-LAB', minutes: 180 }]);
  const outside = session.execute('check_candidate', { sessions: [{ assignmentId: 'AI-LAB', slotId: 'MON-1' }] });
  assert.equal(outside.status, 'invalid');
  assert.equal(outside.conflicts[0].reason, 'unknown_slot');
  assert.deepEqual(session.state.plan, outside);
});

test('a malformed or oversized check clears the previous plan and cannot credit any supplied minutes', () => {
  const session = createToolSession();
  loadBoth(session);
  const pair = { assignmentId: 'AI-LAB', slotId: 'TUE-1' };
  for (const args of [{}, { strategy: 'latest_first' }, { ...strategy, sessions: [pair] }]) {
    session.execute('check_plan', strategy);
    assert.throws(() => session.execute('check_plan', args), { code: 'invalid_strategy' });
    assert.equal(session.state.plan, null);
  }
  for (const args of [null, {}, { path: 'other.json' }, { sessions: null }, { sessions: [{ ...pair, minutes: 120 }] },
    { sessions: [{ ...pair, slotId: '  ' }] }, { sessions: Array(129).fill(pair) }]) {
    session.execute('check_plan', strategy);
    assert.throws(() => session.execute('check_candidate', args));
    assert.equal(session.state.plan, null);
  }
});

test('detached tool results cannot change a snapshot and refreshed inputs invalidate the plan', () => {
  const session = createToolSession();
  const assignments = session.execute('list_assignments', range);
  assignments[0].remainingMinutes = 1;
  session.execute('get_availability', range);
  const returned = session.execute('check_plan', strategy);
  returned.status = 'complete';
  session.state.slots.length = 0;
  assert.equal(session.state.assignments[0].remainingMinutes, 180);
  assert.equal(session.state.slots.length, 4);
  assert.equal(session.state.plan.status, 'partial');
  session.execute('list_assignments', range);
  assert.equal(session.state.plan, null);
});

test('empty lookups still count as fetched and yield a verified empty schedule', () => {
  const session = createToolSession();
  loadBoth(session, { from: '2026-11-28', through: '2026-11-29' });
  assert.deepEqual(session.execute('check_plan', strategy), {
    status: 'complete', sessions: [], remaining: [], conflicts: [],
  });
});
