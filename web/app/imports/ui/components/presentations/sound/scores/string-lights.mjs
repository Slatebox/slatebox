// A warm evening and lamps between the trees, in E minor. Thumbs on metal tongues, a hand on a small drum, a shaker.
import { hand, kalimba, rung } from './instruments.mjs'

export default Object.freeze({
  name: 'String lights', bpm: 104, seed: 3167, strokes: 2,
  // E minor, C, G, D
  chords: [
    { bass: 28, fifth: 35, hand: [52, 59, 62, 67, 71], pad: [40, 55, 59, 62, 66] },
    { bass: 36, fifth: 43, hand: [48, 55, 59, 64, 67], pad: [48, 55, 59, 64, 67] },
    { bass: 31, fifth: 38, hand: [55, 59, 62, 67, 71], pad: [43, 55, 59, 62, 67] },
    { bass: 38, fifth: 45, hand: [50, 57, 62, 64, 66], pad: [50, 57, 62, 64, 66] },
  ],
  hand: [[0, 0, 0.6], [0.75, 3, 0.42], [1.5, 2, 0.5], [2.25, 4, 0.4], [3, 3, 0.46], [3.5, 1, 0.36]],
  bass: [[0, 'bass', 1.3, 1], [1.5, 'fifth', 0.45, 0.5], [2, 'bass', 1.2, 0.72]],
  kicks: [[[0, 1], [1.5, 0.55], [2.5, 0.7]], [[0, 0.95], [1.5, 0.5], [2.5, 0.72], [3.75, 0.3]], [[0, 1], [1.5, 0.55], [2.5, 0.7]], [[0, 0.95], [1.5, 0.5], [2.5, 0.72], [3.25, 0.42], [3.75, 0.5]]],
  brush: [], grains: [0.5, 0.15, 0.3, 0.15],
  top: [
    [[0, 83, 0.75], [2, 86, 0.55]], [[0, 88, 0.72]], [[0, 86, 0.65], [1.5, 83, 0.5]], [[0, 81, 0.6], [2, 78, 0.45]],
    [[0, 83, 0.75], [2, 86, 0.55]], [[0, 88, 0.72], [2.5, 91, 0.5]], [[0, 86, 0.65], [1.5, 83, 0.5]], [[0, 81, 0.6], [2, 76, 0.45]],
  ],
  rise: [59, 62, 66, 69, 74], bloom: [28, 40, 52, 59, 67, 71, 78], end: [28, 40, 52, 55, 59, 66, 76], root: 82.4, shine: [95, 88],
  bells: [76, 79, 83, 88],
  voices: { hand: kalimba, kick: hand, top: rung(kalimba, 2), strike: kalimba }, rings: 1.7, turn: false,
  rooms: { beat: { long: 1.4, level: 0.55 } },
  levels: Object.freeze({ bed: -7.5, bass: -9.5, beat: -5, top: -3.5, rise: -12, bloom: -7, end: -4 }),
})
