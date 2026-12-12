// 이불 밖은 추우니까 (방구석 해돋이호) - 화면 흐름과 상호작용

import {
  PLACES,
  HORIZON_ELEVATION,
  EVENT_AFTERGLOW_MS,
  currentEvent,
  nextEventAt,
  formatHM,
  formatCountdown,
  solarPosition,
} from './sun.js';
import { Scene, FUEL_SECONDS } from './scene.js';
import { TrainIntro } from './train.js';
import { renderRouteMap, REGIONS, PLANNED, km, travelMode, MODE_ICON } from './routemap.js';
import { loadGoogleMaps, renderGoogleRoute } from './googlemap.js';
import { CHAR_LIST, BLANKETS, HAIRS, PETS, renderPortrait, renderPetPortrait } from './characters.js';
import { Net } from './net.js';
import { makeTicket, makeProofCard, makeHomeCard, downloadCanvas, shareImage, siteHost } from './cards.js';
import { todayLine, loadDays, recordDay, dayStats } from './daily.js';
import { t, tOr, getLang, setLang, applyI18n, startAutoTranslate, LANGS, L } from './i18n.js';
import { COUNTRIES, DESTINATIONS } from './countries.js';
import { Ambience } from './ambience.js';
import { Music } from './music.js';
import { setupBuddy } from './buddy.js';
import { startPoster } from './poster.js';
import { startAds } from './billboard.js';
import { preloadFirebase, googleLogin, sendEmailLink, isEmailLinkUrl, finishEmailLink } from './fblogin.js';
import { isIOS, isStandalone, pushSupported, canInstall, promptInstall, setAlerts, resyncAlerts } from './notify.js';

const $ = (id) => document.getElementById(id);

// ---------- 시계 ----------
// 주소 뒤에 ?t=2026-12-31T23:50:00+09:00 를 붙이면 그 시각부터 흐르는 것처럼 시험해 볼 수 있습니다.
const params = new URLSearchParams(location.search);
const clockOffset = (() => {
  const t = params.get('t');
  if (!t) return 0;
  const ms = Date.parse(t);
  return Number.isNaN(ms) ? 0 : ms - Date.now();
})();
// ?speed=60 을 붙이면 시계가 60배 빠르게 흐릅니다 (홍보 영상·시험용 타임랩스).
const clock = {
  anchorReal: Date.now(),
  anchorScene: Date.now() + clockOffset,
  speed: Math.min(600, Math.max(1, Number(params.get('speed')) || 1)),
};
const realNow = () => new Date(clock.anchorScene + (Date.now() - clock.anchorReal) * clock.speed);
// 시험·영상 촬영용: 장면 시각과 배속을 바꿉니다. (사용자 화면에는 영향 없음)
function setClock(sceneMs, speed = 1) {
  clock.anchorReal = Date.now();
  clock.anchorScene = sceneMs;
  clock.speed = Math.min(600, Math.max(1, speed));
  state.lastElev = null;
}

// ---------- 상태 ----------
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('haedoti.' + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('haedoti.' + k, JSON.stringify(v));
    } catch {
      /* 저장 불가 환경 */
    }
  },
};

const state = {
  screen: 'home',
  profile: { name: store.get('name', ''), char: store.get('char', 'blanket'), color: store.get('color', 0), hair: store.get('hair', 0), pet: store.get('pet', 0), petName: store.get('petName', ''), tag: store.get('tag', true), trip: store.get('trip', 'round') },
  placeMode: 'auto', // auto | east | west
  event: null,
  netStatus: 'connecting',
  room: null,
  seat: null,
  queuePos: null,
  wish: '',
  preview: null, // { start: performance.now(), from: Date, speed }
  lastElev: null,
  celebratedKey: null,
};

// 예전 캐릭터(동물)를 고른 적이 있으면 새 캐릭터로 바꿉니다.
if (!CHAR_LIST.some((c) => c.key === state.profile.char)) state.profile.char = CHAR_LIST[0].key;
state.profile.color = Math.abs(Number(state.profile.color) || 0) % 8;

const scene = new Scene($('scene'));
scene.showTags = store.get('showTags', true);
const ambience = new Ambience();
const music = new Music();

// ---------- 서버 ----------
const net = new Net({
  onStatus(s) {
    state.netStatus = s;
    if (s === 'replaced') toast('🪟 다른 창에서 이어서 타고 있어요. 이 창으로 돌아오면 다시 이어져요');
    if (s !== 'online') {
      scene.people = [];
      scene.labels.clear();
      state.room = null;
    }
    updateOnlineLabels();
  },
  onRoom(m) {
    if (!state.event || m.room !== state.event.place) return;
    state.room = m;
    if (m.people.length || !m.seated) {
      scene.people = m.people
        .filter(([seat]) => seat !== state.seat)
        .map(([seat, code, flags = 0, px, py, up = 0]) => ({ seat, flags, up: !!up, pos: px != null ? [px, py] : null, pet: Math.floor(code / 384), hair: Math.floor((code % 384) / 64), char: CHAR_LIST[Math.floor((code % 64) / 8)]?.key || CHAR_LIST[0].key, color: code % 8 }));
    }
    updateOnlineLabels();
  },
  onSeat(seat) {
    state.seat = seat;
    state.queuePos = null;
    scene.selfSeat = seat;
    scene.selfStanding = false;
    $('queue').hidden = true;
    // 켜 둔 아이템 상태를 서버에 알림 (다른 사람 화면에 촛불이 보이도록)
    if (typeof owned === 'function') for (const k of ['candle', 'bigfire']) if (owned(k)) net.use(k, itemShow[k]);
    if (state.screen === 'ride') toast(state.wasQueued ? '🎫 승차권이 나왔어요! 자리에 앉았어요 ☺️' : '자리에 앉았어요. 함께 해를 기다려요 ☺️');
    state.wasQueued = false;
  },
  onQueue(pos) {
    state.queuePos = pos;
    state.wasQueued = true;
    state.seat = null;
    scene.selfSeat = null;
    scene.selfStanding = true;
    $('queue-pos').textContent = pos.toLocaleString('ko-KR');
    $('queue').hidden = state.screen !== 'ride';
  },
  onNewVersion() {
    // 새 버전 배포: 잠시 알린 뒤 새로 고침, 탑승 중이었다면 자동으로 다시 탑승
    toast('새 버전으로 바뀌어요 ✨');
    try {
      if (state.screen === 'ride') sessionStorage.setItem('haedoti.autoboard', '1');
    } catch {
      /* 저장 불가 */
    }
    setTimeout(() => location.reload(), 2500);
  },
  onWallet(w) {
    setWallet(w);
  },
  onSocial(m) {
    onSocialMsg(m);
  },
  onProfile(m) {
    if (m.error) return toast(`🙂 ${m.error}`);
    setWallet(m.wallet);
    toast('🙂 프로필 카드를 바꿨어요');
  },
  onWho(m) {
    const t = document.querySelector(`#person-menu .pm-nick[data-seat="${m.seat}"]`);
    if (t) t.textContent = (m.nick ? `🙂 ${m.nick}` : '🙂 이름 없는 여행자') + repText(m.rep, true);
    fillProfile(m);
  },
  onNickOk(m) {
    if (m.error) return toast(m.error);
    toast(m.nick ? `🙂 별명을 "${m.nick}"(으)로 바꿨어요` : '🙂 별명을 지웠어요');
  },
  onTalk(m) {
    onTalkMsg(m);
  },
  onLabels(map, full) {
    if (full) scene.labels.clear();
    for (const [k, v] of Object.entries(map)) {
      const seat = Number(k);
      if (Array.isArray(v) && seat !== state.seat) scene.labels.set(seat, [String(v[0] || '').slice(0, 10), String(v[1] || '').slice(0, 8)]);
      else scene.labels.delete(seat);
    }
  },
  onWhisper(m) {
    const text = shopInfo && shopInfo.whispers[m.i];
    if (!text) return;
    if (m.self) {
      talked.set(m.to, Date.now());
      scene.bubbleAt(scene.mySlot, text, true);
      return;
    }
    talked.set(m.from, Date.now());
    const slot = scene.slotForSeat(m.from);
    scene.bubbleAt(slot, text);
    toast(`💬 누군가 말을 건넸어요: "${text}" · 그 사람을 눌러 답해 보세요`);
  },
  onSayResult(m) {
    if (m.t === 'sayok') {
      customNext = m.next ? Date.now() + (m.next - Date.now()) : Date.now() + CUSTOM_GAP;
      store.set('customNext', customNext);
      return;
    }
    // 거절되면 화면에 띄운 내 말 지우고 이유 안내
    document.querySelectorAll('.say.me.pending').forEach((el) => el.remove());
    if (m.wait) {
      customNext = Date.now() + m.wait;
      store.set('customNext', customNext);
    } else customNext = 0;
    toast(m.error ? `💬 ${m.error}` : `💬 직접 쓴 한마디는 10분에 한 번이에요 (${fmtWait(customNext - Date.now())} 남음)`);
    renderCustomRow();
  },
  onGotHeart(m) {
    setWallet(m.wallet);
    toast(`❤️ 하트를 선물 받았어요 (모두 ${m.total.toLocaleString('ko-KR')}개)`);
  },
  onNeed(item) {
    if (item === 'talk') return toast('💬 먼저 한마디 건네 보세요. 이야기를 나눈 사이에만 하트를 줄 수 있어요');
    item === 'coins' ? openShop('소원 동전이 부족해요. 충전해 주세요', 'coins') : openShop('이 아이템은 기간이 끝났어요', 'items', item);
  },
  onFx(list) {
    for (const [kind, seat, extra] of list) {
      const isMe = seat === state.seat;
      if (isMe) continue; // 내 효과는 누르는 순간 바로 그립니다
      const slot = scene.slotForSeat(seat);
      // 폭죽과 소원은 보이지 않는 자리에서 보내도 하늘에는 보임
      if (kind === 'fireworks') {
        scene.fireworksFrom(slot ? slot.x : scene.W * (0.2 + Math.random() * 0.6));
        continue;
      }
      if (kind === 'heart') {
        scene.heartFrom(slot, scene.slotForSeat(extra), extra === state.seat);
        continue;
      }
      if (kind === 'wood') {
        scene.throwWood(slot);
        continue;
      }
      if (kind === 'say') {
        const f = list.find((x) => x[0] === 'say' && x[1] === seat && x[2] === extra);
        const text = extra === -1 ? f && f[4] : shopInfo && shopInfo.sayings[extra];
        if (text && seat !== state.seat && !blockedSeats.has(seat)) showSay(text, false, (f && f[3]) || 1);
        continue;
      }
      if (kind === 'wish') {
        const text = shopInfo && shopInfo.wishes[extra];
        if (text) scene.wishFrom(slot || scene.slots[Math.floor(Math.random() * Math.min(40, scene.slots.length))], text);
        continue;
      }
      if (!slot) continue;
      if (kind === 'cheer') {
        scene.cheerAt(slot);
        ambience.cheer(1, 0.35); // 다른 사람의 와!는 작게
      }
      else if (kind === 'ritual') scene.ritualAt(slot, false, extra != null && shopInfo ? ritualList()[extra] : null);
      else if (kind === 'flash') scene.flashAt(slot);
    }
  },
});
net.connect();

// ---------- 실제 날씨 (기상청) ----------
// 시험용: 주소 뒤에 ?wx=4,3,-2 (하늘 1맑음/3구름많음/4흐림, 강수 0없음/1비/3눈, 기온)
const weather = { data: null };
const wxParam = params.get('wx');
function applyWeather() {
  let w = null;
  if (wxParam) {
    const [sky, pty, temp, wind] = wxParam.split(',').map(Number); // ?wx=하늘,강수,기온,풍속 (시험용)
    const label = { 1: '비', 2: '비/눈', 3: '눈', 5: '빗방울', 7: '눈날림' }[pty] || { 1: '맑음', 3: '구름많음', 4: '흐림' }[sky] || '';
    w = { sky: sky || 1, pty: pty || 0, temp: Number.isFinite(temp) ? temp : null, wind: Number.isFinite(wind) ? wind : null, label };
  } else if (weather.data && weather.data.available && state.event) {
    w = weather.data[state.event.place];
  }
  scene.weather = w;
  if (w && w.wind != null) ambience.setWind(w.wind);
  const el = $('hud-weather');
  if (w) {
    const night = scene.sunInfo().elevation < -3;
    const icon = w.pty ? ([3, 7].includes(w.pty) ? '❄️' : '🌧️') : { 1: night ? '🌙' : '☀️', 3: night ? '☁️' : '⛅', 4: '☁️' }[w.sky] || '';
    el.textContent = `${icon} ${w.label}${w.temp != null ? ` ${Math.round(w.temp)}°C` : ''}`;
    el.title = '기상청 초단기예보 기준 실제 날씨';
    el.hidden = false;
  } else el.hidden = true;
}
async function loadWeather() {
  try {
    const r = await fetch('api/weather', { cache: 'no-store' });
    if (r.ok) weather.data = await r.json();
  } catch {
    /* 서버 없음 (정적 호스팅) */
  }
  applyWeather();
}
if (location.protocol !== 'file:') {
  loadWeather();
  setInterval(loadWeather, 10 * 60 * 1000);
}

// ---------- 이벤트(장소) 결정 ----------
function pickEvent(now) {
  if (state.placeMode === 'auto') return currentEvent(now);
  return destEvent(state.placeMode, now) || currentEvent(now);
}

// ---------- 매표소: 행선지 승차권 (나라·장소가 늘면 한 줄씩 추가) ----------
// 행선지 목록과 나라 정보는 countries.js에서 (나라·장소가 늘면 그 파일만 고치면 됨)
const DESTS = DESTINATIONS.filter((k) => PLACES[k]).map((k) => ({ key: k, country: PLACES[k].country }));
const placeName = (key) => PLACES[key].names?.[getLang()] ?? tOr(`place.${key}`, PLACES[key].name);
// 그 장소의 지금 진행 중이거나 다음 해돋이·해넘이
function destEvent(key, now) {
  const cur = currentEvent(now);
  return cur && cur.place === key ? cur : nextEventAt(key, now);
}
function destText(key, now) {
  const ev = destEvent(key, now);
  if (!ev) return null;
  const kind = PLACES[key].kind;
  const diff = ev.time.getTime() - now.getTime();
  if (diff > 0) return { ev, kind, label: t(`dest.until.${kind}`), count: formatCountdown(diff) };
  const mins = Math.floor(-diff / 60000);
  return { ev, kind, label: t(`dest.done.${kind}`), count: mins < 1 ? t('dest.justnow') : t('dest.ago', { m: mins }) };
}
// ---------- AI 친구 포근이 ----------
let buddy = null;
function initBuddy(info) {
  if (!info || buddy) return;
  buddy = setupBuddy({
    scene,
    state,
    store,
    toast,
    $,
    info,
    visitor: () => net.visitor,
    // 포근이 옆으로 걸어가기 (서 있을 수 없는 때는 false)
    walkTo: (pos) => {
      if (scene.selfStanding) return false;
      scene.walkSelf(pos[0], pos[1]);
      net.move(pos[0], pos[1]);
      return true;
    },
    onWallet: (w) => setWallet(w),
    openShop: (why) => openShop(why),
    ctx: () => {
      const ev = state.event;
      const w = scene.weather || {};
      const hour = new Date(realNow().getTime() + 9 * 3600e3).getUTCHours();
      return {
        place: ev ? ev.place : '',
        placeName: ev ? PLACES[ev.place].name : '',
        eventName: ev ? PLACES[ev.place].eventName : '',
        weather: w.label || '',
        rain: (w.pty || 0) > 0,
        stormy: (w.wind || 0) >= 14,
        light: scene.light ?? 1,
        hour,
        // 포근이가 같이 보고 이야기하도록 지금 화면 정보 (해 상태, 보이는 것, 함께 보는 사람)
        sun: `${$('hud-label').textContent} ${$('hud-count').textContent}`.trim(),
        temp: w.temp ?? '',
        sees: typeof scene.viewNow === 'function' ? scene.viewNow() : [],
        people: $('hud-online').textContent,
        pet: state.profile.pet && state.profile.pet !== 'none' ? state.profile.petName || '' : '',
        me: state.profile.name || '',
      };
    },
  });
  // 화면에 새로 나타난 것을 포근이에게 알려 줌 (돌고래가 뛰면 같이 반응)
  let seen = new Set();
  setInterval(() => {
    if (state.screen !== 'ride' || typeof scene.viewNow !== 'function') return;
    const now = new Set(scene.viewNow());
    for (const k of now) if (!seen.has(k)) buddy.react.sight(k);
    seen = now;
  }, 4000);
  if (state.screen === 'ride') buddy.react.arrive();
}

// ---------- 빛나는 바다의 밤 (한 달에 한 번, 그믐밤) ----------
if (params.get('whale') === '1') {
  scene.whale.force = true; // 시험·홍보 촬영용
  scene.whale.forceT0 = performance.now();
}
// 고래는 꿈을 상징: 그믐밤 하루, 장소마다 단 한 번만 찾아옴
scene.whale.onNight = (at, t) => {
  if (state.screen !== 'ride') return false; // 타기 전엔 아껴 뒀다가 타면 안내
  const hm = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(11, 16);
  let msg = '🐋 오늘은 바다가 빛나는 밤이에요';
  if (at && at > t) msg += `. 오늘 밤 단 한 번, ${hm(at)}쯤 꿈의 고래가 찾아와요`;
  else if (at) msg = '🐋 바다가 빛나는 밤이에요. 꿈의 고래는 오늘 이미 다녀갔어요. 다음 그믐밤에 또 만나요';
  // 처음 타면 나오는 사용법 안내에 가려지지 않게 조금 뒤에
  setTimeout(() => { if (state.screen === 'ride') toast(msg); }, 9000);
  return true;
};
scene.whale.onBreach = () => {
  if (state.screen === 'ride' && buddy) buddy.react.whale();
};
scene.whale.onAfter = () => {
  if (state.screen === 'ride') toast('✨ 고래는 꿈을 닮았대요. 꿈을 하나 빌어 보세요');
};

// ---------- 이불특급열차 노선도 ----------
let homeRegion = store.get('homeRegion', null); // REGIONS 키 (기기에만 저장)
let gmaps = null; // 구글 지도 (키가 있고 잘 불러왔을 때만)
fetch('api/config')
  .then((r) => r.json())
  .then((c) => {
    initBuddy(c && c.buddy);
    return c && c.mapsKey && loadGoogleMaps(c.mapsKey);
  })
  .then((g) => {
    if (!g) return;
    gmaps = g;
    renderRoute();
  })
  .then(() => {
    // 키가 틀렸거나 사이트 주소 제한에 걸리면 구글이 이 함수를 부름 → 직접 그린 노선도로 돌아감
    window.gm_authFailure = () => {
      gmaps = null;
      const box = $('route-map');
      if (box) {
        box._gm = null;
        box.classList.remove('gm');
      }
      renderRoute();
    };
  })
  .catch(() => {}); // 못 불러오면 직접 그린 노선도 그대로
function myHome() {
  return homeRegion && REGIONS[homeRegion] ? REGIONS[homeRegion] : null;
}
function renderRoute() {
  const box = $('route-map');
  if (!box) return;
  const home = myHome();
  const sel = state.event ? state.event.place : null;
  const stations = DESTS.filter((d) => !PLACES[d.key].abroad).map((d) => {
    const p = PLACES[d.key];
    const mode = travelMode(home, p);
    let sub = MODE_ICON[mode];
    if (home && !home.abroad) {
      const k = Math.round(km(home, p));
      sub += ` ${k}km · ${Math.max(1, Math.round(k / 60) + 1)}초`; // 실제 거리 · 이불 속에선 몇 초
    }
    return { key: d.key, name: placeName(d.key), lat: p.lat, lon: p.lon, kind: p.kind, sub };
  });
  // 구글 지도 키가 있으면 실제 지도 위에, 없으면 직접 그린 노선도
  (gmaps ? (b, o) => renderGoogleRoute(b, gmaps, o) : renderRouteMap)(box, {
    stations,
    planned: PLANNED,
    home,
    selected: sel,
    homeLabel: home ? `내 방 · ${home.name}` : '내 방',
    onPick: (key) => {
      state.placeMode = key;
      stopPreview();
      applyEvent(pickEvent(realNow()));
      renderEventTexts();
      $('dest-list').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    onPlanned: (name) => toast(`🚧 ${name}역은 공사 중이에요. 곧 개통해요!`),
  });
  $('home-region').textContent = home ? `🏠 내 방 · ${home.name}` : '🏠 내 방 고르기';
}
function openRegions() {
  const grid = $('region-grid');
  grid.innerHTML = '';
  for (const [k, r] of Object.entries(REGIONS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'region-btn' + (k === homeRegion ? ' on' : '');
    b.textContent = r.abroad ? '✈ 해외' : r.name;
    b.addEventListener('click', () => {
      homeRegion = k;
      store.set('homeRegion', k);
      $('regiondlg').close();
      renderRoute();
      toast(r.abroad ? '✈ 해외에서 출발하는 노선이에요' : `🏠 내 방을 ${r.name}(으)로 정했어요`);
    });
    grid.append(b);
  }
  $('regiondlg').showModal();
}
$('home-region').addEventListener('click', openRegions);
$('region-close').addEventListener('click', () => $('regiondlg').close());
$('region-clear').addEventListener('click', () => {
  homeRegion = null;
  store.set('homeRegion', null);
  $('regiondlg').close();
  renderRoute();
});

function renderDepartures() {
  renderRoute();
  const box = $('dest-list');
  if (!box) return;
  const now = realNow();
  const sel = state.event ? state.event.place : null;
  box.innerHTML = '';
  for (const d of DESTS) {
    const x = destText(d.key, now);
    if (!x) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `dest-ticket ${x.kind}`;
    b.dataset.place = d.key;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(d.key === sel));
    b.innerHTML =
      '<div class="dt-main"><div class="dt-country"><span class="dt-flag"></span><span class="dt-cname"></span><span class="dt-en"></span></div>' +
      '<div class="dt-place"></div><div class="dt-event"></div><div class="dt-special" hidden></div></div>' +
      '<div class="dt-stub"><div class="dt-time"></div><div class="dt-label"></div><div class="dt-count"></div><div class="dt-check"></div></div>';
    const c = COUNTRIES[d.country] || { flag: '', code: '', names: {} };
    const cname = c.names[getLang()] || '';
    b.querySelector('.dt-flag').textContent = c.flag;
    // 나라 이름: 그 언어 이름 + 영문 코드 (영어면 코드만)
    b.querySelector('.dt-cname').textContent = cname.toUpperCase() === c.code ? '' : cname;
    b.querySelector('.dt-en').textContent = c.code;
    b.querySelector('.dt-place').textContent = t('dest.bound', { place: placeName(d.key) });
    b.querySelector('.dt-event').textContent = t(`event.${x.kind}`);
    if (x.ev.special) {
      b.querySelector('.dt-special').hidden = false;
      b.querySelector('.dt-special').textContent = `✨ ${L(x.ev.special)}`;
    }
    b.querySelector('.dt-time').textContent = formatHM(x.ev.time);
    b.querySelector('.dt-check').textContent = d.key === sel ? `✓ ${t('booth.selected')}` : '';
    b.addEventListener('click', () => {
      state.placeMode = d.key;
      stopPreview();
      applyEvent(pickEvent(realNow()));
      renderEventTexts();
    });
    box.append(b);
  }
  updateDepartures();
}
function updateDepartures() {
  const now = realNow();
  document.querySelectorAll('.dest-ticket').forEach((b) => {
    const x = destText(b.dataset.place, now);
    if (!x) return;
    b.querySelector('.dt-label').textContent = x.label;
    b.querySelector('.dt-count').textContent = x.count;
  });
  renderAds();
}

function applyEvent(ev, { animate = false } = {}) {
  const changed = !state.event || state.event.key !== ev.key;
  const placeChanged = !state.event || state.event.place !== ev.place;
  state.event = ev;
  if (!changed) return;
  scene.setPlace(ev.place, ev.time);
  state.lastElev = null;
  if (placeChanged) {
    state.room = null;
    scene.people = [];
    if (state.screen === 'ride' || state.joined) net.join(ev.place, state.profile.char, state.profile.color, state.profile.hair, state.profile.pet, state.profile.name, state.profile.petName, !!state.profile.tag, state.profile.trip);
    if (animate && state.screen === 'ride') playTrain(ev);
  }
  renderEventTexts();
  renderDaily();
  if (typeof applyWeather === 'function') applyWeather();
}

function renderDaily() {
  const [text, src] = todayLine(new Date(), getLang());
  $('tl-text').textContent = text;
  $('tl-src').textContent = src ? `— ${src}` : '';
  $('tl-src').hidden = !src;
  $('my-days').hidden = true; // 숫자 기록은 화면에 보이지 않게 (탑승할 때 인사로만)
}

function renderEventTexts() {
  const ev = state.event;
  const place = PLACES[ev.place];
  const east = ev.place === 'east';
  renderDepartures();
  $('hud-place').textContent = place.name;
  $('hud-special').hidden = !ev.special;
  $('hud-special').textContent = ev.special ? `✨ ${ev.special}` : '';
  $('ritual-ico').textContent = east ? '🏮' : '🍾';
  $('ritual-name').textContent = place.ritual;
  $('ritual-title').textContent = east ? '소원 풍등' : '그리운 이에게, 유리병 편지';
  $('ritual-desc').textContent = east
    ? '소원을 담아서 띄워 보세요.'
    : '보고 싶은 사람에게 짧은 편지를 써서 유리병에 담아 노을 속으로 띄워 보내요.';
  $('ritual-text').placeholder = east ? '예) 우리 가족 모두 건강하길' : '예) 엄마, 오늘 노을이 참 예뻐요';
  $('pw-what').textContent = east ? '고른 문구가 풍등에 적혀 함께 보는 모든 분께 보여요.' : '고른 문구가 유리병에 적혀 함께 보는 모든 분께 보여요.';
  $('preview-start').textContent = east ? '⏩ 해돋이 장면 60초 미리보기' : '⏩ 해넘이 장면 60초 미리보기';
  document.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.place === state.placeMode)));
}

// ---------- 표시 갱신 ----------
function sceneTime(now) {
  const p = state.preview;
  if (!p) return now;
  const elapsed = (performance.now() - p.start) / 1000;
  const t = new Date(p.from.getTime() + elapsed * p.speed * 1000);
  if (t.getTime() > p.to.getTime()) {
    stopPreview();
    return now;
  }
  return t;
}

function updateTexts(now, tScene) {
  const ev = state.event;
  const east = ev.place === 'east';
  const diff = ev.time.getTime() - tScene.getTime();
  let label;
  let count;
  if (diff > 0) {
    label = east ? '해돋이까지' : '해넘이까지';
    count = formatCountdown(diff);
  } else {
    label = east ? '해가 떴어요 ☀️' : '해가 졌어요 🌇';
    const mins = Math.floor(-diff / 60000);
    count = mins < 1 ? '방금' : `${mins}분 전`;
  }
  updateDepartures();
  $('hud-label').textContent = label;
  $('hud-count').textContent = count;
  $('hud-clock').textContent = formatHM(tScene);
}

function updateOnlineLabels() {
  const r = state.room;
  const s = state.netStatus;
  let text;
  if (s === 'online' && r) {
    text = `함께 보는 중 ${r.seated.toLocaleString('ko-KR')}명`;
    if (r.waiting) text += ` · 대기 ${r.waiting.toLocaleString('ko-KR')}`;
  } else if (s === 'online' || s === 'connecting') text = '연결 중…';
  else if (s === 'reconnecting') text = '다시 연결 중…';
  else if (s === 'full') text = '서버 만원 · 혼자 보기';
  else text = '혼자 보기';
  $('hud-online').textContent = text;
  const homeOnline = s === 'online' && r ? t('booth.online', { n: r.seated.toLocaleString('ko-KR') }) : '';
  $('nt-online').textContent = homeOnline;
  const woodEl = $('hud-wood');
  if (s === 'online' && r && r.wood) {
    // 1,000개마다 불꽃이 크게 피어오름
    if (state.lastWood != null && Math.floor(r.wood / 1000) > Math.floor(state.lastWood / 1000)) {
      scene.fireBoost = 2;
      toast(`🔥 다 함께 장작 ${(Math.floor(r.wood / 1000) * 1000).toLocaleString('ko-KR')}개! 불이 활활 타올라요`);
    }
    state.lastWood = r.wood;
    woodEl.hidden = false;
    woodEl.textContent = `🪵 장작 ${r.wood.toLocaleString('ko-KR')}`;
  } else woodEl.hidden = true;
  const cheers = $('hud-cheers');
  if (s === 'online' && r && r.cheers) {
    cheers.hidden = false;
    cheers.textContent = `🙌 와! ${r.cheers.toLocaleString('ko-KR')}`;
  } else cheers.hidden = true;
}

// ---------- 메인 루프 ----------
let lastTextUpdate = 0;
let lastEventCheck = 0;
let lastDraw = 0;
const FRAME_MS = 1000 / 30; // 배터리를 아끼려고 초당 30장만 그립니다
function frame(ts) {
  if (ts - lastDraw < FRAME_MS - 2) {
    requestAnimationFrame(frame);
    return;
  }
  lastDraw = ts;
  const now = realNow();
  if (ts - lastEventCheck > 5000 && !state.preview) {
    lastEventCheck = ts;
    applyEvent(pickEvent(now), { animate: true });
  }
  const tScene = sceneTime(now);
  scene.time = tScene;
  const sun = scene.render(ts);

  // 해가 수평선을 넘는 순간
  const ev = state.event;
  const crossed =
    state.lastElev != null &&
    (ev.kind === 'sunrise'
      ? state.lastElev < HORIZON_ELEVATION && sun.elevation >= HORIZON_ELEVATION
      : state.lastElev >= HORIZON_ELEVATION && sun.elevation < HORIZON_ELEVATION);
  state.lastElev = sun.elevation;
  if (crossed && state.screen === 'ride') {
    scene.celebrate();
    if (buddy) buddy.react.sunMoment();
    toast(ev.kind === 'sunrise' ? (ev.special ? `🎉 ${ev.special}! 새해 복 많이 받으세요` : '☀️ 해가 떴어요!') : '🌇 해가 졌어요. 오늘도 수고했어요');
    $('act-card').classList.add('glow');
    setTimeout(() => $('act-card').classList.remove('glow'), 20000);
    $('sr-status').textContent = ev.kind === 'sunrise' ? '해가 떴습니다' : '해가 졌습니다';
  }

  if (ts - lastTextUpdate > 250) {
    lastTextUpdate = ts;
    updateTexts(now, tScene);
    // 별이 보일 만큼 어두울 때만 별자리 버튼 표시
    $('toggle-stars').hidden = sun.elevation > -6;
    const sh = scene.night.shower;
    const skyEl = $('hud-sky');
    if (sh && sh.rate >= 10) {
      const p = sh.peak;
      const md = `${new Date(p.getTime() + 9 * 3600e3).getUTCMonth() + 1}/${new Date(p.getTime() + 9 * 3600e3).getUTCDate()}`;
      skyEl.textContent = `☄️ ${sh.name}${Math.abs(sh.daysFromPeak) < 1 ? ' 극대' : ` (극대 ${md})`}`;
      skyEl.hidden = false;
    } else skyEl.hidden = true;
  }
  requestAnimationFrame(frame);
}

// ---------- 매표소 ----------
function buildPicker() {
  const grid = $('char-grid');
  grid.innerHTML = '';
  for (const c of CHAR_LIST) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'char-opt';
    b.setAttribute('role', 'radio');
    b.dataset.char = c.key;
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    b.append(cv, document.createTextNode(tOr(`char.${c.key}`, c.name)));
    b.addEventListener('click', () => {
      state.profile.char = c.key;
      refreshPicker();
    });
    grid.append(b);
  }
  const row = $('color-row');
  row.innerHTML = '';
  BLANKETS.forEach(([base, stripe], i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', `옷 색 ${i + 1}`);
    b.style.background = `radial-gradient(circle at 35% 30%, ${stripe} 0 18%, ${base} 60%)`;
    b.addEventListener('click', () => {
      state.profile.color = i;
      refreshPicker();
    });
    row.append(b);
  });
  const hrow = $('hair-row');
  hrow.innerHTML = '';
  HAIRS.forEach(([name, col], i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch hair-swatch';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', `머리 색 ${name}`);
    b.title = name;
    b.style.background = col;
    b.addEventListener('click', () => {
      state.profile.hair = i;
      refreshPicker();
    });
    hrow.append(b);
  });
  const prow = $('pet-row');
  prow.innerHTML = '';
  PETS.forEach(([name], i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pet-opt';
    b.setAttribute('role', 'radio');
    b.innerHTML = '<canvas aria-hidden="true"></canvas><span></span>';
    b.querySelector('span').textContent = tOr(`pet.${i}`, name);
    b.title = tOr(`pet.${i}`, name);
    b.addEventListener('click', () => {
      state.profile.pet = i;
      refreshPicker();
    });
    prow.append(b);
    requestAnimationFrame(() => renderPetPortrait(b.querySelector('canvas'), i));
  });
  $('petname').value = state.profile.petName;
  $('nick').value = state.profile.name;
  $('tag-on').checked = !!state.profile.tag;
  $('trip-round').checked = state.profile.trip !== 'one';
  $('trip-one').checked = state.profile.trip === 'one';
  refreshPicker();
}

function refreshPicker() {
  document.querySelectorAll('.char-opt').forEach((b) => {
    const on = b.dataset.char === state.profile.char;
    b.setAttribute('aria-checked', String(on));
    renderPortrait(b.querySelector('canvas'), b.dataset.char, state.profile.color, state.profile.hair);
  });
  document.querySelectorAll('#color-row .swatch').forEach((b, i) => b.setAttribute('aria-checked', String(i === state.profile.color)));
  document.querySelectorAll('#hair-row .swatch').forEach((b, i) => b.setAttribute('aria-checked', String(i === state.profile.hair)));
  document.querySelectorAll('.pet-opt').forEach((b, i) => b.setAttribute('aria-checked', String(i === state.profile.pet)));
  $('petname-wrap').hidden = !state.profile.pet;
}

function show(screen) {
  state.screen = screen;
  if (screen !== 'ride') $('a2hs').hidden = true;
  if (screen === 'ride') scheduleA2hs();
  if (buddy) screen === 'ride' ? buddy.react.arrive() : buddy.react.leave();
  for (const id of ['home', 'ticket', 'ride']) $(id).classList.toggle('active', id === screen);
  if (typeof posterOn === 'function') posterOn();
  $('queue').hidden = !(screen === 'ride' && state.queuePos);
}

function waitForSeat(ms) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (state.seat != null || state.queuePos != null || state.netStatus !== 'online' || Date.now() - t0 > ms) {
        clearInterval(iv);
        resolve();
      }
    }, 100);
  });
}

// ---------- 첫 화면 단계 (1 대합실 → 2 매표소 → 3 나의 모습 → 4 승차권) ----------
const wz = $('wizard');
let wzStep = 1;
let wzQuick = false;
const WZ_NEXT = { 1: ['wz.toBooth', '매표소로 가기 ›'], 2: ['wz.thisTrain', '이 열차로 ›'], 3: ['wz.next', '다음 ›'] };
function goStep(n) {
  n = Math.max(1, Math.min(4, n));
  wz.classList.toggle('back', n < wzStep);
  wzStep = n;
  wz.dataset.step = String(n);
  wz.querySelectorAll('.wz-dot').forEach((d) => {
    const k = Number(d.dataset.go);
    d.classList.toggle('on', k === n);
    d.classList.toggle('done', k < n);
    d.setAttribute('aria-current', k === n ? 'step' : 'false');
  });
  if (WZ_NEXT[n]) $('wz-next').textContent = tOr(WZ_NEXT[n][0], WZ_NEXT[n][1]);
  wz.querySelector('.wz-body').scrollTop = 0;
  if (n === 2) requestAnimationFrame(() => window.dispatchEvent(new Event('resize'))); // 숨어 있던 노선도 크기 맞춤
  if (n === 3) renderAcct();
  posterOn();
  if (document.activeElement && document.activeElement.blur && wz.contains(document.activeElement)) document.activeElement.blur();
}
$('wz-next').addEventListener('click', () => goStep(wzStep + 1));
// 3단계 계정 칸: 로그인했으면 계정 이름을 별명으로 쓸지 따로 정할지 고르고, 안 했으면 로그인하고 타기
function renderAcct() {
  const box = $('acct-box');
  const canLogin = !!(shopInfo && shopInfo.mode !== 'off' && (((shopInfo.auth || []).length) || shopInfo.firebase));
  const inUser = !!myWallet.email;
  box.hidden = !inUser && !canLogin;
  if (box.hidden) return;
  $('acct-pick').hidden = !inUser || !myWallet.nick;
  $('acct-login').hidden = inUser;
  if (!inUser) {
    $('acct-who').textContent = tOr('acct.ask', '가입했나요? 로그인하면 산 동전·아이템을 그대로 써요');
    return;
  }
  $('acct-who').textContent = tOr('acct.in', '✅ {who} 로 타요').replace('{who}', myWallet.email);
  if (!myWallet.nick) return;
  const mode = store.get('nickMode', 'account');
  const [accBtn, ownBtn] = $('acct-pick').querySelectorAll('.acct-opt');
  accBtn.textContent = tOr('acct.use', '계정 이름 ({nick})').replace('{nick}', myWallet.nick);
  accBtn.setAttribute('aria-checked', String(mode !== 'custom'));
  ownBtn.setAttribute('aria-checked', String(mode === 'custom'));
  if (mode !== 'custom' && $('nick').value.trim() !== myWallet.nick) $('nick').value = myWallet.nick;
}
$('acct-pick').addEventListener('click', (e) => {
  const b = e.target.closest('.acct-opt');
  if (!b) return;
  store.set('nickMode', b.dataset.mode);
  if (b.dataset.mode === 'custom') {
    if ($('nick').value.trim() === myWallet.nick) $('nick').value = '';
    renderAcct();
    $('nick').focus();
  } else renderAcct();
});
$('nick').addEventListener('input', () => {
  // 계정 이름과 다르게 적으면 '별명 따로 정하기'로
  if (myWallet.email && myWallet.nick && $('nick').value.trim() !== myWallet.nick && store.get('nickMode', 'account') !== 'custom') {
    store.set('nickMode', 'custom');
    renderAcct();
  }
});
$('acct-login').addEventListener('click', () => openLogin(() => renderAcct(), 'nick'));
$('wz-prev').addEventListener('click', () => goStep(wzStep - 1));
wz.querySelectorAll('.wz-dot').forEach((d) => d.addEventListener('click', () => goStep(Number(d.dataset.go))));
// 다시 온 손님: 지난번 모습 그대로 바로 타기
$('wz-quick').hidden = !(store.get('char', null) && store.get('visits', 0) >= 1);
$('wz-quick').addEventListener('click', () => {
  wzQuick = true;
  $('board-form').requestSubmit();
});
// 포스터는 첫 단계가 보일 때만 움직임 (배터리 절약)
// eslint-disable-next-line no-var
var poster = startPoster($('poster-art')); // var: show()가 먼저 불려도 안전
function posterOn() {
  if (!poster) return;
  if (wzStep === 1 && bbIndex === 0 && state.screen === 'home' && !document.hidden) {
    poster.play();
    if (typeof fitTitle === 'function') requestAnimationFrame(fitTitle);
  }
  else poster.pause();
  drawAds();
}
// ---------- 대합실 광고판: 좌우로 밀어 넘기기 (대문 · 정동진 · 정서진) ----------
var bbIndex = 0; // var: posterOn()이 먼저 불려도 안전
const bbTrack = $('bb-track');
var ads = null; // var: posterOn()이 먼저 불려도 안전
var AD_KINDS = [null, 'east', 'west', 'gan']; // var: 먼저 불려도 안전
function drawAds() {
  if (!ads) ads = startAds();
  ads.show(wzStep === 1 && state.screen === 'home' && !document.hidden ? AD_KINDS[bbIndex] || null : null);
}
function renderAds() {
  const now = realNow();
  document.querySelectorAll('.ad-live[data-live]').forEach((el) => {
    const x = destText(el.dataset.live, now);
    el.textContent = x ? `${tOr('ad.today', '오늘')} ${t(`event.${x.kind}`)} ${formatHM(x.ev.time)} · ${x.label} ${x.count}` : '';
  });
}
function bbGo(i) {
  bbTrack.scrollTo({ left: i * (bbTrack.clientWidth + 10), behavior: 'smooth' });
}
bbTrack.addEventListener('scroll', () => {
  const i = Math.round(bbTrack.scrollLeft / (bbTrack.clientWidth + 10));
  if (i === bbIndex) return;
  bbIndex = i;
  document.querySelectorAll('.bb-dot').forEach((d) => {
    const on = Number(d.dataset.i) === i;
    d.classList.toggle('on', on);
    d.setAttribute('aria-selected', String(on));
  });
  renderAds();
  posterOn();
}, { passive: true });
document.querySelectorAll('.bb-dot').forEach((d) => d.addEventListener('click', () => bbGo(Number(d.dataset.i))));
window.addEventListener('resize', () => { if (ads) ads.resize(); });
// 대문 제목이 칸보다 넓으면 글자를 줄여 한 줄에 다 보이게 (앱 안 브라우저에서 손글씨 글꼴이 늦게 오거나 다른 글꼴로 보일 때 잘림 방지)
// 제목 맞춤은 fitHomeTitle 하나로 (예전처럼 24px에서 멈추면 영어 제목이 잘림)
function fitTitle() {
  fitHomeTitle();
}
window.addEventListener('resize', fitTitle);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTitle);
// 손글씨 글꼴이 늦게 도착해도 다시 맞춤
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => fitTitle());
setTimeout(fitTitle, 1500);
document.addEventListener('visibilitychange', () => posterOn());
goStep(1);

let ticketCanvas = null;
$('board-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  // 마지막 단계 전에 키보드 '완료'를 누르면 다음 단계로만
  if (wzStep < 4 && !wzQuick) return goStep(wzStep + 1);
  wzQuick = false;
  const btn = $('get-ticket');
  btn.disabled = true;
  btn.textContent = '발권 중…';
  state.profile.name = $('nick').value.trim().slice(0, 10);
  store.set('name', state.profile.name);
  store.set('char', state.profile.char);
  store.set('color', state.profile.color);
  store.set('hair', state.profile.hair);
  store.set('pet', state.profile.pet);
  state.profile.petName = $('petname').value.trim().slice(0, 8);
  store.set('petName', state.profile.petName);
  state.profile.tag = $('tag-on').checked;
  store.set('tag', state.profile.tag);
  state.profile.trip = $('trip-round').checked ? 'round' : 'one';
  store.set('trip', state.profile.trip);
  startTrip();

  // 승차권에 실제 좌석 번호를 넣기 위해 먼저 자리를 잡습니다.
  state.joined = true;
  net.join(state.event.place, state.profile.char, state.profile.color, state.profile.hair, state.profile.pet, state.profile.name, state.profile.petName, !!state.profile.tag, state.profile.trip);
  await waitForSeat(1500);

  ticketCanvas = await makeTicket({
    ...state.profile,
    round: state.profile.trip !== 'one',
    event: state.event,
    seat: state.seat,
    seed: hash(net.visitor || state.profile.name || 'x'),
  });
  $('ticket-img').src = ticketCanvas.toDataURL('image/png');
  net.stat('ticket');
  btn.disabled = false;
  btn.textContent = t('form.ticket');
  show('ticket');
});

$('save-ticket').addEventListener('click', async () => {
  if (!ticketCanvas) return;
  net.stat('save');
  await downloadCanvas(ticketCanvas, 'haedoji-ticket.png');
  toast('📥 승차권을 저장했어요');
});

// 휴대폰 기울기로 화면이 흐르게 (조이스틱처럼)
function onTilt(e) {
  if (e.gamma == null) return;
  const portrait = innerHeight >= innerWidth;
  // 가로 화면이면 앞뒤 기울기(beta)가 좌우 방향
  const sideways = screen.orientation && screen.orientation.angle === 90 ? 1 : -1;
  const g = portrait ? e.gamma : sideways * e.beta; // 좌우
  const b = portrait ? e.beta : -sideways * e.gamma; // 앞뒤
  scene.tiltG = scene.tiltG * 0.85 + g * 0.15;
  scene.tiltB = scene.tiltB == null ? b : scene.tiltB * 0.85 + b * 0.15;
}
function enableTilt() {
  const DOE = window.DeviceOrientationEvent;
  if (!DOE) return;
  if (typeof DOE.requestPermission === 'function') {
    DOE.requestPermission().then((r) => r === 'granted' && addEventListener('deviceorientation', onTilt)).catch(() => {});
  } else addEventListener('deviceorientation', onTilt);
}

$('board').addEventListener('click', () => {
  ambience.unlock(); // 소리를 꺼 둬도 열차 효과음은 나게
  enableTilt();
  scene.self = { ...state.profile };
  // 나의 하루 기록 (미리보기·해외 장소는 세지 않음)
  if (state.event && (state.event.place === 'east' || state.event.place === 'west')) {
    const before = dayStats(loadDays(store)).total;
    const st = dayStats(recordDay(store, state.event.place));
    if (st.total > before && st.total > 1) setTimeout(() => toast(`🌱 오늘로 ${st.total}번째 하루를 함께해요`), 2500);
    renderDaily();
  }
  // 탑승 화면의 버튼 위치에 맞춰 자리 다시 배치
  requestAnimationFrame(() => scene.layoutSlots());
  // 탑승 버튼을 누른 순간 배경음 시작 (브라우저는 사용자가 누른 뒤에만 소리를 허용)
  // 처음 탑승하면 놀이 방법 안내
  if (!store.get('playHint', false)) {
    store.set('playHint', true);
    setTimeout(() => toast('👆 모래를 누르면 걸어가요 · ↔ 옆으로 끌면 해변 구경 · ↓ 아래로 쓸면 앉아요 · 🔥 불을 누르면 장작'), 7000);
  }
  // 장소에 도착하면 소리와 음악은 기본으로 켜짐 (원치 않으면 오른쪽 위에서 끄면 됨)
  store.set('sound', true);
  ambience.start().then((ok) => {
    syncIosBed();
    soundButton();
    if (ok) setTimeout(() => toast('🌊 소리와 음악이 켜져 있어요. 오른쪽 위에서 끌 수 있어요'), 4800);
  });
  if (!music.on) {
    music.setMood(musicMood());
    music.start(3800).then(() => musicButton()); // 열차가 도착할 즈음 서서히 커짐
    store.set('music', true);
    musicButton();
  }
  show('ride');
  playTrain(state.event);
});

// 장소로 가는 막간: 이불 속에서 끊은 승차권으로 열차를 타고 출발 (화면을 누르면 바로 도착)
const trainIntro = new TrainIntro($('train-cv'));
function playTrain(ev, home = null) {
  const place = PLACES[ev.place];
  $('train-text').textContent = home ? '방구석행 이불특급열차\n출발합니데이!' : `${place.name}행 이불특급열차\n출발합니데이!`;
  $('train-pre').textContent = home ? `${place.name}에서 따뜻한 이불 속으로` : '이불 밖은 추우니까,\n이불 속에서 끊은 승차권으로';
  const ov = $('train');
  // 그 장소의 지금 해 높이로 낮·밤 (지평선 아래 2도보다 낮으면 밤: 아파트 야경, 위면 낮: 산과 들)
  const night = solarPosition(realNow(), place.lat, place.lon).elevation < -2;
  ov.classList.toggle('night', night);
  ov.classList.toggle('day', !night);
  ov.hidden = false;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ms = reduce ? 1400 : 4200;
  trainIntro.play({ night, kind: ev.kind, duration: ms, still: reduce });
  // 기차 소리 (소리가 켜져 있을 때만, 탑승 직후엔 소리가 켜질 때까지 잠깐 기다림)
  setTimeout(() => ambience.train(), 250);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    ov.removeEventListener('pointerdown', finish);
    trainIntro.stop();
    ov.hidden = true;
    if (home) return home();
    const diff = ev.time - realNow();
    if (diff > 90 * 60000) {
      toast(`${ev.kind === 'sunrise' ? '해돋이' : '해넘이'}까지 ${Math.round(diff / 3600000)}시간쯤 남았어요. ☰ 에서 미리보기를 해 보세요`);
    }
  };
  const timer = setTimeout(finish, ms);
  setTimeout(() => ov.addEventListener('pointerdown', finish), 300);
}

// ---------- 왕복 승차권: 여행 기록 → 집으로 돌아가기 → 귀가 인증 → 후기 남기면 소원 동전 ----------
// 편도·왕복 모두 무료. 왕복으로 다녀와 SNS에 귀가 인증 후기를 올리고 링크를 남기면 소원 동전 10개(1,000원어치)
let trip = store.get('tripLog', null);
function startTrip() {
  trip = { round: state.profile.trip !== 'one', start: Date.now(), wishes: [], cheers: 0, says: 0 };
  store.set('tripLog', trip);
}
function logTrip(k, v) {
  if (!trip) return;
  if (k === 'wish' && v) trip.wishes = [...trip.wishes, v].slice(-3);
  else if (k in trip) trip[k] += 1;
  store.set('tripLog', trip);
}
let homeCanvas = null;
const HOME_FILE = 'haedoji-home.png';
$('menu-home').addEventListener('click', async () => {
  ambience.unlock();
  $('menu').close();
  if (state.screen !== 'ride') return;
  if (trip && !trip.round) return;
  const ev = state.event;
  const stayMin = trip ? Math.max(1, Math.round((Date.now() - trip.start) / 60000)) : 1;
  // 떠나기 전 장면으로 귀가 인증 사진을 만듦
  homeCanvas = await makeHomeCard({
    sceneCanvas: $('scene'),
    event: ev,
    name: state.profile.name,
    stayMin,
    wishes: trip ? trip.wishes : [],
    cheers: trip ? trip.cheers : 0,
    round: !trip || trip.round,
    focusY: scene.mySlot ? scene.mySlot.y : null,
  });
  net.stat('home');
  net.leave();
  state.joined = false;
  state.seat = null;
  playTrain(ev, () => {
    show('home');
    openHomeCard(stayMin);
  });
});
function openHomeCard(stayMin) {
  const round = !trip || trip.round;
  $('home-img').src = homeCanvas.toDataURL('image/png');
  $('home-stay').textContent = `${stayMin}분 머물다 왔어요`;
  $('home-reward').hidden = !round;
  $('home-oneway').hidden = round;
  $('home-url').value = '';
  $('home-msg').textContent = '';
  $('homecard').showModal();
}
// 대가를 받은 후기임을 글에 밝힘 (표시·광고 심사지침)
const homeText = () => {
  const p = state.event ? PLACES[state.event.place] : null;
  return `이불 밖은 추우니까 🏠 ${p ? `${p.name} ${p.kind === 'sunrise' ? '해돋이' : '해넘이'}` : '방구석 여행'} 보고 이불 속으로 돌아왔어요. #이불밖은추우니까 #방구석해돋이호 #소원동전후기 (소원 동전을 받고 남기는 후기예요)`;
};
document.querySelectorAll('#homecard .sns').forEach((b) => b.addEventListener('click', () => shareTo(b.dataset.sns, homeCanvas, HOME_FILE, homeText())));
$('home-save').addEventListener('click', async () => {
  if (!homeCanvas) return;
  await downloadCanvas(homeCanvas, HOME_FILE);
  toast('📥 귀가 인증 사진을 저장했어요');
});
$('home-claim').addEventListener('click', async () => {
  const url = $('home-url').value.trim();
  if (!url) return ($('home-msg').textContent = 'SNS에 올린 글의 주소(링크)를 붙여 넣어 주세요');
  $('home-claim').disabled = true;
  const r = await postJson('api/shop/review', { visitor: net.visitor, url });
  $('home-claim').disabled = false;
  if (!r.ok) return ($('home-msg').textContent = (r.body && r.body.error) || '잠시 후 다시 시도해 주세요');
  setWallet(r.body.wallet);
  $('home-msg').textContent = `🪙 소원 동전 ${r.body.coins}개가 충전됐어요. 다녀와 줘서 고마워요!`;
  $('home-reward').querySelectorAll('input,button').forEach((x) => (x.disabled = true));
  trip = null;
  store.set('tripLog', null);
});
$('home-close').addEventListener('click', () => {
  $('homecard').close();
  $('home-reward').querySelectorAll('input,button').forEach((x) => (x.disabled = false));
});

// ---------- 탑승 중 버튼 ----------
$('act-cheer').addEventListener('click', () => {
  logTrip('cheers');
  scene.cheerAt(scene.mySlot, true);
  if (buddy) buddy.react.cheer();
  ambience.cheer(2, 1);
  net.cheer();
  if (navigator.vibrate) navigator.vibrate(20);
});

let publicWish = null; // 동전으로 공개할 소원 문구 번호
// 해돋이(풍등)는 소원, 해넘이(유리병)는 그리운 이에게 보내는 편지 문구
function ritualList() {
  const sunset = state.event && PLACES[state.event.place].kind === 'sunset';
  return (sunset && shopInfo.letters) || shopInfo.wishes;
}
$('act-ritual').addEventListener('click', () => {
  $('ritual-text').value = state.wish;
  publicWish = null;
  // 상점이 열려 있으면 동전으로 공개 소원 달기
  const box = $('public-wish');
  box.hidden = !shopInfo || shopInfo.mode === 'off' || state.netStatus !== 'online';
  if (!box.hidden) {
    $('pw-coins').textContent = myWallet.coins;
    const chips = $('pw-chips');
    chips.innerHTML = '';
    ritualList().forEach((text, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pw-chip';
      b.textContent = text;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        publicWish = publicWish === i ? null : i;
        chips.querySelectorAll('.pw-chip').forEach((c, k) => c.setAttribute('aria-pressed', String(k === publicWish)));
        $('ritual-send').textContent = publicWish != null ? '🪙 동전 1개로 띄우기' : '띄워 보내기';
      });
      chips.append(b);
    });
  }
  $('ritual-send').textContent = '띄워 보내기';
  $('ritual').showModal();
});
$('ritual-form').addEventListener('submit', (e) => {
  const send = e.submitter && e.submitter.value === 'send';
  if (!send) return;
  if (publicWish != null && myWallet.coins < 1) {
    e.preventDefault();
    $('ritual').close();
    openShop('소원 동전이 부족해요. 충전해 주세요', 'coins');
    return;
  }
  state.wish = $('ritual-text').value.trim().slice(0, 40);
  const text = publicWish != null ? ritualList()[publicWish] : null;
  logTrip('wish', state.wish || text);
  scene.ritualAt(scene.mySlot, true, text);
  if (text) {
    myWallet.coins -= 1;
    setWallet(myWallet);
    if (scene.onCoin) scene.onCoin();
  }
  net.ritual(publicWish);
  const place = state.event.place;
  const lantern = PLACES[place].kind === 'sunrise';
  toast(text ? (lantern ? `🏮 "${text}" 소원이 모두의 하늘에 떠올라요` : `🍾 "${text}" 편지가 모두의 바다에 떠가요`) : lantern ? '🏮 소원 풍등이 하늘로 올라가요' : '🍾 그리운 이에게 편지가 떠나요');
});

$('act-card').addEventListener('click', async () => {
  $('act-card').classList.remove('glow');
  const r = state.room;
  const witnesses = state.netStatus === 'online' && r ? Math.max(r.witnesses || 0, r.seated || 0) : 0;
  const canvas = await makeProofCard({
    sceneCanvas: $('scene'),
    event: state.event,
    name: state.profile.name,
    witnesses,
    wish: state.wish,
    focusY: scene.mySlot ? scene.mySlot.y : null,
  });
  cardCanvas = canvas;
  net.stat('card');
  $('card-img').src = canvas.toDataURL('image/png');
  $('card').showModal();
});
let cardCanvas = null;
$('card-close').addEventListener('click', () => $('card').close());
const CARD_FILE = 'haedoji-card.png';
const shareUrl = () => (siteHost() === location.host ? `${location.origin}/` : `https://${siteHost()}/`); // 예전 주소로 들어와도 대표 도메인으로 공유
const shareText = () => {
  const ev = state.event;
  const what = ev && PLACES[ev.place].kind === 'sunset' ? '노을' : '해돋이';
  return `이불 밖은 추우니까, 방에서 오늘의 ${what}를 함께 봤어요 🌅`;
};
$('card-save').addEventListener('click', async () => {
  if (!cardCanvas) return;
  net.stat('save');
  await downloadCanvas(cardCanvas, CARD_FILE);
  toast('📥 인증 사진을 저장했어요');
});

// SNS 바로 공유 (인증 사진·승차권 같이 씀)
async function shareTo(k, canvas, file, text) {
  if (!canvas) return;
  net.stat('save');
  const url = shareUrl();
  const enc = encodeURIComponent;
  // 글쓰기 화면으로 바로 가는 곳: 창은 누른 즉시 열어야 막히지 않음
  const intents = {
    threads: `https://www.threads.net/intent/post?text=${enc(`${text} ${url}`)}`,
    x: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
  };
  if (intents[k]) {
    window.open(intents[k], '_blank', 'noopener');
    if (k !== 'facebook') {
      await downloadCanvas(canvas, file);
      toast('📥 사진도 저장했어요. 글쓰기 화면에서 사진을 첨부해 주세요');
    }
    return;
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      return true;
    } catch {
      return false;
    }
  };
  if (k === 'link') return toast((await copy()) ? '🔗 링크가 복사되었습니다' : '링크 복사가 안 돼요. 주소창의 주소를 복사해 주세요');
  // 카카오톡·인스타그램: 휴대폰은 공유 창(사진 포함)에서 앱 선택
  const r = await shareImage(canvas, file, `${text} ${url}`);
  if (r === true || r === 'cancelled') return;
  await downloadCanvas(canvas, file);
  const copied = await copy();
  if (k === 'instagram') {
    window.open('https://www.instagram.com/', '_blank', 'noopener');
    toast('📥 사진을 저장했어요. 인스타그램에서 새 게시물로 올려 주세요');
  } else if (k === 'kakao') toast(`📥 사진을 저장했어요${copied ? ' · 🔗 링크도 복사했어요' : ''}. 카카오톡에 보내 주세요`);
  else toast(`📥 사진을 저장했어요${copied ? ' · 🔗 링크도 복사했어요' : ''}`);
}
const TICKET_FILE = 'haedoji-ticket.png';
const TICKET_TEXT = '이불 밖은 추우니까 🎫 이불특급열차 승차권 나왔어요. 잠옷 입고 같이 해 보러 가요!';
document.querySelectorAll('#card .sns').forEach((b) => b.addEventListener('click', () => shareTo(b.dataset.sns, cardCanvas, CARD_FILE, shareText())));
document.querySelectorAll('#ticket .sns').forEach((b) => b.addEventListener('click', () => shareTo(b.dataset.sns, ticketCanvas, TICKET_FILE, TICKET_TEXT)));

$('act-menu').addEventListener('click', () => {
  // 출발지로 돌아가기는 왕복 승차권일 때만
  $('menu-home').hidden = !!trip && !trip.round;
  $('menu').showModal();
});
// 다른 장소(서버)로 가려면 대합실에서 새 승차권을 끊음 (바로 옮겨 가지 않음)
// ---------- 별점 · 건의하기 ----------
let fbStars = 0;
const STAR_WORDS = ['', '아쉬워요', '조금 아쉬워요', '괜찮아요', '좋아요', '정말 좋아요'];
function paintStars() {
  document.querySelectorAll('#fb-stars button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) <= fbStars));
  $('fb-star-label').textContent = fbStars ? `${'★'.repeat(fbStars)} ${STAR_WORDS[fbStars]}` : '별을 눌러 주세요';
}
document.querySelectorAll('#fb-stars button').forEach((b) =>
  b.addEventListener('click', () => {
    fbStars = Number(b.dataset.v);
    paintStars();
  }),
);
$('menu-feedback').addEventListener('click', () => {
  $('menu').close();
  fbStars = 0;
  $('fb-text').value = '';
  paintStars();
  $('feedbackdlg').showModal();
});
$('feedback-form').addEventListener('submit', async (e) => {
  if (!(e.submitter && e.submitter.value === 'send')) return;
  e.preventDefault();
  const text = $('fb-text').value.trim();
  if (!fbStars && !text) return toast('⭐ 별점이나 하고 싶은 말을 남겨 주세요');
  $('fb-send').disabled = true;
  const r = await postJson('api/feedback', { visitor: net.visitor, stars: fbStars || null, text, place: state.event ? state.event.place : '', lang: getLang() }).catch(() => ({ ok: false, body: {} }));
  $('fb-send').disabled = false;
  if (!r.ok) return toast((r.body && r.body.error) || '잠시 후 다시 시도해 주세요');
  $('feedbackdlg').close();
  toast('💌 소중한 말씀 고마워요. 꼭 읽고 반영할게요');
});

// ---------- 잠금화면 알림 · 홈 화면에 놓기 ----------
function openNotify() {
  const places = store.get('alerts', []);
  $('nt-east').checked = places.includes('east');
  $('nt-west').checked = places.includes('west');
  const needInstall = isIOS && !isStandalone();
  $('nt-ios').hidden = !needInstall;
  $('nt-install').hidden = !(canInstall() && !isStandalone());
  const st = $('nt-status');
  st.hidden = true;
  if (!needInstall && !pushSupported()) {
    st.hidden = false;
    st.textContent = '이 브라우저는 알림을 지원하지 않아요. 크롬이나 사파리에서 열어 주세요.';
  } else if (!needInstall && pushSupported() && Notification.permission === 'denied') {
    st.hidden = false;
    st.textContent = '알림이 막혀 있어요. 휴대폰(브라우저) 설정에서 이 사이트 알림을 허용해 주세요.';
  }
  $('notifydlg').showModal();
}
$('menu-notify').addEventListener('click', () => {
  $('menu').close();
  openNotify();
});
$('nt-close').addEventListener('click', () => $('notifydlg').close());
$('nt-install').addEventListener('click', async () => {
  const r = await promptInstall();
  $('nt-install').hidden = true;
  if (r === 'accepted') toast('🚂 홈 화면에 이불특급열차를 놓았어요');
});
$('nt-save').addEventListener('click', async () => {
  const places = ['east', 'west'].filter((k) => $('nt-' + k).checked);
  $('nt-save').disabled = true;
  const r = await setAlerts(places);
  $('nt-save').disabled = false;
  if (r.ok) {
    store.set('alerts', places);
    $('notifydlg').close();
    toast(places.length ? `🔔 ${places.map((k) => (k === 'east' ? '해돋이' : '해넘이')).join('·')} 10분 전에 알려 드릴게요` : '🔕 알림을 껐어요');
    return;
  }
  if (r.error === 'ios-install') return toast('📱 먼저 홈 화면에 추가한 뒤, 그 아이콘으로 열어서 켜 주세요');
  if (r.error === 'denied') return toast('알림이 허용되지 않았어요. 설정에서 이 사이트 알림을 켜 주세요');
  if (r.error === 'unsupported') return toast('이 브라우저는 알림을 지원하지 않아요');
  toast(r.message || '잠시 후 다시 시도해 주세요');
});
// '홈 화면에 놓기' 안내: 첫 화면(대합실)에선 버튼을 가리니 안 띄움.
// 두 번째 방문부터, 바닷가에서 3분쯤 머문 뒤 위쪽에 작게 12초만 (홈 화면에서 연 경우엔 안 보임, 닫으면 30일 쉼)
const visits = store.get('visits', 0) + 1;
store.set('visits', visits);
var a2hsTimer = 0; // var: show()가 먼저 불려도 안전하게
var a2hsShown = false;
function maybeA2hs() {
  const quiet = Date.now() - store.get('a2hsHide', 0) < 30 * 86400000;
  const can = canInstall() || (isIOS && !isStandalone());
  if (a2hsShown || visits < 2 || isStandalone() || quiet || !can || state.screen !== 'ride') return;
  a2hsShown = true; // 한 번 방문에 한 번만
  $('a2hs').hidden = false;
  setTimeout(() => { $('a2hs').hidden = true; }, 12000);
}
function scheduleA2hs() {
  clearTimeout(a2hsTimer);
  a2hsTimer = setTimeout(maybeA2hs, 180000);
}
$('a2hs-x').addEventListener('click', () => {
  store.set('a2hsHide', Date.now());
  $('a2hs').hidden = true;
});
$('a2hs-go').addEventListener('click', async () => {
  $('a2hs').hidden = true;
  const r = await promptInstall();
  if (r === 'accepted') toast('🚂 홈 화면에 이불특급열차를 놓았어요');
  else if (r === 'ios') openNotify();
  else store.set('a2hsHide', Date.now());
});
resyncAlerts(store.get('alerts', []));
// 알림을 눌러 들어오면(?go=east) 그 장소 승차권을 바로 골라 둠
if (['east', 'west'].includes(params.get('go'))) {
  setTimeout(() => {
    const b = document.querySelector(`.dest-ticket[data-place="${params.get('go')}"]`);
    if (b) b.click();
    goStep(2);
  }, 300);
}

$('menu-station').addEventListener('click', () => {
  $('menu').close();
  if (state.screen !== 'ride') return;
  net.leave();
  state.joined = false;
  state.seat = null;
  stopPreview();
  show('home');
  requestAnimationFrame(() => $('dest-list').scrollIntoView({ block: 'center', behavior: 'smooth' })); // 행선지 매표소가 보이게
  toast('🚉 대합실이에요. 가고 싶은 행선지 승차권을 끊어 주세요');
});
$('menu-close').addEventListener('click', () => $('menu').close());

$('preview-start').addEventListener('click', () => {
  $('menu').close();
  const ev = state.event;
  // 해돋이: 50분 전 → 25분 후 / 해넘이: 25분 전 → 50분 후 를 60초에
  const before = ev.kind === 'sunrise' ? 50 : 25;
  const after = ev.kind === 'sunrise' ? 25 : 50;
  state.preview = {
    start: performance.now(),
    from: new Date(ev.time.getTime() - before * 60000),
    to: new Date(ev.time.getTime() + after * 60000),
    speed: ((before + after) * 60) / 60,
  };
  state.lastElev = null;
  $('preview-bar').hidden = false;
  net.stat('preview');
});
$('preview-stop').addEventListener('click', stopPreview);
function stopPreview() {
  if (!state.preview) return;
  state.preview = null;
  state.lastElev = null;
  $('preview-bar').hidden = true;
}

$('show-help').addEventListener('click', () => {
  $('menu').close();
  $('help').showModal();
});
$('help-close').addEventListener('click', () => $('help').close());

// ---------- 상점 · 아이템 · 동전 소원 ----------
let shopInfo = null;
let myWallet = { coins: 0, items: {} };
const itemShow = { candle: store.get('show.candle', true), bigfire: store.get('show.bigfire', true) };
const cooldown = {};

function owned(item) {
  return (myWallet.items[item] || 0) > Date.now();
}

function setWallet(w) {
  if (!w) return;
  myWallet = w;
  scene.selfItems.candle = owned('candle') && itemShow.candle;
  scene.selfItems.bigfire = owned('bigfire') && itemShow.bigfire;
  scene.selfItems.raincoat = owned('raincoat');
  document.querySelectorAll('.item-btn[data-item]').forEach((b) => {
    const k = b.dataset.item;
    b.hidden = !owned(k);
    if (k === 'candle' || k === 'bigfire') b.setAttribute('aria-pressed', String(itemShow[k]));
  });
  $('wish-coins').textContent = myWallet.coins;
  $('shop-coins').textContent = myWallet.coins;
  if (wzStep === 3) renderAcct();
  $('login-who').hidden = !myWallet.email;
  if (myWallet.email) $('login-who').textContent = `👤 ${myWallet.email} · 로그인됨`;
  const hh = myWallet.hearts;
  const hp = $('hud-hearts');
  if (hh) {
    hp.hidden = false;
    const given = hh.given + store.get('buddyHearts', 0); // 포근이에게 준 하트도 함께
    hp.textContent = `❤️ 받은 ${hh.received.toLocaleString('ko-KR')} · 준 ${given.toLocaleString('ko-KR')}`;
  }
  if (shopInfo && $('shopdlg').open) renderProducts();
}

async function loadShop() {
  try {
    const r = await fetch(`api/shop?visitor=${encodeURIComponent(net.visitor || '')}`, { cache: 'no-store' });
    if (!r.ok) return;
    shopInfo = await r.json();
    $('open-shop').hidden = shopInfo.mode === 'off';
    $('menu-shop').hidden = shopInfo.mode === 'off';
    $('act-wish').hidden = shopInfo.mode === 'off';
    setWallet(shopInfo.wallet);
    renderWishes();
    if (shopInfo.firebase && isEmailLinkUrl()) finishFirebaseEmail();
    if (params.has('pay100') && shopInfo.mode !== 'off') openShop('100원 확인 결제: 맨 위 100원 버튼을 눌러 주세요', 'coins');
  } catch {
    // 서버 없음 (정적 호스팅): 상점 숨김
    $('open-shop').hidden = true;
    $('menu-shop').hidden = true;
    $('act-wish').hidden = true;
  }
}

function fmtDate(ms) {
  const d = new Date(ms + 9 * 3600e3);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

// 상점: 처음엔 큰 두 갈래(소원 동전 / 아이템), 들어가면 고르고 사기
let shopView = 'main';
let shopPick = null;
const won = (n) => `${n.toLocaleString('ko-KR')}원`;
// 결제 통화: 한국어 화면은 원화(국내 결제), 그 밖의 언어는 달러(페이팔)
const shopCurrency = () => (getLang() === 'ko' ? 'KRW' : 'USD');
const usdText = (n) => `$${n.toFixed(2)}`;
const priceOf = (p) => (shopCurrency() === 'USD' ? p.usd : p.price);
const listOf = (p) => (shopCurrency() === 'USD' ? p.listUsd : p.list);
const money = (n) => (shopCurrency() === 'USD' ? usdText(n) : won(n));
const sellable = (p) => (shopCurrency() === 'USD' ? !!p.usd : true);
const ITEM_ORDER = ['candle', 'flash', 'fireworks', 'bigfire', 'raincoat', 'bgsound', 'package'];

function setShopView(v, pick = null) {
  shopView = v;
  shopPick = pick;
  renderProducts();
}

function renderProducts() {
  const P = shopInfo.products;
  if (!P) return;
  $('shop-test').hidden = shopInfo.mode !== 'test';
  $('shop-coins').textContent = myWallet.coins;
  $('shop-main').hidden = shopView !== 'main';
  $('shop-coins-view').hidden = shopView !== 'coins';
  $('shop-items-view').hidden = shopView !== 'items';
  $('shop-history-view').hidden = shopView !== 'history';
  $('shop-back').hidden = shopView === 'main';
  $('shopdlg').classList.toggle('sub', shopView !== 'main');
  $('shop-title').textContent = shopView === 'coins' ? '소원 동전 충전' : shopView === 'items' ? '아이템' : shopView === 'history' ? '구매 내역' : '상점';
  if (shopView === 'history') loadHistory();

  const coinKeys = Object.keys(P).filter((k) => P[k].group === 'coins' && sellable(P[k]) && (!P[k].hidden || params.has('pay100'))).sort((a, b) => priceOf(P[a]) - priceOf(P[b]));
  const off = (p) => (listOf(p) ? Math.max(0, Math.round((1 - priceOf(p) / listOf(p)) * 100)) : 0);
  if (shopView === 'main') {
    $('door-coins-n').textContent = myWallet.coins;
    $('door-max').textContent = Math.max(0, ...coinKeys.map((k) => off(P[k])));
    const have = ITEM_ORDER.filter((k) => k !== 'package' && owned(k)).length;
    $('door-items-n').textContent = have ? `가진 아이템 ${have}개` : '아직 가진 아이템이 없어요';
  }

  if (shopView === 'coins') {
    const box = $('coin-tiers');
    box.innerHTML = '';
    const best = coinKeys.filter((k) => !P[k].hidden).reduce((m, k) => (off(P[k]) > off(P[m]) ? k : m), coinKeys.find((k) => !P[k].hidden));
    for (const k of coinKeys) {
      const p = P[k];
      const row = document.createElement('div');
      row.className = 'tier' + (k === best ? ' best' : '');
      const d = off(p);
      row.innerHTML = `<div class="t-main"><div class="t-coins"><span class="t-ico" aria-hidden="true">🪙</span><b></b><small>개</small></div><div class="t-info"><span class="t-desc"></span><span class="t-unit"></span></div></div><span class="t-off"></span><div class="t-buy"><s class="t-list"></s></div>`;
      row.querySelector('.t-coins b').textContent = p.coins;
      row.querySelector('.t-desc').textContent = p.desc;
      row.querySelector('.t-unit').textContent = shopCurrency() === 'USD' ? `개당 ${usdText(priceOf(p) / p.coins)}` : `개당 ${Math.round(p.price / p.coins)}원`;
      row.querySelector('.t-off').textContent = d > 0 ? `${d}% 할인` : '';
      row.querySelector('.t-off').hidden = d <= 0;
      row.querySelector('.t-list').textContent = d > 0 ? money(listOf(p)) : '';
      const b = document.createElement('button');
      b.className = 'btn primary';
      b.textContent = money(priceOf(p));
      b.addEventListener('click', () => buy(k, b));
      row.querySelector('.t-buy').append(b);
      if (k === best) {
        const tag = document.createElement('span');
        tag.className = 't-tag';
        tag.textContent = '가장 이득';
        row.append(tag);
      }
      box.append(row);
    }
  }

  if (shopView === 'items') {
    const grid = $('item-grid');
    const det = $('item-detail');
    grid.innerHTML = '';
    for (const k of ITEM_ORDER) {
      const p = P[k];
      if (!p || !sellable(p)) continue;
      const own = k !== 'package' && owned(k);
      const b = document.createElement('button');
      b.className = 'item-card' + (shopPick === k ? ' on' : '') + (own ? ' own' : '') + (k === 'package' ? ' wide' : '');
      b.innerHTML = '<span class="ic-ico"></span><span class="ic-name"></span><span class="ic-price"></span>';
      b.querySelector('.ic-ico').textContent = p.icon;
      b.querySelector('.ic-name').textContent = p.name;
      b.querySelector('.ic-price').textContent = own ? '✓ 사용 중' : money(priceOf(p));
      b.addEventListener('click', () => setShopView('items', shopPick === k ? null : k));
      grid.append(b);
    }
    det.hidden = !shopPick;
    if (shopPick) {
      const p = P[shopPick];
      const own = shopPick !== 'package' && owned(shopPick);
      const sum = shopPick === 'package' ? p.items.reduce((t, k) => t + priceOf(P[k]), 0) : 0;
      det.innerHTML = '<div class="id-top"><span class="id-ico"></span><div><div class="id-name"></div><div class="id-desc"></div></div></div><ul class="id-facts"></ul>';
      det.querySelector('.id-ico').textContent = p.icon;
      det.querySelector('.id-name').textContent = p.name;
      det.querySelector('.id-desc').textContent = p.desc;
      const facts = [`${shopInfo.itemDays || 30}일 동안 사용 · 다시 사면 기간이 늘어나요`];
      if (own) facts.unshift(`✓ ${fmtDate(myWallet.items[shopPick])}까지 사용 중`);
      if (sum) facts.push(`따로 사면 ${money(Math.round(sum * 100) / 100)} → ${Math.round((1 - priceOf(p) / sum) * 100)}% 할인`);
      for (const f of facts) {
        const li = document.createElement('li');
        li.textContent = f;
        det.querySelector('.id-facts').append(li);
      }
      const b = document.createElement('button');
      b.className = 'btn primary wide';
      b.textContent = `${money(priceOf(p))} ${own ? '· 기간 늘리기' : '· 구매하기'}`;
      b.addEventListener('click', () => buy(shopPick, b));
      det.append(b);
      requestAnimationFrame(() => det.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    }
  }
}

// view: 'main' | 'coins' | 'items', pick: 아이템 키
function openShop(msg, view = 'main', pick = null) {
  if (!shopInfo || shopInfo.mode === 'off') return;
  setShopView(view, pick);
  if ($('wishdlg').open) $('wishdlg').close();
  if (!$('shopdlg').open) $('shopdlg').showModal();
  if (msg) toast(msg);
}

$('door-coins').addEventListener('click', () => setShopView('coins'));
$('door-items').addEventListener('click', () => setShopView('items'));
$('door-history').addEventListener('click', () => setShopView('history'));

// ---------- 구매 내역 (서버 주문 기록: 결제 완료·취소, 로그인 계정에 합쳐진 기기 포함) ----------
const VIA = { kiwoom: '키움페이', paypal: 'PayPal', toss: '토스페이먼츠' };
async function loadHistory() {
  const box = $('history-list');
  box.innerHTML = '<li class="history-empty">불러오는 중…</li>';
  let list = [];
  try {
    const r = await fetch(`api/shop/purchases?visitor=${encodeURIComponent(net.visitor)}`);
    list = (await r.json()).purchases || [];
  } catch {
    box.innerHTML = '<li class="history-empty">내역을 불러오지 못했어요. 잠시 후 다시 열어 주세요</li>';
    return;
  }
  if (shopView !== 'history') return;
  box.innerHTML = '';
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'history-empty';
    li.textContent = myWallet.email ? '아직 구매한 내역이 없어요' : '아직 구매한 내역이 없어요 · 다른 기기에서 샀다면 그 계정으로 로그인해 주세요';
    box.append(li);
    return;
  }
  const day = (t) => new Date(t).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  for (const p of list) {
    const li = document.createElement('li');
    li.className = 'history-row' + (p.status === 'cancelled' ? ' cancelled' : '');
    const ico = document.createElement('span');
    ico.className = 'h-ico';
    ico.textContent = p.icon;
    const main = document.createElement('div');
    main.className = 'h-main';
    const name = document.createElement('b');
    name.textContent = p.name;
    const meta = document.createElement('small');
    meta.textContent = `${day(p.paidAt)}${VIA[p.via] ? ' · ' + VIA[p.via] : ''}`;
    const no = document.createElement('small');
    no.className = 'h-no';
    no.textContent = `주문번호 ${p.no}`;
    main.append(name, meta, no);
    const right = document.createElement('div');
    right.className = 'h-right';
    const amt = document.createElement('b');
    amt.textContent = p.currency === 'USD' ? `$${p.amount}` : won(p.amount);
    const st = document.createElement('span');
    st.className = 'h-status';
    st.textContent = p.test ? '테스트' : p.status === 'cancelled' ? '취소됨' : '결제 완료';
    right.append(amt, st);
    li.append(ico, main, right);
    box.append(li);
  }
}
$('shop-back').addEventListener('click', () => setShopView('main'));

// ---------- 이메일 간편 로그인 (결제할 때만 요청) ----------
let afterLogin = null; // 로그인 뒤 이어서 할 일 (멈췄던 결제)
let loginWhy = 'login'; // 'nick': 3단계에서 로그인 (돌아오면 상점을 띄우지 않고 그 단계로)
const postJson = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ ok: r.ok, body: await r.json() }));
const SOCIAL = { kakao: ['kakao', '💬 카카오로 시작하기'], google: ['google', 'G  구글로 시작하기'], naver: ['naver', 'N  네이버로 시작하기'] };
function openLogin(next, why = 'login') {
  afterLogin = next || null;
  loginWhy = why;
  const box = $('social-login');
  box.innerHTML = '';
  for (const p of (shopInfo && shopInfo.auth) || []) {
    const a = document.createElement('a');
    a.className = SOCIAL[p][0];
    a.textContent = SOCIAL[p][1];
    a.href = `auth/${p}/start?visitor=${encodeURIComponent(net.visitor)}`;
    a.addEventListener('click', () => saveReturn(loginWhy));
    box.append(a);
  }
  // 파이어베이스 로그인이 켜져 있으면 구글 버튼 (팝업이 바로 열리도록 미리 불러 둠)
  const fb = shopInfo && shopInfo.firebase;
  if (fb && !((shopInfo.auth || []).includes('google'))) {
    preloadFirebase(fb).catch(() => {});
    const b = document.createElement('a');
    b.className = 'google';
    b.href = '#';
    b.textContent = SOCIAL.google[1];
    b.addEventListener('click', (e) => {
      e.preventDefault();
      // 앱 안 브라우저(카카오톡·네이버·인스타 등)는 구글이 로그인을 막음 → 사파리·크롬에서 열도록 안내
      if (/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp|; wv\)/i.test(navigator.userAgent)) {
        $('login-msg').hidden = false;
        $('login-msg').textContent = '앱 안 브라우저에서는 구글 로그인이 막혀요. 오른쪽 위 메뉴에서 "사파리(다른 브라우저)로 열기"를 눌러 주세요. 카카오 로그인은 여기서도 돼요';
        return;
      }
      googleLogin(fb)
        .then(firebaseLogin)
        .then(loginDone)
        .catch((err) => {
          if (err && /popup-closed|cancelled-popup/.test(err.code || '')) return;
          $('login-msg').hidden = false;
          const code = String((err && err.code) || '').replace('auth/', '');
          $('login-msg').textContent = /operation-not-allowed/.test(code)
            ? '구글 로그인이 아직 켜져 있지 않아요 (관리자 설정 필요)'
            : /unauthorized-domain/.test(code)
              ? '이 주소에서는 구글 로그인이 허용되지 않았어요 (관리자 설정 필요)'
              : `구글 로그인을 하지 못했어요. 사파리나 크롬에서 다시 시도해 주세요${code ? ` · ${code}` : ''}`;
        });
    });
    // 순서: 카카오(국내 1순위) → 구글 → 네이버
    const kakao = box.querySelector('.kakao');
    if (kakao) kakao.after(b);
    else box.prepend(b);
  }
  $('or-line').hidden = !box.children.length;
  $('login-msg').hidden = true;
  $('login-dev').hidden = true;
  $('login-send').disabled = false;
  if ($('shopdlg').open) $('shopdlg').close();
  // 간편 로그인 버튼이 있으면 그게 먼저, 이메일은 '이메일로 받기'를 눌러야 보임 (키보드가 먼저 올라오지 않게)
  $('email-toggle').textContent = box.querySelector('.google') ? '✉️ 구글 계정이 없으면 이메일로 받기' : '✉️ 이메일로 받기';
  showEmail(!box.children.length);
  $('logindlg').showModal();
  if (!box.children.length) setTimeout(() => $('login-email').focus(), 50);
}
function showEmail(on) {
  $('login-email').hidden = !on;
  $('login-send').hidden = !on;
  $('email-toggle').hidden = on;
  if (on) $('or-line').hidden = !$('social-login').children.length;
  else $('or-line').hidden = true;
}
$('email-toggle').addEventListener('click', () => {
  showEmail(true);
  $('login-email').focus();
});
// 파이어베이스 로그인 결과(ID 토큰)를 서버에서 확인받음
async function firebaseLogin(idToken) {
  return finishLogin(null, await postJson('api/shop/firebase', { idToken, visitor: net.visitor }));
}
function loginDone() {
  if ($('logindlg').open) $('logindlg').close();
  const next = afterLogin;
  afterLogin = null;
  if (next) next();
  else if (shopInfo && shopInfo.mode !== 'off') setTimeout(() => openShop('이제 결제할 수 있어요'), 600);
}
async function finishFirebaseEmail() {
  history.replaceState(null, '', location.pathname);
  try {
    const idToken = await finishEmailLink(shopInfo.firebase, () => prompt('로그인 링크를 받은 이메일 주소를 적어 주세요'));
    if (idToken) await firebaseLogin(idToken).then(loginDone);
  } catch {
    toast('로그인 링크가 만료됐거나 이미 쓰였어요. 다시 시도해 주세요');
  }
}
async function finishLogin(token, res) {
  const r = res || (await postJson('api/shop/verify', { token, visitor: net.visitor }));
  if (!r.ok) throw new Error(r.body.error || '로그인 실패');
  if (r.body.visitor !== net.visitor) net.adoptVisitor(r.body.visitor);
  setWallet(r.body.wallet);
  // 소셜 계정의 프로필 이름을 내 별명으로 씀 ('별명 따로 정하기'를 골랐으면 그대로 둠)
  if (r.body.nick && (store.get('nickMode', 'account') !== 'custom' || !state.profile.name)) {
    state.profile.name = r.body.nick.slice(0, 10);
    store.set('name', state.profile.name);
    $('nick').value = state.profile.name;
    net.nick(state.profile.name);
  }
  toast(r.body.nick ? `✅ ${r.body.nick}님, 로그인했어요` : `✅ 로그인했어요 · ${r.body.email}`);
  return r.body;
}
$('login-cancel').addEventListener('click', () => $('logindlg').close());
// 키보드의 '이동/완료'로 보내도 로그인 링크 받기로 처리 (예전엔 첫 버튼인 '취소'로 처리돼 창이 닫혔음)
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if ($('login-send').disabled) return;
  const email = $('login-email').value.trim();
  const msg = $('login-msg');
  $('login-send').disabled = true;
  if (shopInfo && shopInfo.firebase) {
    // 파이어베이스가 메일을 보냄 (Resend 키 없이도 됨)
    msg.hidden = false;
    try {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('bad');
      await sendEmailLink(shopInfo.firebase, email);
      msg.textContent = '📮 메일을 보냈어요. 메일함에서 링크를 눌러 주세요. (스팸함도 확인해 주세요)';
    } catch (err) {
      msg.textContent = err && err.message === 'bad' ? '이메일 주소를 확인해 주세요' : '메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요';
      $('login-send').disabled = false;
    }
    return;
  }
  const r = await postJson('api/shop/login', { email, visitor: net.visitor }).catch(() => ({ ok: false, body: {} }));
  msg.hidden = false;
  if (!r.ok) {
    msg.textContent = r.body.error || '잠시 후 다시 시도해 주세요';
    $('login-send').disabled = false;
    return;
  }
  if (r.body.devLink) {
    // 메일 서비스를 붙이기 전(테스트 모드): 링크를 바로 씀
    // 메일 키(RESEND_API_KEY)를 넣기 전: 메일 대신 바로 로그인
    msg.textContent = '🧪 메일 연결 전이라 바로 로그인할게요…';
    const btn = $('login-dev');
    btn.onclick = async () => {
      try {
        await finishLogin(new URL(r.body.devLink).searchParams.get('login'));
        $('logindlg').close();
        const next = afterLogin;
        afterLogin = null;
        if (next) next();
      } catch (err) {
        msg.textContent = err.message;
        btn.hidden = false;
        $('login-send').disabled = false;
      }
    };
    btn.onclick();
  } else {
    msg.textContent = '📮 메일을 보냈어요. 메일함에서 "로그인하기"를 눌러 주세요. (15분 동안 유효, 스팸함도 확인해 주세요)';
  }
});
// 로그인·결제로 다른 사이트에 다녀와도 있던 곳으로 돌아오기
// (나가기 전 위치를 기억 → 돌아오면 타고 있던 열차에 다시 타거나, 보던 단계로)
function saveReturn(why) {
  try {
    // localStorage: 카카오톡 앱 등을 거치면 새 탭으로 돌아와 sessionStorage가 비어 있음
    localStorage.setItem('haedoti.return', JSON.stringify({ why, ride: state.screen === 'ride', step: wzStep, t: Date.now() }));
  } catch {
    /* 저장 불가 */
  }
}
function takeReturn() {
  let r = null;
  try {
    r = JSON.parse(localStorage.getItem('haedoti.return') || 'null');
    localStorage.removeItem('haedoti.return');
  } catch {
    return null;
  }
  if (!r || Date.now() - r.t > 30 * 60 * 1000) return null;
  try {
    if (r.ride) sessionStorage.setItem('haedoti.autoboard', '1'); // 아래 '다시 탑승'이 이어서 태워 줌
  } catch {
    /* 저장 불가 */
  }
  if (!r.ride && r.step > 1) goStep(r.step);
  return r;
}
// 돌아온 곳이 준비되면 할 일 (열차였다면 다시 탄 뒤에)
function whenBack(ret, fn) {
  if (!ret || !ret.ride) return setTimeout(fn, 600);
  const iv = setInterval(() => {
    if (state.screen === 'ride') {
      clearInterval(iv);
      setTimeout(fn, 800);
    }
  }, 250);
  setTimeout(() => clearInterval(iv), 15000);
}
const backFrom = params.get('login') || params.get('loginerr') || params.get('pay') ? takeReturn() : null;
if (params.get('loginerr')) {
  const why = String(params.get('loginerr'));
  const hint = /state/.test(why) ? ' (시간이 지났거나 서버가 다시 켜졌어요)' : /KOE010|invalid_client/.test(why) ? ' (카카오 Client Secret 설정 필요)' : /access_denied/.test(why) ? ' (동의를 취소했어요)' : '';
  const code = why.replace(/[^\w:-]/g, '').slice(0, 40); // 원인 코드만 (주소에 넣은 다른 글은 안 보임)
  toast(`로그인하지 못했어요. 다시 시도해 주세요${hint}${code.length > 1 ? ` · ${code}` : ''}`);
  history.replaceState(null, '', location.pathname);
}
// 메일의 로그인 링크로 들어왔을 때
// 이 브라우저에서 로그인을 시작하지 않았는데 로그인 링크로 들어오면 한 번 물어봄 (남이 보낸 링크로 남의 계정에 들어가 결제하는 것 막기)
if (params.get('login') && !backFrom && !confirm('로그인 링크로 들어왔어요.\n직접 로그인을 요청한 게 맞나요?\n(모르는 사람이 보낸 링크라면 취소를 눌러 주세요)')) {
  history.replaceState(null, '', location.pathname);
} else if (params.get('login')) {
  finishLogin(params.get('login'))
    .then(() => {
      if (backFrom && backFrom.why === 'nick') return renderAcct(); // 3단계에서 로그인했으면 그 단계 그대로
      if (shopInfo && shopInfo.mode !== 'off') whenBack(backFrom, () => openShop('이제 결제할 수 있어요'));
    })
    .catch((e) => toast(e.message));
  history.replaceState(null, '', location.pathname);
}

// 해외 결제: 페이팔 결제창
async function payWithPaypal(order, label) {
  await loadScript(`https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(shopInfo.paypal.clientId)}&currency=USD&intent=capture`);
  const box = $('paypal-buttons');
  box.innerHTML = '';
  $('paypal-what').textContent = `${label} · ${usdText(order.amount)}`;
  if ($('shopdlg').open) $('shopdlg').close();
  $('paypaldlg').showModal();
  await window.paypal
    .Buttons({
      style: { layout: 'vertical', shape: 'pill' },
      createOrder: async () => {
        const r = await postJson('api/shop/paypal/create', { orderId: order.orderId });
        if (!r.ok) throw new Error(r.body.error || '결제창을 불러오지 못했어요');
        return r.body.id;
      },
      onApprove: async () => {
        $('paypaldlg').close();
        await confirmPayment({ orderId: order.orderId, amount: order.amount });
      },
      onCancel: () => toast('결제를 취소했어요'),
      onError: () => toast('결제에 실패했어요'),
    })
    .render(box);
}
$('paypal-close').addEventListener('click', () => $('paypaldlg').close());

async function buy(product, btn) {
  // 결제는 로그인한 뒤에만: 로그인 창을 띄우고, 로그인하면 이어서 결제
  if (!myWallet.email) return openLogin(() => openShop(null, shopView, shopPick));
  btn.disabled = true;
  try {
    const currency = shopCurrency();
    const r = await fetch('api/shop/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitor: net.visitor, product, currency }) });
    const order = await r.json();
    if (order.needLogin) return openLogin(() => openShop(null, shopView, shopPick));
    if (!r.ok) throw new Error(order.error || '주문 실패');
    if (currency === 'USD') {
      if (shopInfo.mode === 'live' && shopInfo.paypal) return await payWithPaypal(order, shopInfo.products[product].name);
      await confirmPayment({ orderId: order.orderId, paymentKey: 'test', amount: order.amount });
      return;
    }
    if (shopInfo.mode === 'live' && shopInfo.cookiepay) {
      // 쿠키페이 결제창: 결제가 끝나면 서버(/api/shop/cookiepay/return)가 실제 결제 금액을 확인한 뒤 이 화면으로 돌려보냄
      const cp = shopInfo.cookiepay;
      if (cp.hub) {
        // 석세스아카 결제 허브(퍼스널멘토 사이트)에서 결제 → 결과는 허브가 이 서버로 돌려보냄
        saveReturn('pay');
        location.href = `${cp.hub}?svc=blanket&orderno=${encodeURIComponent(order.orderId)}`;
        return;
      }
      // 결제 전용 페이지(/pay.html)에서 결제창을 엶: 쿠키페이 결제창은 인라인 스크립트를 써서
      // 이 앱의 보안 정책(CSP) 안에서는 열리지 않음 → 그 페이지만 서버가 정책을 넓혀 둠
      sessionStorage.setItem('cpReq', JSON.stringify({
        apiId: cp.apiId,
        base: cp.base,
        visitor: net.visitor, // 결제창을 다시 열 때 새 주문번호를 받으려고 (쿠키페이는 같은 주문번호를 두 번 받지 않음: E009)
        product,
        used: false,
        params: {
          ORDERNO: order.orderId,
          // 항목은 퍼스널멘토(같은 쿠키페이 계정, 잘 되는 곳)와 똑같이 맞춤 (퍼멘 개발팀장 확인 12-12)
          PRODUCTNAME: String(order.orderName).replace(/[&'"<>]/g, ' ').slice(0, 40), // 특수문자 빼고 40자 이내
          AMOUNT: String(order.amount),
          BUYERNAME: (state.profile.name || myWallet.nick || '손님').slice(0, 20),
          BUYEREMAIL: '',
          // 연동 ID는 꼭 「인증_일반」 것 (비인증_정기 ID로 결제창을 열면 「결제수단(PAYMETHOD) 정보가 없습니다」)
          PAYMETHOD: 'CARD',
          PRODUCTCODE: product,
          BUYERID: net.visitor.slice(0, 20),
          RETURNURL: `${location.origin}/api/shop/cookiepay/return`,
          ETC1: 'blanket', // 같은 쿠키페이 계정을 쓰는 퍼스널멘토 결제와 구분
          TAXFREECD: cp.taxfree || '00', // 가맹점 과세여부와 같아야 함 (다르면 키움페이 [9101])
        },
      }));
      saveReturn('pay');
      location.href = '/pay.html';
      return;
    }
    if (shopInfo.mode === 'live') {
      // 토스페이먼츠 결제창 (결제 후 이 페이지로 돌아와 확인)
      await loadScript('https://js.tosspayments.com/v2/standard');
      const tp = window.TossPayments(shopInfo.clientKey);
      const payment = tp.payment({ customerKey: order.customerKey });
      store.set('pendingOrder', order.orderId);
      saveReturn('pay');
      await payment.requestPayment({
        method: 'CARD',
        amount: { currency: 'KRW', value: order.amount },
        orderId: order.orderId,
        orderName: order.orderName,
        successUrl: `${location.origin}${location.pathname}?pay=success`,
        failUrl: `${location.origin}${location.pathname}?pay=fail`,
      });
      return;
    }
    await confirmPayment({ orderId: order.orderId, paymentKey: 'test', amount: order.amount });
  } catch (err) {
    if (err && err.code !== 'USER_CANCEL') toast(err.message || '결제에 실패했어요');
  } finally {
    btn.disabled = false;
  }
}

async function confirmPayment(q) {
  const r = await fetch('api/shop/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q) });
  const res = await r.json();
  if (!r.ok) throw new Error(res.error || '결제 확인 실패');
  const before = myWallet.coins;
  setWallet(res.wallet);
  const got = res.wallet.coins - before;
  const head = res.test ? '🧪 테스트 구매 완료!' : '🎉 구매 완료!';
  if (got > 0 && shopView === 'coins') {
    toast(`${head} 🪙 동전 ${got}개가 들어왔어요 · 내 동전 ${res.wallet.coins}개`);
    const chip = document.querySelector('.coin-chip');
    if (chip) {
      chip.classList.remove('pop');
      void chip.offsetWidth;
      chip.classList.add('pop');
    }
  } else toast(`${head} 아이템이 생겼어요${got > 0 ? ` · 동전 ${got}개 덤` : ''}`);
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const el = document.createElement('script');
    el.src = src;
    el.onload = resolve;
    el.onerror = () => reject(new Error('결제창을 불러오지 못했어요'));
    document.head.append(el);
  });
}

// 결제창에서 돌아왔을 때
// 서버(쿠키페이 결과 처리)가 보내는 실패 문구 (이것만 화면에 그대로 보여 줌)
const PAY_FAIL = new Set(['결제를 취소했거나 실패했어요', '결제가 승인되지 않았어요', '결제가 확인되지 않았어요', '결제 정보가 올바르지 않아요', '주문을 찾을 수 없어요', '취소된 주문이에요', '결제를 취소했어요', '결제 확인 중 오류가 났어요. 결제됐다면 잠시 뒤 자동으로 들어와요', '결제 확인 중 오류가 났어요. 잠시 후 다시 들어와 주세요']);
if (params.get('pay') === 'success' && params.get('cp')) {
  // 쿠키페이: 서버가 이미 확인하고 지급함 → 지갑을 새로 받고, 내 구매 내역에 그 주문이 있을 때만 '구매 완료' (주소만 바꾼 가짜 링크엔 안 뜸)
  const paidNo = params.get('orderId') || '';
  try {
    sessionStorage.removeItem('cpReq'); // 끝난 결제 정보는 지움
  } catch {
    /* 무시 */
  }
  Promise.all([fetch(`api/shop?visitor=${encodeURIComponent(net.visitor)}`).then((r) => r.json()), fetch(`api/shop/purchases?visitor=${encodeURIComponent(net.visitor)}`).then((r) => r.json())])
    .then(([info, h]) => {
      if (info.wallet) setWallet(info.wallet);
      const got = (h.purchases || []).find((p) => p.no === paidNo && p.status === 'done');
      whenBack(backFrom, () => toast(got ? `🎉 ${got.name} 구매 완료! 고마워요 · 내역은 상점 → 🧾 구매 내역` : '결제를 확인하고 있어요. 잠시 뒤 상점의 🧾 구매 내역에서 확인해 주세요'));
    })
    .catch(() => toast('결제를 확인하고 있어요. 잠시 뒤 상점의 🧾 구매 내역에서 확인해 주세요'))
    .finally(() => history.replaceState(null, '', location.pathname));
} else if (params.get('pay') === 'success' && params.get('paymentKey')) {
  confirmPayment({ orderId: params.get('orderId'), paymentKey: params.get('paymentKey'), amount: Number(params.get('amount')) })
    .catch((e) => toast(e.message))
    .finally(() => history.replaceState(null, '', location.pathname));
} else if (params.get('pay') === 'fail') {
  // 주소에 적힌 문구를 그대로 띄우지 않음 (남이 만든 링크로 가짜 안내·연락처를 보여 주는 것 막기): 서버가 보내는 정해진 문구만
  const m = params.get('message') || '';
  setTimeout(() => toast(PAY_FAIL.has(m) ? m : '결제가 완료되지 않았어요. 돈이 빠져나갔다면 잠시 뒤 자동으로 들어와요'), 500);
  history.replaceState(null, '', location.pathname);
}

function renderWishes() {
  const grid = $('wish-grid');
  grid.innerHTML = '';
  (shopInfo?.wishes || []).forEach((text, i) => {
    const b = document.createElement('button');
    b.className = 'wish-opt';
    b.textContent = text;
    b.addEventListener('click', () => throwCoin(i));
    grid.append(b);
  });
}

function throwCoin(i) {
  if (myWallet.coins < 1) {
    openShop('소원 동전이 부족해요. 충전해 주세요', 'coins');
    return;
  }
  if (state.seat == null && state.netStatus === 'online') {
    toast('자리에 앉은 뒤에 던질 수 있어요');
    return;
  }
  if (state.netStatus !== 'online') {
    toast('함께 보기 서버에 연결된 뒤에 던질 수 있어요');
    return;
  }
  myWallet.coins -= 1; // 화면에 먼저 반영, 서버 응답으로 다시 맞춤
  setWallet(myWallet);
  scene.wishFrom(scene.mySlot, shopInfo.wishes[i], true);
  net.wish(i);
  $('wishdlg').close();
}

$('act-wish').addEventListener('click', () => {
  if (!shopInfo) return;
  $('wish-coins').textContent = myWallet.coins;
  $('wishdlg').showModal();
});
$('wish-close').addEventListener('click', () => $('wishdlg').close());
$('wish-buy').addEventListener('click', () => openShop(null, 'coins'));
$('open-shop').addEventListener('click', () => openShop());
$('menu-shop').addEventListener('click', () => {
  $('menu').close();
  openShop();
});
$('shop-close').addEventListener('click', () => $('shopdlg').close());

document.querySelectorAll('.item-btn[data-item]').forEach((b) =>
  b.addEventListener('click', () => {
    const k = b.dataset.item;
    if (!owned(k)) return openShop(null, 'items', k);
    if (k === 'bgsound') return openSleepMenu(b);
    if (k === 'candle' || k === 'bigfire') {
      itemShow[k] = !itemShow[k];
      store.set('show.' + k, itemShow[k]);
      net.use(k, itemShow[k]);
      setWallet(myWallet);
      return;
    }
    const gap = k === 'fireworks' ? 15000 : 2500;
    if (Date.now() - (cooldown[k] || 0) < gap) return toast(k === 'fireworks' ? '폭죽은 15초에 한 번 쏠 수 있어요' : '잠시 후 다시 흔들 수 있어요');
    cooldown[k] = Date.now();
    b.classList.add('cooling');
    setTimeout(() => b.classList.remove('cooling'), gap);
    if (k === 'fireworks') scene.fireworksFrom(scene.mySlot.x);
    else scene.flashAt(scene.mySlot);
    net.use(k);
  }),
);

$('show-code').addEventListener('click', async () => {
  const r = await fetch('api/shop/code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitor: net.visitor }) });
  const res = await r.json();
  $('code-out').hidden = false;
  $('code-out').textContent = res.code || res.error;
});
$('restore-btn').addEventListener('click', async () => {
  const r = await fetch('api/shop/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $('restore-input').value }) });
  const res = await r.json();
  if (!r.ok) return toast(res.error || '복구 코드를 다시 확인해 주세요');
  net.adoptVisitor(res.visitor);
  setWallet(res.wallet);
  toast('✅ 복구 코드로 동전·아이템을 불러왔어요');
});

scene.onBoom = () => ambience.boom();
scene.onCoin = () => ambience.plop();
loadShop();


// ---------- 해변 놀이: 누르면 걷기 · 불을 누르면 장작 · 위로 쓸면 물수제비 ----------
const canvasEl = $('scene');
let pdown = null;
let lastMoveAt = 0;
let lastWoodAt = 0;
let lastStoneAt = 0;
canvasEl.addEventListener('pointerdown', (e) => {
  if (state.screen !== 'ride') return;
  pdown = { x: e.clientX, y: e.clientY, t: performance.now(), cam: scene.camX, drag: false };
  // 쓸다가 버튼 위에서 손을 떼도 해변이 끝까지 받도록
  try {
    canvasEl.setPointerCapture(e.pointerId);
  } catch {
    /* 지원하지 않는 브라우저 */
  }
});
// 옆으로 끌면 넓은 해변을 따라 화면 이동
canvasEl.addEventListener('pointermove', (e) => {
  if (!pdown) return;
  const dx = e.clientX - pdown.x;
  const dy = e.clientY - pdown.y;
  if (!pdown.drag && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) pdown.drag = true;
  if (pdown.drag) scene.panBy(pdown.cam - dx - scene.camX);
});
canvasEl.addEventListener('pointerup', (e) => {
  if (state.screen !== 'ride' || !pdown) return;
  const dx = e.clientX - pdown.x;
  const dy = e.clientY - pdown.y;
  const dt = Math.max(16, performance.now() - pdown.t);
  const dist = Math.hypot(dx, dy);
  const start = pdown;
  pdown = null;
  if (start.drag) return; // 화면을 옆으로 끈 것
  const wx = scene.toWorldX(e.clientX); // 넓은 해변 위의 위치
  if (dist < 14) {
    // 짧게 누름
    // 가까이 앉은 사람 머리 위 노란 💬 → 대화 (한마디·수다톡)
    const chip = scene.talkChipAt(wx, e.clientY);
    if (chip) return openPersonMenu(chip, e.clientX, e.clientY);
    // 사람·포근이를 누르면 프로필 카드 (하트 보내기 · 말 걸기). 누른다고 걸어가지 않음
    // 몸을 정확히 누르면 옆 화로보다 사람이 먼저
    const who = scene.personAt(wx, e.clientY);
    if (who && who.d < Math.max(26, who.slot.s * 0.55)) return openProfile(who);
    if (scene.nearFire(wx, e.clientY)) return addWood();
    if (buddy && scene.buddyAt(wx, e.clientY)) return openProfile({ buddy: true });
    if (who) return openProfile(who);
    const pos = scene.screenToPos(wx, e.clientY);
    if (!pos) return;
    if (scene.selfStanding) return toast('자리에 앉은 뒤에 움직일 수 있어요');
    const now = Date.now();
    if (now - lastMoveAt < 400) return;
    lastMoveAt = now;
    scene.walkSelf(pos[0], pos[1]);
    net.move(pos[0], pos[1]);
    // 처음 일어섰을 때 한 번만: 아래로 쓸면 앉는다고 안내
    if (!store.get('sitHint', false)) {
      store.set('sitHint', true);
      setTimeout(() => {
        if (!scene.selfUp) return;
        scene.sitHintUntil = performance.now() + 8000;
        toast('👇 서 있을 땐 화면을 아래로 쓸어내리면 그 자리에 앉아요');
      }, 1600);
    }
    return;
  }
  // 아래로 쓸기 → 그 자리에 앉기
  if (dy > 40 && Math.abs(dy) > Math.abs(dx) * 0.6) {
    if (scene.selfUp) {
      scene.selfUp = false;
      scene.sitHintUntil = 0;
      net.sit();
      ambience.sit(state.event && PLACES[state.event.place].scenery === 'deck' ? 'deck' : 'sand'); // 털썩 (바닥에 맞는 소리)
    }
    return;
  }
  // 위로 휙 쓸기 → 물수제비
  if (dy < -40 && Math.abs(dy) > Math.abs(dx) * 0.6 && start.y > scene.horizonY) {
    const now = Date.now();
    if (now - lastStoneAt < 1200) return;
    lastStoneAt = now;
    const speed = dist / dt; // px/ms
    const n = Math.max(0, Math.min(14, Math.round(speed * 3.2 + Math.random() * 3 - 1.5)));
    const dir = Math.max(-1, Math.min(1, dx / Math.abs(dy)));
    scene.skipStone(scene.mySlot, dir, n, true);
    if (scene.throws && scene.throws[scene.throws.length - 1].rock) return; // 바위에 맞으면 기록 없음
    if (buddy) buddy.react.stone(n);
    const best = store.get('stoneBest', 0);
    if (n > best) {
      store.set('stoneBest', n);
      if (best > 0) setTimeout(() => toast(`🪨 물수제비 최고 기록! ${n}번`), 1800);
    }
  }
});
canvasEl.addEventListener('pointercancel', () => (pdown = null));

let lastHeartAt = 0;
// ---------- 사람·포근이 프로필 카드: 누구인지 + 받은 하트·공감 + 하트 보내기 · 말 걸기 ----------
// 말 걸기: 옆에 앉아 있으면 바로, 멀면 옆으로 걸어가 앉은 뒤 이어서
let profileWho = null;
function profileCard() {
  const box = $('person-menu');
  box.innerHTML = '';
  box.className = 'person-menu profile-card';
  return box;
}
function statChip(icon, label, val, key) {
  const d = document.createElement('div');
  d.className = 'pf-stat';
  d.innerHTML = '<b></b><span></span>';
  d.querySelector('b').textContent = `${icon} ${val}`;
  d.querySelector('span').textContent = label;
  if (key) d.dataset.k = key;
  return d;
}
function openProfile(who) {
  if (state.netStatus !== 'online' || state.seat == null) return toast('자리에 앉은 뒤에 할 수 있어요');
  profileWho = who;
  const box = profileCard();
  const head = document.createElement('div');
  head.className = 'pf-head';
  const cv = document.createElement('canvas');
  cv.className = 'pf-face';
  cv.width = cv.height = 128;
  const txt = document.createElement('div');
  txt.className = 'pf-txt';
  const nm = document.createElement('div');
  nm.className = 'pf-name';
  const sub = document.createElement('div');
  sub.className = 'pf-sub';
  txt.append(nm, sub);
  const x = document.createElement('button');
  x.className = 'pf-x';
  x.type = 'button';
  x.textContent = '✕';
  x.setAttribute('aria-label', '닫기');
  x.addEventListener('click', closePersonMenu);
  head.append(cv, txt, x);
  const stats = document.createElement('div');
  stats.className = 'pf-stats';
  const acts = document.createElement('div');
  acts.className = 'pf-acts';
  const heart = document.createElement('button');
  heart.className = 'pf-heart';
  heart.textContent = '❤️ 하트 보내기';
  const talk = document.createElement('button');
  talk.className = 'pf-talk';
  talk.textContent = '💬 말 걸기';
  acts.append(heart, talk);
  box.append(head, stats, acts);
  const target = who.buddy ? scene.buddySlot : who.slot;
  if (target && (target.x < scene.camX + scene.W * 0.12 || target.x > scene.camX + scene.W * 0.88)) scene.focusOn(target.x);
  if (who.buddy) {
    const b = scene.buddy || {};
    renderPortrait(cv, b.char || 'beanie', b.color ?? 0, b.hair ?? null);
    nm.textContent = `🧸 ${b.name || '포근이'}`;
    sub.textContent = 'AI 시인 · 은유로 마음을 비추는 바닷가 시인';
    const given = store.get('buddyHearts', 0);
    stats.append(statChip('❤️', '내가 준 하트', given, 'h'), statChip('🌙', '이 바닷가에', '언제나'), statChip('🤖', '사람이 아니에요', 'AI'));
    heart.addEventListener('click', () => {
      const n = store.get('buddyHearts', 0) + 1;
      store.set('buddyHearts', n);
      setWallet(myWallet);
      scene.heartFrom(scene.mySlot, scene.buddySlot, false, true);
      const s = stats.querySelector('[data-k="h"] b');
      if (s) s.textContent = `❤️ ${n}`;
      const THANKS = ['고마워, 마음에 작은 불씨가 켜졌어 ☺️', '하트가 파도처럼 밀려왔네. 고마워', '덕분에 오늘 밤이 조금 더 따뜻해', '받은 마음, 모닥불 옆에 잘 놓아 둘게'];
      scene.bubbleAt(scene.buddySlot, THANKS[n % THANKS.length]);
    });
    talk.addEventListener('click', () => {
      closePersonMenu();
      if (scene.buddyNear()) return buddy.open();
      walkBeside(scene.besideBuddy(), () => buddy.open());
    });
  } else {
    const p = scene.people.find((q) => q.seat === who.seat) || {};
    renderPortrait(cv, p.char || 'blanket', p.color ?? 0, p.hair ?? null, p.pet || 0);
    nm.className = 'pf-name pm-nick';
    nm.dataset.seat = who.seat;
    nm.textContent = '🙂 …';
    const near = scene.isNear(who.slot) && !scene.selfUp && !p.up;
    sub.textContent = near ? '🔆 옆에 앉아 있어요 · 바로 이야기할 수 있어요' : p.up ? '🚶 산책 중이에요' : '🌊 조금 떨어져 앉아 있어요';
    stats.append(statChip('❤️', '받은 하트', '…', 'h'), statChip('🔥', '온기', '…', 'w'), statChip('👍', '좋아요', '…', 'u'));
    // 👍 좋아요 / 👎 별로예요 (다시 누르면 취소)
    const vote = document.createElement('div');
    vote.className = 'pf-vote';
    vote.innerHTML = '<button type="button" class="pf-up" data-v="1" aria-pressed="false">👍 좋아요</button><button type="button" class="pf-down" data-v="-1" aria-pressed="false">👎 별로예요</button>';
    vote.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const v = Number(b.dataset.v);
      if (v === -1 && b.dataset.locked === '1') return toast('👎 별로예요는 한마디나 수다톡을 나눈 뒤에 남길 수 있어요');
      net.vote(who.seat, b.getAttribute('aria-pressed') === 'true' ? 0 : v);
    });
    stats.after(vote);
    // ⋯ 더보기: 차단 · 신고 (자주 누르지 않게 안쪽에)
    const more = document.createElement('button');
    more.className = 'pf-x pf-more-btn';
    more.type = 'button';
    more.textContent = '⋯';
    more.setAttribute('aria-label', '차단·신고');
    x.before(more);
    more.addEventListener('click', () => toggleMoreMenu(box, who));
    net.who(who.seat);
    heart.addEventListener('click', () => {
      if (sendHeart(who) === false) return;
      const s = stats.querySelector('[data-k="h"] b');
      const n = parseInt((s && s.textContent.replace(/\D/g, '')) || '0', 10);
      if (s && !Number.isNaN(n)) s.textContent = `❤️ ${n + 1}`;
      heart.classList.remove('pop');
      void heart.offsetWidth;
      heart.classList.add('pop');
    });
    talk.addEventListener('click', () => {
      closePersonMenu();
      if (scene.isNear(who.slot) && !scene.selfUp) return openPersonMenu(who, innerWidth / 2, innerHeight * 0.62);
      const sl = who.slot;
      const right = sl.x + sl.s * 1.5 < scene.WW * 0.97;
      walkBeside(scene.screenToPos(sl.x + sl.s * (right ? 1.5 : -1.5), sl.y), () => {
        const fresh = scene.personAt(sl.x, sl.y - sl.s * 0.5) || who;
        if (scene.isNear(fresh.slot)) openPersonMenu(fresh, innerWidth / 2, innerHeight * 0.62);
        else toast('👣 조금 더 가까이 가서 앉아 주세요');
      });
    });
  }
  box.hidden = false;
  box.style.left = '';
  box.style.top = '';
  // 오른쪽 위 버튼들(소리·음악 등) 바로 아래에 띄워서 가리지 않게 (너무 내려가면 하늘 쪽에서 멈춤)
  const side = document.querySelector('.hud-side');
  const below = side ? side.getBoundingClientRect().bottom + 10 : 0;
  box.style.setProperty('--pf-top', `${Math.round(Math.min(Math.max(below, 120), innerHeight * 0.4))}px`);
  box.style.removeProperty('--pf-left');
  placeCardFromStore(box);
}
// 프로필 카드는 손잡이(빈 곳)를 끌어 옮길 수 있음. 옮긴 자리는 기억해서 다음에도 그 자리에
function placeCardFromStore(box) {
  const p = store.get('pfPos', null);
  if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return;
  moveCard(box, p.x * innerWidth, p.y * innerHeight);
}
function moveCard(box, cx, top) {
  const w = box.offsetWidth || 340;
  const h = box.offsetHeight || 220;
  const x = Math.min(innerWidth - w / 2 - 6, Math.max(w / 2 + 6, cx));
  const y = Math.min(innerHeight - h - 6, Math.max(6, top));
  box.style.setProperty('--pf-left', `${Math.round(x)}px`);
  box.style.setProperty('--pf-top', `${Math.round(y)}px`);
  return [x, y];
}
(() => {
  const box = $('person-menu');
  let drag = null;
  box.addEventListener('pointerdown', (e) => {
    if (!box.classList.contains('profile-card') || e.target.closest('button, a, input, canvas.pf-face, img.pf-face')) return;
    const r = box.getBoundingClientRect();
    drag = { id: e.pointerId, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - r.top, moved: false };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.moved = true;
    box.classList.add('dragging');
    drag.pos = moveCard(box, e.clientX - drag.dx, e.clientY - drag.dy);
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    box.classList.remove('dragging');
    if (drag.moved && drag.pos) store.set('pfPos', { x: drag.pos[0] / innerWidth, y: drag.pos[1] / innerHeight });
    drag = null;
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  // 두 번 톡 치면 원래 자리로
  box.addEventListener('dblclick', (e) => {
    if (!box.classList.contains('profile-card') || e.target.closest('button, a')) return;
    store.set('pfPos', null);
    box.style.removeProperty('--pf-left');
    const side = document.querySelector('.hud-side');
    const below = side ? side.getBoundingClientRect().bottom + 10 : 0;
    box.style.setProperty('--pf-top', `${Math.round(Math.min(Math.max(below, 120), innerHeight * 0.4))}px`);
  });
})();
// 온기: 처음 50, 좋은 신호·나쁜 신호가 모일수록 천천히 움직임
function warmthWord(w) {
  if (!w || w.n < 1) return ['🌱', '새 얼굴'];
  const v = w.score;
  return v >= 85 ? ['💖', '아주 포근해요'] : v >= 70 ? ['🔥', '포근해요'] : v >= 55 ? ['☀️', '따뜻해요'] : v >= 40 ? ['🌤️', '보통이에요'] : ['🧊', '조금 서늘해요'];
}
function fillWarmth(box, w) {
  const chip = box.querySelector('.pf-stat[data-k="w"]');
  if (!chip) return;
  const [ic, word] = warmthWord(w);
  chip.querySelector('b').textContent = w && w.n >= 1 ? `${ic} ${w.score}` : `${ic} 새 얼굴`;
  chip.querySelector('span').textContent = w && w.n >= 1 ? `온기 · ${word}` : '온기 50에서 시작';
}
function fillVote(box, my, canDown) {
  const up = box.querySelector('.pf-up');
  const down = box.querySelector('.pf-down');
  if (!up || !down) return;
  up.setAttribute('aria-pressed', String(my === 1));
  down.setAttribute('aria-pressed', String(my === -1));
  if (canDown != null) down.dataset.locked = canDown || my === -1 ? '' : '1';
}
// 카드가 커지면(메뉴 열림) 화면 안으로 다시 맞춤
function refitCard(box) {
  requestAnimationFrame(() => {
    const r = box.getBoundingClientRect();
    if (r.bottom > innerHeight - 6 || r.top < 6) moveCard(box, r.left + r.width / 2, innerHeight - r.height - 6);
  });
}
function toggleMoreMenu(box, who) {
  const old = box.querySelector('.pf-menu');
  if (old) return old.remove();
  const menu = document.createElement('div');
  menu.className = 'pf-menu';
  const isBlocked = box.dataset.blocked === '1';
  const blk = document.createElement('button');
  blk.type = 'button';
  blk.textContent = isBlocked ? '🔓 차단 풀기' : '🚫 차단하기 · 서로 수다톡·하트·한마디가 막혀요';
  blk.addEventListener('click', () => {
    net.block(who.seat, !isBlocked);
    menu.remove();
  });
  const rep = document.createElement('button');
  rep.type = 'button';
  rep.className = 'pf-report';
  rep.textContent = '🚨 신고하기';
  rep.addEventListener('click', () => {
    menu.innerHTML = '<p class="pf-menu-title">어떤 일이 있었나요? <small>신고하면 자동으로 차단돼요</small></p>';
    for (const why of ['욕설·비하', '성적인 말', '광고·사기·돈 요구', '괴롭힘·따라다님', '개인정보 요구', '기타']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = why;
      b.addEventListener('click', () => {
        net.report(who.seat, why);
        menu.remove();
      });
      menu.append(b);
    }
    refitCard(box);
  });
  menu.append(blk, rep);
  box.querySelector('.pf-head').after(menu);
  refitCard(box);
}
const blockedSeats = new Set(); // 이번 접속에서 차단한 자리: 그 사람의 한마디 말풍선을 안 보여 줌
function onSocialMsg(m) {
  const box = $('person-menu');
  const here = profileWho && !profileWho.buddy && profileWho.seat === m.seat && !box.hidden;
  if (m.t === 'voteok') {
    if (m.error) return toast(m.error);
    if (here) {
      fillVote(box, m.my);
      if (m.stats) {
        const b = box.querySelector('.pf-stat[data-k="u"] b');
        if (b) b.textContent = `👍 ${m.stats.up || 0}`;
        fillWarmth(box, m.stats.warmth);
      }
    }
    if (m.my === 1) toast('👍 좋아요를 남겼어요');
    else if (m.my === -1) toast('👎 별로예요를 남겼어요 · 상대에게 누가 남겼는지는 안 보여요');
    return;
  }
  if (m.t === 'blockok') {
    if (m.on) blockedSeats.add(m.seat);
    else blockedSeats.delete(m.seat);
    if (here) box.dataset.blocked = m.on ? '1' : '';
    return toast(m.on ? '🚫 차단했어요. 서로 수다톡·하트·한마디 건네기가 막혀요' : '🔓 차단을 풀었어요');
  }
  if (m.t === 'reportok') {
    blockedSeats.add(m.seat);
    if (here) closePersonMenu();
    return toast('🚨 신고했어요. 운영자가 확인할게요 · 그 사람은 자동으로 차단됐어요');
  }
  if (m.t === 'restricted') return toast(`🙏 여러 분의 신고가 모여 ${m.hours}시간 동안 직접 쓴 한마디·수다톡 신청을 쉬어요`, 6000);
  if (m.t === 'blocked') return toast('🚫 차단한 사이(또는 상대가 차단한 사이)라 보낼 수 없어요');
}
function fillProfile(m) {
  if (!profileWho || profileWho.buddy || profileWho.seat !== m.seat || $('person-menu').hidden) return;
  const box = $('person-menu');
  const set = (k, v) => {
    const b = box.querySelector(`.pf-stat[data-k="${k}"] b`);
    if (b) b.textContent = v;
  };
  const st = m.stats || { hearts: m.hearts || 0, up: (m.rep && m.rep.up) || 0, down: 0, warmth: { score: 50, n: 0 } };
  set('h', `❤️ ${(st.hearts || 0).toLocaleString('ko-KR')}`);
  set('u', `👍 ${st.up || 0}`);
  fillWarmth(box, st.warmth);
  fillVote(box, m.my || 0, m.canDown);
  box.dataset.blocked = m.blocked ? '1' : '';
  // 본인이 켠 경우에만 오는 구글·카카오 프로필 사진 (안 열리면 그림 얼굴 그대로)
  const cv = box.querySelector('canvas.pf-face');
  if (m.photo && cv && /^https:\/\//.test(m.photo)) {
    const img = new Image();
    img.className = 'pf-face pf-photo';
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => cv.isConnected && cv.replaceWith(img);
    img.src = m.photo;
  }
  // 그 사람이 넣은 내 계정 링크 하나
  if (m.link && /^https:\/\//.test(m.link) && !box.querySelector('.pf-link')) {
    let host = '';
    try {
      host = new URL(m.link).hostname.replace(/^www\./, '');
    } catch {
      return;
    }
    const a = document.createElement('a');
    a.className = 'pf-link';
    a.href = m.link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer nofollow';
    a.textContent = `🔗 ${host}${new URL(m.link).pathname.slice(0, 24)}`;
    a.addEventListener('click', (e) => {
      if (!confirm(`이불특급열차 밖의 페이지로 나가요.\n${host}\n\n모르는 사람이 보낸 링크에서는 개인정보·돈 이야기를 조심하세요.`)) e.preventDefault();
    });
    const stats = box.querySelector('.pf-stats');
    if (stats) stats.after(a);
  }
}
// 옆 자리로 걸어가서 앉은 뒤 할 일
function walkBeside(pos, then) {
  if (!pos) return;
  if (scene.selfStanding) return toast('자리에 앉은 뒤에 움직일 수 있어요');
  scene.walkSelf(pos[0], pos[1]);
  net.move(pos[0], pos[1]);
  const t0 = Date.now();
  const iv = setInterval(() => {
    const me = scene.mySlot;
    if (Date.now() - t0 > 15000) return clearInterval(iv);
    if (me && me.walking) return;
    if (Date.now() - t0 < 300) return;
    clearInterval(iv);
    scene.selfUp = false;
    scene.sitHintUntil = 0;
    net.sit();
    ambience.sit(state.event && PLACES[state.event.place].scenery === 'deck' ? 'deck' : 'sand');
    setTimeout(then, 700);
  }, 150);
}
// 처음 누군가 옆에 앉게 되면 한 번 알려 줌
scene.onTalkable = () => {
  if (store.get('talkHint', false)) return;
  store.set('talkHint', true);
  toast('💬 옆 사람 머리 위 노란 말풍선을 누르면 이야기할 수 있어요');
};
const talked = new Map(); // 자리 번호 → 한마디를 주고받은 시각
function closePersonMenu() {
  $('person-menu').hidden = true;
  profileWho = null;
}
function openPersonMenu(who, x, y) {
  if (state.netStatus !== 'online' || state.seat == null) return toast('자리에 앉은 뒤에 할 수 있어요');
  if (!scene.isNear(who.slot)) {
    scene.showReach();
    return toast('👣 옆에 가서 앉으면 이야기할 수 있어요');
  }
  const box = $('person-menu');
  box.innerHTML = '';
  box.className = 'person-menu profile-card'; // 프로필 카드와 같은 자리·모양 (아래쪽 시트)
  const title = document.createElement('div');
  title.className = 'pm-title pm-nick';
  title.textContent = '옆에 앉은 사람';
  title.dataset.seat = who.seat;
  net.who(who.seat); // 그 사람 별명을 받아서 맨 위에
  const say = document.createElement('button');
  say.textContent = '💬 한마디 건네기';
  say.addEventListener('click', () => {
    box.innerHTML = '';
    (shopInfo ? shopInfo.whispers : []).forEach((text, i) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.addEventListener('click', () => {
        closePersonMenu();
        net.whisper(who.seat, i);
      });
      box.append(b);
    });
  });
  const heart = document.createElement('button');
  heart.className = 'pm-heart';
  heart.textContent = '❤️ 하트 건네기';
  heart.addEventListener('click', () => {
    closePersonMenu();
    sendHeart(who);
  });
  const chat = document.createElement('button');
  chat.className = 'pm-talk';
  chat.textContent = '🗨️ 수다톡 걸기 · 🪙1';
  chat.title = '상대가 수락하면 소원 동전 1개가 쓰여요';
  chat.addEventListener('click', () => {
    closePersonMenu();
    askTalk(who);
  });
  box.append(title, say, chat, heart);
  box.hidden = false;
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, x - w / 2))}px`;
  box.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, y - h - 16))}px`;
}
document.addEventListener('pointerdown', (e) => {
  const box = $('person-menu');
  if (!box.hidden && !box.contains(e.target)) closePersonMenu();
});

// ---------- 1:1 수다톡 ----------
// 건 사람이 소원 동전 1개 (상대가 수락할 때만 쓰임). 둘만 보는 대화, 서버에 저장 안 함, 신고하면 최근 대화만 운영자에게
const talkState = { open: false, nick: '', seat: null };
function askTalk(who) {
  if (talkState.open) return toast('🗨️ 지금 나누는 수다톡을 먼저 닫아 주세요');
  if ((myWallet.coins || 0) < 1) return openShop('수다톡은 소원 동전 1개가 필요해요', 'coins');
  net.talkAsk(who.seat);
}
// 수다톡 평판: 👍 좋아요 · 👎 별로예요 (아직 없으면 '첫 수다톡')
function repText(r, short) {
  if (!r) return '';
  if (!r.up && !r.down) return short ? '' : ' · 🌱 첫 수다톡이에요';
  return ` · 👍 ${r.up}${r.down ? ` 👎 ${r.down}` : ''}`;
}
function askRate(nick) {
  const box = $('talk-invite');
  box.querySelector('.ti-text').textContent = `🗨️ ${talkName(nick)}과(와)의 수다톡 어땠어요?`;
  const yes = box.querySelector('.ti-yes');
  const no = box.querySelector('.ti-no');
  yes.textContent = '👍 좋아요';
  no.textContent = '👎 별로예요';
  const reset = () => {
    box.hidden = true;
    yes.textContent = '수락';
    no.textContent = '다음에';
  };
  yes.onclick = () => (reset(), net.rate(true));
  no.onclick = () => (reset(), net.rate(false));
  box.hidden = false;
  clearTimeout(showInvite.tm);
  showInvite.tm = setTimeout(reset, 20000);
}
const talkName = (n) => (n ? `${n} 님` : '가까이 있는 여행자');
function talkLine(text, me) {
  const li = document.createElement('div');
  li.className = 'tk-line' + (me ? ' me' : me === null ? ' sys' : '');
  li.textContent = text;
  const list = $('talk-list');
  list.append(li);
  while (list.children.length > 80) list.firstChild.remove();
  list.scrollTop = list.scrollHeight;
}
function showInvite(m) {
  const box = $('talk-invite');
  box.querySelector('.ti-text').textContent = `🗨️ ${talkName(m.nick)}이(가) 수다톡을 걸어왔어요${repText(m.rep)}`;
  box.querySelector('.ti-yes').textContent = '수락';
  box.querySelector('.ti-no').textContent = '다음에';
  box.hidden = false;
  clearTimeout(showInvite.tm);
  showInvite.tm = setTimeout(() => (box.hidden = true), 45000);
  box.querySelector('.ti-yes').onclick = () => {
    box.hidden = true;
    net.talkAns(m.id, true);
  };
  box.querySelector('.ti-no').onclick = () => {
    box.hidden = true;
    net.talkAns(m.id, false);
  };
}
const TALK_NO = { restricted: '🙏 여러 분의 신고가 모여 하루 동안 수다톡 신청을 쉬어요', wait: '⏳ 잠시 뒤에 다시 걸어 주세요', busy: '🙂 지금은 수다톡이 어려운 분이에요', 'busy-me': '🗨️ 지금 나누는 수다톡을 먼저 닫아 주세요', later: '🙂 지금은 어렵대요. 다음에 또 말 걸어 봐요', fast: '🐢 조금 천천히 보내 주세요' };
function onTalkMsg(m) {
  if (m.t === 'talkask') return showInvite(m);
  if (m.t === 'talkwait') return toast('🗨️ 수다톡을 걸었어요. 상대가 수락하면 시작돼요');
  if (m.t === 'talkno') return toast(m.reason === 'text' ? `🙅 ${m.error}` : TALK_NO[m.reason] || '지금은 어려워요');
  if (m.t === 'talkopen') {
    talkState.open = true;
    talkState.nick = m.nick;
    talkState.seat = m.with;
    talked.set(m.with, Date.now());
    $('talk-who').textContent = `🗨️ ${talkName(m.nick)}${repText(m.rep, true)}`;
    $('talk-list').innerHTML = '';
    talkLine('둘만 보는 대화예요. 서버에 남지 않고, 신고할 때만 최근 대화가 운영자에게 전달돼요.', null);
    $('talk').hidden = false;
    return;
  }
  if (m.t === 'talkmsg') {
    talkLine(m.text, m.me);
    if (!m.me && $('talk').classList.contains('mini')) $('talk').classList.add('new');
    return;
  }
  if (m.t === 'talkend') {
    if (!talkState.open) return;
    talkState.open = false;
    $('talk').hidden = true;
    $('talk').classList.remove('mini', 'new');
    toast(m.reason === 'me' ? '🗨️ 수다톡을 닫았어요' : m.reason === 'idle' ? '🗨️ 한동안 조용해서 수다톡이 닫혔어요' : `🗨️ ${talkName(talkState.nick)}이(가) 수다톡을 닫았어요`);
    if (m.canRate) setTimeout(() => askRate(m.nick), 1200);
    return;
  }
  if (m.t === 'talkrated') return toast(m.good ? '👍 좋아요를 남겼어요' : '👎 의견을 남겼어요. 고마워요');
  if (m.t === 'talkreported') return toast('🚨 신고했어요. 이 분은 다시 수다톡을 걸 수 없어요');
}
$('talk-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('talk-input').value.trim();
  if (!v) return;
  net.talk(v.slice(0, 80));
  $('talk-input').value = '';
});
$('talk-close').addEventListener('click', () => net.talkEnd());
$('talk-mini').addEventListener('click', () => $('talk').classList.toggle('mini') || $('talk').classList.remove('new'));
$('talk-report').addEventListener('click', () => {
  if (confirm('이 수다톡을 신고할까요?\n최근 대화가 운영자에게 전달되고, 서로 다시 수다톡을 걸 수 없어요.')) net.talkReport();
});

function sendHeart(who) {
  if (state.netStatus !== 'online' || state.seat == null) {
    toast('자리에 앉은 뒤에 하트를 보낼 수 있어요');
    return false;
  }
  const now = Date.now();
  if (now - lastHeartAt < 1500) return false;
  lastHeartAt = now;
  scene.heartFrom(scene.mySlot, who.slot, false, true);
  net.heart(who.seat);
}

// 지금 내 한마디의 무게 (서버와 같은 기준)
function myWeight() {
  const got = myWallet.hearts ? myWallet.hearts.received + myWallet.hearts.given * 0.5 : 0;
  let w = got >= 200 ? 4 : got >= 50 ? 3 : got >= 10 ? 2 : 1;
  if (['candle', 'flash', 'fireworks', 'bigfire'].some((k) => owned(k))) w += 1; // 소리 켜두기는 무게에 안 들어감
  return Math.min(5, w);
}

function addWood() {
  const now = Date.now();
  if (now - lastWoodAt < 2500) return;
  lastWoodAt = now;
  scene.throwWood(scene.mySlot, true);
  net.wood();
}

// 장작이 불에 닿는 순간: 내 장작이면 툭·화르륵·타닥타닥, 다른 사람 장작은 작게 타닥
scene.onWood = (self) => {
  if (!ambience.on) return;
  if (self) return ambience.woodIn();
  [0, 60, 130, 220].forEach((d) => setTimeout(() => ambience.on && ambience.scheduleOneCrackle(0.5), d));
};
// 불 크기 저장 (다시 들어와도 지난 시간만큼 줄어든 상태로 이어짐)
{
  const saved = store.get('fuel', null);
  if (saved && typeof saved.f === 'number') scene.fuel = Math.max(0.12, Math.min(1.4, saved.f - (Date.now() - saved.at) / (FUEL_SECONDS * 1000)));
  let warned = false;
  setInterval(() => {
    store.set('fuel', { f: scene.fuel, at: Date.now() });
    ambience.setFire && ambience.setFire(scene.fuelK());
    if (!warned && state.screen === 'ride' && (scene.fuel - 0.12) * FUEL_SECONDS < 240 && !store.get('fuelHint', false)) {
      warned = true;
      store.set('fuelHint', true);
      toast('🔥 장작이 얼마 남지 않았어요. 모닥불을 눌러 장작을 넣어 주세요');
    }
  }, 5000);
}
scene.onSkip = (last) => ambience.on && (last ? ambience.plop() : ambience.tick());
scene.onRock = () => ambience.on && ambience.knock && ambience.knock();
scene.sea.onHorn = (depth) => ambience.on && ambience.horn(depth); // 크루즈 뱃고동
// 물수제비가 배·암초에 맞으면
const BONK = { cruise: '🚢 퉁! 크루즈선에 맞고 튀어나왔어요', fishing: '🚤 통! 고깃배에 맞고 튀어나왔어요', yacht: '⛵ 퉁! 요트에 맞고 튀어나왔어요', ski: '🎿 앗, 수상스키 보트에 맞았어요', reef: '🪨 딱! 암초에 맞고 튀어나왔어요' };
scene.onBonk = (what) => BONK[what] && toast(BONK[what]);
// 물수제비 10번 넘으면 옆의 강아지·고양이가 좋아함
scene.onPetJoy = (n) => {
  if (!state.profile.pet) return;
  const name = state.profile.petName || (PETS[state.profile.pet] ? PETS[state.profile.pet][0] : '친구');
  toast(`🐾 ${n}번! ${name}이(가) 신났어요`);
  if (ambience.on) ambience.cheer(1, 0.6);
};
scene.onBird = () => ambience.on && ambience.honk && ambience.honk();

// ---------- 응원 한마디 (정해진 문구, 10초에 한 번) ----------
let lastSay = 0;
// 무게(1~5): 하트를 많이 받은 사람, 아이템을 쓰는 사람의 한마디일수록 높이·오래 떠오름
function showSay(text, me, w = 1) {
  const log = $('saylog');
  const el = document.createElement('div');
  el.className = 'say' + (me ? ' me' : '') + (w >= 3 ? ' heavy' : '');
  el.textContent = text;
  if (w >= 2) {
    const tag = document.createElement('span');
    tag.className = 'w';
    tag.textContent = '❤️'.repeat(Math.min(3, w - 1));
    el.append(tag);
  }
  const room = Math.max(200, window.innerHeight * 0.55);
  const rise = Math.min(room, 140 + (w - 1) * (room - 140) / 4);
  const dur = 9 + (w - 1) * 2.5;
  el.style.setProperty('--rise', `${Math.round(rise)}px`);
  el.style.setProperty('--dur', `${dur}s`);
  el.style.setProperty('--w', w);
  // 여러 개가 겹치지 않게 좌우 자리를 번갈아
  showSay.lane = ((showSay.lane || 0) + 1) % 3;
  el.style.setProperty('--x', `${Math.round(showSay.lane * Math.min(70, window.innerWidth * 0.12) + Math.random() * 12)}px`);
  log.append(el);
  while (log.children.length > 7) log.firstChild.remove(); // 한꺼번에 많이 오면 오래된 것부터 정리
  setTimeout(() => el.remove(), dur * 1000 + 200);
  return el;
}
// ---------- 한마디: 고르기 · 랜덤 · 직접 쓰기(15자, 10분에 한 번) ----------
const CUSTOM_GAP = 10 * 60 * 1000;
let customNext = store.get('customNext', 0);
let customTimer = null;
function fmtWait(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function canSay() {
  const wait = 10000 - (Date.now() - lastSay);
  if (wait > 0) return toast(`한마디는 10초에 한 번 할 수 있어요 (${Math.ceil(wait / 1000)}초 뒤)`), false;
  if (state.netStatus !== 'online' || state.seat == null) return toast('자리에 앉은 뒤에 할 수 있어요'), false;
  return true;
}
function sayPreset(i) {
  $('saypick').hidden = true;
  if (!canSay()) return;
  lastSay = Date.now();
  showSay(shopInfo.sayings[i], true, myWeight());
  net.say(i);
  logTrip('says');
}
function renderCustomRow() {
  const row = $('saypick').querySelector('.say-custom');
  if (!row) return;
  const left = customNext - Date.now();
  const input = row.querySelector('input');
  const btn = row.querySelector('button');
  const note = row.querySelector('.say-note');
  const locked = left > 0;
  input.disabled = locked;
  btn.disabled = locked;
  note.textContent = locked ? `⏳ 다음 한마디까지 ${fmtWait(left)}` : `직접 쓰기 · ${[...input.value].length}/15자 · 10분에 한 번`;
  note.classList.toggle('wait', locked);
  clearTimeout(customTimer);
  if (locked && !$('saypick').hidden) customTimer = setTimeout(renderCustomRow, 1000);
}
function placeSayPick() {
  const pick = $('saypick');
  // PC: 한마디 버튼 바로 위에 붙여서
  if (innerWidth >= 900) {
    const r = $('open-say').getBoundingClientRect();
    pick.classList.add('anchored');
    pick.style.left = 'auto';
    pick.style.right = `${Math.max(12, innerWidth - r.right)}px`;
    pick.style.bottom = `${innerHeight - r.top + 10}px`;
  } else {
    pick.classList.remove('anchored');
    pick.style.left = pick.style.right = pick.style.bottom = '';
  }
}
$('open-say').addEventListener('click', () => {
  const pick = $('saypick');
  if (!pick.hidden) return (pick.hidden = true);
  if (!shopInfo) return toast('잠시 후 다시 눌러 주세요');
  pick.innerHTML = '';
  const grid = document.createElement('div');
  grid.className = 'say-grid';
  shopInfo.sayings.forEach((text, i) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.addEventListener('click', () => sayPreset(i));
    grid.append(b);
  });
  pick.append(grid);
  const rnd = document.createElement('button');
  rnd.className = 'say-random';
  rnd.textContent = '🎲 아무 말이나 (랜덤 한마디)';
  rnd.addEventListener('click', () => sayPreset(Math.floor(Math.random() * shopInfo.sayings.length)));
  pick.append(rnd);
  const row = document.createElement('form');
  row.className = 'say-custom';
  row.innerHTML = '<div class="say-in"><input maxlength="15" placeholder="직접 쓰기 (15자)" enterkeyhint="send" autocomplete="off"><button class="btn primary" type="submit">보내기</button></div><div class="say-note"></div>';
  const input = row.querySelector('input');
  input.addEventListener('input', () => {
    // 글자 수는 한글 기준으로 15자
    const chars = [...input.value];
    if (chars.length > 15) input.value = chars.slice(0, 15).join('');
    renderCustomRow();
  });
  row.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.replace(/\s+/g, ' ').trim();
    if (!text) return input.focus();
    if (customNext > Date.now()) return renderCustomRow();
    if (!canSay()) return;
    lastSay = Date.now();
    customNext = Date.now() + CUSTOM_GAP;
    store.set('customNext', customNext);
    const el = showSay(text, true, myWeight());
    if (el) {
      el.classList.add('pending');
      setTimeout(() => el.classList.remove('pending'), 3000);
    }
    net.sayText(text);
    logTrip('says');
    input.value = '';
    renderCustomRow();
    toast(`💬 보냈어요 · 다음 직접 한마디는 10분 뒤 (${fmtWait(CUSTOM_GAP)})`);
  });
  pick.append(row);
  placeSayPick();
  pick.hidden = false;
  renderCustomRow();
});
addEventListener('resize', () => !$('saypick').hidden && placeSayPick());
// 바깥을 누르면 문구 고르기 닫기
document.addEventListener('click', (e) => {
  const pick = $('saypick');
  if (!pick.hidden && !pick.contains(e.target) && e.target.closest('#open-say') === null) pick.hidden = true;
});

// ---------- 배경음 (파도·바람·모닥불) ----------
function soundButton() {
  const on = ambience.on;
  $('toggle-sound').setAttribute('aria-pressed', String(on));
  $('toggle-sound').title = on ? '소리 끄기' : '소리 켜기';
}
$('toggle-sound').addEventListener('click', async () => {
  if (ambience.on) {
    ambience.stop();
    store.set('sound', false);
  } else {
    await ambience.start();
    store.set('sound', true);
  }
  soundButton();
  syncIosBed();
});
// ---------- 아이폰: 화면을 꺼도 들리게 (음원 파일로 재생) ----------
// 아이폰은 브라우저가 직접 만드는 소리를 앱을 벗어나면 멈춤 → 미리 만든 4분 음원(파도·바람·모닥불)을 반복 재생
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let bedAudio = null;
function syncIosBed() {
  if (!IS_IOS) return;
  const want = owned('bgsound') && keepSound && ambience.on;
  if (want) {
    if (!bedAudio) {
      bedAudio = new Audio('audio/ambience.m4a');
      bedAudio.loop = true;
      bedAudio.preload = 'auto';
    }
    if (bedAudio.paused) bedAudio.play().catch(() => {});
    ambience.setBeds(false); // 같은 소리가 두 번 나지 않게
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: '이불 밖은 추우니까', artist: '파도·바람·모닥불 소리', artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] });
        navigator.mediaSession.setActionHandler('play', () => bedAudio && bedAudio.play());
        navigator.mediaSession.setActionHandler('pause', () => bedAudio && bedAudio.pause());
      } catch {
        /* 지원하지 않음 */
      }
    }
  } else {
    if (bedAudio && !bedAudio.paused) bedAudio.pause();
    ambience.setBeds(true);
  }
}
// 아이폰은 사용자가 누를 때만 재생을 시작할 수 있어서, 화면을 누를 때마다 맞춰 둠
document.addEventListener('pointerup', () => IS_IOS && syncIosBed(), { passive: true });

// ---------- 잠들 때까지 소리 켜두기 (유료) ----------
// 산 사람은 다른 창으로 옮기거나 화면을 꺼도 소리가 계속 (무료는 배터리를 위해 멈춤)
let keepSound = store.get('keepSound', true);
let sleepTimer = null;
let sleepAt = 0;
const keepOn = () => owned('bgsound') && keepSound;
document.addEventListener('visibilitychange', () => {
  // 다른 창에 자리를 넘겼던 창으로 돌아오면 이 창이 다시 자리를 이어받음
  if (!document.hidden && net.replaced) {
    net.replaced = false;
    net.retry = 0;
    net.connect();
  }
  if (document.hidden && keepOn()) return;
  ambience.setHidden(document.hidden);
  music.setHidden(document.hidden);
});
function setSleep(min) {
  clearTimeout(sleepTimer);
  sleepTimer = null;
  sleepAt = 0;
  if (!min) return toast('⏲ 잠자기 타이머를 껐어요');
  sleepAt = Date.now() + min * 60000;
  sleepTimer = setTimeout(() => {
    sleepAt = 0;
    ambience.stop();
    music.stop();
    store.set('sound', false);
    store.set('music', false);
    soundButton();
    musicButton();
    syncIosBed();
    toast('🌙 잘 자요. 소리를 껐어요');
  }, min * 60000);
  toast(`⏲ ${min >= 60 ? `${min / 60}시간` : `${min}분`} 뒤에 소리가 서서히 꺼져요`);
}
function openSleepMenu(anchor) {
  const box = $('sleep-menu');
  if (!box.hidden) return (box.hidden = true);
  box.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'pm-title';
  title.textContent = sleepAt ? `⏲ ${Math.ceil((sleepAt - Date.now()) / 60000)}분 뒤 꺼짐` : '🎧 잠들 때까지 소리 켜두기';
  const keep = document.createElement('button');
  keep.textContent = keepSound ? '✅ 창을 나가도 소리 계속 (켜짐)' : '⬜ 창을 나가도 소리 계속 (꺼짐)';
  keep.addEventListener('click', () => {
    keepSound = !keepSound;
    store.set('keepSound', keepSound);
    box.hidden = true;
    syncIosBed();
    toast(keepSound ? '🎧 다른 창으로 옮겨도 소리가 계속 나와요' : '🎧 창을 나가면 소리가 멈춰요');
  });
  box.append(title, keep);
  for (const [m, label] of [[30, '⏲ 30분 뒤 끄기'], [60, '⏲ 1시간 뒤 끄기'], [120, '⏲ 2시간 뒤 끄기'], [0, '타이머 없음']]) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', () => {
      box.hidden = true;
      setSleep(m);
    });
    box.append(b);
  }
  box.hidden = false;
  const r = anchor.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, r.right - box.offsetWidth))}px`;
  box.style.top = `${Math.max(8, r.top - box.offsetHeight - 10)}px`;
}
document.addEventListener('pointerdown', (e) => {
  const box = $('sleep-menu');
  if (!box.hidden && !box.contains(e.target) && !e.target.closest('[data-item="bgsound"]')) box.hidden = true;
});

// ---------- 음악 (기본은 꺼짐, 시간대에 맞는 분위기) ----------
function musicMood() {
  const sun = scene.sunInfo();
  if (sun.elevation < -7) return 'night';
  return state.event && PLACES[state.event.place].kind === 'sunset' ? 'sunset' : 'sunrise';
}
function musicButton() {
  $('toggle-music').setAttribute('aria-pressed', String(music.on));
  $('toggle-music').title = music.on ? '음악 끄기' : '음악 켜기';
}
$('toggle-music').addEventListener('click', async () => {
  if (music.on) {
    music.stop();
    store.set('music', false);
    toast('🎵 음악을 껐어요');
  } else {
    music.setMood(musicMood());
    await music.start();
    store.set('music', true);
    toast('🎵 잔잔한 음악을 틀었어요');
  }
  musicButton();
});
setInterval(() => music.on && music.setMood(musicMood()), 15000);

// 지금 흐르는 곡 카드 (곡이 시작될 때 잠깐 은은하게) + 우리 음악 목록
const LINK_NAMES = { melon: '멜론', genie: '지니', spotify: '스포티파이', youtube: '유튜브 뮤직', apple: '애플 뮤직' };
function trackLinks(t) {
  return Object.entries(t.links || {}).filter(([k, u]) => LINK_NAMES[k] && /^https:\/\//.test(u));
}
let npTimer = null;
music.onTrack = (t) => {
  $('np-title').textContent = t.title;
  $('np-artist').textContent = t.artist ? ` · ${t.artist}` : '';
  $('np-listen').hidden = !trackLinks(t).length;
  const el = $('nowplay');
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(npTimer);
  npTimer = setTimeout(() => el.classList.remove('show'), 9000);
  setTimeout(() => !el.classList.contains('show') && (el.hidden = true), 10500);
};
$('np-listen').addEventListener('click', () => {
  if (!music.current) return;
  net.stat('musiclink');
  openMusicList(music.current);
});
function openMusicList(focus) {
  const box = $('track-list');
  box.innerHTML = '';
  const list = music.allTracks();
  for (const t of focus ? [focus, ...list.filter((x) => x.file !== focus.file)] : list) {
    const row = document.createElement('div');
    row.className = 'track' + (focus && t.file === focus.file ? ' on' : '');
    row.innerHTML = '<div class="tr-name"><b></b><span></span></div><div class="tr-links"></div>';
    row.querySelector('b').textContent = t.title;
    row.querySelector('span').textContent = t.artist || '';
    for (const [k, u] of trackLinks(t)) {
      const a = document.createElement('a');
      a.href = u;
      a.target = '_blank';
      a.rel = 'noopener';
      a.className = 'tr-link ' + k;
      a.textContent = LINK_NAMES[k];
      a.addEventListener('click', () => net.stat('musiclink'));
      row.querySelector('.tr-links').append(a);
    }
    box.append(row);
  }
  if ($('menu').open) $('menu').close();
  $('musicdlg').showModal();
}
$('menu-music').addEventListener('click', () => openMusicList(null));
$('menu-nick').addEventListener('click', () => {
  $('menu').close();
  $('nick-input').value = state.profile.name || '';
  $('nick-pet').value = state.profile.petName || '';
  $('nick-pet-wrap').hidden = !state.profile.pet;
  $('nick-tag').checked = !!state.profile.tag;
  $('nick-see').checked = scene.showTags;
  const w = myWallet || {};
  const signed = !!w.email;
  $('nick-prof-lock').textContent = signed ? `· ${w.email}` : '(로그인하면 쓸 수 있어요)';
  $('nick-photo').disabled = !signed || !w.photo;
  $('nick-photo').checked = !!w.photoOn;
  $('nick-photo-img').hidden = !w.photo;
  if (w.photo) $('nick-photo-img').src = w.photo;
  $('nick-link').disabled = !signed;
  $('nick-link').value = w.link || '';
  $('nickdlg').showModal();
});
$('nick-form').addEventListener('submit', (e) => {
  if (!(e.submitter && e.submitter.value === 'save')) return;
  const v = $('nick-input').value.trim().slice(0, 10);
  const pn = $('nick-pet').value.trim().slice(0, 8);
  const tag = $('nick-tag').checked;
  state.profile.name = v;
  state.profile.petName = pn;
  state.profile.tag = tag;
  store.set('name', v);
  store.set('petName', pn);
  store.set('tag', tag);
  scene.showTags = $('nick-see').checked;
  store.set('showTags', scene.showTags);
  $('nick').value = v;
  $('petname').value = pn;
  $('tag-on').checked = tag;
  if (scene.self) Object.assign(scene.self, { name: v, petName: pn, tag });
  net.nick(v, pn, tag);
  const w = myWallet || {};
  if (w.email && ($('nick-photo').checked !== !!w.photoOn || $('nick-link').value.trim() !== (w.link || ''))) net.profile($('nick-photo').checked, $('nick-link').value.trim());
  if (state.netStatus !== 'online') toast(v ? `🙂 별명을 "${v}"(으)로 바꿨어요` : '🙂 별명을 지웠어요');
});
$('music-close').addEventListener('click', () => $('musicdlg').close());
// 곡 정보가 있을 때만 메뉴에 보임
setTimeout(function checkTracks() {
  if (music.tracks) $('menu-music').hidden = !music.allTracks().length;
  else setTimeout(checkTracks, 2000);
}, 1500);
setInterval(soundButton, 1000);

// ---------- 별자리 보기 (기본은 끔, 기기에 기억) ----------
function setConstellations(on) {
  scene.night.showConstellations = on;
  $('toggle-stars').setAttribute('aria-pressed', String(on));
  $('toggle-stars').title = on ? '별자리 숨기기' : '별자리 보기';
  store.set('constellations', on);
}
setConstellations(store.get('constellations', false) === true);
$('toggle-stars').addEventListener('click', () => {
  const on = !scene.night.showConstellations;
  setConstellations(on);
  toast(on ? '별자리 선과 이름을 보여드려요' : '별자리를 숨겼어요');
});

// ---------- 창 바깥(어두운 여백)을 누르면 닫기 ----------
document.querySelectorAll('dialog.modal').forEach((dlg) =>
  dlg.addEventListener('click', (e) => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) dlg.close();
  }),
);

// ---------- 알림 ----------
var toastTimer = null; // var: 맨 위 코드(로그인 실패 안내 등)에서 먼저 불려도 안전
// 안내 말풍선: ✕나 말풍선을 누르면 바로 닫힘
$('toast').addEventListener('click', () => {
  clearTimeout(toastTimer);
  $('toast').hidden = true;
});
function toast(msg) {
  const el = $('toast');
  // 창(dialog)이 열려 있으면 그 창 안에 띄워야 가려지지 않음
  const dlg = [...document.querySelectorAll('dialog[open]')].pop();
  const host = dlg || document.body;
  if (el.parentNode !== host) host.append(el);
  $('toast-msg').textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3600);
}

function hash(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// ---------- 2.5D 입체 카드 (승차권·인증 사진·귀가 인증) ----------
// 손가락으로 옆으로 밀거나 마우스를 올리면 카드가 입체로 기울고 반짝이는 빛이 지나감.
// 탑승 중엔 휴대폰 기울기도 따라감, 가만히 두면 아주 천천히 살랑 (불멍처럼 차분하게)
function make3d(img) {
  if (!img || img.closest('.card3d')) return;
  const wrap = document.createElement('div');
  wrap.className = 'card3d';
  const inner = document.createElement('div');
  inner.className = 'c3-inner';
  const shine = document.createElement('div');
  shine.className = 'c3-shine';
  img.parentNode.insertBefore(wrap, img);
  inner.append(img, shine);
  wrap.append(inner);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tx = 0;
  let ty = 0;
  let x = 0;
  let y = 0;
  let touchedAt = 0;
  const lim = (v) => Math.max(-1, Math.min(1, v));
  wrap.addEventListener('pointermove', (e) => {
    const r = wrap.getBoundingClientRect();
    tx = lim(((e.clientX - r.left) / r.width) * 2 - 1);
    ty = lim(((e.clientY - r.top) / r.height) * 2 - 1);
    touchedAt = performance.now();
  });
  wrap.addEventListener('pointerleave', () => {
    tx = 0;
    ty = 0;
  });
  const loop = (now) => {
    if (!wrap.isConnected) return;
    if (wrap.offsetParent !== null && !reduce) {
      if (now - touchedAt > 1500) {
        // 탑승 중 휴대폰 기울기, 아니면 아주 천천히 살랑
        if (scene.tiltB != null && state.screen === 'ride') {
          tx = lim((scene.tiltG || 0) / 25);
          ty = lim(((scene.tiltB || 0) - 40) / 30);
        } else {
          tx = Math.sin(now / 2600) * 0.22;
          ty = Math.cos(now / 3300) * 0.12;
        }
      }
      x += (tx - x) * 0.12;
      y += (ty - y) * 0.12;
      inner.style.transform = `rotateY(${(x * 12).toFixed(2)}deg) rotateX(${(-y * 9).toFixed(2)}deg)`;
      shine.style.backgroundPosition = `${(50 + x * 45).toFixed(1)}% ${(50 + y * 45).toFixed(1)}%`;
      shine.style.opacity = (0.35 + 0.45 * Math.min(1, Math.hypot(x, y) * 1.4)).toFixed(2);
      inner.style.boxShadow = `${(-x * 14).toFixed(1)}px ${(10 + y * 8).toFixed(1)}px 26px rgba(0,0,0,0.32)`;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
['ticket-img', 'card-img', 'home-img'].forEach((id) => make3d($(id)));

// ---------- 화면 확대·밀림 되돌리기 ----------
// 아이폰에서 글자를 쓰고 나면 확대된 채로 남거나 화면이 밀릴 때가 있어, 칸을 벗어나면 원래 크기·위치로 되돌림
(function keepViewport() {
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;
  const base = meta.getAttribute('content');
  const reset = () => {
    // 잠깐 최대 배율을 1로 묶었다가 풀면 아이폰이 원래 크기로 돌아옴 (손가락 확대는 그대로 가능)
    meta.setAttribute('content', `${base}, maximum-scale=1`);
    setTimeout(() => meta.setAttribute('content', base), 300);
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  };
  document.addEventListener('focusout', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) setTimeout(reset, 50);
  });
  document.addEventListener('close', reset, true); // 창(dialog)을 닫을 때
  window.addEventListener('orientationchange', () => setTimeout(reset, 300));
  document.addEventListener('visibilitychange', () => !document.hidden && reset());
  if (window.visualViewport) {
    // 확대 안 됐는데 화면만 밀려 있으면 제자리로
    window.visualViewport.addEventListener('resize', () => {
      if (Math.abs(window.visualViewport.scale - 1) < 0.01 && (window.scrollX || window.scrollY) && state.screen === 'ride') window.scrollTo(0, 0);
    });
  }
})();

// ---------- 시작 ----------
applyEvent(pickEvent(realNow()));
buildPicker();
document.fonts && document.fonts.ready.then(refreshPicker);
requestAnimationFrame(frame);

// 새 버전으로 새로 고침된 경우 바로 다시 탑승
(() => {
  let auto = false;
  try {
    auto = sessionStorage.getItem('haedoti.autoboard') === '1';
    sessionStorage.removeItem('haedoti.autoboard');
  } catch {
    /* 저장 불가 */
  }
  if (!auto) return;
  wzQuick = true; // 단계 화면을 건너뛰고 지난 모습 그대로 바로 발권
  $('board-form').requestSubmit();
  const iv = setInterval(() => {
    if (state.screen === 'ticket') {
      clearInterval(iv);
      $('board').click();
    }
  }, 200);
  setTimeout(() => clearInterval(iv), 10000);
})();

// 개발·시험용
window.__haedoti = { state, scene, net, solarPosition, EVENT_AFTERGLOW_MS, setClock, ambience };
window.__showSay = showSay;

// 첫 화면 제목을 한 줄에 꽉 차게: 넘치면 글자 크기를 줄이고, 남으면 원래 크기까지 키움
function fitHomeTitle() {
  const el = $('home-title');
  if (!el || !el.offsetParent) return;
  el.style.fontSize = '';
  const max = parseFloat(getComputedStyle(el).fontSize);
  // 넘치면 폭 비율만큼 한 번에 줄이고, 그래도 넘치면 조금씩 더
  if (el.scrollWidth > el.clientWidth + 1) {
    let size = Math.floor(max * (el.clientWidth / el.scrollWidth) * 0.98 * 2) / 2;
    el.style.fontSize = `${size}px`;
    for (let i = 0; i < 10 && el.scrollWidth > el.clientWidth + 1 && size > 12; i++) {
      size -= 1;
      el.style.fontSize = `${size}px`;
    }
  }
}
fitHomeTitle();
addEventListener('resize', fitHomeTitle);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitHomeTitle);
if (document.fonts) document.fonts.addEventListener?.('loadingdone', fitHomeTitle);

// ---------- 언어 바꾸기 ----------
// 언어 버튼은 lang/index.js 목록대로 자동 생성
{
  const box = $('lang-switch');
  for (const l of LANGS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lang-btn';
    b.dataset.lang = l.code;
    b.textContent = l.label;
    box.append(b);
  }
}
function refreshLang() {
  applyI18n();
  document.querySelectorAll('.lang-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === getLang())));
  buildPicker();
  renderDepartures();
  renderDaily();
  fitHomeTitle();
  // 언어별 손글씨 글꼴을 받은 뒤 제목 크기를 다시 맞춤
  const fam = getComputedStyle(document.documentElement).getPropertyValue('--title').split(',')[0].trim();
  if (document.fonts && fam) document.fonts.load(`40px ${fam}`, $('home-title').textContent).then(fitHomeTitle, () => {});
  setTimeout(fitHomeTitle, 1200);
}
document.querySelectorAll('.lang-btn').forEach((b) =>
  b.addEventListener('click', () => {
    setLang(b.dataset.lang);
    refreshLang();
  }),
);
refreshLang();
startAutoTranslate();

// 처음 뜰 때 로딩 화면: 글꼴·그림이 준비되면 (최소 0.8초, 최대 5초) 부드럽게 사라짐
(function hideSplash() {
  const sp = document.getElementById('splash');
  if (!sp) return;
  const t0 = performance.now();
  let gone = false;
  const done = () => {
    if (gone) return;
    gone = true;
    setTimeout(() => {
      sp.classList.add('done');
      setTimeout(() => sp.remove(), 600);
    }, Math.max(0, 800 - (performance.now() - t0)));
  };
  const loaded = new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true })));
  const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.all([loaded, fonts]).then(done, done);
  setTimeout(done, 5000);
})();
