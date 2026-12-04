// 빛나는 바다의 밤: 한 달에 딱 하루(그믐밤), 모두 같은 밤
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isGlowNight, nextGlowNight, moonAge } from '../public/js/whale.js';

test('빛나는 바다의 밤은 삭망월마다 딱 하루', () => {
  const start = Date.UTC(2026, 0, 1, 12);
  const nights = [];
  for (let i = 0; i < 365; i++) if (isGlowNight(start + i * 86400000)) nights.push(i);
  assert.ok(nights.length >= 12 && nights.length <= 13, `1년에 ${nights.length}번`);
  for (let i = 1; i < nights.length; i++) assert.ok(nights[i] - nights[i - 1] >= 28, '한 달에 한 번');
});

test('같은 밤이면 저녁·새벽 모두 같은 결과 (밤은 낮 12시 기준으로 나눔)', () => {
  const evening = Date.parse('2026-12-09T21:00:00+09:00');
  const dawn = Date.parse('2026-12-10T05:30:00+09:00');
  assert.equal(isGlowNight(evening), isGlowNight(dawn));
  assert.equal(nextGlowNight(Date.parse('2026-12-04T12:00:00+09:00')), '2026-12-09');
  assert.ok(moonAge(evening) < 1 || moonAge(evening) > 28.5);
});
