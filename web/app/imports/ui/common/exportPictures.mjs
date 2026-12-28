// The photos in a picture of the slate. A picture drawn from an SVG loads nothing from outside that SVG, so every photo
// is written into it first; one left as an address comes out as the browser's broken-picture icon.
//   - A photo this app keeps on another address (files.slatebox.com) is asked for through this app (stored-photo.mjs):
//     that address does not let a page read it. Any other is fetched from where it is.
//   - Each address is fetched once, a few at a time, and shrunk one at a time to what the picture needs: a slate of 45
//     large photos would otherwise be hundreds of megabytes of text.
//   - One that cannot be read (gone, too slow, a site that does not allow it, not a picture) leaves a quiet gray box in
//     the note's own shape, and is counted, so the export can say so (missingPictures).
// The engine does the writing (ExportModule.inlinePictures): at most 40 pictures of 8 MB a call, so it is called again
// until all are in, each time with pictures already here. slatePicture.mjs is the door to this file.
import { LINE_HEADER, storedPhotoAddress } from '../../api/common/stored-photo.mjs'
import { withoutOriginals } from '../../api/common/design/cutout-address.mjs'

export const PICTURE_LIMITS = Object.freeze({
  atOnce: 4,
  // Another site: how long it may send nothing, and take in all. One that let this many run out of time is not asked
  // again. One that let one run out and has sent none, and after as many in all every site, is not waited for as long:
  // photos that never come must not add up.
  quietMs: 8000, longestMs: 60_000, strikes: 4, hurryMs: 1500,
  // This app, which may have a whole class in line: it answers within some 20 s, if only to say when to come back. Given
  // up when nothing of any photo has come for patienceMs; for lineMs while it says that the line moves. Only time spent
  // waiting for its photos counts: not the page's own work between them, another site's photos, nor a wait this app asked
  // for (Retry-After; at most askedMs of those before something comes).
  oursQuietMs: 25_000, oursLongestMs: 185_000, patienceMs: 30_000, lineMs: 120_000, askedMs: 90_000, retryMs: 1500, tries: 3,
  // A photo that breaks off on its way (a slow line: the server has waited long enough) is asked for again, so often, and
  // from then on one photo has the line to itself.
  cuts: 2,
  tellMs: 2500, // photos that take longer than this are told of (wait.onWait)
  bytes: 40 * 1024 * 1024, // what is read at all
  written: 7.5 * 1024 * 1024, // the engine writes up to 8 MB
  small: 400 * 1024, // written as it is
  side: 4096, pixels: 16e6, // what every browser can draw, phones too
  // all the photos of one picture together, shared out evenly: what a browser opens at once when it draws them
  allWritten: 160 * 1024 * 1024, allPixels: 200e6,
  unknown: 2048, // the longer side of a picture whose note is not known
})

const IMAGE = /<image\b[^>]*>/g
const HREF = /\s(?:xlink:)?href="([^"]*)"/g
/** A picture that is here and waiting to be written: an address no browser ever asks for. */
const HERE = 'https://picture.invalid/'
const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

const decode = (text) => text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
// (a cut-out is read by its own address; the original's, which it carries, is nobody's in a file)
const resolved = (address, base) => { try { return new URL(withoutOriginals(address), base).href } catch { return null } }
const pageBase = () => globalThis.document?.baseURI ?? globalThis.location?.href

/** The address an <image> tag draws, or null when it is written in already. */
function addressIn(tag, base) {
  const raw = [...tag.matchAll(HREF)].map((m) => decode(m[1]).trim()).find(Boolean)
  return !raw || /^data:/i.test(raw) ? null : resolved(raw, base) ?? raw
}

/** The tag with this address as its only one. */
function withAddress(tag, address) {
  let written = false
  return tag.replace(HREF, (whole) => {
    if (written) return ''
    written = true
    return whole.replace(/"[^"]*"/, () => `"${address}"`)
  })
}

const numberIn = (tag, name) => Number(new RegExp(`\\s${name}="([\\d.eE+-]+)`).exec(tag)?.[1]) || 0

/** The gray box for a picture that cannot be read: the picture's own proportions, a faint outline of a photo in it. */
export function placeholder(width, height) {
  const w = width > 0 && height > 0 ? Math.round((300 * width) / Math.max(width, height)) || 1 : 300
  const h = width > 0 && height > 0 ? Math.round((300 * height) / Math.max(width, height)) || 1 : 300
  const s = Math.min(w, h) / 100
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#e8eaed"/>` +
    `<g transform="translate(${w / 2 - 20 * s} ${h / 2 - 15 * s}) scale(${s})" fill="none" stroke="#b4bac2" stroke-width="2" stroke-linejoin="round"><rect x="1" y="1" width="38" height="28" rx="3"/><circle cx="12" cy="10" r="3"/><path d="M3 26 15 16l7 6 6-5 9 8"/></g></svg>`
  return `data:image/svg+xml;base64,${btoa(svg)}`
}

/** What an export says about them, or '' when all are in. */
export const missingPicturesWords = (count) => (count > 0
  ? `${count === 1 ? '1 picture' : `${count} pictures`} could not be included. A gray box marks ${count === 1 ? 'its place' : 'each place'}.`
  : '')

/**
 * How large each photo is on the slate, by its address: { width, height, seen }, in the slate's units. seen is false when
 * no note showing it reaches into the frame, so a page of a PDF asks for its own photos only.
 */
export function pictureSizes(engine, frame, base = pageBase()) {
  const sizes = new Map()
  for (const node of engine?.nodes?.allNodes ?? []) {
    const o = node?.options
    if (!o?.image) continue
    const address = resolved(o.image, base)
    const [x, y, width, height] = [o.x ?? o.xPos, o.y ?? o.yPos, o.width, o.height].map(Number)
    if (!address || !(width > 0 && height > 0)) continue
    // turned any way round its middle, it stays within this reach
    const reach = Math.hypot(width, height) / 2
    const seen = !frame || ![x, y].every(Number.isFinite) ||
      (Math.abs(x + width / 2 - frame.x - frame.width / 2) <= reach + frame.width / 2 && Math.abs(y + height / 2 - frame.y - frame.height / 2) <= reach + frame.height / 2)
    const before = sizes.get(address)
    sizes.set(address, { width: Math.max(seen ? width : 0, before?.width || 0), height: Math.max(seen ? height : 0, before?.height || 0), seen: seen || Boolean(before?.seen) })
  }
  return sizes
}

/** The scale (at most 1) that makes a photo no larger than its place needs, filling it, and small enough to draw. */
export function shrinkBy({ width, height }, need, limits = PICTURE_LIMITS) {
  const wanted = need ? Math.max(need.width / width, need.height / height) : limits.unknown / Math.max(width, height)
  return Math.min(1, wanted, limits.side / Math.max(width, height), Math.sqrt(limits.pixels / (width * height)))
}

/**
 * The photo as it is written in: itself when small enough, else drawn again at the size its place needs; null when the
 * browser cannot open it. (An <img> turns a phone's photo the right way up, as the slate shows it.)
 */
export async function shrinkPicture(blob, need, limits = PICTURE_LIMITS) {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url })
    const size = { width: img.naturalWidth, height: img.naturalHeight }
    const fits = blob.size <= limits.written
    if (/svg/.test(blob.type) || !(size.width > 0 && size.height > 0)) return fits ? blob : null
    let scale = shrinkBy(size, need, limits)
    // a small file can still be a very large picture to open
    if (fits && (scale > 0.9 || (blob.size <= limits.small && size.width * size.height <= limits.pixels / 8))) return blob
    const type = blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    const canvas = document.createElement('canvas')
    try {
      for (let tries = 0; tries < 8; tries += 1, scale *= 0.7) {
        canvas.width = Math.max(1, Math.round(size.width * scale))
        canvas.height = Math.max(1, Math.round(size.height * scale))
        const ink = canvas.getContext('2d')
        ink.imageSmoothingQuality = 'high'
        ink.drawImage(img, 0, 0, canvas.width, canvas.height)
        const made = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.9))
        if (made?.size && made.size <= limits.written) return made.size < blob.size || !fits || size.width * size.height > limits.pixels ? made : blob
      }
      return fits ? blob : null
    } finally {
      // a phone's browser keeps a canvas's memory until it is emptied
      canvas.width = 0
      canvas.height = 0
    }
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * The photos of one export, however many pages it has: → { write(svg, { sizes, scale }), missing }.
 *   write    the SVG with every photo written in; sizes: pictureSizes(); scale: pixels per slate unit of what is drawn
 *   missing  how many could not be read so far
 * pages: more pages follow, which may need a photo larger (its file is kept until the export is done).
 * inline: () → the engine's inlinePictures or null.
 * wait: somebody waits for them: { signal, onWait }. signal stops it (write throws an error that is .canceled); onWait
 * hears { got, of } while photos take long, and null when they are all in.
 */
export function createPictures({ inline, pages = false, wait = null, fetcher = globalThis.fetch?.bind(globalThis), shrink = shrinkPicture, base = pageBase(), limits = PICTURE_LIMITS }) {
  const photos = new Map()
  const missing = new Set()
  const strikes = new Map()
  const origin = (() => { try { return new URL(base).origin } catch { return null } })()
  const pause = (ms) => new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    wait?.signal?.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
  })

  const canceled = () => Object.assign(new Error('Canceled.'), { canceled: true })
  const goOn = () => { if (wait?.signal?.aborted) throw canceled() }

  let slow = 0
  const sent = new Set() // the sites that have sent a photo
  // The clock of how long this app has sent nothing. It stands still while nothing is asked of it, and while it said to wait.
  const clock = {
    since: 0, // when the last bytes came, moved on by the time that does not count
    asks: 0, stopped: null, // how many ask now; since when nobody does
    until: 0, asked: 0, // the end of the wait it asked for; how much of those was left out so far
    start() {
      if (this.asks === 0) this.since = this.stopped === null ? Date.now() : this.since + Date.now() - this.stopped
      this.asks += 1
    },
    stop() {
      this.asks -= 1
      if (this.asks === 0) this.stopped = Date.now()
    },
    heard() {
      this.asked = 0
      this.since = Math.max(Date.now(), this.until)
    },
    /** It said to come back in ms. Several asks told so at once wait the same time, which is left out once. */
    toldToWait(ms) {
      const from = Math.max(Date.now(), this.until)
      const more = Math.min(Date.now() + ms - from, limits.askedMs - this.asked)
      if (!(more > 0)) return
      this.until = from + more
      this.asked += more
      this.since += more
    },
    left: () => clock.since + (moving ? limits.lineMs : limits.patienceMs) - Date.now(),
  }
  let moving = false // its line, when it last said to come back
  // How many are asked of this app at once, and those who wait for a turn.
  let width = limits.atOnce
  let running = 0
  const turns = new Set()
  const inTurn = async (work) => {
    while (running >= width) await new Promise((go) => { turns.add(go) })
    running += 1
    try { return await work() } finally {
      running -= 1
      const next = [...turns]
      turns.clear()
      next.forEach((go) => go())
    }
  }

  // → the file; null when it cannot be read; undefined when this app does not have it (it may be read where it is)
  async function ask(address, ours) {
    const site = new URL(address).origin
    const strike = () => strikes.set(site, (strikes.get(site) || 0) + 1)
    let cuts = 0
    for (let tries = 1; ; tries += 1) {
      goOn()
      if ((strikes.get(site) || 0) >= limits.strikes) return null
      let again = 0
      let after = 0
      try {
        const answer = await (ours ? inTurn(() => {
          const left = clock.left()
          return left > 0 ? answerOf(address, Math.min(limits.oursQuietMs, left), limits.oursLongestMs, () => clock.heard()) : { status: 0 }
        }) : answerOf(address, slow >= limits.strikes || (strikes.get(site) && !sent.has(site)) ? limits.hurryMs : limits.quietMs, limits.longestMs))
        const { status, blob } = answer
        after = answer.after || 0
        if (blob) {
          sent.add(site)
          if (ours) strikes.delete(site)
          return blob.size && blob.size <= limits.bytes && /^image\//.test(blob.type) ? blob : null
        }
        // in line behind others: there is room a moment later
        const busy = status === 503 || status === 429
        if (!busy && status !== 502) return status ? undefined : null
        // its store fails: a few of these, and it is not asked for the rest
        if (!busy) strike()
        if (!(ours && busy) && tries >= limits.tries) return null
        again = Math.max(after * 1000, limits.retryMs)
      } catch (err) {
        if (err?.canceled) throw err
        if (err?.late && !(ours && err.cut)) {
          strike()
          if (!ours) slow += 1
          return null
        }
        if (!ours || !err?.cut) return undefined
        if ((cuts += 1) > limits.cuts) return null
        width = 1
        continue
      }
      // not everyone at the same moment again
      again *= 1 + Math.random() / 2
      if (ours && after > 0) clock.toldToWait(again)
      await pause(again)
    }
  }
  async function askOurs(address) {
    clock.start()
    try { return await ask(address, true) } finally { clock.stop() }
  }
  /**
   * One request → { status, after (seconds, as it asks), blob }; throws when it fails (.cut: on its way), sends nothing for
   * `quiet` or takes too long (.late, and .cut when some of it came), or is canceled. heard: called as bytes come.
   */
  async function answerOf(address, quiet, longest, heard = () => {}) {
    goOn()
    const stop = new AbortController()
    const timers = {}
    let give
    const over = new Promise((_, reject) => { give = (error) => { reject(error); stop.abort() } })
    let size = 0
    const late = () => give(Object.assign(new Error('late'), { late: true }))
    const tooLong = () => give(Object.assign(new Error('late'), { late: true, cut: size > 0 }))
    const cancel = () => give(canceled())
    const listen = () => { clearTimeout(timers.quiet); timers.quiet = setTimeout(late, quiet) }
    timers.longest = setTimeout(tooLong, longest)
    wait?.signal?.addEventListener('abort', cancel, { once: true })
    listen()
    const answer = async () => {
      const response = await fetcher(address, { mode: 'cors', credentials: 'omit', signal: stop.signal })
      if (!response.ok) {
        if (response.status === 503 && new URL(address).origin === origin) moving = response.headers?.get(LINE_HEADER) === 'moving'
        return { status: response.status, after: Number(response.headers?.get('retry-after')) || 0, blob: null }
      }
      const type = response.headers?.get('content-type')?.split(';')[0].trim() || ''
      const reader = response.body?.getReader?.()
      if (!reader) return { status: response.status, blob: await response.blob() }
      const parts = []
      for (;;) {
        const { done, value } = await reader.read().catch((error) => { throw Object.assign(new Error('cut', { cause: error }), { cut: true }) })
        if (done) break
        listen()
        heard()
        parts.push(value)
        size += value.length
        if (size > limits.bytes) { stop.abort(); return { status: 413, blob: null } }
      }
      return { status: response.status, blob: new Blob(parts, { type }) }
    }
    try {
      return await Promise.race([answer(), over])
    } finally {
      clearTimeout(timers.quiet)
      clearTimeout(timers.longest)
      wait?.signal?.removeEventListener('abort', cancel)
    }
  }
  async function read(address) {
    if (!/^(?:https?|blob):/.test(address)) return null
    const ours = origin && storedPhotoAddress(address, origin)
    const file = ours ? await askOurs(ours) : undefined
    return file === undefined ? (await ask(address, false)) ?? null : file
  }

  let line = Promise.resolve()
  const oneAtATime = (work) => {
    const done = line.then(work)
    line = done.catch(() => {})
    return done
  }
  const larger = (a, b) => !b || (a && (a.width > b.width * 1.05 || a.height > b.height * 1.05))
  async function ready(address, need, share) {
    let photo = photos.get(address)
    if (!photo) {
      photo = { file: read(address), made: null, need: null }
      photos.set(address, photo)
    }
    const file = photo.file && await photo.file
    if (file && (!photo.made || (photo.need && larger(need, photo.need)))) {
      photo.made = await oneAtATime(() => shrink(file, need, share)).catch(() => null)
      photo.need = need
    }
    if (!pages) photo.file = null
    return photo.made
  }

  async function write(svg, { sizes = new Map(), scale = 2 } = {}) {
    goOn()
    if (typeof svg !== 'string' || !svg.includes('<image')) return svg
    const used = new Set([...svg.matchAll(/url\((?:&quot;|["'])?#([^)"'&]+)/g)].map((m) => m[1]))
    // A photo fills its note through a <pattern>; the pattern of a note left out of the picture is still in the file.
    const left = new Set([...svg.matchAll(/<pattern\b[^>]*?\sid="([^"]+)"[^>]*>\s*(<image\b[^>]*>)/g)].filter((m) => !used.has(m[1])).map((m) => m.index + m[0].length - m[2].length))
    const wanted = new Map()
    const skip = (address, at) => left.has(at) || sizes.get(address)?.seen === false
    for (const m of svg.matchAll(IMAGE)) {
      const address = addressIn(m[0], base)
      if (address && !skip(address, m.index) && !wanted.has(address)) wanted.set(address, null)
    }
    const queue = [...wanted.keys()]
    let got = 0
    const of = queue.length
    let telling = false
    const tell = () => { if (telling) wait.onWait({ got, of }) }
    const start = wait?.onWait && of ? setTimeout(() => { telling = true; tell() }, limits.tellMs) : null
    const share = { ...limits, written: Math.min(limits.written, limits.allWritten / queue.length), pixels: Math.min(limits.pixels, limits.allPixels / queue.length) }
    try {
      await Promise.all(Array.from({ length: limits.atOnce }, async () => {
        while (queue.length) {
          goOn()
          const address = queue.shift()
          const size = sizes.get(address)
          wanted.set(address, await ready(address, size ? { width: size.width * scale, height: size.height * scale } : null, share))
          got += 1
          tell()
        }
      }))
    } finally {
      clearTimeout(start)
      if (telling) { telling = false; wait.onWait(null) }
    }
    goOn()

    const names = [...wanted.keys()]
    const grayFor = (tag, address) => {
      missing.add(address)
      return withAddress(tag, placeholder(numberIn(tag, 'width'), numberIn(tag, 'height')))
    }
    let out = svg.replace(IMAGE, (tag, at) => {
      const address = addressIn(tag, base)
      if (!address) return tag
      if (skip(address, at)) return withAddress(tag, NOTHING)
      return wanted.get(address) ? withAddress(tag, `${HERE}${names.indexOf(address)}`) : grayFor(tag, address)
    })
    const waiting = () => out.includes(`"${HERE}`)
    const nameOf = (address) => names[Number(address.slice(HERE.length))]
    const engineWrites = waiting() ? await inline() : null
    while (engineWrites && waiting()) {
      const next = await engineWrites(out, async (address) => ({ ok: true, blob: async () => wanted.get(nameOf(address)) }))
      if (next === out) break
      out = next
    }
    // the engine could not be loaded, or would not take one: a gray box, never a broken picture
    if (waiting()) out = out.replace(IMAGE, (tag) => { const address = addressIn(tag, base); return address?.startsWith(HERE) ? grayFor(tag, nameOf(address)) : tag })
    return out
  }
  return { write, get missing() { return missing.size } }
}
