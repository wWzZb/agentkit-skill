export { objectSchema, textSchema } from './tool-executor.mjs';
export const choice = values => ({ type: 'string', enum: values });
export const control = (name, description, parameters, execute) => ({
  name: 'orchestrator_' + name, description, parameters, execute, effect: 'control',
});
export const stop = (type, data) => ({ result: { ok: true }, control: { type, ...data } });
export const asData = data => JSON.stringify(data);
export function ensureAgent(agents, id) {
  if (!Object.hasOwn(agents, id)) throw new Error(`Unknown agent: ${id}`);
  return agents[id];
}
