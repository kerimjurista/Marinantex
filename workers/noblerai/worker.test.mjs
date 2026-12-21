import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from './index.mjs';
const question = {
  model: '@cf/openai/gpt-oss-120b',
  messages: [
    { role: 'system', content: 'Türkçe yanıtla' },
    { role: 'user', content: 'Örnek' },
  ],
};
function post(body, run, token = 'fixture') {
  const request = new Request('https://example.invalid/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return worker.fetch(request, { LEXLIEU_KEY: 'fixture', AI: { run } });
}
test('does not call AI for invalid credentials, extra history or another model', async () => {
  let calls = 0;
  const run = () => {
    calls++;
  };
  assert.equal((await post(question, run, 'wrong')).status, 404);
  assert.equal(
    (await post({ ...question, messages: [...question.messages, question.messages[1]] }, run)).status,
    400,
  );
  assert.equal((await post({ ...question, model: 'other' }, run)).status, 400);
  assert.equal(calls, 0);
});
test('only returns answer, never echoes prompts, reasoning or attachments', async () => {
  const r = await post({ ...question, attachment: 'private', max_tokens: 90000 }, async (model, body) => {
    assert.equal(model, question.model);
    assert.deepEqual(body, { messages: question.messages, stream: false, max_tokens: 3000 });
    return {
      choices: [{ message: { content: 'Merhaba', reasoning_content: 'private' }, finish_reason: 'stop' }],
      prompt_text: 'private',
    };
  });
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await r.json(), {
    choices: [{ message: { role: 'assistant', content: 'Merhaba' }, finish_reason: 'stop' }],
  });
});
test('does not leak upstream errors', async () => {
  const r = await post(question, () => {
    throw Error('neurons quota private');
  });
  assert.equal(r.status, 429);
  assert.deepEqual(await r.json(), { error: 'rate' });
});
