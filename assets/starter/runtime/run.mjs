import { AgentLoop } from './agent-loop.mjs';
import { AgentStats, RunLimit } from './agent-stats.mjs';
import { single } from '../modes/single.mjs';
import { manager } from '../modes/manager.mjs';
import { handoff } from '../modes/handoff.mjs';
import { groupChat } from '../modes/group-chat.mjs';
import { graph } from '../modes/graph.mjs';

const modes = { single, manager, handoff, 'group-chat': groupChat, graph };
export const modeNames = Object.keys(modes);

export async function runAgent({ mode, config, model, input, history = [], hooks, onEvent, signal,
  maxModelCalls, maxToolCalls, deadlineMs = 30_000 }) {
  if (!Object.hasOwn(modes, mode)) throw new Error(`Unknown mode: ${mode}`);
  const deadline = AbortSignal.timeout(deadlineMs);
  const stats = new AgentStats({ onEvent, maxModelCalls, maxToolCalls,
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline });
  const loop = new AgentLoop({ model, stats, hooks });
  stats.event('run.start', { mode });
  let status;
  let text = '';
  try {
    const result = await modes[mode]({ loop, config, input, history });
    text = result.text;
    status = 'completed';
  } catch (error) {
    if (signal?.aborted) status = 'cancelled';
    else if (deadline.aborted) status = 'timed_out';
    else if (error instanceof RunLimit) status = 'limit';
    else status = 'failed';
    stats.event('run.failure', { status, error: error?.name ?? 'Error' });
    if (status === 'failed') return finish(error);
  }
  return finish();

  function finish(error) {
    stats.event('run.end', { status });
    return { status, text, stats: stats.snapshot(), ...(error && { error }) };
  }
}
