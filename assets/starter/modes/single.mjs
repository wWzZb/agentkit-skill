import { ensureAgent } from '../runtime/controls.mjs';

export function single({ loop, config, input, history }) {
  return loop.run(ensureAgent(config.agents, config.entry), input, { history });
}
