// Упражнения: «Что сказали?», «Одинаково или нет?», «Найди пару», «Напиши слово», «Зеркало»
// — и экран результата.
import { h, shuffle, pick, sleep, starsText } from './ui.js';
import { screen, go, onLeave } from './router.js';
import { lessonById } from './data.js';
import { visemeKey } from './visemes.js';
import { createStimulus } from './stimulus.js';
import { getState, save, recordAnswer, recordSession, STICKERS, stickersFor, totalStars } from './store.js';
import { openCamera, closeCamera } from './media.js';
import { PACES, paceFor } from './pace.js';

const ROUNDS_CHOICE = 8;
const ROUNDS_SAME = 6;
const ROUNDS_WRITE = 6;
const PAIR_BOARDS = 2;

const keyOf = (item) => visemeKey(item.say);

// Кнопка «Назад» из любого упражнения ведёт на экран урока.
const toLesson = ({ lessonId }) => ['lesson', { lessonId }];

// Варианты ответа, которые ВЫГЛЯДЯТ иначе, чем загаданное слово (и иначе, чем друг друга).
function distractors(lesson, target, count) {
  const used = new Set([keyOf(target)]);
  const out = [];
  for (const candidate of shuffle(lesson.items)) {
    const key = keyOf(candidate);
    if (used.has(key)) continue;
    used.add(key);
    out.push(candidate);
    if (out.length === count) break;
  }
  return out;
}

// Слова для занятия: все слова урока в случайном порядке, при нехватке — по второму кругу.
function pickTargets(items, count) {
  let out = [];
  while (out.length < count) {
    const next = shuffle(items);
    if (out.length && next[0] === out[out.length - 1]) next.reverse();
    out = out.concat(next);
  }
  return out.slice(0, count);
}

function speedToggle(applySettings) {
  const settings = getState().settings;
  const btn = h('button', {
    class: 'btn small',
    onclick: () => {
      const index = PACES.indexOf(paceFor(settings.speed));
      settings.speed = PACES[(index + 1) % PACES.length].id;
      save();
      applySettings();
      paint();
    },
  });
  const paint = () => {
    const { icon, label } = paceFor(settings.speed);
    btn.title = `Темп показа: ${label}`;
    btn.setAttribute('aria-label', btn.title);
    btn.replaceChildren(icon, h('span', { class: 'label' }, ' ' + label));
  };
  paint();
  return btn;
}

// Звук: голос персонажа и звук в видео педагога. Без звука — тренировка только зрительно.
function soundToggle(applySettings) {
  const settings = getState().settings;
  const btn = h('button', {
    class: 'btn small',
    title: 'Звук',
    onclick: () => {
      settings.sound = !settings.sound;
      save();
      applySettings();
      paint();
    },
  });
  const paint = () => {
    btn.setAttribute('aria-label', 'Звук');
    btn.setAttribute('aria-pressed', String(settings.sound));
    btn.replaceChildren(settings.sound ? '🔊' : '🔇', h('span', { class: 'label' }, settings.sound ? ' Звук' : ' Без звука'));
  };
  paint();
  return btn;
}

function gameBar(lessonId, middle, stim) {
  return h(
    'header',
    { class: 'gamebar' },
    h('button', { class: 'btn small', onclick: () => go('lesson', { lessonId }) }, '✕ Выйти'),
    middle,
    h('div', { class: 'bar-tools' }, soundToggle(stim.applySettings), speedToggle(stim.applySettings)),
  );
}

function makeDots(count) {
  return h('div', { class: 'dots' }, Array.from({ length: count }, () => h('span', { class: 'dot' })));
}

function card(item, onclick) {
  return h(
    'button',
    { class: 'card' + (item.pic ? '' : ' text-only'), onclick },
    item.pic && h('span', { class: 'pic' }, item.pic),
    h('span', { class: 'word' }, item.text),
  );
}

// ---------- «Что сказали?» ----------

screen('choice', ({ lessonId }) => {
  const lesson = lessonById(lessonId);
  const targets = pickTargets(lesson.items, ROUNDS_CHOICE);
  let index = 0;
  let score = 0;
  let answered = false;
  let alive = true;
  let buttons = new Map();

  const stim = createStimulus();
  onLeave(() => {
    alive = false;
    stim.destroy();
  });

  const dots = makeDots(targets.length);
  const choices = h('div', { class: 'choices' });
  const msg = h('div', { class: 'msg' });
  const nextBtn = h('button', { class: 'btn primary big', hidden: true, onclick: next }, 'Дальше →');
  const replayBtn = h('button', { class: 'btn', onclick: () => stim.play(targets[index]) }, '🔁 Ещё раз');

  const setEnabled = (on) => buttons.forEach((btn) => (btn.disabled = !on));

  async function startRound() {
    const round = index;
    const target = targets[index];
    answered = false;
    stim.useSpeaker(index);
    dots.children[index].classList.add('now');
    const optionCount = getState().settings.options || 4; // сложность задаёт педагог: 2, 3 или 4 варианта
    const options = shuffle([target, ...distractors(lesson, target, optionCount - 1)]);
    buttons = new Map(options.map((o) => [o.id, card(o, () => answer(o))]));
    choices.replaceChildren(...buttons.values());
    setEnabled(false);
    nextBtn.hidden = true;
    msg.className = 'msg';
    msg.textContent = '👀 Смотри на губы';
    await sleep(500);
    if (!alive) return;
    await stim.play(target);
    // Отвечать можно только после первого показа, чтобы ученик не тыкал наугад.
    if (alive && round === index && !answered) {
      setEnabled(true);
      msg.textContent = 'Что сказали?';
    }
  }

  async function answer(option) {
    if (answered) return;
    answered = true;
    const round = index;
    const target = targets[index];
    const ok = option.id === target.id;
    recordAnswer(target.id, ok);
    setEnabled(false);
    buttons.get(target.id).classList.add('ok');
    dots.children[index].classList.remove('now');
    dots.children[index].classList.add(ok ? 'ok' : 'bad');
    if (ok) {
      score++;
      msg.className = 'msg ok';
      msg.textContent = '✅ Верно!';
      await sleep(1000);
      if (alive && round === index) next();
    } else {
      buttons.get(option.id).classList.add('bad');
      msg.className = 'msg bad';
      msg.textContent = `Это было: «${target.text}». Посмотри ещё раз`;
      nextBtn.hidden = false;
      stim.play(target);
    }
  }

  function next() {
    index++;
    if (index >= targets.length) {
      const result = recordSession(lessonId, 'choice', score, targets.length);
      go('result', { lessonId, game: 'choice', ok: score, total: targets.length, ...result });
    } else {
      startRound();
    }
  }

  startRound();
  return h(
    'div',
    { class: 'page game' },
    gameBar(lessonId, dots, stim),
    h('div', { class: 'game-body' }, h('div', { class: 'stage' }, stim.el, replayBtn), h('div', { class: 'answers' }, msg, choices, nextBtn)),
  );
}, toLesson);

// ---------- «Одинаково или нет?» ----------

screen('same', ({ lessonId }) => {
  const lesson = lessonById(lessonId);
  // Поровну одинаковых и разных пар, в случайном порядке.
  const rounds = shuffle(Array.from({ length: ROUNDS_SAME }, (_, i) => i % 2 === 0)).map((same) => {
    const a = pick(lesson.items);
    const different = lesson.items.filter((x) => keyOf(x) !== keyOf(a));
    const b = same || !different.length ? a : pick(different);
    return { a, b, same: a === b };
  });
  let index = 0;
  let score = 0;
  let answered = false;
  let alive = true;
  let playId = 0;

  const stim = createStimulus();
  onLeave(() => {
    alive = false;
    stim.destroy();
  });

  const dots = makeDots(rounds.length);
  const badge = h('div', { class: 'badge', hidden: true });
  const msg = h('div', { class: 'msg' });
  const sameBtn = h('button', { class: 'card text-only', onclick: () => answer(true) }, h('span', { class: 'pic' }, '='), h('span', { class: 'word' }, 'Одинаково'));
  const diffBtn = h('button', { class: 'card text-only', onclick: () => answer(false) }, h('span', { class: 'pic' }, '≠'), h('span', { class: 'word' }, 'По-разному'));
  const nextBtn = h('button', { class: 'btn primary big', hidden: true, onclick: next }, 'Дальше →');
  const replayBtn = h('button', { class: 'btn', onclick: playPair }, '🔁 Ещё раз');

  const setEnabled = (on) => (sameBtn.disabled = diffBtn.disabled = !on);

  // Показывает два слова подряд: сначала «1», потом «2».
  async function playPair() {
    const my = ++playId;
    const stale = () => !alive || my !== playId;
    const { a, b } = rounds[index];
    badge.hidden = false;
    badge.textContent = '1';
    await stim.play(a);
    if (stale()) return;
    await sleep(450);
    if (stale()) return;
    badge.textContent = '2';
    await stim.play(b);
    if (stale()) return;
    badge.hidden = true;
    if (!answered) {
      setEnabled(true);
      msg.textContent = 'Одинаково или по-разному?';
    }
  }

  async function startRound() {
    answered = false;
    stim.useSpeaker(index);
    dots.children[index].classList.add('now');
    sameBtn.className = diffBtn.className = 'card text-only';
    setEnabled(false);
    nextBtn.hidden = true;
    msg.className = 'msg';
    msg.textContent = '👀 Смотри два раза';
    await sleep(500);
    if (alive) playPair();
  }

  function answer(saysSame) {
    if (answered) return;
    answered = true;
    const { a, b, same } = rounds[index];
    const ok = saysSame === same;
    recordAnswer(a.id, ok);
    setEnabled(false);
    (same ? sameBtn : diffBtn).classList.add('ok');
    if (!ok) (saysSame ? sameBtn : diffBtn).classList.add('bad');
    dots.children[index].classList.remove('now');
    dots.children[index].classList.add(ok ? 'ok' : 'bad');
    if (ok) score++;
    msg.className = 'msg ' + (ok ? 'ok' : 'bad');
    msg.textContent = (ok ? '✅ Верно! ' : 'Не совсем. ') + `1 — «${a.text}», 2 — «${b.text}»`;
    nextBtn.hidden = false;
  }

  function next() {
    playId++;
    stim.stop();
    index++;
    if (index >= rounds.length) {
      const result = recordSession(lessonId, 'same', score, rounds.length);
      go('result', { lessonId, game: 'same', ok: score, total: rounds.length, ...result });
    } else {
      startRound();
    }
  }

  startRound();
  return h(
    'div',
    { class: 'page game' },
    gameBar(lessonId, dots, stim),
    h(
      'div',
      { class: 'game-body' },
      h('div', { class: 'stage' }, h('div', { class: 'stim-wrap' }, stim.el, badge), replayBtn),
      h('div', { class: 'answers' }, msg, h('div', { class: 'choices' }, sameBtn, diffBtn), nextBtn),
    ),
  );
}, toLesson);

// ---------- «Найди пару» ----------
// Под диктором — кнопки с цифрами. Каждая цифра «говорит» своё слово.
// Нужно посмотреть и найти для каждой цифры картинку.

screen('pairs', ({ lessonId }) => {
  const lesson = lessonById(lessonId);
  // Каждое поле — до четырёх слов, которые выглядят по-разному.
  const boards = Array.from({ length: PAIR_BOARDS }, () => {
    const first = pick(lesson.items);
    return shuffle([first, ...distractors(lesson, first, 3)]);
  });
  const total = boards.reduce((sum, board) => sum + board.length, 0);
  let boardIndex = 0;
  let score = 0;
  let done = 0;
  let alive = true;
  let speakers = []; // { item, btn, matched, mistakes }
  let selected = null;
  let pics = new Map();

  const stim = createStimulus();
  onLeave(() => {
    alive = false;
    stim.destroy();
  });

  const dots = makeDots(total);
  const speakerRow = h('div', { class: 'speakers' });
  const choices = h('div', { class: 'choices' });
  const msg = h('div', { class: 'msg' });

  // Картинки можно нажимать только после показа; уже найденные остаются выключенными.
  const setPics = (on) =>
    pics.forEach((btn) => {
      if (!btn.classList.contains('ok')) btn.disabled = !on;
    });

  // Показывает слово выбранной цифры и после показа разрешает выбрать картинку.
  async function watch(speaker, text = '👀 Смотри на губы', cls = 'msg') {
    if (speaker.matched) return;
    selected = speaker;
    stim.useSpeaker(boardIndex * 4 + speakers.indexOf(speaker)); // в режиме «все по очереди» у каждой цифры своё лицо
    speakers.forEach((s) => s.btn.classList.toggle('on', s === speaker));
    setPics(false);
    msg.className = cls;
    msg.textContent = text;
    const finished = await stim.play(speaker.item);
    if (alive && finished && selected === speaker && !speaker.matched) {
      setPics(true);
      msg.className = 'msg';
      msg.textContent = 'Найди картинку';
    }
  }

  function choose(item) {
    const speaker = selected;
    if (!speaker || speaker.matched) return;
    const picBtn = pics.get(item.id);
    if (item.id !== speaker.item.id) {
      speaker.mistakes++;
      picBtn.classList.add('bad');
      setTimeout(() => picBtn.classList.remove('bad'), 800);
      watch(speaker, 'Не то. Посмотри ещё раз', 'msg bad');
      return;
    }
    const firstTry = speaker.mistakes === 0;
    speaker.matched = true;
    recordAnswer(item.id, firstTry);
    if (firstTry) score++;
    speaker.btn.classList.remove('on');
    speaker.btn.classList.add('ok');
    speaker.btn.disabled = true;
    picBtn.classList.add('ok');
    picBtn.disabled = true;
    dots.children[done++].classList.add(firstTry ? 'ok' : 'bad');
    setPics(false);
    msg.className = 'msg ok';
    msg.textContent = '✅ Пара!';
    setTimeout(() => {
      if (!alive || selected !== speaker) return; // ученик уже сам нажал другую цифру
      const next = speakers.find((s) => !s.matched);
      if (next) watch(next);
      else nextBoard();
    }, 900);
  }

  function startBoard() {
    const items = boards[boardIndex];
    selected = null;
    speakers = items.map((item, i) => {
      const speaker = { item, matched: false, mistakes: 0 };
      speaker.btn = h('button', { class: 'speaker', onclick: () => watch(speaker) }, String(i + 1));
      return speaker;
    });
    speakerRow.replaceChildren(...speakers.map((s) => s.btn));
    pics = new Map(shuffle(items).map((it) => [it.id, card(it, () => choose(it))]));
    choices.replaceChildren(...pics.values());
    setPics(false);
    msg.className = 'msg';
    msg.textContent = 'У каждой цифры своё слово';
    setTimeout(() => alive && watch(speakers[0]), 700);
  }

  function nextBoard() {
    boardIndex++;
    if (boardIndex >= boards.length) {
      const result = recordSession(lessonId, 'pairs', score, total);
      go('result', { lessonId, game: 'pairs', ok: score, total, ...result });
    } else {
      startBoard();
    }
  }

  startBoard();
  return h(
    'div',
    { class: 'page game' },
    gameBar(lessonId, dots, stim),
    h('div', { class: 'game-body' }, h('div', { class: 'stage' }, stim.el, speakerRow), h('div', { class: 'answers' }, msg, choices)),
  );
}, toLesson);

// ---------- «Напиши слово» ----------
// Ответ без вариантов: ученик сам пишет, что увидел.

const normalize = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9 ]/g, '').replace(/\s+/g, ' ').trim();
// Подсказка длины: «• • •  • • • •» — сколько букв и слов.
const maskOf = (text) => text.replace(/[^a-zа-яё0-9 ]/gi, '').replace(/[^ ]/g, '•');

screen('write', ({ lessonId }) => {
  const lesson = lessonById(lessonId);
  const targets = pickTargets(lesson.items, ROUNDS_WRITE);
  let index = 0;
  let score = 0;
  let answered = false;
  let alive = true;

  const stim = createStimulus();
  onLeave(() => {
    alive = false;
    stim.destroy();
  });

  const dots = makeDots(targets.length);
  const msg = h('div', { class: 'msg' });
  const mask = h('div', { class: 'mask' });
  const input = h('input', { class: 'input answer', type: 'text', autocomplete: 'off', placeholder: 'Напиши, что сказали' });
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'off');
  const checkBtn = h('button', { class: 'btn primary big', type: 'submit' }, 'Проверить');
  const nextBtn = h('button', { class: 'btn primary big', type: 'button', hidden: true, onclick: next }, 'Дальше →');
  const replayBtn = h('button', { class: 'btn', onclick: () => stim.play(targets[index]) }, '🔁 Ещё раз');
  const form = h(
    'form',
    {
      class: 'write-form',
      onsubmit: (e) => {
        e.preventDefault();
        check();
      },
    },
    mask,
    input,
    checkBtn,
    nextBtn,
  );

  async function startRound() {
    const round = index;
    const target = targets[index];
    answered = false;
    stim.useSpeaker(index);
    dots.children[index].classList.add('now');
    input.value = '';
    input.className = 'input answer';
    input.disabled = checkBtn.disabled = true;
    checkBtn.hidden = false;
    nextBtn.hidden = true;
    mask.textContent = maskOf(target.text);
    msg.className = 'msg';
    msg.textContent = '👀 Смотри на губы';
    await sleep(500);
    if (!alive) return;
    await stim.play(target);
    if (alive && round === index && !answered) {
      input.disabled = checkBtn.disabled = false;
      msg.textContent = 'Что сказали? Напиши';
      input.focus({ preventScroll: true });
    }
  }

  async function check() {
    const typed = normalize(input.value);
    if (answered || !typed) return;
    answered = true;
    const round = index;
    const target = targets[index];
    const exact = typed === normalize(target.text);
    // Слова, которые на губах выглядят так же («папа» вместо «мама»), тоже засчитываем.
    const looksSame = !exact && [visemeKey(target.text), keyOf(target)].includes(visemeKey(typed));
    const ok = exact || looksSame;
    recordAnswer(target.id, ok);
    if (ok) score++;
    input.disabled = true;
    input.classList.add(ok ? 'ok' : 'bad');
    checkBtn.hidden = true;
    dots.children[index].classList.remove('now');
    dots.children[index].classList.add(ok ? 'ok' : 'bad');
    msg.className = 'msg ' + (ok ? 'ok' : 'bad');
    if (exact) {
      msg.textContent = '✅ Верно!';
      await sleep(1000);
      if (alive && round === index) next();
      return;
    }
    msg.textContent = looksSame
      ? `✅ Засчитано! Это было «${target.text}» — на губах выглядит так же`
      : `Это было: «${target.text}». Посмотри ещё раз`;
    nextBtn.hidden = false;
    if (!ok) stim.play(target);
  }

  function next() {
    index++;
    if (index >= targets.length) {
      const result = recordSession(lessonId, 'write', score, targets.length);
      go('result', { lessonId, game: 'write', ok: score, total: targets.length, ...result });
    } else {
      startRound();
    }
  }

  startRound();
  return h(
    'div',
    { class: 'page game' },
    gameBar(lessonId, dots, stim),
    h('div', { class: 'game-body' }, h('div', { class: 'stage' }, stim.el, replayBtn), h('div', { class: 'answers' }, msg, form)),
  );
}, toLesson);

// ---------- «Зеркало» ----------

screen('mirror', ({ lessonId }) => {
  const lesson = lessonById(lessonId);
  const items = lesson.items;
  let index = 0;
  let stream = null;
  let alive = true;

  const stim = createStimulus();
  const cam = h('video', { class: 'cam', autoplay: true, playsInline: true, muted: true });
  const camMsg = h('div', { class: 'cam-msg' }, 'Включаю камеру…');
  onLeave(() => {
    alive = false;
    stim.destroy();
    closeCamera(stream);
  });

  async function startCamera() {
    camMsg.hidden = false;
    camMsg.replaceChildren('Включаю камеру…');
    try {
      const s = await openCamera();
      if (!alive) return closeCamera(s);
      stream = s;
      cam.srcObject = s;
      camMsg.hidden = true;
    } catch {
      camMsg.replaceChildren(
        h('p', {}, '📷 Камера недоступна. Разреши доступ к камере или возьми зеркало.'),
        h('button', { class: 'btn small', onclick: startCamera }, 'Попробовать снова'),
      );
    }
  }

  const counter = h('div', { class: 'counter' });
  const caption = h('div', { class: 'caption' });
  const showBtn = h('button', { class: 'btn', onclick: () => stim.play(items[index]) }, '▶ Показать');
  const nextBtn = h('button', { class: 'btn primary big', onclick: next });

  function showItem() {
    const it = items[index];
    counter.textContent = `${index + 1} / ${items.length}`;
    caption.replaceChildren(it.pic && h('span', { class: 'pic' }, it.pic), h('span', { class: 'word' }, it.text));
    nextBtn.textContent = index === items.length - 1 ? 'Готово ✓' : 'Получилось 👍 Дальше →';
    stim.useSpeaker(index);
    stim.play(it);
  }

  function next() {
    index++;
    if (index >= items.length) {
      const result = recordSession(lessonId, 'mirror', items.length, items.length);
      go('result', { lessonId, game: 'mirror', ok: items.length, total: items.length, ...result });
    } else {
      showItem();
    }
  }

  startCamera();
  showItem();
  return h(
    'div',
    { class: 'page game' },
    gameBar(lessonId, counter, stim),
    h('p', { class: 'hint' }, 'Посмотри, как говорит диктор, и повтори. Сравни свои губы с образцом.'),
    h(
      'div',
      { class: 'mirror' },
      h('div', { class: 'pane' }, h('div', { class: 'pane-title' }, 'Образец'), stim.el),
      h('div', { class: 'pane' }, h('div', { class: 'pane-title' }, 'Ты'), h('div', { class: 'cam-box' }, cam, camMsg)),
    ),
    caption,
    h('div', { class: 'actions' }, showBtn, nextBtn),
  );
}, toLesson);

// ---------- Результат ----------

const PRAISE = ['Попробуй ещё раз — получится!', 'Хорошее начало!', 'Очень хорошо!', 'Отлично! Ты молодец!'];

screen('result', ({ lessonId, game, ok, total, stars, newSticker }) => {
  const lesson = lessonById(lessonId);
  const isMirror = game === 'mirror';
  const sticker = newSticker ? STICKERS[stickersFor(totalStars()) - 1] : null;
  return h(
    'div',
    { class: 'page center' },
    h('div', { class: 'result' },
      h('div', { class: 'mascot big' }, isMirror ? '🤳' : '🦉'),
      h('h1', {}, isMirror ? 'Молодец!' : PRAISE[stars]),
      isMirror
        ? h('p', { class: 'lead' }, `Ты повторил всё из урока «${lesson.title}».`)
        : [h('div', { class: 'stars big' }, starsText(stars)), h('p', { class: 'lead' }, `Верно: ${ok} из ${total}`)],
      sticker && h('div', { class: 'sticker-new' }, h('span', { class: 'pic' }, sticker), 'Новая наклейка!'),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'btn', onclick: () => go(game, { lessonId }) }, '🔁 Ещё раз'),
        h('button', { class: 'btn primary', onclick: () => go('lesson', { lessonId }) }, 'К уроку →'),
      ),
    ),
  );
}, toLesson);
