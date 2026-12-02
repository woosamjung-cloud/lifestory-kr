// 잠금화면 알림: 암호화가 브라우저 방식(RFC 8291)으로 풀리는지, 서명(VAPID)이 맞는지, 아무 주소나 받지 않는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as push from '../push.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-test-'));
push.initPush(dir);

// 브라우저 쪽 키
const ua = crypto.createECDH('prime256v1');
ua.generateKeys();
const auth = crypto.randomBytes(16);
const p256dh = ua.getPublicKey().toString('base64url');
const authB = auth.toString('base64url');

function decrypt(buf) {
  const salt = buf.subarray(0, 16);
  const idlen = buf[20];
  const asPub = buf.subarray(21, 21 + idlen);
  const ct = buf.subarray(21 + idlen);
  const shared = ua.computeSecret(asPub);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPub]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, auth, info, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const out = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(out[out.length - 1], 2); // 마지막 묶음 표시
  return out.subarray(0, -1).toString();
}

test('알림 내용 암호화가 브라우저 방식으로 풀림', () => {
  const msg = JSON.stringify({ title: '🌅 정동진 해돋이 10분 전', body: '이불특급열차 출발합니데이!' });
  assert.equal(decrypt(push.encrypt(msg, p256dh, authB)), msg);
});

test('VAPID 서명이 공개키로 확인됨', () => {
  const h = push.vapidHeader('https://fcm.googleapis.com/fcm/send/abc', 'https://example.com');
  const m = h.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.ok(m);
  const [hd, pl, sig] = m[1].split('.');
  const claims = JSON.parse(Buffer.from(pl, 'base64url'));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  const pub = Buffer.from(m[2], 'base64url');
  const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${hd}.${pl}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  assert.equal(m[2], push.publicKey());
});

test('알려진 푸시 회사 주소만 받음', () => {
  const sub = (endpoint) => ({ sub: { endpoint, keys: { p256dh, auth: authB } }, places: ['east'] });
  assert.ok(push.subscribe(sub('http://localhost:3000/x')).error);
  assert.ok(push.subscribe(sub('https://169.254.169.254/latest')).error);
  assert.ok(push.subscribe(sub('https://evil.com/fcm.googleapis.com')).error);
  assert.ok(push.subscribe(sub('https://fcm.googleapis.com:8443/x')).error);
  assert.ok(push.subscribe(sub('https://web.push.apple.com/abc')).ok);
  assert.ok(push.subscribe({ sub: { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'AAAA', auth: authB } }, places: ['east'] }).error);
  push.subscribe({ sub: { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh, auth: authB } }, places: [] });
  assert.equal(push.pushCount(), 0);
});

test('해돋이 10분 전에 한 번만 보내고, 끝난 구독은 지움', async () => {
  push.subscribe({ sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys: { p256dh, auth: authB } }, places: ['east'] });
  push.subscribe({ sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/b', keys: { p256dh, auth: authB } }, places: ['west'] });
  push.subscribe({ sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/gone', keys: { p256dh, auth: authB } }, places: ['east'] });
  const now = new Date('2026-12-02T07:20:00+09:00');
  const events = { east: { key: '2026-12-02-east', time: new Date(now.getTime() + 9 * 60000) }, west: { key: '2026-12-02-west', time: new Date(now.getTime() + 9 * 3600000) } };
  const got = [];
  const fetchImpl = async (url, opt) => {
    got.push([url, JSON.parse(decrypt(opt.body))]);
    assert.equal(opt.headers['Content-Encoding'], 'aes128gcm');
    return { ok: !url.endsWith('gone'), status: url.endsWith('gone') ? 410 : 201 };
  };
  const message = (p) => ({ title: p, url: `/?go=${p}` });
  const n = await push.tick(events, now, { subject: 'https://example.com', message, fetchImpl });
  assert.equal(n, 1);
  assert.equal(got.length, 2);
  assert.ok(got.every(([, m]) => m.title === 'east'));
  assert.equal(push.pushCount(), 2); // gone 지워짐
  assert.equal(await push.tick(events, new Date(now.getTime() + 60000), { subject: 'x', message, fetchImpl }), 0); // 두 번 안 보냄
  push.savePush();
  assert.ok(fs.existsSync(path.join(dir, 'push.json')));
});
