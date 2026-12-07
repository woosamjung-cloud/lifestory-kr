// 승차권과 인증 카드 이미지 만들기 (인스타그램 4:5 비율, 1080x1350)

import { PLACES, formatHM, formatDateKo } from './sun.js';
import { renderPortrait, CHAR_LIST } from './characters.js';
import { roundRect } from './scene.js';
import { localizeCtx } from './i18n.js';


const W = 1080;
const H = 1350;
const FONT = '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
// 영어 글자는 Playwrite US Trad, 한글은 신영복체 (글꼴에 없는 글자는 다음 글꼴로 이어짐)
const TITLE = '"Playwrite US Trad", "ShinYoungbok", "KotraHandwritingFont", "Nanum Brush Script", "Noto Sans KR", sans-serif';

// 구글 웹 글꼴은 글자 묶음별로 나눠 내려받기 때문에, 캔버스에 쓸 글자를 미리 불러옵니다.
async function loadGlyphs(text) {
  if (!document.fonts || !document.fonts.load) return;
  text += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz’·/';
  try {
    await Promise.all([document.fonts.load('300 40px "Playwrite US Trad"', text), document.fonts.load('40px "ShinYoungbok"', text), document.fonts.load('40px "KotraHandwritingFont"', text), document.fonts.load(`40px "Nanum Brush Script"`, text), document.fonts.load(`40px "Noto Sans KR"`, text), document.fonts.load(`700 40px "Noto Sans KR"`, text)]);
  } catch {
    /* 글꼴을 못 불러와도 기본 글꼴로 그립니다 */
  }
}

// 글자가 칸보다 넓으면(영어 등) 글자 크기를 줄여서 맞춤
function fitFont(ctx, text, size, family, maxW) {
  let s = size;
  ctx.font = `${s}px ${family}`;
  while (s > 18 && ctx.measureText(text).width > maxW) {
    s -= 2;
    ctx.font = `${s}px ${family}`;
  }
}

function newCanvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return c;
}

// 좌석 번호 → "3호차 17번"
// 카드·공유에 적는 사이트 주소: 예전 주소(onrender.com)로 들어와도 대표 도메인으로
export const SITE_HOST = 'theblanketexpress.com';
export function siteHost() {
  const h = typeof location !== 'undefined' ? location.host : '';
  return /(^|\.)onrender\.com$/.test(h) || h === 'www.' + SITE_HOST ? SITE_HOST : h;
}

export function seatLabel(seat, fallbackSeed = 0) {
  const n = seat != null ? seat : Math.abs(fallbackSeed) % 400;
  return `${Math.floor(n / 40) + 1}호차 ${(n % 40) + 1}번`;
}

export async function makeTicket({ name, char, color, hair = 0, pet = 0, event, seat, seed, round = false }) {
  await loadGlyphs(`방구석이불특급해돋이호해넘이열차승차권편도왕복잠옷착용출발도착내방정동진정서진승객날짜일출일몰예정좌석호차번익명의여행자년월일새해첫마지막이불밖은추우니에서봐요담요를두른후드를쓴목도리를한비니를쓴코트를입은→0123456789:${name || ''}`);
  const c = newCanvas();
  const ctx = localizeCtx(c.getContext('2d'));
  const place = PLACES[event.place];
  const east = event.place === 'east';

  // 배경: 새벽빛 / 노을빛
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  if (east) {
    bg.addColorStop(0, '#16204a');
    bg.addColorStop(0.55, '#6d4a7c');
    bg.addColorStop(1, '#ff9a5c');
  } else {
    bg.addColorStop(0, '#2a3c78');
    bg.addColorStop(0.5, '#d26f5f');
    bg.addColorStop(1, '#ffbe7a');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 승차권 종이
  const tx = 90;
  const ty = 150;
  const tw = W - 180;
  const th = H - 300;
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 40;
  ctx.fillStyle = '#fffaf0';
  roundRect(ctx, tx, ty, tw, th, 36);
  ctx.fill();
  ctx.shadowBlur = 0;

  // 머리띠
  ctx.save();
  roundRect(ctx, tx, ty, tw, th, 36);
  ctx.clip();
  ctx.fillStyle = east ? '#b9574e' : '#4c5f8f';
  ctx.fillRect(tx, ty, tw, 150);
  ctx.restore();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  fitFont(ctx, '이불특급열차', 64, TITLE, tw * 0.58);
  ctx.fillText('이불특급열차', tx + 60, ty + 64);
  ctx.font = `30px ${FONT}`;
  ctx.fillText(east ? '해돋이 열차 · 승차권' : '해넘이 열차 · 승차권', tx + 60, ty + 115);
  ctx.textAlign = 'right';
  const kindLabel = round ? '왕복 · 잠옷 착용' : '편도 · 잠옷 착용';
  fitFont(ctx, kindLabel, 30, FONT, tw * 0.3);
  ctx.fillText(kindLabel, tx + tw - 60, ty + 64);

  // 구간
  ctx.fillStyle = '#3b2a20';
  ctx.textAlign = 'left';
  ctx.font = `36px ${FONT}`;
  ctx.fillText('출발', tx + 60, ty + 230);
  ctx.textAlign = 'right';
  ctx.fillText('도착', tx + tw - 60, ty + 230);
  const half = tw / 2 - 110; // 화살표 양쪽 칸 폭
  fitFont(ctx, '내 방', 92, TITLE, half);
  ctx.textAlign = 'left';
  ctx.fillText('내 방', tx + 60, ty + 320);
  ctx.textAlign = 'right';
  fitFont(ctx, place.name, 92, TITLE, half);
  ctx.fillText(place.name, tx + tw - 60, ty + 320);
  // 가는 길 화살표: 편도는 → 하나, 왕복은 위 →(가는 길) · 아래 ←(돌아오는 길)
  {
    const cx = tx + tw / 2;
    const cy = ty + 318;
    const L = 64;
    const arrow = (y, dir) => {
      ctx.beginPath();
      ctx.moveTo(cx - (L / 2) * dir, y);
      ctx.lineTo(cx + (L / 2) * dir, y);
      ctx.moveTo(cx + (L / 2 - 16) * dir, y - 12);
      ctx.lineTo(cx + (L / 2) * dir, y);
      ctx.lineTo(cx + (L / 2 - 16) * dir, y + 12);
      ctx.stroke();
    };
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (round) {
      arrow(cy - 16, 1);
      arrow(cy + 16, -1);
    } else arrow(cy, 1);
    ctx.restore();
  }

  // 정보 칸
  const rows = [
    ['승객', name || '익명의 여행자'],
    ['날짜', formatDateKo(event.time)],
    [east ? '일출' : '일몰', `${formatHM(event.time)} 예정`],
    ['좌석', seatLabel(seat, seed)],
  ];
  ctx.textAlign = 'left';
  rows.forEach(([k, v], i) => {
    const y = ty + 440 + i * 92;
    ctx.fillStyle = '#9a7b66';
    ctx.font = `34px ${FONT}`;
    ctx.fillText(k, tx + 60, y);
    ctx.fillStyle = '#3b2a20';
    ctx.font = `46px ${FONT}`;
    // 이름표 글자가 길면(영어 등) 값을 그만큼 오른쪽으로
    ctx.font = `34px ${FONT}`;
    const kw = ctx.measureText(k).width;
    ctx.font = `46px ${FONT}`;
    ctx.fillText(v, tx + Math.max(200, 60 + kw + 28), y);
  });

  // 캐릭터
  const pc = document.createElement('canvas');
  pc.width = pc.height = 300;
  renderPortrait(pc, char, color, hair, pet);
  ctx.drawImage(pc, tx + tw - 330, ty + 500, 280, 280);
  ctx.fillStyle = '#9a7b66';
  ctx.font = `28px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText((CHAR_LIST.find((x) => x.key === char) || CHAR_LIST[0]).name, tx + tw - 190, ty + 830);

  // 절취선
  const cutY = ty + th - 190;
  ctx.strokeStyle = '#d9c9b5';
  ctx.setLineDash([16, 14]);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tx + 40, cutY);
  ctx.lineTo(tx + tw - 40, cutY);
  ctx.stroke();
  ctx.setLineDash([]);
  const bgTop = east ? '#6d4a7c' : '#d26f5f';
  for (const sx of [tx, tx + tw]) {
    ctx.fillStyle = bgTop;
    ctx.beginPath();
    ctx.arc(sx, cutY, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // 바코드 느낌 줄무늬 + 문구
  let bx = tx + 60;
  let r = (seed || 7) >>> 0;
  while (bx < tx + tw * 0.55) {
    r = (r * 1103515245 + 12345) >>> 0;
    const w = 3 + (r % 9);
    ctx.fillStyle = '#3b2a20';
    ctx.fillRect(bx, cutY + 50, w, 90);
    bx += w + 4 + ((r >> 8) % 6);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#3b2a20';
  ctx.font = `34px ${FONT}`;
  ctx.fillText(event.special || `${place.name} ${place.eventName}`, tx + tw - 60, cutY + 75);
  ctx.fillStyle = '#9a7b66';
  ctx.font = `28px ${FONT}`;
  ctx.fillText('이불 밖은 추우니 방에서 봐요', tx + tw - 60, cutY + 120);

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.textAlign = 'center';
  ctx.font = `30px ${FONT}`;
  ctx.fillText(siteHost() || '이불 밖은 추우니까', W / 2, H - 80);
  return c;
}

// 인증 카드: 지금 화면(하늘)을 배경으로
export async function makeProofCard({ sceneCanvas, event, name, witnesses, wish, focusY }) {
  await loadGlyphs(`이불밖은추우니까정동진정서진년월일오늘의해돋이해넘이새해첫마지막를함께봤어요방구석에서본사람명나소원바다에띄워보낸것호다짐내려놓은그리운이게“”·0123456789:,${name || ''}${wish || ''}`);
  const c = newCanvas();
  const ctx = localizeCtx(c.getContext('2d'));
  const place = PLACES[event.place];
  const east = event.place === 'east';

  // 장면을 4:5로 잘라 채우기: 세로 화면이면 내 캐릭터가 아래쪽에 오도록 자릅니다.
  const sw = sceneCanvas.width;
  const sh = sceneCanvas.height;
  const ratio = sw / (sceneCanvas.clientWidth || sw);
  let cw = sw;
  let ch = sw * 1.25;
  let cx = 0;
  let cy = 0;
  if (ch > sh) {
    ch = sh;
    cw = sh * 0.8;
    cx = (sw - cw) / 2;
  } else {
    const bottom = Math.min(sh, ((focusY || sh / ratio) + 30) * ratio);
    cy = Math.max(0, bottom - ch);
  }
  ctx.drawImage(sceneCanvas, cx, cy, cw, ch, 0, 0, W, H);

  const shade = ctx.createLinearGradient(0, 0, 0, H * 0.45);
  shade.addColorStop(0, 'rgba(0,0,0,0.55)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H * 0.45);

  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 12;
  ctx.font = `40px ${FONT}`;
  ctx.fillText(`${place.name} · ${formatDateKo(event.time)} ${formatHM(event.time)}`, W / 2, 110);
  ctx.font = `76px ${TITLE}`;
  const title = event.special ? `${event.special}를` : east ? '오늘의 해돋이를' : '오늘의 해넘이를';
  ctx.fillText(title, W / 2, 210);
  ctx.fillText(witnesses > 1 ? '함께 봤어요' : '방구석에서 봤어요', W / 2, 300);
  if (witnesses > 1) {
    ctx.font = `40px ${FONT}`;
    ctx.fillText(`함께 본 사람 ${witnesses.toLocaleString('ko-KR')}명`, W / 2, 380);
  }
  ctx.shadowBlur = 0;

  // 소원은 해를 가리지 않도록 제목 아래에 글자로만 얹습니다.
  if (wish) {
    const label = east ? '🏮 나의 소원' : '🍾 그리운 이에게';
    const y0 = witnesses > 1 ? 450 : 380;
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = 'rgba(255,240,215,0.95)';
    ctx.font = `30px ${FONT}`;
    ctx.fillText(label, W / 2, y0);
    ctx.fillStyle = '#fff';
    const lines = wrap(ctx, `“${wish}”`, W - 220, `44px ${FONT}`);
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, y0 + 56 + i * 56));
    ctx.shadowBlur = 0;
  }

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = `34px ${TITLE}`;
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 10;
  ctx.fillText(`이불 밖은 추우니까${name ? ` · ${name}` : ''}`, W / 2, H - 110);
  ctx.font = `26px ${FONT}`;
  ctx.fillText(siteHost(), W / 2, H - 65);
  return c;
}

// 귀가 인증 사진: 다녀온 장면 + 장소·날짜·머문 시간·띄운 소원/편지 + "이불 속으로 돌아왔어요"
export async function makeHomeCard({ sceneCanvas, event, name, stayMin, wishes = [], cheers = 0, round = true, focusY }) {
  await loadGlyphs(`이불밖은추우니까정동진정서진방구석으로돌아왔어요귀가인증해돋이해넘이머문시간분띄운소원그리운이에게와번왕복승차권년월일“”·0123456789:🏠${name || ''}${wishes.join('')}`);
  const c = newCanvas();
  const ctx = localizeCtx(c.getContext('2d'));
  const place = PLACES[event.place];
  const east = place.kind === 'sunrise';
  // 위쪽 70%: 다녀온 장면 (내 자리가 아래쪽에 오도록)
  const sw = sceneCanvas.width;
  const sh = sceneCanvas.height;
  const ratio = sw / (sceneCanvas.clientWidth || sw);
  const PH = Math.round(H * 0.68);
  let cw = sw;
  let ch = (sw * PH) / W;
  let cx = 0;
  let cy = 0;
  if (ch > sh) {
    ch = sh;
    cw = (sh * W) / PH;
    cx = (sw - cw) / 2;
  } else {
    const bottom = Math.min(sh, ((focusY || sh / ratio) + 30) * ratio);
    cy = Math.max(0, bottom - ch);
  }
  ctx.drawImage(sceneCanvas, cx, cy, cw, ch, 0, 0, W, PH);
  const shade = ctx.createLinearGradient(0, 0, 0, PH * 0.4);
  shade.addColorStop(0, 'rgba(0,0,0,0.5)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, PH * 0.4);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 12;
  ctx.font = `40px ${FONT}`;
  ctx.fillText(`${place.name} ${east ? '해돋이' : '해넘이'} · ${formatDateKo(event.time)}`, W / 2, 100);
  ctx.font = `72px ${TITLE}`;
  ctx.fillText('이불 속으로 돌아왔어요', W / 2, 195);
  ctx.shadowBlur = 0;
  // 아래쪽: 이불 색 종이에 여행 기록
  const py = PH;
  const pg = ctx.createLinearGradient(0, py, 0, H);
  pg.addColorStop(0, '#fff6ea');
  pg.addColorStop(1, '#f3e2cc');
  ctx.fillStyle = pg;
  ctx.fillRect(0, py, W, H - py);
  // 이불 누빔 무늬
  ctx.strokeStyle = 'rgba(200,150,110,0.18)';
  ctx.lineWidth = 2;
  for (let x = -H; x < W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + (H - py), py);
    ctx.stroke();
  }
  ctx.fillStyle = '#c8453e';
  ctx.font = `34px ${FONT}`;
  ctx.fillText(`🏠 ${round ? '왕복 승차권 · ' : ''}귀가 인증`, W / 2, py + 52);
  ctx.fillStyle = '#3b2a20';
  ctx.font = `700 52px ${FONT}`;
  const facts = [`머문 시간 ${stayMin}분`];
  if (cheers) facts.push(`와! ${cheers}번`);
  ctx.fillText(facts.join(' · '), W / 2, py + 122);
  if (wishes.length) {
    ctx.fillStyle = '#8a5a3c';
    ctx.font = `28px ${FONT}`;
    ctx.fillText(east ? '🏮 띄운 소원' : '🍾 그리운 이에게 띄운 편지', W / 2, py + 186);
    ctx.fillStyle = '#3b2a20';
    const lines = wrap(ctx, wishes.slice(-2).map((w) => `“${w}”`).join('  '), W - 160, `38px ${FONT}`).slice(0, 2);
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, py + 236 + i * 48));
  }
  ctx.fillStyle = 'rgba(59,42,32,0.75)';
  ctx.font = `30px ${TITLE}`;
  ctx.fillText(`이불 밖은 추우니까${name ? ` · ${name}` : ''}`, W / 2, H - 70);
  ctx.font = `24px ${FONT}`;
  ctx.fillText(siteHost(), W / 2, H - 32);
  return c;
}

function wrap(ctx, text, maxW, font) {
  ctx.font = font;
  const out = [];
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      out.push(line);
      line = ch;
    } else line += ch;
  }
  if (line) out.push(line);
  return out.slice(0, 3);
}

// 저장 또는 공유

// 이미지 파일로 바로 저장
export async function downloadCanvas(canvas, filename) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// 휴대폰 공유 창에 사진을 담아 열기 (카카오톡·인스타그램 등 앱 선택). 안 되면 false
export async function shareImage(canvas, filename, text) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const file = new File([blob], filename, { type: 'image/png' });
  if (!(navigator.canShare && navigator.canShare({ files: [file] }))) return false;
  try {
    await navigator.share({ files: [file], text });
    return true;
  } catch (err) {
    return err && err.name === 'AbortError' ? 'cancelled' : false;
  }
}
