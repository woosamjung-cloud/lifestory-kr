// 이불특급열차 노선도 · 구글 지도 버전
// 서버 환경 변수 GOOGLE_MAPS_KEY가 있으면 실제 지도 위에 노선을 그리고, 없거나 못 불러오면 routemap.js(직접 그린 노선도)를 씀.
// 지도 색은 사이트 분위기(종이·노을)에 맞춰 차분하게: 길·가게·지하철 표시는 끄고 바다·땅·도 경계만.

const STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#f3e6cf' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a6a52' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f6ecd9' }, { weight: 3 }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#bcd2da' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#6f8d99' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#efe0c4' }] },
  { featureType: 'road', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.locality', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.neighborhood', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.province', elementType: 'geometry.stroke', stylers: [{ color: '#d9c3a3' }, { weight: 0.8 }] },
  { featureType: 'administrative.country', elementType: 'geometry.stroke', stylers: [{ color: '#b89a78' }, { weight: 1.2 }] },
];
const COL = { sunrise: '#f08a5d', sunset: '#9b6bb3' };
const SEA = '#5f8fbf';
const CENTER = { lat: 36.55, lng: 127.75 };

let loading = null;
// 구글 지도 불러오기 (한 번만). 8초 안에 안 되면 실패로 보고 직접 그린 노선도를 씀
export function loadGoogleMaps(key) {
  if (window.google && window.google.maps) return Promise.resolve(window.google);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 8000);
    window.__gmReady = () => {
      clearTimeout(timer);
      resolve(window.google);
    };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&language=ko&region=KR&callback=__gmReady`;
    s.async = true;
    s.onerror = () => {
      clearTimeout(timer);
      reject(new Error('load'));
    };
    document.head.append(s);
  });
  return loading;
}

const dot = (fill, stroke, r) =>
  'data:image/svg+xml;charset=UTF-8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${r * 2 + 6}" height="${r * 2 + 6}"><circle cx="${r + 3}" cy="${r + 3}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="3"/></svg>`);

// 내 방 → 역: 살짝 휜 곡선 (24점)
function curve(a, b) {
  const mx = (a.lat + b.lat) / 2 + (b.lng - a.lng) * 0.1;
  const my = (a.lng + b.lng) / 2 - (b.lat - a.lat) * 0.1;
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    pts.push({ lat: (1 - t) ** 2 * a.lat + 2 * (1 - t) * t * mx + t * t * b.lat, lng: (1 - t) ** 2 * a.lng + 2 * (1 - t) * t * my + t * t * b.lng });
  }
  return pts;
}

/** routemap.js의 renderRouteMap과 같은 모양으로 부름 */
export function renderGoogleRoute(box, google, { stations, planned, home, selected, onPick, onPlanned, homeLabel }) {
  const g = google.maps;
  if (!box._gm) {
    box.innerHTML = '';
    box.classList.add('gm');
    const map = new g.Map(box, {
      center: CENTER,
      zoom: 6,
      styles: STYLE,
      backgroundColor: '#f6ecd9',
      disableDefaultUI: true,
      zoomControl: true,
      gestureHandling: 'cooperative', // 한 손가락은 화면 스크롤, 두 손가락으로 지도 움직임
      clickableIcons: false,
      keyboardShortcuts: false,
    });
    box._gm = { map, items: [] };
    map.fitBounds({ south: 33.1, west: 125.9, north: 38.6, east: 129.9 }, 8);
  }
  const { map } = box._gm;
  box._gm.items.forEach((o) => o.setMap(null));
  const items = [];
  const add = (o) => (items.push(o), o);
  const h = home && !home.abroad ? { lat: home.lat, lng: home.lon } : CENTER;
  // 공사 중 노선 (점선)
  for (const p of planned) {
    const to = { lat: p.lat, lng: p.lon };
    const color = p.island ? SEA : COL[p.kind];
    add(new g.Polyline({ map, path: curve(h, to), strokeOpacity: 0, icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.55, strokeColor: color, scale: 2.5 }, offset: '0', repeat: '11px' }], clickable: false }));
    const m = add(new g.Marker({ map, position: to, icon: { url: dot('#fffaf0', color, 6), anchor: new g.Point(9, 9), labelOrigin: new g.Point(9, 26) }, label: { text: p.name, color: '#8a6a52', fontSize: '12px' }, title: `${p.name} (공사 중)` }));
    m.addListener('click', () => onPlanned && onPlanned(p.name));
  }
  // 운행 중 노선 (실선)
  for (const s of stations) {
    const to = { lat: s.lat, lng: s.lon };
    add(new g.Polyline({ map, path: curve(h, to), strokeColor: COL[s.kind], strokeOpacity: 0.95, strokeWeight: 5, clickable: false }));
    const sel = s.key === selected;
    const r = sel ? 11 : 9;
    const m = add(new g.Marker({ map, position: to, zIndex: 10, icon: { url: dot(COL[s.kind], sel ? '#3b2a20' : '#ffffff', r), anchor: new g.Point(r + 3, r + 3), labelOrigin: new g.Point(r + 3, r * 2 + 18) }, label: { text: s.sub ? `${s.name} ${s.sub}` : s.name, color: '#3b2a20', fontSize: '14px', fontWeight: '700' }, title: s.name }));
    m.addListener('click', () => onPick && onPick(s.key));
  }
  // 내 방
  add(new g.Marker({ map, position: h, zIndex: 20, icon: { url: dot('#c8453e', '#ffffff', 10), anchor: new g.Point(13, 13), labelOrigin: new g.Point(13, -8) }, label: { text: `🏠 ${homeLabel || '내 방'}`, color: '#c8453e', fontSize: '14px', fontWeight: '700' }, title: homeLabel || '내 방', clickable: false }));
  box._gm.items = items;
}
