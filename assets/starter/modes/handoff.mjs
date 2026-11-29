import { asData, choice, control, ensureAgent, objectSchema, stop, textSchema } from '../runtime/controls.mjs';
import { RunLimit } from '../runtime/agent-stats.mjs';

export async function handoff({ loop, config, input, history }) {
  const { agents, entry, routes, maxHandoffs = 5 } = config;
  let active = entry;
  let brief;
  let count = 0;
  while (true) {
    const targets = Object.hasOwn(routes, active) ? routes[active] : [];
    targets.forEach(id => ensureAgent(agents, id));
    if (targets.includes(active)) throw new Error('Cannot transfer to the active agent');
    const controls = targets.length ? [
      control('handoff', 'Transfer ownership to another agent with a short summary.',
        objectSchema({ target: choice(targets), summary: textSchema }),
        args => {
          if (count >= maxHandoffs) throw new RunLimit('handoff');
          return stop('handoff', args);
        }),
    ] : [];
    const result = await loop.run(ensureAgent(agents, active),
      count ? asData({ originalUserInput: input, transfer: brief }) : input,
      { history: count ? [] : history, controls });
    if (result.kind === 'answer') return result;
    loop.stats.event('orchestration.handoff', { from: active, to: result.target });
    brief = { from: active, summary: result.summary };
    active = result.target;
    count++;
  }
}
