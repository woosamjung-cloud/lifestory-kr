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

test('하루 무료 이야기 양을 넘기면 소원 동전 1개로 더 이야기', async () => {
  const { buddyLeft, buddyMore, buddyReply, FREE_TOKENS } = await import('../buddy.js');
  const old = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  try {
    const v = 'quotatest1234';
    assert.equal(buddyLeft(v).out, false);
    assert.equal(buddyLeft(v).left, 1);
    // 동전이 없으면 안 됨
    assert.ok(buddyMore(v, () => false).needCoins);
    // 동전을 쓰면 늘어남
    const r = buddyMore(v, () => true);
    assert.ok(r.ok);
    assert.ok(r.left > 1);
    assert.ok(FREE_TOKENS > 0);
    // 기기 번호 없이 AI에게 말 걸 수 없음 (위기 이야기는 예외로 언제나 대답)
    assert.ok((await buddyReply({ messages: [{ role: 'user', content: '안녕' }] })).error);
    const crisis = await buddyReply({ messages: [{ role: 'user', content: '죽고 싶어요' }] });
    assert.match(crisis.reply, /109/);
  } finally {
    if (old === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = old;
  }
});

test('포근이 대답 길이: 손님 말 길이만큼, 길면 문장 단위로 자름', async () => {
  const { replyLimit, trimToLimit } = await import('../buddy.js');
  assert.ok(replyLimit('안녕') <= 25); // 짧은 말엔 짧게 (비유 한 줄 정도)
  const long = '안녕하세요, 저는 포근이예요. 이불 밖은 추우니까, 여기 같이 앉아서 불멍 하면서 이야기 나눠요. 요즘 어떻게 지내고 계세요?';
  const out = trimToLimit(long, replyLimit('안녕'));
  assert.ok(out.length < long.length && /[.?!]$/.test(out), out); // 문장 단위로 잘림
  assert.equal(trimToLimit('안녕 :)', replyLimit('안녕')), '안녕 :)');
});
