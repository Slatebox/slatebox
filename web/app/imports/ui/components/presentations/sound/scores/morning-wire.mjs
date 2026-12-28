// The day's first news with the window open, in C. Short soft keys that keep moving, a rim, a shaker, and three plucked notes to end
// each second bar, as a line comes in.
import { pluck, rim, rung } from './instruments.mjs'

const CALL = (a, b, c) => [[2.5, a, 0.6], [3, b, 0.6], [3.5, c, 0.7]]
export default Object.freeze({
  name: 'Morning wire', bpm: 98, seed: 5813, strokes: 2,
  // C, F, A minor, G that waits
  chords: [
    { bass: 36, fifth: 43, hand: [48, 55, 62, 64, 67], pad: [48, 55, 62, 64, 67] },
    { bass: 29, fifth: 36, hand: [53, 57, 60, 62, 65], pad: [41, 53, 57, 60, 62] },
    { bass: 33, fifth: 40, hand: [45, 52, 55, 60, 64], pad: [45, 52, 55, 60, 64] },
    { bass: 31, fifth: 38, hand: [43, 50, 53, 60, 62], pad: [43, 50, 53, 60, 62] },
  ],
  hand: [[0, 0, 0.56], [0.5, 2, 0.42], [1.5, 3, 0.5], [2, 1, 0.42], [3, 4, 0.48], [3.5, 3, 0.32]],
  bass: [[0, 'bass', 0.9, 1], [1.5, 'bass', 0.42, 0.6], [2, 'fifth', 0.9, 0.75], [3, 'bass', 0.42, 0.5]],
  kick: [[0, 0.95], [1.5, 0.35], [2, 0.75]], brush: [[1, 0.62], [3, 0.7], [3.75, 0.24]], grains: [0.42, 0.16, 0.34, 0.18],
  top: [[], CALL(79, 84, 86), [], CALL(79, 81, 84), [], CALL(84, 86, 89), [[0, 88, 0.4]], CALL(86, 84, 79)],
  rise: [55, 60, 62, 67, 72], bloom: [36, 48, 55, 62, 64, 72, 79], end: [36, 48, 55, 62, 64, 67, 76], root: 65.4, shine: [91, 88],
  bells: [79, 84, 86, 91],
  voices: { brush: rim, top: rung(pluck, 1.4) }, rings: 0.8, turn: false,
  rooms: { bass: { long: 1.3, level: 0.35 }, beat: { long: 0.9, level: 0.4 } },
  levels: Object.freeze({ bed: -9, bass: -9.5, beat: -5, top: -4, rise: -11.5, bloom: -8, end: -3.5 }),
})
