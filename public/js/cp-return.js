// 쿠키페이 결제 결과 화면: 결제창이 새 창이면 원래 창을 결과로 보내고 닫음
(function () {
  var el = document.getElementById('cp-go');
  var to = (el && el.getAttribute('data-to')) || '/';
  // 이 사이트 안 주소만 ('//다른사이트'·'/\\다른사이트'는 밖으로 나가므로 막음)
  if (to.charAt(0) !== '/' || to.charAt(1) === '/' || to.charAt(1) === '\\') to = '/';
  try {
    if (window.opener && !window.opener.closed && window.opener.location.origin === location.origin) {
      window.opener.location.href = to;
      window.close();
      return;
    }
  } catch (e) {
    /* 다른 창에 접근 못 함 */
  }
  location.replace(to);
})();
