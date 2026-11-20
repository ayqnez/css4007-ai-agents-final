import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPlan, checkPlan, getAvailability, listAssignments } from '../src/planning.mjs';

const morning = { id: 'morning', start: '2026-11-25T10:00:00+05:00', end: '2026-11-25T10:30:00+05:00' };
const later = { id: 'later', start: '2026-11-25T10:30:00+05:00', end: '2026-11-25T11:00:00+05:00' };
const lab = { id: 'lab', title: 'Lab', deadline: '2026-11-25T11:00:00+05:00', remainingMinutes: 60 };

test('all six free slots cover the lab before its deadline in the full fixture', () => {
  const range = { from: '2026-11-23', through: '2026-11-25' };
  const assignments = listAssignments(range);
  assert.deepEqual(assignments.map(row => row.id), ['AI-LAB']);
  const slots = getAvailability(range);
  const plan = buildPlan(assignments, slots);
  assert.equal(plan.status, 'complete');
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.remaining, []);
  assert.equal(plan.sessions.length, 6);
  assert.equal(new Set(plan.sessions.map(row => row.slotId)).size, 6);
  for (const [i, row] of plan.sessions.entries()) {
    assert.equal(row.assignmentId, 'AI-LAB');
    assert.equal(row.minutes, 30);
    assert.ok(slots.some(slot => slot.id === row.slotId));
    assert.ok(Date.parse(row.end) <= Date.parse(assignments[0].deadline));
    if (i > 0) assert.ok(Date.parse(plan.sessions[i - 1].end) <= Date.parse(row.start));
  }
});

test('starting one day later leaves 60 of the 180 lab minutes uncovered', () => {
  const range = { from: '2026-11-24', through: '2026-11-25' };
  const plan = buildPlan(listAssignments(range), getAvailability(range));
  assert.equal(plan.status, 'partial');
  assert.deepEqual(plan.conflicts, []);
  assert.equal(plan.sessions.reduce((sum, row) => sum + row.minutes, 0), 120);
  assert.deepEqual(plan.remaining, [{ assignmentId: 'AI-LAB', minutes: 60 }]);
});

test('assignment priority uses deadline instants and sessions appear in chronological order', () => {
  const early = { ...lab, id: 'early', deadline: '2026-11-25T10:30:00+05:00', remainingMinutes: 30 };
  const late = { ...lab, id: 'late', deadline: '2026-11-25T06:00:00Z', remainingMinutes: 30 };
  const plan = buildPlan([late, early], [later, morning]);
  assert.equal(plan.status, 'complete');
  assert.deepEqual(plan.sessions.map(row => [row.assignmentId, row.slotId]), [
    ['early', 'morning'], ['late', 'later'],
  ]);
});

test('the checker accepts a session ending at the deadline and rejects one starting there', () => {
  const assignment = { ...lab, deadline: '2026-11-25T05:30:00Z', remainingMinutes: 30 };
  const exact = checkPlan([assignment], [morning], [{ assignmentId: 'lab', slotId: 'morning' }]);
  assert.equal(exact.status, 'complete');
  const late = checkPlan([assignment], [later], [{ assignmentId: 'lab', slotId: 'later' }]);
  assert.equal(late.status, 'invalid');
  assert.equal(late.sessions.length, 0);
  assert.equal(late.conflicts.length, 1);
  assert.deepEqual(late.remaining, [{ assignmentId: 'lab', minutes: 30 }]);
});

test('two overlapping sessions in distinct slots cannot both count toward coverage', () => {
  const overlap = { id: 'overlap', start: '2026-11-25T10:15:00+05:00', end: '2026-11-25T10:45:00+05:00' };
  const plan = checkPlan([lab], [morning, overlap], [
    { assignmentId: 'lab', slotId: 'morning' }, { assignmentId: 'lab', slotId: 'overlap' },
  ]);
  assert.equal(plan.status, 'invalid');
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.sessions.length, 1);
  assert.deepEqual(plan.remaining, [{ assignmentId: 'lab', minutes: 30 }]);
});

test('a slot shared by two assignments can be credited only once', () => {
  const tasks = [{ ...lab, remainingMinutes: 30 }, { ...lab, id: 'essay', remainingMinutes: 30 }];
  const plan = checkPlan(tasks, [morning], [
    { assignmentId: 'lab', slotId: 'morning' }, { assignmentId: 'essay', slotId: 'morning' },
  ]);
  assert.equal(plan.status, 'invalid');
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.sessions.length, 1);
  assert.equal(plan.remaining.length, 1);
  assert.equal(plan.remaining[0].minutes, 30);
  assert.notEqual(plan.remaining[0].assignmentId, plan.sessions[0].assignmentId);
});

test('a bad reference or malformed session leaves the original workload outstanding', () => {
  for (const proposal of [null, { assignmentId: 'missing', slotId: 'morning' }, { assignmentId: 'lab', slotId: 'missing' }]) {
    const plan = checkPlan([lab], [morning], [proposal]);
    assert.equal(plan.status, 'invalid');
    assert.equal(plan.conflicts.length, 1);
    assert.deepEqual(plan.sessions, []);
    assert.deepEqual(plan.remaining, [{ assignmentId: 'lab', minutes: 60 }]);
  }
});

test('a final short session credits only the minutes left on the assignment', () => {
  const plan = buildPlan([{ ...lab, remainingMinutes: 45 }], [morning, later]);
  assert.equal(plan.status, 'complete');
  assert.deepEqual(plan.sessions.map(row => row.minutes), [30, 15]);
  const last = plan.sessions[1];
  assert.equal(Date.parse(last.end) - Date.parse(last.start), 15 * 60000);
  assert.deepEqual(plan.remaining, []);
});

test('a proposal cannot add time to an assignment after it has been covered', () => {
  const plan = checkPlan([{ ...lab, remainingMinutes: 30 }], [morning, later], [
    { assignmentId: 'lab', slotId: 'morning' }, { assignmentId: 'lab', slotId: 'later' },
  ]);
  assert.equal(plan.status, 'invalid');
  assert.equal(plan.conflicts.length, 1);
  assert.deepEqual(plan.sessions.map(row => row.minutes), [30]);
  assert.deepEqual(plan.remaining, []);
});

test('no assignments is complete, while no availability preserves all unfinished work', () => {
  const empty = buildPlan([], [morning]);
  assert.equal(empty.status, 'complete');
  assert.deepEqual(empty.sessions, []);
  assert.deepEqual(empty.remaining, []);
  const unavailable = buildPlan([lab], []);
  assert.equal(unavailable.status, 'partial');
  assert.deepEqual(unavailable.sessions, []);
  assert.deepEqual(unavailable.remaining, [{ assignmentId: 'lab', minutes: 60 }]);
});

test('availability lookup rejects impossible or reversed dates', () => {
  for (const range of [
    { from: '2026-02-30', through: '2026-03-01' },
    { from: '2026-11-27', through: '2026-11-25' },
  ]) {
    assert.throws(() => getAvailability(range));
  }
});

test('both scheduling paths reject invalid source records before allocating time', () => {
  for (const [assignments, slots] of [
    [[{ ...lab, remainingMinutes: -30 }], [morning]],
    [[lab, { ...lab }], [morning]],
    [[lab], [morning, { ...later, id: morning.id }]],
    [[lab], [{ ...morning, end: later.end }]],
  ]) {
    assert.throws(() => buildPlan(assignments, slots));
    assert.throws(() => checkPlan(assignments, slots, []));
  }
});
