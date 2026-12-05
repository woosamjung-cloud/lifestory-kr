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
    for (let x = -span * 0.5; x < W + span; x += span) {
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

  function drawTrain(t, rail) {
    const u = Math.min(W, H * 0.62) / 100; // 열차 단위
    const bob = reduce ? 0 : Math.sin(t / 260) * u * 0.25;
    const x0 = W * 0.5 - u * 46; // 열차 왼쪽 끝 (객차 2량 + 기관차)
    const base = rail - u * 1.2;
    // 헤드라이트 빛줄기 (오른쪽으로)
    const hx = x0 + u * 93;
    const hy = base - u * 11 + bob;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beam = ctx.createLinearGradient(hx, hy, hx + W * 0.5, hy);
    beam.addColorStop(0, 'rgba(255,236,170,0.55)');
    beam.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(hx, hy - u * 1.2);
    ctx.lineTo(hx + W * 0.5, hy - u * 9);
    ctx.lineTo(hx + W * 0.5, hy + u * 7);
    ctx.lineTo(hx, hy + u * 1.2);
    ctx.fill();
    ctx.restore();

    // 바퀴
    const wheel = (cx, rad) => {
      ctx.fillStyle = '#1b1426';
      ctx.beginPath();
      ctx.arc(cx, base, rad, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#8a6a55';
      ctx.lineWidth = u * 0.5;
      const a = reduce ? 0 : t / 180;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rad * 0.7, base + Math.sin(a) * rad * 0.7);
      ctx.lineTo(cx - Math.cos(a) * rad * 0.7, base - Math.sin(a) * rad * 0.7);
      ctx.stroke();
    };

    // 객차 2량: 붉은 몸통 + 크림색 띠 + 따뜻한 창문 + 지붕을 덮은 조각 이불
    for (let c = 0; c < 2; c++) {
      const cx = x0 + c * u * 30;
      const top = base - u * 17 + bob;
      ctx.fillStyle = '#9f3a36';
      roundRect(ctx, cx, top, u * 28, u * 15, u * 2.2);
      ctx.fill();
      ctx.fillStyle = '#f0dcb8';
      ctx.fillRect(cx, top + u * 10.5, u * 28, u * 1.4);
      // 창문 (안에서 새어 나오는 불빛)
      for (let w = 0; w < 3; w++) {
        const wx = cx + u * (3 + w * 8.2);
        const wy = top + u * 3.6;
        const g = ctx.createLinearGradient(0, wy, 0, wy + u * 5);
        g.addColorStop(0, '#ffe39a');
        g.addColorStop(1, '#f2a65a');
        ctx.fillStyle = g;
        roundRect(ctx, wx, wy, u * 5.6, u * 5, u * 1);
        ctx.fill();
        // 창 안에 꾸벅 조는 머리 하나
        if ((w + c) % 2 === 0) {
          ctx.fillStyle = 'rgba(70,40,40,0.55)';
          ctx.beginPath();
          ctx.arc(wx + u * 2.8, wy + u * 4.2 + Math.sin(t / 700 + w) * u * 0.25, u * 1.5, Math.PI, 0);
          ctx.fill();
        }
      }
      quilt(cx - u * 1, top - u * 1.6, u * 30, u, c, t);
      wheel(cx + u * 6, u * 2.6);
      wheel(cx + u * 22, u * 2.6);
      // 연결부
      if (c === 0) {
        ctx.fillStyle = '#2a1d2c';
        ctx.fillRect(cx + u * 28, base - u * 6 + bob, u * 2, u * 2);
      }
    }

    // 기관차 (오른쪽): 둥근 보일러 + 운전실 + 굴뚝(수면 모자) + 헤드라이트
    const lx = x0 + u * 60;
    const lt = base - u * 20 + bob;
    ctx.fillStyle = '#2a2140';
    ctx.fillRect(lx, base - u * 6 + bob, u * 33, u * 3.5); // 차대
    ctx.fillStyle = '#b8433c';
    roundRect(ctx, lx, lt, u * 12, u * 15, u * 2); // 운전실
    ctx.fill();
    ctx.fillStyle = '#ffd88a';
    roundRect(ctx, lx + u * 3, lt + u * 3, u * 6, u * 5, u * 1);
    ctx.fill();
    ctx.fillStyle = '#7d2b2a';
    roundRect(ctx, lx - u * 1, lt - u * 2, u * 14, u * 2.6, u * 1.2); // 운전실 지붕
    ctx.fill();
    const boil = ctx.createLinearGradient(0, lt + u * 4, 0, lt + u * 15);
    boil.addColorStop(0, '#d0574c');
    boil.addColorStop(1, '#8e302e');
    ctx.fillStyle = boil;
    roundRect(ctx, lx + u * 11, lt + u * 5, u * 21, u * 10, u * 5); // 보일러
    ctx.fill();
    ctx.fillStyle = '#f0dcb8';
    for (const bx of [16, 23]) ctx.fillRect(lx + u * bx, lt + u * 5, u * 0.9, u * 10);
    // 헤드라이트
    ctx.fillStyle = '#fff4c8';
    ctx.beginPath();
    ctx.arc(hx - u * 0.5, hy, u * 1.6, 0, TAU);
    ctx.fill();
    // 굴뚝 + 수면 모자 (줄무늬 고깔 + 방울이 흔들)
    const chx = lx + u * 26;
    const cht = lt - u * 1;
    ctx.fillStyle = '#2a2140';
    ctx.fillRect(chx - u * 1.6, cht, u * 3.2, u * 6.5);
    const sway = reduce ? 0 : Math.sin(t / 600) * 0.12;
    ctx.save();
    ctx.translate(chx, cht + u * 0.4);
    ctx.rotate(-0.35 + sway);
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
    wheel(lx + u * 6, u * 3.2);
    wheel(lx + u * 17, u * 4);
    wheel(lx + u * 27, u * 4);
    // 기관차 앞 배장기
    ctx.fillStyle = '#2a2140';
    ctx.beginPath();
    ctx.moveTo(lx + u * 32, base - u * 5 + bob);
    ctx.lineTo(lx + u * 36, base + u * 0.5);
    ctx.lineTo(lx + u * 31, base + u * 0.5);
    ctx.fill();

    // 베개 같은 연기 구름 + 'z'
    if (!reduce && t - lastPuff > 900) {
      lastPuff = t;
      puffs.push({ t0: t, x: chx, y: cht - u * 4, z: puffs.length % 3 === 0 });
      if (puffs.length > 10) puffs.shift();
    }
    for (const p of puffs) {
      const k = (t - p.t0) / 7000;
      if (k > 1) continue;
      const px = p.x - k * W * 0.35;
      const py = p.y - k * H * 0.16 - Math.sin(k * 6) * u;
      const rad = u * (2.5 + k * 7);
      ctx.fillStyle = `rgba(255,236,236,${(0.5 * (1 - k)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, TAU);
      ctx.arc(px + rad * 0.9, py + rad * 0.2, rad * 0.75, 0, TAU);
      ctx.arc(px - rad * 0.8, py + rad * 0.3, rad * 0.65, 0, TAU);
      ctx.fill();
      if (p.z) {
        ctx.fillStyle = `rgba(255,248,230,${(0.85 * (1 - k)).toFixed(3)})`;
        ctx.font = `700 ${Math.round(u * (3 + k * 3))}px "Noto Sans KR", sans-serif`;
        ctx.fillText('z', px + rad * 1.2, py - rad * 0.9);
      }
    }
    if (reduce) {
      ctx.fillStyle = 'rgba(255,236,236,0.4)';
      ctx.beginPath();
      ctx.arc(chx - u * 6, cht - u * 9, u * 5, 0, TAU);
      ctx.fill();
    }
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

  // 조각 이불: 객차 지붕을 덮고 옆으로 물결 모양 자락이 늘어짐 (바람에 살랑)
  function quilt(x, y, w, u, seed, t) {
    const drop = u * 6.5;
    const n = 6;
    const flutter = (i) => (reduce ? 0 : Math.sin(t / 420 + i * 1.3 + seed) * u * 0.6);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x + u * 1.5, y);
    ctx.quadraticCurveTo(x + w / 2, y - u * 2.2, x + w - u * 1.5, y);
    ctx.lineTo(x + w, y + drop * 0.6);
    for (let i = n; i >= 0; i--) {
      const px = x + (w * i) / n;
      const py = y + drop + flutter(i);
      ctx.quadraticCurveTo(px + w / n / 2, py + u * 1.6, px, py);
    }
    ctx.lineTo(x, y + drop * 0.6);
    ctx.closePath();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = u * 2;
    ctx.shadowOffsetY = u * 0.8;
    ctx.fillStyle = '#f2e3c6';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
    // 조각 천
    const cols = ['#e99a9a', '#9cc7b4', '#f2c46d', '#93aee0', '#d7a5d8', '#f3ead8'];
    const ps = u * 4.2;
    let k = seed * 3;
    for (let py = y - u * 3; py < y + drop + u * 3; py += ps) {
      for (let px = x; px < x + w; px += ps) {
        ctx.fillStyle = cols[k++ % cols.length];
        ctx.fillRect(px, py, ps - u * 0.25, ps - u * 0.25);
      }
      k += 2;
    }
    // 바느질 땀 (점선)
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = u * 0.35;
    ctx.setLineDash([u * 0.8, u * 0.7]);
    for (let px = x + ps; px < x + w; px += ps) {
      ctx.beginPath();
      ctx.moveTo(px - u * 0.12, y - u * 3);
      ctx.lineTo(px - u * 0.12, y + drop + u * 3);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // 이불 위 볼록한 그늘 (솜이 든 느낌)
    const sh = ctx.createLinearGradient(0, y - u * 2, 0, y + drop + u * 2);
    sh.addColorStop(0, 'rgba(255,255,255,0.25)');
    sh.addColorStop(1, 'rgba(60,20,40,0.35)');
    ctx.fillStyle = sh;
    ctx.fillRect(x, y - u * 3, w, drop + u * 6);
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
