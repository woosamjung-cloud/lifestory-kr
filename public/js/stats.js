// 현황판 스크립트 (보안 설정상 페이지 안에 직접 쓴 스크립트는 막히므로 파일로 분리)
(() => {
  const fmt = (n) => (n ?? 0).toLocaleString('ko-KR');
  const $ = (id) => document.getElementById(id);
  const FIELDS = [
    ['visitors', '방문 기기'], ['peak', '최대 동시 접속'], ['wish', '동전 소원'], ['item', '아이템 사용'], ['ticket', '승차권 발급'], ['card', '인증 카드'],
    ['save', '저장·공유'], ['cheer', '와! 함성'], ['ritual', '풍등·유리병 편지'], ['preview', '미리보기'], ['musiclink', '음원 링크'],
  ];
  function tiles(el, obj) {
    el.innerHTML = '';
    for (const [k, label] of FIELDS) {
      const d = document.createElement('div');
      d.className = 'tile';
      d.innerHTML = `<div class="k">${label}</div><div class="v">${fmt(obj?.[k])}</div>`;
      el.append(d);
    }
  }
  function eventLabel(key) {
    if (!key) return '';
    const [y, m, d] = key.split('-');
    return `${Number(m)}/${Number(d)}`;
  }
  async function load() {
    try {
      const r = await fetch('api/stats', { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const s = await r.json();
      $('dot').classList.remove('off');
      $('updated').textContent = '마지막 갱신 ' + new Date(s.now).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul' });
      $('online').textContent = fmt(s.online);
      $('seats').textContent = `장소마다 ${fmt(s.seats)}석`;
      for (const k of ['east', 'west']) {
        const l = s.live[k];
        $(k + '-seated').textContent = fmt(l.seated);
        $(k + '-meta').textContent = `대기 ${fmt(l.waiting)} · ${eventLabel(l.eventKey)} 와! ${fmt(l.cheers)} · 함께 본 사람 ${fmt(l.witnesses)}`;
      }
      tiles($('today'), s.days[0] && s.days[0].date === new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) ? s.days[0] : {});
      tiles($('total'), s.total);
      if (s.feedback) {
        $('fb').textContent = s.feedback.stars != null ? '★ ' + s.feedback.stars : '-';
        $('fb-meta').textContent = `건의 ${fmt(s.feedback.count)}건 · 별점 ${fmt(s.feedback.rated)}명`;
      }
      if (s.shop) {
        $('sales').textContent = fmt(s.shop.sales) + '원';
        $('sales-meta').textContent = `결제 ${fmt(s.shop.orders)}건 · 구매 기기 ${fmt(s.shop.accounts)}대 (테스트 결제 제외)`;
      }
      const tb = $('days');
      tb.innerHTML = s.days.length ? '' : '<tr><td colspan="8" class="empty">아직 기록이 없어요</td></tr>';
      for (const d of s.days) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${d.date}</td>` + ['visitors', 'peak', 'ticket', 'card', 'save', 'cheer', 'ritual'].map((f) => `<td>${fmt(d[f])}</td>`).join('');
        tb.append(tr);
      }
    } catch (e) {
      $('dot').classList.add('off');
      $('updated').textContent = '서버에 연결할 수 없어요 (잠시 후 다시 시도)';
    }
  }

  // 10초마다 자동 갱신 + 화면을 아래로 당기면 바로 갱신
  let busy = false;
  async function refresh() {
    if (busy) return;
    busy = true;
    try { await load(); } finally { busy = false; }
  }
  refresh();
  setInterval(() => document.visibilityState === 'visible' && refresh(), 10000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh());

  const ptr = $('ptr');
  const main = document.querySelector('main');
  const LIMIT = 70;
  let y0 = null;
  let dy = 0;
  const show = (d) => {
    main.style.transform = d ? `translateY(${d}px)` : '';
    ptr.style.transform = `translateY(${Math.min(0, d - 56)}px)`;
    ptr.style.opacity = Math.min(1, d / LIMIT);
  };
  window.addEventListener('touchstart', (e) => {
    y0 = window.scrollY <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
    dy = 0;
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    const d = e.touches[0].clientY - y0;
    if (d <= 0 || window.scrollY > 0) { dy = 0; show(0); return; }
    dy = Math.min(110, d * 0.5); // 손가락보다 천천히 따라옴
    main.classList.add('pulling');
    show(dy);
    ptr.classList.toggle('ready', dy >= LIMIT);
    $('ptr-t').textContent = dy >= LIMIT ? '놓으면 새로고침' : '당기면 새로고침';
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchend', async () => {
    if (y0 == null) return;
    y0 = null;
    main.classList.remove('pulling');
    if (dy >= LIMIT) {
      ptr.classList.remove('ready');
      ptr.classList.add('busy');
      $('ptr-t').textContent = '불러오는 중…';
      show(56);
      const t0 = Date.now();
      await refresh();
      await new Promise((r) => setTimeout(r, Math.max(0, 450 - (Date.now() - t0))));
      ptr.classList.remove('busy');
    }
    dy = 0;
    show(0);
  });
})();
