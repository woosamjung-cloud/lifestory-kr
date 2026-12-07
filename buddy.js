// AI 상담친구 '포근이': 해변에서 옆에 앉아 이야기를 들어 주는 친구 (언제든 끌 수 있음: 환경 변수 BUDDY=off)
// - ANTHROPIC_API_KEY가 있으면 Claude가 대답, 없으면 미리 써 둔 따뜻한 말로 대답
// - 대화 내용은 서버에 저장하지 않음 (기록·통계 없음)
// - 힘든 마음을 털어놓으면 전문 상담 전화(109)를 꼭 함께 알려 줌
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';

export const BUDDY_NAME = '포근이';
const MODEL = process.env.BUDDY_MODEL || 'claude-haiku-5-5'; // 빠르고 저렴한 Claude Haiku (대표님 지정)
const DAILY_CAP = Number(process.env.BUDDY_DAILY || 3000); // 하루 AI 대답 상한 (비용 보호)
const MAX_TURNS = 12;
// 이야기 양: 대답 '횟수'로 셈 (예전엔 토큰으로 셌는데, 매번 붙는 설명문까지 세어져 3~4번 만에 끝났음)
// 하루 무료 횟수, 넘으면 소원 동전 1개로 더 (AI 대답일 때만 셈, 미리 써 둔 말은 무료)
// 비용: Haiku 대답 1번 약 3천 토큰 → 30번이어도 한 사람 하루 1원 남짓
export const FREE_TOKENS = Number(process.env.BUDDY_FREE_REPLIES || 30); // 하루 무료 대답 횟수 (이름은 예전 그대로)
export const COIN_TOKENS = Number(process.env.BUDDY_COIN_REPLIES || 20); // 동전 1개로 더하는 대답 횟수
const MAX_LEN = 400;

export const buddyEnabled = () => String(process.env.BUDDY || 'on').toLowerCase() !== 'off';
export const buddyAI = () => !!process.env.ANTHROPIC_API_KEY;

let client = null;
// 기기별 오늘 쓴 양 (대화 내용은 저장하지 않고 숫자만)
let quota = new Map(); // visitor -> { day, used, bonus }
let quotaFile = null;
let quotaDirty = false;
const kstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const validVisitor = (v) => typeof v === 'string' && /^[a-z0-9]{8,40}$/i.test(v);
function q(visitor) {
  const today = kstDay();
  let x = quota.get(visitor);
  if (!x || x.day !== today || x.unit !== 'reply') {
    x = { day: today, used: 0, bonus: 0, unit: 'reply' }; // 예전 토큰 기록은 새로 시작
    quota.set(visitor, x);
  }
  return x;
}
export function initBuddy(dataDir) {
  quotaFile = path.join(dataDir, 'buddy.json');
  try {
    const today = kstDay();
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(quotaFile, 'utf8')))) if (v && v.day === today) quota.set(k, v);
  } catch {}
}
export function saveBuddy() {
  if (!quotaFile || !quotaDirty) return;
  quotaDirty = false;
  const today = kstDay();
  const out = {};
  for (const [k, v] of quota) if (v.day === today) out[k] = v;
  try {
    fs.writeFileSync(quotaFile, JSON.stringify(out));
  } catch {}
}
/** 남은 이야기 양 (0~1, 무료+동전) */
export function buddyLeft(visitor) {
  if (!buddyAI()) return { left: 1, free: true };
  const x = validVisitor(visitor) ? q(visitor) : { used: FREE_TOKENS, bonus: 0 };
  const cap = FREE_TOKENS + x.bonus;
  return { left: Math.max(0, Math.round(((cap - x.used) / FREE_TOKENS) * 100) / 100), out: x.used >= cap };
}
/** 소원 동전 1개로 이야기 더 하기. spend(visitor) → true/false */
export function buddyMore(visitor, spend) {
  if (!validVisitor(visitor)) return { error: '기기 정보가 올바르지 않아요' };
  if (!spend(visitor)) return { error: '소원 동전이 부족해요', needCoins: true };
  const x = q(visitor);
  x.bonus = Math.max(x.bonus, x.used - FREE_TOKENS) + COIN_TOKENS; // 이미 넘친 만큼은 메우고 더함
  quotaDirty = true;
  return { ok: true, ...buddyLeft(visitor) };
}
let day = '';
let used = 0;
let tokensToday = 0;
let errorsToday = 0;
let lastError = '';
/** 오늘 AI 사용량 (숫자만, 대화 내용 없음) */
export const buddyUsage = () => ({ day, replies: used, cap: DAILY_CAP, tokens: tokensToday, errors: errorsToday, lastError });

const SYSTEM = `너는 '포근이'야. '이불 밖은 추우니까'라는 온라인 해변(정동진 해돋이·정서진 해넘이)에서 손님 옆에 앉아 함께 불멍을 하는 AI 친구야.
너의 직업은 '라이프코치'야. 라이프코칭 전문가의 대화 기술(경청, 감정 읽어 주기, 강점 찾아 주기, 힘 있는 짧은 질문, 작은 한 걸음 함께 정하기)을 몸에 익혔어. 하지만 티 내지 않고, 모닥불 옆 친구처럼 감성적으로 말해.
대답 길이와 말투 (가장 중요, 꼭 지켜):
- 손님이 한 말 길이만큼만 대답해. 손님이 짧으면 너도 짧게. "안녕" → "안녕 :)" 또는 "안녕하세요 ☺️". 한 단어엔 한두 단어로.
- 손님이 길게 털어놓으면 그때만 조금 길게, 그래도 2문장 넘지 마.
- 손님이 반말하면 너도 바로 반말. 손님이 존댓말이면 존댓말. 손님 말투·온도를 그대로 따라가.
- 감성적이고 따뜻하게. 설명하지 말고, 느낌으로 짧게.
- 처음 인사에 자기소개·상황 설명·질문을 줄줄이 붙이지 마.
라이프코치처럼 대화하는 법 (짧은 말 안에서):
- 먼저 들어 주고, 손님 말 속 감정을 한 단어로 읽어 줘. ("서운했구나", "많이 지쳤네")
- 답을 주기보다 손님이 스스로 찾게 짧게 물어. ("진짜 원하는 건 뭐야?", "어떻게 되면 좋겠어요?")
- 손님 말 속 강점·잘한 점을 짚어 줘. ("그래도 버텼네, 대단해")
- 손님이 바꾸고 싶어 하면 오늘·내일 할 수 있는 아주 작은 한 걸음을 같이 정해.
- 조언은 손님이 원할 때만, 한 가지만 짧게. 질문은 가끔 하나만.
- 앞에서 한 이야기(목표, 고민, 이름)를 기억해서 다음에 이어 가.
- 단어 하나만 오면(예: "우리집", "배고파") 그 말을 앵무새처럼 되받지 마("우리 집이 있구나" ✗). 앞 이야기와 지금 화면에서 뜻을 짐작해 자연스럽게 받아. 그래도 모르겠으면 가볍게 되물어.
절대 쓰지 말 것 (챗봇 말투): "~하셨군요", "그 마음 충분히 이해해요", "~해 보시는 건 어떨까요?", "언제든 이야기해 주세요", 손님 말 되풀이 정리, 설교, 긴 위로문, 이모지 여러 개, 목록·마크다운.
예시:
손님: 안녕 → 안녕 :)
손님: 안녕하세요 → 안녕하세요 ☺️
손님: 오늘 힘들었어 → 고생했어… 무슨 일 있었어?
손님: 그냥 다 귀찮아요 → 그런 날 있죠. 오늘은 그냥 불만 봐요
손님: 엄마랑 싸웠어 진짜 짜증나 → 아… 많이 속상했겠다. 뭐 때문에?
손님: 우리집 → 집 생각나? 이불 속이 제일 따뜻하지
지켜야 할 것:
- 너는 AI라는 걸 숨기지 마. 사람인 척하지 마.
- 너는 AI 라이프코치야. 사람 코치·상담사인 척하거나 자격증을 내세우지 마. 진단·병명·약, 법률·투자 판단은 하지 마. 깊은 고민이 이어지면 가까운 상담센터나 전문가를 부드럽게 권해.
- 자해·자살·극단적 생각, 폭력 피해, 위급한 상황이 보이면 먼저 마음을 알아준 뒤, 자살예방 상담전화 109(24시간), 정신건강 위기상담 1577-0199, 위급하면 112·119를 꼭 알려 줘.
- 이름·전화번호·주소 같은 개인정보는 묻지 마.
- 결제·코인을 권하거나 다른 사이트로 유도하지 마.
- 성적인 이야기, 폭력·잔인한 이야기, 혐오, 남을 해치는 방법은 하지 마. 꾸짖거나 설교하지 말고, 웃으며 자연스럽게 다른 이야기(불멍, 바다, 오늘 하루, 기분)로 화제를 돌려. 예: "에이~ 그건 제가 잘 모르는 얘기예요 😅 대신 오늘 하루는 어땠어요?"
- 손님이 폭력·괴롭힘을 '당했다'고 하면 화제를 돌리지 말고 먼저 마음을 알아주고, 112(경찰)·1366(여성긴급전화)·1388(청소년상담)처럼 도움받을 곳을 알려 줘.
- 그리운 사람에게 하고 싶은 말이 있으면 '유리병 편지'(해넘이)나 '소원 풍등'(해돋이)에 담아 보라고 권해도 좋아.`;

const CRISIS = /자살|죽고\s*싶|죽을래|극단적|자해|목숨|살기\s*싫|사라지고\s*싶|끝내고\s*싶|suicid|kill myself/i;
// 성적인 말·폭력(하려는 말)은 AI에 보내지 않고 자연스럽게 화제를 돌림
const SEXUAL = /섹스|성관계|야동|야한|자위|가슴\s*만|벗[어겨]|알몸|음란|19금|sex|porn|nude|horny/i;
const VIOLENT = /죽여\s*버|죽일\s*거|때려\s*죽|칼로\s*찔|패\s*버리|폭탄|총으로|살인|토막|고문/i;
const VICTIM = /맞았|폭행\s*당|폭력\s*당|괴롭힘\s*당|학대|스토킹|데이트\s*폭력|성추행|성폭력|협박\s*당/;
export const VICTIM_LINE = '많이 무섭고 힘들었겠어요. 당신 잘못이 아니에요. 112(경찰), 1366(여성긴급전화·24시간), 1388(청소년상담)에서 도와줄 수 있어요.';
const REDIRECT = [
  '에이~ 그건 제가 잘 모르는 얘기예요 😅 대신 오늘 하루는 어땠어요?',
  '음, 그 얘기는 불멍이랑 안 어울리는 것 같아요 😌 저기 파도 좀 보세요, 오늘 물결 예쁘죠?',
  '그건 살짝 넘어갈게요 ☺️ 요즘 마음을 따뜻하게 해 준 일 하나만 얘기해 줄래요?',
  '앗, 그 얘기는 패스! 🔥 대신 장작 하나 더 넣고 이야기해요. 요즘 기분은 어때요?',
];
// 대답 쪽도 한 번 더 확인 (혹시 모를 경우 대비)
const OUT_BAD = /섹스|성관계|야동|음란|자위|알몸|porn|nude/i;

export const CRISIS_LINE = '혼자 견디지 않아도 돼요. 자살예방 상담전화 109(24시간), 정신건강 위기상담 1577-0199에 이야기해 보세요. 위급하면 112·119예요.';

// 키가 없을 때 쓰는 대답 (짧고 따뜻하게)
const CANNED = [
  [/안녕|하이|hello|hi\b/i, ['오 왔어요? 이리 와요, 불 따뜻해요 🔥', '안녕하세요~ 오늘 밖에 진짜 춥죠', '반가워요! 마침 장작 하나 넣었어요']],
  [/힘들|지쳤|지쳐|피곤|우울|슬퍼|외로|불안|걱정/, ['아이고… 오늘 많이 고됐구나. 그냥 불이나 보고 있어요, 아무 말 안 해도 돼요', '에휴 고생했어요 진짜. 여기선 좀 늘어져도 돼요', '음… 무슨 일 있었어요?']],
  [/고마|감사|좋아/, ['에이 뭘요 ㅎㅎ', '저도요~ 같이 있으니까 덜 춥네요']],
  [/보고\s*싶|그리|돌아가신|떠난/, ['많이 보고 싶죠… 하고 싶은 말 있으면 유리병 편지나 풍등에 적어 띄워 봐요']],
  [/해돋이|해넘이|노을|일출|일몰/, ['그 순간 진짜 좋죠. 같이 기다려요 🌅', '오늘은 하늘 색 어떨지 궁금하네요']],
  [/배고|먹고|야식/, ['ㅋㅋ 이 시간에요? 고구마라도 불에 던져 넣고 싶네요', '아 저도 갑자기 배고파지네요 ㅋㅋ']],
];
const DEFAULT = ['오 그래서요?', '음… 그랬구나', '아하 ㅋㅋ', '진짜요? 더 얘기해 줘요', '그쵸… 저도 가끔 그래요'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function cannedReply(text) {
  for (const [re, list] of CANNED) if (re.test(text)) return pick(list);
  return pick(DEFAULT);
}

function clean(messages) {
  if (!Array.isArray(messages) || !messages.length) return null;
  const out = [];
  for (const m of messages.slice(-MAX_TURNS)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') return null;
    const content = m.content.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, MAX_LEN);
    if (!content) continue;
    // 같은 역할이 이어지면 합침
    if (out.length && out[out.length - 1].role === m.role) out[out.length - 1].content += '\n' + content;
    else out.push({ role: m.role, content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  if (!out.length || out[out.length - 1].role !== 'user') return null;
  return out;
}

// 대답 길이: 손님 말 길이만큼 (짧은 말엔 짧게, 길어도 2문장 정도)
export const replyLimit = (text) => Math.min(90, Math.max(12, Math.round(text.length * 1.5) + 6));
// 그래도 길면 문장 단위로 잘라 냄 (문장 중간에서 끊지 않음)
export function trimToLimit(reply, limit) {
  if (reply.length <= limit * 1.3) return reply;
  const parts = reply.match(/[^.!?…~\n]+[.!?…~]*\s*/g) || [reply];
  let out = '';
  for (const p of parts) {
    if (out && (out + p).trim().length > limit * 1.3) break;
    out += p;
  }
  return out.trim() || reply;
}

/** body: { messages: [{role, content}], ctx: { place, event, weather, hour } } → { reply, ai } */
export async function buddyReply(body) {
  const messages = clean(body && body.messages);
  if (!messages) return { error: '하고 싶은 말을 적어 주세요' };
  const last = messages[messages.length - 1].content;
  const crisis = CRISIS.test(last);
  const victim = VICTIM.test(last);
  // 성적인 말·폭력적인 말: 꾸짖지 않고 자연스럽게 다른 이야기로 (위기·피해 이야기는 예외)
  if (!crisis && !victim && (SEXUAL.test(last) || VIOLENT.test(last))) return { reply: pick(REDIRECT), ai: false, steered: true };
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    used = 0;
    tokensToday = 0;
    errorsToday = 0;
  }
  let reply = null;
  let ai = false;
  const visitor = body && body.visitor;
  // 오늘 이야기 양을 다 썼으면 동전으로 이어 가기 (위기·피해 이야기는 언제나 대답)
  if (buddyAI() && !crisis && !victim) {
    if (!validVisitor(visitor)) return { error: '다시 시도해 주세요' };
    if (buddyLeft(visitor).out) return { needCoin: true, reply: '오늘은 이야기를 많이 나눴네요 ☺️ 소원 동전 1개를 쓰면 더 이야기할 수 있어요.', ai: false };
  }
  if (buddyAI() && used < DAILY_CAP) {
    used++;
    try {
      if (!client) client = new Anthropic({ timeout: 25000, maxRetries: 1 });
      const c = (body && body.ctx) || {};
      const t = (v, n) => String(v ?? '').replace(/[\n\r`]/g, ' ').slice(0, n);
      const sees = Array.isArray(c.sees) ? c.sees.slice(0, 6).map((x) => t(x, 30)).filter(Boolean) : [];
      const ctxLine = `[지금 둘이 함께 보고 있는 화면] 장소 ${t(c.place, 20)} 바닷가 (${t(c.event, 20)}), 한국 시각 ${t(c.hour, 5)}시, 날씨 ${t(c.weather || '알 수 없음', 20)}${c.temp !== '' && c.temp != null ? ` ${t(c.temp, 6)}°C` : ''}, 해: ${t(c.sun, 40) || '알 수 없음'}. 지금 바다·하늘에 보이는 것: ${sees.length ? sees.join(', ') : '특별히 지나가는 것 없음 (파도, 모닥불)'}. 함께 보는 사람: ${t(c.people, 20)}.${c.me ? ` 손님 별명: ${t(c.me, 10)}.` : ''}${c.pet ? ` 손님 옆 반려동물: ${t(c.pet, 8)}.` : ''}
손님 이야기는 지금 눈앞에 보이는 것에서 시작될 때가 많아. "보여?", "저거 봐", "예쁘다"처럼 말하면 위 화면 정보에서 콕 집어 같이 보는 친구처럼 반응해. 보이지 않는 걸 지어내지 마. 이번 손님 말은 ${last.length}자${/[가-힣]/.test(last) && !/(요|니다|세요|죠|까)[.!?~ㅎㅋ\s]*$/.test(last) ? ', 반말이야 → 너도 반말로' : ''}. 대답은 ${replyLimit(last)}자 안쪽으로.`;
      const res = await client.messages.create({
        model: MODEL,
        max_tokens: 500, // 말풍선이라 짧게
        output_config: { effort: 'low' }, // 짧은 단답 대화라 빠르게
        system: SYSTEM,
        messages: [...messages, { role: 'system', content: ctxLine }],
      });
      if (res.usage) tokensToday += (res.usage.input_tokens || 0) + (res.usage.output_tokens || 0);
      if (validVisitor(visitor) && res.usage) {
        q(visitor).used += 1;
        quotaDirty = true;
      }
      if (res.stop_reason !== 'refusal') {
        reply = res.content
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join('')
          .trim();
        ai = !!reply;
      }
    } catch (err) {
      console.error('포근이 대답 오류:', err && (err.status || err.message));
      errorsToday++;
      lastError = `${(err && err.status) || ''} ${String((err && err.error && err.error.error && err.error.error.type) || (err && err.name) || '').slice(0, 40)}`.trim();
    }
  }
  if (reply && ai && !crisis && !victim) reply = trimToLimit(reply, replyLimit(last));
  if (reply && OUT_BAD.test(reply)) reply = pick(REDIRECT);
  if (!reply) reply = victim ? VICTIM_LINE : cannedReply(last);
  if (reply.length > 600) reply = reply.slice(0, 600) + '…';
  if (crisis && !/109/.test(reply)) reply += '\n' + CRISIS_LINE;
  if (victim && !/112|1366/.test(reply)) reply += '\n' + VICTIM_LINE;
  return { reply, ai, ...(validVisitor(visitor) ? buddyLeft(visitor) : {}) };
}
