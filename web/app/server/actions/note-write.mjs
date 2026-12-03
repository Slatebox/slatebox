// A stored note as an edit takes it back: what Keep, Undo and slate-wide Undo/Redo write when they put a note (or a
// note's keys) back. readNote gives each key as it reads; artwork reads as what it is ({fit, align, tokens, viewBox,
// chars}: no markup), which no edit takes (2026-12-03: every Keep of an infographic look was refused, "artwork has
// an unknown field: viewBox, chars"). Written back it is the stored markup with its fit, alignment and tokens; a note
// whose markup is gone goes back without it. Pure.
import { readNote } from 'slateboxjs/operations'

/** A stored note's artwork as add_nodes and update_nodes take it ({svg, fit?, align?, tokens?}), or null without markup. */
export function writableArtwork(options, read) {
  const svg = options?.svgContent
  if (typeof svg !== 'string' || !svg || !read || typeof read !== 'object') return null
  const tokens = read.tokens && typeof read.tokens === 'object' && Object.keys(read.tokens).length ? { tokens: { ...read.tokens } } : {}
  return { svg, ...(read.fit && { fit: read.fit }), ...(read.align && { align: read.align }), ...tokens }
}

/** One stored note read through the key table, every key as an edit takes it back (readNote's shape otherwise). */
export function readWritableNote(node) {
  const note = readNote(node)
  if (note.artwork) note.artwork = writableArtwork(node?.options, note.artwork)
  return note
}

/** Whether a read value of this key can be written back as it is (artwork read before it carried its markup cannot). */
export const writableValue = (key, value) => key !== 'artwork' || value === null || value === undefined || typeof value?.svg === 'string'
