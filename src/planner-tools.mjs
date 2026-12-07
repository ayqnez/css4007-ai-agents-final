import { buildPlan, checkPlan, dateRange, getAvailability, listAssignments } from './planning.mjs';

const maxSessions = 128;
const rangeParameters = {
  type: 'object',
  properties: {
    from: { type: 'string', description: 'First inclusive local date (YYYY-MM-DD).' },
    through: { type: 'string', description: 'Last inclusive local date (YYYY-MM-DD).' },
  },
  required: ['from', 'through'],
  additionalProperties: false,
};

function tool(name, description, parameters) {
  return { type: 'function', function: { name, description, parameters } };
}

export const plannerTools = [
  tool('list_assignments', 'Read assignments due in this date range and their remaining minutes.', rangeParameters),
  tool('get_availability', 'Read the student’s free half-hour slots in this date range.', rangeParameters),
  tool('check_plan', 'Generate and verify the study schedule. Pass only {"strategy":"earliest_deadline"}. The planner selects the sessions from the two lookup results.', {
    type: 'object',
    properties: {
      strategy: { type: 'string', enum: ['earliest_deadline'], description: 'Schedule assignments in deadline order.' },
    },
    required: ['strategy'],
    additionalProperties: false,
  }),
  tool('check_candidate', 'Verify the specific assignment and slot pairs supplied by the student against both lookups.', {
    type: 'object',
    properties: {
      sessions: {
        type: 'array',
        maxItems: maxSessions,
        items: {
          type: 'object',
          properties: {
            assignmentId: { type: 'string', minLength: 1 },
            slotId: { type: 'string', minLength: 1 },
          },
          required: ['assignmentId', 'slotId'],
          additionalProperties: false,
        },
      },
    },
    required: ['sessions'],
    additionalProperties: false,
  }),
];

function hasOnlyFields(value, fields) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.keys(value).every(key => fields.includes(key));
}

function isSessionPair(pair) {
  return hasOnlyFields(pair, ['assignmentId', 'slotId']) &&
    typeof pair.assignmentId === 'string' && pair.assignmentId.trim().length > 0 &&
    typeof pair.slotId === 'string' && pair.slotId.trim().length > 0;
}

export function createToolSession({ readAssignments = listAssignments, readAvailability = getAvailability } = {}) {
  const lookups = new Map([
    ['list_assignments', { read: readAssignments, field: 'assignments' }],
    ['get_availability', { read: readAvailability, field: 'slots' }],
  ]);
  const state = { range: null, assignments: null, slots: null, plan: null, candidatePairs: null };

  function execute(name, args) {
    const lookup = lookups.get(name);
    if (lookup) {
      if (!hasOnlyFields(args, ['from', 'through'])) {
        throw new Error('Lookup needs two valid dates (from and through) and no other fields.');
      }
      dateRange(args);
      if (state.range && (args.from !== state.range.from || args.through !== state.range.through)) {
        throw new Error('All lookups in a request must use the same date range.');
      }
      const records = lookup.read(args);
      state.range = { from: args.from, through: args.through };
      state[lookup.field] = structuredClone(records);
      state.plan = null;
      state.candidatePairs = null;
      return structuredClone(records);
    }

    if (name !== 'check_plan' && name !== 'check_candidate') throw new Error('Unauthorized tool.');
    state.plan = null;
    state.candidatePairs = null;
    if (name === 'check_plan' && (!hasOnlyFields(args, ['strategy']) || args.strategy !== 'earliest_deadline')) {
      const error = new Error('check_plan requires the earliest_deadline strategy as its only argument.');
      error.code = 'invalid_strategy';
      throw error;
    }
    if (name === 'check_candidate' && (!hasOnlyFields(args, ['sessions']) || !Object.hasOwn(args, 'sessions'))) {
      throw new Error('check_candidate requires a sessions array as its only field.');
    }
    if (state.assignments === null || state.slots === null) {
      throw new Error('Read both assignments and availability before checking a plan.');
    }
    if (name === 'check_candidate') {
      const { sessions } = args;
      if (!Array.isArray(sessions) || sessions.length > maxSessions || !sessions.every(isSessionPair)) {
        throw new Error(`Provide at most ${maxSessions} sessions with an assignmentId and slotId in each.`);
      }
      state.plan = checkPlan(state.assignments, state.slots, sessions);
      state.candidatePairs = structuredClone(sessions);
    } else {
      state.plan = buildPlan(state.assignments, state.slots);
    }
    return structuredClone(state.plan);
  }

  return {
    execute,
    get state() { return structuredClone(state); },
  };
}
