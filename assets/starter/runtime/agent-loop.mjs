import { ToolExecutor } from './tool-executor.mjs';

export class AgentLoop {
  constructor({ model, stats, hooks = {} }) {
    Object.assign(this, { model, stats, hooks });
  }

  async run({ id, system, tools = [] }, input, { history = [], controls = [] } = {}) {
    if (!id || typeof system !== 'string' || !system.trim()) throw new Error('Agent ID and system context required');
    if (tools.some(tool => tool.effect === 'control' || tool.name.startsWith('orchestrator_'))) {
      throw new Error('Orchestration controls are reserved');
    }
    const { model, stats, hooks } = this;
    const executor = new ToolExecutor([...tools, ...controls], { ...hooks, stats });
    const messages = [...history, { role: 'user', content: input }];
    stats.event('agent.start', { agent: id });
    let reason = 'interrupted';
    try {
      while (true) {
        stats.take('model');
        stats.event('model.start', { agent: id });
        const { text = '', calls = [], usage } = await model.complete({
          agent: id, system, messages: structuredClone(messages), tools: executor.definitions(), signal: stats.signal,
        });
        stats.signal?.throwIfAborted();
        stats.addUsage(usage);
        stats.event('model.end', { agent: id, callCount: calls.length });
        if (!calls.length) {
          if (!text.trim()) throw new Error('Model returned no text or tool calls');
          reason = 'answer';
          return { kind: 'answer', text };
        }
        const ids = new Set(calls.map(call => call.id));
        if (ids.has(undefined) || ids.has('') || ids.size !== calls.length) throw new Error('Invalid tool call IDs');
        messages.push({ role: 'assistant', content: text, calls });
        for (const call of calls) {
          const { result, control } = await executor.dispatch(call, { agent: id, signal: stats.signal });
          stats.signal?.throwIfAborted();
          if (control) {
            reason = control.type;
            return { kind: 'control', ...control };
          }
          messages.push({ role: 'tool', callId: call.id, content: JSON.stringify(result) });
        }
      }
    } finally {
      stats.event('agent.end', { agent: id, reason });
    }
  }
}
