// Экран «Скажи слово»: ребёнок нажимает буквы/слоги или пишет любое слово,
// а выбранный диктор (в том числе своё фото) показывает артикуляцию и озвучивает его.
import { h } from './ui.js';
import { screen, go, onLeave } from './router.js';
import { itemById, makeItem } from './data.js';
import { createMouth, CHARACTERS } from './visemes.js';
import { getState, save, currentProfile, setSpeaker } from './store.js';
import { sayWithMouth, stopSpeech } from './speech.js';
import { PACES, paceFor } from './pace.js';
import { PHOTO_ID, photoCharacterFor, openPhotoEditor } from './photo.js';

const VOWELS = ['А', 'О', 'У', 'И', 'Э', 'Ы', 'Я', 'Е', 'Ё', 'Ю'];
const SYLLABLES = ['па', 'по', 'пу', 'пи', 'ма', 'мо', 'му', 'фа', 'та', 'са', 'ша', 'ла'];
const WORDS = ['мама', 'папа', 'привет', 'дом', 'кот', 'рыба', 'вода', 'спасибо'];

function speedToggle(onChange) {
  const settings = getState().settings;
  const btn = h('button', {
    class: 'btn small',
    onclick: () => {
      const index = PACES.indexOf(paceFor(settings.speed));
      settings.speed = PACES[(index + 1) % PACES.length].id;
      save();
      paint();
      onChange();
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

function soundToggle(onChange) {
  const settings = getState().settings;
  const btn = h('button', {
    class: 'btn small',
    title: 'Звук',
    onclick: () => {
      settings.sound = !settings.sound;
      save();
      paint();
      onChange();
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

screen('say', () => {
  const profile = currentProfile();
  if (!profile) {
    queueMicrotask(() => go('profiles'));
    return h('div');
  }

  const photoChar = photoCharacterFor(profile);
  let activeId = profile.speaker === PHOTO_ID && photoChar
    ? PHOTO_ID
    : (CHARACTERS.some((c) => c.id === profile.speaker) ? profile.speaker : CHARACTERS[0].id);

  const mouth = createMouth(activeId === PHOTO_ID ? photoChar : activeId);
  const nameTag = h('div', { class: 'stim-name' }, mouth.character().name);
  const stageBox = h('div', { class: 'stim' }, h('div', { class: 'stim-mouth' }, mouth.el, nameTag));

  let lastText = '';
  const sayNow = h('div', { class: 'say-now' }, 'Нажми букву или напиши слово');
  const replayBtn = h('button', {
    class: 'btn',
    disabled: true,
    onclick: () => lastText && speak(lastText),
  }, '🔁 Ещё раз');

  const hush = () => {
    stopSpeech();
    mouth.stop();
  };
  onLeave(hush);

  function speak(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;
    lastText = text;
    sayNow.textContent = `«${text}»`;
    replayBtn.disabled = false;

    const builtIn = itemById(makeItem(text).id);
    const say = (builtIn && builtIn.say) || text;
    const stretch = /^[а-яё]$/i.test(text) ? 2.2 : /^[а-яё]{2}$/i.test(text) ? 1.3 : 1;
    sayWithMouth(mouth, text, say, { ...getState().settings, stretch });
  }

  const speakerBtns = [];
  function selectSpeaker(id) {
    hush();
    activeId = id;
    setSpeaker(id);
    mouth.setCharacter(id === PHOTO_ID ? (photoCharacterFor(profile) || CHARACTERS[0].id) : id);
    nameTag.textContent = mouth.character().name;
    speakerBtns.forEach((b) => b.classList.toggle('primary', b._sid === id));
  }

  if (photoChar) {
    const pBtn = h('button', {
      type: 'button',
      class: 'btn small' + (activeId === PHOTO_ID ? ' primary' : ''),
      onclick: () => selectSpeaker(PHOTO_ID),
    }, `📸 ${photoChar.name}`);
    pBtn._sid = PHOTO_ID;
    speakerBtns.push(pBtn);
  }
  for (const c of CHARACTERS) {
    const cBtn = h('button', {
      type: 'button',
      class: 'btn small' + (activeId === c.id ? ' primary' : ''),
      onclick: () => selectSpeaker(c.id),
    }, c.name);
    cBtn._sid = c.id;
    speakerBtns.push(cBtn);
  }
  const photoEditBtn = h('button', {
    type: 'button',
    class: 'btn small',
    onclick: () => {
      hush();
      openPhotoEditor(profile, () => go('say'));
    },
  }, photoChar ? '✏️ Фото' : '📸 Своё фото');

  const input = h('input', {
    class: 'input',
    type: 'text',
    maxLength: 40,
    autocomplete: 'off',
    placeholder: 'Напиши букву или слово',
  });
  const form = h(
    'form',
    {
      class: 'say-form',
      onsubmit: (e) => {
        e.preventDefault();
        speak(input.value);
      },
    },
    input,
    h('button', { class: 'btn primary', type: 'submit' }, '▶ Сказать'),
  );

  const tiles = (title, list) => [
    h('h2', {}, title),
    h('div', { class: 'tile-grid' }, list.map((t) => h('button', {
      type: 'button',
      class: 'tile',
      onclick: () => {
        input.value = t;
        speak(t);
      },
    }, t))),
  ];

  const bar = h(
    'header',
    { class: 'gamebar' },
    h('button', { class: 'btn small', onclick: () => go('home') }, '← Назад'),
    h('h1', {}, '🗣️ Скажи слово'),
    h('div', { class: 'bar-tools' }, soundToggle(hush), speedToggle(hush)),
  );

  return h(
    'div',
    { class: 'page' },
    bar,
    h('div', { class: 'say-layout' },
      h('div', { class: 'stage' },
        stageBox,
        sayNow,
        replayBtn,
        h('div', { class: 'say-speakers' }, ...speakerBtns, photoEditBtn)),
      h('div', { class: 'say-controls' },
        form,
        tiles('Гласные', VOWELS),
        tiles('Слоги', SYLLABLES),
        tiles('Слова', WORDS))),
  );
}, () => ['home']);
