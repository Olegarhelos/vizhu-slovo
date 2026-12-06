export const PACES = [
  { id: 'normal', label: 'Обычно', icon: '🐇', animation: 1, playback: 1, minLipsMs: 420 },
  { id: 'slow', label: 'Медленно', icon: '🐢', animation: 1.6, playback: 0.7, minLipsMs: 650 },
  { id: 'extraSlow', label: 'Очень медленно', icon: '🐌', animation: 2.8, playback: 0.5, minLipsMs: 1000 },
];

export const paceFor = (id) => PACES.find((pace) => pace.id === id) || PACES[2];
