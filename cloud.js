// 파이어베이스 연결 (Firestore 저장 + Authentication 로그인 확인)
//
// Render 무료 서버는 다시 켜질 때 디스크가 비워집니다. 그래서:
//  - 켜질 때: Firestore에 있던 자료를 data 폴더 파일로 되살린 뒤, 기존 코드가 평소처럼 파일을 읽음
//  - 켜져 있는 동안: 파일에서 바뀐 항목만 골라 Firestore에 올림 (항목 하나 = 문서 하나)
//  - 꺼질 때(배포·잠들기): 마지막으로 한 번 더 올림
// 키가 없으면 아무것도 하지 않고 지금처럼 파일에만 저장합니다.
//
// 키(Render 환경 변수, 채팅 금지):
//  FIREBASE_SERVICE_ACCOUNT  서비스 계정 키 JSON 내용 그대로 (또는 base64)
//  FIREBASE_WEB_CONFIG       웹 앱 설정 JSON {apiKey, authDomain, projectId, appId} (공개돼도 되는 값)
import fs from 'node:fs';
import path from 'node:path';

// 파일마다 몇 단계까지 나눠 문서로 만들지 (0: 파일 통째로 한 문서)
export const CLOUD_FILES = { 'shop.json': 2, 'counts.json': 2, 'buddy.json': 1, 'push.json': 2, 'vapid.json': 0 };
const SYNC_MS = Math.max(15000, Number(process.env.FIREBASE_SYNC_MS) || 60000); // 무료 쓰기 한도(하루 2만)를 아끼려고 1분마다

let fsdb = null; // Firestore
let authApi = null;
let dataDir = null;
let ready = false;
const sent = new Map(); // 파일 → Map(문서 id → 올린 내용) : 바뀐 것만 올리려고
let busy = null;
let soon = null;

function serviceAccount() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    console.error('FIREBASE_SERVICE_ACCOUNT 형식이 맞지 않아요 (JSON 내용 그대로 넣어 주세요)');
    lastErr = 'format';
    return null;
  }
}

export function webConfig() {
  const raw = process.env.FIREBASE_WEB_CONFIG || '';
  let c = null;
  try {
    c = JSON.parse(raw || 'null');
  } catch {
    // 파이어베이스 화면의 코드(const firebaseConfig = { apiKey: "..." ... })를 그대로 붙여 넣어도 값만 골라 씀
    const get = (k) => (raw.match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`)) || [])[1];
    c = { apiKey: get('apiKey'), authDomain: get('authDomain'), projectId: get('projectId'), appId: get('appId') };
  }
  if (c && c.apiKey && c.authDomain && c.projectId) return { apiKey: c.apiKey, authDomain: c.authDomain, projectId: c.projectId, appId: c.appId || '' };
  return null;
}

export const cloudOn = () => ready;
let lastErr = '';
// 연결 상태 (키 값은 절대 담지 않음): true / 'off'(키 없음) / 'fail:이유'
export const cloudStatus = () => (ready ? true : process.env.FIREBASE_SERVICE_ACCOUNT ? `fail:${lastErr || 'starting'}` : 'off');

async function connect() {
  const sa = serviceAccount();
  if (!sa) return false;
  const { initializeApp, cert, getApps } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getAuth } = await import('firebase-admin/auth');
  const app = getApps()[0] || initializeApp({ credential: cert(sa), projectId: sa.project_id });
  fsdb = getFirestore(app);
  authApi = getAuth(app);
  return true;
}

// ---------- 파일 ↔ 문서 나누기 ----------
const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
const enc = (s) => encodeURIComponent(String(s)).replace(/\./g, '%2E');
const dec = (s) => decodeURIComponent(s);
const colName = (file) => 'store_' + file.replace(/\.json$/, '');

export function split(obj, depth) {
  const out = new Map();
  if (depth === 0 || !plain(obj)) {
    out.set('~', obj);
    return out;
  }
  for (const [sec, v] of Object.entries(obj)) {
    if (depth >= 2 && plain(v) && Object.keys(v).length) for (const [k, x] of Object.entries(v)) out.set(enc(sec) + '~' + enc(k), x);
    else out.set('~' + enc(sec), v);
  }
  return out;
}

export function join(docs, depth) {
  if (depth === 0) return docs.has('~') ? docs.get('~') : null;
  const obj = {};
  for (const [id, v] of docs) if (id.startsWith('~') && id.length > 1) obj[dec(id.slice(1))] = v;
  for (const [id, v] of docs) {
    const i = id.indexOf('~');
    if (i <= 0) continue;
    const sec = dec(id.slice(0, i));
    if (!plain(obj[sec])) obj[sec] = {};
    obj[sec][dec(id.slice(i + 1))] = v;
  }
  return obj;
}

// ---------- 켜질 때: Firestore → 파일 ----------
// (시험용으로 가짜 Firestore를 넣을 수 있음)
export async function cloudRestore(dir, testDb = null) {
  dataDir = dir;
  try {
    if (testDb) fsdb = testDb;
    else if (!(await connect())) return false;
    fs.mkdirSync(dir, { recursive: true });
    let total = 0;
    for (const [file, depth] of Object.entries(CLOUD_FILES)) {
      const snap = await fsdb.collection(colName(file)).get();
      const docs = new Map();
      for (const d of snap.docs) {
        try {
          docs.set(d.id, JSON.parse(d.get('v')));
        } catch {
          /* 깨진 문서는 건너뜀 */
        }
      }
      const seen = new Map();
      for (const [id, v] of docs) seen.set(id, JSON.stringify(v));
      sent.set(file, seen);
      total += docs.size;
      const p = path.join(dir, file);
      if (!docs.size) continue; // 클라우드가 비어 있으면 (첫 연결) 지금 파일을 그대로 두고, 곧 올림
      fs.writeFileSync(p + '.tmp', JSON.stringify(join(docs, depth)));
      fs.renameSync(p + '.tmp', p);
    }
    ready = true;
    console.log(`파이어베이스 연결됨: 자료 ${total}건을 되살렸어요`);
    if (!testDb) setInterval(() => cloudSync().catch(() => {}), SYNC_MS).unref();
    return true;
  } catch (err) {
    // 연결이 안 되면 파일 저장으로 계속 운행 (서비스는 멈추지 않음)
    console.error('파이어베이스 연결 실패, 파일에만 저장해요:', err.message);
    lastErr = String(err.code || err.message || 'error').replace(/[^\w .:-]/g, '').slice(0, 80);
    ready = false;
    return false;
  }
}

// ---------- 켜져 있는 동안: 파일 → Firestore (바뀐 항목만) ----------
export function cloudSync() {
  if (!ready) return Promise.resolve(0);
  if (busy) return busy;
  busy = (async () => {
    let n = 0;
    for (const [file, depth] of Object.entries(CLOUD_FILES)) {
      let obj;
      try {
        obj = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'));
      } catch {
        continue; // 아직 없는 파일
      }
      const now = split(obj, depth);
      const before = sent.get(file) || new Map();
      const ops = [];
      for (const [id, v] of now) {
        const s = JSON.stringify(v);
        if (before.get(id) !== s) ops.push([id, s]);
      }
      for (const id of before.keys()) if (!now.has(id)) ops.push([id, null]);
      for (let i = 0; i < ops.length; i += 400) {
        const batch = fsdb.batch();
        const col = fsdb.collection(colName(file));
        for (const [id, s] of ops.slice(i, i + 400)) {
          if (s == null) batch.delete(col.doc(id));
          else batch.set(col.doc(id), { v: s });
        }
        await batch.commit();
        for (const [id, s] of ops.slice(i, i + 400)) {
          if (s == null) before.delete(id);
          else before.set(id, s);
        }
        n += Math.min(400, ops.length - i);
      }
      sent.set(file, before);
    }
    return n;
  })()
    .catch((err) => {
      console.error('파이어베이스 저장 실패 (다음에 다시 시도):', err.message);
      return 0;
    })
    .finally(() => {
      busy = null;
    });
  return busy;
}

// 결제·로그인처럼 중요한 변화는 몇 초 안에 올림
export function cloudSoon() {
  if (!ready || soon) return;
  soon = setTimeout(() => {
    soon = null;
    cloudSync();
  }, 3000);
  soon.unref();
}

// ---------- 로그인 확인 (Firebase Authentication) ----------
// 화면에서 받은 ID 토큰을 검사해 { key, email, nick } 을 돌려줌
export async function verifyFirebaseToken(idToken) {
  if (!authApi && !(await connect().catch(() => false))) return null;
  const t = await authApi.verifyIdToken(String(idToken || ''));
  const provider = (t.firebase && t.firebase.sign_in_provider) || 'firebase';
  if (t.email && t.email_verified === false && provider !== 'password') return null;
  // 같은 이메일이면 기존 이메일 로그인 계정과 이어짐
  const key = t.email ? String(t.email).toLowerCase() : `${t.uid}:${provider}`;
  return { key, email: t.email || null, nick: t.name || '', photo: t.picture || null };
}
