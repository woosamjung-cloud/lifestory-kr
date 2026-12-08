// 실시간 하늘·바다·해변 장면
// 실제 해의 고도와 방위각에 맞춰 하늘색이 바뀌고 해가 뜨고 집니다.

import { solarPosition, PLACES, HORIZON_ELEVATION } from './sun.js';
import { drawCritterFast, drawPet, drawWalker, drawPettingArm, BREEDS, drawRaincoatSeated } from './characters.js';
import { localizeCtx } from './i18n.js';
import { cameraFor } from './camera.js';
import { NightSky } from './nightsky.js';
import { Whale } from './whale.js';
import { SeaLife } from './sealife.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(c1, c2, t) {
  const a = typeof c1 === 'string' ? hexToRgb(c1) : c1;
  const b = typeof c2 === 'string' ? hexToRgb(c2) : c2;
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// 해 고도별 하늘색 [고도, 천정색, 수평선색]
const SKY = [
  [-18, '#03050d', '#080d22'],
  [-12, '#060b20', '#141c44'],
  [-8, '#0d1636', '#2c2d63'],
  [-5, '#1a2757', '#6d4a7c'],
  [-2.5, '#2a3c78', '#d26f5f'],
  [0, '#3a5795', '#ff965a'],
  [3, '#4a74b2', '#ffbe7a'],
  [7, '#5290d3', '#ffdcb0'],
  [15, '#3f84d6', '#bfe1f8'],
  [40, '#2f75cc', '#a9d6f5'],
];

function skyColors(e) {
  if (e <= SKY[0][0]) return [hexToRgb(SKY[0][1]), hexToRgb(SKY[0][2])];
  for (let i = 1; i < SKY.length; i++) {
    if (e <= SKY[i][0]) {
      const t = (e - SKY[i - 1][0]) / (SKY[i][0] - SKY[i - 1][0]);
      return [mix(SKY[i - 1][1], SKY[i][1], t), mix(SKY[i - 1][2], SKY[i][2], t)];
    }
  }
  const last = SKY[SKY.length - 1];
  return [hexToRgb(last[1]), hexToRgb(last[2])];
}

// 간단한 고정 난수 (매번 같은 별 배치)
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}


// ---------- 구름 모양 (흰 마스크) ----------
// cumulus 뭉게구름 · tower 여름 쌘구름 · stratus 흐린 날 층구름 · nimbus 비구름 · mackerel 가을 비늘구름 · cirrus 새털구름
function makeCloudMask(kind, k) {
  const sizes = { cumulus: [420, 150], tower: [360, 320], anvil: [560, 360], stratocu: [760, 170], fractus: [300, 90], alto: [520, 150], stratus: [700, 160], nimbus: [700, 200], mackerel: [520, 160], cirrus: [600, 110] };
  const [w, h] = sizes[kind] || sizes.cumulus;
  const m = document.createElement('canvas');
  m.width = w;
  m.height = h;
  const g = m.getContext('2d');
  let r = (k + 1) * 9301 + kind.length * 77;
  const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
  const puff = (px, py, pr, a0 = 0.55) => {
    const rg = g.createRadialGradient(px, py, 0, px, py, pr);
    rg.addColorStop(0, `rgba(255,255,255,${a0})`);
    rg.addColorStop(0.6, `rgba(255,255,255,${a0 * 0.6})`);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  };
  // 또렷한 뭉게 덩어리: 가운데는 진하고 가장자리만 짧게 흐려짐 (콜리플라워 같은 윤곽)
  const hard = (px, py, pr, a0 = 0.9) => {
    const rg = g.createRadialGradient(px, py, 0, px, py, pr);
    rg.addColorStop(0, `rgba(255,255,255,${a0})`);
    rg.addColorStop(0.72, `rgba(255,255,255,${a0 * 0.85})`);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  };
  // 납작한 타원 조각 (비늘구름·층적운)
  const oval = (px, py, rx, ry, a0) => {
    g.save();
    g.translate(px, py);
    g.scale(1, ry / rx);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    rg.addColorStop(0, `rgba(255,255,255,${a0})`);
    rg.addColorStop(0.6, `rgba(255,255,255,${a0 * 0.7})`);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(-rx, -rx, rx * 2, rx * 2);
    g.restore();
  };
  // 전체를 타원으로 흐리게 (네모 무늬처럼 보이지 않게)
  const ovalFade = () => {
    g.save();
    g.globalCompositeOperation = 'destination-in';
    g.translate(w / 2, h / 2);
    g.scale(1, h / w);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    rg.addColorStop(0, 'rgba(0,0,0,1)');
    rg.addColorStop(0.55, 'rgba(0,0,0,0.9)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(-w / 2, -w / 2, w, w);
    g.restore();
  };
  const flatBottom = (base) => {
    g.globalCompositeOperation = 'destination-out';
    const cut = g.createLinearGradient(0, base - h * 0.02, 0, base + h * 0.1);
    cut.addColorStop(0, 'rgba(0,0,0,0)');
    cut.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = cut;
    g.fillRect(0, base - h * 0.02, w, h);
    g.globalCompositeOperation = 'source-over';
  };
  if (kind === 'cumulus' || kind === 'tower') {
    const tall = kind === 'tower';
    const base = h * (tall ? 0.85 : 0.72);
    const tops = [];
    for (let i = 0; i < (tall ? 46 : 34); i++) {
      const u = rnd();
      const hump = Math.sin(u * Math.PI);
      const px = w * (0.12 + 0.76 * u);
      const pr = h * (tall ? 0.08 + 0.14 * hump : 0.12 + 0.2 * hump) * (0.6 + 0.6 * rnd());
      const py = base - pr * 0.5 - (tall ? h * 0.55 * hump * rnd() : pr * 0.9 * rnd() * hump);
      hard(px, py, pr);
      tops.push([px, py, pr]);
    }
    // 윗가장자리 작은 혹들: 뭉게뭉게한 윤곽
    for (const [px, py, pr] of tops) if (rnd() < 0.6) hard(px + (rnd() - 0.5) * pr, py - pr * 0.65, pr * (0.35 + 0.25 * rnd()), 0.85);
    flatBottom(base);
  } else if (kind === 'anvil') {
    // 쌘비구름: 아래는 솟은 기둥, 꼭대기는 넓게 퍼진 모루(여름 오후의 웅장한 구름)
    const base = h * 0.9;
    for (let i = 0; i < 44; i++) {
      const u = rnd();
      const px = w * (0.32 + 0.36 * u);
      const pr = h * (0.07 + 0.09 * Math.sin(u * Math.PI)) * (0.7 + 0.6 * rnd());
      hard(px, base - pr * 0.4 - h * 0.62 * rnd(), pr);
    }
    for (let i = 0; i < 40; i++) {
      const u = rnd();
      const px = w * (0.06 + 0.88 * u);
      const pr = h * (0.05 + 0.06 * rnd());
      puff(px, h * (0.16 + 0.08 * rnd()) + Math.abs(u - 0.5) * h * 0.06, pr, 0.5);
    }
    flatBottom(base);
  } else if (kind === 'stratocu') {
    // 층적운: 둥근 덩어리가 두세 줄 두루마리처럼 이어진 띠 (구름 사이로 하늘이 조금씩)
    for (let row = 0; row < 3; row++) {
      const y = h * (0.35 + row * 0.18);
      for (let i = 0; i < 16; i++) {
        const px = w * (0.04 + i * 0.062 + (rnd() - 0.5) * 0.02 + (row % 2) * 0.03);
        oval(px, y + (rnd() - 0.5) * h * 0.06, w * (0.05 + 0.025 * rnd()), h * (0.12 + 0.06 * rnd()), 0.6);
      }
    }
  } else if (kind === 'fractus') {
    // 조각구름: 비구름 아래로 빠르게 흘러가는 찢긴 작은 조각
    for (let i = 0; i < 16; i++) {
      const px = w * (0.15 + 0.7 * rnd());
      puff(px, h * (0.35 + 0.35 * rnd()), h * (0.12 + 0.18 * rnd()), 0.4);
    }
  } else if (kind === 'alto') {
    // 고적운: 하늘 중간쯤 몽글몽글한 양떼 무리
    for (let i = 0; i < 26; i++) {
      const px = w * (0.1 + 0.8 * rnd());
      const py = h * (0.3 + 0.4 * rnd());
      oval(px, py, w * (0.035 + 0.02 * rnd()), h * (0.09 + 0.05 * rnd()), 0.55);
    }
    ovalFade();
  } else if (kind === 'stratus' || kind === 'nimbus') {
    // 하늘을 넓게 덮는 낮고 평평한 층, 아래로 갈수록 짙음
    const dark = kind === 'nimbus';
    for (let i = 0; i < 60; i++) {
      const px = w * rnd();
      const py = h * (0.3 + 0.45 * rnd());
      puff(px, py, h * (0.25 + 0.25 * rnd()), dark ? 0.5 : 0.35);
    }
    if (dark) {
      // 비가 내리는 줄기 (아래로 흐릿하게)
      for (let i = 0; i < 14; i++) {
        const px = w * (0.1 + 0.8 * rnd());
        const lg = g.createLinearGradient(0, h * 0.6, 0, h);
        lg.addColorStop(0, 'rgba(255,255,255,0.25)');
        lg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = lg;
        g.fillRect(px, h * 0.6, w * 0.04 * (0.5 + rnd()), h * 0.4);
      }
    }
  } else if (kind === 'mackerel') {
    // 가을 비늘구름: 납작한 작은 조각이 물결처럼 줄지어, 가운데는 진하고 바깥으로 갈수록 성기게
    for (let row = 0; row < 6; row++) {
      const y = h * (0.2 + row * 0.11);
      const wob = (rnd() - 0.5) * 0.06;
      for (let i = 0; i < 16; i++) {
        const u = i / 15;
        const px = w * (0.06 + u * 0.88 + (row % 2) * 0.025 + (rnd() - 0.5) * 0.02);
        const py = y + Math.sin(u * 6 + row) * h * 0.03 + wob * h;
        if (rnd() < 0.15) continue; // 군데군데 빈 곳
        oval(px, py, w * (0.022 + 0.014 * rnd()), h * (0.045 + 0.02 * rnd()), 0.55);
      }
    }
    ovalFade();
  } else {
    // 새털구름: 높은 하늘에 가늘게 흩날림
    for (let i = 0; i < 10; i++) {
      const y = h * (0.2 + 0.6 * rnd());
      const x0 = w * 0.1 * rnd();
      g.strokeStyle = `rgba(255,255,255,${0.25 + 0.2 * rnd()})`;
      g.lineWidth = 2 + rnd() * 4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0, y);
      g.bezierCurveTo(w * 0.35, y - h * 0.15 * rnd(), w * 0.6, y + h * 0.1 * rnd(), w * (0.8 + 0.18 * rnd()), y - h * 0.25 * rnd());
      g.stroke();
    }
  }
  // 가장자리를 부드럽게 지워 네모난 경계가 보이지 않게
  g.globalCompositeOperation = 'destination-in';
  const fx = g.createLinearGradient(0, 0, w, 0);
  fx.addColorStop(0, 'rgba(0,0,0,0)');
  fx.addColorStop(0.15, 'rgba(0,0,0,1)');
  fx.addColorStop(0.85, 'rgba(0,0,0,1)');
  fx.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fx;
  g.fillRect(0, 0, w, h);
  const fy = g.createLinearGradient(0, 0, 0, h);
  fy.addColorStop(0, 'rgba(0,0,0,0)');
  fy.addColorStop(0.18, 'rgba(0,0,0,1)');
  fy.addColorStop(0.85, 'rgba(0,0,0,1)');
  fy.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fy;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  return m;
}

// 날씨와 계절에 맞는 구름 무리 (종류, 높이, 크기)
function cloudPlan(sky, pty, month) {
  const season = month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter';
  const list = [];
  const add = (kind, n, y0, y1, w0, w1) => {
    for (let i = 0; i < n; i++) list.push({ kind, y: y0 + (y1 - y0) * ((i * 0.618) % 1), w: w0 + (w1 - w0) * ((i * 0.37) % 1) });
  };
  const snow = [3, 7].includes(pty);
  if (pty) {
    // 비·눈: 낮고 짙은 비구름 + 그 아래로 빨리 흐르는 조각구름 (눈은 옅고 포근한 회색)
    add('nimbus', snow ? 2 : 3, 0.15, 0.55, 0.9, 1.2);
    add('stratus', 2, 0.05, 0.3, 0.9, 1.1);
    add('fractus', snow ? 2 : 4, 0.45, 0.8, 0.18, 0.3);
  } else if (sky >= 4) {
    // 흐림: 겹겹이 낮은 층운과 두루마리 층적운, 가끔 틈 사이로 빛
    add('stratus', 3, 0.05, 0.5, 0.8, 1.1);
    add('stratocu', 2, 0.35, 0.7, 0.8, 1.05);
    add('cumulus', 1, 0.5, 0.7, 0.2, 0.3);
  } else if (sky === 3) {
    // 구름많음: 계절마다 다른 표정
    if (season === 'summer') {
      add('anvil', 1, 0.62, 0.62, 0.5, 0.5); // 멀리 웅장한 쌘비구름
      add('tower', 1, 0.7, 0.7, 0.42, 0.42); // 수평선 위 크게 솟은 주인공 구름
      add('tower', 2, 0.45, 0.75, 0.22, 0.32);
      add('cumulus', 4, 0.15, 0.7, 0.14, 0.28);
    } else if (season === 'autumn') {
      add('mackerel', 2, 0.1, 0.35, 0.35, 0.5);
      add('alto', 2, 0.2, 0.45, 0.3, 0.42);
      add('cumulus', 3, 0.4, 0.7, 0.14, 0.24);
    } else if (season === 'winter') {
      add('stratocu', 2, 0.3, 0.6, 0.7, 0.95);
      add('cumulus', 2, 0.45, 0.7, 0.14, 0.22);
      add('cirrus', 1, 0.08, 0.2, 0.4, 0.5);
    } else {
      add('cumulus', 5, 0.15, 0.7, 0.14, 0.28);
      add('alto', 1, 0.15, 0.35, 0.3, 0.4);
      add('cirrus', 1, 0.08, 0.2, 0.4, 0.5);
    }
  } else {
    // 맑음: 가볍게 몇 조각
    if (season === 'summer') add('cumulus', 3, 0.5, 0.75, 0.1, 0.16);
    else if (season === 'autumn') add('mackerel', 1, 0.1, 0.3, 0.35, 0.45);
    else if (season === 'winter') add('cirrus', 2, 0.08, 0.35, 0.35, 0.5);
    else add('cumulus', 2, 0.3, 0.6, 0.12, 0.18);
    add('cirrus', 1, 0.05, 0.2, 0.3, 0.4);
  }
  return list.map((c, i) => ({ ...c, k: i + 1, x: (i * 0.381) % 1, v: 0.002 + ((i * 0.53) % 1) * 0.004 }));
}

// 장작 1.0(가득)이 다 타는 데 걸리는 초 (장작 하나 = 0.35 ≈ 10분)
export const FUEL_SECONDS = 30 * 60;

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = localizeCtx(canvas.getContext('2d'));
    this.place = 'east';
    this.placeInfo = PLACES.east;
    this.centerAz = 115;
    this.baseAz = 115;
    // 넓은 해변: 월드 폭(WW)은 화면 폭보다 넓고, camX만큼 옆으로 옮겨서 보여 줌
    this.camX = 0;
    this.tiltG = 0; // 휴대폰 좌우 기울기 (도)
    this.time = new Date();
    this.people = []; // 다른 승객 [{id, seat, char, color}]
    this.buddy = null; // AI 친구 포근이 (내 화면에만 보임) {char, color, hair, pet, name}
    this.whale = new Whale(); // 한 달에 한 번, 빛나는 바다의 밤
    this.buddySlot = { x: 0, y: 0, s: 1, buddy: true };
    this.labels = new Map(); // 좌석 -> [별명, 친구 이름] (본인이 이름표를 켠 사람만)
    this.sea = new SeaLife(); // 가끔 지나가는 배, 튀어 오르는 돌고래·참치·물고기
    this.showTags = true; // 다른 사람 이름표 보기
    this.self = null; // { char, color, name }
    this.selfSeat = null;
    this.effects = [];
    this.hops = new Map(); // slotIndex -> 시작 시각
    this.celebrateAt = 0;
    const rnd = seeded(7);
    this.night = new NightSky();
    this.selfItems = { candle: false, bigfire: false, raincoat: false }; // 내가 켜 둔 유료 아이템
    this.bursts = []; // 폭죽
    this.flashes = new Map(); // 후레쉬 흔들기
    this.wishFx = []; // 동전 소원
    this.weather = null; // { sky, pty, temp, label } 기상청 실제 날씨
    this.clouds = Array.from({ length: 6 }, (_, i) => ({ x: rnd(), y: 0.12 + rnd() * 0.25, w: 0.12 + rnd() * 0.16, v: 0.002 + rnd() * 0.004, k: i }));
    this.cloudsMore = [...this.clouds, ...Array.from({ length: 7 }, (_, i) => ({ x: rnd(), y: 0.08 + rnd() * 0.55, w: 0.14 + rnd() * 0.18, v: 0.002 + rnd() * 0.004, k: i + 6 }))];
    this.islands = Array.from({ length: 4 }, () => ({ x: rnd(), w: 0.06 + rnd() * 0.12, h: 0.008 + rnd() * 0.018 }));
    this.gulls = Array.from({ length: 3 }, () => ({ x: rnd(), y: 0.2 + rnd() * 0.15, v: 0.01 + rnd() * 0.01, p: rnd() * 6 }));
    this.resize();
    window.addEventListener('resize', () => this.resize());
    // 휴대폰을 옆으로 돌렸을 때 (일부 브라우저는 resize가 늦게 옴)
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.dpr = dpr;
    this.W = w;
    this.H = h;
    // 가로 화면(휴대폰을 옆으로 돌림)은 높이가 낮아서 수평선을 조금 위로 올리고 해변을 넓게
    this.landscape = w > h * 1.25;
    this.horizonY = h * (this.landscape ? 0.4 : 0.5);
    this.shoreY = this.horizonY + h * (this.landscape ? 0.1 : 0.13);
    this.pxPerDeg = Math.max(w / 75, h / 48);
    // 월드 폭: 휴대폰 세로 2배, 가로 1.5배, 넓은 PC 1.3배
    const cw = cameraFor(this.placeInfo).world;
    this.WW = Math.round(w * (w >= 900 ? cw.wide : this.landscape ? cw.landscape : cw.phone));
    this.sunR = Math.max(16, h * 0.042);
    this.layoutSlots();
  }

  setPlace(placeKey, eventTime) {
    this.place = placeKey;
    const p = PLACES[placeKey];
    this.placeInfo = p;
    this.cam = cameraFor(p); // 공통 카메라 규칙 (+ 장소별로 바꾼 값)
    this.centerAz = solarPosition(eventTime, p.lat, p.lon).azimuth;
    this.baseAz = this.centerAz;
    this.effects = [];
    // 장소마다 해변 폭 규칙을 다시 적용
    if (this.W) {
      const cw = this.cam.world;
      this.WW = Math.round(this.W * (this.W >= 900 ? cw.wide : this.landscape ? cw.landscape : cw.phone));
    }
    this.layoutSlots();
  }

  // 좌석(자리) 배치: 바다 가까운 줄부터, 가운데부터 채웁니다. 내 자리는 따로 둡니다.
  layoutSlots() {
    const { H } = this;
    const W = this.WW || this.W; // 자리는 넓은 해변 전체에
    // 맨 앞줄 머리 꼭대기가 파도 거품선(최대 shoreY+16px)보다 아래에 오도록
    // 캐릭터 크기 기준: 가로 화면은 높이가 낮으므로 조금 키움
    const unit = this.landscape ? H * 1.3 : H;
    const top = this.shoreY + 20 + unit * 0.03 * 1.05;
    // 아래쪽 버튼 영역을 피합니다 (가로 화면은 버튼이 낮아 덜 비움)
    let bottom = H - (this.landscape ? 84 : Math.max(130, H * 0.2));
    // 실제 화면 아래 버튼들의 위치를 재서, 캐릭터가 버튼에 가리지 않게
    const ctrlTop = Math.min(...['#ride .actions', '#ride .itembar']
      .map((sel) => document.querySelector(sel))
      .filter((el) => el && el.offsetParent && el.getBoundingClientRect().height > 0)
      .map((el) => el.getBoundingClientRect().top), Infinity);
    if (Number.isFinite(ctrlTop)) bottom = Math.min(bottom, ctrlTop - 12);
    if (bottom < top + unit * 0.08) bottom = top + unit * 0.08;
    const rows = 5;
    const slots = [];
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const y = lerp(top, bottom, t ** 1.15);
      const s = lerp(unit * 0.03, unit * 0.075, t);
      const gap = s * 1.38;
      const n = Math.max(3, Math.floor((W * 0.92) / gap));
      const row = [];
      for (let c = 0; c < n; c++) {
        const off = (c - (n - 1) / 2) * gap + (r % 2 ? gap * 0.5 : 0);
        row.push({ x: W / 2 + off, y, s, r, d: Math.abs(off) });
      }
      row.sort((a, b) => a.d - b.d);
      slots.push(...row);
    }
    // 내 자리: 맨 앞줄(화면 아래) 가운데에서 살짝 왼쪽
    const lastRow = slots.filter((sl) => sl.r === rows - 1);
    const mine = lastRow.reduce((best, sl) => {
      const score = Math.abs(sl.x - (W / 2 - W * 0.08));
      return !best || score < best.score ? { sl, score } : best;
    }, null).sl;
    // 걷기용: 해변 자리 범위
    this.rowTop = top;
    this.rowBottom = bottom;
    this.sMin = unit * 0.03;
    this.sMax = unit * 0.075;
    this.homeSlot = mine; // 원래 내 자리 (모닥불 위치 기준)
    // 처음에는 내 자리가 화면 가운데쯤 오게
    this.camX = clamp(mine.x - this.W * 0.45, 0, Math.max(0, W - this.W));
    this.camBase = this.camX;
    const prev = this.mySlot;
    this.mySlot = { ...mine };
    if (this.selfPos) {
      Object.assign(this.mySlot, this.posToSlot(this.selfPos[0], this.selfPos[1]));
      if (prev) {
        // 화면 크기가 바뀌어도 걷던 흐름 유지
        this.mySlot.tx = this.mySlot.x;
        this.mySlot.ty = this.mySlot.y;
        this.mySlot.ts = this.mySlot.s;
      }
    }
    this.moved = new Map();
    this.slots = slots.filter((sl) => sl !== mine);
  }

  // ---------- 카메라 (넓은 해변 옆으로 보기) ----------
  toWorldX(x) {
    return x + this.camX;
  }

  // 누른 사람·포근이가 화면 밖이면 그쪽으로 카메라를 부드럽게 옮김 (내 캐릭터는 화면 안에 남김)
  focusOn(worldX) {
    const max = Math.max(0, this.WW - this.W);
    this.camGoal = clamp(worldX - this.W * 0.5, 0, max);
    this.lastPanAt = performance.now();
  }

  panBy(dx) {
    this.camGoal = null;
    this.camBase = clamp((this.camBase ?? this.camX) + dx, 0, Math.max(0, this.WW - this.W));
    this.camX = this.camBase;
    this.lastPanAt = performance.now();
  }

  // 매 프레임 카메라
  // - 걷거나 서 있을 때: 좌우로 기울이면 그쪽을 조금 더 보여 줌 (내 캐릭터는 항상 화면 안에)
  // - 앉아 있을 때: 좌우로는 아주 조금, 앞뒤로 기울이면 장면이 위아래로 살짝만
  // - 손으로 끌어 구경하다가 앉은 채 6초 지나면 내 자리로 천천히 돌아옴
  updateCamera(dt) {
    const max = Math.max(0, this.WW - this.W);
    const me = this.mySlot;
    if (this.camBase == null) this.camBase = this.camX;
    const standing = !!(me && (me.walking || this.selfUp));
    const now = performance.now();
    const R = this.cam || cameraFor(this.placeInfo);
    // 기울기: 평소 들고 있는 각도를 기준(천천히 따라감)으로 삼아 그 차이만 씀
    const g = this.tiltG || 0;
    const bRaw = this.tiltB;
    if (bRaw != null) this.tiltBase = this.tiltBase == null ? bRaw : this.tiltBase + (bRaw - this.tiltBase) * Math.min(1, dt * 0.25);
    const db = bRaw != null && this.tiltBase != null ? bRaw - this.tiltBase : 0;

    if (me) {
      // 걸을 때는 나를 따라가고
      if (standing) {
        const left = this.camBase + this.W * R.standing.followBand[0];
        const right = this.camBase + this.W * R.standing.followBand[1];
        if (me.x < left) this.camBase -= Math.min(left - me.x, this.W * 1.2 * dt + 0.5);
        else if (me.x > right) this.camBase += Math.min(me.x - right, this.W * 1.2 * dt + 0.5);
      } else if (now - (this.lastPanAt || 0) > R.seated.returnAfterMs) {
        // 앉아서 가만히 있고 내가 화면 밖이면 천천히 돌아옴
        const want = clamp(me.x - this.W * 0.45, 0, max);
        const seen = me.x > this.camBase + this.W * 0.08 && me.x < this.camBase + this.W * 0.92;
        if (!seen || this.camReturning) {
          this.camReturning = Math.abs(want - this.camBase) > 2;
          this.camBase += (want - this.camBase) * Math.min(1, dt * 1.5);
        }
      }
    }
    if (this.camGoal != null) {
      this.camBase += (this.camGoal - this.camBase) * Math.min(1, dt * 4);
      this.lastPanAt = now;
      if (Math.abs(this.camGoal - this.camBase) < 1) this.camGoal = null;
    }
    this.camBase = clamp(this.camBase, 0, max);

    // 기울기로 살짝 더 보여 주기 (서 있을 때만, 부드럽게)
    // 서 있을 때는 화면 폭의 18%까지, 앉아 있을 때는 6%까지만 살짝
    let leadT = 0;
    const dz = R.tilt.deadzone;
    if (Math.abs(g) > dz) leadT = Math.sign(g) * Math.min(1, (Math.abs(g) - dz) / R.tilt.range) * this.W * (standing ? R.standing.leadMax : R.seated.leadMax);
    this.camLead = (this.camLead || 0) + (leadT - (this.camLead || 0)) * Math.min(1, dt * 3);
    let cam = this.camBase + this.camLead;
    // 내 캐릭터는 화면 안쪽(18%~82%)에 꼭 남게
    if (me) cam = clamp(cam, me.x - this.W * R.standing.keepIn[1], me.x - this.W * R.standing.keepIn[0]);
    this.camX = clamp(cam, 0, max);

    // 앉아 있을 때 앞뒤 기울기: 위아래로 살짝 (최대 9px)
    const offT = standing ? 0 : clamp(db / 25, -1, 1) * R.seated.tiltYMax;
    this.camY = (this.camY || 0) + (offT - (this.camY || 0)) * Math.min(1, dt * 3);

    // 먼 하늘·바다는 천천히 (해의 방위를 살짝 돌려서)
    this.farShift = (this.camX - max / 2) * R.farParallax;
    this.centerAz = (this.baseAz ?? this.centerAz) + this.farShift / this.pxPerDeg;
  }

  // ---------- 해변 걷기 ----------
  // 0~1000 위치 → 화면 자리
  posToSlot(px, py) {
    const t = clamp(py / 1000);
    return { x: (px / 1000) * this.WW, y: lerp(this.rowTop, this.rowBottom, t ** 1.15), s: lerp(this.sMin, this.sMax, t), r: Math.round(t * 4) };
  }

  // 월드 좌표 → 0~1000 위치 (해변 밖이면 null)
  screenToPos(x, y) {
    if (y < this.shoreY + 6) return null;
    const f = clamp((y - this.rowTop) / (this.rowBottom - this.rowTop));
    const t = f ** (1 / 1.15);
    return [Math.round(clamp(x / this.WW, 0.03, 0.97) * 1000), Math.round(t * 1000)];
  }

  walkTo(slot, target) {
    slot.tx = target.x;
    slot.ty = target.y;
    slot.ts = target.s;
    slot.tr = target.r;
  }

  // 내 캐릭터를 걷게 함
  walkSelf(px, py) {
    this.selfPos = [px, py];
    this.selfUp = true;
    this.walkTo(this.mySlot, this.posToSlot(px, py));
  }

  stepWalkers(dt) {
    const step = (sl) => {
      if (sl.tx == null) return;
      const dx = sl.tx - sl.x;
      const dy = sl.ty - sl.y;
      const d = Math.hypot(dx, dy);
      const speed = this.W * 0.1 + 40; // px/초 (발걸음에 맞춰 천천히)
      if (d < 1) {
        sl.x = sl.tx;
        sl.y = sl.ty;
        sl.s = sl.ts;
        sl.r = sl.tr ?? sl.r;
        sl.walking = false;
        sl.face = 'back'; // 멈추면 바다를 바라봄
        return;
      }
      const k = Math.min(1, (speed * dt) / d);
      // 걷는 방향에 따라 앞모습·뒷모습·옆모습
      sl.face = Math.abs(dx) > Math.abs(dy) * 1.1 ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'front' : 'back';
      sl.x += dx * k;
      sl.y += dy * k;
      sl.s += (sl.ts - sl.s) * k;
      sl.walking = true;
    };
    step(this.mySlot);
    for (const sl of this.moved.values()) step(sl);
  }

  slotForSeat(seat) {
    if (seat == null) return null;
    if (this.moved && this.moved.has(seat)) return this.moved.get(seat);
    // 서버 좌석 번호를 화면 자리에 대응 (내 좌석보다 앞 번호는 그대로, 뒤 번호는 한 칸 당김)
    let idx = seat;
    if (this.selfSeat != null && seat > this.selfSeat) idx -= 1;
    return this.slots[idx] || null;
  }

  sunInfo() {
    const p = PLACES[this.place];
    const pos = solarPosition(this.time, p.lat, p.lon);
    let d = pos.azimuth - this.centerAz;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    // 해를 실제보다 크게 그리므로, 일출·일몰 순간(-0.833도)에 해의 윗부분이 수평선에 닿게 맞춥니다.
    const r = this.sunRadius(pos.elevation);
    return {
      elevation: pos.elevation,
      r,
      x: this.W / 2 + d * this.pxPerDeg,
      y: this.horizonY + r - (pos.elevation - HORIZON_ELEVATION) * this.pxPerDeg,
    };
  }

  // 수평선 가까운 해는 사진처럼 크게 보임
  sunRadius(e) {
    return this.sunR * (1 + 0.85 * clamp(1 - (e + 1) / 7));
  }

  // ---------- 효과 ----------
  cheerAt(slot, isSelf = false) {
    if (!slot) return;
    const t0 = performance.now();
    this.hops.set(slot, t0);
    this.effects.push({ kind: 'cheer', slot, t0, self: isSelf });
  }

  ritualAt(slot, isSelf = false, text = null) {
    if (!slot) slot = this.slots[Math.floor(Math.random() * Math.min(40, this.slots.length))];
    if (!slot) return;
    const kind = PLACES[this.place].kind === 'sunrise' ? 'lantern' : 'bottle';
    this.effects.push({ kind, x: slot.x, y: slot.y - slot.s * 1.2, s: slot.s, t0: performance.now(), self: isSelf, seed: Math.random() * 6, text });
    if (this.effects.length > 120) this.effects.splice(0, this.effects.length - 120);
  }

  celebrate() {
    this.celebrateAt = performance.now();
  }

  // ---------- 그리기 ----------
  render(nowMs) {
    const dtc = this._camT ? Math.min(0.1, (nowMs - this._camT) / 1000) : 0;
    this._camT = nowMs;
    this.updateCamera(dtc);
    const { ctx, W, H, horizonY, shoreY } = this;
    // 앞뒤 기울기로 장면 전체가 위아래로 살짝: 위아래 가장자리에 빈틈이 보이지 않게 미리 칠함
    const camY = this.camY || 0;
    if (Math.abs(camY) > 0.2) {
      ctx.fillStyle = '#0b1027';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.save();
    // 2.5D 깊이감: 앞뒤로 기울이면 먼 하늘은 조금(35%), 바다·섬은 중간(60%), 해변은 다(100%) 움직임
    ctx.translate(0, camY * 0.35);
    const sun = this.sunInfo();
    const e = sun.elevation;
    const [zen, hor] = skyColors(e);
    const light = clamp((e + 9) / 15);
    this.light = light; // 다른 곳(포근이 등)에서 낮·밤 판단용
    // 노을이 가장 진한 때는 해가 막 진 직후(고도 -1° 안팎). 앞뒤로 넉넉히
    const warm = clamp(1 - Math.abs(e + 1) / 9);
    // 노을 농도: 날씨와 장소에 따라 (맑으면 진하고, 구름이 적당하면 구름이 물들어 더 극적, 흐리면 약함)
    const wx0 = this.weather;
    const cover0 = wx0 ? { 1: 0.1, 3: 0.55, 4: 0.9 }[wx0.sky] ?? 0.25 : 0.25;
    const rain0 = wx0 && wx0.pty ? 0.4 : 1;
    const glowK = (cover0 < 0.2 ? 1 : cover0 < 0.7 ? 1.1 : 0.25) * rain0 * (this.place === 'west' ? 1.3 : 1);
    this.glowK = glowK;
    const wk = warm * glowK;

    // 하늘
    const g = ctx.createLinearGradient(0, 0, 0, horizonY);
    g.addColorStop(0, rgb(zen));
    g.addColorStop(0.65, rgb(mix(zen, hor, 0.55)));
    g.addColorStop(1, rgb(hor));
    ctx.fillStyle = g;
    // 수평선 아래까지 넉넉히: 기울여서 바다 층이 살짝 내려가도 틈(검은 선)이 보이지 않게
    ctx.fillRect(0, 0, W, horizonY + 24);

    if (wk > 0.01) {
      // 노을 띠: 수평선부터 위로 주황 → 분홍 → 보라
      const band = ctx.createLinearGradient(0, horizonY, 0, horizonY * 0.15);
      band.addColorStop(0, `rgba(255,120,55,${Math.min(0.85, 0.7 * wk)})`);
      band.addColorStop(0.18, `rgba(255,95,85,${Math.min(0.7, 0.5 * wk)})`);
      band.addColorStop(0.42, `rgba(220,90,140,${Math.min(0.5, 0.32 * wk)})`);
      band.addColorStop(0.75, `rgba(120,80,160,${Math.min(0.3, 0.18 * wk)})`);
      band.addColorStop(1, 'rgba(90,70,150,0)');
      ctx.fillStyle = band;
      ctx.fillRect(0, 0, W, horizonY + 1);
      // 해가 있는 쪽이 가장 뜨겁게
      const gx = clamp(sun.x, -W * 0.3, W * 1.3);
      const rg = ctx.createRadialGradient(gx, horizonY, 0, gx, horizonY, Math.max(W, H) * 0.85);
      rg.addColorStop(0, `rgba(255,200,110,${Math.min(0.95, 0.85 * wk)})`);
      rg.addColorStop(0.12, `rgba(255,140,60,${Math.min(0.8, 0.6 * wk)})`);
      rg.addColorStop(0.4, `rgba(255,90,70,${Math.min(0.45, 0.28 * wk)})`);
      rg.addColorStop(1, 'rgba(255,80,90,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, horizonY + 1);
    }
    // 해가 낮을 때 하늘 전체가 붉은 주황 한 빛으로 (위는 진한 다홍, 수평선은 주황)
    const sat = (e > 0 ? clamp(1 - e / 8) : clamp(1 - Math.abs(e) / 7.5)) * Math.min(1, glowK);
    this.sat = sat;
    if (sat > 0.02) {
      const mono = ctx.createLinearGradient(0, 0, 0, horizonY);
      mono.addColorStop(0, `rgba(150,35,25,${0.55 * sat})`);
      mono.addColorStop(0.55, `rgba(215,60,25,${0.6 * sat})`);
      mono.addColorStop(1, `rgba(255,120,25,${0.55 * sat})`);
      ctx.fillStyle = mono;
      ctx.fillRect(0, 0, W, horizonY + 1);
      // 노을에 불타는 새털구름: 해 진 뒤 아랫면이 붉게 빛남 (맑은 날도 옅게, 구름 조금이면 진하게)
      const after = clamp((1 - e) / 3); // 해 진 뒤 더 진하게
      const streakK = sat * (cover0 < 0.2 ? 0.55 : cover0 < 0.7 ? 1 : 0.3) * (0.55 + 0.45 * after);
      if (!this.streaks) {
        let r = 4242;
        const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
        this.streaks = Array.from({ length: 9 }, () => ({ y: 0.12 + rnd() * 0.62, x: rnd(), w: 0.35 + rnd() * 0.5, h: 0.006 + rnd() * 0.012, v: (rnd() - 0.5) * 0.004 }));
      }
      for (const st of this.streaks) {
        const sx = (((st.x + (nowMs / 1000) * Math.abs(st.v) * 0.05 * this.windDir()) % 1.4) + 1.4) % 1.4 - 0.2;
        const cx = sx * W;
        const cy = st.y * horizonY;
        const sw = st.w * W;
        const sh = Math.max(3, st.h * H);
        const near = clamp(1 - Math.abs(cx - sun.x) / (W * 0.9)); // 해 쪽 구름이 더 밝게
        const lowY = st.y; // 수평선에 가까울수록 주황, 위쪽은 분홍·보라
        const col = mix(mix([255, 120, 150], [255, 150, 70], lowY), [255, 210, 120], near * 0.5);
        const fadeX = (a) => {
          const gg = ctx.createLinearGradient(cx - sw / 2, 0, cx + sw / 2, 0);
          gg.addColorStop(0, 'rgba(0,0,0,0)');
          gg.addColorStop(0.25, a);
          gg.addColorStop(0.75, a);
          gg.addColorStop(1, 'rgba(0,0,0,0)');
          return gg;
        };
        // 어두운 구름 몸통 (노을을 등진 쪽)
        ctx.fillStyle = fadeX(`rgba(110,35,50,${0.55 * streakK})`);
        ctx.beginPath();
        ctx.ellipse(cx, cy, sw / 2, sh, 0, 0, Math.PI * 2);
        ctx.fill();
        // 해를 받은 아랫면: 불타는 테두리
        ctx.fillStyle = fadeX(rgb(col, Math.min(0.95, (0.5 + 0.5 * near) * streakK * 1.3)));
        ctx.beginPath();
        ctx.ellipse(cx, cy + sh * 0.55, sw * 0.46, sh * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 실제 밤하늘: 별·별자리·달·유성 (구름량에 따라 가려짐)
    const wx = this.weather;
    const cover = wx ? { 1: 0.1, 3: 0.55, 4: 0.9 }[wx.sky] ?? 0.25 : 0.25;
    const starA = clamp((-e - 4) / 8);
    this.night.draw(ctx, this, this.time, nowMs, starA, cover);
    this.night.drawOvercast(ctx, this, cover, light);

    // 구름: 해 질 녘에는 아랫면이 해에 물들고 윗면은 어둡게
    const cloudTop = mix(mix('#3a3f62', '#f4f2f0', light), [110, 80, 120], 0.55 * warm);
    const cloudUnder = mix(mix('#4a4f70', '#ffffff', light), [255, 125, 75], Math.min(0.95, 0.9 * wk));
    // 맑음이면 구름 두 조각만, 구름많음·흐림이면 더 많이
    const month = new Date(this.time.getTime() + 9 * 3600e3).getUTCMonth() + 1;
    const planKey = `${wx ? wx.sky : 1}|${wx ? wx.pty : 0}|${month}`;
    if (this.planKey !== planKey) {
      this.planKey = planKey;
      this.cloudPlan = cloudPlan(wx ? wx.sky : 1, wx ? wx.pty : 0, month);
    }
    const cloudList = this.cloudPlan;
    const cloudScale = 1;
    for (const c of cloudList) {
      // 모든 구름이 같은 바람을 타고 한 방향으로 (가까운 낮은 구름이 조금 더 빨라 보임)
      const dir = this.windDir();
      // 화면을 건너는 데 걸리는 초: 불멍처럼 아주 천천히 (7~12분), 바람이 세면 조금 빨라짐
      const windK = 1 + clamp(((wx && wx.wind) || 0) / 12) * 0.6;
      const period = ((560 / (0.6 + c.v * 120)) * (1.25 - c.y * 0.6)) / windK / (c.kind === 'fractus' ? 2.2 : 1); // 비구름 아래 조각구름은 더 빨리
      const life = (((nowMs / 1000) / period + c.x) % 1 + 1) % 1; // 0→1 한 번 건너기
      const cx = dir > 0 ? (-0.25 + life * 1.5) * W : (1.25 - life * 1.5) * W;
      // 흘러가며 조금씩 부풀었다 작아지고, 끝 무렵에는 흩어지며 사라짐
      const grow = 0.75 + 0.35 * Math.sin(life * Math.PI) + 0.04 * Math.sin(nowMs / 30000 + c.k);
      const fade = clamp(life / 0.12) * clamp((1 - life) / 0.2);
      const cy = (c.y + 0.02 * Math.sin(nowMs / 60000 + c.k)) * horizonY;
      const cw = c.w * W * cloudScale * 1.6 * grow;
      // 해 방향: 해가 낮으면 옆에서, 높으면 위에서 비춤. 가장자리 빛은 낮엔 흰빛, 해 질 녘엔 노을빛, 밤엔 달빛처럼 옅은 푸른빛
      const side = e < 25 ? (sun.x < cx - cw * 0.3 ? -1 : sun.x > cx + cw * 0.3 ? 1 : 0) : 0;
      const rimCol = light < 0.25 ? [150, 165, 200] : mix([255, 252, 245], [255, 170, 110], Math.min(1, 0.9 * wk + 0.4 * warm));
      const img = this.cloudSprite(c, cloudTop, cloudUnder, side, rimCol);
      const ch = cw * (img.height / img.width) * (0.9 + 0.15 * (grow - 0.75));
      const heavy = c.kind === 'stratus' || c.kind === 'nimbus' || c.kind === 'stratocu';
      ctx.globalAlpha = (heavy ? 0.85 : c.kind === 'cirrus' ? 0.55 : c.kind === 'anvil' ? 0.9 : 0.62 + 0.3 * light) * fade;
      ctx.drawImage(img, cx - cw / 2, cy - ch * 0.6, cw, ch);
      ctx.globalAlpha = 1;
    }
    this.drawSunRays(ctx, sun, e, cover, horizonY, nowMs);
    this.safe('비행기', ctx, () => this.drawPlanes(ctx, nowMs, light, wx, horizonY, sun));

    // 해 (물리 근사: 공기를 지나는 길이·구름 두께에 따라 색·밝기·눈부심이 정해짐)
    const sunR = sun.r;
    if (sun.y - sunR < horizonY) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, horizonY);
      ctx.clip();
      this.drawSun(ctx, sun, sunR, e, cover, wx, nowMs, horizonY);
      ctx.restore();
    }

    // 기러기 떼: 가끔(40~100초마다) 흰 기러기들이 V자로 날아와 하늘을 가로질러 사라짐
    this.drawGeese(ctx, nowMs, light, W, horizonY);

    // ---- 바다 층 (섬·바다·배): 하늘보다 조금 더 움직임 ----
    ctx.translate(0, camY * 0.25);
    // 서해 섬 실루엣 (정서진)
    if (this.place === 'west') this.drawWestCoast(ctx, W, H, horizonY, zen, hor, light, nowMs);

    // 바다
    const seaTop = mix(hor, zen, 0.35);
    const sg = ctx.createLinearGradient(0, horizonY, 0, shoreY);
    sg.addColorStop(0, rgb(mix(seaTop, [0, 0, 0], 0.15)));
    sg.addColorStop(1, rgb(mix(zen, [0, 10, 30], 0.45)));
    ctx.fillStyle = sg;
    ctx.fillRect(0, horizonY, W, shoreY - horizonY + 16);
    if (wk > 0.01) {
      // 노을이 바다에 번짐 (수평선 쪽이 진하고 가까울수록 옅게)
      const sr = ctx.createLinearGradient(0, horizonY, 0, shoreY);
      sr.addColorStop(0, `rgba(255,130,80,${Math.min(0.7, 0.55 * wk)})`);
      sr.addColorStop(0.5, `rgba(220,90,110,${Math.min(0.35, 0.22 * wk)})`);
      sr.addColorStop(1, 'rgba(160,80,120,0)');
      ctx.fillStyle = sr;
      ctx.fillRect(0, horizonY, W, shoreY - horizonY + 2);
    }

    // 해가 낮을 때 바다는 어둡고 붉게 (사진처럼 대비가 강해짐)
    if ((this.sat || 0) > 0.02) {
      const sa = this.sat;
      const dk = ctx.createLinearGradient(0, horizonY, 0, shoreY);
      dk.addColorStop(0, `rgba(225,95,40,${0.88 * sa})`);
      dk.addColorStop(0.3, `rgba(160,50,35,${0.88 * sa})`);
      dk.addColorStop(1, `rgba(50,18,22,${0.9 * sa})`);
      ctx.fillStyle = dk;
      ctx.fillRect(0, horizonY, W, shoreY - horizonY + 2);
    }
    // 물에 비친 햇빛 기둥
    if (e > -3) {
      const a = clamp((e + 3) / 4) * (1 - clamp((e - 25) / 20));
      // 금빛 물길 (원래 어른거림 그대로, 막대 양끝만 부드럽게)
      const px = clamp(sun.x, -W, 2 * W);
      const sat0 = this.sat || 0;
      for (let i = 0; i < 26; i++) {
        const t = i / 26;
        const yy = horizonY + 2 + t * (shoreY - horizonY);
        const wv = Math.sin(nowMs / 400 + i * 1.3) * 6 * (1 + t);
        const ww = sunR * (0.6 + t * 2.6) * (0.6 + 0.4 * Math.sin(nowMs / 300 + i)) * (1 + 0.3 * wk);
        const alpha = Math.min(0.95, a * (0.65 - t * 0.35) * (1 + 0.6 * wk));
        const col = `255,${Math.round(170 + 70 * clamp(e / 10) + 40 * sat0 * (1 - t))},${Math.round(60 + 40 * clamp(e / 10))}`;
        const x0 = px - ww / 2 + wv;
        const lg = ctx.createLinearGradient(x0, 0, x0 + ww, 0);
        lg.addColorStop(0, `rgba(${col},0)`);
        lg.addColorStop(0.2, `rgba(${col},${alpha})`);
        lg.addColorStop(0.8, `rgba(${col},${alpha})`);
        lg.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = lg;
        ctx.fillRect(x0, yy, ww, 1.6 + t * 1.5);
      }
      // 오메가(Ω) 해넘이: 해가 수평선에 닿을 무렵, 해 아랫부분과 물에 비친 해가 이어져 보임
      const touch = clamp(1 - Math.abs(sun.y + sunR * 0.6 - horizonY) / (sunR * 1.6));
      if (touch > 0.02 && e > -1.2) {
        const om = ctx.createRadialGradient(sun.x, horizonY, 0, sun.x, horizonY, sunR * 0.9);
        om.addColorStop(0, `rgba(255,230,90,${0.9 * touch})`);
        om.addColorStop(0.6, `rgba(255,170,40,${0.6 * touch})`);
        om.addColorStop(1, 'rgba(255,120,30,0)');
        ctx.fillStyle = om;
        ctx.beginPath();
        ctx.ellipse(sun.x, horizonY + sunR * 0.18, sunR * 0.75, sunR * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 윤슬: 해가 낮을 때 바다 전체 물결 위에 햇빛이 반짝임 (해 아래가 가장 진하고 양옆으로 옅어짐)
    const glit = e > -2.5 ? clamp((e + 2.5) / 4) * (1 - clamp((e - 14) / 14)) * (1 - 0.75 * clamp((cover - 0.3) / 0.6)) : 0;
    if (glit > 0.02) {
      const sx = clamp(sun.x, -W * 0.3, W * 1.3);
      // 해 쪽 바다 표면에 넓게 번지는 따뜻한 빛
      const sheen = ctx.createRadialGradient(sx, horizonY, 0, sx, horizonY, W * 0.85);
      sheen.addColorStop(0, `rgba(255,205,125,${0.24 * glit})`);
      sheen.addColorStop(0.5, `rgba(255,175,105,${0.11 * glit})`);
      sheen.addColorStop(1, 'rgba(255,150,90,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, horizonY, W, shoreY - horizonY + 2);
      // 물비늘: 정해진 자리에서 제각각 반짝 (물결을 따라가지 않음)
      // 켜지고 꺼질 때 부드럽게 (갑자기 생기거나 사라지지 않게)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const spr = this.glintSprite();
      const N = 140;
      for (let k = 0; k < N; k++) {
        const r1 = Math.abs((Math.sin(k * 127.1) * 43758.5453) % 1);
        const r2 = Math.abs((Math.sin(k * 311.7) * 24634.6345) % 1);
        const r3 = Math.abs((Math.sin(k * 74.7) * 9631.17) % 1);
        const t = 0.05 + (r2 ** 0.8) * 0.88; // 수평선 ~ 해변 쪽 (자리 고정)
        const x = r1 * W;
        const y = horizonY + t * t * (shoreY - horizonY);
        const near = 1 - clamp(Math.abs(x - sx) / (W * 0.75));
        // 반짝: 사인파의 꼭대기만 쓰고 세제곱으로 부드럽게 (주기 2~5초, 제각각)
        const wave = Math.sin(nowMs / (2000 + r3 * 3000) * Math.PI * 2 + k * 2.39);
        const blink = Math.max(0, wave) ** 3;
        const a = 0.6 * glit * (0.1 + 0.9 * near ** 1.5) * blink;
        if (a < 0.02) continue;
        const len = (3 + 9 * t) * (0.6 + 0.5 * near) * (0.7 + 0.3 * blink);
        const h = 1.2 + 2 * t;
        ctx.globalAlpha = Math.min(0.6, a);
        ctx.drawImage(spr, x - len / 2, y - h / 2, len, h);
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // 수평선 쪽 옅은 해무: 먼 바다일수록 하늘빛에 섞여 흐려짐 (깊이감)
    {
      const hz = ctx.createLinearGradient(0, horizonY, 0, horizonY + (shoreY - horizonY) * 0.35);
      const hc = mix(hor, [255, 255, 255], 0.25);
      hz.addColorStop(0, rgb(hc, 0.1 + 0.16 * light));
      hz.addColorStop(1, rgb(hc, 0));
      ctx.fillStyle = hz;
      ctx.fillRect(0, horizonY, W, (shoreY - horizonY) * 0.35);
    }
    // 밤바다 달빛 기둥: 달 아래로 은빛 물결이 일렁이며 이어짐 (달이 밝고 높을수록, 구름이 적을수록)
    const mi = this.moonInfo;
    if (mi && mi.alt > 0 && starA > 0.15) {
      const ma = clamp(mi.illum * 1.2) * mi.a * clamp(mi.alt / 8) * (1 - clamp((mi.alt - 55) / 25)) * starA;
      if (ma > 0.03) {
        for (let i = 0; i < 24; i++) {
          const t = i / 24;
          const yy = horizonY + 2 + t * t * (shoreY - horizonY);
          const wv = Math.sin(nowMs / 520 + i * 1.7) * 5 * (1 + t);
          const ww = mi.r * (0.5 + t * 2.4) * (0.55 + 0.45 * Math.sin(nowMs / 380 + i * 1.3));
          const al = Math.min(0.75, ma * (0.7 - t * 0.4));
          const x0 = mi.x - ww / 2 + wv;
          const lg = ctx.createLinearGradient(x0, 0, x0 + ww, 0);
          lg.addColorStop(0, 'rgba(225,232,255,0)');
          lg.addColorStop(0.5, `rgba(235,240,255,${al.toFixed(3)})`);
          lg.addColorStop(1, 'rgba(225,232,255,0)');
          ctx.fillStyle = lg;
          ctx.fillRect(x0, yy, ww, 1.3 + t * 1.4);
        }
      }
    }

    // 잔물결 (해가 낮을 때는 금빛을 띰)
    ctx.strokeStyle = glit > 0.02 ? `rgba(255,${Math.round(225 - 25 * glit)},${Math.round(200 - 60 * glit)},${0.06 + 0.12 * light + 0.12 * glit})` : `rgba(255,255,255,${0.06 + 0.12 * light})`;
    ctx.lineWidth = 1;
    const rippleBase = ctx.strokeStyle;
    // 줄마다 고유 번호(id)를 붙여, 한 칸 넘어갈 때 물결 모양이 바뀌며 '턱' 걸리지 않게
    const rippleCycle = Math.floor(nowMs / 4000);
    for (let i = 0; i < 14; i++) {
      const t = (i + ((nowMs / 4000) % 1)) / 14;
      const id = i - rippleCycle;
      const yy = horizonY + t * t * (shoreY - horizonY);
      // 수평선에서 서서히 나타나 해변 앞에서 서서히 옅어짐 (뚝 끊기지 않게)
      ctx.globalAlpha = clamp(t / 0.1) * clamp((1 - t) / 0.18);
      // 실제 바다처럼: 물결 줄이 화면 끝까지 똑같이 이어지지 않고 군데군데 진했다 옅어짐(줄마다 고정된 무늬, 바람 따라 아주 천천히 흐름)
      // 그늘은 진한 선이 아니라 마루 뒤로 번지는 옅고 넓은 띠, 마루가 진한 곳에만
      const wave = (x) => yy + Math.sin(x / 40 + id * 2 + nowMs / 900) * (0.6 + t * 2);
      const patch = (x) => {
        const v = 0.5 + 0.5 * Math.sin(x / (55 + (Math.abs(id) % 5) * 18) + id * 1.37 + nowMs / 14000) * Math.sin(x / 23 + id * 0.7);
        return v * v * (3 - 2 * v);
      };
      const STEPX = 12;
      ctx.lineCap = 'round';
      const rowA = ctx.globalAlpha;
      for (let x = 0; x < W + STEPX; x += STEPX) {
        const p = patch(x + STEPX / 2);
        if (p < 0.12) continue;
        const y1 = wave(x);
        const y2 = wave(x + STEPX);
        // 그늘: 마루 바로 뒤(아래)로 번지는 옅은 띠
        ctx.globalAlpha = rowA * p;
        ctx.strokeStyle = `rgba(10,25,55,${(0.025 + 0.05 * t).toFixed(3)})`;
        ctx.lineWidth = 2 + t * 3.5;
        ctx.beginPath();
        ctx.moveTo(x, y1 + 1.5 + t * 2.2);
        ctx.lineTo(x + STEPX, y2 + 1.5 + t * 2.2);
        ctx.stroke();
        // 마루: 빛 받은 가는 선
        ctx.strokeStyle = rippleBase;
        ctx.lineWidth = 0.8 + t * 0.6;
        ctx.beginPath();
        ctx.moveTo(x, y1);
        ctx.lineTo(x + STEPX, y2);
        ctx.stroke();
      }
      ctx.lineWidth = 1;
    }
    ctx.globalAlpha = 1;

    // 바다 위 작은 이벤트 (거리·날씨·낮밤에 맞춰 가끔)
    this.safe('바다 이벤트', ctx, () => this.sea.draw(ctx, { W, horizonY, shoreY, now: nowMs, light, wx: this.weather, place: this.place, shift: this.farShift || 0, time: this.time, windDir: this.windDir() }));
    this.safe('고래', ctx, () => this.whale.draw(ctx, { W, horizonY, shoreY, now: nowMs, time: this.time, light, cond: this.sea.cond, shift: this.farShift || 0, place: this.place }));

    // ---------- 여기부터 넓은 해변(월드): 카메라만큼 옆으로 옮겨서 그림 ----------
    ctx.save();
    ctx.translate(-this.camX, camY * 0.4); // 해변 층: 기울기를 다 받음 (합계 100%)
    {
    const W = this.WW;
    // 땅 (정동진: 모래사장 / 정서진: 나무 데크)
    // 밝기 필터 대신 색 자체를 어둡게 섞습니다 (필터는 매우 느림)
    const bright = 0.45 + 0.55 * light;
    const night = [8, 10, 28];
    const dk = (hex) => rgb(mix(hex, night, 1 - bright));
    ctx.save();
    if (this.place === 'east') {
      const sand = ctx.createLinearGradient(0, shoreY, 0, H);
      sand.addColorStop(0, dk('#e9cfa3'));
      sand.addColorStop(1, dk('#c9a375'));
      ctx.fillStyle = sand;
      ctx.beginPath();
      // 땅(모래 경계)은 움직이지 않음 (규칙: 지형 고정)
      ctx.moveTo(0, shoreY + 6);
      for (let x = 0; x < W + 20; x += 20) ctx.lineTo(x, shoreY + Math.sin(x / 70) * 3);
      ctx.lineTo(W + 20, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();
      this.drawSwash(ctx, W, H, shoreY, nowMs, bright);
      // 왼쪽 바위
      // 소나무 (바위 뒤)
      this.drawPines(ctx, W, H, shoreY, dk, bright);
      ctx.fillStyle = dk('#6b6570');
      ctx.beginPath();
      const rk = Math.min(W * 0.22, H * 0.16); // 해안 절벽 크기
      ctx.moveTo(-10, shoreY - rk * 0.55);
      ctx.quadraticCurveTo(rk * 0.35, shoreY - rk * 0.72, rk * 0.62, shoreY - rk * 0.3);
      ctx.quadraticCurveTo(rk * 0.95, shoreY + rk * 0.05, rk * 0.85, shoreY + rk * 0.35);
      ctx.lineTo(-10, shoreY + rk * 0.45);
      ctx.fill();
      ctx.strokeStyle = rgb(mix('#4a352c', night, 1 - bright), 0.8);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // 바위 결
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rk * 0.2, shoreY - rk * 0.45);
      ctx.quadraticCurveTo(rk * 0.35, shoreY - rk * 0.2, rk * 0.3, shoreY + rk * 0.15);
      ctx.moveTo(rk * 0.55, shoreY - rk * 0.15);
      ctx.lineTo(rk * 0.6, shoreY + rk * 0.12);
      ctx.stroke();
      // 모래 위 조약돌
      ctx.fillStyle = dk('#b49a78');
      for (let i = 0; i < 14; i++) {
        const px = ((i * 137) % 100) / 100 * W;
        const py = shoreY + 24 + (((i * 61) % 100) / 100) * (H - shoreY - 40);
        ctx.beginPath();
        ctx.ellipse(px, py, 2.2 + (i % 3), 1.4 + (i % 2), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const deckTop = shoreY;
      ctx.fillStyle = dk('#9a6a45');
      ctx.fillRect(0, deckTop, W, H - deckTop);
      ctx.strokeStyle = rgb(mix('#3c2314', night, 1 - bright), 0.45);
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 18; i++) {
        const t = i / 18;
        const yy = deckTop + t * t * (H - deckTop);
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(W, yy);
        ctx.stroke();
      }
      // 난간
      ctx.strokeStyle = dk('#6b4329');
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, deckTop - H * 0.025);
      ctx.lineTo(W, deckTop - H * 0.025);
      ctx.stroke();
      ctx.lineWidth = 2;
      for (let x = 0; x <= W; x += Math.max(28, W / 30)) {
        ctx.beginPath();
        ctx.moveTo(x, deckTop - H * 0.025);
        ctx.lineTo(x, deckTop + 2);
        ctx.stroke();
      }
    }

    // 비·눈 오는 날: 우비 아이템이 있는 사람과 그 강아지·고양이가 우비를 입음
    const wet = !!(wx && wx.pty > 0);
    const rainy = !!(wx && [1, 2, 4, 5, 6].includes(wx.pty));
    // 승객들 (먼 줄부터) - 이불 색이 탁해지지 않도록 땅보다 덜 어둡게
    const critterBright = 0.72 + 0.28 * light;
    const rim = { x: sun.x > W / 2 ? 1 : -1, color: 'rgb(255,190,120)', a: clamp(1 - Math.abs(e - 2) / 8) * 0.9 };
    const celebrating = nowMs - this.celebrateAt < 4000;
    const draw = [];
    const dtw = this._walkT ? Math.min(0.1, (nowMs - this._walkT) / 1000) : 0;
    this._walkT = nowMs;
    const seen = new Set();
    for (const p of this.people) {
      if (p.pos) {
        seen.add(p.seat);
        let ms = this.moved.get(p.seat);
        const target = this.posToSlot(p.pos[0], p.pos[1]);
        if (!ms) {
          const base = this.slotForSeat(p.seat);
          ms = base ? { ...base } : { ...target };
          this.moved.set(p.seat, ms);
        }
        if (ms.tx !== target.x || ms.ty !== target.y) this.walkTo(ms, target);
      }
    }
    for (const k of [...this.moved.keys()]) if (!seen.has(k)) this.moved.delete(k);
    this.stepWalkers(dtw);
    for (const p of this.people) {
      const sl = this.slotForSeat(p.seat);
      if (sl) draw.push({ sl, p });
    }
    if (this.self && !this.selfStanding) draw.push({ sl: this.mySlot, p: { ...this.self, me: true } });
    // AI 친구 포근이: 내 왼쪽 옆에 앉음 (내 화면에만, 다른 손님에겐 안 보임)
    // 한 번 앉은 자리에 그대로 앉아 있음 (내가 걸어가도 따라오지 않음)
    if (this.buddy && this.mySlot) {
      if (!this.buddyPos) {
        const h = this.homeSlot || this.mySlot;
        this.buddyPos = this.screenToPos(h.x - h.s * 1.6, h.y) || [450, 900];
      }
      const b = this.posToSlot(this.buddyPos[0], this.buddyPos[1]);
      Object.assign(this.buddySlot, { x: b.x, y: b.y, s: b.s * 0.96 });
      draw.push({ sl: this.buddySlot, p: { ...this.buddy, buddy: true } });
    }
    // 불멍 화로: 내 자리 오른쪽 앞
    const fire = this.fireSpot();
    const fireNight = clamp(1 - light);
    this.drawFireGlow(ctx, fire, nowMs, fireNight);
    draw.push({ sl: { y: fire.y, x: fire.x }, fire: true });
    draw.sort((a, b) => a.sl.y - b.sl.y);
    // 2.5D 모닥불 그림자: 불 가까이 있는 사람·반려동물 뒤로, 불 반대쪽으로 길게 일렁임 (사람보다 먼저 바닥에)
    const lit = this.fireLit(draw, fire, nowMs, fireNight);
    this.drawFireShadows(ctx, lit);
    const tags = [];
    for (const { sl, p, fire: isFire } of draw) {
      if (isFire) {
        this.drawFire(ctx, fire, nowMs, fireNight);
        continue;
      }
      const hopT = this.hopPhase(sl, nowMs);
      const cel = celebrating ? Math.abs(Math.sin((nowMs - this.celebrateAt) / 260 + sl.x)) : 0;
      // 손전등 빛은 몸 앞쪽에서 나가므로 사람보다 먼저 그림 (몸에 살짝 가려짐)
      const fl = this.flashes.get(sl);
      if (fl) this.drawFlash(ctx, sl, nowMs, fl);
      // 사람마다 고정된 박자 차이 (위치에 묶으면 왼쪽으로 걸을 때 시간이 멈춰 보임)
      if (sl.phase == null) sl.phase = Math.random() * 10000;
      const raining = wet && (p.me ? !!this.selfItems.raincoat : !!(p.flags & 8));
      const standing = sl.walking || (p.me ? this.selfUp : p.up);
      if (p.buddy) tags.push({ x: sl.x, y: sl.y - sl.s * 1.38, s: sl.s, l: [p.name || '포근이', 'AI 시인'] });
      else if (!p.me && this.showTags && this.labels.has(p.seat)) tags.push({ x: sl.x, y: sl.y - sl.s * (standing ? 1.85 : 1.38), s: sl.s, l: this.labels.get(p.seat) });
      if (standing) {
        // 걷는 중이거나 서 있는 중 (아래로 쓸면 앉음)
        const still = !sl.walking;
        const face = sl.walking ? sl.face || 'back' : 'back';
        const petX = sl.x + sl.s * (face === 'left' ? -0.55 : 0.55);
        const petFirst = face === 'front';
        const pet = () => p.pet && drawPet(ctx, { x: petX, y: sl.y, s: sl.s, kind: p.pet, t: nowMs + sl.phase * 1.7, bright: critterBright, walking: true, still, face, coat: raining });
        if (!petFirst) pet();
        drawWalker(ctx, { x: sl.x, y: sl.y, s: sl.s, type: p.char, color: p.color, hair: p.hair ?? null, t: nowMs + sl.phase, bright: critterBright, still, face, coat: raining });
        if (raining && rainy) this.rainHits(sl, sl.y - sl.s * 1.45, nowMs);
        if (petFirst) pet();
        continue;
      }
      drawCritterFast(ctx, {
        x: sl.x,
        y: sl.y,
        s: sl.s,
        type: p.char,
        color: p.color,
        arms: Math.max(hopT > 0 ? 1 : 0, celebrating ? 1 : 0),
        hop: Math.max(hopT > 0 ? Math.sin(hopT * Math.PI) : 0, cel * 0.5),
        rim,
        t: nowMs,
        dpr: this.dpr,
        bright: critterBright,
        hair: p.hair ?? null,
        coat: raining,
      });
      const hopNow = Math.max(hopT > 0 ? Math.sin(hopT * Math.PI) : 0, cel * 0.5);
      if (raining) {
        drawRaincoatSeated(ctx, { x: sl.x, y: sl.y - hopNow * sl.s * 0.25, s: sl.s, bright: critterBright });
        if (rainy) this.rainHits(sl, sl.y - sl.s * 1.15, nowMs);
      }
      // 함께 온 강아지·고양이 (오른쪽 옆) + 가끔 머리 쓰다듬기
      if (p.pet) {
        const pt = this.pettingAt(sl, nowMs, hopT <= 0 && !celebrating);
        const joy = p.me ? this.petJoy(nowMs) : null; // 물수제비 10번 넘으면 신나서 깡충
        drawPet(ctx, { x: sl.x + sl.s * 0.62, y: sl.y, s: sl.s, kind: p.pet, t: nowMs + sl.phase * 1.7, bright: critterBright, hop: Math.max(hopNow, joy ? joy.hop : 0), petted: Math.max(pt.pet, joy ? joy.wag : 0), coat: raining });
        if (joy) this.drawJoyHearts(ctx, sl.x + sl.s * 0.62, sl.y - sl.s * 0.42 * (BREEDS[p.pet] || BREEDS[1]).size * 1.6, sl.s, joy.a);
        if (pt.reach > 0) drawPettingArm(ctx, { x: sl.x, y: sl.y, s: sl.s, color: p.color, bright: critterBright, reach: pt.reach, stroke: pt.stroke, t: nowMs, petSize: (BREEDS[p.pet] || BREEDS[1]).size, coat: raining });
        // 내 친구 이름 (이름표를 끈 경우 내 화면에만, 켜면 이름표 한 줄에 함께)
        if (p.me && p.petName && !p.tag) {
          const sz = (BREEDS[p.pet] || BREEDS[1]).size;
          ctx.font = `700 ${Math.max(10, sl.s * 0.15)}px "Noto Sans KR", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const lx = sl.x + sl.s * 0.62;
          const ly = sl.y - sl.s * 0.42 * sz * 1.75 - sl.s * 0.12; // 귀 위로 넉넉히
          const tw = ctx.measureText(p.petName).width + 12;
          ctx.fillStyle = 'rgba(255,248,236,0.85)';
          roundRect(ctx, lx - tw / 2, ly - 9, tw, 18, 9);
          ctx.fill();
          ctx.fillStyle = '#5a3a28';
          ctx.fillText(p.petName, lx, ly + 1);
        }
      }
      const candle = p.me ? this.selfItems.candle : p.flags & 1;
      if (candle) this.drawCandle(ctx, sl.x - sl.s * 0.62, sl.y, sl.s, nowMs);

    }
    ctx.restore();
    // 불빛이 가까운 사람들을 따뜻하게 비춤
    this.drawFireLight(ctx, fire, nowMs, fireNight);
    this.drawFireRim(ctx, lit);
    this.drawFuelHint(ctx, fire, nowMs);

    // 다른 사람 이름표 (RPG처럼 머리 위, 은은하게). 가까운 사람부터 놓고, 겹치면 한 칸 위로, 그래도 겹치면 생략
    const placed = [];
    if (this.self && !this.selfStanding) {
      const sl = this.mySlot;
      placed.push({ x: sl.x - sl.s * 0.9, y: sl.y - sl.s * 1.85 - 12, w: sl.s * 1.8, h: 22 });
    }
    const hit = (r) => placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
    tags.sort((a, b) => b.y - a.y);
    for (const g of tags) {
      const m = this.measureTag(ctx, g.s, g.l[0], g.l[1]);
      let y = g.y;
      let r = { x: g.x - m.w / 2 - 2, y: y - m.h / 2 - 1, w: m.w + 4, h: m.h + 2 };
      if (hit(r)) {
        y -= m.h + 2;
        r = { ...r, y: y - m.h / 2 - 1 };
        if (hit(r)) continue;
      }
      placed.push(r);
      this.drawTag(ctx, g.x, y, g.s, g.l[0], g.l[1]);
    }

    // 가까이 앉은 사람: 노란 불 + 💬 말풍선 (누르면 대화)
    this.drawTalkChips(ctx, nowMs, placed);

    // 내 이름표 (이름표를 켜면 친구 이름도 한 줄에, 조금 작게)
    if (this.self && !this.selfStanding) {
      const sl = this.mySlot;
      const pet = this.self.tag && this.self.pet ? this.self.petName || '' : '';
      const main = this.self.name ? `나 · ${this.self.name}` : '나';
      const big = Math.max(12, sl.s * 0.22);
      const small = big - 2;
      ctx.font = `700 ${big}px "Noto Sans KR", sans-serif`;
      const w1 = ctx.measureText(main).width;
      const sep = pet ? ' · ' : '';
      ctx.font = `700 ${small}px "Noto Sans KR", sans-serif`;
      const w2 = pet ? ctx.measureText(sep + pet).width : 0;
      const tw = w1 + w2 + 16;
      const ly = sl.y - sl.s * 1.85;
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      roundRect(ctx, sl.x - tw / 2, ly - 12, tw, 22, 11);
      ctx.fill();
      ctx.fillStyle = 'rgba(59,42,32,0.85)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const x0 = sl.x - (w1 + w2) / 2;
      ctx.font = `700 ${big}px "Noto Sans KR", sans-serif`;
      ctx.fillText(main, x0, ly - 1);
      if (pet) {
        ctx.font = `700 ${small}px "Noto Sans KR", sans-serif`;
        ctx.fillStyle = '#6b4a36';
        ctx.fillText(sep + pet, x0 + w1, ly - 1);
      }
    }

    // 효과들
    this.renderEffects(nowMs, sun);

    // 바람 자국, 날리는 먼지·낙엽 (화면 기준)
    ctx.save();
    ctx.translate(this.camX, 0);
    this.drawWind(ctx, nowMs, light);
    ctx.restore();

    // 장작·물수제비·하트
    this.drawThrows(ctx, nowMs);
    this.drawSplashes(ctx, nowMs);
    this.drawReach(ctx, nowMs);
    this.drawBubbles(ctx, nowMs);
    this.drawSitHint(ctx, nowMs);
    this.drawHearts(ctx, nowMs);

    // 폭죽·동전 소원
    this.drawBursts(ctx, nowMs);
    this.drawWishes(ctx, nowMs);
    }
    ctx.restore();
    // ---------- 월드 끝 ----------

    // 비·눈 (실제 날씨)
    if (wx) this.night.drawPrecip(ctx, this, wx.pty, nowMs);

    // 종이 질감 (일러스트 느낌)
    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = this.grainPattern();
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // 밤에는 전체적으로 살짝 어둡게
    if (light < 1) {
      ctx.fillStyle = `rgba(5,8,25,${(1 - light) * 0.18})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore(); // 위아래 기울기
    return sun;
  }

  // 정동진 바위 위 소나무 (손그림 느낌)
  drawPines(ctx, W, H, shoreY, dk, bright) {
    const ink = `rgba(${Math.round(74 * bright)},${Math.round(53 * bright)},${Math.round(44 * bright)},0.85)`;
    const rk = Math.min(W * 0.22, H * 0.16);
    const trees = [
      [rk * 0.18, shoreY - rk * 0.6, rk * 0.75, -0.1],
      [rk * 0.45, shoreY - rk * 0.5, rk * 0.55, 0.12],
    ];
    for (const [tx, ty, th, lean] of trees) {
      ctx.strokeStyle = dk('#5a4032');
      ctx.lineWidth = Math.max(2, th * 0.06);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx + lean * th, ty - th * 0.5, tx + lean * th * 1.6, ty - th);
      ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const ly = ty - th * (0.45 + k * 0.22);
        const lx = tx + lean * th * (0.8 + k * 0.4);
        const lw = th * (0.42 - k * 0.09);
        ctx.fillStyle = dk(k % 2 ? '#3f5d48' : '#4a6b52');
        ctx.beginPath();
        ctx.ellipse(lx, ly, lw, th * 0.09, lean, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(lx, ly, lw, th * 0.09, lean, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // ---------- 불멍 화로 ----------
  fireSpot() {
    const sl = this.homeSlot || this.mySlot;
    const fs = Math.min(sl.s * 1.5, this.W * 0.16) * (this.selfItems.bigfire ? 1.35 : 1);
    return { x: Math.min(sl.x + this.W * 0.22, this.WW - fs * 0.8), y: sl.y - sl.s * 0.1, s: fs };
  }

  flicker(t, k = 0) {
    return 0.82 + 0.1 * Math.sin(t / 97 + k) + 0.06 * Math.sin(t / 41 + k * 2.3) + 0.04 * Math.sin(t / 23 + k * 5.1);
  }

  // 불 크기 배율: 장작이 많을수록 크게 (0.35~1.2)
  fuelK() {
    const f = this.fuel == null ? 0.8 : this.fuel;
    return 0.35 + 0.65 * Math.min(1, f) + 0.2 * Math.max(0, f - 1);
  }

  // 장작 한 개 넣기: 게이지가 잠깐 나타나 넣은 만큼 차오름
  addFuel(amount = 0.35) {
    const from = this.fuel == null ? 0.8 : this.fuel;
    this.fuel = Math.min(1.4, from + amount);
    const prev = this.fuelShow && performance.now() - this.fuelShow.at < 1200 ? this.fuelShow.from : from; // 연달아 넣으면 처음부터 이어서
    this.fuelShow = { from: prev, to: this.fuel, at: performance.now(), add: Math.round(((this.fuel - from) * FUEL_SECONDS) / 60) };
  }

  // 이름표 한 줄: 별명 · 친구 이름(2px 작게). 어두운 반투명 바탕에 밝은 글씨 (불멍을 가리지 않게 은은하게)
  measureTag(ctx, s, nick, pet) {
    const big = Math.max(9, Math.min(13, s * 0.17));
    ctx.font = `600 ${big}px "Noto Sans KR", sans-serif`;
    const w1 = nick ? ctx.measureText(nick).width : 0;
    ctx.font = `600 ${big - 2}px "Noto Sans KR", sans-serif`;
    const w2 = pet ? ctx.measureText((nick ? ' · ' : '') + pet).width : 0;
    return { w: w1 + w2 + 10, h: big + 6 };
  }

  drawTag(ctx, x, y, s, nick, pet) {
    const big = Math.max(9, Math.min(13, s * 0.17));
    const small = big - 2;
    const sep = nick && pet ? ' · ' : '';
    ctx.font = `600 ${big}px "Noto Sans KR", sans-serif`;
    const w1 = nick ? ctx.measureText(nick).width : 0;
    ctx.font = `600 ${small}px "Noto Sans KR", sans-serif`;
    const w2 = pet ? ctx.measureText(sep + pet).width : 0;
    const tw = w1 + w2 + 10;
    const h = big + 6;
    ctx.fillStyle = 'rgba(20,14,12,0.32)';
    roundRect(ctx, x - tw / 2, y - h / 2, tw, h, h / 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const x0 = x - (w1 + w2) / 2;
    if (nick) {
      ctx.font = `600 ${big}px "Noto Sans KR", sans-serif`;
      ctx.fillStyle = 'rgba(255,250,240,0.88)';
      ctx.fillText(nick, x0, y + 0.5);
    }
    if (pet) {
      ctx.font = `600 ${small}px "Noto Sans KR", sans-serif`;
      ctx.fillStyle = 'rgba(255,232,200,0.8)';
      ctx.fillText(sep + pet, x0 + w1, y + 0.5);
    }
  }

  // 백사장에 밀려왔다 빠지는 물 (실제 해변처럼, 파도마다 다르게)
  // - 파도마다 길이(7~12초)·크기가 다르고, 몇 번에 한 번은 큰 파도(세트)가 옴
  // - 물 끝은 파도마다 다른 굴곡이고, 한쪽으로 더 밀려오기도 함 (한 번 밀려오는 동안 모양은 고정)
  // - 앞머리 거품은 뭉쳤다 흩어졌다 제각각, 물이 빠지면 거품 자국이 남아 하나씩 꺼짐
  // - 젖은 모래는 파도마다 남고 서서히 마름. 앞 파도가 다 빠지기 전에 다음 파도가 오기도 함
  drawSwash(ctx, W, H, shoreY, nowMs, bright) {
    const R = Math.max(14, (H - shoreY) * 0.16);
    const edge = (x) => shoreY + Math.sin(x / 70) * 3; // 모래 경계 (고정)
    const sw = this.swash || (this.swash = { waves: [], next: nowMs, count: 0 });
    // 새 파도
    if (nowMs >= sw.next) {
      sw.count++;
      const big = sw.count % (4 + Math.floor(Math.random() * 3)) === 0;
      const dur = 7000 + Math.random() * 5000;
      const r = Math.random;
      const wave = {
        t0: nowMs,
        dur,
        amp: big ? 1.05 + r() * 0.2 : 0.45 + r() * 0.5,
        p1: r() * 6.28, p2: r() * 6.28, p3: r() * 6.28,
        f1: 45 + r() * 40, f2: 18 + r() * 14,
        tilt: (r() - 0.5) * 0.7, // 한쪽으로 더 밀려옴
        lobeX: r() * W, lobeW: W * (0.15 + r() * 0.35), lobeA: r() < 0.5 ? r() * 0.5 : 0,
        foam: [],
      };
      // 거품 알갱이: 뭉침(덩어리)과 빈 곳이 섞이게
      const clusters = 4 + Math.floor(r() * 6);
      for (let c = 0; c < clusters; c++) {
        const cx = r() * W;
        const n = 6 + Math.floor(r() * 14);
        const spread = 20 + r() * 70;
        for (let i = 0; i < n; i++) wave.foam.push({ x: cx + (r() - 0.5) * spread, d: r() * 7, s: 0.6 + r() * 1.6, life: 0.55 + r() * 0.45, g: r() < 0.5 ? 0 : 1, ox: (r() - 0.5) * 2.4, oy: (r() - 0.5) * 1.6 });
      }
      for (let i = 0; i < 30; i++) wave.foam.push({ x: r() * W, d: r() * 5, s: 0.5 + r() * 1, life: 0.4 + r() * 0.4, g: r() < 0.5 ? 0 : 1, ox: (r() - 0.5) * 2.4, oy: (r() - 0.5) * 1.6 });
      // 물막·젖은 모래 위 햇빛 반짝임 자리 (파도마다 다르게)
      wave.glints = Array.from({ length: 26 + Math.floor(r() * 20) }, () => ({ x: r() * W, d: 0.25 + r() * 0.75, ph: r() * 6.28, sp: 240 + r() * 260, s: 0.8 + r() * 1.4 }));
      sw.waves.push(wave);
      // 다음 파도: 이번 파도가 빠지는 중간쯤 (가끔은 일찍 와서 겹침)
      sw.next = nowMs + dur * (0.55 + Math.random() * 0.45);
      if (sw.waves.length > 4) sw.waves.shift();
    }
    const STEP = 12;
    const reachOf = (x, w) => {
      const lobe = w.lobeA ? w.lobeA * Math.exp(-(((x - w.lobeX) / w.lobeW) ** 2)) : 0;
      const k = 0.7 + 0.16 * Math.sin(x / w.f1 + w.p1) + 0.1 * Math.sin(x / w.f2 + w.p2) + 0.05 * Math.sin(x / 9 + w.p3) + w.tilt * (x / W - 0.5) + lobe;
      return R * w.amp * Math.max(0.15, k);
    };
    const band = (w, k, fill) => {
      ctx.beginPath();
      for (let x = -STEP; x <= W + STEP; x += STEP) ctx.lineTo(x, edge(x) - 1);
      for (let x = W + STEP; x >= -STEP; x -= STEP) ctx.lineTo(x, edge(x) + reachOf(x, w) * k);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const wet = (a) => `rgba(96,70,45,${(a * (0.6 + 0.4 * bright)).toFixed(3)})`;
    const dim = 0.45 + 0.55 * bright;
    // 물보라 두 컷이 번갈아 비침 (번들번들): 컷 A가 밝아지면 컷 B가 옅어짐
    const cut = [0.5 + 0.5 * Math.sin(nowMs / 210), 0.5 - 0.5 * Math.sin(nowMs / 210)];
    // 반짝임: 해가 있으면 따뜻한 흰빛, 밤엔 아주 옅게
    const glintK = 0.25 + 0.75 * bright;
    const glint = (x, y, s, a) => {
      if (a < 0.03) return;
      ctx.fillStyle = `rgba(255,248,225,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x - s * 2.2, y);
      ctx.lineTo(x, y - s * 0.5);
      ctx.lineTo(x + s * 2.2, y);
      ctx.lineTo(x, y + s * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, s * 0.55, 0, Math.PI * 2);
      ctx.fill();
    };
    // 오래된 파도부터 (젖은 자국 → 물)
    sw.waves = sw.waves.filter((w) => (nowMs - w.t0) / w.dur < 2.2);
    // 정동진 해안 바위: 바위 안·아래로는 물이 새어 들지 않게 바위 오른쪽만 칠함
    const rz = this.rockZone();
    const rockX = rz ? rz.rk * 0.9 : 0;
    ctx.save();
    if (rz) {
      ctx.beginPath();
      ctx.moveTo(rz.rk * 0.62, shoreY - 12);
      ctx.lineTo(rz.rk * 0.95, shoreY + rz.rk * 0.15);
      ctx.lineTo(rz.rk * 0.9, H + 10);
      ctx.lineTo(W + 20, H + 10);
      ctx.lineTo(W + 20, shoreY - 12);
      ctx.closePath();
      ctx.clip();
    }
    for (const w of sw.waves) {
      const p = (nowMs - w.t0) / w.dur;
      // 밀려옴(0~0.38) → 빠짐(0.38~0.78)
      const runup = p < 0.38 ? 1 - (1 - p / 0.38) ** 2 : p < 0.78 ? 1 - ((p - 0.38) / 0.4) ** 1.5 : 0;
      // 젖은 모래: 가장 높이 올라온 곳까지 남고, 파도 두 번쯤 지나면 마름
      const wetK = p < 0.38 ? runup : 1;
      const wetA = p < 0.38 ? 0.24 : 0.24 * (1 - clamp((p - 0.45) / 1.6));
      if (wetA > 0.005) band(w, wetK, wet(wetA));
      // 막 빠진 자리의 반짝임
      if (p > 0.38 && p < 0.95) {
        const g = 0.2 * Math.sin(clamp((p - 0.38) / 0.57) * Math.PI) * bright;
        ctx.strokeStyle = `rgba(255,255,255,${g.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = -STEP; x <= W + STEP; x += STEP) ctx.lineTo(x, edge(x) + reachOf(x, w) * (runup + (1 - runup) * 0.6));
        ctx.stroke();
      }
      // 빠진 뒤 남은 거품 자국: 가장 높이 올라온 줄에 남아 하나씩 꺼짐
      if (p > 0.38) {
        const q = (p - 0.38) / 0.9;
        for (const f of w.foam) {
          if (q > f.life) continue;
          const a = (1 - q / f.life) * 0.55 * dim * (0.55 + 0.45 * cut[f.g]);
          const y = edge(f.x) + reachOf(f.x, w) - 1 - f.d * 0.6 + (f.g ? f.oy : 0);
          ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(f.x + (f.g ? f.ox : 0), y, f.s * (1 - q * 0.4), 0, Math.PI * 2);
          ctx.fill();
        }
        // 막 빠진 젖은 모래 위 반짝임
        if (p < 0.95) {
          const fade = Math.sin(clamp((p - 0.38) / 0.57) * Math.PI) * 0.7 * glintK;
          for (const gl of w.glints) {
            const tw = Math.max(0, Math.sin(nowMs / gl.sp + gl.ph)) ** 6;
            glint(gl.x, edge(gl.x) + reachOf(gl.x, w) * (0.55 + gl.d * 0.45), gl.s * 0.8, tw * fade);
          }
        }
      }
      if (runup <= 0.01) continue;
      // 얇은 물막
      const sheet = ctx.createLinearGradient(0, shoreY, 0, shoreY + R * w.amp);
      sheet.addColorStop(0, `rgba(170,205,215,${(0.42 * (0.5 + 0.5 * bright)).toFixed(3)})`);
      sheet.addColorStop(1, `rgba(225,240,240,${(0.3 * (0.5 + 0.5 * bright)).toFixed(3)})`);
      band(w, runup, sheet);
      // 물막 위 햇빛 반짝임 (자리 고정, 제각각 반짝)
      for (const gl of w.glints) {
        const tw = Math.max(0, Math.sin(nowMs / gl.sp + gl.ph)) ** 5;
        glint(gl.x, edge(gl.x) + reachOf(gl.x, w) * runup * gl.d, gl.s, tw * 0.75 * glintK * Math.min(1, runup * 1.5));
      }
      // 앞머리 흰 거품 줄: 굵기가 곳곳 다르게 (끊겼다 이어졌다)
      const foamA = (p < 0.38 ? 0.85 : 0.85 * runup) * dim;
      // 컷 B: 살짝 아래에 얇은 거품 줄이 번갈아 비침
      ctx.strokeStyle = `rgba(255,255,255,${(foamA * 0.55 * cut[1]).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let x = -STEP; x <= W + STEP; x += STEP) ctx.lineTo(x + 3, edge(x) + reachOf(x, w) * runup + 1.6);
      ctx.stroke();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      let prev = null;
      for (let x = -STEP; x <= W + STEP; x += STEP) {
        const y = edge(x) + reachOf(x, w) * runup;
        if (prev) {
          const thick = 0.5 + 0.5 * Math.sin(x / 31 + w.p2) * Math.sin(x / 13 + w.p3);
          const lw = (p < 0.38 ? 1.2 + 2.2 * thick : 0.8 + 1 * thick) * Math.min(1.3, 0.6 + w.amp * 0.6);
          ctx.strokeStyle = `rgba(255,255,255,${(foamA * (0.45 + 0.55 * thick) * (0.7 + 0.3 * cut[0])).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.6, lw);
          ctx.beginPath();
          ctx.moveTo(prev[0], prev[1]);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        prev = [x, y];
      }
      // 거품 알갱이: 앞머리를 따라 뭉쳤다 흩어졌다
      for (const f of w.foam) {
        const y = edge(f.x) + reachOf(f.x, w) * runup - 1.5 - f.d + (f.g ? f.oy : 0);
        ctx.fillStyle = `rgba(255,255,255,${(foamA * 0.75 * (0.45 + 0.55 * cut[f.g])).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(f.x + (f.g ? f.ox : 0), y, f.s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    // 바위에 부딪힌 파도: 바위 앞에서 하얀 물보라로 부서짐 (큰 파도일수록 높이)
    if (rz) {
      for (const w of sw.waves) {
        const p = (nowMs - w.t0) / w.dur;
        if (!w.rockHit && p > 0.18 && p < 0.38) w.rockHit = nowMs;
        if (!w.rockHit) continue;
        const a = (nowMs - w.rockHit) / 1400;
        if (a > 1) continue;
        const cy = edge(rockX) + R * w.amp * 0.45;
        const hgt = rz.rk * (0.35 + 0.45 * w.amp);
        const dim2 = 0.45 + 0.55 * bright;
        // 부서진 거품 덩어리
        ctx.fillStyle = `rgba(255,255,255,${(0.75 * (1 - a) * dim2).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(rockX + 6, cy, 14 + a * 18, 4 + a * 3, 0, 0, Math.PI * 2);
        ctx.fill();
        // 솟구쳤다 떨어지는 물방울
        for (let n = 0; n < 26; n++) {
          const vx = ((n * 53) % 17) / 17;
          const vy = 0.55 + ((n * 31) % 13) / 26;
          const px2 = rockX - 4 + vx * 30 * a + (n % 4) * 3; // 바위 면을 타고 솟음
          const py2 = cy - hgt * vy * Math.sin(Math.min(1, a * 1.6) * Math.PI * 0.62) + a * a * hgt * 0.5;
          ctx.fillStyle = `rgba(255,255,255,${(0.85 * (1 - a) * dim2).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px2, py2, Math.max(1, 3.2 * (1 - a * 0.6) * (0.6 + vx * 0.6)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // 장작을 넣었을 때: 모닥불 아래 게이지가 이전 양에서 새 양까지 차오르고(0.9초) 잠시 뒤 사라짐
  drawFuelFill(ctx, f, t) {
    const fs = this.fuelShow;
    if (!fs) return false;
    const age = t - fs.at;
    const DUR = 3400;
    if (age > DUR || age < 0) {
      if (age > DUR) this.fuelShow = null;
      return false;
    }
    const lv = (v) => clamp((v - 0.12) / (1.4 - 0.12)); // 불씨만 남음 0 ~ 가득 1
    const u = clamp(age / 900);
    const e = 1 - (1 - u) ** 3;
    const lvl = lv(fs.from) + (lv(fs.to) - lv(fs.from)) * e;
    const gw = Math.max(48, f.s * 1.0);
    const gh = Math.max(5, f.s * 0.075);
    const gx = f.x - gw / 2;
    const gy = f.y + f.s * 0.22;
    ctx.save();
    ctx.globalAlpha = clamp(age / 200) * clamp((DUR - age) / 600);
    ctx.fillStyle = 'rgba(20,12,8,0.6)';
    roundRect(ctx, gx - 1.5, gy - 1.5, gw + 3, gh + 3, (gh + 3) / 2);
    ctx.fill();
    const g = ctx.createLinearGradient(gx, 0, gx + gw, 0);
    g.addColorStop(0, '#e2553b');
    g.addColorStop(0.5, '#f0a33a');
    g.addColorStop(1, '#ffd36b');
    ctx.fillStyle = g;
    roundRect(ctx, gx, gy, Math.max(gh, gw * lvl), gh, gh / 2);
    ctx.fill();
    // 차오르는 끝이 반짝
    if (u < 1) {
      ctx.fillStyle = `rgba(255,250,220,${0.8 * (1 - u)})`;
      ctx.beginPath();
      ctx.arc(gx + gw * lvl, gy + gh / 2, gh * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    if (fs.add > 0) {
      ctx.font = `700 ${Math.max(10, f.s * 0.17)}px "Noto Sans KR", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(255,236,200,0.95)';
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 4;
      ctx.fillText(`🔥 +${fs.add}분`, f.x, gy + gh + 4 - 4 * e);
    }
    ctx.restore();
    return true;
  }

  // 불이 약해지면 모닥불 아래 게이지와 '🪵 장작' 표시가 천천히 깜빡임
  drawFuelHint(ctx, f, t) {
    if (this.fuel == null || this.selfStanding) return;
    if (this.drawFuelFill(ctx, f, t)) return;
    // 남은 시간이 4분쯤일 때만 모닥불 아래 게이지가 나타나 천천히 깜빡임 (남은 4분이 줄어드는 만큼 짧아짐)
    const left = (this.fuel - 0.12) * FUEL_SECONDS; // 불씨만 남기까지 남은 초
    const WARN = 240;
    if (left > WARN) return;
    {
      const lvl = clamp(left / WARN);
      const gw = Math.max(36, f.s * 0.8);
      const gh = Math.max(4, f.s * 0.06);
      const gx = f.x - gw / 2;
      const gy = f.y + f.s * 0.22;
      const appear = clamp((WARN - left) / 8); // 나타날 때 부드럽게
      ctx.save();
      ctx.globalAlpha = appear * (0.55 + 0.4 * (0.5 + 0.5 * Math.sin(t / 650)));
      ctx.fillStyle = 'rgba(20,12,8,0.6)';
      roundRect(ctx, gx - 1, gy - 1, gw + 2, gh + 2, (gh + 2) / 2);
      ctx.fill();
      ctx.fillStyle = lvl < 0.4 ? '#e2553b' : '#f0a33a';
      roundRect(ctx, gx, gy, Math.max(gh, gw * lvl), gh, gh / 2);
      ctx.fill();
      ctx.restore();
    }
    const a = (0.45 + 0.35 * Math.sin(t / 900)) * clamp((WARN - left) / 20);
    const txt = '🪵 장작';
    ctx.save();
    ctx.font = `700 ${Math.max(11, f.s * 0.2)}px "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(txt).width + 14;
    const x = f.x;
    const y = f.y - f.s * 1.05;
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(255,246,230,0.9)';
    roundRect(ctx, x - w / 2, y - 10, w, 20, 10);
    ctx.fill();
    ctx.fillStyle = '#6b3b10';
    ctx.fillText(txt, x, y + 1);
    ctx.restore();
  }

  drawFireGlow(ctx, f, t, night) {
    const fl = this.flicker(t) * (0.55 + 0.45 * this.fuelK());
    const R = f.s * (2 + night * 1.8) * fl;
    const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, R);
    g.addColorStop(0, `rgba(255,160,70,${(0.12 + 0.38 * night) * fl})`);
    g.addColorStop(0.45, `rgba(255,120,50,${(0.05 + 0.16 * night) * fl})`);
    g.addColorStop(1, 'rgba(255,100,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(f.x, f.y, R, R * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 불 가까이 있는 것들: 불에서의 방향과 가까운 정도
  fireLit(draw, f, t, night) {
    const out = [];
    const fl = this.flicker(t, 2) * (0.55 + 0.45 * this.fuelK());
    const D = f.s * 6.5;
    for (const d of draw) {
      if (d.fire || !d.sl || d.sl.s == null) continue;
      const sl = d.sl;
      const items = [{ x: sl.x, y: sl.y, s: sl.s, pet: false }];
      if (d.p && d.p.pet && !(sl.walking || (d.p.me ? this.selfUp : d.p.up))) items.push({ x: sl.x + sl.s * 0.62, y: sl.y, s: sl.s * 0.55, pet: true });
      for (const it of items) {
        const dx = it.x - f.x;
        const dy = (it.y - f.y) * 2.2; // 바닥은 위에서 비스듬히 보이니 앞뒤 거리를 늘려 계산
        const dist = Math.hypot(dx, dy);
        if (dist > D || dist < 1) continue;
        out.push({ ...it, ux: dx / dist, uy: dy / dist, prox: 1 - dist / D, fl, night });
      }
    }
    return out;
  }

  drawFireShadows(ctx, lit) {
    for (const o of lit) {
      const a = (0.08 + 0.36 * o.night) * o.prox * (0.8 + 0.4 * (o.fl - 0.82) / 0.2);
      if (a < 0.01) continue;
      const L = o.s * (0.45 + 0.8 * o.prox) * (0.9 + 0.25 * (o.fl - 0.82) / 0.2); // 불이 일렁이면 그림자 길이도
      const cx = o.x + o.ux * L * 0.55;
      const cy = o.y + o.uy * L * 0.18;
      const ang = Math.atan2(o.uy * 0.32, o.ux);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, L * 0.6);
      g.addColorStop(0, `rgba(25,12,6,${a.toFixed(3)})`);
      g.addColorStop(1, 'rgba(25,12,6,0)');
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.translate(-cx, -cy);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, L * 0.6, o.s * (o.pet ? 0.16 : 0.2), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 불 쪽 몸에 비치는 따뜻한 빛 (밤일수록, 가까울수록, 불이 일렁이는 만큼)
  drawFireRim(ctx, lit) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const o of lit) {
      const a = 0.26 * o.night * o.prox * o.fl;
      if (a < 0.01) continue;
      const hx = o.x - o.ux * o.s * 0.2;
      const hy = o.y - o.s * (o.pet ? 0.25 : 0.55);
      const r = o.s * (o.pet ? 0.32 : 0.55);
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, r);
      g.addColorStop(0, `rgba(255,150,70,${a.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,120,50,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawFireLight(ctx, f, t, night) {
    if (night < 0.15) return;
    const fl = this.flicker(t, 1) * (0.55 + 0.45 * this.fuelK());
    const R = f.s * 2.6 * fl;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(f.x, f.y - f.s * 0.4, 0, f.x, f.y - f.s * 0.4, R);
    g.addColorStop(0, `rgba(255,140,60,${0.16 * night * fl})`);
    g.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(f.x - R, f.y - f.s * 0.4 - R, R * 2, R * 2);
    ctx.restore();
  }

  drawFire(ctx, f, t, night) {
    const { x, y, s } = f;
    const west = this.place === 'west';
    ctx.save();
    if (west) {
      // 정서진: 무쇠 화로 (나무 데크 위)
      ctx.fillStyle = '#2f2724';
      ctx.beginPath();
      ctx.moveTo(x - s * 0.42, y - s * 0.22);
      ctx.quadraticCurveTo(x, y + s * 0.12, x + s * 0.42, y - s * 0.22);
      ctx.lineTo(x + s * 0.36, y - s * 0.28);
      ctx.lineTo(x - s * 0.36, y - s * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2f2724';
      ctx.lineWidth = Math.max(1.5, s * 0.05);
      for (const sg of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + sg * s * 0.2, y - s * 0.08);
        ctx.lineTo(x + sg * s * 0.28, y + s * 0.04);
        ctx.stroke();
      }
    } else {
      // 정동진: 돌을 둘러 쌓은 모닥불
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        ctx.fillStyle = i % 2 ? '#6d6a70' : '#7d7980';
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * s * 0.42, y + Math.sin(a) * s * 0.1 + s * 0.02, s * 0.11, s * 0.075, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 장작
    ctx.strokeStyle = '#4a2f22';
    ctx.lineCap = 'round';
    ctx.lineWidth = s * 0.1;
    ctx.beginPath();
    ctx.moveTo(x - s * 0.3, y - s * 0.2 - (west ? s * 0.12 : 0));
    ctx.lineTo(x + s * 0.22, y - s * 0.08 - (west ? s * 0.12 : 0));
    ctx.moveTo(x + s * 0.3, y - s * 0.22 - (west ? s * 0.12 : 0));
    ctx.lineTo(x - s * 0.2, y - s * 0.07 - (west ? s * 0.12 : 0));
    ctx.stroke();
    // 숯불
    const base = y - s * (west ? 0.27 : 0.14);
    const ember = ctx.createRadialGradient(x, base, 0, x, base, s * 0.32);
    ember.addColorStop(0, `rgba(255,190,90,${0.9 * this.flicker(t, 2)})`);
    ember.addColorStop(1, 'rgba(200,60,20,0)');
    ctx.fillStyle = ember;
    ctx.beginPath();
    ctx.ellipse(x, base, s * 0.32, s * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();

    // 불꽃: 여러 갈래가 서로 다른 박자로 일렁임
    ctx.globalCompositeOperation = 'lighter';
    const tongues = [
      [-0.16, 0.55, 0.13, 1.0],
      [0.14, 0.6, 0.12, 2.1],
      [0, 0.85, 0.17, 0.3],
      [-0.06, 0.65, 0.1, 3.7],
      [0.08, 0.5, 0.09, 5.2],
    ];
    if (this.selfItems.bigfire) {
      // 큰 캠프파이어: 색이 바뀌는 불꽃 갈래 추가
      tongues.push([-0.24, 0.5, 0.1, 6.3], [0.24, 0.48, 0.1, 7.9], [0.04, 1.0, 0.13, 9.1]);
    }
    for (const [ox, hh, ww, k] of tongues) {
      const h = s * hh * (0.75 + 0.25 * Math.sin(t / (150 + k * 30) + k) + 0.1 * Math.sin(t / 53 + k * 3)) * (1 + (this.fireBoost || 0)) * this.fuelK();
      const w = s * ww;
      const sway = Math.sin(t / 310 + k) * s * 0.06 + Math.sin(t / 89 + k * 2) * s * 0.025;
      const bx = x + ox * s;
      const g = ctx.createLinearGradient(bx, base, bx, base - h);
      if (this.selfItems.bigfire && k > 6) {
        const hue = (t / 40 + k * 60) % 360;
        g.addColorStop(0, `hsla(${hue},90%,65%,0.75)`);
        g.addColorStop(1, `hsla(${hue},90%,55%,0)`);
      } else {
        g.addColorStop(0, 'rgba(255,170,60,0.85)');
        g.addColorStop(0.45, 'rgba(255,110,30,0.55)');
        g.addColorStop(1, 'rgba(230,60,20,0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx - w, base);
      ctx.bezierCurveTo(bx - w * 1.1, base - h * 0.45, bx + sway - w * 0.2, base - h * 0.75, bx + sway, base - h);
      ctx.bezierCurveTo(bx + sway + w * 0.2, base - h * 0.75, bx + w * 1.1, base - h * 0.45, bx + w, base);
      ctx.closePath();
      ctx.fill();
      // 안쪽 밝은 심지
      const ih = h * 0.55;
      const ig = ctx.createLinearGradient(bx, base, bx, base - ih);
      ig.addColorStop(0, 'rgba(255,245,200,0.75)');
      ig.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.moveTo(bx - w * 0.45, base);
      ctx.quadraticCurveTo(bx + sway * 0.5, base - ih * 1.2, bx + w * 0.45, base);
      ctx.closePath();
      ctx.fill();
    }

    // 불티: 위로 올라가며 사라짐
    if (!this.embers) this.embers = [];
    const dt = this._fireT ? Math.min(0.1, (t - this._fireT) / 1000) : 0;
    this._fireT = t;
    this.fireBoost = Math.max(0, (this.fireBoost || 0) - dt * 0.35);
    // 장작(연료): 가득 찬 불이 약 30분에 걸쳐 서서히 줄고, 꺼지지는 않고 작은 불씨로 남음
    if (this.fuel == null) this.fuel = 0.8;
    this.fuel = Math.max(0.12, this.fuel - dt / FUEL_SECONDS);
    if (Math.random() < dt * (this.selfItems.bigfire ? 22 : 9) * this.fuelK() * (1 + (this.fireBoost || 0) * 4)) this.embers.push({ x: x + (Math.random() - 0.5) * s * 0.3, y: base - s * 0.2, vx: (Math.random() - 0.5) * s * 0.3, vy: -(s * 0.8 + Math.random() * s * 0.9), life: 0, max: 1.4 + Math.random() * 1.8, r: 0.8 + Math.random() * 1.4, ph: Math.random() * 6 });
    this.embers = this.embers.filter((e) => {
      e.life += dt;
      if (e.life > e.max) return false;
      e.x += (e.vx + Math.sin(t / 300 + e.ph) * s * 0.25) * dt;
      e.y += e.vy * dt;
      e.vy *= 0.995;
      const a = (1 - e.life / e.max) * (0.6 + 0.4 * Math.sin(t / 60 + e.ph));
      ctx.fillStyle = `rgba(255,${150 + Math.floor(60 * (1 - e.life / e.max))},70,${a})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      return true;
    });
    ctx.restore();
  }

  // ---------- 유료 아이템 ----------
  drawCandle(ctx, x, y, s, t) {
    const h = s * 0.32;
    const w = s * 0.09;
    ctx.save();
    ctx.fillStyle = '#f3e9d6';
    ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x + w * 0.15, y - h, w * 0.35, h);
    const fl = this.flicker(t, x);
    const fy = y - h - s * 0.08;
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, fy, 0, x, fy, s * 0.55 * fl);
    g.addColorStop(0, 'rgba(255,190,100,0.45)');
    g.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - s * 0.6, fy - s * 0.6, s * 1.2, s * 1.2);
    ctx.fillStyle = `rgba(255,220,140,${0.9 * fl})`;
    ctx.beginPath();
    ctx.ellipse(x + Math.sin(t / 180 + x) * s * 0.01, fy, s * 0.03, s * 0.08 * fl, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  flashAt(slot) {
    if (slot) this.flashes.set(slot, performance.now());
  }

  // 후레쉬: 품에 든 손전등으로 바다 쪽을 은은하게 비춤 (밤바다를 비추는 따뜻한 빛줄기)
  drawFlash(ctx, sl, t, t0) {
    const age = (t - t0) / 1000;
    const dur = 9;
    if (age > dur) {
      this.flashes.delete(sl);
      return;
    }
    const a = age < 1.2 ? age / 1.2 : age > dur - 1.5 ? (dur - age) / 1.5 : 1;
    const s = sl.s;
    // 가슴 앞에서 시작해 수평선 쪽으로
    const ox = sl.x;
    const oy = sl.y - s * 0.62;
    const sway = Math.sin(age * 0.6 + sl.x * 0.01) * s * 0.9;
    const tx = ox + sway;
    const ty = this.horizonY + (this.shoreY - this.horizonY) * 0.15;
    const ang = Math.atan2(ty - oy, tx - ox);
    const len = Math.hypot(tx - ox, ty - oy);
    const spread = 0.13;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(ox, oy, tx, ty);
    g.addColorStop(0, `rgba(255,226,170,${0.22 * a})`);
    g.addColorStop(0.6, `rgba(255,220,165,${0.08 * a})`);
    g.addColorStop(1, 'rgba(255,215,160,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(ang - spread) * len, oy + Math.sin(ang - spread) * len);
    ctx.lineTo(ox + Math.cos(ang + spread) * len, oy + Math.sin(ang + spread) * len);
    ctx.closePath();
    ctx.fill();
    // 빛이 닿는 바다 위 동그란 빛 웅덩이
    const pg = ctx.createRadialGradient(tx, ty, 0, tx, ty, s * 1.4);
    pg.addColorStop(0, `rgba(255,228,180,${0.14 * a})`);
    pg.addColorStop(1, 'rgba(255,220,170,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(tx, ty, s * 1.4, s * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    // 손전등이 있는 가슴 쪽 은은한 빛 (몸 옆으로 살짝 번짐)
    const hg = ctx.createRadialGradient(ox, oy, 0, ox, oy, s * 0.7);
    hg.addColorStop(0, `rgba(255,230,180,${0.18 * a})`);
    hg.addColorStop(1, 'rgba(255,220,170,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(ox - s * 0.7, oy - s * 0.7, s * 1.4, s * 1.4);
    ctx.restore();
  }

  fireworksFrom(x) {
    const now = performance.now();
    for (let k = 0; k < 3; k++) {
      this.bursts.push({
        x0: x,
        x: this.camX + this.W * (0.15 + Math.random() * 0.7),
        y: this.horizonY * (0.15 + Math.random() * 0.45),
        t0: now + k * 650,
        hue: Math.floor(Math.random() * 360),
        n: 46 + Math.floor(Math.random() * 20),
      });
    }
    if (this.bursts.length > 30) this.bursts.splice(0, this.bursts.length - 30);
    if (this.onBoom) setTimeout(() => this.onBoom(), 900);
  }

  drawBursts(ctx, t) {
    if (!this.bursts.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.bursts = this.bursts.filter((b) => {
      const age = (t - b.t0) / 1000;
      if (age < 0) return true;
      if (age > 3.4) return false;
      const rise = 0.8;
      if (age < rise) {
        // 쏘아 올리는 꼬리
        const p = age / rise;
        const x = b.x0 + (b.x - b.x0) * p;
        const y = this.shoreY + (b.y - this.shoreY) * (1 - (1 - p) ** 2);
        ctx.fillStyle = `hsla(${b.hue},80%,75%,0.9)`;
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
        return true;
      }
      const e = age - rise;
      const R = this.H * 0.16 * (1 - Math.exp(-e * 2.2));
      const a = Math.max(0, 1 - e / 2.6);
      for (let i = 0; i < b.n; i++) {
        const ang = (i / b.n) * Math.PI * 2;
        const x = b.x + Math.cos(ang) * R;
        const y = b.y + Math.sin(ang) * R + e * e * 14; // 중력으로 처짐
        ctx.fillStyle = `hsla(${(b.hue + (i % 3) * 25) % 360},90%,${65 + (i % 2) * 15}%,${a})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.8 + (i % 3) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (e < 0.25) {
        const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, this.H * 0.12);
        g.addColorStop(0, `hsla(${b.hue},90%,80%,${0.35 * (1 - e / 0.25)})`);
        g.addColorStop(1, `hsla(${b.hue},90%,70%,0)`);
        ctx.fillStyle = g;
        ctx.fillRect(b.x - this.H * 0.12, b.y - this.H * 0.12, this.H * 0.24, this.H * 0.24);
      }
      return true;
    });
    ctx.restore();
  }

  wishLabel(ctx, text, x, y, a, self) {
    ctx.save();
    ctx.font = `${self ? 700 : 400} ${Math.max(13, this.H * 0.017)}px "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(255,190,110,0.95)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = `rgba(255,250,235,${a})`;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  // 동전을 바다로 던지고, 소원 문구가 하늘로 떠오름
  wishFrom(slot, text, isSelf = false) {
    if (!slot) return;
    const tx = slot.x + (Math.random() - 0.5) * this.W * 0.3;
    this.wishFx.push({ x0: slot.x, y0: slot.y - slot.s * 1.1, tx, ty: this.horizonY + (this.shoreY - this.horizonY) * (0.35 + Math.random() * 0.4), t0: performance.now(), text, self: isSelf });
    if (this.wishFx.length > 25) this.wishFx.shift();
    if (this.onCoin) setTimeout(() => this.onCoin(), 750);
  }

  drawWishes(ctx, t) {
    if (!this.wishFx.length) return;
    ctx.save();
    this.wishFx = this.wishFx.filter((w) => {
      const age = (t - w.t0) / 1000;
      if (age > 9) return false;
      const fly = 0.75;
      if (age < fly) {
        // 포물선을 그리며 날아가는 동전
        const p = age / fly;
        const x = w.x0 + (w.tx - w.x0) * p;
        const y = w.y0 + (w.ty - w.y0) * p - Math.sin(p * Math.PI) * this.H * 0.12;
        ctx.fillStyle = '#e8c15a';
        ctx.strokeStyle = '#a3802b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, y, 4, 4 * Math.abs(Math.cos(age * 18)) + 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        return true;
      }
      const e = age - fly;
      // 퐁당: 퍼지는 물결
      if (e < 2.2) {
        for (let k = 0; k < 3; k++) {
          const r = (e * 26 + k * 9) * (1 + k * 0.2);
          const a = Math.max(0, 0.6 - e / 2.2 - k * 0.12);
          ctx.strokeStyle = `rgba(255,255,255,${a})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(w.tx, w.ty, r, r * 0.28, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      // 소원 문구가 하늘로 천천히 떠오름
      const tp = Math.min(1, e / 7);
      const a = e < 0.6 ? e / 0.6 : tp > 0.75 ? (1 - tp) / 0.25 : 1;
      const y = w.ty - this.H * 0.08 - tp * this.horizonY * 0.55;
      ctx.font = `${w.self ? 700 : 400} ${Math.max(14, this.H * 0.02)}px "Noto Sans KR", sans-serif`;
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(255,200,120,0.9)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = `rgba(255,250,235,${a})`;
      ctx.fillText(w.text, w.tx, y);
      ctx.shadowBlur = 0;
      return true;
    });
    ctx.restore();
  }

  // ---------- 바람 ----------
  // 바람 방향 하나로 구름·바람 자국·낙엽이 모두 같은 쪽으로 (장소마다 바다에서 불어오는 쪽)
  windDir() {
    return this.place === 'west' ? 1 : -1;
  }

  // 가끔 바람이 지나가며 하얀 바람 자국이 그어지고, 먼지·낙엽이 날려 한쪽으로 사라짐
  drawWind(ctx, t, light) {
    const wx = this.weather;
    const windMs = wx && wx.wind != null ? wx.wind : 3;
    const strength = clamp(windMs / 8, 0.25, 1.4);
    const dir = this.windDir();
    if (!this.wind) this.wind = { lines: [], bits: [], nextGust: t + 2500, lastT: t };
    const W = this.W;
    const H = this.H;
    const dt = Math.min(0.1, (t - this.wind.lastT) / 1000);
    this.wind.lastT = t;
    // 돌풍: 몇 초에 한 번 (바람이 셀수록 자주)
    if (t > this.wind.nextGust) {
      this.wind.nextGust = t + (7000 + Math.random() * 9000) / strength;
      const baseY = this.horizonY * (0.35 + Math.random() * 0.9);
      const n = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        this.wind.lines.push({ y: baseY + i * (10 + Math.random() * 14), t0: t + i * 120, len: W * (0.25 + Math.random() * 0.2), amp: 6 + Math.random() * 10, curl: Math.random() < 0.5, speed: W * (0.45 + 0.25 * strength) });
      }
      // 돌풍에 실려 날아가는 먼지·낙엽
      const snowy = wx && [3, 7].includes(wx.pty);
      const m = Math.round(4 + 6 * strength);
      for (let i = 0; i < m; i++) {
        const leaf = !snowy && Math.random() < 0.35;
        this.wind.bits.push({
          x: dir > 0 ? -20 - Math.random() * W * 0.3 : W + 20 + Math.random() * W * 0.3,
          y: this.shoreY + Math.random() * (H - this.shoreY) * 0.8,
          vx: dir * (W * (0.25 + Math.random() * 0.25) * strength),
          vy: -(10 + Math.random() * 30),
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 8,
          leaf,
          col: ['#b5652e', '#c98a3a', '#8a5a2b', '#d1a14a'][Math.floor(Math.random() * 4)],
          sz: leaf ? 3 + Math.random() * 3 : 0.8 + Math.random() * 1.4,
          ph: Math.random() * 6,
        });
      }
    }
    // 가끔 바닥에서 낙엽 하나가 떨어져 굴러감
    if (Math.random() < dt * 0.15 * strength && this.wind.bits.length < 60) {
      this.wind.bits.push({ x: Math.random() * W, y: this.shoreY - 20 - Math.random() * 60, vx: dir * W * 0.08 * strength, vy: 20, rot: 0, vr: 3, leaf: true, col: '#b5652e', sz: 3.5, ph: Math.random() * 6, falling: true });
    }
    ctx.save();
    // 바람 자국: 가는 곡선이 휙 지나가며 그어졌다 사라짐
    ctx.lineCap = 'round';
    this.wind.lines = this.wind.lines.filter((l) => {
      const age = (t - l.t0) / 1000;
      if (age < 0) return true;
      const travel = age * l.speed;
      const total = W + l.len * 2;
      if (travel > total) return false;
      const head = dir > 0 ? -l.len + travel : W + l.len - travel;
      const tail = head - dir * l.len;
      const a = Math.min(1, age * 3) * Math.min(1, (total - travel) / (W * 0.3)) * (0.22 + 0.25 * light);
      const g = ctx.createLinearGradient(tail, 0, head, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.7, `rgba(255,255,255,${a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = tail + (head - tail) * u;
        let y = l.y + Math.sin(u * Math.PI * 2 + age * 3) * l.amp * 0.4;
        // 끝에서 돌돌 말리는 바람 자국
        if (l.curl && u > 0.8) {
          const k = (u - 0.8) / 0.2;
          y -= Math.sin(k * Math.PI) * l.amp;
        }
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      return true;
    });
    // 먼지·낙엽
    this.wind.bits = this.wind.bits.filter((b) => {
      if (b.falling) {
        b.vy = Math.min(b.vy + 30 * dt, 40);
        if (b.y > this.shoreY + 10) b.falling = false;
      } else {
        b.vy += (Math.sin(t / 300 + b.ph) * 40 - b.vy) * dt;
      }
      b.x += b.vx * dt + Math.sin(t / 250 + b.ph) * 0.6;
      b.y += b.vy * dt;
      b.rot += b.vr * dt;
      if (b.x < -60 || b.x > W + 60 || b.y > H + 20) return false;
      if (b.leaf) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.scale(1, Math.abs(Math.cos(b.rot * 1.3)) * 0.8 + 0.2); // 뒤집히며 날림
        ctx.fillStyle = b.col;
        ctx.globalAlpha = 0.6 + 0.4 * light;
        ctx.beginPath();
        ctx.ellipse(0, 0, b.sz * 1.4, b.sz * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = `rgba(230,215,190,${0.35 + 0.3 * light})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.sz, 0, Math.PI * 2);
        ctx.fill();
      }
      return true;
    });
    ctx.restore();
  }

  // ---------- 하트 선물 ----------
  // 화면 좌표에 있는 다른 사람 (가장 가까운 사람)
  // 화면 좌표(x는 월드)로 포근이를 눌렀는지
  buddyAt(x, y) {
    if (!this.buddy) return false;
    const sl = this.buddySlot;
    return Math.hypot(x - sl.x, (y - (sl.y - sl.s * 0.5)) * 0.8) < Math.max(26, sl.s * 0.65);
  }

  // 포근이 옆에 나란히 앉을 만큼 가까운지 (말을 걸 수 있는 거리)
  buddyNear() {
    if (!this.buddy || !this.mySlot) return false;
    const m = this.mySlot;
    const b = this.buddySlot;
    return Math.abs(m.x - b.x) < m.s * 2.6 && Math.abs(m.y - b.y) < m.s * 0.9;
  }

  // 포근이 바로 옆(오른쪽, 자리가 없으면 왼쪽) 위치 (0~1000)
  besideBuddy() {
    if (!this.buddyPos) return null;
    const b = this.buddySlot;
    const right = b.x + b.s * 1.7 < this.WW * 0.97;
    return this.screenToPos(b.x + b.s * (right ? 1.7 : -1.7), b.y);
  }

  personAt(x, y) {
    // 손가락으로 누르기 쉽게 넉넉히 (빗나가서 그쪽으로 걸어가 버리지 않게)
    let best = null;
    for (const p of this.people) {
      const sl = this.slotForSeat(p.seat);
      if (!sl) continue;
      const cy = sl.y - sl.s * 0.55;
      const d = Math.hypot(x - sl.x, (y - cy) * 0.75);
      if (d < Math.max(34, sl.s * 0.85) && (!best || d < best.d)) best = { d, seat: p.seat, slot: sl };
    }
    return best;
  }

  // 대화할 수 있는 사람: 내가 앉아 있고, 상대도 앉아서 불빛 거리 안에 있을 때
  talkable() {
    if (!this.self || this.selfStanding || this.selfUp || !this.mySlot) return [];
    const out = [];
    for (const p of this.people) {
      if (p.up) continue;
      const sl = this.slotForSeat(p.seat);
      if (sl && !sl.walking && this.isNear(sl)) out.push({ seat: p.seat, slot: sl });
    }
    return out;
  }

  drawTalkChips(ctx, now, placed) {
    const list = this.talkable();
    const fresh = new Set(list.map((t) => t.seat));
    // 새로 가까워진 사람이 생기면 알림 (한 번)
    if (this.onTalkable) for (const k of fresh) if (!this._talkSeen || !this._talkSeen.has(k)) this.onTalkable(k);
    this._talkSeen = fresh;
    this.talkChips = [];
    for (const { seat, slot: sl } of list) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 420 + seat);
      // 발밑 노란 불
      ctx.save();
      const g = ctx.createRadialGradient(sl.x, sl.y, 0, sl.x, sl.y, sl.s * 0.9);
      g.addColorStop(0, `rgba(255,216,90,${0.32 + 0.18 * pulse})`);
      g.addColorStop(1, 'rgba(255,216,90,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(sl.x, sl.y, sl.s * 0.9, sl.s * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      // 머리 위 💬 말풍선 (이름표와 겹치면 더 위로)
      const r = Math.max(13, sl.s * 0.2);
      let cy = sl.y - sl.s * 1.38 - r - 10;
      const box = (yy) => ({ x: sl.x - r, y: yy - r, w: r * 2, h: r * 2 });
      for (let k = 0; k < 3 && placed.some((q) => { const b = box(cy); return b.x < q.x + q.w && b.x + b.w > q.x && b.y < q.y + q.h && b.y + b.h > q.y; }); k++) cy -= r + 4;
      cy += Math.sin(now / 500 + seat) * 2;
      ctx.shadowColor = `rgba(255,200,60,${0.5 + 0.4 * pulse})`;
      ctx.shadowBlur = 10 + 8 * pulse;
      ctx.fillStyle = '#ffd84a';
      ctx.beginPath();
      ctx.arc(sl.x, cy, r, 0, Math.PI * 2);
      ctx.moveTo(sl.x - r * 0.35, cy + r * 0.8);
      ctx.lineTo(sl.x, cy + r * 1.45);
      ctx.lineTo(sl.x + r * 0.35, cy + r * 0.8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#5a3a10';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(sl.x + i * r * 0.42, cy, r * 0.13, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      this.talkChips.push({ seat, slot: sl, x: sl.x, y: cy, r });
    }
  }

  talkChipAt(x, y) {
    for (const c of this.talkChips || []) if (Math.hypot(x - c.x, y - c.y) < Math.max(28, c.r * 1.8)) return c;
    return null;
  }

  // 사람과 사람이 만나는 거리 (모닥불 불빛이 닿는 반경 정도): 나와 상대 사이
  drawGeese(ctx, now, light, W, horizonY) {
    if (light < 0.3) {
      this.flock = null;
      return;
    }
    if (this.nextFlock == null) this.nextFlock = now + 6000 + Math.random() * 20000;
    if (!this.flock && now > this.nextFlock) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.flock = { t0: now, dir, y: 0.18 + Math.random() * 0.3, n: 5 + Math.floor(Math.random() * 5), dur: 22000 + Math.random() * 10000, sz: 0.85 + Math.random() * 0.4 };
      this.birdCue(now);
    }
    const f = this.flock;
    if (!f) return;
    const u = (now - f.t0) / f.dur;
    if (u > 1) {
      this.flock = null;
      this.nextFlock = now + 40000 + Math.random() * 60000;
      return;
    }
    const lead = f.dir > 0 ? lerp(-0.15, 1.2, u) * W : lerp(1.15, -0.2, u) * W;
    const ly = f.y * horizonY + Math.sin(now / 2500) * 6;
    const a = Math.min(1, (light - 0.3) * 3);
    ctx.save();
    ctx.lineCap = 'round';
    for (let k = 0; k < f.n; k++) {
      // V자: 맨 앞 한 마리, 뒤로 양쪽에 번갈아
      const row = Math.ceil(k / 2);
      const side = k === 0 ? 0 : k % 2 ? -1 : 1;
      const gx = lead - f.dir * row * 22 * f.sz;
      const gy = ly + side * row * 11 * f.sz + Math.sin(now / 700 + k) * 1.5;
      const flap = Math.sin(now / 210 + k * 0.9) * 4.5 * f.sz;
      const w = 9 * f.sz;
      // 흰 몸 + 하늘과 구분되게 아주 옅은 테두리
      for (const [col, lw] of [[`rgba(70,70,90,${0.35 * a})`, 3.2 * f.sz], [`rgba(255,255,255,${0.95 * a})`, 1.8 * f.sz]]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(gx - w, gy - flap);
        ctx.quadraticCurveTo(gx - w * 0.35, gy - 4 * f.sz, gx, gy);
        ctx.quadraticCurveTo(gx + w * 0.35, gy - 4 * f.sz, gx + w, gy - flap);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 우비 위로 빗방울이 톡 튕겨 나감 (사람마다 가끔, 머리·어깨 위)
  rainHits(sl, topY, now) {
    if (!this.splashes) this.splashes = [];
    if (this.splashes.length < 160 && Math.random() < 0.06) {
      const x = sl.x + (Math.random() - 0.5) * sl.s * 0.5;
      for (let j = 0; j < 3; j++) {
        this.splashes.push({ x, y: topY + Math.random() * sl.s * 0.15, vx: (Math.random() - 0.5) * sl.s * 1.6, vy: -(sl.s * (0.8 + Math.random() * 0.8)), t0: now, s: sl.s });
      }
    }
  }

  drawSplashes(ctx, now) {
    if (!this.splashes || !this.splashes.length) return;
    ctx.save();
    ctx.fillStyle = 'rgba(210,230,255,0.85)';
    this.splashes = this.splashes.filter((d) => {
      const a = (now - d.t0) / 1000;
      if (a > 0.45) return false;
      const x = d.x + d.vx * a;
      const y = d.y + d.vy * a + 0.5 * d.s * 9 * a * a;
      ctx.globalAlpha = 1 - a / 0.45;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.8, d.s * 0.018), 0, Math.PI * 2);
      ctx.fill();
      return true;
    });
    ctx.restore();
  }

  // 새 울음: 너무 잦지 않게 (25초에 한 번까지)
  birdCue(now) {
    if (now - (this.lastBirdCue || -1e9) < 25000) return;
    this.lastBirdCue = now;
    if (this.onBird) this.onBird();
  }

  // 윤슬 빛 조각: 가장자리가 부드럽게 퍼지는 금빛 타원 (한 번만 만들어 둠)
  glintSprite() {
    if (this._glint) return this._glint;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 16;
    const g = c.getContext('2d');
    g.translate(32, 8);
    g.scale(4, 1);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 8);
    rg.addColorStop(0, 'rgba(255,245,215,1)');
    rg.addColorStop(0.35, 'rgba(255,215,150,0.7)');
    rg.addColorStop(1, 'rgba(255,190,120,0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(0, 0, 8, 0, Math.PI * 2);
    g.fill();
    this._glint = c;
    return c;
  }

  reachR() {
    return this.fireSpot().s * 2.6;
  }

  isNear(slot) {
    const me = this.mySlot;
    if (!slot || !me) return false;
    const R = this.reachR();
    const dx = (slot.x - me.x) / R;
    const dy = (slot.y - me.y) / (R * 0.6);
    return dx * dx + dy * dy <= 1;
  }

  // 불빛 범위를 잠깐 점선으로 보여 줌 (멀어서 마음을 못 건넬 때)
  showReach(ms = 2200) {
    this.reachUntil = performance.now() + ms;
  }

  drawReach(ctx, t) {
    if (!this.reachUntil || t > this.reachUntil) return;
    const f = this.mySlot; // 내 캐릭터 둘레
    if (!f) return;
    const R = this.reachR();
    const a = clamp((this.reachUntil - t) / 600) * 0.7;
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -t / 60;
    ctx.strokeStyle = `rgba(255,214,150,${a})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(f.x, f.y, R, R * 0.6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 두 사람에게만 보이는 한마디 말풍선
  // ms: 떠 있는 시간 (안 주면 6초, 긴 말은 글자 수만큼 길게)
  bubbleAt(slot, text, self = false, ms = 0) {
    if (!slot) return;
    text = String(text || '');
    // 같은 사람의 앞 말풍선은 바로 지우지 않고 위로 스르르 올라가며 사라지게
    const now = performance.now();
    this.bubbles = (this.bubbles || []).filter((b) => !(b.slot === slot && (b.out || b.text === '…'))); // 떠나는 중이던 것·'…'은 바로 정리
    for (const b of this.bubbles) if (b.slot === slot) this.fadeBubble(b, now);
    this.bubbles.push({ slot, text, self, t0: performance.now(), life: (ms || Math.min(22000, Math.max(6000, text.length * 140))) / 1000 });
  }

  // 말풍선을 지금부터 1.2초 동안 위로 올라가며 사라지게
  fadeBubble(b, now = performance.now()) {
    if (b.out) return;
    b.out = true;
    b.life = Math.min(b.life || 6, (now - b.t0) / 1000 + 1.2);
  }

  // 말풍선 글을 폭에 맞춰 여러 줄로 (최대 7줄)
  wrapText(ctx, text, maxW) {
    const lines = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        if (ctx.measureText(line + word).width <= maxW || !line) {
          line += word;
          // 띄어쓰기 없이 너무 긴 낱말은 글자 단위로 자름
          while (ctx.measureText(line).width > maxW && line.length > 1) {
            let cut = line.length - 1;
            while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxW) cut--;
            lines.push(line.slice(0, cut));
            line = line.slice(cut);
          }
        } else {
          lines.push(line.trim());
          line = word.trimStart();
        }
      }
      if (line.trim()) lines.push(line.trim());
    }
    if (lines.length > 7) {
      lines.length = 7;
      lines[6] = lines[6].slice(0, -1) + '…';
    }
    return lines.length ? lines : [''];
  }

  // 말풍선: 서로 겹치면 오래된 것을 위로 비켜 올림.
  // 포근이와 이야기 중(chatMode)에는 나·포근이 말풍선을 크고 진하게 (읽기 쉽게)
  drawBubbles(ctx, t) {
    if (!this.bubbles || !this.bubbles.length) return;
    this.bubbles = this.bubbles.filter((b) => t - b.t0 < (b.life || 6) * 1000);
    // 부드럽게: 자리가 바뀌면(비켜 올라가기·사람이 움직이기) 순간이동하지 않고 스르르 따라감
    const dt = Math.min(0.1, Math.max(0, (t - (this.bubT || t)) / 1000));
    this.bubT = t;
    const follow = 1 - Math.exp(-dt * 9);
    const placed = [];
    const items = [];
    // 새 말풍선부터 자리를 잡고(제자리), 겹치는 오래된 말풍선은 그 위로
    for (const b of [...this.bubbles].sort((p, q) => q.t0 - p.t0)) {
      const age = (t - b.t0) / 1000;
      const life = b.life || 6;
      const sl = b.slot;
      const big = this.chatMode && (sl === this.buddySlot || sl === this.mySlot);
      const fs = big ? clamp(sl.s * 0.24, 15, 18) : Math.max(12, sl.s * 0.17);
      const font = `${big ? 600 : 400} ${fs}px "Noto Sans KR", sans-serif`;
      ctx.font = font;
      const pad = big ? 13 : 9;
      const maxW = big ? Math.min(this.W * 0.86, 380) : Math.min(this.W * 0.72, 320);
      const lines = this.wrapText(ctx, b.text, maxW - pad * 2);
      const tw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2;
      const lh = fs * (big ? 1.45 : 1.35);
      // 나·포근이 같은 모양: 높이는 줄 수로만, 짧은 말도 동그랗지 않게 최소 너비
      const twMin = Math.max(tw, fs * 3.4);
      const h = lines.length * lh + (big ? 18 : 12);
      const x = Math.max(this.camX + 6, Math.min(this.camX + this.W - twMin - 6, sl.x - twMin / 2));
      const leave = clamp(1 - (life - age) / 1.2); // 마지막 1.2초: 0→1
      let y = sl.y - sl.s * (b.self ? 2.05 : 1.55) - h; // 내 말풍선은 "나" 이름표 위로
      for (let k = 0; k < 6; k++) {
        const hit = placed.find((r) => x < r.x + r.w + 4 && x + twMin + 4 > r.x && y < r.y + r.h + 6 && y + h + 6 > r.y);
        if (!hit) break;
        y = hit.y - h - 8;
      }
      y = Math.max(8, y);
      placed.push({ x, y, w: twMin, h });
      // 목표 자리로 부드럽게 (처음 나올 땐 제자리에서 시작)
      if (b.sx == null) (b.sx = x), (b.sy = y);
      b.sx += (x - b.sx) * follow;
      b.sy += (y - b.sy) * follow;
      const ease = leave * leave * (3 - 2 * leave);
      const yy = b.sy - ease * (big ? 34 : 22); // 사라질 때 위로 살짝 떠오름
      // 나타날 때: 아래에서 살짝 떠오르며 톡 커짐 (0.4초)
      const k0 = clamp(age / 0.4);
      const pop = 1 - (1 - k0) ** 3;
      const sc = 0.82 + 0.18 * pop + 0.05 * Math.sin(k0 * Math.PI) * (1 - k0);
      items.push({ b, sl, big, fs, font, pad, lines, tw: twMin, lh, h, x: b.sx, y: yy + (1 - pop) * 10, sc, a: pop * (1 - ease) });
    }
    for (const it of items.reverse()) {
      const { b, sl, big, font, pad, lines, tw, lh, h, x, y } = it;
      ctx.save();
      ctx.globalAlpha = it.a;
      // 꼬리 쪽(아래 가운데)을 중심으로 크기 변화
      const ox = clamp(sl.x, x + 14, x + tw - 14);
      ctx.translate(ox, y + h);
      ctx.scale(it.sc, it.sc);
      ctx.translate(-ox, -(y + h));
      ctx.font = font;
      ctx.shadowColor = big ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.16)';
      ctx.shadowBlur = big ? 10 : 6;
      ctx.shadowOffsetY = 2;
      // 같은 모양, 색만 살짝 다르게: 나는 따뜻한 크림색, 다른 사람·포근이는 하얀색
      ctx.fillStyle = b.self ? 'rgba(255,238,206,0.98)' : 'rgba(255,255,255,0.97)';
      roundRect(ctx, x, y, tw, h, Math.min(18, h / 2));
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // 꼬리: 말한 사람 쪽으로 (비켜 올라간 말풍선은 꼬리 없이)
      const tailX = clamp(sl.x, x + 14, x + tw - 14);
      if (y + h < sl.y - sl.s * 1.2) {
        ctx.beginPath();
        ctx.moveTo(tailX - 6, y + h - 1);
        ctx.lineTo(tailX, y + h + 8);
        ctx.lineTo(tailX + 6, y + h - 1);
        ctx.fill();
      }
      ctx.fillStyle = big ? '#24170f' : '#3b2a20';
      ctx.textAlign = lines.length === 1 ? 'center' : 'left';
      ctx.textBaseline = 'middle';
      lines.forEach((l, i) => ctx.fillText(l, lines.length === 1 ? x + tw / 2 : x + pad, y + h / 2 + 1 + (i - (lines.length - 1) / 2) * lh));
      ctx.restore();
    }
  }

  heartFrom(from, to, toMe = false, fromMe = false) {
    if (!to) return;
    const f = from || { x: to.x + (Math.random() - 0.5) * this.W * 0.4, y: to.y + 40, s: to.s };
    if (!this.hearts) this.hearts = [];
    this.hearts.push({ x0: f.x, y0: f.y - f.s * 1.1, to, t0: performance.now(), big: toMe || fromMe });
    if (this.hearts.length > 40) this.hearts.shift();
  }

  drawHearts(ctx, t) {
    if (!this.hearts || !this.hearts.length) return;
    const heart = (x, y, r, a) => {
      ctx.fillStyle = `rgba(255,95,120,${a})`;
      ctx.beginPath();
      ctx.moveTo(x, y + r * 0.9);
      ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.25, x, y - r * 0.45);
      ctx.bezierCurveTo(x + r * 0.6, y - r * 1.25, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
      ctx.fill();
    };
    ctx.save();
    this.hearts = this.hearts.filter((h) => {
      const age = (t - h.t0) / 1000;
      const fly = 0.9;
      const tx = h.to.x;
      const ty = h.to.y - h.to.s * 1.3;
      if (age < fly) {
        const p = age / fly;
        const x = h.x0 + (tx - h.x0) * p;
        const y = h.y0 + (ty - h.y0) * p - Math.sin(p * Math.PI) * this.H * 0.08;
        heart(x, y, h.big ? 8 : 6, 0.95);
        return true;
      }
      const e = age - fly;
      if (e > 1.4) return false;
      // 도착하면 퐁 터지며 작은 하트들이 떠오름
      const a = 1 - e / 1.4;
      heart(tx, ty - e * 22, (h.big ? 9 : 7) * (1 + e * 0.3), a);
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + 0.6;
        heart(tx + Math.cos(ang) * e * 26, ty - e * 30 + Math.sin(ang) * e * 12, 3, a * 0.8);
      }
      return true;
    });
    ctx.restore();
  }

  // ---------- 장작 넣기 ----------
  nearFire(x, y) {
    const f = this.fireSpot();
    return Math.hypot(x - f.x, (y - (f.y - f.s * 0.3)) * 1.2) < Math.max(36, f.s * 0.75);
  }

  throwWood(fromSlot, isSelf = false) {
    const f = this.fireSpot();
    const from = fromSlot || this.slots[Math.floor(Math.random() * Math.min(30, this.slots.length))] || this.mySlot;
    if (!this.throws) this.throws = [];
    this.throws.push({ kind: 'wood', x0: from.x, y0: from.y - from.s * 0.9, x1: f.x + (Math.random() - 0.5) * f.s * 0.2, y1: f.y - f.s * 0.2, s: f.s, t0: performance.now(), self: isSelf, rot: Math.random() * 6 });
  }

  // ---------- 물수제비 ----------
  // dir: 좌우로 기울어진 정도(-1~1), bounces: 튀는 횟수
  skipStone(fromSlot, dir, bounces, isSelf = true) {
    const from = fromSlot || this.mySlot;
    const pts = [];
    let depth = 0;
    let gap = 0.22;
    for (let i = 0; i <= bounces; i++) {
      depth = Math.min(0.97, depth + gap);
      gap *= 0.78;
      const y = lerp(this.shoreY - 3, this.horizonY + 4, depth);
      pts.push({ x: from.x + dir * (this.shoreY - y) * 0.9, y, d: depth });
    }
    // 가는 길에 바위(정동진 해안 절벽)가 있으면 부딪혀서 튕겨 나옴
    const x0 = from.x;
    const y0 = from.y - from.s * 0.9;
    // 바다의 배·암초에 맞으면 '퉁' 하고 튕겨 나와 물에 떨어짐 (화면 좌표로 비교)
    const tg = (this.sea && this.sea.targets) || [];
    if (tg.length) {
      let prev = { x: x0, y: from.y };
      for (let i = 0; i < pts.length; i++) {
        const b = pts[i];
        let best = null;
        for (const t of tg) {
          if (!(b.y <= t.y && prev.y >= t.y)) continue; // 이 구간에서 그 배·암초의 수면 줄을 지남
          const u = (prev.y - t.y) / Math.max(1e-6, prev.y - b.y);
          const xs = prev.x + (b.x - prev.x) * u - this.camX;
          if (xs > t.x0 && xs < t.x1 && (!best || t.y > best.t.y)) best = { t, xs };
        }
        if (best) {
          const { t, xs } = best;
          const hx = xs + this.camX;
          const back = Math.sign(x0 - hx) || 1;
          const landY = t.y + (this.shoreY - t.y) * 0.22;
          pts.length = i;
          pts.push({ x: hx, y: t.y - t.h * 0.45, d: 0, type: 'rock', ship: t.ship || null, what: t.kind });
          pts.push({ x: hx + back * Math.max(14, (this.shoreY - t.y) * 0.35), y: landY, d: Math.max(0, (this.shoreY - landY) / (this.shoreY - this.horizonY)) });
          if (!this.throws) this.throws = [];
          this.throws.push({ kind: 'stone', x0, y0, pts, n: i, t0: performance.now(), self: isSelf, rock: true, bonk: t.kind });
          return;
        }
        prev = b;
      }
    }
    const hit = this.rockHit(x0, y0, pts, from.y);
    let rock = false;
    if (hit) {
      rock = true;
      const back = Math.sign(x0 - hit.x) || 1;
      const landX = hit.x + back * Math.max(18, Math.abs(x0 - hit.x) * 0.35);
      const landY = Math.min(this.rowBottom, Math.max(this.shoreY + 14, hit.y + from.s * 0.6));
      pts.length = 0;
      pts.push({ x: hit.x, y: hit.y, d: 0, type: 'rock' }, { x: landX, y: landY, d: 0, type: 'sand' });
      bounces = 0;
    }
    if (!this.throws) this.throws = [];
    this.throws.push({ kind: 'stone', x0, y0, pts, n: bounces, t0: performance.now(), self: isSelf, rock });
  }

  // 정동진 해안 바위의 자리 (땅 그림과 같은 크기 계산)
  rockZone() {
    if (this.place !== 'east') return null;
    const rk = Math.min(this.WW * 0.22, this.H * 0.16);
    return { rk, top: this.shoreY - rk * 0.65, bottom: this.shoreY + rk * 0.42 };
  }

  // 바위 안쪽인지: 위는 좁고 아래는 넓은 바위 모양을 대략 따라감
  inRock(x, y) {
    const z = this.rockZone();
    if (!z || y < z.top || y > z.bottom) return false;
    const u = (y - z.top) / (z.bottom - z.top); // 0 위 ~ 1 아래
    const right = z.rk * (0.45 + 0.45 * Math.sin(Math.min(1, u * 1.3) * Math.PI * 0.5));
    return x < right;
  }

  // 돌이 날아가는 길(던진 곳 → 튀는 자리들)을 따라가며 처음 바위에 닿는 곳
  // (바위는 해안선에 있으니, 돌이 바위가 있는 깊이까지 날아갔을 때만 부딪힘)
  rockHit(x0, y0, pts, groundY0 = y0) {
    const z = this.rockZone();
    if (!z) return null;
    const baseY = this.shoreY + z.rk * 0.3; // 바위 밑동 깊이
    let ax = x0;
    let ay = y0;
    let gy = groundY0;
    for (let i = 0; i < pts.length; i++) {
      const b = pts[i];
      const lift = i === 0 ? 40 : 18 * (1 - b.d);
      for (let k = 1; k <= 16; k++) {
        const p = k / 16;
        if (lerp(gy, b.y, p) > baseY) continue; // 아직 바위 앞쪽
        const x = lerp(ax, b.x, p);
        const y = lerp(ay, b.y, p) - lift * Math.sin(p * Math.PI);
        if (this.inRock(x, y)) return { x, y };
      }
      ax = b.x;
      ay = b.y;
      gy = b.y;
    }
    return null;
  }

  // 가끔(20~50초마다, 사람마다 제각각) 옆의 강아지·고양이 머리를 쓰다듬음
  // reach: 팔 뻗기, stroke: 쓰다듬기, pet: 강아지·고양이 반응(힐끔·꼬리)
  // 신난 반려동물: 2.6초 동안 깡충깡충 세 번(점점 낮게) + 꼬리 흔들기
  petJoy(now) {
    if (this.petJoyT0 == null) return null;
    const a = (now - this.petJoyT0) / 1000;
    if (a > 3.2) {
      this.petJoyT0 = null;
      return null;
    }
    const hop = a < 2.4 ? Math.abs(Math.sin((a / 2.4) * Math.PI * 3)) * (1 - (a / 2.4) * 0.45) : 0;
    return { a, hop, wag: a < 3 ? 1 : clamp((3.2 - a) / 0.2) };
  }

  // 신났을 때 머리 위로 퐁퐁 올라오는 작은 하트
  drawJoyHearts(ctx, x, y, s, a) {
    for (let i = 0; i < 4; i++) {
      const t = a - i * 0.45;
      if (t < 0 || t > 1.6) continue;
      const k = t / 1.6;
      const hx = x + Math.sin(i * 2.1 + t * 3) * s * 0.18 + (i - 1.5) * s * 0.08;
      const hy = y - k * s * 0.7;
      const r = s * (0.05 + 0.02 * Math.sin(t * 6)) * (1 - k * 0.3);
      ctx.save();
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.9;
      ctx.fillStyle = '#ff7a8a';
      ctx.beginPath();
      ctx.moveTo(hx, hy + r * 0.9);
      ctx.bezierCurveTo(hx - r * 1.6, hy - r * 0.2, hx - r * 0.6, hy - r * 1.3, hx, hy - r * 0.4);
      ctx.bezierCurveTo(hx + r * 0.6, hy - r * 1.3, hx + r * 1.6, hy - r * 0.2, hx, hy + r * 0.9);
      ctx.fill();
      ctx.restore();
    }
  }

  pettingAt(sl, now, ok) {
    if (sl.petNext == null) sl.petNext = now + 8000 + Math.random() * 30000;
    // 와! 하며 뛰면 쓰다듬기는 멈춤
    if (!ok && sl.petT0 != null) {
      sl.petT0 = null;
      sl.petNext = now + 15000 + Math.random() * 20000;
    }
    if (sl.petT0 == null && ok && now > sl.petNext) sl.petT0 = now;
    if (sl.petT0 == null) return { reach: 0, stroke: 0, pet: 0 };
    const a = (now - sl.petT0) / 1000;
    const DUR = 3.4;
    if (a > DUR + 1.8) {
      sl.petT0 = null;
      sl.petNext = now + 20000 + Math.random() * 30000;
      return { reach: 0, stroke: 0, pet: 0 };
    }
    const ease = (v) => v * v * (3 - 2 * v);
    const reach = a < 0.5 ? ease(a / 0.5) : a < DUR - 0.6 ? 1 : a < DUR ? ease((DUR - a) / 0.6) : 0;
    const stroke = a > 0.5 && a < DUR - 0.6 ? 1 : 0;
    const pet = a < 0.6 ? 0 : a < DUR ? Math.min(1, (a - 0.6) / 0.5) : clamp(1 - (a - DUR) / 1.8);
    return { reach, stroke, pet };
  }

  // 처음 일어섰을 때: 머리 위에서 아래로 은은하게 내려오는 화살표 (앉으면 사라짐)
  drawSitHint(ctx, t) {
    if (!this.sitHintUntil || !this.selfUp || t > this.sitHintUntil) return;
    const sl = this.mySlot;
    if (!sl || sl.walking) return;
    const left = (this.sitHintUntil - t) / 1000;
    const fadeAll = clamp(left / 1.2) * clamp((8 - left) / 0.8);
    const s = Math.max(sl.s, 30); // 멀리 있어도 잘 보이게 최소 크기
    const x = sl.x;
    const top = sl.y - sl.s * 2.6 - s * 1.5; // '나' 표시 위쪽
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, s * 0.07);
    for (let i = 0; i < 3; i++) {
      const ph = ((t / 1400 + i / 3) % 1);
      const y = top + ph * s * 0.9;
      const a = Math.sin(ph * Math.PI) * 0.85 * fadeAll;
      ctx.strokeStyle = `rgba(255,240,215,${a})`;
      ctx.beginPath();
      ctx.moveTo(x - s * 0.18, y);
      ctx.lineTo(x, y + s * 0.14);
      ctx.lineTo(x + s * 0.18, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawThrows(ctx, t) {
    if (!this.throws || !this.throws.length) return;
    ctx.save();
    this.throws = this.throws.filter((th) => {
      const age = (t - th.t0) / 1000;
      if (th.kind === 'wood') {
        const fly = 0.7;
        if (age < fly) {
          const p = age / fly;
          const x = lerp(th.x0, th.x1, p);
          const y = lerp(th.y0, th.y1, p) - Math.sin(p * Math.PI) * th.s * 1.2;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(th.rot + age * 9);
          ctx.fillStyle = '#7a4b2e';
          ctx.fillRect(-th.s * 0.2, -th.s * 0.05, th.s * 0.4, th.s * 0.1);
          ctx.fillStyle = '#c99a6b';
          ctx.beginPath();
          ctx.ellipse(th.s * 0.2, 0, th.s * 0.03, th.s * 0.05, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          return true;
        }
        if (!th.landed) {
          th.landed = true;
          this.fireBoost = Math.min(1.2, (this.fireBoost || 0) + (th.self ? 0.7 : 0.35));
          if (th.self) this.addFuel(0.35);
          if (this.onWood) this.onWood(th.self);
        }
        return false;
      }
      // 물수제비
      const segs = [0.45];
      for (let i = 1; i < th.pts.length; i++) segs.push(segs[i - 1] * 0.82);
      let acc = 0;
      let seg = -1;
      for (let i = 0; i < segs.length; i++) {
        if (age < acc + segs[i]) {
          seg = i;
          break;
        }
        acc += segs[i];
      }
      // 튄 자리마다 물결
      for (let i = 0; i < th.pts.length; i++) {
        const hitAt = segs.slice(0, i + 1).reduce((a, b) => a + b, 0);
        const ra = age - hitAt;
        if (ra < 0 || ra > 1.6) continue;
        const pt = th.pts[i];
        const sc = 1 - pt.d * 0.85;
        const last = i === th.pts.length - 1;
        if (pt.type) {
          // 바위에 탁 / 모래에 툭: 작은 부스러기가 튐
          if (ra < 0.6) {
            const k = ra / 0.6;
            ctx.fillStyle = pt.type === 'rock' ? `rgba(230,225,215,${0.9 * (1 - k)})` : `rgba(200,170,130,${0.7 * (1 - k)})`;
            for (let j = 0; j < 6; j++) {
              const ang = Math.PI * (0.1 + 0.8 * (j / 5)) + (pt.type === 'rock' ? Math.PI * 0.5 : 0);
              const r = 4 + k * 16;
              ctx.beginPath();
              ctx.arc(pt.x + Math.cos(ang) * r, pt.y - Math.abs(Math.sin(ang)) * r + k * k * 10, 1.4, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          if (!th['s' + i] && ra >= 0) {
            th['s' + i] = true;
            if (pt.type === 'rock' && this.onRock) this.onRock();
            if (pt.ship) pt.ship.bonk = performance.now(); // 맞은 배가 살짝 흔들
            if (pt.what && th.self && this.onBonk) this.onBonk(pt.what);
          }
          continue;
        }
        ctx.strokeStyle = `rgba(255,255,255,${(0.65 - ra / 1.6 * 0.65) * (last ? 1 : 0.8)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, (4 + ra * 26) * sc, (1.2 + ra * 6) * sc, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (!th['s' + i] && ra >= 0) {
          th['s' + i] = true;
          if (this.onSkip) this.onSkip(last, i);
          // 내 물수제비가 10번 넘게 튀면 옆의 강아지·고양이가 좋아함
          if (last && th.self && th.n >= 10 && !th.rock) {
            this.petJoyT0 = performance.now();
            if (this.onPetJoy) this.onPetJoy(th.n);
          }
        }
      }
      if (seg >= 0) {
        const p = (age - acc) / segs[seg];
        const a0 = seg === 0 ? { x: th.x0, y: th.y0, d: -0.1 } : th.pts[seg - 1];
        const a1 = th.pts[seg];
        const sc = Math.max(0.15, 1 - lerp(Math.max(0, a0.d), a1.d, p) * 0.9);
        const lift = (seg === 0 ? 40 : a1.type === 'sand' ? 14 : 18 * (1 - a1.d)) * Math.sin(p * Math.PI) * sc;
        const x = lerp(a0.x, a1.x, p);
        const y = lerp(a0.y, a1.y, p) - lift;
        ctx.fillStyle = '#8c8a90';
        ctx.beginPath();
        ctx.ellipse(x, y, 4 * sc, 2.6 * sc, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const total = segs.reduce((a, b) => a + b, 0);
      // 결과 글자 (내 돌만)
      if (th.self && age > total * 0.6 && age < total + 2.2) {
        const last = th.pts[th.pts.length - 1];
        const a = Math.min(1, (age - total * 0.6) / 0.4) * Math.min(1, (total + 2.2 - age) / 0.6);
        ctx.font = `700 ${Math.max(15, this.H * 0.022)}px "Noto Sans KR", sans-serif`;
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        const BONKW = { cruise: '퉁! 크루즈선', fishing: '통! 고깃배', yacht: '퉁! 요트', ski: '퉁! 보트', reef: '딱! 암초' };
        const word = th.bonk ? BONKW[th.bonk] || '퉁!' : th.rock ? '탁! 바위에 맞았어요' : th.n > 0 ? `통통 ${th.n}번!` : '퐁당';
        // 글자는 지금 보이는 화면 안에
        const half = ctx.measureText(word).width / 2 + 8;
        const wx = clamp(th.rock ? th.pts[0].x + 40 : last.x, this.camX + half, this.camX + this.W - half);
        ctx.fillText(word, wx, (th.rock ? th.pts[0].y : last.y) - 18 - (age - total * 0.6) * 8);
        ctx.shadowBlur = 0;
      }
      return age < total + 2.4;
    });
    ctx.restore();
  }

  // 부드러운 붓터치 구름: 모양(흰 마스크)은 한 번만, 색은 바뀔 때만 다시 입힘
  // 수채화 구름 칠하기: 위→아래 색 번짐, 해 쪽 가장자리에 빛, 아랫면에 물감이 고인 듯한 짙은 띠, 종이 결
  // side: 해가 왼쪽(-1)·위(0)·오른쪽(1). rim: 가장자리 빛 색
  cloudSprite(c, top, under, side = 0, rim = [255, 255, 255]) {
    if (!c.mask) {
      const m = makeCloudMask(c.kind || 'cumulus', c.k);
      c.mask = m;
      c.tints = new Map();
    }
    const q = (v) => v.map((x) => Math.round(x / 12) * 12).join(',');
    const key = q(top) + '|' + q(under) + '|' + side + '|' + q(rim);
    let img = c.tints.get(key);
    if (!img) {
      const W0 = c.mask.width;
      const H0 = c.mask.height;
      img = document.createElement('canvas');
      img.width = W0;
      img.height = H0;
      const g = img.getContext('2d');
      // ① 바탕: 위는 밝게, 아래로 갈수록 그늘색
      g.drawImage(c.mask, 0, 0);
      g.globalCompositeOperation = 'source-in';
      const vg = g.createLinearGradient(0, 0, 0, H0 * 0.8);
      vg.addColorStop(0, rgb(top));
      vg.addColorStop(0.55, rgb(mix(top, under, 0.5)));
      vg.addColorStop(1, rgb(under));
      g.fillStyle = vg;
      g.fillRect(0, 0, W0, H0);
      // ② 아랫면에 물감이 고인 듯한 짙은 띠 (수채화 특유의 가장자리 진함)
      g.globalCompositeOperation = 'source-atop';
      const pool = g.createLinearGradient(0, H0 * 0.55, 0, H0);
      pool.addColorStop(0, 'rgba(40,30,60,0)');
      pool.addColorStop(1, 'rgba(40,30,60,0.16)');
      g.fillStyle = pool;
      g.fillRect(0, 0, W0, H0);
      // ③ 해 쪽 가장자리 빛: 구름 모양에서 해 쪽으로 살짝 밀린 모양을 빼면 해를 향한 테두리만 남음
      const L = Math.max(4, H0 * 0.07);
      const hl = document.createElement('canvas');
      hl.width = W0;
      hl.height = H0;
      const h2 = hl.getContext('2d');
      h2.drawImage(c.mask, 0, 0);
      h2.globalCompositeOperation = 'destination-out';
      h2.drawImage(c.mask, -side * L * 0.9, L * 0.75);
      h2.globalCompositeOperation = 'source-in';
      h2.fillStyle = rgb(rim);
      h2.fillRect(0, 0, W0, H0);
      g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = 0.85;
      g.filter = 'blur(2px)'; // 한 번만 그려 저장하므로 느리지 않음
      g.drawImage(hl, 0, 0);
      g.filter = 'none';
      g.globalAlpha = 1;
      // ④ 종이 결 (물감 알갱이)
      g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = 0.07;
      g.fillStyle = this.grainPattern();
      g.fillRect(0, 0, W0, H0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      if (c.tints.size > 24) c.tints.clear();
      c.tints.set(key, img);
    }
    return img;
  }

  // 정서진 바다 건너 풍경: 겹겹이 이어진 섬 능선(먼 섬은 옅게), 먼 사장교, 작은 바위섬과 등대, 밤엔 불빛
  // 지형이라 모양은 고정, 카메라에 따라 먼 것은 적게·가까운 것은 많이 움직여 깊이감
  drawWestCoast(ctx, W, H, horizonY, zen, hor, light, nowMs) {
    if (!this.westCoast) {
      let r = 20251;
      const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
      // 섬 하나: [시작 u, 끝 u, 높이, 울퉁불퉁함, 나무 혹 있음]
      const isl = (u0, u1, h, rough, trees) => {
        const pts = [];
        const n = 28;
        const ph = rnd() * 6;
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const shape = Math.sin(t * Math.PI) ** 0.7; // 가운데가 높고 양끝이 바다로 잠김
          const bump = 1 + rough * (0.35 * Math.sin(t * 9 + ph) + 0.2 * Math.sin(t * 23 + ph * 2) + 0.1 * (rnd() - 0.5));
          pts.push([u0 + (u1 - u0) * t, h * shape * bump]);
        }
        return { pts, trees };
      };
      this.westCoast = {
        far: [isl(-0.05, 0.3, 0.013, 0.3), isl(0.34, 0.78, 0.018, 0.35), isl(0.82, 1.08, 0.011, 0.25)],
        mid: [isl(0.05, 0.22, 0.032, 0.5, true), isl(0.58, 0.74, 0.026, 0.55, true)],
        near: [isl(0.85, 0.96, 0.014, 0.3)], // 등대가 선 낮고 둥근 바위섬
        bridge: { u0: 0.2, u1: 0.44, t1: 0.27, t2: 0.37 },
        lights: Array.from({ length: 26 }, () => ({ u: rnd(), ph: rnd() * 6, s: 0.6 + rnd() * 0.8 })),
      };
    }
    const wc = this.westCoast;
    const sat = this.sat || 0;
    const night = clamp(1 - light / 0.35);
    const dark = mix(mix(zen, [0, 0, 0], 0.45), [28, 12, 14], 0.85 * sat);
    const shift = this.farShift || 0;
    const baseY = horizonY + 1;
    const drawLayer = (list, par, col, rimA) => {
      for (const is of list) {
        ctx.fillStyle = rgb(col);
        ctx.beginPath();
        is.pts.forEach(([u, hh], i) => {
          const x = u * W - shift * par;
          const y = baseY - hh * H;
          if (i === 0) ctx.moveTo(x, baseY);
          ctx.lineTo(x, y);
        });
        const last = is.pts[is.pts.length - 1];
        ctx.lineTo(last[0] * W - shift * par, baseY);
        ctx.closePath();
        ctx.fill();
        // 나무 혹: 능선 위로 작은 둥근 덩어리들
        if (is.trees) {
          for (let i = 2; i < is.pts.length - 2; i += 1) {
            const [u, hh] = is.pts[i];
            const x = u * W - shift * par;
            const y = baseY - hh * H;
            ctx.beginPath();
            ctx.arc(x, y + 1, Math.max(1, H * 0.0026 * (1 + (i % 3) * 0.25)), Math.PI, 0);
            ctx.fill();
          }
        }
        // 해를 등진 능선 윤곽 빛 (노을 때)
        if (rimA > 0.02) {
          ctx.strokeStyle = `rgba(255,170,110,${rimA.toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          is.pts.forEach(([u, hh], i) => {
            const x = u * W - shift * par;
            const y = baseY - hh * H;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
        }
      }
    };
    // 먼 섬 (옅게, 해무에 묻힘)
    const farCol = mix(dark, hor, 0.62);
    drawLayer(wc.far, 1.1, farCol, 0.35 * sat);
    // 먼 사장교: 두 주탑과 부채꼴 케이블 (먼 섬과 같은 옅은 색)
    {
      const b = wc.bridge;
      const x0 = b.u0 * W - shift * 1.1;
      const x1 = b.u1 * W - shift * 1.1;
      const deckY = baseY - H * 0.009;
      const towerH = H * 0.026;
      const col = rgb(mix(dark, hor, 0.5));
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = Math.max(1, H * 0.0022);
      ctx.beginPath();
      ctx.moveTo(x0, deckY);
      ctx.lineTo(x1, deckY);
      ctx.stroke();
      for (const t of [b.t1, b.t2]) {
        const tx = t * W - shift * 1.1;
        // A자 주탑
        ctx.lineWidth = Math.max(1.2, H * 0.003);
        ctx.beginPath();
        ctx.moveTo(tx - H * 0.006, deckY + 2);
        ctx.lineTo(tx, deckY - towerH);
        ctx.lineTo(tx + H * 0.006, deckY + 2);
        ctx.stroke();
        // 케이블
        ctx.lineWidth = 0.6;
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        for (let i = 1; i <= 6; i++) {
          const d = (i / 6) * (x1 - x0) * 0.2;
          ctx.moveTo(tx, deckY - towerH * 0.92);
          ctx.lineTo(tx - d, deckY);
          ctx.moveTo(tx, deckY - towerH * 0.92);
          ctx.lineTo(tx + d, deckY);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
        // 밤: 주탑 꼭대기 빨간 항공등 (천천히 깜빡)
        if (night > 0.1) {
          const on = 0.5 + 0.5 * Math.sin(nowMs / 1300 + t * 20);
          ctx.fillStyle = `rgba(255,80,70,${(night * (0.4 + 0.6 * on)).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(tx, deckY - towerH - 1, 1.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = col;
        }
      }
      // 밤: 다리 위 가로등 줄
      if (night > 0.1) {
        for (let i = 0; i <= 12; i++) {
          const x = x0 + ((x1 - x0) * i) / 12;
          ctx.fillStyle = `rgba(255,220,150,${(night * (0.55 + 0.25 * Math.sin(nowMs / 2200 + i))).toFixed(3)})`;
          ctx.fillRect(x - 0.7, deckY - 1.6, 1.4, 1.4);
        }
      }
    }
    // 밤: 먼 섬 해안 마을 불빛
    if (night > 0.1) {
      for (const l of wc.lights) {
        const isl = wc.far.find((f) => l.u >= f.pts[0][0] && l.u <= f.pts[f.pts.length - 1][0]);
        if (!isl) continue;
        const x = l.u * W - shift * 1.1;
        const a = night * (0.4 + 0.3 * Math.sin(nowMs / 3000 + l.ph));
        ctx.fillStyle = `rgba(255,214,150,${a.toFixed(3)})`;
        ctx.fillRect(x, baseY - 2.2 - l.s, 1.3 * l.s, 1.3 * l.s);
      }
    }
    // 중간 섬 (나무가 있는 섬)
    drawLayer(wc.mid, 1.6, mix(dark, hor, 0.28), 0.5 * sat);
    // 가까운 작은 바위섬 + 하얀 등대
    drawLayer(wc.near, 2.1, mix(dark, hor, 0.1), 0.6 * sat);
    {
      // 등대: 바위섬 위 콘크리트 받침 + 위로 갈수록 가늘어지는 하얀 탑 + 난간 + 등롱(유리) + 붉은 지붕.
      // 멀리 있으니 섬처럼 대기에 묻혀 색이 옅어짐 (흐리면 더 뿌옇게) → 풍경에서 튀지 않게
      const n = wc.near[0];
      const mid = n.pts[Math.floor(n.pts.length * 0.5)];
      const lx = mid[0] * W - shift * 2.1;
      const ly = baseY - mid[1] * H + 1;
      const u = H * 0.0011; // 등대 단위 (탑 높이 약 26u)
      const haze = clamp(0.28 + 0.45 * sat + (1 - light) * 0.1);
      const air = (c) => rgb(mix(mix(c, dark, night * 0.75), hor, haze * (1 - night * 0.5)));
      const sunSide = this.sunX != null ? (this.sunX < lx ? -1 : 1) : -1; // 해 쪽이 밝고 반대쪽이 그늘
      const ctxFillPoly = (pts, col) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(lx + x * u, ly - y * u) : ctx.moveTo(lx + x * u, ly - y * u)));
        ctx.closePath();
        ctx.fill();
      };
      // 받침
      ctxFillPoly([[-5.5, 0], [-5, 2.2], [5, 2.2], [5.5, 0]], air([150, 148, 142]));
      // 탑: 해 쪽 절반은 밝게, 반대쪽은 그늘
      const bw = 3.2, tw = 2.1, th = 21;
      ctxFillPoly([[-bw, 2.2], [-tw, th], [tw, th], [bw, 2.2]], air([238, 236, 230]));
      ctxFillPoly(sunSide < 0 ? [[0, 2.2], [0, th], [tw, th], [bw, 2.2]] : [[-bw, 2.2], [-tw, th], [0, th], [0, 2.2]], air([196, 198, 204]));
      // 탑 가운데 붉은 띠 (항구 오른쪽을 알리는 등대 색)
      ctxFillPoly([[-2.75, 10], [-2.5, 13.5], [2.5, 13.5], [2.75, 10]], air([182, 70, 60]));
      // 난간(전망대)
      ctxFillPoly([[-3.3, th], [-3.3, th + 1.1], [3.3, th + 1.1], [3.3, th]], air([70, 66, 64]));
      // 등롱: 낮엔 하늘이 비치는 어두운 유리, 밤엔 따뜻한 불빛
      const lampOn = night > 0.1;
      ctxFillPoly([[-1.7, th + 1.1], [-1.7, th + 4], [1.7, th + 4], [1.7, th + 1.1]], lampOn ? rgb(mix([90, 96, 110], [255, 236, 170], night)) : air([84, 96, 112]));
      // 지붕(돔) + 꼭지
      ctx.fillStyle = air([168, 62, 54]);
      ctx.beginPath();
      ctx.moveTo(lx - 2.1 * u, ly - (th + 4) * u);
      ctx.quadraticCurveTo(lx, ly - (th + 7.2) * u, lx + 2.1 * u, ly - (th + 4) * u);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(lx - 0.25 * u, ly - (th + 8.2) * u, 0.5 * u, 1.4 * u);
      // 물가 하얀 물결 (받침에 부딪히는 잔물결)
      ctx.fillStyle = `rgba(255,255,255,${(0.25 * (1 - night * 0.6) * (1 - haze * 0.5)).toFixed(3)})`;
      const lap = Math.sin(nowMs / 1400) * 0.6;
      ctx.fillRect(lx - (7 + lap) * u, ly + 0.2 * u, (14 + lap * 2) * u, 0.7 * u);
      // 밤: 등롱에서 빛줄기가 천천히 돌며 비춤 (빛줄기가 이쪽을 향할 때 반짝)
      if (lampOn) {
        const cx = lx;
        const cy = ly - (th + 2.6) * u;
        const ang = (nowMs / 7000) * Math.PI * 2; // 7초에 한 바퀴
        const facing = Math.max(0, Math.cos(ang)); // 1이면 우리 쪽
        const side = Math.sin(ang); // 빛줄기가 화면에서 왼쪽/오른쪽으로
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // 빛줄기: 옆으로 뻗을 때 길게, 우리 쪽일 땐 짧고 밝게
        const len = H * 0.09 * Math.abs(side) + H * 0.01;
        const spread = H * 0.006 + H * 0.01 * (1 - Math.abs(side));
        const g = ctx.createLinearGradient(cx, cy, cx + side * len, cy);
        g.addColorStop(0, `rgba(255,240,190,${(night * 0.35).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,240,190,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 0.6 * u);
        ctx.lineTo(cx + side * len, cy - spread);
        ctx.lineTo(cx + side * len, cy + spread);
        ctx.lineTo(cx, cy + 0.6 * u);
        ctx.closePath();
        ctx.fill();
        // 이쪽을 비출 때 반짝 (빛이 눈에 들어옴)
        const r = H * (0.006 + 0.03 * facing ** 6);
        const gl = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        gl.addColorStop(0, `rgba(255,248,215,${(night * (0.55 + 0.45 * facing ** 6)).toFixed(3)})`);
        gl.addColorStop(1, 'rgba(255,240,190,0)');
        ctx.fillStyle = gl;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // 가끔 하늘을 가로지르는 비행기: 낮엔 하얀 비행운을 남기고, 밤엔 깜빡이는 항공등만.
  // 정서진은 인천공항이 가까워 가끔 낮게 내려가는 비행기. 흐리거나 비 오면 구름에 가려 안 보임
  drawPlanes(ctx, nowMs, light, wx, horizonY, sun) {
    const W = this.W;
    const hidden = wx && (wx.sky >= 4 || wx.pty > 0);
    if (!this.planes) {
      this.planes = [];
      this.nextPlane = nowMs + 180000 + Math.random() * 180000; // 들어와서 3~6분 뒤 첫 비행기
    }
    if (nowMs > this.nextPlane) {
      this.nextPlane = nowMs + 360000 + Math.random() * 360000; // 6~12분에 한 대 (드물게)
      // 새벽 1~5시엔 비행기가 거의 없음, 바람이 아주 세면 낮게 나는 착륙기는 안 옴
      const hr = (new Date(this.time.getTime() + 9 * 3600e3).getUTCHours());
      const quiet = hr >= 1 && hr < 5 && Math.random() < 0.8;
      if (!hidden && !quiet && this.planes.length < 2) {
        const low = this.place === 'west' && Math.random() < 0.4 && !(wx && wx.wind >= 15); // 착륙하러 낮게
        const dir = Math.random() < 0.5 ? 1 : -1;
        const py = low ? 0.55 + Math.random() * 0.1 : 0.12 + Math.random() * 0.28;
        // 물리(원근법): 화면을 건너는 시간 = 시야각 ÷ (속도 ÷ 거리).
        // 높은 비행기: 고도 10~11km·약 250m/s, 하늘 위쪽일수록(올려다볼수록) 가까움 → 대략 1~3분
        // 착륙하는 비행기: 고도 약 1km·약 75m/s, 비스듬히 2~3km 거리 → 약 40초
        const elev = (low ? 8 : 55 - ((py - 0.12) / 0.28) * 40) * (Math.PI / 180);
        const dist = low ? 2500 : (10000 + Math.random() * 1000) / Math.sin(elev);
        const vel = low ? 75 : 230 + Math.random() * 40;
        this.planes.push({
          t0: nowMs,
          dur: Math.min(240, Math.max(30, (1.3 * 1.05 * dist) / vel)) * 1000,
          dir,
          y: py,
          descend: low ? 0.12 : 0,
          s: low ? 1.6 : 0.8 + Math.random() * 0.35, // 낮을수록 크게
          trail: [],
          contrail: Math.random() < 0.5, // 비행운은 절반 정도만
        });
      }
    }
    const night = clamp(1 - light / 0.3);
    const sat = this.sat || 0;
    this.planes = this.planes.filter((pl) => {
      const u = (nowMs - pl.t0) / pl.dur;
      if (u > 4) return false; // 비행운이 다 흩어질 때까지 남김
      const k = Math.max(11, this.H * 0.016) * pl.s;
      const fly = u <= 1;
      const x = pl.dir > 0 ? -0.15 * W + u * 1.3 * W : 1.15 * W - u * 1.3 * W;
      const y = (pl.y + pl.descend * u) * horizonY;
      const ang = Math.atan2(pl.descend * horizonY, 1.3 * W) * pl.dir;
      // 비행운: 높이 나는 낮 비행기만, 뒤로 길게 남았다가 퍼지며 사라짐
      const contrail = pl.contrail && pl.descend === 0 && night < 0.6;
      if (fly && contrail && (!pl.trail.length || Math.abs(pl.trail[pl.trail.length - 1][0] - x) > 3)) pl.trail.push([x - pl.dir * k * 1.0, y, nowMs]); // 꼬리 뒤에서 시작
      if (contrail) {
        ctx.save();
        ctx.lineCap = 'round';
        // 몇 토막으로 나눠 한 번에 그어 매끈하게 (토막마다 나이에 따라 굵기·진하기)
        const CH = 6;
        for (let i = 0; i + 1 < pl.trail.length; i += CH) {
          const seg = pl.trail.slice(i, i + CH + 1);
          if (seg.length < 2) continue;
          // 비행운은 하늘 그 자리에 남아 2분쯤 천천히 퍼지며 흐려짐 (비행기를 따라가지 않음), 바람에 아주 조금 밀림
          // 비행운 수명: 하늘이 습할수록(구름 많음) 오래, 맑고 건조하면 금방 사라짐
          const life = this.contrailLife(wx);
          const age = (nowMs - seg[Math.floor(seg.length / 2)][2]) / life;
          if (age > 1) continue;
          const fadeA = age < 0.15 ? 1 : 1 - ((age - 0.15) / 0.85) ** 1.4;
          ctx.strokeStyle = sat > 0.3 ? `rgba(255,190,150,${(0.22 * fadeA).toFixed(3)})` : `rgba(255,255,255,${(0.26 * fadeA * (1 - night)).toFixed(3)})`;
          ctx.lineWidth = k * (0.08 + age * 0.55 * (0.7 + 0.3 * windK)); // 가늘게 시작해 천천히 넓어짐
          ctx.lineJoin = 'round';
          const windK = clamp((wx && wx.wind != null ? wx.wind : 3) / 4, 0.3, 2.5); // 바람이 셀수록 빨리 밀리고 넓게 퍼짐
          const drift = age * (life / 1000) * this.windDir() * 0.15 * windK;
          ctx.beginPath();
          seg.forEach(([px, py], j) => (j ? ctx.lineTo(px + drift, py + k * 0.05) : ctx.moveTo(px + drift, py + k * 0.05)));
          ctx.stroke();
        }
        ctx.restore();
        pl.trail = pl.trail.filter((p) => nowMs - p[2] < this.contrailLife(wx));
      }
      if (!fly) return pl.trail.length > 0;
      // 비행기 몸체 (오른쪽을 향함)
      ctx.save();
      ctx.translate(x, y);
      if (pl.dir < 0) ctx.scale(-1, 1);
      ctx.rotate(ang * pl.dir);
      const fade = clamp(u / 0.04) * clamp((1 - u) / 0.04);
      ctx.globalAlpha = fade;
      if (night < 0.8) {
        const warm = sat > 0.4;
        const dim = !warm && night > 0.4;
        const col = {
          top: warm ? 'rgba(74,50,56,0.94)' : dim ? 'rgba(46,52,74,0.94)' : '#f6f8fb',
          low: warm ? 'rgba(48,30,36,0.94)' : dim ? 'rgba(32,36,56,0.94)' : '#c2c9d3',
          dark: warm ? 'rgba(30,18,24,0.96)' : dim ? 'rgba(20,22,38,0.96)' : '#6f7a88',
          accent: warm ? 'rgba(40,24,30,0.96)' : dim ? 'rgba(26,30,48,0.96)' : '#41698f', // 꼬리 색 (로고 없이 단색)
          rim: warm ? 'rgba(255,175,125,0.55)' : dim ? 'rgba(170,185,230,0.25)' : null,
          day: !warm && !dim,
        };
        if (pl.descend) this.planeSide(ctx, k, col);
        else this.planeBelow(ctx, k, col);
      }
      // 낮게 내려오는 비행기: 밤엔 창문 불빛이 한 줄로
      if (pl.descend && night > 0.3) {
        ctx.fillStyle = `rgba(255,226,160,${(0.75 * night).toFixed(3)})`;
        for (let wx2 = 0.82; wx2 > -0.78; wx2 -= 0.085) ctx.fillRect(wx2 * k, -0.06 * k, 0.035 * k, 0.04 * k);
      }
      // 밤·해 질 녘: 항공등 (날개 끝 빨강·초록, 꼬리 흰 섬광, 몸통 빨간 비콘)
      if (night > 0.2) {
        const blink = (nowMs / 1200) % 1 < 0.08;
        const beacon = (nowMs / 1600 + 0.5) % 1 < 0.1;
        const dotL = (cx, cy, col, a, r = 1) => {
          const rr = Math.max(1.4, k * 0.09) * r;
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr * 2.4);
          g.addColorStop(0, col.replace('A', a.toFixed(3)));
          g.addColorStop(0.4, col.replace('A', (a * 0.6).toFixed(3)));
          g.addColorStop(1, col.replace('A', '0'));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(cx, cy, rr * 2.4, 0, Math.PI * 2);
          ctx.fill();
        };
        if (pl.descend) {
          dotL(-0.55 * k, 0.42 * k, 'rgba(255,70,60,A)', night);
          if (blink) dotL(-1.33 * k, -0.06 * k, 'rgba(255,255,255,A)', night);
          if (beacon) dotL(0.1 * k, -0.15 * k, 'rgba(255,60,50,A)', night);
          // 착륙등: 앞으로 은은하게 번지는 빛 (네모 없이)
          dotL(1.2 * k, 0.12 * k, 'rgba(255,250,225,A)', night * 0.95, 1.6);
          const cone = ctx.createRadialGradient(1.2 * k, 0.12 * k, 0, 1.2 * k, 0.12 * k, 3.2 * k);
          cone.addColorStop(0, `rgba(255,248,220,${(0.22 * night).toFixed(3)})`);
          cone.addColorStop(1, 'rgba(255,248,220,0)');
          ctx.fillStyle = cone;
          ctx.beginPath();
          ctx.moveTo(1.2 * k, 0.12 * k);
          ctx.arc(1.2 * k, 0.12 * k, 3.2 * k, -0.12, 0.32);
          ctx.closePath();
          ctx.fill();
        } else {
          const f = 0.6;
          dotL(-0.58 * k, 1.2 * f * k, 'rgba(255,70,60,A)', night);
          dotL(-0.58 * k, -1.2 * f * k, 'rgba(80,255,140,A)', night * 0.85);
          if (blink) {
            dotL(-1.26 * k, 0, 'rgba(255,255,255,A)', night);
            dotL(-0.6 * k, 1.2 * f * k, 'rgba(255,255,255,A)', night * 0.8, 0.8);
            dotL(-0.6 * k, -1.2 * f * k, 'rgba(255,255,255,A)', night * 0.8, 0.8);
          }
          if (beacon) dotL(0.05 * k, 0, 'rgba(255,60,50,A)', night);
        }
      }
      ctx.restore();
      return true;
    });
  }

  // 높이 나는 여객기를 땅에서 올려다본 모양 (코는 +x). 뒤로 젖힌 날개·엔진 두 개·꼬리날개·윙렛
  planeBelow(ctx, k, col) {
    const f = 0.6; // 비스듬히 보여 날개 폭을 조금 줄임
    const Y = (v) => v * f * k;
    const sym = (pts) => {
      // 위·아래(좌우 날개) 대칭 도형
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, Y(y)) : ctx.moveTo(x * k, Y(y))));
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0] * k, -Y(pts[i][1]));
      ctx.closePath();
    };
    // 주날개
    const wg = ctx.createLinearGradient(0, -Y(1.2), 0, Y(1.2));
    wg.addColorStop(0, col.low);
    wg.addColorStop(0.5, col.top);
    wg.addColorStop(1, col.low);
    ctx.fillStyle = wg;
    sym([[-0.32, 0.12], [-0.2, 0.5], [-0.62, 1.2], [-0.44, 1.2], [0.26, 0.12]]);
    ctx.fill();
    // 날개 끝 윙렛
    ctx.strokeStyle = col.accent;
    ctx.lineWidth = Math.max(1, k * 0.05);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.45 * k, Y(1.2));
    ctx.lineTo(-0.63 * k, Y(1.22));
    ctx.moveTo(-0.45 * k, -Y(1.2));
    ctx.lineTo(-0.63 * k, -Y(1.22));
    ctx.stroke();
    // 꼬리 수평날개
    ctx.fillStyle = col.low;
    sym([[-1.14, 0.06], [-1.24, 0.48], [-1.14, 0.48], [-0.86, 0.06]]);
    ctx.fill();
    // 엔진 (날개 밑, 앞으로 튀어나옴)
    for (const s of [1, -1]) {
      const ey = s * Y(0.5);
      const eg = ctx.createLinearGradient(0, ey - 0.07 * k, 0, ey + 0.07 * k);
      eg.addColorStop(0, col.low);
      eg.addColorStop(0.45, col.top);
      eg.addColorStop(1, col.dark);
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.ellipse(0.05 * k, ey, 0.2 * k, 0.07 * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col.dark;
      ctx.beginPath();
      ctx.ellipse(0.24 * k, ey, 0.025 * k, 0.055 * k, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 동체 (둥근 원통처럼 가운데가 밝게)
    const bg = ctx.createLinearGradient(0, -0.11 * k, 0, 0.11 * k);
    bg.addColorStop(0, col.low);
    bg.addColorStop(0.42, col.top);
    bg.addColorStop(1, col.dark);
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(1.28 * k, 0);
    ctx.bezierCurveTo(1.25 * k, -0.09 * k, 1.05 * k, -0.11 * k, 0.85 * k, -0.11 * k);
    ctx.lineTo(-0.8 * k, -0.1 * k);
    ctx.quadraticCurveTo(-1.18 * k, -0.06 * k, -1.3 * k, -0.015 * k);
    ctx.lineTo(-1.3 * k, 0.015 * k);
    ctx.quadraticCurveTo(-1.18 * k, 0.06 * k, -0.8 * k, 0.1 * k);
    ctx.lineTo(0.85 * k, 0.11 * k);
    ctx.bezierCurveTo(1.05 * k, 0.11 * k, 1.25 * k, 0.09 * k, 1.28 * k, 0);
    ctx.closePath();
    ctx.fill();
    if (col.rim) {
      // 노을·달빛 테두리
      ctx.strokeStyle = col.rim;
      ctx.lineWidth = Math.max(0.8, k * 0.03);
      ctx.stroke();
    }
    if (col.day) {
      // 햇빛 반짝임 (부드러운 점)
      const gl = ctx.createRadialGradient(0.55 * k, -0.03 * k, 0, 0.55 * k, -0.03 * k, 0.35 * k);
      gl.addColorStop(0, 'rgba(255,255,255,0.85)');
      gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.ellipse(0.55 * k, -0.03 * k, 0.35 * k, 0.06 * k, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 낮게 내려오는 여객기 옆모습 (코는 +x): 창문 줄·조종석 창·색 있는 꼬리(로고 없음)·엔진·내린 바퀴
  planeSide(ctx, k, col) {
    const P = (pts) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k)));
      ctx.closePath();
    };
    // 먼 쪽 날개·꼬리날개 (동체 뒤라 어둡게)
    ctx.fillStyle = col.dark;
    P([[0.18, -0.02], [-0.32, -0.24], [-0.44, -0.24], [-0.18, -0.02]]);
    ctx.fill();
    P([[-1.02, -0.06], [-1.36, -0.2], [-1.3, -0.05]]);
    ctx.fill();
    // 바퀴 (착륙하려고 내림)
    ctx.strokeStyle = col.dark;
    ctx.lineWidth = Math.max(1, k * 0.035);
    ctx.beginPath();
    ctx.moveTo(-0.05 * k, 0.12 * k);
    ctx.lineTo(-0.05 * k, 0.3 * k);
    ctx.moveTo(0.98 * k, 0.12 * k);
    ctx.lineTo(0.98 * k, 0.27 * k);
    ctx.stroke();
    ctx.fillStyle = col.dark;
    for (const [wx, wy, r] of [[-0.1, 0.32, 0.055], [0.0, 0.32, 0.055], [0.98, 0.29, 0.045]]) {
      ctx.beginPath();
      ctx.arc(wx * k, wy * k, r * k, 0, Math.PI * 2);
      ctx.fill();
    }
    // 동체
    const bg = ctx.createLinearGradient(0, -0.14 * k, 0, 0.14 * k);
    bg.addColorStop(0, col.top);
    bg.addColorStop(0.55, col.top);
    bg.addColorStop(1, col.low);
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(1.34 * k, 0.05 * k);
    ctx.bezierCurveTo(1.33 * k, -0.06 * k, 1.18 * k, -0.13 * k, 0.92 * k, -0.135 * k);
    ctx.lineTo(-0.8 * k, -0.135 * k);
    ctx.lineTo(-1.3 * k, -0.1 * k);
    ctx.lineTo(-1.36 * k, -0.05 * k);
    ctx.quadraticCurveTo(-1.0 * k, 0.04 * k, -0.55 * k, 0.13 * k);
    ctx.lineTo(0.95 * k, 0.135 * k);
    ctx.bezierCurveTo(1.2 * k, 0.135 * k, 1.32 * k, 0.11 * k, 1.34 * k, 0.05 * k);
    ctx.closePath();
    ctx.fill();
    if (col.rim) {
      ctx.strokeStyle = col.rim;
      ctx.lineWidth = Math.max(0.8, k * 0.025);
      ctx.stroke();
    }
    // 수직 꼬리날개 (단색, 로고 없음)
    ctx.fillStyle = col.accent;
    P([[-0.78, -0.13], [-1.16, -0.64], [-1.33, -0.64], [-1.3, -0.1]]);
    ctx.fill();
    if (col.day) {
      // 옆줄 무늬·창문·조종석 창
      ctx.fillStyle = col.accent;
      ctx.globalAlpha *= 0.85;
      ctx.fillRect(-1.1 * k, 0.02 * k, 2.2 * k, Math.max(1, 0.025 * k));
      ctx.globalAlpha /= 0.85;
      ctx.fillStyle = '#4b5a6c';
      for (let wx = 0.82; wx > -0.78; wx -= 0.085) ctx.fillRect(wx * k, -0.06 * k, 0.035 * k, 0.04 * k);
      P([[1.08, -0.07], [1.22, -0.07], [1.27, -0.035], [1.1, -0.035]]);
      ctx.fill();
    }
    // 가까운 쪽 날개
    const wg = ctx.createLinearGradient(0, 0.05 * k, 0, 0.45 * k);
    wg.addColorStop(0, col.top);
    wg.addColorStop(1, col.low);
    ctx.fillStyle = wg;
    P([[0.32, 0.06], [-0.46, 0.42], [-0.62, 0.42], [-0.26, 0.08]]);
    ctx.fill();
    // 엔진
    const eg = ctx.createLinearGradient(0, 0.15 * k, 0, 0.33 * k);
    eg.addColorStop(0, col.top);
    eg.addColorStop(1, col.dark);
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.ellipse(0.06 * k, 0.24 * k, 0.22 * k, 0.085 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.dark;
    ctx.beginPath();
    ctx.ellipse(0.27 * k, 0.24 * k, 0.025 * k, 0.07 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 꾸밈 층 하나가 잘못돼도 해변·사람·시간은 계속 그려지게 (오류는 한 번만 기록)
  safe(name, ctx, fn) {
    ctx.save();
    try {
      fn();
    } catch (err) {
      this.layerErr = this.layerErr || {};
      if (!this.layerErr[name]) {
        this.layerErr[name] = true;
        console.error(`[${name}] 그리기 오류:`, err);
      }
    }
    ctx.restore();
  }

  contrailLife(wx) {
    const sky = (wx && wx.sky) || 1;
    return sky >= 3 ? 180000 : sky === 2 ? 120000 : 70000;
  }

  // 빛내림: 해가 구름 사이로 비칠 때 부채꼴로 퍼지는 빛줄기 (아주 은은하게 숨 쉬듯)
  // 해의 빛 계산 (물리 근사)
  // - 공기 질량(Kasten-Young): 해가 낮을수록 빛이 지나는 공기가 길어짐 (수평선 약 38배)
  // - 레일리·에어로졸 산란: 파란빛이 먼저 흩어져 낮은 해는 주황·빨강, 높은 해는 흰빛
  // - 눈은 아주 밝은 빛에 포화되므로 1-exp(-노출×빛)으로 화면 밝기로 바꿈 (그래서 조금만 올라와도 눈부심)
  // - 구름: 구름 두께(광학 깊이)만큼 곧은 빛이 줄고, 대신 구름 속에서 퍼진 뿌연 빛무리가 생김
  sunLight(e, cover, wx, nowMs) {
    const el = Math.max(-0.8, e);
    const airmass = 1 / (Math.sin((Math.max(el, 0) * Math.PI) / 180) + 0.50572 * Math.pow(el + 6.07995, -1.6364));
    const pty = (wx && Number(wx.pty)) || 0;
    const haze = clamp((wx && wx.sky >= 4 ? 0.25 : 0) + (pty > 0 ? 0.35 : 0));
    const aer = 0.05 + 0.12 * haze; // 먼지·습기 (흐리거나 비 오면 많아짐)
    const tau = [0.055 + aer, 0.095 + aer, 0.2 + aer];
    const E = 90; // 노출: 해는 하늘보다 수만 배 밝음
    const tone = (k) => tau.map((t) => 1 - Math.exp(-k * Math.exp(-t * airmass)));
    // 수평선의 해도 하늘보다는 훨씬 밝은 선명한 주황·빨강 원반 (눈이 느끼는 최소 밝기)
    const floor = (c, f) => c.map((v, i) => Math.max(v, f[i]));
    const core = floor(tone(E), [0.98, 0.5, 0.18]); // 해 가운데
    const limb = floor(tone(E * 0.45), [0.92, 0.33, 0.08]); // 가장자리는 조금 어둡고 붉게 (주연 감광)
    // 구름 두께: 구름많음은 구름이 지나갈 때마다 가렸다 드러났다, 흐림은 두꺼운 구름 너머 뿌옇게
    const drift = 0.5 + 0.5 * Math.sin(nowMs / 47000) * Math.sin(nowMs / 113000 + 1.3);
    const cloudTau = cover < 0.2 ? 0.08 : cover < 0.7 ? 0.3 + 2.0 * drift : 2.2 + 1.2 * drift + (pty > 0 ? 1.5 : 0);
    const direct = Math.exp(-cloudTau); // 곧게 오는 빛
    const show = 1 - Math.exp(-4 * direct); // 원반이 보이는 정도 (얇은 구름 너머로도 꽤 보임)
    const bright = (core[0] + core[1] + core[2]) / 3; // 0~1
    const glare = clamp(bright * 1.25 - 0.2) * direct; // 눈부심 (낮은 붉은 해는 덜, 높을수록·맑을수록 강함)
    const diffuse = (1 - direct) * clamp(cloudTau / 2) * clamp(bright * 1.5); // 구름 속에 퍼진 빛
    return { core, limb, show, glare, diffuse, airmass, low: clamp(1 - e / 6) };
  }

  drawSun(ctx, sun, R, e, cover, wx, nowMs) {
    const L = this.sunLight(e, cover, wx, nowMs);
    const c255 = (c, k = 1) => c.map((v) => Math.round(Math.min(255, v * 255 * k)));
    const core = c255(L.core);
    const limb = c255(L.limb);
    const glowCol = c255(mix(L.limb, L.core, 0.35));
    const { x, y } = sun;
    ctx.globalCompositeOperation = 'lighter'; // 빛은 더해짐 (하늘·구름을 밝힘)
    // 1) 넓은 빛무리(에어로졸 산란): 해 주변 하늘이 환해짐
    const g1 = L.glare + L.diffuse * 0.8;
    if (g1 > 0.01) {
      const br = R * (6 + 6 * L.glare + 4 * L.diffuse);
      const b = ctx.createRadialGradient(x, y, R * 0.6, x, y, br);
      b.addColorStop(0, rgb(glowCol, 0.42 * g1));
      b.addColorStop(0.18, rgb(glowCol, 0.2 * g1));
      b.addColorStop(0.5, rgb(glowCol, 0.06 * g1));
      b.addColorStop(1, rgb(glowCol, 0));
      ctx.fillStyle = b;
      ctx.fillRect(x - br, y - br, br * 2, br * 2);
    }
    // 2) 가까운 후광: 원반 테두리가 빛에 번짐
    const g2 = Math.max(L.glare, 0.35 * L.show);
    const hr = R * (1.9 + 1.4 * L.glare);
    const h = ctx.createRadialGradient(x, y, R * 0.8, x, y, hr);
    h.addColorStop(0, rgb(core, 0.55 * g2));
    h.addColorStop(0.35, rgb(glowCol, 0.22 * g2));
    h.addColorStop(1, rgb(glowCol, 0));
    ctx.fillStyle = h;
    ctx.fillRect(x - hr, y - hr, hr * 2, hr * 2);
    // 3) 원반: 가운데 흰빛 → 가장자리 색 (수평선 근처는 굴절로 살짝 납작)
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = L.show;
    const d = ctx.createRadialGradient(x, y, 0, x, y, R);
    d.addColorStop(0, rgb(core));
    d.addColorStop(0.6, rgb(mix(core, limb, 0.35)));
    d.addColorStop(1, rgb(limb));
    ctx.fillStyle = d;
    ctx.beginPath();
    ctx.ellipse(x, y, R, R * (1 - 0.12 * L.low), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // 4) 눈부신 가운데와 빛살 (맑을 때만): 눈에 퍼지는 빛처럼 가늘게, 아주 천천히 돎
    if (L.glare > 0.08) {
      ctx.globalCompositeOperation = 'lighter';
      const hot = ctx.createRadialGradient(x, y, 0, x, y, R * 1.25);
      hot.addColorStop(0, `rgba(255,255,250,${0.85 * L.glare})`);
      hot.addColorStop(0.55, `rgba(255,252,235,${0.45 * L.glare})`);
      hot.addColorStop(1, 'rgba(255,245,220,0)');
      ctx.fillStyle = hot;
      ctx.fillRect(x - R * 1.3, y - R * 1.3, R * 2.6, R * 2.6);
      const n = 12;
      const rot = nowMs / 90000;
      for (let k = 0; k < n; k++) {
        const a = rot + (k / n) * Math.PI * 2;
        const len = R * (1.7 + (k % 3 === 0 ? 1.5 : k % 2 ? 0.4 : 0.9)) * (0.6 + 0.5 * L.glare) * (0.9 + 0.1 * Math.sin(nowMs / 2300 + k * 1.7));
        const wdt = R * (k % 3 === 0 ? 0.08 : 0.045);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        const rg = ctx.createLinearGradient(0, 0, len, 0);
        rg.addColorStop(0, `rgba(255,250,235,${0.16 * L.glare})`);
        rg.addColorStop(0.4, `rgba(255,248,230,${0.06 * L.glare})`);
        rg.addColorStop(1, 'rgba(255,245,220,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(R * 0.4, -wdt);
        ctx.lineTo(len, 0);
        ctx.lineTo(R * 0.4, wdt);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawSunRays(ctx, sun, e, cover, horizonY, nowMs) {
    const k = clamp((e + 3) / 5) * (1 - clamp((e - 30) / 15)) * clamp((cover - 0.2) / 0.2) * (1 - clamp((cover - 0.85) / 0.1));
    if (k < 0.02 || sun.x < -this.W * 0.3 || sun.x > this.W * 1.3) return;
    const low = clamp(1 - e / 12);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.W, horizonY);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    const len = horizonY * 1.4;
    for (let i = 0; i < 9; i++) {
      const base = Math.PI * (0.18 + 0.64 * (i / 8)); // 아래쪽 반원으로 퍼짐
      const ang = base + Math.sin(nowMs / 9000 + i * 1.7) * 0.03;
      const wdt = 0.035 + 0.025 * ((i * 37) % 5) / 5;
      const breath = 0.55 + 0.45 * Math.sin(nowMs / (5200 + i * 700) + i * 2.1);
      const a = k * breath * (0.1 + 0.07 * low);
      const x1 = sun.x + Math.cos(ang - wdt) * len;
      const y1 = sun.y + Math.sin(ang - wdt) * len;
      const x2 = sun.x + Math.cos(ang + wdt) * len;
      const y2 = sun.y + Math.sin(ang + wdt) * len;
      const g = ctx.createLinearGradient(sun.x, sun.y, (x1 + x2) / 2, (y1 + y2) / 2);
      g.addColorStop(0, `rgba(255,${Math.round(235 - 50 * low)},${Math.round(190 - 90 * low)},${a.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,220,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sun.x, sun.y);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  grainPattern() {
    if (this._grain) return this._grain;
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d');
    const img = g.createImageData(160, 160);
    let r = 12345;
    for (let i = 0; i < img.data.length; i += 4) {
      r = (r * 1664525 + 1013904223) >>> 0;
      const v = r & 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this._grain = this.ctx.createPattern(c, 'repeat');
    return this._grain;
  }

  hopPhase(slot, nowMs) {
    const t0 = this.hops.get(slot);
    if (!t0) return 0;
    const t = (nowMs - t0) / 650;
    if (t >= 1) {
      this.hops.delete(slot);
      return 0;
    }
    return t;
  }

  renderEffects(nowMs, sun) {
    const { ctx, horizonY } = this;
    this.effects = this.effects.filter((fx) => {
      const age = (nowMs - fx.t0) / 1000;
      if (fx.kind === 'cheer') {
        if (age > 1.4) return false;
        const a = 1 - age / 1.4;
        ctx.font = `${Math.max(16, fx.slot.s * (fx.self ? 0.55 : 0.4))}px "Playwrite US Trad", "ShinYoungbok", "KotraHandwritingFont", "Nanum Brush Script", "Noto Sans KR", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.strokeStyle = `rgba(120,50,20,${a * 0.6})`;
        ctx.lineWidth = 3;
        const ty = fx.slot.y - fx.slot.s * 1.75 - age * 40;
        ctx.strokeText('와!', fx.slot.x, ty);
        ctx.fillText('와!', fx.slot.x, ty);
        return true;
      }
      if (fx.kind === 'lantern') {
        const dur = 14;
        if (age > dur) return false;
        const t = age / dur;
        const x = fx.x + Math.sin(age * 0.9 + fx.seed) * 18 + t * 30;
        const y = lerp(fx.y, horizonY * 0.08, 1 - (1 - t) ** 1.6);
        const s = fx.s * lerp(0.6, 0.2, t);
        const a = t < 0.85 ? 1 : (1 - t) / 0.15;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, s * 2.2);
        glow.addColorStop(0, `rgba(255,190,90,${0.6 * a})`);
        glow.addColorStop(1, 'rgba(255,160,60,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - s * 2.2, y - s * 2.2, s * 4.4, s * 4.4);
        // 한지 풍등: 위가 넓고 아래가 좁은 모양, 안에서 빛이 번짐
        const lg = ctx.createLinearGradient(x, y - s * 0.6, x, y + s * 0.5);
        lg.addColorStop(0, `rgba(240,${fx.self ? 120 : 140},70,${a})`);
        lg.addColorStop(0.7, `rgba(255,${fx.self ? 175 : 190},110,${a})`);
        lg.addColorStop(1, `rgba(255,230,170,${a})`);
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.42, y - s * 0.55);
        ctx.quadraticCurveTo(x, y - s * 0.72, x + s * 0.42, y - s * 0.55);
        ctx.lineTo(x + s * 0.28, y + s * 0.42);
        ctx.quadraticCurveTo(x, y + s * 0.5, x - s * 0.28, y + s * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `rgba(150,80,40,${a * 0.35})`;
        ctx.lineWidth = Math.max(0.6, s * 0.04);
        ctx.beginPath();
        ctx.moveTo(x, y - s * 0.62);
        ctx.lineTo(x, y + s * 0.46);
        ctx.stroke();
        ctx.fillStyle = `rgba(255,250,210,${a})`;
        ctx.beginPath();
        ctx.arc(x, y + s * 0.36, s * 0.09, 0, Math.PI * 2);
        ctx.fill();
        if (fx.text) this.wishLabel(ctx, fx.text, x, y - s * 1.1, a, fx.self);
        return true;
      }
      if (fx.kind === 'bottle') {
        // 소원을 말아 넣은 유리병: 바다로 던지면 포물선 → 퐁당 → 물결 따라 해 쪽으로 멀어짐
        const dur = 18;
        const fly = 1.1;
        if (age > dur) return false;
        const sunWX = sun.x + this.camX;
        const landX = lerp(fx.x, clamp(sunWX, this.camX + this.W * 0.15, this.camX + this.W * 0.85), 0.25) + Math.sin(fx.seed * 7) * this.W * 0.08;
        const landY = lerp(this.shoreY, horizonY, 0.28);
        let x, y, s, tilt, inWater;
        if (age < fly) {
          const u = age / fly;
          x = lerp(fx.x, landX, u);
          y = lerp(fx.y, landY, u) - Math.sin(u * Math.PI) * fx.s * 2.2;
          s = fx.s * lerp(1.0, 0.75, u);
          tilt = age * 9 + fx.seed;
          inWater = false;
        } else {
          const t = (age - fly) / (dur - fly);
          const ease = 1 - (1 - t) ** 1.6;
          const tx = clamp(sun.x + this.camX, this.camX + this.W * 0.1, this.camX + this.W * 0.9);
          x = lerp(landX, lerp(landX, tx, 0.6), ease) + Math.sin(age * 0.9 + fx.seed) * 3;
          y = lerp(landY, horizonY + 4, ease) + Math.sin(age * 2.2 + fx.seed) * 1.2;
          s = fx.s * lerp(0.75, 0.1, ease);
          tilt = -1.15 + Math.sin(age * 1.8 + fx.seed) * 0.22;
          inWater = true;
          // 퐁당 물보라와 동심원
          const sa = age - fly;
          if (sa < 1.4) {
            const k = sa / 1.4;
            ctx.strokeStyle = `rgba(255,255,255,${0.55 * (1 - k)})`;
            ctx.lineWidth = 1.2;
            for (let r = 0; r < 2; r++) {
              ctx.beginPath();
              ctx.ellipse(landX, landY, fx.s * (0.3 + k * 1.2 + r * 0.35), fx.s * (0.08 + k * 0.3 + r * 0.09), 0, 0, Math.PI * 2);
              ctx.stroke();
            }
            if (sa < 0.5) {
              ctx.fillStyle = `rgba(255,255,255,${0.8 * (1 - sa / 0.5)})`;
              for (let d = 0; d < 7; d++) {
                const ang = Math.PI * (0.15 + 0.7 * (d / 6));
                const r = fx.s * 0.6 * (sa / 0.5);
                ctx.beginPath();
                ctx.arc(landX - Math.cos(ang) * r, landY - Math.sin(ang) * r * 1.4 + (sa / 0.5) ** 2 * fx.s * 0.5, Math.max(1, fx.s * 0.04), 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
        const a = age < dur * 0.85 ? 1 : (dur - age) / (dur * 0.15);
        const bw = s * 0.36;
        const bh = s * 1.0;
        ctx.save();
        ctx.translate(x, y);
        if (inWater) {
          // 물에 반쯤 잠김: 수면 아래는 잘라내고 물결선만
          ctx.beginPath();
          ctx.rect(-s * 2, -s * 2, s * 4, s * 2 + s * 0.1);
          ctx.clip();
        }
        ctx.rotate(tilt);
        ctx.globalAlpha = a;
        // 병 몸통 (옅은 초록 유리)
        const gl = ctx.createLinearGradient(-bw, 0, bw, 0);
        gl.addColorStop(0, 'rgba(150,200,175,0.75)');
        gl.addColorStop(0.35, 'rgba(225,245,235,0.85)');
        gl.addColorStop(1, 'rgba(90,140,120,0.8)');
        ctx.fillStyle = gl;
        ctx.beginPath();
        ctx.moveTo(-bw, bh * 0.5);
        ctx.lineTo(-bw, -bh * 0.12);
        ctx.quadraticCurveTo(-bw, -bh * 0.3, -bw * 0.38, -bh * 0.36);
        ctx.lineTo(-bw * 0.38, -bh * 0.52);
        ctx.lineTo(bw * 0.38, -bh * 0.52);
        ctx.lineTo(bw * 0.38, -bh * 0.36);
        ctx.quadraticCurveTo(bw, -bh * 0.3, bw, -bh * 0.12);
        ctx.lineTo(bw, bh * 0.5);
        ctx.quadraticCurveTo(0, bh * 0.56, -bw, bh * 0.5);
        ctx.closePath();
        ctx.fill();
        // 안에 말아 넣은 편지 (리본)
        ctx.fillStyle = 'rgba(245,230,195,0.95)';
        ctx.fillRect(-bw * 0.45, -bh * 0.18, bw * 0.9, bh * 0.58);
        ctx.fillStyle = fx.self ? 'rgba(220,90,70,0.95)' : 'rgba(180,110,80,0.9)';
        ctx.fillRect(-bw * 0.45, bh * 0.08, bw * 0.9, Math.max(0.8, bh * 0.06));
        // 코르크
        ctx.fillStyle = 'rgba(165,115,70,1)';
        ctx.fillRect(-bw * 0.42, -bh * 0.62, bw * 0.84, bh * 0.13);
        // 유리 반짝임
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = Math.max(0.6, s * 0.05);
        ctx.beginPath();
        ctx.moveTo(-bw * 0.6, bh * 0.38);
        ctx.lineTo(-bw * 0.6, -bh * 0.1);
        ctx.stroke();
        ctx.restore();
        if (inWater) {
          ctx.strokeStyle = `rgba(255,255,255,${0.4 * a})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x - s * 0.75, y + s * 0.1);
          ctx.quadraticCurveTo(x, y + s * 0.02, x + s * 0.75, y + s * 0.1);
          ctx.stroke();
          // 해가 낮으면 병이 노을빛에 반짝
          if (sun.elevation < 8 && Math.sin(age * 3 + fx.seed) > 0.85) {
            ctx.fillStyle = `rgba(255,220,150,${0.8 * a})`;
            ctx.beginPath();
            ctx.arc(x - s * 0.15, y - s * 0.2, Math.max(1.2, s * 0.1), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (fx.text) this.wishLabel(ctx, fx.text, x, y - Math.max(12, s * 1.4), a, fx.self);
        return true;
      }
      return false;
    });

    // 해 뜨는/지는 순간 반짝이
    const ca = (nowMs - this.celebrateAt) / 1000;
    if (ca >= 0 && ca < 5) {
      const n = 60;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + i;
        const r = ca * (120 + (i % 7) * 30);
        const x = sun.x + Math.cos(ang) * r;
        const y = Math.min(horizonY, sun.y) + Math.sin(ang) * r * 0.6 - ca * 20;
        ctx.fillStyle = `hsla(${30 + (i % 5) * 12},100%,70%,${1 - ca / 5})`;
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 지금 화면에 보이는 것 (포근이가 같이 보고 이야기하도록): ['고깃배', '돌고래 떼', ...]
  viewNow() {
    const out = [];
    const SHIP = { cruise: '큰 유람선', fishing: '고깃배', yacht: '요트', ski: '수상스키 타는 사람' };
    const JUMP = { dolphin: '물 위로 뛰어오르는 돌고래 떼', tuna: '튀어 오르는 참치', fish: '물 위로 튀는 작은 물고기 떼' };
    const sea = this.sea || {};
    for (const k of new Set((sea.ships || []).map((s) => s.kind))) out.push(SHIP[k] || '배');
    for (const k of new Set((sea.jumps || []).map((j) => j.kind))) if (JUMP[k]) out.push(JUMP[k]);
    if (this.planes && this.planes.length) out.push('하늘을 지나가는 비행기');
    if (this.flock) out.push('날아가는 새 떼');
    return out;
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
