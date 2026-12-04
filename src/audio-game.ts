import { initAudio, sfx, tone, noise, mtof } from './audio';

// Original smoky-lounge loop: slow minor sevenths, sparse bell lead.
initAudio('checkers', {
  bpm: 76,
  chords: [[50, 53, 57, 60], [46, 50, 53, 57], [43, 46, 50, 53], [45, 49, 52, 55]],
  lead: [[0, 0, 74, 0, 0, 69, 0, 0], [0, 0, 72, 0, 74, 0, 0, 65], [0, 0, 70, 0, 0, 74, 77, 0], [0, 73, 0, 0, 76, 0, 0, 0]],
  wave: 'triangle',
});
export type Fx = 'move' | 'capture' | 'king' | 'select' | 'win' | 'lose' | 'draw' | 'illegal' | 'click';
export function play(k: Fx) {
  sfx(t => {
    switch (k) {
      case 'move': tone(t, 220, 0.14, 0.07, 'triangle', 120); noise(t, 0.05, 0.04, 1500); break;
      case 'capture': tone(t, 180, 0.2, 0.18, 'square', 70); noise(t, 0.12, 0.14, 900); break;
      case 'king': [67, 71, 74, 79].forEach((m, i) => tone(t + i * 0.07, mtof(m), 0.09, 0.45, 'triangle')); break;
      case 'select': tone(t, 700, 0.05, 0.05, 'sine'); break;
      case 'win': [67, 71, 74, 79, 83].forEach((m, i) => tone(t + i * 0.1, mtof(m), 0.1, 0.6, 'triangle')); break;
      case 'lose': [67, 63, 58, 55].forEach((m, i) => tone(t + i * 0.15, mtof(m), 0.09, 0.5, 'triangle')); break;
      case 'draw': [62, 62].forEach((m, i) => tone(t + i * 0.18, mtof(m), 0.08, 0.35, 'sine')); break;
      case 'illegal': tone(t, 130, 0.08, 0.12, 'square'); break;
      case 'click': tone(t, 880, 0.05, 0.05, 'sine'); break;
    }
  });
}
export { unlock, getPrefs, setMusic, setSfx } from './audio';
