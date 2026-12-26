// A stored note as an edit takes it back: what Keep, Undo and slate-wide Undo/Redo write when they put a note (or a
// note's keys) back. readNote gives each key as it reads; artwork reads as what it is ({fit, align, tokens, viewBox,
// chars}: no markup), which no edit takes (2026-12-03: every Keep of an infographic look was refused, "artwork has
// an unknown field: viewBox, chars"). Written back it is the stored markup with its fit, alignment and tokens; a note
// whose markup is gone goes back without it. Pure.
import { readNote, readPhotoValue } from 'slateboxjs/operations'
import { readableFont } from './offered-font.mjs'

// The picture a note shows, as update_nodes takes it: a photo with its words, or one set from the style bar. Null for no
// picture, undefined for one no edit can write back (an address the contract refuses).
function writablePicture(options, photo) {
  if (typeof options?.image !== 'string' || !options.image || options.media) return null
  const picture = photo ?? { url: options.image, width: options.imageOrigWidth, height: options.imageOrigHeight }
  return readPhotoValue(picture).ok ? picture : undefined
}

/** A stored note's artwork as add_nodes and update_nodes take it ({svg, fit?, align?, tokens?}), or null without markup. */
export function writableArtwork(options, read) {
  const svg = options?.svgContent
  if (typeof svg !== 'string' || !svg || !read || typeof read !== 'object') return null
  const tokens = read.tokens && typeof read.tokens === 'object' && Object.keys(read.tokens).length ? { tokens: { ...read.tokens } } : {}
  return { svg, ...(read.fit && { fit: read.fit }), ...(read.align && { align: read.align }), ...tokens }
}

/**
 * A stored note's own outline (an icon, a database's cylinder, a drawing) as add_nodes and update_nodes take it:
 * { name, d, fillRule } and the shape pack's ref. readNote gives its name alone ("custom:<name>"), which both refuse.
 * Null when the note stores no outline.
 */
function writableOutline(options, read) {
  const d = String(options?.vectorPath || '')
  if (!/^\s*[Mm]/.test(d)) return null
  const { name, ...ref } = options.shapeRef && typeof options.shapeRef === 'object' ? options.shapeRef : {}
  return { name: String(name || read.slice(7) || 'custom'), d, fillRule: options.fillRule === 'evenodd' ? 'evenodd' : 'nonzero', ...(Object.keys(ref).length && { ref }) }
}

/** Whether a read shape is an outline's name alone. */
export const namesOutline = (shape) => typeof shape === 'string' && /^custom(:|$)/.test(shape)

/** One stored note read through the key table, every key as an edit takes it back (readNote's shape otherwise). */
export function readWritableNote(node) {
  const note = readNote(node)
  if (namesOutline(note.shape)) note.shape = writableOutline(node?.options, note.shape)
  if (note.artwork) note.artwork = writableArtwork(node?.options, note.artwork)
  note.photo = writablePicture(node?.options, note.photo)
  // a note stored without a font, or with a stack, is drawn in Arial: left out, one put back would take a new note's font
  if (!node?.options?.image && !node?.options?.media) note.fontFamily = readableFont(note.fontFamily || 'Arial')
  return note
}
