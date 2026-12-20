import { readFileSync } from 'node:fs';

const dataRoot = new URL('../data/', import.meta.url);
const MAX_NOTE_LENGTH = 500;

const MINUTE = 60_000;
const SLOT_MINUTES = 30;

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value + 'T');
}

export function dateRange(range) {
  if (!range || !isDate(range.from) || !isDate(range.through) || range.from > range.through ||
      Object.keys(range).some(key => key !== 'from' && key !== 'through')) {
    throw new Error('Lookup needs two valid dates (from and through) in chronological order.');
  }
  const midnight = 'T00:00:00+05:00';
  return {start: Date.parse(range.from + midnight), end: Date.parse(range.through + midnight) + 24 * 60 * MINUTE};
}

function timestamp(value) {
  const pattern = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (typeof value !== 'string' || !pattern.test(value) || !isDate(value.slice(0, 10))) return NaN;
  return Date.parse(value);
}

function indexRows(rows, kind, validate) {
  if (!Array.isArray(rows)) throw new Error(`Expected an array of ${kind} records.`);
  const indexed = new Map();
  for (const row of rows) {
    if (typeof row?.id !== 'string' || !row.id.trim() || indexed.has(row.id) || !validate(row)) {
      throw new Error(`Invalid or duplicate ${kind} record (${row?.id ?? 'missing ID'}).`);
    }
    indexed.set(row.id, row);
  }
  return indexed;
}

function indexAssignments(assignments) {
  return indexRows(assignments, 'assignment', row =>
    typeof row.title === 'string' && row.title.trim() && Number.isFinite(timestamp(row.deadline)) &&
    Number.isSafeInteger(row.remainingMinutes) && row.remainingMinutes >= 0 &&
    (row.notes === undefined || (typeof row.notes === 'string' && row.notes.length <= MAX_NOTE_LENGTH))
  );
}

function indexSlots(slots) {
  return indexRows(slots, 'availability slot', row =>
    timestamp(row.end) - timestamp(row.start) === SLOT_MINUTES * MINUTE
  );
}

// Only a plain folder name directly inside data/ is accepted, so a dataset cannot point elsewhere.
export function dataFiles(dataset = null) {
  if (dataset !== null && (typeof dataset !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(dataset))) {
    throw new Error('A dataset must be a folder name inside data/, such as "injection".');
  }
  const folder = dataset === null ? dataRoot : new URL(`${dataset}/`, dataRoot);
  return {
    assignments: new URL('assignments.json', folder),
    availability: new URL('availability.json', folder),
  };
}

// File and parse failures may be temporary, so the controller can retry them.
function readRecords(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (cause) {
    const error = new Error('Study data could not be read.', {cause});
    error.code = 'data_unavailable';
    throw error;
  }
}

export function createDataReaders(dataset = null) {
  const files = dataFiles(dataset);
  return {
    readAssignments: range => assignmentsIn(readRecords(files.assignments), range),
    readAvailability: range => slotsIn(readRecords(files.availability), range),
  };
}

export function listAssignments(range) {
  return createDataReaders().readAssignments(range);
}

export function getAvailability(range) {
  return createDataReaders().readAvailability(range);
}

function assignmentsIn(assignmentData, range) {
  const {start, end} = dateRange(range);
  return [...indexAssignments(assignmentData).values()]
    .filter(row => row.remainingMinutes > 0 && Date.parse(row.deadline) >= start && Date.parse(row.deadline) < end)
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))
    .map(row => ({...row}));
}

function slotsIn(availabilityData, range) {
  const {start, end} = dateRange(range);
  return [...indexSlots(availabilityData).values()]
    .filter(slot => Date.parse(slot.start) >= start && Date.parse(slot.end) <= end)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map(slot => ({...slot}));
}

export function checkPlan(assignments, slots, proposed) {
  const tasks = indexAssignments(assignments);
  const available = indexSlots(slots);
  const outstanding = new Map(assignments.map(task => [task.id, task.remainingMinutes]));
  const conflicts = [];
  const candidates = [];

  if (!Array.isArray(proposed)) {
    conflicts.push({reason: 'malformed_session', index: null});
  } else {
    for (const [index, pair] of proposed.entries()) {
      if (typeof pair?.assignmentId !== 'string' || typeof pair.slotId !== 'string' ||
          Object.keys(pair).some(key => key !== 'assignmentId' && key !== 'slotId')) {
        conflicts.push({reason: 'malformed_session', index});
      } else if (!tasks.has(pair.assignmentId)) {
        conflicts.push({reason: 'unknown_assignment', index});
      } else if (!available.has(pair.slotId)) {
        conflicts.push({reason: 'unknown_slot', index});
      } else {
        candidates.push({index, task: tasks.get(pair.assignmentId), slot: available.get(pair.slotId)});
      }
    }
  }

  // The caller supplies IDs. Reconstruct times and credit from the source records.
  candidates.sort((a, b) => Date.parse(a.slot.start) - Date.parse(b.slot.start));
  const sessions = [];
  const usedSlots = new Set();
  let previousEnd = -Infinity;
  for (const {index, task, slot} of candidates) {
    const left = outstanding.get(task.id);
    const minutes = Math.min(SLOT_MINUTES, left);
    const start = Date.parse(slot.start);
    const end = start + minutes * MINUTE;
    if (usedSlots.has(slot.id)) {
      conflicts.push({reason: 'reused_slot', index});
    } else if (left === 0) {
      conflicts.push({reason: 'excess_work', index});
    } else if (end > Date.parse(task.deadline)) {
      conflicts.push({reason: 'after_deadline', index});
    } else if (start < previousEnd) {
      conflicts.push({reason: 'overlap', index});
    } else {
      sessions.push({
        assignmentId: task.id, slotId: slot.id, title: task.title, start: slot.start,
        end: minutes === SLOT_MINUTES ? slot.end : new Date(end).toISOString(), minutes,
      });
      outstanding.set(task.id, left - minutes);
      usedSlots.add(slot.id);
      previousEnd = end;
    }
  }

  const remaining = [...outstanding]
    .filter(([, minutes]) => minutes > 0)
    .map(([assignmentId, minutes]) => ({assignmentId, minutes}));
  const status = conflicts.length ? 'invalid' : remaining.length ? 'partial' : 'complete';
  return {status, sessions, remaining, conflicts};
}

export function buildPlan(assignments, slots) {
  const tasks = [...indexAssignments(assignments).values()]
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))
    .map(task => ({...task}));
  const available = [...indexSlots(slots).values()].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const proposed = [];
  let previousEnd = -Infinity;
  for (const slot of available) {
    const start = Date.parse(slot.start);
    if (start < previousEnd) continue;
    const task = tasks.find(row => row.remainingMinutes > 0 &&
      start + Math.min(SLOT_MINUTES, row.remainingMinutes) * MINUTE <= Date.parse(row.deadline));
    if (!task) continue;
    const minutes = Math.min(SLOT_MINUTES, task.remainingMinutes);
    proposed.push({assignmentId: task.id, slotId: slot.id});
    task.remainingMinutes -= minutes;
    previousEnd = start + minutes * MINUTE;
  }
  return checkPlan(assignments, slots, proposed);
}

// Plan repair: keep every previous session that still passes the checker and place only the
// outstanding minutes in slots that are still free. Sessions that still fit never move.
export function repairPlan(assignments, slots, previous) {
  const kept = checkPlan(assignments, slots, previous);
  const keep = kept.sessions.map(({assignmentId, slotId}) => ({assignmentId, slotId}));
  const left = new Map(kept.remaining.map(row => [row.assignmentId, row.minutes]));
  const tasks = [...indexAssignments(assignments).values()]
    .filter(task => left.has(task.id))
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
  const used = new Set(keep.map(pair => pair.slotId));
  const busy = kept.sessions.map(row => [Date.parse(row.start), Date.parse(row.end)]);
  const free = [...indexSlots(slots).values()]
    .filter(slot => !used.has(slot.id))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const added = [];
  for (const slot of free) {
    const start = Date.parse(slot.start);
    const end = Date.parse(slot.end);
    if (busy.some(([from, to]) => start < to && from < end)) continue;
    const task = tasks.find(row => left.get(row.id) > 0 &&
      start + Math.min(SLOT_MINUTES, left.get(row.id)) * MINUTE <= Date.parse(row.deadline));
    if (!task) continue;
    added.push({assignmentId: task.id, slotId: slot.id});
    left.set(task.id, left.get(task.id) - Math.min(SLOT_MINUTES, left.get(task.id)));
    busy.push([start, end]);
  }
  // The checker has the final word; the caller falls back to a rebuild if this is not valid.
  return checkPlan(assignments, slots, [...keep, ...added]);
}
