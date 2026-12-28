// Music as data, and how it is drawn into sound. A score has four chords, each a bar long, and four layers that go round
// over them: bed (a held chord and a few low keys, no beat in it), bass (with the left hand), beat, and top (a small tune,
// twice as long). Beside them are the three things that happen once: the rise into 3D, the bloom where it lands, and the
// end. Each is worked out once, while nothing moves; after that only volumes change (player.mjs).
import { brush, dice, draft, gainOf, glass, grain, HUSH, keys, low, room, sheet, swell, thud, warmth } from './voices.mjs'

/** Notes are MIDI numbers (60 is middle C), times are beats from the start of the bar. */
export const FIRST_LIGHT = Object.freeze({
  name: 'First light', bpm: 96, seed: 4127,
  // on the first and the third beat of every bar drum and bass are struck together: there a landing is heard
  strokes: 2,
  // C, G over B, A minor, F: the bass walks down, and F falls back into C, which is where a rise lands
  chords: [
    { bass: 36, fifth: 43, hand: [48, 55, 62, 64, 67], pad: [48, 55, 62, 64, 67] },
    { bass: 35, fifth: 43, hand: [47, 55, 62, 67, 69], pad: [47, 55, 59, 62, 67] },
    { bass: 33, fifth: 40, hand: [45, 52, 60, 64, 71], pad: [45, 52, 60, 64, 67] },
    { bass: 29, fifth: 36, hand: [41, 53, 60, 64, 67], pad: [41, 57, 60, 64, 67] },
  ],
  hand: [[0, 0, 0.62], [0.5, 1, 0.34], [1, 2, 0.4], [1.5, 3, 0.5], [2, 1, 0.42], [2.5, 4, 0.52], [3, 3, 0.36], [3.5, 2, 0.42]],
  bass: [[0, 'bass', 1.4, 1], [1.5, 'bass', 0.45, 0.62], [2, 'bass', 1.2, 0.85], [3.5, 'fifth', 0.45, 0.55]],
  kick: [[0, 1], [1.75, 0.45], [2, 0.8]], brush: [[1, 0.8], [3, 0.9]],
  top: [
    [[0, 76, 0.9], [0.75, 79, 0.6], [1.5, 84, 0.8], [2.5, 79, 0.55], [3.25, 74, 0.6]],
    [[0, 74, 0.8], [0.75, 79, 0.55], [1.5, 83, 0.8], [2.5, 79, 0.5], [3.25, 81, 0.6]],
    [[0, 84, 0.9], [0.75, 79, 0.55], [1.5, 76, 0.7], [2.5, 81, 0.6], [3.25, 79, 0.55]],
    [[0, 81, 0.8], [0.75, 76, 0.5], [1.5, 79, 0.75], [2.5, 72, 0.6]],
    [[0, 88, 0.85], [1.5, 86, 0.65], [2.5, 84, 0.7]],
    [[0, 83, 0.8], [1.5, 79, 0.6], [2.5, 86, 0.7]],
    [[0, 84, 0.85], [1.5, 88, 0.7], [2.5, 79, 0.6]],
    [[0, 81, 0.8], [1.5, 84, 0.65], [2.5, 86, 0.6], [3.25, 88, 0.6]],
  ],
  rise: [55, 62, 67, 72, 74], bloom: [36, 48, 55, 64, 67, 74, 79], end: [36, 48, 55, 62, 64, 67, 76],
  /** One step up for each light that arrives. */
  bells: [79, 81, 84, 88],
})
// What a score may say beside that: `grains`, how loud the shaker's four sixteenths are; `root`, the drum under the bloom, and the
// highest bells of the bloom and the end, `shine`, in its own key; `levels`, how loud its parts are, where LEVELS does not fit it.
/** Slow and wide, in A minor: water, night, winter, and what is sad. The left hand goes up and down like the sea. */
export const LOW_TIDE = Object.freeze({
  name: 'Low tide', bpm: 72, seed: 6151, strokes: 2,
  // A minor, F, C, G: the last one steps up into A minor, which is where a rise lands
  chords: [
    { bass: 33, fifth: 40, hand: [45, 52, 60, 64, 71], pad: [45, 52, 60, 64, 67] },
    { bass: 29, fifth: 36, hand: [41, 53, 60, 64, 67], pad: [41, 57, 60, 64, 67] },
    { bass: 36, fifth: 43, hand: [48, 55, 62, 64, 67], pad: [48, 55, 60, 64, 67] },
    { bass: 31, fifth: 38, hand: [43, 50, 59, 62, 69], pad: [43, 55, 59, 62, 69] },
  ],
  hand: [[0, 0, 0.52], [0.5, 1, 0.34], [1, 2, 0.38], [1.5, 3, 0.42], [2, 4, 0.46], [2.5, 3, 0.36], [3, 2, 0.34], [3.5, 1, 0.3]],
  bass: [[0, 'bass', 1.8, 1], [2, 'bass', 1.5, 0.75]],
  kick: [[0, 0.85], [2, 0.6]], brush: [[3, 0.5]], grains: [0.42, 0, 0.34, 0],
  top: [
    [[0, 76, 0.8], [1.5, 72, 0.55], [3, 74, 0.55]],
    [[0, 72, 0.75], [2, 69, 0.55]],
    [[0, 79, 0.8], [1.5, 76, 0.55], [3, 74, 0.5]],
    [[0, 74, 0.75], [2, 71, 0.5]],
    [[0, 81, 0.8], [1.5, 79, 0.55], [3, 76, 0.5]],
    [[0, 76, 0.7], [2, 72, 0.5], [3, 69, 0.45]],
    [[0, 76, 0.75], [1, 79, 0.55], [2.5, 84, 0.6]],
    [[0, 83, 0.7], [2, 79, 0.5], [3.25, 74, 0.5]],
  ],
  rise: [52, 59, 62, 67, 71], bloom: [33, 45, 52, 60, 64, 71, 76], end: [33, 45, 52, 60, 64, 71, 76], root: 55, shine: [88, 88],
  bells: [76, 79, 81, 84],
  levels: Object.freeze({ bed: -9, bass: -9, beat: -6, top: -2.5, rise: -12.5, bloom: -7, end: -4 }),
})
/** An easy step in F major: morning, gardens, food, a day out. The bass walks on every beat. */
export const MORNING_WALK = Object.freeze({
  name: 'Morning walk', bpm: 84, seed: 2203, strokes: 2,
  // F, D minor, B flat, C seven: once round and home again
  chords: [
    { bass: 29, fifth: 36, hand: [41, 53, 57, 60, 67], pad: [41, 53, 57, 60, 67] },
    { bass: 38, fifth: 33, hand: [50, 57, 60, 65, 69], pad: [50, 57, 60, 65, 69] },
    { bass: 34, fifth: 41, hand: [46, 53, 62, 65, 69], pad: [46, 53, 57, 62, 65] },
    { bass: 36, fifth: 43, hand: [48, 55, 58, 64, 67], pad: [48, 55, 58, 64, 67] },
  ],
  hand: [[0, 0, 0.55], [1, 2, 0.4], [1.5, 3, 0.38], [2, 1, 0.46], [2.75, 4, 0.44], [3.5, 3, 0.34]],
  bass: [[0, 'bass', 0.9, 1], [1, 'fifth', 0.7, 0.6], [2, 'bass', 0.9, 0.85], [3, 'fifth', 0.7, 0.6]],
  kick: [[0, 1], [2, 0.85]], brush: [[1, 0.65], [3, 0.72]],
  top: [
    [[0, 81, 0.85], [0.75, 79, 0.55], [1.5, 77, 0.65], [2.5, 84, 0.7]],
    [[0, 81, 0.8], [1.5, 77, 0.6], [2.5, 74, 0.55]],
    [[0, 77, 0.8], [0.75, 79, 0.55], [1.5, 81, 0.65], [2.5, 86, 0.7]],
    [[0, 84, 0.8], [1.5, 79, 0.6], [2.5, 76, 0.55]],
    [[0, 89, 0.8], [1.5, 84, 0.65], [2.5, 81, 0.6]],
    [[0, 86, 0.8], [0.75, 84, 0.5], [1.5, 81, 0.65], [2.5, 77, 0.55]],
    [[0, 86, 0.8], [1.5, 81, 0.6], [2.5, 82, 0.55]],
    [[0, 84, 0.8], [1.5, 88, 0.65], [2.5, 86, 0.6], [3.25, 84, 0.5]],
  ],
  rise: [55, 60, 64, 70, 72], bloom: [41, 48, 53, 57, 65, 72, 77], end: [41, 48, 53, 57, 60, 67, 77], root: 87.3, shine: [93, 89],
  bells: [77, 81, 84, 89],
  levels: Object.freeze({ bed: -9.5, bass: -11, beat: -7.5, top: -4.5, rise: -12, bloom: -8, end: -4.5 }),
})
/** Plucked and light, in G major: evenings, stories, books, craft. */
export const PAPER_LANTERNS = Object.freeze({
  name: 'Paper lanterns', bpm: 90, seed: 9067, strokes: 2,
  // G, E minor, C, D: the tune keeps to five notes over them
  chords: [
    { bass: 31, fifth: 38, hand: [43, 50, 59, 62, 69], pad: [43, 55, 59, 62, 69] },
    { bass: 28, fifth: 35, hand: [40, 52, 59, 62, 67], pad: [40, 55, 59, 62, 67] },
    { bass: 36, fifth: 43, hand: [48, 55, 62, 64, 71], pad: [48, 55, 59, 64, 67] },
    { bass: 38, fifth: 33, hand: [50, 57, 62, 66, 69], pad: [50, 57, 62, 66, 69] },
  ],
  hand: [[0, 0, 0.52], [0.75, 2, 0.4], [1.5, 4, 0.48], [2, 1, 0.42], [2.75, 3, 0.4], [3.5, 4, 0.42]],
  bass: [[0, 'bass', 1.4, 1], [2, 'fifth', 0.9, 0.75], [3, 'bass', 0.7, 0.55]],
  kick: [[0, 0.9], [2, 0.7], [2.75, 0.3]], brush: [[1, 0.4], [3, 0.6]], grains: [0.6, 0.2, 0.5, 0.3],
  top: [
    [[0, 83, 0.85], [0.75, 86, 0.6], [1.5, 81, 0.65], [2.5, 79, 0.6]],
    [[0, 76, 0.8], [0.75, 79, 0.55], [1.5, 83, 0.65]],
    [[0, 88, 0.8], [1.5, 86, 0.6], [2.5, 83, 0.6]],
    [[0, 81, 0.8], [1.5, 86, 0.6], [2.5, 81, 0.5]],
    [[0, 86, 0.85], [0.75, 83, 0.55], [1.5, 79, 0.65], [3, 81, 0.5]],
    [[0, 83, 0.75], [1.5, 79, 0.6], [2.5, 76, 0.55]],
    [[0, 79, 0.8], [0.75, 83, 0.55], [1.5, 88, 0.7]],
    [[0, 86, 0.8], [1.5, 81, 0.6], [2.5, 78, 0.55], [3.25, 81, 0.5]],
  ],
  rise: [57, 62, 66, 69, 72], bloom: [31, 43, 50, 55, 62, 74, 79], end: [31, 43, 50, 55, 59, 69, 79], root: 98, shine: [91, 86],
  bells: [79, 81, 83, 86],
  levels: Object.freeze({ bed: -9, bass: -10.5, beat: -5, top: -5, rise: -12, bloom: -10, end: -7 }),
})
// A score that is fetched by itself (scores/) may also bring its own players and habits. Without them all is as it always was:
//   voices   { bed, head, hand, bass, kick, brush, grain, top, strike, shine }: who plays that, from scores/instruments.mjs. null: nobody
//   hands, basses, kicks, brushes   four bars each, where `hand`, `bass`, `kick` and `brush` are one bar that is played four times
//   held     how a held chord comes and goes: { rise, fall, bright }, seconds; rings: how long a note of the hand is let ring, seconds
//   echoes   of the tune: [beats later, how much, side]; rooms: what a part's room has of its own; turn: false: no fill in the last bar
/** The ones that are here from the start, by the names the bank has for them (api/common/bank-pieces.mjs). The others: scores/index.mjs. */
export const SCORES = Object.freeze({ 'first-light': FIRST_LIGHT, 'low-tide': LOW_TIDE, 'morning-walk': MORNING_WALK, 'paper-lanterns': PAPER_LANTERNS })
/** How loud each part is, in dB, set by measuring (scripts/sound-measure.mjs). */
export const LEVELS = Object.freeze({ bed: -9.5, bass: -12, beat: -6, top: -5.5, rise: -12, bloom: -9, end: -8 })
export const PARTS = Object.freeze(['bed', 'bass', 'beat', 'top', 'rise', 'bloom', 'end'])
/** Who plays what, where a score says nothing else. */
const PLAYERS = Object.freeze({ bed: warmth, head: keys, hand: keys, bass: low, kick: (rate, random, touch) => thud(rate, random, { level: 0.95 * touch, knock: touch }), brush, grain, top: glass, strike: keys, shine: glass })
/** The tune and its echoes, three sixteenths apart, from one side to the other. */
const ECHOES = Object.freeze([[0, 1, 0.12], [0.75, 0.38, -0.55], [1.5, 0.19, 0.55], [2.25, 0.09, -0.4]])

/**
 * One part of a score as sound: { left, right }, with a `yield` wherever the page may have its turn.
 * bed, bass, beat: four bars that go round; top: eight; rise: one bar that ends where the move lands; bloom, end: once.
 */
export function* drawPart(score, part, rate) {
  const beat = 60 / score.bpm, bar = 4 * beat, random = dice(score.seed + 97 * PARTS.indexOf(part)), human = (much = 0.006) => (random() - 0.5) * 2 * much
  const { grains = [0.75, 0.3, 0.55, 0.35], root = 65.4, shine = [91, 88], held = { rise: 0.75, fall: 0.95, bright: 0.35 }, rings = 1.6, echoes = ECHOES, turn = true } = score
  const by = { ...PLAYERS, ...score.voices }, inBar = (four, one, b) => four?.[b] ?? one ?? [], own = score.rooms?.[part]
  const loops = { bed: 4, bass: 4, beat: 4, top: 8 }[part]
  const page = sheet(rate, loops ? loops * bar : { rise: bar, bloom: 4.5, end: 6 }[part], { loop: Boolean(loops) })
  let space = { long: 2.2, level: 0.55 }
  const spread = (k, of) => (of < 2 ? 0 : (k / (of - 1) - 0.5) * 1.1)

  if (part === 'bed') {
    space = { long: 3.4, level: 0.8, dull: 0.45 }
    for (const [b, chord] of score.chords.entries()) {
      for (const [k, midi] of chord.pad.entries()) for (const side of [-1, 1]) { page.put(by.bed(rate, random, midi, bar + 0.9, held).map((v) => v * (k ? 0.17 : 0.24)), b * bar - 0.35, side * (0.35 + 0.1 * k), 0.4); yield }
      // two low keys at the head of the bar, and later one that answers, never on the beat
      if (by.head) for (const [at, midi, touch, pan] of [[0, chord.pad[0], 0.5, -0.2], [0.06, chord.pad[1], 0.34, -0.05], [2.36, chord.pad[4] + (b % 2 ? 0 : 12), 0.26, 0.35]]) { page.put(by.head(rate, random, midi, touch, 3.2), b * bar + at * beat + human(), pan, 0.55); yield }
    }
  }
  if (part === 'bass') {
    space = { long: 1.8, level: 0.4 }
    for (const [b, chord] of score.chords.entries()) {
      for (const [at, which, long, touch] of inBar(score.basses, score.bass, b)) { page.put(by.bass(rate, random, chord[which], long * beat, touch), (b * 4 + at) * beat, 0, 0.03); yield }
      for (const [at, k, touch] of inBar(score.hands, score.hand, b)) { page.put(by.hand(rate, random, chord.hand[k], touch, rings), (b * 4 + at) * beat + human(0.004), spread(k, 5) * 0.6, 0.45); yield }
    }
  }
  if (part === 'beat') {
    space = { long: 1.1, level: 0.5, dull: 0.5 }
    for (let b = 0; b < 4; b += 1) {
      for (const [at, touch] of inBar(score.kicks, score.kick, b)) page.put(by.kick(rate, random, touch), (b * 4 + at) * beat, 0, 0.05)
      for (const [at, touch] of inBar(score.brushes, score.brush, b)) page.put(by.brush(rate, random, touch), (b * 4 + at) * beat + 0.003, 0.08, 0.5)
      yield
      // sixteenths, a little late on the off ones, as a hand would
      for (let k = 0; k < 16; k += 1) if (grains[k % 4]) page.put(by.grain(rate, random, grains[k % 4] * (0.85 + 0.3 * random())), (b * 4 + k / 4 + (k % 2 ? 0.035 : 0)) * beat, -0.35, 0.18)
      if (b === 3 && turn) for (const [at, touch] of [[3.5, 0.45], [3.75, 0.6]]) page.put(by.brush(rate, random, touch), (b * 4 + at) * beat, 0.25, 0.5)
      yield
    }
  }
  if (part === 'top') {
    space = { long: 2.6, level: 0.6, dull: 0.3 }
    for (const [b, bars] of score.top.entries()) for (const [at, midi, touch] of bars) {
      const voice = by.top(rate, random, midi, touch), when = (b * 4 + at) * beat + human(0.003)
      echoes.forEach(([late, much, pan]) => page.put(late ? voice.map((v) => v * much) : voice, when + late * beat, pan, 0.45))
      yield
    }
  }
  if (part === 'rise') {
    space = { long: 1.2, level: 0.25 }
    for (const [k, midi] of score.rise.entries()) { page.put(swell(rate, random, midi, bar), 0, spread(k, score.rise.length), 0.25); yield }
    page.put(draft(rate, random, bar, 1.3), 0, -0.5, 0.2); page.put(draft(rate, random, bar, 1.3), 0, 0.5, 0.2)
  }
  if (part === 'bloom') {
    space = { long: 3.2, level: 0.7, dull: 0.35 }
    page.put(thud(rate, random, { hz: root, from: 150 * (root / 65.4), seconds: 1.3, knock: 0.8, level: 0.7 }), 0, 0, 0.2)
    for (const [k, midi] of score.bloom.entries()) { page.put(by.strike(rate, random, midi, 0.62 - 0.03 * k, 4.3).map((v) => v * 0.62), k * 0.007, spread(k, score.bloom.length), 0.6); yield }
    page.put(by.shine(rate, random, shine[0], 0.35), 0.02, 0.4, 0.9)
  }
  if (part === 'end') {
    space = { long: 3.6, level: 0.75, dull: 0.4 }
    for (const [k, midi] of score.end.entries()) { page.put(by.strike(rate, random, midi, 0.5 - 0.03 * k, 5.4).map((v) => v * 0.7), k * 0.045, spread(k, score.end.length), 0.6); yield }
    page.put(by.shine(rate, random, shine[1], 0.3), 2 * beat, 0.35, 0.8)
  }
  yield* room(page, own ? { ...space, ...own } : space)
  const { left, right, size } = page, much = gainOf((score.levels ?? LEVELS)[part])
  // what does not go round is faded out over its last moment
  const last = loops || part === 'rise' ? 0 : Math.round(0.8 * rate)
  for (let i = 0; i < size; i += 1) { const v = much * (i > size - last ? (size - i) / last : 1); left[i] *= v; right[i] *= v }
  // the rise is over a moment before the landing: what comes after a short silence is heard as one thing, on small speakers too
  if (part === 'rise') for (let n = 0, gap = Math.round(HUSH * rate), long = Math.round(0.07 * rate); n < gap + long; n += 1) { const v = Math.max(0, (n - gap) / long); left[size - 1 - n] *= v; right[size - 1 - n] *= v }
  return { left, right }
}

/** A part drawn at one go: for a test, or a page with nothing else to do. */
export function drawNow(score, part, rate) { const work = drawPart(score, part, rate); for (;;) { const { done, value } = work.next(); if (done) return value } }
