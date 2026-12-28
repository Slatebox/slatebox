// Weightless, in C with its fourth raised. An organ over a warm chord, each reaching into the next; one glass note a bar, and far
// echoes. There is no beat, only something very low at the head of every second bar.
import { choir, deep, vibes } from './instruments.mjs'

export default Object.freeze({
  name: 'Long orbit', bpm: 60, seed: 1609, strokes: 2,
  // C, E minor, A minor, D: none of them asks to be anywhere else
  chords: [
    { bass: 36, fifth: 43, hand: [48, 55, 59, 64, 66], pad: [48, 55, 59, 64, 66] },
    { bass: 28, fifth: 35, hand: [40, 55, 59, 62, 66], pad: [40, 55, 59, 62, 66] },
    { bass: 33, fifth: 40, hand: [45, 55, 59, 60, 64], pad: [45, 55, 59, 60, 64] },
    { bass: 38, fifth: 45, hand: [50, 57, 62, 64, 66], pad: [50, 57, 62, 64, 66] },
  ],
  hands: [[[0, 1, 0.3], [2, 3, 0.26]], [[0, 1, 0.28], [2, 4, 0.26]], [[0, 1, 0.3], [2, 4, 0.26]], [[0, 1, 0.28], [2, 3, 0.24], [3, 4, 0.22]]],
  bass: [[0, 'bass', 3.2, 0.9], [2, 'fifth', 1.7, 0.34]],
  kicks: [[[0, 1]], [], [[0, 0.95]], []], brush: [], grains: [0, 0, 0, 0],
  top: [[[0, 90, 0.5]], [[0, 86, 0.48]], [[0, 83, 0.52]], [[0, 78, 0.55]], [[0, 90, 0.5]], [[0, 88, 0.48]], [[0, 83, 0.52]], [[0, 81, 0.5], [2, 86, 0.34]]],
  rise: [59, 64, 66, 71, 74], bloom: [36, 48, 55, 59, 66, 71, 78], end: [36, 48, 55, 59, 64, 66, 83], root: 65.4, shine: [95, 90],
  bells: [78, 83, 86, 90],
  voices: { bed: choir, head: null, hand: vibes, kick: deep(32), strike: vibes }, rings: 3, turn: false,
  held: { rise: 1.8, fall: 2, bright: 0.3 }, echoes: [[0, 1, 0.1], [1.5, 0.5, -0.6], [3, 0.3, 0.6], [4.5, 0.17, -0.5], [6, 0.09, 0.5]],
  rooms: { bed: { long: 5, level: 0.9 }, bass: { long: 4.5, level: 0.8 }, beat: { long: 4, level: 0.9 }, top: { long: 5, level: 0.85 } },
  levels: Object.freeze({ bed: -3, bass: -7.5, beat: -9, top: 2, rise: -13, bloom: -8, end: -4 }),
})
