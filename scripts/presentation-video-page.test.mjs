// A video from the dialog to the finished file, in a browser: a small presentation, flat and in 3D, is made in each shape, and the
// file itself is opened again and looked at: how long it is, whether its pictures show something and move, whether it sounds. The
// same look at a file of black pictures and silence must find both, or it proves nothing. H.264 is not in the browser the other
// tests use: this wants Google Chrome, and says so where there is none. (Which shape is laid out how: presentation-video.test.mjs.)
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { playableDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { missing, openTimedPage, rowOf } from './lib/timed-page.mjs'

const ui = (path) => JSON.stringify(fileURLToPath(new URL(`../web/app/imports/ui/components/presentations/${path}`, import.meta.url)))
const ENTRY = `
import { closeVideo, openVideo } from ${ui('video/open.jsx')}
import { jobNow } from ${ui('video/job.mjs')}
import { makeFilm, weighed, whatItMakes } from ${ui('video/make.mjs')}
let row = null
window.ask = (given, shape) => {
  row = given
  window.Meteor.callAsync = async (name) => (name === 'presentations.forPlayer' ? { presentations: [{ ...row, slateJSON: undefined }] } : name === 'presentations.getSound' ? window.sound ?? null : null)
  return openVideo({ shareId: 'abc', title: row.name, slateJSON: row.slateJSON, shape, onClose: () => { window.gone = (window.gone ?? 0) + 1 } })
}
window.closeVideo = closeVideo
window.job = () => { const { state, share, seconds, bytes, error } = jobNow(); return { state, share, seconds, bytes, error } }
window.hosts = () => [...document.querySelectorAll('body > div')].filter((el) => el.style.contain === 'strict').length
window.can = async (width, height) => whatItMakes({ width, height }, 30)
/** Two seconds of black without a sound: what the look below has to find. */
window.black = async () => {
  const canvas = document.createElement('canvas'); canvas.width = 1920; canvas.height = 1080; canvas.getContext('2d').fillRect(0, 0, 1920, 1080)
  const can = await window.can(1920, 1080), sound = can.sound ? new AudioBuffer({ numberOfChannels: 2, length: 96000, sampleRate: 48000 }) : null
  return URL.createObjectURL(await makeFilm({ canvas, seconds: 2, ready: async () => canvas }, { sound, can }))
}
/** The file, opened as anybody's player opens it. */
window.look = async (url = jobNow().url) => {
  const video = document.createElement('video'); video.muted = true; video.preload = 'auto'; video.src = url
  await new Promise((done, failed) => { video.onloadeddata = done; video.onerror = () => failed(new Error('the file does not open')) })
  const small = document.createElement('canvas'); small.width = 64; small.height = 64
  const pen = small.getContext('2d', { willReadFrequently: true }), seen = [], step = 0.25
  for (let t = 0.02; t < video.duration - 0.03; t += step) {
    await new Promise((done) => { video.onseeked = done; video.currentTime = t })
    pen.drawImage(video, 0, 0, 64, 64)
    const { data } = pen.getImageData(0, 0, 64, 64), light = []
    for (let i = 0; i < data.length; i += 4) light.push(Math.max(data[i], data[i + 1], data[i + 2]))
    seen.push(light)
  }
  const black = seen.filter((light) => Math.max(...light) < 12).length
  const moved = seen.slice(1).filter((light, k) => light.reduce((sum, v, i) => sum + Math.abs(v - seen[k][i]), 0) / light.length > 0.15).length
  let heard = null
  try {
    const sound = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await (await fetch(url)).arrayBuffer()), one = sound.getChannelData(0), loud = []
    for (let i = 0; i < one.length; i += 48000) { let sum = 0; const part = one.subarray(i, i + 48000); for (const v of part) sum += v * v; loud.push(Math.sqrt(sum / part.length)) }
    heard = { seconds: sound.duration, silent: loud.filter((v) => v < 0.001).length, loudest: Math.max(...loud) }
  } catch { /* none in it */ }
  return { width: video.videoWidth, height: video.videoHeight, seconds: video.duration, looked: seen.length, black, moved, heard }
}
/** An encoder that only notes what it is given: a picture that stands by itself takes 9000 bytes, any other 300. fails: it can't do what it says it can. */
window.noted = []
window.noteDown = (fails = false) => {
  window.noted = []
  window.VideoEncoder = class extends EventTarget {
    static isConfigSupported = async () => ({ supported: true })
    state = 'unconfigured'; encodeQueueSize = 0
    constructor({ output, error }) { super(); this.output = output; this.error = error }
    configure(config) { this.state = 'configured'; this.config = config; window.noted.push({ mode: config.bitrateMode ?? 'steady', pictures: [] }) }
    encode(picture, { keyFrame, avc }) {
      const size = keyFrame ? 9000 : 300
      window.noted.at(-1).pictures.push({ second: picture.timestamp / 1e6, key: keyFrame, quantizer: avc?.quantizer ?? null, size })
      if (fails && this.config.bitrateMode === 'quantizer') { this.state = 'closed'; this.error(new Error('no quantizer')); return }
      this.output({ byteLength: size, timestamp: picture.timestamp, type: keyFrame ? 'key' : 'delta', copyTo() {} }, { decoderConfig: { description: new Uint8Array([1, 100, 0, 40, 255, 224, 0]) } })
    }
    async flush() { if (this.state === 'closed') throw new Error('closed') }
    close() { this.state = 'closed' }
  }
}
/** What goes to the encoder for a film whose camera lands at these seconds, and how many bytes a second were foretold. */
window.encoded = async (seconds, steps) => {
  const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64; canvas.getContext('2d').fillRect(0, 0, 64, 64)
  const open = { canvas, seconds, plan: { closes: seconds, timetable: { steps } }, ready: async () => canvas }, can = { codec: 'avc1.640028', even: true, sound: false }
  window.noteDown(); const rate = await weighed(open, can); window.noteDown(); await makeFilm(open, { can })
  return { rate, pictures: window.noted[0].pictures }
}
window.isReady = true
`
const skip = missing
let site = null, chrome = false
before(async () => {
  if (skip) return
  site = await openTimedPage({ entry: ENTRY, launch: { channel: 'chrome' } }).then((it) => { chrome = true; return it }, () => openTimedPage({ entry: ENTRY }))
}, { timeout: 120000 })
after(() => site?.close())

/** The dialog for a presentation, ready to make it (or saying why not). */
async function dialog(tab, shape, row = rowOf({ timetable: false })) {
  assert.equal(await tab.evaluate(([row, shape]) => window.ask(row, shape), [row, shape]), true)
  await tab.waitForSelector('[data-video-make]:not([disabled]), [data-video-problem]', { timeout: 90000 })
  return (await tab.locator('[data-video-problem]').count()) ? tab.textContent('[data-video-problem]') : null
}
const SIZES = { wide: [1920, 1080], tall: [1080, 1920], square: [1080, 1080] }

test('a browser that can\'t write H.264 says so in one sentence, and offers no button that would fail', { skip, timeout: 120000 }, async (t) => {
  const tab = await site.page()
  await tab.evaluate(() => { delete window.VideoEncoder })
  assert.match(await dialog(tab, 'wide'), /can't make a video.*Chrome, Edge or Safari/)
  assert.equal(await tab.locator('[data-video-make]').count(), 0)
  await tab.close()
  // (at an address without https Chrome has no encoder either: the address is named, not a browser)
  const plain = await site.page()
  await plain.evaluate(() => { delete window.VideoEncoder; Object.defineProperty(window, 'isSecureContext', { value: false }) })
  assert.match(await dialog(plain, 'wide'), /begins with https:\/\/\. This one does not\./)
  assert.equal(await plain.locator('[data-video-make]').count(), 0)
  await plain.close()
  if (!chrome) t.diagnostic('Google Chrome is not here: the files themselves were not looked at')
})

for (const shape of Object.keys(SIZES)) {
  test(`${shape}: the finished file opens, is as long as was said, shows something in every picture, moves and sounds`, { skip, timeout: 300000 }, async (t) => {
    const tab = await site.page(), can = await tab.evaluate(([w, h]) => window.can(w, h), SIZES[shape])
    if (!can.codec) { await tab.close(); t.skip('this browser writes no H.264: run it where Google Chrome is'); return }
    assert.equal(await dialog(tab, shape), null)
    const said = (await tab.textContent('[data-video-length]')).match(/(\d+):(\d\d)/), size = await tab.textContent('[data-video-size]'), coming = tab.waitForEvent('download', { timeout: 240000 })
    coming.catch(() => {})
    await tab.click('[data-video-make]')
    // (a making that failed is said at once, with what the page said about it, not after minutes of waiting)
    const failed = tab.waitForFunction(() => window.job().state === 'failed', null, { timeout: 0 }).then(() => null, () => null)
    const file = await Promise.race([coming, failed])
    assert.ok(file, `it could not be made: ${site.errors.join(' | ')}`)
    const bytes = readFileSync(await file.path())
    assert.match(file.suggestedFilename(), new RegExp(`${shape}.*\\.mp4$`))
    assert.equal(bytes.subarray(4, 8).toString(), 'ftyp')
    assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'), 'it can start before all of it has come')
    const job = await tab.evaluate(() => window.job()), seen = await tab.evaluate(() => window.look())
    t.diagnostic(JSON.stringify({ job, seen }))
    assert.equal(job.bytes, bytes.length)
    // (what was said of its size, and no more than half of what a steady 10 million bits a second would take)
    const [, word, mb] = size.match(/(about|up to) (\d+) MB/)
    assert.ok(word === 'about' ? Math.abs(bytes.length / 1e6 - mb) < Math.max(1, 0.35 * mb) : bytes.length / 1e6 <= mb, `${size}: ${bytes.length}`)
    assert.ok((bytes.length * 8) / job.seconds < 5e6, `${(bytes.length * 8) / job.seconds}`)
    assert.deepEqual([seen.width, seen.height], SIZES[shape])
    assert.ok(Math.abs(seen.seconds - job.seconds) < 0.05, `${seen.seconds} and ${job.seconds}`)
    assert.equal(Math.floor(job.seconds), Number(said[1]) * 60 + Number(said[2]))
    assert.equal(seen.black, 0, 'no black picture')
    assert.ok(seen.moved > seen.looked * 0.5, `the camera moves: ${seen.moved} of ${seen.looked}`)
    if (can.sound) { assert.ok(Math.abs(seen.heard.seconds - job.seconds) < 0.06, `sound ${seen.heard.seconds}`); assert.equal(seen.heard.silent, 0); assert.ok(seen.heard.loudest > 0.03) } else assert.equal(seen.heard, null)
    assert.equal(await tab.evaluate(() => window.hosts()), 0, 'nothing is left behind')
    await tab.close()
  })
}

test('the look finds black pictures and silence where they are', { skip, timeout: 120000 }, async (t) => {
  const tab = await site.page(), can = await tab.evaluate(() => window.can(1920, 1080))
  if (!can.codec) { await tab.close(); t.skip('this browser writes no H.264: run it where Google Chrome is'); return }
  const seen = await tab.evaluate(async () => window.look(await window.black()))
  assert.equal(seen.black, seen.looked); assert.equal(seen.moved, 0)
  if (can.sound) assert.equal(seen.heard.silent, 2)
  await tab.close()
})

test('the dialog shows every step in the shape that was chosen, what apps cover, the name and size of the file, and which music it gets', { skip, timeout: 180000 }, async (t) => {
  const tab = await site.page(), can = await tab.evaluate(() => window.can(1080, 1920)), made = rowOf({ timetable: false }), whose = 'Harbor, Jane Example. Openverse. CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), resized. · https://openverse.org/image/1', slateJSON = made.slateJSON.replace(/"fontSize":\d+/g, '"fontSize":5'), plays = playableDeck({ viewpoints: made.viewpoints, slateJSON }), row = { ...made, slateJSON, deck: { ...plays, steps: plays.steps.map((step) => ({ ...step, credits: [whose] })) } }
  if (!can.codec) { await tab.close(); t.skip('this browser writes no H.264: run it where Google Chrome is'); return }
  await tab.evaluate(() => { window.sound = { on: true, music: 'bank', piece: 'sunrise' } })
  await dialog(tab, 'tall', row)
  const steps = tab.locator('[data-video-steps] button'), length = () => tab.textContent('[data-video-length]')
  assert.ok(await steps.count() >= row.viewpoints.length - 1)
  assert.ok(await steps.first().evaluate((el) => el.offsetHeight > 1.5 * el.offsetWidth), 'tall ones')
  const was = await length()
  await steps.nth(2).click()
  assert.notEqual(await length(), was)
  assert.equal(await steps.nth(2).getAttribute('aria-pressed'), 'true')
  assert.equal(await tab.locator('[data-video-covered]').count(), 0)
  await tab.click('[data-video-zones]')
  assert.equal(await tab.locator('[data-video-covered] > *').count(), 3)
  // (steps with something to know about them are there to press: the preview goes to that one)
  const looks = tab.locator('[data-video-small] [data-video-look]')
  assert.match(await tab.textContent('[data-video-small]'), /too small for a phone/)
  const name = await looks.last().textContent()
  await looks.last().click()
  assert.match(await tab.locator('[data-video-steps] [aria-pressed=true]').getAttribute('aria-label'), new RegExp(`: ${name}$`))
  assert.match(await tab.textContent('[data-video-name]'), /tall.*\.mp4$/)
  assert.match(await tab.textContent('[data-video-size]'), /MP4, (about|up to) \d+ MB/)
  if (can.sound) {
    assert.match(await tab.textContent('[data-video-instead]'), /Sunrise.*in Slatebox only.*Morning walk/)
    await tab.locator('[data-video-sheet] [role=combobox]', { hasText: 'Morning walk' }).click()
    assert.ok(await tab.locator('[role=option]').count() >= 14, 'every piece of ours')
    await tab.locator('[role=option]', { hasText: 'Low tide' }).click()
    await tab.waitForSelector('[data-video-make]:not([disabled])')
    assert.match(await tab.textContent('[data-video-instead]'), /gets “Low tide”/)
  }
  // (the pictures' credits, whole, to put under the post)
  await tab.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.copied = text } } }) })
  await tab.click('[data-video-credits-copy]')
  await tab.waitForFunction(() => window.copied)
  assert.equal(await tab.evaluate(() => window.copied), `Pictures:\n${whose}`)
  assert.equal(await tab.textContent('[data-video-credits-copy]'), 'Copied')
  await tab.click('[data-video-shape=wide]')
  await tab.waitForFunction(() => { const el = document.querySelector('[data-video-steps] button'); return el && el.offsetWidth > 1.5 * el.offsetHeight })
  assert.equal(await tab.locator('[data-video-zones]').count(), 0)
  assert.match(await tab.textContent('[data-video-name]'), /wide.*\.mp4$/)
  await tab.close()
})

test('a picture that stands by itself comes as the camera lands, better than the rest: what stands still is taken from it', { skip, timeout: 120000 }, async () => {
  const tab = await site.page(), steps = [{ from: 0, to: 0 }, { from: 0.2, to: 0.5 }, { from: 1.5, to: 2.35 }, { from: 2.6, to: 3.1 }]
  const { pictures, rate } = await tab.evaluate((given) => window.encoded(...given), [8, steps]), keys = pictures.filter(({ key }) => key)
  assert.equal(pictures.length, 240)
  for (const { to } of steps) assert.ok(keys.some(({ second }) => second >= to - 1e-4 && second < to + 1 / 30 + 1e-4), `nothing stands by itself as the camera lands at ${to} s: ${keys.map(({ second }) => second.toFixed(2)).join(', ')}`)
  // (and never later than two seconds after the last one, for a player that jumps)
  for (const [k, { second }] of [...keys, { second: 8 }].entries()) if (k) assert.ok(second - keys[k - 1].second <= 2 + 1e-4, `${second}`)
  assert.deepEqual(keys.map(({ second }) => Math.round(second * 30)), [0, 15, 71, 93, 153, 213])
  assert.ok(pictures.every(({ key, quantizer }) => quantizer === (key ? 16 : 26)))
  // (what the dialog says of its size is what comes out, within a third)
  const real = pictures.reduce((sum, { size }) => sum + size, 0) / 8
  assert.ok(Math.abs(rate - real) < real / 3, `said ${Math.round(rate)}, made ${Math.round(real)} bytes a second`)
  await tab.close()
})

test('an encoder that only says it can keep every picture equally good is found out: the most is said, and the film is made at the steady rate', { skip, timeout: 120000 }, async () => {
  const tab = await site.page()
  await tab.evaluate(() => { window.noteDown(true); window.AudioEncoder = undefined })
  assert.equal(await dialog(tab, 'tall'), null)
  assert.match(await tab.textContent('[data-video-size]'), /up to \d+ MB/)
  assert.deepEqual(await tab.evaluate(() => window.noted.map(({ mode }) => mode)), ['quantizer'])
  await tab.click('[data-video-make]')
  await tab.waitForFunction(() => ['done', 'failed'].includes(window.job().state), null, { timeout: 90000 })
  const { state, modes, asked } = await tab.evaluate(() => ({ state: window.job().state, modes: window.noted.map(({ mode }) => mode), asked: window.noted.at(-1).pictures.some(({ quantizer }) => quantizer !== null) }))
  assert.equal(state, 'done'); assert.deepEqual(modes, ['quantizer', 'steady']); assert.equal(asked, false)
  await tab.close()
})

test('a tall video is for an app that lays its buttons over it, or for the whole screen of a phone: one choice, and only there', { skip, timeout: 180000 }, async (t) => {
  const tab = await site.page(), can = await tab.evaluate(() => window.can(1080, 1920)), use = tab.locator('[data-video-sheet] [role=combobox]', { hasText: /TikTok|full screen/ })
  if (!can.codec) { await tab.close(); t.skip('this browser writes no H.264: run it where Google Chrome is'); return }
  await dialog(tab, 'wide')
  assert.equal(await use.count(), 0)
  await tab.click('[data-video-shape=tall]')
  await tab.waitForSelector('[data-video-zones]:not([disabled])')
  assert.match(await use.textContent(), /TikTok, Reels/)
  const look = () => tab.evaluate(() => document.querySelector('[data-video-sheet] canvas').toDataURL()), was = await look()
  await use.click()
  await tab.locator('[role=option]', { hasText: 'A phone, full screen' }).click()
  await tab.waitForSelector('[data-video-zones]', { state: 'detached' })
  await tab.waitForSelector('[data-video-make]:not([disabled])', { timeout: 90000 })
  assert.notEqual(await look(), was, 'framed another way')
  assert.match(await tab.textContent('[data-video-name]'), /phone.*\.mp4$/)
  assert.deepEqual(await tab.evaluate(() => { const { width, height } = document.querySelector('[data-video-sheet] canvas'); return [width, height] }), SIZES.tall)
  await tab.click('[data-video-shape=square]')
  await tab.waitForSelector('[data-video-make]:not([disabled])', { timeout: 90000 })
  assert.equal(await use.count(), 0)
  // (the file that is saved has that name too)
  await tab.click('[data-video-shape=tall]')
  await tab.waitForSelector('[data-video-make]:not([disabled])', { timeout: 90000 })
  const name = await tab.textContent('[data-video-name]'), coming = tab.waitForEvent('download', { timeout: 120000 })
  assert.match(name, /phone.*\.mp4$/)
  await tab.click('[data-video-make]')
  assert.equal((await coming).suggestedFilename(), name)
  await tab.close()
})

test('it goes on without its dialog, one at a time, and Stop leaves nothing', { skip, timeout: 180000 }, async (t) => {
  const tab = await site.page(), can = await tab.evaluate(() => window.can(1080, 1920))
  if (!can.codec) { await tab.close(); t.skip('this browser writes no H.264: run it where Google Chrome is'); return }
  await dialog(tab, 'tall')
  await tab.click('[data-video-make]')
  await tab.waitForSelector('[data-video-stop]')
  await tab.waitForSelector('[data-video-sheet]', { state: 'detached' })
  assert.equal(await tab.evaluate(() => window.gone), 1, 'whoever asked knows the dialog has gone')
  assert.equal(await tab.evaluate((row) => window.ask(row, 'wide'), rowOf({ timetable: false })), false)
  assert.equal(await tab.evaluate(() => window.gone), 1)
  await tab.waitForFunction(() => document.querySelector('[data-video-job] [data-video-asked]')?.textContent === 'The next one can start when it is ready.', null, { timeout: 5000 })
  await tab.click('[data-video-stop]')
  await tab.waitForFunction(() => window.job().state === 'idle')
  assert.equal(await tab.locator('[data-video-job]').count(), 0)
  assert.equal(await tab.evaluate(() => window.hosts()), 0)
  await tab.close()
})

test('whoever asked hears once that the dialog has gone, by its own button or closed from outside', { skip, timeout: 120000 }, async () => {
  const tab = await site.page(), gone = () => tab.evaluate(() => window.gone ?? 0)
  await dialog(tab, 'wide')
  assert.equal(await tab.textContent('#sb-video-title'), 'Save as video (MP4)')
  assert.equal(await gone(), 0)
  await tab.keyboard.press('Escape')
  await tab.waitForSelector('[data-video-sheet]', { state: 'detached' })
  assert.equal(await gone(), 1)
  await dialog(tab, 'wide')
  await tab.evaluate(() => window.closeVideo())
  await tab.waitForSelector('[data-video-sheet]', { state: 'detached' })
  await tab.evaluate(() => window.closeVideo())
  assert.equal(await gone(), 2)
  await tab.close()
})

/** The same steps again and again: `each` seconds long, with that much said of them. */
function many(count, words) {
  const row = rowOf({ timetable: false }), flat = row.viewpoints.filter(({ lift }) => !lift)
  return { ...row, viewpoints: Array.from({ length: count }, (_, k) => ({ ...flat[k % flat.length], sid: `m${k}`, duration: 1500, narrative: Array.from({ length: words }, (_, i) => `word${i}`).join(' ') })) }
}
/** The longest the page had no turn for anybody since this was asked, in ms. */
const listen = (tab) => tab.evaluate(() => { let was = performance.now(); window.silent = 0; window.beats = setInterval(() => { const now = performance.now(); window.silent = Math.max(window.silent, now - was); was = now }, 10) })

test('sixty steps: the page answers all the while the dialog gets ready, and Close ends it at once', { skip, timeout: 240000 }, async (t) => {
  const tab = await site.page(), can = await tab.evaluate(() => window.can(1920, 1080))
  if (!can.codec) { await tab.close(); t.skip('this browser writes no H.264: run it where Google Chrome is'); return }
  await listen(tab)
  const began = Date.now()
  assert.equal(await dialog(tab, 'wide', many(60, 3)), null)
  const silent = Math.round(await tab.evaluate(() => window.silent))
  t.diagnostic(`ready after ${Date.now() - began} ms; the longest silence of the page ${silent} ms`)
  assert.equal(await tab.locator('[data-video-steps] button').count(), 60)
  assert.ok(silent < 1500, `silent for ${silent} ms`)
  // another shape, and gone before that is ready
  await tab.click('[data-video-shape=square]')
  const pressed = Date.now()
  await tab.click('[data-video-sheet] [aria-label=Close]')
  await tab.waitForFunction(() => !document.querySelector('[data-video-sheet]') && window.hosts() === 0, null, { timeout: 5000 })
  t.diagnostic(`closed after ${Date.now() - pressed} ms`)
  await tab.close()
})

test('a presentation that takes longer to read than a video can be says so soon, and the page goes on answering', { skip, timeout: 120000 }, async () => {
  const tab = await site.page()
  await listen(tab)
  const said = await dialog(tab, 'wide', many(40, 24))
  if (/can't make a video/.test(said)) { await tab.close(); return }
  assert.match(said, /5 minutes long at most.*Leave some of its steps out/)
  assert.ok(await tab.evaluate(() => window.silent) < 1500)
  assert.equal(await tab.evaluate(() => window.hosts()), 0)
  // (what may make it fit stays there: another shape, and a quicker pace)
  assert.equal(await tab.locator('[data-video-shape]').count(), 3)
  await tab.locator('[data-video-sheet] button', { hasText: 'Close' }).click()
  await tab.waitForFunction(() => !document.querySelector('[data-video-sheet]'))
  assert.match(await dialog(tab, 'wide', many(40, 20)), /5 minutes long at most/)
  // (said beside the choice of the length, and only where it is so)
  assert.match(await tab.textContent('[data-video-sheet]'), /A shorter one fits/)
  await tab.locator('[data-video-sheet] [role=combobox]', { hasText: 'Time to read every step' }).click()
  await tab.locator('[role=option]', { hasText: 'Shorter' }).click()
  await tab.waitForSelector('[data-video-make]:not([disabled])', { timeout: 60000 })
  assert.equal(await tab.locator('[data-video-problem]').count(), 0)
  // (too long even so: nothing is promised)
  await tab.click('[data-video-sheet] [aria-label=Close]')
  await tab.waitForFunction(() => !document.querySelector('[data-video-sheet]'))
  assert.match(await dialog(tab, 'wide', many(40, 90)), /5 minutes long at most/)
  assert.doesNotMatch(await tab.textContent('[data-video-sheet]'), /A shorter one fits/)
  await tab.close()
})

test('opened in a tab nobody sees, 3D waits until it is seen, and is never said to be impossible', { skip, timeout: 180000 }, async (t) => {
  const tab = await site.page(), can = await tab.evaluate(() => window.can(1080, 1080))
  if (!can.codec) { await tab.close(); t.skip('this browser writes no H.264: run it where Google Chrome is'); return }
  await tab.evaluate(() => { window.away = true; for (const [name, value] of [['hidden', true], ['visibilityState', 'hidden']]) Object.defineProperty(document, name, { configurable: true, get: () => (window.away ? value : name === 'hidden' ? false : 'visible') }) })
  await tab.evaluate((row) => window.ask(row, 'square'), rowOf({ timetable: false }))
  await tab.locator('[data-video-sheet]').waitFor()
  await tab.waitForTimeout(3000)
  assert.equal(await tab.locator('[data-video-make]:not([disabled])').count(), 0, 'it waits')
  await tab.evaluate(() => { window.away = false; document.dispatchEvent(new Event('visibilitychange')) })
  await tab.waitForSelector('[data-video-make]:not([disabled])', { timeout: 90000 })
  assert.doesNotMatch(await tab.textContent('[data-video-sheet]'), /can.t (show|draw) 3D/)
  await tab.close()
})
