// Scripted responses only. Used by the local demo and offline regression tests.
export function demoModel() {
  return { async complete({ agent, messages, tools }) {
    const last = messages.at(-1);
    if (last.role === 'tool') {
      const result = JSON.parse(last.content);
      if (result.worker) return { text: result.answer };
      return { text: result.status ? `订单状态：${result.status}。` : '没有查到这笔订单。' };
    }
    const input = last.content;
    const order = input.match(/\b[Aa]\d{3}\b/)?.[0].toUpperCase();
    const asked = '请提供订单号，例如 A100。';
    const has = name => tools.some(tool => tool.name === name);
    const call = (name, args) => ({ calls: [{ id: 'demo-' + messages.length, name, arguments: args }] });
    if (has('orchestrator_delegate')) {
      return order ? call('orchestrator_delegate', { worker: 'orders', task: `查订单 ${order}` }) : { text: asked };
    }
    if (has('orchestrator_handoff')) {
      return order ? call('orchestrator_handoff', { target: 'orders', summary: `查订单 ${order}` }) : { text: asked };
    }
    if (has('orchestrator_route')) {
      return call('orchestrator_route', { next: order ? 'lookup' : 'clarify', output: order ?? asked });
    }
    if (has('orchestrator_finish_group')) {
      const { discussion } = JSON.parse(input);
      if (!order || discussion.length >= 2 || !has('orchestrator_select_speaker')) {
        return call('orchestrator_finish_group', { answer: discussion[0]?.text ?? asked });
      }
      return call('orchestrator_select_speaker', { speaker: discussion.length ? 'reviewer' : 'orders' });
    }
    if (agent === 'reviewer') return { text: '已根据查询结果核对。' };
    if (order && has('lookup_order')) return call('lookup_order', { order_id: order });
    return { text: asked };
  } };
}
