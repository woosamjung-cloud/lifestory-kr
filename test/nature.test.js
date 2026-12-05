// 자연 조건: 날씨·시각·계절에 따라 바다에 나오는 것들이 상식에 맞게 바뀌는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SeaLife, conditions } from '../public/js/sealife.js';

const at = (iso) => new Date(iso);
const kinds = (wx, iso, light = 1, place = 'east') => {
  const sea = new SeaLife();
  const env = { wx, time: at(iso), light, place, night: light < 0.3, windDir: -1 };
  env.cond = conditions(env);
  return sea.shipKinds(env).map((k) => k[0]);
};

test('폭풍이면 작은 배는 항구로, 큰 유람선만', () => {
  assert.deepEqual(kinds({ sky: 4, pty: 1, wind: 16 }, '2026-07-15T13:00:00+09:00'), ['cruise']);
});
test('수상스키는 따뜻한 계절 낮, 잔잔할 때만', () => {
  assert.ok(kinds({ sky: 1, pty: 0, wind: 2, temp: 28 }, '2026-07-15T13:00:00+09:00').includes('ski'));
  assert.ok(!kinds({ sky: 1, pty: 0, wind: 2, temp: -3 }, '2026-12-15T13:00:00+09:00').includes('ski'));
  assert.ok(!kinds({ sky: 1, pty: 0, wind: 9, temp: 28 }, '2026-07-15T13:00:00+09:00').includes('ski'));
  assert.ok(!kinds({ sky: 1, pty: 0, wind: 2, temp: 28 }, '2026-07-15T21:00:00+09:00', 0.1).includes('ski'));
});
test('요트는 비·거친 바다·밤엔 안 나옴', () => {
  assert.ok(kinds({ sky: 1, pty: 0, wind: 3 }, '2026-05-10T11:00:00+09:00').includes('yacht'));
  assert.ok(!kinds({ sky: 4, pty: 1, wind: 3 }, '2026-05-10T11:00:00+09:00').includes('yacht'));
  assert.ok(!kinds({ sky: 1, pty: 0, wind: 9 }, '2026-05-10T11:00:00+09:00').includes('yacht'));
});
test('바람·비가 세질수록 바다가 거칠어지고 뿌예짐', () => {
  const calm = conditions({ wx: { sky: 1, pty: 0, wind: 1 } });
  const rough = conditions({ wx: { sky: 4, pty: 1, wind: 12 } });
  assert.ok(calm.sea < 0.1 && rough.sea > 0.8);
  assert.ok(calm.haze === 0 && rough.haze > 0.5);
  assert.equal(conditions({ light: 0.5 }).feed, 1); // 해 질 녘은 물고기 먹이 시간
});

test('날씨를 아직 못 받아도(null) 오류 없이 보통 날씨로 계산', () => {
  const c = conditions({ wx: null, time: null, light: 0.8 });
  assert.equal(c.wind, 3);
  assert.equal(c.rain, false);
  assert.ok(Number.isFinite(c.hour));
});

test('배 속도는 원근법: 멀수록 화면에서 느림, 큰 유람선은 수평선에서 몇 분에 걸쳐 지나감', async () => {
  const { shipCrossMs } = await import('../public/js/sealife.js');
  assert.ok(shipCrossMs(0.1, 9) > shipCrossMs(0.5, 9));
  assert.ok(shipCrossMs(0.1, 9) >= 4 * 60000, '유람선은 4분 이상');
  assert.ok(shipCrossMs(0.62, 11) < 30000, '가까운 수상스키는 빨리');
});
