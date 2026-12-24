// What a design adds to a picture the server draws (slate-picture.mjs, slate-export-svg.mjs), so an agent's file holds what
// a person's download does: words laid out, sized and broken as the canvas lays them out (slateboxjs/design/content does it
// for both), and a page's edge cutting what crosses it. Drawings, outlines and every other note's words are drawn as any
// slate's are.
//
// Only while the design studio is on, and only for notes on a page or whose words fit themselves: while it is off nothing
// here is asked.
import { freshTextSet } from 'slateboxjs/design'
import { laysWords, layWords, linesOf, smallestWords, wordArea } from 'slateboxjs/design/content'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { weightOf } from '../mcp/slate-view.mjs'
import { placeOf, plainText } from './note-words.mjs'

const r = (n) => Math.round(n * 100) / 100
const boxOf = (o) => ({ x: Number(o.x ?? o.xPos) || 0, y: Number(o.y ?? o.yPos) || 0, w: Number(o.width) || 100, h: Number(o.height) || 60, rotate: Number(o.rotate?.rotationAngle) || 0 })

/** Whether a box, turned or not, lies wholly inside a page (measured on the page's own axes). */
function within(note, page) {
  const turn = (((note.rotate || 0) - page.rotate) * Math.PI) / 180, back = (-page.rotate * Math.PI) / 180
  const [dx, dy] = [note.x + note.w / 2 - page.x - page.w / 2, note.y + note.h / 2 - page.y - page.h / 2]
  const [cx, cy] = [dx * Math.cos(back) - dy * Math.sin(back), dx * Math.sin(back) + dy * Math.cos(back)]
  const halfW = (Math.abs(note.w * Math.cos(turn)) + Math.abs(note.h * Math.sin(turn))) / 2, halfH = (Math.abs(note.w * Math.sin(turn)) + Math.abs(note.h * Math.cos(turn))) / 2
  return { wholly: Math.abs(cx) + halfW <= page.w / 2 + 0.01 && Math.abs(cy) + halfH <= page.h / 2 + 0.01, touches: Math.abs(cx) < halfW + page.w / 2 && Math.abs(cy) < halfH + page.h / 2 }
}

/** Gives a picture's notes what its designs need to be drawn whole: node.design = { options, page?, cut? }. byId: id → a note's stored options. */
export function addDesign(picture, byId) {
  if (!designHere()) return
  for (const node of picture.nodes) {
    const options = byId.get(node.id)
    if (!options || !(options.pageId || options.textFit)) continue
    const page = options.pageId ? byId.get(String(options.pageId)) : null
    const edge = page?.page ? boxOf(page) : null, lies = edge && within(node, edge)
    // (no more letters than the picture itself holds: PICTURE_LIMITS)
    const words = String(options.text ?? '').length > String(node.text ?? '').length ? { ...options, text: node.text } : options
    node.design = { options: words, ...(page?.page && { page: page.page }), ...(lies && lies.touches && !lies.wholly && { cut: edge }) }
  }
}

/** Whether the design part lays out this note's words. */
export const designLays = (node) => Boolean(node.design && laysWords(node.design.options))

/**
 * Where a design note's words go, in the shape layoutNote (note-words.mjs) answers in: every line at the size and place the
 * canvas gives it, from the layout stored with it while that is still true of its words.
 */
export function layoutDesign(node, fontOf) {
  const { page } = node.design, options = { ...node.design.options, text: plainText(node.design.options.text) }
  if (!options.text.trim()) return null
  const spacing = node.letterSpacing || 0
  // Words that fit themselves are tried at many sizes, and a line is as many times wider as its letters are larger: each
  // line is measured once, at one size.
  const known = new Map()
  const fontFor = (weight) => fontOf(node, weight ? weightOf(weight) : null)
  const measure = (text, styled, size) => {
    const weight = styled.fontWeight === node.design.options.fontWeight ? null : styled.fontWeight, key = `${weight}|${text}`
    if (!known.has(key)) {
      const font = fontFor(weight), words = text.split(' ')
      known.set(key, words.reduce((sum, word) => sum + (word ? font.width(word, Boolean(spacing)) : 0), 0) + font.space * (words.length - 1) + spacing * [...text].length)
    }
    return known.get(key) * size
  }
  const laid = freshTextSet(options) ?? layWords(options, measure, page ? smallestWords(page) : 0, wordArea(options))
  const lines = linesOf(options, laid), high = lines.reduce((sum, line) => sum + line.height, 0)
  const place = placeOf(node), [dx, dy] = node.textOffset || [0, 0]
  let y = place.y + dy + (node.alignY === 'top' ? 5 : node.alignY === 'bottom' ? place.h - 5 - high : (place.h - high) / 2)
  return {
    height: node.h,
    shrink: null,
    lines: lines.map((line) => {
      const font = fontFor(line.weight), width = measure(line.text, line.weight ? { ...options, fontWeight: line.weight } : options, line.size)
      const x = place.x + dx + (node.alignX === 'left' ? 5 : node.alignX === 'right' ? place.w - 5 - width : (place.w - width) / 2)
      const at = y + line.height / 2 + ((font.ascent - font.descent) / 2) * line.size
      y += line.height
      return { text: line.text, x, y: at, width, size: line.size, color: line.color || null, weight: line.weight ? weightOf(line.weight) : null, font }
    }).filter((line) => line.text.trim()),
  }
}

/** What a note draws, cut where its page ends. */
export function atPageEdge(node, svg) {
  const cut = node.design?.cut
  if (!cut) return svg
  const turn = (sign) => (cut.rotate ? ` transform="rotate(${sign * cut.rotate} ${r(cut.x + cut.w / 2)} ${r(cut.y + cut.h / 2)})"` : '')
  const box = [cut.x, cut.y, cut.w, cut.h].map(r)
  return `<g${turn(1)}><svg x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" viewBox="${box.join(' ')}" overflow="hidden"><g${turn(-1)}>${svg}</g></svg></g>`
}
