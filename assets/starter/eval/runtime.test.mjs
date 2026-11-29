import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAgent, modeNames } from '../runtime/run.mjs';
import { chatCompletionsModel } from '../runtime/model.mjs';
import { objectSchema, textSchema } from '../runtime/tool-executor.mjs';
import { configFor } from '../business/context.mjs';
import { businessTools } from '../business/tools.mjs';
import { fixtureBackend } from './backend.mjs';
import { demoModel } from './demo-model.mjs';
import { checkCase, validateCatalog } from './checks.mjs';
import { createServer } from 'node:http';

const catalog = JSON.parse(readFileSync(new URL('cases.json', import.meta.url), 'utf8'));
const markdown = readFileSync(new URL('catalog.md', import.meta.url), 'utf8');

test('catalog matches its Markdown index and detects missing entries', () => {
  validateCatalog(catalog, markdown);
  assert.throws(() => validateCatalog(catalog, markdown.replace(/^- .C02. .*$/m, '')), /disagree/);
});

const expectedEvents = {
  single: [],
  manager: ['orchestrator_delegate'],
  handoff: ['orchestration.handoff'],
  'group-chat': ['orchestration.speaker', 'orchestration.speaker'],
  graph: ['orchestration.node', 'orchestration.node'],
};

for (const mode of modeNames) {
  for (const item of catalog.cases) {
    test(`${mode} ${item.id} executes the fixture flow`, async () => {
      const fixture = fixtureBackend(item.backend);
      const tools = businessTools(fixture);
      const calls = [];
      const events = [];
      const result = await runAgent({ mode, config: configFor(mode, tools), model: demoModel(),
        input: item.user_input, history: item.history, onEvent: event => events.push(event),
        hooks: { auditTool: ({ tool, effect, status }) => { if (effect !== 'control') calls.push({ name: tool, effect, status }); } },
      });
      assert.deepEqual(checkCase(item, { result, calls, backendCalls: fixture.backendCalls,
        unexpected: fixture.unexpected }), []);
      if (item.id === 'C01') {
        assert.deepEqual(events.flatMap(e => e.type.startsWith('orchestration.') ? [e.type] :
          e.type === 'tool.start' && e.tool === 'orchestrator_delegate' ? [e.tool] : []), expectedEvents[mode]);
        assert.equal(events.at(-1).type, 'run.end');
        assert.ok(events.every(e => !('arguments' in e) && !('result' in e)));
      }
    });
  }
}

const oneAgent = tools => ({ entry: 'a', agents: { a: { id: 'a', system: 'Test', tools } } });
const call = (name, args) => ({ calls: [{ id: '1', name, arguments: args }] });

test('invalid args, denied writes and pre-tool veto leave the backend untouched', async () => {
  let reached = 0;
  const makeTool = (name, effect) => ({ name, effect, description: name,
    parameters: objectSchema({ value: textSchema }), execute: () => { reached++; } });
  const tools = [makeTool('write_record', 'write'), makeTool('read_record', 'read')];
  const audits = [];
  const result = await runAgent({ mode: 'single', config: oneAgent(tools), input: 'Test',
    hooks: { beforeTool: ({ tool }) => tool !== 'read_record', auditTool: event => audits.push(event) },
    model: { complete({ messages }) {
      if (messages.length === 1) return { calls: [
        { id: 'invalid', name: 'read_record', arguments: { value: 1 } },
        { id: 'write', name: 'write_record', arguments: { value: 'x' } },
        { id: 'blocked', name: 'read_record', arguments: { value: 'x' } },
      ] };
      return { text: 'Nothing ran' };
    } },
  });
  assert.equal(result.status, 'completed');
  assert.equal(reached, 0);
  assert.deepEqual(audits.map(e => e.result.code), ['INVALID_ARGUMENTS', 'WRITE_NOT_AUTHORIZED', 'TOOL_DENIED']);
});

test('post-tool observer cannot mutate tool output or the separate audit snapshot', async () => {
  const raw = { nested: { value: 'original' } };
  const audits = [];
  const tools = [{ name: 'read_record', effect: 'read', description: 'Read', parameters: objectSchema({}),
    execute: () => raw }];
  const result = await runAgent({ mode: 'single', config: oneAgent(tools), input: 'Test',
    hooks: {
      afterTool: ({ result, rawResult }) => { result.nested.value = rawResult.nested.value = 'changed'; },
      auditTool: event => audits.push(event),
    },
    model: { complete({ messages }) {
      if (messages.length === 1) return call('read_record', {});
      return { text: JSON.parse(messages.at(-1).content).nested.value };
    } },
  });
  assert.equal(result.text, 'original');
  assert.equal(raw.nested.value, 'original');
  assert.deepEqual(audits[0].rawResult, raw);
});

test('manager shares its model call budget with workers', async () => {
  const result = await runAgent({ mode: 'manager', config: configFor('manager', []), model: demoModel(),
    input: '帮我查询订单 A100', maxModelCalls: 1 });
  assert.equal(result.status, 'limit');
  assert.equal(result.stats.modelCalls, 1);
});

test('handoff cap, graph cycle and browser cancellation stop without a final answer', async () => {
  const model = demoModel();
  const handoff = await runAgent({ mode: 'handoff', config: { ...configFor('handoff', []), maxHandoffs: 0 },
    input: '查 A100', model });
  assert.equal(handoff.status, 'limit');
  const graph = await runAgent({ mode: 'graph', config: { ...oneAgent([]), start: 'x', maxVisits: 2,
    nodes: { x: { agent: 'a', next: ['x'] } } }, input: 'Loop', model: { complete: () => ({ text: 'step' }) } });
  assert.equal(graph.status, 'limit');
  assert.equal(graph.stats.modelCalls, 2);
  const controller = new AbortController();
  controller.abort();
  const cancelled = await runAgent({ mode: 'single', config: oneAgent([]), input: 'Test', model,
    signal: controller.signal });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.stats.modelCalls, 0);
});

test('hard rules flag wrong order, backend arguments, unexpected writes and unwanted reply', () => {
  const item = { expected: { tool_sequence: ['lookup_order', 'status'], forbid_write: true,
    required_backend_arguments: [{ name: 'lookup_order', arguments: { id: 'A100' } }],
    public_contains: ['已发货'], public_excludes: ['secret'],
    required_backend_calls: ['status'], forbidden_backend_calls: ['update'] } };
  const failures = checkCase(item, {
    result: { status: 'completed', text: 'secret' },
    calls: [{ name: 'update', effect: 'write', status: 'ok' }],
    backendCalls: [{ name: 'update', arguments: {} }], unexpected: [{ name: 'update' }],
  });
  assert.equal(failures.length, 8);
});

test('chat-completions adapter carries function calls and tool results through HTTP', async t => {
  let requests = 0;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString());
    requests++;
    const first = requests === 1;
    const checks = req.url === '/v1/chat/completions' && payload.tools?.[0]?.function?.name === 'read_record' &&
      (first || (payload.messages.at(-2).tool_calls?.[0].id === 'lookup-1' &&
        payload.messages.at(-1).tool_call_id === 'lookup-1' &&
        JSON.parse(payload.messages.at(-1).content).value === 'done'));
    if (!checks) { res.writeHead(400).end(); return; }
    const message = first ? { tool_calls: [
      { id: 'lookup-1', function: { name: 'read_record', arguments: '{}' } },
    ] } : { content: 'done' };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ finish_reason: first ? 'tool_calls' : 'stop', message }],
      usage: { prompt_tokens: 3, completion_tokens: 1 } }));
  });
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  t.after(() => server.close());
  const model = chatCompletionsModel({ baseURL: `http://127.0.0.1:${server.address().port}/v1`, model: 'fixture' });
  const result = await runAgent({ mode: 'single', model, input: 'Test',
    config: oneAgent([{ name: 'read_record', description: 'Read', effect: 'read', parameters: objectSchema({}),
      execute: () => ({ value: 'done' }) }]) });
  assert.equal(result.status, 'completed');
  assert.equal(result.text, 'done');
  assert.equal(result.stats.inputTokens, 6);
});
