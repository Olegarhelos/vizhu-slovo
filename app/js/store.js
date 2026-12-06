// Хранение данных на устройстве: ученики, настройки, успехи.
// Всё лежит в localStorage браузера и никуда не отправляется.
import { deletePhoto } from './media.js';

const KEY = 'vizhu-slovo.v1';

const defaults = () => ({
  profiles: [], // { id, name, avatar }
  currentId: null,
  // speed — темп показа, sound — звук в видео, options — сколько вариантов ответа, pin — PIN педагога
  settings: { speed: 'extraSlow', sound: true, options: 4, pin: '' },
  settingsVersion: 2,
  progress: {}, // по id ученика: { lessons, items, log }
  customLessons: [], // уроки, созданные педагогом: { id, icon, title, items: [{ text, pic, say }] }
  videoNotes: {}, // заметки педагога по id слова (что поправить в мимике или звуке)
});

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    const base = defaults();
    const merged = {
      ...base,
      ...saved,
      settings: { ...base.settings, ...saved.settings },
      videoNotes: { ...base.videoNotes, ...(saved.videoNotes || {}) },
    };
    // Версия 2: появилась озвучка персонажей — один раз включаем звук, дальше решает педагог.
    if ((saved.settingsVersion || 1) < 2) merged.settings.sound = true;
    merged.settingsVersion = base.settingsVersion;
    return merged;
  } catch {
    return defaults();
  }
}

const state = load();

export const getState = () => state;

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Не удалось сохранить данные', e);
  }
}

// ---------- Ученики ----------

export function addProfile(name, avatar) {
  const profile = { id: 'p' + Date.now().toString(36), name, avatar };
  state.profiles.push(profile);
  state.currentId = profile.id;
  save();
  return profile;
}

export function removeProfile(id) {
  state.profiles = state.profiles.filter((p) => p.id !== id);
  delete state.progress[id];
  if (state.currentId === id) state.currentId = null;
  deletePhoto(id).catch(() => {});
  save();
}

export function setCurrent(id) {
  state.currentId = id;
  save();
}

export const currentProfile = () => state.profiles.find((p) => p.id === state.currentId) || null;

// Какой персонаж показывает слова этому ученику: id персонажа или 'mix' — все по очереди.
export function setSpeaker(id) {
  const profile = currentProfile();
  if (!profile) return;
  profile.speaker = id;
  save();
}

// ---------- Успехи ----------

export function progressOf(profileId = state.currentId) {
  if (!state.progress[profileId]) state.progress[profileId] = { lessons: {}, items: {}, log: [] };
  return state.progress[profileId];
}

// Один ответ ученика на одно слово.
export function recordAnswer(itemId, ok) {
  const items = progressOf().items;
  const rec = items[itemId] || (items[itemId] = { seen: 0, ok: 0 });
  rec.seen++;
  if (ok) rec.ok++;
  save();
}

export function starsFor(ok, total) {
  const share = total ? ok / total : 0;
  if (share >= 0.9) return 3;
  if (share >= 0.7) return 2;
  if (share >= 0.5) return 1;
  return 0;
}

// Наклейки — награда за каждые 5 звёзд.
export const STICKERS = ['🐣', '🐱', '🐶', '🦊', '🐼', '🦁', '🐬', '🦄', '🐢', '🦋', '🐙', '🦖', '🌈', '⚽', '🚀', '🏆'];
export const STICKER_STEP = 5;
export const stickersFor = (stars) => Math.min(STICKERS.length, Math.floor(stars / STICKER_STEP));

// Упражнения, за которые дают звёзды (до 3 за каждое). «Зеркало» звёзд не даёт.
export const STAR_GAMES = ['choice', 'same', 'pairs', 'write'];
export const lessonStars = (rec = {}) => STAR_GAMES.reduce((sum, game) => sum + (rec[game] || 0), 0);

export function totalStars(profileId = state.currentId) {
  let sum = 0;
  for (const lesson of Object.values(progressOf(profileId).lessons)) sum += lessonStars(lesson);
  return sum;
}

// Конец занятия. game: choice («Что сказали?»), same («Одинаково или нет?»), pairs («Найди пару»),
// write («Напиши слово»), mirror («Зеркало»).
export function recordSession(lessonId, game, ok, total) {
  const progress = progressOf();
  const before = totalStars();
  const stars = game === 'mirror' ? 0 : starsFor(ok, total);
  const lesson = progress.lessons[lessonId] || (progress.lessons[lessonId] = {});
  lesson[game] = Math.max(lesson[game] || 0, game === 'mirror' ? 1 : stars);
  progress.log.push({ t: Date.now(), lesson: lessonId, game, ok, total });
  save();
  return { stars, newSticker: stickersFor(totalStars()) > stickersFor(before) };
}

// ---------- Серия дней ----------

const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

// Сколько дней подряд ученик занимается. Если сегодня ещё не занимался, серия не сгорает до конца дня.
export function streakDays(profileId = state.currentId) {
  const days = new Set(progressOf(profileId).log.map((x) => dayKey(x.t)));
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let count = 0;
  while (days.has(dayKey(d))) {
    count++;
    d.setDate(d.getDate() - 1);
  }
  return count;
}

export function sessionsToday(profileId = state.currentId) {
  const today = dayKey(Date.now());
  return progressOf(profileId).log.filter((x) => dayKey(x.t) === today).length;
}

// ---------- Уроки педагога ----------

export function saveCustomLesson(lesson) {
  const index = state.customLessons.findIndex((x) => x.id === lesson.id);
  if (index >= 0) state.customLessons[index] = lesson;
  else state.customLessons.push(lesson);
  save();
}

export function removeCustomLesson(id) {
  state.customLessons = state.customLessons.filter((x) => x.id !== id);
  save();
}

// ---------- Заметки к видео ----------

export function getVideoNote(id) {
  return state.videoNotes[id] || '';
}

export function setVideoNote(id, text) {
  const trimmed = (text || '').trim();
  if (trimmed) state.videoNotes[id] = trimmed;
  else delete state.videoNotes[id];
  save();
}

// ---------- Фото-диктор ученика ----------

export function setProfilePhoto(meta) {
  const profile = currentProfile();
  if (!profile) return;
  profile.photo = meta;
  save();
}

export function clearProfilePhoto() {
  const profile = currentProfile();
  if (!profile) return;
  delete profile.photo;
  if (profile.speaker === 'photo') profile.speaker = null;
  deletePhoto(profile.id).catch(() => {});
  save();
}
