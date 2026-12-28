// Up a path that turns and turns again, in D. Nylon strings, a double bass that steps down, and brushes.
import { nylon, rung, upright } from './instruments.mjs'

export default Object.freeze({
  name: 'Switchback', bpm: 96, seed: 8243, strokes: 2,
  // D, A over C sharp, B minor, G: the bass goes down as the tune goes up
  chords: [
    { bass: 38, fifth: 45, hand: [50, 57, 62, 64, 66], pad: [50, 57, 62, 64, 66] },
    { bass: 37, fifth: 45, hand: [49, 57, 61, 64, 69], pad: [49, 57, 61, 64, 69] },
    { bass: 35, fifth: 42, hand: [47, 54, 57, 62, 66], pad: [47, 54, 57, 62, 66] },
    { bass: 31, fifth: 38, hand: [43, 50, 59, 62, 64], pad: [43, 50, 59, 62, 64] },
  ],
  hand: [[0, 0, 0.58], [0.5, 3, 0.34], [1, 2, 0.4], [1.5, 4, 0.46], [2, 1, 0.44], [2.5, 3, 0.36], [3, 2, 0.4], [3.5, 3, 0.36]],
  bass: [[0, 'bass', 1.4, 1], [2, 'fifth', 0.9, 0.66], [3, 'bass', 0.8, 0.6]],
  kick: [[0, 0.95], [2, 0.7], [2.75, 0.32]], brush: [[1, 0.7], [3, 0.8]], grains: [0.4, 0.14, 0.34, 0.16],
  top: [
    [[0, 74, 0.7], [2.5, 73, 0.4]], [[0, 76, 0.7], [2.5, 74, 0.4]], [[0, 78, 0.72], [2.5, 76, 0.42]], [[0, 81, 0.74], [2, 83, 0.5]],
    [[0, 78, 0.7], [1.5, 81, 0.5]], [[0, 76, 0.65], [1.5, 73, 0.45]], [[0, 74, 0.68], [2.5, 78, 0.45]], [[0, 79, 0.62], [1.5, 78, 0.45], [2.5, 76, 0.42]],
  ],
  rise: [57, 61, 64, 69, 73], bloom: [38, 45, 54, 57, 64, 69, 78], end: [38, 45, 50, 57, 64, 66, 74], root: 73.4, shine: [90, 86],
  bells: [74, 78, 81, 86],
  voices: { hand: nylon, bass: upright, top: rung(nylon, 2.2), strike: nylon }, rings: 2, held: { rise: 0.9, fall: 1, bright: 0.22 },
  rooms: { bass: { long: 1.7, level: 0.42 } },
  levels: Object.freeze({ bed: -8.5, bass: -10, beat: -6, top: -0.5, rise: -12.5, bloom: -8.5, end: -3.5 }),
})
