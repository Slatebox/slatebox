import { LARGE, pictureTurn } from './picture-turns.mjs'
import { endPictureHelper } from './picture-worker.mjs'
import { MOST_BYTES, startSharp } from './sharp-process.mjs'
import { SvgRenderError, withPlainPictures } from './svg-pictures.mjs'

// Drawing an SVG has no cost bound: a few filter primitives (feGaussianBlur, feMorphology) over a
// large canvas keep librsvg busy for minutes, and sharp cannot stop a render it has started. So an
// SVG is drawn in a child process that is killed when its time is up, with a limit on its memory (sharp-process.mjs) and
// one vips thread. It takes its turn with every other picture on this server (picture-turns.mjs), and is written again
// first with only the pictures inside it that can be read and are not too large (svg-pictures.mjs).
// At most this many are drawn or wait at once, and this many of one person's; any more are refused.
const MAX_IN_HAND = 40
const MAX_EACH = 10
// What the process may take: nearly every drawing fits in the first, and one that does not is drawn again with the second.
const USUAL_BYTES = 250 * 1024 * 1024
const TRY_AGAIN = "That didn't work this time. Try again."
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024

const CHILD = `
const sharp = require('sharp')
sharp.cache(false)
sharp.concurrency(1)
const opts = JSON.parse(process.argv[1])
const chunks = []
try { require('fs').writeFileSync('/proc/self/oom_score_adj', '1000') } catch {}
process.stdin.on('data', (chunk) => chunks.push(chunk))
process.stdin.on('end', async () => {
  let read = false
  try {
    const input = sharp(Buffer.concat(chunks), { density: opts.density, limitInputPixels: opts.limitInputPixels })
    const meta = await input.metadata()
    if (meta.format !== 'svg') throw new Error('not an svg')
    read = true
    let pipeline = input
    if (opts.resize) pipeline = pipeline.resize(opts.resize)
    // A JPEG (an export's PDF page) is flattened on the page's color: nothing for the app to decode.
    const png = opts.jpeg
      ? await pipeline.flatten({ background: opts.background || '#ffffff' }).jpeg({ quality: opts.jpeg, mozjpeg: false }).toBuffer()
      : await pipeline.png({ compressionLevel: opts.compressionLevel }).toBuffer()
    const head = Buffer.from(JSON.stringify({ width: meta.width, height: meta.height }) + '\\n')
    process.stdout.write(Buffer.concat([head, png]), () => process.exit(0))
  } catch (error) {
    process.stderr.write(String((error && error.message) || error).slice(0, 500))
    process.exit(read ? 3 : 2)
  }
})
`

export { SvgRenderError }

function renderInChild(svg, opts, timeoutMs, most) {
  return new Promise((resolve, reject) => {
    const child = startSharp(CHILD, { heapMB: 256, most, args: [JSON.stringify(opts)], stdio: ['pipe', 'pipe', 'pipe'] })
    const out = []
    let outBytes = 0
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
      out.push(chunk)
    })
    child.stderr.on('data', (chunk) => { if (err.length < 1000) err += chunk })
    child.on('error', (error) => finish(new SvgRenderError('failed', error.message)))
    child.on('close', (code, signal) => {
      // ended from outside (the system was short of memory): another time it may work
      if (signal === 'SIGKILL' || signal === 'SIGTERM') return finish(Object.assign(new SvgRenderError('failed', TRY_AGAIN), { crowded: true }))
      // it is an SVG, but drawing it took more than the process may have
      if (code === 3 || signal) return finish(Object.assign(new SvgRenderError('too-large', 'That image is too large to draw.'), { spent: true }))
      if (code !== 0) return finish(new SvgRenderError('invalid', `That image could not be drawn${err ? `: ${err.trim()}` : '.'}`))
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

// A PNG of an SVG, with its drawn width and height. Refuses with an SvgRenderError whose code is
// 'too-large', 'busy', 'timeout', 'invalid' or 'failed' (worth trying again). who: the person it is for (people take turns).
// jpeg: a quality (1-100) draws a JPEG instead, flat on background (the bytes still come back as png). waitMs: how long to
// wait for a turn at most.
export async function renderSvgToPng(svg, {
  density = 72,
  resize = null,
  compressionLevel = 6,
  timeoutMs = 10000,
  maxInputBytes = 5 * 1024 * 1024,
  limitInputPixels = 40e6,
  jpeg = null,
  background = null,
  waitMs,
  who,
} = {}) {
  const size = Buffer.isBuffer(svg) ? svg.length : Buffer.byteLength(String(svg))
  if (size > maxInputBytes) throw new SvgRenderError('too-large', 'That image is too large to draw.')
  if (inHand.length >= MAX_IN_HAND || inHand.filter((one) => one === who).length >= MAX_EACH) throw busy()
  inHand.push(who)
  try {
    const { svg: plain, pixels } = withPlainPictures(svg)
    const quality = Number.isInteger(jpeg) && jpeg >= 1 && jpeg <= 100 ? jpeg : null
    const draw = (most, need = most) => pictureTurn({ who, pixels: limitInputPixels + pixels, bytes: size, need, waitMs }, () => {
      endPictureHelper()
      return renderInChild(plain, { density, resize, compressionLevel, limitInputPixels, ...(quality && { jpeg: quality, background }) }, timeoutMs, most)
    })
    let again = 1
    const inTurn = (most, need) => draw(most, need).catch((error) => {
      if (error.spent && most < MOST_BYTES) return inTurn(MOST_BYTES)
      // (the server had no room: back in line, to wait until it has)
      if (error.crowded && again > 0) { again -= 1; return inTurn(most, Math.max(most, LARGE + 1)) }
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
