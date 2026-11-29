// Infrastructure adapter. Business prompts and tools are injected independently.
export function chatCompletionsModel({ baseURL, apiKey, model }) {
  const endpoint = new URL(baseURL.endsWith('/') ? baseURL : baseURL + '/');
  if (!['http:', 'https:'].includes(endpoint.protocol) || !model) throw new Error('Invalid model configuration');
  return {
    async complete({ system, messages, tools, signal }) {
      const body = {
        model,
        messages: [{ role: 'system', content: system }, ...messages.map(message => {
          if (message.role === 'tool') return { role: 'tool', tool_call_id: message.callId, content: message.content };
          if (message.calls) return { role: 'assistant', content: message.content || null,
            tool_calls: message.calls.map(call => ({ id: call.id, type: 'function', function: {
              name: call.name, arguments: typeof call.arguments === 'string' ? call.arguments : JSON.stringify(call.arguments),
            } })) };
          return { role: message.role, content: message.content };
        })],
      };
      if (tools.length) body.tools = tools.map(tool => ({ type: 'function', function: tool }));
      const response = await fetch(new URL('chat/completions', endpoint), {
        method: 'POST', signal, redirect: 'error',
        headers: { 'content-type': 'application/json', ...(apiKey && { authorization: `Bearer ${apiKey}` }) },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`Model request failed (HTTP ${response.status})`);
      const data = await response.json();
      const choice = data.choices?.[0];
      if (!choice?.message || !['stop', 'tool_calls'].includes(choice.finish_reason)) {
        throw new Error('Model response incomplete');
      }
      const { content = '', tool_calls: calls = [] } = choice.message;
      return {
        text: content ?? '',
        calls: calls.map(call => ({ id: call.id, name: call.function.name, arguments: call.function.arguments })),
        usage: data.usage && { inputTokens: data.usage.prompt_tokens, outputTokens: data.usage.completion_tokens },
      };
    },
  };
}

export function modelFromEnv(env = process.env) {
  if (!env.AGENT_MODEL || !env.AGENT_MODEL_BASE_URL) throw new Error('Set AGENT_MODEL and AGENT_MODEL_BASE_URL');
  return chatCompletionsModel({ baseURL: env.AGENT_MODEL_BASE_URL, apiKey: env.AGENT_MODEL_API_KEY, model: env.AGENT_MODEL });
}
