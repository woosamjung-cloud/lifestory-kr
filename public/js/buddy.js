// AI 친구 '포근이' (화면 쪽): 내 옆에 앉아 가끔 물수제비·와!·장작·아이템을 쓰고, 누르면 이야기를 들어 줌
// - 포근이의 동작은 내 화면에만 보임 (서버로 보내지 않음: 함성 수·통계에 안 섞임, 다른 손님을 속이지 않음)
// - 대화는 이 창이 열려 있는 동안만 기억 (서버·기기에 저장 안 함)
// - 포근이는 처음 앉은 자리에 계속 앉아 있음. 옆에 다가가면 말풍선으로 대화
// - 서버에서 BUDDY=off 이면 아예 안 나타남. 손님도 더보기에서 끌 수 있음

const IDLE_LINES = {
  day: ['파도 소리 좋다…', '오늘 바다 색 예쁘네요', '이불 밖은 춥지만 여긴 따뜻해요 🔥', '같이 있어서 좋아요'],
  dusk: ['하늘 색이 바뀌어요 🌇', '노을 보면 마음이 몽글해져요', '오늘 하루도 수고했어요'],
  night: ['별이 보여요 ✨', '불멍하기 딱 좋은 밤이에요', '밤바다는 조용해서 좋아요'],
  dawn: ['곧 해가 떠요! 🌅', '새벽 공기가 상쾌해요', '오늘은 좋은 일만 있길'],
  rain: ['빗소리가 포근해요 ☔', '비 오는 날 불멍 최고예요'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function setupBuddy({ scene, state, store, toast, $, info, ctx, visitor = () => '', walkTo = null, onWallet = null, openShop = null }) {
  let on = !!info && store.get('buddy', true);
  const name = (info && info.name) || '포근이';
  const history = [];
  let timer = null;
  let sending = false;

  // 포근이 모습: 기기마다 한 번 정해 두고 계속 같은 모습
  let look = store.get('buddyLook', null);
  if (!look) {
    look = { char: pick(['hood', 'scarf', 'beanie']), color: Math.floor(Math.random() * 8), hair: Math.floor(Math.random() * 6), pet: 0 };
    store.set('buddyLook', look);
  }

  function apply() {
    scene.buddy = on && state.screen === 'ride' && !scene.selfStanding ? { ...look, name } : null;
  }

  function mood() {
    const c = ctx();
    if (c.rain) return 'rain';
    if (c.light < 0.3) return 'night';
    if (c.light < 0.7) return c.place === 'east' ? 'dawn' : 'dusk';
    return 'day';
  }

  // 가끔 혼자 하는 일 (불멍을 방해하지 않게 2~4분에 한 번)
  function act() {
    apply();
    if (!scene.buddy || document.hidden || open_) return; // 이야기 중엔 혼자 하는 일 쉼
    const sl = scene.buddySlot;
    const r = Math.random();
    const c = ctx();
    if (r < 0.3 && !c.stormy) {
      // 물수제비 (바다 쪽으로 휙)
      scene.skipStone(sl, (Math.random() - 0.5) * 0.8, 2 + Math.floor(Math.random() * 9), false);
      if (Math.random() < 0.4) setTimeout(() => scene.buddy && scene.bubbleAt(sl, pick(['몇 번 튀었어요? 😆', '오, 잘 튀었다!', '한 번 더 해 볼까요'])), 2200);
    } else if (r < 0.65) {
      scene.throwWood(sl); // 보이는 동작만 (모두의 장작 수에는 안 셈)
    } else if (r < 0.75) {
      // 아이템: 밤엔 손전등, 아침엔 풍등·저녁엔 유리병, 가끔 폭죽
      if (c.light < 0.3) scene.flashAt(sl);
      else if (Math.random() < 0.3) scene.fireworksFrom(sl.x);
      else scene.ritualAt(sl, false, null);
    } else {
      scene.bubbleAt(sl, pick(IDLE_LINES[mood()]));
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      act();
      schedule();
    }, 120000 + Math.random() * 120000);
  }

  // 손님 행동에 반응 (app.js가 부름)
  let lastSight = 0;
  const SIGHT = [
    ['돌고래', ['헉 돌고래!! 봤어요? 🐬', '돌고래다~ 오늘 운 좋네요', '저기 저기! 돌고래 🐬']],
    ['참치', ['방금 뭐 튀었죠? ㅋㅋ', '오 큰 물고기!']],
    ['유람선', ['큰 배 지나가요 🛳', '저 배 타고 어디 가는 걸까요']],
    ['고깃배', ['고깃배 나가네요… 부지런하다', '저 배는 뭐 잡으러 갈까요 ㅎㅎ']],
    ['요트', ['요트 멋있다~', '저기 요트 보여요?']],
    ['수상스키', ['수상스키 ㅋㅋ 안 추울까', '와 신나 보인다']],
    ['비행기', ['비행기 지나가요 ✈️', '어디 가는 비행기일까요']],
    ['새 떼', ['새들 날아가요', '오 새 떼~']],
  ];
  const react = {
    stone(n) {
      if (!scene.buddy) return;
      if (n >= 10) setTimeout(() => scene.buddy && (scene.cheerAt(scene.buddySlot), scene.bubbleAt(scene.buddySlot, `${n}번! 대단해요 👏`)), 1600);
      else if (n >= 6 && Math.random() < 0.5) setTimeout(() => scene.buddy && scene.bubbleAt(scene.buddySlot, '오~ 잘 던지네요!'), 1600);
    },
    // 내가 '와!' 해도 포근이는 따라 하지 않음 (함께 보는 사람 수·함성처럼 보이면 안 됨, 대표님 지적)
    cheer() {},
    sunMoment() {
      if (scene.buddy) setTimeout(() => scene.buddy && (scene.cheerAt(scene.buddySlot), scene.bubbleAt(scene.buddySlot, ctx().place === 'east' ? '해가 떴어요! 🌅' : '노을 정말 예뻐요 🌇')), 1200);
    },
    // 화면에 새로 보이는 것(돌고래·유람선·비행기 등)에 가끔 짧게 반응 (AI 비용 없음, 3분에 한 번까지)
    sight(what) {
      if (!scene.buddy || open_ || sending) return;
      const now = Date.now();
      if (now - lastSight < 180000 || Math.random() < 0.4) return;
      const line = SIGHT.find(([k]) => what.includes(k));
      if (!line) return;
      lastSight = now;
      setTimeout(() => scene.buddy && scene.bubbleAt(scene.buddySlot, pick(line[1])), 900);
    },
    whale() {
      if (scene.buddy && !open_) setTimeout(() => scene.buddy && scene.bubbleAt(scene.buddySlot, pick(['고래다! 🐋 꿈이 찾아왔나 봐요', '와… 꿈의 고래예요 ✨', '봤어요?! 오늘 꿈 하나 빌어요 🐋'])), 1800);
    },
    arrive() {
      apply();
      if (!scene.buddy) return;
      schedule();
      if (!store.get('buddyHello', false)) {
        store.set('buddyHello', true);
        setTimeout(() => scene.buddy && scene.bubbleAt(scene.buddySlot, `AI 라이프코치 ${name}예요. 옆에 와서 말 걸어 주세요 ☺️`), 3500);
      } else setTimeout(() => scene.buddy && scene.bubbleAt(scene.buddySlot, pick(['또 왔네요! 반가워요 ☺️', '오늘도 같이 불멍해요 🔥'])), 9000);
    },
    leave() {
      clearTimeout(timer);
      scene.buddy = null;
      scene.buddyPos = null; // 다음 여행에서 새로 자리 잡음
      greeted = false;
    },
  };

  // ---------- 말풍선 대화 (창 없이) ----------
  // 포근이 옆에 나란히 앉을 만큼 다가가면 아래에 말 걸기 칸이 나타나고,
  // 내 말은 내 머리 위, 포근이 대답은 포근이 머리 위 말풍선으로 뜸
  const bar = $('bd-bar');
  const input = $('bd-input');
  const sendBtn = $('bd-send');
  const leftEl = $('bd-left');
  let near = false;
  let needCoin = false;
  let greeted = false;
  function showLeft(r) {
    if (!r || r.free || r.left == null) return (leftEl.hidden = true);
    leftEl.hidden = false;
    leftEl.textContent = r.out ? '오늘 무료 이야기 끝 · 🪙 1개로 더' : r.left >= 1 ? '' : `오늘 남은 이야기 ${Math.round(Math.min(1, r.left) * 100)}%`;
    if (!leftEl.textContent) leftEl.hidden = true;
  }
  // 가까우면 '포근이와 이야기' 버튼 → 누르면 아래 버튼 줄 자리에 말 걸기 칸 (가만히 두면 다시 닫힘)
  const talkBtn = $('bd-talk');
  const ride = $('ride');
  let open_ = false;
  let idleTimer = null;
  function paint() {
    talkBtn.hidden = !near || open_;
    bar.hidden = !open_;
    ride.classList.toggle('talking', open_);
    scene.chatMode = open_; // 이야기 중엔 말풍선 크게
    input.hidden = needCoin;
    sendBtn.classList.toggle('coin', needCoin);
    sendBtn.textContent = needCoin ? '🪙 동전 1개로 더 이야기하기' : '➤';
  }
  function setNeedCoin(v) {
    needCoin = v;
    paint();
  }
  function expand() {
    open_ = true;
    paint();
    if (!needCoin) {
      if (touch) applyKb(lastKb || window.innerHeight * 0.42); // 키보드 올라오기 전에 미리 위로 (아이폰이 화면을 밀어 올리지 않게)
      input.focus(); // 누른 순간 바로 (아이폰은 그래야 키보드가 뜸)
    }
    idle();
  }
  // 이야기를 닫으면 남겨 둔 말풍선은 3초 뒤 스르르
  function fadeChat() {
    const now = performance.now();
    for (const b of scene.bubbles || []) if (b.slot === scene.mySlot || b.slot === scene.buddySlot) b.life = Math.min(b.life || 6, (now - b.t0) / 1000 + 3); // 마지막 1.2초는 위로 떠오르며
  }
  function collapse() {
    fadeChat();
    open_ = false;
    input.blur();
    clearTimeout(idleTimer);
    paint();
    fitKeyboard();
  }
  function idle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (document.activeElement === input || input.value || sending) return idle();
      collapse();
    }, 30000);
  }
  input.addEventListener('input', idle);

  // 휴대폰 키보드가 올라오면: 말 걸기 칸을 키보드 바로 위로, 해변 그림도 위로 올려
  // 나·포근이·말풍선이 키보드에 가리지 않게 (키보드가 내려가면 제자리)
  const canvas = $('scene');
  const vv = window.visualViewport;
  // 아이폰은 키보드가 다 올라온 뒤에야 높이를 알려 줄 때가 있어서(처음엔 특히),
  // 휴대폰이면 말 걸기 칸을 여는 순간 지난번 키보드 높이(없으면 화면의 42%)만큼 미리 올려 두고,
  // 실제 높이를 알게 되면 그 값으로 맞춤
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  let lastKb = Number(store.get('kbH', 0)) || 0;
  let pollT = null;
  function measure() {
    if (!vv) return 0;
    return Math.max(0, window.innerHeight - (vv.offsetTop + vv.height));
  }
  function applyKb(kb) {
    if (kb < 60) {
      bar.style.bottom = '';
      canvas.style.transform = '';
      ride.classList.remove('typing');
      document.body.classList.remove('kb-up');
      return;
    }
    bar.style.bottom = `${Math.round(kb + 8)}px`;
    ride.classList.add('typing');
    document.body.classList.add('kb-up');
    const visBottom = window.innerHeight - kb; // 키보드 위 보이는 곳의 맨 아래
    const barTop = visBottom - (bar.offsetHeight || 50) - 8;
    const people = Math.max(scene.mySlot ? scene.mySlot.y : 0, scene.buddySlot ? scene.buddySlot.y : 0);
    const shift = Math.max(0, people + 14 - barTop);
    canvas.style.transform = shift ? `translateY(${-Math.round(shift)}px)` : '';
  }
  function fitKeyboard() {
    if (!open_) return applyKb(0);
    const typing = document.activeElement === input;
    const kb = measure();
    if (kb >= 60) {
      if (Math.abs(kb - lastKb) > 4) store.set('kbH', Math.round(kb));
      lastKb = kb;
      return applyKb(kb);
    }
    // 아직 높이를 못 받았으면 짐작한 높이로 (휴대폰에서 입력 중일 때만)
    applyKb(typing && touch ? lastKb || window.innerHeight * 0.42 : 0);
  }
  if (vv) {
    vv.addEventListener('resize', fitKeyboard);
    vv.addEventListener('scroll', fitKeyboard);
  }
  input.addEventListener('focus', () => {
    fitKeyboard();
    clearInterval(pollT);
    pollT = setInterval(() => (document.activeElement === input ? fitKeyboard() : (clearInterval(pollT), fitKeyboard())), 250);
  });
  input.addEventListener('blur', () => setTimeout(fitKeyboard, 120));
  // 보내기 버튼을 눌러도 입력칸에서 손을 떼지 않게 (키보드가 내려갔다 올라오지 않게)
  sendBtn.addEventListener('pointerdown', (e) => document.activeElement === input && e.preventDefault());
  talkBtn.addEventListener('click', expand);
  $('bd-x').addEventListener('click', collapse);
  paint();

  // 매 0.4초: 가까워졌는지 확인
  setInterval(() => {
    const n = !!(on && scene.buddy && state.screen === 'ride' && scene.buddyNear());
    if (n === near) return;
    near = n;
    if (!n && open_) fadeChat();
    if (!n) open_ = false;
    paint();
    if (!n) {
      input.blur();
      return fitKeyboard();
    }
    if (!greeted) {
      greeted = true;
      scene.bubbleAt(scene.buddySlot, info && info.ai ? '옆에 왔네요! 편하게 말 걸어 주세요 ☺️' : '옆에 왔네요! 같이 불멍해요 ☺️');
    }
  }, 400);

  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, body: await r.json().catch(() => ({})) };
  }
  async function more() {
    const v = visitor();
    const r = await post('api/buddy/more', { visitor: v }).catch(() => ({ ok: false, body: {} }));
    if (r.ok) {
      if (r.body.wallet && onWallet) onWallet(r.body.wallet);
      setNeedCoin(false);
      showLeft(r.body);
      scene.bubbleAt(scene.buddySlot, '고마워요! 우리 계속 이야기해요 ☺️');
      setTimeout(() => input.focus(), 50);
    } else if (r.body.needCoins) {
      scene.bubbleAt(scene.buddySlot, '소원 동전이 없네요. 상점에서 채울 수 있어요 🪙');
      if (openShop) setTimeout(() => openShop('소원 동전이 필요해요'), 900);
    } else toast(r.body.error || '잠시 후 다시 시도해 주세요');
  }
  async function send() {
    if (sending) return;
    idle();
    if (needCoin) return more();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    for (const x of scene.bubbles || []) if (x.slot === scene.buddySlot) scene.fadeBubble(x); // 앞 대답은 위로 올라가며 사라짐
    scene.bubbleAt(scene.mySlot, text, true, 60000);
    history.push({ role: 'user', content: text.slice(0, 400) });
    sending = true;
    sendBtn.disabled = true;
    const typing = setTimeout(() => scene.buddy && scene.bubbleAt(scene.buddySlot, '…', false, 30000), 700);
    try {
      const c = ctx();
      const r = await post('api/buddy', { visitor: visitor(), messages: history.slice(-12), ctx: { place: c.placeName, event: c.eventName, weather: c.weather, hour: c.hour, sun: c.sun, temp: c.temp, sees: c.sees, people: c.people, pet: c.pet, me: c.me } });
      clearTimeout(typing);
      if (!r.ok) {
        history.pop();
        scene.bubbleAt(scene.buddySlot, r.body.error || '잠깐 말이 끊겼어요. 다시 말해 줄래요?');
      } else {
        if (r.body.needCoin) {
          history.pop();
          setNeedCoin(true);
        } else history.push({ role: 'assistant', content: r.body.reply });
        // 내 말과 대답을 함께 남겨 둠 (다음 말을 할 때까지, 최대 1분). 겹치면 내 말이 위로 비켜 올라가 대화 순서대로 보임
        scene.bubbleAt(scene.buddySlot, r.body.reply, false, Math.min(60000, Math.max(25000, r.body.reply.length * 250)));
        showLeft(r.body);
      }
    } catch {
      clearTimeout(typing);
      history.pop();
      scene.bubbleAt(scene.buddySlot, '인터넷이 잠깐 끊겼나 봐요. 다시 말해 줄래요?');
    }
    sending = false;
    sendBtn.disabled = false;
  }
  bar.addEventListener('submit', (e) => {
    e.preventDefault();
    send();
  });
  // 포근이를 누르면: 가까우면 말 걸기 칸으로, 멀면 옆으로 걸어감
  function open() {
    if (!scene.buddy) return;
    if (scene.buddyNear()) return expand();
    const pos = scene.besideBuddy();
    if (pos && walkTo && walkTo(pos)) scene.bubbleAt(scene.buddySlot, '여기 옆에 앉아요 ☺️');
    else scene.bubbleAt(scene.buddySlot, '가까이 와서 옆에 앉으면 이야기할 수 있어요 ☺️');
  }

  function setOn(v) {
    on = !!info && v;
    store.set('buddy', on);
    apply();
    if (on && state.screen === 'ride') react.arrive();
    else clearTimeout(timer);
    const b = $('menu-buddy');
    if (b) b.textContent = on ? `🧸 AI 코치 ${name} 쉬게 하기` : `🧸 AI 코치 ${name} 부르기`;
  }
  const mb = $('menu-buddy');
  if (mb) {
    mb.hidden = !info;
    mb.addEventListener('click', () => {
      $('menu').close();
      if (!on) {
        setOn(true);
        toast(`🧸 ${name}가 모닥불 곁에 앉았어요. 옆에 가서 말 걸어 보세요`);
        return;
      }
      setOn(false);
      toast(`${name}는 잠깐 쉬러 갔어요. 더보기에서 다시 부를 수 있어요`);
    });
  }
  setOn(on);
  return { open, react, apply, isOn: () => on };
}
