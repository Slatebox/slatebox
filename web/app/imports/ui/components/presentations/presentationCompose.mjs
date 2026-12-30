// A presentation deck, composed from the slate and an art direction. The direction says what
// the deck is (its style, title, the layout and words of each step, the pictures it wants) and
// comes from the AI or, without it, from localDirection. composeDeck turns it into what the
// presenter plays on the live canvas: the slate's own notes, skinned by the style; stage notes
// (titles, stickers, bubbles, braces, ribbons, masked pictures) placed in free canvas space; and
// steps with Prezi camera moves (frames, roll, deep zooms, a homecoming finale). Every stage note
// has a landscape and a portrait geometry. Pure and deterministic: shared by the presenter and
// the server, so a deck composed in either place is the same deck.
import * as P from './presentationPaths.mjs'
import * as shapes from 'slateboxjs/shapes'
import { artImage } from './presentationArt.mjs'
import { blend } from './presentationBackground.mjs'
import { contrastRatio } from './presentationDim.mjs'
import { DEFAULT_STYLE, STYLES, STYLE_IDS, cleanStyleRef, resolveStyle, textOn } from './presentationStyles.mjs'
import { HEADING_LETTERS, groupNotes, headingOf } from './presentationPlan.mjs'
import { isEarlierBar, pollPart, roomDrawingKey } from '../../../api/common/rooms/layout.mjs'
import { rotatedBounds } from './presentationFraming.mjs'
import { HIDDEN_LINES, carried, heldBlank, isHiddenLine, marksOf } from '../../../api/common/hidden-lines.mjs'
import { autoFixDirection, betterQuality, presentationQuality, qualityFeedback, stampQuality } from '../../../api/common/presentation-quality.mjs'
import { liftField, oneSceneEach } from '../../../api/common/presentation-lift.mjs'
import { haveIds, withIds } from '../../../api/common/step-ids.mjs'

export const DECK_VERSION = 4
export const LAYOUTS = ['title', 'overview', 'dive', 'hero', 'treeBuild', 'trace', 'sweep', 'group', 'bigNumber', 'quote', 'split', 'compare', 'focus', 'cover', 'finale']
/** The layouts a direction's middle steps may use (the opening and the finale are the composer's). */
export const STEP_LAYOUTS = LAYOUTS.filter((layout) => !['title', 'cover', 'finale'].includes(layout))
export const SURPRISES = new Set(['bigNumber', 'quote', 'compare', 'trace'])
/** The most steps of a direction that are not push-ins (layout focus: presentationPushIns.mjs). */
export const MAX_STEPS = 12
/** With push-ins, the most steps in all and the most push-ins (presentationPushIns.mjs MAX_DECK_STEPS, MAX_PUSH_INS). */
const MAX_WITH_PUSH_INS = 20
const MAX_FOCUS_STEPS = 10
/** A push-in's camera: its note and detail fill this much of the screen; a phone frames them edge to edge. */
const FOCUS_FILL = 0.55
const FOCUS_MAX_FILL = 0.75
const FOCUS_PHONE_FILL = 0.94
/** The same for a close look at a detail, turned as far as a style turns: its sticker and its print whole on a phone. */
const DEEP_PHONE_FILL = 0.8
/** The smallest words a push-in frames, in CSS px on a 1440 x 900 screen (the bar is 22) and on a 390 x 844 phone (16). */
const FOCUS_TEXT_PX = 25
const FOCUS_PHONE_PX = 17
/** A push-in into a note alone: its words read at about this size at 1440, framed at no less than this fill. */
const FOCUS_ALONE_PX = 56
const FOCUS_ALONE_MIN_FILL = 0.45
/** A push-in's detail line, in words (presentationPushIns.mjs DETAIL_WORDS). */
const FOCUS_DETAIL_WORDS = 18
export const CAPTION_WORDS = 12
/** The most decoration notes (stars, rings, grid lines) a deck adds. */
export const MAX_DECOR = 40
const DEFAULT_CTA = 'Open the slate'
export { headingOf }
const plainWords = (text) => String(text ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? ''
const sameWords = (a, b) => plainWords(a) === plainWords(b)

// ─── words ──────────────────────────────────────────────────────────────────

const words = (text) => String(text || '').trim().split(/\s+/).filter(Boolean)
const firstLine = (text) => String(text || '').split('\n').map((line) => line.trim()).find(Boolean) || ''
const short = (text, n = 60) => {
  const t = firstLine(text)
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t
}
// All-caps placeholder runs ("YOUR TOPIC HERE"): two or more capitalised words in a row.
const PLACEHOLDER = /\b[A-Z][A-Z0-9'’]{1,}(?:\s+[A-Z][A-Z0-9'’]{1,})+\b/g
const pad2 = (n) => String(n).padStart(2, '0')

/** A caption made safe: at most 12 words, no all-caps placeholder runs, plain spacing. */
export function cleanCaption(text, limit = CAPTION_WORDS) {
  const cleaned = String(text || '').replace(PLACEHOLDER, '').replace(/\s+/g, ' ').trim()
  const list = words(cleaned)
  if (list.length <= limit) return cleaned
  return `${list.slice(0, limit).join(' ').replace(/[,;:—–-]+$/, '')}…`
}

// Where a note sits, said instead of what it says (conductor 11 walk, 2026-12-06: an agent's push-in detail lines on
// TEST were all this: "Sits beside the install target in the goals branch.", "Grouped with delays and paid-ad spend
// pressure.", "Centre position connects the goals, risks, channels and metrics branches."). The group step before a
// push-in already shows where its note sits, so such a line is filler: the push-in frames its note alone instead.
// Slatebox's own lines from the slate ("Next: ...", "Under it: ...") lead with a label and quote the slate's notes.
const OWN_LEAD = /^(?:next|then|under it):\s/i
// A verb that only places a note, then where (conductor 14 review: a verb anywhere plus a place anywhere also dropped
// real details such as "Appears between 2 and 5 days after exposure" or "Top left quadrant: high impact, low effort").
const PLACED = /\b(?:sits?|sitting|placed|positioned|nested)\s+(?:right\s+|just\s+|directly\s+)?(?:beside|alongside|between|next to|adjacent to|under|underneath|above|below|to the (?:left|right) of|in the (?:centre|center|middle|corner)|at the (?:top|bottom|centre|center|middle|edge)|on the (?:left|right|edge))\b/i
const GROUPED = /\b(?:grouped|clustered)\s+(?:together\s+)?with\b/i
// verbs that also carry content ("found in most teams", "appears between 2 and 5 days") place a note only beside another
const BESIDE = /\b(?:is\s+)?(?:read|shown|appears?|found|lies|located)\s+(?:right\s+|just\s+|directly\s+)?(?:beside|alongside|next to|adjacent to)\b/i
const FILLER = [
  PLACED, GROUPED, BESIDE,
  // "Part of Went well, after Shipped search", "After Event queue, alongside Analytics worker" (nothing said after)
  /^part of\b[^.]*,\s*(?:after|before|alongside|beside|next to|between)\b/i,
  /^(?:after|before)\s[^,.;]+,\s*(?:alongside|beside|next to|between)\s[^,.;]+\.?$/i,
  // "Centre position connects ...", "Central node of the map"
  /\b(?:centre|center|central|middle) (?:position|spot|slot)\b/i,
  /^(?:the\s+)?(?:centre|center|central|middle|root) node\b/i,
  // "Top left of the board", "in the bottom-right corner" (a matrix's "Top left quadrant: ..." is content)
  /\b(?:top|bottom|upper|lower)[ -]?(?:left|right)(?:\s+corner\b|\s+of the (?:slate|board|map|canvas|page|drawing)\b)/i,
  // "Leads to the next node"
  /\b(?:next|previous|preceding|neighbou?ring|adjacent|nearby|sibling) (?:node|box|shape|bubble)s?\b/i,
]

/** Whether a detail line only says where a note sits on the slate (its place, its neighbours), not what it says. */
export function positionalFiller(text) {
  const line = String(text || '').replace(/\s+/g, ' ').trim()
  if (!line || OWN_LEAD.test(line)) return false
  return FILLER.some((pattern) => pattern.test(line))
}

/**
 * Whether a caption only repeats a note: it contains a note's whole text (of three words or more)
 * and that note is most of what it says. A caption that names a note inside a sentence of its own
 * ("Chapter II: Free and open source") summarises; one that is the note again repeats.
 */
export function repeatsNote(caption, texts) {
  const c = String(caption || '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (!c) return false
  return texts.some((text) => {
    const t = firstLine(text).toLowerCase().replace(/\s+/g, ' ')
    return (words(t).length >= 3 || t.length >= 16) && c.includes(t) && t.replace(/[^a-z0-9]/g, '').length >= c.replace(/[^a-z0-9]/g, '').length * 0.75
  })
}

/** Text compared as words: lower case, plain quotes and spaces, no trailing ellipsis. */
const plainText = (text) => String(text || '').toLowerCase().replace(/[“”"‘’']/g, '').replace(/…$/, '').replace(/[.!?,;:]+$/, '').replace(/\s+/g, ' ').trim()
/** Whether `quote` is a note's own words: a run of words in one of `texts`. */
export function quoteOnSlate(quote, texts) {
  const q = plainText(quote)
  if (words(q).length < 2) return false
  return texts.some((text) => plainText(text).includes(q))
}

// ─── the slate as a graph ───────────────────────────────────────────────────

/**
 * The slate's notes as the composer reads them: boxes, text, connections, the main root and its
 * branches, a typical note size (`unit`) and the box everything is in.
 */
export function slateGraph(layout) {
  const notes = new Map()
  const stack = [...(layout?.nodes || [])].reverse().map((node) => ({ node, parent: null }))
  const seen = new Set()
  while (stack.length) {
    const { node, parent } = stack.pop()
    if (node?.nodeId == null) continue
    const id = String(node.nodeId)
    if (!notes.has(id)) {
      const bbox = node.metrics?.bbox
      const box = bbox && [bbox.x, bbox.y, bbox.width, bbox.height].every(Number.isFinite)
        ? rotatedBounds(bbox, Number(node.metrics.rotation) || 0) : { x: 0, y: 0, width: 0, height: 0 }
      notes.set(id, { id, text: firstLine(node.description), words: String(node.description || '').trim(), box, parent: null, children: [] })
    }
    const entry = notes.get(id)
    if (parent && parent !== id && !entry.parent) {
      entry.parent = parent
      notes.get(parent)?.children.push(id)
    }
    if (seen.has(node)) continue
    seen.add(node)
    const kids = node.childrenNodes || []
    for (let i = kids.length - 1; i >= 0; i -= 1) stack.push({ node: kids[i], parent: id })
  }
  const list = [...notes.values()].filter((note) => note.box.width > 0 || note.box.height > 0)
  const heights = list.map((note) => Math.min(note.box.width, note.box.height) || note.box.height).sort((a, b) => a - b)
  const unit = Math.min(240, Math.max(24, heights[Math.floor(heights.length / 2)] || 56))
  const descendants = (id) => {
    let count = 0
    const todo = [...(notes.get(id)?.children || [])]
    while (todo.length) {
      const next = todo.pop()
      count += 1
      todo.push(...(notes.get(next)?.children || []))
    }
    return count
  }
  const roots = list.filter((note) => !note.parent)
  const main = roots.map((note) => ({ note, size: descendants(note.id) })).sort((a, b) => b.size - a.size)[0]
  const root = main && main.note.children.length >= 2 ? main.note.id : null
  // Branch index: which of the root's children a note grows from (else its group's index).
  const branchOf = new Map()
  if (root) {
    notes.get(root).children.forEach((child, index) => {
      const todo = [child]
      while (todo.length) {
        const next = todo.pop()
        branchOf.set(next, index)
        todo.push(...(notes.get(next)?.children || []))
      }
    })
  }
  const box = unionBoxes(list.map((note) => note.box))
  return { notes, list, root, branchOf, unit, box, edges: list.filter((note) => note.parent).length }
}

function unionBoxes(boxes) {
  const valid = boxes.filter(Boolean)
  if (!valid.length) return { x: 0, y: 0, width: 0, height: 0 }
  const x0 = Math.min(...valid.map((b) => b.x))
  const y0 = Math.min(...valid.map((b) => b.y))
  const x1 = Math.max(...valid.map((b) => b.x + b.width))
  const y1 = Math.max(...valid.map((b) => b.y + b.height))
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}
const overlaps = (a, b, gap = 0) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
const inflate = (b, d) => ({ x: b.x - d, y: b.y - d, width: b.width + d * 2, height: b.height + d * 2 })
const centre = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
// Where the line from a box's centre toward a point leaves the box, `gap` past its edge: a ribbon starts and ends here,
// beside a note's words rather than on them (checkout-postmortem's Replay ribbon ran through "The timeline" and the
// outage's own label, 2026-12-08).
const rim = (b, toward, gap = 0) => {
  const c = centre(b)
  const dx = toward.x - c.x
  const dy = toward.y - c.y
  const len = Math.hypot(dx, dy)
  if (!len) return c
  const t = Math.min(dx ? (b.width / 2) / Math.abs(dx) : Infinity, dy ? (b.height / 2) / Math.abs(dy) : Infinity)
  const k = Math.min(1, t + gap / len)
  return { x: c.x + dx * k, y: c.y + dy * k }
}

/**
 * The slate's groups, as steps show them: the root's branches (each with what grows from it), or
 * for a slate without one root, the notes grouped by connection and nearness.
 */
export function slateGroups(layout, graph = slateGraph(layout)) {
  const groups = []
  const taken = new Set()
  if (graph.root) {
    taken.add(graph.root)
    graph.notes.get(graph.root).children.forEach((child) => {
      const ids = []
      const todo = [child]
      while (todo.length) {
        const next = todo.shift()
        if (taken.has(next)) continue
        taken.add(next)
        ids.push(next)
        todo.push(...(graph.notes.get(next)?.children || []))
      }
      if (ids.length > 8) groupNotes(layout, { only: new Set(ids), max: 6 }).forEach((part) => groups.push(part))
      else if (ids.length) groups.push(ids)
    })
  }
  const rest = graph.list.map((note) => note.id).filter((id) => !taken.has(id))
  if (rest.length) {
    let parts = groupNotes(layout, { only: new Set(rest) })
    // A slate that is one group (a flow, a cluster) is shown in its branches, never all at once.
    if (!groups.length && parts.length === 1 && parts[0].length >= 3) parts = groupNotes(layout, { only: new Set(rest), max: Math.min(3, parts[0].length - 1) })
    parts.forEach((part) => groups.push(part))
  }
  return groups.map((ids) => {
    const lead = ids.find((id) => graph.notes.get(id)?.parent === graph.root) || ids[0]
    return { ids, lead, box: unionBoxes(ids.map((id) => graph.notes.get(id)?.box)), text: graph.notes.get(lead)?.text || '' }
  })
}

/** What kind of slate this is, from its shape and words. */
export function classifySlate(layout, name = '') {
  const graph = slateGraph(layout)
  const n = graph.list.length
  const texts = graph.list.map((note) => note.text).join(' \n ')
  const all = `${name} ${texts}`
  if (/\b(vs\.?|versus|pros?|cons?|compared?|comparison|before|after)\b/i.test(all) && n >= 4) return 'comparison'
  if (graph.root && graph.notes.get(graph.root).children.length >= 3) return n <= 7 ? 'launch' : 'tree'
  const chain = graph.list.filter((note) => note.children.length <= 1).length
  if (graph.edges >= n - 2 && n >= 3 && chain >= n * 0.8) {
    return /\b(q[1-4]|week|month|phase|milestone|roadmap|20\d\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(all) ? 'timeline' : 'flow'
  }
  const numeric = graph.list.filter((note) => /\d/.test(note.text)).length
  if (n && numeric / n >= 0.3) return 'data'
  if (graph.edges < n / 3) return 'cluster'
  return graph.root ? 'tree' : 'cluster'
}

const STYLE_FOR = { tree: 'voyage', launch: 'neon', flow: 'blueprint', timeline: 'journey', cluster: 'sketch', data: 'stage', comparison: 'editorial' }
/** The style Slatebox picks for a slate, from what kind it is. */
export const pickStyle = (layout, name = '') => STYLE_FOR[classifySlate(layout, name)] || DEFAULT_STYLE

// ─── numbers that are on the slate ──────────────────────────────────────────

const digitsOf = (text) => String(text || '').replace(/[^0-9.]/g, '').replace(/^\.+|\.+$/g, '')
/**
 * Whether a big number is honest: it is written on the slate, it is 0 on a slate that says
 * "free", or it counts the slate itself (its notes or its groups).
 */
export function numberOnSlate(number, layout, graph = slateGraph(layout)) {
  const digits = digitsOf(number)
  if (!digits) return false
  const texts = graph.list.map((note) => note.text).join(' ')
  if (Number(digits) === 0 && /\bfree\b/i.test(texts)) return true
  if ([graph.list.length, slateGroups(layout, graph).length].includes(Number(digits))) return true
  return (texts.match(/\d[\d,.]*/g) || []).some((found) => digitsOf(found) === digits)
}
/** The first number a group's notes state. */
function numberIn(ids, graph) {
  for (const id of ids) {
    const text = graph.notes.get(id)?.text || ''
    const found = text.match(/[$£€]?\d[\d,.]*\s?%?/)
    if (found) return found[0].trim()
  }
  return null
}

// ─── the direction ──────────────────────────────────────────────────────────

// A style dresses words, it never adds any: what a step says is what its notes say, or what a person or an agent wrote.
/** The note a hero step holds up: one under a branch, else its first. */
const heroNote = (ids, graph) => graph.notes.get(ids.find((id) => graph.notes.get(id)?.parent && graph.notes.get(id).parent !== graph.root) || ids[0])
/** A talk's title: the slate's name, else its root's words, else the first note's that make a heading. */
const titleOf = (name, graph) => headingOf(name) || headingOf(graph.root ? graph.notes.get(graph.root).text : '') || graph.list.map((note) => headingOf(note.text)).find(Boolean) || ''

/** The notes' own words in small print, whole notes only, as many as fit in `n` letters. '' when not even one does. */
function finePrint(texts, n = 90) {
  let out = ''
  for (const text of texts.map(firstLine).filter(Boolean)) {
    const more = out ? `${out} · ${text}` : text
    if (more.length > n) break
    out = more
  }
  return out
}

// Which layouts a step's notes can take: a number must be on them, a pair needs two groups, a
// trace a branch away from the root, a build three notes, a quote a note of four words.
function canTake(layout, ids, graph, groups) {
  const set = new Set(ids)
  const parts = groups.filter((group) => group.ids.some((id) => set.has(id)))
  // A room drawing (a poll with its results, a join card) is shown whole and plain: never a hero zoom on one of
  // its notes, a big number lifted from its counts, or a sweep that pairs it with the next group.
  if (ids.some((id) => roomDrawingKey(id))) return layout === 'group'
  if (layout === 'bigNumber') return Boolean(numberIn(ids, graph))
  if (layout === 'sweep' || layout === 'compare') return parts.length >= 2
  if (layout === 'trace') return Boolean(graph.root) && !ids.includes(graph.root)
  if (layout === 'treeBuild') return ids.length >= 3
  if (layout === 'quote') return Boolean(quoteFrom(ids, graph))
  if (layout === 'overview') return false
  // (a bubble holds a heading: a note too long for one is shown itself)
  if (layout === 'hero') return Boolean(headingOf(heroNote(ids, graph)?.text))
  return true
}

/**
 * A poll's look in a style: a chart drawn in the style's words color and accent on its background, the notes kept
 * where and as large as they are (bars as long as their counts). The question in the display font, a thin solid
 * edge round the results, bars in the accent. null for any other note (a join card and a questions list keep their
 * own white cards: a QR code needs its light ground).
 */
export function pollLook(id, style) {
  const part = pollPart(id)
  if (!part) return null
  const ink = textOn(style.bg)
  // (a first color as pale as sketch's pink on cream says little as a bar: the style's strong accent then; a gradient has no contrast to read)
  const accent = [style.palette?.[0], style.chrome?.accent].find((color) => color && (contrastRatio(color, style.bg) ?? 9) >= 1.5) || ink
  const body = style.fonts?.body
  const plain = { backgroundColor: 'transparent', borderWidth: 0, fontColor: ink, ...(body ? { fontFamily: body } : {}) }
  if (part === 'card') return { ...plain, ...(style.fonts?.display ? { fontFamily: style.fonts.display } : {}) }
  if (part === 'area') return { backgroundColor: 'transparent', borderColor: ink, borderWidth: 1, borderOpacity: 0.35, borderStyle: 'solid' }
  // the round before, of a question asked twice: a quarter of the words' ink in an outline, beside the accent of now; told apart
  // in every style (an accent can be pale, or a gradient) and seen from the back of a room
  if (isEarlierBar(id)) return { backgroundColor: blend([ink, style.bg, style.bg, style.bg]) || 'transparent', borderColor: ink, borderWidth: 2, borderOpacity: 0.7, borderStyle: 'solid' }
  if (part === 'bar') return { backgroundColor: accent, borderWidth: 0 }
  return plain
}

/** Whether a step shows a room drawing (a poll with its results, a join card, a questions list). */
const showsRoomDrawing = (step) => (step?.nodeIds || []).some((id) => roomDrawingKey(id))

/** Step ids with every note of each room drawing they touch: a step that shows part of a poll shows all of it. */
function wholeDrawingIds(ids, graph) {
  const keys = new Set(ids.map(roomDrawingKey).filter(Boolean))
  if (!keys.size) return ids
  return [...new Set([...ids, ...graph.list.map((note) => note.id).filter((id) => keys.has(roomDrawingKey(id)))])]
}

// A picture a step asks for, from its notes' words (never the slate's own name, which finds the
// product, not the idea): a query to search, a prompt to generate, and why it belongs there.
function pictureFor(ids, graph, style) {
  const lead = ids.find((id) => graph.notes.get(id)?.parent === graph.root) || ids[0]
  const head = graph.notes.get(lead)?.text || ''
  const kids = ids.filter((id) => id !== lead).map((id) => graph.notes.get(id)?.text).filter(Boolean)
  const content = (text) => words(text).filter((w) => w.length > 3 && !/^(with|from|that|this|your|their|into|over|about|right)$/i.test(w))
  const query = short([...content(head), ...content(kids[0] || '')].slice(0, 5).join(' ') || head, 80)
  if (!query) return null
  return {
    query,
    prompt: short(`${style?.imagePrompt || 'A bold editorial illustration'} of ${head}${kids.length ? `: ${kids.slice(0, 2).join(', ')}` : ''}. No text, no logos.`, 280),
    why: `pictures “${short(head, 40)}”`,
    role: 'hero',
  }
}

// The slate's honest quote for a step: the longest of its notes of four words or more, whole (a longer note: its first clause).
function quoteFrom(ids, graph) {
  return ids.map((id) => headingOf(graph.notes.get(id)?.text, 120)).filter((text) => words(text).length >= 4).sort((a, b) => b.length - a.length)[0] || null
}

/**
 * The layouts of a direction's steps, chosen again for a style: its rhythm from the start, each
 * step the first layout its notes can take, its numbers, quotes, headings and pictures filled from
 * the slate. The steps keep their notes in their order; in a deck without an agent (a local
 * direction) only words a person wrote by hand are kept; an agent's words stay. → a direction
 */
// (a line written anew is no longer the hidden one)
const fresh = (one, fields) => ({ ...one, [HIDDEN_LINES]: Object.fromEntries(Object.entries(marksOf(one)).filter(([field]) => !fields.includes(field))) })
export function remixDirection(direction, layout, styleRef, { name = '' } = {}) {
  const graph = slateGraph(layout)
  const groups = slateGroups(layout, graph)
  const styleId = STYLES[styleRef?.id || styleRef] ? (styleRef.id || styleRef) : pickStyle(layout, name)
  const def = STYLES[styleId]
  const source = Array.isArray(direction?.steps) ? direction.steps : []
  const local = direction?.local === true
  // a caption somebody wrote by hand (presentation-lift.mjs heldLook) is no style's to say anew
  const wrote = (step) => Array.isArray(step.hand) && step.hand.includes('words')
  let rhythm = 0
  let detailUsed = !def.motion.deep
  const steps = source.map((step, index) => {
    const ids = [...new Set([step?.nodeIds ?? []].flat().map(String))].filter((id) => graph.notes.has(id))
    if (!ids.length) return null
    if (index === 0 && step.layout === 'overview') {
      return { ...(local ? fresh(step, ['kicker', ...(wrote(step) ? [] : ['caption'])]) : step), nodeIds: ids, ...(local ? { kicker: '', ...(!wrote(step) && { caption: '' }) } : {}) }
    }
    // A push-in stays a push-in into its note, with its detail, in every style.
    if (step.layout === 'focus') return { ...step, nodeIds: ids.slice(0, 1) }
    // A workshop lane and a step with a nested detail stay dives: every style keeps the deep zoom.
    let layoutId = step.lane || step.detail ? 'dive' : 'group'
    for (let k = 0; layoutId === 'group' && k < def.rhythm.length; k += 1) {
      const candidate = def.rhythm[(rhythm + k) % def.rhythm.length]
      if (canTake(candidate, ids, graph, groups)) {
        layoutId = candidate
        rhythm += k + 1
        break
      }
    }
    const out = { ...fresh(step, ['number', 'quote', ...(local && !step.lane ? ['kicker', ...(wrote(step) ? [] : ['caption'])] : []), ...(local && ['trace', 'hero'].includes(layoutId) ? ['headline'] : [])]), nodeIds: ids, layout: layoutId }
    delete out.lane
    delete out.number
    delete out.quote
    delete out.detail
    if (layoutId === 'bigNumber') {
      out.number = numberIn(ids, graph)
      out.numberLabel = out.numberLabel || headingOf(graph.notes.get(ids.find((id) => numberIn([id], graph)))?.text)
    }
    if (layoutId === 'quote') out.quote = quoteFrom(ids, graph)
    if (layoutId === 'sweep' || layoutId === 'compare') {
      const set = new Set(ids)
      const parts = groups.filter((group) => group.ids.some((id) => set.has(id))).slice(0, 2)
      out.headlines = out.headlines?.length === 2 ? out.headlines : parts.map((part) => headingOf(part.text))
      if (layoutId === 'sweep' && !(out.images?.length >= 2)) out.images = parts.map((part, k) => step.images?.[k] || pictureFor(part.ids, graph, def)).filter(Boolean)
    }
    if (['dive', 'split', 'hero'].includes(layoutId) && !out.image) out.image = pictureFor(ids, graph, def) || undefined
    if (layoutId === 'trace' && local) out.headline = headingOf(graph.notes.get(graph.root)?.text)
    if (layoutId === 'hero' && local) out.headline = headingOf(heroNote(ids, graph)?.text)
    if (step.detail) {
      out.detail = local ? { ...fresh(step.detail, ['caption']), caption: '' } : step.detail
      detailUsed = true
    } else if (!detailUsed && layoutId === 'dive' && !step.lane && ids.length >= 2) {
      const fine = finePrint(ids.slice(1).map((id) => graph.notes.get(id)?.text))
      if (fine) {
        out.detail = { label: numberIn(ids, graph) || '★', fine, caption: '' }
        detailUsed = true
      }
    }
    // A lane keeps the workshop's own words.
    if (local && !step.lane) {
      out.kicker = ''
      if (!wrote(step)) out.caption = ''
    }
    return out
  }).filter(Boolean)
  const closing = local ? '' : direction?.closing
  return normalizeDirection({ ...(local ? fresh(direction, ['closing']) : direction), closing, style: direction?.style?.overrides ? { id: styleId, overrides: direction.style.overrides } : styleId, steps }, layout, { name })
}

/**
 * The deck Slatebox composes without the AI: the style the slate's kind calls for, its title,
 * an overview, then the slate's groups in that style's rhythm of layouts (with a deep zoom into
 * a nested detail where the style flies), and the homecoming finale. Every word in it stands on the
 * slate. Deterministic.
 */
export function localDirection(layout, { name = '', scenes = [], style = null } = {}) {
  const graph = slateGraph(layout)
  const styleId = STYLES[style] ? style : pickStyle(layout, name)
  const def = STYLES[styleId]
  const groups = slateGroups(layout, graph)
  const rootText = graph.root ? headingOf(graph.notes.get(graph.root).text) : ''
  const title = titleOf(name, graph)
  const kicker = title.toLowerCase().includes(rootText.toLowerCase()) ? '' : rootText
  const allIds = graph.list.map((note) => note.id)
  const steps = [{ layout: 'overview', nodeIds: allIds, kicker: '', caption: '' }]
  const lanes = scenes.filter((scene) => graph.notes.has(String(scene.nodeIds?.[0])))
  lanes.forEach((scene, index) => steps.push({
    layout: 'dive', nodeIds: scene.nodeIds.map(String).filter((id) => graph.notes.has(id)),
    kicker: `${pad2(index + 1)} · ${short(scene.label || scene.narrative, 40)}`, caption: cleanCaption(scene.narrative || ''), lane: true,
  }))
  const laneIds = new Set(lanes.flatMap((scene) => scene.nodeIds.map(String)))
  const left = groups.map((group) => ({ ...group, ids: group.ids.filter((id) => !laneIds.has(id)) })).filter((group) => group.ids.length)
  let rhythm = 0
  for (let i = 0; i < left.length && steps.length < MAX_STEPS; ) {
    const group = left[i]
    const next = left[i + 1]
    let layoutId = 'group'
    for (let k = 0; k < def.rhythm.length; k += 1) {
      const candidate = def.rhythm[(rhythm + k) % def.rhythm.length]
      const ids = (candidate === 'sweep' || candidate === 'compare') && next ? [...group.ids, ...next.ids] : group.ids
      if (canTake(candidate, ids, graph, groups)) {
        layoutId = candidate
        rhythm += k + 1
        break
      }
    }
    const pair = layoutId === 'sweep' || layoutId === 'compare'
    steps.push({ layout: layoutId, nodeIds: pair ? [...group.ids, ...next.ids] : group.ids, headline: headingOf(group.text) })
    i += pair ? 2 : 1
  }
  // The style's own layouts, numbers, quotes, pictures and detail.
  return remixDirection({ style: styleId, title, kicker, cta: DEFAULT_CTA, closing: '', local: true, steps }, layout, styleId, { name })
}

/**
 * How close a push-in comes to a note (box `nb`) and its detail (`db`), whose smallest words are `smallest` canvas units:
 * the camera fill at which they read at FOCUS_TEXT_PX on a 1440 x 900 screen (the stage under the bar and the
 * caption: 900 less 134, the frame turned by a few degrees), from FOCUS_FILL up to FOCUS_MAX_FILL; null when even that
 * is too far. phone: whether a 390 x 844 phone, framing the two edge to edge, reads them at FOCUS_PHONE_PX.
 */
function focusFit(nb, db, smallest, { alone = false } = {}) {
  const x = Math.min(nb.x, db.x)
  const y = Math.min(nb.y, db.y)
  const width = Math.max(nb.x + nb.width, db.x + db.width) - x
  const height = Math.max(nb.y + nb.height, db.y + db.height) - y
  // a slight roll turns the frame: its level bounds grow a little
  const turned = (wide, high) => ({ w: wide * 1.0 + high * 0.07, h: high + wide * 0.07 })
  const box = turned(width, height)
  const perFill = Math.min(1440 / Math.max(1, box.w), (900 - 134) / Math.max(1, box.h)) * smallest
  // A note alone (nothing beside it) comes close enough to read, never so close its words turn poster-sized.
  const fill = alone
    ? Math.max(FOCUS_TEXT_PX / perFill, FOCUS_ALONE_MIN_FILL, Math.min(FOCUS_FILL, FOCUS_ALONE_PX / perFill))
    : Math.max(FOCUS_FILL, FOCUS_TEXT_PX / perFill)
  if (fill > FOCUS_MAX_FILL) return null
  const phonePx = FOCUS_PHONE_FILL * Math.min(390 / Math.max(1, width), (844 - 134) / Math.max(1, height)) * smallest
  return { fill: Math.round(fill * 100) / 100, phone: phonePx >= FOCUS_PHONE_PX }
}

/**
 * At most MAX_STEPS steps that are not push-ins, in order; with push-ins, at most MAX_WITH_PUSH_INS steps in all and
 * MAX_FOCUS_STEPS push-ins, and a push-in only after a step that is kept (never one into a group that is cut). A
 * direction without push-ins keeps its first MAX_STEPS steps, as it always did.
 */
function capSteps(steps) {
  const out = []
  let plain = 0
  let focus = 0
  let keptLast = false
  steps.forEach((step) => {
    const isFocus = step.layout === 'focus'
    keptLast = out.length < MAX_WITH_PUSH_INS && (isFocus ? keptLast && focus < MAX_FOCUS_STEPS : plain < MAX_STEPS)
    if (!keptLast) return
    out.push(step)
    if (isFocus) focus += 1
    else plain += 1
  })
  return out
}

/**
 * A direction that wears a style whole: where it has more steps than there is room for (capSteps), the second scenes of its
 * steps are taken out, which come back after them (presentation-lift.mjs heldDeck). → { direction, cut: the places in the
 * given direction (from 0) of the steps there is still no room for }
 */
export function directionToWear(direction, layout) {
  const given = Array.isArray(direction?.steps) ? direction.steps : []
  const graph = slateGraph(layout)
  const cutOf = (steps) => {
    const ids = (step) => [step?.nodeIds ?? []].flat().map(String).filter((id) => graph.notes.has(id))
    const shown = steps.filter((step) => ids(step).length)
    const plain = shown.map((step) => ({ step, layout: step.layout === 'focus' && !roomDrawingKey(ids(step)[0]) ? 'focus' : 'step' }))
    // the opening shot takes a place too, where the talk has none (normalizeDirection)
    const room = new Set(capSteps([...(shown[0]?.layout === 'overview' ? [] : [{}]), ...plain.filter(({ step }) => steps.indexOf(step) < MAX_STEPS * 2)]).map(({ step }) => step))
    return shown.filter((step) => !room.has(step))
  }
  if (!cutOf(given).length) return { direction, cut: [] }
  // (those with words of their own too, before a step of the talk itself has to go)
  const steps = [oneSceneEach(given), oneSceneEach(given, 0)].find((list, k) => k || !cutOf(list).length)
  return { direction: { ...direction, steps }, cut: cutOf(steps).map((step) => given.indexOf(step)) }
}

const SAFE_IMAGE_URL = /^(https:\/\/[^\s"'<>]+|data:image\/svg\+xml[;,][^"<>]*)$/i
/** A picture link a deck may show: https, or the style's own drawn art (an SVG data URI). */
export const safeImageUrl = (url) => (typeof url === 'string' && url.length <= 200_000 && SAFE_IMAGE_URL.test(url) ? url : null)
/** A picture a deck's cover or step keeps: a web address. (The style's own art is drawn where the deck is shown.) */
export const stepImageUrl = (url) => (/^https:/i.test(url) ? safeImageUrl(url) : null)

/** The pictures "another picture" remembers for a slot, by the page each is from. */
export const SEEN_PICTURES = 24
export const seenPictures = (seen) => (Array.isArray(seen) ? seen.filter((at) => /^https:\/\/[^\s"'<>]{1,390}$/.test(at)).slice(-SEEN_PICTURES) : [])
/** A picture's credit as a deck keeps it ("title, maker. Collection. License. · page"): one line, whole or not at all past 700. */
export const pictureCreditOfDeck = (credit) => { const text = String(credit).replace(/\s+/g, ' ').trim(); return text.length <= 700 ? text : text.slice(0, 300) }

const cleanImage = (image) => {
  if (!image || typeof image !== 'object') return null
  const query = short(image.query, 120)
  const prompt = short(image.prompt, 300)
  const why = short(image.why, 140)
  const url = stepImageUrl(image.url)
  const mask = P.MASK_NAMES.includes(image.mask) ? image.mask : null
  const role = ['backdrop', 'hero', 'icon'].includes(image.role) ? image.role : 'hero'
  const source = ['search', 'generated', 'upload'].includes(image.source) ? image.source : 'search'
  // No reason, no picture: an image the AI cannot tie to the slate is the style's own art.
  if (!why && !isHiddenLine(image, 'why')) return heldBlank({ art: true, query: query || prompt, role, mask }, image)
  const seen = seenPictures(image.seen)
  return heldBlank({ query, prompt, why, role, mask, ...(url ? { url, source, ...(typeof image.credit === 'string' ? { credit: pictureCreditOfDeck(image.credit) } : {}), ...(seen.length ? { seen } : {}) } : { art: !query && !prompt && !image[HIDDEN_LINES] }) }, image)
}

const queryKey = (query) => String(query || '').toLowerCase().replace(/\s+/g, ' ').trim()
/** Every picture slot a direction has: [{ image, set(patch) }] (the cover, each step's, a pair's). */
export function pictureSlots(direction) {
  const out = []
  if (direction?.cover) out.push({ image: direction.cover, set: (patch) => { direction.cover = { ...direction.cover, ...patch } } })
  ;(direction?.steps || []).forEach((step) => {
    if (step.image) out.push({ image: step.image, set: (patch) => { step.image = { ...step.image, ...patch } } })
    ;(step.images || []).forEach((image, k) => { if (image) out.push({ image, set: (patch) => { step.images[k] = { ...step.images[k], ...patch } } }) })
  })
  return out
}
/** How many pictures a direction still wants (a reason and a query, no picture yet). */
export const pendingImages = (direction) => pictureSlots(direction).filter(({ image }) => !image.url && image.why && (image.query || image.prompt)).length
/**
 * A direction with the pictures already found for it: each slot without a picture takes the one
 * `sources` (earlier directions, or lists of { query, url, source }) found for the same query.
 * A refine, a restyle or a later Present reuses pictures instead of paying for them again.
 */
export function carryImages(direction, sources = []) {
  const out = JSON.parse(JSON.stringify(direction || {}))
  const found = new Map()
  for (const source of [sources].flat()) {
    const list = Array.isArray(source) ? source : pictureSlots(JSON.parse(JSON.stringify(source || {}))).map(({ image }) => image)
    for (const image of list) {
      const url = safeImageUrl(image?.url)
      if (url && !url.startsWith('data:') && image.query && !found.has(queryKey(image.query))) found.set(queryKey(image.query), { url, source: image.source || 'search', ...(image.credit ? { credit: image.credit } : {}), ...(image.seen?.length ? { seen: image.seen } : {}) })
    }
  }
  pictureSlots(out).forEach(({ image, set }) => {
    const hit = !image.url && image.why && found.get(queryKey(image.query))
    if (hit) set(hit)
  })
  return out
}

/**
 * A direction made safe to compose: a known style, the layouts in the vocabulary, only notes on
 * the slate, short captions that never repeat a note or shout placeholders, honest big numbers
 * and quotes, pictures with a reason and a safe link, and the variety rules (an overview first,
 * never one layout three times in a row, at least one surprising beat).
 */
export function normalizeDirection(raw, layout, { name = '' } = {}) {
  const graph = slateGraph(layout)
  const groups = slateGroups(layout, graph)
  const known = (id) => graph.notes.has(String(id))
  const texts = graph.list.map((note) => note.text)
  const styleId = STYLES[raw?.style?.id || raw?.style] ? (raw.style.id || raw.style) : pickStyle(layout, name)
  const def = STYLES[styleId]
  const rawSteps = (Array.isArray(raw?.steps) ? raw.steps : Array.isArray(raw?.segments) ? raw.segments : []).slice(0, MAX_STEPS * 2)
  let steps = rawSteps.map((step, index) => {
    if (!step || typeof step !== 'object') return null
    const named = [...new Set([step.nodeIds ?? []].flat().filter((id) => typeof id === 'string' || typeof id === 'number').map(String))].filter(known)
    // A push-in frames one note; a push-in into a room drawing is no push-in (the drawing is shown whole).
    const focus = step.layout === 'focus' && named.length > 0 && !roomDrawingKey(named[0])
    if (focus) {
      // a line that only says where the note sits is no detail (positionalFiller): the note is framed alone
      const detailOf = (value) => {
        const line = cleanCaption(typeof value === 'string' ? value : '', FOCUS_DETAIL_WORDS)
        return positionalFiller(line) ? '' : line
      }
      const detailLine = detailOf(step.detailLine)
      const alternates = (Array.isArray(step.alternates) ? step.alternates : []).slice(0, 4)
        .map((option) => ({ id: String(option?.id ?? ''), detailLine: detailOf(option?.detailLine), ...carried(option, { detailLine: 'detailLine' }) }))
        .filter((option) => known(option.id) && option.id !== named[0] && !roomDrawingKey(option.id))
        .map((option) => (option.detailLine || option[HIDDEN_LINES] ? option : { id: option.id }))
      const out = { layout: 'focus', nodeIds: [named[0]], kicker: short(step.kicker, 48), caption: '', ...(detailLine ? { detailLine } : {}), ...(alternates.length ? { alternates } : {}) }
      if (Number.isFinite(Number(step.roll))) out.roll = Number(step.roll)
      if (Number.isFinite(Number(step.duration))) out.duration = Math.round(Math.min(10000, Math.max(1500, Number(step.duration))))
      return { ...heldBlank(out, step), ...liftField(step) }
    }
    const nodeIds = wholeDrawingIds(named.slice(0, 200), graph)
    // A room drawing is shown whole and plain, whatever layout was asked for.
    const drawing = showsRoomDrawing({ nodeIds })
    const layoutId = !drawing && STEP_LAYOUTS.includes(step.layout) && step.layout !== 'focus' ? step.layout : 'group'
    let caption = cleanCaption(typeof (step.caption ?? step.narrative) === 'string' ? (step.caption ?? step.narrative) : '')
    // (a caption that only says a note again goes; no line of ours takes its place)
    if (repeatsNote(caption, texts)) caption = ''
    const out = { layout: layoutId, nodeIds, kicker: short(step.kicker, 48), caption }
    if (step.headline) out.headline = short(step.headline, HEADING_LETTERS)
    if (Array.isArray(step.headlines)) out.headlines = step.headlines.slice(0, 2).map((h) => short(h, HEADING_LETTERS))
    if (step.quote) out.quote = short(step.quote, 120)
    if (step.number != null) {
      out.number = short(String(step.number), 8)
      out.numberLabel = short(step.numberLabel, HEADING_LETTERS)
    }
    if (!drawing && step.detail && typeof step.detail === 'object') {
      out.detail = heldBlank({ label: short(step.detail.label, 8) || '★', fine: short(step.detail.fine, 120), caption: cleanCaption(step.detail.caption) }, step.detail)
    }
    const image = cleanImage(step.image)
    if (image) out.image = image
    if (Array.isArray(step.images)) out.images = step.images.slice(0, 3).map(cleanImage).filter(Boolean)
    if (Number.isFinite(Number(step.roll))) out.roll = Number(step.roll)
    if (Number.isFinite(Number(step.duration))) out.duration = Math.round(Math.min(10000, Math.max(1500, Number(step.duration))))
    return { ...heldBlank(out, step.caption === undefined ? { ...step, ...carried(step, { caption: 'narrative' }) } : step), ...liftField(step) }
  }).filter((step) => step?.nodeIds.length)
  steps.forEach((step) => {
    // Honest big numbers only.
    if (step.layout === 'bigNumber' && !(step.number && numberOnSlate(step.number, layout, graph))) {
      step.layout = 'hero'
      delete step.number
    }
    // A quote is a note's own words, shown in quote marks: the AI's words never pass as the slate's.
    // Otherwise the step's longest note is quoted, else it is a hero.
    if (step.quote && !quoteOnSlate(step.quote, step.nodeIds.map((id) => graph.notes.get(id)?.text))) {
      step.quote = quoteFrom(step.nodeIds, graph)
      if (!step.quote) delete step.quote
    }
    if (step.layout === 'quote' && !step.quote) step.layout = 'hero'
    if (step.layout !== 'quote') delete step.quote
  })
  // The wide shot comes first: an overview of the whole slate.
  if (steps[0]?.layout !== 'overview') {
    const allIds = graph.list.map((note) => note.id)
    steps.unshift({ layout: 'overview', nodeIds: allIds, kicker: '', caption: '' })
  }
  steps = capSteps(steps)
  // Never one layout three times running (push-ins come one or two at a time, between groups).
  for (let i = 2; i < steps.length; i += 1) {
    if (steps[i].layout === steps[i - 1].layout && steps[i].layout === steps[i - 2].layout && !showsRoomDrawing(steps[i]) && steps[i].layout !== 'focus') {
      steps[i].layout = def.rhythm.find((candidate) => candidate !== steps[i].layout && !['bigNumber', 'quote', 'sweep', 'compare'].includes(candidate)) || 'group'
    }
  }
  // At least one surprising beat: a trace home, else a deep zoom, else a big number.
  const surprising = steps.some((step) => SURPRISES.has(step.layout) || step.detail)
  if (!surprising && steps.length > 1) {
    const traceable = graph.root ? steps.findLastIndex((step, i) => i > 0 && step.layout !== 'focus' && !step.nodeIds.includes(graph.root) && !showsRoomDrawing(step)) : -1
    if (traceable > 0) steps[traceable].layout = 'trace'
    else {
      const dive = steps.findIndex((step, i) => i > 0 && step.layout !== 'focus' && !showsRoomDrawing(step))
      const fine = finePrint(texts)
      if (dive > 0 && fine && new Set(texts.map(firstLine).filter(Boolean)).size > 1) steps[dive].detail = { label: '★', fine, caption: '' }
    }
  }
  const cta = short(raw?.cta, 28) || DEFAULT_CTA
  let closing = cleanCaption(typeof raw?.closing === 'string' ? raw.closing : '')
  if (closing && closing.toLowerCase().includes(cta.toLowerCase())) closing = ''
  if (repeatsNote(closing, texts)) closing = ''
  const overrides = raw?.style?.overrides
  return heldBlank({
    version: DECK_VERSION,
    style: cleanStyleRef(overrides ? { id: styleId, overrides } : styleId),
    title: short(raw?.title, 80) || titleOf(name, graph),
    kicker: short(raw?.kicker, 48),
    subtitle: short(raw?.subtitle, 100),
    cta,
    closing,
    ...(raw?.local === true ? { local: true } : {}),
    ...(raw?.pushIns === true ? { pushIns: true } : {}),
    ...(cleanImage(raw?.cover) ? { cover: cleanImage(raw.cover) } : {}),
    // (what its title card says while the title is hidden)
    ...(isHiddenLine(raw, 'title') && name ? { named: short(name, 80) } : {}),
    steps,
  }, raw || {})
}

// ─── composition ────────────────────────────────────────────────────────────

// Average advance per character, as a share of the size (measured high: a serif's capitals run
// wide). Only an estimate, for where no fonts can be measured (the server): the presenter fits
// every note again with the real faces (fitNoteFont) before the slate is drawn.
const CHAR = { Anton: 0.48, Caveat: 0.44, 'Abril Fatface': 0.6, Fraunces: 0.6, Inter: 0.58, 'Space Grotesk': 0.58, 'IBM Plex Mono': 0.62, 'PT Sans': 0.52 }
const isBold = (weight) => weight === 'bold' || Number(weight) >= 600
/** The estimated width of `text` at `size` (no fonts to measure). */
export const estimateWidth = (text, size, font = 'Inter', weight = 'normal') =>
  String(text).length * (CHAR[font] || 0.55) * 1.06 * (isBold(weight) ? 1.08 : 1) * size

// A letter's width as a share of the size: in PT Sans, the others in proportion (CHAR); a sign that fills a square does so in every face.
const SQUARE = [[/\p{Extended_Pictographic}/u, 1.3], [/[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/, 1.02]]
const LETTER = [[/[ijl.,:;'’|!]/, 0.29], [/[frt()\- ]/, 0.36], [/[mwMW%@]/, 0.87], [/[a-z0-9]/, 0.53], [/./su, 0.66]]
const shareOf = (list, c) => list.find(([letters]) => letters.test(c))?.[1]
/**
 * A nearer estimate for a card's few words: narrow and wide letters counted apart (the average above runs a fifth too wide
 * for both of the Journey style's faces, so its cards said their words far smaller than they had room for). Still a little
 * high; scripts/presentation-even-sizes.test.mjs holds it to widths measured in the real faces. Nothing measures again
 * after it: it alone decides.
 */
export const letterWidth = (text, size, font = 'Inter', weight = 'normal') => {
  const face = ((CHAR[font] || 0.55) / 0.52) * (isBold(weight) ? 1.08 : 1)
  return [...String(text)].reduce((sum, c) => sum + (shareOf(SQUARE, c) ?? shareOf(LETTER, c) * face), 0) * size
}

/**
 * The largest font size (≤ max) at which `text` wraps into a w×h box, words whole: a size at which
 * any one word is wider than the box is never chosen, so the drawing never breaks a word. `measure`
 * (text, size, font, weight) → px gives real widths (a canvas with the loaded face); without it the
 * widths are estimated.
 */
export function fitFont(text, w, h, max, font = 'Inter', min = 4, { weight = 'normal', measure = null } = {}) {
  const width = (str, size) => (measure ? measure(str, size, font, weight) : estimateWidth(str, size, font, weight))
  const list = words(text)
  if (!list.length) return Math.max(min, Math.min(max, h * 0.6))
  const longest = list.reduce((a, b) => (width(b, 100) > width(a, 100) ? b : a))
  for (let size = max; size > min; size *= 0.93) {
    // A word is never broken: the longest one fits on its own line.
    if (width(longest, size) > w * 0.94) continue
    // Each line the words were written on starts a line of its own, as the engine draws them.
    if (wrappedLines(text, w * 0.94, (str) => width(str, size)) * size * 1.18 <= h * 0.96) return Math.round(size * 10) / 10
  }
  return min
}

// How many lines the words take at `w` (each written line starts a new one; words wrap whole).
function wrappedLines(text, w, width) {
  let lines = 0
  for (const para of String(text || '').split('\n')) {
    const list = words(para)
    if (!list.length) continue
    lines += 1
    let line = ''
    for (const word of list) {
      const next = line ? `${line} ${word}` : word
      if (line && width(next) > w) {
        lines += 1
        line = word
      } else line = next
    }
  }
  return Math.max(1, lines)
}

/**
 * The height the engine gives a plain note's words (SlateboxJS Node.fitHeightToText): its lines
 * at 1.3 times the size (SVG.js leading), wrapped at the note's width less 14 px, plus 14 px. A
 * note at least this tall is never grown when it is drawn, so the canvas and the player (the same
 * engine) keep the size the slate stores. Estimated widths run high, so this errs taller.
 */
export function engineTextHeight(text, size, width, font = 'Inter', weight = 'normal') {
  if (!String(text || '').trim() || !(size > 0)) return 0
  // Capitals run wider than the average letter the estimate is made from (an uppercase caption).
  const wide = (str) => estimateWidth(str, size, font, weight) * (1 + 0.35 * ((str.match(/[A-Z]/g) || []).length / Math.max(1, str.length)))
  const lines = wrappedLines(text, Math.max(24, width - 14), wide)
  return Math.ceil(lines * size * 1.3) + 14
}

/**
 * A note's font size fitted to where the engine sets its words (its custom shape's text box, or
 * the box less its text inset, less the engine's padding), measured: never larger than the size it
 * has, and never so large that a word would be broken. → the size, or null when nothing changes.
 */
export function fitNoteFont(options, measure) {
  const text = String(options?.text || '').trim()
  const size = Number(options?.fontSize)
  if (!text || !(size > 0)) return null
  const w = Number(options.width) || 0
  const h = Number(options.height) || 0
  const tb = options.shape === 'custom' && options.textBox && typeof options.textBox === 'object' ? options.textBox : null
  const inset = options.textInset || {}
  const share = (v) => (Number.isFinite(Number(v)) ? Math.min(0.45, Math.max(0, Number(v))) : 0)
  const aw = (tb ? w * tb.w : w) * (1 - share(inset.left) - share(inset.right)) - 14
  const ah = (tb ? h * tb.h : h) * (1 - share(inset.top) - share(inset.bottom)) - 10
  if (!(aw > 0 && ah > 0)) return null
  const fitted = fitFont(text, aw, ah, size, options.fontFamily || 'Inter', Math.min(size, 6), { weight: options.fontWeight || 'normal', measure })
  return fitted < size - 0.05 ? fitted : null
}

/** Cards in line along one axis, as lists: their middles are less than half of the larger card apart. */
function inLine(cards, start, size) {
  const long = (one) => Number(one[size]) || 0
  const middle = (one) => (Number(one[start]) || 0) + long(one) / 2
  const lines = []
  for (const one of [...cards].sort((a, b) => middle(a) - middle(b))) {
    const first = lines.at(-1)?.[0]
    if (first && middle(one) - middle(first) < Math.max(long(first), long(one)) / 2) lines.at(-1).push(one)
    else lines.push([one])
  }
  return lines
}

/**
 * The small cards that are read side by side, as lists ({ x, y, width, height }): those under one another, or those in one
 * row when the slate grows downward. Where they stand from the nearest large card tells: mostly beside it, or mostly under
 * it. When they do not stand in line that way (more groups than one large card has small ones), it is the other way; with
 * no large card, whichever makes fewer groups.
 */
export function ticketGroups(flags, tickets) {
  const [columns, rows] = [inLine(tickets, 'x', 'width'), inLine(tickets, 'y', 'height')]
  if (!flags.length) return rows.length < columns.length ? rows : columns
  const centre = (one) => ['x', 'y'].map((axis, i) => (Number(one[axis]) || 0) + (Number(one[i ? 'height' : 'width']) || 0) / 2)
  const own = flags.map(() => 0)
  let beside = 0
  for (const ticket of tickets) {
    const [x, y] = centre(ticket)
    const near = flags.map((flag, index) => { const [fx, fy] = centre(flag); return { index, dx: Math.abs(x - fx), dy: Math.abs(y - fy) } })
      .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))[0]
    own[near.index] += 1
    beside += near.dx >= near.dy ? 1 : -1
  }
  const [first, other] = beside >= 0 ? [columns, rows] : [rows, columns]
  return first.length > Math.max(...own) ? other : first
}

/**
 * All the large cards ({ fontSize }) say their words at one size, and so does each group of the small ones (ticketGroups):
 * the smallest that fits them. Each was fitted alone, so the tickets under one another jumped from 20 to 28. A card with far
 * more words than the others (under 60% of their middle size) keeps its own and does not pull them down. Small cards are
 * never larger than the ones they hang on. Changes `fontSize` in place, only ever down.
 */
export function evenSizes(branches, groups) {
  const even = (list, most = Infinity) => {
    const sizes = list.map((one) => one.fontSize).sort((a, b) => a - b)
    if (!sizes.length) return null
    const usual = sizes[Math.floor(sizes.length / 2)]
    const size = Math.min(most, sizes.find((each) => each >= usual * 0.6))
    list.forEach((one) => { one.fontSize = Math.min(one.fontSize, size) })
    return size
  }
  const flag = even(branches)
  groups.forEach((group) => even(group, flag ?? Infinity))
}

/**
 * The deck to play: { version, style, skin, lines, stageNotes, steps }. `skin` maps each slate note
 * to its look (x, y, width, height and options; its centre never moves), `lines` each connection
 * to its look, `stageNotes` are the notes the style adds (with `steps`: where they show, or
 * 'all'), and `steps` the viewpoints (nodeIds, narrative, duration, layout, kicker, camera, lit,
 * reveal), first the title (or cover) and last the finale.
 */
export function composeDeck(layout, rawDirection, { style: styleRef = null, bake = false } = {}) {
  const graph = slateGraph(layout)
  // A direction from anywhere (an old save, a published row, a live session) composes: missing
  // steps are none, a step without notes is skipped, a missing title is the default.
  const direction = {
    ...(rawDirection && typeof rawDirection === 'object' ? rawDirection : {}),
    steps: (Array.isArray(rawDirection?.steps) ? rawDirection.steps : []).filter((step) => step && typeof step === 'object'),
  }
  direction.title = typeof direction.title === 'string' && direction.title ? direction.title : direction.named || titleOf('', graph)
  direction.cta = typeof direction.cta === 'string' && direction.cta ? direction.cta : DEFAULT_CTA
  const ref = cleanStyleRef(styleRef || direction?.style || DEFAULT_STYLE)
  const style = resolveStyle(ref)
  const U = graph.unit
  const B = graph.box
  const kit = style.kit
  const allIds = graph.list.map((note) => note.id)
  const roleOf = (id) => (id === graph.root ? 'root' : graph.root ? (graph.notes.get(id)?.parent === graph.root ? 'branch' : 'leaf') : (graph.notes.get(id)?.children.length ? 'branch' : 'leaf'))
  const groupsIndex = new Map()
  slateGroups(layout, graph).forEach((group, index) => group.ids.forEach((id) => groupsIndex.set(id, index)))
  const branch = (id) => graph.branchOf.get(id) ?? groupsIndex.get(id) ?? 0

  // 1. The slate's notes in the style: same centres, the root grown where it has room.
  const skin = {}
  const boxes = new Map()
  graph.list.forEach((note) => {
    // A poll stays a chart: its own boxes and sizes, the style's colors and fonts.
    const chart = pollLook(note.id, style)
    if (chart) {
      boxes.set(note.id, { ...note.box })
      skin[note.id] = { ...chart, x: note.box.x, y: note.box.y, width: note.box.width, height: note.box.height }
      return
    }
    // A join card (its QR needs the light ground) and a questions list keep their own look.
    if (roomDrawingKey(note.id)) {
      boxes.set(note.id, { ...note.box })
      return
    }
    const role = roleOf(note.id)
    const look = style.skin(role, branch(note.id), style.palette, note.id)
    let { width, height } = note.box
    if (look.grow && role === 'root') {
      const side = Math.max(width, height)
      for (let g = look.grow; g >= 1; g -= 0.1) {
        const grown = { x: note.box.x + width / 2 - (side * g) / 2, y: note.box.y + height / 2 - (side * g) / 2, width: side * g, height: side * g }
        if (!graph.list.some((other) => other.id !== note.id && overlaps(grown, other.box, U * 0.2))) {
          width = side * g
          height = side * g
          break
        }
      }
    }
    const c = centre(note.box)
    const { grow, fontScale, rotate, image, ...options } = look
    const box = { x: c.x - width / 2, y: c.y - height / 2, width, height }
    boxes.set(note.id, box)
    // The silhouette's inner safe area: the text keeps inside its outline.
    const inset = P.textInsetFor(look.vectorPath) || (look.shape === 'circle' ? { left: 0.15, right: 0.15, top: 0.15, bottom: 0.15 } : null)
    const innerW = width * (1 - (inset?.left || 0) - (inset?.right || 0))
    const innerH = height * (1 - (inset?.top || 0) - (inset?.bottom || 0))
    skin[note.id] = {
      ...options,
      x: box.x, y: box.y, width, height,
      ...(inset ? { textInset: inset } : {}),
      // The style's size, made smaller where the note's words would not fit its shape.
      fontSize: Math.min(
        Math.round(Math.min(height, U) * (fontScale || 0.32) * (role === 'root' ? Math.min(2.2, height / U) : 1) * 10) / 10,
        // Every line the note holds (the engine draws them all), not only the first.
        style.evenSizes && role !== 'root'
          ? fitFont(note.words || note.text, innerW - 14, innerH - 10, U * 2, look.fontFamily, 4, { weight: look.fontWeight || 'normal', measure: letterWidth })
          : fitFont(note.words || note.text, innerW * 0.92 - 14, innerH * 0.86, U * 2, look.fontFamily, 4, { weight: look.fontWeight || 'normal' }),
      ),
      ...(rotate ? { rotate: { rotationAngle: rotate } } : {}),
      ...(image === 'art' ? { image: artImage({ kind: style.art, palette: style.palette, bg: style.bg, seedText: note.text, width: 800, height: 800, ink: look.fontColor }), imageOrigWidth: width, imageOrigHeight: height, imageFit: 'cover' } : {}),
    }
  })
  if (style.evenSizes) {
    // (a card with no words has no say)
    const of = (role) => graph.list.filter((note) => String(note.words || note.text || '').trim()).map((note) => note.id).filter((id) => skin[id]?.fontSize && !pollLook(id, style) && roleOf(id) === role)
    const [flags, tickets] = ['branch', 'leaf'].map((role) => of(role).map((id) => skin[id]))
    evenSizes(flags, ticketGroups(flags, tickets))
  }
  const lines = {}
  graph.list.forEach((note) => {
    if (note.parent) lines[`${note.parent}->${note.id}`] = style.line(roleOf(note.parent), branch(note.id), style.palette)
  })

  // 2. Stage notes in free space.
  const stageNotes = []
  const blockers = graph.list.map((note) => inflate(boxes.get(note.id), U * 0.35))
  const isFree = (box, extra = [], only = null) => ![...(only || blockers), ...extra].some((b) => overlaps(box, b))
  // A free spot for a w×h block beside `anchor`, preferring the side away from the slate's middle.
  // Landscape frames grow sideways (a wide screen), portrait ones up and down (a phone).
  // `near`: look only this many pushes out, and give null when nothing is free that close.
  const place = (w, h, anchor, { gap = U * 0.8, sides = null, avoid = [], portrait = false, only = null, near = 0 } = {}) => {
    const c = centre(anchor)
    const m = centre(B)
    const across = c.x >= m.x ? ['right', 'left'] : ['left', 'right']
    const down = c.y >= m.y ? ['below', 'above'] : ['above', 'below']
    const order = sides || (portrait ? [...down, ...across] : [...across, ...down])
    for (let push = 0; push < (near || 60); push += 1) {
      for (const side of order) {
        const step = push * U * 0.75
        let box
        if (side === 'right') box = { x: anchor.x + anchor.width + gap + step, y: c.y - h / 2, width: w, height: h }
        if (side === 'left') box = { x: anchor.x - gap - w - step, y: c.y - h / 2, width: w, height: h }
        if (side === 'below') box = { x: c.x - w / 2, y: anchor.y + anchor.height + gap + step, width: w, height: h }
        if (side === 'above') box = { x: c.x - w / 2, y: anchor.y - gap - h - step, width: w, height: h }
        if (isFree(box, avoid, only)) return box
      }
    }
    if (near) return null
    return { x: B.x + B.width + gap, y: c.y - h / 2, width: w, height: h }
  }
  // Baked, every step's art is on the canvas at once, so the spot centred on a side is often taken by an earlier
  // step's art and `place` pushes the block far out (checkout-postmortem's "What changes" headline sat 1,000 canvas
  // units above its row, and the camera framed both: the board shrank to a strip under an empty sky). Here the block
  // also slides along each side of `anchor`, and the free spot that keeps the frame (anchor and block together, on a
  // 16:9 screen) smallest wins. → a box, or null when nothing is free within `reach` of the anchor.
  const placeNearest = (w, h, anchor, { gap = U * 0.8, avoid = [], only = null, sides = null, reach = U * 24 } = {}) => {
    const stride = U * 0.5
    const screenOf = (box) => {
      const x0 = Math.min(anchor.x, box.x)
      const y0 = Math.min(anchor.y, box.y)
      const uw = Math.max(anchor.x + anchor.width, box.x + box.width) - x0
      const uh = Math.max(anchor.y + anchor.height, box.y + box.height) - y0
      return Math.max(uw, (uh * 16) / 9)
    }
    const allowed = new Set(sides || ['right', 'left', 'below', 'above'])
    const slides = (from, to) => {
      const out = []
      for (let v = from; v <= to + 0.01; v += stride) out.push(v)
      return out
    }
    const c = centre(anchor)
    let best = null
    let lastPush = Infinity
    for (let push = 0; push * stride <= reach && push <= lastPush + 4; push += 1) {
      const d = gap + push * stride
      const tries = []
      // Sliding along a side: the block keeps at least half a unit of the side beside it.
      const ys = [c.y - h / 2, ...slides(anchor.y - h + U * 0.5, anchor.y + anchor.height - U * 0.5)]
      const xs = [c.x - w / 2, ...slides(anchor.x - w + U * 0.5, anchor.x + anchor.width - U * 0.5)]
      if (allowed.has('right')) ys.forEach((y) => tries.push({ x: anchor.x + anchor.width + d, y, width: w, height: h }))
      if (allowed.has('left')) ys.forEach((y) => tries.push({ x: anchor.x - d - w, y, width: w, height: h }))
      if (allowed.has('below')) xs.forEach((x) => tries.push({ x, y: anchor.y + anchor.height + d, width: w, height: h }))
      if (allowed.has('above')) xs.forEach((x) => tries.push({ x, y: anchor.y - d - h, width: w, height: h }))
      for (const box of tries) {
        if (!isFree(box, avoid, only)) continue
        const bc = centre(box)
        // The smallest frame; between equals, the spot nearer the anchor's middle.
        const cost = screenOf(box) + Math.hypot(bc.x - c.x, bc.y - c.y) * 0.01
        if (!best || cost < best.cost) best = { box, cost }
        lastPush = Math.min(lastPush, push)
      }
    }
    return best ? best.box : null
  }
  // A column of blocks (each { w, h, ... }) as one box, laid out top to bottom.
  const column = (blocks, at, gap = U * 0.3) => {
    let y = at.y
    return blocks.map((block) => {
      const out = { ...block, x: at.x + (block.indent || 0), y }
      y += block.h + gap
      return out
    })
  }
  const columnSize = (blocks, gap = U * 0.3) => ({ w: Math.max(...blocks.map((b) => b.w + (b.indent || 0))), h: blocks.reduce((s, b) => s + b.h, 0) + gap * (blocks.length - 1) })
  let serial = 0
  const add = (kind, geometry, options, steps, portrait = null) => {
    serial += 1
    const id = `sb-stage-${serial}-${kind}`
    const inset = options.text && options.vectorPath ? P.textInsetFor(options.vectorPath) : null
    const note = { id, kind, x: geometry.x, y: geometry.y, w: geometry.w ?? geometry.width, h: geometry.h ?? geometry.height, ...(inset ? { textInset: inset } : {}), ...options, steps }
    // Baked onto the slate, a plain note of words is as tall as the engine makes it when it is
    // drawn, so neither the canvas nor the player grows it on load (they would agree, but differ
    // from the slate as stored and from each other while faces load).
    if (bake && note.text && !note.vectorPath && !note.image) {
      const need = engineTextHeight(note.text, Number(note.fontSize) || 14, note.w, note.fontFamily, note.fontWeight)
      if (need > note.h) {
        note.h = need
        // What is placed after keeps clear of the grown note too.
        blockers.push(inflate({ x: note.x, y: note.y, width: note.w, height: note.h }, U * 0.3))
      }
    }
    note.p = portrait ? { x: portrait.x, y: portrait.y, w: portrait.w ?? portrait.width, h: portrait.h ?? portrait.height, ...(portrait.fontSize ? { fontSize: portrait.fontSize } : {}) } : { x: note.x, y: note.y, w: note.w, h: note.h }
    stageNotes.push(note)
    return id
  }
  const textNote = (text, font, size, color, extra = {}) => ({ text, fontFamily: font, fontSize: size, fontColor: color, backgroundColor: 'transparent', borderWidth: 0, textXAlign: 'left', ...extra })
  const imageSrc = (image, seed) => stepImageUrl(image?.url) || artImage({ kind: style.art, palette: style.palette, bg: style.bg, seedText: image?.query || seed })
  const maskOf = (image, index) => P.MASKS[image?.mask] || P.MASKS[style.masks[index % style.masks.length]] || P.MASKS.rect
  const fontWeight = (k) => (k.weight ? { fontWeight: k.weight } : {})

  const steps = []
  const rollMax = style.motion.rollMax
  const clampRoll = (r) => Math.max(-rollMax, Math.min(rollMax, Number(r) || 0))
  const pushStep = (step) => {
    steps.push({
      duration: 3200, lit: step.lit ?? step.nodeIds, reveal: style.motion.reveal, ...step,
      narrative: cleanCaption(step.narrative ?? ''),
      camera: { fill: 0.86, roll: 0, ...step.camera, roll: clampRoll(step.camera?.roll) },
    })
    if (bake) bakeCaption(steps.at(-1), steps.length - 1)
    return steps.length - 1
  }

  // Baked, a step's kicker and caption are real notes in the style's caption type, close under
  // what the step frames (the player draws no captions of its own). They are sized for the screen
  // the step fills, as the posters set a caption (a kicker, then the words in large type across
  // about half the screen), so the step's frame keeps the posters' composition.
  // Each is placed as its step is made, before the next step's art, so a step's words keep the room nearest its notes
  // (placed after every step's art, the overview's caption found the room round the board taken, and went far off).
  const bakeCaption = (step, index) => {
    const chrome = style.chrome
    const boxOfId = (id) => {
      const skinBox = boxes.get(id)
      if (skinBox) return skinBox
      const note = stageNotes.find((n) => n.id === id)
      return note ? { x: note.x, y: note.y, width: note.w, height: note.h } : null
    }
    const words = cleanCaption(step.narrative || '')
    const kick = String(step.kicker || '').trim()
    // A headline that found no room beside its notes (foldedHeadline) is set here, between the kicker and the words.
    const headText = String(step.foldedHeadline || '').trim()
    delete step.foldedHeadline
    // A push-in's words are its detail note, beside its note: no caption under it.
    if (step.camera.cover || step.focus || (!words && !kick && !headText)) return
    const frame = unionBoxes(step.camera.frame.filter(Boolean).map(boxOfId))
    if (!(frame.width > 0)) return
    // The height of the 16:9 screen the step fills (its camera's fill), in canvas units.
    const screen = Math.max(frame.height, (frame.width * 9) / 16) / (step.camera.fill ?? 0.86)
    const kickText = kick.toUpperCase()
    const capText = chrome.captionCase === 'uppercase' ? words.toUpperCase() : words
    const capWeight = chrome.big ? 'bold' : 'normal'
    // The kicker and the words at a width: the words in at most four lines.
    const sized = (w) => {
      const kickSize = kick ? fitFont(kickText, w, screen * 0.04, screen * 0.024, chrome.kickerFont, 4, { weight: 'bold' }) : 0
      const capSize = words ? fitFont(capText, w, screen * 0.046 * 1.18 * 4.2, screen * 0.046, chrome.captionFont, 4, { weight: capWeight }) : 0
      const kickH = kick ? engineTextHeight(kickText, kickSize, w, chrome.kickerFont, 'bold') : 0
      const capH = words ? engineTextHeight(capText, capSize, w, chrome.captionFont, capWeight) : 0
      const headWeight = kit.headline.weight || 'normal'
      const headSize = headText ? fitFont(headText, w, screen * 0.09 * 1.3 * 2, screen * 0.075, kit.headline.font, 4, { weight: headWeight }) : 0
      const headH = headText ? engineTextHeight(headText, headSize, w, kit.headline.font, headWeight) : 0
      return { w, kickSize, capSize, kickH, capH, headSize, headH, h: kickH + headH + capH }
    }
    // About half the screen's width, as the posters set a caption; narrower where that is in the way.
    const full = Math.max(U * 7, screen * 0.98)
    const widths = [full, full * 0.75, full * 0.55].map(sized)
    const gap = screen * 0.02
    // In the frame's own free foot first (the frame stays as it is), then just under it, above it
    // (each at the left, the middle and the right) or beside its foot, pushed out past what is in
    // the way, the nearest first.
    let spot = null
    let size = widths[0]
    const fx = (w) => [frame.x, frame.x + (frame.width - w) / 2, frame.x + frame.width - w]
    for (let push = 0; push < 24 && !spot; push += 1) {
      const dy = gap + push * U * 0.5
      for (const option of widths) {
        const { w, h } = option
        const tries = [
          // Free room inside the frame, from its foot up (the lowest first).
          ...(push === 0 && w <= frame.width && h < frame.height * 0.6
            ? Array.from({ length: Math.max(1, Math.floor((frame.height - h) / (U * 0.5)) + 1) }, (_, k) => frame.y + frame.height - h - k * U * 0.5)
              .flatMap((y) => fx(w).map((x) => ({ x, y, width: w, height: h })))
            : []),
          ...fx(w).map((x) => ({ x, y: frame.y + frame.height + dy, width: w, height: h })),
          ...fx(w).map((x) => ({ x, y: frame.y - dy - h, width: w, height: h })),
          // Beside the frame's foot, where the screen has room at its side (a tall frame).
          ...(frame.width + dy + w <= (screen * 16) / 9 ? [
            { x: frame.x + frame.width + dy, y: frame.y + frame.height - h, width: w, height: h },
            { x: frame.x - dy - w, y: frame.y + frame.height - h, width: w, height: h },
          ] : []),
        ]
        spot = tries.find((box) => isFree(box)) || null
        if (spot) { size = option; break }
      }
      // Outside the frame: the free spot at any width that keeps the frame smallest (placeNearest), not the first
      // of a fixed order pushed further and further out.
      if (!spot && push === 0) {
        const best = widths.map((option) => ({ option, box: placeNearest(option.w, option.h, frame, { gap, reach: U * 12 }) }))
          .filter((found) => found.box)
          .map((found) => {
            const u = unionBoxes([frame, found.box])
            return { ...found, cost: Math.max(u.width, (u.height * 16) / 9) }
          })
          .sort((a, b) => a.cost - b.cost)[0]
        if (best) { spot = best.box; size = best.option }
        break
      }
    }
    if (!spot) spot = place(size.w, size.h, frame, { sides: ['below', 'above', 'right', 'left'], gap })
    const { w, kickSize, capSize, kickH, capH, headSize, headH } = size
    const h = kickH + headH + capH
    const ids = []
    const panel = chrome.panel && chrome.panel !== 'transparent' ? { backgroundColor: chrome.panel } : {}
    if (kick) {
      ids.push(add('kicker', { x: spot.x, y: spot.y, w, h: kickH }, textNote(kickText, chrome.kickerFont, kickSize, chrome.accent, { fontWeight: 'bold', caption: true }), [index]))
    }
    if (headText) {
      ids.push(add('headline', { x: spot.x, y: spot.y + kickH, w, h: headH }, textNote(headText, kit.headline.font, headSize, kit.headline.color, { ...fontWeight(kit.headline), caption: true }), [index]))
    }
    if (words) {
      const at = { x: spot.x, y: spot.y + kickH + headH, w, h: capH }
      ids.push(add('caption', at, textNote(capText, chrome.captionFont, capSize, chrome.ink, { ...panel, ...(chrome.italic ? { fontStyle: 'italic' } : {}), ...(chrome.big ? { fontWeight: 'bold' } : {}), caption: true }), [index]))
    }
    blockers.push(inflate({ x: spot.x, y: spot.y, width: w, height: h }, U * 0.3))
    // New arrays: a step's frame can be the very list of the notes it names (nodeIds), which keeps
    // naming only the slate's notes.
    step.camera.frame = [...step.camera.frame, ...ids]
    if (step.camera.p) step.camera.p.frame = [...step.camera.p.frame, ...ids]
    if (Array.isArray(step.lit)) step.lit = [...step.lit, ...ids]
  }

  // 3. The opening: a title card left of the slate (a cover or a full-bleed backdrop by style).
  const root = graph.root
  const rootBox = root ? boxes.get(root) : null
  const anchorY = rootBox ? centre(rootBox).y : centre(B).y
  const bookend = []
  const titleSteps = [0, 'finale']
  const titleText = direction.title
  const kickerText = direction.kicker
  let ctaAnchor = null
  let ctaPortrait = null
  let openingCamera
  let openingLayout = 'title'
  if (style.titleBackdrop) {
    const w = U * 34
    const h = U * 21
    const box = { x: B.x - U * 4 - w, y: anchorY - h / 2, w, h }
    // On a phone the backdrop stands up: the same centre, a portrait card.
    const pBox = { x: box.x + w / 2 - U * 8.5, y: box.y + h / 2 - U * 15, w: U * 17, h: U * 30 }
    const pw = U * 14
    const backdropImage = direction.cover || { query: direction.title, role: 'backdrop' }
    bookend.push(add('image', box, { image: imageSrc(backdropImage, titleText), imageFit: 'cover', borderWidth: 0, backgroundColor: style.bg, behind: true }, titleSteps, pBox))
    // A photo needs a deep scrim for the words to read; the style's own drawn art is dark already.
    bookend.push(add('scrim', box, { backgroundColor: '#000000', opacity: backdropImage.url ? 0.64 : 0.3, borderWidth: 0, behind: true }, titleSteps, pBox))
    const headSize = fitFont(titleText, w - U * 3, h * 0.42, U * kit.title.size * 1.4, kit.title.font)
    const headP = { x: pBox.x + (pBox.w - pw) / 2, y: pBox.y + pBox.h * 0.22, w: pw, h: pBox.h * 0.34 }
    bookend.push(add('title', { x: box.x + U * 1.5, y: box.y + h * 0.18, w: w - U * 3, h: h * 0.42 }, textNote(titleText, kit.title.font, headSize, kit.title.color, fontWeight(kit.title)), titleSteps,
      { ...headP, fontSize: fitFont(titleText, headP.w, headP.h, U * 3.4, kit.title.font) }))
    if (kickerText) {
      const subP = { x: headP.x, y: headP.y + headP.h + U * 0.5, w: pw, h: U * 3.2 }
      bookend.push(add('kicker', { x: box.x + U * 1.5, y: box.y + h * 0.62, w: w - U * 3, h: U * 2.4 }, textNote(kickerText, kit.headline.font, fitFont(kickerText, w - U * 3, U * 2.4, U * 1.4, kit.headline.font), style.chrome.accent), titleSteps,
        { ...subP, fontSize: fitFont(kickerText, subP.w, subP.h, U * 1.4, kit.headline.font) }))
    }
    ctaAnchor = { x: box.x + U * 1.5, y: box.y + h * 0.8, w: U * 11, h: U * 2.2 }
    ctaPortrait = { x: headP.x, y: pBox.y + pBox.h * 0.74, w: U * 11, h: U * 2.2 }
    openingCamera = { frame: [bookend[0]], cover: true, fill: 1 }
  } else if (style.cover) {
    openingLayout = 'cover'
    const w = U * 28
    const blocks = [
      { key: 'title', w, h: U * 3.6 },
      { key: 'rule', w: w - U * 0.5, h: U * 0.12 },
      { key: 'kicker', w: w - U * 0.5, h: U * 0.8 },
      { key: 'photo', w: U * 15, h: U * 10 },
    ]
    const size = columnSize(blocks)
    const at = { x: B.x - U * 4 - size.w, y: anchorY - size.h / 2 }
    const pW = U * 14.6
    const pBlocks = [{ key: 'title', w: pW, h: U * 7 }, { key: 'rule', w: pW, h: U * 0.12 }, { key: 'kicker', w: pW, h: U * 1.6 }, { key: 'photo', w: pW, h: U * 9.6 }, { key: 'deck', w: pW, h: U * 4.6 }]
    const pSize = columnSize(pBlocks)
    const pAt = { x: B.x - U * 4 - pSize.w, y: anchorY - pSize.h / 2 }
    const placed = column(blocks, at)
    const pPlaced = column(pBlocks, pAt)
    const pOf = (key) => pPlaced.find((b) => b.key === key)
    placed.forEach((b) => {
      const pb = pOf(b.key)
      if (b.key === 'title') bookend.push(add('title', b, textNote(titleText, kit.title.font, fitFont(titleText, b.w, b.h, U * kit.title.size, kit.title.font), kit.title.color), titleSteps, { ...pb, fontSize: fitFont(titleText, pb.w, pb.h, U * 2.6, kit.title.font) }))
      if (b.key === 'rule') bookend.push(add('rule', b, { vectorPath: kit.underline.path, backgroundColor: kit.underline.fill, borderWidth: 0 }, titleSteps, pb))
      if (b.key === 'kicker') {
        if (!kickerText) return
        const issue = kickerText
        bookend.push(add('kicker', b, textNote(issue, 'Inter', fitFont(issue, b.w, b.h, U * 0.45, 'Inter'), kit.kicker.color, { fontWeight: 'bold' }), titleSteps, { ...pb, fontSize: fitFont(issue, pb.w, pb.h, U * 0.5, 'Inter') }))
      }
      if (b.key === 'photo') bookend.push(add('image', b, { vectorPath: P.MASKS.torn, image: imageSrc(direction.cover || { query: titleText }, titleText), imageFit: 'cover', borderWidth: 0, rotate: { rotationAngle: -2 } }, titleSteps, pb))
    })
    const deckText = direction.subtitle || ''
    const deckBox = { x: at.x + U * 15.6, y: placed.find((b) => b.key === 'photo').y, w: w - U * 15.6, h: U * 6 }
    const pd = pOf('deck')
    if (deckText) bookend.push(add('subtitle', deckBox, textNote(deckText, kit.headline.font, fitFont(deckText, deckBox.w, deckBox.h, U * 0.95, kit.headline.font), kit.title.color, { fontStyle: 'italic', textYAlign: 'top' }), titleSteps, { ...pd, fontSize: fitFont(deckText, pd.w, pd.h, U * 1, kit.headline.font) }))
    ctaAnchor = { x: deckBox.x, y: deckBox.y + deckBox.h + U * 0.6, w: U * 10, h: U * 2 }
    ctaPortrait = { x: pd.x, y: pd.y + pd.h + U * 0.4, w: U * 10, h: U * 2 }
    openingCamera = { frame: [...bookend], fill: 0.92 }
  } else {
    const w = U * 21.6
    const titleH = U * 5.4
    const pW = U * 11.4
    const blocks = [{ key: 'kicker', w: U * 8.4, h: U * 1.2 }, { key: 'title', w, h: titleH }, { key: 'underline', w: U * 14.6, h: U * 1.3 }]
    const pBlocks = [{ key: 'kicker', w: U * 8.4, h: U * 1.2 }, { key: 'title', w: pW, h: U * 10.7 }, { key: 'underline', w: U * 10, h: U * 1.1 }]
    const size = columnSize(blocks)
    const pSize = columnSize(pBlocks)
    const at = { x: B.x - U * 3 - size.w, y: anchorY - size.h / 2 }
    const pAt = { x: B.x - U * 3 - pSize.w, y: anchorY - pSize.h / 2 }
    const placed = column(blocks, at)
    const pPlaced = column(pBlocks, pAt)
    const pOf = (key) => pPlaced.find((b) => b.key === key)
    const titleBox = placed.find((b) => b.key === 'title')
    const rot = kit.title.rotate ? { rotate: { rotationAngle: kit.title.rotate } } : {}
    // A highlighter swipe sits behind the title (sketch); other styles underline it.
    if (kit.underline?.behind) {
      const hb = { x: titleBox.x - U * 0.4, y: titleBox.y + titleBox.h * 0.45, w: titleBox.w * 0.9, h: titleBox.h * 0.5 }
      const pt = pOf('title')
      bookend.push(add('highlight', hb, { vectorPath: kit.underline.path, backgroundColor: kit.underline.fill, borderWidth: 0, behind: true, ...rot }, titleSteps, { x: pt.x - U * 0.3, y: pt.y + pt.h * 0.5, w: pt.w * 0.95, h: pt.h * 0.42 }))
    }
    placed.forEach((b) => {
      const pb = pOf(b.key)
      if (b.key === 'kicker' && kickerText) {
        const k = kit.kicker
        const kw = Math.min(b.w * 1.6, Math.max(U * 5, kickerText.length * U * 0.32))
        const kickerOpts = k.path
          ? { vectorPath: k.path, backgroundColor: k.fill, text: kickerText, fontFamily: k.font, fontWeight: 'bold', fontSize: fitFont(kickerText, kw * 0.86, b.h, U * 0.5, k.font), fontColor: k.color, borderWidth: 0 }
          : textNote(kickerText, k.font, fitFont(kickerText, kw, b.h, U * 0.6, k.font), k.color, { fontWeight: 'bold' })
        bookend.push(add('kicker', { ...b, w: kw }, kickerOpts, titleSteps, { ...pb, w: Math.min(pb.w * 1.3, kw) }))
      }
      if (b.key === 'title') {
        bookend.push(add('title', b, textNote(titleText, kit.title.font, fitFont(titleText, b.w, b.h, U * kit.title.size, kit.title.font), kit.title.color, { ...fontWeight(kit.title), ...rot }), titleSteps,
          { ...pb, fontSize: fitFont(titleText, pb.w, pb.h, U * kit.title.size * 1.15, kit.title.font) }))
      }
      if (b.key === 'underline' && kit.underline && !kit.underline.behind) {
        if (kit.underline.bolt) {
          // Above the title's far end, clear of the kicker and of the slate.
          const bolt = { x: titleBox.x + titleBox.w - U * 4.2, y: titleBox.y - U * 5.6, w: U * 3.4, h: U * 5.2 }
          const pt = pOf('title')
          bookend.push(add('bolt', bolt, { vectorPath: kit.underline.path, backgroundColor: kit.underline.fill, borderWidth: 0, rotate: { rotationAngle: 14 } }, titleSteps, { x: pt.x + pt.w - U * 3, y: pt.y - U * 4, w: U * 3, h: U * 4.6 }))
        } else bookend.push(add('underline', b, { vectorPath: kit.underline.path, backgroundColor: kit.underline.fill, borderWidth: 0 }, titleSteps, pb))
      }
    })
    const last = placed.at(-1)
    const pLast = pPlaced.at(-1)
    ctaAnchor = { x: at.x, y: last.y + last.h + U * 0.9, w: U * 10, h: U * 2.2 }
    ctaPortrait = { x: pAt.x, y: pLast.y + pLast.h + U * 0.9, w: U * 10, h: U * 2.2 }
    openingCamera = { frame: [...bookend, ...(root ? [root] : [])], fill: 0.88 }
  }
  // What the opening lights is what it frames (a cover frames its own column, not the root).
  const openingLit = openingCamera.cover ? [...bookend] : [...new Set([...openingCamera.frame, ...bookend])]
  // The opening shows the whole slate's story to come: it is the deck's start (step 0 of the
  // counter, where a better plan takes its place unseen), lighting only its title card.
  pushStep({ layout: openingLayout, nodeIds: allIds, lit: openingLit, narrative: '', kicker: '', camera: openingCamera, duration: 4200 })
  const bookendBoxes = stageNotes.filter((note) => bookend.includes(note.id)).map((note) => inflate({ x: note.x, y: note.y, width: note.w, height: note.h }, U * 0.3))
  blockers.push(...bookendBoxes)
  // The call to action shows only at the finale; baked, it is on the canvas throughout.
  if (bake && ctaAnchor) blockers.push(inflate({ x: ctaAnchor.x, y: ctaAnchor.y, width: ctaAnchor.w, height: ctaAnchor.h }, U * 0.3))

  // 4. The middle steps.
  // Push-ins first: a push-in comes close to one note and its detail line, a real note of the slate placed beside it
  // (under it where there is room, so a phone frames both) and shown on that step. Their details are placed before any
  // step's art (pictures, headlines, captions take the room that is left), so they sit right by their notes. The
  // words read large: the note and its detail fill FOCUS_FILL of the screen, closer (up to FOCUS_MAX_FILL) where its
  // words are small for its shape. The first of the step's notes (its own, then its alternates) whose detail fits
  // close enough for that, on a wide screen and on a phone, is the one pushed into; with none there is no push-in (a
  // detail placed far off would pull the camera back). A direction without push-ins places nothing here.
  const pushInSpots = new Map()
  const focusShown = new Set()
  direction.steps.forEach((s, index) => {
    if (s.layout !== 'focus' || !Array.isArray(s.nodeIds)) return
    const options = [{ id: s.nodeIds[0], detailLine: s.detailLine }, ...(Array.isArray(s.alternates) ? s.alternates : [])]
      // a deck saved before the play-time check (an old planVersion-5 save, a published row) may carry a line that only
      // says where its note sits: it is dropped here too, so the note is framed alone (as normalizeDirection does)
      .map((option) => ({ id: String(option?.id ?? ''), text: typeof option?.detailLine === 'string' && !positionalFiller(option.detailLine) ? option.detailLine.trim() : '' }))
      .filter((option) => boxes.has(option.id) && !focusShown.has(option.id))
    const fitted = (option) => {
      const nb = boxes.get(option.id)
      const noteSize = Number(skin[option.id]?.fontSize) || U * 0.32
      if (!option.text) {
        // nothing more to say about it: the camera comes close to the note alone, and its own words read large
        const fit = focusFit(nb, nb, noteSize, { alone: true })
        return fit?.phone ? { ...option, spot: null, fill: fit.fill } : null
      }
      const size = Math.round(Math.min(U * 0.5, Math.max(U * 0.26, noteSize * 0.8)) * 10) / 10
      const w = Math.min(U * 9, Math.max(U * 3.5, nb.width))
      const h = Math.max(size * 1.4, engineTextHeight(option.text, size, w, style.fonts.body))
      const spot = place(w, h, nb, { gap: U * 0.3, sides: ['below', 'above', 'right', 'left'], near: 8 })
      const fit = spot && focusFit(nb, spot, Math.min(noteSize, size))
      return fit?.phone ? { ...option, size, spot: { x: spot.x, y: spot.y, w, h }, fill: fit.fill } : null
    }
    const chosen = options.reduce((found, option) => found || fitted(option), null)
    if (!chosen) return
    focusShown.add(chosen.id)
    pushInSpots.set(index, chosen)
    if (chosen.spot) blockers.push(inflate({ x: chosen.spot.x, y: chosen.spot.y, width: chosen.spot.w, height: chosen.spot.h }, U * 0.3))
  })
  // Where a tree step's brace goes: its parent note (one of the step's notes with two or more of them grown from it)
  // and those branches stacked in a column to one side of it, with room between for the brace. → { box, path } | null.
  const braceSpot = (ids) => {
    const inStep = new Set(ids)
    for (const id of ids) {
      const kids = (graph.notes.get(id)?.children || []).filter((kid) => inStep.has(kid) && boxes.has(kid))
      if (kids.length < 2) continue
      const pb = boxes.get(id)
      const kb = kids.map((kid) => boxes.get(kid)).sort((a, b) => a.y - b.y)
      const k = unionBoxes(kb)
      // A column: each branch's middle within half a unit of the others', each below the one before.
      const mids = kb.map((b) => b.x + b.width / 2)
      if (Math.max(...mids) - Math.min(...mids) > U * 0.5) continue
      if (kb.some((b, i) => i && b.y < kb[i - 1].y + kb[i - 1].height * 0.5)) continue
      const right = k.x >= pb.x + pb.width
      const room = right ? k.x - (pb.x + pb.width) : pb.x - (k.x + k.width)
      if (room < U * 1.2) continue
      const w = Math.min(U * 0.8, room * 0.4)
      const x = right ? k.x - U * 0.2 - w : k.x + k.width + U * 0.2
      return { box: { x, y: k.y, w, h: k.height, width: w, height: k.height }, path: right ? P.braceOpen : P.brace }
    }
    return null
  }
  const stepNotes = []
  const markAll = []
  let focusCount = 0
  // The slate's own words, set large by a style, are set once: a step on another part of the same card, or on a note that
  // gave the title its words, says nothing again beside a note that says it already. (Words an agent wrote stay.)
  // Signs count: "2 + 3?" is not "2 - 3?".
  const wordForWord = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  const added = new Set([wordForWord(titleText)])
  const saysOnce = (text) => {
    if (direction.local !== true || !text) return text
    if (added.has(wordForWord(text))) return ''
    added.add(wordForWord(text))
    return text
  }
  direction.steps.forEach((s, index) => {
    const ids = (Array.isArray(s.nodeIds) ? s.nodeIds : []).map(String).filter((id) => boxes.has(id))
    if (!ids.length) return
    const at = steps.length
    const gBox = unionBoxes(ids.map((id) => boxes.get(id)))
    const lead = ids.find((id) => roleOf(id) === 'branch') || ids[0]
    const leadBox = boxes.get(lead)
    const kicker = typeof s.kicker === 'string' ? s.kicker : ''
    const narrative = typeof s.caption === 'string' ? s.caption : ''
    const held = carried(s, { kicker: 'kicker', narrative: 'caption' })
    const roll = Number.isFinite(Number(s.roll)) && s.roll !== null ? Number(s.roll) : null
    // shown in 3D (presentation-lift.mjs): the step it is on, never the deep detail made after it
    const lifted = liftField(s)
    const own = []
    const avoid = []
    const pAvoid = []
    const boxOfBlock = (box) => inflate({ x: box.x, y: box.y, width: box.w ?? box.width, height: box.h ?? box.height }, U * 0.3)
    // Baked onto the slate, every step's notes are on the canvas at once: what one step places,
    // no later step places anything on (one avoid set across all steps).
    const reserve = (box) => {
      avoid.push(boxOfBlock(box))
      if (bake) blockers.push(boxOfBlock(box))
    }
    const headline = (text, w, h, max) => textNote(text, kit.headline.font, fitFont(text, w, h, max, kit.headline.font), kit.headline.color, fontWeight(kit.headline))
    // On a phone a block keeps to a column (a picture as wide as the step's notes, so it stays the
    // biggest thing in the frame).
    const portraitOf = (block, scale = 1.25) => (block.pw
      ? { ...block, w: block.pw, h: block.h * (block.pw / block.w) * scale }
      : { ...block, w: Math.max(U * 4, Math.min(block.w, U * 11)), h: block.h * scale })
    const placeColumn = (blocks, anchor, opts) => {
      const size = columnSize(blocks)
      // Baked: the nearest free spot along the anchor's sides (placeNearest), so the step frames its notes large.
      const box = (bake && placeNearest(size.w, size.h, anchor, { avoid, ...(opts?.sides ? { sides: opts.sides } : {}) }))
        || place(size.w, size.h, anchor, { avoid, ...opts })
      const placed = column(blocks, { x: box.x, y: box.y })
      placed.forEach(reserve)
      // A block with its own phone geometry (a picture behind the step's notes) keeps it.
      blocks.filter((b) => b.pAt).forEach((b) => pAvoid.push(boxOfBlock(b.pAt)))
      // A baked deck has one geometry: a phone fits the same frame.
      const pBlocks = bake ? [] : blocks.filter((b) => !b.pAt).map((b) => portraitOf(b, b.pScale || 1.25))
      let pStacked = []
      if (pBlocks.length) {
        const pSize = columnSize(pBlocks)
        // On a phone the step's blocks stack beside or under its notes, never on each other.
        // Beside a backdrop picture the words go just under it, over the dimmed neighbours only:
        // the step's own notes and the deck's fixed notes stay clear.
        const only = blocks.some((b) => b.pAt) ? [...ids.map((id) => inflate(boxes.get(id), U * 0.35)), ...blockers.slice(graph.list.length)] : null
        const pBox = place(pSize.w, pSize.h, anchor, { avoid: pAvoid, portrait: true, ...(only ? { only, sides: ['below', 'above'] } : {}), ...opts })
        pStacked = column(pBlocks, { x: pBox.x, y: pBox.y })
        pStacked.forEach((b) => pAvoid.push(boxOfBlock(b)))
      }
      const pPlaced = bake ? placed : blocks.map((b) => b.pAt || pStacked.shift())
      return { placed, pPlaced }
    }
    // On a phone a step frames its own stacked column (a picture, a headline): big and readable.
    // A hero keeps its note beside its bubble.
    // The camera frames everything the step lights, on a wide screen and on a phone alike.
    const ownCamera = (extra = {}) => ({ frame: [...ids, ...own], roll, ...extra })
    const L = STEP_LAYOUTS.includes(s.layout) ? s.layout : 'group'
    if (L === 'focus') {
      // A push-in (its note and detail chosen and placed before the other steps' art: pushInSpots below).
      const chosen = pushInSpots.get(index)
      if (!chosen) return
      const { id, size, spot, text, fill } = chosen
      const from = id === String(s.nodeIds[0]) ? s : (s.alternates || []).find((option) => String(option?.id) === id)
      const marks = { ...marksOf(carried(s, { kicker: 'kicker' })), ...(from && !text ? marksOf(carried(from, { narrative: 'detailLine' })) : {}) }
      const focusHeld = Object.keys(marks).length ? { [HIDDEN_LINES]: marks } : {}
      const panel = style.chrome.panel && style.chrome.panel !== 'transparent' ? { backgroundColor: style.chrome.panel } : {}
      const detailId = spot ? add('detail', spot, textNote(text, style.fonts.body, size, style.chrome.ink, { ...panel, textXAlign: 'left' }), [at]) : null
      focusCount += 1
      const tilt = Math.round(rollMax * 0.25) * (focusCount % 2 ? 1 : -1)
      const frame = detailId ? [id, detailId] : [id]
      pushStep({ layout: 'focus', nodeIds: [id], lit: frame, kicker, narrative: text || (isHiddenLine(from, 'detailLine') ? '' : graph.notes.get(id)?.text) || '', ...focusHeld, camera: { frame, roll: roll ?? tilt, fill }, phone: { frame, fill: FOCUS_PHONE_FILL }, focus: true, duration: s.duration || 3000, ...lifted })
      if (detailId) stepNotes.push(detailId)
      return
    }
    if (L === 'overview') {
      pushStep({ layout: 'overview', nodeIds: allIds, lit: allIds, kicker, narrative, ...held, camera: { frame: allIds, roll: roll ?? -Math.min(4, rollMax / 3), fill: 0.92 }, duration: 3600, ...lifted })
      return
    }
    if (L === 'dive' || L === 'split' || L === 'group' || L === 'hero' || L === 'bigNumber' || L === 'quote' || L === 'treeBuild') {
      const blocks = []
      const tilt = L === 'dive' ? Math.round(rollMax * 0.66) : 0
      if (L === 'dive' || L === 'split') {
        const image = s.image || { query: s.headline || graph.notes.get(lead)?.text }
        // On a phone the picture is the step's backdrop: full width behind its notes, so it is the
        // biggest thing in the frame and the notes stay in it.
        blocks.push({ key: 'image', w: U * 10, h: U * 7, pAt: { x: gBox.x - U * 0.8, y: gBox.y - U * 0.8, w: gBox.width + U * 1.6, h: gBox.height + U * 1.6 }, opts: { vectorPath: maskOf(image, index), image: imageSrc(image, s.headline), imageFit: 'cover', borderColor: kit.imageBorder.color, borderWidth: kit.imageBorder.width, backgroundColor: style.bg, why: image.why || '', art: !image.url } })
      }
      if (L === 'bigNumber') {
        blocks.push({ key: 'number', w: U * 10, h: U * 9, pScale: 1, text: s.number })
        blocks.push({ key: 'bar', w: U * 9.3, h: U * 0.16, pScale: 1 })
        blocks.push({ key: 'label', w: U * 11.4, h: U * 2.3, text: s.numberLabel || s.headline || '' })
      }
      if (L === 'quote') {
        blocks.push({ key: 'marks', w: U * 3, h: U * 2.3, pScale: 1 })
        blocks.push({ key: 'quote', w: U * 14.6, h: U * 5.3, pScale: 2.2, text: `${s.quote}` })
      }
      const itsWords = s.headline || headingOf(graph.notes.get(lead)?.text)
      const bubble = L === 'hero' ? saysOnce(itsWords || firstLine(graph.notes.get(lead)?.text)) : ''
      if (bubble) blocks.push({ key: 'bubble', w: U * 6.6, h: U * 3.4, pScale: 1.2, text: bubble })
      // Baked, a headline's block is as wide and tall as its words at the headline's size (a short headline fits the
      // gap beside its notes instead of a 10.7-unit block pushed out past the art of the steps before it).
      const headlineBlock = (text, extra = {}) => {
        if (!bake) return { key: 'headline', w: U * 10.7, h: U * 2.8, ...extra, text }
        const weight = kit.headline.weight || 'normal'
        const w = Math.min(U * 10.7, Math.max(U * 3, estimateWidth(text, U * 1.15, kit.headline.font, weight) * 1.1 + 14 + U * 0.2))
        const size = fitFont(text, w, U * 2.8, U * 1.15, kit.headline.font)
        return { key: 'headline', w, h: Math.min(U * 2.8, Math.max(U * 1.4, engineTextHeight(text, size, w, kit.headline.font, weight))), ...extra, text }
      }
      const headed = ['dive', 'split', 'group', 'treeBuild'].includes(L) && s.headline ? saysOnce(s.headline) : ''
      if (headed) blocks.push(headlineBlock(headed, { pScale: 1.3 }))
      const alone = !blocks.length && L !== 'hero' ? saysOnce(itsWords) : ''
      if (alone) blocks.push(headlineBlock(alone))
      // Baked, a headline that finds no room close beside the step's notes (every spot near them already holds an
      // earlier step's art) is set with the step's caption instead: one block, placed where it keeps the frame
      // smallest, rather than a column far off that the camera pulls back to take in (the board shrank to a strip).
      let foldedHeadline = ''
      const anchorBox = L === 'hero' ? leadBox : gBox
      const head = bake ? blocks.find((b) => b.key === 'headline') : null
      if (head) {
        const size = columnSize(blocks)
        if (!placeNearest(size.w, size.h, anchorBox, { avoid, reach: U * 1.5 })) {
          blocks.splice(blocks.indexOf(head), 1)
          foldedHeadline = head.text
        }
      }
      const { placed, pPlaced } = blocks.length ? placeColumn(blocks, anchorBox) : { placed: [], pPlaced: [] }
      placed.forEach((b, k) => {
        const pb = pPlaced[k]
        const r = tilt ? { rotate: { rotationAngle: -tilt } } : {}
        if (b.key === 'image') own.push(add('image', b, { ...b.opts, ...r, ...(b.pAt ? { behind: true, opacity: 0.9 } : {}) }, [at], pb))
        if (b.key === 'headline') own.push(add('headline', b, { ...headline(b.text, b.w, b.h, U * 1.15), ...r }, [at], { ...pb, fontSize: fitFont(b.text, pb.w, pb.h, U * 1.5, kit.headline.font) }))
        if (b.key === 'number') own.push(add('number', b, textNote(b.text, kit.number.font, fitFont(b.text, b.w, b.h, U * 8, kit.number.font), kit.number.color, { ...fontWeight(kit.number), textXAlign: 'center' }), [at], { ...pb, fontSize: fitFont(b.text, pb.w, pb.h, U * 8, kit.number.font) }))
        if (b.key === 'bar') own.push(add('bar', b, { backgroundColor: kit.number.color, borderWidth: 0 }, [at], pb))
        if (b.key === 'label') own.push(add('label', b, textNote(b.text, kit.headline.font, fitFont(b.text, b.w, b.h, U * 0.7, kit.headline.font), style.chrome.ink), [at], { ...pb, fontSize: fitFont(b.text, pb.w, pb.h, U * 0.9, kit.headline.font) }))
        if (b.key === 'marks') own.push(add('quote-marks', b, { vectorPath: kit.quote.path, backgroundColor: kit.quote.fill, borderWidth: 0 }, [at], pb))
        if (b.key === 'quote') own.push(add('quote', b, textNote(b.text, kit.quote.font, fitFont(b.text, b.w, b.h, U * 1.6, kit.quote.font), kit.quote.color, kit.quote.italic ? { fontStyle: 'italic' } : {}), [at], { ...pb, fontSize: fitFont(b.text, pb.w, pb.h, U * 1.6, kit.quote.font) }))
        if (b.key === 'bubble') {
          const k = kit.bubble
          own.push(add('bubble', b, { vectorPath: k.path, backgroundColor: k.fill, borderColor: k.border || k.fill, borderWidth: k.border ? 2.5 : 0, text: b.text, fontFamily: k.font, fontSize: fitFont(b.text, b.w * 0.82, b.h * 0.62, U * 0.9, k.font), fontColor: k.color, textOffset: { y: -b.h * 0.08 }, rotate: { rotationAngle: 5 } }, [at], { ...pb, fontSize: fitFont(b.text, pb.w * 0.82, pb.h * 0.62, U * 1.1, k.font) }))
        }
      })
      // A tree's brace brackets its branches: only where they stand in a column beside the note they grow from, drawn
      // in the gap between them and as tall as they are. Anywhere else it brackets nothing (an orphan "}" under a
      // headline, 2026-12-07), so a tree laid out in a row, a chain or a scatter gets none.
      if (L === 'treeBuild' && kit.brace?.path) {
        const spot = braceSpot(ids)
        // Clear of every note (its own branches' margins aside: it stands just beside them) and of all art placed so far.
        const clear = spot && ![...graph.list.map((note) => boxes.get(note.id)), ...blockers.slice(graph.list.length), ...avoid].some((b) => overlaps(spot.box, b))
        if (clear) {
          own.push(add('brace', spot.box, { vectorPath: spot.path, backgroundColor: kit.brace.fill, borderWidth: 0 }, [at]))
          reserve(spot.box)
        }
      }
      const camera = L === 'dive'
        ? ownCamera({ roll: roll ?? tilt })
        : L === 'hero' ? ownCamera({ roll: roll ?? -Math.round(rollMax * 0.4) })
          : L === 'quote' ? { frame: [...own, ...ids], roll: roll ?? -Math.min(2, rollMax) }
            : L === 'bigNumber' ? { frame: [...own, ...ids], roll: roll ?? 0 }
              : ownCamera()
      pushStep({ layout: L, nodeIds: ids, lit: [...ids, ...own], kicker, narrative, ...held, camera, duration: s.duration || (L === 'hero' || L === 'bigNumber' ? 4200 : 3400), reveal: L === 'treeBuild' ? 'stagger' : style.motion.reveal, ...(foldedHeadline ? { foldedHeadline } : {}), ...lifted })
      stepNotes.push(...own)
      // A nested detail: a speck in the overview, legible only when the camera dives into it.
      // Every style keeps this step (a switch keeps the steps); the style decides how the camera gets there.
      if (s.detail && L === 'dive') {
        const size = U * 1.25
        const spot = place(size * 1.9, size * 2.3, leadBox, { gap: U * 0.4, avoid })
        const sticker = add('sticker', { x: spot.x + size * 0.45, y: spot.y, w: size, h: size }, { vectorPath: kit.sticker.path, backgroundColor: kit.sticker.fill, borderColor: kit.sticker.border || kit.sticker.fill, borderWidth: kit.sticker.border ? 1.5 : 0, text: s.detail.label, fontFamily: kit.sticker.font, fontSize: fitFont(s.detail.label, size * 0.7, size * 0.6, size * 0.36, kit.sticker.font), fontColor: kit.sticker.color, rotate: { rotationAngle: 12 } }, 'all')
        const fine = add('fine-print', { x: spot.x, y: spot.y + size * 1.15, w: size * 1.9, h: size * 0.8 }, textNote(s.detail.fine, style.fonts.body, Math.max(2, fitFont(s.detail.fine, size * 1.9, size * 0.8, U * 0.2, style.fonts.body, 1)), style.chrome.ink, { textXAlign: 'center', fontWeight: 'bold', rotate: { rotationAngle: 12 } }),
          // With push-ins the fine print shows only where it can be read: on the deep step that flies into it (next).
          direction.pushIns === true ? [steps.length] : 'all')
        markAll.push(sticker, fine)
        reserve(spot)
        // The speck shows on every step: nothing placed later sits on it, on any screen.
        blockers.push(inflate(spot, U * 0.2))
        // Only the detail is lit: everything else falls far back, so nothing sits behind the caption.
        pushStep({ layout: 'dive', deep: true, dim: 0.05, nodeIds: [lead], lit: [sticker, fine], kicker: '', narrative: s.detail.caption || '', ...carried(s.detail, { narrative: 'caption' }), camera: { frame: [sticker, fine], fill: 0.6, roll: -rollMax, deep: true }, ...(s.detail.caption || isHiddenLine(s.detail, 'caption') ? {} : { phone: { frame: [sticker, fine], fill: DEEP_PHONE_FILL } }), duration: 3600 })
      }
      return
    }
    if (L === 'sweep' || L === 'compare') {
      // Two (or three) groups side by side: each with its picture (sweep) or its heading (compare).
      const parts = slateGroups(layout, graph).filter((group) => group.ids.some((id) => ids.includes(id))).slice(0, 3)
      const groupsHere = parts.length >= 2 ? parts : [{ ids, lead, box: gBox, text: '' }]
      groupsHere.forEach((group, k) => {
        if (L === 'sweep') {
          const image = s.images?.[k] || s.image || { query: group.text }
          if (style.polaroid) {
            // its group's own heading on the card, said once: not under a caption that says the same. Without one the card is
            // a photo with the same edge all around, never one with an empty strip.
            const heading = headingOf(group.text), label = sameWords(heading, narrative) ? '' : saysOnce(heading)
            const blocks = [{ key: 'card', w: U * 5.5, h: U * (label ? 6.4 : 4.9), pScale: 1 }]
            const { placed, pPlaced } = placeColumn(blocks, group.box)
            const card = placed[0]
            const pc = pPlaced[0]
            const tilt = k % 2 ? 6 : -5
            const rotate = { rotate: { rotationAngle: tilt } }
            own.push(add('polaroid', card, { backgroundColor: '#ffffff', borderColor: '#dddddd', borderWidth: 1, filters: { vect: 'dropShadow' }, ...rotate }, [at], pc))
            own.push(add('image', { x: card.x + U * 0.3, y: card.y + U * 0.3, w: U * 4.9, h: U * 4.3 }, { image: imageSrc(image, group.text), imageFit: 'cover', borderWidth: 0, backgroundColor: '#eeeeee', why: image.why || '', art: !image.url, ...rotate }, [at], { x: pc.x + U * 0.3, y: pc.y + U * 0.3, w: U * 4.9, h: U * 4.3 }))
            if (label) own.push(add('label', { x: card.x + U * 0.3, y: card.y + U * 4.8, w: U * 4.9, h: U * 1.2 }, textNote(label, kit.headline.font, fitFont(label, U * 4.9, U * 1.2, U * 0.75, kit.headline.font), '#222222', { textXAlign: 'center', ...rotate }), [at], { x: pc.x + U * 0.3, y: pc.y + U * 4.8, w: U * 4.9, h: U * 1.2 }))
            own.push(add('tape', { x: card.x + U * 1.7, y: card.y - U * 0.35, w: U * 2.1, h: U * 0.64 }, { backgroundColor: style.palette[(k + 1) % style.palette.length], opacity: 0.85, borderWidth: 0, rotate: { rotationAngle: tilt + 8 } }, [at], { x: pc.x + U * 1.7, y: pc.y - U * 0.35, w: U * 2.1, h: U * 0.64 }))
          } else {
            // its group's own heading under the picture where the step has no words of its own: two pictures alone say nothing
            const label = narrative || isHiddenLine(s, 'caption') ? '' : saysOnce(s.headlines?.[k] || headingOf(group.text)), labelSize = fitFont(label, U * 4.8, U * 1.8, U * 0.9, kit.headline.font)
            const labelH = bake ? Math.max(U * 1.2, engineTextHeight(label, labelSize, U * 4.8, kit.headline.font, kit.headline.weight || 'normal')) : U * 1.8
            const { placed, pPlaced } = placeColumn([{ key: 'image', w: U * 4.8, h: U * 4.2, pScale: 1 }, ...(label ? [{ key: 'label', w: U * 4.8, h: labelH, pScale: 1 }] : [])], group.box)
            own.push(add('image', placed[0], { vectorPath: maskOf(image, k + 1), image: imageSrc(image, group.text), imageFit: 'cover', borderColor: style.palette[k % style.palette.length].split('-')[0], borderWidth: kit.imageBorder.width, backgroundColor: style.bg, why: image.why || '', art: !image.url }, [at], pPlaced[0]))
            if (label) own.push(add('label', placed[1], textNote(label, kit.headline.font, labelSize, kit.headline.color, fontWeight(kit.headline)), [at], { ...pPlaced[1], fontSize: fitFont(label, pPlaced[1].w, pPlaced[1].h, U * 0.9, kit.headline.font) }))
          }
        } else {
          const text = s.headlines?.[k] || headingOf(group.text) || firstLine(group.text)
          // Baked, as tall as the engine draws its words (it would grow onto its neighbors after it was placed).
          const headingH = bake ? Math.max(U * 1.8, engineTextHeight(text, fitFont(text, U * 7.5, U * 1.8, U * 1.3, kit.headline.font), U * 7.5, kit.headline.font, kit.headline.weight || 'normal')) : U * 1.8
          const { placed, pPlaced } = placeColumn([{ key: 'heading', w: U * 7.5, h: headingH, pScale: 1.4 }], group.box)
          own.push(add('heading', placed[0], textNote(text, kit.headline.font, fitFont(text, placed[0].w, placed[0].h, U * 1.3, kit.headline.font), k ? style.chrome.accent : kit.headline.color, fontWeight(kit.headline)), [at], { ...pPlaced[0], fontSize: fitFont(text, pPlaced[0].w, pPlaced[0].h, U * 1.6, kit.headline.font) }))
        }
      })
      pushStep({ layout: L, nodeIds: ids, lit: [...ids, ...own], kicker, narrative, ...held, camera: { frame: [...ids, ...own], roll: roll ?? Math.round(rollMax * 0.2), fill: 0.9 }, duration: s.duration || 3800, reveal: 'stagger', ...lifted })
      stepNotes.push(...own)
      return
    }
    if (L === 'trace') {
      // A ribbon from this branch back to the root: the camera follows the line home.
      const target = root && boxes.get(root)
      const start = centre(leadBox)
      const home = target ? centre(target) : centre(B)
      // Drawn from the branch's edge to the root's edge (never through either note's words), in the box the
      // centre-to-centre ribbon had, so the label and every later step's art keep their places.
      const ribFrame = P.ribbon(start.x, start.y, home.x, home.y, 0.38).box
      const from = target ? rim(leadBox, home, U * 0.2) : start
      let to = target ? rim(target, start, U * 0.2) : home
      // A root that nearly touches the branch (a big round root) leaves no room between their edges: end the ribbon at
      // the edge of the root's middle band (where its words sit) instead, so the line home still shows.
      if (target && Math.hypot(to.x - from.x, to.y - from.y) < U * 0.8) to = rim({ x: target.x, y: home.y - target.height * 0.2, width: target.width, height: target.height * 0.4 }, start, U * 0.2)
      // Notes that sit close leave a short gap: bow it out at least half a unit so it still reads as a line home.
      const gapLen = Math.hypot(to.x - from.x, to.y - from.y) || 1
      const rib = P.ribbon(from.x, from.y, to.x, to.y, Math.max(0.38, (U * 0.5) / gapLen), ribFrame)
      const ribbonId = add('ribbon', { x: rib.box.x, y: rib.box.y, w: rib.box.width, h: rib.box.height }, { vectorPath: rib.d, backgroundColor: 'transparent', borderColor: kit.ribbon.color, borderWidth: kit.ribbon.width, borderStyle: kit.ribbon.dash === 'solid' ? 'solid' : kit.ribbon.dash }, [at])
      own.push(ribbonId)
      const label = saysOnce(s.headline || headingOf(root && graph.notes.get(root)?.text))
      if (label) {
        const { placed, pPlaced } = placeColumn([{ key: 'label', w: U * 13, h: U * 1.8, pScale: 1.8 }], { x: rib.box.x, y: rib.box.y, width: rib.box.width, height: rib.box.height }, { sides: ['below', 'above', 'right', 'left'] })
        own.push(add('label', placed[0], textNote(label, kit.headline.font, fitFont(label, placed[0].w, placed[0].h, U * 0.95, kit.headline.font), kit.ribbon.color, { ...fontWeight(kit.headline), rotate: { rotationAngle: -3 } }), [at], { ...pPlaced[0], fontSize: fitFont(label, pPlaced[0].w, pPlaced[0].h, U * 1.3, kit.headline.font) }))
      }
      const frame = [...ids, ...own, ...(root ? [root] : [])]
      pushStep({ layout: 'trace', nodeIds: ids, lit: frame, kicker, narrative, ...held, camera: { frame, roll: roll ?? 0, fill: 0.9 }, duration: s.duration || 3800, ...lifted })
      stepNotes.push(...own)
    }
  })

  // A road through the whole deck (Journey): one stroke from step to step, behind the slate, that
  // the camera travels along.
  if (style.route) {
    const stops = steps.slice(1).filter((step) => step.layout !== 'overview' && !step.deep)
      .map((step) => step.nodeIds.map((id) => boxes.get(id)).find(Boolean)).filter(Boolean).map((box) => [box.x + box.width / 2, box.y + box.height / 2])
    if (root && rootBox) stops.unshift([rootBox.x + rootBox.width / 2, rootBox.y + rootBox.height / 2])
    const road = P.route(stops)
    if (road) add('route', { x: road.box.x, y: road.box.y, w: road.box.width, h: road.box.height }, { vectorPath: road.d, backgroundColor: 'transparent', borderColor: kit.ribbon.color, borderWidth: Math.max(4, kit.ribbon.width), borderStyle: kit.ribbon.dash === 'solid' ? 'solid' : kit.ribbon.dash, behind: true, deco: true, opacity: 0.55 }, 'all')
  }

  // 5. The homecoming finale: the camera pulls back through the whole map and lands on the
  // opening bookend with the call to action.
  const cta = kit.cta
  const ctaText = `${direction.cta}  →`
  const ctaId = add('cta', ctaAnchor, { vectorPath: cta.path, backgroundColor: cta.fill, borderColor: cta.border || cta.fill, borderWidth: cta.border ? 3 : 0, text: ctaText, fontFamily: cta.font, fontWeight: 'bold', fontSize: fitFont(ctaText, ctaAnchor.w * 0.8, ctaAnchor.h * 0.7, U * 0.95, cta.font), fontColor: cta.color }, ['finale'], ctaPortrait)
  const finaleIndex = steps.length
  // A full-bleed bookend carries its own words: no caption over it.
  const closing = openingCamera.cover ? '' : direction.closing || ''
  pushStep({
    layout: 'finale', nodeIds: allIds, lit: 'all', kicker: '', narrative: closing, ...(openingCamera.cover ? {} : carried(direction, { narrative: 'closing' })),
    camera: { frame: [...(openingCamera.cover ? [bookend[0]] : bookend), ctaId], cover: Boolean(openingCamera.cover), fill: 0.86, roll: -Math.min(3, rollMax), via: 'overview', p: { frame: [...(openingCamera.cover ? [bookend[0]] : bookend), ctaId], cover: Boolean(openingCamera.cover) } },
    duration: 5000, reveal: 'fade',
  })
  // Decoration (stars, orbits, grids) belongs to every step; drawn behind everything.
  // Kept to a few dozen: every one is a real note the camera's flights repaint.
  // A grid's rules and a map's rings are drawn over everything the deck shows (the slate and every stage note, the title
  // card and captions too), so a grid never stops part-way down a screen. A starfield keeps to the slate as it was set:
  // a fixed number of stars spread over the whole deck thinned every screen's sky to a few (Neon's war room had none on
  // five of its eight steps). All of it is kept off every note: a rule is cut where a note is (notes of a line-art
  // style have no fill, so a rule behind one ran through its words), a star on a note moves to the nearest clear sky,
  // a ring that would cross words goes.
  const deckBox = unionBoxes([B, ...stageNotes.map((n) => ({ x: n.x, y: n.y, width: n.w, height: n.h }))])
  const isStar = (d) => !isDecorRule(d) && !isDecorRing(d)
  const decorPieces = [...(kit.decor?.(B, U) || []).filter(isStar), ...(kit.decor?.(deckBox, U) || []).filter((d) => !isStar(d))]
  const decor = clearDecor(decorPieces,
    [...graph.list.map((note) => boxes.get(note.id)), ...stageNotes.filter((n) => !n.deco).map((n) => ({ x: n.x, y: n.y, width: n.w, height: n.h }))],
    U).slice(0, MAX_DECOR).map((d) => {
    const { key, w, h, ...rest } = d
    return { id: `sb-deco-${key}`, kind: 'deco', deco: true, behind: true, x: d.x, y: d.y, w, h, borderWidth: 0, ...rest, steps: 'all', p: { x: d.x, y: d.y, w, h } }
  })
  stageNotes.forEach((note) => {
    if (Array.isArray(note.steps)) note.steps = note.steps.map((value) => (value === 'finale' ? finaleIndex : value))
    if (markAll.includes(note.id)) note.detail = true
  })
  steps.forEach((step) => {
    step.camera.frame = step.camera.frame.filter(Boolean)
    if (step.camera.p) step.camera.p.frame = step.camera.p.frame.filter(Boolean)
  })
  // Every outline goes through the shapes service's checks and is stored as a custom shape.
  Object.keys(skin).forEach((id) => { skin[id] = P.asCustomShape(skin[id], roleOf(id), shapes) })
  // A searched picture carries its credit, so the player can name it where it shows: what it is, who made it, its
  // collection and license. creditText has the page too, for the note it becomes when the slate wears the deck
  // (presentationBake.mjs). Generated pictures and the style's art need none.
  const credits = new Map()
  ;[direction.cover, ...direction.steps.flatMap((step) => [step.image, ...(Array.isArray(step.images) ? step.images : [])])]
    .forEach((image) => { if (image?.url && image.source !== 'generated' && typeof image.credit === 'string' && image.credit) credits.set(image.url, image.credit) })
  stageNotes.forEach((note) => { if (note.image && credits.has(note.image)) Object.assign(note, { credit: credits.get(note.image).split(' · ')[0].slice(0, 300), creditText: credits.get(note.image) }) })
  const staged = [...decor, ...stageNotes].map((note) => P.asCustomShape(note, note.kind, shapes))
  return { version: DECK_VERSION, style: ref, skin, lines, stageNotes: staged, steps: haveIds(direction.steps) ? withIds(steps) : steps, ...(bake ? { baked: true } : {}) }
}

/** A thin rule of a style's decoration (a grid line): a plain bar many times longer than it is wide. */
const isDecorRule = (d) => !d.vectorPath && d.shape !== 'circle' && (d.h > d.w * 8 || d.w > d.h * 8)
/** A ring of a style's decoration (an orbit): a path of two arcs. */
const isDecorRing = (d) => /A\d/.test(String(d.vectorPath || '')) && String(d.vectorPath).split('M').length > 2

/**
 * A style's decoration kept clear of the deck's notes (`notes`: boxes). A thin rule (a grid line) is cut into the runs
 * between notes, each at least a unit long; a ring is kept only where its stroke crosses no note; any other piece (a
 * star) only where it touches none. Past MAX_DECOR pieces, every other rule goes (the faint ones first).
 */
export function clearDecor(pieces, notes, unit) {
  const blocks = notes.filter(Boolean).map((b) => inflate(b, unit * 0.3))
  const box = (d) => ({ x: d.x, y: d.y, width: d.w, height: d.h })
  const ringCrosses = (d, b) => {
    const cx = d.x + d.w / 2
    const cy = d.y + d.h / 2
    const outer = d.w / 2
    const thick = Number(/A(\d+(?:\.\d+)?),/.exec(String(d.vectorPath).split('M')[2] || '')?.[1])
    const inner = Number.isFinite(thick) ? outer * (thick / 50) : outer * 0.98
    const nx = Math.max(b.x, Math.min(cx, b.x + b.width)) - cx
    const ny = Math.max(b.y, Math.min(cy, b.y + b.height)) - cy
    const near = Math.hypot(nx, ny)
    const far = Math.max(...[[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => Math.hypot(x - cx, y - cy)))
    return near <= outer && far >= inner
  }
  const rules = []
  const rest = []
  pieces.forEach((d) => {
    if (isDecorRule(d)) {
      const vertical = d.h > d.w * 8
      const along = vertical ? ['y', 'h', 'height'] : ['x', 'w', 'width']
      const [p, size, bsize] = along
      const cuts = blocks.filter((b) => overlaps(box(d), b)).map((b) => [b[p], b[p] + b[bsize]]).sort((a, b) => a[0] - b[0])
      const runs = []
      let from = d[p]
      const end = d[p] + d[size]
      cuts.forEach(([a, b]) => {
        if (a > from) runs.push([from, Math.min(a, end)])
        from = Math.max(from, b)
      })
      if (from < end) runs.push([from, end])
      const kept = runs.filter(([a, b]) => b - a >= unit)
      rules.push(kept.map(([a, b], k) => ({ ...d, key: kept.length > 1 ? `${d.key}-${k}` : d.key, [p]: a, [size]: b - a })))
    } else if (isDecorRing(d)) {
      if (!blocks.some((b) => ringCrosses(d, b))) rest.push(d)
    } else if (!blocks.some((b) => overlaps(box(d), b))) rest.push(d)
    else if (d.w <= unit && d.h <= unit) {
      // A star on a note moves to the nearest clear sky (out round it, a little further each turn), so the sky keeps
      // its stars; one with none near goes.
      for (let k = 1; k <= 8; k += 1) {
        const moved = Array.from({ length: 8 }, (_, a) => ({ ...d, x: d.x + Math.cos((a * Math.PI) / 4) * unit * 0.9 * k, y: d.y + Math.sin((a * Math.PI) / 4) * unit * 0.9 * k }))
          .find((m) => !blocks.some((b) => overlaps(box(m), b)))
        if (moved) { rest.push(moved); break }
      }
    }
  })
  let kept = rules
  const count = () => kept.flat().length + rest.length
  while (count() > MAX_DECOR && kept.length > 1) {
    const faint = kept.filter((runs) => runs.some((r) => (r.opacity ?? 1) < 0.15))
    const pool = faint.length > 1 ? faint : kept
    const drop = new Set(pool.filter((_, i) => i % 2 === 1))
    if (!drop.size) break
    kept = kept.filter((runs) => !drop.has(runs))
  }
  return [...kept.flat(), ...rest]
}

/**
 * The box a step frames, from the deck's notes (landscape, or `portrait` geometry): what the
 * camera fits.
 */
export function frameBox(deck, step, { portrait = false } = {}) {
  const ids = portrait && step.camera.p?.frame?.length ? step.camera.p.frame : step.camera.frame
  const boxes = ids.map((id) => {
    const skin = deck.skin[id]
    if (skin) return { x: skin.x, y: skin.y, width: skin.width, height: skin.height }
    const note = deck.stageNotes.find((n) => n.id === id)
    if (!note) return null
    const g = portrait && note.p ? note.p : note
    return { x: g.x, y: g.y, width: g.w, height: g.h }
  })
  return unionBoxes(boxes)
}

/** Whether a stage note shows on step `index` (deco and nested details show on every step). */
export const showsOn = (note, index) => note.steps === 'all' || (Array.isArray(note.steps) && note.steps.includes(index))

/**
 * The deck for a slate: its direction (the AI's, else the local one) composed in its style.
 * → { direction, deck }
 */
export function deckFor(layout, { direction = null, style = null, name = '', scenes = [] } = {}) {
  const dir = direction ? normalizeDirection(direction, layout, { name }) : localDirection(layout, { name, scenes, style: style?.id || style })
  const deck = composeDeck(layout, dir, { style: style || dir.style })
  return { direction: dir, deck }
}

/**
 * The direction with the workshop's lanes as its first steps (in the authored order), and the
 * lanes' notes left out of the other steps.
 */
export function withLanes(direction, scenes, layout) {
  if (!scenes?.length) return direction
  const lanes = localDirection(layout, { scenes, style: direction.style?.id }).steps.filter((step) => step.layout === 'dive' && scenes.some((scene) => String(scene.nodeIds?.[0]) === step.nodeIds[0]))
  if (!lanes.length) return direction
  const laneIds = new Set(lanes.flatMap((step) => step.nodeIds))
  const rest = direction.steps.slice(1)
    .map((step) => ({ ...step, nodeIds: step.nodeIds.filter((id) => !laneIds.has(id)) }))
    .filter((step) => step.nodeIds.length)
  return { ...direction, steps: [direction.steps[0], ...lanes, ...rest] }
}

/**
 * What a deck saves: its direction (lanes first), its style and the steps it plays (the deck's
 * steps as viewpoints). `direction` is the AI's (normalized) or null for the local one.
 */
export function deckRecord({ layout, direction = null, style = null, name = '', scenes = [], recompose = false, prepare = (dir) => dir }) {
  const base = direction ? normalizeDirection(direction, layout, { name }) : localDirection(layout, { name, scenes })
  const directed = withLanes(base, scenes, layout)
  const ref = cleanStyleRef(style || directed.style)
  const deck = composeDeck(layout, directed, { style: ref })
  const quality = deckQuality(deck, ref)
  const record = { direction: { ...directed, style: ref }, style: ref, viewpoints: deck.steps, quality }
  // The quality bar (presentation-quality.mjs): a deck that misses it gets one automatic recompose with its failures
  // as feedback (each automatic suggestion kept), and keeps the recompose only when it misses less. A workshop's
  // lanes are the host's own order: they are never recomposed. Whatever still fails is coaching, never a refusal.
  if (!recompose || quality.ok || scenes?.length || !quality.coaching.some((entry) => entry.auto)) return stampQuality(record)
  const fixed = autoFixDirection(directed, quality)
  if (fixed === directed) return stampQuality(record)
  const again = prepare(normalizeDirection({ ...fixed, style: ref }, layout, { name }))
  const recomposed = composeDeck(layout, again, { style: ref })
  const checked = deckQuality(recomposed, ref)
  if (!betterQuality(checked, quality)) return stampQuality({ ...record, quality: { ...quality, feedback: qualityFeedback(quality) } })
  return stampQuality({ direction: { ...again, style: ref }, style: ref, viewpoints: recomposed.steps, quality: { ...checked, recomposed: true, feedback: qualityFeedback(quality) } })
}

/** A composed deck held to the quality bar (presentation-quality.mjs), in the style it plays in. */
export const deckQuality = (deck, style = deck?.style) => presentationQuality({ deck, style })

/** The steps as viewpoints a presenter plays (the deck's steps, with the narrative its captions). */
export const deckViewpoints = (deck) => deck.steps.map((step) => ({ ...step }))

export { STYLE_IDS, textOn }
