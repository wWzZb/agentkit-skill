import { asData, choice, control, ensureAgent, objectSchema, stop, textSchema } from '../runtime/controls.mjs';
import { RunLimit } from '../runtime/agent-stats.mjs';

export async function graph({ loop, config, input, history }) {
  const { agents, start, nodes, maxVisits = 10 } = config;
  if (!Object.hasOwn(nodes, start)) throw new Error('Missing start node');
  for (const node of Object.values(nodes)) {
    ensureAgent(agents, node.agent);
    if (!Array.isArray(node.next) || node.next.some(id => !Object.hasOwn(nodes, id))) {
      throw new Error('Invalid graph edge');
    }
  }
  let current = start;
  const outputs = [];
  for (let step = 0; step < maxVisits; step++) {
    const { agent, next } = nodes[current];
    loop.stats.event('orchestration.node', { node: current, agent });
    const route = next.length > 1 ? [
      control('route', 'Choose one allowed next node and pass it your output.',
        objectSchema({ next: choice(next), output: textSchema }), args => stop('route', args)),
    ] : [];
    const result = await loop.run(ensureAgent(agents, agent),
      asData({ userInput: input, previousOutputs: outputs }), { history, controls: route });
    if (!next.length) return result;
    if (next.length > 1 && result.kind !== 'control') throw new Error('A branching node must choose its next node');
    outputs.push({ node: current, text: result.output ?? result.text });
    current = result.next ?? next[0];
  }
  throw new RunLimit('graph visits');
}
