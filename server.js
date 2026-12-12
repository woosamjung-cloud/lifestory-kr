// 이불 밖은 추우니까 (방구석 해돋이호) 서버
// - public/ 폴더의 화면 파일을 보여주고
// - WebSocket(/ws)으로 좌석, 대기열, "와!" 함성, 풍등·유리병 편지 효과를 실시간으로 나눕니다.
// 실행: npm install && npm start  (기본 주소 http://localhost:3000)

import { cleanCustom, CUSTOM_GAP_MS, cleanChat } from './saycheck.js';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { nextEventAt, dateKey, PLACES } from './public/js/sun.js';
import { startWeather, weatherStatus } from './weather.js';
import * as shop from './shop.js';
import * as push from './push.js';
import { cpDecrypt, cpApiId, cpPing } from './cookiepay.js';
import { cloudRestore, cloudSync, webConfig, verifyFirebaseToken, cloudStatus } from './cloud.js';
import { buddyReply, buddyEnabled, buddyAI, BUDDY_NAME, buddyMore, buddyLeft, initBuddy, saveBuddy, FREE_TOKENS, COIN_TOKENS, buddyUsage } from './buddy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'counts.json');
// 파이어베이스 키가 있으면 켜질 때 Firestore에 있던 자료를 data 폴더로 먼저 되살림 (없으면 그냥 지나감)
await cloudRestore(DATA_DIR);

const PORT = Number(process.env.PORT || 3000);
// 배포 버전 (Render는 커밋 번호를 알려줌). 바뀌면 접속자 화면이 새 버전으로 다시 열림
const VERSION = process.env.RENDER_GIT_COMMIT || String(Date.now());
const SEATS = Math.max(1, Number(process.env.SEATS || 100)); // 장소(방)마다 좌석 수 (한 공간 100명이 아늑하고 매끄러움)
const MAX_CLIENTS = Number(process.env.MAX_CLIENTS || 20000); // 서버 전체 접속 상한
const POST_LIMIT = Number(process.env.POST_LIMIT || 40); // 한 IP에서 1분에 보낼 수 있는 상점 요청 수
const MAX_PER_IP = Number(process.env.MAX_PER_IP || 30); // 한 IP에서 동시 접속 상한 (회사·학교 와이파이 고려)
const PEOPLE_IN_SNAPSHOT = 150; // 화면에 그릴 수 있는 앞쪽 좌석만 보냅니다.
const CHARS = ['blanket', 'hood', 'scarf', 'beanie', 'coat']; // public/js/characters.js 의 CHAR_LIST 순서와 같아야 함
const ROOMS = ['east', 'west'];
const WITNESS_BEFORE_MS = 30 * 60 * 1000; // 이벤트 30분 전부터
const WITNESS_AFTER_MS = 20 * 60 * 1000; // 이벤트 20분 후까지 자리에 있으면 "함께 본 사람"

// ---------- 집계 저장 (함성 수, 함께 본 사람 수) ----------
let counts = { cheers: {}, witnesses: {}, daily: {}, wood: {} };
try {
  counts = { cheers: {}, witnesses: {}, daily: {}, wood: {}, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) };
} catch (err) {
  // 처음 실행이면 파일이 없음. 깨져 있으면 옆에 보관
  if (err.code !== 'ENOENT') {
    try {
      fs.copyFileSync(DATA_FILE, `${DATA_FILE}.broken-${Date.now()}`);
    } catch {
      /* 보관 실패 */
    }
  }
}
const witnessSets = new Map(); // eventKey -> Set(visitorId)
let countsDirty = false;

// ---------- 하루 통계 (개인정보 없이 숫자만) ----------
// visitors: 하루 동안 접속한 기기 수 (기기마다 만든 무작위 번호로 중복 제거, 번호 자체는 저장하지 않음)
// 한마디를 주고받은 두 사람 (순서 상관없이 같은 짝) - 30분 동안 하트를 주고받을 수 있음
const TALK_MS = 30 * 60 * 1000;
// 별명: 빈 값이면 지움, 걸러지면 그대로 둠
function setNick(c, raw) {
  if (raw == null || raw === '') {
    c.nick = '';
    return true;
  }
  const r = cleanCustom(String(raw).slice(0, 20));
  if (r.error || [...r.text].length > 10) return false;
  c.nick = r.text;
  return true;
}
// 강아지·고양이 이름 (8자, 별명과 같은 거름망)
function setPetName(c, raw) {
  if (raw == null || raw === '') {
    c.petName = '';
    return true;
  }
  const r = cleanCustom(String(raw).slice(0, 16));
  if (r.error || [...r.text].length > 8) return false;
  c.petName = r.text;
  return true;
}
// 머리 위 이름표: 본인이 켠 경우에만 [별명, 친구 이름]
function labelOf(c) {
  if (!c.tag) return null;
  const nick = c.nick || '';
  const pet = c.pet ? c.petName || '' : '';
  return nick || pet ? [nick, pet] : null;
}
function markLabel(c) {
  const room = c.room && rooms[c.room];
  if (room && c.seat != null) room.labelDiff.set(c.seat, labelOf(c));
}
function labelsOf(room) {
  const map = {};
  room.seats.forEach((s, i) => {
    const l = s && labelOf(s);
    if (l) map[i] = l;
  });
  return map;
}
// ---------- 1:1 수다톡 ----------
// 건 사람이 동전 1개(상대가 수락할 때 차감), 한 번에 한 사람과만, 20분 조용하면 닫힘.
// 대화는 서버에 저장하지 않음. 신고할 때만 최근 30줄을 reports.jsonl에 남김 (운영자 확인용)
const TALK_IDLE_MS = 20 * 60 * 1000;
const talkBlocks = new Map(); // visitor -> Set(차단한 visitor)
let talkSeq = 1;
const blocked = (a, b) => (talkBlocks.get(a.visitor) || new Set()).has(b.visitor) || (talkBlocks.get(b.visitor) || new Set()).has(a.visitor) || shop.isBlocked(a.visitor, b.visitor);
// 평판: 둘 다 한 줄 이상 말한 수다톡이 끝나면 서로 한 번씩 평가 (같은 짝은 하루에 한 번)
const rated = new Map(); // "평가한 사람>받은 사람" -> 시각
function endTalk(c, reason) {
  const s = c.talk;
  if (!s) return;
  const both = s.lines.some((l) => l[0] === 'a') && s.lines.some((l) => l[0] === 'b');
  const now = Date.now();
  for (const x of [s.a, s.b]) {
    const other = x === s.a ? s.b : s.a;
    x.talk = null;
    const canRate = both && reason !== 'report' && now - (rated.get(`${x.visitor}>${other.visitor}`) || 0) > 86400000;
    x.rateable = canRate ? { visitor: other.visitor, until: now + 10 * 60 * 1000 } : null;
    send(x.ws, { t: 'talkend', reason: x === c ? 'me' : reason, canRate, nick: other.nick || '' });
  }
}
function reportTalk(c) {
  const s = c.talk;
  if (!s) return;
  const other = s.a === c ? s.b : s.a;
  const line = { at: new Date().toISOString(), reporter: c.visitor, reporterNick: c.nick || '', target: other.visitor, targetNick: other.nick || '', lines: s.lines.slice(-30) };
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(path.join(DATA_DIR, 'reports.jsonl'), JSON.stringify(line) + '\n');
  } catch (err) {
    console.error('신고 저장 실패:', err && err.message);
  }
  bump('talkreport');
}
// ---------- 왕복 승차권 · 머문 시간 (귀가 후기 보상 확인용, 메모리에만) ----------
const stays = new Map(); // visitor -> { ms, round, place, at }
function addStay(c) {
  if (!c.seatAt || !c.visitor) return;
  const s = stays.get(c.visitor) || { ms: 0 };
  s.ms += Date.now() - c.seatAt;
  s.round = s.round || !!c.round;
  s.place = c.room;
  s.at = Date.now();
  stays.set(c.visitor, s);
  c.seatAt = null;
}
function stayOf(visitor) {
  const s = stays.get(visitor) || { ms: 0 };
  let ms = s.ms;
  let round = !!s.round;
  let place = s.place;
  for (const c of clients) {
    if (c.visitor !== visitor) continue;
    if (c.seatAt) ms += Date.now() - c.seatAt;
    if (c.round) round = true;
    if (c.room) place = c.room;
  }
  return { ms, round, place };
}
const REVIEW_HOSTS = ['instagram.com', 'threads.net', 'threads.com', 'x.com', 'twitter.com', 'facebook.com', 'fb.watch', 'blog.naver.com', 'cafe.naver.com', 'post.naver.com', 'tiktok.com', 'youtube.com', 'youtu.be', 'brunch.co.kr', 'story.kakao.com', 'band.us', 'tistory.com', 'velog.io'];
const reviewIp = new Map(); // ip -> [시각...] 하루 3번까지
const REVIEW_MIN_MS = Number(process.env.REVIEW_MIN_SEC ?? 600) * 1000; // 최소 머문 시간 (기본 10분)
function reviewReward(body, ip) {
  const visitor = typeof body.visitor === 'string' ? body.visitor : '';
  if (!/^[a-z0-9]{8,40}$/i.test(visitor)) return { error: '다시 시도해 주세요' };
  let u;
  try {
    u = new URL(String(body.url || '').trim());
  } catch {
    return { error: '후기 글의 주소(링크)를 붙여 넣어 주세요' };
  }
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  if (u.protocol !== 'https:' || !REVIEW_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return { error: '인스타그램·스레드·X·페이스북·네이버 블로그 같은 SNS 글 주소만 받을 수 있어요' };
  if (u.pathname.replace(/\/+$/, '').length < 3) return { error: '글 하나의 주소를 붙여 넣어 주세요 (내 프로필 주소 말고)' };
  const key = `${host}${u.pathname.replace(/\/+$/, '')}`.toLowerCase().slice(0, 200);
  const st = stayOf(visitor);
  if (!st.round) return { error: '왕복 승차권으로 다녀온 분께 드리는 선물이에요' };
  if (st.ms < REVIEW_MIN_MS) return { error: `${Math.ceil((REVIEW_MIN_MS - st.ms) / 60000)}분만 더 머물다 오면 받을 수 있어요` };
  const rs = shop.reviewState(visitor, key);
  if (rs.used) return { error: '이미 선물을 받은 후기예요' };
  if (Date.now() - rs.last < 20 * 3600 * 1000) return { error: '후기 선물은 하루에 한 번이에요. 내일 또 다녀와 주세요' };
  const now = Date.now();
  const hits = (reviewIp.get(ip) || []).filter((t) => now - t < 86400000);
  if (hits.length >= 3) return { error: '오늘은 여기까지예요. 내일 다시 해 주세요' };
  hits.push(now);
  reviewIp.set(ip, hits);
  const wallet = shop.grantReview(visitor, key, { url: u.href.slice(0, 300), place: st.place || '', stayMin: Math.round(st.ms / 60000) });
  if (!wallet) return { error: '다시 시도해 주세요' };
  stays.delete(visitor); // 다음 여행은 다시 0분부터
  bump('review');
  return { ok: true, coins: shop.REVIEW_COINS, wallet };
}
// ---------- 별점·건의하기 ----------
// 글은 data/feedback.jsonl에만 (공개 통계에는 개수·평균만). 운영자는 ADMIN_KEY로 /api/feedback?key=… 에서 확인
const FEEDBACK_FILE = () => path.join(DATA_DIR, 'feedback.jsonl');
const feedbackHits = new Map(); // ip -> [시각]
const feedbackLast = new Map(); // visitor -> 시각
function saveFeedback(body, ip) {
  const stars = Number(body.stars);
  const text = String(body.text || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufeff]/g, '').trim().slice(0, 500);
  if (!(Number.isInteger(stars) && stars >= 1 && stars <= 5) && !text) return { error: '별점이나 하고 싶은 말을 남겨 주세요' };
  const visitor = typeof body.visitor === 'string' && /^[a-z0-9]{8,40}$/i.test(body.visitor) ? body.visitor : '';
  const now = Date.now();
  if (visitor && now - (feedbackLast.get(visitor) || 0) < 60 * 1000) return { error: '방금 남겨 주셨어요. 잠시 뒤에 또 남겨 주세요' };
  const hits = (feedbackHits.get(ip) || []).filter((t) => now - t < 86400000);
  if (hits.length >= 10) return { error: '오늘은 여기까지 받을게요. 고마워요!' };
  hits.push(now);
  feedbackHits.set(ip, hits);
  if (visitor) feedbackLast.set(visitor, now);
  const place = ['east', 'west'].includes(body.place) ? body.place : '';
  const line = { at: new Date(now).toISOString(), stars: stars >= 1 && stars <= 5 ? stars : null, text, place, lang: String(body.lang || '').slice(0, 5), visitor: visitor.slice(0, 8) };
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(FEEDBACK_FILE(), JSON.stringify(line) + '\n');
  } catch (err) {
    console.error('건의 저장 실패:', err && err.message);
    return { error: '잠시 후 다시 시도해 주세요' };
  }
  counts.feedback = counts.feedback || { n: 0, sum: 0, rated: 0 };
  counts.feedback.n += 1;
  if (line.stars) {
    counts.feedback.sum += line.stars;
    counts.feedback.rated += 1;
  }
  countsDirty = true;
  return { ok: true };
}
function readFeedback(limit = 100) {
  try {
    const lines = fs.readFileSync(FEEDBACK_FILE(), 'utf8').trim().split('\n').filter(Boolean);
    return lines.slice(-limit).reverse().map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    }).filter(Boolean);
  } catch {
    return [];
  }
}
// 같은 기기(기기 번호)는 한 자리만: 새로 연결되면 예전 연결(앱 전환·잠금 뒤 남은 끊긴 연결, 다른 탭)을 정리
// → 내 캐릭터가 '잔상'처럼 두 번 앉아 있지 않게
function claimVisitor(c) {
  if (!c.visitor || c.visitor.startsWith('anon')) return;
  for (const o of clients) {
    if (o === c || o.visitor !== c.visitor || o.replaced) continue;
    o.replaced = true;
    endTalk(o, 'left');
    leaveRoom(o);
    try {
      o.ws.close(4001, 'replaced');
    } catch {
      /* 이미 끊김 */
    }
  }
}
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const STAT_KINDS = ['ticket', 'card', 'save', 'preview', 'musiclink', 'home'];
const dailyVisitors = new Map(); // dateKey -> Set(visitorId)  (메모리에만, 하루 지나면 지움)
function today() {
  return dateKey(new Date());
}
function dayStats(key = today()) {
  if (!counts.daily[key]) {
    counts.daily[key] = { visitors: 0, peak: 0, ticket: 0, card: 0, save: 0, preview: 0, cheer: 0, ritual: 0, item: 0, wish: 0 };
    // 오래된 날짜(60일 넘은 것) 정리
    const keys = Object.keys(counts.daily).sort();
    while (keys.length > 60) delete counts.daily[keys.shift()];
    for (const k of dailyVisitors.keys()) if (k !== key) dailyVisitors.delete(k);
  }
  return counts.daily[key];
}
function bump(field, n = 1) {
  const d = dayStats();
  d[field] = (d[field] || 0) + n;
  countsDirty = true;
}
function countVisitor(visitor) {
  const key = today();
  let set = dailyVisitors.get(key);
  if (!set) {
    set = new Set();
    dailyVisitors.set(key, set);
  }
  if (set.has(visitor)) return;
  set.add(visitor);
  const d = dayStats(key);
  d.visitors = Math.max(d.visitors, set.size);
  countsDirty = true;
}
function notePeak() {
  const d = dayStats();
  if (clients.size > d.peak) {
    d.peak = clients.size;
    countsDirty = true;
  }
}

function saveCounts() {
  if (!countsDirty) return;
  countsDirty = false;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(counts));
    fs.renameSync(DATA_FILE + '.tmp', DATA_FILE);
  } catch (err) {
    console.error('집계 저장 실패:', err.message);
  }
}
setInterval(saveCounts, 10000).unref();

// ---------- 방(장소) 상태 ----------
const rooms = Object.fromEntries(
  ROOMS.map((key) => [
    key,
    {
      key,
      seats: new Array(SEATS).fill(null), // 좌석 번호 -> client
      queue: [], // 대기 중인 client
      members: new Set(),
      fx: [], // 모아서 보낼 효과
      labelDiff: new Map(), // 바뀐 이름표 (좌석 -> [별명, 친구 이름] 또는 null), 1초마다 모아서 보냄
      dirty: true,
    },
  ]),
);

let nextId = 1;
const clients = new Set();
const perIp = new Map();
const customSayAt = new Map(); // visitor → 마지막으로 직접 쓴 한마디 시각
const customSayIp = new Map(); // ip → 최근 1시간 직접 쓴 한마디 시각들
setInterval(() => {
  const now = Date.now();
  for (const [k, t] of customSayAt) if (now - t > CUSTOM_GAP_MS) customSayAt.delete(k);
  for (const [k, l] of customSayIp) if (!l.some((t) => now - t < 3600e3)) customSayIp.delete(k);
}, 600e3).unref();

function clientIp(req) {
  // Render 등 프록시 뒤에서는 x-forwarded-for 의 첫 번째 주소가 실제 접속자입니다.
  const fwd = req.headers['x-forwarded-for'];
  return (fwd ? String(fwd).split(',')[0] : req.socket.remoteAddress || '').trim();
}

function send(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function currentEventOf(roomKey) {
  return nextEventAt(roomKey, new Date());
}

function freeSeat(room) {
  // 앞줄 가운데부터 채우도록 좌석 번호 0번부터 찾습니다.
  return room.seats.indexOf(null);
}

function seatClient(room, c) {
  const idx = freeSeat(room);
  if (idx === -1) return false;
  room.seats[idx] = c;
  c.seat = idx;
  c.pos = null; // 걸어간 자리 (없으면 원래 좌석)
  c.queued = false;
  c.seatAt = Date.now();
  send(c.ws, { t: 'seat', seat: idx });
  send(c.ws, { t: 'labels', map: labelsOf(room) });
  markLabel(c);
  markWitness(room, c);
  return true;
}

function markWitness(room, c) {
  const ev = currentEventOf(room.key);
  if (!ev || c.seat == null) return;
  const now = Date.now();
  const t = ev.time.getTime();
  if (now < t - WITNESS_BEFORE_MS || now > t + WITNESS_AFTER_MS) return;
  let set = witnessSets.get(ev.key);
  if (!set) {
    set = new Set();
    witnessSets.set(ev.key, set);
    // 지난 해돋이·해넘이 명단은 필요 없음: 최근 것만 남김 (서버가 오래 켜져 있어도 메모리가 쌓이지 않게, 숫자는 counts에 저장됨)
    while (witnessSets.size > 40) witnessSets.delete(witnessSets.keys().next().value);
  }
  if (!set.has(c.visitor)) {
    set.add(c.visitor);
    counts.witnesses[ev.key] = Math.max(counts.witnesses[ev.key] || 0, set.size);
    countsDirty = true;
  }
}

function leaveRoom(c) {
  const room = c.room && rooms[c.room];
  if (!room) return;
  room.members.delete(c);
  addStay(c);
  if (c.seat != null && room.seats[c.seat] === c) {
    room.seats[c.seat] = null;
    room.labelDiff.set(c.seat, null);
  }
  const qi = room.queue.indexOf(c);
  if (qi !== -1) room.queue.splice(qi, 1);
  c.seat = null;
  c.queued = false;
  c.room = null;
  // 빈자리가 생기면 대기 순서대로 앉힙니다.
  while (room.queue.length && freeSeat(room) !== -1) {
    seatClient(room, room.queue.shift());
  }
  room.queue.forEach((q, i) => send(q.ws, { t: 'queue', pos: i + 1 }));
  room.dirty = true;
}

function joinRoom(c, roomKey) {
  if (c.room === roomKey) return;
  endTalk(c, 'left');
  leaveRoom(c);
  const room = rooms[roomKey];
  c.room = roomKey;
  room.members.add(c);
  if (!seatClient(room, c)) {
    c.queued = true;
    room.queue.push(c);
    send(c.ws, { t: 'queue', pos: room.queue.length });
  }
  room.dirty = true;
}

// people: [좌석번호, 캐릭터번호*8+담요색] 목록 (화면에 보이는 앞쪽 좌석만)
function roomSnapshot(room, withPeople = true) {
  const ev = currentEventOf(room.key);
  const people = [];
  if (withPeople) {
    const end = Math.min(room.seats.length, PEOPLE_IN_SNAPSHOT + 1);
    for (let i = 0; i < end; i++) {
      const c = room.seats[i];
      if (c) {
        // 지금 켜 둔 아이템 표시: 촛불 1, 후레쉬 2, 큰 캠프파이어 4
        // 우비 8 (비·눈 오는 날 화면에서 입음)
        const flags = (c.show.candle && shop.hasItem(c.visitor, 'candle') ? 1 : 0) | (c.show.bigfire && shop.hasItem(c.visitor, 'bigfire') ? 4 : 0) | (shop.hasItem(c.visitor, 'raincoat') ? 8 : 0);
        // 모습 코드 = 반려동물*384 + 머리색*64 + 모습*8 + 옷색
        const code = (c.pet || 0) * 384 + (c.hair || 0) * 64 + CHARS.indexOf(c.char) * 8 + c.color;
        // [좌석, 모습 코드, 아이템 표시, 걸어간 x, 걸어간 y(0~1000)]
        if (c.pos) people.push([i, code, flags, c.pos[0], c.pos[1], c.up ? 1 : 0]);
        else people.push(flags ? [i, code, flags] : [i, code]);
      }
    }
  }
  const seated = room.members.size - room.queue.length;
  return {
    t: 'room',
    room: room.key,
    seated,
    waiting: room.queue.length,
    seats: SEATS,
    online: clients.size,
    eventKey: ev ? ev.key : null,
    cheers: ev ? counts.cheers[ev.key] || 0 : 0,
    witnesses: ev ? counts.witnesses[ev.key] || 0 : 0,
    wood: ev ? counts.wood[ev.key] || 0 : 0,
    people,
  };
}

// 효과는 0.25초마다 모아서, 방 상태는 바뀌었을 때(최소 1초 간격) 보냅니다.
setInterval(() => {
  for (const room of Object.values(rooms)) {
    if (!room.fx.length) continue;
    const msg = JSON.stringify({ t: 'fx', list: room.fx.splice(0, 40) });
    room.fx.length = 0;
    for (const c of room.members) if (c.seat != null && c.ws.readyState === c.ws.OPEN) c.ws.send(msg);
  }
}, 250).unref();

let tick = 0;
setInterval(() => {
  tick++;
  for (const room of Object.values(rooms)) {
    if (room.labelDiff.size) {
      const msg = JSON.stringify({ t: 'label', map: Object.fromEntries(room.labelDiff) });
      room.labelDiff.clear();
      for (const c of room.members) if (c.seat != null && c.ws.readyState === c.ws.OPEN) c.ws.send(msg);
    }
    const busy = room.members.size > 200;
    if (busy ? tick % 2 !== 0 : !room.dirty && tick % 5 !== 0) continue;
    room.dirty = false;
    const full = JSON.stringify(roomSnapshot(room, true));
    const lite = tick % 4 === 0 ? JSON.stringify(roomSnapshot(room, false)) : null;
    for (const c of room.members) {
      if (c.ws.readyState !== c.ws.OPEN) continue;
      if (c.seat != null) c.ws.send(full);
      else if (lite || !busy) c.ws.send(lite || full);
    }
    // 이벤트 시간대에 들어오면 이미 앉아 있던 사람도 "함께 본 사람"으로 셉니다.
    if (tick % 15 === 0) for (const c of room.members) if (c.seat != null) markWitness(room, c);
  }
}, 1000).unref();

// ---------- 메시지 처리 ----------
function handle(c, msg) {
  const now = Date.now();
  switch (msg.t) {
    case 'join': {
      if (!ROOMS.includes(msg.room)) return;
      c.char = CHARS.includes(msg.char) ? msg.char : CHARS[0];
      c.color = Number.isInteger(msg.color) ? Math.abs(msg.color) % 8 : 0;
      c.hair = Number.isInteger(msg.hair) ? Math.abs(msg.hair) % 6 : 0;
      c.pet = Number.isInteger(msg.pet) ? Math.abs(msg.pet) % 10 : 0; // 0 없음, 1~9 품종 (characters.js BREEDS)
      if (typeof msg.visitor === 'string' && /^[a-z0-9]{8,40}$/i.test(msg.visitor) && msg.visitor !== c.visitor) {
        c.visitor = msg.visitor;
        claimVisitor(c);
      }
      setNick(c, msg.nick);
      setPetName(c, msg.petName);
      c.tag = msg.tag === true;
      if (msg.trip === 'round') c.round = true; // 왕복 승차권
      joinRoom(c, msg.room);
      markLabel(c);
      return;
    }
    case 'nick': {
      // 별명 바꾸기 (10자, 욕설·연락처 거름)
      if (now - (c.lastNick || 0) < 3000) return;
      c.lastNick = now;
      const ok = setNick(c, msg.nick);
      const okPet = msg.petName === undefined ? true : setPetName(c, msg.petName);
      if (typeof msg.tag === 'boolean') c.tag = msg.tag;
      markLabel(c);
      send(c.ws, { t: 'nickok', nick: c.nick || '', petName: c.petName || '', error: ok ? (okPet ? null : '그 친구 이름은 쓸 수 없어요') : '그 별명은 쓸 수 없어요' });
      return;
    }
    case 'who': {
      // 사람을 눌렀을 때 프로필 카드: 별명, 받은 하트, 수다톡 공감(👍·👎)
      const to = Number(msg.seat);
      const room = rooms[c.room];
      if (c.seat == null || !Number.isInteger(to) || !room || !room.seats[to]) return;
      const tv = room.seats[to].visitor;
      const talked = room.talks && room.talks.has(pairKey(c.visitor, tv));
      send(c.ws, { t: 'who', seat: to, nick: room.seats[to].nick || '', rep: shop.rep(tv), hearts: shop.wallet(tv).hearts.received, ...shop.publicProfile(tv), stats: shop.socialStats(tv), my: shop.myVote(c.visitor, tv), canDown: !!talked, blocked: shop.didBlock(c.visitor, tv), self: tv === c.visitor });
      return;
    }
    case 'vote': {
      // 프로필 카드 👍 좋아요 / 👎 별로예요 (별로예요는 한마디·수다톡을 나눈 사이만 — 모르는 사람 몰아 찍기 방지)
      const to = Number(msg.seat);
      const room = rooms[c.room];
      const v = Number(msg.v);
      if (c.seat == null || !Number.isInteger(to) || to === c.seat || !room || !room.seats[to]) return;
      if (now - (c.lastVote || 0) < 1500) return;
      const tv = room.seats[to].visitor;
      if (tv === c.visitor) return;
      if (v === -1 && !(room.talks && room.talks.has(pairKey(c.visitor, tv)))) return send(c.ws, { t: 'voteok', seat: to, error: '👎 별로예요는 한마디나 수다톡을 나눈 뒤에 남길 수 있어요' });
      c.lastVote = now;
      const r = shop.vote(c.visitor, tv, v);
      if (!r) return;
      bump(v === 1 ? 'likeup' : v === -1 ? 'likedown' : 'likeoff');
      send(c.ws, { t: 'voteok', seat: to, my: r.my, stats: shop.socialStats(tv) });
      return;
    }
    case 'block': {
      // 차단 / 차단 풀기: 서로 수다톡·한마디 건네기·하트가 막힘
      const to = Number(msg.seat);
      const room = rooms[c.room];
      if (c.seat == null || !Number.isInteger(to) || to === c.seat || !room || !room.seats[to]) return;
      const target = room.seats[to];
      const on = msg.on !== false;
      if (!shop.block(c.visitor, target.visitor, on)) return;
      if (on && c.talk && (c.talk.a === target || c.talk.b === target)) endTalk(c, 'left');
      bump(on ? 'block' : 'unblock');
      send(c.ws, { t: 'blockok', seat: to, on });
      return;
    }
    case 'report': {
      // 신고 (프로필 카드 ⋯): 사유를 남기고 자동으로 차단. 서로 다른 3명이 24시간 안에 신고하면 그 사람은 24시간 제한
      const to = Number(msg.seat);
      const room = rooms[c.room];
      if (c.seat == null || !Number.isInteger(to) || to === c.seat || !room || !room.seats[to]) return;
      if (now - (c.lastReport || 0) < 5000) return;
      c.lastReport = now;
      const target = room.seats[to];
      const why = typeof msg.why === 'string' ? msg.why.slice(0, 20) : '기타';
      const r = shop.report(c.visitor, target.visitor, why);
      if (!r) return;
      shop.block(c.visitor, target.visitor, true);
      if (c.talk && (c.talk.a === target || c.talk.b === target)) {
        reportTalk(c);
        endTalk(c, 'report');
      }
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.appendFileSync(path.join(DATA_DIR, 'reports.jsonl'), JSON.stringify({ at: new Date().toISOString(), kind: 'profile', why, reporter: c.visitor, reporterNick: c.nick || '', target: target.visitor, targetNick: target.nick || '', restricted: r.restricted }) + '\n');
      } catch (err) {
        console.error('신고 저장 실패:', err && err.message);
      }
      bump('report');
      send(c.ws, { t: 'reportok', seat: to });
      if (r.restricted) send(target.ws, { t: 'restricted', hours: 24 });
      return;
    }
    case 'profile': {
      // 내 프로필 사진 보여주기 · 내 계정 링크 (로그인한 사람만)
      if (!c.visitor) return;
      const r = shop.setProfile(c.visitor, { photoOn: msg.photoOn === true, link: typeof msg.link === 'string' ? msg.link : '' });
      send(c.ws, { t: 'profileok', error: r.error || null, wallet: r.wallet || null });
      return;
    }
    case 'hello': {
      if (c.helloed) return;
      c.helloed = true;
      if (typeof msg.visitor === 'string' && /^[a-z0-9]{8,40}$/i.test(msg.visitor)) c.visitor = msg.visitor;
      claimVisitor(c);
      countVisitor(c.visitor);
      return;
    }
    case 'stat': {
      // 승차권 발급·인증 카드 만들기 등. 한 연결에서 종류별로 최대 5번까지만 셉니다.
      if (!STAT_KINDS.includes(msg.k)) return;
      c.stats[msg.k] = (c.stats[msg.k] || 0) + 1;
      if (c.stats[msg.k] <= 5) bump(msg.k);
      return;
    }
    case 'leave':
      leaveRoom(c);
      return;
    case 'cheer': {
      if (c.seat == null || now - c.lastCheer < 600) return;
      c.lastCheer = now;
      const room = rooms[c.room];
      const ev = currentEventOf(room.key);
      if (ev) {
        counts.cheers[ev.key] = (counts.cheers[ev.key] || 0) + 1;
        countsDirty = true;
        bump('cheer');
      }
      if (c.seat <= PEOPLE_IN_SNAPSHOT) room.fx.push(['cheer', c.seat]);
      room.dirty = true;
      return;
    }
    case 'use': {
      // 유료 아이템 사용: 폭죽·후레쉬는 순간 효과, 촛불·큰 캠프파이어는 켜고 끄기
      const item = msg.item;
      if (!shop.SHOW_ITEMS.includes(item) || c.seat == null) return;
      if (!shop.hasItem(c.visitor, item)) {
        send(c.ws, { t: 'need', item });
        return;
      }
      const room = rooms[c.room];
      if (item === 'candle' || item === 'bigfire') {
        c.show[item] = msg.on !== false;
        room.dirty = true;
        return;
      }
      const gap = item === 'fireworks' ? 15000 : 2500;
      if (now - (c.lastUse[item] || 0) < gap) return;
      c.lastUse[item] = now;
      bump('item');
      if (c.seat <= PEOPLE_IN_SNAPSHOT || item === 'fireworks') room.fx.push([item, c.seat]);
      return;
    }
    case 'wish': {
      // 동전 1개를 던지고 정해진 소원 문구를 모두에게 띄움
      const i = Number(msg.i);
      if (c.seat == null || !Number.isInteger(i) || i < 0 || i >= shop.WISHES.length) return;
      if (now - c.lastWish < 3000) return;
      if (!shop.spendCoin(c.visitor)) {
        send(c.ws, { t: 'need', item: 'coins' });
        return;
      }
      c.lastWish = now;
      bump('wish');
      rooms[c.room].fx.push(['wish', c.seat, i]);
      send(c.ws, { t: 'wallet', wallet: shop.wallet(c.visitor) });
      return;
    }
    case 'move': {
      // 해변 걷기: 도착 지점만 받음 (0~1000 정수), 0.4초에 한 번
      const x = Math.round(Number(msg.x));
      const y = Math.round(Number(msg.y));
      if (c.seat == null || !(x >= 0 && x <= 1000 && y >= 0 && y <= 1000)) return;
      if (now - (c.lastMove || 0) < 400) return;
      c.lastMove = now;
      c.pos = [x, y];
      c.up = true; // 걸어가면 서 있음 (아래로 쓸면 앉음)
      rooms[c.room].dirty = true;
      return;
    }
    case 'sit': {
      if (c.seat == null || !c.up) return;
      c.up = false;
      rooms[c.room].dirty = true;
      return;
    }
    case 'wood': {
      // 장작 넣기: 모두의 장작이 모여 불을 키움, 2.5초에 한 번
      if (c.seat == null || now - (c.lastWood || 0) < 2500) return;
      c.lastWood = now;
      const room = rooms[c.room];
      const ev = currentEventOf(room.key);
      if (ev) {
        counts.wood[ev.key] = (counts.wood[ev.key] || 0) + 1;
        countsDirty = true;
      }
      bump('wood');
      room.fx.push(['wood', c.seat]);
      room.dirty = true;
      return;
    }
    case 'whisper': {
      // 가까이 온 사람에게 한마디: 정해진 문구, 두 사람에게만. 3초에 하나
      const to = Number(msg.seat);
      const i = Number(msg.i);
      const room = rooms[c.room];
      if (c.seat == null || !Number.isInteger(to) || to === c.seat || !room || !room.seats[to]) return;
      if (!Number.isInteger(i) || i < 0 || i >= shop.WHISPERS.length) return;
      if (now - (c.lastWhisper || 0) < 3000) return;
      c.lastWhisper = now;
      const target = room.seats[to];
      if (blocked(c, target)) return send(c.ws, { t: 'blocked' });
      room.talks = room.talks || new Map();
      room.talks.set(pairKey(c.visitor, target.visitor), now);
      bump('whisper');
      send(target.ws, { t: 'whisper', from: c.seat, i });
      send(c.ws, { t: 'whisper', from: c.seat, to, i, self: true });
      return;
    }
    case 'talkask': {
      // 수다톡 신청: 가까이 있는 사람에게, 10초에 한 번. 동전은 수락할 때 차감
      const to = Number(msg.seat);
      const room = rooms[c.room];
      if (c.seat == null || !Number.isInteger(to) || to === c.seat || !room || !room.seats[to]) return;
      if (now - (c.lastTalkAsk || 0) < 10000) return send(c.ws, { t: 'talkno', reason: 'wait' });
      const target = room.seats[to];
      if (target.visitor === c.visitor) return;
      if (shop.restricted(c.visitor)) return send(c.ws, { t: 'talkno', reason: 'restricted' });
      if (shop.wallet(c.visitor).coins < 1) return send(c.ws, { t: 'need', item: 'coins' });
      if (c.talk) return send(c.ws, { t: 'talkno', reason: 'busy-me' });
      if (target.talk || blocked(c, target)) return send(c.ws, { t: 'talkno', reason: 'busy' });
      c.lastTalkAsk = now;
      const id = talkSeq++;
      target.talkInvites = target.talkInvites || new Map();
      target.talkInvites.set(id, { from: c, at: now });
      send(target.ws, { t: 'talkask', id, from: c.seat, nick: c.nick || '', rep: shop.rep(c.visitor) });
      send(c.ws, { t: 'talkwait', to });
      return;
    }
    case 'talkans': {
      const inv = c.talkInvites && c.talkInvites.get(Number(msg.id));
      if (!inv) return;
      c.talkInvites.delete(Number(msg.id));
      const from = inv.from;
      const alive = clients.has(from) && from.room === c.room && from.seat != null && now - inv.at < 60000;
      if (msg.ok !== true || !alive) {
        if (alive) send(from.ws, { t: 'talkno', reason: 'later' });
        return;
      }
      if (c.talk || from.talk) return send(from.ws, { t: 'talkno', reason: 'busy' });
      if (!shop.spendCoin(from.visitor)) return send(from.ws, { t: 'need', item: 'coins' });
      send(from.ws, { t: 'wallet', wallet: shop.wallet(from.visitor) });
      const s = { a: from, b: c, lines: [], last: now };
      from.talk = s;
      c.talk = s;
      const room = rooms[c.room];
      room.talks = room.talks || new Map();
      room.talks.set(pairKey(c.visitor, from.visitor), now); // 수다 나눈 사이: 하트 가능
      bump('talk');
      send(from.ws, { t: 'talkopen', with: c.seat, nick: c.nick || '', rep: shop.rep(c.visitor) });
      send(c.ws, { t: 'talkopen', with: from.seat, nick: from.nick || '', rep: shop.rep(from.visitor) });
      return;
    }
    case 'talk': {
      // 대화: 0.7초에 하나, 80자. 두 사람에게만
      const s = c.talk;
      if (!s) return;
      if (now - (c.lastTalk || 0) < 700) return send(c.ws, { t: 'talkno', reason: 'fast' });
      const r = cleanChat(msg.text);
      if (r.error) return send(c.ws, { t: 'talkno', reason: 'text', error: r.error });
      c.lastTalk = now;
      s.last = now;
      s.lines.push([c === s.a ? 'a' : 'b', r.text, now]);
      if (s.lines.length > 60) s.lines.splice(0, s.lines.length - 60);
      const other = s.a === c ? s.b : s.a;
      send(c.ws, { t: 'talkmsg', text: r.text, me: true });
      send(other.ws, { t: 'talkmsg', text: r.text, me: false });
      return;
    }
    case 'talkend': {
      endTalk(c, 'left');
      return;
    }
    case 'rate': {
      // 끝난 수다톡 상대 평가: 좋아요 / 별로예요
      const r = c.rateable;
      if (!r || now > r.until || typeof msg.good !== 'boolean') return;
      c.rateable = null;
      const key = `${c.visitor}>${r.visitor}`;
      if (now - (rated.get(key) || 0) < 86400000) return;
      rated.set(key, now);
      shop.rate(r.visitor, msg.good);
      bump(msg.good ? 'rateup' : 'ratedown');
      send(c.ws, { t: 'talkrated', good: msg.good });
      return;
    }
    case 'talkreport': {
      // 신고: 최근 대화를 남기고, 서로 다시 신청 못 하게 차단한 뒤 닫음
      const s = c.talk;
      if (!s) return;
      const other = s.a === c ? s.b : s.a;
      reportTalk(c);
      if (!talkBlocks.has(c.visitor)) talkBlocks.set(c.visitor, new Set());
      talkBlocks.get(c.visitor).add(other.visitor);
      shop.block(c.visitor, other.visitor, true); // 프로필 신고와 같이 영구 차단 ("신고하면 자동으로 차단돼요")
      // 메모리용 임시 차단 명단은 오래된 것부터 정리 (영구 차단은 shop.block에 따로 저장됨)
      if (talkBlocks.size > 5000) talkBlocks.delete(talkBlocks.keys().next().value);
      shop.rate(other.visitor, false); // 신고는 별로예요 하나로 셈
      rated.set(`${c.visitor}>${other.visitor}`, now);
      endTalk(c, 'report');
      send(c.ws, { t: 'talkreported' });
      return;
    }
    case 'heart': {
      // 하트 선물: 같은 칸에 있는 사람을 누르면 거리와 상관없이 바로 (대화는 가까이 앉아야 가능)
      // (1.5초에 하나, 같은 사람에게는 10초에 하나)
      const to = Number(msg.seat);
      const room = rooms[c.room];
      if (c.seat == null || !Number.isInteger(to) || to === c.seat || !room || !room.seats[to]) return;
      if (now - (c.lastHeart || 0) < 1500) return;
      c.heartTo = c.heartTo || {};
      if (now - (c.heartTo[to] || 0) < 10000) return;
      const target = room.seats[to];
      if (target.visitor === c.visitor) return;
      if (blocked(c, target)) return send(c.ws, { t: 'blocked' });
      if (!shop.spendHeart(c.visitor)) {
        send(c.ws, { t: 'need', item: 'hearts' });
        return;
      }
      c.lastHeart = now;
      c.heartTo[to] = now;
      const total = shop.receiveHeart(target.visitor);
      bump('heart');
      room.fx.push(['heart', c.seat, to]);
      send(c.ws, { t: 'wallet', wallet: shop.wallet(c.visitor) });
      send(target.ws, { t: 'gotheart', total, wallet: shop.wallet(target.visitor) });
      return;
    }
    case 'say': {
      // 직접 쓴 한마디: 15자 이내, 기기당 10분에 한 번(같은 IP는 1시간에 20번까지), 욕설·연락처·링크 거름
      if (msg.text != null) {
        if (c.seat == null) return;
        if (now - (c.lastSay || 0) < 10000) return send(c.ws, { t: 'sayno', error: '한마디는 10초에 한 번 할 수 있어요' });
        const lastAt = customSayAt.get(c.visitor) || 0;
        if (now - lastAt < CUSTOM_GAP_MS) return send(c.ws, { t: 'sayno', wait: CUSTOM_GAP_MS - (now - lastAt) });
        const ipHits = (customSayIp.get(c.ip) || []).filter((t) => now - t < 3600e3);
        if (ipHits.length >= 20) return send(c.ws, { t: 'sayno', error: '잠시 후 다시 보내 주세요' });
        if (shop.restricted(c.visitor)) return send(c.ws, { t: 'sayno', error: '여러 분의 신고가 모여 하루 동안 직접 쓴 한마디를 쉬어요. 정해진 한마디는 쓸 수 있어요' });
        const r = cleanCustom(msg.text);
        if (r.error) return send(c.ws, { t: 'sayno', error: r.error });
        customSayAt.set(c.visitor, now);
        ipHits.push(now);
        customSayIp.set(c.ip, ipHits);
        c.lastSay = now;
        bump('say');
        send(c.ws, { t: 'sayok', next: now + CUSTOM_GAP_MS });
        rooms[c.room].fx.push(['say', c.seat, -1, shop.sayWeight(c.visitor), r.text]);
        return;
      }
      // 응원 한마디: 정해진 문구만, 10초에 한 번
      const i = Number(msg.i);
      if (c.seat == null || !Number.isInteger(i) || i < 0 || i >= shop.SAYINGS.length) return;
      if (now - (c.lastSay || 0) < 10000) return;
      c.lastSay = now;
      bump('say');
      rooms[c.room].fx.push(['say', c.seat, i, shop.sayWeight(c.visitor)]);
      return;
    }
    case 'ritual': {
      // 풍등(정동진) / 유리병 편지(정서진). 적은 글은 서버로 보내지 않습니다.
      if (c.seat == null || now - c.lastRitual < 8000) return;
      // 동전 1개를 쓰면 고른 소원 문구가 풍등·유리병 편지에 적혀 모두에게 보임
      const wi = Number(msg.i);
      const wishList = PLACES[c.room] && PLACES[c.room].kind === 'sunset' ? shop.LETTERS : shop.WISHES; // 해넘이 쪽은 그리운 이에게 편지
      const hasWish = msg.i != null && Number.isInteger(wi) && wi >= 0 && wi < wishList.length;
      if (hasWish && !shop.spendCoin(c.visitor)) {
        send(c.ws, { t: 'need', item: 'coins' });
        return;
      }
      c.lastRitual = now;
      bump('ritual');
      if (hasWish) {
        bump('wish');
        send(c.ws, { t: 'wallet', wallet: shop.wallet(c.visitor) });
        rooms[c.room].fx.push(['ritual', c.seat, wi]);
      } else if (c.seat <= PEOPLE_IN_SNAPSHOT) rooms[c.room].fx.push(['ritual', c.seat]);
      return;
    }
    default:
  }
}

// ---------- HTTP (정적 파일 + 상태 API) ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// POST 본문(JSON) 읽기 (최대 4KB)
function readJson(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (ch) => {
      if (data === null) return;
      data += ch;
      if (data.length > 4096) {
        data = null; // 너무 큼: 더 모으지 않고 413으로 답함
        resolve(null);
      }
    });
    req.on('end', () => {
      if (data === null) return;
      try {
        resolve(JSON.parse(data || '{}'));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}
function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
const postHits = new Map(); // IP별 분당 요청 수 제한
const buddyHits = new Map(); // 포근이 대화: IP별 5분에 몇 번
const BUDDY_PER_5MIN = Number(process.env.BUDDY_PER_5MIN || 20);
setInterval(() => buddyHits.clear(), 3600000).unref();
setInterval(() => postHits.clear(), 60000).unref();

// 메일 링크에 넣을 사이트 주소 (도메인을 연결하면 PUBLIC_URL 환경변수로 고정)
function publicOrigin(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  // Host는 Render가 이 서비스로 보낸 주소라 믿을 수 있음 (x-forwarded-host는 누구나 넣을 수 있어 쓰지 않음)
  const host = String(req.headers.host || 'localhost').split(',')[0].trim().toLowerCase();
  const safe = /^[a-z0-9.-]+(:\d{1,5})?$/.test(host) ? host : 'localhost';
  const proto = String(req.headers['x-forwarded-proto'] || '').startsWith('https') || safe.endsWith('.onrender.com') ? 'https' : 'http';
  return `${proto}://${safe}`;
}

// ---------- 쿠키페이: 결제창 결과와 결제 완료 통지 ----------
// 쿠키페이는 form 또는 JSON으로 보내므로 둘 다 읽음 (작은 크기만)
function readForm(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (ch) => {
      if (data === null) return;
      data += ch.toString('latin1'); // 한글이 EUC-KR로 올 수 있어 글자는 쓰지 않고 영문·숫자 항목만 씀
      if (data.length > 32768) {
        data = null;
        resolve({});
      }
    });
    req.on('end', () => {
      if (data === null) return;
      const t = data.trim();
      try {
        if (t.startsWith('{')) return resolve(JSON.parse(t));
      } catch {
        return resolve({});
      }
      resolve(Object.fromEntries(new URLSearchParams(t)));
    });
    req.on('error', () => resolve({}));
  });
}
// 결제창이 새 창이면 원래 창을 결과 화면으로 보내고 닫음, 같은 창이면 그대로 이동 (스크립트는 파일로: CSP)
function payResultPage(res, target) {
  const safe = target.replace(/[^\w\-./?=&%:]/g, '');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>결제 확인</title><body style="background:#16204a;color:#fdf3e1;font-family:sans-serif;text-align:center;padding-top:30vh"><p id="cp-go" data-to="${safe}">결제를 확인했어요. 잠시만요…</p><p><a style="color:#ffd98a" href="${safe}">돌아가기</a></p><script src="/js/cp-return.js"></script></body>`);
}
async function cookiepayReturn(req, res) {
  const f = await readForm(req);
  const fail = (msg) => payResultPage(res, `/?pay=fail&message=${encodeURIComponent(msg)}`);
  if (String(f.RESULTCODE) !== '0000' || !f.ENC_DATA) return fail('결제를 취소했거나 실패했어요');
  try {
    const d = await cpDecrypt(f.ENC_DATA);
    if (String(d.RESULTCODE ?? '0000') !== '0000') return fail('결제가 승인되지 않았어요');
    const r = await shop.cookieConfirm(d.ORDERNO, String(d.TID || ''));
    if (r.error) return fail(r.error);
    return payResultPage(res, `/?pay=success&cp=1&orderId=${encodeURIComponent(String(d.ORDERNO))}`);
  } catch (err) {
    console.error('[쿠키페이] 결과 처리 오류', err && err.message);
    return fail('결제 확인 중 오류가 났어요. 결제됐다면 잠시 뒤 자동으로 들어와요');
  }
}
// 퍼멘 서버가 인증_일반 통지를 받아 hd 주문을 이리로 넘겨 줌 (X-Relay-From/X-Relay-Key 헤더).
// Render에 COOKIEPAY_RELAY_KEY가 있으면 퍼멘이 넘긴 통지는 키가 맞을 때만 받음. 어느 쪽이든 지급 전에 paycert로 다시 확인함
function relayOk(req) {
  if (!req.headers['x-relay-from']) return true; // 쿠키페이가 직접 보낸 통지
  const want = String(process.env.COOKIEPAY_RELAY_KEY || '');
  if (!want) return true;
  const got = Buffer.from(String(req.headers['x-relay-key'] || ''));
  const w = Buffer.from(want);
  return got.length === w.length && crypto.timingSafeEqual(got, w);
}
async function cookiepayNoti(req, res) {
  const f = await readForm(req);
  if (!relayOk(req)) {
    console.error('[쿠키페이] 전달 키가 맞지 않는 통지 무시');
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
    return;
  }
  try {
    if (String(f.noti_type || '').toLowerCase() === 'cancel') shop.cookieCancelled(f.orderno || f.ORDERNO, f.tid || f.TID);
    else if (f.API_ID && String(f.API_ID) === cpApiId() && f.ORDERNO && f.TID) await shop.cookieConfirm(f.ORDERNO, String(f.TID));
  } catch (err) {
    console.error('[쿠키페이] 통지 처리 오류', err && err.message);
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('OK');
}

async function handleShop(req, res, url) {
  const route = url.pathname.slice('/api/shop'.length) || '/';
  if (req.method === 'GET' && route === '/') {
    const visitor = url.searchParams.get('visitor');
    return json(res, 200, { ...shop.shopPublicInfo(), firebase: webConfig(), wallet: shop.wallet(visitor) });
  }
  if (req.method === 'GET' && route === '/purchases') {
    return json(res, 200, { purchases: shop.purchases(url.searchParams.get('visitor')) });
  }
  if (req.method === 'GET' && route === '/cookiepay/order') {
    // 퍼멘 결제 허브용: 대기 중인 주문의 금액·상품명 (손님 정보 없음)
    const info = shop.cookieOrderInfo(url.searchParams.get('no'));
    return json(res, info ? 200 : 404, info || { error: '없는 주문' });
  }
  if (req.method === 'GET' && route === '/cookiepay/ping') {
    // 점검용: 이 서버에서 쿠키페이에 닿는지·연동키가 맞는지 (토큰만 받아 봄, 키·토큰은 보여 주지 않음)
    return json(res, 200, await cpPing());
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'POST만 가능해요' });
  if (route === '/cookiepay/return') return cookiepayReturn(req, res);
  if (route === '/cookiepay/noti') return cookiepayNoti(req, res);
  const ip = clientIp(req);
  const hits = (postHits.get(ip) || 0) + 1;
  postHits.set(ip, hits);
  if (hits > POST_LIMIT) return json(res, 429, { error: '잠시 후 다시 시도해 주세요' });
  if (shop.shopMode() === 'off') return json(res, 403, { error: '상점이 닫혀 있어요' });
  const body = await readJson(req);
  if (body === null) {
    res.writeHead(413, { 'Content-Type': MIME['.json'], Connection: 'close' });
    res.end(JSON.stringify({ error: '요청이 너무 커요' }));
    return;
  }
  if (typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { error: '잘못된 요청이에요' });
  let r;
  if (route === '/order') r = shop.createOrder(body.visitor, body.product, body.currency === 'USD' ? 'USD' : 'KRW');
  else if (route === '/paypal/create') r = await shop.paypalCreate(body.orderId);
  else if (route === '/login') r = await shop.loginStart(body.email, body.visitor, publicOrigin(req));
  else if (route === '/verify') r = shop.loginVerify(body.token, body.visitor);
  else if (route === '/firebase') {
    // 파이어베이스 로그인(구글·이메일 링크): ID 토큰을 확인한 뒤 기존 계정 잇기와 같은 길로
    const who = webConfig() ? await verifyFirebaseToken(body.idToken).catch(() => null) : null;
    r = who ? shop.loginVerify(shop.socialToken({ ...who, visitor: body.visitor }), body.visitor) : { error: '로그인을 확인하지 못했어요. 다시 시도해 주세요' };
  }
  else if (route === '/confirm') r = await shop.confirmOrder(body);
  else if (route === '/code') r = shop.recoveryCode(body.visitor);
  else if (route === '/restore') r = shop.restore(body.code);
  else if (route === '/review') r = reviewReward(body, ip);
  else return json(res, 404, { error: '없는 주소예요' });
  return json(res, r.error ? 400 : 200, r);
}

// 보안 헤더: 다른 사이트에 끼워 넣기·내용 추측·주소 새기 막기, 불러올 수 있는 곳을 정해 둠
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://sandbox.cookiepayments.com https://www.cookiepayments.com https://code.jquery.com https://www.gstatic.com https://apis.google.com https://js.tosspayments.com https://www.paypal.com https://*.paypal.com https://maps.googleapis.com https://maps.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
  "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "connect-src 'self' ws: wss: https://sandbox.cookiepayments.com https://www.cookiepayments.com https://*.paypal.com https://*.tosspayments.com https://maps.googleapis.com https://*.googleapis.com https://maps.gstatic.com https://www.gstatic.com",
  "worker-src 'self' blob:",
  "frame-src https://sandbox.cookiepayments.com https://www.cookiepayments.com https://*.paypal.com https://*.tosspayments.com https://*.firebaseapp.com https://accounts.google.com https://apis.google.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://sandbox.cookiepayments.com https://www.cookiepayments.com",
  "object-src 'none'",
].join('; ');
// 결제 전용 페이지(/pay.html): 쿠키페이가 돌려주는 결제창 HTML에 인라인 스크립트와 여러 PG 주소가 들어 있어
// 이 페이지만 넓게 허용 (손님이 쓴 글 같은 남의 내용이 전혀 없는 페이지라 안전)
const PAY_CSP = [
  "default-src 'self' https:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https:",
  "frame-src https:",
  "child-src https:",
  "form-action 'self' https:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');
function securityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), accelerometer=(self), gyroscope=(self)');
  res.setHeader('Content-Security-Policy', String(req.url || '').split('?')[0] === '/pay.html' ? PAY_CSP : CSP);
  if (String(req.headers['x-forwarded-proto'] || '').startsWith('https')) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
}

const server = http.createServer((req, res) => {
  try {
    route(req, res);
  } catch (err) {
    console.error('요청 처리 오류:', err && err.message);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

function route(req, res) {
  securityHeaders(req, res);
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }
  if (url.pathname.startsWith('/api/shop')) {
    handleShop(req, res, url).catch(() => json(res, 500, { error: '서버 오류' }));
    return;
  }
  // 소셜 간편 로그인: /auth/kakao/start?visitor=… → 각 회사 로그인 → /auth/kakao/callback → /?login=토큰
  const am = url.pathname.match(/^\/auth\/(kakao|google|naver)\/(start|callback)$/);
  if (am) {
    const origin = publicOrigin(req);
    const go = (loc) => {
      res.writeHead(302, { Location: loc, 'Cache-Control': 'no-store' });
      res.end();
    };
    if (am[2] === 'start') {
      const to = shop.oauthStart(am[1], url.searchParams.get('visitor'), origin);
      return go(to || '/?loginerr=1');
    }
    shop
      .oauthCallback(am[1], url.searchParams.get('code'), url.searchParams.get('state'), origin)
      .then((token) => go(token ? `/?login=${token}` : '/?loginerr=1'))
      .catch((e) => {
        // 원인만 남김 (키·코드 값은 남기지 않음)
        const why = url.searchParams.get('error') || String((e && e.message) || 'fail').replace(/[^\w:-]/g, '').slice(0, 40);
        console.warn(`[로그인 실패] ${am[1]} ${why}`);
        go(`/?loginerr=${encodeURIComponent(`${am[1]}:${why}`)}`);
      });
    return;
  }
  // AI 상담친구 포근이 (대화는 저장하지 않음)
  // 포근이와 이야기 더 하기 (소원 동전 1개)
  if (url.pathname === '/api/buddy/more' || url.pathname === '/api/buddy/left') {
    if (!buddyEnabled()) return json(res, 404, { error: '없는 주소예요' });
    if (req.method !== 'POST') return json(res, 405, { error: 'POST만 가능해요' });
    readJson(req)
      .then((body) => {
        const v = body && body.visitor;
        if (url.pathname.endsWith('/left')) return json(res, 200, buddyLeft(v));
        const r = buddyMore(v, (x) => shop.spendCoin(x));
        if (r.ok) shop.saveShop(true);
        return json(res, r.error ? 400 : 200, { ...r, wallet: r.ok ? shop.wallet(v) : undefined });
      })
      .catch(() => json(res, 500, { error: '서버 오류' }));
    return;
  }
  if (url.pathname === '/api/buddy') {
    if (!buddyEnabled()) return json(res, 404, { error: '없는 주소예요' });
    if (req.method !== 'POST') return json(res, 405, { error: 'POST만 가능해요' });
    const ip = clientIp(req);
    const now = Date.now();
    const hb = (buddyHits.get(ip) || []).filter((t) => now - t < 300000);
    if (hb.length >= BUDDY_PER_5MIN) return json(res, 429, { error: '포근이가 잠깐 숨 고르는 중이에요. 조금 뒤에 다시 말 걸어 주세요' });
    hb.push(now);
    buddyHits.set(ip, hb);
    readJson(req)
      .then((body) => {
        if (!body || typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { error: '잘못된 요청이에요' });
        return buddyReply(body).then((r) => json(res, r.error ? 400 : 200, r));
      })
      .catch(() => json(res, 500, { error: '서버 오류' }));
    return;
  }
  // 잠금화면 알림 (해돋이·해넘이 10분 전)
  if (url.pathname.startsWith('/api/push/')) {
    const r2 = url.pathname.slice('/api/push/'.length);
    if (req.method === 'GET' && r2 === 'key') return json(res, 200, { key: push.publicKey(), lead: push.LEAD_MIN });
    if (req.method !== 'POST' || !['subscribe', 'unsubscribe'].includes(r2)) return json(res, 404, { error: '없는 주소예요' });
    const ip = clientIp(req);
    const hits = (postHits.get(ip) || 0) + 1;
    postHits.set(ip, hits);
    if (hits > POST_LIMIT) return json(res, 429, { error: '잠시 후 다시 시도해 주세요' });
    readJson(req)
      .then((body) => {
        if (!body || typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { error: '잘못된 요청이에요' });
        const r = r2 === 'subscribe' ? push.subscribe(body) : push.unsubscribe(body);
        json(res, r.error ? 400 : 200, r);
      })
      .catch(() => json(res, 500, { error: '서버 오류' }));
    return;
  }
  if (url.pathname === '/api/feedback') {
    if (req.method === 'POST') {
      const ip = clientIp(req);
      readJson(req)
        .then((body) => {
          if (body === null) return json(res, 413, { error: '글이 너무 길어요' });
          if (typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { error: '잘못된 요청이에요' });
          const r = saveFeedback(body, ip);
          json(res, r.error ? 400 : 200, r);
        })
        .catch(() => json(res, 500, { error: '서버 오류' }));
      return;
    }
    // 운영자만: ADMIN_KEY가 맞아야 글 목록을 보여 줌
    const key = String(url.searchParams.get('key') || '');
    const admin = process.env.ADMIN_KEY || '';
    const ok = admin.length >= 8 && key.length === admin.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(admin));
    if (!ok) return json(res, 404, { error: '없는 주소예요' });
    return json(res, 200, { summary: counts.feedback || { n: 0, sum: 0, rated: 0 }, items: readFeedback(200) });
  }
  if (url.pathname === '/api/config') {
    // 화면에서 쓰는 공개 설정 (구글 지도 키는 브라우저용이라 공개돼도 되고, 구글 콘솔에서 사이트 주소로 제한함)
    return json(res, 200, { mapsKey: process.env.GOOGLE_MAPS_KEY || null, cloud: cloudStatus(), buddy: buddyEnabled() ? { name: BUDDY_NAME, ai: buddyAI(), free: FREE_TOKENS, coin: COIN_TOKENS, today: buddyUsage() } : null });
  }
  if (url.pathname === '/api/status') {
    const body = Object.fromEntries(
      Object.values(rooms).map((r) => {
        const s = roomSnapshot(r);
        return [r.key, { seated: s.seated, waiting: s.waiting, cheers: s.cheers, witnesses: s.witnesses }];
      }),
    );
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ online: clients.size, seats: SEATS, rooms: body }));
    return;
  }
  if (url.pathname === '/api/weather') {
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'public, max-age=60' });
    res.end(JSON.stringify(weatherStatus()));
    return;
  }
  if (url.pathname === '/api/stats') {
    const days = Object.keys(counts.daily).sort().reverse().slice(0, 30);
    const total = { visitors: 0, ticket: 0, card: 0, save: 0, preview: 0, cheer: 0, ritual: 0, peak: 0 };
    for (const k of Object.keys(counts.daily)) {
      const d = counts.daily[k];
      for (const f of Object.keys(total)) total[f] = f === 'peak' ? Math.max(total.peak, d.peak || 0) : total[f] + (d[f] || 0);
    }
    const live = Object.fromEntries(
      Object.values(rooms).map((r) => {
        const sn = roomSnapshot(r, false);
        return [r.key, { seated: sn.seated, waiting: sn.waiting, eventKey: sn.eventKey, cheers: sn.cheers, witnesses: sn.witnesses }];
      }),
    );
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    const fb = counts.feedback || { n: 0, sum: 0, rated: 0 };
    res.end(JSON.stringify({ now: new Date().toISOString(), online: clients.size, seats: SEATS, live, total, shop: shop.shopStats(), push: push.pushCount(), feedback: { count: fb.n, stars: fb.rated ? Math.round((fb.sum / fb.rated) * 10) / 10 : null, rated: fb.rated }, days: days.map((k) => ({ date: k, ...counts.daily[k] })) }));
    return;
  }
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }

  let rel;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('잘못된 주소예요');
    return;
  }
  if (rel.includes('\0')) {
    res.writeHead(400);
    res.end();
    return;
  }
  if (rel.endsWith('/')) rel += 'index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  // 음원은 부분 요청(Range)을 지원해야 아이폰에서 재생됨
  const ext0 = path.extname(filePath);
  if (ext0 === '.m4a' || ext0 === '.mp3') {
    fs.stat(filePath, (err, st) => {
      if (err) {
        res.writeHead(404);
        res.end();
        return;
      }
      const type = MIME[ext0];
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      if (m) {
        const start = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2]));
        const end = m[1] && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
        if (start >= st.size || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
          res.end();
          return;
        }
        res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'public, max-age=86400' });
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': st.size, 'Cache-Control': 'public, max-age=86400' });
        fs.createReadStream(filePath).pipe(res);
      }
    });
    return;
  }
  // 글자 파일: 압축(br/gzip)해서 보내고, 바뀌지 않았으면 304로 본문 없이 (무료 서버 전송량 절약)
  fs.stat(filePath, (serr, st) => {
    if (serr || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('찾을 수 없습니다');
      return;
    }
    const ext = path.extname(filePath);
    const isIndex = filePath.endsWith('index.html');
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0];
    const host = String(req.headers.host || '').replace(/[^a-zA-Z0-9.:-]/g, '');
    const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}${isIndex ? '-' + crypto.createHash('sha1').update(proto + host).digest('hex').slice(0, 6) : ''}"`;
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      // 고칠 때마다 바로 반영되도록 항상 새로 확인 (이미지만 잠시 보관). 확인은 304라 거의 공짜
      'Cache-Control': ['.png', '.svg', '.ico'].includes(ext) ? 'public, max-age=300' : 'no-cache',
      ETag: etag,
      Vary: 'Accept-Encoding',
    };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    const key = filePath + '|' + etag;
    let c = staticCache.get(key);
    if (!c) {
      let data;
      try {
        data = fs.readFileSync(filePath);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('찾을 수 없습니다');
        return;
      }
      if (isIndex && host) data = Buffer.from(String(data).replace('content="og.png"', `content="${proto}://${host}/og.png"`));
      c = { raw: data };
      if (TEXT_EXT.has(ext) && data.length > 1024) {
        c.br = zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
        c.gz = zlib.gzipSync(data, { level: 9 });
      }
      if (staticCache.size > 300) staticCache.clear();
      staticCache.set(key, c);
    }
    const ae = String(req.headers['accept-encoding'] || '');
    let body = c.raw;
    if (c.br && /\bbr\b/.test(ae)) (body = c.br), (headers['Content-Encoding'] = 'br');
    else if (c.gz && /\bgzip\b/.test(ae)) (body = c.gz), (headers['Content-Encoding'] = 'gzip');
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}
const TEXT_EXT = new Set(['.js', '.css', '.html', '.json', '.svg', '.webmanifest', '.txt', '.mjs']);
const staticCache = new Map(); // 압축해 둔 파일 (파일이 바뀌면 ETag가 달라져 새로 만듦)


// 아주 느리게 보내며 연결을 붙잡는 요청 막기 (헤더 15초, 전체 30초)
server.headersTimeout = 15000;
server.requestTimeout = 30000;
server.keepAliveTimeout = 65000; // Render 앞단보다 길게 (끊김 방지)

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });

wss.on('connection', (ws, req) => {
  const ip = clientIp(req);
  if (clients.size >= MAX_CLIENTS || (perIp.get(ip) || 0) >= MAX_PER_IP) {
    send(ws, { t: 'full' });
    ws.close();
    return;
  }
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  const c = {
    id: nextId++,
    ws,
    ip,
    visitor: 'anon' + Math.random().toString(36).slice(2, 12),
    room: null,
    seat: null,
    queued: false,
    char: CHARS[0],
    color: 0,
    lastCheer: 0,
    lastRitual: 0,
    alive: true,
    helloed: false,
    stats: {},
    show: { candle: true, bigfire: true },
    lastUse: {},
    lastWish: 0,
  };
  clients.add(c);
  notePeak();
  send(ws, { t: 'welcome', id: c.id, seats: SEATS, version: VERSION });

  ws.on('pong', () => {
    c.alive = true;
  });
  let burst = 0;
  let burstAt = Date.now();
  let strikes = 0;
  ws.on('message', (raw) => {
    const t = Date.now();
    if (t - burstAt > 1000) {
      strikes = burst > 20 ? strikes + 1 : 0;
      burst = 0;
      burstAt = t;
      if (strikes >= 3) {
        ws.close(1008, 'too many messages');
        return;
      }
    }
    if (++burst > 40) return; // 1초에 40개 넘는 건 버림
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string' || msg.t.length > 20) return;
    try {
      handle(c, msg);
    } catch (err) {
      console.error('메시지 처리 오류:', msg.t, err && err.message);
    }
  });
  ws.on('close', () => {
    endTalk(c, 'left');
    leaveRoom(c);
    clients.delete(c);
    const n = (perIp.get(ip) || 1) - 1;
    if (n <= 0) perIp.delete(ip);
    else perIp.set(ip, n);
  });
});

// 20분 동안 말이 없는 수다톡은 닫고, 1분 지난 신청은 지움
setInterval(() => {
  const now = Date.now();
  for (const c of clients) {
    if (c.talk && c.talk.a === c && now - c.talk.last > TALK_IDLE_MS) endTalk(c, 'idle');
    if (c.talkInvites) for (const [id, v] of c.talkInvites) if (now - v.at > 60000) c.talkInvites.delete(id);
  }
  for (const [k, t] of rated) if (now - t > 86400000) rated.delete(k);
  for (const [k, s] of stays) if (now - s.at > 86400000) stays.delete(k);
  for (const [k, t] of feedbackLast) if (now - t > 3600000) feedbackLast.delete(k);
  for (const [k, v] of feedbackHits) if (!v.some((t) => now - t < 86400000)) feedbackHits.delete(k);
  for (const [k, v] of reviewIp) if (!v.some((t) => now - t < 86400000)) reviewIp.delete(k);
}, 30 * 1000).unref();

// 한마디 나눈 짝 기록은 30분 지나면 지움 (오래 켜 둬도 쌓이지 않게)
setInterval(() => {
  const now = Date.now();
  for (const room of Object.values(rooms)) {
    if (!room.talks) continue;
    for (const [k, t] of room.talks) if (now - t > TALK_MS) room.talks.delete(k);
  }
}, 5 * 60 * 1000).unref();

// 응답 없는 연결 정리
setInterval(() => {
  for (const c of clients) {
    if (!c.alive) {
      c.ws.terminate();
      continue;
    }
    c.alive = false;
    c.ws.ping();
  }
}, 30000).unref();

function shutdown() {
  countsDirty = true;
  saveCounts();
  push.savePush();
  saveBuddy();
  shop.saveShop(true);
  // 파이어베이스에 마지막으로 올린 뒤 끔 (최대 8초)
  Promise.race([cloudSync(), new Promise((r) => setTimeout(r, 8000))]).finally(() => process.exit(0));
}
process.on('unhandledRejection', (err) => console.error('처리되지 않은 오류:', err && err.message));
process.on('uncaughtException', (err) => {
  console.error('예상 못 한 오류, 저장 후 재시작:', err && err.stack);
  try {
    countsDirty = true;
    saveCounts();
    shop.saveShop(true);
    push.savePush();
  } catch {
    /* 저장 실패 */
  }
  process.exit(1);
});
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

startWeather();
shop.initShop(DATA_DIR);
push.initPush(DATA_DIR);
initBuddy(DATA_DIR);

// 1분마다: 해돋이·해넘이 10분 전이면 알림 신청한 손님에게 잠금화면 알림
function pushMessage(place, ev) {
  const p = PLACES[place];
  const title = ev.special ? `✨ ${ev.special} ${push.LEAD_MIN}분 전` : `${place === 'east' ? '🌅' : '🌇'} ${p.name} ${p.eventName} ${push.LEAD_MIN}분 전`;
  return { title, body: '이불 밖은 추우니까, 이불특급열차 출발합니데이! 눌러서 바로 탑승', url: `/?go=${place}`, tag: ev.key };
}
let pushBusy = false;
setInterval(() => {
  if (pushBusy) return;
  pushBusy = true;
  const now = new Date();
  const events = Object.fromEntries(push.PUSH_PLACES.map((p) => [p, nextEventAt(p, now)]));
  push
    .tick(events, now, { subject: process.env.PUBLIC_URL || 'https://theblanketexpress.com', message: pushMessage })
    .then((n) => n && console.log(`잠금화면 알림 ${n}건 보냄`))
    .catch((err) => console.error('알림 보내기 오류:', err && err.message))
    .finally(() => {
      pushBusy = false;
      push.savePush();
    });
}, 60000).unref();
setInterval(() => (push.savePush(), saveBuddy()), 30000).unref();

server.listen(PORT, () => {
  console.log(`방구석 해돋이호 운행 시작: http://localhost:${PORT}  (방마다 좌석 ${SEATS}석)`);
});
