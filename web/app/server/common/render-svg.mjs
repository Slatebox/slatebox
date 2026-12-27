import { widthOfLetters } from './letters.mjs'
import { LARGE, pictureTurn } from './picture-turns.mjs'
import { endPictureHelper } from './picture-worker.mjs'
import { fontEnv } from './server-letters.mjs'
import { linesToSet, textWork } from './set-text.mjs'
import { dataLimit, MOST_BYTES, startSharp } from './sharp-process.mjs'
import { SvgRenderError, withPlainPictures } from './svg-pictures.mjs'

// Drawing an SVG has no cost bound: a few filter primitives (feGaussianBlur, feMorphology) over a
// large canvas keep librsvg busy for minutes, and sharp cannot stop a render it has started. So an
// SVG is drawn in a child process that is killed when its time is up, with a limit on its memory (sharp-process.mjs) and
// one vips thread. It takes its turn with every other picture on this server (picture-turns.mjs), and is written again
// first with only the pictures inside it that can be read and are not too large (svg-pictures.mjs).
//
// Text is drawn with the server's own fonts (the images carry them for every script and for emoji: scripts/letters).
// fontconfig opens a font file only when a letter asks for it, in the child, so the app itself never holds one. A line
// with emoji, or with only so much room, comes in taken apart (set-text.mjs): the child measures its pieces and sets it
// again, each emoji as a picture in its own colors, and a line too wide for its note a little narrower.

// At most this many are drawn or wait at once, and this many of one person's; any more are refused.
const MAX_IN_HAND = 40
const MAX_EACH = 10
// What the process may take: nearly every drawing fits in the first, and one that does not is drawn again with the second.
const USUAL_BYTES = 250 * 1024 * 1024
export const wordy = () => Object.assign(new SvgRenderError('too-large', 'That image has too many words to draw.'), { words: true })
const TRY_AGAIN = "That didn't work this time. Try again."
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024
// The drawing library (cairo) leaves out what it cannot get memory for, and says nothing: the picture comes back scrambled.
// So the process looks at its own memory all the while and ends itself once it is past its limit. The system's limit, where
// allocations begin to fail, is this much further: more than is ever taken between two looks.
const OVER_BYTES = 96 * 1024 * 1024
// One worker thread, and so one pool of memory, where Node starts four; what is freed goes back to the system (glibc).
const LEAN = { UV_THREADPOOL_SIZE: '1', MALLOC_ARENA_MAX: '2', MALLOC_MMAP_THRESHOLD_: '131072' }

const CHILD = `
const fs = require('fs')
const sharp = require('sharp')
sharp.cache(false)
sharp.concurrency(1)
const opts = JSON.parse(process.argv[1])
const chunks = []
try { fs.writeFileSync('/proc/self/oom_score_adj', '1000') } catch {}
// (SIGKILL: an ordinary exit waits for the drawing to end)
const look = () => {
  if (Number(/VmData:\\s+(\\d+)/.exec(fs.readFileSync('/proc/self/status', 'latin1'))[1]) * 1024 <= opts.data) return
  fs.writeSync(2, 'spent')
  process.kill(process.pid, 'SIGKILL')
}
let looking = null
// (no /proc: a Mac, which has no such limit either)
try { look(); looking = setInterval(look, 2) } catch {} // per-pod: a drawing's own process, for as long as it draws
process.stdin.on('data', (chunk) => chunks.push(chunk))
// Letters are measured and emoji drawn at this size, then scaled: the size the emoji font's pictures are made at.
const EM = 109
const mark = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const span = (text, style) => {
  const set = { font_family: (style['font-family'] || 'sans-serif').replace(/'/g, ''), font_weight: { bold: '700' }[style['font-weight']] || (/^[1-9]00$/.test(style['font-weight']) ? style['font-weight'] : '400'), font_style: style['font-style'] === 'italic' ? 'italic' : 'normal', font_size: EM * 1024, ...(style['xml:lang'] && { lang: style['xml:lang'] }) }
  return '<span' + Object.entries(set).map(([k, v]) => ' ' + k + '="' + mark(String(v)) + '"').join('') + '>' + mark(text) + '</span>'
}
const drawnAs = (text) => sharp({ text: { text, rgba: true, dpi: 72 } })
const BAR = span('|', { 'xml:lang': 'en' })
const widths = new Map()
// How far a piece of words moves the pen, in em: between two bars, less the bars alone.
const barred = (text, style) => {
  const key = JSON.stringify([text, style['font-family'], style['font-weight'], style['font-style'], style['xml:lang']])
  if (!widths.has(key)) widths.set(key, drawnAs(BAR + (text && span(text, style)) + BAR).raw().toBuffer({ resolveWithObject: true }).then(({ info }) => info.width))
  return widths.get(key)
}
const widthOf = async (text, style, guess) => {
  try {
    return (await barred(text, style) - await barred('', {})) / EM
  } catch {
    return guess
  }
}
// Each emoji is drawn once for the sizes it is used at: twice as tall as it is shown (scale: the picture's points for one of
// its units), or the size its font holds.
let scale = 1
const emoji = new Map()
const draw = async (text, tall, id) => {
  try {
    const { data, info } = await drawnAs(span(text, { 'font-family': 'emoji' })).raw().toBuffer({ resolveWithObject: true })
    const picture = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    return { data: await (tall < EM ? picture.resize({ height: tall }) : picture).png().toBuffer(), w: info.width / EM, h: info.height / EM, id }
  } catch {
    return null
  }
}
const pictureOf = (text, size) => {
  const tall = [32, 64].find((step) => step >= 2 * size * scale) || EM
  const key = tall + text
  if (!emoji.has(key)) emoji.set(key, draw(text, tall, 'sb-emoji-' + emoji.size))
  return emoji.get(key)
}
const n = (value) => String(Math.round(value * 1000) / 1000)
async function setLine({ x, y, size, anchor, spacing, opacity, fillOpacity, room, style, pieces }) {
  const set = []
  let width = 0
  for (const piece of pieces) {
    const drawn = piece.emoji ? await pictureOf(piece.emoji, size) : null
    const em = drawn ? drawn.w : await widthOf(piece.emoji || piece.text || ' '.repeat(piece.space), style, piece.guess)
    set.push({ ...piece, drawn, at: width })
    width += em * size + spacing * (piece.count || 1)
  }
  const left = x - (anchor === 'end' ? width : anchor === 'middle' ? width / 2 : 0)
  const attrs = Object.entries(style).map(([k, v]) => ' ' + k + '="' + mark(v) + '"').join('')
  const through = (opacity ?? 1) * (fillOpacity ?? 1)
  // Narrowed about the point it is set from, so it stays on the side it is aligned to.
  const narrow = room && width > room ? ' transform="translate(' + n(x) + ' 0) scale(' + n(room / width) + ' 1) translate(' + n(-x) + ' 0)"' : ''
  return '<g' + narrow + (through === 1 ? '' : ' opacity="' + n(through) + '"') + '>' + set.map(({ drawn, at, text, emoji: letter }) => {
    // An emoji's picture stands on the line as the font sets it: 0.93 em above it.
    if (drawn) return '<use href="#' + drawn.id + '" transform="translate(' + n(left + at) + ' ' + n(y - 0.93 * size) + ') scale(' + n(size) + ')"/>'
    return text || letter ? '<text x="' + n(left + at) + '" y="' + n(y) + '" font-size="' + n(size) + '"' + (spacing ? ' letter-spacing="' + n(spacing) + '"' : '') + attrs + '>' + mark(text || letter) + '</text>' : ''
  }).join('') + '</g>'
}
async function setLines(parts) {
  const [root] = /<svg[^>]*>/.exec(parts[0]) || ['']
  const said = (name) => new RegExp('\\\\s' + name + '="([^"]*)"').exec(root)?.[1] || ''
  scale = (parseFloat(said('width')) / said('viewBox').trim().split(/[\\s,]+/)[2] || 1) * opts.density / 72
  const out = []
  for (const part of parts) out.push(typeof part === 'string' ? part : await setLine(part))
  const drawn = (await Promise.all(emoji.values())).filter(Boolean)
  const defs = drawn.map(({ id, data, w, h }) => '<image id="' + id + '" width="' + n(w) + '" height="' + n(h) + '" href="data:image/png;base64,' + data.toString('base64') + '"/>').join('')
  return Buffer.from(out.join('').replace(/<svg[^>]*>/, (root) => root + '<defs>' + defs + '</defs>'))
}
process.stdin.on('end', async () => {
  let read = false
  try {
    const sent = Buffer.concat(chunks)
    const input = sharp(opts.lines ? await setLines(JSON.parse(sent.toString('utf8'))) : sent, { density: opts.density, limitInputPixels: opts.limitInputPixels })
    const meta = await input.metadata()
    if (meta.format !== 'svg') throw new Error('not an svg')
    read = true
    let pipeline = input
    if (opts.resize) pipeline = pipeline.resize(opts.resize)
    // A JPEG (an export's PDF page) is flattened on the page's color: nothing for the app to decode.
    const png = opts.raw
      ? await pipeline.flatten({ background: opts.background || '#ffffff' }).toColourspace('srgb').raw().toBuffer()
      : opts.jpeg
      ? await pipeline.flatten({ background: opts.background || '#ffffff' }).jpeg({ quality: opts.jpeg, mozjpeg: false }).toBuffer()
      : await pipeline.png({ compressionLevel: opts.compressionLevel }).toBuffer()
    if (looking) look()
    const head = Buffer.from(JSON.stringify({ width: meta.width, height: meta.height, ...(opts.raw && { bytes: png.length }) }) + '\\n')
    process.stdout.write(Buffer.concat([head, png]), () => process.exit(0))
  } catch (error) {
    process.stderr.write(String((error && error.message) || error).slice(0, 500))
    process.exit(read ? 3 : 2)
  }
})
`

export { SvgRenderError }

const spent = () => Object.assign(new SvgRenderError('too-large', 'That image is too large to draw.'), { spent: true })

export function renderInChild(svg, opts, timeoutMs, most) {
  return new Promise((resolve, reject) => {
    const child = startSharp(CHILD, { heapMB: 256, most, over: OVER_BYTES, args: [JSON.stringify({ ...opts, data: dataLimit(most) })], env: { ...fontEnv(), ...LEAN }, stdio: ['pipe', 'pipe', 'pipe'] })
    const out = []
    let outBytes = 0, about = null, dots = null, filled = 0
    let err = ''
    let settled = false
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) {
        child.kill('SIGKILL')
        reject(error)
      } else resolve(value)
    }
    const timer = setTimeout(() => finish(new SvgRenderError('timeout', 'That image took too long to draw.')), timeoutMs)
    child.stdout.on('data', (chunk) => {
      outBytes += chunk.length
      if (outBytes > MAX_OUTPUT_BYTES) return finish(new SvgRenderError('too-large', 'That image is too large to draw.'))
      // (dots are many and pass by in their thousands: they go straight to their place, and nothing is held twice)
      if (dots) { filled += chunk.copy(dots, filled); return }
      out.push(chunk)
      if (!opts.raw || out.length > 1) return
      const newline = chunk.indexOf(10)
      try { about = JSON.parse(chunk.subarray(0, newline).toString('utf8')) } catch { return }
      if (!(about.bytes > 0 && about.bytes <= MAX_OUTPUT_BYTES)) return
      // (a buffer that may be resized is given back to the system as soon as nobody holds it; others of this size stay with the process for minutes)
      dots = new Uint8Array(new ArrayBuffer(about.bytes, { maxByteLength: about.bytes }), 0, about.bytes); filled = chunk.copy(dots, 0, newline + 1)
    })
    child.stderr.on('data', (chunk) => { err = (err + chunk).slice(-1000) })
    child.on('error', (error) => finish(new SvgRenderError('failed', error.message)))
    child.on('close', (code, signal) => {
      // it needed more memory than it may have, and ended itself
      if (err.endsWith('spent')) return finish(spent())
      // ended from outside (the system was short of memory): another time it may work
      if (signal === 'SIGKILL' || signal === 'SIGTERM') return finish(Object.assign(new SvgRenderError('failed', TRY_AGAIN), { crowded: true }))
      // it is an SVG, but drawing it took more than the process may have
      if (code === 3 || signal) return finish(spent())
      if (code !== 0) return finish(new SvgRenderError('invalid', `That image could not be drawn${err ? `: ${err.trim()}` : '.'}`))
      if (dots) return finish(filled === dots.length ? null : new SvgRenderError('failed', 'The image renderer gave no answer.'), { png: dots, width: about.width, height: about.height })
      const all = Buffer.concat(out)
      const newline = all.indexOf(10)
      if (newline < 0) return finish(new SvgRenderError('failed', 'The image renderer gave no answer.'))
      try {
        const meta = JSON.parse(all.subarray(0, newline).toString('utf8'))
        finish(null, { png: all.subarray(newline + 1), width: meta.width, height: meta.height })
      } catch (error) {
        finish(new SvgRenderError('failed', error.message))
      }
    })
    child.stdin.on('error', () => {}) // the child may be killed before it has read everything
    child.stdin.end(Buffer.isBuffer(svg) ? svg : Buffer.from(String(svg), 'utf8'))
  })
}

/**
 * How a public share picture is drawn: anyone may ask for one and its shapes are a person's own, so it has a short time (a
 * usual one takes a fraction of a second), and all of them together take turns as one person.
 */
export const SHARE_PICTURE = Object.freeze({ density: 72, timeoutMs: 3000, limitInputPixels: 4e6, waitMs: 8000, who: 'share pictures' })

const inHand = [] // who each drawing being made or waiting is for
const busy = () => new SvgRenderError('busy', 'Too many images are being drawn right now. Try again shortly.')

/** A piece with how many letters it has and, for words, about how wide they are (when the child cannot measure them). */
const counted = (piece) => {
  if (piece.space) return { ...piece, count: piece.space, guess: piece.space * 0.28 }
  const text = piece.emoji || piece.text
  return { ...piece, count: [...text.replaceAll('\u200f', '')].length, guess: widthOfLetters(text) }
}

// A PNG of an SVG, with its drawn width and height. Refuses with an SvgRenderError whose code is
// 'too-large', 'busy', 'timeout', 'invalid' or 'failed' (worth trying again). who: the person it is for (people take turns).
// jpeg: a quality (1-100) draws a JPEG instead, flat on background (the bytes still come back as png). raw: its dots,
// 3 numbers each, flat on background, in place of a file. waitMs: how long to wait for a turn at most. mostWork: refuses at once, with .words, a drawing whose text alone would take the renderer longer
// (textWork's µs; an export's: anything else is drawn, as long as it is done in time).
export async function renderSvgToPng(svg, {
  density = 72,
  resize = null,
  compressionLevel = 6,
  timeoutMs = 10000,
  maxInputBytes = 5 * 1024 * 1024,
  limitInputPixels = 40e6,
  jpeg = null,
  raw = false,
  background = null,
  waitMs,
  who,
  mostWork = Infinity,
} = {}) {
  const size = Buffer.isBuffer(svg) ? svg.length : Buffer.byteLength(String(svg))
  if (size > maxInputBytes) throw new SvgRenderError('too-large', 'That image is too large to draw.')
  if (inHand.length >= MAX_IN_HAND || inHand.filter((one) => one === who).length >= MAX_EACH) throw busy()
  inHand.push(who)
  try {
    const { svg: plain, pixels } = withPlainPictures(svg)
    // (a drawing that comes as bytes is a person's own file: it is drawn as it is)
    const text = typeof svg === 'string'
    const [width, height] = ['width', 'height'].map((name) => (density / 72) * parseFloat(new RegExp(`^[^<]*<svg[^>]*\\s${name}="([\\d.]+)`).exec(text ? plain : '')?.[1] || 1))
    const work = (set) => (text && mostWork < Infinity ? textWork(plain, { width, height }, set) : 0)
    if (work() > mostWork) throw wordy()
    const lines = text ? linesToSet(plain) : null
    if (mostWork < Infinity && (lines?.more || work(lines) > mostWork)) throw wordy()
    const sent = lines ? JSON.stringify(lines.parts.map((part) => (typeof part === 'string' ? part : { ...part, pieces: part.pieces.map(counted) }))) : plain
    const quality = Number.isInteger(jpeg) && jpeg >= 1 && jpeg <= 100 ? jpeg : null
    const draw = (most, need = most) => pictureTurn({ who, pixels: limitInputPixels + pixels, bytes: size, need, waitMs }, () => {
      endPictureHelper()
      return renderInChild(sent, { ...(lines && { lines: true }), density, resize, compressionLevel, limitInputPixels, ...(raw ? { raw: true, background } : quality && { jpeg: quality, background }) }, timeoutMs, most)
    })
    let again = 1
    const inTurn = (most, need) => draw(most, need).catch((error) => {
      if (error.spent && most < MOST_BYTES) return inTurn(MOST_BYTES)
      // (the server had no room: back in line, to wait until it has)
      if (error.crowded && again > 0) { again -= 1; return inTurn(most, Math.max(most, LARGE + 1)) }
      // (words that take this server so long will the next time too)
      if (error.code === 'timeout' && work(lines) > mostWork / 2) throw wordy()
      throw error
    })
    return await inTurn(USUAL_BYTES)
  } catch (error) {
    if (error.alone) throw new SvgRenderError('too-large', 'That image is too large to draw.')
    throw error.code === 'busy' ? busy() : error
  } finally {
    inHand.splice(inHand.indexOf(who), 1)
  }
}
