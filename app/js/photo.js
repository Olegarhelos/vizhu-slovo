// Фото-диктор: локальное фото ученика с калибруемым анимированным ртом.
import { h } from './ui.js';
import { onLeave } from './router.js';
import { createMouth } from './visemes.js';
import { getState, setProfilePhoto, clearProfilePhoto, setSpeaker } from './store.js';
import { openCamera, closeCamera, getCachedPhotoUrl, loadPhotoUrl, getPhotoBlob, putPhoto } from './media.js';
import { sayWithMouth, stopSpeech } from './speech.js';

export const PHOTO_ID = 'photo';

const VOICES = [
  { id: 'child', label: 'Детский', pitch: 1.35, male: false },
  { id: 'female', label: 'Женский', pitch: 1.05, male: false },
  { id: 'male', label: 'Мужской', pitch: 0.75, male: true },
];

export function photoCharacterFor(profile) {
  if (!profile || !profile.photo) return null;
  const p = profile.photo;
  return {
    id: PHOTO_ID,
    isPhoto: true,
    name: p.name || profile.name || 'Моё фото',
    mx: p.mx ?? 0.5,
    my: p.my ?? 0.72,
    scale: p.scale ?? 1,
    lips: p.lips || '#c95c6c',
    skin: p.skin || '#e8bfa0',
    pitch: p.pitch ?? 1.35,
    male: !!p.male,
    photoUrl: getCachedPhotoUrl(profile.id),
    loadUrl: () => loadPhotoUrl(profile.id),
  };
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const toHex = (r, g, b) =>
  '#' + [r, g, b].map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0')).join('');

function cropToSquareCanvas(source, size = 512, mirror = false) {
  const sw = source.videoWidth || source.naturalWidth || size;
  const sh = source.videoHeight || source.naturalHeight || size;
  const side = Math.min(sw, sh);
  const sx = (sw - side) / 2;
  const sy = (sh - side) / 2;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.save();
  if (mirror) {
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
  ctx.restore();
  return canvas;
}

function sampleAvg(ctx, size, cx, cy, radius = 4) {
  const x0 = clamp(Math.round(cx - radius), 0, size - 1);
  const y0 = clamp(Math.round(cy - radius), 0, size - 1);
  const x1 = clamp(Math.round(cx + radius), 0, size - 1);
  const y1 = clamp(Math.round(cy + radius), 0, size - 1);
  const w = Math.max(1, x1 - x0 + 1);
  const h = Math.max(1, y1 - y0 + 1);
  const data = ctx.getImageData(x0, y0, w, h).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n++;
  }
  return n ? [r / n, g / n, b / n] : [200, 140, 130];
}

function sampleColors(canvas, mx, my, scale) {
  const size = canvas.width;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const x = mx * size;
  const y = my * size;
  const k = scale * (size / 200);

  let [lr, lg, lb] = sampleAvg(ctx, size, x, y, 5);
  const luma = 0.299 * lr + 0.587 * lg + 0.114 * lb;
  if (luma < 90) {
    lr = lr * 0.65 + 200 * 0.35;
    lg = lg * 0.65 + 90 * 0.35;
    lb = lb * 0.65 + 106 * 0.35;
  }

  const pts = [
    sampleAvg(ctx, size, x, y - 24 * k, 4),
    sampleAvg(ctx, size, x, y + 24 * k, 4),
    sampleAvg(ctx, size, x - 34 * k, y, 4),
    sampleAvg(ctx, size, x + 34 * k, y, 4),
  ];
  const sr = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const sg = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const sb = pts.reduce((s, p) => s + p[2], 0) / pts.length;

  return {
    lips: toHex(lr, lg, lb),
    skin: toHex(sr, sg, sb),
  };
}

function canvasToJpegBlob(canvas, quality = 0.85) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Не удалось сохранить фото'))),
      'image/jpeg',
      quality,
    );
  });
}

function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось прочитать изображение'));
    };
    img.src = url;
  });
}

/**
 * Открывает мастер создания или настройки фото-диктора для выбранного ученика.
 */
export function openPhotoEditor(profile, onSaved) {
  if (!profile) return;
  const existing = profile.photo || null;
  let stream = null;
  let closed = false;
  let tempUrls = [];
  let canvas = null;
  let activeMouth = null;

  const draft = {
    name: (existing && existing.name) || profile.name || 'Моё фото',
    mx: existing ? (existing.mx ?? 0.5) : 0.5,
    my: existing ? (existing.my ?? 0.72) : 0.72,
    scale: existing ? (existing.scale ?? 1) : 1,
    lips: (existing && existing.lips) || '#c95c6c',
    skin: (existing && existing.skin) || '#e8bfa0',
    pitch: existing ? (existing.pitch ?? 1.35) : 1.35,
    male: existing ? !!existing.male : false,
  };

  const titleEl = h('h2', {}, 'Своё фото');
  const body = h('div');
  const overlay = h('div', { class: 'overlay' }, h('div', { class: 'dialog' }, titleEl, body));
  document.body.append(overlay);

  function stopCam() {
    closeCamera(stream);
    stream = null;
  }

  function revokeTemps() {
    for (const u of tempUrls) URL.revokeObjectURL(u);
    tempUrls = [];
  }

  function close() {
    if (closed) return;
    closed = true;
    stopSpeech();
    if (activeMouth) activeMouth.stop();
    stopCam();
    revokeTemps();
    overlay.remove();
  }
  onLeave(close);

  function renderCapture() {
    stopSpeech();
    if (activeMouth) activeMouth.stop();
    activeMouth = null;
    titleEl.textContent = '📸 Своё фото';

    const video = h('video', { class: 'cam', autoplay: true, playsInline: true, muted: true });
    const guide = h('div', { class: 'face-guide' });
    const status = h('div', { class: 'msg' }, 'Включаю камеру…');
    const snapBtn = h('button', {
      class: 'btn primary',
      disabled: true,
      onclick: () => {
        if (!video.videoWidth) return;
        canvas = cropToSquareCanvas(video, 512, true);
        const colors = sampleColors(canvas, draft.mx, draft.my, draft.scale);
        draft.lips = colors.lips;
        draft.skin = colors.skin;
        stopCam();
        renderCalibrate();
      },
    }, '📸 Сделать фото');

    const fileInput = h('input', { type: 'file', accept: 'image/*', hidden: true });
    fileInput.onchange = async () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      try {
        const img = await loadImageFromBlob(file);
        if (closed) return;
        canvas = cropToSquareCanvas(img, 512, false);
        const colors = sampleColors(canvas, draft.mx, draft.my, draft.scale);
        draft.lips = colors.lips;
        draft.skin = colors.skin;
        stopCam();
        renderCalibrate();
      } catch {
        status.className = 'msg bad';
        status.textContent = 'Не удалось открыть выбранное фото.';
      }
    };

    const galleryBtn = h('button', { class: 'btn', onclick: () => fileInput.click() }, '🖼️ Из галереи');
    const cancelBtn = h('button', { class: 'btn', onclick: close }, 'Отмена');

    body.replaceChildren(
      h('p', { class: 'muted' }, 'Расположите лицо по центру овала с закрытым ртом и ровным светом.'),
      h('div', { class: 'recbox' }, video, guide),
      status,
      fileInput,
      h('div', { class: 'actions' }, snapBtn, galleryBtn, cancelBtn),
    );

    openCamera({ audio: false })
      .then((s) => {
        if (closed) return closeCamera(s);
        stream = s;
        video.srcObject = s;
        const enableSnap = () => {
          if (video.videoWidth > 0) snapBtn.disabled = false;
        };
        video.addEventListener('loadedmetadata', enableSnap, { once: true });
        video.play().then(enableSnap).catch(() => {});
        status.className = 'msg';
        status.textContent = 'Нажмите «Сделать фото» или выберите снимок из галереи.';
      })
      .catch(() => {
        status.className = 'msg';
        status.textContent = 'Камера недоступна — выберите фото из галереи.';
      });
  }

  async function renderCalibrate() {
    stopCam();
    titleEl.textContent = '👄 Настройка рта';

    const previewBlob = await canvasToJpegBlob(canvas, 0.9);
    if (closed) return;
    const previewUrl = URL.createObjectURL(previewBlob);
    tempUrls.push(previewUrl);

    const mouth = createMouth({
      id: PHOTO_ID,
      isPhoto: true,
      name: draft.name,
      mx: draft.mx,
      my: draft.my,
      scale: draft.scale,
      lips: draft.lips,
      skin: draft.skin,
      pitch: draft.pitch,
      male: draft.male,
      photoUrl: previewUrl,
    });
    activeMouth = mouth;

    const stage = h('div', { class: 'photo-stage' }, mouth.el);
    let dragging = false;

    function moveMouth(e) {
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      draft.mx = clamp((e.clientX - rect.left) / rect.width, 0.15, 0.85);
      draft.my = clamp((e.clientY - rect.top) / rect.height, 0.2, 0.9);
      const colors = sampleColors(canvas, draft.mx, draft.my, draft.scale);
      draft.lips = colors.lips;
      draft.skin = colors.skin;
      mouth.setPhotoPose({ mx: draft.mx, my: draft.my, lips: draft.lips, skin: draft.skin });
    }

    stage.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true;
      if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId);
      moveMouth(e);
    });
    stage.addEventListener('pointermove', (e) => {
      if (dragging) moveMouth(e);
    });
    const endDrag = () => {
      dragging = false;
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    const sizeInput = h('input', {
      type: 'range',
      min: 0.55,
      max: 1.6,
      step: 0.05,
      value: String(draft.scale),
      oninput: () => {
        draft.scale = Number(sizeInput.value);
        const colors = sampleColors(canvas, draft.mx, draft.my, draft.scale);
        draft.lips = colors.lips;
        draft.skin = colors.skin;
        mouth.setPhotoPose({ scale: draft.scale, lips: draft.lips, skin: draft.skin });
      },
    });

    const nameInput = h('input', {
      class: 'input',
      type: 'text',
      maxLength: 20,
      placeholder: 'Имя диктора',
      value: draft.name,
      oninput: () => {
        draft.name = nameInput.value;
      },
    });

    const voiceButtons = VOICES.map((v) => {
      const active = draft.male === v.male && Math.abs(draft.pitch - v.pitch) < 0.2;
      const btn = h('button', {
        type: 'button',
        class: 'btn small' + (active ? ' primary' : ''),
        onclick: () => {
          draft.pitch = v.pitch;
          draft.male = v.male;
          mouth.setPhotoPose({ pitch: v.pitch, male: v.male });
          voiceButtons.forEach((b) => b.classList.toggle('primary', b === btn));
        },
      }, v.label);
      return btn;
    });

    const msg = h('div', { class: 'msg' }, 'Коснитесь или перетащите рот на губы на фото.');

    const testBtn = h('button', {
      type: 'button',
      class: 'btn',
      onclick: async () => {
        stopSpeech();
        await sayWithMouth(mouth, 'Привет!', 'привет', getState().settings);
      },
    }, '▶ Проверить');

    const saveBtn = h('button', {
      type: 'button',
      class: 'btn primary',
      onclick: async () => {
        saveBtn.disabled = true;
        try {
          const finalBlob = await canvasToJpegBlob(canvas, 0.85);
          await putPhoto(profile.id, finalBlob);
          setProfilePhoto({
            name: (nameInput.value || '').trim() || profile.name || 'Моё фото',
            mx: Number(draft.mx.toFixed(4)),
            my: Number(draft.my.toFixed(4)),
            scale: Number(draft.scale.toFixed(2)),
            lips: draft.lips,
            skin: draft.skin,
            pitch: draft.pitch,
            male: draft.male,
          });
          setSpeaker(PHOTO_ID);
          close();
          if (onSaved) onSaved();
        } catch (e) {
          saveBtn.disabled = false;
          msg.className = 'msg bad';
          msg.textContent = e?.message || 'Не удалось сохранить фото';
        }
      },
    }, '✅ Сохранить');

    const retakeBtn = h('button', { type: 'button', class: 'btn', onclick: renderCapture }, '↺ Другое фото');
    const removeBtn = existing && h('button', {
      type: 'button',
      class: 'btn danger',
      onclick: () => {
        if (!confirm('Удалить своё фото?')) return;
        clearProfilePhoto();
        close();
        if (onSaved) onSaved();
      },
    }, '🗑 Удалить');
    const cancelBtn = h('button', { type: 'button', class: 'btn', onclick: close }, 'Отмена');

    body.replaceChildren(
      h('p', { class: 'muted' }, 'Перетащите рот прямо на губы и подберите размер.'),
      stage,
      msg,
      h('div', { class: 'calib-row' }, h('label', {}, 'Размер рта'), sizeInput),
      h('div', { class: 'calib-row' }, nameInput),
      h('div', { class: 'calib-voices' }, voiceButtons),
      h('div', { class: 'actions' }, testBtn, saveBtn, retakeBtn, removeBtn, cancelBtn),
    );
  }

  if (existing) {
    getPhotoBlob(profile.id)
      .then((blob) => (blob ? loadImageFromBlob(blob) : Promise.reject(new Error('missing'))))
      .then((img) => {
        if (closed) return;
        canvas = cropToSquareCanvas(img, 512, false);
        renderCalibrate();
      })
      .catch(() => {
        if (!closed) renderCapture();
      });
  } else {
    renderCapture();
  }
}
