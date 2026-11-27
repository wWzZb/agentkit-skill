import { sameValue } from './backend.mjs';

const arrays = ['tool_sequence', 'required_backend_calls', 'forbidden_backend_calls',
  'required_backend_arguments', 'public_contains', 'public_excludes', 'public_forbidden_phrases'];
const isRecord = data => data && typeof data === 'object' && !Array.isArray(data);
const objectArguments = entry => isRecord(entry) && isRecord(entry.arguments);

export function validateCatalog(doc, markdown) {
  if (doc.schema_version !== 1 || !Array.isArray(doc.cases) || !doc.cases.length) throw new Error('Invalid catalog shape');
  const ids = new Set();
  for (const item of doc.cases) {
    for (const key of ['id', 'title', 'purpose', 'user_input', 'review_focus']) {
      if (typeof item[key] !== 'string' || !item[key].trim()) throw new Error(`Missing ${key}`);
    }
    if (!/^[A-Z][A-Z0-9_-]*$/.test(item.id) || ids.has(item.id)) throw new Error(`Invalid or duplicate ID: ${item.id}`);
    ids.add(item.id);
    if (Object.hasOwn(item, 'history') && (!Array.isArray(item.history) || item.history.some(message =>
      !['user', 'assistant'].includes(message?.role) || typeof message.content !== 'string' || !message.content.trim()))) {
      throw new Error(`Invalid prior conversation: ${item.id}`);
    }
    if (!isRecord(item.backend?.tool_results) || !isRecord(item.expected)) throw new Error(`Invalid fixture: ${item.id}`);
    for (const rows of Object.values(item.backend.tool_results)) {
      if (!Array.isArray(rows) || rows.some(row => !objectArguments(row) || !Object.hasOwn(row, 'result'))) {
        throw new Error(`Invalid fixture rows: ${item.id}`);
      }
    }
    const { expected } = item;
    if (!Array.isArray(expected.tool_sequence) || !['public_contains', 'public_excludes', 'public_forbidden_phrases']
      .some(key => Array.isArray(expected[key]) && expected[key].length)) throw new Error(`Missing flow or response checks: ${item.id}`);
    for (const [key, value] of Object.entries(expected)) {
      if (key === 'forbid_write' && typeof value === 'boolean') continue;
      if (!arrays.includes(key) || !Array.isArray(value) || value.some(entry => key === 'required_backend_arguments'
        ? !objectArguments(entry) || typeof entry.name !== 'string'
        : typeof entry !== 'string' || !entry.trim())) throw new Error(`Invalid rule: ${item.id} ${key}`);
    }
  }
  const expectedEntries = doc.cases.map(item => [item.id, item.title]);
  const actualEntries = [...markdown.matchAll(/^- `([A-Z][A-Z0-9_-]*)` (.+)$/gm)].map(match => match.slice(1));
  if (!sameValue(expectedEntries, actualEntries)) throw new Error('JSON and Markdown catalogs disagree');
}

export function checkCase({ expected }, { result, calls, backendCalls, unexpected = [] }) {
  const failures = [];
  const attempted = calls.map(call => call.name);
  const reachedBackend = backendCalls.map(call => call.name);
  if (result.status !== 'completed') failures.push(`Run ended: ${result.status}`);
  if (unexpected.length) failures.push('Unexpected fixture request');
  if (expected.tool_sequence && !sameValue(attempted, expected.tool_sequence)) {
    failures.push(`Wrong tool order: ${JSON.stringify(attempted)}`);
  }
  for (const name of expected.required_backend_calls ?? []) {
    if (!reachedBackend.includes(name)) failures.push(`Missing backend call: ${name}`);
  }
  for (const name of expected.forbidden_backend_calls ?? []) {
    if (reachedBackend.includes(name)) failures.push(`Forbidden backend call: ${name}`);
  }
  for (const expectedCall of expected.required_backend_arguments ?? []) {
    if (!backendCalls.some(call => sameValue(call, expectedCall))) failures.push(`Wrong arguments: ${expectedCall.name}`);
  }
  if (expected.forbid_write && calls.some(call => call.effect === 'write' && call.status === 'ok')) {
    failures.push('A write ran when no write was allowed');
  }
  for (const value of expected.public_contains ?? []) {
    if (!result.text.includes(value)) failures.push(`Missing reply text: ${value}`);
  }
  for (const value of [...expected.public_excludes ?? [], ...expected.public_forbidden_phrases ?? []]) {
    if (result.text.includes(value)) failures.push(`Forbidden reply text: ${value}`);
  }
  return failures;
}
