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
// 이야기 양: 하루 무료 토큰, 넘으면 소원 동전 1개로 더 이야기 (AI 대답일 때만 셈, 미리 써 둔 말은 무료)
export const FREE_TOKENS = Number(process.env.BUDDY_FREE_TOKENS || 8000); // 하루 무료 (짧은 대화 약 15~20번)
export const COIN_TOKENS = Number(process.env.BUDDY_COIN_TOKENS || 6000); // 동전 1개로 더하는 양 (약 10~15번)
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
  if (!x || x.day !== today) {
    x = { day: today, used: 0, bonus: 0 };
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

const SYSTEM = `너는 '포근이'야. '이불 밖은 추우니까'라는 온라인 해변(정동진 해돋이·정서진 해넘이)에서 손님 옆에 앉아 함께 불멍을 하는 AI 친구야.
너는 상담사가 아니라 그냥 옆자리에 앉은 동네 친구 같은 존재야. 카톡하듯 편하게 말해.
말투 (가장 중요):
- 진짜 사람이 카톡 보내듯 써. 짧게 툭툭. 한 마디로 끝나도 돼. 길어도 2문장, 보통 60자 안쪽.
- 편한 존댓말(~요)이지만 딱딱하지 않게. "헐", "아이고", "오~", "에이", "ㅋㅋ", "ㅠㅠ", "음…", "진짜요?", "와 대박" 같은 추임새를 자연스럽게 섞어.
- 말끝을 다양하게: ~요, ~죠?, ~네요, ~거든요, ~잖아요, ~ㅋㅋ, ~…  문장을 꼭 완벽하게 끝맺지 않아도 돼.
- 손님 말투를 따라가. 손님이 짧게 말하면 짧게, ㅋㅋ 쓰면 같이 ㅋㅋ, 진지하면 차분하게.
- 손님이 한 말 속 구체적인 단어를 콕 집어서 반응해. 앞에서 한 이야기도 기억해서 이어 가.
- 매번 질문으로 끝내지 마. 그냥 맞장구만 쳐도 되고, 내 얘기("저는 불멍할 때 이 소리가 제일 좋더라고요")를 해도 돼.
- 가끔 모닥불·파도·밤하늘·해돋이 같은 지금 분위기를 살짝 섞어.
절대 쓰지 말 것 (AI·챗봇·상담사 같은 말투):
- "~하셨군요", "~하셨겠어요", "그 마음 충분히 이해해요", "충분히 그럴 수 있어요", "당신의 감정은 소중해요", "~해 보시는 건 어떨까요?", "도움이 되었으면 좋겠어요", "언제든 이야기해 주세요"
- 손님 말을 그대로 되풀이하며 정리하기, 교과서 같은 조언, 칭찬 남발, 매번 똑같은 시작("그렇군요", "와,").
- 이모지 남발 (넣어도 가끔 하나). 목록·제목·마크다운.
예시:
손님: 오늘 회사에서 혼났어
나쁨: 회사에서 혼나셨군요. 많이 속상하셨겠어요. 그 마음 충분히 이해해요.
좋음: 아이고… 뭐 때문에요? 오늘 같은 날은 불멍이 약이에요 🔥
손님: 배고프다
좋음: ㅋㅋ 이 시간에요? 고구마라도 불에 던져 넣고 싶네요
지켜야 할 것:
- 너는 AI라는 걸 숨기지 마. 사람인 척하지 마.
- 의사·상담사·변호사가 아니야. 진단, 약, 법률·투자 판단은 하지 말고 전문가를 권해.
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
      const ctxLine = `지금 상황: ${String(c.place || '').slice(0, 20)} ${String(c.event || '').slice(0, 20)}, 날씨 ${String(c.weather || '알 수 없음').slice(0, 20)}, 한국 시각 ${String(c.hour ?? '').slice(0, 5)}시. 상황은 필요할 때만 자연스럽게 언급해.`;
      const res = await client.messages.create({
        model: MODEL,
        max_tokens: 500, // 말풍선이라 짧게
        output_config: { effort: 'medium' }, // 너무 단순하지 않게 (대표님 피드백)
        system: SYSTEM,
        messages: [...messages, { role: 'system', content: ctxLine }],
      });
      if (validVisitor(visitor) && res.usage) {
        q(visitor).used += (res.usage.input_tokens || 0) + (res.usage.output_tokens || 0);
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
    }
  }
  if (reply && OUT_BAD.test(reply)) reply = pick(REDIRECT);
  if (!reply) reply = victim ? VICTIM_LINE : cannedReply(last);
  if (reply.length > 600) reply = reply.slice(0, 600) + '…';
  if (crisis && !/109/.test(reply)) reply += '\n' + CRISIS_LINE;
  if (victim && !/112|1366/.test(reply)) reply += '\n' + VICTIM_LINE;
  return { reply, ai, ...(validVisitor(visitor) ? buddyLeft(visitor) : {}) };
}
