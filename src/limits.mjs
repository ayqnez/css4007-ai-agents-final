// Execution budgets for one question. Each can be set through an environment variable.
const bounds = {
  maxTurns: { env: 'PLANNER_MAX_TURNS', fallback: 8, min: 1, max: 50 },
  maxToolCalls: { env: 'PLANNER_MAX_TOOL_CALLS', fallback: 12, min: 0, max: 100 },
  maxRetries: { env: 'PLANNER_MAX_RETRIES', fallback: 1, min: 0, max: 5 },
};

export const defaultLimits = Object.freeze(Object.fromEntries(
  Object.entries(bounds).map(([name, { fallback }]) => [name, fallback]),
));

export function checkLimits(limits) {
  for (const [name, { min, max }] of Object.entries(bounds)) {
    const value = limits[name];
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw new Error(`${name} must be an integer from ${min} to ${max}.`);
    }
  }
  return limits;
}

export function readLimits(env = process.env) {
  const limits = {};
  for (const [name, { env: variable, fallback }] of Object.entries(bounds)) {
    const text = env[variable];
    if (text === undefined || text === '') {
      limits[name] = fallback;
    } else if (/^\d{1,3}$/.test(text)) {
      limits[name] = Number(text);
    } else {
      throw new Error(`${variable} must be a whole number.`);
    }
  }
  return checkLimits(limits);
}
