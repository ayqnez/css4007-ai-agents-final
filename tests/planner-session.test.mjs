import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { getAvailability, listAssignments } from '../src/planning.mjs';
import { runSessionCli } from '../src/session-cli.mjs';
import { createPlannerSession } from '../src/study-planner.mjs';

const range = { from: '2026-11-23', through: '2026-11-25' };
const question = 'Make a study schedule from 2026-11-23 through 2026-11-25.';
const slotIds = plan => plan.sessions.map(session => session.slotId);

// Only the two model replies are scripted. The tools, verifier and revision run normally.
function scheduleModel(dates = range, verification = { name: 'check_plan', arguments: { strategy: 'earliest_deadline' } }) {
  let turn = 0;
  return async () => {
    turn++;
    if (turn === 1) return { text: '', toolCalls: [
      { name: 'list_assignments', arguments: dates },
      { name: 'get_availability', arguments: dates },
    ] };
    assert.equal(turn, 2, 'Refreshing a saved plan should not call the model.');
    return { text: '', toolCalls: [verification] };
  };
}

test('losing Monday changes a verified full lab schedule to a partial schedule in the original range', async () => {
  const events = [];
  const session = createPlannerSession(scheduleModel(), { onTrace: event => events.push(event) });
  const first = await session.ask(question);
  assert.match(first, /180 minutes scheduled, 0 minutes unscheduled/);
  assert.match(first, /MON-1/);
  assert.equal(session.snapshot.revision, 1);
  session.setUnavailable(['MON-1', 'MON-2']);
  const revised = await session.revise();
  assert.match(revised, /Revised study plan/);
  assert.match(revised, /120 minutes scheduled, 60 minutes unscheduled/);
  const { goal, range: savedRange, plan, revision } = session.snapshot;
  assert.equal(goal, question);
  assert.deepEqual(savedRange, range);
  assert.equal(revision, 2);
  assert.equal(plan.status, 'partial');
  assert.deepEqual(slotIds(plan), ['TUE-1', 'TUE-2', 'WED-1', 'WED-2']);
  assert.deepEqual(plan.remaining, [{ assignmentId: 'AI-LAB', minutes: 60 }]);
  const event = events.findLast(item => item.event === 'revision_stop');
  assert.equal(event.actor, 'workflow');
  assert.equal(event.reason, 'repaired');
  assert.equal(event.kept, 4);
  assert.equal(event.previous.scheduledMinutes, 180);
  assert.equal(event.updated.remainingMinutes, 60);
  assert.deepEqual(event.removed.map(row => row.slotId).sort(), ['MON-1', 'MON-2']);
  assert.deepEqual(event.added, []);
});

test('a cancelled session moves into a spare slot while the lab still receives all its minutes', async () => {
  const session = createPlannerSession(scheduleModel(), {
    readAssignments: dates => listAssignments(dates).map(row => ({ ...row, remainingMinutes: 30 })),
  });
  await session.ask(question);
  assert.deepEqual(slotIds(session.snapshot.plan), ['MON-1']);
  session.setUnavailable(['MON-1']);
  await session.revise();
  assert.equal(session.snapshot.plan.status, 'complete');
  assert.deepEqual(slotIds(session.snapshot.plan), ['MON-2']);
  assert.equal(session.snapshot.plan.sessions[0].minutes, 30);
});

// Five back-to-back slots on Monday and two 60-minute assignments with different deadlines.
const mondaySlots = ['09:00', '09:30', '10:00', '10:30', '11:00'].map((time, index) => {
  const start = new Date(`2026-11-23T${time}:00+05:00`);
  return {
    id: `S${index + 1}`,
    start: `2026-11-23T${time}:00+05:00`,
    end: new Date(start.getTime() + 30 * 60_000).toISOString().replace('.000Z', 'Z'),
  };
});
const twoTasks = labDeadline => [
  { id: 'A', title: 'Task A', deadline: labDeadline, remainingMinutes: 60 },
  { id: 'B', title: 'Task B', deadline: '2026-11-25T12:00:00+05:00', remainingMinutes: 60 },
];
const pairsOf = plan => plan.sessions.map(row => `${row.assignmentId}:${row.slotId}`);

test('repair keeps sessions that still fit where a rebuild would move them', async () => {
  const events = [];
  const session = createPlannerSession(scheduleModel(), {
    readAssignments: () => twoTasks('2026-11-24T12:00:00+05:00'),
    readAvailability: () => mondaySlots,
    onTrace: event => events.push(event),
  });
  await session.ask(question);
  assert.deepEqual(pairsOf(session.snapshot.plan), ['A:S1', 'A:S2', 'B:S3', 'B:S4']);
  session.setUnavailable(['S1']);
  const answer = await session.revise();
  assert.match(answer, /repaired: sessions that still fit were kept/);
  // A rebuild would give S3 to A and push B to S4 and S5. Repair moves only the lost half hour.
  assert.deepEqual(pairsOf(session.snapshot.plan), ['A:S2', 'B:S3', 'B:S4', 'A:S5']);
  assert.equal(session.snapshot.plan.status, 'complete');
  const repair = events.findLast(item => item.event === 'revision_repair');
  assert.equal(repair.kept, 3);
  assert.equal(repair.candidate.scheduledMinutes, 120);
  const rebuild = events.findLast(item => item.event === 'revision_rebuild');
  assert.equal(rebuild.candidate.scheduledMinutes, 120);
  assert.equal(rebuild.accepted, false);
  const stop = events.findLast(item => item.event === 'revision_stop');
  assert.equal(stop.reason, 'repaired');
  assert.equal(stop.kept, 3);
  assert.deepEqual(stop.removed.map(row => row.slotId), ['S1']);
  assert.deepEqual(stop.added.map(row => row.slotId), ['S5']);
});

test('a rebuild replaces the repair when it schedules more minutes', async () => {
  const events = [];
  const session = createPlannerSession(scheduleModel(), {
    // A is due at 10:30, so the only free slot left after the cancellation (S5) is too late for it.
    readAssignments: () => twoTasks('2026-11-23T10:30:00+05:00'),
    readAvailability: () => mondaySlots,
    onTrace: event => events.push(event),
  });
  await session.ask(question);
  assert.deepEqual(pairsOf(session.snapshot.plan), ['A:S1', 'A:S2', 'B:S3', 'B:S4']);
  session.setUnavailable(['S1']);
  await session.revise();
  assert.equal(events.findLast(item => item.event === 'revision_repair').candidate.scheduledMinutes, 90);
  assert.equal(events.findLast(item => item.event === 'revision_rebuild').accepted, true);
  assert.deepEqual(pairsOf(session.snapshot.plan), ['A:S2', 'A:S3', 'B:S4', 'B:S5']);
  assert.equal(session.snapshot.plan.status, 'complete');
  assert.equal(events.findLast(item => item.event === 'revision_stop').reason, 'rebuilt');
});

test('refresh sees additional capacity even when every previous session is still valid', async () => {
  let earlySlotsOnly = true;
  const session = createPlannerSession(scheduleModel(), {
    readAvailability: dates => earlySlotsOnly ? getAvailability(dates).slice(0, 2) : getAvailability(dates),
  });
  await session.ask(question);
  assert.equal(session.snapshot.plan.status, 'partial');
  assert.deepEqual(slotIds(session.snapshot.plan), ['MON-1', 'MON-2']);
  earlySlotsOnly = false;
  await session.revise();
  assert.equal(session.snapshot.plan.status, 'complete');
  assert.equal(session.snapshot.plan.sessions.length, 6);
});

test('rechecking a student-specified allocation preserves the scope even after its only slot is cancelled', async () => {
  const sessions = [{ assignmentId: 'AI-LAB', slotId: 'TUE-1' }];
  const session = createPlannerSession(scheduleModel(range, { name: 'check_candidate', arguments: { sessions } }));
  await session.ask('From 2026-11-23 through 2026-11-25, check AI-LAB in TUE-1 only.');
  assert.deepEqual(slotIds(session.snapshot.plan), ['TUE-1']);
  assert.match(await session.revise(), /30 minutes scheduled, 150 minutes unscheduled/);
  assert.deepEqual(slotIds(session.snapshot.plan), ['TUE-1']);
  session.setUnavailable(['TUE-1']);
  assert.match(await session.revise(), /0 minutes scheduled, 180 minutes unscheduled/);
  assert.deepEqual(session.snapshot.plan.sessions, []);
  assert.match(await session.revise(), /^Previous study plan retained/);
  assert.deepEqual(session.snapshot.plan.sessions, []);
});

test('a time change for the same slot is reflected in the answer and both sides of the trace', async () => {
  const events = [];
  const initial = getAvailability(range)[0];
  const moved = { ...initial, start: '2026-11-23T12:00:00+05:00', end: '2026-11-23T12:30:00+05:00' };
  let slot = initial;
  const session = createPlannerSession(scheduleModel(), {
    readAssignments: dates => listAssignments(dates).map(row => ({ ...row, remainingMinutes: 30 })),
    readAvailability: () => [slot],
    onTrace: event => events.push(event),
  });
  await session.ask(question);
  slot = moved;
  const answer = await session.revise();
  assert.match(answer, /^Revised study plan/);
  assert.match(answer, /12:00/);
  const event = events.findLast(item => item.event === 'revision_stop');
  assert.equal(event.reason, 'updated_times');
  assert.equal(event.removed[0].start, initial.start);
  assert.equal(event.added[0].start, moved.start);
  assert.equal(event.removed[0].slotId, event.added[0].slotId);
});

test('an unchanged empty weekend plan refreshes both sources in the saved range and stays empty', async () => {
  const weekend = { from: '2026-11-28', through: '2026-11-29' };
  const reads = [];
  const session = createPlannerSession(scheduleModel(weekend), {
    readAssignments: dates => { reads.push(['assignments', dates]); return listAssignments(dates); },
    readAvailability: dates => { reads.push(['availability', dates]); return getAvailability(dates); },
  });
  await session.ask('Plan my weekend from 2026-11-28 through 2026-11-29.');
  const previous = session.snapshot.plan;
  assert.equal(previous.sessions.length, 0);
  reads.length = 0;
  assert.match(await session.revise(), /Previous study plan retained/);
  assert.deepEqual(session.snapshot.plan, previous);
  assert.deepEqual(reads, [['assignments', weekend], ['availability', weekend]]);
});

test('a failed refresh keeps the previous verified plan and pending exclusions for a retry', async () => {
  let unavailable = false;
  const session = createPlannerSession(scheduleModel(), {
    readAvailability: dates => {
      if (unavailable) throw new Error('Temporarily offline');
      return getAvailability(dates);
    },
  });
  await session.ask(question);
  session.setUnavailable(['TUE-1']);
  const before = session.snapshot;
  unavailable = true;
  await assert.rejects(session.revise());
  assert.deepEqual(session.snapshot, before);
  unavailable = false;
  await session.revise();
  assert.equal(session.snapshot.revision, before.revision + 1);
  assert.deepEqual(session.snapshot.plan.remaining, [{ assignmentId: 'AI-LAB', minutes: 30 }]);
});

test('invalid exclusions are atomic and session state is isolated between conversations and snapshots', async () => {
  const first = createPlannerSession(scheduleModel());
  const second = createPlannerSession(scheduleModel());
  await assert.rejects(first.revise());
  assert.throws(() => first.setUnavailable(['MON-1']));
  await first.ask(question);
  assert.throws(() => first.setUnavailable(['MON-1', 'UNKNOWN']));
  assert.deepEqual(first.snapshot.unavailableSlotIds, []);
  first.setUnavailable(['MON-1']);
  first.snapshot.unavailableSlotIds.push('MON-2');
  assert.deepEqual(first.snapshot.unavailableSlotIds, ['MON-1']);
  assert.equal(second.snapshot.plan, null);
  await second.ask(question);
  assert.deepEqual(second.snapshot.unavailableSlotIds, []);
  assert.equal(second.snapshot.plan.sessions.length, 6);
  assert.deepEqual(getAvailability(range).slice(0, 2).map(slot => slot.id), ['MON-1', 'MON-2']);
});

test('piped questions, exclusions and revisions run in order until end of input', async () => {
  const session = createPlannerSession(scheduleModel());
  const input = Readable.from([[question, '/unavailable MON-1 MON-2', '/revise', ''].join('\n')]);
  let stdout = '';
  const output = new Writable({ write(chunk, _encoding, done) { stdout += chunk; done(); } });
  assert.equal(await runSessionCli(session, { input, output }), 0);
  assert.match(stdout, /180 minutes scheduled[\s\S]+Unavailable in this session: MON-1, MON-2[\s\S]+120 minutes scheduled, 60 minutes unscheduled/);
  assert.doesNotMatch(stdout, /study>/);
});

test('the CLI accepts either flag order, reports failed commands to stderr and processes the next line', () => {
  const cli = fileURLToPath(new URL('../src/study-planner.mjs', import.meta.url));
  for (const flags of [['--session', '--trace'], ['--trace', '--session']]) {
    const run = spawnSync(process.execPath, [cli, ...flags], {
      input: '/unknown-private-value\n/help\n/quit\n/ignored\n', encoding: 'utf8',
    });
    assert.ifError(run.error);
    assert.equal(run.status, 1);
    assert.match(run.stdout, /\/revise/);
    assert.doesNotMatch(run.stdout, /session_error|study>/);
    const error = JSON.parse(run.stderr.trim());
    assert.equal(error.event, 'session_error');
    assert.equal(error.operation, 'command');
    assert.doesNotMatch(run.stderr, /unknown-private-value|ignored/);
  }
});
