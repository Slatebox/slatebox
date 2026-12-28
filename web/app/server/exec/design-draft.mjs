// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A design in Ask Slatebox (a post, a flyer, an invitation, a menu, a card, a badge), on the server's side of the drawing: what
// the model is told, what its drawing is asked again for, and what is put right. All of it runs only when the agent says it is
// making a design: the start conversation's plan (settled), or its own answer here (exec-chat.mjs `design`).
//
// The words on it are the agent's: nothing here changes, cuts or removes one. A contact or a price is compared with the
// person's (design-words.mjs), and what differs is said beside the preview.
//
//   createDesigns({ message, board, history, settled })  { settled, place, read(labels) }: the design to draw or null, where a
//                                       page would go, and the design an answer names
//   designContext(design, message, board, now, history)  the page (or one for each piece) and what they gave to put on it
//   designProblem(nodes, design)        the contacts and prices of their last message that are not on it, in words for its one
//                                       redraft, or null
//   designWarning(nodes, design)        the same for the person, with the ones on it they never gave and the prices the agent
//                                       worked out, or null
//   fitDesignPlan(operations, nodes, design)  the plan with its page made right without a model: a page behind the words,
//                                       at the size asked for, holding every note; no lines; no words that cannot be read.
//                                       Null when nothing needs doing.
//   designPages(operations, board, design)  the plan with its page a page of a design and what is on it its parts, as the ones made
//                                       in steps are kept: it downloads, takes another size, and a place left for a photo
//                                       takes one. Null when it has no page.
//   designFrame(nodes)                  the box round the pages, for the preview, or null
//
// No Meteor, no model.
import { isLineShape } from '../../imports/api/common/drawn-line.mjs'
import { applyPlanToJSON, notePos } from 'slateboxjs/operations'
import { briefTurns, dateLine, designOf, designSpec, sizeAsked } from '../../imports/api/common/design/request.mjs'
import { exactCheck } from './design-words.mjs'
import { ogCardMeasure } from '../methods/presentationCard.mjs'
import { textArea } from '../../imports/api/common/architecture/geometry.mjs'
import { pageFields } from '../../imports/api/common/design/pages.mjs'
import { noteLeast } from '../../imports/api/common/solids/flag.mjs'
import { boardAreas } from '../actions/beside-boards.mjs'
import { tidyPage } from './design-tidy.mjs'

export const PAGE_ID = 'design-page'
/** The space between what is on the slate already and the page. */
const BESIDE = 80
const MAX_OPERATIONS = 50
/** The least side of a note with words, and of any other: a line or a dot is as thin as it was drawn, down to what a slate takes here. */
const LEAST = 20
const leastBare = () => noteLeast().noteMin ?? 2
const MOST = 5000

const boxOf = (node) => {
  const o = node?.options || {}
  const { x, y } = notePos(o)
  const width = Number(o.width), height = Number(o.height)
  return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0 ? { x, y, width, height } : null
}
const wordsOf = (node) => String(node?.options?.text ?? '').trim()

/** Where a new page goes on a slate, and its id: beside everything on it, its boards too (they are not among its notes), an earlier design keeping its own page. */
function placeOn(board) {
  const nodes = board?.nodes || []
  const boxes = [...nodes.map(boxOf).filter(Boolean), ...boardAreas(board)]
  const taken = (id) => nodes.some((node) => String(node?.options?.id ?? '').startsWith(id))
  let id = PAGE_ID
  for (let n = 2; taken(id); n += 1) id = `${PAGE_ID}-of${n}`
  return { id, x: boxes.length ? Math.round(Math.max(...boxes.map((b) => b.x + b.width)) + BESIDE) : 0, y: boxes.length ? Math.round(Math.min(...boxes.map((b) => b.y))) : 0 }
}

/** The designs of one request: { settled, place, read }. `settled`: the kinds the start conversation's agent named (["flyer"]), or null. */
export function createDesigns({ message, board = null, history = [], settled = null, now = new Date(), files = null }) {
  const context = (labels) => { const design = designOf(labels); return design && { ...designContext(design, message, board, now, history, files), labels: [labels].flat() } }
  const size = sizeAsked(message)
  return { settled: settled ? context(settled) : null, place: { ...placeOn(board), ...(size && { width: size.width, height: size.height }) }, read: context }
}

/** What a design's drawing keeps to: designSpec, their words turn by turn, its place. */
// files: what is attached to the message ({ words, seen: the names of those only the agent can read, a picture or a PDF }): given too
export function designContext(design, message, board = null, now = new Date(), history = [], files = null) {
  const { turns, site } = briefTurns(message)
  const spec = designSpec(turns, design, now)
  const { id, x, y } = placeOn(board)
  // what they said before, what their site says, and what the slate says already was given too
  const earlier = (history ?? []).map((turn) => turn?.message).filter((text) => typeof text === 'string')
  const base = { ...spec, turns, words: turns.join('\n'), before: [...earlier, ...turns.slice(0, -1)].join('\n'), known: [site, ...earlier, ...(board?.nodes ?? []).map(wordsOf), ...(files?.words ? [files.words] : [])].join('\n'), ...(files?.seen?.length && { seen: files.seen }), lines: LINES.test(message) }
  if (!spec.pieces) return { ...base, page: { ...spec.page, id, x, y } }
  // a flyer, a poster and an invitation: a page for each, side by side
  let left = x
  const pages = spec.pieces.map(({ label, page }, i) => { const at = { ...page, label, id: `${id}-${i + 1}`, x: left, y }; left += page.width + BESIDE; return at })
  return { ...base, page: pages[0], pages }
}
// they want lines or arrows on it; otherwise a design has none
const LINES = /\b(?:arrows?|connect(?:ed|ors?|ing)?|dotted lines?|lines? (?:from|to|between))\b/i
/** The page a piece of the design keeps to, by the id of the note that is its page. */
const pageOf = (design, id) => design.pages?.find((page) => page.id === id) ?? design.page

/** The design as the model reads it: only what they gave, and the page it goes on. */
export const designLines = (design) => ({
  kind: design.label,
  ...(design.pages
    ? { pages: design.pages.map(({ label, id, x, y, width, height, said }) => ({ kind: label, id, x, y, width, height, size: said })) }
    : { page: { id: design.page.id, x: design.page.x, y: design.page.y, width: design.page.width, height: design.page.height, size: design.page.said } }),
  ...(design.quoted.length && { exactWords: design.quoted }),
  ...(design.colors.length && { colors: design.colors.map(({ said, hex, exact }) => (exact ? hex : `${said}, such as ${hex}`)) }),
  ...(design.avoid.length && { colorsTheyDoNotWant: design.avoid.map(({ said }) => said) }),
  ...(design.dates.length && { calendar: design.dates.map(dateLine) }),
  ...(design.noPictures && { noPictures: true }),
  ...(design.only && { nothingElse: true }),
})

// ---- a drawing against their words -----------------------------------------------------------------------------------

const drawnWords = (nodes) => (nodes ?? []).map(wordsOf).filter(Boolean).join('\n')

/** What their last message gave and the drawing lacks, in words for its one redraft, or null. `nodes`: the notes it adds. */
export function designProblem(nodes, design) {
  const { missing } = exactCheck(design, drawnWords(nodes))
  return missing.length ? `the ${design.label} leaves out ${missing.join(', ')}, which they gave in their last message. Draw the whole ${design.label} again with it, unless they asked to leave it off or to work a price out from it: then list that price in workedOut` : null
}

/** What to look at before they use it, in one plain line for the person, or null. */
export function designWarning(nodes, design) {
  const { missing, added, worked, replaced } = exactCheck(design, drawnWords(nodes))
  const told = [...(missing.length ? [`${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} not on it`] : []), ...(added.length ? [`it shows ${added.join(', ')}, ${design.seen?.length ? `read from ${design.seen.join(' and ')}` : 'which you did not give'}`] : [])]
  return [...(told.length ? [`Check it before you use it: ${told.join('; ')}.`] : []), ...(worked.length ? [`Worked out: ${worked.join(', ')}${replaced.length ? ` (${replaced.join(', ')} not shown)` : ''}.`] : [])].join(' ') || null
}

// ---- putting a drawing right -----------------------------------------------------------------------------------------

const rgb = (color) => {
  const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})(?:[0-9a-f]{2})?$/i.exec(String(color ?? '').trim())?.[1]
  if (!hex) return { white: [255, 255, 255], black: [0, 0, 0] }[String(color ?? '').trim().toLowerCase()] ?? null
  const six = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
  return [0, 2, 4].map((i) => parseInt(six.slice(i, i + 2), 16))
}

/** The pages of a drawing, the largest first when none carries the page's id: [{ node, box }]. */
function pagesOf(nodes) {
  const all = nodes.map((node) => ({ node, box: boxOf(node) })).filter((n) => n.box)
  const named = all.filter(({ node }) => String(node.options?.id ?? '').startsWith(PAGE_ID))
  const middle = (b) => [b.x + b.width / 2, b.y + b.height / 2]
  // "design-page-name", "design-page-frame": a part of a page whose id begins like the page's own
  const partOf = (n, page) => { const [x, y] = middle(n.box); return page !== n && page.box.width * page.box.height > n.box.width * n.box.height && x > page.box.x && x < page.box.x + page.box.width && y > page.box.y && y < page.box.y + page.box.height }
  if (named.length) return named.filter((n) => !named.some((page) => partOf(n, page)))
  const holds = (page) => all.filter((n) => { const [x, y] = middle(n.box); return x >= page.box.x && x <= page.box.x + page.box.width && y >= page.box.y && y <= page.box.y + page.box.height }).length
  const best = all.filter(({ node }) => !wordsOf(node)).sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0]
  return best && holds(best) >= Math.max(2, all.length * 0.6) ? [best] : []
}
const ratioOf = ({ width, height }) => width / height
/** A page keeps its shape when they gave a size, and when the kind has only one (a story fills a phone). */
const fixedShape = (design, page = design.page) => page.asked || Boolean(design.pages) || design.id === 'story'
const offShape = (box, page) => Math.abs(ratioOf(box) / ratioOf(page) - 1) > 0.03
// What is printed on one kind of paper comes on that paper: a certificate drawn 1056 x 1108 fits no printer. The other way up is
// theirs to choose, and so is a whole sheet, Letter or A4, of several small ones.
const ONE_PAPER = new Set(['menu', 'flyer', 'poster', 'sign', 'certificate', 'business-card'])
const SHEETS = [816 / 1056, 794 / 1123]
/** The paper a page drawn off its shape goes on, or null when it may stay as it was drawn. */
function paperOf(design, its, drawn) {
  if (!ONE_PAPER.has(design.id)) return null
  const shape = ratioOf(drawn), near = (ratio, by) => Math.abs(shape / ratio - 1) <= by, other = { ...its, width: its.height, height: its.width }
  if (drawn.width * drawn.height > 816 * 1056 * 0.8 && SHEETS.some((ratio) => near(ratio, 0.01) || near(1 / ratio, 0.01))) return null
  return near(ratioOf(other), 0.1) ? other : its
}
const OVAL = /ellipse|circle|oval/i
/**
 * A star, a seal, a circle, a drawing: it keeps its proportions, where a frame, a band or a line may grow one way only. Read from
 * what is drawn (vectorPath, then shape); an older name (shapeHint) can be left from another shape, so it comes last.
 */
function ownOutline(o) {
  const drawn = [o.vectorPath, o.shape?.name ?? o.shape, o.shapeHint].find((value) => (typeof value === 'string' ? value.trim() : value)) ?? 'rectangle'
  return !isLineShape(o) && !/^\s*(?:rounded)?rect(?:angle)?\s*$/i.test(typeof drawn === 'string' ? drawn : '')
}

const luminance = (color) => rgb(color).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const LEAST_CONTRAST = 2.6
// about how wide the engine sets words, by character: East Asian ones are as wide as the size, capitals wider than small letters
const wide = (word) => [...word].reduce((sum, c) => sum + (/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 1 : /[MWm@%]/.test(c) ? 1 : c === 'w' ? 0.85 : /[\p{Lu}0-9&]/u.test(c) ? 0.68 : /[ilj.,'|!:;]/.test(c) ? 0.3 : 0.6), 0)
// the same in the face the note is set in: a serif is wider than that ("Noon" in Fraunces was cut to "No..." in the picture)
const widthIn = ({ fontFamily, fontWeight } = {}) => (word) => Math.max(wide(word), ogCardMeasure({ text: word, size: 1000, family: fontFamily || 'Roboto', weight: fontWeight ?? 'bold' }) / 1000)
const spaced = (text) => (/[\u3040-\u30ff\u3400-\u9fff]/.test(text) ? [...text] : text.split(/\s+/)).filter(Boolean)
const linesFor = (text, width, size, measure) => String(text).split('\n').reduce((lines, para) => {
  let used = 0, count = 1
  for (const word of spaced(para)) {
    const w = measure(word) * size
    if (used && used + w > width) { count += 1; used = 0 }
    used += w + (/[\u3040-\u9fff]/.test(word) ? 0 : 0.28 * size)
  }
  return lines + count
}, 0)
const PAD = 18

/** The size a note's words fit it at, no larger than they were set: its longest word on one line, its lines in its height. */
export function sizeThatFits(text, { width, height, shape, fontSize, ...font }) {
  const measure = widthIn(font)
  const inside = Math.max(20, textArea({ x: 0, y: 0, width, height }, shape).wrap.width - PAD)
  const longest = Math.max(...spaced(text).map(measure), 0.1)
  let size = Math.min(fontSize, inside / longest)
  for (let step = 0; step < 24 && linesFor(text, inside, size, measure) * size * 1.3 + PAD > height * 1.04 && size > 6; step += 1) size *= 0.95
  return Math.max(6, Math.floor(size * 2) / 2)
}

/**
 * The plan with its drawing put right, or null when it is as it should be. `operations` are the plan's as they were
 * previewed and `created` the notes each one made ([[id]], applyPlanToJSON's report); `nodes` the new notes as drawn.
 */
export function fitDesignPlan(operations, created, nodes, design) {
  if (!design || !nodes?.length) return null
  const now = new Map(nodes.map((node) => [node.options.id, { node, box: boxOf(node), o: node.options }]).filter(([, n]) => n.box))
  if (!now.size) return null
  const pages = pagesOf(nodes).map(({ node }) => node.options.id)
  const changes = new Map()
  const set = (id, patch) => changes.set(id, { ...(changes.get(id) ?? {}), ...patch })
  const at = new Map([...now].map(([id, { box }]) => [id, { ...box, fontSize: Number(now.get(id).o.fontSize) || 20 }]))

  // each note belongs to the page its middle is on, else to the nearest
  const middle = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
  const away = (b, p) => { const c = middle(b); return Math.hypot(Math.max(p.x - c.x, 0, c.x - p.x - p.width), Math.max(p.y - c.y, 0, c.y - p.y - p.height)) }
  const held = new Map(pages.map((id) => [id, []]))
  for (const [id, { box }] of now) if (!held.has(id) && pages.length) held.get([...pages].sort((a, b) => away(box, now.get(a).box) - away(box, now.get(b).box))[0]).push(id)

  let added = null
  if (!pages.length) {
    // words with no page behind them: one, in the color they asked for or white
    const all = [...at.values()]
    const [x, y] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.y))]
    const [r, b] = [Math.max(...all.map((n) => n.x + n.width)), Math.max(...all.map((n) => n.y + n.height))]
    const margin = Math.round(Math.max(r - x, b - y) * 0.07)
    added = { x: x - margin, y: y - margin, width: r - x + margin * 2, height: b - y + margin * 2 }
    held.set(design.page.id, [...now.keys()])
    at.set(design.page.id, { ...added, fontSize: 20 })
  }

  for (const [pageId, ids] of held) {
    const page = at.get(pageId)
    // the page holds everything on it: it grows with its words. A decoration that runs off the edge is not a reason to grow.
    const worded = ids.filter((id) => wordsOf(now.get(id).node))
    const edge = Math.min(page.width, page.height) * 0.04
    const right = Math.max(page.x + page.width, ...worded.map((id) => at.get(id).x + at.get(id).width + (at.get(id).x + at.get(id).width > page.x + page.width ? edge : 0)))
    const bottom = Math.max(page.y + page.height, ...worded.map((id) => at.get(id).y + at.get(id).height + (at.get(id).y + at.get(id).height > page.y + page.height ? edge : 0)))
    const leftmost = Math.min(page.x, ...worded.map((id) => at.get(id).x - (at.get(id).x < page.x ? edge : 0)))
    const top = Math.min(page.y, ...worded.map((id) => at.get(id).y - (at.get(id).y < page.y ? edge : 0)))
    const grown = { x: leftmost, y: top, width: right - leftmost, height: bottom - top }
    // then it takes its own shape again (the size they gave, a story's, else the one it was drawn at), wide or tall as needed
    const given = pageOf(design, pageId), paper = fixedShape(design, given) || added ? null : paperOf(design, given, page), its = paper ?? given
    const kept = Boolean(paper) || fixedShape(design, its) || added
    const shape = kept ? ratioOf(its) : ratioOf(page)
    const whole = grown.width / grown.height > shape ? { width: grown.width, height: grown.width / shape } : { width: grown.height * shape, height: grown.height }
    const from = { x: grown.x - (whole.width - grown.width) / 2, y: grown.y - (whole.height - grown.height) / 2 }
    // and its size: the one they gave, else the usual one when it keeps that shape, so a design is never a thumbnail
    const target = kept || !offShape(whole, its) ? its : page
    const k = target.width / whole.width
    const place = (b) => ({ x: page.x + (b.x - from.x) * k, y: page.y + (b.y - from.y) * k, width: b.width * k, height: b.height * k, fontSize: b.fontSize * k })
    if (Math.abs(k - 1) > 0.004 || Math.abs(whole.width - page.width) > 1 || Math.abs(whole.height - page.height) > 1 || Math.abs(from.x - page.x) > 1 || Math.abs(from.y - page.y) > 1 || Math.abs(target.height - page.height) > 1) {
      for (const id of ids) at.set(id, { ...at.get(id), ...place(at.get(id)) })
      // a frame or a line that went nearly from edge to edge does so on the paper too, as far from the edge as before
      const wider = ((whole.width - grown.width) / 2) * k, taller = ((whole.height - grown.height) / 2) * k
      if (paper) for (const id of ids) {
        const { node, o, box } = now.get(id), b = at.get(id)
        // (the room a note keeps round its words does not shrink with them, or they would shrink twice)
        if (wordsOf(node)) { const more = PAD * Math.max(0, 1 - k); Object.assign(b, { x: b.x - more / 2, y: b.y - more / 2, width: b.width + more, height: b.height + more }) }
        if (wordsOf(node) || ownOutline(o)) continue
        if (wider > 1 && box.width >= page.width * 0.8) Object.assign(b, { x: b.x - wider, width: b.width + 2 * wider })
        if (taller > 1 && box.height >= page.height * 0.8) Object.assign(b, { y: b.y - taller, height: b.height + 2 * taller })
      }
      // a band or a picture drawn to the page's old edge reaches the new one
      for (const id of ids) {
        const { node, o, box: was } = now.get(id), b = at.get(id)
        if (wordsOf(node) || ownOutline(o) || Math.abs(was.x - page.x) > 2 || Math.abs(was.width - page.width) > 4) continue
        at.set(id, { ...b, x: page.x, width: target.width })
      }
      at.set(pageId, { ...page, width: target.width, height: target.height })
    }
  }

  // a shape that only decorates stays on the page: one hanging over its edge is brought back in
  for (const [pageId, ids] of held) for (const id of ids) {
    if (wordsOf(now.get(id).node)) continue
    const p = at.get(pageId), b = at.get(id)
    const by = ownOutline(now.get(id).o) ? Math.min(1, p.width / b.width, p.height / b.height) : null
    const [width, height] = by ? [b.width * by, b.height * by] : [Math.min(b.width, p.width), Math.min(b.height, p.height)]
    at.set(id, { ...b, width, height, x: Math.min(Math.max(b.x, p.x), p.x + p.width - width), y: Math.min(Math.max(b.y, p.y), p.y + p.height - height) })
  }

  // several pages stand clear of each other once they are their size
  if (pages.length > 1) {
    const first = at.get(pages[0])
    const across = Math.max(1, Math.min(pages.length, Math.round(Math.sqrt(pages.length * 1.6 * (first.height / first.width)))))
    const crowded = pages.some((a, i) => pages.slice(i + 1).some((b) => { const [p, q] = [at.get(a), at.get(b)]; return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height }))
    if (crowded) pages.forEach((id, i) => {
      const p = at.get(id)
      const to = { x: first.x + (i % across) * (first.width + 40), y: first.y + Math.floor(i / across) * (first.height + 40) }
      const [dx, dy] = [to.x - p.x, to.y - p.y]
      for (const each of [id, ...held.get(id)]) at.set(each, { ...at.get(each), x: at.get(each).x + dx, y: at.get(each).y + dy })
    })
  }

  // words that can be read: not see-through, not the color of what is behind them, their longest word inside the note
  const order = [...now.keys()]
  const under = (id) => {
    const c = middle(at.get(id))
    for (let i = order.indexOf(id) - 1; i >= 0; i -= 1) {
      const { o } = now.get(order[i]), b = at.get(order[i])
      if (rgb(o.backgroundColor) && Number(o.opacity ?? 1) >= 0.6 && c.x >= b.x && c.x <= b.x + b.width && c.y >= b.y && c.y <= b.y + b.height) return { id: order[i], color: o.backgroundColor }
    }
    return { id: null, color: '#ffffff' }
  }
  // how wide the shape behind some words is across them: a circle is narrower away from its middle
  const across = (id, b, tall) => {
    const s = at.get(id), { o } = now.get(id)
    if (!OVAL.test(String(o.shape?.name ?? o.shape ?? o.shapeHint ?? ''))) return s.width
    const off = Math.min(1, (Math.abs(middle(b).y - middle(s).y) + tall / 2) / (s.height / 2))
    return s.width * Math.sqrt(1 - off * off)
  }
  for (const [id, { node, o }] of now) {
    const text = wordsOf(node)
    if (!text) continue
    const b = at.get(id)
    const seeThrough = Number(o.opacity ?? 1) < 0.6 || o.backgroundColor === 'transparent' || !rgb(o.backgroundColor)
    if (Number(o.opacity ?? 1) < 0.6) set(id, { opacity: 1, backgroundColor: 'transparent' })
    const below = under(id)
    const behind = seeThrough ? below.color : o.backgroundColor
    const ink = o.foregroundColor ?? o.fontColor ?? '#000000'
    if (rgb(ink) && contrast(ink, behind) < LEAST_CONTRAST) set(id, { foregroundColor: contrast('#ffffff', behind) > contrast('#141414', behind) ? '#ffffff' : '#141414' })
    const words = String(o.text)
    const shape = o.shape?.name ? o.shape : o.shapeHint ?? o.shape
    const face = { fontFamily: o.fontFamily, fontWeight: o.fontWeight }
    const paint = changes.get(id)?.foregroundColor ?? ink
    const page = pages.find((each) => held.get(each).includes(id))
    // words on a band that the page behind it would hide (white on a white page)
    const hidden = seeThrough && below.id && page && below.id !== page && rgb(paint) && rgb(now.get(page).o.backgroundColor) && contrast(paint, now.get(page).o.backgroundColor) < LEAST_CONTRAST
    // hanging over its edge, they move onto it
    const band = hidden && at.get(below.id)
    if (band && b.height <= band.height) b.y = Math.min(Math.max(b.y, band.y), band.y + band.height - b.height)
    if (Array.isArray(o.textLines)) {
      // lines of their own sizes shrink together, by what the largest needs
      const base = Number(o.fontSize) || 20
      const most = Math.max(base, ...o.textLines.map((line) => Number(line?.fontSize) || 0))
      const largest = most * (b.fontSize / base)
      b.fontSize *= sizeThatFits(words, { ...b, ...face, shape, fontSize: largest }) / largest
      continue
    }
    b.fontSize = sizeThatFits(words, { ...b, ...face, shape })
    // words set on a circle or a band and wider than it, in a color the page hides: they fit the shape instead
    if (!hidden) continue
    const lines = words.split('\n')
    for (let step = 0; step < 24 && b.fontSize > 6; step += 1) {
      const drawn = lines.length * b.fontSize * 1.2
      if (Math.min(b.width, Math.max(...lines.map(widthIn(face))) * b.fontSize) <= across(below.id, b, drawn) * 0.94) break
      b.fontSize = Math.floor(b.fontSize * 0.94 * 2) / 2
    }
  }

  // two pieces of words set over each other: the lower one moves down as far as it has to, and when the page has no room left
  // they are set a little smaller. Words on a band or a circle stay on it.
  const inked = (id) => {
    const b = at.get(id), o = now.get(id).o, text = String(o.text), measure = widthIn({ fontFamily: o.fontFamily, fontWeight: o.fontWeight }), wrap = Math.max(20, b.width - PAD)
    const h = Array.isArray(o.textLines) ? b.height : Math.min(b.height, linesFor(text, wrap, b.fontSize, measure) * b.fontSize * 1.2)
    const w = Math.min(wrap, Math.max(...text.split('\n').map((line) => spaced(line).reduce((sum, word) => sum + measure(word) * b.fontSize + (/[\u3040-\u9fff]/.test(word) ? 0 : 0.28 * b.fontSize), 0)), 1))
    return { x: b.x + (b.width - w) / 2, y: b.y + (b.height - h) / 2, w, h }
  }
  for (const [pageId, ids] of held) {
    const page = at.get(pageId), words = ids.filter((id) => wordsOf(now.get(id).node)), over = (a, b) => (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 ? Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) : 0)
    const free = new Set(words.filter((id) => { const { id: below } = under(id), { o } = now.get(id); return (!below || below === pageId) && (o.backgroundColor === 'transparent' || !rgb(o.backgroundColor)) && !Array.isArray(o.textLines) }))
    const clash = () => words.some((a, i) => words.slice(i + 1).some((b) => (free.has(a) || free.has(b)) && over(inked(a), inked(b)) > 2))
    if (words.length < 2 || words.length > 60 || !clash()) continue
    const was = new Map(words.map((id) => [id, { ...at.get(id) }])), foot = page.y + page.height * 0.965
    let done = false
    // (those that meet, and what is as large as they are: a list stays one size)
    const meet = new Set(words.filter((a) => words.some((b) => a !== b && over(inked(a), inked(b)) > 2)).map((id) => at.get(id).fontSize)), smaller = (id) => free.has(id) && meet.has(was.get(id).fontSize)
    for (let k = 1; k > 0.55 && !done; k *= 0.93) {
      for (const id of words) at.set(id, { ...was.get(id), fontSize: smaller(id) ? Math.max(6, Math.round(was.get(id).fontSize * k * 2) / 2) : was.get(id).fontSize })
      const order = words.toSorted((a, b) => { const [p, q] = [inked(a), inked(b)]; return p.y + p.h / 2 - q.y - q.h / 2 || p.x - q.x })
      for (const [i, id] of order.entries()) for (let turn = 0; turn < i && free.has(id); turn += 1) {
        const hit = Math.max(0, ...order.slice(0, i).map((other) => { const gap = over(inked(other), inked(id)); return gap > 0 ? inked(other).y + inked(other).h - inked(id).y + at.get(id).fontSize * 0.2 : 0 }))
        if (hit <= 0) break
        at.set(id, { ...at.get(id), y: at.get(id).y + hit })
      }
      done = !clash() && words.every((id) => !free.has(id) || inked(id).y + inked(id).h <= Math.max(foot, was.get(id).y + was.get(id).height))
    }
    // no arrangement holds: as it was drawn
    if (!done) for (const [id, box] of was) at.set(id, box)
    // (the note stays on the page with its words)
    else for (const id of free) { const b = at.get(id), out = b.y + b.height - (page.y + page.height); if (out > 0) { const { h } = inked(id), height = Math.max(h + 4, b.height - out * 2); at.set(id, { ...b, y: b.y + (b.height - height) / 2, height }) } }
  }

  // what stands beside its place, on a rim or on the foot (design-tidy.mjs)
  // (whether a line can be read on this color, in the one it has by now)
  const reads = (id, color) => { const o = now.get(id).o, paint = changes.get(id)?.foregroundColor ?? o.foregroundColor ?? o.fontColor ?? '#000000'; return !rgb(paint) || !rgb(color) || contrast(paint, color) >= LEAST_CONTRAST }
  for (const [page, ids] of held) for (const [id, patch] of tidyPage({ page, ids, at, now, inked, reads }).borders) set(id, patch)

  for (const [id, { node, box, o }] of now) {
    const b = at.get(id), least = wordsOf(node) ? LEAST : leastBare()
    const next = { x: Math.round(b.x), y: Math.round(b.y), width: Math.min(MOST, Math.max(least, Math.round(b.width))), height: Math.min(MOST, Math.max(least, Math.round(b.height))) }
    const was = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) }
    const moved = Object.fromEntries(Object.entries(next).filter(([key, value]) => Math.abs(value - was[key]) > 0))
    if (Object.keys(moved).length) set(id, moved)
    if (wordsOf(now.get(id).node) && Math.abs(b.fontSize - (Number(o.fontSize) || 20)) >= 0.5) {
      const scale = b.fontSize / (Number(o.fontSize) || 20)
      set(id, { fontSize: Math.min(500, Math.round(b.fontSize * 2) / 2), ...(Array.isArray(o.textLines) && { textLines: o.textLines.map((line) => (line?.fontSize ? { ...line, fontSize: Math.round(line.fontSize * scale * 2) / 2 } : line)) }) })
    }
  }

  // (a line that carries words stays)
  const noLines = design.lines || operations.some((op) => op?.style?.label || op?.changes?.label) ? operations : operations.filter((op) => op?.kind !== 'connect_nodes' && op?.kind !== 'update_connections')
  if (!changes.size && !added && noLines.length === operations.length) return null
  return withChanges(noLines, noLines.map((op) => created[operations.indexOf(op)]), changes, added && { ...at.get(design.page.id), id: design.page.id, color: design.colors.find(({ said }) => new RegExp(`${said}\\s+(?:back(?:ground|drop)|page|fondo|fundo|fond)`, 'i').test(design.words))?.hex ?? '#ffffff' })
}

// the one word that keeps a photo's place, as the instructions ask for it ("with the single word Photo in it (in their language)")
const PLACE = /^[\s[(]*(?:(?:your|our|a|add|tu|su|una|votre|ihr) )?(?:photo(?:graph)?|picture|foto(?:graf[ií]a)?|fotografie|imagen|image|bild|immagine|zdjęcie|фото|תמונה|صورة|写真|照片|사진)(?: here| aquí| ici| hier)?[\s\])]*$/iu

export function designPages(operations, board, design) {
  if (!design) return null
  const before = new Set((board?.nodes ?? []).map((node) => node.options?.id))
  const { slate, report } = applyPlanToJSON(structuredClone({ ...board, nodes: board?.nodes ?? [] }), { message: 'Preview', operations }, { requireMatches: false })
  const made = slate.nodes.filter((node) => !before.has(node.options?.id)), pages = pagesOf(made).filter(({ node }) => !wordsOf(node))
  if (!pages.length || made.some(({ options }) => options.page)) return null
  const created = (report?.operations ?? []).map((op) => op?.changed ?? [])
  const styles = new Map(), blank = new Set()
  for (const { node, box } of pages) {
    const its = pageOf(design, node.options.id), label = its.label ?? design.label
    const same = Math.abs(its.width - box.width) < 2 && Math.abs(its.height - box.height) < 2
    styles.set(node.options.id, { page: pageFields({ ...box, said: same ? its.said : '' }, label[0].toUpperCase() + label.slice(1)) })
  }
  for (const node of made) {
    const id = node.options.id, box = boxOf(node)
    if (styles.has(id) || !box) continue
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    const on = pages.find(({ box: p }) => x >= p.x && x <= p.x + p.width && y >= p.y && y <= p.y + p.height)
    if (!on) continue
    const place = PLACE.test(wordsOf(node)) && Boolean(rgb(node.options.backgroundColor)) && box.width * box.height > on.box.width * on.box.height * 0.03
    if (place) blank.add(id)
    styles.set(id, { design: { page: on.node.options.id, ...(place ? { slot: 'picture' } : wordsOf(node) && { part: 'Words' }) } })
  }
  const out = [], late = new Map()
  for (const [index, op] of operations.entries()) {
    const [id, ...rest] = op?.kind === 'add_nodes' ? created[index] ?? [] : []
    if (!id || rest.length || !styles.has(id)) { out.push(op); continue }
    const { text, ...bare } = op
    out.push({ ...bare, ids: [id], ...(text !== undefined && !blank.has(id) && { text }), style: { ...op.style, ...styles.get(id) } })
    styles.delete(id)
    blank.delete(id)
  }
  // (what one operation made several of)
  for (const [id, style] of styles) {
    const changes = { ...style, ...(blank.has(id) && { text: '' }) }, key = JSON.stringify(changes)
    late.set(key, { kind: 'update_nodes', target: { ids: [...(late.get(key)?.target.ids ?? []), id] }, changes })
  }
  const all = [...out, ...late.values()]
  return all.length <= MAX_OPERATIONS ? all : null
}

export function designFrame(nodes) {
  const boxes = (nodes ?? []).filter((node) => node.options?.page).map(boxOf).filter(Boolean)
  if (!boxes.length) return null
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y))
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }
}

const STYLE = ['borderWidth', 'borderColor', 'opacity', 'backgroundColor', 'foregroundColor', 'fontSize', 'textLines']
/** The operations with each note's changes made where the note is made, else by an update at the end; null past the plan's limit. */
function withChanges(operations, created, changes, page) {
  const touched = new Set(operations.flatMap((op) => (op?.kind === 'add_nodes' ? [] : op?.target?.ids ?? [])))
  const out = []
  const late = []
  for (const [index, op] of operations.entries()) {
    const ids = created[index] ?? []
    const patch = op?.kind === 'add_nodes' && ids.length === 1 && !touched.has(ids[0]) && [op.x, op.y, op.width, op.height].every(Number.isFinite) ? changes.get(ids[0]) : null
    if (!patch) { out.push(op); continue }
    const { style, own } = Object.entries(patch).reduce((all, [key, value]) => ({ ...all, [STYLE.includes(key) ? 'style' : 'own']: { ...all[STYLE.includes(key) ? 'style' : 'own'], [key]: value } }), { style: {}, own: {} })
    out.push({ ...op, ...own, ...(Object.keys(style).length && { style: { ...(op.style ?? {}), ...style } }) })
    changes.delete(ids[0])
  }
  // the notes left (several made by one operation): those with the same change share one update
  for (const [id, patch] of changes) {
    const same = late.find((op) => JSON.stringify(op.changes) === JSON.stringify(patch))
    if (same) same.target.ids.push(id)
    else late.push({ kind: 'update_nodes', target: { ids: [id] }, changes: patch })
  }
  const first = page ? [{ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [page.id], x: Math.round(page.x), y: Math.round(page.y), width: Math.round(page.width), height: Math.round(page.height), style: { backgroundColor: page.color, borderWidth: 0 } }] : []
  const all = [...first, ...out, ...late]
  return all.length <= MAX_OPERATIONS ? all : null
}
