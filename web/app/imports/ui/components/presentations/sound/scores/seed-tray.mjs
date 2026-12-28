// First warm day in the greenhouse, in A, with a slight swing. A small plucked string, wooden bars that answer, a shaker.
import { marimba, pluck, rung } from './instruments.mjs'

export default Object.freeze({
  name: 'Seed tray', bpm: 78, seed: 2791, strokes: 2,
  // A, F sharp minor, D, E
  chords: [
    { bass: 33, fifth: 40, hand: [45, 56, 59, 61, 64], pad: [45, 56, 59, 61, 64] },
    { bass: 30, fifth: 37, hand: [42, 54, 57, 61, 64], pad: [42, 54, 57, 61, 64] },
    { bass: 38, fifth: 45, hand: [50, 57, 61, 64, 66], pad: [50, 57, 61, 64, 66] },
    { bass: 28, fifth: 35, hand: [40, 52, 56, 59, 61], pad: [40, 52, 56, 59, 61] },
  ],
  hand: [[0, 0, 0.6], [0.67, 1, 0.36], [1, 2, 0.44], [2, 3, 0.5], [2.67, 2, 0.36], [3, 4, 0.46]],
  bass: [[0, 'bass', 1.5, 1], [2, 'fifth', 1.1, 0.7], [3.67, 'bass', 0.32, 0.4]],
  kick: [[0, 0.85], [2, 0.62]], brush: [[3, 0.36]], grains: [0.4, 0, 0.3, 0.2],
  top: [
    [], [[2, 76, 0.42]], [], [[2, 73, 0.4], [3, 76, 0.42]],
    [[0, 81, 0.75], [2, 85, 0.66]], [[0, 83, 0.7], [2, 81, 0.56]], [[0, 78, 0.66], [2, 81, 0.6]], [[0, 76, 0.7], [2.67, 80, 0.4]],
  ],
  rise: [56, 59, 64, 68, 71], bloom: [33, 45, 52, 59, 61, 68, 76], end: [33, 45, 52, 57, 61, 64, 76], root: 55, shine: [93, 88],
  bells: [76, 81, 85, 88],
  voices: { hand: pluck, top: rung(marimba, 1.5), strike: pluck }, turn: false,
  levels: Object.freeze({ bed: -6.5, bass: -9.5, beat: -8.5, top: -2, rise: -12, bloom: -7.5, end: -3 }),
})
