// Local preview storage. Production clients can supply their own session store.
const conversationStorageKey = 'business-agent-builder.conversations.v1';
function restoreConversations() {
  try {
    const saved = JSON.parse(localStorage.getItem(conversationStorageKey) ?? '{}');
    const chats = Array.isArray(saved.chats) ? saved.chats : [];
    for (const chat of chats) {
      for (const turn of chat.turns) turn.traces = new Map(turn.traces);
    }
    return { chats, activeId: saved.activeId };
  } catch {
    return { chats: [], activeId: null };
  }
}

function saveConversations(chats, active) {
  try {
    const completed = chats.slice(0, 40).map(chat => ({
      id: chat.id, title: chat.title, turns: chat.turns.filter(turn => turn.status).slice(-40).map(turn => ({
        id: turn.id, input: turn.input, reply: turn.reply, status: turn.status, startedAt: turn.startedAt,
        finishedAt: turn.finishedAt, vote: turn.vote, steps: turn.steps, traceOpen: turn.traceOpen, openSections: turn.openSections, traces: Array.from(turn.traces),
      })),
    })).filter(chat => chat.turns.length);
    localStorage.setItem(conversationStorageKey, JSON.stringify({ chats: completed, activeId: active?.id }));
  } catch { /* The current conversation remains available in memory. */ }
}

function createMascot(className) {
  const mascot = element('span', 'insight-smile-mascot ' + className);
  mascot.setAttribute('aria-hidden', 'true');
  const stage = element('span', 'insight-smile-mascot__stage');
  const image = element('img', 'insight-smile-mascot__image');
  image.src = '/insight-smile-mascot.png';
  image.alt = '';
  image.draggable = false;
  stage.append(image, element('span', 'insight-smile-mascot__eye insight-smile-mascot__eye--left'),
    element('span', 'insight-smile-mascot__eye insight-smile-mascot__eye--right'));
  mascot.append(element('span', 'insight-smile-mascot__halo'), stage);
  return mascot;
}

function assistantLabel(turn) {
  const label = element('div', 'msg-label');
  label.append(createMascot('message-mascot' + (turn.status ? ' mascot-idle' : '')), element('span', '', '助手'));
  const timer = element('span', 'assistant-duration');
  timer.dataset.startedAt = String(turn.startedAt);
  if (turn.finishedAt) timer.dataset.finishedAt = String(turn.finishedAt);
  refreshDuration(timer);
  label.append(timer);
  return label;
}

function refreshDuration(node) {
  const start = Number(node.dataset.startedAt);
  if (!Number.isFinite(start)) return;
  const end = Number(node.dataset.finishedAt) || Date.now();
  const seconds = Math.max(0, Math.floor((end - start) / 1000));
  node.textContent = (node.dataset.finishedAt ? '用时 ' : '已处理 ') +
    (seconds >= 60 ? Math.floor(seconds / 60) + ' 分 ' : '') + seconds % 60 + ' 秒';
}
