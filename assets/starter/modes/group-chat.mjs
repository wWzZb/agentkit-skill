import { asData, choice, control, ensureAgent, objectSchema, stop, textSchema } from '../runtime/controls.mjs';
import { RunLimit } from '../runtime/agent-stats.mjs';

export async function groupChat({ loop, config, input, history }) {
  const { agents, selector, speakers, maxMessages = 6 } = config;
  if (!speakers?.length || speakers.includes(selector)) throw new Error('Group requires a separate selector');
  speakers.forEach(id => ensureAgent(agents, id));
  const discussion = [];
  const select = control('select_speaker', 'Choose the next speaker from the group.',
    objectSchema({ speaker: choice(speakers) }), args => stop('speaker', args));
  const finish = control('finish_group', 'End the discussion and send the answer to the user.',
    objectSchema({ answer: textSchema }), args => args.answer.trim() ?
      stop('finish', args) : { result: { ok: false, code: 'EMPTY_ANSWER' } });
  const chair = ensureAgent(agents, selector);
  if (chair.tools?.length) throw new Error('The selector only uses orchestration controls');
  while (true) {
    const shared = asData({ userInput: input, history, discussion });
    const controls = discussion.length < maxMessages ? [select, finish] : [finish];
    const next = await loop.run(chair, shared, { controls });
    if (next.kind !== 'control') throw new Error('Selector must choose a speaker or call finish_group');
    if (next.type === 'finish') return { kind: 'answer', text: next.answer };
    if (discussion.length >= maxMessages) throw new RunLimit('group messages');
    loop.stats.event('orchestration.speaker', { agent: next.speaker });
    const message = await loop.run(ensureAgent(agents, next.speaker), shared);
    discussion.push({ speaker: next.speaker, text: message.text });
  }
}
