// Нарисованный рот. Показывает слово, пока педагог не записал настоящее видео.
//
// Визема — это то, как звук ВЫГЛЯДИТ на губах. Звуки П, Б, М выглядят одинаково,
// поэтому у них одна визема. Группы ниже — рабочий вариант, его нужно сверить с сурдопедагогом.

const SVG_NS = 'http://www.w3.org/2000/svg';

// Форма рта для каждой виземы:
// w — полуширина рта, h — насколько рот открыт, lip — толщина губ,
// tt / tb — видны верхние / нижние зубы (0..1), tg — виден язык (0..1),
// tgUp — язык поднят к верхним зубам (0..1), bite — верхние зубы касаются нижней губы.
// lift — подъём уголков в долях раскрытия, round — скругление уголков,
// purse — насколько верхняя губа выступает над просветом рта.
function pose(w, h, lip, { tt = 0, tb = 0, tg = 0, tgUp = 0, bite = 0, lift = 0, round = 1, purse = 0 } = {}) {
  return { w, h, lip, tt, tb, tg, tgUp, bite, lift, round, purse };
}

const SHAPES = {
  rest: pose(30, 0.5, 4, { round: 0.25 }),
  A: pose(23, 18, 4),
  O: pose(14, 13, 5.8, { purse: 0.08 }),
  U: pose(8, 6, 8.5, { round: 0.70, lift: 0.45, purse: 0.90 }),
  I: pose(32, 5.2, 2.8, { lift: 1.25, round: 0.05, tt: 0.95 }),
  Y: pose(22, 7.4, 3.4, { lift: 0.65, round: 0.24, tt: 0.80, tb: 0.73 }),
  E: pose(24, 11, 3.8, { lift: 0.72, round: 0.20, tt: 0.49, tb: 0.64 }),
  J: pose(42, 5, 7, { tt: 0.8, tb: 0.4 }),
  PBM: pose(33, 0, 5.5),
  FV: pose(34, 5, 8, { tt: 1, bite: 1 }),
  TDN: pose(35, 7, 8, { tt: 0.5, tg: 0.9, tgUp: 1 }),
  L: pose(35, 11, 8, { tt: 0.35, tg: 1, tgUp: 1 }),
  SZ: pose(41, 4.5, 7, { tt: 0.95, tb: 0.85 }),
  SH: pose(23, 9, 13, { tt: 0.8, tb: 0.8 }),
  KGH: pose(34, 9, 9, { tt: 0.3, tg: 0.5 }),
  R: pose(32, 9, 9, { tt: 0.3, tg: 0.7, tgUp: 0.7 }),
};

// Какая буква — какая визема.
const LETTERS = {
  а: 'A', о: 'O', у: 'U', и: 'I', э: 'E', ы: 'Y', й: 'J',
  п: 'PBM', б: 'PBM', м: 'PBM',
  ф: 'FV', в: 'FV',
  т: 'TDN', д: 'TDN', н: 'TDN',
  л: 'L',
  с: 'SZ', з: 'SZ', ц: 'SZ',
  ш: 'SH', ж: 'SH', ч: 'SH', щ: 'SH',
  к: 'KGH', г: 'KGH', х: 'KGH',
  р: 'R',
};
// Я, Е, Ё, Ю в начале слова и после гласной — это Й + гласный.
const IOTATED = { я: 'A', е: 'E', ё: 'O', ю: 'U' };
const VOWELS = 'аоуиэыяеёю';

// Сколько миллисекунд длится каждая визема при обычном темпе.
const DURATION = { A: 280, O: 280, U: 280, I: 260, E: 270, Y: 260, J: 110, PBM: 190, _: 260 };
const DEFAULT_DURATION = 160;

// Превращает текст в цепочку визем. «_» — пауза между словами.
export function toVisemes(text) {
  const out = [];
  let prev = ' ';
  for (const ch of text.toLowerCase()) {
    if (ch === ' ' || ch === '-') {
      if (out.length && out[out.length - 1] !== '_') out.push('_');
      prev = ' ';
    } else if (LETTERS[ch]) {
      out.push(LETTERS[ch]);
      prev = ch;
    } else if (IOTATED[ch]) {
      if (prev === ' ' || prev === 'ь' || prev === 'ъ' || VOWELS.includes(prev)) out.push('J');
      out.push(IOTATED[ch]);
      prev = ch;
    } else if (ch === 'ь' || ch === 'ъ') {
      prev = ch;
    }
  }
  while (out[out.length - 1] === '_') out.pop();
  return out;
}

// Сколько миллисекунд персонаж произносит текст (без пауз до и после).
export function articulationMs(text, { speed = 1, stretch = 1 } = {}) {
  return toVisemes(text).reduce((sum, code) => sum + (DURATION[code] || DEFAULT_DURATION) * speed * stretch, 0);
}

// «Зрительный рисунок» слова. У слов «мама» и «папа» он одинаковый —
// такие слова нельзя предлагать как варианты ответа друг для друга.
export function visemeKey(text) {
  return toVisemes(text).filter((v) => v !== '_').join('-');
}

function svg(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

const lerp = (a, b, p) => a + (b - a) * p;
const smooth = (p) => p * p * (3 - 2 * p);

const VOWEL_CODES = new Set(['A', 'O', 'U', 'I', 'E', 'Y', 'J']);

// Форма рта для виземы с учётом соседей: перед О и У губы округляются заранее,
// ещё на согласном («су», «шу», «ло») — так говорят живые люди.
function shapeAt(codes, i) {
  const code = codes[i];
  if (code === '_') return SHAPES.rest;
  const base = SHAPES[code];
  const next = codes[i + 1];
  if (VOWEL_CODES.has(code) || (next !== 'O' && next !== 'U')) return base;
  const vowel = SHAPES[next];
  return { ...base, w: lerp(base.w, vowel.w + 8, 0.55), lip: lerp(base.lip, vowel.lip, 0.6) };
}

// ---------- Персонажи ----------
// Дикторы отличаются лицом, причёской и губами: mw — ширина рта, lip — толщина губ,
// pitch — высота голоса при озвучке (1 — обычная), male — мужской голос.
// Разные лица нужны, чтобы ученик привыкал читать с губ у разных людей.
export const CHARACTERS = [
  { id: 'masha', name: 'Маша', skin: '#ffd9b5', cheek: '#ffb3a1', lips: '#d9566c', hair: '#6b4632', eye: '#2b2b33', mw: 1, lip: 1, pitch: 1.45 },
  { id: 'dima', name: 'Дима', skin: '#f7caa2', cheek: '#f5a68f', lips: '#c96f73', hair: '#d8a23c', eye: '#3a2a1a', mw: 0.95, lip: 0.85, pitch: 1.25 },
  { id: 'alina', name: 'Алина', skin: '#c68e5f', cheek: '#b56f52', lips: '#a8405a', hair: '#221c1c', eye: '#1a1414', mw: 1, lip: 1.1, pitch: 1.6 },
  { id: 'anna', name: 'Анна Сергеевна', skin: '#fbd5ba', cheek: '#f7a99b', lips: '#c22f4b', hair: '#b4522b', eye: '#2f3b2f', mw: 1.05, lip: 1.05, pitch: 1 },
  { id: 'ivan', name: 'Дедушка Иван', skin: '#f1c6a2', cheek: '#e79f8c', lips: '#b9686b', hair: '#cfcfd4', eye: '#2b2b33', mw: 1, lip: 0.8, pitch: 0.75, male: true },
];
export const characterById = (id) => CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];

function resolveCharacter(idOrConfig) {
  if (idOrConfig && typeof idOrConfig === 'object' && idOrConfig.isPhoto) {
    return {
      id: 'photo',
      isPhoto: true,
      name: 'Моё фото',
      mx: 0.5,
      my: 0.72,
      scale: 1,
      lips: '#c95c6c',
      skin: '#e8bfa0',
      mw: 1,
      lip: 1,
      pitch: 1.35,
      male: false,
      photoUrl: null,
      loadUrl: null,
      ...idOrConfig,
    };
  }
  return characterById(idOrConfig);
}

const path = (d, fill, extra = {}) => svg('path', { d, fill, ...extra });
const line = (d, stroke, width) => svg('path', { d, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round' });

// Причёска и детали лица каждого персонажа:
// back — позади головы, front — поверх лба, top — поверх всего лица (очки, усы).
const DECOR = {
  masha: (c) => ({
    back: [svg('ellipse', { cx: 120, cy: 104, rx: 90, ry: 92, fill: c.hair })],
    front: [path('M38 118 Q46 30 120 30 Q194 30 202 118 Q168 66 120 68 Q72 66 38 118Z', c.hair)],
  }),
  dima: (c) => ({
    back: [svg('ellipse', { cx: 120, cy: 98, rx: 84, ry: 78, fill: c.hair })],
    front: [
      path('M42 104 Q48 28 120 28 Q192 28 198 104 Q184 72 152 62 Q124 82 98 60 Q64 68 42 104Z', c.hair),
      // веснушки
      ...[[60, 141], [71, 147], [59, 153], [169, 147], [180, 141], [181, 153]].map(([cx, cy]) => svg('circle', { cx, cy, r: 1.8, fill: '#c98a5a' })),
    ],
  }),
  alina: (c) => ({
    back: [
      svg('circle', { cx: 40, cy: 80, r: 27, fill: c.hair }), // два пучка
      svg('circle', { cx: 200, cy: 80, r: 27, fill: c.hair }),
      svg('ellipse', { cx: 120, cy: 100, rx: 86, ry: 86, fill: c.hair }),
    ],
    front: [path('M40 112 Q44 28 120 28 Q196 28 200 112 L198 98 Q160 86 120 86 Q80 86 42 98Z', c.hair)],
  }),
  anna: (c) => ({
    back: [
      svg('ellipse', { cx: 120, cy: 104, rx: 92, ry: 92, fill: c.hair }),
      path('M30 100 Q22 200 48 252 L86 252 Q56 190 56 110Z', c.hair), // длинные волосы по бокам
      path('M210 100 Q218 200 192 252 L154 252 Q184 190 184 110Z', c.hair),
    ],
    front: [path('M38 122 Q40 28 120 28 Q200 28 202 122 Q192 72 132 58 Q82 64 38 122Z', c.hair)],
    top: [
      svg('circle', { cx: 88, cy: 116, r: 18, fill: 'rgba(255,255,255,0.18)', stroke: '#5a3a2a', 'stroke-width': 3 }), // очки
      svg('circle', { cx: 152, cy: 116, r: 18, fill: 'rgba(255,255,255,0.18)', stroke: '#5a3a2a', 'stroke-width': 3 }),
      line('M106 114 Q120 108 134 114', '#5a3a2a', 3),
    ],
  }),
  ivan: (c) => ({
    back: [
      svg('ellipse', { cx: 42, cy: 124, rx: 15, ry: 36, fill: c.hair }), // седые виски, макушка лысая
      svg('ellipse', { cx: 198, cy: 124, rx: 15, ry: 36, fill: c.hair }),
    ],
    front: [
      line('M92 80 Q120 74 148 80', '#dcab84', 2), // морщины на лбу
      line('M98 68 Q120 63 142 68', '#dcab84', 2),
      line('M73 101 Q88 92 103 101', c.hair, 5), // брови
      line('M137 101 Q152 92 167 101', c.hair, 5),
    ],
    // Усы прикрывают верхнюю губу — как в жизни, читать с губ чуть труднее.
    moustache: path('M80 167 Q100 150 120 161 Q140 150 160 167 Q138 173 120 166 Q102 173 80 167Z', '#dadade'),
  }),
};

let clipCounter = 0;

// У всех положений одинаковые узлы: уголки, изгиб верхней губы и середина нижней.
// Это даёт непрерывный контур и при переходе от улыбки к вытянутым губам.
function lipContour(w, top, bottom, corner, round, notch) {
  const upperSide = lerp(corner, top, 0.55 * round);
  const lowerSide = lerp(corner, bottom, 0.55 * round);
  return `M ${-w} ${corner}
    C ${-w} ${upperSide} ${-0.62 * w} ${top} ${-0.28 * w} ${top}
    C ${-0.14 * w} ${top} ${-0.10 * w} ${top + notch} 0 ${top + notch}
    C ${0.10 * w} ${top + notch} ${0.14 * w} ${top} ${0.28 * w} ${top}
    C ${0.62 * w} ${top} ${w} ${upperSide} ${w} ${corner}
    C ${w} ${lowerSide} ${0.55 * w} ${bottom} 0 ${bottom}
    C ${-0.55 * w} ${bottom} ${-w} ${lowerSide} ${-w} ${corner} Z`;
}

export function createMouth(characterId) {
  const CX = 120;
  const CY = 174;
  const uid = ++clipCounter;
  const clipId = `mouth-clip-${uid}`;
  const patchGradId = `mouth-patch-${uid}`;
  const el = svg('svg', { viewBox: '20 44 200 208', class: 'face', role: 'img' });

  let who = resolveCharacter(characterId);
  let parts = null; // подвижные части лица
  let currentImg = null;
  let lastShape = SHAPES.rest;

  // Рисует лицо персонажа заново.
  function build() {
    const clipShape = svg('path');
    const clip = svg('clipPath', { id: clipId });
    clip.append(clipShape);
    const defs = svg('defs');
    defs.append(clip);

    const outer = svg('path', { fill: who.lips });
    const inner = svg('path', { fill: '#4a1524' });
    const inside = svg('g', { 'clip-path': `url(#${clipId})` });
    const tongue = svg('ellipse', { cx: 0, fill: '#f08a98' });
    const teethTop = svg('path', { fill: '#fffaf3' });
    const teethBottom = svg('path', { fill: '#f4ebe5' });
    inside.append(tongue, teethTop, teethBottom);
    const bite = svg('rect', { fill: '#ffffff', rx: 2 });
    const mouth = svg('g');
    mouth.append(outer, inner, inside, bite);

    el.setAttribute('aria-label', `Диктор: ${who.name}`);

    if (who.isPhoto) {
      el.setAttribute('viewBox', '0 0 200 200');
      const grad = svg('radialGradient', { id: patchGradId, cx: '50%', cy: '50%', r: '50%' });
      const stops = [
        ['0%', '1'],
        ['58%', '0.95'],
        ['82%', '0.45'],
        ['100%', '0'],
      ].map(([offset, op]) => svg('stop', { offset, 'stop-color': who.skin, 'stop-opacity': op }));
      grad.append(...stops);
      defs.append(grad);

      const img = svg('image', { x: 0, y: 0, width: 200, height: 200, preserveAspectRatio: 'xMidYMid slice' });
      currentImg = img;
      if (who.photoUrl) {
        img.setAttribute('href', who.photoUrl);
      } else if (typeof who.loadUrl === 'function') {
        who.loadUrl().then((url) => {
          if (url && currentImg === img) img.setAttribute('href', url);
        }).catch(() => {});
      }

      const patch = svg('ellipse', { fill: `url(#${patchGradId})` });
      el.replaceChildren(defs, img, patch, mouth);
      parts = {
        patch, patchStops: stops, mouth, clipShape, outer, inner, tongue, teethTop, teethBottom, bite,
        head: null, leftCheek: null, rightCheek: null, moustache: null,
      };
    } else {
      currentImg = null;
      el.setAttribute('viewBox', '20 44 200 208');
      const decor = DECOR[who.id](who);
      const head = svg('ellipse', { cx: CX, cy: 122, rx: 80, ry: 96, fill: who.skin });
      const leftCheek = svg('circle', { cx: 68, cy: 152, r: 12, fill: who.cheek, opacity: 0.55 });
      const rightCheek = svg('circle', { cx: 172, cy: 152, r: 12, fill: who.cheek, opacity: 0.55 });

      el.replaceChildren(
        defs,
        ...(decor.back || []),
        head,
        ...(decor.front || []),
        svg('circle', { cx: 88, cy: 116, r: 7, fill: who.eye }),
        svg('circle', { cx: 152, cy: 116, r: 7, fill: who.eye }),
        leftCheek,
        rightCheek,
        line('M114 142 Q120 149 126 142', 'rgba(120,70,40,0.35)', 3),
        mouth,
        ...(decor.moustache ? [decor.moustache] : []),
        ...(decor.top || []),
      );
      parts = {
        head, mouth, leftCheek, rightCheek, clipShape, outer, inner, tongue, teethTop, teethBottom, bite,
        moustache: decor.moustache || null, patch: null, patchStops: null,
      };
    }
    draw(lastShape);
  }

  function draw(s) {
    lastShape = s;
    const set = (node, attrs) => {
      for (const k in attrs) node.setAttribute(k, attrs[k].toFixed ? attrs[k].toFixed(2) : attrs[k]);
    };
    const w = s.w * who.mw;
    const lip = s.lip * who.lip;
    const h = Math.max(s.h, 0.8);
    // Рот открывается в основном вниз: опускается челюсть, верхняя губа почти на месте.
    const corner = -s.lift * h;
    const opening = lipContour(w, -h, h, corner, s.round, s.purse * h * 0.48);

    if (who.isPhoto) {
      const cx = who.mx * 200;
      const baseCy = who.my * 200;
      const sc = who.scale;
      const cy = baseCy + s.h * 0.4 * sc;
      parts.mouth.setAttribute('transform', `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${sc.toFixed(3)})`);
      set(parts.patch, { cx, cy: baseCy + s.h * 0.25 * sc, rx: 42 * sc, ry: (19 + s.h * 0.55) * sc });
    } else {
      const cy = CY + s.h * 0.4;
      set(parts.head, { cy: 122 + s.h * 0.25, ry: 96 + s.h * 0.25 });
      parts.mouth.setAttribute('transform', `translate(${CX} ${cy})`);
      const cheekY = 152 - 2.3 * s.lift + 1.5 * s.purse;
      set(parts.leftCheek, { cy: cheekY });
      set(parts.rightCheek, { cy: cheekY });
      if (parts.moustache) parts.moustache.setAttribute('transform', `translate(0 ${(-s.h * 0.5).toFixed(2)})`);
    }

    parts.inner.setAttribute('d', opening);
    parts.clipShape.setAttribute('d', opening);
    const outerWidth = w + lip * (0.65 - 0.30 * s.purse);
    parts.outer.setAttribute('d', lipContour(outerWidth, -h - lip, h + lip, corner, s.round, lip * (0.18 + 0.30 * s.purse)));
    set(parts.tongue, { cy: s.h * (0.6 - 0.9 * s.tgUp), rx: w * 0.62, ry: s.h * 0.55 * s.tg });
    // Зубы образуют две дуги внутри просвета. Расстояние между ними особенно заметно на Э.
    const arch = -corner * 0.65;
    const topEdge = -h + s.tt * h;
    const bottomEdge = h - s.tb * h;
    parts.teethTop.setAttribute('d', `M ${-w} ${-2 * h} H ${w} V ${topEdge - arch} Q 0 ${topEdge + arch} ${-w} ${topEdge - arch} Z`);
    parts.teethBottom.setAttribute('d', `M ${-w} ${2 * h} H ${w} V ${bottomEdge - arch} Q 0 ${bottomEdge + arch} ${-w} ${bottomEdge - arch} Z`);
    set(parts.teethTop, { opacity: Math.min(1, s.tt * 8) });
    set(parts.teethBottom, { opacity: Math.min(1, s.tb * 8) });
    set(parts.bite, { x: -w * 0.75, y: -s.h, width: 1.5 * w, height: 2 * s.h + 3, opacity: s.bite });
  }

  // Форма рта в момент времени t: плавный переход между соседними ключевыми кадрами.
  function sample(keys, t) {
    if (t <= keys[0].t) return keys[0].s;
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (t < b.t) {
        const p = smooth((t - a.t) / (b.t - a.t));
        const s = {};
        for (const k in a.s) s[k] = lerp(a.s[k], b.s[k], p);
        return s;
      }
    }
    return keys[keys.length - 1].s;
  }

  let raf = 0;
  let timer = 0;
  let finish = null;

  function stop() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    draw(SHAPES.rest);
    if (finish) {
      const f = finish;
      finish = null;
      f(false);
    }
  }

  // Показывает слово. speed: 1 — обычный темп, 1.6 — медленно. stretch — растянуть (для отдельных звуков).
  // lead — пауза перед словом. Возвращает обещание: true — показ дошёл до конца, false — его прервали.
  function play(text, { speed = 1, stretch = 1, lead = 300 } = {}) {
    stop();
    const keys = [{ t: 0, s: SHAPES.rest }];
    let t = lead;
    const codes = toVisemes(text);
    codes.forEach((code, i) => {
      const d = (DURATION[code] || DEFAULT_DURATION) * speed * stretch;
      const s = shapeAt(codes, i);
      keys.push({ t: t + d * 0.3, s }, { t: t + d * 0.78, s });
      t += d;
    });
    keys.push({ t: t + 220, s: SHAPES.rest });
    const total = t + 380;

    return new Promise((resolve) => {
      finish = resolve;
      const t0 = performance.now();
      const frame = (now) => {
        draw(sample(keys, now - t0));
        if (now - t0 < total) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      // Конец показа считаем по таймеру, а не по кадрам: вкладка в фоне кадры не рисует.
      timer = setTimeout(() => {
        cancelAnimationFrame(raf);
        draw(SHAPES.rest);
        finish = null;
        resolve(true);
      }, total);
    });
  }

  // Меняет диктора (между показами).
  function setCharacter(id) {
    const next = resolveCharacter(id);
    if (!next.isPhoto && !who.isPhoto && next === who) return;
    who = next;
    build();
  }

  // Плавная подстройка позиции, размера и оттенков рта на фото без перерисовки картинки.
  function setPhotoPose(patch) {
    if (!who.isPhoto || !patch) return;
    Object.assign(who, patch);
    if (patch.lips && parts.outer) parts.outer.setAttribute('fill', who.lips);
    if (patch.skin && parts.patchStops) {
      parts.patchStops.forEach((st) => st.setAttribute('stop-color', who.skin));
    }
    draw(lastShape);
  }

  build();
  return { el, play, stop, setCharacter, setPhotoPose, character: () => who, show: (code) => draw(SHAPES[code] || SHAPES.rest) };
}
