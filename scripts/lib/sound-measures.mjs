// Measures of sound, for the checks of music and effects in a presentation. Loudness by ffmpeg (EBU R128); the rest here.
import { spawnSync } from 'node:child_process'

/** 16-bit stereo WAV. */
export function wavOf(left, right, rate) {
  const data = Buffer.alloc(44 + left.length * 4)
  data.write('RIFF', 0); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22)
  data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(data.length - 44, 40)
  const put = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)
  for (let i = 0; i < left.length; i += 1) { data.writeInt16LE(put(left[i]), 44 + i * 4); data.writeInt16LE(put(right[i]), 46 + i * 4) }
  return data
}
/** { I: loudness of the whole, S: of its loudest 0.4 s, peak } in LUFS and dB, as ffmpeg has them. */
export function loudness(file) {
  const said = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'adelay=500:all=1,apad=pad_dur=0.5,ebur128=peak=true:framelog=verbose', '-loglevel', 'verbose', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 }).stderr
  const sum = said.slice(said.lastIndexOf('Summary')), one = (re) => Number(re.exec(sum)?.[1])
  return { I: one(/I:\s+(-?[\d.]+)/), S: Math.max(...[...said.matchAll(/ M:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]))), peak: one(/Peak:\s+(-?[\d.]+)/) }
}
/** Of the energy, how much is under 200 Hz, from there to 2 kHz, and over it, in percent. */
export function shares(left, right, rate) {
  const at = [200, 2000].map((hz) => 1 - Math.exp((-2 * Math.PI * hz) / rate)), low = [0, 0], sum = [0, 0, 0]
  const twice = [0, 0]
  for (let i = 0; i < left.length; i += 1) {
    const x = left[i] + right[i], parts = at.map((a, k) => { low[k] += (x - low[k]) * a; twice[k] += (low[k] - twice[k]) * a; return twice[k] })
    sum[0] += parts[0] ** 2; sum[1] += (parts[1] - parts[0]) ** 2; sum[2] += (x - parts[1]) ** 2
  }
  const all = sum[0] + sum[1] + sum[2]
  return sum.map((v) => Math.round((100 * v) / all))
}

/** The sound of a finished file, decoded: { left, right, rate }. */
export function decoded(file, { rate = 48000, filter = null } = {}) {
  const { stdout } = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a', ...(filter ? ['-af', filter] : []), '-ar', String(rate), '-ac', '2', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 })
  const all = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length)), left = new Float32Array(all.length / 2), right = new Float32Array(all.length / 2)
  for (let i = 0; i < left.length; i += 1) { left[i] = all[2 * i]; right[i] = all[2 * i + 1] }
  return { left, right, rate }
}
const dB = (power) => 10 * Math.log10(power + 1e-9)
/**
 * Whether something is struck near second `t`, looked for in the sound itself and nowhere else: within `within` seconds of it, the
 * moment at which much sound is added. `above`: only what is over so many Hz (what a laptop plays).
 * → { at, before, after, rise }    before, after: dB in the 50 ms on each side of that moment, clear of it by 4 ms
 */
export function strokeAt({ left, right, rate }, t, { within = 0.12, above = 0 } = {}) {
  const from = Math.max(0, Math.round((t - within - 0.1) * rate)), to = Math.min(left.length, Math.round((t + within + 0.1) * rate)), sums = new Float64Array(to - from + 1)
  const a = above ? 1 - Math.exp((-2 * Math.PI * above) / rate) : 0, low = [0, 0, 0, 0]
  for (let i = Math.max(0, from - rate / 10); i < to; i += 1) {
    let power = 0
    for (const [k, side] of [left, right].entries()) { let v = side[i]; if (a) for (let n = 0; n < 2; n += 1) { low[2 * k + n] += (v - low[2 * k + n]) * a; v -= low[2 * k + n] } power += v * v / 2 }
    if (i >= from) sums[i - from + 1] = sums[i - from] + power
  }
  const mean = (b, e) => { const [x, y] = [b, e].map((v) => Math.max(0, Math.min(to - from, Math.round(v * rate) - from))); return y > x ? (sums[y] - sums[x]) / (y - x) : 0 }
  const more = []
  for (let at = t - within; at <= t + within; at += 0.001) more.push([mean(at, at + 0.02) - mean(at - 0.03, at), at])
  // a low drum goes on growing after it is struck: the first of the peaks that are at least half the highest is the stroke
  const most = Math.max(...more.map(([v]) => v)), [, at] = more.find(([v], k) => v >= most / 2 && v >= (more[k - 1]?.[0] ?? v) && v >= (more[k + 1]?.[0] ?? v)) ?? [0, t], before = dB(mean(at - 0.054, at - 0.004)), after = dB(mean(at + 0.004, at + 0.054))
  return { at: +at.toFixed(3), before: +before.toFixed(1), after: +after.toFixed(1), rise: +(after - before).toFixed(1) }
}
