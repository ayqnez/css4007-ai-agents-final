import { createToolSession } from './planner-tools.mjs';
import { checkPlan, getAvailability, repairPlan } from './planning.mjs';

function totals({ status, sessions, remaining }) {
  return {
    status,
    scheduledMinutes: sessions.reduce((sum, row) => sum + row.minutes, 0),
    remainingMinutes: remaining.reduce((sum, row) => sum + row.minutes, 0),
    remaining,
  };
}

function sessionPairs(sessions) {
  return sessions.map(({ assignmentId, slotId }) => ({ assignmentId, slotId }));
}

// A reused slot ID can now belong to another assignment or have a different time.
function changes(before, after) {
  const current = new Map(after.map(row => [row.slotId, row]));
  return before.filter(row => {
    const other = current.get(row.slotId);
    return !other || other.assignmentId !== row.assignmentId ||
      Date.parse(other.start) !== Date.parse(row.start) || Date.parse(other.end) !== Date.parse(row.end);
  });
}

function outcome(removed, added, strategy) {
  if (!removed.length && !added.length) return { reason: 'retained', heading: 'Previous study plan retained' };
  const assignmentsBySlot = new Map(added.map(row => [row.slotId, row.assignmentId]));
  if (removed.length === added.length && removed.every(row => assignmentsBySlot.get(row.slotId) === row.assignmentId)) {
    return { reason: 'updated_times', heading: 'Revised study plan (same slot IDs, updated times)' };
  }
  if (strategy === 'repair') {
    return { reason: 'repaired', heading: 'Revised study plan (repaired: sessions that still fit were kept)' };
  }
  return { reason: 'rebuilt', heading: 'Revised study plan' };
}

export function createSessionMemory({ askQuestion, renderPlan, readAssignments, readAvailability = getAvailability, onTrace }) {
  const unavailable = new Set();
  let saved = null;
  let revision = 0;
  let busy = false;

  function requestTools() {
    return createToolSession({
      readAssignments,
      readAvailability: range => readAvailability(range).filter(slot => !unavailable.has(slot.id)),
    });
  }

  function ensureIdle() {
    if (busy) throw new Error('Wait for the current question to finish.');
  }

  function requirePlan() {
    ensureIdle();
    if (!saved) throw new Error('Create a verified study plan first.');
  }

  function trace(event, fields) {
    onTrace?.(structuredClone({ event, actor: 'workflow', ...fields }));
  }

  async function ask(question) {
    ensureIdle();
    busy = true;
    try {
      const tools = requestTools();
      const answer = await askQuestion(question, tools);
      const state = tools.state;
      if (state.plan?.status === 'complete' || state.plan?.status === 'partial') {
        saved = { ...state, goal: question.trim() };
        revision++;
      }
      return answer;
    } finally {
      busy = false;
    }
  }

  function setUnavailable(slotIds) {
    requirePlan();
    if (!Array.isArray(slotIds) || !slotIds.length) throw new Error('Provide at least one slot ID.');
    const known = new Set([...unavailable, ...saved.slots.map(slot => slot.id)]);
    for (const id of slotIds) {
      if (!known.has(id)) throw new Error('Unknown slot ID. Use IDs from the saved plan’s availability.');
    }
    for (const id of slotIds) unavailable.add(id);
    trace('availability_update', { revision, unavailableSlotIds: [...unavailable] });
    return [...unavailable];
  }

  async function revise() {
    requirePlan();
    const previous = totals(saved.plan);
    const { range, candidatePairs } = saved;
    const scope = candidatePairs === null ? 'earliest_deadline' : 'submitted_pairs';
    let stage = 'refresh';
    busy = true;
    try {
      trace('revision_start', { revision, goal: saved.goal, range, scope, previous, unavailableSlotIds: [...unavailable] });
      const tools = requestTools();
      const assignments = tools.execute('list_assignments', range);
      const slots = tools.execute('get_availability', range);
      trace('revision_refresh', { range, assignments, slots });

      stage = 'check';
      const pairs = candidatePairs ?? sessionPairs(saved.plan.sessions);
      const checked = checkPlan(assignments, slots, pairs);
      trace('revision_check', { pairs, ...totals(checked), conflicts: checked.conflicts });
      let plan = checked;
      let strategy = 'keep';
      if (scope === 'submitted_pairs') {
        // A request to check specific pairs does not authorize filling other free slots.
        if (checked.status === 'invalid') {
          stage = 'rebuild';
          plan = checkPlan(assignments, slots, sessionPairs(checked.sessions));
          trace('revision_rebuild', { strategy: scope, candidate: totals(plan), accepted: true });
        }
      } else if (checked.status !== 'complete') {
        // Repair first: keep the sessions that still fit and fill only what is missing.
        stage = 'repair';
        const repaired = repairPlan(assignments, slots, pairs);
        const repairUsable = repaired.status === 'complete' || repaired.status === 'partial';
        trace('revision_repair', { kept: checked.sessions.length, candidate: totals(repaired), usable: repairUsable });
        // Replan as a comparison: it wins only if it schedules more minutes.
        stage = 'rebuild';
        const candidate = tools.execute('check_plan', { strategy: 'earliest_deadline' });
        if (candidate.status !== 'complete' && candidate.status !== 'partial') {
          throw new Error('The revised schedule failed verification.');
        }
        const result = totals(candidate);
        const accepted = !repairUsable || result.scheduledMinutes > totals(repaired).scheduledMinutes;
        plan = accepted ? candidate : repaired;
        strategy = accepted ? 'rebuild' : 'repair';
        trace('revision_rebuild', { strategy: 'earliest_deadline', candidate: result, accepted });
      }

      const updated = { goal: saved.goal, range, assignments, slots, plan, candidatePairs };
      const removed = changes(saved.plan.sessions, plan.sessions);
      const added = changes(plan.sessions, saved.plan.sessions);
      const { reason, heading } = outcome(removed, added, strategy);
      const answer = `${heading}\n${renderPlan(updated)}`;
      const kept = saved.plan.sessions.length - removed.length;
      trace('revision_stop', { reason, revision: revision + 1, previous, updated: totals(plan), kept, removed, added });
      saved = updated;
      revision++;
      return answer;
    } catch (error) {
      trace('revision_stop', { reason: 'failed', stage, revision, previous, updated: previous, removed: [], added: [] });
      throw error;
    } finally {
      busy = false;
    }
  }

  return {
    ask, revise, setUnavailable,
    get snapshot() {
      const { goal = null, range = null, plan = null } = saved ?? {};
      return structuredClone({ goal, range, plan, revision, unavailableSlotIds: [...unavailable] });
    },
  };
}
