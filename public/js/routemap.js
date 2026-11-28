// 이불특급열차 노선도: 🏠 내 방(출발역)에서 해돋이·해넘이 명소로 뻗은 노선
// - 운행 중인 역(DESTINATIONS)은 실선, 준비 중인 역(PLANNED)은 점선 '공사 중'
// - 내 방은 손님이 고른 시·도(기기에만 저장). 안 고르면 지도 가운데
// - 거리와 장소로 이동 수단을 정함: 같은 도시권 지하철 / 섬은 배 / 해외는 비행기 / 그 밖엔 기차

export const REGIONS = {
  seoul: { name: '서울', lat: 37.57, lon: 126.98, metro: true },
  incheon: { name: '인천', lat: 37.46, lon: 126.71, metro: true },
  gyeonggi: { name: '경기', lat: 37.41, lon: 127.32, metro: true },
  busan: { name: '부산', lat: 35.18, lon: 129.08, metro: true },
  daegu: { name: '대구', lat: 35.87, lon: 128.6, metro: true },
  gwangju: { name: '광주', lat: 35.16, lon: 126.85, metro: true },
  daejeon: { name: '대전', lat: 36.35, lon: 127.38, metro: true },
  ulsan: { name: '울산', lat: 35.54, lon: 129.31 },
  sejong: { name: '세종', lat: 36.48, lon: 127.29 },
  gangwon: { name: '강원', lat: 37.82, lon: 128.16 },
  chungbuk: { name: '충북', lat: 36.8, lon: 127.7 },
  chungnam: { name: '충남', lat: 36.52, lon: 126.8 },
  jeonbuk: { name: '전북', lat: 35.72, lon: 127.15 },
  jeonnam: { name: '전남', lat: 34.87, lon: 126.99 },
  gyeongbuk: { name: '경북', lat: 36.49, lon: 128.89 },
  gyeongnam: { name: '경남', lat: 35.46, lon: 128.21 },
  jeju: { name: '제주', lat: 33.49, lon: 126.5, island: true },
  abroad: { name: '해외', abroad: true },
};

// 앞으로 열 역 (공사 중). 개통하면 sun.js PLACES + countries.js DESTINATIONS로 옮김
export const PLANNED = [
  { name: '간절곶', lat: 35.36, lon: 129.36, kind: 'sunrise' },
  { name: '호미곶', lat: 36.08, lon: 129.57, kind: 'sunrise' },
  { name: '꽃지해변', lat: 36.5, lon: 126.33, kind: 'sunset' },
  { name: '낙산사 의상대', lat: 38.12, lon: 128.63, kind: 'sunrise' },
  { name: '변산 채석강', lat: 35.62, lon: 126.47, kind: 'sunset' },
  { name: '땅끝마을', lat: 34.3, lon: 126.53, kind: 'sunset' },
  { name: '성산일출봉', lat: 33.46, lon: 126.94, kind: 'sunrise', island: true },
];

const CENTER = { lat: 36.55, lon: 127.75 }; // 내 방을 안 고르면 지도 가운데
const BOX = { lon0: 125.7, lon1: 130.1, lat0: 33.0, lat1: 38.75 };
const VW = 400;
const VH = 470;
const px = (lon) => 26 + ((lon - BOX.lon0) / (BOX.lon1 - BOX.lon0)) * (VW - 52);
const py = (lat) => 18 + ((BOX.lat1 - lat) / (BOX.lat1 - BOX.lat0)) * (VH - 36);

export function km(a, b) {
  const r = Math.PI / 180;
  const d = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(d));
}

// 이동 수단: 'subway' | 'ship' | 'plane' | 'train'
export function travelMode(home, dest) {
  if (!home) return dest.island ? 'ship' : 'train';
  if (home.abroad) return 'plane';
  if (dest.island !== home.island && (dest.island || home.island)) return home.island ? 'plane' : 'ship';
  if (home.metro && km(home, dest) < 45) return 'subway';
  return 'train';
}
export const MODE_ICON = { train: '🚆', subway: '🚇', ship: '⛴', plane: '✈' };
export const MODE_NAME = { train: '이불특급열차', subway: '이불 지하철', ship: '이불 여객선', plane: '이불 비행기' };

const COL = { sunrise: '#f08a5d', sunset: '#9b6bb3' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * 노선도 그리기 (SVG). stations: [{key, name, lat, lon, kind}], planned: PLANNED, home: REGIONS 값 또는 null
 * onPick(key) — 운행 중인 역을 눌렀을 때, onPlanned(name) — 공사 중인 역을 눌렀을 때
 */
export function renderRouteMap(box, { stations, planned = PLANNED, home, selected, onPick, onPlanned, homeLabel }) {
  const h = home && !home.abroad ? home : CENTER;
  const hx = px(h.lon);
  const hy = py(h.lat);
  const curve = (x, y) => {
    const mx = (hx + x) / 2 + (y - hy) * 0.1;
    const my = (hy + y) / 2 - (x - hx) * 0.1;
    return `M${hx.toFixed(1)},${hy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
  };
  let lines = '';
  let dots = '';
  for (const p of planned) {
    const x = px(p.lon);
    const y = py(p.lat);
    lines += `<path d="${curve(x, y)}" class="rm-line plan" stroke="${p.island ? '#5f8fbf' : COL[p.kind]}"/>`;
    let right = x === hx ? x < VW * 0.62 : x > hx; // 글자는 내 방 반대쪽으로
    if (right && x > VW * 0.72) right = false;
    if (!right && x < 80) right = true;
    dots += `<g class="rm-stop plan" data-plan="${esc(p.name)}" tabindex="0" role="button" aria-label="${esc(p.name)} 공사 중">` +
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" stroke="${p.island ? '#5f8fbf' : COL[p.kind]}"/>` +
      `<text x="${(right ? x + 9 : x - 9).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${right ? 'start' : 'end'}">${esc(p.name)}</text></g>`;
  }
  for (const s of stations) {
    const x = px(s.lon);
    const y = py(s.lat);
    lines += `<path d="${curve(x, y)}" class="rm-line on" stroke="${COL[s.kind]}"/>`;
    let right = Math.abs(x - hx) < 4 ? x < VW * 0.62 : x > hx; // 글자는 내 방 반대쪽으로 (겹치지 않게)
    if (right && x > VW * 0.7) right = false; // 지도 끝에서 잘리지 않게
    if (!right && x < 62) right = true;
    const sel = s.key === selected;
    dots += `<g class="rm-stop on${sel ? ' sel' : ''}" data-key="${esc(s.key)}" tabindex="0" role="button" aria-label="${esc(s.name)}">` +
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${sel ? 10 : 8}" fill="${COL[s.kind]}"/>` +
      `<text x="${(right ? x + 13 : x - 13).toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="${right ? 'start' : 'end'}">${esc(s.name)}</text>` +
      (s.sub ? `<text class="rm-sub" x="${(right ? x + 13 : x - 13).toFixed(1)}" y="${(y + 20).toFixed(1)}" text-anchor="${right ? 'start' : 'end'}">${esc(s.sub)}</text>` : '') +
      '</g>';
  }
  const crowdedAbove = stations.some((s) => Math.abs(px(s.lon) - hx) < 70 && py(s.lat) < hy && hy - py(s.lat) < 30);
  const homeTxt = `<text class="rm-home-t" x="${hx.toFixed(1)}" y="${(crowdedAbove ? hy + 26 : hy - 15).toFixed(1)}" text-anchor="middle">🏠 ${esc(homeLabel || '내 방')}</text>`;
  box.innerHTML =
    `<svg viewBox="0 0 ${VW} ${VH}" class="rm-svg" role="img" aria-label="이불특급열차 노선도">` +
    `<g class="rm-lines">${lines}</g>` +
    `<circle class="rm-home" cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="9"/>${homeTxt}` +
    `<g class="rm-dots">${dots}</g>` +
    (home && home.abroad ? `<text class="rm-abroad" x="${VW - 16}" y="${VH - 14}" text-anchor="end">✈ 해외에서 출발</text>` : '') +
    '</svg>';
  box.querySelectorAll('.rm-stop.on').forEach((g) => {
    const go = () => onPick && onPick(g.dataset.key);
    g.addEventListener('click', go);
    g.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go()));
  });
  box.querySelectorAll('.rm-stop.plan').forEach((g) => {
    const go = () => onPlanned && onPlanned(g.dataset.plan);
    g.addEventListener('click', go);
    g.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go()));
  });
}
