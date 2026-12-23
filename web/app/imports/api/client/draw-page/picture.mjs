// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A diagram link's slate (common/draw-link/slate.mjs) as the picture /draw paints first (paint.mjs): for every note, the
// outline the engine draws it with, its box, colors and words, and every line's path, from the engine's own line layout
// (slateboxjs/lines). Pure, plain data: it is made in the page's worker (layout.entry.mjs) and posted to the page.
//
// Only what a diagram link's slate uses is read (NOTE_OPTIONS, LINE_OPTIONS): scripts/draw-page.test.mjs fails when the
// link's slate starts to hold anything else, so a look the engine draws is never silently missing here.
import { notePos } from 'slateboxjs/operations'
import { lineNotesOf, slateLineLayout } from 'slateboxjs/lines'
import { withStickyOutlines } from '../../common/sticky-shape.mjs'

/** The note options a diagram link's slate holds: those this picture draws, and those that draw nothing in a still view. */
export const NOTE_OPTIONS = Object.freeze({
  drawn: Object.freeze(['id', 'text', 'width', 'height', 'xPos', 'yPos', 'backgroundColor', 'borderColor', 'borderWidth', 'borderOpacity', 'borderStyle', 'opacity',
    'fontFamily', 'fontSize', 'fontColor', 'foregroundColor', 'textXAlign', 'textYAlign', 'textOffset', 'textLines', 'textBox', 'shape', 'vectorPath', 'fillRule', 'filters', 'image', 'imageOrigWidth', 'imageOrigHeight', 'imageFit']),
  still: Object.freeze(['name', 'defaultShaped', 'animations', 'lineColor', 'lineWidth', 'shapeHint', 'shapeRef', 'groupId', 'photo', 'showTextTab', 'isLocked']),
})
export const LINE_OPTIONS = Object.freeze(['id', 'parentId', 'childId', 'lineColor', 'lineWidth', 'lineOpacity', 'lineType', 'lineDash', 'showParentArrow', 'showChildArrow', 'label', 'labelFontSize', 'labelPosition', 'sourceAnchor', 'targetAnchor', 'lineCurviness', 'lineCurveType'])

/** The only pictures a diagram link's slate shows: this server's own icon files. */
const ICON = /^\/sbimages\/icons\/[a-z0-9-]+\/[a-z0-9-]+\.(?:svg|png)$/

/** How far a curved line bows when it does not say (the engine's compat.ts, for a slate in the app's stored form). */
const CURVINESS = 0.1
const DASH = { '-': [3, 1], dashed: [3, 1], '.': [1, 1], dotted: [1, 1] }
const custom = (o) => ['evenodd', 'nonzero'].includes(o.fillRule) || o.textBox !== undefined || Boolean(o.shapeRef)
// How much of its box a named shape leaves for words (the engine's shapeTextInset).
function inset(shape) {
  const name = `${shape ?? 'rectangle'}`.toLowerCase()
  if (name.includes('diamond')) return 0.6
  if (name.includes('triangle')) return 0.55
  if (name.includes('star')) return 0.5
  return name.includes('ellipse') || name.includes('circle') ? 0.82 : 1
}

/** Where a note's words fit (fit: wrapped and shrunk to it) and where they are placed (place), in the note's own space. */
function areas(o, w, h) {
  if (custom(o)) {
    const b = o.textBox && ['x', 'y', 'w', 'h'].every((k) => Number.isFinite(o.textBox[k])) ? o.textBox : { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
    const area = { x: b.x * w, y: b.y * h, w: b.w * w, h: b.h * h }
    return { fit: area, place: area }
  }
  const share = inset(o.shape)
  return { fit: { x: (w * (1 - share)) / 2, y: (h * (1 - share)) / 2, w: w * share, h: h * share }, place: { x: 0, y: 0, w, h } }
}

/**
 * The picture: { notes, lines, box }. notes in paint order, the first `under` of them below the lines. grown: heights
 * (by note id) that the page found its words need, as the engine grows a plain note.
 */
export function pictureOf(slate, grown = {}) {
  // (own keys only: a link may call a step constructor)
  const { nodes: sized } = withStickyOutlines({ nodes: slate.nodes.map((node) => (Object.hasOwn(grown, node.options.id) ? { ...node, options: { ...node.options, height: grown[node.options.id] } } : node)) })
  const layout = slateLineLayout({ nodes: sized.map((node) => ({ ...node, relationships: { associations: (node.relationships?.associations ?? []).map((line) => ({ lineCurviness: CURVINESS, ...line })) } })) })
  // (a note with a picture is a plain box to a line; its outline is still what the picture is cut to)
  const outlines = lineNotesOf({ nodes: sized.map(({ options }) => ({ options: { ...options, image: undefined } })) })
  const notes = sized.map(({ options: o }, k) => {
    const { x, y } = notePos(o, 0)
    const width = Number(o.width) || 100
    const height = Number(o.height) || 60
    const { outlinePath: d, outlineBox: view, keepAspect } = outlines[k]
    const own = custom(o)
    const dash = DASH[o.borderStyle]?.map((n) => n * (o.borderWidth || 1)).join(',')
    const text = `${o.text ?? ''}`
    return {
      id: o.id, x, y, width, height,
      d: d ?? null,
      view: view ? [view.x, view.y, view.width, view.height] : null,
      keepAspect,
      own,
      // a rounded box is drawn at its own size: its border stays whole at the edge, as a custom outline's does
      whole: own || Boolean(d && view.x === 0 && view.y === 0 && view.width === width && view.height === height),
      rule: o.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
      fill: o.backgroundColor, stroke: o.borderColor, strokeWidth: o.borderWidth, strokeOpacity: o.borderOpacity, opacity: o.opacity,
      ...(dash && { dash }),
      shadow: o.filters?.vect || null,
      ...(ICON.test(o.image ?? '') && { image: { src: o.image, width: Number(o.imageOrigWidth) || width, height: Number(o.imageOrigHeight) || height, cover: o.imageFit === 'cover' } }),
      ...(text && {
        text,
        ...areas(o, width, height),
        font: o.fontFamily || 'sans-serif', size: Number(o.fontSize) || 14, ink: o.fontColor ?? o.foregroundColor,
        across: o.textXAlign, down: o.textYAlign,
        dx: Number(o.textOffset?.x) || 0, dy: Number(o.textOffset?.y) || 0,
        ...(o.textLines?.some?.((line) => line && typeof line === 'object') && { styles: o.textLines }),
      }),
    }
  })
  const given = new Map(sized.flatMap((node) => node.relationships?.associations ?? []).map((line) => [`${line.id ?? `${line.parentId}->${line.childId}`}`, line]))
  const lines = layout.lines.map((line) => {
    const a = given.get(line.id)
    const thick = Math.max(1, line.width)
    return {
      id: line.id, from: line.from, to: line.to, d: line.d, width: line.width, color: a.lineColor || '#333333', opacity: a.lineOpacity ?? 1,
      start: Boolean(line.arrowStart), end: Boolean(line.arrowEnd),
      ...(a.lineDash === 'dashed' && { dash: `${thick * 4} ${thick * 3}` }),
      ...(a.lineDash === 'dotted' && { dash: `0.1 ${thick * 2.5}`, round: true }),
      ...(line.label && { label: line.label, labelAt: line.labelAt, labelSize: line.labelSize }),
    }
  })
  return { notes, lines, under: layout.under.length }
}
