// 쿠키페이 (국내 카드 결제창) — 쿠키페이 공식 문서(cookiepayments.com/docs 「인증 결제」)대로
//
// 흐름
//  1) 화면: 쿠키페이 결제창 스크립트로 결제 요청 (주문번호·금액은 서버가 만든 주문 그대로)
//  2) 결제가 끝나면 쿠키페이가 RETURNURL(/api/shop/cookiepay/return)로 RESULTCODE·ENC_DATA를 보냄
//  3) 서버: ENC_DATA 복호화 → 결제검증 API(/api/paycert)로 TID의 실제 결제 금액을 다시 확인 → 주문 금액과 같을 때만 지급
//  4) 결제 완료 통지(Noti)도 같은 확인을 거쳐 한 번만 지급 (창을 닫아 2)가 안 와도 지급됨)
//
// Render 환경 변수 (값은 채팅 금지)
//  COOKIEPAY_ENV            sandbox(기본) | live
//  COOKIEPAY_API_ID         라이브 연동 ID          COOKIEPAY_SECRET          라이브 연동키
//  COOKIEPAY_SANDBOX_API_ID 샌드박스 연동 ID        COOKIEPAY_SANDBOX_SECRET  샌드박스 연동키
//
// 주의 (퍼스널멘토 개발팀장 조언): User-Agent가 없으면 406, 라이브 키를 샌드박스 주소에 쓰면 E003.
// 가맹 계정: 대표님 결정(2026-12-07)으로 같은 사업자(석세스아카)의 퍼스널멘토 쿠키페이 계정을 함께 씀.
//  → 결제 완료 통지(노티)는 계정당 하나라 퍼멘 서버로 감. 퍼멘이 hd… 주문 통지를 /api/shop/cookiepay/noti 로
//    넘겨 주면 그것도 결제검증을 거쳐 지급, 안 넘겨 줘도 RETURNURL + 결제검증(/api/paycert)으로 지급.
//    결제에는 ETC1='blanket' 표시를 붙여 구분. 2026-12-07부터는 아래 결제 허브(퍼멘 사이트)를 거쳐 결제.

const UA = 'BlanketExpress/1.0 (+https://theblanketexpress.com)';

export const cpSandbox = () => String(process.env.COOKIEPAY_ENV || 'sandbox').toLowerCase() !== 'live';
export const cpBase = () => (cpSandbox() ? 'https://sandbox.cookiepayments.com' : 'https://www.cookiepayments.com');
const cpId = () => (cpSandbox() ? process.env.COOKIEPAY_SANDBOX_API_ID : process.env.COOKIEPAY_API_ID) || '';
const cpKey = () => (cpSandbox() ? process.env.COOKIEPAY_SANDBOX_SECRET : process.env.COOKIEPAY_SECRET) || '';
// 안전장치: 퍼스널멘토와 같은 계정이라 결제 완료 통지가 퍼멘 서버로 가서, 퍼멘 매출·슬랙에 섞이고
// 퍼멘 학부모에게 엉뚱한 결제 문자가 갈 위험이 있음 (퍼멘 개발팀장 확인, 2026-12-07).
// 통지 문제가 해결됐다고 대표님이 확인하고 COOKIEPAY_NOTI_OK=yes 를 넣기 전에는 쿠키페이 결제를 켜지 않음.
export const cpNotiOk = () => String(process.env.COOKIEPAY_NOTI_OK || '').toLowerCase() === 'yes';
export const cpReady = () => !!(cpId() && cpKey()) && cpNotiOk();
// 결제 허브 (대표님 결정 2026-12-07): 석세스아카 서비스는 모두 쿠키페이에 등록된 퍼스널멘토 사이트에서 결제창을 열고
// 결과를 각 서비스로 나눠 보냄. COOKIEPAY_HUB_URL(https 주소)이 있으면 손님을 그 주소로 보냄:
//   {허브}?svc=blanket&orderno=주문번호
// 허브는 금액·상품명을 주소에서 받지 않고 이 서버의 /api/shop/cookiepay/order?no= 로 물어봄.
// 결과(RETURNURL)·통지 전달 주소도 허브 쪽 목록에 고정 (주소로 받지 않음 → 엉뚱한 곳으로 보내기 방지).
export const cpHub = () => {
  const u = String(process.env.COOKIEPAY_HUB_URL || '').trim();
  return /^https:\/\/[\w.-]+(\/[\w\-./]*)?$/.test(u) ? u : '';
};
/** 화면에 알려 줄 값 (연동 ID는 결제창 스크립트에 원래 들어가는 공개 값, 연동키는 절대 보내지 않음) */
export const cpPublic = () => (cpReady() ? (cpHub() ? { hub: cpHub() } : { apiId: cpId(), base: cpBase(), sandbox: cpSandbox() }) : null);
export const cpApiId = () => cpId();

async function call(path, body, headers = {}) {
  const res = await fetch(cpBase() + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'User-Agent': UA, ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`cookiepay ${path} ${res.status}`);
  }
}

// 토큰 (약 1시간 유효 → 50분 동안 다시 씀)
let tok = null;
async function token() {
  if (tok && tok.exp > Date.now() && tok.id === cpId()) return tok.v;
  const r = await call('/payAuth/token', { pay2_id: cpId(), pay2_key: cpKey() });
  if (String(r.RTN_CD) !== '0000' || !r.TOKEN) throw new Error(`token ${r.RTN_CD || ''}`);
  tok = { v: r.TOKEN, exp: Date.now() + 50 * 60 * 1000, id: cpId() };
  return tok.v;
}

/** 점검: 토큰을 받아 보고 결과만 알려 줌 (1분에 한 번만 실제로 물어봄) */
let pingCache = null;
export async function cpPing() {
  if (!cpReady()) return { ok: false, why: 'off' };
  if (pingCache && pingCache.at > Date.now() - 60000) return pingCache.r;
  let r;
  try {
    tok = null;
    await token();
    r = { ok: true };
  } catch (err) {
    r = { ok: false, why: String((err && err.message) || 'error').slice(0, 60) };
  }
  pingCache = { at: Date.now(), r };
  return r;
}

/** 점검(임시): 서버에서 결제 준비(pay/ready)를 불러 쿠키페이가 주는 답의 모양·오류 문구만 봄. 결제는 일어나지 않음 */
let readyCache = null;
export async function cpReadyTest(method) {
  if (!cpReady()) return { ok: false, why: 'off' };
  const k = String(method || '');
  if (readyCache && readyCache.k === k && readyCache.at > Date.now() - 60000) return readyCache.r;
  let r;
  try {
    const body = { API_ID: cpId(), ORDERNO: 'hdtest' + Date.now().toString(36), PRODUCTNAME: '점검', AMOUNT: '100', BUYERNAME: '점검', BUYEREMAIL: '', RETURNURL: 'https://theblanketexpress.com/api/shop/cookiepay/return' };
    if (k) body.PAYMETHOD = k;
    const res = await fetch(cpBase() + '/pay/ready', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', 'User-Agent': UA, ApiKey: cpKey() }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const text = await res.text();
    let j = null;
    try { j = JSON.parse(text); } catch { /* html */ }
    r = j
      ? { status: res.status, keys: Object.keys(j), RTN_CD: j.RTN_CD ?? j.RESULTCODE ?? null, RTN_MSG: String(j.RTN_MSG ?? j.RESULTMSG ?? '').slice(0, 200), urlHost: (() => { const u = Object.values(j).find((v) => typeof v === 'string' && /^https?:\/\//.test(v)); try { return u ? new URL(u).host + new URL(u).pathname : null; } catch { return null; } })() }
      : { status: res.status, html: text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300) };
  } catch (err) {
    r = { ok: false, why: String((err && err.message) || 'error').slice(0, 80) };
  }
  readyCache = { k, at: Date.now(), r };
  return r;
}

/** 결제 결과(ENC_DATA) 복호화 → decryptData 객체 */
export async function cpDecrypt(encData) {
  const r = await call('/EdiAuth/cookiepay_edi_decrypt', { API_ID: cpId(), ENC_DATA: String(encData) }, { ApiKey: cpKey() });
  if (String(r.RESULTCODE) !== '0000' || !r.decryptData) throw new Error(`decrypt ${r.RESULTCODE || ''}`);
  return typeof r.decryptData === 'string' ? JSON.parse(r.decryptData) : r.decryptData;
}

/** 결제검증: TID로 쿠키페이에 실제 결제된 주문번호·금액을 물어봄 */
export async function cpVerify(tid) {
  const r = await call('/api/paycert', { tid: String(tid) }, { TOKEN: await token() });
  return { ok: String(r.RESULTCODE) === '0000', orderNo: String(r.ORDERNO || ''), amount: Number(r.AMOUNT), code: String(r.RESULTCODE || '') };
}

/** 결제 취소 (관리자용, 지금은 화면 없음: 쿠키페이 관리자 화면에서 취소해도 됨) */
export async function cpCancel(tid, reason) {
  const r = await call('/api/cancel', { tid: String(tid), reason: String(reason || '고객 요청').slice(0, 100) }, { TOKEN: await token(), ApiKey: cpKey() });
  return { ok: String(r.RESULTCODE || r.RTN_CD) === '0000', raw: r };
}
