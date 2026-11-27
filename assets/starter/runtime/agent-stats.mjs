import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

export class AgentStats {
  constructor({ onEvent = () => {}, maxModelCalls = 24, maxToolCalls = 40, signal } = {}) {
    for (const limit of [maxModelCalls, maxToolCalls]) {
      if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Limits must be positive integers');
    }
    Object.assign(this, { onEvent, maxModelCalls, maxToolCalls, signal });
    this.runId = randomUUID();
    this.started = performance.now();
    this.modelCalls = 0;
    this.toolCalls = 0;
    this.sequence = 0;
    this.usage = { inputTokens: 0, outputTokens: 0, reportedCalls: 0 };
  }

  take(kind) {
    this.signal?.throwIfAborted();
    const [count, max] = kind === 'model' ? ['modelCalls', 'maxModelCalls'] : ['toolCalls', 'maxToolCalls'];
    if (this[count] >= this[max]) throw new RunLimit(kind);
    this[count]++;
  }

  event(type, fields = {}) {
    const event = Object.freeze({ ...fields, type, runId: this.runId, sequence: ++this.sequence,
      elapsedMs: Math.round(performance.now() - this.started) });
    try { Promise.resolve(this.onEvent(event)).catch(() => {}); } catch { /* Observers cannot change execution. */ }
  }

  addUsage(usage) {
    if (!usage) return;
    this.usage.inputTokens += usage.inputTokens ?? 0;
    this.usage.outputTokens += usage.outputTokens ?? 0;
    this.usage.reportedCalls++;
  }

  snapshot() {
    return { runId: this.runId, modelCalls: this.modelCalls, toolCalls: this.toolCalls,
      ...this.usage, elapsedMs: Math.round(performance.now() - this.started) };
  }
}

export class RunLimit extends Error {
  constructor(kind) { super(`Run limit reached: ${kind}`); }
}
