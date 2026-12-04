// 빛나는 바다의 밤: 한 달에 한 번(그믐밤), 밤바다에 야광 플랑크톤이 빛나고 '꿈의 고래'가 솟구쳐 오름
// - 고래는 꿈을 상징 → 귀하게: 그믐밤 하루, 장소마다 **단 한 번**
//   해넘이 장소는 해가 진 뒤 하늘이 충분히 어두워질 때(해 높이 -10°), 해돋이 장소는 해 뜨기 약 1시간 전(-12°)
// - 그믐(달 없는 밤)에 야광 플랑크톤이 가장 잘 보이므로, 달의 나이로 한 달에 하루를 고름 (모두 같은 밤·같은 시각)
// - 그림은 이 사이트의 수채화 결로 직접 그림 (영화·사진 등 다른 작품의 그림은 쓰지 않음)
import { solarPosition, PLACES } from './sun.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const DAY = 86400000;
const SYNODIC = 29.530588853; // 삭망월 (일)
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14); // 기준 그믐(삭)
export const BREACH_MS = 10000; // 한 번 솟구쳐 떨어지기까지

/** 달의 나이 (0=삭, 일 단위) */
export function moonAge(t) {
  const d = (t - NEW_MOON) / DAY;
  return ((d % SYNODIC) + SYNODIC) % SYNODIC;
}
// 그 시각이 속한 '밤'의 날짜(한국 시각, 낮 12시 기준으로 나눔) → 그 밤 21시(한국)의 시각
function nightAnchor(t) {
  const kst = new Date(t + 9 * 3600e3);
  if (kst.getUTCHours() < 12) kst.setUTCDate(kst.getUTCDate() - 1);
  return Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), 21 - 9, 0);
}
/** 빛나는 바다의 밤인지: 그 밤 21시의 달 나이가 삭 ±12시간 안 (한 달에 딱 하루) */
export function isGlowNight(t) {
  const a = moonAge(nightAnchor(t));
  return a <= 0.5 || a > SYNODIC - 0.5;
}
/** 다음(또는 오늘) 빛나는 바다의 밤 날짜 (한국 날짜 문자열) */
export function nextGlowNight(t) {
  let a = nightAnchor(t);
  for (let i = 0; i < 32; i++, a += DAY) if (isGlowNight(a)) return new Date(a + 9 * 3600e3).toISOString().slice(0, 10);
  return null;
}

/** 그 밤, 그 장소에 고래가 찾아오는 시각 (ms). 해넘이 장소는 저녁, 해돋이 장소는 새벽 */
export function breachTime(t, placeKey) {
  const p = PLACES[placeKey];
  if (!p) return null;
  const A = nightAnchor(t); // 그 밤 21시(한국)
  const H = 3600e3;
  const evening = p.kind === 'sunset';
  const target = evening ? -10 : -12;
  let lo = evening ? A - 6 * H : A + 6 * H; // 저녁 15시~21시 / 새벽 3시~8시
  let hi = evening ? A : A + 11 * H;
  const el = (x) => solarPosition(new Date(x), p.lat, p.lon).elevation;
  const sign = evening ? -1 : 1; // 저녁은 내려가고, 새벽은 올라감
  if (sign * (el(lo) - target) > 0 || sign * (el(hi) - target) < 0) return null;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (sign * (el(mid) - target) < 0) lo = mid;
    else hi = mid;
  }
  return Math.round(hi / 1000) * 1000;
}

// 반짝이는 빛 알갱이 그림 (미리 한 번만 그려 둠)
let dotImg = null;
function dot() {
  if (dotImg) return dotImg;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(225,255,250,1)');
  r.addColorStop(0.25, 'rgba(110,255,225,0.85)');
  r.addColorStop(0.6, 'rgba(40,200,190,0.25)');
  r.addColorStop(1, 'rgba(20,150,160,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return (dotImg = c);
}

export class Whale {
  constructor() {
    this.drops = [];
    this.sparks = Array.from({ length: 70 }, () => ({ x: Math.random(), d: Math.random(), p: Math.random() * TAU, s: 0.5 + Math.random() }));
    this.force = false; // 시험·홍보 촬영용: 주소에 ?whale=1
    this.forceT0 = 0;
    this.lastBreach = -1;
    this.announced = '';
    this.onNight = null; // (첫 밤 안내) 콜백
    this.onBreach = null; // 고래가 솟구칠 때 콜백
    this.onAfter = null; // 고래가 다녀간 뒤 콜백
  }

  // env: { W, horizonY, shoreY, now(화면 ms), time(장면 Date), light, cond, shift }
  draw(ctx, env) {
    const { W, horizonY, shoreY, now } = env;
    const t = env.time ? env.time.getTime() : Date.now();
    const dark = clamp((0.32 - env.light) / 0.12); // 충분히 어두울 때만
    const calm = !(env.cond && env.cond.storm);
    const glow = (this.force || isGlowNight(t)) && calm ? dark : 0;
    if (glow <= 0.01) {
      this.drops.length = 0;
      return;
    }
    const nightKey = new Date(nightAnchor(t)).toISOString().slice(0, 10) + (env.place || '');
    if (this.breachKey !== nightKey) {
      this.breachKey = nightKey;
      this.breachAt = breachTime(t, env.place);
    }
    if (this.announced !== nightKey && glow > 0.6) {
      // 안내를 못 보여 준 때(타기 전 화면)는 다음에 다시 시도
      if (!this.onNight || this.onNight(this.force ? null : this.breachAt, t) !== false) this.announced = nightKey;
    }
    const yOf = (d) => horizonY + d * d * (shoreY - horizonY) + 1;
    const shift = env.shift || 0;

    // 1) 바다 전체에 야광 플랑크톤이 물결 따라 깜빡임
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const img = dot();
    for (const s of this.sparks) {
      const tw = Math.max(0, Math.sin(now / (900 + s.s * 700) + s.p));
      const a = glow * tw * tw * (0.25 + 0.55 * s.d);
      if (a < 0.02) continue;
      const y = yOf(0.15 + s.d * 0.85);
      const x = ((s.x * W - shift * (0.4 + s.d) + now * 0.004 * s.s) % (W + 40) + W + 40) % (W + 40) - 20;
      const r = (2 + s.d * 7) * s.s;
      ctx.globalAlpha = a;
      ctx.drawImage(img, x - r, y - r * 0.5, r * 2, r);
    }
    ctx.restore();

    // 2) 꿈의 고래: 그 밤 단 한 번 (시험 모드는 들어오고 14초 뒤, 그 뒤 40초마다)
    let k;
    let u;
    if (this.force) {
      const base = now - this.forceT0 - 14000;
      k = Math.floor(base / 40000);
      u = (base - k * 40000) / BREACH_MS;
      if (base < 0) u = base / BREACH_MS;
    } else if (this.breachAt) {
      k = Math.floor(this.breachAt / 1000);
      u = (t - this.breachAt) / BREACH_MS;
    } else u = -1;
    if (u >= -0.15 && u <= 1.4) {
      // 회차마다 다른 자리·방향 (모두 같은 값)
      const h = Math.sin(k * 12.9898) * 43758.5453;
      const rnd = h - Math.floor(h);
      const fx = rnd < 0.5 ? 0.3 + rnd * 0.2 : 0.5 + rnd * 0.2; // 화면 가운데쯤에서
      const dir = fx < 0.5 ? 1 : -1; // 가운데 쪽으로 쓰러지게 (화면 밖으로 안 나감)
      const depth = 0.42;
      const x0 = fx * W - shift * (0.4 + depth);
      const y0 = yOf(depth);
      const L = Math.min(W * 0.6, (shoreY - horizonY) * 3); // 고래 몸길이 (크게, 웅장하게)
      if (u >= 0 && this.lastBreach !== k) {
        this.lastBreach = k;
        if (this.onBreach) this.onBreach();
        this.afterAt = now + BREACH_MS + 2500;
      }
      this.drawBreach(ctx, clamp(u, 0, 1), u, x0, y0, L, dir, glow, now, env);
    }
    this.drawDrops(ctx, env, glow);
    if (this.afterAt && now > this.afterAt) {
      this.afterAt = 0;
      if (this.onAfter) this.onAfter();
    }
  }

  // 솟구쳐 오른 고래와 빛나는 물보라
  drawBreach(ctx, u, uRaw, x0, y0, L, dir, glow, now, env) {
    const W = env.W;
    // 물 아래서 먼저 빛이 모임
    const pre = clamp((uRaw + 0.15) / 0.2) * (1 - clamp((uRaw - 0.25) / 0.3));
    // 떨어진 뒤 퍼지는 빛 고리
    const ring = clamp((uRaw - 0.62) / 0.7);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (pre > 0.01) {
      const r = L * 0.5;
      const g = ctx.createRadialGradient(x0, y0, 0, x0, y0, r);
      g.addColorStop(0, `rgba(120,255,225,${0.55 * pre * glow})`);
      g.addColorStop(1, 'rgba(30,180,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x0, y0, r, r * 0.18, 0, 0, TAU);
      ctx.fill();
    }
    if (ring > 0 && ring < 1) {
      const rr = L * (0.3 + ring * 1.1);
      ctx.strokeStyle = `rgba(120,255,225,${0.6 * (1 - ring) * glow})`;
      ctx.lineWidth = 2 + 4 * (1 - ring);
      ctx.beginPath();
      ctx.ellipse(x0 + dir * L * 0.25, y0, rr, rr * 0.16, 0, 0, TAU);
      ctx.stroke();
      const g = ctx.createRadialGradient(x0 + dir * L * 0.25, y0, 0, x0 + dir * L * 0.25, y0, rr);
      g.addColorStop(0, `rgba(90,240,215,${0.35 * (1 - ring) * glow})`);
      g.addColorStop(1, 'rgba(30,180,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x0 + dir * L * 0.25, y0, rr, rr * 0.16, 0, 0, TAU);
      ctx.fill();
    }
    // 떨어질 때 솟는 빛나는 물기둥(물보라 장막)
    const ct = clamp((uRaw - 0.64) / 0.5);
    if (ct > 0 && ct < 1) {
      const cx = x0 + dir * L * 0.35;
      const hh = L * 0.95 * Math.pow(Math.sin(ct * Math.PI), 0.6);
      const ww = L * (0.35 + 0.3 * ct);
      const a = 0.32 * (1 - ct) * glow;
      const g = ctx.createRadialGradient(cx, y0 - hh * 0.35, 0, cx, y0 - hh * 0.35, Math.max(ww, hh) * 0.6);
      g.addColorStop(0, `rgba(170,255,235,${a})`);
      g.addColorStop(0.45, `rgba(80,230,210,${a * 0.5})`);
      g.addColorStop(1, 'rgba(30,170,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, y0 - hh * 0.4, ww * 0.5, hh * 0.55 + 1, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    if (uRaw < 0 || uRaw > 1) return;

    // 몸의 움직임: 솟구침(0~0.42) → 정점에서 몸을 비틂(0.42~0.55) → 등으로 쓰러지며 떨어짐(0.55~0.7)
    let lift; // 물 밖으로 나온 몸 비율
    let ang; // 몸 기울기 (수직 90° → 눕기)
    if (u < 0.42) {
      const p = u / 0.42;
      lift = 1 - (1 - p) * (1 - p);
      ang = 82 - 10 * p;
    } else if (u < 0.55) {
      const p = (u - 0.42) / 0.13;
      lift = 1 - 0.08 * p;
      ang = 72 - 22 * p * p;
    } else if (u < 0.72) {
      const p = (u - 0.55) / 0.17;
      lift = 0.92 * (1 - p * p);
      ang = 50 - 50 * p;
    } else {
      lift = 0;
      ang = 0;
    }
    // 떨어질 때 큰 물보라
    if (u > 0.66 && !this.impact) {
      this.impact = true;
      this.burst(x0 + dir * L * 0.35, y0, L, 320, 1.35);
    }
    if (u < 0.3) this.impact = false;
    if (lift > 0.01) {
      const rad = (ang * Math.PI) / 180;
      // 꼬리 쪽(몸 뒤)이 물속에 있고 머리가 하늘로: 몸의 기준점은 수면
      const bx = x0 - dir * Math.cos(rad) * L * 0.1;
      const by = y0 + L * (1 - lift) * Math.sin(rad) * 0.9;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, y0 + 1); // 수면 위만 보임
      ctx.clip();
      ctx.translate(bx, by);
      ctx.scale(dir, 1);
      ctx.rotate(-rad);
      this.drawBody(ctx, L, now, glow, u);
      ctx.restore();
      // 몸을 따라 흘러내리는 빛나는 물줄기
      if (u < 0.6 && Math.random() < 0.9) {
        for (let i = 0; i < 5; i++) {
          const along = Math.random() * lift;
          const px = bx + dir * Math.cos(rad) * L * along * 0.95 + (Math.random() - 0.5) * L * 0.06;
          const py = by - Math.sin(rad) * L * along * 0.95;
          if (py < y0) this.drops.push({ x: px, y: py, vx: (Math.random() - 0.5) * L * 0.2, vy: -Math.random() * L * 0.1, life: 1, size: 0.15 + Math.random() * 0.5, y0 });
        }
      }
      // 처음 물을 가를 때
      if (u < 0.12 && Math.random() < 0.8) this.burst(x0, y0, L, 6, 0.7);
    }
  }

  // 혹등고래 옆모습: 머리(+x)부터 꼬리(-x)까지, 길이 L, 배 쪽 주름과 긴 가슴지느러미
  drawBody(ctx, L, now, glow, u) {
    const H = L * 0.2; // 몸 두께
    ctx.save();
    // 몸통
    const g = ctx.createLinearGradient(0, -H, 0, H);
    g.addColorStop(0, '#16303f');
    g.addColorStop(0.55, '#0e2230');
    g.addColorStop(1, '#2b5560');
    ctx.fillStyle = g;
    const body = new Path2D();
    body.moveTo(L, -H * 0.05); // 주둥이 끝
    body.bezierCurveTo(L * 0.97, -H * 0.55, L * 0.8, -H * 0.95, L * 0.55, -H);
    body.bezierCurveTo(L * 0.3, -H * 1.0, L * 0.1, -H * 0.7, -L * 0.15, -H * 0.3);
    body.lineTo(-L * 0.3, -H * 0.12); // 꼬리자루
    body.lineTo(-L * 0.3, H * 0.12);
    body.bezierCurveTo(-L * 0.05, H * 0.55, L * 0.25, H * 0.95, L * 0.55, H * 0.9);
    body.bezierCurveTo(L * 0.8, H * 0.85, L * 0.96, H * 0.5, L, -H * 0.05);
    body.closePath();
    ctx.fill(body);
    // 배 쪽 주름 (목 아래)
    ctx.strokeStyle = 'rgba(160,215,215,0.35)';
    ctx.lineWidth = Math.max(1, L * 0.004);
    for (let i = 0; i < 7; i++) {
      const yy = H * (0.25 + i * 0.09);
      ctx.beginPath();
      ctx.moveTo(L * 0.92 - i * L * 0.012, yy);
      ctx.quadraticCurveTo(L * 0.7, yy + H * 0.06, L * 0.42, yy + H * 0.02);
      ctx.stroke();
    }
    // 눈
    ctx.fillStyle = 'rgba(200,240,235,0.6)';
    ctx.beginPath();
    ctx.arc(L * 0.8, H * 0.08, Math.max(1.2, L * 0.008), 0, TAU);
    ctx.fill();
    // 긴 가슴지느러미 (흔들림)
    const flap = Math.sin(now / 260) * 0.25 + (u > 0.42 ? 0.5 : 0);
    ctx.save();
    ctx.translate(L * 0.66, H * 0.55);
    ctx.rotate(0.9 + flap);
    const fg = ctx.createLinearGradient(0, 0, L * 0.34, 0);
    fg.addColorStop(0, '#173444');
    fg.addColorStop(1, '#5d8f93');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(0, -H * 0.12);
    ctx.quadraticCurveTo(L * 0.18, -H * 0.2, L * 0.34, -H * 0.02);
    ctx.quadraticCurveTo(L * 0.18, H * 0.16, 0, H * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // 야광 물빛이 몸에 비침 (아래·가장자리가 청록으로)
    ctx.globalCompositeOperation = 'lighter';
    const rim = ctx.createLinearGradient(0, H, 0, -H);
    rim.addColorStop(0, `rgba(70,230,205,${0.45 * glow})`);
    rim.addColorStop(0.5, `rgba(40,160,160,${0.12 * glow})`);
    rim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rim;
    ctx.fill(body);
    ctx.restore();
  }

  burst(x, y, L, n, power) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = L * (0.4 + Math.random() * 1.1) * power;
      this.drops.push({ x: x + (Math.random() - 0.5) * L * 0.6, y, vx: Math.cos(a) * sp * 0.6, vy: Math.sin(a) * sp, life: 1, size: Math.random() < 0.8 ? 0.15 + Math.random() * 0.6 : 0.8 + Math.random() * 1.2, y0: y });
    }
    if (this.drops.length > 1200) this.drops.splice(0, this.drops.length - 1200);
  }

  drawDrops(ctx, env, glow) {
    if (!this.drops.length) return;
    const dt = Math.min(0.05, (env.now - (this.lastT || env.now)) / 1000);
    this.lastT = env.now;
    const gpx = (env.shoreY - env.horizonY) * 3.2; // 중력 (화면 크기에 맞춤)
    const img = dot();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.drops = this.drops.filter((d) => {
      d.vy += gpx * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.y > d.y0) {
        d.life -= dt * 2.5; // 물에 닿으면 빛이 번지며 사라짐
        d.y = d.y0;
        d.vx *= 0.5;
        d.vy = 0;
      } else d.life -= dt * 0.25;
      if (d.life <= 0) return false;
      const r = 1.5 + d.size * 3.2;
      ctx.globalAlpha = clamp(d.life) * glow;
      ctx.drawImage(img, d.x - r, d.y - r, r * 2, r * 2);
      return true;
    });
    ctx.restore();
  }
}
