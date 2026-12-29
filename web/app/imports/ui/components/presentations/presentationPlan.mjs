// A presentation plan: an overview of the whole slate, then segments that each frame a group of
// related notes, then a closing overview. Pure, shared by the presenter (the local plan it
// shows at once) and the server (the AI's plan, checked before it is saved).
import { layoutNotes, rotatedBounds } from './presentationFraming.mjs'
import { isQuestionNote } from '../../../api/common/learn/question-note.mjs'
import { presentationNodeParts } from './presentationRuntime.mjs'
import { pollPart, roomDrawingKey } from '../../../api/common/rooms/layout.mjs'
import { QUALITY_BAR, layoutKeyOf, presentationQuality } from '../../../api/common/presentation-quality.mjs'
import { STYLES, STYLE_IDS, cleanStyleRef } from './presentationStyles.mjs'
import { liftField, stepFields } from '../../../api/common/presentation-lift.mjs'
import { changedByHand, ownSteps, stepNotes } from '../../../api/common/kept-steps.mjs'

/**
 * Decks planned by this planner. An older deck is planned again: one note per step (1), an AI
 * plan whose workshop lanes were placed and named as the AI liked (2), or a deck with no style and
 * no art direction, played as grey notes under one caption bar (3), or a deck that never comes close to a note (4:
 * no node push-ins, presentationPushIns.mjs).
 */
export const PLAN_VERSION = 5

/** The most notes one segment frames; a larger group is split into its branches. */
export const MAX_SEGMENT = 6

/**
 * The most segments a presentation has between its overviews. A slate with more groups than
 * this (a very large one) has neighbouring groups, in reading order, shown together.
 */
export const MAX_PLAN_SEGMENTS = 24

const MIN_DURATION = 1500
const MAX_DURATION = 10000

function coveredBox(note) {
  const bbox = note?.metrics?.bbox
  if (!bbox || ![bbox.x, bbox.y, bbox.width, bbox.height].every(Number.isFinite)) return { x: 0, y: 0, width: 0, height: 0 }
  return rotatedBounds(bbox, Number(note.metrics.rotation) || 0)
}

function median(values) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

const gapBetween = (a, b) => {
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width))
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height))
  return Math.hypot(dx, dy)
}

const unionBox = (boxes) => {
  const minX = Math.min(...boxes.map((box) => box.x))
  const minY = Math.min(...boxes.map((box) => box.y))
  return {
    x: minX, y: minY,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - minX,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - minY,
  }
}

/** Order boxes as a page is read: rows from the top, each row from the left. */
function readingOrder(items, boxOf) {
  const byTop = [...items].sort((a, b) => boxOf(a).y - boxOf(b).y || boxOf(a).x - boxOf(b).x)
  const rows = []
  byTop.forEach((item) => {
    const box = boxOf(item)
    const row = rows.at(-1)
    // Same row when it starts above the middle of the row's first item.
    if (row && box.y < row.top + row.height / 2) row.items.push(item)
    else rows.push({ top: box.y, height: Math.max(box.height, 1), items: [item] })
  })
  return rows.flatMap((row) => row.items.sort((a, b) => boxOf(a).x - boxOf(b).x))
}

/**
 * The slate's notes as a graph: connections (the layout's parent → child pairs) and nearness
 * (notes closer to each other than a typical note's size). `near` holds both, found once with a
 * sweep along x, so grouping a large slate stays quick.
 */
function noteGraph(layout, include) {
  const notes = new Map()
  const edges = new Map()
  const children = new Set()
  const link = (a, b) => {
    children.add(b)
    if (!edges.has(a)) edges.set(a, new Set())
    if (!edges.has(b)) edges.set(b, new Set())
    edges.get(a).add(b)
    edges.get(b).add(a)
  }
  // Walked with a stack, not recursion: a long chain of notes is a deep tree.
  const stack = [...(layout?.nodes || [])].reverse().map((node) => ({ node, parent: null }))
  const seen = new Set()
  while (stack.length) {
    const { node, parent } = stack.pop()
    if (node?.nodeId == null) continue
    const id = String(node.nodeId)
    if (include(id)) {
      if (!notes.has(id)) notes.set(id, { id, box: coveredBox(node), text: String(node.description || '').trim() })
      if (parent && include(parent) && parent !== id) link(parent, id)
    }
    if (seen.has(node)) continue
    seen.add(node)
    const kids = node.childrenNodes || []
    for (let i = kids.length - 1; i >= 0; i -= 1) stack.push({ node: kids[i], parent: id })
  }
  const distance = Math.min(400, Math.max(40, median([...notes.values()].map(({ box }) => Math.max(box.width, box.height)))))
  const near = new Map([...notes.keys()].map((id) => [id, new Set(edges.get(id) || [])]))
  const byX = [...notes.values()].sort((a, b) => a.box.x - b.box.x)
  for (let i = 0; i < byX.length; i += 1) {
    const a = byX[i]
    const right = a.box.x + a.box.width
    for (let j = i + 1; j < byX.length && byX[j].box.x - right <= distance; j += 1) {
      const b = byX[j]
      if (gapBetween(a.box, b.box) <= distance) {
        near.get(a.id).add(b.id)
        near.get(b.id).add(a.id)
      }
    }
  }
  return { notes, edges, children, near, distance }
}

function components(ids, connected) {
  const left = new Set(ids)
  const out = []
  for (const start of ids) {
    if (!left.has(start)) continue
    left.delete(start)
    const group = [start]
    for (let i = 0; i < group.length; i += 1) {
      connected(group[i]).forEach((next) => {
        if (left.has(next)) {
          left.delete(next)
          group.push(next)
        }
      })
    }
    out.push(group)
  }
  return out
}

/**
 * A group larger than `max`: the note most connected, with its connected neighbours; then what
 * is left, branch by branch (connected or near). A wall of unconnected notes goes in rows.
 */
function splitGroup(group, graph, max = MAX_SEGMENT) {
  const boxOf = (id) => graph.notes.get(id).box
  const out = []
  const work = [group]
  while (work.length) {
    const current = work.pop()
    if (current.length <= max) {
      out.push(current)
      continue
    }
    const inGroup = new Set(current)
    const linked = (id) => [...(graph.edges.get(id) || [])].filter((other) => inGroup.has(other))
    let hub = current[0]
    let most = -1
    current.forEach((id) => {
      const count = linked(id).length
      if (count > most) {
        most = count
        hub = id
      }
    })
    if (!most) {
      const ordered = readingOrder(current, boxOf)
      for (let i = 0; i < ordered.length; i += max) out.push(ordered.slice(i, i + max))
      continue
    }
    const first = [hub, ...readingOrder(linked(hub), boxOf)].slice(0, max)
    out.push(first)
    const taken = new Set(first)
    const rest = current.filter((id) => !taken.has(id))
    const restSet = new Set(rest)
    work.push(...components(rest, (id) => [...graph.near.get(id)].filter((other) => restSet.has(other))))
  }
  return out
}

/**
 * A room drawing (rooms/layout.mjs roomDrawingKey: an Ask the room card with its results area and the bars revealed
 * into it, a join card, a questions list) as one note of the graph, so grouping never cuts it into rows: its box is
 * the drawing's, its neighbours all of its notes'. `members`: the stand-in id → the drawing's ids, read as a page.
 */
function wholeDrawings(graph) {
  const byKey = new Map()
  graph.notes.forEach((_, id) => {
    const key = roomDrawingKey(id)
    if (key) byKey.set(key, [...(byKey.get(key) || []), id])
  })
  const members = new Map()
  const standIn = new Map()
  byKey.forEach((ids) => {
    if (ids.length < 2) return
    // (a poll begins with its question, not with the empty panel under it)
    const ordered = readingOrder(ids, (id) => graph.notes.get(id).box).sort((a, b) => Number(pollPart(a) === 'panel') - Number(pollPart(b) === 'panel'))
    members.set(ordered[0], ordered)
    ordered.forEach((id) => standIn.set(id, ordered[0]))
  })
  if (!members.size) return { graph, members }
  const as = (id) => standIn.get(id) ?? id
  const merged = (map) => {
    const out = new Map()
    map.forEach((set, id) => {
      const into = out.get(as(id)) || new Set()
      set.forEach((other) => { if (as(other) !== as(id)) into.add(as(other)) })
      out.set(as(id), into)
    })
    return out
  }
  const notes = new Map()
  graph.notes.forEach((note, id) => {
    if (as(id) !== id) return
    const group = members.get(id)
    notes.set(id, group ? { ...note, box: unionBox(group.map((m) => graph.notes.get(m).box)) } : note)
  })
  return {
    graph: { ...graph, notes, edges: merged(graph.edges), near: merged(graph.near), children: new Set([...graph.children].map(as)) },
    members,
  }
}

/**
 * The slate's notes in groups that belong together: notes joined by connections or close to each
 * other, a large group split into its hub (with its neighbours) and its branches. Groups come in
 * reading order. `exclude`: notes presented elsewhere (a workshop's lanes); `only`: group just
 * these notes; `max`: the most notes in one group.
 */
export function groupNotes(layout, { exclude = new Set(), only = null, max = MAX_SEGMENT } = {}) {
  const include = (id) => !exclude.has(id) && (!only || only.has(id))
  const { graph, members } = wholeDrawings(noteGraph(layout, include))
  const ids = [...graph.notes.keys()]
  const boxOf = (id) => graph.notes.get(id).box
  const groups = components(ids, (id) => graph.near.get(id))
    .flatMap((group) => splitGroup(group, graph, max))
    .map((group) => readingOrder(group, boxOf))
  return readingOrder(groups, (group) => unionBox(group.map(boxOf)))
    .map((group) => group.flatMap((id) => members.get(id) || [id]))
}

/** At most `cap` groups: groups next to each other in reading order are joined until it fits. */
function capGroups(groups, cap = MAX_PLAN_SEGMENTS) {
  if (groups.length <= cap) return groups
  const size = Math.ceil(groups.length / cap)
  const out = []
  for (let i = 0; i < groups.length; i += size) out.push(groups.slice(i, i + size).flat())
  return out
}

/** The groups the AI is offered as a starting point. */
export const planHints = (layout, options) => capGroups(groupNotes(layout, options))

const firstLine = (text) => String(text || '').split('\n').map((line) => line.trim()).find(Boolean) || ''
const shorten = (text, length = 80) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text)
/** What a step frames, as a key: its notes, in any order. */
export const targetsKey = (ids) => [...new Set([ids ?? []].flat().filter((id) => id != null).map(String))].sort().join('\u0001')

/** The longest line of a note a talk uses as a heading, in letters. */
export const HEADING_LETTERS = 80
// Words whose dot ends no sentence, in English and German (one-letter ones, initials and numbers go without saying).
const SHORTENED = new Set(('dr mr mrs ms mx prof st sr jr rev gen sen rep gov capt lt sgt mt ft vs etc eg ie cf no nos vol fig ch sec pp ed al approx est dept inc ltd co corp llc bros ave blvd rd hwy apt tel ext '
  + 'jan feb mar apr jun jul aug sep sept oct nov dec mon tue tues wed thu thur thurs fri sat sun '
  + 'nr str ca bzw usw usf evtl ggf inkl exkl zzgl max min mio mrd hr fr okt dez abb bd vgl sog').split(' '))
/** Whether `line` ends a sentence or a clause with the mark at `index`: not the dot of "Dr.", "J.", "U.S." or "3.", nor the comma of "May 5, 2027". */
function endsThere(line, index) {
  const before = line.slice(0, index)
  if (line[index] === ',') return !(/\d$/.test(before) && /^,\s+\d/.test(line.slice(index)))
  if (line[index] !== '.') return true
  const word = before.match(/[\p{L}\p{N}.]+$/u)?.[0] ?? ''
  return !(/^(?:\p{L}\.)*\p{L}$/u.test(word) || /^\d[\d.]*$/.test(word) || SHORTENED.has(word.toLowerCase()))
}
/**
 * A note's words as a heading: its first line as it stands, or, longer than `n` letters, that line up to where its first
 * sentence or clause ends with something said: three words, or twelve letters ("Fundraising:" alone will do, "In May,"
 * and "Unfortunately," only open a sentence). '' when there is no such place: the note says it itself. Never cut to a
 * short form nobody wrote.
 */
export function headingOf(text, n = HEADING_LETTERS) {
  const line = firstLine(text)
  if (line.length <= n) return line
  for (const { index } of line.matchAll(/[.!?;:,](?=\s)|\s[–—-]\s/g)) {
    const clause = line.slice(0, index).trim(), count = clause.split(/\s+/).length, letters = clause.match(/\p{L}/gu)?.length ?? 0
    if (clause.length > n) return ''
    if (!endsThere(line, index)) continue
    if (count >= 3 || (count === 2 && letters >= 12) || (count === 1 && letters >= 11 && line[index] !== ',')) return clause
  }
  return ''
}

/**
 * A segment's narrative: the leading note's own words (the top of its branch, the one with the most connections), else
 * the first of its notes that makes a heading. '' when none does: a talk adds no words.
 */
function groupNarrative(group, graph) {
  const linked = (id) => (graph.edges.get(id)?.size || 0)
  const tops = group.filter((id) => !graph.children.has(id))
  const lead = [...(tops.length ? tops : group)].sort((a, b) => linked(b) - linked(a))[0]
  return [lead, ...group].map((id) => headingOf(graph.notes.get(id)?.text)).find(Boolean) || ''
}

// The overviews add no words: the first says the slate's name, the last says nothing.
const overviewNarrative = (name) => String(name || '').trim()

const segmentDuration = (count) => Math.min(6000, 2600 + count * 400)

/**
 * A slate of at most this many notes can be presented locally. The AI is not asked (see planWithAI) and the presenter shows no planning.
 */
export const TRIVIAL_NOTES = 2

/** Whether the local plan needs no model call. */
export const isTrivialLayout = (layout) => layoutNotes(layout).size <= TRIVIAL_NOTES

/**
 * The groups a plan's segments show: the notes' groups, and when the slate (its notes outside
 * the lanes) is one group, its branches, so a plan of three notes or more always has segments
 * and none of them is the whole slate again.
 */
function segmentGroups(layout, { exclude = new Set(), only = null, lanes = 0 } = {}) {
  const groups = groupNotes(layout, { exclude, only })
  if (lanes || groups.length !== 1 || groups[0].length < 3) return groups
  return groupNotes(layout, { exclude, only, max: Math.min(3, groups[0].length - 1) })
}

/**
 * The local plan (see buildFallbackPresentation): overview, the workshop's lanes (scenes), the
 * groups of the other notes, closing overview. One note needs only the overview.
 */
export function localPlan(layout, name, { scenes = [] } = {}) {
  const notes = layoutNotes(layout)
  const all = [...notes.keys()]
  if (!all.length) return []
  const lanes = scenes
    .filter((scene) => notes.has(String(scene.nodeIds?.[0])))
    .map((scene) => ({
      nodeIds: scene.nodeIds.map(String).filter((id) => notes.has(id)),
      narrative: scene.narrative,
      duration: 3000,
    }))
  const exclude = new Set(lanes.flatMap((lane) => lane.nodeIds.flatMap(presentationNodeParts)))
  const graph = noteGraph(layout, (id) => !exclude.has(id))
  const overview = { nodeIds: all, narrative: overviewNarrative(name), duration: 3500 }
  if (all.length === 1) return [overview]
  // Small slates still have a sequence. Keep connected pairs in parent-first
  // order and loose notes in reading order. Preserve an indivisible room card.
  if (all.length === 2 && !lanes.length && !all.some(id => roomDrawingKey(id))) {
    const ordered = graph.children.size ? [...all].sort((a, b) => Number(graph.children.has(a)) - Number(graph.children.has(b)))
      : readingOrder(all, id => graph.notes.get(id).box)
    return [overview, ...ordered.map(id => ({
      nodeIds: [id], narrative: shorten(firstLine(graph.notes.get(id).text), 200), duration: 3000,
    })), { nodeIds: all, narrative: '', duration: 3000 }]
  }
  const groups = capGroups(segmentGroups(layout, { exclude, lanes: lanes.length }), Math.max(1, MAX_PLAN_SEGMENTS - lanes.length))
  return [
    overview,
    ...lanes,
    ...groups.map((group) => ({ nodeIds: group, narrative: groupNarrative(group, graph), duration: segmentDuration(group.length) })),
    { nodeIds: all, narrative: '', duration: 3000 },
  ]
}

const clampDuration = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.round(Math.min(MAX_DURATION, Math.max(MIN_DURATION, number))) : 3000
}

/**
 * The AI's plan, made safe to play and save: notes that are not on the slate and repeated notes
 * are dropped, a viewpoint left empty goes, an overview opens and closes it, and notes the AI
 * left out are added as groups before the close. A well-formed plan comes back as it was.
 * Returns { name, description, viewpoints }.
 */
export function normalizePresentationPlan(plan, layout, { name = '', scenes = [] } = {}) {
  const notes = layoutNotes(layout)
  const all = [...notes.keys()]
  const fieldsOf = stepFields(plan?.viewpoints)
  let viewpoints = (Array.isArray(plan?.viewpoints) ? plan.viewpoints : [])
    .map((viewpoint) => {
      const raw = [viewpoint?.nodeIds ?? []].flat()
      return {
        nodeIds: [...new Set(raw.map(String))].filter((id) => notes.has(id)),
        narrative: shorten(String(viewpoint?.narrative ?? '').trim(), 200),
        duration: clampDuration(viewpoint?.duration),
        ...fieldsOf(viewpoint),
      }
    })
    .filter((viewpoint) => viewpoint.nodeIds.length)
  const out = { name: String(plan?.name || '').trim(), description: String(plan?.description || '').trim() }
  if (!all.length) return { ...out, viewpoints: [] }
  const isOverview = (viewpoint) => viewpoint && all.every((id) => viewpoint.nodeIds.includes(id))
  if (all.length === 2) {
    const sequence = localPlan(layout, name, { scenes })
    return { ...out, viewpoints: sequence.map(step => {
      const supplied = viewpoints.find(v => targetsKey(v.nodeIds) === targetsKey(step.nodeIds))
      return { ...(supplied?.narrative ? { ...step, narrative: supplied.narrative, duration: supplied.duration } : step), ...liftField(supplied) }
    }) }
  }
  if (all.length === 1) {
    return { ...out, viewpoints: [{ nodeIds: all, narrative: viewpoints[0]?.narrative || overviewNarrative(name), duration: viewpoints[0]?.duration || 3500, ...liftField(viewpoints[0]) }] }
  }
  const opened = isOverview(viewpoints[0]) ? viewpoints.shift() : null
  const closed = viewpoints.length && isOverview(viewpoints.at(-1)) ? viewpoints.pop() : null
  // The overviews show every note; an overview the AI gave no words says what the local plan says.
  const opening = { nodeIds: all, duration: 3500, ...opened, narrative: opened?.narrative || overviewNarrative(name) }
  const closing = { nodeIds: all, duration: 3000, ...closed, narrative: closed?.narrative || '' }
  const laneIds = new Set(scenes.map((scene) => String(scene.nodeIds?.[0])))
  // A workshop's lanes are its segments: one per lane, in the authored order, right after the
  // opening, then the segments of the other notes.
  // A viewpoint of the whole slate between the overviews is not a segment.
  viewpoints = viewpoints.filter((viewpoint) => !isOverview(viewpoint))
  if (scenes.length) viewpoints = laneSegments(viewpoints, scenes, notes)
  // A segment that frames the very notes an earlier one framed (the AI named a note twice, or a note it showed beside a
  // lane is left on its own once the lane is its own step) is the same step again: the first is kept.
  const framed = new Set()
  viewpoints = viewpoints.filter((viewpoint) => {
    const key = targetsKey(viewpoint.nodeIds)
    if (framed.has(key)) return false
    framed.add(key)
    return true
  })
  const isLane = (viewpoint) => viewpoint.nodeIds.some((id) => laneIds.has(id))
  const segments = viewpoints.filter((viewpoint) => !isLane(viewpoint))
  const singles = segments.filter((viewpoint) => viewpoint.nodeIds.length === 1).length
  if (segments.length > MAX_PLAN_SEGMENTS || (segments.length >= 3 && singles * 2 > segments.length)) {
    // One note per step (or more steps than a presentation holds): the notes are shown in the
    // groups they belong to, in the AI's order and with the AI's words.
    viewpoints = regroup(viewpoints, layout, { isLane, scenes, cap: Math.max(1, MAX_PLAN_SEGMENTS - (viewpoints.length - segments.length)) })
  }
  const covered = new Set(viewpoints.flatMap((viewpoint) => viewpoint.nodeIds))
  // A lane the AI framed brings its column, caption, picture and cards.
  scenes.forEach((scene) => {
    if (covered.has(String(scene.nodeIds?.[0]))) scene.nodeIds.forEach((id) => presentationNodeParts(id).forEach((part) => covered.add(String(part))))
  })
  const missing = new Set(all.filter((id) => !covered.has(id)))
  const graph = noteGraph(layout, (id) => missing.has(id))
  // Notes the AI left out are shown in their groups. A plan the AI gave no segment at all (only
  // overviews) gets the local plan's segments: a plan never goes from overview to overview.
  const groups = viewpoints.length ? groupNotes(layout, { only: missing }) : segmentGroups(layout, { only: missing })
  const added = missing.size ? capGroups(groups, Math.max(1, MAX_PLAN_SEGMENTS - viewpoints.length)).map((group) => ({
    nodeIds: group, narrative: groupNarrative(group, graph), duration: segmentDuration(group.length),
  })) : []
  return { ...out, viewpoints: [opening, ...viewpoints, ...added, closing] }
}

/**
 * What the AI said about a lane, after the lane's own words: its name and outcome are not said
 * twice. → '' when it said nothing more.
 */
function laneWords(scene, words) {
  const said = String(words || '').trim()
  if (!said) return ''
  const label = String(scene.label ?? '').trim()
  const own = String(scene.narrative ?? label).trim()
  const lower = said.toLowerCase()
  if (own && own.toLowerCase().includes(lower)) return ''
  let rest = said
  for (const lead of [own, label]) {
    if (lead && lower.startsWith(lead.toLowerCase())) {
      rest = said.slice(lead.length)
      break
    }
  }
  return rest.replace(/^[\s—–:·,.-]+/, '').trim()
}

/**
 * The lane's narrative: its name (and outcome), then the AI's words for it. A lane's viewpoint
 * always starts with the lane's name, so viewers know where they are.
 */
function laneNarrative(scene, words) {
  const own = String(scene.narrative ?? scene.label ?? '').trim()
  const more = laneWords(scene, words)
  if (!more) return own
  const outcome = own !== String(scene.label ?? '').trim()
  const joined = outcome ? `${own}${/[.!?]$/.test(own) ? '' : '.'} ${more[0].toUpperCase()}${more.slice(1)}` : `${own} — ${more}`
  return shorten(joined, 200)
}

/**
 * The AI's viewpoints with a workshop's lanes as segments: one viewpoint per drawn lane (the lane,
 * its picture and its cards), in the authored order, each named by its lane with the AI's words
 * for it (from the first viewpoint that framed that lane alone) and its duration. Then the AI's
 * other viewpoints, without the lanes' notes; one left with no note goes.
 */
function laneSegments(viewpoints, scenes, notes) {
  const drawn = scenes.filter((scene) => notes.has(String(scene.nodeIds?.[0])))
  const laneIds = new Set(drawn.map((scene) => String(scene.nodeIds[0])))
  const own = new Map()
  viewpoints.forEach((viewpoint) => {
    const lanes = viewpoint.nodeIds.filter((id) => laneIds.has(id))
    if (lanes.length === 1 && !own.has(lanes[0])) own.set(lanes[0], viewpoint)
  })
  const lanes = drawn.map((scene) => {
    const said = own.get(String(scene.nodeIds[0]))
    return {
      nodeIds: scene.nodeIds.map(String).filter((id) => notes.has(id)),
      narrative: laneNarrative(scene, said?.narrative),
      duration: said?.duration ?? 3000,
    }
  })
  const lanePart = new Set(drawn.flatMap((scene) => scene.nodeIds.flatMap(presentationNodeParts).map(String)))
  const rest = viewpoints
    .map((viewpoint) => ({ ...viewpoint, nodeIds: viewpoint.nodeIds.filter((id) => !lanePart.has(id)) }))
    .filter((viewpoint) => viewpoint.nodeIds.length)
  return [...lanes, ...rest]
}

/**
 * The AI's steps replaced by the local groups of the same notes: each group where the AI first
 * showed one of its notes, with the narrative the AI gave there. Lanes stay as the AI placed them.
 */
function regroup(viewpoints, layout, { isLane, scenes, cap }) {
  const lanes = viewpoints.filter(isLane)
  const exclude = new Set(lanes.flatMap((viewpoint) => viewpoint.nodeIds.flatMap(presentationNodeParts).map(String)))
  scenes.forEach((scene) => {
    if (lanes.some((viewpoint) => viewpoint.nodeIds.includes(String(scene.nodeIds?.[0])))) scene.nodeIds.forEach((id) => presentationNodeParts(id).forEach((part) => exclude.add(String(part))))
  })
  const shown = new Set(viewpoints.filter((viewpoint) => !isLane(viewpoint)).flatMap((viewpoint) => viewpoint.nodeIds))
  const only = new Set([...shown].filter((id) => !exclude.has(id)))
  const firstSeen = new Map()
  viewpoints.forEach((viewpoint, index) => viewpoint.nodeIds.forEach((id) => { if (!firstSeen.has(id)) firstSeen.set(id, index) }))
  const at = (group) => Math.min(...group.map((id) => firstSeen.get(id) ?? Infinity))
  const groups = capGroups(groupNotes(layout, { only }).sort((a, b) => at(a) - at(b)), cap)
  const graph = noteGraph(layout, (id) => only.has(id))
  const used = new Set()
  const segments = groups.map((group) => {
    const index = at(group)
    const words = Number.isFinite(index) && !used.has(index) ? viewpoints[index].narrative : ''
    if (words) used.add(index)
    return { nodeIds: group, narrative: words || groupNarrative(group, graph), duration: segmentDuration(group.length), at: index }
  })
  // Lanes keep their places among the segments.
  return [...lanes.map((viewpoint) => ({ ...viewpoint, at: viewpoints.indexOf(viewpoint) })), ...segments]
    .sort((a, b) => a.at - b.at)
    .map(({ at: _at, ...viewpoint }) => viewpoint)
}

export { changedByHand }

/** Every note a deck shows (a lane brings its column, caption and picture). */
const deckNotes = (deck) => new Set((deck?.viewpoints || []).flatMap((viewpoint) => (viewpoint?.nodeIds || []).flatMap(presentationNodeParts).map(String)))

/**
 * Whether the slate moved on from a deck: it has notes the deck never shows, or most of the
 * deck's notes are gone. `drawn`: the layout with a worn style's notes, which an older deck may show too.
 */
export function slateMovedOn(deck, layout, drawn = null) {
  const now = layoutNotes(layout)
  if (!now.size) return false
  const shown = deckNotes(deck)
  if ([...now.keys()].some((id) => !shown.has(id))) return true
  const there = drawn ? layoutNotes(drawn) : now
  const kept = [...shown].filter((id) => now.has(id) || there.has(id)).length
  return kept * 2 < shown.size
}

/**
 * The slate as a plan sees it, as a short key: its notes, their words, their connections and
 * where they are (to 10 units, so drawing the same slate again gives the same key). A plan is
 * kept for the slate it was made for: Present on an unchanged slate opens it at once.
 */
export function planKey(layout) {
  const parts = []
  const visit = (nodes, parent) => (nodes || []).forEach((node) => {
    if (node?.nodeId == null) return
    const box = node.metrics?.bbox || {}
    parts.push([String(node.nodeId), parent, String(node.description || ''), ...[box.x, box.y, box.width, box.height].map((value) => Math.round((Number(value) || 0) / 10)), Math.round(Number(node.metrics?.rotation) || 0)].join('\u0001'))
    visit(node.childrenNodes, String(node.nodeId))
  })
  visit(layout?.nodes, '')
  // A 47-bit polynomial hash (exact in a double): a key, not a secret.
  const text = parts.sort().join('\u0002')
  const hash = Array.from(text).reduce((value, char) => (value * 33 + char.codePointAt(0)) % 2 ** 47, 5381)
  return `${hash.toString(36)}.${parts.length}`
}

/** Every note of a layout by id: under which note, its words, its box and turn, from the notes' own corner (a style's art moves the corner a browser measures from). */
function notesFromCorner(layout) {
  const notes = new Map()
  const visit = (nodes, parent) => (nodes || []).forEach((node) => {
    if (node?.nodeId == null) return
    const box = node.metrics?.bbox || {}
    notes.set(String(node.nodeId), { parent, words: String(node.description || ''), at: [box.x, box.y, box.width, box.height, node.metrics?.rotation].map((value) => Number(value) || 0) })
    visit(node.childrenNodes, String(node.nodeId))
  })
  visit(layout?.nodes, '')
  const corner = [0, 1].map((axis) => [...notes.values()].reduce((least, { at }) => Math.min(least, at[axis]), Infinity))
  notes.forEach((one) => corner.forEach((from, axis) => { one.at[axis] -= from }))
  return notes
}

/** Whether two layouts hold the same notes: their words, connections and places (within SAME_PLACE units). */
const SAME_PLACE = 5
function sameNotes(one, other) {
  const [a, b] = [notesFromCorner(one), notesFromCorner(other)]
  return a.size === b.size && a.size > 0 && [...a].every(([id, note]) => {
    const now = b.get(id)
    return now && now.parent === note.parent && now.words === note.words && now.at.every((value, i) => Math.abs(value - note.at[i]) <= SAME_PLACE)
  })
}

/** The layout a deck was planned on, as it is kept (text or not). */
function keptLayout(deck) {
  const was = deck.presentationData
  if (typeof was !== 'string') return was ?? null
  try { return JSON.parse(was) } catch { return null }
}
/**
 * Whether the slate of a library copy is still the one its presentation was published with: the same notes with the same words, near
 * where they were. The kept layout was measured where it was published, on the server for our own, so a line of words may be a little
 * longer or shorter here and a connection told another way; none of that is a change.
 */
const NEAR_PLACE = 40
function asPublished(deck, layout) {
  const [a, b] = [notesFromCorner(keptLayout(deck)), notesFromCorner(layout)], words = (note) => note.words.replace(/\s+/g, ' ').trim()
  return a.size === b.size && a.size > 0 && [...a].every(([id, note]) => { const now = b.get(id); return now && words(now) === words(note) && [0, 1].every((axis) => Math.abs(now.at[axis] - note.at[axis]) <= NEAR_PLACE) })
}

/**
 * Whether a deck's plan was made for this slate. `drawn` is there for a slate that wears a style: its layout with the
 * style's notes counted, as plans were kept by before those were left out (such a plan still counts). A plan made
 * before the style was worn is the same slate when the person's own notes are (its kept layout says).
 */
export function plannedFor(deck, layout, drawn) {
  if (deck.layoutKey === planKey(layout)) return true
  if (!drawn) return false
  if (deck.layoutKey === planKey(drawn)) return true
  return sameNotes(keptLayout(deck), layout)
}

// Earlier library posters came with a single whole-page framing. Rebuild
// that placeholder from the live slate without replacing an authored deck.
export function isPagePlaceholder(deck) {
  return Boolean(deck?.libraryCopy && !deck.isPublished && !changedByHand(deck) &&
    !deck.direction && !deck.deck && deck.framings?.length === 1 && deck.framings[0]?.id === 'page' &&
    deck.viewpoints?.length === 1 && !deck.framings[0].groupId)
}

/** Whether this deck opens as it is, whatever became of its slate: published, a copy of a library presentation, or changed by hand. */
export const keptAsIs = (deck) => Boolean(deck?.viewpoints?.length && !deck.automatic && (deck.isPublished || deck.libraryCopy || changedByHand(deck)))

/**
 * Whether Present plans this deck (the person's latest) again: a missing deck, an automatic one
 * (made while the AI was unavailable), one from the old one-note-per-step planner and a current
 * plan the slate has moved on from (`layout`: the slate as it is drawn now) are; a published deck,
 * one a person edited and a copy of a library presentation (libraryCopy: the deck as it was
 * published, with its look) are kept (completeDeck brings them up to date when they are played).
 * options.prompts: the presentation prompts' versions the server plans with now (promptsKey).
 * options.drawn: the layout with a worn style's notes, when the slate wears one (plannedFor).
 */
export function needsPlan(deck, layout = null, { prompts, drawn = null } = {}) {
  if (!deck?.viewpoints?.length) return true
  if (deck.automatic) return true
  if (keptAsIs(deck)) return false
  if (deck.planVersion !== PLAN_VERSION) return true
  // a plan made with other planning instructions (a prompt published or rolled back since): the
  // server passes the versions it plans with now ('' while every one is built in)
  if (prompts !== undefined && (deck.promptsKey || '') !== prompts) return true
  // A plan made for this very slate is kept; the slate changed since, it is planned again.
  if (deck.layoutKey && layout) return !plannedFor(deck, layout, drawn)
  return Boolean(layout) && slateMovedOn(deck, layout, drawn)
}

/**
 * Whether the slate has changed since a kept deck was planned: what the Refine wand's "your slate has changed" glow
 * says (PresentSlate.jsx). A deck Present plans again on its own (needsPlan) is never behind: it was just made from
 * the slate as it is. A kept deck (published, edited by hand, a library copy) is behind when the slate's plan key moved
 * on from the one it was planned for (`layout`: the slate as Present measured it now); a deck saved without a key, by
 * the notes it shows (slateMovedOn). A library copy says by the layout it was published with.
 */
export function deckBehindSlate(deck, layout, { drawn = null } = {}) {
  if (!deck?.viewpoints?.length || !layout) return false
  if (deck.libraryCopy && keptLayout(deck)?.nodes?.length) return !asPublished(deck, layout) && !(deck.layoutKey && plannedFor(deck, layout, drawn))
  if (deck.layoutKey) return !plannedFor(deck, layout, drawn)
  return slateMovedOn(deck, layout, drawn)
}

/**
 * The glow the Refine wand shows. `analyzed`: what Present's own plan call said of the deck it opened with
 * (deckBehindSlate on the server, or false for a deck it just planned), null until it answers. `stored`: the
 * presentation list's older answer (the deck's time against the slate's last save), used only until then: a save that
 * changed nothing moved that time, and a deck planned on open made it false although the slate had changed (wave-9
 * walk, 2026-12-12: the glow could not be made to fire after an edit).
 */
export function refineGlow(analyzed, stored) {
  return typeof analyzed === 'boolean' ? analyzed : Boolean(stored)
}

/**
 * How Present finds the deck it opens for the person presenting (their own decks only): the version asked for, else
 * their latest. Never the published one by default: after Refine the refined deck is the newest version, and opening
 * the published v1 again brought back the deck the slate had moved on from, with the Refine glow (wave-10 walk,
 * 2026-12-12). The published deck stays what /present/<shareId> plays; the presenter is offered to publish the latest.
 * `filter`: what makes a row a deck (viewpoints saved). → { query, options } for SlatePresentations.findOneAsync.
 */
export function presentDeckFind({ shareId, userId, selectVersion = null, filter = {} }) {
  const query = { slateShareId: shareId, userId, ...filter }
  if (selectVersion) return { query: { ...query, version: selectVersion }, options: {} }
  return { query, options: { sort: { version: -1 } } }
}

/** Of a person's decks (forPlayer's list), the one Present shows: `version` when it is there, else the latest. */
export function presentedDeck(decks, version = null) {
  const list = Array.isArray(decks) ? decks.filter(Boolean) : []
  if (version != null) {
    const asked = list.find((deck) => deck.version === version)
    if (asked) return asked
  }
  return list.reduce((latest, deck) => (!latest || (Number(deck.version) || 0) > (Number(latest.version) || 0) ? deck : latest), null)
}

/**
 * The presenter's Publish button for the version showing: already published; or another version is published (the
 * one /present/<shareId> plays) and this one can take its place ("Publish this version"); or none is published yet.
 * → { published, label, tooltip, otherVersion, audience: who may open this version }; again: published, and worth publishing again
 */
export function publishOffer(decks, version, { isPublic = false } = {}) {
  const list = Array.isArray(decks) ? decks.filter(Boolean) : []
  const published = list.some((deck) => deck.isPublished && deck.version === version)
  const other = published ? null : list.find((deck) => deck.isPublished && deck.version !== version) ?? null
  const audience = !published ? 'Private draft' : isPublic ? 'Public' : 'Anyone with the link'
  // (what a board hid when it was published is not hidden any more: presentations.forPlayer)
  if (published && list.some((deck) => deck.isPublished && deck.version === version && deck.publishAgain)) {
    return { published, audience, again: true, label: 'Publish again', tooltip: 'Some lines this version went out without are no longer hidden. Publish again to show them.', otherVersion: null }
  }
  // (visitors go on playing it as it was published: server/methods/published-deck.mjs)
  if (published && list.some((deck) => deck.isPublished && deck.version === version && deck.changedSince)) {
    return { published, audience, again: true, label: 'Publish changes', tooltip: 'Visitors still see this presentation as you published it. Publish again to show them your changes.', otherVersion: null }
  }
  if (published && list.some((deck) => deck.isPublished && deck.version === version && deck.wordsUnseen)) {
    return { published, audience, again: true, label: 'Publish again', tooltip: 'The words of its steps stand over them now, and visitors do not see them yet. Publish again to show them.', otherVersion: null }
  }
  if (published) return { published, audience, label: audience, tooltip: 'This version is already published', otherVersion: null }
  if (other) {
    return { published, audience, label: 'Publish this version', tooltip: `Version ${other.version} is published now. Publish this version in its place.`, otherVersion: other.version }
  }
  return { published, audience, label: isPublic ? 'Publish as public' : 'Publish to anyone with the link', tooltip: 'Publish this version for anyone with the link', otherVersion: null }
}

// What visitors play of a presentation: a change to any of it waits for Publish (server/methods/published-deck.mjs).
const WAITS = ['viewpoints', 'style', 'deck', 'direction', 'picture', 'revert', 'lifts', 'scenes', 'addScene']
/** The decks as the page has them, once `what` was saved on the one with this id: a published one is changed since. */
export function changedHere(decks, id, what) {
  if (!WAITS.some((key) => what?.[key] != null) || !decks.some((deck) => deck._id === id && deck.isPublished && !deck.changedSince)) return decks
  return decks.map((deck) => (deck._id === id ? { ...deck, changedSince: true } : deck))
}

/**
 * A kept deck (published, or edited by hand) played over the slate as it is now: its overviews
 * frame every note, and notes added since it was made are shown in their groups before it closes.
 * `viewpoints` are already reconciled (see reconcileViewpoints): notes that are gone are out.
 * known: notes it was made with that no step shows any more (somebody took their step out): they are not new.
 */
export function completeDeck(viewpoints, layout, { known = [] } = {}) {
  const notes = layoutNotes(layout)
  const all = [...notes.keys()]
  if (!viewpoints?.length || !all.length) return viewpoints || []
  const shown = deckNotes({ viewpoints })
  const before = new Set(known.map(String)), fresh = all.filter((id) => !shown.has(id) && !before.has(id))
  if (!fresh.length) return viewpoints
  // An overview shows every note the deck shows.
  const everything = new Set(viewpoints.flatMap((viewpoint) => viewpoint.nodeIds.map(String)))
  const isOverview = (viewpoint) => everything.size > 1 && viewpoint.nodeIds.length === everything.size
  const opened = viewpoints.map((viewpoint) => (isOverview(viewpoint) ? { ...viewpoint, nodeIds: all } : viewpoint))
  const only = new Set(fresh)
  const graph = noteGraph(layout, (id) => only.has(id))
  const added = capGroups(groupNotes(layout, { only }), Math.max(1, MAX_PLAN_SEGMENTS - viewpoints.length)).map((group) => ({
    nodeIds: group, narrative: groupNarrative(group, graph), duration: segmentDuration(group.length),
  }))
  const closes = isOverview(viewpoints.at(-1)) && viewpoints.length > 1
  return closes ? [...opened.slice(0, -1), ...added, opened.at(-1)] : [...opened, ...added]
}

/**
 * The steps a deck with an art direction plays: `made`, those its direction composes over the slate as it is now (`layout`),
 * or, when somebody changed its steps by hand, exactly those (ownSteps), brought up to date as any kept deck is.
 */
export function playedSteps(saved, made, layout) {
  const own = ownSteps(saved, made, new Set(layoutNotes(layout).keys()))
  return own === made ? made : withAddedSince(saved, own, layout)
}
/**
 * `steps`, somebody's own of a kept deck, with the notes added to the slate since it was made. Those it was made with
 * (its layout, its direction, the steps taken out) are not new, also where no step shows them any more. A copy others got does not
 * say what was taken out, so without its layout none counts as new there.
 */
export function withAddedSince(saved, steps, layout) {
  if (!changedByHand(saved)) return steps
  let had = saved.presentationData
  try { had = typeof had === 'string' ? JSON.parse(had) : had } catch { had = null }
  if (saved.viewpointsManuallyChanged === true && steps.some((step) => step.layout) && !had?.nodes) return steps
  const known = [...(had?.nodes ? layoutNotes(had).keys() : []), ...[...(saved.direction?.steps || []), ...(saved.viewpointsManuallyChanged.deleted || [])].flatMap(stepNotes)]
  // (a title and an ending over the whole slate have the new notes already, and tell of none of them)
  const before = new Set([...known, ...(saved.viewpoints || []).flatMap(stepNotes)])
  const now = completeDeck(steps.map((step, at) => ({ ...step, at, nodeIds: stepNotes(step).filter((id) => before.has(id)) })), layout, { known })
  return now.length === steps.length ? steps : now.map((step) => steps[step.at] ?? step)
}

/** Why Slatebox could not plan, in words for the presenter. */
export function planFailureReason(failure) {
  const message = String(failure?.reason || failure?.abortMessage || failure?.message || '').trim()
  if (!message) return 'Slatebox did not answer.'
  if (/is not configured/i.test(message)) return 'Slatebox\'s planner is not set up on this server.'
  if (/returned no (viewpoints|presentation)/i.test(message)) return 'Slatebox returned no plan.'
  return message.replace(/^Sorry, I ran into a problem\.\s*/i, '') || 'Slatebox did not answer.'
}

/** The style a workshop's deck wears when the slate wears none: its lanes are a journey across the board. */
export const WORKSHOP_STYLE = 'journey'
/** The coaching a workshop's plain plan gets: the styled wrapper, the host's lanes in their order. */
export const WORKSHOP_DECK_ASK = 'Make it a styled deck, lanes kept?'

const idList = (viewpoint) => [viewpoint?.nodeIds ?? []].flat().filter((id) => id != null).map(String)
const isLaneId = (id) => /^lane-/.test(id)
const isCardId = (id) => /^card-/.test(id)
// a quiz's question on its own board (asked-boards.mjs) is a step like a lane's
const isBoardStep = (point) => idList(point).some((id) => isLaneId(id) || isQuestionNote(id))
const styleIdOf = (style) => (typeof style === 'string' ? style : typeof style?.id === 'string' ? style.id : '')
const capWords = (value, budget = QUALITY_BAR.wordBudget) => {
  const words = String(value ?? '').trim().split(/\s+/).filter(Boolean)
  return words.length <= budget ? words.join(' ') : `${words.slice(0, budget - 1).join(' ')}…`
}

/**
 * How the presenter dresses a board's deck (workshopDeck's style), which plays over the slate's own drawing: a board is
 * drawn by its host, so its notes keep their look, and the deck wears its style around them: the stage behind the
 * drawing in the style's ground, the caption and the controls in its chrome (player chrome, as a live deck's). So a
 * board presented as a styled deck never looks like the board alone. The caption sits over the drawing, so a style
 * whose captions float on its own ground (no panel) gets a dark one under its light words.
 * → { id, ground, chrome, caption: { panel, ink, font, accent, upper, italic } } or null (no style).
 */
export function boardDress(style) {
  const id = styleIdOf(style)
  const found = STYLES[id]
  if (!found?.chrome) return null
  const ref = cleanStyleRef(style)
  const { chrome } = found
  const caption = {
    panel: chrome.panel && chrome.panel !== 'transparent' ? chrome.panel : 'rgba(10,12,24,.78)',
    ink: chrome.ink,
    font: `"${chrome.captionFont}", system-ui, sans-serif`,
    accent: chrome.accent,
    upper: chrome.captionCase === 'uppercase',
    italic: Boolean(chrome.italic),
  }
  return { id, ground: ref.overrides?.bg || found.bg, chrome, caption }
}

/**
 * The dress a published board deck keeps (the presenter's boardStyle, carried in the publish record so the published
 * page plays it as the presenter did): a known style id with player chrome, only for a deck played over the slate's
 * drawing (a deck with its own look, `look`, wears that instead). Anything else: null. Never taken as sent.
 */
export function publishedBoardStyle(boardStyle, look = null) {
  if (look || typeof boardStyle !== 'string') return null
  return boardDress(boardStyle) ? boardStyle : null
}

/** The style a board's deck is dressed in: the style the slate wears (its options.style), else WORKSHOP_STYLE. */
export function boardStyleOf(style) {
  const worn = styleIdOf(style)
  return STYLE_IDS.includes(worn) ? worn : WORKSHOP_STYLE
}

/**
 * A workshop's plan as a styled deck that keeps the host's lanes in their order (presentations must be striking,
 * never a walk of grey lanes under one caption bar): a title step over the whole board, a push-in on each lane (a
 * lane with cards then comes closer still, to its first card), a pull-back to the board, and an ending; it wears the
 * style the slate wears (`style`, its options.style), else WORKSHOP_STYLE. A step never shows more than the word
 * budget, and no layout runs three times in a row (a pull-back to the board breaks a run of close-ups).
 * `viewpoints`: the workshop's plan (the local plan or the agent's, lanes first; see localPlan and
 * normalizePresentationPlan). `scenes` (optional, workshopScenes): the lanes and their cards; without them a lane is
 * a step that frames a lane-… note and its cards are its card-… notes. → { viewpoints, style } (style: an id).
 * A wrapped plan wrapped again comes back the same.
 */
export function workshopDeck(viewpoints, layout, { name = '', scenes = [], style = null } = {}) {
  const notes = layoutNotes(layout)
  const all = [...notes.keys()]
  const styleId = boardStyleOf(style)
  const points = (Array.isArray(viewpoints) ? viewpoints : []).filter((point) => point && typeof point === 'object')
  if (!all.length || isTrivialLayout(layout)) return { viewpoints: points, style: styleId }
  const isWhole = (point) => all.every((id) => idList(point).includes(id))
  // The steps a wrapper of its own added (a wrapped plan wrapped again): taken off, then made again.
  const own = (point) => point.wrapper === true
  const opening = points.find((point) => !own(point) && isWhole(point))
  const closing = [...points].reverse().find((point) => !own(point) && isWhole(point) && point !== opening)
  // A step that frames what an earlier step framed is not played again (an agent's plan that names the board's
  // rules note twice, or a note a lane's leftovers left on its own): the first one is kept.
  const framedBefore = new Set()
  const middle = points.filter((point) => !own(point) && !isWhole(point)).filter((point) => {
    const key = targetsKey(idList(point))
    if (framedBefore.has(key)) return false
    framedBefore.add(key)
    return true
  })
  const laneCards = new Map(scenes.map((scene) => [String(scene.nodeIds?.[0]), scene.nodeIds.slice(1).map(String).filter(isCardId)]))
  const cardsOf = (point) => {
    const lane = idList(point).find(isLaneId)
    if (!lane) return []
    return (laneCards.get(lane) || idList(point).filter(isCardId)).filter((id) => notes.has(id))
  }
  // the board: what the lanes frame (the whole of the middle when no step is a lane)
  const lanes = middle.filter(isBoardStep)
  const board = [...new Set((lanes.length ? lanes : middle).flatMap((point) => idList(point)))].filter((id) => notes.has(id))
  const steps = [{
    // (": the whole slate" stood in openings stored before a talk stopped adding words)
    layout: 'title', title: true, wrapper: true, nodeIds: all, kicker: '',
    narrative: capWords(String(name || '').trim() || opening?.narrative?.replace(/: the whole slate$/, '') || ''), duration: 3500,
  }]
  // what the steps between the title and the ending frame: no two of them frame the same notes
  const used = new Set()
  const fresh = (ids) => ids.length > 0 && !used.has(targetsKey(ids))
  const place = (step) => {
    used.add(targetsKey(step.nodeIds))
    steps.push(step)
  }
  const push = (step) => {
    if (!fresh(step.nodeIds)) return
    // never three of one layout in a row: a pull-back between, so the room sees where it is again. It pulls back to
    // the neighborhood (the two steps before and this one), else to the board; never to a frame shown before.
    const key = layoutKeyOf(step)
    const [a, b] = steps.slice(-2)
    if (a && b && layoutKeyOf(a) === key && layoutKeyOf(b) === key) {
      const near = [...new Set([...a.nodeIds, ...b.nodeIds, ...step.nodeIds])].filter((id) => notes.has(id))
      const back = [near, board].find((ids) => ids.length < all.length && fresh(ids))
      if (back) place({ layout: 'overview', move: 'pull', wrapper: true, nodeIds: back, kicker: '', narrative: '', duration: 2400 })
    }
    place(step)
  }
  for (const point of middle) {
    const ids = idList(point)
    const { wrapper, title, move, layout: _layout, focus, ...rest } = point
    push({ ...rest, layout: ids.length === 1 ? 'focus' : 'group', nodeIds: ids, narrative: capWords(point.narrative) })
    const [card] = cardsOf(point)
    if (card && ids.length > 1) push({ layout: 'focus', wrapper: true, nodeIds: [card], kicker: '', narrative: '', duration: 2600 })
  }
  // the pull-back to the board, when the board is less than the whole slate (else the ending is the pull-back); when
  // a pull-back already showed the board, the ending is the pull-back
  if (board.length && board.length < all.length) push({ layout: 'overview', move: 'pull', wrapper: true, nodeIds: board, kicker: '', narrative: '', duration: 2800 })
  steps.push({ layout: 'finale', wrapper: true, nodeIds: all, kicker: '', narrative: capWords(closing?.narrative || ''), duration: 3200 })
  return { viewpoints: steps, style: styleId }
}

/**
 * A plan held to the quality bar (presentation-quality.mjs) as it plays: plain viewpoints over the slate's own notes
 * (an automatic plan, a workshop's lanes, a slate of a note or two). Such a plan has no style, no title and no ending
 * of its own, so it is coached toward a styled deck (Ask Slatebox: Keep or Discard), never refused.
 * `plan`: the plan ({ viewpoints }) or its viewpoints. → presentationQuality's result.
 */
export function planQuality(plan, layout = null, { style = null, workshop = false } = {}) {
  const viewpoints = Array.isArray(plan) ? plan : Array.isArray(plan?.viewpoints) ? plan.viewpoints : []
  const notes = layout ? layoutNotes(layout).size : undefined
  const result = presentationQuality({ steps: viewpoints, style, ...(notes ? { notes } : {}) })
  if (result.ok) return result
  // A slate of a note or two is plain by design: there is nothing to compose.
  if (layout && isTrivialLayout(layout)) return { ...result, coaching: [] }
  // A workshop's lanes are the host's own order: composing it as Slatebox's styled deck would drop them, so its
  // coaching is the styled wrapper that keeps them (workshopDeck: a title, a push-in per lane, a pull-back, an ending).
  if (workshop) {
    const lanes = { id: 'lanes', item: result.items.find((entry) => !entry.pass)?.id || 'title-step', step: 0, index: -1, ask: WORKSHOP_DECK_ASK, change: { kind: 'lanes' }, auto: false }
    return { ...result, coaching: [lanes] }
  }
  // A plain plan has no art direction to change a step of: its coaching is to compose it as a styled deck (a title,
  // push-ins, varied layouts and an ending, all at once), and the style to wear.
  // (Slatebox picks the style that fits the slate, as Present does)
  const compose = { id: 'compose', item: result.items.find((entry) => !entry.pass)?.id || 'title-step', step: 0, index: -1, ask: 'Make it a styled deck, with a title, close-ups and an ending?', change: { kind: 'compose' }, auto: false }
  return { ...result, coaching: [compose] }
}
