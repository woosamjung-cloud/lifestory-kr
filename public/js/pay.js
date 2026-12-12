// 결제 전용 페이지: 앱(상점)이 sessionStorage에 넣어 둔 주문으로 쿠키페이 결제창을 엶
// (쿠키페이 결제창은 인라인 스크립트를 쓰므로 이 페이지만 서버가 보안 정책을 넓혀 둠)
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var req = null;
  try { req = JSON.parse(sessionStorage.getItem('cpReq') || 'null'); } catch (e) { req = null; }
  if (!req || !req.apiId || !req.base || !req.params || !/^https:\/\/(www|sandbox)\.cookiepayments\.com$/.test(req.base)) {
    $('pay-what').textContent = '결제할 주문이 없어요. 상점에서 다시 골라 주세요.';
    return;
  }
  var P = req.params;
  // 휴대폰: 결제창을 새 창(팝업)으로 열면 휴대폰 브라우저가 막음 → 쿠키페이 휴대폰 결제창(PTYPE M, 같은 창에서 이동)
  if (/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))) P.PTYPE = 'M';
  // 과세 구분(TAXFREECD)은 서버 설정(COOKIEPAY_TAXFREECD, 기본 00 과세)만 씀. 주소로 바꾸던 확인용 기능은 뺌
  $('pay-what').textContent = String(P.PRODUCTNAME).replace(/^이불 밖은 추우니까\s*/, '');
  var amtText = Number(P.AMOUNT).toLocaleString('ko-KR') + '원';
  $('pay-amt').textContent = amtText;
  $('pay-go').textContent = amtText + ' 결제하기';

  function load(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = function () { bad(new Error(src)); };
      document.head.appendChild(s);
    });
  }
  var ready = load('https://code.jquery.com/jquery-1.12.4.min.js')
    .then(function () { return load(req.base + '/js/cookiepayments-1.1.4.js'); })
    .then(function () {
      /* global cookiepayments */
      var ckp = typeof cookiepayments !== 'undefined' ? cookiepayments : window.cookiepayments;
      if (!ckp) throw new Error('no cookiepayments');
      ckp.init({ api_id: req.apiId });
      return ckp;
    });

  // 쿠키페이는 한 번 요청한 주문번호를 다시 받지 않음(E009) → 두 번째부터는 새 주문을 만들어 씀
  function freshOrder() {
    if (!req.used) return Promise.resolve();
    return fetch('/api/shop/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor: req.visitor, product: req.product, currency: 'KRW' }),
    })
      .then(function (r) { return r.json(); })
      .then(function (o) {
        if (!o || !o.orderId) {
          var e = new Error('order');
          e.shown = (o && o.error) || ''; // 서버가 알려 준 이유 (예: 로그인이 필요해요)
          throw e;
        }
        P.ORDERNO = o.orderId;
        P.AMOUNT = String(o.amount);
      });
  }
  function save() {
    try { sessionStorage.setItem('cpReq', JSON.stringify(req)); } catch (e) { /* 무시 */ }
  }
  var hintTimer = 0;
  function open() {
    $('pay-go').disabled = true;
    $('pay-msg').textContent = '결제창을 여는 중이에요… 결제가 끝날 때까지 이 창을 닫지 말아 주세요.';
    clearTimeout(hintTimer);
    Promise.all([ready, freshOrder()]).then(function (r) {
      var ckp = r[0];
      req.used = true; // 새로고침하거나 다시 누르면 새 주문번호로
      save();
      ckp.payrequest(P);
      hintTimer = setTimeout(function () {
        $('pay-go').disabled = false;
        $('pay-go').textContent = '결제창 다시 열기';
        // 휴대폰: 결제창은 같은 창에서 열리므로 팝업 안내 대신 다시 누르기만 안내
        $('pay-msg').textContent = P.PTYPE === 'M' ? '결제창이 안 열리면 한 번 더 눌러 주세요.' : '결제창이 안 보이면 팝업 차단을 풀고 다시 눌러 주세요. 결제창이 떠 있다면 그 창에서 결제를 마쳐 주세요.';
      }, 8000);
    }).catch(function (e) {
      $('pay-go').disabled = false;
      $('pay-msg').textContent = e && e.shown ? e.shown + ' · 상점에서 다시 골라 주세요.' : '결제창을 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.';
    });
  }
  // 결제 수단: 카드 / 카카오페이 / 네이버페이 (석세스아카 인증_일반에 열린 것)
  P.PAYMETHOD = 'CARD';
  document.querySelectorAll('.m').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.m').forEach(function (o) {
        o.classList.toggle('on', o === b);
        o.setAttribute('aria-checked', String(o === b));
      });
      P.PAYMETHOD = b.dataset.m;
    });
  });
  $('pay-go').addEventListener('click', open);
  ready.then(function () { $('pay-go').disabled = false; }, function () {
    $('pay-go').disabled = false;
    $('pay-msg').textContent = '결제창을 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.';
  });
})();
