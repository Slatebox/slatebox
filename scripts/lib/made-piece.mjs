// A small piece of music made with numbers, as a WAV file: for the checks of what a finished piece has to be (server/sound).
// Nothing that was generated or recorded is ever in this repository, so the checks bring their own: chords in A minor on the
// beats, drums and bass in the fuller parts, a last chord. It can be spoiled: a voice, no steady beat, all parts alike, a calm part that is much fuller in its second half (`grows`).
const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 67]], hz = (note) => 440 * 2 ** ((note - 69) / 12)

export function madePiece({ bpm = 80, sections = [{ kind: 'calm', bars: 8 }, { kind: 'lift', bars: 8 }, { kind: 'full', bars: 12 }, { kind: 'end', bars: 6 }], first = 0.04, rate = 48000, voice = false, free = false, same = false, silent = false, hole = null, grows = false } = {}) {
  const beat = 60 / bpm, bar = 4 * beat, bars = sections.reduce((sum, one) => sum + one.bars, 0), size = Math.round((first + bars * bar + 1) * rate), left = new Float32Array(size), right = new Float32Array(size)
  let seed = 7
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1 }
  const add = (at, seconds, one, pan = 0) => { const from = Math.max(0, Math.round(at * rate)), n = Math.round(seconds * rate); for (let i = 0; i < n && from + i < size; i += 1) { const v = one(i / rate); left[from + i] += v * (1 - pan); right[from + i] += v * (1 + pan) } }
  const chord = (at, notes, loud, seconds) => notes.forEach((note, k) => { const w = 2 * Math.PI * hz(note); add(at, seconds, (t) => loud * Math.min(1, t / 0.004) * Math.exp(-t * 2.2) * (Math.sin(w * t) + 0.3 * Math.sin(2 * w * t)) * Math.min(1, (seconds - t) / 0.02), k % 2 ? 0.2 : -0.2) })
  const kick = (at) => add(at, 0.2, (t) => 0.34 * Math.exp(-t * 18) * Math.sin(2 * Math.PI * (48 * t + 4 * (1 - Math.exp(-t * 30)))))
  const brush = (at) => add(at, 0.08, (t) => 0.05 * Math.exp(-t * 60) * noise())
  const low = (at, note) => add(at, beat, (t) => 0.16 * Math.min(1, t / 0.01) * Math.min(1, (beat - t) / 0.03) * Math.sin(2 * Math.PI * hz(note - 24) * t))
  let b = 0
  for (const { kind, bars: long } of sections) for (let n = 0; n < long; n += 1, b += 1) {
    const at = first + b * bar, notes = CHORDS[b % 4], fuller = !same && (kind === 'lift' || kind === 'full'), deep = grows && kind === 'calm' && n >= long / 2, last = b === bars - 1
    for (let k = 0; k < 4; k += 1) {
      if (last && k) break
      const off = free ? noise() * beat * 0.5 : 0, still = hole && hole[0] === b && k >= hole[1]
      if (still) continue
      chord(at + k * beat + off, last ? CHORDS[0] : notes, k ? 0.035 : 0.06, last ? bar + 0.9 : beat)
      // its bass comes in half way through the calm part, as the makers of music like to do
      if (deep) low(at + k * beat + off, notes[0])
      if (fuller) { kick(at + k * beat + off); low(at + k * beat + off, notes[0]); if (kind === 'full') brush(at + (k + 0.5) * beat + off) }
    }
  }
  // lines that glide together, as a speaking voice's do
  if (voice) for (let at = 2; at < first + bars * bar - 2; at += 0.5) for (let k = 2; k < 11; k += 1) { let turn = 0; add(at, 0.42, (t) => { turn += (k * (130 + 70 * Math.sin(Math.PI * t / 0.42))) / rate; return (0.12 / k ** 0.5) * Math.sin(Math.PI * t / 0.42) * Math.sin(2 * Math.PI * turn) }) }
  if (silent) { left.fill(0); right.fill(0) }
  return { left, right, rate, wav: wavOf({ left, right, rate }), order: { bpm, sections }, beat, bar, first, bars }
}
/** 16 bits, two sides, as the maker's files are. */
export function wavOf({ left, right, rate }) {
  const file = Buffer.alloc(44 + left.length * 4), text = (at, words) => file.write(words, at, 'latin1')
  text(0, 'RIFF'); file.writeUInt32LE(file.length - 8, 4); text(8, 'WAVEfmt '); file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(2, 22); file.writeUInt32LE(rate, 24); file.writeUInt32LE(rate * 4, 28); file.writeUInt16LE(4, 32); file.writeUInt16LE(16, 34); text(36, 'data'); file.writeUInt32LE(left.length * 4, 40)
  const level = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)
  for (let i = 0; i < left.length; i += 1) { file.writeInt16LE(level(left[i]), 44 + i * 4); file.writeInt16LE(level(right[i]), 46 + i * 4) }
  return file
}
