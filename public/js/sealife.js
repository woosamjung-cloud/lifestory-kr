// 바다의 작은 이벤트: 가끔 지나가는 배와 튀어 오르는 바다 친구들
// - 배: 크루즈선·요트·고깃배(밤엔 집어등)·수상스키. 거리(수평선 쪽은 작고 느리게), 날씨(비·강풍이면
//   작은 배는 안 나옴), 낮·밤(밤엔 불빛만)에 따라 고름
// - 바다 친구: 돌고래 무리, 참치 한 마리, 작은 물고기 떼가 한 번씩 튀어 오름 (낮·해 질 녘에만)
// 불멍을 방해하지 않도록 드물게, 천천히, 작게.

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// 자연 조건: 날씨(바람·비·눈·흐림)와 시각·계절을 한곳에서 계산해 배·물고기·물보라가 같은 규칙으로 반응
// sea 0 잔잔 ~ 1 거침, haze 0 맑음 ~ 1 뿌옇게, feed 물고기가 먹이 찾는 시간(새벽·해 질 녘)
export function conditions({ wx, time, light = 1, windDir = 1 } = {}) {
  wx = wx || {}; // 날씨를 아직 못 받았으면(null) 보통 날씨로
  time = time instanceof Date && !isNaN(time) ? time : new Date();
  const wind = wx.wind != null ? Number(wx.wind) : 3;
  const pty = Number(wx.pty) || 0;
  const rain = pty > 0;
  const snow = pty === 3 || pty === 7;
  const kst = new Date(time.getTime() + 9 * 3600e3);
  const hour = kst.getUTCHours() + kst.getUTCMinutes() / 60;
  const month = kst.getUTCMonth() + 1;
  const sea = clamp((wind - 2) / 12 + (rain ? 0.15 : 0));
  const storm = wind >= 14 || (rain && wind >= 10) || !!wx.lightning;
  const haze = clamp((wx.sky >= 4 ? 0.25 : 0) + (rain ? 0.3 : 0) + (snow ? 0.2 : 0));
  const warm = wx.temp != null ? wx.temp >= 20 : month >= 6 && month <= 9;
  const twilight = light > 0.25 && light < 0.75;
  return { wind, windDir, rain, snow, storm, sea, haze, hour, month, warm, feed: twilight ? 1 : 0, night: light < 0.3 };
}

// 원근법: 거리(m) - 화면 깊이 d(0 수평선 ~ 1 해변)에서 수면 위 높이가 d²에 비례하므로 거리는 1/d²
// (해변 앞 약 30m ~ 수평선 근처 약 7km). 화면 가로는 시야 약 60°(1.05 라디안)로 봄.
export const seaDistance = (d) => 30 / Math.max(d * d, 0.0042);
const FOV = 1.05;
// 화면(가로 1.3배 구간)을 건너는 데 걸리는 시간(ms) = 각도 ÷ 각속도. 너무 짧거나 길지 않게 6초~20분
export function shipCrossMs(depth, v) {
  const omega = v / seaDistance(depth); // 라디안/초
  return clamp((1.3 * FOV) / omega, 6, 1200) * 1000;
}

export class SeaLife {
  constructor() {
    this.ships = [];
    this.jumps = [];
    this.splashes = [];
    // 처음 들어와서 조금 지나면 첫 배 (너무 바로 나오지 않게)
    this.nextShip = performance.now() + rand(20000, 45000);
    this.nextJump = performance.now() + rand(30000, 60000);
  }

  // 지금 나올 수 있는 배 종류 (날씨·밤낮·장소)
  shipKinds(env) {
    const { night, place } = env;
    const c = env.cond;
    const out = [];
    // 폭풍: 작은 배는 항구로 피하고, 큰 유람선만 멀리 지나감
    if (c.storm) return [['cruise', 1]];
    out.push(['cruise', 2]);
    // 고깃배: 밤(집어등)과 새벽(조업 마치고 돌아옴)에 많고, 파도가 높으면 적게
    const dawn = c.hour >= 4 && c.hour < 8;
    out.push(['fishing', (night ? 4 : dawn ? 3.5 : 1.5) * (1 - c.sea * 0.7)]);
    // 요트: 낮, 바다가 잔잔할 때
    if (!night && !c.rain && c.sea < 0.45 && c.hour >= 8 && c.hour < 19) out.push(['yacht', 2.5 * (1 - c.sea)]);
    // 수상스키: 따뜻한 계절 낮, 아주 잔잔할 때만 (한겨울엔 안 나옴)
    if (!night && !c.rain && c.warm && c.sea < 0.3 && c.hour >= 9 && c.hour < 18) out.push(['ski', place === 'east' ? 1.2 : 0.6]);
    return out;
  }

  spawnShip(now, env) {
    const kinds = this.shipKinds(env);
    let total = kinds.reduce((s, k) => s + k[1], 0);
    let r = Math.random() * total;
    let kind = kinds[0][0];
    for (const [k, w] of kinds) {
      if ((r -= w) <= 0) {
        kind = k;
        break;
      }
    }
    // 거리: 0 수평선 ~ 1 해변. 큰 배는 멀리, 수상스키는 가까이
    // 알아볼 수 있는 크기로만: 너무 먼 수평선 끝에는 띄우지 않음 (밤 고깃배는 불빛이라 멀어도 알아봄)
    const depth = { cruise: rand(0.07, 0.14), fishing: env.night ? rand(0.06, 0.3) : rand(0.2, 0.4), yacht: rand(0.5, 0.64), ski: rand(0.56, 0.68) }[kind]; // 수상스키도 가까이 크게
    const dir = Math.random() < 0.5 ? 1 : -1;
    // 화면을 건너는 시간 = 물리(원근법): 화면 위 속도는 '실제 속도 ÷ 거리'(각속도).
    // 수평선 가까운 큰 배는 실제로 빨라도 거의 멈춘 듯 천천히, 가까운 작은 배는 빨리 지나감.
    const c = env.cond;
    const small = kind === 'cruise' ? 0.15 : 1;
    // 실제 속도(m/s): 유람선 14~20노트, 고깃배 낮 6~10노트·밤엔 불 켜고 거의 떠 있음, 요트 4~7노트, 수상스키 18~25노트
    let v = { cruise: rand(7, 10), fishing: env.night ? rand(0.3, 1.2) : rand(3, 5), yacht: rand(2, 3.5), ski: rand(9, 13) }[kind];
    // 작은 배는 파도가 높거나 맞바람이면 느려짐 (큰 유람선은 거의 그대로)
    v /= 1 + c.sea * 0.6 * small + (dir === -c.windDir ? c.sea * 0.25 * small : 0);
    const cross = shipCrossMs(depth, v);
    this.ships.push({ kind, depth, dir, start: now, cross, seed: Math.random() * 1000, lights: 6 + Math.floor(Math.random() * 6) });
    // 밤바다 고깃배는 몇 척이 줄지어 (동해 오징어잡이 불빛)
    if (kind === 'fishing' && env.night && Math.random() < 0.7) {
      for (let k = 1; k <= 2 + Math.floor(Math.random() * 3); k++) this.ships.push({ kind, depth: clamp(depth + rand(-0.02, 0.03), 0.04, 0.3), dir, start: now - k * rand(6000, 14000), cross, seed: Math.random() * 1000, lights: 6 + Math.floor(Math.random() * 6) });
    }
  }

  spawnJump(now, env) {
    let kind = pick(env.place === 'east' ? ['dolphin', 'dolphin', 'tuna', 'fish', 'fish'] : ['fish', 'fish', 'dolphin', 'tuna']);
    if (kind === 'dolphin' && env.cond.sea > 0.35) kind = 'fish'; // 돌고래는 잔잔한 바다에서
    // 암초와 겹치지 않는 자리에서 튀어 오름
    let depth = rand(0.32, 0.72);
    let x = rand(0.15, 0.85);
    const reefs = this.reefsFor(env.place);
    for (let t = 0; t < 12 && reefs.some((r) => Math.abs(r.fx - x) < 0.12 && Math.abs(r.depth - depth) < 0.12); t++) {
      depth = rand(0.32, 0.72);
      x = rand(0.15, 0.85);
    }
    const dir = Math.random() < 0.5 ? 1 : -1;
    const n = kind === 'dolphin' ? 2 + Math.floor(Math.random() * 2) : kind === 'fish' ? 6 + Math.floor(Math.random() * 5) : 1;
    for (let i = 0; i < n; i++) {
      const gap = kind === 'dolphin' ? 650 : kind === 'fish' ? 140 : 0;
      this.jumps.push({
        kind,
        depth: depth + (kind === 'fish' ? rand(-0.03, 0.03) : 0),
        x: x + (kind === 'fish' ? rand(-0.05, 0.05) : i * 0.035 * dir),
        dir,
        start: now + i * gap + (kind === 'fish' ? Math.random() * 300 : 0),
        dur: kind === 'dolphin' ? 1300 : kind === 'tuna' ? 1100 : 520,
        reach: kind === 'dolphin' ? 0.05 : kind === 'tuna' ? 0.035 : 0.012,
        splashed: [false, false],
      });
    }
  }

  // env: { W, horizonY, shoreY, now, light(0밤~1낮), e(해 높이), wx, place, shift }
  draw(ctx, env) {
    const now = env.now;
    const wx = env.wx || {};
    env.night = env.light < 0.3;
    env.dim = env.light < 0.55;
    env.rain = (wx.pty || 0) > 0;
    env.wind = wx.wind || 0;
    const c = (env.cond = this.cond = conditions(env));
    if (now > this.nextShip) {
      if (this.ships.length < 6) this.spawnShip(now, env);
      // 다음 배까지 1~3분 (파도·비·안개·폭풍이면 더 드물게)
      this.nextShip = now + rand(60000, 180000) * (1 + c.sea * 1.2 + c.haze) * (c.storm ? 2.5 : 1);
    }
    if (now > this.nextJump) {
      // 밤·거친 바다·뿌연 날엔 안 보임. 새벽·해 질 녘(먹이 찾는 시간)엔 더 자주
      if (!env.night && c.sea < 0.6 && c.haze < 0.5) this.spawnJump(now, env);
      this.nextJump = now + rand(45000, 120000) / (1 + c.feed);
    }
    const { W, horizonY, shoreY } = env;
    const yOf = (d) => horizonY + d * d * (shoreY - horizonY) * 1.0 + 1;
    const unit = (shoreY - horizonY) / 120; // 화면 크기에 맞춘 단위
    // 배와 암초를 먼 것부터 함께 그림 (가까운 것이 앞을 가림)
    const targets = []; // 물수제비가 맞을 수 있는 것들 (화면 좌표)
    const items = [];
    this.ships = this.ships.filter((s) => {
      const u = (now - s.start) / s.cross;
      if (u > 1) return false;
      if (u < 0) return true;
      if (s.kind === 'cruise' && !s.horned && u > 0.3) {
        s.horned = true;
        if (Math.random() < 0.75 && this.onHorn) this.onHorn(s.depth);
      }
      const x = (s.dir > 0 ? -0.15 * W + u * 1.3 * W : 1.15 * W - u * 1.3 * W) - (env.shift || 0) * (0.4 + s.depth);
      const y = yOf(s.depth);
      const sc = unit * Math.max(s.kind === 'cruise' ? 1.15 : 1.8, 0.7 + s.depth * 4) * (s.kind === 'ski' ? 1.3 : 1);
      const fade = clamp(u / 0.06) * clamp((1 - u) / 0.06); // 화면 끝에서 서서히 나타나고 사라짐
      const half = { cruise: [15, 16], fishing: [5.6, 7.2], yacht: [7.6, 9.9], ski: [5.3, 5.9] }[s.kind];
      const [x0, x1] = s.dir > 0 ? [x - half[0] * sc, x + half[1] * sc] : [x - half[1] * sc, x + half[0] * sc];
      if (fade > 0.5) targets.push({ x0, x1, y, h: sc * 4, kind: s.kind, ship: s });
      items.push({ depth: s.depth, draw: () => {
        ctx.save();
        ctx.globalAlpha = fade * (1 - c.haze * (1 - s.depth) * 0.85); // 뿌연 날엔 먼 배일수록 흐리게
        ctx.translate(x, y);
        if (s.dir < 0) ctx.scale(-1, 1);
        if (s.bonk && now - s.bonk < 600) ctx.rotate(Math.sin((now - s.bonk) / 40) * 0.03 * (1 - (now - s.bonk) / 600)); // 맞으면 살짝 흔들
        this.drawShip(ctx, s, sc, env, now);
        ctx.restore();
      } });
      return true;
    });
    for (const r of this.reefsFor(env.place)) {
      const x = r.fx * W - (env.shift || 0) * (0.4 + r.depth);
      const y = yOf(r.depth);
      const sc = unit * (0.7 + r.depth * 4) * r.size;
      targets.push({ x0: x - r.w * sc, x1: x + r.w * sc, y, h: sc * r.h, kind: 'reef' });
      items.push({ depth: r.depth, draw: () => this.drawReef(ctx, r, x, y, sc, env, now) });
    }
    items.sort((a, b) => a.depth - b.depth).forEach((it) => it.draw());
    this.targets = targets;
    // 튀어 오르는 바다 친구
    this.jumps = this.jumps.filter((j) => {
      const u = (now - j.start) / j.dur;
      if (u > 1) return false;
      if (u < 0) return true;
      const y0 = yOf(j.depth);
      const sc = unit * (0.6 + j.depth * 3);
      const x0 = j.x * W - (env.shift || 0) * (0.4 + j.depth);
      const span = j.reach * W * (0.6 + j.depth);
      const x = x0 + (u - 0.5) * span * j.dir;
      const h = Math.sin(u * Math.PI) * sc * (j.kind === 'dolphin' ? 9 : j.kind === 'tuna' ? 7 : 3.2);
      const ang = Math.atan2(-Math.cos(u * Math.PI) * h * 2.4, span) * j.dir;
      // 물에서 나올 때와 들어갈 때 물보라
      if (u > 0.04 && !j.splashed[0]) {
        j.splashed[0] = true;
        this.splash(x0 - span * 0.5 * j.dir, y0, sc, now, j.kind);
      }
      if (u > 0.94 && !j.splashed[1]) {
        j.splashed[1] = true;
        this.splash(x0 + span * 0.5 * j.dir, y0, sc, now, j.kind);
      }
      ctx.save();
      ctx.translate(x, y0 - h);
      ctx.rotate(ang);
      if (j.dir < 0) ctx.scale(-1, 1);
      // 물속에 잠긴 부분은 안 보이게 (수면 아래 자르기)
      ctx.globalAlpha = clamp(Math.sin(u * Math.PI) * 3) * (0.55 + 0.45 * env.light);
      this.drawFish(ctx, j.kind, sc, env);
      ctx.restore();
      return true;
    });
    // 물보라
    this.splashes = this.splashes.filter((p) => {
      const u = (now - p.start) / p.dur;
      if (u > 1) return false;
      ctx.save();
      ctx.globalAlpha = (1 - u) * (0.45 + 0.4 * env.light);
      ctx.fillStyle = '#f4fbff';
      for (const d of p.drops) {
        const dx = d.vx * u * p.sc * 6 + c.windDir * clamp(c.wind / 8, 0, 1.6) * u * u * p.sc * 5; // 바람에 날림
        const dy = -d.vy * p.sc * 6 * u + 9 * p.sc * u * u;
        ctx.beginPath();
        ctx.arc(p.x + dx, p.y + dy, Math.max(0.6, d.r * p.sc * (1 - u * 0.5)), 0, TAU);
        ctx.fill();
      }
      // 퍼지는 물결
      ctx.strokeStyle = '#eaf6ff';
      ctx.lineWidth = Math.max(0.6, p.sc * 0.4);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 0.5, p.sc * (2 + u * 7), p.sc * (0.5 + u * 1.4), 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
      return true;
    });
  }

  splash(x, y, sc, now, kind) {
    const n = kind === 'fish' ? 3 : 9;
    const drops = Array.from({ length: n }, () => ({ vx: rand(-1, 1), vy: rand(0.6, 1.6), r: rand(0.25, 0.6) }));
    this.splashes.push({ x, y, sc: sc * (kind === 'fish' ? 0.5 : 1), start: now, dur: kind === 'fish' ? 500 : 900, drops });
  }

  // ---------- 배 그림 (오른쪽을 향함, 수면이 y=0) ----------
  drawShip(ctx, s, k, env, now) {
    const night = env.night;
    // 파도를 탐: 바다가 거칠수록, 배가 작을수록 크게·빠르게 출렁 (큰 유람선은 묵직하게)
    const c = env.cond || { sea: 0.1, wind: 3, windDir: 1 };
    const mass = { cruise: 0.15, fishing: 1, yacht: 0.7, ski: 0.5 }[s.kind];
    const per = 900 - c.sea * 350;
    const bob = Math.sin(now / per + s.seed) * k * (0.1 + c.sea * 0.55 * mass);
    // 뒤쪽 물살(항적): 배가 지나간 자리에 하얀 물결이 길게 남았다 흩어짐 (흔들림과 상관없이 수면에)
    this.drawWake(ctx, s, k, env, now);
    ctx.translate(0, bob);
    // 작은 배일수록 앞뒤로 더 까딱 (파도를 타는 느낌)
    const pitch = Math.sin(now / (1300 - c.sea * 450) + s.seed * 2) * (s.kind === 'cruise' ? 0.006 : s.kind === 'yacht' ? 0.012 : s.kind === 'ski' ? 0.012 : 0.04) * (0.6 + c.sea * 2.4);
    ctx.rotate(pitch);
    // 돛단배는 바람이 셀수록 바람 불어 가는 쪽으로 기울어짐 (돛이 바람을 받음)
    if (s.kind === 'yacht') ctx.rotate(c.sea * 0.14 * c.windDir * s.dir * (0.85 + 0.15 * Math.sin(now / 1700 + s.seed)));
    const hull = night ? '#14161f' : '#2d3344';
    const white = night ? '#262a36' : '#f4f2ee';
    const lamp = (x, y, r, col = 'rgba(255,226,150,0.95)') => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    };
    if (s.kind === 'cruise') {
      // 큰 유람선: 길고 하얀 층층 선체
      ctx.fillStyle = hull;
      ctx.beginPath();
      ctx.moveTo(-14 * k, -1.5 * k);
      ctx.lineTo(13 * k, -1.5 * k);
      ctx.lineTo(16 * k, -3.2 * k);
      ctx.lineTo(-15 * k, -3.2 * k);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = white;
      ctx.fillRect(-13 * k, -5.2 * k, 25 * k, 2 * k);
      ctx.fillRect(-11 * k, -6.8 * k, 20 * k, 1.7 * k);
      ctx.fillRect(-7 * k, -8.2 * k, 12 * k, 1.5 * k);
      ctx.fillStyle = night ? '#1b1e28' : '#c8453e';
      ctx.fillRect(1 * k, -10 * k, 2.2 * k, 1.9 * k); // 굴뚝
      this.drawPuffs(ctx, s, 2.1 * k, -10.2 * k, k, now, night ? 0.12 : 0.35, 'cruise');
      this.drawChurn(ctx, s, -14.5 * k, -1.5 * k, k, now, night ? 0.2 : 0.6);
      if (night) {
        for (let i = 0; i < 18; i++) lamp(-12 * k + i * 1.4 * k, -4.2 * k, Math.max(0.5, k * 0.28));
        for (let i = 0; i < 13; i++) lamp(-10 * k + i * 1.45 * k, -5.9 * k, Math.max(0.5, k * 0.26), 'rgba(255,240,200,0.85)');
        lamp(15 * k, -3.5 * k, Math.max(0.6, k * 0.3), 'rgba(120,255,160,0.9)');
      } else {
        ctx.fillStyle = 'rgba(60,80,110,0.55)';
        for (let i = 0; i < 16; i++) ctx.fillRect(-12 * k + i * 1.5 * k, -4.5 * k, 0.7 * k, 0.6 * k);
      }
    } else if (s.kind === 'fishing') {
      // 고깃배: 뱃머리가 높은 통통배 + 창 달린 조타실 + 짧은 깃대(깃발) + 줄줄이 달린 집어등 (세모 줄 없음)
      // 선체: 앞(오른쪽)이 위로 들린 모양, 흰 띠
      ctx.fillStyle = night ? hull : '#2f6aa3';
      ctx.beginPath();
      ctx.moveTo(-6 * k, -2.2 * k);
      ctx.lineTo(5.2 * k, -2.2 * k);
      ctx.quadraticCurveTo(6.6 * k, -2.6 * k, 7.2 * k, -3.6 * k); // 들린 뱃머리
      ctx.lineTo(5.6 * k, -0.4 * k);
      ctx.lineTo(-5.2 * k, -0.4 * k);
      ctx.closePath();
      ctx.fill();
      if (!night) {
        ctx.fillStyle = '#f4f1ea';
        ctx.fillRect(-5.6 * k, -1.85 * k, 11.2 * k, 0.45 * k);
        ctx.fillStyle = '#c8453e';
        ctx.fillRect(-5.2 * k, -0.9 * k, 10.6 * k, 0.4 * k); // 아래 빨간 칠
      }
      // 조타실 (네모 + 지붕 + 창 두 개)
      ctx.fillStyle = night ? '#20232d' : '#f4f1ea';
      ctx.fillRect(-2.6 * k, -5 * k, 3.6 * k, 2.8 * k);
      ctx.fillStyle = night ? '#2a2d38' : '#2f6aa3';
      ctx.fillRect(-2.9 * k, -5.4 * k, 4.2 * k, 0.5 * k);
      ctx.fillStyle = night ? 'rgba(255,230,160,0.9)' : '#7fa9cc';
      ctx.fillRect(-2.1 * k, -4.4 * k, 1.1 * k, 0.9 * k);
      ctx.fillRect(-0.5 * k, -4.4 * k, 1.1 * k, 0.9 * k);
      // 조타실 뒤 굴뚝 + '통통' 연기 (두 번 퐁퐁, 잠깐 쉼)
      ctx.fillStyle = night ? '#1b1d26' : '#3a3d47';
      ctx.fillRect(-3.6 * k, -6.4 * k, 0.9 * k, 1.6 * k);
      this.drawPuffs(ctx, s, -3.15 * k, -6.5 * k, k, now, night ? 0.18 : 0.5, 'fish');
      // 뒤(프로펠러) 물보라: 하얀 물방울이 퐁퐁 튀어오름
      this.drawChurn(ctx, s, -5.6 * k, -0.4 * k, k, now, night ? 0.25 : 0.85);
      // 짧은 깃대와 작은 깃발
      ctx.strokeStyle = night ? '#2a2d38' : '#55575f';
      ctx.lineWidth = Math.max(0.6, k * 0.18);
      ctx.beginPath();
      ctx.moveTo(-0.6 * k, -5.4 * k);
      ctx.lineTo(-0.6 * k, -7.6 * k);
      ctx.stroke();
      ctx.fillStyle = night ? '#3a2b2b' : '#e46f86';
      ctx.beginPath();
      ctx.moveTo(-0.6 * k, -7.6 * k);
      ctx.lineTo(0.9 * k, -7.2 * k);
      ctx.lineTo(-0.6 * k, -6.8 * k);
      ctx.closePath();
      ctx.fill();
      // 뱃전 위 집어등 줄 (낮엔 꺼진 전구)
      ctx.strokeStyle = night ? '#2a2d38' : '#6b6b70';
      ctx.lineWidth = Math.max(0.4, k * 0.1);
      ctx.beginPath();
      ctx.moveTo(-5.4 * k, -3.2 * k);
      ctx.lineTo(4.8 * k, -3.2 * k);
      ctx.stroke();
      if (!night) for (let i = 0; i < 6; i++) lamp(-5 * k + i * 1.9 * k, -3.2 * k, Math.max(0.5, k * 0.25), '#e8e2d6');
      if (night) {
        // 집어등 불빛 무리: 둥글게 번지고 끝이 잘리지 않게 (원 안만 칠함)
        const g = ctx.createRadialGradient(0, -4 * k, 0, 0, -4 * k, 13 * k);
        g.addColorStop(0, 'rgba(255,250,215,0.42)');
        g.addColorStop(0.5, 'rgba(255,250,215,0.14)');
        g.addColorStop(1, 'rgba(255,250,215,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, -4 * k, 13 * k, 11 * k, 0, 0, TAU);
        ctx.fill();
        for (let i = 0; i < s.lights; i++) lamp(-5 * k + (i * 9.8 * k) / s.lights, -3.2 * k, Math.max(0.7, k * 0.42), 'rgba(255,253,230,1)');
        // 물에 비친 불빛: 등마다 아래로 흔들리며 흐려지는 가는 빛줄기 (네모 상자처럼 보이지 않게)
        for (let i = 0; i < s.lights; i++) {
          const lx = -5 * k + (i * 9.8 * k) / s.lights;
          for (let j = 0; j < 5; j++) {
            const y = 0.3 * k + j * 0.9 * k;
            const sway = Math.sin(now / 520 + i * 1.7 + j * 1.3 + s.seed) * 0.5 * k;
            const w = k * (0.55 - j * 0.07);
            ctx.fillStyle = `rgba(255,245,200,${(0.32 * (1 - j / 5)).toFixed(3)})`;
            ctx.beginPath();
            ctx.ellipse(lx + sway, y, Math.max(0.6, w), Math.max(0.3, k * 0.16), 0, 0, TAU);
            ctx.fill();
          }
        }
      }
    } else if (s.kind === 'yacht') {
      // 고급 세일링 요트: 날렵한 흰 선체(남색 띠·티크 갑판), 낮은 선실 창, 높은 돛대와 붐,
      // 살대가 든 큰 주돛 + 둥글게 부푼 앞돛, 가는 줄(지삭), 돛대 꼭대기 깃발. 수평 유지(기울지 않음)
      const luff = Math.sin(now / 900 + s.seed) * 0.25 * k; // 돛이 바람에 살짝 숨 쉬듯 부풂
      const mastX = -0.6 * k;
      const mastTop = -19 * k;
      const deckY = -1.7 * k;
      // 물에 비친 그림자
      ctx.fillStyle = night ? 'rgba(0,0,0,0.18)' : 'rgba(20,40,70,0.18)';
      ctx.beginPath();
      ctx.ellipse(0, 0.5 * k, 8 * k, 0.6 * k, 0, 0, TAU);
      ctx.fill();
      // 선체: 앞(오른쪽)이 뾰족하고 길게 뻗은 모양, 뒤는 살짝 들린 트랜섬
      const hullPath = () => {
        ctx.beginPath();
        ctx.moveTo(-7.4 * k, deckY);
        ctx.lineTo(7.6 * k, deckY);
        ctx.quadraticCurveTo(9.4 * k, deckY - 0.1 * k, 9.9 * k, deckY - 0.6 * k); // 뱃머리
        ctx.quadraticCurveTo(7.8 * k, 0.2 * k, 5 * k, 0.3 * k);
        ctx.lineTo(-6.2 * k, 0.3 * k);
        ctx.quadraticCurveTo(-7.3 * k, 0.1 * k, -7.6 * k, deckY + 0.1 * k); // 트랜섬
        ctx.closePath();
      };
      const hg = ctx.createLinearGradient(0, deckY, 0, 0.3 * k);
      hg.addColorStop(0, night ? '#2b2f3a' : '#ffffff');
      hg.addColorStop(1, night ? '#1d2029' : '#dfe4ea');
      ctx.fillStyle = hg;
      hullPath();
      ctx.fill();
      ctx.save();
      hullPath();
      ctx.clip();
      ctx.fillStyle = night ? '#141824' : '#1f3a63'; // 남색 띠
      ctx.fillRect(-9 * k, -0.6 * k, 20 * k, 0.5 * k);
      ctx.fillStyle = night ? '#3a2a20' : '#c8453e'; // 물 닿는 곳 빨간 칠
      ctx.fillRect(-9 * k, 0, 20 * k, 0.5 * k);
      ctx.restore();
      ctx.strokeStyle = night ? 'rgba(255,255,255,0.08)' : 'rgba(40,50,70,0.35)';
      ctx.lineWidth = Math.max(0.5, k * 0.08);
      hullPath();
      ctx.stroke();
      // 티크 갑판 줄과 난간
      ctx.fillStyle = night ? '#3a2f26' : '#b7865a';
      ctx.fillRect(-7.2 * k, deckY - 0.22 * k, 14.6 * k, 0.24 * k);
      ctx.strokeStyle = night ? 'rgba(200,200,210,0.25)' : 'rgba(150,155,165,0.9)';
      ctx.lineWidth = Math.max(0.4, k * 0.06);
      ctx.beginPath();
      ctx.moveTo(-7 * k, deckY - 0.9 * k);
      ctx.lineTo(7.4 * k, deckY - 0.9 * k);
      for (let x = -6.6; x <= 7; x += 1.6) {
        ctx.moveTo(x * k, deckY - 0.9 * k);
        ctx.lineTo(x * k, deckY - 0.2 * k);
      }
      ctx.stroke();
      // 낮은 선실 + 길쭉한 창
      ctx.fillStyle = night ? '#262a35' : '#f6f7f8';
      ctx.beginPath();
      ctx.moveTo(-4.4 * k, deckY - 0.2 * k);
      ctx.lineTo(-3.8 * k, deckY - 1.5 * k);
      ctx.lineTo(2.6 * k, deckY - 1.5 * k);
      ctx.lineTo(3.8 * k, deckY - 0.2 * k);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = night ? 'rgba(255,220,150,0.85)' : '#24334d';
      ctx.beginPath();
      ctx.moveTo(-3.4 * k, deckY - 0.75 * k);
      ctx.lineTo(-3.1 * k, deckY - 1.15 * k);
      ctx.lineTo(2.2 * k, deckY - 1.15 * k);
      ctx.lineTo(2.9 * k, deckY - 0.75 * k);
      ctx.closePath();
      ctx.fill();
      // 돛대와 붐
      ctx.strokeStyle = night ? '#6b6f7a' : '#8c9099';
      ctx.lineWidth = Math.max(0.6, k * 0.16);
      ctx.beginPath();
      ctx.moveTo(mastX, deckY - 1.5 * k);
      ctx.lineTo(mastX, mastTop);
      ctx.stroke();
      ctx.lineWidth = Math.max(0.5, k * 0.13);
      ctx.beginPath();
      ctx.moveTo(mastX, deckY - 2.6 * k);
      ctx.lineTo(-7 * k, deckY - 2.3 * k);
      ctx.stroke();
      // 주돛: 살짝 부푼 곡선 + 살대 + 위에서 아래로 그늘
      {
        const sg = ctx.createLinearGradient(mastX, 0, -7 * k, 0);
        sg.addColorStop(0, night ? 'rgba(200,205,215,0.55)' : '#ffffff');
        sg.addColorStop(1, night ? 'rgba(160,165,180,0.45)' : '#e6e9ee');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.moveTo(mastX - 0.1 * k, mastTop + 0.6 * k);
        ctx.quadraticCurveTo(-5.2 * k - luff, -10 * k, -6.8 * k, deckY - 2.6 * k);
        ctx.lineTo(mastX - 0.1 * k, deckY - 2.8 * k);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = night ? 'rgba(255,255,255,0.15)' : 'rgba(150,160,175,0.6)';
        ctx.lineWidth = Math.max(0.4, k * 0.06);
        for (let b = 1; b <= 4; b++) {
          const yb = mastTop + (deckY - 2.8 * k - mastTop) * (b / 5);
          const span = (b / 5) * 5.6 * k;
          ctx.beginPath();
          ctx.moveTo(mastX - 0.2 * k, yb);
          ctx.lineTo(mastX - span, yb + 0.25 * k);
          ctx.stroke();
        }
        // 앞돛(지브): 둥글게 부푼 삼각, 살짝 주황빛 줄
        ctx.fillStyle = night ? 'rgba(190,195,205,0.5)' : '#fbfbfc';
        ctx.beginPath();
        ctx.moveTo(mastX + 0.25 * k, mastTop + 2.4 * k);
        ctx.quadraticCurveTo(5.4 * k + luff, -8 * k, 8.6 * k, deckY - 0.5 * k);
        ctx.lineTo(mastX + 0.3 * k, deckY - 1.6 * k);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = night ? 'rgba(255,170,120,0.3)' : '#f08a5d';
        ctx.lineWidth = Math.max(0.5, k * 0.12);
        ctx.beginPath();
        ctx.moveTo(mastX + 0.3 * k, deckY - 1.6 * k);
        ctx.lineTo(8.6 * k, deckY - 0.5 * k);
        ctx.stroke();
      }
      // 줄(앞지삭·뒷지삭)
      ctx.strokeStyle = night ? 'rgba(200,200,210,0.2)' : 'rgba(110,115,125,0.7)';
      ctx.lineWidth = Math.max(0.35, k * 0.05);
      ctx.beginPath();
      ctx.moveTo(mastX, mastTop);
      ctx.lineTo(9.6 * k, deckY - 0.5 * k);
      ctx.moveTo(mastX, mastTop);
      ctx.lineTo(-7.3 * k, deckY - 0.1 * k);
      ctx.stroke();
      // 돛대 꼭대기 깃발 (바람에 펄럭)
      const fl = Math.sin(now / 260 + s.seed) * 0.25 * k;
      ctx.fillStyle = night ? 'rgba(200,80,80,0.5)' : '#c8453e';
      ctx.beginPath();
      ctx.moveTo(mastX, mastTop);
      ctx.quadraticCurveTo(mastX - 1 * k, mastTop + 0.2 * k + fl, mastX - 2 * k, mastTop + 0.35 * k);
      ctx.lineTo(mastX, mastTop + 0.8 * k);
      ctx.closePath();
      ctx.fill();
      if (night) {
        lamp(mastX, mastTop - 0.2 * k, Math.max(0.6, k * 0.25), 'rgba(255,255,255,0.95)'); // 돛대 등
        lamp(9.2 * k, deckY - 0.4 * k, Math.max(0.5, k * 0.2), 'rgba(120,255,160,0.9)');
      }
    } else if (s.kind === 'ski') {
      // 수상스키: 날렵한 스피드보트(흰 선체·빨강/남색 줄무늬·앞유리·운전자·스키 기둥·선외기) +
      // 살짝 처진 견인줄 + 구명조끼 입고 무릎 굽혀 뒤로 기댄 스키어 + 스키 뒤로 솟는 물보라 꼬리
      const bob = Math.sin(now / 260 + s.seed) * 0.12 * k;
      // --- 보트 뒤 하얀 항적 ---
      for (let i = 0; i < 9; i++) {
        const u = i / 8;
        const wx2 = -4.6 * k - u * 9 * k;
        ctx.fillStyle = `rgba(255,255,255,${(0.75 * (1 - u * 0.8)).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(wx2, 0.1 * k + u * 0.3 * k, (1.1 + u * 1.4) * k, (0.32 + u * 0.18) * k, 0, 0, TAU);
        ctx.fill();
      }
      // 선외기 물보라 (뒤에서 퐁퐁)
      for (let i = 0; i < 6; i++) {
        const a = ((now / 340 + i / 6 + s.seed) % 1);
        ctx.fillStyle = `rgba(255,255,255,${(0.8 * (1 - a)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(-5 * k - a * 1.6 * k, -Math.sin(a * Math.PI) * 1.2 * k, Math.max(0.5, k * (0.28 - a * 0.12)), 0, TAU);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(0, bob);
      // --- 선체: 들린 뱃머리, 뒤는 각진 트랜섬 ---
      const hull = () => {
        ctx.beginPath();
        ctx.moveTo(-4.6 * k, -1.7 * k);
        ctx.lineTo(3.6 * k, -1.7 * k);
        ctx.quadraticCurveTo(5.4 * k, -1.8 * k, 5.9 * k, -2.4 * k);
        ctx.quadraticCurveTo(4.6 * k, -0.2 * k, 2.6 * k, 0);
        ctx.lineTo(-4.3 * k, 0);
        ctx.closePath();
      };
      const hg = ctx.createLinearGradient(0, -1.8 * k, 0, 0);
      hg.addColorStop(0, '#ffffff');
      hg.addColorStop(1, '#d9dee4');
      ctx.fillStyle = hg;
      hull();
      ctx.fill();
      ctx.save();
      hull();
      ctx.clip();
      ctx.fillStyle = '#c8453e';
      ctx.beginPath(); // 빨강 줄무늬 (앞으로 갈수록 가늘게)
      ctx.moveTo(-4.6 * k, -1.15 * k);
      ctx.lineTo(4.8 * k, -1.55 * k);
      ctx.lineTo(4.8 * k, -1.35 * k);
      ctx.lineTo(-4.6 * k, -0.75 * k);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1f3a63';
      ctx.beginPath(); // 남색 줄무늬
      ctx.moveTo(-4.6 * k, -0.65 * k);
      ctx.lineTo(4.4 * k, -1.25 * k);
      ctx.lineTo(4.4 * k, -1.12 * k);
      ctx.lineTo(-4.6 * k, -0.45 * k);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(40,50,70,0.4)';
      ctx.lineWidth = Math.max(0.5, k * 0.08);
      hull();
      ctx.stroke();
      // 은색 난간
      ctx.strokeStyle = '#b8bec6';
      ctx.lineWidth = Math.max(0.5, k * 0.1);
      ctx.beginPath();
      ctx.moveTo(-4.2 * k, -2.1 * k);
      ctx.lineTo(3.4 * k, -2.1 * k);
      ctx.stroke();
      // 운전자 (모자) + 앞유리
      ctx.fillStyle = '#f2c9a6';
      ctx.beginPath();
      ctx.arc(0.2 * k, -2.9 * k, 0.48 * k, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1f3a63';
      ctx.beginPath();
      ctx.arc(0.2 * k, -3.05 * k, 0.5 * k, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(0.2 * k, -3.12 * k, 0.75 * k, 0.16 * k); // 모자 챙
      ctx.fillStyle = '#e46f86';
      ctx.fillRect(-0.3 * k, -2.5 * k, 1 * k, 0.8 * k); // 몸
      const wg = ctx.createLinearGradient(1.2 * k, -3.2 * k, 2.6 * k, -1.7 * k);
      wg.addColorStop(0, 'rgba(160,200,230,0.9)');
      wg.addColorStop(1, 'rgba(70,110,150,0.85)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(1.2 * k, -1.75 * k);
      ctx.lineTo(1.7 * k, -3.0 * k);
      ctx.lineTo(2.1 * k, -3.0 * k);
      ctx.lineTo(2.9 * k, -1.75 * k);
      ctx.closePath();
      ctx.fill();
      // 스키 기둥(견인줄 거는 곳)
      ctx.strokeStyle = '#8c9099';
      ctx.lineWidth = Math.max(0.6, k * 0.16);
      ctx.beginPath();
      ctx.moveTo(-1.6 * k, -1.7 * k);
      ctx.lineTo(-1.6 * k, -3.3 * k);
      ctx.stroke();
      // 선외기
      ctx.fillStyle = '#2b2b33';
      ctx.beginPath();
      ctx.moveTo(-4.4 * k, -2.5 * k);
      ctx.lineTo(-5.3 * k, -2.5 * k);
      ctx.lineTo(-5.2 * k, -0.3 * k);
      ctx.lineTo(-4.6 * k, -0.3 * k);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c8453e';
      ctx.fillRect(-5.3 * k, -2.5 * k, 0.9 * k, 0.35 * k);
      ctx.restore();
      // --- 견인줄 (살짝 처짐, 출렁) ---
      const sx = -17 * k; // 스키어 자리
      const lean = Math.sin(now / 520 + s.seed) * 0.35;
      const hx = sx + 1.6 * k;
      const hy = -2.9 * k + lean * 0.3 * k;
      ctx.strokeStyle = 'rgba(70,70,80,0.75)';
      ctx.lineWidth = Math.max(0.4, k * 0.08);
      ctx.beginPath();
      ctx.moveTo(-1.6 * k, -3.3 * k + bob);
      ctx.quadraticCurveTo((-1.6 * k + hx) / 2, -2.4 * k + Math.sin(now / 300) * 0.2 * k, hx, hy);
      ctx.stroke();
      // --- 스키 뒤 물보라 꼬리 (위로 솟았다 흩어짐) ---
      for (let i = 0; i < 22; i++) {
        const a = ((now / 520 + i / 22 + s.seed * 0.3) % 1);
        const px = sx - 1.2 * k - a * 4.5 * k;
        const py = -0.2 * k - Math.sin(a * Math.PI) * (3.2 + (i % 3) * 0.7) * k; // 물보라 꼬리를 더 높게
        ctx.fillStyle = `rgba(255,255,255,${(0.85 * (1 - a)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(0.5, k * (0.32 - a * 0.14)), 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.ellipse(sx - 0.6 * k, 0.05 * k, 2.6 * k, 0.4 * k, 0, 0, TAU);
      ctx.fill();
      // --- 스키 ---
      ctx.strokeStyle = '#f4c542';
      ctx.lineWidth = Math.max(0.6, k * 0.22);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx - 1.6 * k, -0.15 * k);
      ctx.lineTo(sx + 1.5 * k, -0.25 * k);
      ctx.quadraticCurveTo(sx + 1.9 * k, -0.3 * k, sx + 2 * k, -0.6 * k); // 앞코가 살짝 들림
      ctx.stroke();
      // --- 스키어: 무릎 굽히고 뒤로 기댐, 팔은 손잡이로 쭉 ---
      const hipX = sx - 0.7 * k + lean * 0.2 * k;
      const hipY = -1.5 * k;
      const kneeX = sx + 0.4 * k;
      const kneeY = -1.0 * k;
      const shX = sx - 0.3 * k + lean * 0.4 * k;
      const shY = -2.9 * k;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#2b3550'; // 다리 (수트)
      ctx.lineWidth = Math.max(0.7, k * 0.42);
      ctx.beginPath();
      ctx.moveTo(sx - 0.2 * k, -0.3 * k);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(hipX, hipY);
      ctx.stroke();
      ctx.strokeStyle = '#f08a5d'; // 몸통 (주황 구명조끼)
      ctx.lineWidth = Math.max(0.8, k * 0.75);
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(shX, shY);
      ctx.stroke();
      ctx.strokeStyle = '#f2c9a6'; // 팔
      ctx.lineWidth = Math.max(0.5, k * 0.24);
      ctx.beginPath();
      ctx.moveTo(shX + 0.1 * k, shY + 0.2 * k);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.strokeStyle = '#3a3d47'; // 손잡이
      ctx.lineWidth = Math.max(0.5, k * 0.16);
      ctx.beginPath();
      ctx.moveTo(hx, hy - 0.35 * k);
      ctx.lineTo(hx, hy + 0.35 * k);
      ctx.stroke();
      ctx.fillStyle = '#f2c9a6'; // 머리 + 헬멧
      ctx.beginPath();
      ctx.arc(shX - 0.15 * k, shY - 0.6 * k, 0.5 * k, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(shX - 0.2 * k, shY - 0.7 * k, 0.52 * k, Math.PI * 0.95, Math.PI * 2.05);
      ctx.fill();

    }
  }

  // 정동진 바다 암초 (자리 고정, 지형이라 움직이지 않음). 해 기둥 한가운데는 비워 둠
  reefsFor(place) {
    if (place !== 'east') return [];
    if (!this.reefs) {
      this.reefs = [
        { fx: 0.12, depth: 0.45, size: 1.7, w: 3.2, h: 3.4, seed: 1 },
        { fx: 0.22, depth: 0.5, size: 0.9, w: 2.4, h: 2, seed: 2 },
        { fx: 0.82, depth: 0.32, size: 1.4, w: 2.8, h: 3, seed: 3 },
        { fx: 0.9, depth: 0.64, size: 1.8, w: 3.6, h: 3.6, seed: 4 },
        { fx: 0.68, depth: 0.2, size: 1.0, w: 2.4, h: 2.2, seed: 5 },
      ];
    }
    return this.reefs;
  }

  // 암초: 울퉁불퉁한 바위 + 윗면 빛 + 바닷말 자국 + 가끔 파도가 부딪혀 하얗게 부서짐
  drawReef(ctx, r, x, y, k, env, now) {
    const night = env.night;
    const w = r.w * k;
    const h = r.h * k;
    ctx.save();
    ctx.translate(x, y);
    // 물에 잠긴 아랫부분 그림자
    ctx.fillStyle = night ? 'rgba(0,0,0,0.25)' : 'rgba(10,30,50,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 0.3 * k, w * 1.15, 0.7 * k, 0, 0, TAU);
    ctx.fill();
    // 바위 몸통 (자리마다 다른 모양, 고정)
    const pts = [];
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const bump = 0.75 + 0.25 * Math.sin(u * 7 + r.seed * 3) + 0.12 * Math.sin(u * 17 + r.seed);
      pts.push([-w + u * 2 * w, -(Math.sin(u * Math.PI) ** 0.8) * h * bump]);
    }
    const g = ctx.createLinearGradient(0, -h, 0, 0);
    g.addColorStop(0, night ? '#2a2b33' : '#7d7a80');
    g.addColorStop(0.6, night ? '#1d1e25' : '#57545d');
    g.addColorStop(1, night ? '#15161c' : '#3d3b44');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w, 0.2 * k);
    for (const [px, py] of pts) ctx.lineTo(px, py);
    ctx.lineTo(w, 0.2 * k);
    ctx.closePath();
    ctx.fill();
    // 윗면 빛 (해 쪽)
    ctx.strokeStyle = night ? 'rgba(200,210,230,0.12)' : 'rgba(255,240,220,0.45)';
    ctx.lineWidth = Math.max(0.6, k * 0.25);
    ctx.beginPath();
    pts.slice(1, -2).forEach(([px, py], i) => (i ? ctx.lineTo(px, py + 0.3 * k) : ctx.moveTo(px, py + 0.3 * k)));
    ctx.stroke();
    // 물 닿는 곳 바닷말·젖은 자국
    ctx.fillStyle = night ? 'rgba(20,30,25,0.6)' : 'rgba(55,70,50,0.55)';
    ctx.fillRect(-w * 0.95, -0.7 * k, w * 1.9, 0.8 * k);
    // 파도가 부딪혀 하얗게 부서짐 (바위마다 박자 다르게, 은은하게)
    const per = 5200 + r.seed * 700;
    const a = ((now + r.seed * 1300) % per) / per;
    if (a < 0.35) {
      const q = a / 0.35;
      const al = Math.sin(q * Math.PI) * (night ? 0.35 : 0.8);
      ctx.fillStyle = `rgba(255,255,255,${al.toFixed(3)})`;
      for (let i = 0; i < 7; i++) {
        const side = i % 2 ? 1 : -1;
        const px = side * w * (0.7 + 0.3 * ((i * 37) % 10) / 10) + side * q * k * 1.5;
        const py = -q * h * (0.4 + 0.15 * (i % 3)) + q * q * h * 0.5;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(0.6, k * (0.35 - q * 0.15)), 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = `rgba(255,255,255,${(al * 0.7).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.6, k * 0.2);
      ctx.beginPath();
      ctx.ellipse(0, 0.2 * k, w * (1.05 + q * 0.4), k * (0.4 + q * 0.5), 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 연기: 굴뚝에서 몽글몽글 올라가 뒤로 흘러가며 옅어짐. 고깃배는 '통통' 박자(두 번 퐁퐁, 잠깐 쉼)
  drawPuffs(ctx, s, x, y, k, now, alpha, kind) {
    const gap = kind === 'fish' ? 1300 : 900;
    const life = kind === 'fish' ? 2600 : 4200;
    const phase = s.seed * 97;
    for (let i = 0; i < 6; i++) {
      // 고깃배: 한 박자에 두 번 (0ms, 260ms)
      const base = Math.floor((now + phase) / gap) - Math.floor(i / 2);
      const born = base * gap - phase + (kind === 'fish' && i % 2 ? 260 : 0);
      const a = (now - born) / life;
      if (a < 0 || a > 1) continue;
      // 배가 앞으로 가니 연기는 뒤로 + 바람 부는 쪽으로 눕고, 바람이 셀수록 낮게 깔림
      const c = this.cond || { wind: 3, windDir: 1 };
      const push = clamp(c.wind / 8, 0, 1.6) * c.windDir * s.dir;
      const px = x - a * k * (kind === 'fish' ? 5 : 7) + a * a * k * 6 * push;
      const py = y - a * k * (kind === 'fish' ? 4.5 : 5) * (1 - clamp(c.wind / 16) * 0.6);
      const r = k * (kind === 'fish' ? 0.5 + a * 1.4 : 0.7 + a * 2.2);
      ctx.fillStyle = `rgba(${kind === 'fish' ? '90,90,96' : '210,210,215'},${(alpha * (1 - a) * (a < 0.1 ? a / 0.1 : 1)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      ctx.fill();
    }
  }

  // 프로펠러 물보라: 뒤꽁무니에서 하얀 물방울이 퐁퐁 튀어 오름
  drawChurn(ctx, s, x, y, k, now, alpha) {
    for (let i = 0; i < 7; i++) {
      const per = 520 + i * 37;
      const a = ((now + s.seed * 50 + i * 131) % per) / per;
      const px = x - a * k * 2.2 - (i % 3) * 0.4 * k;
      const py = y - Math.sin(a * Math.PI) * k * (0.8 + (i % 3) * 0.35);
      ctx.fillStyle = `rgba(255,255,255,${(alpha * (1 - a)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.5, k * (0.32 - a * 0.15)), 0, TAU);
      ctx.fill();
    }
    // 하얗게 부서지는 물
    ctx.fillStyle = `rgba(255,255,255,${(alpha * 0.55).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x - k * 0.8, y + 0.3 * k, k * 1.6, k * 0.35, 0, 0, TAU);
    ctx.fill();
  }

  // 항적: 배 뒤로 길게 남는 하얀 물결 줄 (뒤로 갈수록 옅고 넓게)
  drawWake(ctx, s, k, env, now) {
    const len = { cruise: 26, fishing: 14, yacht: 13, ski: 0 }[s.kind] * k;
    if (!len) return;
    const stern = { cruise: -15, fishing: -5.5, yacht: -7.4 }[s.kind] * k;
    const a0 = (env.night ? 0.18 : 0.5) * (s.kind === 'yacht' ? 0.7 : 1) * (1 - (env.cond ? env.cond.sea : 0) * 0.5); // 파도가 높으면 항적이 금방 부서짐
    for (let j = 0; j < 2; j++) {
      ctx.strokeStyle = `rgba(255,255,255,${(a0 * (j ? 0.5 : 1)).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.6, k * (j ? 0.25 : 0.4));
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        const x = stern - u * len;
        const y = 0.3 * k + u * k * (j ? 1.4 : 0.6) + Math.sin(u * 9 - now / 400 + s.seed) * k * 0.15 * u;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // 뒤로 갈수록 흩어지는 거품 점
    for (let i = 0; i < 8; i++) {
      const u = ((i * 0.13 + now / 9000 + s.seed) % 1);
      ctx.fillStyle = `rgba(255,255,255,${(a0 * 0.8 * (1 - u)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(stern - u * len, 0.4 * k + u * k * (i % 2 ? 1.2 : 0.5), Math.max(0.5, k * 0.25 * (1 - u * 0.5)), 0, TAU);
      ctx.fill();
    }
  }

  // ---------- 바다 친구 그림 (오른쪽을 향함, 몸 가운데가 0,0) ----------
  drawFish(ctx, kind, k, env) {
    if (kind === 'dolphin') {
      ctx.fillStyle = env.dim ? '#5b6676' : '#7d8ea3';
      ctx.beginPath();
      ctx.moveTo(-5 * k, 0);
      ctx.quadraticCurveTo(-1 * k, -2.2 * k, 4 * k, -0.4 * k);
      ctx.lineTo(5.6 * k, -0.2 * k); // 주둥이
      ctx.lineTo(4 * k, 0.4 * k);
      ctx.quadraticCurveTo(-1 * k, 1.5 * k, -5 * k, 0.3 * k);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath(); // 등지느러미
      ctx.moveTo(-0.5 * k, -1.4 * k);
      ctx.lineTo(-1.8 * k, -3 * k);
      ctx.lineTo(-2 * k, -1.2 * k);
      ctx.fill();
      ctx.beginPath(); // 꼬리
      ctx.moveTo(-4.8 * k, 0.1 * k);
      ctx.lineTo(-6.6 * k, -1.2 * k);
      ctx.lineTo(-6 * k, 0.2 * k);
      ctx.lineTo(-6.6 * k, 1.4 * k);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(235,240,245,0.75)'; // 밝은 배
      ctx.beginPath();
      ctx.ellipse(1 * k, 0.5 * k, 3 * k, 0.45 * k, -0.05, 0, TAU);
      ctx.fill();
    } else if (kind === 'tuna') {
      const g = ctx.createLinearGradient(0, -1.6 * k, 0, 1.4 * k);
      g.addColorStop(0, '#2c3f66');
      g.addColorStop(0.5, '#8aa0bd');
      g.addColorStop(1, '#e6ecf2');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(4.5 * k, 0);
      ctx.quadraticCurveTo(1 * k, -2 * k, -3.5 * k, -0.3 * k);
      ctx.lineTo(-3.5 * k, 0.3 * k);
      ctx.quadraticCurveTo(1 * k, 1.8 * k, 4.5 * k, 0);
      ctx.fill();
      ctx.fillStyle = '#2c3f66';
      ctx.beginPath(); // 초승달 꼬리
      ctx.moveTo(-3.4 * k, 0);
      ctx.lineTo(-5.2 * k, -1.8 * k);
      ctx.quadraticCurveTo(-4.6 * k, 0, -5.2 * k, 1.8 * k);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f4c542'; // 작은 노란 토막지느러미
      for (let i = 0; i < 4; i++) ctx.fillRect(-1 * k - i * 0.6 * k, -0.95 * k + i * 0.12 * k, 0.3 * k, 0.3 * k);
    } else {
      // 작은 물고기: 반짝이는 은빛 한 점
      ctx.fillStyle = '#e9f1f7';
      ctx.beginPath();
      ctx.ellipse(0, 0, 1.4 * k, 0.45 * k, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-1.2 * k, 0);
      ctx.lineTo(-2.1 * k, -0.6 * k);
      ctx.lineTo(-2.1 * k, 0.6 * k);
      ctx.closePath();
      ctx.fill();
    }
  }
}
