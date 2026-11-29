import { appendFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { configFor } from './business/context.mjs';
import { businessBackend, businessTools } from './business/tools.mjs';
import { demoModel } from './eval/demo-model.mjs';
import { modelFromEnv } from './runtime/model.mjs';
import { modeNames, runAgent } from './runtime/run.mjs';

const port = Number(process.env.PORT ?? 8787);
const host = '127.0.0.1';
const origin = `http://${host}:${port}`;
const mode = process.env.AGENT_MODE ?? 'single';
if (!modeNames.includes(mode)) throw new Error('Unknown AGENT_MODE');
const fixtureDemo = process.env.AGENT_MODEL == null;
const model = fixtureDemo ? demoModel() : modelFromEnv();
const tools = businessTools(businessBackend());
const toolLabels = new Map(tools.map(({ name, displayLabel }) => [name, displayLabel]));
const themeValue = process.env.AGENT_THEME;
const theme = themeValue ? JSON.parse(themeValue) : {};
const accountConfig = JSON.parse(process.env.AGENT_PROFILE ?? '{}');
const profile = Object.fromEntries(['name', 'email', 'avatar'].flatMap(key => {
  const value = accountConfig?.[key];
  return typeof value === 'string' && value.trim() ? [[key, value.trim()]] : [];
}));
const paths = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/conversation.js': ['conversation.js', 'text/javascript'],
  '/execution.js': ['execution.js', 'text/javascript'],
  '/markdown.js': ['markdown.js', 'text/javascript'],
  '/vendor/markdown-it.min.js': ['vendor/markdown-it.min.js', 'text/javascript'],
  '/mascot.css': ['mascot.css', 'text/css'],
  '/insight-smile-mascot.png': ['insight-smile-mascot.png', 'image/png'],
  '/style.css': ['style.css', 'text/css'],
  '/tokens.css': ['tokens.css', 'text/css'],
  '/template.css': ['template.css', 'text/css'],
};
const statusNotices = {
  cancelled: '这次处理已停止。', timed_out: '处理超时，请重试。', limit: '这次处理达到了执行上限。',
  failed: '这次处理失败，请稍后重试。',
};

async function readInput(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100_000) throw new Error('Request too large');
    chunks.push(chunk);
  }
  const { input, history = [] } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (typeof input !== 'string' || !input.trim() || input.length > 4000 || !Array.isArray(history) ||
      history.length > 16 || history.some(item => !['user', 'assistant'].includes(item?.role) ||
        typeof item.content !== 'string' || item.content.length > 6000)) throw new Error('Invalid chat input');
  return { input, history: history.map(({ role, content }) => ({ role, content })) };
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'");
  if (req.headers.host !== `${host}:${port}`) { res.writeHead(403).end(); return; }
  const path = req.url;
  if (req.method === 'GET' && Object.hasOwn(paths, path)) {
    const [filename, type] = paths[path];
    try {
      const content = await readFile(new URL('web/' + filename, import.meta.url));
      res.writeHead(200, { 'content-type': type.startsWith('image/') ? type : type + '; charset=utf-8' }).end(content);
    } catch {
      res.writeHead(500).end();
    }
    return;
  }
  if (req.method === 'GET' && path === '/api/settings') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      .end(JSON.stringify({ theme, profile }));
    return;
  }
  if (req.method !== 'POST' || path !== '/api/chat') { res.writeHead(404).end(); return; }
  if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json')) {
    res.writeHead(403).end();
    return;
  }
  let chat;
  try { chat = await readInput(req); } catch { res.writeHead(400).end(); return; }
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' });
  res.flushHeaders();

  function send(type, data) {
    if (!res.destroyed) res.write('event: ' + type + '\ndata: ' + JSON.stringify(data) + '\n\n');
  }
  const result = await runAgent({
    ...chat, mode, config: configFor(mode, tools), model, signal: controller.signal,
    onEvent(event) {
      if (process.env.AGENT_TRACE_FILE) {
        try { appendFileSync(process.env.AGENT_TRACE_FILE, JSON.stringify(event) + '\n', { mode: 0o600 }); }
        catch { console.error('Could not append to AGENT_TRACE_FILE'); }
      }
      if ((event.type === 'tool.start' || event.type === 'tool.end') && event.effect !== 'control') {
        const { type, executionId, tool, elapsedMs, status, sequence } = event;
        send('trace', { type, executionId, label: toolLabels.get(tool) || '调用工具', elapsedMs, status, sequence });
      }
      const stages = {
        'orchestration.handoff': '已交给专门的助手继续处理',
        'orchestration.speaker': '已安排下一位助手参与',
        'orchestration.node': '开始执行下一步流程',
      };
      if (Object.hasOwn(stages, event.type)) {
        send('execution', { text: stages[event.type], elapsedMs: event.elapsedMs, sequence: event.sequence });
      }
    },
  });
  send('result', { status: result.status, text: result.text || statusNotices[result.status] });
  res.end();
});

server.listen(port, host, () => console.log(`本地对话页面 ${origin} | ${mode} | ${fixtureDemo ? '离线演示' : '模型 + 示例订单数据'}`));
