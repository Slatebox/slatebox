// A picture someone sent or a page named (PNG, JPEG, WebP or GIF) is decoded in a process of its own, one at a time on
// this server. A few megabytes of file can take hundreds of megabytes while they are decoded; here that memory is never
// the app's, is never taken twice at once, and all comes back when the process ends (after a short rest, or at once when
// it has grown). A decode cannot be stopped from inside: one that takes too long ends with its process.
//
// What a picture will take is worked out from its first bytes (picture-header.mjs) before anything is decoded, and
// before it waits; one that would take too much is refused. One turn at a time, shared with the SVG renderer (picture-turns.mjs).
// MIT, runs without Meteor (scripts/picture-worker.test.mjs).
import { whenShort } from './memory-room.mjs'
import { heldBytes, pictureHeader } from './picture-header.mjs'
import { LARGE, pictureTurn } from './picture-turns.mjs'
import { MOST_BYTES, REST_BYTES, startSharp } from './sharp-process.mjs'

export const PICTURE_LIMITS = Object.freeze({
  /** Most pixels a picture may have. */
  maxPixels: 40_000_000,
  /** Most a decoder may hold of one, and what is written of it, together (heldBytes, writtenBytes). */
  maxHeldBytes: 420 * 1024 * 1024,
  /** Most bytes that come back to the app. */
  maxMadeBytes: 32 * 1024 * 1024,
  /** One picture's time, once it is its turn. */
  timeoutMs: 20_000,
  /** The process ends after this long with nothing to do, or when it holds more than this after a picture. */
  idleMs: 10_000,
  restartBytes: 256 * 1024 * 1024,
})

/** code: 'too-many-pixels', 'too-many-together' (as 'file'), 'too-large' (what was made of it), 'unreadable', 'timeout', 'busy' or 'failed'. */
export class PictureError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'PictureError'
    this.code = code
  }
}

// What the process does with one picture: { bytes, job } → { data, width, height, channels, format }.
//   job: { pixels, inOrder, maxMadeBytes, upright, maxSide, failOn, as, options }
//   pixels, inOrder: what its first bytes said. One the decoder reads otherwise is refused.
//   upright: turned by its EXIF note. as: 'png', 'jpeg', 'webp' (options: that writer's own), 'raw' (bare pixels, with see-through), or
//   'photo': written again from its bare pixels, a JPEG or (with see-through parts) a PNG, so nothing the file carried
//   (EXIF, a PNG's text chunks) is left. With no as: the format it came in.
//   'file': made ready for a file people download, a PNG or JPEG of at most job.most bytes. asItIs: only read to its last
//   row (a good header says nothing about a file cut short), and the answer is { asItIs: true }. Any other is decoded once
//   and drawn again, no larger than job.maxSide, then smaller (job.side at most) until it fits.
const CHILD = `
const sharp = require('sharp')
sharp.cache(false)
sharp.concurrency(1)
// If the server's memory ever runs out, this process goes first, not the app.
try { require('fs').writeFileSync('/proc/self/oom_score_adj', '1000') } catch {}
async function draw(bytes, job) {
  const source = sharp(bytes, { limitInputPixels: false, failOn: job.failOn || 'error' })
  const { width, height, isProgressive, hasAlpha, orientation } = await source.metadata()
  if (width * height > job.pixels || (isProgressive && job.inOrder)) throw new Error('pixel limit')
  if (job.asItIs && orientation > 1) throw new Error('turned')
  let picture = job.upright ? source.rotate() : source
  if (job.maxSide) picture = picture.resize({ width: job.maxSide, height: job.maxSide, fit: 'inside', withoutEnlargement: true })
  const whole = { resolveWithObject: true }
  if (job.asItIs) {
    await source.resize({ width: 16, height: 16, fit: 'fill' }).raw().toBuffer()
    return { asItIs: true }
  }
  if (job.as === 'file') {
    const { data, info } = await picture.toColourspace('srgb').raw({ depth: 'uchar' }).toBuffer(whole)
    let side = Math.max(info.width, info.height)
    const written = () => {
      const fresh = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
      return (hasAlpha ? fresh.png() : fresh.jpeg({ quality: 85 })).toBuffer(whole)
    }
    let made = await written()
    // (a picture's bytes go with its area: the first guess is nearly always small enough)
    for (let tries = 0; tries < 6 && side > 64 && made.data.length > job.most; tries += 1) {
      side = Math.max(64, Math.min(job.side, Math.round(side * Math.min(0.95, 0.97 * Math.sqrt(job.most / made.data.length)))))
      made = await written()
    }
    return made
  }
  if (job.as === 'raw') return (picture.ensureAlpha().raw()).toBuffer(whole)
  if (!job.as) return picture.toBuffer(whole)
  if (job.as !== 'photo') return (picture[job.as](job.options || {})).toBuffer(whole)
  const { data, info } = await picture.toColourspace('srgb').raw({ depth: 'uchar' }).toBuffer(whole)
  const fresh = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
  // (mozjpeg would make a phone's photo 5% smaller and take 0.7 s more of a turn that everyone else is waiting for)
  return (hasAlpha ? fresh.png({ compressionLevel: 9 }) : fresh.jpeg({ quality: job.quality || 85, progressive: true })).toBuffer(whole)
}
process.on('message', async ({ bytes, job }) => {
  let said
  try {
    const { data, info, asItIs } = await draw(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length), job)
    if (data?.length > job.maxMadeBytes) throw new Error('made too large')
    said = asItIs ? { asItIs } : { data, width: info.width, height: info.height, channels: info.channels, format: info.format }
  } catch (error) {
    said = { error: String((error && error.message) || error).slice(0, 500) }
  }
  process.send({ ...said, holds: process.memoryUsage.rss() })
})
process.on('disconnect', () => process.exit(0))
`

/** The longest side of a picture that is drawn again for a file only for its kind or the way it is turned. */
const FILE_SIDE = 2560
const tooManyPixels = () => new PictureError('too-many-pixels', 'That picture has too many pixels.')
// (fewer than the most, but stored in a way that takes too much to read)
const tooMuch = () => Object.assign(new PictureError('too-many-pixels', 'That picture is too large to read. Try a smaller one.'), { stored: true })
const NO_MEMORY = /insufficient memory|out of memory|cannot allocate|unable to allocate/i

let helper = null // { child, answer(error, said), idle, holds: its memory after the last picture }
function start() {
  const child = startSharp(CHILD, {
    heapMB: 128,
    // (large pieces of memory go back to the system as soon as they are let go)
    env: { MALLOC_MMAP_THRESHOLD_: '1048576' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    serialization: 'advanced',
  })
  const mine = { child, answer: () => {}, idle: null, holds: 0 }
  const gone = (why, crowded = false) => {
    if (helper === mine) helper = null
    clearTimeout(mine.idle)
    mine.answer(Object.assign(new PictureError('failed', why), { crowded }))
  }
  child.on('error', (error) => gone(error.message))
  // (ended from outside: the system was short of memory)
  child.on('exit', (code, signal) => gone('The picture could not be read.', signal === 'SIGKILL'))
  child.on('message', (said) => mine.answer(null, said))
  // An idle one does not keep the app from ending.
  child.unref()
  child.channel?.unref()
  return mine
}
function end(mine) {
  if (helper === mine) helper = null
  clearTimeout(mine.idle)
  mine.child.kill('SIGKILL')
}
/** Ends the process when it is resting, so what it still holds is free for a drawing (render-svg.mjs, in its turn). */
export const endPictureHelper = () => { if (helper) end(helper) }
whenShort(endPictureHelper) // (only while nothing is being read: picture-turns.mjs)

const drawOne = (bytes, job, timeoutMs, need) =>
  new Promise((resolve, reject) => {
    // what it still holds of the last one leaves too little for this one
    if (helper && helper.holds + need - REST_BYTES > MOST_BYTES) end(helper)
    helper ??= start()
    const mine = helper
    clearTimeout(mine.idle)
    const settle = (error, said) => {
      clearTimeout(timer)
      mine.answer = () => {}
      if (error) {
        end(mine)
        return reject(error)
      }
      mine.holds = said.holds
      const spent = NO_MEMORY.test(said.error || '')
      if (spent || said.holds > PICTURE_LIMITS.restartBytes) end(mine)
      else mine.idle = setTimeout(() => end(mine), PICTURE_LIMITS.idleMs).unref()
      if (spent) return reject(Object.assign(new PictureError('failed', 'The picture could not be read.'), { spent }))
      if (said.error === 'turned') return reject(new PictureError('turned', 'That picture is stored turned.'))
      if (said.error) return reject(/pixel limit/i.test(said.error) ? tooManyPixels() : said.error === 'made too large' ? new PictureError('too-large', 'That picture is too large.') : Object.assign(new PictureError('unreadable', 'That picture could not be read.'), { said: said.error }))
      if (said.asItIs) return resolve({ asItIs: true })
      const { data, width, height, channels, format } = said
      resolve({ data: Buffer.from(data.buffer, data.byteOffset, data.length), width, height, channels, format })
    }
    const timer = setTimeout(() => settle(new PictureError('timeout', 'That picture took too long to read.')), timeoutMs)
    mine.answer = settle
    mine.child.send({ bytes, job }, (error) => { if (error) settle(new PictureError('failed', error.message)) })
  })

// What is written may be held whole too: bare pixels, and most for a JPEG or WebP, whose writers look at all of it first.
// For a file, the picture is kept as bare pixels beside its writer, who may start again several times.
function writtenBytes({ kind, width, height, channels }, { as = kind, maxSide = Infinity, asItIs = false }) {
  if (asItIs) return 0
  const shrink = Math.min(1, maxSide / Math.max(width, height)) ** 2
  if (as === 'file') return width * height * shrink * channels * 4
  return as === 'png' ? 0 : width * height * shrink * channels * (as === 'raw' ? 1 : as === 'webp' ? 2 : 3)
}

/**
 * One picture, drawn again: { data, width, height, channels, format }, or PictureError. bytes: a PNG, JPEG, WebP or GIF, by
 * its first bytes. who: the person it is for (people take turns). maxPngInOrder: the most a PNG read a few rows at a time
 * may have, when more than maxPixels. waitMs: how long it may wait. The rest of the job is CHILD's, above.
 * as 'file' (most, side): a PNG or JPEG that is upright and small enough goes in as it is, { asItIs: true }, and may have
 * maxInOrder pixels when it is read a few rows at a time. The answer says its pixels too. left(): how many it may take of
 * what the whole file may; stillWanted(): false once nobody waits for it. Both are asked when its turn comes.
 */
export async function drawPicture(bytes, asked = {}) {
  const { who, waitMs, timeoutMs = PICTURE_LIMITS.timeoutMs, maxPixels = PICTURE_LIMITS.maxPixels, maxPngInOrder = 0, maxMadeBytes = PICTURE_LIMITS.maxMadeBytes, maxInOrder = 0, left = null, stillWanted = null, isTurned = false, ...job } = asked
  const header = pictureHeader(bytes)
  if (!header) throw new PictureError('unreadable', 'That picture could not be read.')
  const pixels = header.width * header.height
  if (job.as === 'file') {
    header.turned ||= isTurned
    job.asItIs = (header.kind === 'png' || header.kind === 'jpeg') && !header.turned && bytes.length <= job.most
    job.upright = !job.asItIs
    if (!job.asItIs) job.maxSide = bytes.length > job.most ? job.side : FILE_SIDE
  }
  const inOrder = !header.inOrder ? 0 : job.asItIs ? maxInOrder : header.kind === 'png' && job.as !== 'file' ? maxPngInOrder : 0
  if (pixels > Math.max(maxPixels, inOrder)) throw tooManyPixels()
  const held = heldBytes(header, job) + writtenBytes(header, job)
  if (held > PICTURE_LIMITS.maxHeldBytes) throw tooMuch()
  const need = REST_BYTES + held + bytes.length
  const draw = async () => {
    if (stillWanted && !stillWanted()) throw new PictureError('timeout', 'That picture took too long to read.')
    if (left && pixels > left()) throw new PictureError('too-many-together', 'Those pictures have too many pixels together.')
    const drawn = await drawOne(bytes, { ...job, pixels, inOrder: header.inOrder, maxMadeBytes }, timeoutMs, need)
    return job.as === 'file' ? { ...drawn, pixels } : drawn
  }
  try {
    // (a process that ended by itself is no fault of the picture's: once more, with a new one)
    // One that the system ended goes back in line, to wait until there is room.
    const inTurn = (least, again) =>
      pictureTurn({ who, pixels, bytes: bytes.length, need: Math.max(need, least), waitMs }, () => draw().catch((error) => { if (error.code === 'failed' && !error.crowded) return draw(); throw error }))
        .catch((error) => { if (error.crowded && again > 0) return inTurn(LARGE + 1, again - 1); throw error })
    return await inTurn(0, 1)
  } catch (error) {
    // (its first bytes did not say it is turned or mirrored: it is drawn again after all)
    if (error.code === 'turned') return drawPicture(bytes, { ...asked, isTurned: true })
    if (error.alone) throw tooMuch()
    throw error.code === 'busy' ? Object.assign(new PictureError('busy', error.message), { noRoom: !!error.noRoom }) : error.spent ? tooMuch() : error
  }
}
