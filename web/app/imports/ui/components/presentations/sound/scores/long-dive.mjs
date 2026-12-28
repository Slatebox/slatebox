// Down through dark water, slowly, in D minor. No drum but one far below at the head of a bar; the light is in the vibraphone.
import { deep, vibes } from './instruments.mjs'

export default Object.freeze({
  name: 'Long dive', bpm: 64, seed: 7411, strokes: 2,
  // D minor, B flat, G minor, A that waits: it opens again where it began
  chords: [
    { bass: 38, fifth: 33, hand: [50, 57, 60, 64, 65], pad: [50, 57, 60, 64, 65] },
    { bass: 34, fifth: 41, hand: [46, 53, 57, 62, 65], pad: [46, 53, 57, 62, 65] },
    { bass: 31, fifth: 38, hand: [43, 53, 58, 62, 69], pad: [43, 53, 58, 62, 69] },
    { bass: 33, fifth: 40, hand: [45, 52, 55, 62, 64], pad: [45, 52, 55, 62, 64] },
  ],
  hands: [
    [[0, 0, 0.42], [1.5, 2, 0.34], [3, 3, 0.3]], [[0, 0, 0.4], [1.5, 2, 0.32], [3, 4, 0.33]],
    [[0, 0, 0.42], [1.5, 2, 0.34], [3, 3, 0.3]], [[0, 0, 0.4], [1.5, 3, 0.32], [2.5, 4, 0.28], [3.25, 2, 0.26]],
  ],
  bass: [[0, 'bass', 1.9, 1], [2, 'bass', 1.6, 0.5]],
  kick: [[0, 1]], brush: [], grains: [0, 0, 0, 0],
  top: [
    [[0, 77, 0.7]], [[2, 74, 0.34]], [[0, 74, 0.64]], [[2, 72, 0.32]],
    [[0, 81, 0.7]], [[1.5, 77, 0.4]], [[0, 74, 0.6]], [[1, 69, 0.42], [3, 72, 0.3]],
  ],
  rise: [57, 62, 64, 69, 72], bloom: [38, 45, 53, 57, 64, 72, 77], end: [38, 45, 53, 57, 60, 64, 77], root: 73.4, shine: [86, 81],
  bells: [74, 77, 81, 84],
  voices: { head: vibes, hand: vibes, kick: deep(38), top: vibes, strike: vibes }, rings: 2.5, turn: false,
  held: { rise: 1.2, fall: 1.4, bright: 0.2 }, echoes: [[0, 1, 0.1], [1, 0.34, -0.5], [2, 0.18, 0.5], [3, 0.08, -0.35]],
  rooms: { bass: { long: 3, level: 0.6 }, beat: { long: 2.4, level: 0.8 } },
  levels: Object.freeze({ bed: -6, bass: -5, beat: -11.5, top: 0.5, rise: -13, bloom: -7, end: -4 }),
})
