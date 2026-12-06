// «Диктор»: показывает слово. Если педагог записал видео — играет видео,
// если нет — показывает нарисованного персонажа.
import { h, shuffle } from './ui.js';
import { createMouth, CHARACTERS } from './visemes.js';
import { getVideo } from './media.js';
import { getState, currentProfile } from './store.js';
import { sayWithMouth, stopSpeech } from './speech.js';
import { paceFor } from './pace.js';
import { PHOTO_ID, photoCharacterFor } from './photo.js';

const STRETCH = { sound: 2.2, syllable: 1.3 };
export const MIX = 'mix'; // режим «все по очереди»

export function createStimulus() {
  const mouth = createMouth();
  const nameTag = h('div', { class: 'stim-name' });
  const mouthBox = h('div', { class: 'stim-mouth' }, mouth.el, nameTag);
  const video = h('video', { class: 'stim-video', playsInline: true, hidden: true });
  const el = h('div', { class: 'stim' }, mouthBox, video);

  let token = 0; // растёт при каждом новом показе — старый показ понимает, что его прервали
  let url = null;
  let endVideo = null;
  let restartMouth = null;

  function applySettings() {
    const { speed, sound } = getState().settings;
    video.muted = !sound;
    video.defaultPlaybackRate = video.playbackRate = paceFor(speed).playback;
    if (restartMouth) restartMouth();
  }

  // Какой персонаж показывает. В режиме «все по очереди» n — номер раунда:
  // у каждого раунда свой диктор, порядок случайный.
  const order = shuffle(CHARACTERS.map((c) => c.id));
  function useSpeaker(n = 0) {
    const profile = currentProfile();
    const chosen = (profile && profile.speaker) || CHARACTERS[0].id;
    if (chosen === PHOTO_ID) {
      mouth.setCharacter(photoCharacterFor(profile) || CHARACTERS[0].id);
    } else {
      mouth.setCharacter(chosen === MIX ? order[n % order.length] : chosen);
    }
    nameTag.textContent = mouth.character().name;
  }

  function stop() {
    token++;
    stopSpeech();
    mouth.stop();
    video.pause();
    if (endVideo) endVideo();
  }

  // Возвращает true, если показ дошёл до конца, и false, если его прервали.
  async function play(item) {
    stop();
    const my = token;
    const blob = await getVideo(item.id).catch(() => null);
    if (my !== token) return false;

    if (blob) {
      mouthBox.hidden = true;
      video.hidden = false;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      video.src = url;
      applySettings();
      await new Promise((resolve) => {
        endVideo = resolve;
        video.onended = resolve;
        video.onerror = resolve;
        video.play().catch(resolve);
      });
      endVideo = null;
    } else {
      video.hidden = true;
      mouthBox.hidden = false;
      let changed;
      const restart = () => { changed = true; stopSpeech(); };
      restartMouth = restart;
      try {
        do {
          changed = false;
          await sayWithMouth(mouth, item.text, item.say, { ...getState().settings, stretch: STRETCH[item.kind] || 1 });
        } while (changed && my === token);
      } finally {
        if (restartMouth === restart) restartMouth = null;
      }
    }
    return my === token;
  }

  function destroy() {
    stop();
    if (url) URL.revokeObjectURL(url);
  }

  useSpeaker(0);
  return { el, play, stop, destroy, useSpeaker, applySettings };
}
