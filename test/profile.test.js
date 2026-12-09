// 프로필 카드: 구글·카카오 사진은 본인이 켰을 때만, 링크는 SNS 내 계정 주소 하나만
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('프로필 사진·링크: 허용된 주소만, 본인이 켠 것만 보임', async () => {
  const shop = await import('../shop.js');
  shop.initShop(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-')));
  // 사진 주소
  assert.ok(shop.cleanPhoto('https://lh3.googleusercontent.com/a/abc=s96-c'));
  assert.equal(shop.cleanPhoto('http://k.kakaocdn.net/dn/x/img_110x110.jpg'), 'https://k.kakaocdn.net/dn/x/img_110x110.jpg');
  assert.equal(shop.cleanPhoto('https://evil.example/x.jpg'), null);
  assert.equal(shop.cleanPhoto('https://googleusercontent.com.evil.example/x.jpg'), null);
  assert.equal(shop.cleanPhoto('javascript:alert(1)'), null);
  // 링크 주소
  assert.equal(shop.cleanLink('instagram.com/sea_blanket'), 'https://instagram.com/sea_blanket');
  assert.equal(shop.cleanLink('https://www.youtube.com/@blanket'), 'https://www.youtube.com/@blanket');
  assert.equal(shop.cleanLink(''), '');
  assert.equal(shop.cleanLink('https://open.kakao.com/o/abc'), null, '오픈채팅 막음');
  assert.equal(shop.cleanLink('https://bit.ly/abc'), null, '단축 주소 막음');
  assert.equal(shop.cleanLink('https://instagram.com/'), null, '첫 화면 말고 내 계정');
  assert.equal(shop.cleanLink('http://instagram.com/me'), null, 'https만');
  assert.equal(shop.cleanLink('https://instagram.com.evil.example/me'), null);
  assert.equal(shop.cleanLink('javascript:alert(1)'), null);

  // 로그인 안 한 사람은 못 씀
  assert.ok(shop.setProfile('profnologin01', { photoOn: true, link: 'instagram.com/a' }).error);
  // 로그인하면 사진을 받아 두지만, 켜기 전에는 남에게 안 보임
  const v = 'proftest12345';
  shop.loginVerify(shop.socialToken({ key: 'pf@test.kr', email: 'pf@test.kr', nick: '바다', photo: 'https://lh3.googleusercontent.com/a/p', visitor: v }), v);
  assert.equal(shop.wallet(v).photo, 'https://lh3.googleusercontent.com/a/p');
  assert.equal(shop.publicProfile(v).photo, null);
  const r = shop.setProfile(v, { photoOn: true, link: 'threads.net/@sea' });
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(shop.publicProfile(v), { photo: 'https://lh3.googleusercontent.com/a/p', link: 'https://threads.net/@sea' });
  assert.ok(shop.setProfile(v, { photoOn: true, link: 'https://example.com/me' }).error);
  assert.equal(shop.publicProfile(v).link, 'https://threads.net/@sea', '잘못된 링크는 저장 안 함');
  shop.setProfile(v, { photoOn: false, link: '' });
  assert.deepEqual(shop.publicProfile(v), { photo: null, link: '' });
});

test('평판: 좋아요·별로예요는 한 사람당 하나, 신고 3명이면 하루 제한, 차단은 서로', async () => {
  const shop = await import('../shop.js');
  const T = 'repttarget001';
  assert.deepEqual(shop.warmth(T), { score: 50, n: 0 });
  shop.vote('repvoter00001', T, 1);
  shop.vote('repvoter00001', T, 1); // 같은 표는 한 번만
  assert.equal(shop.socialStats(T).up, 1);
  shop.vote('repvoter00001', T, -1); // 바꾸기
  assert.equal(shop.socialStats(T).up, 0);
  assert.equal(shop.socialStats(T).down, 1);
  shop.vote('repvoter00001', T, 0); // 취소
  assert.equal(shop.socialStats(T).down, 0);
  assert.equal(shop.myVote('repvoter00001', T), 0);
  for (let i = 0; i < 5; i++) shop.vote(`repliker0000${i}`, T, 1);
  assert.ok(shop.warmth(T).score > 50, '좋아요가 모이면 온기가 오름');
  assert.ok(shop.warmth(T).score < 80, '몇 개로는 천천히 오름');
  // 신고
  assert.equal(shop.restricted(T), false);
  shop.report('reporter00001', T, '욕설·비하');
  shop.report('reporter00001', T, '욕설·비하'); // 같은 사람 중복은 하나
  shop.report('reporter00002', T, '기타');
  assert.equal(shop.restricted(T), false, '2명으로는 제한 안 함');
  assert.equal(shop.report('reporter00003', T, '광고·사기·돈 요구').restricted, true);
  assert.equal(shop.restricted(T), true);
  assert.ok(shop.warmth(T).score < 50, '신고가 모이면 온기가 내려감');
  // 차단
  shop.block('blocker000001', 'blocktarget01');
  assert.equal(shop.isBlocked('blocktarget01', 'blocker000001'), true);
  assert.equal(shop.didBlock('blocktarget01', 'blocker000001'), false);
  shop.block('blocker000001', 'blocktarget01', false);
  assert.equal(shop.isBlocked('blocker000001', 'blocktarget01'), false);
});

test('주문번호는 늘 hd로 시작하고 퍼스널멘토 형식과 겹치지 않음 (같은 쿠키페이 계정 통지 구분)', async () => {
  const shop = await import('../shop.js');
  const pm = /^(successaca_|PM\d+T|AIM-|AFF-|pb\d+_)/;
  for (const k of Object.keys(shop.PRODUCTS)) {
    const o = shop.createOrder('ordertest0001', k, 'KRW');
    if (o.error) continue;
    assert.match(o.orderId, /^hd[0-9a-z]+$/);
    assert.doesNotMatch(o.orderId, pm);
  }
});
