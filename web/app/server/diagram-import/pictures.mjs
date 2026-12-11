// Pictures in an imported diagram, brought in as photo notes (owner, 2026-11-30: "imports complete").
// Two halves:
//   - pictureTaker (sync, used by the readers): what a file carries, gathered where it carries it (a
//     draw.io image style's data: address, an Excalidraw file's dataURL, a tldraw asset, a Visio
//     media part, an XMind resource) or the https address it links to. Each is told by its first
//     bytes, never by the type the file names: a PNG, JPEG, GIF or WebP comes in; an SVG (which can
//     carry script) and anything else is left out and named. Every decoded byte counts against the
//     import's budget (budget.mjs), and a part larger than a picture may be is never unpacked.
//   - settlePictures (async, used by the import action): links fetched through the app's SSRF-safe
//     fetcher (common/safe-fetch.mjs: https, public addresses only, every redirect checked, capped in
//     bytes and time), each picture cleaned as a phone's photo is (common/photo-clean.mjs: upright,
//     at most 2560 pixels and 40 megapixels, written again with no metadata) and stored in the app's
//     one file store under the person's upload names (u_<userId>_...), so slate deletion and the
//     note's own deletion release it as they release any photo (common/upload-removal.mjs). The same
//     picture used twice is stored once (by its SHA-256).
// What one import brings in at most: PICTURE_LIMITS. Past them a picture is left out and counted,
// never the whole diagram refused.
//
// The model a reader returns names a picture as a note (graph) or a topic (mind map) with
//   picture: { bytes, sha256, kind } | { link, via? } | { missing: reason }
// settlePictures turns each into photo: { url, width, height, alt? } or leaves it out.
import { createHash } from 'node:crypto'
import { DiagramImportError } from './common.mjs'
import { spendUnpacked, unpackLeft } from './budget.mjs'

export const PICTURE_LIMITS = Object.freeze({
  // Pictures one import brings in (after the same picture used twice is counted once).
  count: 50,
  // One picture, as the file holds it (a phone's photo may be as large).
  bytes: 8 * 1024 * 1024,
  // Every picture of one import together.
  totalBytes: 16 * 1024 * 1024,
  // Linked pictures fetched for one import, how many at once, and how long they may take in all.
  links: 20,
  linksAtOnce: 4,
  linkMs: 30000,
})

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** What the bytes are, by their first bytes: 'png', 'jpeg', 'gif', 'webp', 'svg', or null. */
export function pictureKind(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return null
  if (bytes.subarray(0, 8).equals(PNG)) return 'png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  const head = bytes.subarray(0, 12).toString('latin1')
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return 'gif'
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'webp'
  const text = bytes.subarray(0, 4096).toString('utf8').replace(/^﻿/, '')
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(text)) return 'svg'
  return null
}

export const PICTURE_KINDS = Object.freeze(['png', 'jpeg', 'gif', 'webp'])

// Why a picture is left out, in the words the import's summary says (one line per reason).
const pictures = (n, what = 'picture') => `${n} ${what}${n === 1 ? ' is' : 's are'}`
export const LEFT_OUT = Object.freeze({
  svg: (n) => `${pictures(n, 'SVG picture')} left out: Slatebox brings in PNG, JPEG, GIF and WebP pictures.`,
  kind: (n) => `${pictures(n)} left out: not a PNG, JPEG, GIF or WebP.`,
  large: (n) => `${pictures(n)} left out: larger than 8 MB.`,
  pixels: (n) => `${pictures(n)} left out: more than 40 megapixels.`,
  unreadable: (n) => `${pictures(n)} left out: damaged or cut short.`,
  count: (n) => `${pictures(n)} left out: one import brings in up to ${PICTURE_LIMITS.count} pictures.`,
  total: (n) => `${pictures(n)} left out: one import brings in up to 16 MB of pictures.`,
  missing: (n) => `${pictures(n)} left out: the file names a picture it does not hold.`,
  linkHttp: (n) => `${pictures(n, 'linked picture')} left out: only https addresses are fetched.`,
  linkLocal: (n) => `${pictures(n, 'linked picture')} left out: it names a file in the drawing tool's own library or computer, not a web address.`,
  linkFailed: (n) => `${pictures(n, 'linked picture')} left out: it could not be fetched (not a public address, no answer, or not a picture).`,
  linkCount: (n) => `${pictures(n, 'linked picture')} left out: one import fetches up to ${PICTURE_LIMITS.links} linked pictures.`,
  noStore: (n) => `${pictures(n)} left out: there is no file store here to keep ${n === 1 ? 'it' : 'them'} in.`,
  stillOut: (n) => `${pictures(n)} left out.`,
})

/** The reasons counted so far as the summary's lines. */
export function leftOutWarnings(counts) {
  return Object.entries(counts).filter(([, n]) => n > 0).map(([reason, n]) => (LEFT_OUT[reason] || LEFT_OUT.stillOut)(n))
}

const BASE64 = /^[A-Za-z0-9+/\s]*={0,2}\s*$/
const base64Size = (text) => Math.floor((text.replace(/\s+/g, '').length * 3) / 4)

/**
 * A reader's gatherer for one file: take() each picture the file carries, as it finds it; what is
 * left out is counted by reason (warnings()). limits: PICTURE_LIMITS.
 */
export function pictureTaker(limits = PICTURE_LIMITS) {
  const counts = {}
  const seen = new Map()
  let bytesTaken = 0
  let links = 0
  const out = (reason) => {
    counts[reason] = (counts[reason] || 0) + 1
    return { missing: reason }
  }
  // Bytes the file holds: told by their first bytes, counted once however many times they are used.
  const ofBytes = (bytes) => {
    const kind = pictureKind(bytes)
    if (kind === 'svg') return out('svg')
    if (!kind) return out('kind')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const again = seen.get(sha256)
    if (again) return again
    if (seen.size >= limits.count) return out('count')
    if (bytesTaken + bytes.length > limits.totalBytes) return out('total')
    bytesTaken += bytes.length
    const picture = { bytes, sha256, kind }
    seen.set(sha256, picture)
    return picture
  }
  // Bytes to unpack (a zip part): refused by its declared size before a byte is unpacked.
  const ofPart = (open) => {
    const size = Number(open?.size)
    if (Number.isFinite(size) && size > limits.bytes) return out('large')
    if (Number.isFinite(size) && (size > unpackLeft() || bytesTaken + size > limits.totalBytes)) return out('total')
    let bytes
    try {
      bytes = open()
    } catch (error) {
      if (error instanceof DiagramImportError) throw error
      return out('unreadable')
    }
    return ofBytes(bytes)
  }
  // A data: address (draw.io writes data:image/png,<base64> with no ;base64, as ";" ends a style).
  const ofDataUrl = (text) => {
    const m = /^data:([^,]{0,200}),([\s\S]*)$/i.exec(text)
    if (!m) return out('kind')
    const head = m[1].toLowerCase()
    const body = m[2]
    if (/svg/.test(head)) return out('svg')
    const base64 = /;base64$/.test(head) || (!/;/.test(head) && /^image\//.test(head) && BASE64.test(body.slice(0, 200000)))
    if (!base64) {
      // Text in the address itself (percent-encoded): never a raster picture.
      if (body.length > limits.bytes * 3) return out('large')
      let decoded
      try {
        decoded = Buffer.from(decodeURIComponent(body), 'utf8')
      } catch {
        return out('unreadable')
      }
      return ofBytes(decoded)
    }
    const size = base64Size(body)
    if (size > limits.bytes) return out('large')
    if (size > unpackLeft() || bytesTaken + size > limits.totalBytes) return out('total')
    const bytes = Buffer.from(body.replace(/\s+/g, ''), 'base64')
    spendUnpacked(bytes.length)
    return ofBytes(bytes)
  }
  // An address the file links to: https is fetched later (settlePictures), anything else is left out.
  const ofLink = (text, via) => {
    let url
    try {
      url = new URL(String(text))
    } catch {
      return out('linkLocal')
    }
    if (url.protocol === 'http:') return out('linkHttp')
    if (url.protocol !== 'https:') return out('linkLocal')
    if (links >= limits.links) return out('linkCount')
    links += 1
    return { link: url.href, ...(via && { via }) }
  }
  return {
    /** A picture from a source: { dataUrl } | { bytes } | { part } | { url, via? } | { src } (any of them, told apart). */
    take(source) {
      if (!source) return out('missing')
      if (source.bytes) return ofBytes(source.bytes)
      if (source.part) return ofPart(source.part)
      const text = String(source.src ?? source.dataUrl ?? source.url ?? '').trim()
      if (!text) return out('missing')
      if (/^data:/i.test(text)) return ofDataUrl(text)
      return ofLink(text, source.via)
    },
    /** Counts one picture left out for a reason a reader knows (missing: named but not held). */
    leaveOut: (reason) => out(reason),
    warnings: () => leftOutWarnings(counts),
    counts,
  }
}

/** Whether a model holds any picture to settle. */
export function hasPictures(model) {
  if (model?.type === 'graph') return (model.notes || []).some((note) => note?.picture)
  if (model?.type === 'mindmap') {
    let found = false
    walkTopics(model.root, (topic) => {
      if (topic.picture) found = true
    })
    return found
  }
  return false
}

function walkTopics(topic, visit, depth = 0) {
  if (!topic || typeof topic !== 'object' || depth > 1000) return
  visit(topic)
  for (const child of topic.children || []) walkTopics(child, visit, depth + 1)
}

// What sharp's cleaning says, as a reason.
const refusedAs = (error) => (error?.code === 'photo_too_large' ? (/pixel/i.test(error.message) ? 'pixels' : 'large') : error?.code === 'unsupported_photo' ? 'unreadable' : null)

/**
 * The model's pictures stored as photos. → { model, stored: [keys], photos: n, warnings, counts: { reason: n } }
 * photos: the app's photo service (cleanPicture or clean, store, remove; server/actions/mount.js). fetchLink(url, { via })
 * → { bytes } for a linked picture (the app's SSRF-safe fetcher); left out without one. dryRun: preview,
 * nothing stored. A failure part way removes what this call stored before it throws.
 */
export async function settlePictures(model, { photos, userId, fetchLink = null, dryRun = false, limits = PICTURE_LIMITS, now = Date.now } = {}) {
  const holders = []
  if (model?.type === 'graph') for (const note of model.notes || []) if (note?.picture) holders.push(note)
  if (model?.type === 'mindmap') walkTopics(model.root, (topic) => topic.picture && holders.push(topic))
  if (!holders.length) return { model, stored: [], photos: 0, warnings: [], counts: {} }
  const counts = {}
  const leave = (holder, reason) => {
    counts[reason] = (counts[reason] || 0) + 1
    holder.photo = null
  }
  if (!photos) {
    for (const holder of holders) if (!holder.picture.missing) leave(holder, 'noStore')
  }
  // Linked pictures: fetched a few at a time, all within limits.linkMs; each then told by its bytes.
  const taker = pictureTaker(limits)
  const byLink = new Map()
  for (const holder of holders) if (holder.picture?.link && holder.photo !== null) byLink.set(holder.picture.link + '\u0000' + (holder.picture.via || ''), holder.picture)
  const fetched = new Map()
  if (byLink.size && fetchLink) {
    const deadline = now() + limits.linkMs
    const queue = [...byLink.entries()]
    const worker = async () => {
      while (queue.length) {
        const [id, picture] = queue.shift()
        if (now() > deadline) {
          fetched.set(id, { missing: 'linkFailed' })
          continue
        }
        try {
          const { bytes } = await fetchLink(picture.link, { via: picture.via, maxBytes: limits.bytes, timeoutMs: Math.max(1000, deadline - now()) })
          fetched.set(id, Buffer.isBuffer(bytes) && bytes.length <= limits.bytes ? taker.take({ bytes }) : { missing: Buffer.isBuffer(bytes) ? 'large' : 'linkFailed' })
        } catch {
          fetched.set(id, { missing: 'linkFailed' })
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(limits.linksAtOnce, queue.length) }, worker))
  }
  // Each picture's bytes, once.
  const pictureOf = (holder) => {
    const picture = holder.picture
    if (!picture.link) return picture
    return fetched.get(picture.link + '\u0000' + (picture.via || '')) || { missing: 'linkFailed' }
  }
  const stored = []
  const bySha = new Map()
  let total = 0
  try {
    for (const holder of holders) {
      if (holder.photo === null) continue
      const picture = pictureOf(holder)
      // Counted by the reader already (its own taker): no second count here.
      if (picture.missing) {
        if (holder.picture.link) leave(holder, picture.missing)
        else holder.photo = null
        continue
      }
      let done = bySha.get(picture.sha256)
      if (!done) {
        if (bySha.size >= limits.count) {
          leave(holder, 'count')
          continue
        }
        if (total + picture.bytes.length > limits.totalBytes) {
          leave(holder, 'total')
          continue
        }
        let cleaned
        try {
          cleaned = await (photos.cleanPicture ? photos.cleanPicture(picture.bytes) : photos.clean(picture.bytes, { kinds: PICTURE_KINDS }))
        } catch (error) {
          const reason = refusedAs(error)
          if (!reason) throw error
          bySha.set(picture.sha256, { reason })
          leave(holder, reason)
          continue
        }
        total += picture.bytes.length
        const saved = await photos.store({ userId, bytes: cleaned.bytes, type: cleaned.type, ext: cleaned.ext, dryRun })
        if (!dryRun) stored.push(saved.key)
        done = { url: saved.url, width: cleaned.width, height: cleaned.height }
        bySha.set(picture.sha256, done)
      }
      if (done.reason) {
        leave(holder, done.reason)
        continue
      }
      const alt = typeof holder.picture.alt === 'string' ? holder.picture.alt.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 300) : ''
      holder.photo = { url: done.url, width: done.width, height: done.height, ...(alt && { alt }) }
    }
  } catch (error) {
    await Promise.all(stored.map((key) => photos.remove(key).catch(() => {})))
    throw error
  }
  const placed = holders.filter((holder) => holder.photo).length
  return { model: { ...model, warnings: [...(model.warnings || []), ...leftOutWarnings(counts)] }, stored, photos: placed, warnings: leftOutWarnings(counts), counts }
}
