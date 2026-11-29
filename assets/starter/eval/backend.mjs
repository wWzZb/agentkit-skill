// Fixture backend matches requests by exact args, independent of input key order.
export function sameValue(left, right) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' ||
      Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every(key => Object.hasOwn(right, key) && sameValue(left[key], right[key]));
}

export function fixtureBackend(backend) {
  const unexpected = [];
  const backendCalls = [];
  return {
    unexpected, backendCalls,
    async call(name, args) {
      backendCalls.push({ name, arguments: args });
      const match = (Object.hasOwn(backend.tool_results, name) ? backend.tool_results[name] : [])
        .find(item => sameValue(item.arguments, args));
      if (!match) {
        unexpected.push({ name, arguments: args });
        return { ok: false, code: 'FIXTURE_MISS' };
      }
      return structuredClone(match.result);
    },
  };
}
