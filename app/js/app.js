// Главный файл: выбор ученика, список уроков, экран урока.
import { h } from './ui.js';
import { screen, go, onLeave } from './router.js';
import { sections, lessonById, hardItems, HARD_ID, HARD_MIN } from './data.js';
import {
  getState, addProfile, setCurrent, currentProfile, progressOf, totalStars, lessonStars,
  STAR_GAMES, STICKERS, STICKER_STEP, stickersFor, streakDays, sessionsToday, setSpeaker,
} from './store.js';
import { createMouth, CHARACTERS } from './visemes.js';
import { MIX } from './stimulus.js';
import { sayWithMouth, stopSpeech } from './speech.js';
import { PHOTO_ID, photoCharacterFor, openPhotoEditor } from './photo.js';
import './games.js';
import './say.js';
import './teacher.js';

const AVATARS = ['🦊', '🐼', '🐯', '🐸', '🐙', '🦉', '🐬', '🦁', '🐨', '🚀', '⚽', '🎸'];
const MAX_LESSON_STARS = STAR_GAMES.length * 3;

// ---------- Кто занимается ----------

screen('profiles', ({ creating = false } = {}) => {
  const state = getState();
  const showForm = creating || !state.profiles.length;

  let avatar = AVATARS[0];
  const nameInput = h('input', { class: 'input', type: 'text', placeholder: 'Имя', maxLength: 20, autocomplete: 'off' });
  const avatarButtons = AVATARS.map((a) =>
    h('button', {
      class: 'avatar-pick' + (a === avatar ? ' on' : ''),
      type: 'button',
      onclick: (e) => {
        avatar = a;
        avatarButtons.forEach((b) => b.classList.remove('on'));
        e.currentTarget.classList.add('on');
      },
    }, a));

  const form = h(
    'form',
    {
      class: 'panel',
      onsubmit: (e) => {
        e.preventDefault();
        const name = nameInput.value.trim();
        if (!name) return nameInput.focus();
        addProfile(name, avatar);
        go('home');
      },
    },
    h('h2', {}, 'Новый ученик'),
    nameInput,
    h('div', { class: 'avatar-grid' }, avatarButtons),
    h('div', { class: 'actions' },
      state.profiles.length > 0 && h('button', { class: 'btn', type: 'button', onclick: () => go('profiles') }, 'Отмена'),
      h('button', { class: 'btn primary', type: 'submit' }, 'Готово')),
  );

  const list = h(
    'div',
    { class: 'profile-grid' },
    state.profiles.map((p) =>
      h('button', { class: 'profile', onclick: () => { setCurrent(p.id); go('home'); } },
        h('span', { class: 'pic' }, p.avatar),
        h('span', { class: 'word' }, p.name),
        h('span', { class: 'stars' }, `★ ${totalStars(p.id)}`))),
    h('button', { class: 'profile add', onclick: () => go('profiles', { creating: true }) }, h('span', { class: 'pic' }, '＋'), h('span', { class: 'word' }, 'Новый ученик')),
  );

  return h(
    'div',
    { class: 'page center' },
    h('div', { class: 'mascot big' }, '🦉'),
    h('h1', { class: 'brand' }, 'Вижу слово'),
    h('p', { class: 'lead' }, showForm ? 'Учимся читать с губ. Как тебя зовут?' : 'Кто будет заниматься?'),
    showForm ? form : list,
    h('button', { class: 'btn small ghost', onclick: () => go('teacher') }, '🎓 Педагогу'),
  );
}, ({ creating }) => (creating && getState().profiles.length ? ['profiles'] : null));

// ---------- Уроки ----------

function greeting(name, streak, today) {
  if (today >= 3) return `${name}, сегодня уже ${today} занятия — отличная работа!`;
  if (streak >= 2) return `${name}, ты занимаешься ${streak} дн. подряд. Так держать!`;
  return `Привет, ${name}! Смотри на губы и угадывай, что сказали.`;
}

// Выбор диктора: своё фото, пять персонажей и режим «все по очереди». Выбранный диктор здоровается.
function speakerPicker(profile) {
  const photoChar = photoCharacterFor(profile);
  const chosen = profile.speaker === PHOTO_ID && !photoChar ? CHARACTERS[0].id : (profile.speaker || CHARACTERS[0].id);
  const mouths = [];
  const buttons = [];
  const items = [];
  const hush = () => {
    stopSpeech();
    mouths.forEach((m) => m.stop());
  };
  onLeave(hush);

  const add = (id, face, label, mouth) => {
    const btn = h('button', {
      class: 'speaker-pick' + (id === chosen ? ' on' : ''),
      onclick: () => {
        setSpeaker(id);
        buttons.forEach((b) => b.classList.toggle('on', b === btn));
        hush();
        if (mouth) sayWithMouth(mouth, 'Привет!', 'привет', getState().settings);
      },
    }, face, h('span', {}, label));
    buttons.push(btn);
    return btn;
  };

  if (photoChar) {
    const mouth = createMouth(photoChar);
    mouths.push(mouth);
    const btn = add(PHOTO_ID, mouth.el, photoChar.name, mouth);
    const editBtn = h('button', {
      type: 'button',
      class: 'speaker-edit',
      title: 'Настроить фото',
      'aria-label': 'Настроить фото',
      onclick: () => {
        hush();
        openPhotoEditor(profile, () => go('home'));
      },
    }, '✏️');
    items.push(h('div', { class: 'speaker-wrap' }, btn, editBtn));
  } else {
    items.push(
      h('button', {
        type: 'button',
        class: 'speaker-pick photo-add',
        onclick: () => {
          hush();
          openPhotoEditor(profile, () => go('home'));
        },
      }, h('span', { class: 'pic' }, '📸'), h('span', {}, 'Своё фото')),
    );
  }

  for (const c of CHARACTERS) {
    const mouth = createMouth(c.id);
    mouths.push(mouth);
    items.push(add(c.id, mouth.el, c.name, mouth));
  }
  items.push(add(MIX, h('span', { class: 'pic' }, '🎲'), 'Все по очереди', null));
  return h('div', { class: 'speaker-row' }, items);
}

screen('home', () => {
  const profile = currentProfile();
  if (!profile) {
    queueMicrotask(() => go('profiles'));
    return h('div');
  }
  const progress = progressOf();
  const stars = totalStars();
  const got = stickersFor(stars);
  const toNext = got < STICKERS.length ? STICKER_STEP - (stars % STICKER_STEP) : 0;
  const streak = streakDays();
  const hard = hardItems();

  const lessonCard = (lesson) => {
    const sum = lessonStars(progress.lessons[lesson.id]);
    return h(
      'button',
      { class: 'lesson', onclick: () => go('lesson', { lessonId: lesson.id }) },
      h('span', { class: 'pic' }, lesson.icon),
      h('span', { class: 'word' }, lesson.title),
      h('span', { class: 'stars' + (sum ? '' : ' none') }, `★ ${sum} / ${MAX_LESSON_STARS}`),
    );
  };

  return h(
    'div',
    { class: 'page' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { class: 'btn small who', onclick: () => go('profiles') }, `${profile.avatar} ${profile.name}`),
      streak > 0 && h('span', { class: 'streak', title: 'Дней подряд' }, `🔥 ${streak}`),
      h('span', { class: 'total-stars' }, `★ ${stars}`),
      h('button', { class: 'btn small ghost', onclick: () => go('teacher') }, '🎓 Педагогу'),
    ),
    h('div', { class: 'hello' },
      h('span', { class: 'mascot' }, '🦉'),
      h('div', { class: 'bubble' }, greeting(profile.name, streak, sessionsToday()))),
    h('div', { class: 'stickers' },
      STICKERS.map((s, i) => h('span', { class: 'sticker' + (i < got ? ' got' : '') }, i < got ? s : '?')),
      toNext > 0 && h('span', { class: 'muted' }, `до новой наклейки: ★ ${toNext}`)),
    h('h2', {}, 'Кто показывает слова'),
    speakerPicker(profile),
    h('button', { class: 'game-card say-card', onclick: () => go('say') },
      h('span', { class: 'pic' }, '🗣️'),
      h('span', { class: 'game-text' },
        h('b', {}, 'Скажи слово'),
        h('small', {}, 'Нажми букву или напиши слово — твоё фото или персонаж его произнесёт'))),
    // Личный урок появляется, когда набралось достаточно слов с ошибками.
    hard.length >= HARD_MIN && [
      h('h2', {}, 'Повторение'),
      h('button', { class: 'game-card repeat', onclick: () => go('lesson', { lessonId: HARD_ID }) },
        h('span', { class: 'pic' }, '🎯'),
        h('span', { class: 'game-text' },
          h('b', {}, 'Мои трудные слова'),
          h('small', {}, hard.slice(0, 5).map((x) => x.text).join(', ') + (hard.length > 5 ? '…' : '')))),
    ],
    sections().map((section) => [h('h2', {}, section.title), h('div', { class: 'lesson-grid' }, section.lessons.map(lessonCard))]),
  );
});

// ---------- Урок: выбор упражнения ----------

const GAMES = [
  { id: 'choice', icon: '👀', title: 'Что сказали?', text: 'Посмотри и выбери ответ' },
  { id: 'same', icon: '⚖️', title: 'Одинаково или нет?', text: 'Сравни два показа' },
  { id: 'pairs', icon: '🧩', title: 'Найди пару', text: 'У каждой цифры своё слово — найди картинку' },
  { id: 'write', icon: '✍️', title: 'Напиши слово', text: 'Без вариантов: напиши, что сказали' },
  { id: 'mirror', icon: '🤳', title: 'Зеркало', text: 'Повтори сам перед камерой' },
];

screen('lesson', ({ lessonId }) => {
  const lesson = lessonById(lessonId);
  const back = h('button', { class: 'btn small', onclick: () => go('home') }, '← Уроки');
  if (!lesson || lesson.items.length < 2) {
    // Урок удалили или трудных слов больше не осталось.
    return h('div', { class: 'page center' },
      h('div', { class: 'mascot big' }, '🎉'),
      h('p', { class: 'lead' }, lessonId === HARD_ID ? 'Трудных слов больше нет. Ты справился!' : 'Этого урока больше нет.'),
      back);
  }
  const rec = progressOf().lessons[lessonId] || {};
  const mark = (game) => {
    if (rec[game.id] == null) return '';
    return game.id === 'mirror' ? '✓' : '★'.repeat(rec[game.id]) + '☆'.repeat(3 - rec[game.id]);
  };
  return h(
    'div',
    { class: 'page' },
    h('header', { class: 'topbar' }, back, h('h1', {}, `${lesson.icon} ${lesson.title}`)),
    h('div', { class: 'chips' }, lesson.items.map((it) => h('span', { class: 'chip' }, it.pic ? `${it.pic} ${it.text}` : it.text))),
    h('div', { class: 'game-list' },
      GAMES.map((game) =>
        h('button', { class: 'game-card', onclick: () => go(game.id, { lessonId }) },
          h('span', { class: 'pic' }, game.icon),
          h('span', { class: 'game-text' }, h('b', {}, game.title), h('small', {}, game.text)),
          h('span', { class: 'stars' }, mark(game))))),
  );
}, () => ['home']);

go(currentProfile() ? 'home' : 'profiles');
