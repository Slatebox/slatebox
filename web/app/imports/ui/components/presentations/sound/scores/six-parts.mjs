// Six small notes that go over the bar line and meet again after two bars, in F. Round machine tones, a glass bell, a rim.
import { blip, rim } from './instruments.mjs'

const EARLY = [[0, 0, 0.6], [1.5, 2, 0.46], [3, 4, 0.5]], LATE = [[0.5, 3, 0.46], [2, 1, 0.52], [3, 4, 0.42]]
const TICKS = [[0.75, 1, 0.24], [2.25, 3, 0.26]], TOCKS = [[1.25, 2, 0.24], [2.75, 3, 0.24]]
export default Object.freeze({
  name: 'Six parts', bpm: 100, seed: 6607, strokes: 2,
  // F, E minor, D minor, C
  chords: [
    { bass: 29, fifth: 36, hand: [53, 57, 60, 64, 67], pad: [41, 57, 60, 64, 67] },
    { bass: 28, fifth: 35, hand: [52, 55, 59, 62, 64], pad: [40, 55, 59, 62, 64] },
    { bass: 38, fifth: 45, hand: [50, 57, 60, 64, 65], pad: [50, 57, 60, 64, 65] },
    { bass: 36, fifth: 43, hand: [48, 55, 59, 62, 64], pad: [48, 55, 59, 62, 64] },
  ],
  hands: [[...EARLY, ...TICKS], [...LATE, ...TOCKS], [...EARLY, ...TICKS], [...LATE, ...TOCKS]],
  bass: [[0, 'bass', 1.3, 1], [1.5, 'bass', 0.4, 0.5], [2, 'fifth', 1, 0.7], [3.5, 'bass', 0.4, 0.45]],
  kick: [[0, 0.95], [2, 0.75]], brush: [[1, 0.5], [2.75, 0.32], [3, 0.6]], grains: [0.36, 0.12, 0.3, 0.12],
  top: [
    [[0, 84, 0.66], [2, 81, 0.5]], [[0, 83, 0.6], [2, 79, 0.45]], [[0, 84, 0.64], [2, 81, 0.5]], [[0, 83, 0.6], [2.5, 79, 0.42]],
    [[0, 84, 0.66], [2, 88, 0.52]], [[0, 86, 0.58], [2, 83, 0.45]], [[0, 84, 0.62], [2, 77, 0.45]], [[0, 79, 0.58], [2.5, 83, 0.42]],
  ],
  rise: [55, 60, 64, 67, 72], bloom: [29, 41, 53, 57, 64, 67, 76], end: [29, 41, 48, 57, 60, 64, 79], root: 87.3, shine: [93, 88],
  bells: [77, 81, 84, 88],
  voices: { head: null, hand: blip, brush: rim }, rings: 0.5, turn: false,
  rooms: { bass: { long: 2, level: 0.62 }, beat: { long: 0.9, level: 0.4 } },
  levels: Object.freeze({ bed: -7.5, bass: -9, beat: -7, top: -1, rise: -12, bloom: -9, end: -7 }),
})
