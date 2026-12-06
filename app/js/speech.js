// Персонажи используют синтез речи браузера или Android и локальные записи курса.
// Движение губ начинается вместе с воспроизведением выбранного голоса.
import { Capacitor, registerPlugin } from '../vendor/capacitor-core.js';
import { articulationMs } from './visemes.js';
import { voiceClipUrl, hasPronunciationClip } from './data.js';
import { paceFor } from './pace.js';

const NATIVE = Capacitor.isNativePlatform();
const MALE_NAME = /pavel|павел|dmitr|дмитр|maxim|максим|yuri|юрий|male|муж/i;
const clean = (text) => text.toLowerCase().replace(/[^a-zа-яё0-9 ]/gi, '').trim();

// ---------- Двигатель браузера ----------

function browserEngine() {
  const synth = window.speechSynthesis || null;
  let voices = [];
  const load = () => (voices = synth ? synth.getVoices().filter((v) => /^ru/i.test(v.lang)) : []);
  if (synth) {
    load();
    if (synth.addEventListener) synth.addEventListener('voiceschanged', load);
  }
  let last = null; // держим ссылку: иначе браузер может «забыть» про фразу

  return {
    available() {
      if (synth && !voices.length) load();
      return voices.length > 0;
    },
    names: () => voices.map((v) => v.name),
    // Дедушке — мужской голос, остальным — женский (детям он подходит лучше, тон делаем выше).
    voiceKey(who) {
      const male = voices.find((v) => MALE_NAME.test(v.name));
      const female = voices.find((v) => !MALE_NAME.test(v.name));
      return ((who.male ? male : female) || voices[0]).name;
    },
    // Голоса Windows замедляются гораздо слабее, чем просит программа, — значения для них измерены.
    tempo(voiceKey) {
      return /microsoft/i.test(voiceKey)
        ? { normal: { rate: 0.6, ms: 104 }, slow: { rate: 0.2, ms: 166 }, extraSlow: { rate: 0.1, ms: 250 }, startDelay: 260 }
        : { normal: { rate: 0.8, ms: 100 }, slow: { rate: 0.5, ms: 160 }, extraSlow: { rate: 0.3, ms: 260 }, startDelay: 0 };
    },
    // Говорит фразу. on.start — голос зазвучал, on.word(index) — началось слово, on.end — закончил.
    speak(text, { voiceKey, rate, pitch }, on) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ru-RU';
      u.voice = voices.find((v) => v.name === voiceKey) || null;
      u.rate = rate;
      u.pitch = pitch;
      u.onstart = on.start;
      u.onboundary = (e) => e.name === 'word' && on.word(e.charIndex);
      u.onerror = on.error;
      u.onend = on.end;
      last = u;
      synth.speak(u);
    },
    stop() {
      if (synth && (synth.speaking || synth.pending)) synth.cancel();
    },
  };
}

// ---------- Двигатель Android ----------

function nativeEngine() {
  const tts = registerPlugin('TextToSpeech');
  let supported = true; // пока не узнали — считаем, что русский голос есть
  let voices = []; // русские голоса: { index, name }
  let current = null; // обработчики текущей фразы
  let serial = 0;

  function refreshVoices() {
    tts.isLanguageSupported({ lang: 'ru-RU' }).then((r) => (supported = !!r.supported)).catch(() => {});
    tts.getSupportedVoices().then(({ voices: all }) => {
      voices = all.map((v, index) => ({ index, name: v.name, lang: v.lang, local: v.localService }))
        .filter((v) => /^ru/i.test(v.lang) && v.local !== false);
    }).catch(() => {});
  }
  refreshVoices();
  // Движок может ещё запускаться при открытии приложения или получить голос в настройках Android.
  window.addEventListener('click', refreshVoices, { once: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshVoices(); });
  // Синтезатор Android сообщает, какой кусок текста он начал произносить.
  tts.addListener('onRangeStart', (info) => current && current.word(info.start)).catch(() => {});

  return {
    available: () => supported,
    names: () => (voices.length ? voices.map((v) => v.name) : ['голос Android']),
    voiceKey: () => (voices.length ? String(voices[0].index) : 'android'),
    // Синтезатор Android замедляется честно. Значения — оценка, дальше темп уточняется по ходу работы.
    tempo: () => ({ normal: { rate: 0.85, ms: 95 }, slow: { rate: 0.55, ms: 145 }, extraSlow: { rate: 0.32, ms: 245 }, startDelay: 0 }),
    speak(text, { voiceKey, rate, pitch }, on) {
      const my = ++serial;
      current = on;
      const options = { text, lang: 'ru-RU', rate, pitch, volume: 1 };
      if (voiceKey !== 'android') options.voice = Number(voiceKey);
      // Отдельного события «начал говорить» нет: считаем началом момент отправки фразы,
      // а губы запускаем по первому слову.
      on.start();
      tts
        .speak(options)
        .then(() => my === serial && on.end())
        .catch(() => my === serial && on.error());
    },
    stop() {
      serial++;
      current = null;
      tts.stop().catch(() => {});
    },
    openInstall: () => tts.openInstall(),
  };
}

const engine = NATIVE ? nativeEngine() : browserEngine();

export const canSpeak = () => engine.available();
export const voiceNames = () => (canSpeak() ? engine.names() : []);
export const isNative = () => NATIVE;
// Android: открыть установку голосовых данных (если русского голоса нет).
export const installVoices = () => engine.openInstall && engine.openInstall();

// ---------- Уточнение темпа ----------
// На фразах из нескольких слов голос сообщает, когда начал каждое слово.
// По этим отметкам считаем настоящий темп и запоминаем его для этого голоса.
const TEMPO_KEY = 'vizhu-slovo.voice-tempo';
let learned = {};
try {
  learned = JSON.parse(localStorage.getItem(TEMPO_KEY)) || {};
} catch {}

function learn(key, msPerChar) {
  if (!(msPerChar > 40 && msPerChar < 400)) return;
  learned[key] = learned[key] ? learned[key] * 0.6 + msPerChar * 0.4 : msPerChar;
  try {
    localStorage.setItem(TEMPO_KEY, JSON.stringify(learned));
  } catch {}
}

// ---------- Общее ----------

let active = null;

export function stopSpeech() {
  active?.abort();
}

// Сверяем начало движения губ с реальным началом воспроизведения записи.
async function playClip(url, pace, animate, signal) {
  const audio = new Audio(url);
  audio.defaultPlaybackRate = audio.playbackRate = pace.playback;
  audio.preservesPitch = true;
  let lips;
  let cancel;
  let startupTimer;
  const played = await new Promise((resolve) => {
    cancel = () => resolve(false);
    signal.addEventListener('abort', cancel, { once: true });
    startupTimer = setTimeout(cancel, 5000);
    audio.onplaying = () => {
      clearTimeout(startupTimer);
      if (!lips && Number.isFinite(audio.duration)) lips = animate(audio.duration * 1000 / pace.playback);
    };
    audio.onended = () => resolve(true);
    audio.onerror = cancel;
    audio.play().catch(cancel);
  });
  clearTimeout(startupTimer);
  signal.removeEventListener('abort', cancel);
  audio.onplaying = audio.onerror = audio.onended = null;
  audio.pause();
  return played && (await (lips || true));
}

function playSystem(text, who, pace, animate, signal) {
  const voiceKey = engine.voiceKey(who);
  const tempoSet = engine.tempo(voiceKey);
  const tempo = tempoSet[pace.id];
  const key = `${voiceKey}|${pace.id}`;
  const duration = Math.max(pace.minLipsMs, text.length * (learned[key] || tempo.ms) * 1.1);
  return new Promise((resolve) => {
    let settled = false;
    let lips;
    let firstWord;
    let lastWord;
    let startTimer;
    // Некоторые устройства перечисляют голос, но не начинают говорить.
    let deadline = setTimeout(() => finish(false), 1800);
    const cancel = () => finish(false);
    function finish(ok) {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      clearTimeout(startTimer);
      signal.removeEventListener('abort', cancel);
      if (!ok) engine.stop();
      resolve(ok);
    }
    const begin = () => {
      if (!settled && !lips) lips = animate(duration);
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      engine.speak(text, { voiceKey, rate: tempo.rate, pitch: who.pitch || 1 }, {
        start() {
          if (settled) return;
          clearTimeout(deadline);
          deadline = setTimeout(cancel, duration * 3 + 4000);
          startTimer = setTimeout(begin, NATIVE ? 600 : tempoSet.startDelay);
        },
        word(index) {
          if (settled) return;
          lastWord = { at: performance.now(), index };
          if (!firstWord) firstWord = lastWord;
          begin();
        },
        error: cancel,
        end() {
          if (settled) return;
          if (lastWord && lastWord.index > firstWord.index) {
            learn(key, (lastWord.at - firstWord.at) / (lastWord.index - firstWord.index));
          }
          begin();
          lips.then(finish);
        },
      });
    } catch {
      cancel();
    }
  });
}

// Без системного голоса встроенные слова звучат из локальных файлов.
// В самом медленном темпе запись позволяет точно выдержать половинную скорость.
export async function sayWithMouth(mouth, text, say, { speed = 'normal', stretch = 1, sound = true } = {}) {
  stopSpeech();
  const controller = new AbortController();
  active = controller;
  const { signal } = controller;
  signal.addEventListener('abort', () => mouth?.stop(), { once: true });
  const pace = paceFor(speed);
  const baseMs = articulationMs(say);
  const animate = (duration) => mouth && baseMs
    ? mouth.play(say, { speed: duration / baseMs, lead: 0 })
    : Promise.resolve(true);
  try {
    if (sound) {
      const url = voiceClipUrl(text);
      const fixedPronunciation = hasPronunciationClip(text);
      const preferClip = url && (fixedPronunciation || pace.id === 'extraSlow');
      if (preferClip && await playClip(url, pace, animate, signal)) return true;
      const trySystem = !fixedPronunciation && (canSpeak() || (NATIVE && !url));
      if (!signal.aborted && trySystem && await playSystem(clean(text), mouth?.character() || {}, pace, animate, signal)) return true;
      if (!signal.aborted && url && !preferClip && await playClip(url, pace, animate, signal)) return true;
    }
    if (!mouth || signal.aborted) return false;
    return await mouth.play(say, { speed: pace.animation, stretch });
  } finally {
    if (active === controller) active = null;
  }
}

export const testVoice = (speed) => sayWithMouth(null, 'Привет!', 'привет', { speed });
