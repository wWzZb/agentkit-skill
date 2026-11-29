import { asData, choice, control, ensureAgent, objectSchema, textSchema } from '../runtime/controls.mjs';

export function manager({ loop, config, input, history }) {
  const { agents, entry, workers } = config;
  if (!workers?.length || workers.includes(entry)) throw new Error('Manager requires separate workers');
  workers.forEach(id => ensureAgent(agents, id));
  const delegate = control('delegate', 'Assign one task to a worker. The manager owns the final reply.',
    objectSchema({ worker: choice(workers), task: textSchema }),
    async ({ worker, task }) => {
      const result = await loop.run(ensureAgent(agents, worker), asData({ task }));
      return { result: { worker, answer: result.text } };
    });
  return loop.run(ensureAgent(agents, entry), input, { history, controls: [delegate] });
}
