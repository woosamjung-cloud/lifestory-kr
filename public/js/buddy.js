// AI 친구 '포근이' (화면 쪽): 내 옆에 앉아 가끔 물수제비·와!·장작·아이템을 쓰고, 누르면 이야기를 들어 줌
// - 포근이의 동작은 내 화면에만 보임 (서버로 보내지 않음: 함성 수·통계에 안 섞임, 다른 손님을 속이지 않음)
// - 대화는 이 창이 열려 있는 동안만 기억 (서버·기기에 저장 안 함)
// - 서버에서 BUDDY=off 이면 아예 안 나타남. 손님도 더보기에서 끌 수 있음

const IDLE_LINES = {
  day: ['파도 소리 좋다…', '오늘 바다 색 예쁘네요', '이불 밖은 춥지만 여긴 따뜻해요 🔥', '같이 있어서 좋아요'],
  dusk: ['하늘 색이 바뀌어요 🌇', '노을 보면 마음이 몽글해져요', '오늘 하루도 수고했어요'],
  night: ['별이 보여요 ✨', '불멍하기 딱 좋은 밤이에요', '밤바다는 조용해서 좋아요'],
  dawn: ['곧 해가 떠요! 🌅', '새벽 공기가 상쾌해요', '오늘은 좋은 일만 있길'],
  rain: ['빗소리가 포근해요 ☔', '비 오는 날 불멍 최고예요'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function setupBuddy({ scene, state, store, toast, $, info, ctx }) {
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
    if (!scene.buddy || document.hidden) return;
    const sl = scene.buddySlot;
    const r = Math.random();
    const c = ctx();
    if (r < 0.3 && !c.stormy) {
      // 물수제비 (바다 쪽으로 휙)
      scene.skipStone(sl, (Math.random() - 0.5) * 0.8, 2 + Math.floor(Math.random() * 9), false);
      if (Math.random() < 0.4) setTimeout(() => scene.buddy && scene.bubbleAt(sl, pick(['몇 번 튀었어요? 😆', '오, 잘 튀었다!', '한 번 더 해 볼까요'])), 2200);
    } else if (r < 0.5) {
      scene.cheerAt(sl);
      scene.bubbleAt(sl, '와! 🙌');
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
  const react = {
    stone(n) {
      if (!scene.buddy) return;
      if (n >= 10) setTimeout(() => scene.buddy && (scene.cheerAt(scene.buddySlot), scene.bubbleAt(scene.buddySlot, `${n}번! 대단해요 👏`)), 1600);
      else if (n >= 6 && Math.random() < 0.5) setTimeout(() => scene.buddy && scene.bubbleAt(scene.buddySlot, '오~ 잘 던지네요!'), 1600);
    },
    cheer() {
      if (scene.buddy && Math.random() < 0.6) setTimeout(() => scene.buddy && (scene.cheerAt(scene.buddySlot), scene.bubbleAt(scene.buddySlot, '와아! 🙌')), 400);
    },
    sunMoment() {
      if (scene.buddy) setTimeout(() => scene.buddy && (scene.cheerAt(scene.buddySlot), scene.bubbleAt(scene.buddySlot, ctx().place === 'east' ? '해가 떴어요! 🌅' : '노을 정말 예뻐요 🌇')), 1200);
    },
    arrive() {
      apply();
      if (!scene.buddy) return;
      schedule();
      if (!store.get('buddyHello', false)) {
        store.set('buddyHello', true);
        setTimeout(() => scene.buddy && scene.bubbleAt(scene.buddySlot, `AI 친구 ${name}예요. 눌러서 이야기해요 ☺️`), 3500);
      } else setTimeout(() => scene.buddy && scene.bubbleAt(scene.buddySlot, pick(['또 왔네요! 반가워요 ☺️', '오늘도 같이 불멍해요 🔥'])), 9000);
    },
    leave() {
      clearTimeout(timer);
      scene.buddy = null;
    },
  };

  // ---------- 대화창 ----------
  const dlg = $('buddydlg');
  const list = $('bd-list');
  function addMsg(role, text) {
    const d = document.createElement('div');
    d.className = 'bd-msg ' + (role === 'user' ? 'me' : 'bot');
    d.textContent = text;
    list.append(d);
    list.scrollTop = list.scrollHeight;
    return d;
  }
  function open() {
    if (!history.length && !list.childElementCount) addMsg('assistant', `안녕하세요, ${name}예요 ☺️ 오늘 기분은 어때요? 하고 싶은 이야기를 편하게 해 주세요.`);
    $('bd-ai').hidden = !(info && !info.ai);
    dlg.showModal();
    setTimeout(() => $('bd-input').focus(), 50);
  }
  async function send() {
    const input = $('bd-input');
    const text = input.value.trim();
    if (!text || sending) return;
    input.value = '';
    addMsg('user', text);
    history.push({ role: 'user', content: text.slice(0, 400) });
    sending = true;
    $('bd-send').disabled = true;
    const typing = addMsg('assistant', '…');
    typing.classList.add('typing');
    try {
      const c = ctx();
      const r = await fetch('api/buddy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-12), ctx: { place: c.placeName, event: c.eventName, weather: c.weather, hour: c.hour } }),
      });
      const body = await r.json().catch(() => ({}));
      typing.remove();
      if (!r.ok) {
        history.pop();
        addMsg('assistant', body.error || '잠깐 말이 끊겼어요. 다시 말해 줄래요?');
      } else {
        history.push({ role: 'assistant', content: body.reply });
        addMsg('assistant', body.reply);
        // 화면 속 포근이도 끄덕끄덕
        if (scene.buddy) scene.bubbleAt(scene.buddySlot, '💬');
      }
    } catch {
      typing.remove();
      history.pop();
      addMsg('assistant', '인터넷이 잠깐 끊겼나 봐요. 다시 말해 줄래요?');
    }
    sending = false;
    $('bd-send').disabled = false;
  }
  $('bd-form').addEventListener('submit', (e) => {
    e.preventDefault();
    send();
  });
  $('bd-close').addEventListener('click', () => dlg.close());
  $('bd-off').addEventListener('click', () => {
    setOn(false);
    dlg.close();
    toast(`${name}는 잠깐 쉬러 갔어요. 더보기에서 다시 부를 수 있어요`);
  });

  function setOn(v) {
    on = !!info && v;
    store.set('buddy', on);
    apply();
    if (on && state.screen === 'ride') react.arrive();
    else clearTimeout(timer);
    const b = $('menu-buddy');
    if (b) b.textContent = on ? `🧸 AI 친구 ${name}와 이야기하기` : `🧸 AI 친구 ${name} 부르기`;
  }
  const mb = $('menu-buddy');
  if (mb) {
    mb.hidden = !info;
    mb.addEventListener('click', () => {
      $('menu').close();
      if (!on) {
        setOn(true);
        toast(`🧸 ${name}가 옆에 앉았어요`);
        return;
      }
      open();
    });
  }
  setOn(on);
  return { open, react, apply, isOn: () => on };
}
