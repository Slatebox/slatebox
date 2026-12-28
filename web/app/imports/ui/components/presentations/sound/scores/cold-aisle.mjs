// Between two rows of machines at night, in A minor. It counts 106 and is felt at half of that: a dry tick on every beat, one low
// drum, an organ that breathes in for three beats, and an old electric piano that comes late.
import { keys } from '../voices.mjs'
import { deep, reed, rung, tick } from './instruments.mjs'

export default Object.freeze({
  name: 'Cold aisle', bpm: 106, seed: 9421, strokes: 2,
  // A minor, F, D minor, E that waits
  chords: [
    { bass: 33, fifth: 40, hand: [45, 55, 59, 60, 64], pad: [45, 55, 59, 60, 64] },
    { bass: 29, fifth: 36, hand: [41, 53, 57, 60, 64], pad: [41, 53, 57, 60, 64] },
    { bass: 38, fifth: 45, hand: [50, 57, 60, 64, 65], pad: [50, 57, 60, 64, 65] },
    { bass: 28, fifth: 35, hand: [40, 52, 57, 59, 62], pad: [40, 52, 57, 59, 62] },
  ],
  hands: [[[1.5, 2, 0.34], [2.5, 4, 0.3]], [[1.5, 3, 0.32]], [[1.5, 2, 0.34], [2.5, 4, 0.3]], [[1.5, 3, 0.32], [3.5, 1, 0.26]]],
  bass: [[0, 'bass', 1.7, 1], [2, 'bass', 1.1, 0.6], [3.5, 'fifth', 0.45, 0.4]],
  kick: [[0, 0.8]], brush: [[0, 0.35], [1, 0.35], [2, 0.42], [3, 0.35]], grains: [0, 0, 0.16, 0],
  top: [
    [], [], [], [[2.5, 76, 0.62]],
    [[1, 72, 0.5]], [[2.5, 71, 0.5]], [], [[2.5, 69, 0.5]],
  ],
  rise: [52, 57, 59, 64, 67], bloom: [33, 45, 52, 59, 60, 67, 76], end: [33, 45, 52, 59, 60, 64, 71], root: 55, shine: [88, 88],
  bells: [76, 81, 84, 88],
  voices: { bed: reed, head: null, kick: deep(44), brush: tick, top: rung(keys, 2.6) }, rings: 1.9, turn: false,
  held: { rise: 1.45, fall: 0.95, bright: 0.5 }, echoes: [[0, 1, 0.15], [1.5, 0.4, -0.55], [3, 0.2, 0.55], [4.5, 0.1, -0.4]],
  rooms: { beat: { long: 0.5, level: 0.22 } },
  levels: Object.freeze({ bed: -3, bass: -7, beat: -11, top: -0.5, rise: -11, bloom: -7, end: -7 }),
})
