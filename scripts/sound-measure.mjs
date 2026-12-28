// What our own scores measure, without a browser, beside one another: each part's loudness, the whole as a presentation has it (lying
// flat, the rise, the landing, a beat, the tune, the end), its peak, its balance, its longest silence, how much happens in it, how
// far it is from the one most like it, and how long it takes to draw.
// Run: node scripts/sound-measure.mjs [folder for the WAV files] [id …]     (ffmpeg measures the loudness; without ids: all of them)
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { drawNow, FIRST_LIGHT, PARTS } from '../web/app/imports/ui/components/presentations/sound/score.mjs'
import { loadScore, SCORE_IDS } from '../web/app/imports/ui/components/presentations/sound/scores/index.mjs'
import { loudness, shares, wavOf } from './lib/sound-measures.mjs'

const RATE = 48000, [out = join(tmpdir(), 'sound-measure'), ...asked] = process.argv.slice(2), ids = asked.length ? asked : SCORE_IDS
mkdirSync(out, { recursive: true })
drawNow(FIRST_LIGHT, 'beat', RATE) // the first one is slower: nothing is compiled yet

/** Two bars flat, the last of them rising; the landing with four bars of beat; eight with the tune; the last chord. */
function talk(parts, bar) {
  const size = Math.round((14 * bar + 6) * RATE), left = new Float32Array(size), right = new Float32Array(size)
  const add = (part, from, until, round = true) => { const { left: l, right: r } = parts[part], first = Math.round(from * RATE), last = Math.min(size, Math.round(until * RATE)); for (let i = first; i < last; i += 1) { const n = round ? (i - first) % l.length : i - first; if (n >= l.length) return; const fade = Math.min(1, (last - i) / (0.03 * RATE)); left[i] += l[n] * fade; right[i] += r[n] * fade } }
  add('bed', 0, 2 * bar); add('rise', bar, 2 * bar, false); add('bloom', 2 * bar, size / RATE, false)
  for (const part of ['bed', 'bass', 'beat']) add(part, 2 * bar, 14 * bar)
  add('top', 6 * bar, 14 * bar); add('end', 14 * bar, size / RATE, false)
  return { left, right }
}
/** Seconds of the longest moment that is 30 dB and more under the loudest, and strokes a second: moments at which much sound is added. */
function happens({ left, right }, until) {
  const step = RATE / 100, power = []
  for (let i = 0; i + step <= until * RATE; i += step) { let sum = 0; for (let k = i; k < i + step; k += 1) sum += left[k] ** 2 + right[k] ** 2; power.push(sum / step) }
  const most = Math.max(...power)
  let still = 0, longest = 0, strokes = 0, last = -10
  power.forEach((v, k) => { still = v < most / 1000 ? still + 1 : 0; longest = Math.max(longest, still); const before = power.slice(Math.max(0, k - 5), k).reduce((a, b) => a + b, 0) / 5; if (k > 5 && k - last > 8 && v > 1.6 * before && v > most / 200) { strokes += 1; last = k } })
  return { hole: longest / 100, strokes: strokes / until }
}
/** The sound's shares by third of an octave and how they come and go: what tells two pieces apart. */
function face({ left }) {
  const bands = Array.from({ length: 24 }, (_, k) => 45 * 2 ** (k / 3)), out_ = []
  for (const hz of bands) { const w = (2 * Math.PI * hz) / RATE, r = 1 - Math.PI * (hz * 0.23) / RATE, a = 2 * r * Math.cos(w), b = r * r; let y1 = 0, y2 = 0, sum = 0; for (let i = 0; i < left.length; i += 1) { const y = left[i] + a * y1 - b * y2; y2 = y1; y1 = y; sum += y * y } out_.push(10 * Math.log10((sum / left.length) * (1 - r) ** 2 + 1e-12)) }
  const mean = out_.reduce((x, y) => x + y, 0) / out_.length
  return out_.map((v) => v - mean)
}
const rows = []
for (const id of ids) {
  const score = await loadScore(id), bar = 240 / score.bpm, start = performance.now(), parts = Object.fromEntries(PARTS.map((part) => [part, drawNow(score, part, RATE)])), took = performance.now() - start
  const loud = Object.fromEntries(PARTS.map((part) => { const file = join(out, `${id}-${part}.wav`); writeFileSync(file, wavOf(parts[part].left, parts[part].right, RATE)); return [part, loudness(file)] }))
  const all = talk(parts, bar), file = join(out, `${id}.wav`)
  writeFileSync(file, wavOf(all.left, all.right, RATE))
  rows.push({ id, bpm: score.bpm, loud, whole: loudness(file), low: shares(all.left, all.right, RATE).join('/'), ...happens(all, 14 * bar), face: face(all), took })
}
const f = (value) => value.toFixed(1).padStart(7)
console.log('score'.padEnd(16), 'bpm', PARTS.map((part) => part.padStart(7)).join(''), '  whole   peak  low/mid/high  silence  strokes/s  ms   most like')
for (const row of rows) {
  const near = rows.filter((one) => one !== row).map((one) => [Math.hypot(...one.face.map((v, k) => v - row.face[k])) / Math.sqrt(24), one.id]).sort((a, b) => a[0] - b[0])[0]
  console.log(row.id.padEnd(16), String(row.bpm).padStart(3), PARTS.map((part) => f(row.loud[part].I)).join(''), f(row.whole.I), f(row.whole.peak), row.low.padStart(12), f(row.hole), f(row.strokes), String(Math.round(row.took)).padStart(8), near ? `  ${near[1]} (${near[0].toFixed(1)} dB)` : '')
}
