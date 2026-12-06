// Node push-ins (2026-12-05): a presentation that stays on groups never shows a note up close, so its details are
// never read. After a group (a cluster, a branch) the camera steps into its key notes one at a time, each with its
// detail beside it, then pulls back to the next group. Pure and deterministic: the server runs it on the AI's art
// direction (and on Slatebox's own when the AI could not plan) and the presenter on the deck it shows at once.
//   A push-in is a direction step { layout: 'focus', nodeIds: [one note], detailLine }. composeDeck frames the note
//   and its detail line (a real note of the slate, placed with it, shown on that step) at PUSH_IN_FILL, so the note's
//   words read large; a deck with push-ins says so (pushIns: true), which is what the composer's other push-in rules
//   key on (a dive's fine print only on its own deep step), so a direction without it (a course) composes as before.
import { cleanCaption, deckRecord, localDirection, normalizeDirection, repeatsNote, slateGraph } from './presentationCompose.mjs'
import { roomDrawingKey } from '../../../api/common/rooms/layout.mjs'

/** The most push-ins a deck holds; a longer deck lets its lesser notes stay in their groups. */
export const MAX_PUSH_INS = 10
/** The most steps a deck with push-ins has between its title and its finale (groups and push-ins together). */
export const MAX_DECK_STEPS = 20
/** How much of the screen a push-in's note and its detail fill (camera fill): close, with room around it. */
export const PUSH_IN_FILL = 0.55
/** A phone frames a push-in edge to edge: the same note and detail fill its narrow screen. */
export const PUSH_IN_PHONE_FILL = 0.94
/** The longest detail line, in words. */
export const DETAIL_WORDS = 18
const PUSH_IN_DURATION = 3000

const firstLine = (text) => String(text || '').split('\n').map((line) => line.trim()).find(Boolean) || ''
const restLines = (text) => String(text || '').split('\n').map((line) => line.trim()).filter(Boolean).slice(1).join(' ')
const wordsOf = (text) => String(text || '').trim().split(/\s+/).filter(Boolean)
const clip = (text, n = 60) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text)

/** A detail line made safe: plain spacing, no all-caps placeholder runs, at most DETAIL_WORDS words; '' when it only repeats the note. */
export function cleanDetail(text, noteText = '') {
  const line = cleanCaption(typeof text === 'string' ? text : '', DETAIL_WORDS)
  if (wordsOf(line).length < 2) return ''
  if (noteText && repeatsNote(line, [noteText])) return ''
  return line
}

/**
 * A note's detail from the slate itself, when the AI gave none: the note's own further lines, else what grows from it
 * (a branch's notes, a flow's next steps), else where it sits (its group and the note before it). Specific to the
 * slate (its own words), never a placeholder. '' when the slate says nothing more about it.
 */
export function detailLineFor(id, graph) {
  const note = graph.notes.get(String(id))
  if (!note) return ''
  const own = cleanDetail(restLines(note.words), note.text)
  if (own) return own
  const kids = note.children.map((kid) => firstLine(graph.notes.get(kid)?.text)).filter(Boolean)
  if (kids.length) {
    const flowLead = kids.length === 1 ? 'Next' : 'Then'
    const lead = graph.root ? 'Under it' : flowLead
    const said = cleanDetail(`${lead}: ${kids.slice(0, 3).map((kid) => clip(kid, 48)).join(' · ')}${kids.length > 3 ? ` and ${kids.length - 3} more` : ''}`, note.text)
    if (said) return said
  }
  const parent = note.parent ? graph.notes.get(note.parent) : null
  if (parent?.text) {
    const siblings = parent.children
    const at = siblings.indexOf(note.id)
    const before = at > 0 ? firstLine(graph.notes.get(siblings[at - 1])?.text) : ''
    const next = at >= 0 && at < siblings.length - 1 ? firstLine(graph.notes.get(siblings[at + 1])?.text) : ''
    const parentText = clip(firstLine(parent.text), 48)
    // a branch's note: its branch and the note before (or after) it; a flow's: the step before it, and one beside it
    const around = [before && `after ${clip(before, 40)}`, !before && next && `then ${clip(next, 40)}`].find(Boolean)
    const beside = before || next ? `, alongside ${clip(before || next, 40)}` : ''
    const line = graph.root ? `Part of ${parentText}${around ? `, ${around}` : ''}` : `After ${parentText}${beside}`
    return cleanDetail(line, note.text)
  }
  return ''
}

/** How much a note has to show up close: its own further words, what grows from it, a branch of the root, its words. */
function weight(id, graph) {
  const note = graph.notes.get(id)
  return (restLines(note.words) ? 4 : 0) + (note.children.length ? 2 : 0) + (graph.root && note.parent === graph.root ? 2 : 0) + Math.min(8, wordsOf(note.text).length) / 4
}

/**
 * Whether a note has room for its detail right beside it on the slate (the composer places it there, clear of every
 * other note): 2 above or below it (a phone can frame the two stacked), 1 at its side, 0 none near. The slate's own
 * boxes, so the push-in stays close: a detail placed far off would make the camera pull back to show both.
 */
export function roomFor(id, graph) {
  const note = graph.notes.get(String(id))
  if (!note) return 0
  const U = graph.unit
  const b = note.box
  const w = Math.min(U * 9, Math.max(U * 4, b.width))
  const h = U * 1.3
  const others = graph.list.filter((other) => other.id !== note.id).map((other) => ({ x: other.box.x - U * 0.3, y: other.box.y - U * 0.3, width: other.box.width + U * 0.6, height: other.box.height + U * 0.6 }))
  const free = (box) => !others.some((o) => box.x < o.x + o.width && o.x < box.x + box.width && box.y < o.y + o.height && o.y < box.y + box.height)
  const cx = b.x + b.width / 2
  const cy = b.y + b.height / 2
  const gaps = [U * 0.3, U * 0.8, U * 1.3]
  if (gaps.some((gap) => free({ x: cx - w / 2, y: b.y + b.height + gap, width: w, height: h }) || free({ x: cx - w / 2, y: b.y - gap - h, width: w, height: h }))) return 2
  if (gaps.some((gap) => free({ x: b.x + b.width + gap, y: cy - h / 2, width: w, height: h }) || free({ x: b.x - gap - w, y: cy - h / 2, width: w, height: h }))) return 1
  return 0
}

const isOverview = (step) => step?.layout === 'overview'
const isFocus = (step) => step?.layout === 'focus'

/**
 * The direction with node push-ins: after each group step, its key notes one at a time (one or two per group, in the
 * group's order), each with its detail line (the AI's, else detailLineFor). Overviews are never back to back and the
 * last step before the finale is never one (the finale pulls back to the whole slate itself). A push-in the AI
 * planned is kept (its detail made safe, or the slate's own); one with no detail to give is dropped. The deck stays
 * within MAX_DECK_STEPS and MAX_PUSH_INS: when it would not fit, the groups that come first each get one, spread
 * evenly, so roughly every second or third stop is a push-in. → the direction, pushIns: true (null stays null).
 */
export function withPushIns(direction, layout) {
  if (!direction || !Array.isArray(direction.steps) || !direction.steps.length) return direction
  const graph = slateGraph(layout)
  const known = (id) => graph.notes.has(String(id))
  // The AI's own push-ins: one note each, with a detail.
  let steps = direction.steps.filter((step) => step && Array.isArray(step.nodeIds) && step.nodeIds.some(known)).map((step) => {
    if (!isFocus(step)) return step
    const id = String(step.nodeIds.find(known))
    const detailLine = cleanDetail(step.detailLine, graph.notes.get(id).text) || detailLineFor(id, graph)
    return detailLine ? { ...step, nodeIds: [id], detailLine } : null
  }).filter(Boolean)
  // Never two overviews running, and none right before the finale (keep the opening's).
  steps = steps.filter((step, i) => !(isOverview(step) && (isOverview(steps[i - 1]) || (i > 0 && i === steps.length - 1))))
  const pushed = new Set(steps.filter(isFocus).map((step) => step.nodeIds[0]))
  // The groups a push-in can follow, and their key notes (most to show first).
  const groups = []
  steps.forEach((step, i) => {
    if (isFocus(step) || isOverview(step) || step.lane || step.nodeIds.length < 2 || step.nodeIds.some((id) => roomDrawingKey(id))) return
    if (isFocus(steps[i + 1])) return
    const keys = step.nodeIds.map(String).filter((id) => known(id) && id !== graph.root && graph.notes.get(id).text && !pushed.has(id))
      .map((id, order) => ({ id, order, room: roomFor(id, graph), score: weight(id, graph) }))
      // a note with room for its detail beside it (stacked best: a phone frames both), then the most to show
      .sort((a, b) => b.room - a.room || b.score - a.score || a.order - b.order)
    if (keys.length) groups.push({ at: i, keys, take: [] })
  })
  const existing = steps.filter(isFocus).length
  let budget = Math.max(0, Math.min(MAX_PUSH_INS - existing, MAX_DECK_STEPS - steps.length))
  // First one push-in per group (spread evenly when not every group fits), then a second where a group has three or
  // more notes, in order, while the budget lasts.
  const order = groups.length <= budget ? groups : Array.from({ length: budget }, (_, k) => groups[Math.floor((k * groups.length) / budget)])
  const taken = new Set()
  // A note the slate says nothing more about is passed over; another of the group may have more.
  const give = (group) => {
    if (budget <= 0) return
    group.keys.some((key) => {
      if (taken.has(key.id)) return false
      taken.add(key.id)
      const detailLine = detailLineFor(key.id, graph)
      if (!detailLine) return false
      group.take.push({ ...key, detailLine })
      budget -= 1
      return true
    })
  }
  order.forEach(give)
  groups.filter((group) => group.take.length && group.keys.length >= 3).forEach(give)
  // Each push-in names the group's other notes as alternates (with their details): the composer pushes into the first
  // that has room for its detail right beside it on the styled slate.
  const alternatesOf = (group, key) => group.keys.filter((other) => other.id !== key.id)
    .map((other) => ({ id: other.id, detailLine: detailLineFor(other.id, graph) })).filter((other) => other.detailLine).slice(0, 4)
  const out = []
  steps.forEach((step, i) => {
    out.push(step)
    const group = groups.find((g) => g.at === i)
    if (!group) return
    ;[...group.take].sort((a, b) => a.order - b.order).forEach((key) => {
      const alternates = alternatesOf(group, key)
      out.push({ layout: 'focus', nodeIds: [key.id], kicker: '', caption: '', detailLine: key.detailLine, ...(alternates.length ? { alternates } : {}), duration: PUSH_IN_DURATION })
    })
  })
  return { ...direction, pushIns: true, steps: out }
}

/**
 * What a presentation saves, with push-ins (compose's deckRecord): the AI's direction, else Slatebox's own for the slate
 * (`direction` null), with its key notes pushed into. Present and presentations.create plan with it; a course's tour
 * and a library deck keep deckRecord, so they compose as they always did.
 */
export function pushInDeckRecord({ layout, direction = null, style = null, name = '', scenes = [] }) {
  const base = direction ? normalizeDirection(direction, layout, { name }) : localDirection(layout, { name, scenes })
  return deckRecord({ layout, direction: withPushIns(base, layout), style, name, scenes })
}
