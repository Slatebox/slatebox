// A question and its answer, turned over at ease, in G with a light swing. A walking double bass, short chords, brushes.
import { rung, upright, vibes } from './instruments.mjs'

export default Object.freeze({
  name: 'Three doors', bpm: 84, seed: 4817, strokes: 2,
  // G, C over G, E minor, D that waits. step: where the bass goes on its way to the next one
  chords: [
    { bass: 31, fifth: 38, step: 33, hand: [43, 50, 59, 62, 64], pad: [43, 50, 59, 62, 64] },
    { bass: 31, fifth: 36, step: 30, hand: [48, 52, 55, 60, 64], pad: [43, 52, 55, 60, 64] },
    { bass: 28, fifth: 35, step: 36, hand: [40, 55, 59, 62, 64], pad: [40, 55, 59, 62, 64] },
    { bass: 38, fifth: 33, step: 30, hand: [50, 55, 57, 60, 67], pad: [50, 55, 57, 60, 67] },
  ],
  hand: [[0.67, 2, 0.36], [0.68, 3, 0.32], [0.69, 4, 0.34], [2.67, 2, 0.34], [2.68, 3, 0.3], [2.69, 4, 0.32], [3.67, 3, 0.28]],
  bass: [[0, 'bass', 0.95, 1], [1, 'fifth', 0.8, 0.62], [2, 'fifth', 0.95, 0.82], [3, 'bass', 0.62, 0.6], [3.67, 'step', 0.36, 0.55]],
  kick: [[0, 0.55], [2, 0.5]], brush: [[1, 0.75], [1.67, 0.22], [3, 0.85], [3.67, 0.26]], grains: [0, 0, 0, 0],
  top: [
    [[0.67, 79, 0.6], [2, 81, 0.6], [2.67, 83, 0.66]], [[1, 79, 0.4]], [[0.67, 79, 0.56], [2, 81, 0.56], [2.67, 83, 0.6]], [[1, 84, 0.42]],
    [[0, 81, 0.62], [1.67, 79, 0.5], [2.67, 74, 0.56]], [], [[0, 83, 0.6], [1.67, 81, 0.5], [2.67, 79, 0.52]], [[1, 74, 0.44]],
  ],
  rise: [57, 60, 62, 67, 69], bloom: [31, 43, 50, 59, 64, 67, 74], end: [31, 43, 50, 55, 59, 64, 71], root: 98, shine: [91, 86],
  bells: [74, 79, 83, 86],
  voices: { hand: rung(vibes, 0.7), bass: upright, top: rung(vibes, 1.9), strike: vibes }, held: { rise: 0.9, fall: 1, bright: 0.15 }, turn: false,
  rooms: { bass: { long: 1.4, level: 0.4 } },
  levels: Object.freeze({ bed: -8, bass: -8.5, beat: -3, top: -1, rise: -12, bloom: -8.5, end: -5 }),
})
