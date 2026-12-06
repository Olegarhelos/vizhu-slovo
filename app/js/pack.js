// Экспорт и импорт пакета записей (.zip) для обмена между телефонами и передачи в проект.
import { Capacitor, registerPlugin } from '../vendor/capacitor-core.js';
import { getVideo, putVideo, listVideoIds } from './media.js';
import { getState, saveCustomLesson, getVideoNote, setVideoNote } from './store.js';
import { itemById, makeItem } from './data.js';
import { createZip, readZip } from './zip.js';

const Filesystem = registerPlugin('Filesystem');
const Share = registerPlugin('Share');

export const APP_PACK_VERSION = 1;
export const APP_VERSION = '0.1.4';

const CYR_MAP = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

export function slug(text) {
  let out = '';
  for (const ch of String(text || '').toLowerCase()) {
    if (ch in CYR_MAP) out += CYR_MAP[ch];
    else if (/[a-z0-9]/.test(ch)) out += ch;
    else if (ch === ' ' || ch === '-' || ch === '_') out += '-';
  }
  out = out.replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return out || 'item';
}

function extForMime(mime) {
  return /mp4/i.test(mime || '') ? 'mp4' : 'webm';
}

function mimeForName(name) {
  return /\.mp4$/i.test(name || '') ? 'video/mp4' : 'video/webm';
}

function dateStamp(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function bytesToBase64(bytes) {
  let binary = '';
  const step = 8192;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    let chunk = '';
    for (let j = 0; j < slice.length; j++) chunk += String.fromCharCode(slice[j]);
    binary += chunk;
  }
  return btoa(binary);
}

/**
 * Собирает .zip-пакет из выбранных itemIds.
 */
export async function buildPack({ itemIds, scope = 'all', lesson = null }) {
  const uniqueIds = [...new Set(itemIds || [])];
  const idSet = new Set(uniqueIds);
  const usedNames = new Set();
  const videoEntries = [];
  const videos = [];
  const notes = {};

  for (const id of uniqueIds) {
    const note = getVideoNote(id);
    if (note) notes[id] = note;

    const blob = await getVideo(id).catch(() => null);
    if (!blob) continue;

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const ext = extForMime(blob.type);
    const base = slug(id);
    let file = `videos/${base}.${ext}`;
    let n = 2;
    while (usedNames.has(file)) {
      file = `videos/${base}-${n++}.${ext}`;
    }
    usedNames.add(file);

    const meta = itemById(id);
    videos.push({
      id,
      text: meta ? meta.text : id,
      say: meta ? meta.say : id,
      kind: meta ? meta.kind : (id.includes(' ') ? 'phrase' : 'word'),
      file,
      mimeType: blob.type || mimeForName(file),
      size: bytes.byteLength,
      note: note || '',
    });
    videoEntries.push({ name: file, data: bytes });
  }

  const allCustom = getState().customLessons || [];
  let customLessons = [];
  if (scope === 'all') {
    customLessons = allCustom;
  } else if (lesson && lesson.custom) {
    const found = allCustom.find((c) => c.id === lesson.id);
    if (found) customLessons = [found];
  } else {
    customLessons = allCustom.filter((c) =>
      Array.isArray(c.items) && c.items.some((it) => idSet.has(makeItem(it.text).id)),
    );
  }

  const manifest = {
    format: 'vizhu-slovo-pack',
    version: APP_PACK_VERSION,
    appVersion: APP_VERSION,
    createdAt: new Date().toISOString(),
    scope,
    lessonId: lesson ? lesson.id : null,
    lessonTitle: lesson ? lesson.title : null,
    customLessons,
    videos,
    notes,
  };

  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
  const blob = createZip([{ name: 'manifest.json', data: manifestBytes }, ...videoEntries]);

  let tag = 'all';
  if (scope === 'item' && uniqueIds[0]) tag = slug(uniqueIds[0]);
  else if (lesson && lesson.id) tag = slug(lesson.id);

  const filename = `vizhu-slovo-${tag}-${dateStamp()}.zip`;
  return {
    blob,
    filename,
    videoCount: videos.length,
    customLessonCount: customLessons.length,
  };
}

async function cleanupExportsCache() {
  try {
    const { files } = await Filesystem.readdir({ path: 'exports', directory: 'CACHE' });
    for (const f of files || []) {
      if (f.type === 'file') {
        await Filesystem.deleteFile({ path: `exports/${f.name}`, directory: 'CACHE' }).catch(() => {});
      }
    }
  } catch {
    // Папка может ещё не существовать — это нормально.
  }
}

/**
 * Отправляет готовый .zip через меню «Поделиться» Android или браузера (с откатом на скачивание).
 */
export async function sharePack(blob, filename, title = 'Записи «Вижу слово»') {
  if (Capacitor.isNativePlatform()) {
    await cleanupExportsCache();
    const path = `exports/${filename}`;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const CHUNK = 1_572_864; // 1.5 МБ, кратно 3 для чистого Base64 без выравнивания между чанками

    for (let offset = 0; offset < bytes.length; offset += CHUNK) {
      const slice = bytes.subarray(offset, Math.min(bytes.length, offset + CHUNK));
      const data = bytesToBase64(slice);
      if (offset === 0) {
        await Filesystem.writeFile({ path, directory: 'CACHE', data, recursive: true });
      } else {
        await Filesystem.appendFile({ path, directory: 'CACHE', data });
      }
    }

    const { uri } = await Filesystem.getUri({ path, directory: 'CACHE' });
    try {
      await Share.share({
        title,
        text: title,
        files: [uri],
        dialogTitle: 'Отправить записи',
      });
      return { shared: true, canceled: false };
    } catch (err) {
      if (err && /cancel/i.test(err.message || '')) {
        return { shared: false, canceled: true };
      }
      throw err;
    }
  }

  // Веб-фолбэк: Web Share API с файлами или обычное скачивание.
  try {
    const file = new File([blob], filename, { type: 'application/zip' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ title, files: [file] });
      return { shared: true, canceled: false };
    }
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { shared: false, canceled: true };
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return { shared: true, downloaded: true };
}

function findEntry(entries, relPath) {
  if (entries.has(relPath)) return entries.get(relPath);
  const norm = relPath.replace(/\\/g, '/');
  const suffix = '/' + norm;
  for (const [name, data] of entries) {
    const k = name.replace(/\\/g, '/');
    if (k === norm || k.endsWith(suffix)) return data;
  }
  return null;
}

/**
 * Читает .zip-пакет и проверяет его содержимое до сохранения.
 */
export async function inspectPack(file) {
  const entries = await readZip(file);
  const manifestBytes = findEntry(entries, 'manifest.json');
  if (!manifestBytes) {
    throw new Error('В архиве не найден файл manifest.json');
  }

  let manifest;
  try {
    manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
  } catch {
    throw new Error('Повреждённый manifest.json в архиве');
  }

  if (!manifest || manifest.format !== 'vizhu-slovo-pack' || !Array.isArray(manifest.videos)) {
    throw new Error('Этот архив не является пакетом записей «Вижу слово»');
  }

  const existing = new Set(await listVideoIds().catch(() => []));
  const overwriteCount = manifest.videos.filter((v) => v && v.id && existing.has(v.id)).length;

  return {
    manifest,
    entries,
    totalVideos: manifest.videos.length,
    overwriteCount,
    customLessonsCount: Array.isArray(manifest.customLessons) ? manifest.customLessons.length : 0,
  };
}

/**
 * Сохраняет видео, заметки и уроки педагога из проверенного пакета.
 */
export async function applyPack({ manifest, entries }) {
  let lessonsImported = 0;
  for (const lesson of manifest.customLessons || []) {
    if (!lesson || typeof lesson.id !== 'string' || typeof lesson.title !== 'string' || !Array.isArray(lesson.items)) {
      continue;
    }
    saveCustomLesson({
      id: lesson.id,
      title: lesson.title,
      icon: lesson.icon || '📘',
      items: lesson.items.map((x) => ({
        text: String(x.text || ''),
        pic: x.pic || null,
        say: x.say || null,
      })).filter((x) => x.text),
    });
    lessonsImported++;
  }

  let videosImported = 0;
  const notedIds = new Set();

  for (const v of manifest.videos || []) {
    if (!v || !v.id || !v.file) continue;
    const bytes = findEntry(entries, v.file);
    if (!bytes) continue;
    const blob = new Blob([bytes], { type: v.mimeType || mimeForName(v.file) });
    await putVideo(v.id, blob);
    videosImported++;
    if (typeof v.note === 'string' && v.note.trim()) {
      setVideoNote(v.id, v.note);
      notedIds.add(v.id);
    }
  }

  for (const [id, note] of Object.entries(manifest.notes || {})) {
    if (typeof note === 'string' && note.trim() && !notedIds.has(id)) {
      setVideoNote(id, note);
      notedIds.add(id);
    }
  }

  return {
    videosImported,
    lessonsImported,
    notesImported: notedIds.size,
  };
}
