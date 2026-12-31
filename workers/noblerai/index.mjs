// This Worker accepts only server-authenticated requests with one user message: a chat question or a passage from the UDF editor.
const editModel = '@cf/openai/gpt-oss-120b';
const chatModel = '@cf/google/gemma-4-26b-a4b-it';
const models = [editModel, chatModel];
function reply(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}
export default {
  async fetch(request, env) {
    const denied = () => reply({ error: 'unavailable' }, 404);
    if (
      request.method !== 'POST' ||
      new URL(request.url).pathname !== '/v1/chat/completions' ||
      !env.LEXLIEU_KEY ||
      request.headers.get('authorization') !== 'Bearer ' + env.LEXLIEU_KEY
    )
      return denied();
    if (
      !request.headers.get('content-type')?.startsWith('application/json') ||
      Number(request.headers.get('content-length')) > 64000
    )
      return reply({ error: 'invalid' }, 400);
    const data = await request.json().catch(() => null);
    const messages = data?.messages;
    const model = models.find((id) => id === data?.model);
    if (
      !model ||
      !Array.isArray(messages) ||
      messages.length !== 2 ||
      messages[0]?.role !== 'system' ||
      messages[1]?.role !== 'user' ||
      !messages.every((m) => typeof m.content === 'string' && m.content.trim()) ||
      messages[0].content.length > 12000 ||
      messages[1].content.length > 24000
    )
      return reply({ error: 'invalid' }, 400);
    try {
      const result = await env.AI.run(model, {
        messages: messages.map(({ role, content }) => ({ role, content })),
        stream: false,
        max_tokens: Math.min(8000, Number.isInteger(data.max_tokens) ? data.max_tokens : 2000),
        // Düşünme metni yanıta karışmasın ve ücretsiz hakkı tüketmesin.
        ...(model === chatModel ? { chat_template_kwargs: { enable_thinking: false } } : {}),
        ...(data.temperature >= 0 && data.temperature <= 1 ? { temperature: data.temperature } : {}),
      });
      const choice = result?.choices?.[0];
      const content = choice?.message?.content ?? result?.response;
      if (choice?.message?.refusal || choice?.finish_reason === 'content_filter')
        return reply({ error: 'safety' }, 400);
      if (
        typeof content !== 'string' ||
        !content.trim() ||
        /<\/?(?:thought|think)\b|<\|(?:channel|start)\|>/i.test(content)
      )
        return reply({ error: 'empty' }, 502);
      return reply({
        choices: [
          { message: { role: 'assistant', content }, finish_reason: choice?.finish_reason ?? 'stop' },
        ],
      });
    } catch (e) {
      const reason = String(e?.message || '');
      if (/safety|moderation|policy|content.filter/i.test(reason)) return reply({ error: 'safety' }, 400);
      // Error 3036: the free daily neurons are used up until 00:00 UTC.
      if (/neurons|daily free|\b3036\b/i.test(reason)) return reply({ error: 'daily' }, 429);
      if (/quota|rate limit/i.test(reason)) return reply({ error: 'rate' }, 429);
      return reply({ error: 'unavailable' }, 503);
    }
  },
};
