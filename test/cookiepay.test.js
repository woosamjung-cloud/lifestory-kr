// 쿠키페이 결제 확인: 쿠키페이 결제검증 결과와 주문 금액이 같을 때만, 한 번만 지급
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('쿠키페이: 결제검증 금액이 맞을 때만 한 번 지급, 다르면 지급 안 함', async () => {
  process.env.SHOP_MODE = 'live';
  process.env.FIREBASE_SERVICE_ACCOUNT = 'test-only'; // 영구 보관 안전장치 통과용 (연결은 안 함)
  process.env.COOKIEPAY_ENV = 'sandbox';
  process.env.COOKIEPAY_SANDBOX_API_ID = 'testid';
  process.env.COOKIEPAY_SANDBOX_SECRET = 'testkey';
  process.env.COOKIEPAY_NOTI_OK = 'yes';
  const realFetch = globalThis.fetch;
  let paidAmount = 0;
  const calls = [];
  globalThis.fetch = async (url, opt) => {
    calls.push({ url: String(url), headers: opt.headers });
    const body = String(url).endsWith('/payAuth/token') ? { RTN_CD: '0000', TOKEN: 'tok' } : { RESULTCODE: '0000', ORDERNO: JSON.parse(opt.body).tid.split(':')[0], AMOUNT: String(paidAmount) };
    return { status: 200, text: async () => JSON.stringify(body) };
  };
  try {
    const cp = await import('../cookiepay.js');
    delete process.env.COOKIEPAY_NOTI_OK;
    assert.equal(cp.cpReady(), false, '통지 문제 확인 전에는 쿠키페이 결제를 켜지 않음');
    process.env.COOKIEPAY_NOTI_OK = 'yes';
    const shop = await import('../shop.js');
    shop.initShop(fs.mkdtempSync(path.join(os.tmpdir(), 'cp-')));
    assert.equal(shop.shopMode(), 'live');
    assert.ok(shop.shopPublicInfo().cookiepay && shop.shopPublicInfo().cookiepay.apiId === 'testid');
    assert.ok(!JSON.stringify(shop.shopPublicInfo()).includes('testkey'), '연동키는 화면에 보내지 않음');
    const v = 'cookietest1234';
    shop.socialToken({ key: 'kakao:1', email: null, nick: '', visitor: v });
    const tk = shop.socialToken({ key: 'kakao:cp', email: null, nick: '테스트', visitor: v });
    shop.loginVerify(tk, v);
    const product = Object.keys(shop.PRODUCTS).find((k) => shop.PRODUCTS[k].group === 'coins');
    const o = shop.createOrder(v, product);
    assert.ok(o.orderId, JSON.stringify(o));
    const before = shop.wallet(v).coins;
    // 금액이 다르면 지급 안 함
    paidAmount = o.amount - 1;
    assert.ok((await shop.cookieConfirm(o.orderId, `${o.orderId}:T1`)).error);
    assert.equal(shop.wallet(v).coins, before);
    // 새 주문, 금액이 맞으면 지급 + 두 번 와도 한 번만
    const o2 = shop.createOrder(v, product);
    paidAmount = o2.amount;
    assert.ok((await shop.cookieConfirm(o2.orderId, `${o2.orderId}:T2`)).ok);
    const after = shop.wallet(v).coins;
    assert.ok(after > before);
    assert.ok((await shop.cookieConfirm(o2.orderId, `${o2.orderId}:T2`)).already);
    assert.equal(shop.wallet(v).coins, after);
    // 모든 호출에 User-Agent (없으면 406)
    assert.ok(calls.every((c) => c.headers['User-Agent']));
    assert.ok(calls.some((c) => c.url.startsWith('https://sandbox.cookiepayments.com/api/paycert') && c.headers.TOKEN === 'tok'));
    // 결제 허브: 주문 정보는 대기 중일 때만, 손님 정보 없이
    const o3 = shop.createOrder(v, product);
    const info = shop.cookieOrderInfo(o3.orderId);
    assert.equal(info.amount, o3.amount);
    assert.ok(!JSON.stringify(info).includes(v), '손님 기기 정보는 주지 않음');
    assert.equal(shop.cookieOrderInfo(o2.orderId), null, '끝난 주문은 안 알려 줌');
    process.env.COOKIEPAY_HUB_URL = 'https://type.pmentor.co.kr/pay/hub.php';
    assert.deepEqual(shop.shopPublicInfo().cookiepay, { hub: 'https://type.pmentor.co.kr/pay/hub.php' });
    process.env.COOKIEPAY_HUB_URL = 'javascript:alert(1)';
    assert.ok(shop.shopPublicInfo().cookiepay.apiId, '이상한 허브 주소는 무시');
    delete process.env.COOKIEPAY_HUB_URL;
    // 취소 통지: TID가 없거나 다르면 무시, 같으면 취소로 표시하고 동전 회수
    assert.equal(shop.cookieCancelled(o2.orderId).ok, false);
    assert.equal(shop.cookieCancelled(o2.orderId, 'other').ok, false);
    assert.ok(shop.cookieCancelled(o2.orderId, `${o2.orderId}:T2`).ok);
    assert.equal(shop.wallet(v).coins, before);
    // 구매 내역: 완료·취소만 (실패·대기 주문은 안 보임), 다른 사람 것은 안 보임
    const list = shop.purchases(v);
    assert.equal(list.length, 1);
    assert.equal(list[0].no, o2.orderId);
    assert.equal(list[0].status, 'cancelled');
    assert.equal(list[0].amount, o2.amount);
    assert.equal(list[0].via, 'kiwoom');
    assert.ok(!JSON.stringify(list).includes('T2'), '결제사 승인번호(TID)는 화면에 안 보냄');
    assert.deepEqual(shop.purchases('cookieother5678'), []);
    // 취소된 주문에 예전 결과·통지가 다시 와도 다시 지급 안 함
    assert.ok((await shop.cookieConfirm(o2.orderId, `${o2.orderId}:T2`)).error);
    assert.equal(shop.wallet(v).coins, before);
    // 결과와 통지가 동시에 와도 한 번만 지급
    const o4 = shop.createOrder(v, product);
    paidAmount = o4.amount;
    const c0 = shop.wallet(v).coins;
    const [r1, r2] = await Promise.all([shop.cookieConfirm(o4.orderId, `${o4.orderId}:T4`), shop.cookieConfirm(o4.orderId, `${o4.orderId}:T4`)]);
    assert.ok(r1.ok && r2.ok);
    assert.equal(shop.wallet(v).coins, c0 + shop.PRODUCTS[product].grants.coins);
    // 가짜 TID(다른 주문 것) 확인이 늦게 끝나도 이미 끝난 결제를 '실패'로 덮지 않음
    assert.ok((await shop.cookieConfirm(o4.orderId, `${o3.orderId}:FAKE`)).ok, '이미 끝난 주문은 그대로 완료');
    assert.equal(shop.purchases(v).find((x) => x.no === o4.orderId).status, 'done');
    // 아이템을 산 뒤 취소하면 아이템도 회수
    const o5 = shop.createOrder(v, 'candle');
    paidAmount = o5.amount;
    assert.ok((await shop.cookieConfirm(o5.orderId, `${o5.orderId}:T5`)).ok);
    assert.ok(shop.wallet(v).items.candle);
    assert.ok(shop.cookieCancelled(o5.orderId, `${o5.orderId}:T5`).ok);
    assert.ok(!shop.wallet(v).items.candle, '취소하면 촛불 회수');
    assert.deepEqual(shop.purchases('../bad'), []);
    // 이 기기(v)가 다른 계정(w)에 로그인해 합쳐지면, v에서 산 주문도 w 계정 내역에 보임
    const w = 'cookieacct9876';
    shop.loginVerify(shop.socialToken({ key: 'kakao:w', email: null, nick: '', visitor: w }), w);
    assert.equal(shop.purchases(w).length, 0);
    shop.loginVerify(shop.socialToken({ key: 'kakao:w', email: null, nick: '', visitor: v }), v);
    assert.ok(shop.purchases(w).some((x) => x.no === o2.orderId));
    // 남이 보낸 로그인 링크를 내 기기에서 열어도 내 동전이 그 사람 계정으로 넘어가지 않음
    const me = 'victimdev1234';
    shop.loginVerify(shop.socialToken({ key: 'kakao:me', email: null, nick: '', visitor: me }), me);
    const o6 = shop.createOrder(me, product);
    paidAmount = o6.amount;
    assert.ok((await shop.cookieConfirm(o6.orderId, `${o6.orderId}:T6`)).ok);
    const mine = shop.wallet(me).coins;
    const att = 'attackdev1234';
    const r6 = shop.loginVerify(shop.socialToken({ key: 'kakao:att', email: null, nick: '', visitor: att }), me);
    assert.equal(r6.visitor, att);
    assert.equal(shop.wallet(att).coins, 0, '공격자 계정으로 내 동전이 가지 않음');
    assert.equal(shop.wallet(me).coins, mine);
    const r7 = shop.loginVerify(shop.socialToken({ key: 'kakao:me', email: null, nick: '', visitor: att }), me);
    assert.equal(r7.visitor, me);
    assert.equal(shop.wallet(me).coins, mine);
    // 실제 결제로 켜 둔 서버에서 설정이 빠지면 무료 테스트가 아니라 상점을 닫음
    delete process.env.FIREBASE_SERVICE_ACCOUNT;
    assert.equal(shop.shopMode(), 'off');
    process.env.FIREBASE_SERVICE_ACCOUNT = 'test-only';
    delete process.env.COOKIEPAY_NOTI_OK;
    assert.equal(shop.shopMode(), 'off');
    process.env.COOKIEPAY_NOTI_OK = 'yes';
    assert.equal(shop.shopMode(), 'live');
  } finally {
    globalThis.fetch = realFetch;
    for (const k of ['SHOP_MODE', 'FIREBASE_SERVICE_ACCOUNT', 'COOKIEPAY_ENV', 'COOKIEPAY_SANDBOX_API_ID', 'COOKIEPAY_SANDBOX_SECRET', 'COOKIEPAY_NOTI_OK']) delete process.env[k];
  }
});
