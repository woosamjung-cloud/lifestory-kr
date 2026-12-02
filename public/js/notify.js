// 홈 화면에 놓기 + 잠금화면 알림(해돋이·해넘이 10분 전)
// - 안드로이드·PC 크롬: 브라우저가 주는 '설치' 창을 띄움
// - 아이폰: 사파리 공유 버튼 → '홈 화면에 추가' 안내 (애플은 홈 화면에 놓은 뒤에만 알림 허락)
// - 알림은 손님이 직접 켤 때만, 언제든 끌 수 있음

const ua = navigator.userAgent || '';
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let installEvt = null;
const installListeners = new Set();
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // 우리 안내로 띄움
  installEvt = e;
  installListeners.forEach((f) => f(true));
});
window.addEventListener('appinstalled', () => {
  installEvt = null;
  installListeners.forEach((f) => f(false));
});
export const canInstall = () => !!installEvt;
export const onInstallChange = (f) => installListeners.add(f);
/** 설치 창 띄우기. 결과: 'accepted' | 'dismissed' | 'ios' (안내 필요) | 'none' */
export async function promptInstall() {
  if (installEvt) {
    const e = installEvt;
    installEvt = null;
    e.prompt();
    const r = await e.userChoice.catch(() => ({ outcome: 'dismissed' }));
    return r.outcome;
  }
  return isIOS && !isStandalone() ? 'ios' : 'none';
}

let regP = null;
function registration() {
  if (!regP) regP = navigator.serviceWorker.register('sw.js', { scope: './' }).then(() => navigator.serviceWorker.ready);
  return regP;
}
const keyBytes = (b64u) => {
  const s = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const sameKey = (a, b) => {
  if (!a || !b) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};
async function serverKey() {
  const r = await fetch('api/push/key', { cache: 'no-store' });
  if (!r.ok) throw new Error('key');
  return (await r.json()).key;
}
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }));

/**
 * 고른 장소로 알림 켜기/끄기. places가 비면 끔.
 * 결과: { ok } | { error: 'unsupported' | 'ios-install' | 'denied' | 'fail', message? }
 */
export async function setAlerts(places) {
  if (!places.length) {
    if (pushSupported()) {
      const reg = await registration().catch(() => null);
      const sub = reg && (await reg.pushManager.getSubscription());
      if (sub) {
        await post('api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
    }
    return { ok: true };
  }
  if (!pushSupported()) return { error: isIOS && !isStandalone() ? 'ios-install' : 'unsupported' };
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return { error: 'denied' };
  try {
    const reg = await registration();
    const key = keyBytes(await serverKey());
    let sub = await reg.pushManager.getSubscription();
    // 서버 키가 바뀌었으면(서버 다시 켜짐 등) 새로 신청
    if (sub && !sameKey(sub.options && sub.options.applicationServerKey, key)) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const r = await post('api/push/subscribe', { sub: sub.toJSON(), places });
    return r.ok ? { ok: true } : { error: 'fail', message: r.body && r.body.error };
  } catch (err) {
    return { error: 'fail' };
  }
}

/** 들어올 때마다 조용히 다시 등록 (서버가 다시 켜져 기록이 지워져도 알림이 이어지게) */
export async function resyncAlerts(places) {
  if (!places.length || !pushSupported() || Notification.permission !== 'granted') return;
  await setAlerts(places).catch(() => {});
}
