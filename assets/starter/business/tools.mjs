import { objectSchema, textSchema } from '../runtime/tool-executor.mjs';

// One tool calls one backend operation. The same tool runs against live and fixture adapters.
export const businessTools = backend => [{
  name: 'lookup_order',
  displayLabel: '查询订单状态',
  description: '按订单号查询一条订单的状态。',
  effect: 'read',
  parameters: objectSchema({ order_id: textSchema }),
  execute: (args, { signal }) => backend.call('lookup_order', args, { signal }),
}];

// Replace this example binding with the approved business API. Keep backend credentials server-side.
export function businessBackend() {
  return {
    async call(name, { order_id }, { signal }) {
      signal?.throwIfAborted();
      if (name !== 'lookup_order') throw new Error('Unknown business operation');
      return order_id === 'A100' ? { status: '已发货' } : { ok: false, code: 'ORDER_NOT_FOUND' };
    },
  };
}
