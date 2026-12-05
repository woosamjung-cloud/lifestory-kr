// 첫 화면 영화 포스터: 새벽 바다 다리 위를 달리는 '이불특급열차'
// 열차 지붕에 조각 이불이 덮여 있고, 굴뚝엔 수면 모자, 연기는 베개 구름처럼 피어오르며 'z' 가 떠다님.
// (직접 그린 그림 · 캔버스로만 그려서 파일이 가벼움)
const TAU = Math.PI * 2;

export function startPoster(canvas) {
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0;
  let H = 0;
  let raf = 0;
  let running = false;
  let r = 7;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const stars = Array.from({ length: 90 }, () => ({ x: rnd(), y: rnd() ** 1.6 * 0.5, s: 0.4 + rnd() * 1.2, p: rnd() * TAU }));
  const puffs = [];
  let lastPuff = 0;

  function size() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const rc = canvas.getBoundingClientRect();
    W = rc.width;
    H = rc.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(t) {
    if (!W || !H) return;
    const hz = H * 0.6; // 수평선
    // 하늘: 깊은 남색 → 보랏빛 → 동틀 녘 분홍·주황
    const sky = ctx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#0a0f2c');
    sky.addColorStop(0.45, '#2b1f4e');
    sky.addColorStop(0.78, '#a2486a');
    sky.addColorStop(1, '#f3a25e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, hz + 1);
    // 별 (위쪽일수록 또렷)
    for (const s of stars) {
      const a = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t / 900 + s.p))) * (1 - s.y * 1.6);
      if (a <= 0.02) continue;
      ctx.fillStyle = `rgba(255,246,225,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H, s.s, 0, TAU);
      ctx.fill();
    }
    // 초승달
    const mx = W * 0.16;
    const my = H * 0.08;
    ctx.fillStyle = 'rgba(255,240,205,0.9)';
    ctx.beginPath();
    ctx.arc(mx, my, W * 0.035, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(mx + W * 0.014, my - W * 0.008, W * 0.032, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // 떠오르는 해: 수평선 위로 반쯤
    const sx = W * 0.7;
    const sr = W * 0.12;
    const glow = ctx.createRadialGradient(sx, hz, sr * 0.5, sx, hz, sr * 4.5);
    glow.addColorStop(0, 'rgba(255,214,140,0.65)');
    glow.addColorStop(0.35, 'rgba(255,150,110,0.25)');
    glow.addColorStop(1, 'rgba(255,150,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, hz);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, hz);
    ctx.clip();
    const disk = ctx.createLinearGradient(0, hz - sr, 0, hz);
    disk.addColorStop(0, '#fff3c8');
    disk.addColorStop(1, '#ffb45c');
    ctx.fillStyle = disk;
    ctx.beginPath();
    ctx.arc(sx, hz + sr * 0.15, sr, 0, TAU);
    ctx.fill();
    ctx.restore();
    // 먼 섬 능선
    ctx.fillStyle = '#4a2a52';
    ctx.beginPath();
    ctx.moveTo(0, hz);
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const hgt = (Math.sin(u * 7.3 + 1) * 0.5 + 0.5) * (u < 0.45 ? 0.028 : 0.012) * H;
      ctx.lineTo(u * W, hz - hgt);
    }
    ctx.lineTo(W, hz);
    ctx.fill();
    // 바다: 해 그림자 반짝임
    const sea = ctx.createLinearGradient(0, hz, 0, H);
    sea.addColorStop(0, '#5b3a63');
    sea.addColorStop(0.35, '#2a2148');
    sea.addColorStop(1, '#0d0f24');
    ctx.fillStyle = sea;
    ctx.fillRect(0, hz, W, H - hz);
    for (let i = 0; i < 26; i++) {
      const yy = hz + 3 + (i / 26) ** 1.5 * (H - hz) * 0.9;
      const k = 1 - i / 26;
      const wob = Math.sin(t / 700 + i * 1.7) * W * 0.02;
      const len = W * (0.05 + 0.18 * (i / 26)) * (0.6 + 0.4 * Math.sin(t / 900 + i));
      ctx.fillStyle = `rgba(255,200,140,${(0.45 * k).toFixed(3)})`;
      ctx.fillRect(sx - len / 2 + wob, yy, len, 1.4 + i * 0.06);
    }

    drawWhale(t, hz);

    // 바다 위 다리 (아치가 이어진 철길)
    const rail = hz + H * 0.035;
    ctx.fillStyle = '#160f2a';
    ctx.fillRect(0, rail, W, H * 0.012);
    const span = W * 0.16;
    const scroll = reduce ? 0 : ((t / 9) % span); // 다리 기둥이 뒤로 흘러가 열차가 달리는 느낌
    for (let x = -span * 1.5 + span - scroll; x < W + span; x += span) {
      ctx.beginPath();
      ctx.moveTo(x, rail + H * 0.01);
      ctx.lineTo(x + span, rail + H * 0.01);
      ctx.lineTo(x + span, rail + H * 0.07);
      ctx.arc(x + span / 2, rail + H * 0.07, span * 0.38, 0, Math.PI, true);
      ctx.lineTo(x, rail + H * 0.07);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x - W * 0.012, rail + H * 0.01, W * 0.024, H * 0.12);
    }
    // 다리 그림자가 물에 일렁임
    ctx.fillStyle = 'rgba(10,8,25,0.35)';
    ctx.fillRect(0, rail + H * 0.13, W, H * 0.02);

    drawTrain(t, rail);
  }

  // 이불특급열차: 매끈한 유선형 특급열차가 오른쪽의 '이불 터널'(거대한 조각 이불) 속으로 쏙 들어가는 중.
  // 뒤쪽 꼬리 칸은 유선형, 객차 지붕엔 조각 이불, 머리 쪽은 이미 이불 속. 이불 위로 z 가 떠오름.
  function drawTrain(t, rail) {
    const u = Math.min(W, H * 0.62) / 100; // 열차 단위
    const base = rail - u * 0.6; // 바퀴가 닿는 높이
    const bob = reduce ? 0 : Math.sin(t / 170) * u * 0.12;
    const mouth = W * (W < 600 ? 0.6 : 0.72); // 이불 터널 입구 (좁은 화면에선 이불이 더 보이게 왼쪽으로)
    const tH = u * 34; // 이불 높이
    const carH = u * 11.5;
    const top = base - u * 3 - carH + bob; // 차체 위
    const bot = base - u * 3 + bob; // 차체 아래

    // 1) 터널 안쪽: 이불 속 따뜻한 불빛
    const inner = ctx.createRadialGradient(mouth + u * 4, base - u * 9, u, mouth + u * 4, base - u * 9, u * 26);
    inner.addColorStop(0, 'rgba(255,214,150,0.95)');
    inner.addColorStop(0.45, 'rgba(240,150,100,0.55)');
    inner.addColorStop(1, 'rgba(120,60,70,0)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.ellipse(mouth + u * 4, base - u * 2, u * 13, u * 19, 0, Math.PI, 0);
    ctx.fill();

    // 2) 속도선 (특급!)
    if (!reduce) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 9; i++) {
        const y = top + u * (1.5 + i * 1.4);
        const k = ((t / 500 + i * 0.37) % 1);
        const x = W * 0.02 + (1 - k) * W * 0.25;
        const len = u * (10 + (i % 3) * 8);
        const g = ctx.createLinearGradient(x, 0, x + len, 0);
        g.addColorStop(0, 'rgba(255,240,220,0)');
        g.addColorStop(1, `rgba(255,240,220,${(0.35 * (1 - k)).toFixed(3)})`);
        ctx.fillStyle = g;
        ctx.fillRect(x, y, len, Math.max(1, u * 0.25));
      }
      ctx.restore();
    }

    // 3) 차량: 꼬리 칸(유선형) + 객차 + 머리 칸(입구 안쪽으로 이어짐)
    const carL = u * 27;
    const gap = u * 1.2;
    const cars = [];
    let x = mouth + u * 8; // 머리 칸 끝(이불 속)
    for (let i = 0; i < 4; i++) {
      x -= carL;
      cars.push(x);
      x -= gap;
    }
    cars.reverse(); // 왼쪽(꼬리)부터
    const tailX = cars[0];
    const bogie = (cx) => {
      ctx.fillStyle = '#1a1426';
      ctx.fillRect(cx - u * 4, bot - u * 0.2, u * 8, u * 1.6);
      for (const dx of [-2.4, 2.4]) {
        ctx.beginPath();
        ctx.arc(cx + dx * u, base - u * 0.9, u * 1.5, 0, TAU);
        ctx.fill();
      }
    };
    cars.forEach((cx, i) => {
      const tail = i === 0;
      // 차체 (크림색, 아래는 남색 치마)
      const body = new Path2D();
      if (tail) {
        // 유선형 꼬리: 위에서 아래로 길게 깎인 둥근 끝
        body.moveTo(cx + carL, top);
        body.lineTo(cx + u * 11, top);
        body.bezierCurveTo(cx + u * 4, top, cx - u * 3, bot - u * 3.5, cx - u * 4, bot - u * 0.8);
        body.quadraticCurveTo(cx - u * 4, bot, cx - u * 2, bot);
        body.lineTo(cx + carL, bot);
      } else {
        const r = u * 2.2;
        body.moveTo(cx + r, top);
        body.lineTo(cx + carL - r, top);
        body.quadraticCurveTo(cx + carL, top, cx + carL, top + r);
        body.lineTo(cx + carL, bot);
        body.lineTo(cx, bot);
        body.lineTo(cx, top + r);
        body.quadraticCurveTo(cx, top, cx + r, top);
      }
      body.closePath();
      const bg = ctx.createLinearGradient(0, top, 0, bot);
      bg.addColorStop(0, '#fbf1df');
      bg.addColorStop(0.7, '#e9d6b8');
      bg.addColorStop(1, '#b9a184');
      ctx.fillStyle = bg;
      ctx.fill(body);
      ctx.save();
      ctx.clip(body);
      // 창문 띠 (이어진 남색 유리 + 따뜻한 불빛 창)
      const wy = top + carH * 0.22;
      const wh = carH * 0.34;
      ctx.fillStyle = '#1d2240';
      ctx.fillRect(cx - u * 6, wy, carL + u * 6, wh);
      for (let k = 0; k < 6; k++) {
        const wx = cx + u * (tail ? 9 : 2) + k * u * 3.9;
        if (wx > cx + carL - u * 3) break;
        const lg = ctx.createLinearGradient(0, wy, 0, wy + wh);
        lg.addColorStop(0, '#ffe7a8');
        lg.addColorStop(1, '#f3a85c');
        ctx.fillStyle = lg;
        ctx.fillRect(wx, wy + u * 0.5, u * 3, wh - u * 1);
        // 꾸벅 조는 승객 머리
        if ((k + i) % 3 === 0) {
          ctx.fillStyle = 'rgba(70,40,45,0.55)';
          ctx.beginPath();
          ctx.arc(wx + u * 1.5, wy + wh - u * 0.6 + Math.sin(t / 650 + k + i) * u * 0.2, u * 1.1, Math.PI, 0);
          ctx.fill();
        }
      }
      // 붉은 줄무늬 두 줄 (특급 색)
      ctx.fillStyle = '#c0443c';
      ctx.fillRect(cx - u * 6, wy + wh + u * 0.9, carL + u * 6, u * 1.3);
      ctx.fillStyle = '#e8a23d';
      ctx.fillRect(cx - u * 6, wy + wh + u * 2.5, carL + u * 6, u * 0.45);
      // 아래 치마
      ctx.fillStyle = '#2b2a4a';
      ctx.fillRect(cx - u * 6, bot - u * 1.6, carL + u * 6, u * 1.6);
      // 위쪽 반사광
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(cx - u * 6, top + u * 0.4, carL + u * 6, u * 0.5);
      ctx.restore();
      // 꼬리 칸 빨간 미등
      if (tail) {
        ctx.fillStyle = '#ff5a4a';
        ctx.beginPath();
        ctx.arc(cx - u * 2.6, bot - u * 2.4, u * 0.7, 0, TAU);
        ctx.fill();
      }
      bogie(cx + (tail ? u * 8 : u * 5));
      bogie(cx + carL - u * 5);
      // 칸 사이 연결막
      if (i > 0) {
        ctx.fillStyle = '#3a3150';
        ctx.fillRect(cx - gap, top + u * 2, gap, carH - u * 3);
      }
    });
    // 팬터그래프 (머리 칸 지붕, 가끔 파란 불꽃)
    {
      const px = cars[3] + u * 8;
      ctx.strokeStyle = '#2a2440';
      ctx.lineWidth = Math.max(1, u * 0.45);
      ctx.beginPath();
      ctx.moveTo(px - u * 3, top);
      ctx.lineTo(px + u * 1, top - u * 4);
      ctx.lineTo(px - u * 2, top - u * 7);
      ctx.moveTo(px - u * 4.5, top - u * 7);
      ctx.lineTo(px + u * 1.5, top - u * 7);
      ctx.stroke();
      if (!reduce && Math.sin(t / 97) > 0.93) {
        ctx.fillStyle = 'rgba(170,210,255,0.9)';
        ctx.beginPath();
        ctx.arc(px - u * 1.5, top - u * 7.3, u * 0.8, 0, TAU);
        ctx.fill();
      }
    }
    // 수면 모자: 머리 칸 지붕 위 (이불 속에 들어가기 직전)
    {
      const hx = cars[3] + u * 16;
      const sway = reduce ? 0 : Math.sin(t / 600) * 0.12;
      ctx.save();
      ctx.translate(hx, top + u * 0.3);
      ctx.rotate(-0.5 + sway);
      ctx.fillStyle = '#e9e1f2';
      ctx.beginPath();
      ctx.moveTo(-u * 2.6, 0);
      ctx.quadraticCurveTo(-u * 1, -u * 6, u * 5, -u * 6.5);
      ctx.lineTo(u * 2.6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#6d7fc4';
      for (let k = -1; k < 6; k++) ctx.fillRect(-u * 3 + k * u * 1.8, -u * 7, u * 0.8, u * 8);
      ctx.restore();
      ctx.fillStyle = '#f6efe2';
      ctx.fillRect(-u * 2.9, -u * 0.6, u * 5.8, u * 1.3);
      ctx.beginPath();
      ctx.arc(u * 5.2, -u * 6.5, u * 1.3, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // 4) 이불 터널: 철길 위에 폭신하게 덮인 누빔 이불. 위는 하얀 깃이 접혀 있고,
    //    아래 자락은 늘어지고, 입구는 이불 끝을 들춘 모양 (안감이 보임)
    const tl = mouth - u * 6; // 이불 왼쪽 자락
    const top0 = base - tH * 1.02; // 이불 꼭대기
    const R = W + u * 10;
    const topCurve = (path) => {
      path.moveTo(tl - u * 3, rail + u * 2);
      path.bezierCurveTo(tl - u * 5, base - tH * 0.65, tl + u * 3, top0, tl + u * 20, top0 - u * 0.5);
      path.bezierCurveTo(tl + u * 36, top0 - u * 1.5, R - u * 10, top0 - u * 3.5, R, top0 - u * 3);
    };
    const tunnel = new Path2D();
    topCurve(tunnel);
    tunnel.lineTo(R, rail + u * 2);
    // 아래 자락: 깊이가 들쭉날쭉하게 늘어진 천 (거꾸로 그려 닫음)
    const n = 7;
    for (let i = n; i >= 0; i--) {
      const px = tl - u * 3 + ((R - tl + u * 3) * i) / n;
      const fl = reduce ? 0 : Math.sin(t / 650 + i * 1.7) * u * 0.5;
      const deep = u * (4 + ((i * 5) % 3) * 1.6) + fl;
      tunnel.quadraticCurveTo(px + (R - tl) / n / 2, rail + deep, px, rail + u * 2);
    }
    tunnel.closePath();
    // 입구: 이불 끝을 들춘 부드러운 구멍
    const hole = new Path2D();
    hole.moveTo(mouth - u * 2.5, rail + u * 2);
    hole.bezierCurveTo(mouth - u * 3.5, base - u * 15, mouth + u * 2, base - u * 21, mouth + u * 7, base - u * 20.5);
    hole.bezierCurveTo(mouth + u * 12, base - u * 20, mouth + u * 14, base - u * 13, mouth + u * 13.5, rail + u * 2);
    hole.closePath();
    // 이불을 덮고 자는 사람: 베개를 베고 얼굴만 빼꼼 (이불 윗자락이 목을 덮음)
    const hx = Math.min(tl + u * 31, W - u * 9);
    const breath = reduce ? 0 : Math.sin(t / 1300) * u * 0.35;
    {
      ctx.save();
      ctx.translate(hx, top0 - u * 6);
      ctx.rotate(-0.06);
      ctx.fillStyle = '#fbf6ec';
      ctx.shadowColor = 'rgba(0,0,0,0.3)';
      ctx.shadowBlur = u * 1.5;
      roundRect(ctx, -u * 11, -u * 4.5, u * 22, u * 8, u * 4);
      ctx.fill();
      ctx.restore();
      const hy = top0 - u * 4.2 - breath;
      const r = u * 5.6;
      ctx.fillStyle = '#f3d3bb';
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, TAU);
      ctx.fill();
      // 수면 모자
      ctx.save();
      ctx.translate(hx, hy - r * 0.55);
      ctx.rotate(0.35);
      ctx.fillStyle = '#6d7fc4';
      ctx.beginPath();
      ctx.moveTo(-r * 1.05, r * 0.15);
      ctx.quadraticCurveTo(-r * 0.2, -r * 1.6, r * 1.6, -r * 1.2);
      ctx.lineTo(r * 1.05, r * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fbf4e8';
      roundRect(ctx, -r * 1.1, -r * 0.05, r * 2.2, r * 0.42, r * 0.2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(r * 1.65, -r * 1.2, r * 0.3, 0, TAU);
      ctx.fill();
      ctx.restore();
      // 감은 눈, 볼터치, 작은 입
      ctx.strokeStyle = '#5a3a3a';
      ctx.lineWidth = Math.max(1, u * 0.45);
      ctx.lineCap = 'round';
      for (const ex of [-0.38, 0.38]) {
        ctx.beginPath();
        ctx.arc(hx + ex * r, hy + r * 0.08, r * 0.2, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(240,120,120,0.45)';
      for (const ex of [-0.6, 0.6]) {
        ctx.beginPath();
        ctx.arc(hx + ex * r, hy + r * 0.38, r * 0.17, 0, TAU);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(hx, hy + r * 0.45, r * 0.1, 0, TAU);
      ctx.fillStyle = '#b8676a';
      ctx.fill();
      ctx.lineCap = 'butt';
    }
    const face = new Path2D();
    face.addPath(tunnel);
    face.addPath(hole);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = u * 3;
    ctx.shadowOffsetX = -u * 0.8;
    const cloth = ctx.createLinearGradient(0, top0, 0, rail + u * 5);
    cloth.addColorStop(0, '#f6c1bc');
    cloth.addColorStop(1, '#c97c8a');
    ctx.fillStyle = cloth;
    ctx.fill(face, 'evenodd');
    ctx.restore();
    ctx.save();
    ctx.clip(face, 'evenodd');
    // 누빔: 마름모 칸마다 솜이 볼록
    const qs = u * 7;
    for (let j = 0, py = top0 - u * 6; py < rail + u * 8; j++, py += qs / 2) {
      for (let px = tl - u * 8 + (j % 2) * qs / 2; px < R; px += qs) {
        const g = ctx.createRadialGradient(px - u, py - u, 0, px, py, qs * 0.62);
        g.addColorStop(0, 'rgba(255,240,236,0.5)');
        g.addColorStop(1, 'rgba(255,240,236,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - qs, py - qs, qs * 2, qs * 2);
      }
    }
    ctx.strokeStyle = 'rgba(130,60,80,0.45)';
    ctx.lineWidth = Math.max(1, u * 0.35);
    ctx.setLineDash([u * 0.9, u * 0.7]);
    const span = R - tl + tH * 2;
    for (let d = -tH * 2; d < span; d += qs) {
      ctx.beginPath();
      ctx.moveTo(tl - u * 8 + d, top0 - u * 8);
      ctx.lineTo(tl - u * 8 + d + tH * 1.6, top0 - u * 8 + tH * 1.6);
      ctx.moveTo(tl - u * 8 + d, top0 - u * 8);
      ctx.lineTo(tl - u * 8 + d - tH * 1.6, top0 - u * 8 + tH * 1.6);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // 아래로 갈수록 그늘 + 자락의 주름
    const puff = ctx.createLinearGradient(0, top0, 0, rail + u * 6);
    puff.addColorStop(0, 'rgba(255,255,255,0.25)');
    puff.addColorStop(0.55, 'rgba(255,255,255,0)');
    puff.addColorStop(1, 'rgba(60,20,40,0.5)');
    ctx.fillStyle = puff;
    ctx.fillRect(tl - u * 8, top0 - u * 8, R, tH * 1.6);
    ctx.strokeStyle = 'rgba(90,30,50,0.3)';
    ctx.lineWidth = u * 0.8;
    for (let i = 1; i < 6; i++) {
      const fx = mouth + u * 14 + i * u * 6;
      ctx.beginPath();
      ctx.moveTo(fx, rail - u * 6);
      ctx.quadraticCurveTo(fx + u * 1.5, rail, fx + u * 0.5, rail + u * 5);
      ctx.stroke();
    }
    // 위쪽 접힌 깃 (하얀 홑청이 넘어와 있음)
    const cuff = new Path2D();
    topCurve(cuff);
    ctx.save();
    ctx.beginPath();
    ctx.rect(tl + u * 4, top0 - u * 12, R, u * 20); // 깃은 윗부분에만
    ctx.clip();
    ctx.lineWidth = u * 10;
    ctx.strokeStyle = '#fbf4e8';
    ctx.stroke(cuff);
    ctx.save();
    ctx.translate(0, u * 3.3);
    ctx.lineWidth = u * 0.7;
    ctx.strokeStyle = '#9cc7b4';
    ctx.stroke(cuff);
    ctx.translate(0, u * 1.7);
    ctx.lineWidth = u * 1.4;
    ctx.strokeStyle = 'rgba(120,50,70,0.35)';
    ctx.stroke(cuff);
    ctx.restore();
    ctx.restore();
    // 노을빛 테두리
    ctx.lineWidth = u * 1.2;
    ctx.strokeStyle = 'rgba(255,200,140,0.4)';
    ctx.stroke(tunnel);
    ctx.restore();
    // 들춘 이불 끝: 안감(크림색)이 말려 올라간 모습
    ctx.lineWidth = u * 1.5;
    ctx.strokeStyle = '#fbf0dc';
    ctx.stroke(hole);
    ctx.lineWidth = u * 0.6;
    ctx.strokeStyle = 'rgba(150,80,90,0.55)';
    ctx.stroke(hole);
    // 5) 이불 속에서 새근새근: z 가 떠오름
    if (!reduce && t - lastPuff > 1300) {
      lastPuff = t;
      puffs.push({ t0: t, x: hx + u * (4 + Math.random() * 3), y: top0 - u * 12 });
      if (puffs.length > 6) puffs.shift();
    }
    for (const p of puffs) {
      const kk = (t - p.t0) / 5200;
      if (kk > 1) continue;
      ctx.fillStyle = `rgba(255,248,230,${(0.9 * Math.sin(kk * Math.PI)).toFixed(3)})`;
      ctx.font = `700 ${Math.round(u * (3 + kk * 4))}px "Noto Sans KR", sans-serif`;
      ctx.fillText('z', p.x + Math.sin(kk * 5) * u * 2 - kk * u * 6, p.y - kk * H * 0.12);
    }
    // 열차 그림자가 다리에
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(tailX - u * 4, rail + u * 0.2, mouth - tailX, u * 0.8);
  }

  // 꿈의 고래: 열차 뒤 바다에서 하늘로 솟구치는 빛나는 혹등고래 (야광 플랑크톤이 몸에서 쏟아져 내림)
  const sparks = Array.from({ length: 420 }, () => ({ a: rnd(), b: rnd() * 2 - 1, s: 0.5 + rnd() * 1.6, p: rnd() * TAU, f: rnd() }));
  function drawWhale(t, hz) {
    const L = Math.min(W * 0.82, H * 0.5); // 몸길이
    const bx = W * 0.34; // 물을 박차고 나온 자리
    const rise = reduce ? 0 : Math.sin(t / 2600) * L * 0.012; // 천천히 숨 쉬듯
    const ang = -1.22; // 하늘로 솟구침 (머리가 위, 살짝 오른쪽)
    // 물 위 빛 번짐
    const pool = ctx.createRadialGradient(bx, hz + H * 0.02, 0, bx, hz + H * 0.02, W * 0.5);
    pool.addColorStop(0, 'rgba(130,255,230,0.6)');
    pool.addColorStop(0.4, 'rgba(60,200,210,0.22)');
    pool.addColorStop(1, 'rgba(60,190,200,0)');
    ctx.fillStyle = pool;
    ctx.fillRect(0, hz - H * 0.15, W, H * 0.4);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, hz); // 물속에 잠긴 꼬리 쪽은 안 보이게
    ctx.clip();
    ctx.save();
    ctx.translate(bx, hz + L * 0.12 - rise);
    ctx.rotate(ang);
    const T = L * 0.2; // 몸 두께
    // 고래 둘레 빛무리 (숨 쉬듯 밝아졌다 어두워짐)
    const breath = reduce ? 1 : 0.85 + 0.15 * Math.sin(t / 1800);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(L * 0.4, 0);
    ctx.scale(1, 0.42);
    const halo = ctx.createRadialGradient(0, 0, L * 0.1, 0, 0, L * 0.85);
    halo.addColorStop(0, `rgba(90,255,220,${(0.32 * breath).toFixed(3)})`);
    halo.addColorStop(0.5, `rgba(60,200,230,${(0.12 * breath).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(60,200,230,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, L * 0.85, 0, TAU);
    ctx.fill();
    ctx.restore();
    // 몸통: 안에서 빛이 비치는 듯 밝은 청록
    const g = ctx.createLinearGradient(0, -T, 0, T);
    g.addColorStop(0, '#1f5a6e');
    g.addColorStop(0.5, '#174456');
    g.addColorStop(1, '#4fa7a3');
    const body = new Path2D();
    body.moveTo(L, -T * 0.05);
    body.bezierCurveTo(L * 0.97, -T * 0.55, L * 0.8, -T * 0.95, L * 0.55, -T);
    body.bezierCurveTo(L * 0.3, -T, L * 0.1, -T * 0.7, -L * 0.15, -T * 0.3);
    body.lineTo(-L * 0.3, -T * 0.12);
    body.lineTo(-L * 0.3, T * 0.12);
    body.bezierCurveTo(-L * 0.05, T * 0.55, L * 0.25, T * 0.95, L * 0.55, T * 0.9);
    body.bezierCurveTo(L * 0.8, T * 0.85, L * 0.96, T * 0.5, L, -T * 0.05);
    body.closePath();
    // 몸 가장자리 빛 (달빛·해 쪽)
    ctx.shadowColor = `rgba(130,255,235,${(0.95 * breath).toFixed(3)})`;
    ctx.shadowBlur = L * 0.12;
    ctx.fillStyle = g;
    ctx.fill(body);
    ctx.fill(body); // 두 번 칠해 빛 번짐을 진하게
    ctx.shadowColor = 'transparent';
    // 테두리 빛선
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(170,255,240,${(0.55 * breath).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, L * 0.007);
    ctx.stroke(body);
    ctx.restore();
    // 배 주름
    ctx.save();
    ctx.clip(body);
    ctx.strokeStyle = 'rgba(170,235,230,0.32)';
    ctx.lineWidth = Math.max(1, L * 0.004);
    for (let i = 0; i < 9; i++) {
      const yy = T * (0.2 + i * 0.08);
      ctx.beginPath();
      ctx.moveTo(L * 0.95 - i * L * 0.012, yy);
      ctx.quadraticCurveTo(L * 0.68, yy + T * 0.07, L * 0.36, yy + T * 0.03);
      ctx.stroke();
    }
    // 몸 위 야광 점 (반짝)
    ctx.globalCompositeOperation = 'lighter';
    for (const sp of sparks) {
      const x = -L * 0.25 + sp.a * L * 1.2;
      const y = sp.b * T * 0.95;
      const tw = 0.5 + 0.5 * Math.sin(t / 500 + sp.p);
      const a = (0.25 + 0.75 * tw * (sp.b > 0 ? 1 : 0.7)) * breath;
      ctx.fillStyle = `rgba(150,255,230,${a.toFixed(3)})`;
      ctx.fillRect(x, y, sp.s * 1.3, sp.s * 1.3);
      // 몇 개는 별처럼 크게 반짝
      if (sp.s > 1.7 && tw > 0.8) {
        const gl = ctx.createRadialGradient(x, y, 0, x, y, sp.s * 6);
        gl.addColorStop(0, `rgba(200,255,245,${(0.7 * a).toFixed(3)})`);
        gl.addColorStop(1, 'rgba(150,255,230,0)');
        ctx.fillStyle = gl;
        ctx.fillRect(x - sp.s * 6, y - sp.s * 6, sp.s * 12, sp.s * 12);
      }
    }
    ctx.restore();
    // 혹등고래 머리의 혹들 (알아보기 쉽게)
    ctx.fillStyle = 'rgba(150,220,215,0.45)';
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.arc(L * (0.97 - i * 0.045), -T * (0.18 + i * 0.07), Math.max(1, L * 0.008), 0, TAU);
      ctx.fill();
    }
    // 눈
    ctx.fillStyle = 'rgba(210,250,240,0.7)';
    ctx.beginPath();
    ctx.arc(L * 0.8, T * 0.1, Math.max(1.2, L * 0.008), 0, TAU);
    ctx.fill();
    // 긴 가슴지느러미 (천천히 펄럭)
    const flap = reduce ? 0.2 : Math.sin(t / 1400) * 0.18;
    ctx.save();
    ctx.translate(L * 0.64, T * 0.55);
    ctx.rotate(1.0 + flap);
    const fg = ctx.createLinearGradient(0, 0, L * 0.34, 0);
    fg.addColorStop(0, '#173a4c');
    fg.addColorStop(1, '#6fb0b0');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(0, -T * 0.12);
    ctx.quadraticCurveTo(L * 0.18, -T * 0.22, L * 0.36, -T * 0.02);
    ctx.quadraticCurveTo(L * 0.18, T * 0.14, 0, T * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.restore();
    // 몸에서 쏟아져 내리는 빛 물줄기 (중력으로 떨어지며 흐려짐)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    for (let i = 0; i < 340; i++) {
      const sp = sparks[i];
      const along = -0.2 + sp.a * 0.9; // 몸 아랫면 어디서 떨어지는지
      const ox = bx + cos * along * L - sin * T * 0.85;
      const oy = hz + L * 0.12 - rise + sin * along * L + cos * T * 0.85;
      const k = ((t / 2400 + sp.f) % 1); // 떨어진 정도
      const x = ox + sp.b * L * 0.04 + k * L * 0.05;
      const y = oy + k * k * (hz - oy + H * 0.02);
      if (y > hz + 2) continue;
      ctx.fillStyle = `rgba(160,255,235,${(0.85 * (1 - k)).toFixed(3)})`;
      ctx.fillRect(x, y, sp.s * 1.4, sp.s * (1.5 + k * 3.5));
    }
    // 물보라 (물 위 하얗게 부서짐)
    for (let i = 0; i < 40; i++) {
      const sp = sparks[i + 340];
      const ph = (t / 1600 + sp.f) % 1;
      const x = bx - L * 0.12 + sp.a * L * 0.35;
      const y = hz - Math.sin(ph * Math.PI) * H * 0.05 * sp.s;
      ctx.fillStyle = `rgba(210,255,245,${(0.5 * Math.sin(ph * Math.PI)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, sp.s * 1.3, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function loop(t) {
    if (!running) return;
    draw(t);
    raf = requestAnimationFrame(loop);
  }

  const ro = new ResizeObserver(() => {
    size();
    draw(performance.now());
  });
  ro.observe(canvas);
  size();
  draw(performance.now());

  return {
    play() {
      if (running || reduce) return;
      running = true;
      raf = requestAnimationFrame(loop);
    },
    pause() {
      running = false;
      cancelAnimationFrame(raf);
    },
  };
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
