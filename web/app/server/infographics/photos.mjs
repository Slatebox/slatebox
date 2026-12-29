// A note's photo for a PowerPoint file, from wherever the note keeps it: in the note itself (a data address), in this
// install's own storage, or at a public address (pptx: export.mjs picturesOf). A PNG or JPEG goes in as it is; a WebP,
// a GIF (its first picture), an SVG and a photo a phone stored sideways are written again, since PowerPoint does not
// draw them the way the canvas does. What cannot be had is said in a few words a person can act on (PhotoMissed).
//
// A photo of a few megabytes can take hundreds in memory while it is decoded, so each is made ready in the picture
// process, one at a time on the whole server (picture-worker.mjs); and one export decodes so many pixels at most, and the
// same picture once (photoBook).
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { drawPicture } from '../common/picture-worker.mjs'
import { isRasterImage } from '../common/upload-kinds.mjs'
import { startsAsSvg } from '../common/svg-start.mjs'
import { StoredPictureError } from '../common/stored-picture.mjs'

/** Most bytes one photo may be: at a public address, and in this install's own storage (what an upload may be). */
export const PHOTO_BYTES = 8 * 1024 * 1024
export const STORED_PHOTO_BYTES = 20 * 1024 * 1024
/** The content types a public address may answer with. */
export const PHOTO_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'])
const SVG_BYTES = 2 * 1024 * 1024

/** Said of a photo whose turn did not come in time. */
export const LATE = 'the photos took too long to read'

/** A photo that is left out, and why: reason finishes "The photo on ... is left out: ". */
export class PhotoMissed extends Error {
  constructor(reason) {
    super(reason)
    this.name = 'PhotoMissed'
    this.reason = reason
  }
}

/** Why an address gave no photo (this install's storage, or safe-fetch.mjs FetchRefused), in the card's words. */
export function whyNot(error) {
  if (error instanceof PhotoMissed) return error.reason
  if (error instanceof StoredPictureError) return error.message
  const said = String(error?.message || '')
  if (/only https/i.test(said)) return 'its address does not start with https'
  if (/not public/i.test(said)) return 'its address is not public'
  if (/not a web address|credentials/i.test(said)) return 'its address cannot be read'
  if (/too long/i.test(said)) return 'its address took too long to answer'
  if (/too large/i.test(said)) return 'it is larger than 8 MB'
  if (/file type/i.test(said)) return 'its address does not answer with a picture'
  if (/pixels/i.test(said)) return 'it has too many pixels'
  return 'its address did not answer'
}

/** A data address's bytes, or null when it is not one. */
export function dataBytes(url) {
  const m = /^data:([^,]{0,200}),/i.exec(url)
  if (!m) return null
  const body = url.slice(m[0].length)
  try {
    return /;\s*base64/i.test(m[1]) ? Buffer.from(body, 'base64') : Buffer.from(decodeURIComponent(body), 'utf8')
  } catch {
    throw new PhotoMissed('it could not be read')
  }
}

// How many pixels an SVG draws per unit so it is sharp at the note's size (72 is one to one in the renderer).
function densityFor(svg, { width = 0, height = 0 } = {}, scale = 2) {
  const root = /<svg\b[^>]*>/i.exec(svg.subarray(0, 8192).toString('utf8'))?.[0] ?? ''
  const size = (name) => Number(new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`, 'i').exec(root)?.[1]) || 0
  const view = /\sviewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(root)
  const w = size('width') || Number(view?.[1]) || 100
  const h = size('height') || Number(view?.[2]) || 100
  return Math.round(72 * Math.min(30, Math.max(1, scale * Math.max(width / w, height / h))))
}

/** Most pixels the photos of one export may have together: 80 photos from a phone (12 megapixels each). */
export const EXPORT_PIXELS = 1_000_000_000
/** Most one photo may have when it goes into the file as it is, read a few rows at a time. Any other: PICTURE_LIMITS.maxPixels. */
export const READ_PIXELS = 268_000_000

/** What one export keeps while its photos are made: the pixels it may still decode, and each picture made so far, by its bytes. */
export const photoBook = (pixels = EXPORT_PIXELS) => ({ left: pixels, made: new Map() })

// Why a photo could not be made ready (picture-worker.mjs PictureError), in the card's words.
const NOT_READY = {
  'too-many-pixels': 'it has too many pixels',
  'too-many-together': 'the photos on this slate have too many pixels together',
  busy: 'too many pictures were being read at that moment. Try again shortly',
  failed: 'the server could not read it at that moment. Try again shortly',
  'too-large': 'it is too large for the file',
  timeout: LATE,
}

async function readyPhoto(bytes, { render, size: { width = 0, height = 0 } = {}, most, book, inTime, who, left }) {
  if (startsAsSvg(bytes)) {
    if (!render) throw new PhotoMissed('this server cannot draw an SVG')
    const drawn = await Promise.resolve(render(bytes, { density: densityFor(bytes, { width, height }), maxInputBytes: SVG_BYTES, limitInputPixels: 48e6 })).catch((error) => {
      if (error?.code === 'busy') throw new PhotoMissed(NOT_READY.busy)
      return null
    })
    if (!drawn?.png) throw new PhotoMissed('the SVG could not be drawn')
    return { png: new Uint8Array(drawn.png) }
  }
  if (!isRasterImage(bytes)) throw new PhotoMissed('it is not a PNG, JPEG, WebP, GIF or SVG picture')
  // One that takes more than its share of the file is drawn again as large as what its note shows needs (three pixels for
  // each unit), then smaller until it fits. The smallest is kept as it is: the file's own limit has the last word.
  const side = Math.min(4096, Math.ceil(3 * Math.max(width, height)) || 2048)
  const file = await drawPicture(bytes, { as: 'file', most, side, left: () => book.left, maxInOrder: READ_PIXELS, stillWanted: inTime, who, ...(left && { waitMs: Math.max(0, left()) }) })
    .catch((error) => { throw new PhotoMissed((error?.stored && 'it is too large for this server to read') || (NOT_READY[error?.code] ?? 'the file is damaged')) })
  book.left -= file.pixels
  if (file.asItIs) return bytes[0] === 0x89 ? { png: new Uint8Array(bytes) } : { jpeg: new Uint8Array(bytes) }
  return { [file.format]: new Uint8Array(file.data) }
}

/**
 * A photo's bytes as { png } or { jpeg }, or PhotoMissed. size: the largest note it fills, in canvas units. most: the
 * bytes it may take in the file; a larger one is made smaller. book: the export's photoBook. inTime(): false once the
 * export no longer waits, so a photo whose turn comes later is not decoded for nobody. left(): the milliseconds it still
 * waits. who: the person it is for (people take turns).
 */
export function photoFrom(bytes, { render, size, most = PHOTO_BYTES, book = photoBook(), inTime = () => true, left, who } = {}) {
  if (!bytes?.length) return Promise.reject(new PhotoMissed('its address did not answer'))
  const from = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  const name = createHash('sha256').update(from).digest('base64')
  if (!book.made.has(name)) {
    const making = readyPhoto(from, { render, size, most, book, inTime, left, who })
    making.catch(() => {}) // (each note that shows it is told on its own)
    book.made.set(name, making)
  }
  return book.made.get(name)
}

/** What the person calls a photo's note: its first words, or its file's name. */
function calledOf(o) {
  const words = (o.svgContent ? '' : String(o.text ?? '')).replace(/\s+/g, ' ').trim()
  if (words) return `The photo on "${words.length > 40 ? `${words.slice(0, 39).trimEnd()}…` : words}"`
  let file = ''
  try {
    if (!/^data:/i.test(o.image)) file = decodeURIComponent(new URL(o.image, 'https://x.invalid').pathname.split('/').pop() || '')
  } catch { /* no name */ }
  // (a name a person gave it: a stored file's random one says nothing)
  return /^[\w .()-]{1,60}$/.test(file) && !/[A-Za-z0-9]{15,}/.test(file) ? `The photo ${file}` : 'A photo on a note with no words'
}

const NAMED = 5
/** The photos left out, each by its note and its reason, for the export's card. missed: [{ o, reason }] */
export function missedWarnings(missed) {
  const list = missed.slice(0, NAMED).map(({ o, reason }) => `${calledOf(o)} is left out: ${reason}. Its note is kept.`)
  const more = missed.length - list.length
  if (more > 0) list.push(`${more} more ${more === 1 ? 'photo is' : 'photos are'} left out. Their notes are kept.`)
  return [...new Set(list)]
}
