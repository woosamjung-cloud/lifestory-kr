// 대합실 광고판: 정동진(해돋이)·정서진(해넘이) 매력 어필 그림 (캔버스, 원작 그림)
// drawAd(canvas, 'east' | 'west' | 'gan') — 크기가 바뀌면 다시 부르면 됨. 움직임 없음 (배터리 절약).

const TAU = Math.PI * 2;

export function drawAd(canvas, kind) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  if (!W || !H) return;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (kind === 'east') east(ctx, W, H);
  else if (kind === 'gan') gan(ctx, W, H);
  else west(ctx, W, H);
}

// 고정된 난수 (그릴 때마다 같은 모양)
function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function sky(ctx, W, hz, stops) {
  const g = ctx.createLinearGradient(0, 0, 0, hz);
  stops.forEach(([p, c]) => g.addColorStop(p, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, hz + 1);
}

function sun(ctx, x, y, r, core, halo) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 7);
  g.addColorStop(0, halo);
  g.addColorStop(1, 'rgba(255,180,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r * 7, y - r * 7, r * 14, r * 14);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function sea(ctx, W, H, hz, top, bottom, glintX, glint, rnd) {
  const g = ctx.createLinearGradient(0, hz, 0, H);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, hz, W, H - hz);
  // 해 아래 반짝이는 빛 길
  for (let i = 0; i < 70; i++) {
    const k = rnd();
    const y = hz + 2 + k * k * (H - hz) * 0.75;
    const spread = 6 + (y - hz) * 0.5;
    const x = glintX + (rnd() * 2 - 1) * spread;
    const w = 3 + rnd() * (8 + (y - hz) * 0.12);
    ctx.fillStyle = glint.replace('A', (0.35 + rnd() * 0.5).toFixed(2));
    ctx.fillRect(x - w / 2, y, w, 1 + (y - hz) * 0.015);
  }
}

function cloud(ctx, x, y, w, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, w, w * 0.16, 0, 0, TAU);
  ctx.ellipse(x - w * 0.35, y + w * 0.04, w * 0.5, w * 0.12, 0, 0, TAU);
  ctx.fill();
}

function island(ctx, x0, x1, hz, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x0, hz + 1);
  ctx.bezierCurveTo(x0 + (x1 - x0) * 0.25, hz - h, x0 + (x1 - x0) * 0.6, hz - h * 1.1, x1, hz + 1);
  ctx.fill();
}

// ---------- 정동진: 동해 해돋이, 바다 바로 앞 기차역, 모래시계 ----------
function east(ctx, W, H) {
  const rnd = seeded(7);
  const hz = H * 0.4;
  sky(ctx, W, hz, [[0, '#1b2350'], [0.45, '#6b4e8a'], [0.78, '#f08a6a'], [1, '#ffd29a']]);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(255,255,255,${(0.2 + rnd() * 0.6) * 0.6})`;
    ctx.fillRect(rnd() * W, rnd() * hz * 0.35, 1.2, 1.2);
  }
  cloud(ctx, W * 0.25, hz * 0.62, W * 0.22, 'rgba(255,170,150,0.45)');
  cloud(ctx, W * 0.8, hz * 0.7, W * 0.18, 'rgba(255,190,160,0.4)');
  // 수평선에서 막 솟는 해
  const r = Math.min(W, H) * 0.075;
  sun(ctx, W * 0.6, hz - r * 0.35, r, '#fff1c8', 'rgba(255,200,130,0.55)');
  sea(ctx, W, H, hz, '#2f3f78', '#0f1636', W * 0.6, 'rgba(255,214,150,A)', rnd);
  // 파도 줄
  ctx.strokeStyle = 'rgba(255,240,220,0.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const y = H * (0.45 + i * 0.025);
    ctx.beginPath();
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, y + Math.sin(x / 18 + i) * 1.5);
    ctx.stroke();
  }
  // 모래사장 + 철길 (바다 바로 앞 기차역)
  const sandY = H * 0.56;
  ctx.fillStyle = '#c99b7c';
  ctx.beginPath();
  ctx.moveTo(0, sandY + 6);
  ctx.quadraticCurveTo(W * 0.5, sandY - 6, W, sandY + 4);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,230,200,0.35)';
  ctx.fillRect(0, sandY + 2, W, 2);
  const railY = H * 0.62;
  ctx.fillStyle = '#5a4a52';
  ctx.fillRect(0, railY, W, 3);
  ctx.fillRect(0, railY + 7, W, 3);
  ctx.fillStyle = 'rgba(60,40,45,0.6)';
  for (let x = 0; x < W; x += 9) ctx.fillRect(x, railY - 1, 4, 12);
  // 작은 역 승강장과 지붕
  const px = W * 0.08;
  const pw = W * 0.34;
  ctx.fillStyle = '#e8d8c4';
  ctx.fillRect(px, railY - 12, pw, 8);
  ctx.fillStyle = '#7a3f3f';
  ctx.beginPath();
  ctx.moveTo(px - 6, railY - 40);
  ctx.lineTo(px + pw + 6, railY - 40);
  ctx.lineTo(px + pw - 4, railY - 32);
  ctx.lineTo(px + 4, railY - 32);
  ctx.fill();
  ctx.fillStyle = '#3b2c34';
  for (const k of [0.1, 0.9]) ctx.fillRect(px + pw * k - 1.5, railY - 32, 3, 20);
  // 역 이름판
  ctx.fillStyle = '#fbf6ec';
  ctx.fillRect(px + pw * 0.3, railY - 30, pw * 0.4, 10);
  ctx.fillStyle = '#2b2a4a';
  ctx.font = `700 ${Math.max(7, Math.round(pw * 0.07))}px "Noto Sans KR", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('정동진', px + pw * 0.5, railY - 25);
  // 승강장 위 해를 보는 두 사람 (실루엣)
  ctx.fillStyle = '#2a2034';
  for (const [dx, h] of [[0.55, 14], [0.66, 12]]) {
    const x = px + pw * dx;
    ctx.beginPath();
    ctx.arc(x, railY - 12 - h - 3, 3, 0, TAU);
    ctx.fill();
    ctx.fillRect(x - 3, railY - 12 - h, 6, h);
  }
  // 모래시계 (언덕 위)
  const hx = W * 0.86;
  const hy = sandY - 4;
  const hh = Math.min(W, H) * 0.16;
  ctx.fillStyle = 'rgba(60,40,50,0.85)';
  ctx.fillRect(hx - hh * 0.32, hy - hh, hh * 0.64, 3);
  ctx.fillRect(hx - hh * 0.32, hy - 3, hh * 0.64, 3);
  ctx.fillStyle = 'rgba(255,236,210,0.55)';
  ctx.beginPath();
  ctx.moveTo(hx - hh * 0.26, hy - hh + 3);
  ctx.lineTo(hx + hh * 0.26, hy - hh + 3);
  ctx.lineTo(hx + 2, hy - hh / 2);
  ctx.lineTo(hx + hh * 0.26, hy - 3);
  ctx.lineTo(hx - hh * 0.26, hy - 3);
  ctx.lineTo(hx - 2, hy - hh / 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2c46d';
  ctx.beginPath();
  ctx.moveTo(hx - hh * 0.2, hy - 3);
  ctx.lineTo(hx + hh * 0.2, hy - 3);
  ctx.lineTo(hx, hy - hh * 0.22);
  ctx.fill();
  // 갈매기
  ctx.strokeStyle = 'rgba(255,245,230,0.8)';
  ctx.lineWidth = 1.4;
  for (const [x, y, s] of [[0.3, 0.24, 6], [0.38, 0.2, 4], [0.78, 0.28, 5]]) {
    ctx.beginPath();
    ctx.moveTo(W * x - s, H * y);
    ctx.quadraticCurveTo(W * x - s / 2, H * y - s * 0.6, W * x, H * y);
    ctx.quadraticCurveTo(W * x + s / 2, H * y - s * 0.6, W * x + s, H * y);
    ctx.stroke();
  }
}

// ---------- 정서진: 서해 해넘이, 노을종, 섬과 낮게 나는 비행기 ----------
function west(ctx, W, H) {
  const rnd = seeded(11);
  const hz = H * 0.42;
  sky(ctx, W, hz, [[0, '#2a1f4e'], [0.4, '#8a3f6a'], [0.75, '#f0784a'], [1, '#ffc070']]);
  cloud(ctx, W * 0.3, hz * 0.55, W * 0.26, 'rgba(255,140,110,0.45)');
  cloud(ctx, W * 0.75, hz * 0.4, W * 0.2, 'rgba(250,130,120,0.35)');
  cloud(ctx, W * 0.6, hz * 0.8, W * 0.3, 'rgba(255,190,130,0.35)');
  const r = Math.min(W, H) * 0.08;
  const sx = W * 0.42;
  sun(ctx, sx, hz - r * 1.3, r, '#ffe3a8', 'rgba(255,170,100,0.6)');
  // 멀리 섬들 (서해)
  island(ctx, -W * 0.05, W * 0.28, hz, H * 0.035, '#4a2a48');
  island(ctx, W * 0.62, W * 1.05, hz, H * 0.05, '#4a2a48');
  island(ctx, W * 0.74, W * 0.9, hz, H * 0.075, '#3b2240');
  sea(ctx, W, H, hz, '#7a3e5c', '#1f1630', sx, 'rgba(255,190,120,A)', rnd);
  // 낮게 내려가는 비행기 (항공등)
  const ax = W * 0.78;
  const ay = H * 0.26;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(0.12);
  ctx.fillStyle = 'rgba(40,25,50,0.85)';
  ctx.fillRect(-14, -1.5, 28, 3);
  ctx.beginPath();
  ctx.moveTo(-3, 0);
  ctx.lineTo(4, -9);
  ctx.lineTo(7, -9);
  ctx.lineTo(4, 0);
  ctx.fill();
  ctx.fillStyle = '#ff6a5a';
  ctx.beginPath();
  ctx.arc(-14, 0, 1.6, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,230,220,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(ax + 14, ay + 1);
  ctx.lineTo(W + 10, ay - 8);
  ctx.stroke();
  // 둔치 (앞쪽 땅) + 노을종: 종 모양 둥근 틀 안으로 해가 보임
  const gY = H * 0.61;
  ctx.fillStyle = '#2a1a30';
  ctx.beginPath();
  ctx.moveTo(0, gY);
  ctx.quadraticCurveTo(W * 0.4, gY - 10, W, gY + 6);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.fill();
  const bx = W * 0.42;
  const bh = H * 0.27;
  const bw = bh * 0.62;
  const by = gY - 4;
  ctx.save();
  ctx.lineWidth = Math.max(4, bw * 0.14);
  ctx.strokeStyle = '#1c1224';
  ctx.beginPath();
  ctx.moveTo(bx - bw * 0.62, by);
  ctx.bezierCurveTo(bx - bw * 0.5, by - bh * 0.35, bx - bw * 0.62, by - bh, bx, by - bh);
  ctx.bezierCurveTo(bx + bw * 0.62, by - bh, bx + bw * 0.5, by - bh * 0.35, bx + bw * 0.62, by);
  ctx.stroke();
  // 종 안의 작은 종
  ctx.fillStyle = '#1c1224';
  ctx.beginPath();
  ctx.moveTo(bx - bw * 0.12, by - bh * 0.55);
  ctx.quadraticCurveTo(bx, by - bh * 0.78, bx + bw * 0.12, by - bh * 0.55);
  ctx.lineTo(bx + bw * 0.16, by - bh * 0.48);
  ctx.lineTo(bx - bw * 0.16, by - bh * 0.48);
  ctx.fill();
  ctx.fillRect(bx - 1, by - bh, 2, bh * 0.25);
  ctx.restore();
  // 노을빛 테
  ctx.strokeStyle = 'rgba(255,170,110,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(bx - bw * 0.56, by - 2);
  ctx.bezierCurveTo(bx - bw * 0.44, by - bh * 0.35, bx - bw * 0.56, by - bh * 0.95, bx, by - bh * 0.95);
  ctx.stroke();
  // 노을을 보는 사람들 (실루엣)
  ctx.fillStyle = '#140c1a';
  for (const [x, h] of [[0.16, 15], [0.21, 12], [0.72, 14], [0.77, 15]]) {
    ctx.beginPath();
    ctx.arc(W * x, gY - h - 3, 3, 0, TAU);
    ctx.fill();
    ctx.fillRect(W * x - 3, gY - h, 6, h);
  }
  // 물 위의 작은 배
  ctx.fillStyle = 'rgba(30,18,36,0.9)';
  ctx.beginPath();
  ctx.moveTo(W * 0.12, hz + H * 0.07);
  ctx.lineTo(W * 0.2, hz + H * 0.07);
  ctx.lineTo(W * 0.185, hz + H * 0.08);
  ctx.lineTo(W * 0.135, hz + H * 0.08);
  ctx.fill();
  ctx.fillRect(W * 0.158, hz + H * 0.045, 1.5, H * 0.025);
}

// ---------- 간절곶: 새해 첫 해돋이, 바위 해안, 하얀 등대, 커다란 소망 우체통 ----------
function gan(ctx, W, H) {
  const rnd = seeded(23);
  const hz = H * 0.42;
  sky(ctx, W, hz, [[0, '#14204a'], [0.5, '#4f4a8e'], [0.8, '#e98a7a'], [1, '#ffd9a0']]);
  for (let i = 0; i < 50; i++) {
    ctx.fillStyle = `rgba(255,255,255,${(0.2 + rnd() * 0.6) * 0.7})`;
    ctx.fillRect(rnd() * W, rnd() * hz * 0.4, 1.2, 1.2);
  }
  cloud(ctx, W * 0.7, hz * 0.6, W * 0.24, 'rgba(255,180,170,0.4)');
  cloud(ctx, W * 0.2, hz * 0.75, W * 0.16, 'rgba(255,200,170,0.35)');
  // 새해 첫 해: 수평선에서 반쯤 솟음
  const r = Math.min(W, H) * 0.08;
  const sx = W * 0.36;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, hz);
  ctx.clip();
  sun(ctx, sx, hz + r * 0.2, r, '#fff0c4', 'rgba(255,205,140,0.6)');
  ctx.restore();
  sea(ctx, W, H, hz, '#33407a', '#0e1534', sx, 'rgba(255,214,150,A)', rnd);
  // 파도에 부서지는 바위 해안 (오른쪽 곶)
  const cy = H * 0.6;
  ctx.fillStyle = '#2a2236';
  ctx.beginPath();
  ctx.moveTo(W * 0.48, H);
  ctx.lineTo(W * 0.5, cy + H * 0.05);
  ctx.lineTo(W * 0.58, cy - H * 0.01);
  ctx.lineTo(W * 0.66, cy - H * 0.05);
  ctx.lineTo(W * 0.8, cy - H * 0.07);
  ctx.lineTo(W, cy - H * 0.08);
  ctx.lineTo(W, H);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,190,140,0.25)';
  ctx.beginPath();
  ctx.moveTo(W * 0.5, cy + H * 0.05);
  ctx.lineTo(W * 0.58, cy - H * 0.01);
  ctx.lineTo(W * 0.66, cy - H * 0.05);
  ctx.lineTo(W * 0.66, cy - H * 0.035);
  ctx.lineTo(W * 0.58, cy + H * 0.005);
  ctx.closePath();
  ctx.fill();
  // 앞 바위들과 흰 물보라
  ctx.fillStyle = '#231c2e';
  for (const [x, w, h] of [[0.08, 0.14, 0.03], [0.24, 0.1, 0.02], [0.4, 0.12, 0.035]]) {
    ctx.beginPath();
    ctx.ellipse(W * x, cy + H * 0.06, W * w / 2, H * h, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,250,240,0.7)';
  for (let i = 0; i < 40; i++) {
    const x = W * (0.02 + rnd() * 0.5);
    const y = cy + H * (0.05 + rnd() * 0.02);
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + rnd() * 1.6, 0, TAU);
    ctx.fill();
  }
  // 하얀 등대 (곶 끝)
  const lx = W * 0.88;
  const lb = cy - H * 0.075;
  const lh = H * 0.2;
  ctx.fillStyle = '#f4efe6';
  ctx.beginPath();
  ctx.moveTo(lx - lh * 0.12, lb);
  ctx.lineTo(lx - lh * 0.08, lb - lh);
  ctx.lineTo(lx + lh * 0.08, lb - lh);
  ctx.lineTo(lx + lh * 0.12, lb);
  ctx.fill();
  ctx.fillStyle = 'rgba(80,60,90,0.35)';
  ctx.beginPath();
  ctx.moveTo(lx + lh * 0.02, lb);
  ctx.lineTo(lx + lh * 0.02, lb - lh);
  ctx.lineTo(lx + lh * 0.08, lb - lh);
  ctx.lineTo(lx + lh * 0.12, lb);
  ctx.fill();
  ctx.fillStyle = '#3a2c40';
  ctx.fillRect(lx - lh * 0.11, lb - lh - lh * 0.03, lh * 0.22, lh * 0.03);
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(lx - lh * 0.06, lb - lh - lh * 0.13, lh * 0.12, lh * 0.1);
  ctx.fillStyle = '#3a2c40';
  ctx.beginPath();
  ctx.moveTo(lx - lh * 0.09, lb - lh - lh * 0.13);
  ctx.lineTo(lx, lb - lh - lh * 0.22);
  ctx.lineTo(lx + lh * 0.09, lb - lh - lh * 0.13);
  ctx.fill();
  // 등대 불빛
  const glow = ctx.createRadialGradient(lx, lb - lh * 1.08, 0, lx, lb - lh * 1.08, lh * 0.4);
  glow.addColorStop(0, 'rgba(255,240,190,0.7)');
  glow.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(lx - lh * 0.4, lb - lh * 1.5, lh * 0.8, lh * 0.8);
  // 커다란 빨간 소망 우체통
  const mx = W * 0.68;
  const mb = cy - H * 0.05;
  const mh = H * 0.11;
  const mw = mh * 0.62;
  ctx.fillStyle = '#c8323a';
  ctx.beginPath();
  ctx.moveTo(mx - mw / 2, mb);
  ctx.lineTo(mx - mw / 2, mb - mh + mw / 2);
  ctx.arc(mx, mb - mh + mw / 2, mw / 2, Math.PI, 0);
  ctx.lineTo(mx + mw / 2, mb);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(mx + mw * 0.15, mb - mh + mw / 2, mw * 0.35, mh - mw / 2);
  ctx.fillStyle = '#2a1a22';
  ctx.fillRect(mx - mw * 0.3, mb - mh * 0.68, mw * 0.6, mh * 0.07);
  ctx.fillStyle = '#ffe6c8';
  ctx.fillRect(mx - mw * 0.22, mb - mh * 0.45, mw * 0.44, mh * 0.16);
  // 우체통 옆에서 소원을 넣는 사람 (실루엣)
  ctx.fillStyle = '#1a1222';
  const px = mx - mw * 1.1;
  ctx.beginPath();
  ctx.arc(px, mb - 17, 3, 0, TAU);
  ctx.fill();
  ctx.fillRect(px - 3, mb - 14, 6, 14);
  // 갈매기
  ctx.strokeStyle = 'rgba(255,245,230,0.8)';
  ctx.lineWidth = 1.4;
  for (const [x, y, s] of [[0.55, 0.22, 6], [0.62, 0.18, 4]]) {
    ctx.beginPath();
    ctx.moveTo(W * x - s, H * y);
    ctx.quadraticCurveTo(W * x - s / 2, H * y - s * 0.6, W * x, H * y);
    ctx.quadraticCurveTo(W * x + s / 2, H * y - s * 0.6, W * x + s, H * y);
    ctx.stroke();
  }
}
