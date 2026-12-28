// Low sun on a street by the water, in B flat. A marimba that never stops walking, a double bass, a stick on the rim.
import { marimba, rim, upright } from './instruments.mjs'

const STEPS = [[0, 0, 0.52], [0.5, 2, 0.3], [1, 3, 0.36], [1.5, 2, 0.3], [2, 1, 0.34], [2.5, 3, 0.5], [3, 4, 0.36], [3.5, 2, 0.3]]
export default Object.freeze({
  name: 'Long shadow', bpm: 88, seed: 5309, strokes: 2,
  // B flat, G minor, E flat, F
  chords: [
    { bass: 34, fifth: 41, hand: [46, 53, 57, 62, 65], pad: [46, 53, 57, 62, 65] },
    { bass: 31, fifth: 38, hand: [43, 50, 58, 62, 65], pad: [43, 50, 58, 62, 65] },
    { bass: 39, fifth: 34, hand: [51, 55, 58, 62, 67], pad: [51, 55, 58, 62, 67] },
    { bass: 29, fifth: 36, hand: [41, 53, 57, 62, 67], pad: [41, 53, 57, 62, 67] },
  ],
  hand: STEPS,
  bass: [[0, 'bass', 1.3, 1], [1.5, 'bass', 0.4, 0.45], [2, 'fifth', 1.2, 0.8], [3.5, 'bass', 0.45, 0.4]],
  kick: [[0, 0.8], [2, 0.6]], brush: [[1, 0.75], [3, 0.85]], grains: [0.2, 0, 0.26, 0],
  top: [
    [], [], [[1.5, 77, 0.7], [3, 74, 0.55]], [],
    [[0, 82, 0.75], [1.5, 81, 0.6], [3, 77, 0.55]], [[2, 74, 0.4]], [[1.5, 79, 0.65], [3, 82, 0.6]], [[0, 81, 0.6], [1.5, 77, 0.5]],
  ],
  rise: [53, 57, 62, 67, 69], bloom: [34, 46, 53, 57, 65, 74, 77], end: [34, 46, 53, 57, 62, 65, 74], root: 58.3, shine: [89, 86],
  bells: [74, 77, 82, 86],
  voices: { head: marimba, hand: marimba, bass: upright, brush: rim, strike: marimba }, rings: 1.3, turn: false,
  rooms: { bass: { long: 1.5, level: 0.45 }, beat: { long: 1.3, level: 0.6 } },
  levels: Object.freeze({ bed: -6.5, bass: -7.5, beat: -4.5, top: -4, rise: -12.5, bloom: -8, end: -2.5 }),
})
