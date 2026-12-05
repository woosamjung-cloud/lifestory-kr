// 대합실 광고판 그림: 정동진(해돋이) · 정서진(해넘이) · 간절곶(새해 첫 해돋이)
// 대문 포스터처럼 세밀하게 직접 그린 원작 그림 (캔버스).
// 구조물(역·기차·종·등대 몸체)은 고정, 자연(별·물결·빛·갈매기·파도·등대 불빛)만 살짝 움직임.
// 화면에 보이는 광고판 하나만 움직이고, 나머지는 멈춘 그림 (배터리 절약).

const TAU = Math.PI * 2;

export function startAds() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const items = [...document.querySelectorAll('.ad-art')].map((c) => ({ c, kind: c.dataset.kind, W: 0, H: 0, ctx: c.getContext('2d'), S: null }));
  let cur = null;
  let raf = 0;

  function size(it) {
    const W = it.c.clientWidth;
    const H = it.c.clientHeight;
    if (!W || !H) return false;
    if (W === it.W && H === it.H) return true;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    it.W = W;
    it.H = H;
    it.c.width = Math.round(W * dpr);
    it.c.height = Math.round(H * dpr);
    it.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    it.S = makeState(it.kind);
    draw(it, 0);
    return true;
  }
  function draw(it, t) {
    const f = SCENES[it.kind];
    if (f) f(it.ctx, it.W, it.H, t, it.S);
  }
  function frame(t) {
    raf = 0;
    if (!cur) return;
    draw(cur, t);
    if (!reduce) raf = requestAnimationFrame(frame);
  }
  return {
    // 보이는 광고판 (kind 또는 null): 그것만 움직임
    show(kind) {
      items.forEach(size);
      cur = items.find((it) => it.kind === kind && it.W) || null;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (cur) raf = requestAnimationFrame(frame);
    },
    resize() {
      items.forEach(size);
    },
  };
}

// ---------- 공통 도구 ----------
function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function makeState(kind) {
  const rnd = seeded({ east: 7, west: 11, gan: 23 }[kind] || 3);
  return {
    rnd,
    stars: Array.from({ length: 110 }, () => ({ x: rnd(), y: rnd() ** 1.7, s: 0.4 + rnd() * 1.1, p: rnd() * TAU })),
    glints: Array.from({ length: 140 }, () => ({ k: rnd(), o: rnd() * 2 - 1, w: rnd(), p: rnd() * TAU })),
    foam: Array.from({ length: 60 }, () => ({ x: rnd(), y: rnd(), r: rnd(), p: rnd() * TAU })),
  };
}

function skyGrad(ctx, W, hz, stops) {
  const g = ctx.createLinearGradient(0, 0, 0, hz);
  stops.forEach(([p, c]) => g.addColorStop(p, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, hz + 1);
}

function stars(ctx, W, hz, t, S, fade) {
  for (const s of S.stars) {
    const y = s.y * hz * fade;
    const a = (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t / 800 + s.p))) * (1 - s.y) * 0.9;
    if (a < 0.03) continue;
    ctx.fillStyle = `rgba(255,248,230,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(s.x * W, y, s.s, 0, TAU);
    ctx.fill();
  }
}

// 해: 넓은 빛무리 + 빛줄기 + 코로나 + 원반 (수평선 아래는 잘림)
function sunDisk(ctx, W, hz, x, y, r, t, warm) {
  const halo = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 9);
  halo.addColorStop(0, warm ? 'rgba(255,214,150,0.7)' : 'rgba(255,170,110,0.75)');
  halo.addColorStop(0.3, warm ? 'rgba(255,160,120,0.28)' : 'rgba(255,120,90,0.3)');
  halo.addColorStop(1, 'rgba(255,140,110,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, hz);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, hz);
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  const rays = 14;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI + Math.PI + Math.sin(t / 9000) * 0.08;
    const w = 0.035 + (i % 3) * 0.015;
    const len = r * (7 + (i % 4) * 2);
    const g = ctx.createRadialGradient(x, y, r, x, y, len);
    g.addColorStop(0, `rgba(255,225,170,${(0.13 + 0.05 * Math.sin(t / 1400 + i)).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,225,170,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, len, a - w, a + w);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  const corona = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.8);
  corona.addColorStop(0, 'rgba(255,240,200,0.8)');
  corona.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.8, 0, TAU);
  ctx.fill();
  const disk = ctx.createLinearGradient(0, y - r, 0, y + r);
  disk.addColorStop(0, '#fff6d6');
  disk.addColorStop(1, warm ? '#ffbe6a' : '#ff9a56');
  ctx.fillStyle = disk;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// 수채화 구름: 위는 보랏빛 그늘, 아래(해 쪽)는 노을빛. 아주 천천히 흐름
function cloud(ctx, x, y, w, t, top, lit) {
  const dx = Math.sin(t / 20000 + x) * w * 0.04;
  const puffs = [[-0.42, 0.04, 0.32, 0.12], [-0.12, -0.03, 0.4, 0.16], [0.2, 0.0, 0.36, 0.13], [0.45, 0.05, 0.25, 0.09], [0, 0.06, 0.62, 0.08]];
  const g = ctx.createLinearGradient(0, y - w * 0.2, 0, y + w * 0.12);
  g.addColorStop(0, top);
  g.addColorStop(1, lit);
  ctx.fillStyle = g;
  ctx.beginPath();
  for (const [px, py, rx, ry] of puffs) {
    ctx.moveTo(x + dx + px * w + rx * w, y + py * w);
    ctx.ellipse(x + dx + px * w, y + py * w, rx * w, ry * w, 0, 0, TAU);
  }
  ctx.fill();
  ctx.strokeStyle = lit.replace(/[\d.]+\)$/, '0.55)');
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(x + dx, y + 0.06 * w, 0.6 * w, 0.075 * w, 0, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}

// 바다: 그라데이션 + 일렁이는 물결선 + 해 아래 반짝이는 빛 길
function seaWater(ctx, W, H, hz, t, S, top, mid, bottom, sx, glintColor) {
  const g = ctx.createLinearGradient(0, hz, 0, H);
  g.addColorStop(0, top);
  g.addColorStop(0.35, mid);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, hz, W, H - hz);
  const hl = ctx.createLinearGradient(0, hz, 0, hz + 6);
  hl.addColorStop(0, 'rgba(255,220,180,0.45)');
  hl.addColorStop(1, 'rgba(255,220,180,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(0, hz, W, 6);
  ctx.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    const k = (i + 1) / 16;
    const y = hz + k * k * (H - hz);
    ctx.strokeStyle = `rgba(255,235,220,${(0.06 + k * 0.08).toFixed(3)})`;
    ctx.beginPath();
    const amp = 0.6 + k * 2.2;
    const ph = t / (1600 - k * 600) + i * 1.3;
    for (let x = 0; x <= W; x += 6) ctx.lineTo(x, y + Math.sin(x / (14 + k * 30) + ph) * amp);
    ctx.stroke();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of S.glints) {
    const y = hz + 2 + p.k * p.k * (H - hz) * 0.9;
    const spread = 4 + (y - hz) * 0.55;
    const x = sx + p.o * spread + Math.sin(t / 900 + p.p) * 3;
    const tw = 0.5 + 0.5 * Math.sin(t / 380 + p.p * 3);
    const w = (2 + p.w * (6 + (y - hz) * 0.14)) * (0.6 + tw * 0.6);
    const a = (0.25 + 0.6 * tw) * (1 - Math.abs(p.o) * 0.6);
    ctx.fillStyle = glintColor.replace('A', a.toFixed(3));
    ctx.fillRect(x - w / 2, y, w, 1 + (y - hz) * 0.012);
  }
  ctx.restore();
}

// 갈매기: 날갯짓하며 제자리 근처를 천천히 맴돔
function gull(ctx, x, y, s, t, ph, color = 'rgba(255,246,232,0.9)') {
  const f = Math.sin(t / 260 + ph);
  const yy = y + Math.sin(t / 2400 + ph) * s * 1.2;
  const xx = x + Math.cos(t / 3100 + ph) * s * 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, s * 0.22);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(xx - s, yy - f * s * 0.5);
  ctx.quadraticCurveTo(xx - s * 0.45, yy - s * 0.5 - f * s * 0.2, xx, yy);
  ctx.quadraticCurveTo(xx + s * 0.45, yy - s * 0.5 - f * s * 0.2, xx + s, yy - f * s * 0.5);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

function person(ctx, x, base, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, base - h + h * 0.13, h * 0.13, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - h * 0.16, base);
  ctx.lineTo(x - h * 0.14, base - h * 0.72);
  ctx.quadraticCurveTo(x, base - h * 0.8, x + h * 0.14, base - h * 0.72);
  ctx.lineTo(x + h * 0.16, base);
  ctx.fill();
}
// 두 사람이 이불 하나를 같이 덮고 앉아 있음 (조각 무늬, 해 쪽 테두리 빛)
function blanketPair(ctx, x, base, h, rim) {
  ctx.fillStyle = '#1c1426';
  for (const dx of [-0.2, 0.2]) {
    ctx.beginPath();
    ctx.arc(x + dx * h, base - h * 0.86, h * 0.14, 0, TAU);
    ctx.fill();
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - h * 0.5, base);
  ctx.quadraticCurveTo(x - h * 0.5, base - h * 0.78, x, base - h * 0.76);
  ctx.quadraticCurveTo(x + h * 0.5, base - h * 0.78, x + h * 0.5, base);
  ctx.closePath();
  ctx.clip();
  const cols = ['#9a5a78', '#6a4a7a', '#b0707a', '#5a4070'];
  const q = h * 0.2;
  let k = 0;
  for (let yy = base - h; yy < base; yy += q) for (let xx = x - h * 0.6; xx < x + h * 0.6; xx += q) {
    ctx.fillStyle = cols[k++ % 4];
    ctx.fillRect(xx, yy, q - 0.5, q - 0.5);
  }
  ctx.restore();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - h * 0.1, base - h * 0.76);
  ctx.quadraticCurveTo(x + h * 0.5, base - h * 0.78, x + h * 0.5, base - h * 0.1);
  ctx.stroke();
}

function lamp(ctx, x, base, h, t, ph) {
  ctx.fillStyle = '#1a1222';
  ctx.fillRect(x - 0.8, base - h, 1.6, h);
  ctx.fillRect(x - 3, base - h - 1, 6, 2);
  const fl = 0.85 + 0.15 * Math.sin(t / 700 + ph);
  const g = ctx.createRadialGradient(x, base - h + 2, 0, x, base - h + 2, h * 0.5);
  g.addColorStop(0, `rgba(255,220,150,${(0.7 * fl).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, base - h + 2, h * 0.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fff1c8';
  ctx.beginPath();
  ctx.arc(x, base - h + 2, 1.6, 0, TAU);
  ctx.fill();
}

// 바닷가 소나무: 휘어진 줄기 + 가지마다 울퉁불퉁한 솔잎 뭉치 (해 쪽 테두리 빛)
function pine(ctx, x, base, h, rim) {
  const dark = '#1a1224';
  ctx.strokeStyle = dark;
  ctx.lineCap = 'round';
  // 줄기: 바다 쪽으로 살짝 휨
  ctx.lineWidth = Math.max(2, h * 0.045);
  ctx.beginPath();
  ctx.moveTo(x, base);
  ctx.bezierCurveTo(x + h * 0.05, base - h * 0.35, x - h * 0.04, base - h * 0.6, x + h * 0.08, base - h * 0.92);
  ctx.stroke();
  // 가지와 솔잎 뭉치 [가지 끝 x, y, 뭉치 크기]
  const clumps = [[0.34, 0.9, 0.17], [-0.1, 0.84, 0.13], [0.3, 0.68, 0.15], [-0.14, 0.58, 0.11], [0.2, 0.48, 0.1]];
  ctx.lineWidth = Math.max(1, h * 0.018);
  for (const [dx, dy] of clumps) {
    const sx = x + h * 0.02 + (dy > 0.8 ? h * 0.05 : 0);
    ctx.beginPath();
    ctx.moveTo(sx, base - h * (dy - 0.06));
    ctx.quadraticCurveTo(x + h * dx * 0.5, base - h * (dy + 0.02), x + h * dx, base - h * dy);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  for (const [dx, dy, sz] of clumps) {
    const cx = x + h * dx;
    const cy = base - h * dy;
    const w = h * sz;
    const blobs = [[-0.7, 0.1, 0.42], [-0.3, -0.2, 0.5], [0.15, -0.25, 0.52], [0.55, -0.05, 0.45], [0.85, 0.15, 0.32], [0.05, 0.12, 0.55]];
    ctx.fillStyle = dark;
    ctx.beginPath();
    for (const [bx, by, br] of blobs) {
      ctx.moveTo(cx + bx * w + br * w, cy + by * w * 0.6);
      ctx.ellipse(cx + bx * w, cy + by * w * 0.6, br * w, br * w * 0.55, 0, 0, TAU);
    }
    ctx.fill();
    // 위·해 쪽 가장자리에 노을빛
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.1;
    for (const [bx, by, br] of blobs) {
      if (by > 0.05) continue;
      ctx.beginPath();
      ctx.ellipse(cx + bx * w, cy + by * w * 0.6, br * w, br * w * 0.55, 0, -0.9 * Math.PI, -0.15 * Math.PI);
      ctx.stroke();
    }
    // 솔잎 결 (짧은 빗금)
    ctx.strokeStyle = 'rgba(255,190,140,0.18)';
    ctx.lineWidth = 0.8;
    for (let k = -3; k <= 3; k++) {
      ctx.beginPath();
      ctx.moveTo(cx + k * w * 0.22, cy - w * 0.12);
      ctx.lineTo(cx + k * w * 0.22 + w * 0.08, cy - w * 0.3);
      ctx.stroke();
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ============ 정동진: 동해 해돋이 · 바다 바로 앞 기차역 · 소나무 · 모래시계 ============
function east(ctx, W, H, t, S) {
  const hz = H * 0.42;
  const sx = W * 0.62;
  const sr = Math.min(W, H) * 0.085;
  skyGrad(ctx, W, hz, [[0, '#0b1236'], [0.38, '#2c2a62'], [0.62, '#7b4a86'], [0.84, '#ee8a74'], [1, '#ffd49c']]);
  stars(ctx, W, hz, t, S, 0.55);
  sunDisk(ctx, W, hz, sx, hz + sr * 0.25, sr, t, true);
  cloud(ctx, W * 0.22, hz * 0.6, W * 0.3, t, 'rgba(90,60,120,0.55)', 'rgba(255,170,140,0.75)');
  cloud(ctx, W * 0.82, hz * 0.5, W * 0.22, t, 'rgba(90,60,120,0.5)', 'rgba(255,180,150,0.7)');
  cloud(ctx, W * 0.5, hz * 0.82, W * 0.36, t, 'rgba(160,90,120,0.45)', 'rgba(255,205,150,0.75)');
  // 먼 산 능선 (왼쪽 해안)
  ctx.fillStyle = '#3a2a55';
  ctx.beginPath();
  ctx.moveTo(0, hz + 1);
  ctx.lineTo(0, hz - H * 0.035);
  ctx.bezierCurveTo(W * 0.08, hz - H * 0.05, W * 0.14, hz - H * 0.02, W * 0.24, hz - H * 0.008);
  ctx.lineTo(W * 0.3, hz + 1);
  ctx.fill();
  seaWater(ctx, W, H, hz, t, S, '#6a4a7c', '#2c3270', '#0e1434', sx, 'rgba(255,214,150,A)');
  // 언덕 위 모래시계 (먼 오른쪽)
  const hx = W * 0.9;
  const hy = hz + H * 0.07;
  const hh = H * 0.07;
  // 해안에 붙은 언덕 (모래사장으로 이어짐, 해 쪽 비탈에 노을빛)
  const hill = new Path2D();
  hill.moveTo(W * 0.6, H * 0.575);
  hill.bezierCurveTo(W * 0.7, H * 0.56, W * 0.74, hy - 2, W * 0.84, hy - 5);
  hill.quadraticCurveTo(W * 0.94, hy - 8, W, hy - 6);
  hill.lineTo(W, H * 0.6);
  hill.closePath();
  const hg = ctx.createLinearGradient(0, hy - 8, 0, H * 0.58);
  hg.addColorStop(0, '#4c3a52');
  hg.addColorStop(1, '#2c2236');
  ctx.fillStyle = hg;
  ctx.fill(hill);
  ctx.strokeStyle = 'rgba(255,180,130,0.6)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(W * 0.62, H * 0.573);
  ctx.bezierCurveTo(W * 0.7, H * 0.56, W * 0.74, hy - 2, W * 0.84, hy - 5);
  ctx.stroke();
  // 언덕 위 작은 나무들
  ctx.fillStyle = '#231a2c';
  for (const k of [0.78, 0.97]) {
    ctx.beginPath();
    ctx.ellipse(W * k, hy - 8, 5, 3.5, 0, 0, TAU);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(hx, hy - 3);
  const ring = ctx.createLinearGradient(-hh * 0.5, 0, hh * 0.5, 0);
  ring.addColorStop(0, '#3a2a40');
  ring.addColorStop(0.3, '#e0a878');
  ring.addColorStop(1, '#3a2a40');
  ctx.strokeStyle = ring;
  ctx.lineWidth = Math.max(2, hh * 0.09);
  ctx.beginPath();
  ctx.arc(0, -hh * 0.5, hh * 0.5, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,236,210,0.5)';
  ctx.beginPath();
  ctx.moveTo(-hh * 0.22, -hh * 0.88);
  ctx.lineTo(hh * 0.22, -hh * 0.88);
  ctx.lineTo(hh * 0.03, -hh * 0.5);
  ctx.lineTo(hh * 0.22, -hh * 0.12);
  ctx.lineTo(-hh * 0.22, -hh * 0.12);
  ctx.lineTo(-hh * 0.03, -hh * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2c46d';
  ctx.beginPath();
  ctx.moveTo(-hh * 0.18, -hh * 0.13);
  ctx.lineTo(hh * 0.18, -hh * 0.13);
  ctx.lineTo(0, -hh * 0.32);
  ctx.fill();
  ctx.fillRect(-0.5, -hh * 0.5, 1, hh * 0.18);
  ctx.restore();
  // 모래사장 (파도가 밀려왔다 빠짐: 젖은 모래 + 거품선)
  const sandY = H * 0.57;
  const sand = ctx.createLinearGradient(0, sandY - 8, 0, H);
  sand.addColorStop(0, '#d9a985');
  sand.addColorStop(1, '#8a5e58');
  ctx.fillStyle = sand;
  ctx.beginPath();
  ctx.moveTo(0, sandY + 4);
  ctx.quadraticCurveTo(W * 0.5, sandY - 8, W, sandY + 2);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.fill();
  const surge = Math.sin(t / 2600) * 0.5 + 0.5;
  ctx.fillStyle = 'rgba(80,60,80,0.28)';
  ctx.beginPath();
  ctx.moveTo(0, sandY + 4);
  ctx.quadraticCurveTo(W * 0.5, sandY - 8, W, sandY + 2);
  ctx.lineTo(W, sandY + 5 + surge * 6);
  ctx.quadraticCurveTo(W * 0.5, sandY - 4 + surge * 6, 0, sandY + 7 + surge * 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,248,236,0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 5) {
    const u = (x - W * 0.5) / (W * 0.5);
    ctx.lineTo(x, sandY + 3 - (1 - u * u) * 5 + surge * 6 + Math.sin(x / 9 + t / 500) * 1.2);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,230,190,0.5)';
  for (const f of S.foam) {
    if (f.r > 0.5) continue;
    ctx.fillRect(f.x * W, sandY + 12 + f.y * H * 0.05, 2, 1);
  }
  // 철길 (자갈·침목·레일, 해 쪽 레일 반사)
  const railY = H * 0.63;
  ctx.fillStyle = '#4e3a44';
  ctx.fillRect(0, railY - 2, W, 12);
  ctx.fillStyle = '#2e2230';
  for (let x = 0; x < W; x += 8) ctx.fillRect(x, railY - 1, 4, 10);
  const rg = ctx.createLinearGradient(0, 0, W, 0);
  rg.addColorStop(0, '#6a5a66');
  rg.addColorStop(sx / W, '#ffd9a8');
  rg.addColorStop(1, '#6a5a66');
  ctx.fillStyle = rg;
  ctx.fillRect(0, railY, W, 1.6);
  ctx.fillRect(0, railY + 6, W, 1.6);
  // 역에 멈춰 선 작은 기차 (오른쪽, 창마다 불빛)
  const tx = W * 0.54;
  const cw = W * 0.26;
  const th = H * 0.045;
  const ty = railY - th - 1;
  for (let i = 0; i < 2; i++) {
    const cx = tx + i * (cw + 3);
    ctx.fillStyle = '#e6d8c6';
    ctx.beginPath();
    ctx.moveTo(cx + 4, ty);
    ctx.lineTo(cx + cw - 4, ty);
    ctx.quadraticCurveTo(cx + cw, ty, cx + cw, ty + 4);
    ctx.lineTo(cx + cw, ty + th);
    ctx.lineTo(cx, ty + th);
    ctx.lineTo(cx, ty + 4);
    ctx.quadraticCurveTo(cx, ty, cx + 4, ty);
    ctx.fill();
    ctx.fillStyle = '#26284a';
    ctx.fillRect(cx + 2, ty + th * 0.2, cw - 4, th * 0.38);
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = k % 2 ? '#ffd88e' : '#ffe8b4';
      ctx.fillRect(cx + 5 + (k * (cw - 10)) / 6, ty + th * 0.24, (cw - 10) / 6 - 2, th * 0.3);
    }
    ctx.fillStyle = '#3a6fb0';
    ctx.fillRect(cx, ty + th * 0.68, cw, th * 0.1);
    ctx.fillStyle = 'rgba(255,220,170,0.6)';
    ctx.fillRect(cx + 3, ty + 0.5, cw - 6, 1);
    ctx.fillStyle = '#1a1424';
    for (const wx of [0.18, 0.82]) {
      ctx.beginPath();
      ctx.arc(cx + cw * wx, railY, 2.4, 0, TAU);
      ctx.fill();
    }
  }
  // 승강장 + 지붕 + 이름판 + 가로등
  const px = W * 0.04;
  const pw = W * 0.46;
  const pY = railY - 4;
  ctx.fillStyle = '#cdb8a4';
  ctx.fillRect(px, pY - 6, pw, 6);
  ctx.fillStyle = '#7d6a64';
  ctx.fillRect(px, pY, pw, 3);
  ctx.fillStyle = '#6a2e36';
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.18, pY - H * 0.085);
  ctx.lineTo(px + pw * 0.78, pY - H * 0.085);
  ctx.lineTo(px + pw * 0.74, pY - H * 0.072);
  ctx.lineTo(px + pw * 0.22, pY - H * 0.072);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,190,140,0.55)';
  ctx.fillRect(px + pw * 0.18, pY - H * 0.085, pw * 0.6, 1);
  ctx.fillStyle = '#2a1e2c';
  for (const k of [0.26, 0.48, 0.7]) ctx.fillRect(px + pw * k, pY - H * 0.072, 2, H * 0.066);
  const sw = pw * 0.34;
  const sX = px + pw * 0.31;
  const sY = pY - H * 0.066;
  ctx.fillStyle = '#fbf6ec';
  ctx.fillRect(sX, sY, sw, H * 0.022);
  ctx.fillStyle = '#2b5aa0';
  ctx.fillRect(sX, sY + H * 0.019, sw, H * 0.004);
  ctx.fillStyle = '#2b2a4a';
  ctx.font = `700 ${Math.max(8, Math.round(H * 0.016))}px "Noto Sans KR", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('정동진', sX + sw / 2, sY + H * 0.0105);
  lamp(ctx, px + pw * 1.0, pY - 6, H * 0.07, t, 1);
  blanketPair(ctx, px + pw * 0.86, pY - 6, H * 0.038, 'rgba(255,200,150,0.9)');
  // 승강장 옆 소나무 (해 쪽 테두리 빛)
  pine(ctx, W * 0.06, pY - 2, H * 0.24, 'rgba(255,175,125,0.7)');
  // 갈매기
  gull(ctx, W * 0.3, H * 0.22, 6, t, 0);
  gull(ctx, W * 0.38, H * 0.18, 4, t, 2);
  gull(ctx, W * 0.76, H * 0.27, 5, t, 4);
}

// ============ 정서진: 서해 해넘이 · 노을종 속으로 지는 해 · 비행기 · 배 ============
function west(ctx, W, H, t, S) {
  const hz = H * 0.44;
  const bx = W * 0.44;
  const sr = Math.min(W, H) * 0.075;
  const sy = hz - sr * 1.25;
  skyGrad(ctx, W, hz, [[0, '#1c1640'], [0.3, '#4a2558'], [0.58, '#a23f62'], [0.82, '#f0744a'], [1, '#ffb866']]);
  stars(ctx, W, hz, t, S, 0.35);
  sunDisk(ctx, W, hz, bx, sy, sr, t, false);
  cloud(ctx, W * 0.18, hz * 0.32, W * 0.3, t, 'rgba(70,35,80,0.6)', 'rgba(255,120,110,0.7)');
  cloud(ctx, W * 0.8, hz * 0.45, W * 0.28, t, 'rgba(90,40,80,0.55)', 'rgba(255,140,100,0.75)');
  cloud(ctx, W * 0.68, hz * 0.8, W * 0.34, t, 'rgba(150,60,90,0.4)', 'rgba(255,190,120,0.8)');
  cloud(ctx, W * 0.12, hz * 0.86, W * 0.22, t, 'rgba(150,60,90,0.4)', 'rgba(255,180,120,0.7)');
  const isl = (x0, x1, h, c) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x0, hz + 1);
    ctx.bezierCurveTo(x0 + (x1 - x0) * 0.25, hz - h, x0 + (x1 - x0) * 0.6, hz - h * 1.15, x1, hz + 1);
    ctx.fill();
  };
  isl(-W * 0.05, W * 0.25, H * 0.03, '#5a2e52');
  isl(W * 0.64, W * 1.05, H * 0.045, '#5a2e52');
  isl(W * 0.76, W * 0.92, H * 0.07, '#47244a');
  seaWater(ctx, W, H, hz, t, S, '#93465e', '#4a2650', '#170f26', bx, 'rgba(255,190,120,A)');
  // 낮게 내려앉는 비행기 (자리는 고정, 항공등만 깜빡 + 비행운)
  const ax = W * 0.8;
  const ay = H * 0.2;
  ctx.strokeStyle = 'rgba(255,225,215,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(ax + 15, ay - 1);
  ctx.lineTo(W + 10, ay - 12);
  ctx.stroke();
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(0.14);
  ctx.fillStyle = '#2a1830';
  ctx.beginPath();
  ctx.ellipse(0, 0, 15, 2.2, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.lineTo(5, -9);
  ctx.lineTo(8, -9);
  ctx.lineTo(5, 0);
  ctx.moveTo(-2, 0);
  ctx.lineTo(5, 7);
  ctx.lineTo(8, 7);
  ctx.lineTo(5, 0);
  ctx.moveTo(10, 0);
  ctx.lineTo(14, -6);
  ctx.lineTo(15.5, -6);
  ctx.lineTo(15, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,220,180,0.6)';
  ctx.fillRect(-12, -1.6, 22, 0.8);
  if (Math.sin(t / 220) > 0.6) {
    ctx.fillStyle = '#ff5a4a';
    ctx.beginPath();
    ctx.arc(6, -9, 1.8, 0, TAU);
    ctx.fill();
  }
  const land = ctx.createRadialGradient(-15, 0, 0, -15, 0, 8);
  land.addColorStop(0, 'rgba(255,250,220,0.95)');
  land.addColorStop(1, 'rgba(255,250,220,0)');
  ctx.fillStyle = land;
  ctx.beginPath();
  ctx.arc(-15, 0, 8, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 작은 돛배 두 척 (물결에 살짝 흔들림)
  const boat = (x, y, s, ph) => {
    ctx.save();
    ctx.translate(x, y + Math.sin(t / 900 + ph) * 0.8);
    ctx.rotate(Math.sin(t / 1100 + ph) * 0.05);
    ctx.fillStyle = '#24152c';
    ctx.beginPath();
    ctx.moveTo(-s, 0);
    ctx.lineTo(s, 0);
    ctx.lineTo(s * 0.75, s * 0.25);
    ctx.lineTo(-s * 0.75, s * 0.25);
    ctx.fill();
    ctx.fillRect(-0.6, -s * 1.3, 1.2, s * 1.3);
    ctx.beginPath();
    ctx.moveTo(0.6, -s * 1.25);
    ctx.lineTo(s * 0.7, -s * 0.1);
    ctx.lineTo(0.6, -s * 0.1);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,190,130,0.35)';
    ctx.fillRect(x - s, y + s * 0.3, s * 2, 1);
  };
  boat(W * 0.16, hz + H * 0.045, 7, 0);
  boat(W * 0.72, hz + H * 0.03, 5, 2);
  // 둔치 (산책길, 난간, 가로등)
  const gY = H * 0.62;
  const ground = ctx.createLinearGradient(0, gY - 10, 0, H);
  ground.addColorStop(0, '#3a2238');
  ground.addColorStop(1, '#1a1020');
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.moveTo(0, gY);
  ctx.quadraticCurveTo(W * 0.45, gY - 12, W, gY + 4);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,170,120,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, gY);
  ctx.quadraticCurveTo(W * 0.45, gY - 12, W, gY + 4);
  ctx.stroke();
  // 난간 (둔치 곡선을 따라)
  const edge = (x) => {
    const u = x / W;
    return (1 - u) * (1 - u) * gY + 2 * (1 - u) * u * (gY - 12) + u * u * (gY + 4);
  };
  ctx.strokeStyle = '#1a0f1e';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 6) ctx.lineTo(x, edge(x) - 9);
  ctx.stroke();
  for (let x = 4; x < W; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, edge(x) - 9);
    ctx.lineTo(x, edge(x));
    ctx.stroke();
  }
  lamp(ctx, W * 0.08, edge(W * 0.08) + 2, H * 0.08, t, 0);
  lamp(ctx, W * 0.92, edge(W * 0.92) + 2, H * 0.08, t, 2);
  // 노을종: 해가 종 안으로 들어가 지는 모습 (금속 테 + 노을빛 테두리)
  const bh = H * 0.27;
  const bw = bh * 0.64;
  const by = edge(bx) - 2;
  const bell = new Path2D();
  bell.moveTo(bx - bw * 0.62, by);
  bell.bezierCurveTo(bx - bw * 0.5, by - bh * 0.35, bx - bw * 0.64, by - bh, bx, by - bh);
  bell.bezierCurveTo(bx + bw * 0.64, by - bh, bx + bw * 0.5, by - bh * 0.35, bx + bw * 0.62, by);
  const inner = ctx.createRadialGradient(bx, sy, sr, bx, sy, bh * 0.8);
  inner.addColorStop(0, 'rgba(255,200,130,0.35)');
  inner.addColorStop(1, 'rgba(255,200,130,0)');
  ctx.fillStyle = inner;
  ctx.fill(bell);
  ctx.lineWidth = Math.max(5, bw * 0.15);
  const metal = ctx.createLinearGradient(bx - bw, 0, bx + bw, 0);
  metal.addColorStop(0, '#1a1020');
  metal.addColorStop(0.45, '#3a2434');
  metal.addColorStop(0.55, '#4a2c3a');
  metal.addColorStop(1, '#140c1a');
  ctx.strokeStyle = metal;
  ctx.stroke(bell);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,170,110,0.75)';
  ctx.beginPath();
  ctx.moveTo(bx - bw * 0.6, by - 3);
  ctx.bezierCurveTo(bx - bw * 0.48, by - bh * 0.35, bx - bw * 0.6, by - bh * 0.93, bx, by - bh * 0.93);
  ctx.stroke();
  ctx.fillStyle = '#140c18';
  ctx.fillRect(bx - bw * 0.85, by - 2, bw * 1.7, 5);
  // 노을을 보는 사람들
  person(ctx, W * 0.17, edge(W * 0.17) - 1, H * 0.05, '#120a18');
  person(ctx, W * 0.215, edge(W * 0.215) - 1, H * 0.045, '#120a18');
  person(ctx, W * 0.78, edge(W * 0.78) - 1, H * 0.05, '#120a18');
  blanketPair(ctx, W * 0.67, edge(W * 0.67) - 1, H * 0.04, 'rgba(255,170,120,0.85)');
  // 집으로 가는 새 떼
  for (let i = 0; i < 5; i++) gull(ctx, W * (0.24 + i * 0.035), H * (0.14 + Math.abs(i - 2) * 0.012), 3.4, t, i * 0.7, 'rgba(40,20,40,0.75)');
}

// ============ 간절곶: 새해 첫 해돋이 · 바위 해안 · 하얀 등대 · 소망 우체통 ============
function gan(ctx, W, H, t, S) {
  const hz = H * 0.42;
  const sx = W * 0.34;
  const sr = Math.min(W, H) * 0.085;
  skyGrad(ctx, W, hz, [[0, '#08102e'], [0.42, '#26306a'], [0.66, '#6e4e8e'], [0.86, '#e88a78'], [1, '#ffdca2']]);
  stars(ctx, W, hz, t, S, 0.6);
  sunDisk(ctx, W, hz, sx, hz + sr * 0.35, sr, t, true);
  cloud(ctx, W * 0.72, hz * 0.55, W * 0.3, t, 'rgba(70,60,120,0.55)', 'rgba(255,180,160,0.7)');
  cloud(ctx, W * 0.18, hz * 0.68, W * 0.24, t, 'rgba(90,70,130,0.5)', 'rgba(255,195,160,0.7)');
  cloud(ctx, W * 0.55, hz * 0.86, W * 0.3, t, 'rgba(150,100,140,0.4)', 'rgba(255,210,160,0.75)');
  seaWater(ctx, W, H, hz, t, S, '#5a4a80', '#28336e', '#0b1230', sx, 'rgba(255,214,150,A)');
  // 곶 (오른쪽 바위 언덕, 해 쪽 경사면에 빛)
  const cy = H * 0.6;
  const cape = new Path2D();
  cape.moveTo(W * 0.46, H);
  cape.lineTo(W * 0.48, cy + H * 0.06);
  cape.bezierCurveTo(W * 0.54, cy + H * 0.02, W * 0.6, cy - H * 0.04, W * 0.7, cy - H * 0.06);
  cape.lineTo(W, cy - H * 0.08);
  cape.lineTo(W, H);
  cape.closePath();
  const cg = ctx.createLinearGradient(W * 0.46, 0, W, 0);
  cg.addColorStop(0, '#3a2a48');
  cg.addColorStop(1, '#1e1628');
  ctx.fillStyle = cg;
  ctx.fill(cape);
  ctx.fillStyle = '#2c3a3a';
  ctx.beginPath();
  ctx.moveTo(W * 0.56, cy - H * 0.022);
  ctx.bezierCurveTo(W * 0.6, cy - H * 0.045, W * 0.64, cy - H * 0.06, W * 0.7, cy - H * 0.068);
  ctx.lineTo(W, cy - H * 0.088);
  ctx.lineTo(W, cy - H * 0.07);
  ctx.lineTo(W * 0.7, cy - H * 0.052);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,140,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(W * 0.48, cy + H * 0.06);
  ctx.bezierCurveTo(W * 0.54, cy + H * 0.02, W * 0.6, cy - H * 0.04, W * 0.7, cy - H * 0.06);
  ctx.lineTo(W, cy - H * 0.08);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    const x = W * (0.52 + i * 0.08);
    ctx.beginPath();
    ctx.moveTo(x, cy + H * 0.03 - i * 2);
    ctx.lineTo(x + W * 0.04, cy + H * 0.1);
    ctx.stroke();
  }
  // 앞 바위들 + 부서지는 파도 (물보라가 주기적으로 튐)
  const rocks = [[0.07, 0.15, 0.035], [0.24, 0.11, 0.025], [0.4, 0.13, 0.04]];
  for (const [x, w, h] of rocks) {
    const rx = W * x;
    const ry = cy + H * 0.065;
    const rgd = ctx.createLinearGradient(rx - (W * w) / 2, 0, rx + (W * w) / 2, 0);
    rgd.addColorStop(0, '#2e2238');
    rgd.addColorStop(0.4, '#4a3550');
    rgd.addColorStop(1, '#1c1424');
    ctx.fillStyle = rgd;
    ctx.beginPath();
    ctx.moveTo(rx - (W * w) / 2, ry);
    ctx.quadraticCurveTo(rx - W * w * 0.3, ry - H * h * 1.3, rx, ry - H * h);
    ctx.quadraticCurveTo(rx + W * w * 0.35, ry - H * h * 1.2, rx + (W * w) / 2, ry);
    ctx.fill();
  }
  rocks.forEach(([x, w, h], i) => {
    const ph = (t / 2800 + i * 0.37) % 1;
    const burst = ph < 0.4 ? Math.sin((ph / 0.4) * Math.PI) : 0;
    const rx = W * x;
    const ry = cy + H * 0.065;
    ctx.fillStyle = 'rgba(255,250,242,0.75)';
    ctx.beginPath();
    ctx.ellipse(rx, ry + 1, W * w * 0.6, 2 + burst * 2, 0, 0, TAU);
    ctx.fill();
    if (!burst) return;
    for (let k = 0; k < 14; k++) {
      const f = S.foam[(k + i * 14) % S.foam.length];
      const a = -Math.PI / 2 + (f.x - 0.5) * 1.8;
      const d = burst * (6 + f.r * H * h * 1.6);
      ctx.fillStyle = `rgba(255,252,246,${(0.8 * burst).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(rx + Math.cos(a) * d, ry - H * h * 0.6 + Math.sin(a) * d, 0.8 + f.y * 1.8, 0, TAU);
      ctx.fill();
    }
  });
  // 하얀 등대 (곶 끝): 몸체 고정, 꼭대기 불빛만 천천히 돌며 바다를 비춤
  const lx = W * 0.92;
  const lb = cy - H * 0.077;
  const lh = H * 0.21;
  const sweep = Math.cos(t / 3200);
  const ly = lb - lh * 1.07;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const len = W * 0.8 * Math.abs(sweep);
  if (len > 4) {
    const dir = sweep > 0 ? 1 : -1;
    const bg = ctx.createLinearGradient(lx, 0, lx - dir * len, 0);
    bg.addColorStop(0, 'rgba(255,245,200,0.5)');
    bg.addColorStop(1, 'rgba(255,245,200,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(lx, ly - 2);
    ctx.lineTo(lx - dir * len, ly - H * 0.05);
    ctx.lineTo(lx - dir * len, ly + H * 0.035);
    ctx.lineTo(lx, ly + 2);
    ctx.fill();
  }
  const lglow = ctx.createRadialGradient(lx, ly, 0, lx, ly, lh * 0.45);
  lglow.addColorStop(0, `rgba(255,245,200,${(0.5 + 0.4 * Math.abs(sweep)).toFixed(3)})`);
  lglow.addColorStop(1, 'rgba(255,245,200,0)');
  ctx.fillStyle = lglow;
  ctx.beginPath();
  ctx.arc(lx, ly, lh * 0.45, 0, TAU);
  ctx.fill();
  ctx.restore();
  const body = ctx.createLinearGradient(lx - lh * 0.12, 0, lx + lh * 0.12, 0);
  body.addColorStop(0, '#fffaf0');
  body.addColorStop(0.55, '#e8e0d6');
  body.addColorStop(1, '#9a8ea0');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(lx - lh * 0.13, lb);
  ctx.lineTo(lx - lh * 0.08, lb - lh);
  ctx.lineTo(lx + lh * 0.08, lb - lh);
  ctx.lineTo(lx + lh * 0.13, lb);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,190,140,0.45)';
  ctx.beginPath();
  ctx.moveTo(lx - lh * 0.13, lb);
  ctx.lineTo(lx - lh * 0.08, lb - lh);
  ctx.lineTo(lx - lh * 0.06, lb - lh);
  ctx.lineTo(lx - lh * 0.1, lb);
  ctx.fill();
  ctx.fillStyle = '#5a4a5a';
  for (const k of [0.35, 0.62]) ctx.fillRect(lx - lh * 0.02, lb - lh * k, lh * 0.04, lh * 0.06);
  ctx.fillStyle = '#2e2236';
  ctx.fillRect(lx - lh * 0.13, lb - lh - lh * 0.025, lh * 0.26, lh * 0.03);
  ctx.strokeStyle = '#2e2236';
  ctx.lineWidth = 1;
  ctx.strokeRect(lx - lh * 0.12, lb - lh - lh * 0.07, lh * 0.24, lh * 0.045);
  ctx.fillStyle = '#fff2c4';
  ctx.fillRect(lx - lh * 0.065, lb - lh - lh * 0.14, lh * 0.13, lh * 0.11);
  ctx.fillStyle = '#2e2236';
  ctx.beginPath();
  ctx.moveTo(lx - lh * 0.1, lb - lh - lh * 0.14);
  ctx.quadraticCurveTo(lx, lb - lh - lh * 0.26, lx + lh * 0.1, lb - lh - lh * 0.14);
  ctx.fill();
  ctx.fillRect(lx - 0.6, lb - lh - lh * 0.3, 1.2, lh * 0.06);
  // 커다란 빨간 소망 우체통 (받침, 투입구, 흰 이름판, 해 쪽 반사광)
  const capeTop = (x) => cy - H * (0.06 + ((x / W - 0.7) / 0.3) * 0.02); // 곶 윗면 높이 (x ≥ 0.7W)
  const mx = W * 0.72;
  const mb = capeTop(mx) + 1;
  const mh = H * 0.11;
  const mw = mh * 0.6;
  ctx.fillStyle = '#2a1e2a';
  ctx.fillRect(mx - mw * 0.62, mb - 3, mw * 1.24, 4);
  const red = ctx.createLinearGradient(mx - mw / 2, 0, mx + mw / 2, 0);
  red.addColorStop(0, '#ff6a5a');
  red.addColorStop(0.35, '#d8343c');
  red.addColorStop(1, '#7a1a26');
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.moveTo(mx - mw / 2, mb - 3);
  ctx.lineTo(mx - mw / 2, mb - mh + mw / 2);
  ctx.arc(mx, mb - mh + mw / 2, mw / 2, Math.PI, 0);
  ctx.lineTo(mx + mw / 2, mb - 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,170,0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(mx, mb - mh + mw / 2, mw / 2 - 1, Math.PI, Math.PI * 1.45);
  ctx.stroke();
  ctx.fillStyle = '#2a1018';
  roundRect(ctx, mx - mw * 0.32, mb - mh * 0.7, mw * 0.64, mh * 0.075, 2);
  ctx.fill();
  ctx.fillStyle = '#fff1dc';
  roundRect(ctx, mx - mw * 0.25, mb - mh * 0.5, mw * 0.5, mh * 0.18, 2);
  ctx.fill();
  ctx.fillStyle = '#c8323a';
  ctx.font = `700 ${Math.max(6, Math.round(mh * 0.1))}px "Noto Sans KR", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('소망', mx, mb - mh * 0.41);
  // 우체통에 편지를 넣는 사람: 곶 위에 서서 투입구로 팔을 뻗음 (털모자·목도리·코트, 해 쪽 테두리 빛)
  letterSender(ctx, mx + mw * 1.05, capeTop(mx + mw * 1.05) + 1, H * 0.062, mb - mh * 0.665, mx + mw * 0.3, t);
  gull(ctx, W * 0.52, H * 0.22, 6, t, 1);
  gull(ctx, W * 0.6, H * 0.17, 4, t, 3);
  gull(ctx, W * 0.14, H * 0.28, 5, t, 5);
}

// 우체통에 편지를 넣는 사람 (왼쪽을 바라봄). 해가 왼쪽이라 앞면 테두리에 빛
function letterSender(ctx, x, base, h, slotY, slotX, t) {
  const coat = ctx.createLinearGradient(x - h * 0.2, 0, x + h * 0.2, 0);
  coat.addColorStop(0, '#5a4a7a');
  coat.addColorStop(1, '#2a2040');
  // 다리
  ctx.fillStyle = '#1e1828';
  ctx.fillRect(x - h * 0.1, base - h * 0.3, h * 0.08, h * 0.3);
  ctx.fillRect(x + h * 0.02, base - h * 0.3, h * 0.08, h * 0.3);
  // 코트
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(x - h * 0.17, base - h * 0.26);
  ctx.lineTo(x - h * 0.13, base - h * 0.72);
  ctx.quadraticCurveTo(x, base - h * 0.8, x + h * 0.13, base - h * 0.72);
  ctx.lineTo(x + h * 0.17, base - h * 0.26);
  ctx.closePath();
  ctx.fill();
  // 뻗은 팔 (어깨 → 투입구), 살짝 들썩
  const reach = Math.sin(t / 1500) * h * 0.03;
  const hx = slotX + h * 0.08 + reach;
  const hy = slotY + h * 0.02;
  ctx.strokeStyle = '#4a3c68';
  ctx.lineWidth = h * 0.09;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - h * 0.08, base - h * 0.66);
  ctx.quadraticCurveTo(x - h * 0.3, base - h * 0.68, hx, hy);
  ctx.stroke();
  ctx.lineCap = 'butt';
  // 편지 (투입구에 반쯤 들어감)
  ctx.fillStyle = '#fff6e4';
  ctx.save();
  ctx.translate(hx - h * 0.06, hy - h * 0.01);
  ctx.rotate(-0.1);
  ctx.fillRect(-h * 0.1, -h * 0.05, h * 0.14, h * 0.09);
  ctx.strokeStyle = 'rgba(200,80,90,0.8)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-h * 0.1, -h * 0.05);
  ctx.lineTo(-h * 0.03, 0);
  ctx.lineTo(h * 0.04, -h * 0.05);
  ctx.stroke();
  ctx.restore();
  // 목도리 (바람에 살랑)
  ctx.fillStyle = '#e8a23d';
  ctx.fillRect(x - h * 0.13, base - h * 0.76, h * 0.26, h * 0.07);
  const sw = Math.sin(t / 700) * h * 0.04;
  ctx.beginPath();
  ctx.moveTo(x + h * 0.1, base - h * 0.74);
  ctx.quadraticCurveTo(x + h * 0.24, base - h * 0.7 + sw, x + h * 0.3, base - h * 0.62 + sw);
  ctx.lineTo(x + h * 0.26, base - h * 0.6 + sw);
  ctx.quadraticCurveTo(x + h * 0.2, base - h * 0.66, x + h * 0.08, base - h * 0.69);
  ctx.fill();
  // 머리 + 털모자
  ctx.fillStyle = '#f0c8a8';
  ctx.beginPath();
  ctx.arc(x - h * 0.02, base - h * 0.86, h * 0.1, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#c8323a';
  ctx.beginPath();
  ctx.arc(x - h * 0.02, base - h * 0.88, h * 0.105, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#fbf4e8';
  ctx.fillRect(x - h * 0.13, base - h * 0.89, h * 0.22, h * 0.035);
  ctx.beginPath();
  ctx.arc(x - h * 0.02, base - h * 1.0, h * 0.04, 0, TAU);
  ctx.fill();
  // 해 쪽(왼쪽) 테두리 빛
  ctx.strokeStyle = 'rgba(255,200,150,0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - h * 0.17, base - h * 0.28);
  ctx.lineTo(x - h * 0.13, base - h * 0.7);
  ctx.stroke();
}

const SCENES = { east, west, gan };
