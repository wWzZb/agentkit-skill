// Animate expandable execution details using only public trace data.
const DISCLOSURE_MOTION_MS = 220;
function animateDisclosure(details,summary,content,onChange){
 let targetOpen=details.open,heightAnimation=null,contentAnimation=null;
 details.setAttribute('data-expanded',String(targetOpen));
 summary.onclick=event=>{
  event.preventDefault();targetOpen=!targetOpen;
  details.setAttribute('data-expanded',String(targetOpen));
  onChange(targetOpen);
  const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduced||typeof details.animate!=='function'){
   details.open=targetOpen;return;
  }
  const currentHeight=details.getBoundingClientRect().height;
  heightAnimation?.cancel();contentAnimation?.cancel();
  if(targetOpen&&!details.open)details.open=true;
  const endHeight=targetOpen?details.scrollHeight:summary.getBoundingClientRect().height;
  details.style.height=`${currentHeight}px`;details.style.overflow='hidden';
  const active=details.animate({height:[`${currentHeight}px`,`${endHeight}px`]},
   {duration:DISCLOSURE_MOTION_MS,easing:'cubic-bezier(.2,.8,.2,1)',fill:'forwards'});
  heightAnimation=active;
  if(typeof content.animate==='function')contentAnimation=content.animate(
   targetOpen?[{opacity:.2,transform:'translateY(-4px)'},{opacity:1,transform:'none'}]:
              [{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-4px)'}],
   {duration:DISCLOSURE_MOTION_MS*.82,easing:'ease-out',fill:'forwards'});
  const finishOpen=targetOpen;
  active.onfinish=()=>{
   if(heightAnimation!==active)return;
   details.open=finishOpen;active.cancel();contentAnimation?.cancel();
   details.style.removeProperty('height');details.style.removeProperty('overflow');
   heightAnimation=null;contentAnimation=null;
  };
 };
}

function acceptTrace(turn, trace, refresh) {
  const key = trace.executionId;
  if (trace.type === 'tool.start') {
    const timer = setTimeout(() => {
      turn.pending.delete(key);
      turn.traces.set(key, { ...trace, startMs: trace.elapsedMs, status: 'running' });
      refresh();
    }, 160);
    turn.pending.set(key, { trace, timer });
    return;
  }
  const pending = turn.pending.get(key);
  clearTimeout(pending?.timer);
  turn.pending.delete(key);
  const startMs = pending?.trace.elapsedMs ?? turn.traces.get(key)?.startMs;
  turn.traces.set(key, { ...trace, startMs, sequence: pending?.trace.sequence ?? turn.traces.get(key)?.sequence ?? trace.sequence });
}

function closeTraces(turn, status) {
  for (const [key, pending] of turn.pending) {
    clearTimeout(pending.timer);
    turn.traces.set(key, { ...pending.trace, status });
  }
  turn.pending.clear();
  for (const trace of turn.traces.values()) if (trace.status === 'running') trace.status = status;
}

const statuses = {
  running: ['进行中', '', 'running'], ok: ['已完成', '✓', 'done'],
  denied: ['未获授权', '−', 'cancelled'], invalid: ['参数有误', '×', 'failed'],
  error: ['调用异常', '×', 'failed'], cancelled: ['已取消', '−', 'cancelled'],
  limit: ['已达上限', '−', 'cancelled'], interrupted: ['已中断', '−', 'cancelled'],
};

function disclosure(id, className, summary, body, open, remember) {
  const details = element('details', className);
  details.id = id;
  details.open = Boolean(open);
  details.append(summary, body);
  animateDisclosure(details, summary, body, remember);
  return details;
}

function toolRow(turn, key, trace) {
  const [status, icon, kind] = statuses[trace.status] ?? statuses.interrupted;
  const title = element('summary', 'trace-summary');
  const copy = element('span', 'trace-copy');
  copy.append(element('span', 'trace-name', trace.label || '调用工具'));
  title.append(element('span', 'trace-symbol' + (trace.status === 'running' ? ' tool-loading-ring' : ''), icon),
    element('span', 'trace-kind', '工具'), copy, element('span', 'trace-status', status),
    element('span', 'trace-chevron'));
  const detail = element('div', 'trace-detail');
  const duration = trace.elapsedMs - trace.startMs;
  detail.append(element('p', 'trace-meta', Number.isFinite(duration) && trace.status !== 'running'
    ? '用时 ' + Math.max(0, duration) + ' 毫秒' : '工具调用'));
  return disclosure(turn.id + '-tool-' + key, 'trace ' + kind, title, detail,
    turn.openSections?.[key], open => { (turn.openSections ??= {})[key] = open; });
}

function toolGroup(turn, traces) {
  const key = 'group-' + traces[0][0];
  const summary = element('summary', 'tools-summary');
  if (traces.some(([, trace]) => trace.status === 'running')) {
    summary.append(element('span', 'tools-symbol tool-loading-ring'));
  }
  summary.append(element('span', '', '工具调用'), element('span', 'tools-meta', traces.length + ' 次调用'),
    element('span', 'tools-chevron'));
  const body = element('div', 'traces');
  for (const [traceId, trace] of traces) body.append(toolRow(turn, traceId, trace));
  return disclosure(turn.id + '-' + key, 'conversation-tools', summary, body,
    turn.openSections?.[key] ?? true, open => { (turn.openSections ??= {})[key] = open; });
}

function executionProcess(turn) {
  if (!turn.traces.size && !turn.steps?.length) return null;
  const summary = element('summary', 'execution-process-summary');
  summary.append(element('span', 'execution-process-title', '执行过程'),
    element('span', 'tools-meta', turn.traces.size + ' 次调用'), element('span', 'tools-chevron'));
  const body = element('div', 'execution-process-body');
  const timeline = [...turn.traces].map(([key, trace]) => ({ key, trace, sequence: trace.sequence }))
    .concat(turn.steps ?? []).sort((a, b) => a.sequence - b.sequence);
  let group = [];
  for (const event of timeline) {
    if (event.trace) group.push([event.key, event.trace]);
    else {
      if (group.length) body.append(toolGroup(turn, group));
      group = [];
      body.append(element('div', 'bubble markdown-body', event.text));
    }
  }
  if (group.length) body.append(toolGroup(turn, group));
  return disclosure(turn.id + '-process', 'execution-process', summary, body,
    turn.traceOpen ?? !turn.status, open => { turn.traceOpen = open; });
}
