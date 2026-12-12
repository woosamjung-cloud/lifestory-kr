// 상점: 30일 이용권 아이템, 동전(엽전) 충전, 결제(토스페이먼츠) 확인, 구매 기록
//
// SHOP_MODE 환경 변수
//   off  : 상점 숨김
//   test : 테스트 결제 (실제 돈이 나가지 않음, 기본값)
//   live : 실제 결제 — 쿠키페이(COOKIEPAY_*, cookiepay.js) 또는 토스페이먼츠(TOSS_CLIENT_KEY, TOSS_SECRET_KEY)
//          쿠키페이 결제 완료 통지 URL: https://theblanketexpress.com/api/shop/cookiepay/noti (쿠키페이 관리자 > API 연동 > PG 연동 설정)
//
// 주의: 실제 판매(live) 전에는 파이어베이스(FIREBASE_SERVICE_ACCOUNT)를 꼭 연결하세요 (cloud.js).
//       무료 서버는 재시작하면 파일이 사라지는데, 연결해 두면 Firestore에서 되살립니다.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { cloudSoon } from './cloud.js';
import { cpReady, cpPublic, cpVerify } from './cookiepay.js';

const DAY = 86400000;

// 판매 상품 (가격은 서버에서만 정함 - 화면에서 바꿔도 소용없음)
export const COIN_PRICE = 100; // 소원 동전 1개 정가 (원)
export const COIN_PRICE_USD = 0.1; // 해외(페이팔) 동전 1개 정가 (달러). 페이팔은 건당 수수료가 있어 해외는 2.99달러부터 묶음만 팝니다
export const PRODUCTS = {
  candle: { group: 'items', name: '촛불', price: 1000, usd: 1.49, grants: { items: ['candle'] }, icon: '🕯️', desc: '내 자리 앞에 촛불이 일렁여요. 켜고 끌 수 있어요.' },
  flash: { group: 'items', name: '후레쉬', price: 1000, usd: 1.49, grants: { items: ['flash'] }, icon: '🔦', desc: '손전등으로 밤바다를 은은하게 비춰요.' },
  fireworks: { group: 'items', name: '폭죽', price: 2000, usd: 1.99, grants: { items: ['fireworks'] }, icon: '🎆', desc: '하늘에 불꽃놀이! 함께 보는 모든 사람 화면에 보여요.' },
  bigfire: { group: 'items', name: '큰 캠프파이어', price: 2900, usd: 2.49, grants: { items: ['bigfire'] }, icon: '🔥', desc: '내 모닥불이 더 크고 화려한 색으로 타올라요.' },
  raincoat: { group: 'items', name: '노란 우비 (비·눈 오는 날)', price: 1500, usd: 1.99, grants: { items: ['raincoat'] }, icon: '☔', desc: '실제로 비나 눈이 오는 날, 나와 함께 온 강아지·고양이가 노란 우비를 입어요. 모자는 귀까지 폭, 빗방울은 톡톡 튕겨요. 다른 사람에게도 보여요.' },
  bgsound: { group: 'items', name: '잠들 때까지 소리 켜두기', price: 1000, usd: 1.49, grants: { items: ['bgsound'] }, icon: '🎧', desc: '다른 창으로 옮기거나 화면을 꺼도 파도·모닥불 소리와 음악이 계속 나와요. 잠자기 타이머(30분·1시간·2시간) 포함. 아이폰도 화면을 꺼도 들려요.' },
  package: { group: 'items', name: '모두 담은 꾸러미', price: 4900, usd: 3.99, grants: { items: ['candle', 'flash', 'fireworks', 'bigfire'], coins: 5 }, icon: '🎁', desc: '네 가지 아이템을 한 번에 + 소원 동전 5개 덤.' },
  // 100원 확인 결제용 (상점 목록엔 안 보임, ?pay100 주소로만). 개당 100원이라 정가와 같아 누구에게도 손해 없음
  coins1: { group: 'coins', hidden: true, name: '소원 동전 1개', price: 100, grants: { coins: 1 }, icon: '🪙', desc: '100원 확인 결제' },
  coins5: { group: 'coins', name: '소원 동전 5개', price: 500, grants: { coins: 5 }, icon: '🪙', desc: '가볍게 한두 번' },
  coins10: { group: 'coins', name: '소원 동전 11개', price: 1000, grants: { coins: 11 }, icon: '🪙', desc: '10개 + 덤 1개' },
  coins33: { group: 'coins', name: '소원 동전 35개', price: 3000, usd: 2.99, grants: { coins: 35 }, icon: '🪙', desc: '30개 + 덤 5개' },
  coins60: { group: 'coins', name: '소원 동전 60개', price: 5000, usd: 4.99, grants: { coins: 60 }, icon: '🪙', desc: '50개 + 덤 10개' },
  coins130: { group: 'coins', name: '소원 동전 130개', price: 10000, usd: 8.99, grants: { coins: 130 }, icon: '🪙', desc: '100개 + 덤 30개' },
};
export const ITEM_KEYS = ['candle', 'flash', 'fireworks', 'bigfire', 'bgsound', 'raincoat'];
// 한마디 무게에 들어가는 꾸미기 아이템 (소리 켜두기는 제외)
export const SHOW_ITEMS = ['candle', 'flash', 'fireworks', 'bigfire'];
export const ITEM_DAYS = 30;

// 공개 소원 문구 (자유 글 대신 고르는 방식 - 욕설·개인정보 걱정 없음)
export const WISHES = [
  '🎓 합격 기원',
  '💪 가족 모두 건강',
  '💕 사랑이 이루어지길',
  '💰 대박 나세요',
  '🍀 올해는 꼭 행운',
  '🏡 내 집 마련',
  '💼 취업 성공',
  '😊 마음 편한 한 해',
  '✈️ 여행 많이 가기',
  '🙏 모두 행복하길',
];

// 그리운 이에게 띄우는 유리병 편지에 다는 공개 문구 (정서진)
export const LETTERS = [
  '💌 보고 싶어요',
  '🙏 고마웠어요',
  '😢 미안했어요',
  '💕 사랑해요',
  '🌅 저는 잘 지내요',
  '🕊️ 편히 쉬세요',
  '🌙 꿈에서 만나요',
  '😊 덕분에 행복했어요',
  '🤝 꼭 다시 만나요',
  '💛 늘 응원할게요',
];

// 가까이 온 사람에게 건네는 한마디 (두 사람에게만 보임, 정해진 문구라 안전)
export const WHISPERS = [
  '안녕하세요 😊',
  '같이 봐서 좋아요',
  '불 따뜻하죠? 🔥',
  '오늘 하루 수고했어요',
  '노을 진짜 예쁘네요',
  '강아지(고양이) 귀여워요 🐾',
  '내일 또 만나요 👋',
  '좋은 밤 되세요 🌙',
];

// 응원 한마디 (자유 채팅 대신 고르는 문구 - 욕설·광고·개인정보 걱정 없음, 무료)
export const SAYINGS = [
  '안녕하세요 👋',
  '와, 예쁘다 😍',
  '해 뜬다! ☀️',
  '새해 복 많이 받으세요 🙏',
  '오늘도 수고했어요',
  '다들 화이팅! 💪',
  '소원 꼭 이뤄지길 🍀',
  '불멍 최고 🔥',
  '춥다 🥶 이불 덮어요',
  '함께라서 좋아요 💛',
  '별이 예뻐요 ✨',
  '잘 자요 🌙',
];

export function shopMode() {
  const m = (process.env.SHOP_MODE || 'test').toLowerCase();
  // 실제 결제는 결제 회사 키가 있을 때만: 쿠키페이(국내 카드) 또는 토스페이먼츠
  // 실제 결제로 켜 둔 서버에서 설정이 빠지면 '무료 테스트'로 바뀌지 않게 상점을 닫음 (공짜 동전 → AI 비용 새는 것 방지)
  if (m === 'live' && !cpReady() && !(process.env.TOSS_CLIENT_KEY && process.env.TOSS_SECRET_KEY)) return 'off';
  // 안전장치: 파이어베이스(영구 보관) 없이 실제 결제를 받으면 서버가 다시 켜질 때 산 것이 사라지므로 닫음
  if (m === 'live' && !process.env.FIREBASE_SERVICE_ACCOUNT) return 'off';
  return ['off', 'test', 'live'].includes(m) ? m : 'test';
}

// ---------- 저장 ----------
let db = { accounts: {}, orders: {}, codes: {}, users: {}, tokens: {} };
let file = null;
let dirty = false;

export function initShop(dataDir) {
  file = path.join(dataDir, 'shop.json');
  let raw = null;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    /* 처음 실행 */
  }
  if (raw != null) {
    try {
      db = { accounts: {}, orders: {}, codes: {}, users: {}, tokens: {}, ...JSON.parse(raw) };
    } catch {
      // 깨진 파일은 지우지 않고 옆에 보관한 뒤 새로 시작 (나중에 손으로 살릴 수 있게)
      const keep = `${file}.broken-${Date.now()}`;
      try {
        fs.copyFileSync(file, keep);
      } catch {
        /* 보관 실패 */
      }
      console.error('상점 파일이 깨져 있어 보관했어요:', keep);
    }
  }
  setInterval(saveShop, 5000).unref();
  // 오래된 것 정리: 15분 지난 로그인 링크, 하루 지난 미결제 주문
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of Object.entries(db.tokens)) if (v.exp < now) delete db.tokens[k];
    // 결제가 안 된 주문만 정리 (완료·취소 주문은 전자상거래법 5년 보관이라 지우지 않음)
    for (const [k, o] of Object.entries(db.orders)) {
      if (o.status === 'ready' && now - o.created > 86400000) delete db.orders[k];
      else if (o.status === 'failed' && now - o.created > 7 * 86400000) delete db.orders[k];
    }
    for (const [k, t] of lastMail) if (now - t > 60000) lastMail.delete(k);
    dirty = true;
  }, 10 * 60 * 1000).unref();
}

export function saveShop(force = false) {
  if (!file || (!dirty && !force)) return;
  dirty = false;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(db));
    fs.renameSync(file + '.tmp', file);
    if (force) cloudSoon(); // 결제·로그인 같은 중요한 변화는 몇 초 안에 Firestore로
  } catch (err) {
    console.error('상점 저장 실패:', err.message);
  }
}

const validVisitor = (v) => typeof v === 'string' && /^[a-z0-9]{8,40}$/i.test(v);

function account(visitor, create = true) {
  if (!validVisitor(visitor)) return null;
  let a = db.accounts[visitor];
  if (!a && create) {
    a = db.accounts[visitor] = { coins: 0, items: {}, created: Date.now() };
    dirty = true;
  }
  return a || null;
}

// 화면에 보낼 내 지갑 정보
export function wallet(visitor) {
  const a = account(visitor, false);
  const now = Date.now();
  const items = {};
  if (a) for (const k of ITEM_KEYS) if (a.items[k] > now) items[k] = a.items[k];
  return {
    coins: a ? a.coins : 0,
    items,
    hasCode: !!(a && a.code),
    hearts: { received: a ? a.heartsIn || 0 : 0, given: a ? a.heartsOut || 0 : 0 },
    email: a && a.email ? whoText(a) : null, // 로그인한 계정 (이메일은 가려서, 소셜은 프로필 이름으로)
    nick: a && a.email && a.nick ? String(a.nick).slice(0, 10) : null, // 계정 프로필 이름 (별명으로 쓸지 고를 수 있게)
    photo: a && a.email && a.photo ? a.photo : null, // 구글·카카오 프로필 사진 (내 설정 화면에만)
    photoOn: !!(a && a.photoOn),
    link: a && a.email && a.link ? a.link : '',
  };
}

export function hasItem(visitor, key) {
  const a = account(visitor, false);
  return !!(a && a.items[key] > Date.now());
}

// ---------- 하트 ----------

// 하트는 마음껏 줄 수 있음 (사랑은 주면 줄수록 많이 나오니까). 준 하트도 기록
export function spendHeart(visitor) {
  const a = account(visitor);
  if (!a) return false;
  a.heartsOut = (a.heartsOut || 0) + 1;
  dirty = true;
  return true;
}

export function receiveHeart(visitor) {
  const a = account(visitor);
  if (!a) return 0;
  a.heartsIn = (a.heartsIn || 0) + 1;
  dirty = true;
  return a.heartsIn;
}

// 한마디의 무게: 받은 하트가 많을수록, 아이템을 쓰고 있으면 한 단계 더 (1~5)
export function sayWeight(visitor) {
  const a = account(visitor, false);
  // 받은 하트 + 준 하트의 절반 (주는 사람도 마음이 커짐)
  const got = a ? (a.heartsIn || 0) + (a.heartsOut || 0) * 0.5 : 0;
  let w = got >= 200 ? 4 : got >= 50 ? 3 : got >= 10 ? 2 : 1;
  if (SHOW_ITEMS.some((k) => hasItem(visitor, k))) w += 1;
  return Math.min(5, w);
}

// ---------- 귀가 후기 보상 (왕복 승차권으로 다녀와 SNS 후기 링크를 남기면 소원 동전) ----------
export const REVIEW_COINS = 10; // 1,000원어치
export function reviewState(visitor, url) {
  db.reviews = db.reviews || {};
  const a = account(visitor, false);
  return { used: !!db.reviews[url], last: a ? a.lastReview || 0 : 0 };
}
export function grantReview(visitor, url, info) {
  const a = account(visitor);
  if (!a) return null;
  db.reviews = db.reviews || {};
  a.coins += REVIEW_COINS;
  a.lastReview = Date.now();
  db.reviews[url] = { visitor, at: Date.now(), ...info };
  dirty = true;
  return wallet(visitor);
}

// ---------- 수다톡 평판 (좋아요·별로예요) ----------
export function rep(visitor) {
  const a = account(visitor, false);
  return { up: a ? a.repUp || 0 : 0, down: a ? a.repDown || 0 : 0 };
}
export function rate(visitor, good) {
  const a = account(visitor);
  if (!a) return;
  if (good) a.repUp = (a.repUp || 0) + 1;
  else a.repDown = (a.repDown || 0) + 1;
  dirty = true;
}

// ---------- 커뮤니티 평판: 좋아요·별로예요 · 신고 · 온기 ----------
// (벤치마킹: 거래 뒤에만 평가하는 동네 장터 온도, 차단·신고는 ⋯ 메뉴 안에, 여러 사람 신고가 모이면 잠시 제한)
// 프로필 카드의 👍/👎: 한 사람이 한 사람에게 하나 (바꾸거나 취소 가능)
export function vote(from, to, v) {
  if (!validVisitor(from) || !validVisitor(to) || from === to || ![1, -1, 0].includes(v)) return null;
  db.votes = db.votes || {};
  const key = `${from}>${to}`;
  const prev = db.votes[key] || 0;
  if (prev === v) return { my: v };
  const a = account(to);
  if (prev === 1) a.likeUp = Math.max(0, (a.likeUp || 0) - 1);
  if (prev === -1) a.likeDown = Math.max(0, (a.likeDown || 0) - 1);
  if (v === 1) a.likeUp = (a.likeUp || 0) + 1;
  if (v === -1) a.likeDown = (a.likeDown || 0) + 1;
  if (v) db.votes[key] = v;
  else delete db.votes[key];
  dirty = true;
  return { my: v };
}
export const myVote = (from, to) => (db.votes && db.votes[`${from}>${to}`]) || 0;
// 신고: 사유와 함께 기록. 24시간 안에 서로 다른 3명이 신고하면 24시간 동안 직접 쓴 한마디·수다톡 신청을 막음
export const REPORT_WHY = ['욕설·비하', '성적인 말', '광고·사기·돈 요구', '괴롭힘·따라다님', '개인정보 요구', '기타'];
export function report(from, to, why) {
  if (!validVisitor(from) || !validVisitor(to) || from === to) return null;
  const a = account(to);
  const now = Date.now();
  a.reports = (a.reports || []).filter((r) => now - r.at < 30 * DAY);
  if (!a.reports.some((r) => r.from === from && now - r.at < DAY)) a.reports.push({ from, at: now, why: REPORT_WHY.includes(why) ? why : '기타' });
  if (a.reports.length > 50) a.reports.splice(0, a.reports.length - 50);
  const recent = new Set(a.reports.filter((r) => now - r.at < DAY).map((r) => r.from));
  let restricted = false;
  if (recent.size >= 3 && !(a.restrictUntil > now)) {
    a.restrictUntil = now + DAY;
    restricted = true;
  }
  dirty = true;
  return { restricted };
}
export function restricted(visitor) {
  const a = account(visitor, false);
  return !!(a && a.restrictUntil > Date.now());
}
// 온기 0~100: 처음은 50, 좋은 신호(좋아요·수다톡 좋아요·받은 하트)와 나쁜 신호(별로예요·신고)를 모아 천천히 움직임
export function warmth(visitor) {
  const a = account(visitor, false);
  if (!a) return { score: 50, n: 0 };
  const now = Date.now();
  const reporters = new Set((a.reports || []).filter((r) => now - r.at < 30 * DAY).map((r) => r.from)).size;
  const pos = (a.likeUp || 0) + 1.5 * (a.repUp || 0) + 0.1 * Math.min(a.heartsIn || 0, 300);
  const neg = (a.likeDown || 0) + 1.5 * (a.repDown || 0) + 3 * reporters;
  const score = Math.round(Math.max(0, Math.min(100, 50 + (50 * (pos - neg)) / (pos + neg + 10))));
  return { score, n: Math.round(pos + neg) };
}
// 차단: 서로 수다톡·한마디 건네기·하트를 주고받지 못함 (기기·계정에 저장)
export function block(from, to, on = true) {
  if (!validVisitor(from) || !validVisitor(to) || from === to) return false;
  const a = account(from);
  a.blocks = (a.blocks || []).filter((v) => v !== to);
  if (on) a.blocks.push(to);
  if (a.blocks.length > 300) a.blocks.splice(0, a.blocks.length - 300);
  dirty = true;
  return true;
}
export function isBlocked(a, b) {
  const x = account(a, false);
  const y = account(b, false);
  return !!((x && x.blocks && x.blocks.includes(b)) || (y && y.blocks && y.blocks.includes(a)));
}
export const didBlock = (from, to) => {
  const a = account(from, false);
  return !!(a && a.blocks && a.blocks.includes(to));
};
// 프로필 카드에 보이는 지표
export function socialStats(visitor) {
  const a = account(visitor, false);
  return {
    hearts: a ? a.heartsIn || 0 : 0,
    up: a ? (a.likeUp || 0) + (a.repUp || 0) : 0,
    down: a ? (a.likeDown || 0) + (a.repDown || 0) : 0,
    warmth: warmth(visitor),
  };
}

export function spendCoin(visitor) {
  const a = account(visitor, false);
  if (!a || a.coins < 1) return false;
  a.coins -= 1;
  dirty = true;
  return true;
}

function grant(visitor, product) {
  const a = account(visitor);
  const g = PRODUCTS[product].grants;
  const now = Date.now();
  for (const k of g.items || []) a.items[k] = Math.max(a.items[k] || 0, now) + ITEM_DAYS * DAY; // 이미 있으면 기간 연장
  if (g.coins) a.coins += g.coins;
  if (g.hearts) a.heartsBought = (a.heartsBought || 0) + g.hearts;
  dirty = true;
}

// ---------- 주문 ----------
// currency: 'KRW'(국내, 키움페이) / 'USD'(해외, 페이팔)
export function createOrder(visitor, product, currency = 'KRW') {
  if (!validVisitor(visitor)) return { error: '기기 정보가 올바르지 않아요' };
  const p = PRODUCTS[product];
  if (!p) return { error: '없는 상품이에요' };
  const usd = currency === 'USD';
  if (usd && !p.usd) return { error: '없는 상품이에요' };
  // 실제 결제는 로그인(이메일)한 사람만: 구매 기록을 어느 기기에서든 찾을 수 있게 (로그인 전엔 빈 계정도 만들지 않음)
  if (shopMode() === 'live' && !account(visitor, false)?.email) return { error: '로그인이 필요해요', needLogin: true };
  const a = account(visitor);
  const amount = usd ? p.usd : p.price;
  // 주문번호는 꼭 hd로 시작 (석세스아카 쿠키페이 계정을 함께 쓰는 퍼멘이 successaca_·PM…T·AIM-·AFF-·pb…_ 가 아니면 자기 기록에서 뺌)
  const orderId = 'hd' + Date.now().toString(36) + crypto.randomBytes(6).toString('hex');
  db.orders[orderId] = { visitor, product, amount, currency: usd ? 'USD' : 'KRW', status: 'ready', created: Date.now() };
  dirty = true;
  // buyerEmail: 결제창의 구매자 이메일 칸 (로그인한 본인 브라우저에만 돌려줌, 이메일 없는 카카오 로그인은 빈칸)
  return { orderId, amount, currency: usd ? 'USD' : 'KRW', orderName: `이불 밖은 추우니까 ${p.name}`, customerKey: 'c_' + visitor, buyerEmail: String(a.email || '').includes('@') ? a.email : '' };
}

// ---------- 페이팔 (해외 결제) ----------
// Render 환경변수: PAYPAL_CLIENT_ID, PAYPAL_SECRET, PAYPAL_ENV(sandbox|live, 기본 sandbox)
export function paypalReady() {
  return !!(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_SECRET);
}
const paypalBase = () => (process.env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');
async function paypalToken() {
  const auth = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_SECRET}`).toString('base64');
  const res = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json();
  if (!res.ok || !body.access_token) throw new Error('paypal auth');
  return body.access_token;
}
// 우리 주문 → 페이팔 주문 만들기 (금액은 서버가 정함)
export async function paypalCreate(orderId) {
  const o = db.orders[orderId];
  if (!o || o.currency !== 'USD' || o.status !== 'ready') return { error: '주문을 찾을 수 없어요' };
  if (!paypalReady()) return { error: '결제창을 불러오지 못했어요' };
  try {
    const token = await paypalToken();
    const res = await fetch(`${paypalBase()}/v2/checkout/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': orderId },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{ custom_id: orderId, description: `Too Cold to Leave the Blanket - ${PRODUCTS[o.product].name}`, amount: { currency_code: 'USD', value: o.amount.toFixed(2) } }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const body = await res.json();
    if (!res.ok || !body.id) return { error: '결제창을 불러오지 못했어요' };
    o.paypalId = body.id;
    dirty = true;
    return { id: body.id };
  } catch {
    return { error: '결제창을 불러오지 못했어요' };
  }
}
async function paypalCapture(o) {
  const token = await paypalToken();
  const res = await fetch(`${paypalBase()}/v2/checkout/orders/${encodeURIComponent(o.paypalId)}/capture`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `cap-${o.paypalId}` },
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json();
  const cap = body?.purchase_units?.[0]?.payments?.captures?.[0];
  const ok = res.ok && body.status === 'COMPLETED' && cap && cap.amount?.currency_code === 'USD' && Number(cap.amount.value) === o.amount;
  return { ok, captureId: cap && cap.id, payer: body?.payer?.email_address };
}

// 결제 확인: 금액이 주문과 같은지 확인한 뒤 토스페이먼츠에 승인 요청 (테스트 모드는 바로 승인)
export async function confirmOrder({ orderId, paymentKey, amount }) {
  const o = db.orders[orderId];
  if (!o) return { error: '주문을 찾을 수 없어요' };
  if (o.status === 'done') return { ok: true, already: true, wallet: wallet(o.visitor) };
  if (o.status === 'cancelled') return { error: '취소된 주문이에요' };
  if (Number(amount) !== o.amount) return { error: '결제 금액이 주문과 달라요' };
  const mode = shopMode();
  if (mode === 'off') return { error: '상점이 닫혀 있어요' };
  // 국내 결제가 쿠키페이일 때는 이 길(토스 승인)을 쓰지 않음: 토스 키 없이 승인 요청을 보내 주문을 '실패'로 바꾸는 것 막기
  if (mode === 'live' && o.currency === 'KRW' && !process.env.TOSS_SECRET_KEY) return { error: '결제 정보가 올바르지 않아요' };
  return once('pay:' + orderId, () => confirmOrderNow(o, orderId, paymentKey, mode));
}
// 확인 실패 표시: 기다리는 사이 다른 확인이 이미 끝냈거나 취소된 주문은 그대로 둠 (가짜 요청이 끝난 결제를 '실패'로 덮지 않게)
function markFailed(o, why) {
  if (o.status === 'done' || o.status === 'cancelled') return;
  o.status = 'failed';
  o.failure = why || null;
  dirty = true;
}
// 같은 확인 요청이 동시에 두 번 오면 (새로고침·결과와 통지가 같이 옴) 한 번만 결제사에 묻고 결과를 같이 씀
const inflight = new Map();
function once(key, fn) {
  if (inflight.has(key)) return inflight.get(key);
  const p = Promise.resolve()
    .then(fn)
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
async function confirmOrderNow(o, orderId, paymentKey, mode) {
  if (o.currency === 'USD' && mode === 'live') {
    // 해외: 페이팔 결제 확정 (금액·통화를 다시 확인)
    if (!o.paypalId) return { error: '결제 정보가 올바르지 않아요' };
    let r;
    try {
      r = await paypalCapture(o);
    } catch {
      return { error: '결제 확인 중 오류가 났어요. 잠시 후 다시 시도해 주세요' };
    }
    if (!r.ok) {
      markFailed(o, 'paypal');
      return { error: '결제가 승인되지 않았어요' };
    }
    o.captureId = r.captureId;
    o.method = 'paypal';
  } else if (mode === 'live') {
    if (typeof paymentKey !== 'string' || paymentKey.length > 200) return { error: '결제 정보가 올바르지 않아요' };
    const auth = Buffer.from(process.env.TOSS_SECRET_KEY + ':').toString('base64');
    let res;
    let body;
    try {
      res = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json', 'Idempotency-Key': orderId },
        body: JSON.stringify({ paymentKey, orderId, amount: o.amount }),
        signal: AbortSignal.timeout(15000),
      });
      body = await res.json();
    } catch (err) {
      return { error: '결제 확인 중 오류가 났어요. 잠시 후 다시 시도해 주세요' };
    }
    if (!res.ok || body.status !== 'DONE') {
      markFailed(o, body && body.code);
      return { error: (body && body.message) || '결제가 승인되지 않았어요' };
    }
    o.paymentKey = paymentKey;
    o.method = body.method;
  } else {
    o.test = true;
  }
  if (o.status === 'done') return { ok: true, already: true, wallet: wallet(o.visitor) }; // 기다리는 사이 다른 확인이 먼저 끝낸 경우
  if (o.status === 'cancelled') return { error: '취소된 주문이에요' };
  o.status = 'done';
  o.paidAt = Date.now();
  grant(o.visitor, o.product);
  saveShop(true);
  return { ok: true, wallet: wallet(o.visitor), test: mode === 'test' };
}

// ---------- 쿠키페이 결제 확인 (결제창 결과·결제 완료 통지 둘 다 여기로) ----------
// 화면이나 통지가 보낸 값은 믿지 않고, 쿠키페이 결제검증 API로 TID의 실제 주문번호·금액을 다시 확인한 뒤 한 번만 지급
export async function cookieConfirm(orderNo, tid) {
  const o = db.orders[String(orderNo || '')];
  if (!o) return { error: '주문을 찾을 수 없어요' };
  if (o.status === 'done') return { ok: true, already: true, visitor: o.visitor };
  // 취소된 주문에 예전 결제 결과·통지가 다시 와도 또 지급하지 않음
  if (o.status === 'cancelled') return { error: '취소된 주문이에요' };
  if (o.currency !== 'KRW' || shopMode() !== 'live' || !cpReady()) return { error: '결제 정보가 올바르지 않아요' };
  if (typeof tid !== 'string' || !tid || tid.length > 60) return { error: '결제 정보가 올바르지 않아요' };
  // 같은 주문·같은 TID만 묶음 (다른 TID의 가짜 요청이 진짜 결제 확인을 막지 못하게). 두 번 지급은 지급 직전 다시 확인해 막음
  return once(`cp:${orderNo}:${tid}`, () => cookieConfirmNow(o, String(orderNo), tid));
}
async function cookieConfirmNow(o, orderNo, tid) {
  let v;
  try {
    v = await cpVerify(tid);
  } catch (err) {
    console.error('[쿠키페이] 결제검증 오류', err && err.message);
    return { error: '결제 확인 중 오류가 났어요. 잠시 후 다시 들어와 주세요' };
  }
  if (!v.ok || v.orderNo !== String(orderNo) || v.amount !== o.amount) {
    console.error('[쿠키페이] 결제검증 불일치', v.code, v.orderNo === String(orderNo), v.amount, o.amount);
    markFailed(o, `paycert:${v.code}`);
    return { error: '결제가 확인되지 않았어요' };
  }
  if (o.status === 'done') return { ok: true, already: true, visitor: o.visitor }; // 확인하는 사이 통지가 먼저 처리한 경우
  if (o.status === 'cancelled') return { error: '취소된 주문이에요' };
  o.status = 'done';
  o.paidAt = Date.now();
  o.tid = tid;
  o.method = 'cookiepay';
  grant(o.visitor, o.product);
  saveShop(true);
  return { ok: true, visitor: o.visitor };
}
/** 퍼멘 결제 허브가 결제창을 열 때 물어보는 주문 정보 (금액·상품명은 이 서버 기록 그대로, 손님 정보는 주지 않음) */
export function cookieOrderInfo(orderNo) {
  const o = db.orders[String(orderNo || '')];
  if (!o || o.currency !== 'KRW' || o.status !== 'ready' || Date.now() - o.created > DAY) return null;
  return { orderNo: String(orderNo), amount: o.amount, productName: `이불특급열차 ${PRODUCTS[o.product]?.name || ''}`.trim(), productCode: o.product };
}

/** 구매 내역: 이 계정(+ 이 계정으로 합쳐진 다른 기기)의 결제 완료·취소 주문. 최근 것부터 최대 50개 */
export function purchases(visitor) {
  if (!validVisitor(visitor)) return [];
  const mine = new Set([visitor]);
  // 합치기는 여러 번 이어질 수 있음 (A→B→C): 끝까지 따라가 이 계정에 닿는 기기를 모두 모음
  const leadsHere = (v) => {
    for (let i = 0, cur = v; i < 10 && cur; i++) {
      if (cur === visitor) return true;
      cur = db.accounts[cur]?.mergedInto;
    }
    return false;
  };
  for (const [v, a] of Object.entries(db.accounts)) if (a && a.mergedInto && leadsHere(v)) mine.add(v);
  return Object.entries(db.orders)
    .filter(([, o]) => mine.has(o.visitor) && (o.status === 'done' || o.status === 'cancelled'))
    .map(([id, o]) => ({
      no: id,
      name: PRODUCTS[o.product]?.name || o.product,
      icon: PRODUCTS[o.product]?.icon || '🧾',
      amount: o.amount,
      currency: o.currency,
      status: o.status,
      paidAt: o.paidAt || o.created,
      cancelledAt: o.cancelledAt || null,
      test: !!o.test,
      via: o.method === 'cookiepay' ? 'kiwoom' : o.currency === 'USD' ? 'paypal' : o.paymentKey ? 'toss' : null,
    }))
    .sort((a, b) => b.paidAt - a.paidAt)
    .slice(0, 50);
}

// 합쳐진 기기를 따라가 지금 동전·아이템을 가진 계정 (A→B→C면 C)
function ownerOf(visitor) {
  let v = visitor;
  for (let i = 0; i < 10 && db.accounts[v]?.mergedInto; i++) v = db.accounts[v].mergedInto;
  return v;
}
// 쿠키페이 관리자 화면에서 취소하면 오는 취소 통지: 주문을 취소로 표시하고, 그 주문으로 준 동전·아이템을 회수
export function cookieCancelled(orderNo, tid) {
  const o = db.orders[String(orderNo || '')];
  // 취소 통지는 결제 때 받은 TID까지 같아야만 반영 (가짜 취소 요청 막기)
  if (!o || o.status !== 'done' || !o.tid || !tid || o.tid !== String(tid)) return { ok: false };
  o.status = 'cancelled';
  o.cancelledAt = Date.now();
  // 산 기기가 나중에 다른 계정으로 합쳐졌으면 동전·아이템은 그 계정에 있으므로 거기서 회수
  const a = account(ownerOf(o.visitor), false);
  const g = PRODUCTS[o.product]?.grants || {};
  if (a && g.coins) a.coins = Math.max(0, a.coins - g.coins);
  for (const k of (a && g.items) || []) {
    const left = (a.items[k] || 0) - ITEM_DAYS * DAY;
    if (left > Date.now()) a.items[k] = left;
    else delete a.items[k];
  }
  dirty = true;
  saveShop(true);
  return { ok: true };
}

// ---------- 이메일 간편 로그인 (결제할 때만 요청) ----------
// 메일로 보낸 링크를 누르면 로그인. 비밀번호 없음.
// Render 환경변수: RESEND_API_KEY(메일 발송), MAIL_FROM(보내는 주소, 예: '이불 밖은 추우니까 <hello@도메인>')
// 메일 키가 없고 테스트 모드면 링크를 화면에 바로 돌려줌 (흐름 확인용)
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;
const LOGIN_TTL = 15 * 60 * 1000;
const lastMail = new Map(); // email → 마지막 발송 시각 (1분에 한 번)
const PROVIDER_NAME = { kakao: '카카오 계정', naver: '네이버 계정', google: '구글 계정' };
// 이메일 없는 소셜 계정은 프로필 이름으로 보여 줌 (예: 우삼 (카카오 계정))
function whoText(a) {
  const shown = maskEmail(a.email);
  return !String(a.email).includes('@') && a.nick ? `${a.nick} (${shown})` : shown;
}
function maskEmail(e) {
  if (!String(e).includes('@')) return PROVIDER_NAME[String(e).split(':')[0]] || '소셜 계정'; // 이메일 없는 소셜 로그인 (예: kakao:번호)
  const [id, dom] = e.split('@');
  return `${id.slice(0, 2)}${'*'.repeat(Math.max(1, Math.min(4, id.length - 2)))}@${dom}`;
}
export async function loginStart(rawEmail, visitor, origin) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: '이메일 주소를 확인해 주세요' };
  if (!validVisitor(visitor)) return { error: '기기 정보가 올바르지 않아요' };
  const now = Date.now();
  if (now - (lastMail.get(email) || 0) < 60000) return { error: '잠시 후 다시 시도해 주세요' };
  lastMail.set(email, now);
  for (const [k, v] of Object.entries(db.tokens)) if (v.exp < now) delete db.tokens[k];
  const token = crypto.randomBytes(24).toString('hex');
  db.tokens[token] = { email, visitor, exp: now + LOGIN_TTL };
  dirty = true;
  const link = `${origin}/?login=${token}`;
  const key = process.env.RESEND_API_KEY;
  if (key) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.MAIL_FROM || '이불 밖은 추우니까 <onboarding@resend.dev>',
          to: [email],
          subject: '이불 밖은 추우니까 · 로그인 링크 (Login link)',
          html: `<p>아래 버튼을 누르면 로그인돼요. (15분 동안 유효)</p><p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#b9574e;color:#fff;border-radius:10px;text-decoration:none">로그인하기 · Log in</a></p><p style="color:#888;font-size:12px">요청하지 않으셨다면 이 메일은 무시해 주세요. If you didn't request this, just ignore this email.</p>`,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error('mail');
      return { sent: true };
    } catch {
      return { error: '메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요' };
    }
  }
  if (shopMode() !== 'live') return { sent: false, devLink: link };
  return { error: '메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요' };
}
// 다른 기기의 지갑을 계정으로 합치기
function mergeInto(target, source) {
  const t = account(target);
  const s = account(source, false);
  if (!s || target === source) return;
  t.coins += s.coins || 0;
  for (const [k, until] of Object.entries(s.items || {})) t.items[k] = Math.max(t.items[k] || 0, until);
  t.heartsIn = (t.heartsIn || 0) + (s.heartsIn || 0);
  t.heartsOut = (t.heartsOut || 0) + (s.heartsOut || 0);
  s.coins = 0;
  s.items = {};
  s.mergedInto = target;
  dirty = true;
}
// 소셜 로그인으로 받은 사람: 이메일(없으면 '카카오:번호' 같은 고유 키)과 별명으로 로그인 토큰을 만듦
export function socialToken({ key, email, nick, photo, visitor }) {
  const token = crypto.randomBytes(24).toString('hex');
  db.tokens[token] = { email: key, realEmail: email || null, nick: nick || '', photo: cleanPhoto(photo), visitor, exp: Date.now() + LOGIN_TTL };
  dirty = true;
  return token;
}

export function loginVerify(token, visitor) {
  const t = db.tokens[String(token || '')];
  if (!t || t.exp < Date.now()) return { error: '링크가 만료됐어요. 다시 시도해 주세요' };
  delete db.tokens[token];
  // 계정은 늘 로그인을 시작한 기기(t.visitor) 기준. 링크를 연 기기(visitor)는 그 계정으로 바뀌기만 함
  let u = db.users[t.email];
  if (!u) {
    u = db.users[t.email] = { visitor: t.visitor, created: Date.now() };
    account(t.visitor).email = t.realEmail || t.email;
  } else {
    // 로그인을 시작한 기기만 계정에 합침. 다른 기기에서 링크를 열면 그 기기는 계정으로 바뀌기만 함
    // (남이 보낸 로그인 링크를 열었을 때 내 동전이 그 사람 계정으로 넘어가는 것 막기)
    mergeInto(u.visitor, t.visitor);
  }
  dirty = true;
  saveShop(true);
  const shown = t.realEmail || t.email;
  if (t.nick) account(u.visitor).nick = t.nick;
  if (t.photo) account(u.visitor).photo = t.photo;
  return { visitor: u.visitor, email: maskEmail(shown), nick: t.nick || account(u.visitor).nick || '', wallet: wallet(u.visitor) };
}

// ---------- 프로필 사진 · 내 계정 링크 ----------
// 사진: 구글·카카오·네이버가 준 https 주소만, 본인이 '보여주기'를 켰을 때만 다른 사람에게 보임
const PHOTO_HOSTS = ['googleusercontent.com', 'kakaocdn.net', 'pstatic.net'];
// 링크: 내 SNS 계정 하나만 (모르는 사이트·오픈채팅·단축 주소는 막음 — 낯선 사람을 밖으로 끌어내는 길이 되지 않게)
const LINK_HOSTS = ['instagram.com', 'threads.net', 'threads.com', 'x.com', 'twitter.com', 'youtube.com', 'tiktok.com', 'facebook.com', 'blog.naver.com', 'brunch.co.kr', 'linkedin.com', 'github.com', 'pinterest.com'];
const hostIn = (h, list) => list.some((d) => h === d || h.endsWith(`.${d}`));
export function cleanPhoto(url) {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol === 'http:' && hostIn(u.hostname.toLowerCase(), ['kakaocdn.net'])) u.protocol = 'https:'; // 카카오는 http 주소로 줄 때가 있음
    if (u.protocol !== 'https:' || u.username || u.password || u.port || String(url).length > 600) return null;
    return hostIn(u.hostname.toLowerCase(), PHOTO_HOSTS) ? u.href : null;
  } catch {
    return null;
  }
}
export function cleanLink(url) {
  let v = String(url || '').trim();
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || v.length > 200) return null;
    const h = u.hostname.toLowerCase();
    if (!hostIn(h, LINK_HOSTS) || h === 'open.kakao.com') return null;
    if (u.pathname.length < 2) return null; // 사이트 첫 화면이 아니라 '내 계정' 주소여야 함
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
}
export function setProfile(visitor, { photoOn, link }) {
  const a = account(visitor, false);
  if (!a || !a.email) return { error: '로그인한 뒤에 사진과 링크를 보여줄 수 있어요' };
  const l = cleanLink(link);
  if (l === null) return { error: '인스타그램·스레드·X·유튜브·틱톡·페이스북·네이버 블로그·브런치·링크드인·깃허브·핀터레스트의 내 계정 주소만 넣을 수 있어요' };
  a.photoOn = !!photoOn && !!a.photo;
  a.link = l;
  dirty = true;
  return { ok: true, wallet: wallet(visitor) };
}
// 다른 사람이 내 프로필 카드를 열 때 보이는 것
export function publicProfile(visitor) {
  const a = account(visitor, false);
  if (!a || !a.email) return { photo: null, link: '' };
  return { photo: a.photoOn && a.photo ? a.photo : null, link: a.link || '' };
}

// ---------- 소셜 로그인 설정 (Render 환경변수에 키를 넣은 곳만 버튼이 보임) ----------
// 카카오: KAKAO_REST_KEY (+ 선택 KAKAO_SECRET, KAKAO_SCOPE) / 구글: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET / 네이버: NAVER_CLIENT_ID, NAVER_CLIENT_SECRET
// 각 개발자 콘솔에 등록할 콜백 주소: https://(사이트 주소)/auth/kakao/callback (google, naver도 같은 모양)
export const OAUTH = {
  kakao: {
    ready: () => !!process.env.KAKAO_REST_KEY,
    authUrl: (redirect, state) => `https://kauth.kakao.com/oauth/authorize?${new URLSearchParams({ client_id: process.env.KAKAO_REST_KEY, redirect_uri: redirect, response_type: 'code', state, scope: process.env.KAKAO_SCOPE || 'profile_nickname' })}`, // 사진도 받으려면 카카오 동의항목에서 '프로필 사진'을 켜고 KAKAO_SCOPE=profile_nickname,profile_image / 이메일은 비즈 앱 심사 후 ,account_email 추가
    async profile(code, redirect) {
      const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: process.env.KAKAO_REST_KEY, redirect_uri: redirect, code });
      if (process.env.KAKAO_SECRET) body.set('client_secret', process.env.KAKAO_SECRET);
      const tk = await (await fetch('https://kauth.kakao.com/oauth/token', { method: 'POST', body, signal: AbortSignal.timeout(15000) })).json();
      if (!tk.access_token) throw new Error(`token:${tk.error_code || tk.error || 'none'}`); // 예: KOE010 = Client Secret 필요
      const me = await (await fetch('https://kapi.kakao.com/v2/user/me', { headers: { Authorization: `Bearer ${tk.access_token}` }, signal: AbortSignal.timeout(15000) })).json();
      const acc = me.kakao_account || {};
      return { key: acc.email || `kakao:${me.id}`, email: acc.email || null, nick: (acc.profile && acc.profile.nickname) || (me.properties && me.properties.nickname) || '', photo: (acc.profile && !acc.profile.is_default_image && (acc.profile.thumbnail_image_url || acc.profile.profile_image_url)) || null };
    },
  },
  google: {
    ready: () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    authUrl: (redirect, state) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' })}`,
    async profile(code, redirect) {
      const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirect, code });
      const tk = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body, signal: AbortSignal.timeout(15000) })).json();
      if (!tk.access_token) throw new Error('google token');
      const me = await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tk.access_token}` }, signal: AbortSignal.timeout(15000) })).json();
      if (!me.email) throw new Error('google email');
      return { key: me.email.toLowerCase(), email: me.email.toLowerCase(), nick: me.given_name || me.name || '', photo: me.picture || null };
    },
  },
  naver: {
    ready: () => !!(process.env.NAVER_CLIENT_ID && process.env.NAVER_CLIENT_SECRET),
    authUrl: (redirect, state) => `https://nid.naver.com/oauth2.0/authorize?${new URLSearchParams({ client_id: process.env.NAVER_CLIENT_ID, redirect_uri: redirect, response_type: 'code', state })}`,
    async profile(code, redirect, state) {
      const q = new URLSearchParams({ grant_type: 'authorization_code', client_id: process.env.NAVER_CLIENT_ID, client_secret: process.env.NAVER_CLIENT_SECRET, code, state, redirect_uri: redirect });
      const tk = await (await fetch(`https://nid.naver.com/oauth2.0/token?${q}`, { signal: AbortSignal.timeout(15000) })).json();
      if (!tk.access_token) throw new Error('naver token');
      const me = await (await fetch('https://openapi.naver.com/v1/nid/me', { headers: { Authorization: `Bearer ${tk.access_token}` }, signal: AbortSignal.timeout(15000) })).json();
      const r = me.response || {};
      return { key: r.email ? r.email.toLowerCase() : `naver:${r.id}`, email: r.email ? r.email.toLowerCase() : null, nick: r.nickname || r.name || '', photo: r.profile_image || null };
    },
  },
};
const oauthStates = new Map(); // state → { provider, visitor, exp }
export function oauthStart(provider, visitor, origin) {
  const p = OAUTH[provider];
  if (!p || !p.ready() || !validVisitor(visitor)) return null;
  const now = Date.now();
  for (const [k, v] of oauthStates) if (v.exp < now) oauthStates.delete(k);
  const state = crypto.randomBytes(16).toString('hex');
  oauthStates.set(state, { provider, visitor, exp: now + 10 * 60 * 1000 });
  return p.authUrl(`${origin}/auth/${provider}/callback`, state);
}
export async function oauthCallback(provider, code, state, origin) {
  const st = oauthStates.get(String(state || ''));
  oauthStates.delete(String(state || ''));
  if (!code) throw new Error('nocode');
  if (!st || st.provider !== provider || st.exp < Date.now()) throw new Error('state'); // 서버가 그 사이 다시 켜졌거나 10분이 지남
  const prof = await OAUTH[provider].profile(String(code), `${origin}/auth/${provider}/callback`, state);
  return socialToken({ ...prof, nick: String(prof.nick || '').slice(0, 10), visitor: st.visitor });
}

// ---------- 복구 코드 (다른 기기로 구매 내역 옮기기) ----------
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function recoveryCode(visitor) {
  const a = account(visitor, false);
  if (!a) return { error: '구매 내역이 없어요' };
  if (!a.code) {
    let code;
    do {
      code = Array.from(crypto.randomBytes(10), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
      code = `${code.slice(0, 5)}-${code.slice(5)}`;
    } while (db.codes[code]);
    a.code = code;
    db.codes[code] = visitor;
    dirty = true;
    saveShop(true);
  }
  return { code: a.code };
}

export function restore(code) {
  const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const key = `${c.slice(0, 5)}-${c.slice(5)}`;
  const visitor = db.codes[key];
  if (!visitor) return { error: '복구 코드를 찾을 수 없어요' };
  return { visitor, wallet: wallet(visitor) };
}

export function shopPublicInfo() {
  const paypal = paypalReady() ? { clientId: process.env.PAYPAL_CLIENT_ID, env: process.env.PAYPAL_ENV === 'live' ? 'live' : 'sandbox' } : null;
  return {
    mode: shopMode(),
    clientKey: shopMode() === 'live' && !cpReady() ? process.env.TOSS_CLIENT_KEY : null,
    cookiepay: shopMode() === 'live' ? cpPublic() : null, // 국내 카드 결제창 (있으면 토스 대신)
    products: Object.fromEntries(Object.entries(PRODUCTS).map(([k, p]) => [k, { group: p.group, hidden: !!p.hidden, name: p.name, price: p.price, usd: p.usd || null, icon: p.icon, desc: p.desc, coins: p.grants.coins || 0, items: p.grants.items || [], list: p.group === 'coins' ? p.grants.coins * COIN_PRICE : 0, listUsd: p.group === 'coins' ? Math.round(p.grants.coins * COIN_PRICE_USD * 100) / 100 : 0 }])),
    paypal,
    wishes: WISHES,
    whispers: WHISPERS,
    auth: ['kakao', 'google', 'naver'].filter((p) => OAUTH[p].ready()),
    letters: LETTERS,
    sayings: SAYINGS,
    itemDays: ITEM_DAYS,
  };
}

export function shopStats() {
  let sales = 0;
  let orders = 0;
  for (const o of Object.values(db.orders)) if (o.status === 'done' && !o.test) {
    sales += o.amount;
    orders += 1;
  }
  return { orders, sales, accounts: Object.keys(db.accounts).length };
}
