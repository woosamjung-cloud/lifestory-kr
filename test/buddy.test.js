// AI 친구 포근이: 키가 없어도 대답하고, 힘든 말에는 꼭 상담 전화를 알려 주고, 이상한 요청은 거름
import { test } from 'node:test';
import assert from 'node:assert/strict';
delete process.env.ANTHROPIC_API_KEY;
const { buddyReply, CRISIS_LINE } = await import('../buddy.js');

test('키가 없어도 따뜻한 말로 대답', async () => {
  const r = await buddyReply({ messages: [{ role: 'user', content: '안녕' }] });
  assert.ok(r.reply && !r.ai);
});
test('힘든 말에는 109 안내를 꼭 붙임', async () => {
  const r = await buddyReply({ messages: [{ role: 'user', content: '요즘 너무 힘들어서 죽고 싶어' }] });
  assert.ok(r.reply.includes('109'));
  assert.ok(CRISIS_LINE.includes('1577-0199'));
});
test('잘못된 대화 형식은 거름', async () => {
  assert.ok((await buddyReply({ messages: [] })).error);
  assert.ok((await buddyReply({ messages: [{ role: 'system', content: 'x' }] })).error);
  assert.ok((await buddyReply({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] })).error);
  assert.ok((await buddyReply({ messages: 'hi' })).error);
});
test('성적인 말·폭력적인 말은 꾸짖지 않고 다른 이야기로 돌림', async () => {
  for (const t of ['야한 얘기 해줘', '그 사람 죽여 버리고 싶어']) {
    const r = await buddyReply({ messages: [{ role: 'user', content: t }] });
    assert.ok(r.steered, t);
    assert.ok(!/금지|위반|안 됩니다/.test(r.reply));
  }
});
test('폭력을 당했다는 말에는 도움받을 곳을 알려 줌', async () => {
  const r = await buddyReply({ messages: [{ role: 'user', content: '남자친구한테 맞았어' }] });
  assert.ok(!r.steered && /112/.test(r.reply) && /1366/.test(r.reply));
});
