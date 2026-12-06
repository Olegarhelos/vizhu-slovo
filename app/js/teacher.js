// Раздел для педагога: запись видео, свои уроки, успехи учеников, настройки.
import { h, sleep, starsText } from './ui.js';
import { screen, go, onLeave } from './router.js';
import { allLessons, lessonById, itemById, makeItem } from './data.js';
import { visemeKey } from './visemes.js';
import { getState, save, currentProfile, removeProfile, saveCustomLesson, removeCustomLesson, getVideoNote, setVideoNote } from './store.js';
import { canSpeak, voiceNames, testVoice, stopSpeech, isNative, installVoices } from './speech.js';
import { PACES } from './pace.js';
import { openCamera, closeCamera, hasAudioTrack, recordStream, putVideo, getVideo, deleteVideo, listVideoIds } from './media.js';
import { buildPack, sharePack, inspectPack, applyPack } from './pack.js';

const TABS = [
  ['videos', '🎥 Видео'],
  ['lessons', '📝 Мои уроки'],
  ['progress', '📊 Успехи'],
  ['settings', '⚙️ Настройки'],
];

// PIN спрашиваем один раз за вход в раздел. После выхода раздел снова закрыт.
let unlocked = false;

const exitTarget = () => [currentProfile() ? 'home' : 'profiles'];
function leaveTeacher() {
  unlocked = false;
  go(...exitTarget());
}

screen('teacher', (params = {}) => {
  const { tab = 'videos', lessonId, profileId, editId } = params;
  const header = h(
    'header',
    { class: 'topbar' },
    h('button', { class: 'btn small', onclick: leaveTeacher }, '← Назад'),
    h('h1', {}, 'Педагогу'),
  );
  if (getState().settings.pin && !unlocked) return h('div', { class: 'page' }, header, pinForm(params));

  const body = h('div', { class: 'tab-body' });
  if (tab === 'videos') renderVideos(body, lessonId);
  if (tab === 'lessons') editId ? renderEditor(body, editId) : renderLessons(body);
  if (tab === 'progress') renderProgress(body, profileId);
  if (tab === 'settings') renderSettings(body);
  return h(
    'div',
    { class: 'page' },
    header,
    h('nav', { class: 'tabs' }, TABS.map(([id, label]) => h('button', { class: 'tab' + (id === tab ? ' on' : ''), onclick: () => go('teacher', { tab: id }) }, label))),
    body,
  );
}, ({ tab, editId }) => {
  if (tab === 'lessons' && editId) return ['teacher', { tab: 'lessons' }];
  unlocked = false;
  return exitTarget();
});

function pinForm(params) {
  const input = h('input', { class: 'input', type: 'password', inputMode: 'numeric', maxLength: 8, autocomplete: 'off', placeholder: 'PIN-код' });
  const msg = h('div', { class: 'msg' });
  return h(
    'form',
    {
      class: 'panel pin',
      onsubmit: (e) => {
        e.preventDefault();
        if (input.value === getState().settings.pin) {
          unlocked = true;
          go('teacher', params);
        } else {
          msg.className = 'msg bad';
          msg.textContent = 'Неверный PIN-код';
          input.value = '';
          input.focus();
        }
      },
    },
    h('h2', {}, '🔒 Раздел для педагога'),
    input,
    msg,
    h('button', { class: 'btn primary big', type: 'submit' }, 'Войти'),
  );
}

// ---------- Видео ----------

function renderVideos(body, lessonId) {
  let lessons = allLessons();
  let lesson = lessonById(lessonId) || lessons[0];
  const select = h('select', { class: 'select', onchange: (e) => go('teacher', { tab: 'videos', lessonId: e.target.value }) });
  function fillSelect() {
    lessons = allLessons();
    lesson = lessonById(lesson.id) || lessons[0];
    select.replaceChildren(...lessons.map((l) => h('option', { value: l.id }, `${l.icon} ${l.title}`)));
    select.value = lesson.id;
  }
  fillSelect();

  const count = h('p', { class: 'muted' });
  const list = h('div', { class: 'rows' });

  const packStatus = h('div', { class: 'msg left' });
  const shareLessonBtn = h('button', { class: 'btn small' }, '📤 Отправить урок');
  const shareAllBtn = h('button', { class: 'btn small' }, '📤 Отправить всё');
  const fileInput = h('input', { type: 'file', accept: '.zip,application/zip,application/octet-stream', hidden: true });
  const importBtn = h('button', { class: 'btn small', onclick: () => fileInput.click() }, '📥 Загрузить пакет');

  let busy = false;
  function setBusy(state, text = '', cls = '') {
    busy = state;
    shareLessonBtn.disabled = state || !shareLessonBtn._hasVideos;
    shareAllBtn.disabled = state || !shareAllBtn._hasData;
    importBtn.disabled = state;
    packStatus.className = 'msg left ' + cls;
    packStatus.textContent = text;
  }

  async function runExport({ itemIds, scope, packLesson, title }) {
    if (busy) return;
    setBusy(true, 'Собираю пакет…');
    try {
      const { blob, filename, videoCount, customLessonCount } = await buildPack({
        itemIds,
        scope,
        lesson: packLesson,
      });
      if (!videoCount && !customLessonCount) {
        setBusy(false, 'Нет записей для отправки.', 'bad');
        return;
      }
      setBusy(true, 'Открываю меню отправки…');
      const res = await sharePack(blob, filename, title);
      if (res.canceled) {
        setBusy(false, 'Отправка отменена.');
      } else if (res.downloaded) {
        setBusy(false, `Файл ${filename} скачан (записей: ${videoCount}).`, 'ok');
      } else {
        setBusy(false, `Готово к отправке: записей ${videoCount}.`, 'ok');
      }
    } catch (e) {
      setBusy(false, `Не удалось отправить: ${e?.message || 'ошибка'}`, 'bad');
    }
  }

  shareLessonBtn.onclick = () =>
    runExport({
      itemIds: lesson.items.map((x) => x.id),
      scope: 'lesson',
      packLesson: lesson,
      title: `Вижу слово: урок «${lesson.title}»`,
    });

  shareAllBtn.onclick = async () => {
    const allIds = new Set(await listVideoIds().catch(() => []));
    for (const l of allLessons()) for (const it of l.items) allIds.add(it.id);
    await runExport({
      itemIds: [...allIds],
      scope: 'all',
      packLesson: null,
      title: 'Вижу слово: все записи педагога',
    });
  };

  fileInput.onchange = async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    setBusy(true, 'Читаю пакет…');
    try {
      const info = await inspectPack(file);
      if (!info.totalVideos && !info.customLessonsCount) {
        setBusy(false, 'В пакете нет видео и уроков.', 'bad');
        return;
      }
      if (info.overwriteCount > 0) {
        const ok = confirm(
          `В пакете видео: ${info.totalVideos}, уроков: ${info.customLessonsCount}.\n` +
          `Перезаписать уже имеющиеся записи (${info.overwriteCount})?`,
        );
        if (!ok) {
          setBusy(false, 'Загрузка отменена.');
          return;
        }
      }
      const res = await applyPack(info);
      fillSelect();
      await refresh();
      const parts = [`записей: ${res.videosImported}`];
      if (res.lessonsImported) parts.push(`уроков: ${res.lessonsImported}`);
      if (res.notesImported) parts.push(`заметок: ${res.notesImported}`);
      setBusy(false, `Загружено (${parts.join(', ')}).`, 'ok');
    } catch (e) {
      setBusy(false, `Ошибка загрузки: ${e?.message || 'неверный файл'}`, 'bad');
    } finally {
      fileInput.value = '';
    }
  };

  async function refresh() {
    const ids = new Set(await listVideoIds().catch(() => []));
    const recorded = lesson.items.filter((x) => ids.has(x.id)).length;
    const totalRecorded = ids.size;
    const hasCustom = getState().customLessons.length > 0;
    shareLessonBtn._hasVideos = recorded > 0;
    shareAllBtn._hasData = totalRecorded > 0 || hasCustom;
    shareLessonBtn.disabled = busy || !shareLessonBtn._hasVideos;
    shareAllBtn.disabled = busy || !shareAllBtn._hasData;
    shareAllBtn.textContent = `📤 Отправить всё (${totalRecorded})`;

    count.textContent = `Записано ${recorded} из ${lesson.items.length}. Без видео показывается нарисованный рот.`;
    list.replaceChildren(...lesson.items.map((item) => row(item, ids.has(item.id))));
  }

  function row(item, has) {
    const note = getVideoNote(item.id);
    return h(
      'div',
      { class: 'row' },
      h('span', { class: 'row-pic' }, item.pic || '💬'),
      h('div', { class: 'row-main' },
        h('span', { class: 'row-text' }, item.text),
        note && h('span', { class: 'row-note' }, `💬 ${note}`)),
      h('span', { class: 'row-status' + (has ? ' ok' : '') }, has ? '✓ есть видео' : 'нет видео'),
      h('button', { class: 'btn small' + (has ? '' : ' primary'), onclick: () => openRecorder(item, refresh) }, has ? 'Переснять' : '⏺ Записать'),
      has && h('button', { class: 'btn small', title: 'Посмотреть', onclick: () => openViewer(item, refresh) }, '▶'),
      has && h('button', {
        class: 'btn small',
        title: 'Поделиться записью',
        onclick: () => runExport({ itemIds: [item.id], scope: 'item', packLesson: null, title: `Вижу слово: «${item.text}»` }),
      }, '📤'),
      has &&
        h('button', {
          class: 'btn small',
          title: 'Удалить',
          onclick: async () => {
            if (!confirm(`Удалить видео «${item.text}»?`)) return;
            await deleteVideo(item.id);
            refresh();
          },
        }, '🗑'),
    );
  }

  const packBox = h(
    'div',
    { class: 'pack-box' },
    h('div', { class: 'pack-title' }, 'Обмен записями (.zip)'),
    h('p', { class: 'muted' }, 'Отправьте архив через Telegram или почту, чтобы прослушать на другом телефоне или поправить мимику в коде.'),
    h('div', { class: 'actions left' }, shareLessonBtn, shareAllBtn, importBtn, fileInput),
    packStatus,
  );

  body.append(
    h('p', {}, 'Запишите, как вы произносите каждое слово. Ученики увидят ваше видео вместо нарисованного рта.'),
    select,
    packBox,
    count,
    list,
  );
  refresh();
}

// Окно поверх экрана.
function dialog(title, ...content) {
  const overlay = h('div', { class: 'overlay' }, h('div', { class: 'dialog' }, h('h2', {}, title), ...content));
  document.body.append(overlay);
  return overlay;
}

function openViewer(item, onUpdated) {
  let url = null;
  const video = h('video', { class: 'review', playsInline: true, controls: true, loop: true });
  const noteInput = h('textarea', {
    class: 'input note-input',
    rows: 2,
    maxLength: 200,
    placeholder: 'Заметка (необязательно): что поправить в мимике или звуке',
    value: getVideoNote(item.id),
  });
  const msg = h('div', { class: 'msg left' });
  const close = () => {
    if (url) URL.revokeObjectURL(url);
    overlay.remove();
  };
  const saveNote = () => {
    setVideoNote(item.id, noteInput.value);
    msg.className = 'msg left ok';
    msg.textContent = 'Заметка сохранена';
    if (onUpdated) onUpdated();
  };
  const shareBtn = h('button', {
    class: 'btn',
    onclick: async () => {
      setVideoNote(item.id, noteInput.value);
      if (onUpdated) onUpdated();
      shareBtn.disabled = true;
      msg.className = 'msg left';
      msg.textContent = 'Собираю пакет…';
      try {
        const { blob, filename } = await buildPack({ itemIds: [item.id], scope: 'item' });
        const res = await sharePack(blob, filename, `Вижу слово: «${item.text}»`);
        msg.className = 'msg left ' + (res.canceled ? '' : 'ok');
        msg.textContent = res.canceled ? 'Отправка отменена' : 'Готово к отправке';
      } catch (e) {
        msg.className = 'msg left bad';
        msg.textContent = `Ошибка: ${e?.message || 'не удалось отправить'}`;
      } finally {
        shareBtn.disabled = false;
      }
    },
  }, '📤 Поделиться');

  const overlay = dialog(
    `«${item.text}»`,
    h('div', { class: 'recbox' }, video),
    noteInput,
    msg,
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary', onclick: saveNote }, '💾 Сохранить заметку'),
      shareBtn,
      h('button', { class: 'btn', onclick: close }, 'Закрыть')),
  );
  onLeave(close);
  getVideo(item.id).then((blob) => {
    if (!blob) return;
    url = URL.createObjectURL(blob);
    video.src = url;
    video.play().catch(() => {});
  });
}

function openRecorder(item, onSaved) {
  let stream = null;
  let blob = null;
  let url = null;
  let closed = false;

  const live = h('video', { class: 'cam', autoplay: true, playsInline: true, muted: true });
  const review = h('video', { class: 'review', playsInline: true, controls: true, loop: true, hidden: true });
  const micBadge = h('div', { class: 'mic-badge' });
  const status = h('div', { class: 'msg' }, 'Включаю камеру…');
  const noteInput = h('textarea', {
    class: 'input note-input',
    rows: 2,
    maxLength: 200,
    placeholder: 'Заметка (необязательно): что поправить в мимике или звуке',
    value: getVideoNote(item.id),
  });
  const noteWrap = h('div', { hidden: true }, noteInput);
  const actions = h('div', { class: 'actions' });
  const overlay = dialog(
    `Запись: «${item.text}»`,
    h('p', { class: 'muted' }, 'Лицо по центру и хорошо освещено. Говорите естественно, не утрируя. Одна запись — до 8 секунд.'),
    micBadge,
    h('div', { class: 'recbox' }, live, review),
    status,
    noteWrap,
    actions,
  );

  function close() {
    if (closed) return;
    closed = true;
    closeCamera(stream);
    if (url) URL.revokeObjectURL(url);
    overlay.remove();
  }
  onLeave(close);

  const btn = (label, cls, fn) => h('button', { class: 'btn ' + cls, onclick: fn }, label);

  function ready() {
    review.pause();
    review.hidden = true;
    live.hidden = false;
    noteWrap.hidden = true;
    status.textContent = 'Готовы? После отсчёта произнесите слово.';
    actions.replaceChildren(btn('⏺ Начать запись', 'primary', record), btn('Отмена', '', close));
  }

  async function record() {
    actions.replaceChildren();
    for (const n of [3, 2, 1]) {
      status.textContent = String(n);
      await sleep(700);
      if (closed) return;
    }
    status.textContent = '🔴 Идёт запись…';
    const recording = recordStream(stream);
    actions.replaceChildren(btn('⏹ Стоп', 'primary', recording.stop));
    blob = await recording.done;
    if (!closed) check();
  }

  function check() {
    live.hidden = true;
    review.hidden = false;
    noteWrap.hidden = false;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    review.src = url;
    review.play().catch(() => {});
    status.textContent = 'Проверьте: губы видны хорошо?';
    actions.replaceChildren(
      btn('✅ Сохранить', 'primary', async () => {
        await putVideo(item.id, blob);
        setVideoNote(item.id, noteInput.value);
        close();
        onSaved();
      }),
      btn('↺ Переснять', '', ready),
      btn('Отмена', '', close),
    );
  }

  openCamera({ audio: true })
    .then((s) => {
      if (closed) return closeCamera(s);
      stream = s;
      const micOk = hasAudioTrack(s);
      micBadge.className = 'mic-badge ' + (micOk ? 'ok' : 'bad');
      micBadge.textContent = micOk
        ? '🎙 Микрофон включён'
        : '🔇 Микрофон недоступен — видео запишется без звука';
      live.srcObject = s;
      ready();
    })
    .catch(() => {
      status.textContent = '📷 Камера недоступна. Разрешите доступ к камере в браузере.';
      actions.replaceChildren(btn('Закрыть', '', close));
    });
}

// ---------- Мои уроки ----------

function renderLessons(body) {
  const custom = getState().customLessons;
  body.append(
    h('p', {}, 'Составьте урок из своих слов и фраз — например, по теме недели. Он появится у всех учеников на этом устройстве.'),
    h('div', { class: 'rows' },
      custom.map((lesson) =>
        h('div', { class: 'row' },
          h('span', { class: 'row-pic' }, lesson.icon || '📘'),
          h('span', { class: 'row-text' }, lesson.title),
          h('span', { class: 'row-status' }, `слов: ${lesson.items.length}`),
          h('button', { class: 'btn small', onclick: () => go('teacher', { tab: 'lessons', editId: lesson.id }) }, 'Изменить'),
          h('button', {
            class: 'btn small',
            title: 'Удалить',
            onclick: () => {
              if (!confirm(`Удалить урок «${lesson.title}»?`)) return;
              removeCustomLesson(lesson.id);
              go('teacher', { tab: 'lessons' });
            },
          }, '🗑')))),
    !custom.length && h('p', { class: 'muted' }, 'Своих уроков пока нет.'),
    h('div', { class: 'actions left' }, h('button', { class: 'btn primary', onclick: () => go('teacher', { tab: 'lessons', editId: 'new' }) }, '＋ Новый урок')),
  );
}

// Одна строка в редакторе: «🍎 яблоко | яблака». Картинка и произношение — по желанию.
const LINE = /^(\p{Extended_Pictographic}[\p{Extended_Pictographic}️‍]*)?\s*(.*)$/u;

function parseLines(text) {
  const items = [];
  const seen = new Set();
  for (const raw of text.split('\n')) {
    const [left, say] = raw.split('|').map((s) => s.trim());
    const match = (left || '').match(LINE);
    const word = match ? match[2].trim() : '';
    if (!word) continue;
    const id = makeItem(word).id;
    if (seen.has(id)) continue; // одинаковые строки не повторяем
    seen.add(id);
    items.push({ text: word, pic: (match && match[1]) || null, say: say || null });
  }
  return items;
}

// Группы слов, которые на губах выглядят одинаково.
function lookalikes(items) {
  const groups = {};
  for (const it of items) (groups[visemeKey(it.say || it.text)] ||= []).push(it.text);
  return Object.values(groups).filter((g) => g.length > 1);
}

const MIN_ITEMS = 4;

function renderEditor(body, editId) {
  const existing = getState().customLessons.find((l) => l.id === editId) || null;
  const title = h('input', { class: 'input', type: 'text', maxLength: 30, placeholder: 'Название урока', value: existing ? existing.title : '' });
  const icon = h('input', { class: 'input icon-input', type: 'text', maxLength: 4, value: existing ? existing.icon : '📘', title: 'Значок урока' });
  const lines = h('textarea', {
    class: 'input lines',
    rows: 9,
    placeholder: '🍂 осень\n🍁 лист\n☔ дождь\nНадень куртку',
    value: existing ? existing.items.map((x) => `${x.pic ? x.pic + ' ' : ''}${x.text}${x.say ? ' | ' + x.say : ''}`).join('\n') : '',
  });
  const info = h('div', { class: 'muted' });
  const error = h('div', { class: 'msg bad' });

  function describe() {
    const items = parseLines(lines.value);
    const same = lookalikes(items);
    info.replaceChildren(
      `Слов и фраз: ${items.length}. `,
      same.length
        ? `На губах выглядят одинаково: ${same.map((g) => g.join(' = ')).join('; ')}. Это нормально — приложение не предложит их как варианты друг для друга.`
        : '',
    );
  }
  lines.addEventListener('input', describe);
  describe();

  function submit(e) {
    e.preventDefault();
    const items = parseLines(lines.value);
    if (!title.value.trim()) {
      error.textContent = 'Введите название урока';
      return title.focus();
    }
    if (items.length < MIN_ITEMS) {
      error.textContent = `Нужно хотя бы ${MIN_ITEMS} слова или фразы`;
      return lines.focus();
    }
    if (new Set(items.map((it) => visemeKey(it.say || it.text))).size < 2) {
      error.textContent = 'Все слова выглядят на губах одинаково. Добавьте хотя бы одно, которое выглядит иначе';
      return lines.focus();
    }
    saveCustomLesson({
      id: existing ? existing.id : 'c' + Date.now().toString(36),
      title: title.value.trim(),
      icon: icon.value.trim() || '📘',
      items,
    });
    go('teacher', { tab: 'lessons' });
  }

  body.append(
    h('form', { class: 'editor', onsubmit: submit },
      h('h2', {}, existing ? 'Изменить урок' : 'Новый урок'),
      h('div', { class: 'editor-head' }, icon, title),
      h('p', { class: 'muted' },
        'Каждое слово или фраза — с новой строки. В начале строки можно поставить картинку-эмодзи. ',
        'Если слово произносится не так, как пишется, добавьте произношение после черты: ', h('b', {}, 'вода | вада'), '.'),
      lines,
      info,
      error,
      h('div', { class: 'actions left' },
        h('button', { class: 'btn primary', type: 'submit' }, 'Сохранить урок'),
        h('button', { class: 'btn', type: 'button', onclick: () => go('teacher', { tab: 'lessons' }) }, 'Отмена'))),
  );
}

// ---------- Успехи ----------

const COLUMNS = [
  ['choice', 'Выбор'],
  ['same', 'Сравнение'],
  ['pairs', 'Пары'],
  ['write', 'Письмо'],
];

function renderProgress(body, profileId) {
  const state = getState();
  if (!state.profiles.length) {
    body.append(h('p', {}, 'Пока нет ни одного ученика.'));
    return;
  }
  const pid = state.profiles.some((p) => p.id === profileId) ? profileId : state.currentId || state.profiles[0].id;
  const profile = state.profiles.find((p) => p.id === pid);
  const progress = state.progress[pid] || { lessons: {}, items: {}, log: [] };

  const select = h('select', { class: 'select', onchange: (e) => go('teacher', { tab: 'progress', profileId: e.target.value }) },
    state.profiles.map((p) => h('option', { value: p.id }, `${p.avatar} ${p.name}`)));
  select.value = pid;

  const table = h(
    'table',
    { class: 'table' },
    h('thead', {}, h('tr', {}, ['Урок', ...COLUMNS.map((c) => c[1]), 'Зеркало', 'Занятий'].map((t) => h('th', {}, t)))),
    h('tbody', {}, allLessons().map((lesson) => {
      const rec = progress.lessons[lesson.id] || {};
      const sessions = progress.log.filter((x) => x.lesson === lesson.id).length;
      return h(
        'tr',
        {},
        h('td', {}, `${lesson.icon} ${lesson.title}`),
        COLUMNS.map(([game]) => h('td', { class: 'stars' }, rec[game] != null ? starsText(rec[game]) : '—')),
        h('td', {}, rec.mirror ? '✓' : '—'),
        h('td', {}, sessions || '—'),
      );
    })),
  );

  // Слова, в которых ученик ошибается чаще всего.
  const hard = Object.entries(progress.items)
    .filter(([, v]) => v.seen >= 2 && v.ok / v.seen < 0.8)
    .sort((a, b) => a[1].ok / a[1].seen - b[1].ok / b[1].seen)
    .slice(0, 10);

  body.append(
    select,
    h('p', { class: 'muted' }, `Всего занятий: ${progress.log.length}. Звёзды — лучший результат в упражнении.`),
    h('div', { class: 'table-wrap' }, table),
    h('h2', {}, 'Трудные слова'),
    hard.length
      ? h('div', { class: 'chips' }, hard.map(([id, v]) => {
          const it = itemById(id);
          return h('span', { class: 'chip' }, `${it ? it.text : id} — ${v.ok} из ${v.seen}`);
        }))
      : h('p', { class: 'muted' }, 'Пока мало данных: список появится после нескольких занятий.'),
    h('div', { class: 'danger-zone' },
      h('button', {
        class: 'btn small danger',
        onclick: () => {
          if (!confirm(`Удалить ученика «${profile.name}» и все его результаты?`)) return;
          removeProfile(pid);
          go('teacher', { tab: 'progress' });
        },
      }, `Удалить ученика «${profile.name}»`),
    ),
  );
}

// ---------- Настройки ----------

function renderSettings(body) {
  const settings = getState().settings;
  onLeave(stopSpeech);
  const voiceStatus = h('span', { class: 'muted', role: 'status' });
  const preview = h('button', { class: 'btn small', onclick: async () => {
    preview.disabled = true;
    voiceStatus.textContent = 'Проверка голоса…';
    const played = await testVoice(settings.speed);
    voiceStatus.textContent = played ? 'Проверка завершена.' : 'Не удалось воспроизвести звук.';
    preview.disabled = false;
  } }, '▶ Проверить голос');
  const option = (name, value, label) =>
    h('label', { class: 'option' },
      h('input', { type: 'radio', name, checked: settings[name] === value, onchange: () => { settings[name] = value; save(); } }),
      label);

  // PIN-код
  const pinInput = h('input', { class: 'input', type: 'text', inputMode: 'numeric', maxLength: 8, autocomplete: 'off', placeholder: 'Новый PIN: от 4 до 8 цифр' });
  const pinMsg = h('div', { class: 'msg left' });
  const pinState = h('p', {});
  const removeBtn = h('button', {
    class: 'btn small',
    type: 'button',
    onclick: () => {
      settings.pin = '';
      save();
      paintPin('PIN-код убран', 'ok');
    },
  }, 'Убрать PIN');
  function paintPin(text = '', cls = '') {
    pinState.textContent = settings.pin ? '🔒 PIN-код установлен. Раздел закрыт от учеников.' : '🔓 PIN-кода нет: раздел открыт для всех.';
    removeBtn.hidden = !settings.pin;
    pinMsg.className = 'msg left ' + cls;
    pinMsg.textContent = text;
  }
  const pinForm = h(
    'form',
    {
      class: 'options',
      onsubmit: (e) => {
        e.preventDefault();
        if (!/^\d{4,8}$/.test(pinInput.value)) return paintPin('PIN — это от 4 до 8 цифр', 'bad');
        settings.pin = pinInput.value;
        save();
        pinInput.value = '';
        paintPin('PIN-код сохранён', 'ok');
      },
    },
    pinInput,
    h('div', { class: 'actions left' }, h('button', { class: 'btn small primary', type: 'submit' }, 'Сохранить PIN'), removeBtn),
    pinMsg,
  );
  paintPin();

  body.append(
    h('h2', {}, 'Сложность: сколько вариантов ответа'),
    h('div', { class: 'options' },
      option('options', 2, '2 варианта — легко'),
      option('options', 3, '3 варианта'),
      option('options', 4, '4 варианта — обычно')),
    h('h2', {}, 'Темп показа'),
    h('div', { class: 'options' }, PACES.map((pace) => option('speed', pace.id, pace.icon + ' ' + pace.label))),
    h('h2', {}, 'Звук'),
    h('div', { class: 'options' },
      option('sound', true, '🔊 Со звуком — слухозрительно'),
      option('sound', false, '🔇 Без звука — только зрительно')),
    h('p', { class: 'muted' },
      'Встроенные уроки озвучены. Для новых слов педагога используется русский голос устройства или звук записанного видео.'),
    h('div', { class: 'actions left' }, preview, voiceStatus),
    canSpeak()
      ? h('p', { class: 'muted' }, 'Голоса устройства: ' + voiceNames().join(', '))
      : isNative() && h('button', { class: 'btn small', onclick: () => installVoices() }, 'Установить русский голос'),
    h('h2', {}, 'PIN-код педагога'),
    pinState,
    pinForm,
    h('p', { class: 'muted' }, 'Запишите PIN: восстановить его в прототипе нельзя. Это защита от случайного входа, а не от взлома.'),
    h('h2', {}, 'О прототипе'),
    h('p', { class: 'muted' }, 'Гласные произносит Skvorets. Использованы фрагменты записи ',
      h('a', { href: 'https://commons.wikimedia.org/wiki/File:Russian_alphabet.ogg', target: '_blank', rel: 'noopener' }, 'Russian alphabet'),
      ' с выровненной громкостью. Лицензия фрагментов — ',
      h('a', { href: 'https://creativecommons.org/licenses/by-sa/3.0/', target: '_blank', rel: 'noopener' }, 'CC BY-SA 3.0'), '.'),
    h('p', { class: 'muted' }, 'Все данные — ученики, результаты, уроки и видео — хранятся только на этом устройстве и никуда не отправляются.'),
  );
}
