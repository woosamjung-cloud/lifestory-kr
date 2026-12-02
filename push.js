// 잠금화면 알림 (웹 푸시): "정동진 해돋이 10분 전이에요" 같은 알림을 손님이 허락했을 때만 보냅니다.
// - 외부 라이브러리·유료 서비스 없이 표준(RFC 8291 암호화 + RFC 8292 VAPID)을 node:crypto로 직접 구현
// - 저장하는 것: 브라우저가 준 알림 주소(endpoint)와 암호 키, 고른 장소뿐. 이름·이메일 같은 개인정보는 없음
// - 알림 주소는 알려진 푸시 회사(구글·애플·모질라·마이크로소프트) 주소만 받음 (서버가 아무 곳에나 요청하지 않게)
// - VAPID 키: 환경 변수(VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) → 없으면 ADMIN_KEY에서 만들어 냄 → 그것도 없으면 data/vapid.json
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const unb64u = (s) => Buffer.from(String(s), 'base64url');

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
const MAX_SUBS = Number(process.env.PUSH_MAX || 50000);
export const LEAD_MIN = 10; // 몇 분 전에 알릴지
export const PUSH_PLACES = ['east', 'west'];

let dataDir = '';
let keys = null; // { pub: Buffer(65), priv: KeyObject, pubB64 }
let subs = {}; // id -> { endpoint, p256dh, auth, places: [], sent: { place: eventKey }, t }
let dirty = false;

// P-256 개인키(32바이트)로 키 묶음 만들기
function fromPrivate(d) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(d);
  const pub = ecdh.getPublicKey();
  const priv = crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: b64u(d), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: 'jwk' });
  return { pub, priv, pubB64: b64u(pub) };
}

function loadKeys() {
  const envPriv = process.env.VAPID_PRIVATE_KEY;
  if (envPriv) {
    try {
      return fromPrivate(unb64u(envPriv));
    } catch {
      console.error('VAPID_PRIVATE_KEY 형식이 맞지 않아요. 다른 방법으로 키를 만듭니다.');
    }
  }
  // ADMIN_KEY가 있으면 거기서 늘 같은 키를 만들어 냄 (서버가 다시 켜져도 손님 알림이 이어짐)
  const admin = process.env.ADMIN_KEY || '';
  if (admin.length >= 8) {
    for (let i = 0; i < 8; i++) {
      const d = crypto.createHmac('sha256', admin).update('vapid-p256-' + i).digest();
      try {
        return fromPrivate(d);
      } catch {
        /* 아주 드물게 범위를 벗어나면 다음 값 */
      }
    }
  }
  const file = path.join(dataDir, 'vapid.json');
  try {
    return fromPrivate(unb64u(JSON.parse(fs.readFileSync(file, 'utf8')).d));
  } catch {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    const d = ecdh.getPrivateKey();
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ d: b64u(d) }));
    } catch {
      /* 저장 못 해도 이번 실행 동안은 동작 */
    }
    return fromPrivate(d);
  }
}

const subsFile = () => path.join(dataDir, 'push.json');
export function initPush(dir) {
  dataDir = dir;
  keys = loadKeys();
  try {
    const saved = JSON.parse(fs.readFileSync(subsFile(), 'utf8'));
    // 키가 바뀌었으면 예전 구독은 쓸 수 없음
    if (saved.key === keys.pubB64 && saved.subs) subs = saved.subs;
  } catch {
    /* 처음 */
  }
}
export function savePush() {
  if (!dirty) return;
  dirty = false;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(subsFile() + '.tmp', JSON.stringify({ key: keys.pubB64, subs }));
    fs.renameSync(subsFile() + '.tmp', subsFile());
  } catch (err) {
    console.error('알림 구독 저장 실패:', err && err.message);
  }
}
export const publicKey = () => keys.pubB64;
export const pushCount = () => Object.keys(subs).length;

function validEndpoint(ep) {
  if (typeof ep !== 'string' || ep.length > 1000) return false;
  try {
    const u = new URL(ep);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}
const idOf = (ep) => crypto.createHash('sha256').update(ep).digest('base64url').slice(0, 22);

/** 구독 등록·갱신. body: { sub: { endpoint, keys: { p256dh, auth } }, places: ['east','west'] } */
export function subscribe(body) {
  const s = body && body.sub;
  if (!s || !validEndpoint(s.endpoint) || !s.keys) return { error: '알림 주소가 올바르지 않아요' };
  let p256dh;
  let auth;
  try {
    p256dh = unb64u(s.keys.p256dh);
    auth = unb64u(s.keys.auth);
  } catch {
    return { error: '알림 키가 올바르지 않아요' };
  }
  if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length < 16 || auth.length > 32) return { error: '알림 키가 올바르지 않아요' };
  const places = Array.isArray(body.places) ? [...new Set(body.places.filter((p) => PUSH_PLACES.includes(p)))] : [];
  const id = idOf(s.endpoint);
  if (!places.length) {
    if (subs[id]) {
      delete subs[id];
      dirty = true;
    }
    return { ok: true, places: [] };
  }
  if (!subs[id] && pushCount() >= MAX_SUBS) return { error: '지금은 알림 신청이 많아요. 잠시 후 다시 해 주세요' };
  const old = subs[id];
  subs[id] = { endpoint: s.endpoint, p256dh: b64u(p256dh), auth: b64u(auth), places, sent: (old && old.sent) || {}, t: Date.now() };
  dirty = true;
  return { ok: true, places };
}
export function unsubscribe(body) {
  const ep = body && body.endpoint;
  if (typeof ep !== 'string') return { error: '잘못된 요청이에요' };
  const id = idOf(ep);
  if (subs[id]) {
    delete subs[id];
    dirty = true;
  }
  return { ok: true };
}

// ---------- 암호화 (RFC 8291, aes128gcm) ----------
export function encrypt(payload, p256dhB64, authB64, { salt = crypto.randomBytes(16), ecdh = null } = {}) {
  const uaPub = unb64u(p256dhB64);
  const authSecret = unb64u(authB64);
  const as = ecdh || crypto.createECDH('prime256v1');
  if (!ecdh) as.generateKeys();
  const asPub = as.getPublicKey();
  const shared = as.computeSecret(uaPub);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, authSecret, keyInfo, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head, 0);
  head.writeUInt32BE(4096, 16);
  head[20] = asPub.length;
  return Buffer.concat([head, asPub, body]);
}

// ---------- VAPID 서명 (RFC 8292) ----------
export function vapidHeader(endpoint, subject) {
  const aud = new URL(endpoint).origin;
  const enc = (o) => b64u(JSON.stringify(o));
  const data = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })}`;
  const sig = crypto.sign('sha256', Buffer.from(data), { key: keys.priv, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${data}.${b64u(sig)}, k=${keys.pubB64}`;
}

/** 한 명에게 보내기. 결과: 'ok' | 'gone'(구독 끝남) | 'fail' */
export async function sendOne(sub, message, subject, fetchImpl = fetch) {
  try {
    const body = encrypt(JSON.stringify(message), sub.p256dh, sub.auth);
    const r = await fetchImpl(sub.endpoint, {
      method: 'POST',
      headers: { Authorization: vapidHeader(sub.endpoint, subject), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(LEAD_MIN * 60), Urgency: 'high' },
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (r.status === 404 || r.status === 410) return 'gone';
    return r.ok ? 'ok' : 'fail';
  } catch {
    return 'fail';
  }
}

/**
 * 1분마다 부름: 해돋이·해넘이 LEAD_MIN분 전이 된 장소를 고른 손님에게 한 번씩 알림
 * events: { east: {key, time, special}, west: ... } (nextEventAt 결과), now: Date
 */
export async function tick(events, now, { subject, message, fetchImpl } = {}) {
  const due = PUSH_PLACES.filter((p) => {
    const ev = events[p];
    if (!ev) return false;
    const left = ev.time.getTime() - now.getTime();
    return left > 0 && left <= LEAD_MIN * 60000 + 30000;
  });
  if (!due.length) return 0;
  const jobs = [];
  for (const [id, s] of Object.entries(subs)) {
    for (const p of due) {
      if (!s.places.includes(p) || s.sent[p] === events[p].key) continue;
      s.sent[p] = events[p].key;
      dirty = true;
      jobs.push([id, s, message(p, events[p])]);
    }
  }
  let sent = 0;
  // 한 번에 20명씩 (서버에 무리 없게)
  for (let i = 0; i < jobs.length; i += 20) {
    const res = await Promise.all(jobs.slice(i, i + 20).map(([, s, m]) => sendOne(s, m, subject, fetchImpl)));
    res.forEach((r, j) => {
      if (r === 'ok') sent++;
      if (r === 'gone') {
        delete subs[jobs[i + j][0]];
        dirty = true;
      }
    });
  }
  return sent;
}
