// What a drawing for a design is asked with: the design around it read from the slate's notes (design-art/brief.mjs), and
// the hand of its other art measured by slateboxjs/art. drawings.create, Ask Slatebox and the drawing pane all go through
// here, so they ask for the same drawing. Pure.
import { handOf, isArtKind, paintedSvg, sampleOf } from 'slateboxjs/art'
import { aspectFor, designAt, designDrawingOf } from '../../imports/api/common/design-art/brief.mjs'

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const long = (hex) => (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex).toLowerCase()
/** Colors given as hex, under the design's names for them where it has them. */
const named = (list, known = []) => (list || []).filter((hex) => HEX.test(hex)).map(long).map((hex, i) => ({ name: known.find((c) => c.hex === hex)?.name ?? `color${i + 1}`, hex }))
/** The colors a drawing wears: its tokens that are no shade of another. */
const wornColors = (tokens) => Object.entries(tokens ?? {}).filter(([name]) => !name.includes('-')).map(([name, hex]) => ({ name, hex }))

/**
 * nodes: the slate's notes; kind, colors (hex), words: as asked; noteId: the slot or drawing it is for; pageId: the page in view.
 * from: a drawing to change instead, { svg, tokens, kind?, source?, fit?, words? }.
 * → { art, change, words } for shapeService.draw, or null when nothing here belongs to a design: then it is an ordinary drawing.
 */
export function designDrawing(nodes, { kind = null, colors = [], words = null, noteId = null, pageId = null, from = null } = {}) {
  const design = designAt(nodes, { noteId, pageId })
  const wears = named(colors, design?.colors)
  if (from) {
    const worn = wornColors(from.tokens)
    if (!design && !worn.length && !from.source) return null
    const again = from.source && isArtKind(from.kind)
    return {
      // changed as it was drawn (one tile, a sheet of six) and finished again; else as it stands
      change: again ? from.source : paintedSvg(from.svg, from.tokens),
      art: { colors: wears.length ? wears : worn.length ? worn : design?.colors ?? [], fit: from.fit, ...(again && { kind: from.kind, aspect: from.viewBox?.[3] ? from.viewBox[2] / from.viewBox[3] : aspectFor(from.kind, design) }) },
      // what it was to say beside it is still to be said
      words: words ?? from.words ?? null,
    }
  }
  if (!design && !kind) return null
  const pieces = design?.pieces ?? []
  const aspect = aspectFor(kind, design)
  const width = design?.into?.width ?? design?.page?.width
  return {
    art: {
      ...(kind && { kind }), colors: wears.length ? wears : design?.colors ?? [],
      ...(aspect && { aspect }), ...(width && { width }),
      hand: handOf(pieces), sample: sampleOf(pieces),
    },
    words,
  }
}

/** A drawing on a slate, as `from` takes it, or null. */
export function drawingFrom(options) {
  const found = designDrawingOf(options)
  return found && { svg: found.svg, tokens: found.tokens, fit: options.artwork.fit }
}
