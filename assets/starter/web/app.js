const get = id => document.getElementById(id);
const element = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
const input = get('input');
const search = get('task-search');
const messages = get('messages');
const mobile = matchMedia('(max-width:700px)');
const restore = restoreConversations();
const chats = restore.chats;
let current = chats.find(chat => chat.id === restore.activeId) ?? makeChat();
let collapse = false;
let controller;
let busy = false;

function makeChat() {
  return { id: crypto.randomUUID(), title: '业务助手', turns: [] };
}

function persist() {
  saveConversations(chats, current);
}
function resize() {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 168) + 'px';
}
function renderHistory() {
  const filter = search.value.trim().toLocaleLowerCase();
  const items = chats.filter(chat => !filter || chat.title.toLocaleLowerCase().includes(filter));
  get('task-count').textContent = String(chats.length);
  get('tasks').replaceChildren(...items.map(chat => {
    const item = element('button', 'task' + (chat === current ? ' active' : ''));
    item.id = 'history-' + chat.id;
    item.type = 'button';
    item.disabled = busy;
    if (chat === current) item.setAttribute('aria-current', 'true');
    item.append(element('strong', '', chat.title));
    item.onclick = () => {
      current = chat;
      input.value = '';
      document.body.classList.remove('sidebar-mobile-open');
      persist(); render(true); resize(); input.focus();
    };
    return item;
  }));
  if (!items.length) get('tasks').append(element('p', 'small muted', filter ? '没有找到相关记录' : '还没有对话'));
}
function render(forceScroll = false) {
  const stick = forceScroll || messages.scrollHeight - messages.scrollTop - messages.clientHeight < 100;
  const home = !current.turns.length;
  document.body.classList.toggle('empty-conversation', home);
  document.body.classList.toggle('is-busy', busy);
  get('chat-title').textContent = current.title;
  get('send').disabled = get('new-task').disabled = busy;
  get('stop').classList.toggle('hidden', !busy);
  get('activity').textContent = busy ? '正在处理…' : '';
  renderHistory();
  messages.replaceChildren();
  if (home) {
    const welcome = element('div', 'welcome welcome--assistant');
    welcome.id = 'welcome';
    const title = element('h2', 'welcome-title', '有什么可以帮你？');
    title.id = 'welcome-title';
    welcome.append(title);
    messages.append(welcome);
  }
  for (const [index, turn] of current.turns.entries()) {
    const id = turn.id ?? ('restored-turn-' + index);
    turn.id = id;
    const user = element('article', 'msg user');
    user.id = id + '-user';
    user.append(element('div', 'bubble', turn.input));
    const assistant = element('article', 'msg assistant agent-turn');
    assistant.id = id + '-assistant';
    const label = assistantLabel(turn);
    const badge = { completed: ['已完成','completed'], failed: ['执行失败','failed'],
      cancelled: ['已取消','cancelled'], timed_out: ['处理超时','failed'],
      limit: ['已达执行上限','failed'], interrupted: ['连接中断','failed'] }[turn.status];
    if (badge) label.insertBefore(element('span', 'agent-turn-state agent-turn-state--' + badge[1], badge[0]), label.lastElementChild);
    assistant.append(label);
    const body = element('div', 'agent-turn-body');
    const process = executionProcess(turn);
    if (process) body.append(process);
    if (turn.reply) {
      const bubble = element('div', 'bubble markdown-body');
      bubble.id = id + '-reply';
      bubble.innerHTML = renderMarkdown(turn.reply);
      body.append(bubble);
      if (turn.status === 'completed') body.append(feedback(turn));
      if (['failed', 'timed_out', 'interrupted'].includes(turn.status)) {
        const retry = element('button', 'secondary prototype-retry', '重试');
        retry.type = 'button';
        retry.onclick = () => submit(turn.input);
        body.append(retry);
      }
    }
    assistant.append(body);
    messages.append(user, assistant);
  }
  if (!home && stick) messages.scrollTop = messages.scrollHeight;
}
function feedback(turn) {
  const actions = element('div', 'message-feedback-actions');
  for (const [id, text, icon] of [['up','有帮助','thumb-up'],['down','没帮助','thumb-down']]) {
    const button = element('button', 'message-feedback' + (turn.vote === id ? ' is-selected' : ''));
    button.type = 'button';
    button.id = turn.id + '-vote-' + id;
    button.innerHTML = '<svg aria-hidden="true"><use href="#i-' + icon + '"></use></svg>';
    button.append(element('span', '', text));
    button.setAttribute('aria-pressed', String(turn.vote === id));
    button.onclick = () => { turn.vote = turn.vote === id ? null : id; persist(); render(); };
    actions.append(button);
  }
  const copy = element('button', 'message-feedback', '复制');
  copy.type = 'button';
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(turn.reply); copy.textContent = '已复制'; }
    catch { copy.textContent = '请选中文本复制'; }
  };
  actions.append(copy);
  return actions;
}
async function consume(response, onFrame) {
  if (!response.ok || !response.body) throw new Error('请求失败');
  let pending = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    for (let end; (end = pending.indexOf('\n\n')) >= 0;) {
      const frame = pending.slice(0, end);
      pending = pending.slice(end + 2);
      const [kind, data] = frame.split('\n');
      if (kind.startsWith('event: ') && data?.startsWith('data: ')) onFrame(kind.slice(7), JSON.parse(data.slice(6)));
    }
  }
}

async function submit(text) {
  if (!text || busy) return;
  const prior = current.turns.filter(turn => turn.status === 'completed').slice(-8)
    .flatMap(turn => [{ role: 'user', content: turn.input }, { role: 'assistant', content: turn.reply.slice(0, 6000) }]);
  const turn = {
    id: 'turn-' + crypto.randomUUID(), input: text, traces: new Map(), pending: new Map(),
    steps: [], startedAt: Date.now(),
  };
  if (!current.turns.length) {
    current.title = text.slice(0, 36);
    chats.unshift(current);
    if (chats.length > 40) chats.pop();
  }
  current.turns.push(turn);
  input.value = '';
  resize();
  controller = new AbortController();
  busy = true;
  render(true);
  try {
    const response = await fetch('/api/chat', {
      method: 'POST', signal: controller.signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: text, history: prior }),
    });
    await consume(response, (kind, data) => {
      if (kind === 'trace') acceptTrace(turn, data, render);
      if (kind === 'execution') turn.steps.push(data);
      if (kind === 'result') {
        turn.finishedAt = Date.now();
        turn.reply = data.text;
        turn.status = data.status;
      }
      render();
    });
    if (!turn.status) throw new Error('连接中断');
  } catch {
    turn.status = controller.signal.aborted ? 'cancelled' : 'interrupted';
    turn.reply = controller.signal.aborted ? '这次处理已停止。' : '连接中断，请重试。';
  } finally {
    turn.finishedAt ??= Date.now();
    closeTraces(turn, turn.status === 'cancelled' ? 'cancelled' : 'interrupted');
    controller = null;
    busy = false;
    persist();
    render();
    input.focus();
  }
}
function toggleSidebar(force) {
  const name = mobile.matches ? 'sidebar-mobile-open' : 'sidebar-collapsed';
  const open = force ?? (mobile.matches ? !document.body.classList.contains(name) : document.body.classList.contains(name));
  document.body.classList.toggle(name, mobile.matches ? open : !open);
  ['toggle-sidebar', 'close-sidebar'].forEach(id => get(id).setAttribute('aria-expanded', String(open)));
}
function toggleHistory(value) {
  collapse = value ?? !collapse;
  get('assistant-conversations').classList.toggle('hidden', collapse);
  get('toggle-conversations').setAttribute('aria-expanded', String(!collapse));
}
get('new-task').onclick = () => {
  if (busy) return;
  current = makeChat(); input.value = ''; toggleSidebar(!mobile.matches);
  persist(); render(); resize(); input.focus();
};
get('close-sidebar').onclick = () => toggleSidebar(false);
get('toggle-sidebar').onclick = () => toggleSidebar(true);
get('toggle-conversations').onclick = get('assistant-item').onclick = () => toggleHistory();
get('chat-form').onsubmit = event => { event.preventDefault(); submit(input.value.trim()); };
get('stop').onclick = () => controller?.abort();
search.oninput = () => { if (search.value.trim()) toggleHistory(false); renderHistory(); };
input.oninput = resize;
input.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault();
    get('chat-form').requestSubmit();
  }
};
document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault(); toggleSidebar(true); search.focus();
  }
  if (event.key === 'Escape' && mobile.matches) toggleSidebar(false);
});
setInterval(() => document.querySelectorAll('.assistant-duration:not([data-finished-at])').forEach(refreshDuration), 250);

// Keep IDs stable across state switches. Session and turn containers have their own IDs.
function assignIds(root) {
  for (const [i, child] of [...root.children].entries()) {
    if (!child.id) child.id = root.id + '-' + child.tagName.toLowerCase() + '-' + (i + 1);
    assignIds(child);
  }
}
new MutationObserver(() => assignIds(document.documentElement)).observe(document.documentElement, { childList: true, subtree: true });
toggleSidebar(!mobile.matches);
render();
resize();
assignIds(document.documentElement);

function renderProfile(profile) {
  const name = profile?.name || '访客';
  const email = get('user-email');
  const initial = get('user-initial');
  const avatar = get('user-avatar');
  get('user-name').textContent = name;
  initial.textContent = Array.from(name)[0].toLocaleUpperCase();
  email.textContent = profile?.email || '';
  email.classList.toggle('hidden', !email.textContent);
  if (!profile?.avatar) return;
  const url = new URL(profile.avatar, location.href);
  if (url.origin !== location.origin) return;
  avatar.addEventListener('load', () => {
    initial.classList.add('hidden');
    avatar.classList.remove('hidden');
  }, { once: true });
  avatar.addEventListener('error', () => {
    avatar.classList.add('hidden');
    initial.classList.remove('hidden');
  }, { once: true });
  avatar.src = url.href;
}

fetch('/api/settings').then(response => response.json()).then(({ theme, profile }) => {
  for (const key of ['surface', 'brand', 'ink', 'muted', 'canvas', 'line', 'brand-soft', 'success']) {
    const value = theme?.[key];
    if (typeof value === 'string' && /^#[\da-f]{3,8}$/i.test(value) && CSS.supports('color', value)) {
      document.documentElement.style.setProperty('--theme-' + key, value);
    }
  }
  renderProfile(profile);
}).catch(() => {});
