// 파이어베이스 로그인 (구글 · 이메일 링크)
// 서버가 FIREBASE_WEB_CONFIG 를 주면 켜지고, 없으면 기존 로그인(메일 링크·카카오·네이버·구글 키)을 그대로 씀.
// 로그인이 되면 ID 토큰을 서버(api/shop/firebase)로 보내 확인받고, 기존 계정 잇기와 같은 길로 지갑을 이어 줌.
const V = '10.14.1';
let sdk = null;
let auth = null;

export function preloadFirebase(config) {
  if (!config) return Promise.resolve(null);
  if (!sdk) {
    sdk = Promise.all([import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`), import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`)]).then(([app, a]) => {
      auth = a.getAuth(app.initializeApp(config));
      auth.languageCode = 'ko';
      return a;
    });
    sdk.catch(() => (sdk = null));
  }
  return sdk;
}

// 구글: 팝업 (버튼 누른 순간 바로 열려야 해서 미리 불러 둔 뒤 사용)
export async function googleLogin(config) {
  const a = await preloadFirebase(config);
  const cred = await a.signInWithPopup(auth, new a.GoogleAuthProvider());
  return cred.user.getIdToken();
}

// 이메일 링크 보내기 (메일은 파이어베이스가 보냄)
export async function sendEmailLink(config, email) {
  const a = await preloadFirebase(config);
  await a.sendSignInLinkToEmail(auth, email, { url: location.origin + location.pathname, handleCodeInApp: true });
  try {
    localStorage.setItem('fbEmail', email);
  } catch {
    /* 저장 불가 */
  }
}

export const isEmailLinkUrl = () => {
  const p = new URLSearchParams(location.search);
  return p.get('mode') === 'signIn' && !!p.get('oobCode');
};

// 메일의 링크를 눌러 들어왔을 때
export async function finishEmailLink(config, askEmail) {
  const a = await preloadFirebase(config);
  if (!a.isSignInWithEmailLink(auth, location.href)) return null;
  let email = null;
  try {
    email = localStorage.getItem('fbEmail');
  } catch {
    /* 저장 불가 */
  }
  if (!email) email = askEmail(); // 다른 기기에서 열었을 때
  if (!email) return null;
  const cred = await a.signInWithEmailLink(auth, email, location.href);
  try {
    localStorage.removeItem('fbEmail');
  } catch {
    /* 저장 불가 */
  }
  return cred.user.getIdToken();
}
