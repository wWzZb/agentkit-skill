import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { modelFromEnv } from '../runtime/model.mjs';
import { runAgent } from '../runtime/run.mjs';
import { configFor } from '../business/context.mjs';
import { businessTools } from '../business/tools.mjs';
import { fixtureBackend } from './backend.mjs';
import { checkCase, validateCatalog } from './checks.mjs';

const { values } = parseArgs({ options: { case: { type: 'string' }, mode: { type: 'string', default: 'single' } } });
const doc = JSON.parse(await readFile(new URL('cases.json', import.meta.url), 'utf8'));
validateCatalog(doc, await readFile(new URL('catalog.md', import.meta.url), 'utf8'));
const cases = doc.cases.filter(item => !values.case || item.id === values.case);
if (!cases.length) throw new Error(`Unknown case: ${values.case}`);
const model = modelFromEnv();

for (const item of cases) {
  const fixture = fixtureBackend(item.backend);
  const tools = businessTools(fixture);
  const calls = [];
  const result = await runAgent({
    mode: values.mode, config: configFor(values.mode, tools), model, input: item.user_input, history: item.history,
    hooks: { auditTool: ({ tool, effect, status }) => { if (effect !== 'control') calls.push({ name: tool, effect, status }); } },
  });
  const failures = checkCase(item, { result, calls, backendCalls: fixture.backendCalls, unexpected: fixture.unexpected });
  console.log(JSON.stringify({ id: item.id, status: failures.length ? 'FAIL' : 'PASS',
    calls, reply: result.text, failures, review_focus: item.review_focus }, null, 2));
  if (failures.length) process.exitCode = 1;
}
