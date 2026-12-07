import { createInterface } from 'node:readline';

const help = [
  'Enter a study question with a date range to start.',
  '/unavailable SLOT-ID [SLOT-ID ...]   Remove slots from this session’s availability.',
  '/revise                              Recheck the saved plan with fresh data.',
  '/help                                Show these commands.',
  '/quit                                End the session.',
].join('\n');

const failureHints = {
  question: 'Check the model connection and the requested dates, then retry.',
  unavailable: 'Save a plan first and supply slot IDs from its date range.',
  revise: 'A saved plan and readable schedule data are required. You can retry /revise.',
  command: 'Use /help to see the supported commands and arguments.',
};

export async function runSessionCli(session, {
  input = process.stdin, output = process.stdout, error = process.stderr, trace = false,
} = {}) {
  const interactive = Boolean(input.isTTY && output.isTTY);
  const lines = createInterface({ input, output, terminal: interactive, crlfDelay: Infinity });
  let status = 0;
  if (interactive) {
    output.write(help + '\n');
    lines.setPrompt('study> ');
    lines.prompt();
  }
  try {
    for await (const line of lines) {
      const text = line.trim();
      const [command, ...args] = text.split(/\s+/);
      try {
        if (text === '/quit') break;
        if (text === '/help') {
          output.write(help + '\n');
        } else if (text === '/revise') {
          output.write(await session.revise() + '\n');
        } else if (command === '/unavailable') {
          if (!args.length) throw new Error('Give at least one slot ID after /unavailable.');
          const excluded = session.setUnavailable(args);
          output.write(`Unavailable in this session: ${excluded.join(', ')}. Use /revise to update the plan.\n`);
        } else if (text.startsWith('/')) {
          throw new Error('Unknown command or unexpected arguments. Use /help to see the commands.');
        } else if (text) {
          output.write(await session.ask(text) + '\n');
        }
      } catch (failure) {
        if (!interactive) status = 1;
        if (trace) {
          // Provider errors and mistyped commands may contain private input.
          const operation = ['/unavailable', '/revise'].includes(command) ? command.slice(1)
            : text.startsWith('/') ? 'command' : 'question';
          error.write(JSON.stringify({ event: 'session_error', operation, hint: failureHints[operation] }) + '\n');
        } else {
          error.write((failure instanceof Error ? failure.message : String(failure)) + '\n');
        }
      }
      if (interactive) lines.prompt();
    }
  } finally {
    lines.close();
  }
  return status;
}
