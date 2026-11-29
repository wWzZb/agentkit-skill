// Replace with the approved business flow and role descriptions.
export function businessConfig(tools) {
  const reader = '你是订单查询助手。先拿到订单号，再调用 lookup_order 按订单号查询。' +
    '直接说明查到的状态。订单号缺失时先追问。资料里没有的内容不要猜。只回答订单查询相关问题。';
  const agents = {
    orders: { id: 'orders', system: reader, tools },
    manager: { id: 'manager', system: '你负责回复用户。订单号齐全时把查询交给 orders。收到结果后向用户说明订单状态。订单号不全先追问。' },
    intake: { id: 'intake', system: '有订单号就调用 orchestrator_handoff，把问题交给 orders。订单号不全先问用户。' },
    selector: { id: 'selector', system: '先选 orders 查询，再选 reviewer 审核，有充分结果时用 orchestrator_finish_group 提交答案。订单号不全时直接用该工具追问。' },
    reviewer: { id: 'reviewer', system: '根据讨论记录核对订单号和状态。只审核讨论里已有信息。' },
    graph_entry: { id: 'graph_entry', system: '调用 orchestrator_route。输入有订单号就进入 lookup，否则进入 clarify。保留原始订单号。' },
    clarify: { id: 'clarify', system: '简短向用户询问订单号。' },
  };
  return {
    agents, entry: 'orders', workers: ['orders'], routes: { intake: ['orders'] },
    selector: 'selector', speakers: ['orders', 'reviewer'],
    start: 'entry', nodes: {
      entry: { agent: 'graph_entry', next: ['lookup', 'clarify'] },
      lookup: { agent: 'orders', next: [] }, clarify: { agent: 'clarify', next: [] },
    },
  };
}

export function configFor(mode, tools) {
  const config = businessConfig(tools);
  if (mode === 'manager') return { ...config, entry: 'manager' };
  if (mode === 'handoff') return { ...config, entry: 'intake' };
  return config;
}
