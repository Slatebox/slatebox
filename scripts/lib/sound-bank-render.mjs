// Opens the bank of transition sounds in Chromium, and measures what it plays. For scripts/sound-bank.mjs and its test.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = join(HERE, '../..'), require = createRequire(import.meta.url)
// ours, or the one the engine came with
export const esbuild = ['node_modules/.bin/esbuild', 'web/app/node_modules/slateboxjs/node_modules/.bin/esbuild'].map((path) => join(REPO, path)).find((path) => existsSync(path))
let chromium = null
try { ({ chromium } = require('playwright')) } catch { /* said below */ }
/** Why it cannot be heard here, or false. */
export const missing = !chromium ? 'playwright is not installed' : !esbuild ? 'esbuild is not installed' : false
export const RATE = 48000

export async function openBank() {
  const file = join(mkdtempSync(join(tmpdir(), 'sound-bank-')), 'page.js')
  execFileSync(esbuild, [join(HERE, 'sound-bank-page.mjs'), '--bundle', '--format=iife', `--outfile=${file}`, '--log-level=error'], { cwd: REPO, stdio: 'inherit' })
  const browser = await chromium.launch(), tab = await browser.newPage(), errors = []
  tab.on('pageerror', (error) => errors.push(error.message))
  await tab.setContent('<!doctype html><title>bank</title>')
  await tab.addScriptTag({ content: readFileSync(file, 'utf8') })
  const sound = (text) => { const raw = Buffer.from(text, 'base64'), all = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), half = all.length / 2; return { left: all.subarray(0, half), right: all.subarray(half), rate: RATE } }
  return {
    errors, close: () => browser.close(),
    one: async (how) => sound(await tab.evaluate((asked) => window.bank.one(asked), how)),
    talk: async (how) => { const said = await tab.evaluate((asked) => window.bank.talk(asked), how); return { ...sound(said.sound), lands: said.lands } },
    tried: async (how) => sound(await tab.evaluate((asked) => window.bank.tried(asked), how)),
    cost: (how) => tab.evaluate((asked) => window.bank.cost(asked), how),
  }
}

const dB = (power) => 10 * Math.log10(power + 1e-12)
/** One filter of the usual kind over a side. */
function through(x, [b0, b1, b2, a1, a2]) {
  const y = new Float64Array(x.length)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i += 1) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v }
  return y
}
const pass = (hz, q, high) => { const w = (2 * Math.PI * hz) / RATE, s = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + s; return [high ? (1 + c) / 2 : (1 - c) / 2, high ? -1 - c : 1 - c, high ? (1 + c) / 2 : (1 - c) / 2, -2 * c, 1 - s].map((v) => v / a0) }
/** The weighting of ITU-R BS.1770 at 48 kHz: its two filters. */
const EAR = [[1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], [1, -2, 1, -1.99004745483398, 0.99007225036621]]
/** The loudest 0.4 s, in LUFS. `phone`: only what is over 500 Hz, about what a phone plays. */
export function loudest({ left, right }, { phone = false } = {}) {
  const sums = new Float64Array(left.length + 1)
  for (const side of [left, right]) { let y = side; for (const how of [...EAR, ...(phone ? [pass(500, 0.707, true)] : [])]) y = through(y, how); for (let i = 0; i < y.length; i += 1) sums[i + 1] += y[i] * y[i] }
  for (let i = 1; i < sums.length; i += 1) sums[i] += sums[i - 1]
  const long = 0.4 * RATE
  let most = 0
  for (let i = 0; i < left.length; i += 480) most = Math.max(most, sums[Math.min(left.length, i + long)] - sums[i])
  return dB(most / long) - 0.691
}
export const peak = ({ left, right }) => { let most = 0; for (let i = 0; i < left.length; i += 1) most = Math.max(most, Math.abs(left[i]), Math.abs(right[i])); return 20 * Math.log10(most + 1e-9) }
/** The first second at which anything is heard that is more than 1/50 of its loudest. */
export const begins = ({ left, right }) => { const least = 10 ** (peak({ left, right }) / 20) / 50; for (let i = 0; i < left.length; i += 1) if (Math.max(Math.abs(left[i]), Math.abs(right[i])) > least) return i / RATE; return NaN }
/** Power in steps of 10 ms. */
export function steps({ left, right }, side = 'both') { const out = []; for (let i = 0; i + 480 <= left.length; i += 480) { let sum = 0; for (let k = i; k < i + 480; k += 1) sum += (side === 'right' ? 0 : left[k] ** 2) + (side === 'left' ? 0 : right[k] ** 2); out.push(sum / 480) } return out }
/** The middle of a sound in time, by its power: where a way is loudest, also when it is made of single ticks. */
export const middle = (sound) => { const all = steps(sound), sum = all.reduce((a, b) => a + b, 0); return all.reduce((t, v, k) => t + v * (k * 0.01 + 0.005), 0) / sum }
/** Seconds from its loudest moment until it is 20 dB down for good. */
export const dies = (sound) => { const all = steps(sound), most = Math.max(...all), last = all.findLastIndex((v) => v > most / 100); return (last - all.indexOf(most) + 1) * 0.01 }

const BANDS = [0, 90, 180, 355, 710, 1400, 2800, 5600, 24000]
/** What a sound is made of, for telling two apart: its shares by octave, its middle pitch, how bright it is (the spectral centroid, Hz), how much of it is notes (0 noise, 1 notes), and how long it lasts. */
export function likeness(sound) {
  const size = 8192, power = new Float64Array(size / 2)
  let last = steps(sound); const most = Math.max(...last); last = last.findLastIndex((v) => v > most / 3000)
  for (let from = 0; from + size <= sound.left.length && from <= last * 480; from += size / 2) for (const side of [sound.left, sound.right]) {
    const re = new Float64Array(size), im = new Float64Array(size)
    for (let i = 0; i < size; i += 1) re[i] = side[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
    fft(re, im)
    for (let k = 1; k < size / 2; k += 1) power[k] += re[k] ** 2 + im[k] ** 2
  }
  const hz = (k) => (k * RATE) / size, all = power.reduce((a, b) => a + b, 0), shares = Array(BANDS.length - 1).fill(0)
  let pitch = 0, bright = 0, sum = 0
  for (let k = 1; k < power.length; k += 1) { shares[BANDS.findIndex((_, b) => hz(k) >= BANDS[b] && hz(k) < BANDS[b + 1])] += power[k] / all; pitch += (Math.log2(hz(k)) * power[k]) / all; bright += hz(k) * Math.sqrt(power[k]); sum += Math.sqrt(power[k]) }
  // notes stand in a few narrow places, noise lies everywhere: the share of the power in its 40 strongest lines
  const lines = [...power].sort((a, b) => b - a).slice(0, 40).reduce((a, b) => a + b, 0) / all
  return { shares: shares.map((v) => +v.toFixed(4)), hz: Math.round(2 ** pitch), bright: Math.round(bright / sum), notes: +lines.toFixed(3), lasts: +dies(sound).toFixed(2) }
}
function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i += 1) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] } }
  for (let len = 2; len <= n; len <<= 1) {
    const w = (-2 * Math.PI) / len
    for (let k = 0; k < len / 2; k += 1) { const c = Math.cos(w * k), s = Math.sin(w * k); for (let i = k; i < n; i += len) { const j = i + len / 2, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y } }
  }
}
/** How far two sounds are apart, from 0: what they are made of, how much of it is notes, how long they last. */
export const apart = (a, b) => Math.sqrt(1 - Math.min(1, a.shares.reduce((sum, v, k) => sum + Math.sqrt(v * b.shares[k]), 0))) + 0.5 * Math.abs(a.notes - b.notes) + 0.15 * Math.min(3, Math.abs(Math.log2((a.lasts + 0.02) / (b.lasts + 0.02))))
