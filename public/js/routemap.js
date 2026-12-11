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

const COL = { sunrise: '#ef6c35', sunset: '#8a55b8', sea: '#2f86c9' };
const KIND = { sunrise: '해돋이', sunset: '해넘이' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const f = (n) => n.toFixed(1);

// 지하철 노선도처럼 0°·45°·90° 선만 쓰는 도식 지도 (실제 위치보다 읽기 쉬운 쪽을 택함)
// 가운데 🏠 내 방에서 → 오른쪽 위 해돋이선(운행), 왼쪽 위 해넘이선(운행),
// 아래로 공사 중 지선(오른쪽 해돋이·왼쪽 해넘이), 한가운데 아래로 섬 가는 바닷길
const VW = 360;
const VH = 224;
const HUB = { x: 180, y: 100, w: 96 };
function layout(side) {
  // side: 1(동쪽·해돋이) / -1(서쪽·해넘이)
  const ex = HUB.x + (side * HUB.w) / 2; // 내 방 상자 끝
  const jx = ex + side * 18; // 갈림목
  return {
    // 운행 노선: 갈림목 → 45° 위로 → 가로로 끝역까지
    on: (n) => {
      const ux = jx + side * 30;
      const endX = side > 0 ? VW - 40 : 40;
      const pts = [];
      for (let i = 0; i < n; i++) pts.push({ x: n === 1 ? endX : ux + ((endX - ux) * (i + 1)) / n, y: 62 });
      return { d: `M${f(ex)},${HUB.y} H${f(jx)} L${f(ux)},62 H${f(endX)}`, pts };
    },
    // 공사 중 지선: 갈림목 → 45° 아래로 → 세로로
    plan: (n) => {
      const dx = jx + side * 28;
      const pts = [];
      for (let i = 0; i < n; i++) pts.push({ x: dx, y: 140 + i * 28 });
      const last = pts.length ? pts[pts.length - 1].y : 140;
      return { d: `M${f(jx)},${HUB.y} L${f(dx)},${HUB.y + 28} V${f(last)}`, pts };
    },
  };
}

/**
 * 노선도 그리기 (SVG). stations: [{key, name, lat, lon, kind, sub}], planned: PLANNED, home: REGIONS 값 또는 null
 * onPick(key) — 운행 중인 역을 눌렀을 때, onPlanned(name) — 공사 중인 역을 눌렀을 때
 */
export function renderRouteMap(box, { stations, planned = PLANNED, home, selected, onPick, onPlanned, homeLabel }) {
  const east = layout(1);
  const west = layout(-1);
  let lines = '';
  let dots = '';
  let train = '';
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 공사 중 (먼저 그려서 운행 노선 아래에 깔림)
  const pE = planned.filter((p) => !p.island && p.kind === 'sunrise').sort((a, b) => b.lat - a.lat);
  const pW = planned.filter((p) => !p.island && p.kind !== 'sunrise').sort((a, b) => b.lat - a.lat);
  const pS = planned.filter((p) => p.island);
  for (const [list, side, kind] of [[pE, 1, 'sunrise'], [pW, -1, 'sunset']]) {
    if (!list.length) continue;
    const L = (side > 0 ? east : west).plan(list.length);
    lines += `<path d="${L.d}" class="rm-line plan" stroke="${COL[kind]}"/>`;
    list.forEach((p, i) => {
      const { x, y } = L.pts[i];
      const tx = x + side * 11;
      dots += `<g class="rm-stop plan" data-plan="${esc(p.name)}" tabindex="0" role="button" aria-label="${esc(p.name)} 공사 중">` +
        `<circle cx="${f(x)}" cy="${f(y)}" r="5" stroke="${COL[kind]}"/>` +
        `<text x="${f(tx)}" y="${f(y + 4)}" text-anchor="${side > 0 ? 'start' : 'end'}">${esc(p.name)}</text></g>`;
    });
  }
  if (pS.length) {
    const y1 = 150 + (pS.length - 1) * 26;
    lines += `<path d="M${HUB.x},${HUB.y + 13} V${f(y1)}" class="rm-line plan sea" stroke="${COL.sea}"/>`;
    pS.forEach((p, i) => {
      const y = 150 + i * 26;
      dots += `<g class="rm-stop plan" data-plan="${esc(p.name)}" tabindex="0" role="button" aria-label="${esc(p.name)} 공사 중">` +
        `<circle cx="${HUB.x}" cy="${f(y)}" r="5" stroke="${COL.sea}"/>` +
        `<text x="${HUB.x}" y="${f(y + 19)}" text-anchor="middle">⛴ ${esc(p.name)}</text></g>`;
    });
  }

  // 운행 중
  for (const [kind, side] of [['sunrise', 1], ['sunset', -1]]) {
    const list = stations.filter((s) => (kind === 'sunrise' ? s.kind === 'sunrise' : s.kind !== 'sunrise'));
    if (!list.length) continue;
    const L = (side > 0 ? east : west).on(list.length);
    const anySel = list.some((s) => s.key === selected);
    lines += `<path d="${L.d}" class="rm-line on-casing"/><path id="rm-${kind}" d="${L.d}" class="rm-line on${anySel ? ' sel' : ''}" stroke="${COL[kind]}"/>`;
    list.forEach((s, i) => {
      const { x, y } = L.pts[i];
      const sel = s.key === selected;
      const lx = Math.min(VW - 34, Math.max(34, x));
      dots += `<g class="rm-stop on${sel ? ' sel' : ''}" data-key="${esc(s.key)}" tabindex="0" role="button" aria-label="${esc(s.name)} ${KIND[s.kind] || ''}">` +
        (sel ? `<circle class="rm-pulse" cx="${f(x)}" cy="${f(y)}" r="11" fill="${COL[kind]}"/>` : '') +
        `<circle class="rm-term" cx="${f(x)}" cy="${f(y)}" r="${sel ? 9 : 8}" stroke="${COL[kind]}"/>` +
        `<text class="rm-name" x="${f(lx)}" y="${f(y - 15)}" text-anchor="middle">${esc(s.name)}</text>` +
        `<text class="rm-kind" x="${f(lx)}" y="${f(y + 24)}" text-anchor="middle" fill="${COL[kind]}">${s.kind === 'sunrise' ? '☀ ' : '🌙 '}${KIND[s.kind] || ''}</text>` +
        (s.sub ? `<text class="rm-sub" x="${f(lx)}" y="${f(y + 38)}" text-anchor="middle">${esc(s.sub)}</text>` : '') +
        '</g>';
    });
    // 고른 노선엔 작은 열차가 내 방에서 출발해 달려감
    if (anySel && !still) {
      train = `<g class="rm-train"><circle r="5.5" fill="#fff" stroke="${COL[kind]}" stroke-width="3"/>` +
        `<animateMotion dur="3.2s" repeatCount="indefinite" keyPoints="0;1;1" keyTimes="0;0.8;1" calcMode="linear"><mpath href="#rm-${kind}"/></animateMotion></g>`;
    }
  }

  // 🏠 내 방 (환승역처럼 둥근 상자)
  const label = home && home.abroad ? '✈ 해외에서 출발' : `🏠 ${homeLabel || '내 방'}`;
  const hubSvg = `<g class="rm-hub"><rect x="${HUB.x - HUB.w / 2}" y="${HUB.y - 13}" width="${HUB.w}" height="26" rx="13"/>` +
    `<text x="${HUB.x}" y="${HUB.y + 5}" text-anchor="middle">${esc(label)}</text></g>`;

  box.innerHTML =
    `<svg viewBox="0 0 ${VW} ${VH}" class="rm-svg" preserveAspectRatio="xMidYMid meet" role="img" aria-label="이불특급열차 노선도">` +
    `<g class="rm-lines">${lines}</g>${train}${hubSvg}<g class="rm-dots">${dots}</g></svg>`;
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
