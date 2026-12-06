// Камера, запись видео и хранилище видео на устройстве (IndexedDB).

const DB_NAME = 'vizhu-slovo';
const STORE = 'videos';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, action) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

// Видео педагога хранится по id слова.
export const putVideo = (id, blob) => withStore('readwrite', (s) => s.put(blob, id));
export const getVideo = (id) => withStore('readonly', (s) => s.get(id));
export const deleteVideo = (id) => withStore('readwrite', (s) => s.delete(id));
export const listVideoIds = () => withStore('readonly', (s) => s.getAllKeys());

// Включает фронтальную камеру. Если микрофон недоступен — пробует без звука.
export async function openCamera({ audio = false } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Камера не поддерживается');
  const video = { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } };
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio });
  } catch (e) {
    if (!audio) throw e;
    return navigator.mediaDevices.getUserMedia({ video, audio: false });
  }
}

export function closeCamera(stream) {
  if (stream) stream.getTracks().forEach((track) => track.stop());
}

export function hasAudioTrack(stream) {
  return Boolean(stream && stream.getAudioTracks && stream.getAudioTracks().length > 0);
}

// Записывает видео с камеры. stop() останавливает запись, done — обещание с готовым файлом.
export function recordStream(stream, maxMs = 8000) {
  const types = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'];
  const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t));
  let recorder;
  try {
    recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: 1_000_000,
      audioBitsPerSecond: 64_000,
    });
  } catch {
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  }
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const done = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
  });
  recorder.start();
  const stop = () => {
    clearTimeout(timer);
    if (recorder.state !== 'inactive') recorder.stop();
  };
  const timer = setTimeout(stop, maxMs);
  return { done, stop };
}
