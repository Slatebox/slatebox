// A picture someone sent is decoded in a process of its own, one at a time (server/common/picture-worker.mjs): its size is
// checked by its header first, its memory comes back, one that takes too long ends, and nothing in the app decodes one itself.
// Run: node --test scripts/picture-worker.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { cleanPhoto } from '../web/app/server/common/photo-clean.mjs'
import { MEMORY } from '../web/app/server/common/memory-room.mjs'
import { pictureHeader } from '../web/app/server/common/picture-header.mjs'
import { drawPicture, endPictureHelper, PICTURE_LIMITS } from '../web/app/server/common/picture-worker.mjs'
import { renderSvgToPng } from '../web/app/server/common/render-svg.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const plain = (width, height, channels = 3) => sharp({ create: { width, height, channels, background: channels === 4 ? { r: 40, g: 90, b: 200, alpha: 0.5 } : '#2858c8' }, limitInputPixels: false })
const MB = 1024 * 1024
// This process's helpers: [{ pid, rss }] (the ps that asks is not one).
// (maxBuffer: every process of the machine with its whole command line; on a busy build machine that is more than the default 1 MB)
const helpers = (its = 'process.on') => execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,command='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').map((line) => line.trim().split(/\s+/)).filter(([, parent, , ...command]) => Number(parent) === process.pid && command.join(' ').includes(its)).map(([pid, , rss]) => ({ pid, rss: rss * 1024 }))
const later = (ms) => new Promise((next) => { setTimeout(next, ms) })
const cleanliness = (error) => [error.status, error.code]

test('a picture of too many pixels is refused by its header, of every kind and way of storing it; one read in order may have more', async () => {
  const [side, small] = [6400, 3000]
  const frames = await sharp(Buffer.alloc(small * small * 5 * 3, 90), { raw: { width: small, height: small * 5, channels: 3, pageHeight: small }, limitInputPixels: false }).gif({ effort: 1 }).toBuffer()
  const kinds = {
    'a lossless WebP': await plain(side, side).webp({ lossless: true, effort: 0 }).toBuffer(),
    'a GIF': await plain(side, side).gif({ effort: 1 }).toBuffer(),
    'a JPEG in passes': await plain(side, side).jpeg({ progressive: true, quality: 40 }).toBuffer(),
    'a PNG in passes': await plain(side, side).png({ progressive: true, compressionLevel: 1 }).toBuffer(),
    'a JPEG in order': await plain(side, side).jpeg({ quality: 40 }).toBuffer(),
    'a PNG in order': await plain(side, side).png({ compressionLevel: 1 }).toBuffer(),
  }
  for (const [kind, bytes] of Object.entries(kinds)) {
    await assert.rejects(drawPicture(bytes, { as: 'png', maxSide: 100 }), { code: 'too-many-pixels' }, kind)
    await assert.rejects(cleanPhoto(bytes, { kinds: ['jpeg', 'png', 'webp', 'gif'] }), (error) => { assert.deepEqual(cleanliness(error), [413, 'photo_too_large'], kind); return true })
    const more = drawPicture(bytes, { as: 'png', maxSide: 100, maxPngInOrder: 50_000_000 })
    if (kind === 'a PNG in order') assert.equal((await more).width, 100, kind)
    else await assert.rejects(more, { code: 'too-many-pixels' }, kind)
  }
  // an animation is as large as its first picture: 5 of 9 megapixels are one of 9
  assert.deepEqual([(await drawPicture(frames, { as: 'png', maxSide: 100, maxPixels: 10_000_000 })).height], [100])
})

test('one process reads them all, one at a time, and what a picture took comes back', { timeout: 60_000 }, async () => {
  // Just inside the limit and stored in passes: some 300 MB each while it is read.
  const heavy = await plain(6300, 6300).jpeg({ progressive: true, quality: 40, chromaSubsampling: '4:4:4' }).toBuffer()
  const before = process.memoryUsage.rss()
  const order = []
  const all = Promise.all(Array.from({ length: 6 }, (_, i) => cleanPhoto(Buffer.concat([heavy, Buffer.from(`${i}`)])).then((made) => { order.push(i); assert.equal(made.width, 2560) })))
  let most = 0
  const watch = setInterval(() => { most = Math.max(most, helpers().length) }, 40).unref()
  await all
  clearInterval(watch)
  assert.deepEqual(order, [0, 1, 2, 3, 4, 5])
  assert.equal(most, 1, 'never two at once')
  const [left] = helpers()
  assert.ok(!left || left.rss <= PICTURE_LIMITS.restartBytes + 40 * MB, `the helper holds ${Math.round(left?.rss / MB)} MB after them`)
  assert.ok(process.memoryUsage.rss() - before < 200 * MB, 'and the app none of it')
})

test('one that takes too long ends with its process; the next is read as if nothing had happened', { timeout: 60_000 }, async () => {
  const slow = await plain(6000, 6000).webp({ lossless: true, effort: 0 }).toBuffer()
  const ok = await plain(40, 20).png().toBuffer()
  const [first, second] = await Promise.allSettled([drawPicture(slow, { as: 'photo', maxSide: 2560, timeoutMs: 1 }), drawPicture(ok, { as: 'photo' })])
  assert.equal(first.reason?.code, 'timeout')
  assert.deepEqual([second.value?.width, second.value?.height, second.value?.format], [40, 20, 'jpeg'])
  // one that dies on its own is read once more by a new process; when that dies too, it is only that picture's failure
  const kill = async () => { for (let i = 0; i < 400 && !helpers().length; i += 1) await new Promise((next) => { setTimeout(next, 5) }); const [{ pid }] = helpers(); process.kill(Number(pid), 'SIGKILL'); return pid }
  // (none is resting from the picture before: a large one starts a moment after it comes in, and that one would be ended)
  const rested = async () => { endPictureHelper(); while (helpers().length) await later(5) }
  await rested()
  const again = drawPicture(slow, { as: 'photo', maxSide: 2560 })
  await kill()
  assert.equal((await again).width, 2560)
  await rested()
  const dying = cleanPhoto(slow).then(() => assert.fail('it was read'), (error) => error)
  const first1 = await kill()
  while (helpers()[0]?.pid === first1) await new Promise((next) => { setTimeout(next, 5) })
  await kill()
  const said = await dying
  assert.deepEqual([...cleanliness(said), said.message], [503, 'not_read', "That didn't work this time. Try again."], 'never said of its kind')
  assert.equal((await drawPicture(ok, { as: 'photo' })).width, 40)
})

test('what a picture will take is known before it waits: too much is refused, and what is made of it has a limit', async () => {
  // turned, stored in passes, in four colors: 560 MB for 38 megapixels
  const upright = await plain(6200, 6200).toColourspace('cmyk').jpeg({ progressive: true, quality: 30 }).toBuffer()
  const note = Buffer.from('ffe1002245786966000049492a00080000000100120103000100000006000000000000000000', 'hex').subarray(0, 36)
  const flat = Buffer.concat([upright.subarray(0, 2), note, upright.subarray(2)])
  assert.deepEqual([pictureHeader(flat).channels, pictureHeader(flat).turned, pictureHeader(flat).inOrder], [4, true, false])
  assert.equal((await cleanPhoto(upright)).width, 2560, 'the same one upright is read')
  await assert.rejects(cleanPhoto(flat), (error) => { assert.deepEqual(cleanliness(error), [413, 'photo_too_large']); return true })
  const noise = await sharp(randomBytes(900 * 900 * 3), { raw: { width: 900, height: 900, channels: 3 } }).png().toBuffer()
  await assert.rejects(drawPicture(noise, { as: 'png', maxMadeBytes: 1_000_000 }), { code: 'too-large' })
  assert.equal((await drawPicture(noise, { as: 'png', maxSide: 300, maxMadeBytes: 1_000_000 })).width, 300)
})

test('a reading that runs short of memory is tried once more in a new process, then the picture is too large, in plain words', { timeout: 60_000 }, async () => {
  const ok = await plain(20, 20).png().toBuffer()
  await drawPicture(ok, { as: 'png' })
  const [{ pid }] = helpers()
  // (the writer names the value it was given, so its error reads as the decoder's does)
  await assert.rejects(drawPicture(ok, { as: 'jpeg', options: { quality: 'insufficient memory' } }), { code: 'too-many-pixels', message: 'That picture is too large to read. Try a smaller one.' })
  assert.equal((await drawPicture(ok, { as: 'png' })).width, 20)
  assert.notEqual(helpers()[0].pid, pid, 'a new process')
  await assert.rejects(drawPicture(ok.subarray(0, 60), { as: 'png' }), { code: 'unreadable', message: 'That picture could not be read.' })
})

test('one whose process the system ends goes back in line and is read when the server has room; a drawing too', { timeout: 60_000 }, async () => {
  const before = MEMORY.at
  const ITS = "require('sharp')" // (a drawing's process too)
  MEMORY.at = mkdtempSync(join(tmpdir(), 'memory-room-'))
  const left = (mb) => { for (const [name, said] of Object.entries({ max: 2000 * MB, current: (2000 - mb) * MB, stat: 'anon 5\ninactive_file 0' })) writeFileSync(join(MEMORY.at, `memory.${name}`), `${said}\n`) }
  const ended = async () => {
    for (let i = 0; i < 400 && !helpers(ITS).length; i += 1) await later(5)
    process.kill(Number(helpers(ITS)[0].pid), 'SIGKILL')
  }
  try {
    const noise = await sharp(randomBytes(1500 * 1500 * 3), { raw: { width: 1500, height: 1500, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer()
    const slow = () => drawPicture(noise, { as: 'webp', options: { lossless: true, effort: 6 } }) // (seconds to write)
    const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="3000"><filter id="f"><feTurbulence baseFrequency="0.9" numOctaves="4"/></filter><rect width="3000" height="3000" filter="url(#f)"/></svg>'
    for (const [work, width] of [[slow, 1500], [() => renderSvgToPng(drawing, { timeoutMs: 30_000 }), 3000]]) {
      left(50)
      endPictureHelper()
      while (helpers(ITS).length) await later(5)
      let done = false
      const made = work().finally(() => { done = true })
      await ended()
      await later(1000)
      assert.deepEqual([done, helpers(ITS).length], [false, 0], 'it waits, and nothing is started')
      left(900)
      assert.equal((await made).width, width)
    }
    // never any room, and nobody else in line
    left(50)
    endPictureHelper()
    while (helpers(ITS).length) await later(5)
    const never = assert.rejects(slow(), { code: 'busy' })
    await ended()
    await never
  } finally {
    MEMORY.at = before
    endPictureHelper()
  }
})

test('a picture says its size, or is not read at all', async () => {
  const size = async (made) => { const h = pictureHeader(await made); return h && [h.kind, h.width, h.height, h.inOrder] }
  assert.deepEqual(await size(plain(41, 23).png().toBuffer()), ['png', 41, 23, true])
  assert.deepEqual(await size(plain(41, 23).png({ progressive: true }).toBuffer()), ['png', 41, 23, false])
  assert.deepEqual(await size(plain(41, 23).jpeg().toBuffer()), ['jpeg', 41, 23, true])
  assert.deepEqual(await size(plain(41, 23).jpeg({ progressive: true }).toBuffer()), ['jpeg', 41, 23, false])
  assert.deepEqual(await size(plain(41, 23).gif().toBuffer()), ['gif', 41, 23, false])
  for (const lossless of [true, false]) assert.deepEqual(await size(plain(41, 23, 4).webp({ lossless }).toBuffer()), ['webp', 41, 23, false])
  // a GIF may say it is small and hold a large picture
  const gif = await plain(300, 200).gif().toBuffer()
  gif.writeUInt16LE(1, 6); gif.writeUInt16LE(1, 8)
  assert.deepEqual(await size(gif), ['gif', 300, 200, false])
  // cut short anywhere, a size is said or nothing is, and nothing is thrown
  for (const bytes of [gif, await plain(41, 23).jpeg().toBuffer(), await plain(41, 23, 4).webp().toBuffer(), await plain(41, 23).png().toBuffer()]) for (let n = 0; n < Math.min(bytes.length, 700); n += 1) pictureHeader(bytes.subarray(0, n))
  await assert.rejects(drawPicture(Buffer.from('RIFF....WEBPno size here at all'), { as: 'png' }), { code: 'unreadable' })
})

test('too much waiting is refused as busy, in words that say to try again', { timeout: 60_000 }, async () => {
  const ok = await plain(40, 20).png().toBuffer()
  const mine = await Promise.allSettled(Array.from({ length: 16 }, () => cleanPhoto(ok, { who: 'one' })))
  const refused = mine.filter((one) => one.status === 'rejected').map((one) => one.reason)
  assert.equal(refused.length, 3, 'one is read and twelve wait')
  for (const error of refused) assert.deepEqual([...cleanliness(error), /Try again shortly/.test(error.message)], [503, 'busy', true])
  // a class: thirty people with a phone photo each all get theirs
  const phone = await plain(4032, 3024).jpeg({ quality: 60 }).toBuffer()
  const made = await Promise.all(Array.from({ length: 30 }, (_, i) => cleanPhoto(phone, { who: `pupil ${i}` })))
  assert.ok(made.every((one) => one.width === 2560))
})

test('each caller gets its kind: PNG, JPEG, WebP, bare pixels, or the one it came in', async () => {
  const see = await plain(300, 150, 4).png().toBuffer()
  for (const as of ['png', 'jpeg', 'webp']) assert.equal((await sharp((await drawPicture(see, { as, options: as === 'png' ? { compressionLevel: 9 } : { quality: 50 } })).data).metadata()).format, as)
  const raw = await drawPicture(see, { as: 'raw', maxSide: 30 })
  assert.deepEqual([raw.width, raw.height, raw.channels, raw.data.length], [30, 15, 4, 30 * 15 * 4])
  assert.equal((await drawPicture(await plain(300, 150).webp().toBuffer(), { maxSide: 100 })).format, 'webp')
  const small = await drawPicture(await plain(40, 20).png().toBuffer(), { maxSide: 1200 })
  assert.deepEqual([small.width, small.height, small.format], [40, 20, 'png'], 'never made larger')
  await assert.rejects(drawPicture(see.subarray(0, 120), { as: 'png' }), { code: 'unreadable' })
})

test('nothing on the server decodes a picture or draws an SVG but through the one line', () => {
  const root = new URL('../', import.meta.url)
  const files = ['web/app/server', 'enterprise/server', 'web/app/imports/api'].flatMap((folder) => readdirSync(new URL(folder, root), { recursive: true }).filter((name) => /\.(m?js|cjs|jsx|ts)$/.test(name) && !name.includes('node_modules')).map((name) => `${folder}/${name}`))
  const holding = (what) => files.filter((name) => what.test(readFileSync(new URL(name, root), 'utf8'))).sort()
  const packages = ['sharp', 'jimp', 'canvas', '@napi-rs/canvas', '@resvg/resvg-js', '@resvg/resvg-wasm', 'svg2png-wasm', 'pngjs', 'upng-js', 'jpeg-js', 'omggif', 'gifuct-js', 'gm', 'imagemagick', 'image-js', 'fast-png', '@jsquash/webp', 'skia-canvas', 'puppeteer', 'playwright'].join('|')
  // sharp by its name in any import or require
  assert.deepEqual(holding(new RegExp(`(?:\\bfrom|\\bimport|\\bimport\\(|\\brequire\\(|createRequire\\([^)]*\\)\\()\\s*['"](?:${packages})(?:/[^'"]*)?['"]`)), ['web/app/server/common/picture-worker.mjs', 'web/app/server/common/render-svg.mjs'], 'use drawPicture (picture-worker.mjs) or renderSvgToPng (render-svg.mjs)')
  assert.deepEqual(holding(/\bstartSharp\(/), ['web/app/server/common/picture-worker.mjs', 'web/app/server/common/render-svg.mjs', 'web/app/server/common/sharp-process.mjs'], 'their process, with its limit on memory')
  assert.deepEqual(holding(/\bpictureTurn\(/), ['web/app/server/common/picture-worker.mjs', 'web/app/server/common/render-svg.mjs'], 'each in its turn')
  // pdf-lib decodes a PNG in the app: only one this server drew (a certificate's: the letters of a name that no font here
  // holds, drawn through the one line just before)
  assert.deepEqual(holding(/\bembedPng\(/), ['web/app/imports/api/common/export-pdf.mjs', 'web/app/server/attestations/render.mjs', 'web/app/server/learn/certificate-render.mjs'])
})
