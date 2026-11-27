import { randomUUID } from 'node:crypto';
import { RunLimit } from './agent-stats.mjs';

const validName = /^[a-zA-Z0-9_-]{1,64}$/;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export const textSchema = { type: 'string' };
export const objectSchema = properties => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
});

// Supported schema vocabulary is intentionally small. Unsupported constraints fail at registration.
const fields = {
  object: ['properties', 'required', 'additionalProperties'],
  array: ['items'], string: [], integer: [], number: [], boolean: [], null: [],
};
function checkSchema(schema) {
  if (!isObject(schema) || !Object.hasOwn(fields, schema.type)) throw new Error('Unsupported tool schema type');
  for (const key of Object.keys(schema)) {
    if (!['type', 'description', 'enum', ...fields[schema.type]].includes(key)) {
      throw new Error(`Unsupported schema keyword: ${key}`);
    }
  }
  if (schema.enum !== undefined && (!Array.isArray(schema.enum) || !schema.enum.length ||
      schema.enum.some(value => !['string','number','boolean'].includes(typeof value) && value !== null))) {
    throw new Error('Tool schema enum must contain scalar values');
  }
  if (schema.type === 'array') checkSchema(schema.items);
  if (schema.type === 'object') {
    if (!isObject(schema.properties) || schema.additionalProperties !== false ||
        !Array.isArray(schema.required) || schema.required.some(key => !Object.hasOwn(schema.properties, key))) {
      throw new Error('Object schema requires properties, required and additionalProperties: false');
    }
    Object.values(schema.properties).forEach(checkSchema);
  }
}

function matches(value, schema) {
  if (schema.enum && !schema.enum.includes(value)) return false;
  switch (schema.type) {
    case 'object':
      return isObject(value) && schema.required.every(key => Object.hasOwn(value, key)) &&
        Object.keys(value).every(key => Object.hasOwn(schema.properties, key) && matches(value[key], schema.properties[key]));
    case 'array': return Array.isArray(value) && value.every(item => matches(item, schema.items));
    case 'integer': return Number.isSafeInteger(value);
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'null': return value === null;
    default: return typeof value === schema.type;
  }
}

const failure = (status, code) => ({ status, result: { ok: false, code } });

export class ToolExecutor {
  constructor(tools, { stats, beforeTool, afterTool, authorizeWrite, auditTool } = {}) {
    Object.assign(this, { stats, beforeTool, afterTool, authorizeWrite, auditTool });
    this.tools = new Map();
    for (const tool of tools) {
      if (!validName.test(tool.name) || this.tools.has(tool.name) ||
          typeof tool.description !== 'string' || typeof tool.execute !== 'function' ||
          !['read', 'write', 'control'].includes(tool.effect) || tool.parameters?.type !== 'object') {
        throw new Error(`Invalid or duplicate tool: ${tool.name}`);
      }
      checkSchema(tool.parameters);
      this.tools.set(tool.name, tool);
    }
  }

  definitions() {
    return Array.from(this.tools.values(), ({ name, description, parameters }) => ({ name, description, parameters }));
  }

  async dispatch(call, context) {
    const { stats } = this;
    stats.take('tool');
    const tool = this.tools.get(call.name);
    const meta = { agent: context.agent, callId: call.id, executionId: randomUUID(), tool: tool?.name ?? 'unknown_tool', effect: tool?.effect };
    stats.event('tool.start', meta);

    let args;
    let outcome;
    let raw;
    try {
      if (!tool) outcome = failure('invalid', 'UNKNOWN_TOOL');
      else {
        try { args = typeof call.arguments === 'string' ? JSON.parse(call.arguments) : call.arguments; } catch { /* Validation below. */ }
        if (!matches(args, tool.parameters)) outcome = failure('invalid', 'INVALID_ARGUMENTS');
        else {
          // Guard receives a copy. It may veto a call, never alter the original args.
          const request = { ...meta, args: structuredClone(args), signal: stats.signal };
          if (await this.beforeTool?.(request) === false) outcome = failure('denied', 'TOOL_DENIED');
          else if (tool.effect === 'write' && await this.authorizeWrite?.({
            ...request, args: structuredClone(args),
          }) !== true) outcome = failure('denied', 'WRITE_NOT_AUTHORIZED');
          else {
            stats.signal?.throwIfAborted();
            raw = await tool.execute(args, { ...context, callId: call.id });
            if (tool.effect === 'control') outcome = { status: 'ok', ...raw };
            else {
              const json = JSON.stringify(raw);
              if (json === undefined) throw new Error('Tool result must be JSON serializable');
              outcome = { status: 'ok', result: JSON.parse(json) };
            }
          }
        }
      }
    } catch (error) {
      if (error?.name === 'AbortError' || stats.signal?.aborted) {
        outcome = failure('cancelled', 'CANCELLED');
        throw error;
      }
      if (error instanceof RunLimit) {
        outcome = failure('limit', 'RUN_LIMIT');
        throw error;
      }
      // Tool exceptions do not expose stack traces, credentials or upstream payloads.
      outcome = failure('error', 'TOOL_FAILED');
    } finally {
      stats.event('tool.end', { ...meta, status: outcome?.status });
      const snapshot = () => ({ ...meta, status: outcome?.status, arguments: args,
        result: outcome?.result, rawResult: raw });
      // Observers receive independent snapshots and cannot rewrite model-visible results.
      for (const observer of [this.afterTool, this.auditTool]) {
        try { if (observer) await observer(structuredClone(snapshot())); } catch {
          stats.event('tool.observer_error', meta);
        }
      }
    }
    return outcome;
  }
}
