// Adding a library component to a slate (library final.md §2.8, phase 2): one door for the chat's
// Keep (nativeCanvas.keep), exec and agents (slates.applyOperations add_component). Pure: what
// the slate stores and where the board sits. The server saves it; the page draws it live.
import { studioBoard, validateWorkshop } from 'slateboxjs/workshops/model'
import { catalogEntry, catalogFits, catalogPreset, maxBoardsPerSlate } from 'slateboxjs/catalog'
import { buildAxisComponent, buildLearnComponent } from 'slateboxjs/workshops/rules'
import { besideExisting } from './conversation-preview.mjs'
import { untitledSlateName } from './first-note-words.mjs'
import { datedLaunchPlan } from './plan-dates.mjs'
import { cardsMade } from './workshop-look.mjs'
import { MAIN_BOARD, besideBoards, boardBoxes, firstPlaceFree, furtherBoardSet, mainOriginSet, nextBoardId, slateBoards } from './slate-boards.mjs'
// Server only (the chat's Keep and exec): the room a board keeps needs the business boards' kits.
import { boardRoom } from '../../../server/board-room.mjs'

const finite = value => (Number.isFinite(Number(value)) ? Number(value) : null)

/** The slate's own notes as frames (world units): every note with a place and a size. */
export function noteFrames(nodes = []) {
  const frames = []
  for (const node of Array.isArray(nodes) ? nodes : []) {
    const o = node?.options ?? {}
    const x = finite(o.xPos), y = finite(o.yPos)
    if (x === null || y === null) continue
    frames.push({ x, y, width: Math.max(0, finite(o.width) ?? 0), height: Math.max(0, finite(o.height) ?? 0) })
  }
  return frames
}

/**
 * Where a component's board sits on a slate: past the right of everything the slate holds, level
 * with its top, so it covers no note (the same place a preview shows it). On a slate that already
 * holds a board, past every note and every board's room (`room`: the room a board keeps, see
 * board-room.mjs), 160 to the right of the rightmost, on the first board's row (slate-boards.mjs).
 */
export function componentPlace(nodes = [], slate = null, room = boardRoom) {
  const boards = slate ? slateBoards(slate) : []
  if (!boards.length) return besideExisting(noteFrames(nodes))
  return besideBoards(noteFrames(nodes), boardBoxes(slate, room))
}

/** Whether a box overlaps any of the frames (used by the tests and the e2e proof). */
export function overlapsAny(box, frames) {
  return frames.some(f => box.x < f.x + f.width && f.x < box.x + box.width && box.y < f.y + f.height && f.y < box.y + box.height)
}

/**
 * Round 2's smart components built from what a person or an agent said (`spec`): a timeline, an estimate, a
 * spectrum, a ranking, a tree, a flow. Each kind's fields are the engine's (catalog entry `add.fields`, learnComponentKinds):
 *   timeline  { title, range: [start, end], unit: year | month | day, chips?: [label], rows?: [label] }
 *   estimate  { title, scale: linear | log, min, max, unit, range?: boolean, anchors?: [{ label, at }] }
 *   spectrum  { title, labels: [left, right] }
 *   rank      { title, items: [label], top?, graded?, prompt? }
 *   tree      { title, root, parents: [{ label, under?, place? }], cards: [{ label, under }], graded?, prompt? }
 *   pipeline  { title, stations: [{ label, caption? }], pieces: [label], decoys?, loop?, graded?, prompt? }
 * A graded one's answers are never on the board: they are set after, with learn.setKey (nextStep says how).
 */
export const SPEC_KINDS = Object.freeze(['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])
const AXIS_KINDS = new Set(['timeline', 'estimate', 'spectrum'])

/**
 * A list in a fixed mixed order (a stride through it, the way the engine's pipeline mixes its pieces), never the order
 * given while there are three or more: the same spec always builds the same board.
 */
export function mixedOrder(list) {
  if (list.length < 3) return list.length === 2 ? [list[1], list[0]] : [...list]
  const stride = list.length % 2 === 0 ? list.length / 2 + 1 : 2
  const out = list.map((_, i) => list[(i * stride + 1) % list.length]).filter((item, i, all) => all.indexOf(item) === i)
  for (const item of list) if (!out.includes(item)) out.push(item)
  return out
}

/** The board a round 2 spec builds, through the engine's builders and the one gate. Throws the sentence. */
export function specBoard(component, spec) {
  if (AXIS_KINDS.has(component)) return validateWorkshop(buildAxisComponent({ ...spec, kind: component }))
  // the key a graded builder hands back stays here: the answers are set apart from the board (learn.setKey)
  const board = buildLearnComponent(component, spec).board
  // a graded ranking's items are said in their right order (that is its key), and its cards would wait in the tray in
  // that same order: the key in plain sight. They wait mixed instead.
  if (component === 'rank' && spec.graded) {
    const cards = mixedOrder(board.cards)
    board.cards = cards
    board.quiz.questions = board.quiz.questions.map((q) => ({ ...q, cards: cards.map((card) => card.id).filter((id) => q.cards.includes(id)) }))
  }
  return validateWorkshop(board)
}

/**
 * A component request as exec sends it: `{ component, topic? }` (a catalogue entry), `{ component, spec }` (round 2's
 * smart components, built from their fields: SPEC_KINDS) or `{ library: { itemId, version? }, topic? }`
 * (a smart component from the shared library: its board is resolved by the server, server/library/core.mjs componentFor). Checked.
 * Throws an Error with `code`.
 */
export function readComponentRequest(input) {
  const fail = (message) => Object.assign(new Error(message), { code: 'invalid_component' })
  if (!input || typeof input !== 'object') throw fail('Name the component to add.')
  const { component, topic, library, spec } = input
  if (spec !== undefined) {
    if (library !== undefined || !SPEC_KINDS.includes(component)) throw fail('spec builds ' + SPEC_KINDS.join(', ') + ': name one as component.')
    if (!spec || typeof spec !== 'object' || Array.isArray(spec) || JSON.stringify(spec).length > 6000) throw fail('spec is an object of the component\'s fields (components.get), up to 6000 characters.')
    if ('kind' in spec && spec.kind !== component) throw fail('spec.kind, when given, is the component (' + component + ').')
    const { kind: _k, ...fields } = spec
    // checked by building it: the engine's builder says what is wrong in a sentence a person can act on
    try { specBoard(component, fields) } catch (error) { throw fail(error?.message || 'That spec does not build a ' + component + '.') }
    if (topic !== undefined) throw fail('A spec names its board in its title: send title inside spec, not topic.')
    return { component, spec: fields }
  }
  if (topic !== undefined && (typeof topic !== 'string' || !topic.trim() || topic.length > 100 || /[<>\x00-\x1f]/.test(topic))) throw fail('A topic is up to 100 characters of plain text.')
  const about = topic !== undefined ? { topic: topic.replace(/\s+/g, ' ').trim() } : {}
  if (library !== undefined) {
    if (component !== undefined) throw fail('Name a library component or a library item, not both.')
    const { itemId, version } = library || {}
    if (typeof itemId !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(itemId) || (version !== undefined && (!Number.isSafeInteger(version) || version < 1)) ||
      Object.keys(library).some(key => !['itemId', 'version'].includes(key))) throw fail('library is { itemId, version? }: an item from library.list.')
    return { library: { itemId, ...(version !== undefined && { version }) }, ...about }
  }
  if (typeof component !== 'string' || !catalogEntry(component)) throw fail('There is nothing called ' + String(component).slice(0, 60) + ' in the library. components.list names what can be added.')
  return { component, ...about }
}

/** A library item's board named after a topic, as catalogPreset names an entry's ("Retro: Q3 launch"). */
export function namedBoard(workshop, topic) {
  if (!topic) return workshop
  return { ...workshop, title: (String(workshop.title || 'Board') + ': ' + topic.replace(/\s+/g, ' ').trim().slice(0, 100)).slice(0, 120) }
}

/**
 * What a board still has of the samples the library gives this component: 'same', exactly those cards and columns, by id and words;
 * 'touched', no card but those, some of them in their own words (somebody changed, moved or took off others); 'other'.
 */
export function samplesOn(workshop, component, samples = {}) {
  let made = null
  try { made = catalogPreset(component, undefined, samples) } catch { /* Not one of the library's. */ }
  if (!workshop?.cards?.length || !made?.cards?.length) return 'other'
  const said = (items) => (items || []).map(({ id, label, title, laneId }) => [id, label ?? title ?? '', laneId ?? null])
  if (JSON.stringify([said(workshop.cards), said(workshop.lanes)]) === JSON.stringify([said(made.cards), said(made.lanes)])) return 'same'
  const words = new Map(said(made.cards))
  const cards = said(workshop.cards)
  return cards.every(([id]) => words.has(id)) && cards.some(([id, label]) => words.get(id) === label) ? 'touched' : 'other'
}

/**
 * What adding `component` to `slate` stores: `{ workshop, origin, boardId, set }`, or `{ refused: reason }`
 * when the slate holds the most boards one slate holds (8 for now: the honest sentence). A slate's first
 * board is its board "main" (creative); each further one is boards.<id> beside the others (slate-boards.mjs).
 * Read the slate as it stands at the write: the place and the id are computed again there. `samples` are the
 * business boards' samples (slateboxjs/workshops/samples).
 */
export function componentAddition(slate, { component, topic, spec, workshop: resolved }, samples = {}, room = boardRoom) {
  const held = slateBoards(slate).length
  // A slate of another creative kind (not a workshop) holds no board, and takes none.
  if (slate?.creative && !held) return { refused: 'This slate can’t hold a board.' }
  // A library item's board (resolved by the server) fits the way a catalogue entry does: beside the boards, up to 8.
  const fits = resolved
    ? (held >= maxBoardsPerSlate ? { ok: false, reason: `This slate holds ${maxBoardsPerSlate} boards, the most for now. Add it on a new slate?` } : { ok: true })
    : catalogFits(component, { hasBoard: held > 0, many: true, boards: held })
  if (!fits.ok) return { refused: fits.reason }
  // A launch plan launches on the day its topic names (“launching in March”). A library item's board (resolved) is used as published.
  const workshop = studioBoard(spec ? specBoard(component, spec)
    : datedLaunchPlan(resolved ? validateWorkshop(namedBoard(resolved, topic)) : validateWorkshop(catalogPreset(component, topic, samples)), topic))
  return { workshop, ...componentPlacing(slate, workshop, room) }
}

/** Where a new board goes on `slate` as it stands, its id there, and the fields that store it. */
export function componentPlacing(slate, workshop, room = boardRoom) {
  const origin = componentPlace(slate?.nodes, slate, room)
  if (firstPlaceFree(slate)) return { origin, boardId: MAIN_BOARD, set: firstSet(componentSet(workshop, origin, slate?.nodes)) }
  const boardId = nextBoardId(slate)
  return { origin, boardId, set: { nativeCanvasDrawing: true, ...mainOriginSet(slate), ...furtherBoardSet(slate, boardId, studioBoard(workshop), origin) } }
}

/** The new board in place of the slate's first one, where that stands (a board nobody has touched: server/start/asked-board.mjs). */
export function firstBoardInstead(slate, workshop) {
  const { origin } = slateBoards(slate)[0], set = firstSet(componentSet(workshop, origin, slate?.nodes))
  // (said in the same save: the slate's one board is the build's own from here on, also when its server goes away right after, talk-build.mjs counts)
  return { origin, boardId: MAIN_BOARD, set: { ...set, creative: { ...set.creative, revision: (slate.creative.revision ?? 0) + 1 }, 'options.startTalk.fallback': null } }
}

// (when it was added is kept with it, as for every further board: board-away.mjs addedToCopy)
const firstSet = (set, now = Date.now()) => ({ ...set, creative: { ...set.creative, createdAt: now } })

export { untitledSlateName }

/**
 * A board added to a slate nobody has named names the slate (a hiring plan kept from Ask Slatebox onto an
 * untitled slate is "Hiring plan" in My slates, not "Untitled slate"). A name the person gave stays.
 * The field to set, or none.
 */
export function boardNamesSlate(slate, workshop) {
  const title = typeof workshop?.title === 'string' ? workshop.title.replace(/\s+/g, ' ').trim().slice(0, 100) : ''
  return title && untitledSlateName(slate?.options?.name) ? { 'options.name': title } : {}
}

/**
 * The fields a slate gains with its first board at `origin` (its drawing keeps its notes beside it). A new board is
 * marked here as made in the studio look (the engine's Workshop.look), and keeps that mark for good: one made before
 * carries none and is drawn as it always was. `nodes`: what is there already, whose colors its cards take (cardsMade).
 */
export function componentSet(workshop, origin, nodes = []) {
  return {
    nativeCanvasDrawing: true,
    creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: studioBoard(workshop) }, cards: cardsMade(nodes) },
    'options.workshopOrigin': { x: origin.x, y: origin.y },
  }
}
