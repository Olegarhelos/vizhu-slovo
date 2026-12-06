// Учебный материал.
// text — что написано на карточке;
// pic  — картинка (эмодзи) или null;
// say  — как слово произносится (для нарисованного рта): «вода» звучит как «вада»;
// kind — sound (звук), syllable (слог), word (слово), phrase (фраза).
// id общий для одинаковых слов в разных уроках — видео педагога записывается один раз.
import { getState, progressOf } from './store.js';

export function makeItem(text, pic = null, say = null, kind = null) {
  const id = text.toLowerCase().replace(/[!?.,]/g, '').replace(/\s+/g, ' ').trim();
  return { id, text, pic, say: say || text, kind: kind || (text.trim().includes(' ') ? 'phrase' : 'word') };
}
const item = (text, pic, say) => makeItem(text, pic, say, 'word');
const sounds = (list) => list.map((t) => makeItem(t, null, null, 'sound'));
const syllables = (list) => list.map((t) => makeItem(t, null, null, 'syllable'));
const phrase = (text, say) => makeItem(text, null, say, 'phrase');

// Встроенные уроки.
const BUILT_IN = [
  {
    title: 'Звуки и слоги',
    lessons: [
      { id: 'vowels', icon: '🔤', title: 'Гласные звуки', items: sounds(['А', 'О', 'У', 'И', 'Э', 'Ы']) },
      {
        id: 'syl-lips',
        icon: '👄',
        title: 'Слоги: губы',
        items: syllables(['па', 'по', 'пу', 'пи', 'фа', 'фо', 'фу', 'фи']),
      },
      {
        id: 'syl-teeth',
        icon: '😁',
        title: 'Слоги: зубы и язык',
        items: syllables(['та', 'ту', 'са', 'су', 'ша', 'шу', 'ла', 'лу']),
      },
    ],
  },
  {
    title: 'Слова',
    lessons: [
      {
        id: 'first-words',
        icon: '🌱',
        title: 'Первые слова',
        items: [
          item('мама', '👩'),
          item('дом', '🏠'),
          item('суп', '🍲'),
          item('вода', '💧', 'вада'),
          item('рыба', '🐟'),
          item('шар', '🎈'),
          item('нос', '👃'),
          item('кот', '🐈'),
          item('лук', '🧅'),
          item('сыр', '🧀'),
        ],
      },
      {
        id: 'family',
        icon: '👪',
        title: 'Семья',
        items: [
          item('мама', '👩'),
          item('папа', '👨'),
          item('бабушка', '👵'),
          item('дедушка', '👴'),
          item('брат', '👦'),
          item('сестра', '👧', 'систра'),
          item('малыш', '👶'),
          item('семья', '👪', 'симья'),
        ],
      },
      {
        id: 'school',
        icon: '🏫',
        title: 'Школа',
        items: [
          item('школа', '🏫'),
          item('книга', '📖'),
          item('ручка', '🖊️'),
          item('тетрадь', '📓', 'титрать'),
          item('карандаш', '✏️'),
          item('портфель', '🎒', 'партфель'),
          item('учитель', '👩‍🏫'),
          item('линейка', '📏'),
          item('краски', '🎨'),
          item('звонок', '🔔', 'званок'),
        ],
      },
      {
        id: 'food',
        icon: '🍎',
        title: 'Еда',
        items: [
          item('хлеб', '🍞', 'хлеп'),
          item('молоко', '🥛', 'малако'),
          item('яблоко', '🍎', 'яблака'),
          item('сыр', '🧀'),
          item('суп', '🍲'),
          item('чай', '🍵'),
          item('каша', '🥣'),
          item('яйцо', '🥚', 'йицо'),
          item('банан', '🍌'),
          item('конфета', '🍬', 'канфета'),
        ],
      },
      {
        id: 'animals',
        icon: '🐾',
        title: 'Животные',
        items: [
          item('кот', '🐈'),
          item('собака', '🐕', 'сабака'),
          item('корова', '🐄', 'карова'),
          item('лошадь', '🐎', 'лошать'),
          item('рыба', '🐟'),
          item('птица', '🐦'),
          item('заяц', '🐇', 'заиц'),
          item('медведь', '🐻', 'мидветь'),
          item('лиса', '🦊'),
          item('утка', '🦆'),
        ],
      },
      {
        id: 'numbers',
        icon: '🔢',
        title: 'Числа',
        items: [
          item('один', '1️⃣', 'адин'),
          item('два', '2️⃣'),
          item('три', '3️⃣'),
          item('четыре', '4️⃣', 'читыри'),
          item('пять', '5️⃣'),
          item('шесть', '6️⃣'),
          item('семь', '7️⃣'),
          item('восемь', '8️⃣', 'восимь'),
          item('девять', '9️⃣', 'девить'),
          item('десять', '🔟', 'десить'),
        ],
      },
      {
        id: 'colors',
        icon: '🌈',
        title: 'Цвета',
        items: [
          item('красный', '❤️'),
          item('синий', '💙'),
          item('зелёный', '💚', 'зилёный'),
          item('жёлтый', '💛', 'жолтый'),
          item('чёрный', '🖤', 'чорный'),
          item('белый', '⬜'),
          item('оранжевый', '🧡', 'аранжевый'),
          item('фиолетовый', '💜', 'фиалетавый'),
        ],
      },
      {
        id: 'home',
        icon: '🏠',
        title: 'Дом',
        items: [
          item('дверь', '🚪'),
          item('кровать', '🛏️', 'кравать'),
          item('лампа', '💡'),
          item('часы', '⏰', 'чисы'),
          item('телефон', '📱', 'тилифон'),
          item('ключ', '🔑'),
          item('ванна', '🛁'),
          item('диван', '🛋️'),
          item('чашка', '☕'),
          item('ложка', '🥄', 'лошка'),
        ],
      },
      {
        id: 'clothes',
        icon: '👕',
        title: 'Одежда',
        items: [
          item('шапка', '🧢'),
          item('куртка', '🧥'),
          item('платье', '👗'),
          item('брюки', '👖'),
          item('носки', '🧦', 'наски'),
          item('туфли', '👞'),
          item('шарф', '🧣'),
          item('перчатки', '🧤', 'пирчатки'),
          item('футболка', '👕', 'фудболка'),
          item('очки', '👓', 'ачки'),
        ],
      },
      {
        id: 'city',
        icon: '🚌',
        title: 'Город',
        items: [
          item('машина', '🚗'),
          item('автобус', '🚌', 'афтобус'),
          item('поезд', '🚆', 'поист'),
          item('самолёт', '✈️', 'самалёт'),
          item('велосипед', '🚲', 'виласипет'),
          item('магазин', '🏪'),
          item('больница', '🏥', 'бальница'),
          item('светофор', '🚦', 'свитафор'),
          item('метро', '🚇', 'митро'),
          item('корабль', '🚢', 'карабль'),
        ],
      },
    ],
  },
  {
    title: 'Фразы',
    lessons: [
      {
        id: 'ph-hello',
        icon: '👋',
        title: 'Знакомство',
        items: [
          phrase('Привет!'),
          phrase('Как дела?'),
          phrase('Как тебя зовут?', 'как тибя завут'),
          phrase('Сколько тебе лет?', 'сколька тибе лет'),
          phrase('Спасибо', 'спасиба'),
          phrase('До свидания', 'да свидания'),
          phrase('Пока!', 'пака'),
          phrase('Хорошо', 'харашо'),
        ],
      },
      {
        id: 'ph-class',
        icon: '📚',
        title: 'В классе',
        items: [
          phrase('Открой тетрадь', 'аткрой титрать'),
          phrase('Возьми ручку', 'вазьми ручку'),
          phrase('Иди к доске', 'иди к даске'),
          phrase('Садись'),
          phrase('Встань'),
          phrase('Читай'),
          phrase('Пиши'),
          phrase('Смотри на меня', 'сматри на миня'),
        ],
      },
      {
        id: 'ph-home',
        icon: '🏡',
        title: 'Дома',
        items: [
          phrase('Доброе утро', 'добрае утра'),
          phrase('Спокойной ночи', 'спакойнай ночи'),
          phrase('Пора обедать', 'пара абедать'),
          phrase('Помой руки', 'памой руки'),
          phrase('Убери игрушки', 'убири игрушки'),
          phrase('Где мама?'),
          phrase('Помоги мне', 'памаги мне'),
          phrase('Я тебя люблю', 'я тибя люблю'),
        ],
      },
      {
        id: 'ph-questions',
        icon: '❓',
        title: 'Вопросы',
        items: [
          phrase('Что это?', 'што эта'),
          phrase('Кто это?', 'кто эта'),
          phrase('Где ты живёшь?', 'где ты жывёшь'),
          phrase('Что ты делаешь?', 'што ты делаишь'),
          phrase('Куда ты идёшь?'),
          phrase('Сколько стоит?', 'сколька стоит'),
          phrase('Который час?', 'каторый час'),
          phrase('Почему?', 'пачиму'),
        ],
      },
      {
        id: 'ph-canteen',
        icon: '🍽️',
        title: 'В столовой',
        items: [
          phrase('Я хочу есть', 'я хачу есть'),
          phrase('Я хочу пить', 'я хачу пить'),
          phrase('Приятного аппетита', 'приятнава апитита'),
          phrase('Хочешь чай?', 'хочишь чай'),
          phrase('Вкусно!', 'фкусна'),
          phrase('Дай ложку', 'дай лошку'),
          phrase('Я не хочу', 'я ни хачу'),
          phrase('Ещё, пожалуйста', 'ищё пажалуста'),
        ],
      },
    ],
  },
];

const builtInItems = BUILT_IN.flatMap((section) => section.lessons.flatMap((lesson) => lesson.items));
const voicedIds = new Set(builtInItems.map((item) => item.id));
const pronunciationIds = new Set(builtInItems.filter((item) => item.kind === 'sound' || item.kind === 'syllable').map((item) => item.id));

// Отдельный звук или учебный слог читается по образцу, в том числе в личном уроке.
export const hasPronunciationClip = (text) => pronunciationIds.has(makeItem(text).id);

export function voiceClipUrl(text) {
  const { id } = makeItem(text);
  return voicedIds.has(id) ? new URL(`../audio/${encodeURIComponent(id)}.mp3`, import.meta.url).href : null;
}

// Уроки, которые педагог создал сам (хранятся на устройстве).
const customLessons = () =>
  getState().customLessons.map((c) => ({
    id: c.id,
    icon: c.icon || '📘',
    title: c.title,
    custom: true,
    items: c.items.map((x) => makeItem(x.text, x.pic, x.say)),
  }));

export function sections() {
  const custom = customLessons();
  return custom.length ? [...BUILT_IN, { title: 'Уроки педагога', lessons: custom }] : BUILT_IN;
}

export const allLessons = () => sections().flatMap((section) => section.lessons);

export function itemById(id) {
  for (const lesson of allLessons()) {
    const found = lesson.items.find((x) => x.id === id);
    if (found) return found;
  }
  return null;
}

// ---------- «Мои трудные слова» ----------
// Личный урок ученика: слова, в которых он ошибается чаще, чем в одном случае из пяти.

export const HARD_ID = 'hard';
export const HARD_MIN = 4; // меньше четырёх слов — урок не показываем

export function hardItems(profileId) {
  return Object.entries(progressOf(profileId).items)
    .filter(([, v]) => v.seen >= 2 && v.ok / v.seen < 0.8)
    .sort((a, b) => a[1].ok / a[1].seen - b[1].ok / b[1].seen)
    .map(([id]) => itemById(id))
    .filter(Boolean)
    .slice(0, 10);
}

export function lessonById(id) {
  if (id === HARD_ID) return { id: HARD_ID, icon: '🎯', title: 'Мои трудные слова', items: hardItems() };
  return allLessons().find((lesson) => lesson.id === id) || null;
}
