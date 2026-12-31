import { chromeScaleAt, chromeTagScaleAt, workshopToSlate } from 'slateboxjs/workshops/model'
import { heldLine } from './design/held-question.mjs'
import { freeRegions, overlaps, panelsOn, sameView, toScreen, wholeView } from './fit-clear.mjs'
import { listWords } from './chat-words.mjs'
import { PANE_WORDS } from './ask-pane.mjs'

/*
 * What a conversation preview draws on the canvas, before anything is kept.
 *
 * The server's draft says what Keep would add: notes and connectors for a drawing (typed steps,
 * pasted lines or an AI draft), or a workshop model (lanes, or an interactive route). This turns
 * it into the notes a page draws as a preview: the same notes in the same places, each under a
 * `preview-` id, outlined as provisional, with a caption that says it is a preview. The page
 * draws them as notes the slate never saves (see useConversationPreview).
 *
 * A connector is stored on the note it starts from, and a saved note must never carry a line to
 * a preview. So every preview connector is held by a preview note: one that starts at a new note
 * is held by it; one that starts at an existing note is held by a see-through preview note laid
 * exactly over that note, so the line still leaves from its edge.
 */

export const PREVIEW_PREFIX = 'preview-'
export const PREVIEW_CAPTION = PREVIEW_PREFIX + 'caption'
/** The line round a design's page. */
export const PREVIEW_AROUND = PREVIEW_PREFIX + 'around'
// The same words and colours the engine's draft frame uses (DRAFT_TAG): the brand's amber, with dark-green ink.
export const PREVIEW_CAPTION_TEXT = 'Preview · not added yet'
// A proposed change to a board already on the slate: nothing is being added, so it says what it is.
export const PREVIEW_CHANGE_TEXT = 'Proposed change · not kept yet'
const accent = '#8a6a1f'
// round and over designs to choose from: the quiet of a page's own label, so nothing beside a design competes with it
const quiet = { line: '#7f9086', ink: '#4c5a52', font: 'Manrope' }
const tag = { fill: '#f6cf86', ink: '#1f3d33' }
const provisional = { borderStyle: 'dashed', borderWidth: 2, borderColor: accent, opacity: 0.78 }
/** The dashed line around an infographic's page, this far from it (world units). */
export const PREVIEW_PAGE = PREVIEW_PREFIX + 'page'
const PAGE_ROOM = 8
/** A note laid out as part of an infographic (compile.mjs names the part it is): its look is the page's own. */
export const onInfographic = options => Boolean((options.sbPart ?? options.part)?.slot)
const finite = value => (Number.isFinite(Number(value)) ? Number(value) : 0)
const frame = options => ({ x: finite(options.xPos), y: finite(options.yPos), width: finite(options.width), height: finite(options.height) })
export const previewId = id => PREVIEW_PREFIX + id
/** On a note of the slate that the preview on show takes away. */
export const PREVIEW_GOES = 'data-preview-goes'

/*
 * The previews a canvas shows now (useConversationPreview), so that the kept run of one takes its notes off in the same
 * task that draws what was kept, right before it (SlateOperationListener). Left on the list while the run draws, its
 * notes in the same places were read as frames around the kept ones (Slate.keepFramesBehind), which put the kept notes
 * in another order than the server stored them in; and taken off a moment later, the page would show nothing between.
 */
const shown = new WeakMap()
/** A preview drawn on `engine`: `ids` its notes, `takeDown` takes them off. → a function that forgets it */
export function showingPreview(engine, ids, takeDown) {
  if (!engine) return () => {}
  if (!shown.has(engine)) shown.set(engine, new Set())
  const entry = { ids: new Set(ids), takeDown }
  shown.get(engine).add(entry)
  return () => shown.get(engine)?.delete(entry)
}
/** The ids a plan's operations name (made, changed, taken away). */
const namedIn = plan => new Set((plan?.operations ?? []).flatMap(op => [...(op?.ids ?? []), ...(op?.target?.ids ?? [])]).filter(id => typeof id === 'string'))
/** Take off every preview on `engine` that shows a note `plan` names (the preview of what it keeps). → how many */
export function takeDownPreviewsOf(engine, plan) {
  const entries = engine && shown.get(engine)
  if (!entries?.size) return 0
  const named = namedIn(plan)
  let down = 0
  for (const entry of [...entries]) {
    if (![...entry.ids].some(id => id.startsWith(PREVIEW_PREFIX) && named.has(id.slice(PREVIEW_PREFIX.length)))) continue
    entries.delete(entry)
    entry.takeDown()
    down++
  }
  return down
}

/**
 * What the canvas needs from a server draft (nativeCanvasDraft) to show it: the notes and
 * connectors Keep would add, or the workshop Keep would attach. Plain data, sent with the preview.
 */
export function previewCanvasOf(draft) {
  if (draft.mode === 'play') return { workshop: draft.workshop, ...(draft.origin && { origin: draft.origin }) }
  return { nodes: draft.nodes, links: draft.links ?? [] }
}

/** Where a workshop with no saved place is drawn: past the right of what the slate holds (as attachWorkshop does). */
export function besideExisting(existing) {
  if (!existing.length) return { x: 40, y: 40 }
  let right = -Infinity, top = Infinity
  for (const note of existing) {
    right = Math.max(right, finite(note.x) + finite(note.width))
    top = Math.min(top, finite(note.y))
  }
  return { x: Math.round(right + 80), y: Math.round(top) }
}

/** The box around some frames, or null for none. */
export function boundsOf(frames) {
  if (!frames.length) return null
  const left = Math.min(...frames.map(f => f.x)), top = Math.min(...frames.map(f => f.y))
  const right = Math.max(...frames.map(f => f.x + f.width)), bottom = Math.max(...frames.map(f => f.y + f.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/** The caption that marks a preview, set just above `bounds` (world units). */
export function previewCaption(bounds, { change = false } = {}) {
  return { options: {
    id: PREVIEW_CAPTION, text: change ? PREVIEW_CHANGE_TEXT : PREVIEW_CAPTION_TEXT, xPos: Math.round(bounds.x), yPos: Math.round(bounds.y - 52),
    width: change ? 268 : 216, height: 36, fontSize: 15, foregroundColor: tag.ink, backgroundColor: tag.fill, borderWidth: 0,
  }, relationships: { associations: [] } }
}

/**
 * A draft of a whole board (a library add, an interactive route): drawn by the board renderer itself
 * (attachWorkshop with `draft: true`), so every kind of board shows, a launch plan's bars and grid included,
 * where Keep will put it (the server's `origin`, or past the right of what the slate holds). Null for a drawing.
 */
export function previewBoardOf(canvas, existing = []) {
  if (!canvas?.workshop) return null
  const origin = Number.isFinite(canvas.origin?.x) && Number.isFinite(canvas.origin?.y) ? { x: canvas.origin.x, y: canvas.origin.y } : besideExisting(existing)
  return { workshop: canvas.workshop, origin }
}

/** Business boards are drawn by their kit (slateboxjs/boards); a nest board by its own (slateboxjs/boards/nest). */
export const KIT_KINDS = ['launch-plan', 'hiring-plan', 'pipeline', 'budget', 'nest', 'grid']

/**
 * The sentence under a board preview in the chat: what Keep does, in the board's own words. "Play the route"
 * is a map's only; a plan's is its own; a board of columns takes notes.
 */
/**
 * The heading of a drawing's preview on a slate that holds a board: a library board or a board brief added beside
 * the boards, a first-run board rebuilt in place, else what it is (previewHeading).
 */
export function drawingHeading(drawing) {
  if (drawing.replace) return 'This board, rebuilt from your words'
  if (drawing.component || drawing.beside) return (drawing.title || 'A board') + ', beside the board'
  return previewHeading(drawing)
}

export function previewKeepSentence(draft) {
  const workshop = draft?.canvas?.workshop
  if (!workshop) return null
  // The first-run board rebuilt in place (methods/native-conversation.js, firstRunReplace).
  if (draft.replace) return 'Keep it to rebuild this board from your words. Its title' + (workshop.clock ? ' and start date stay.' : ' stays.')
  if (workshop.lanes?.[0]?.station) return 'Keep this to play the route alongside your original drawing.'
  if (workshop.kind === 'launch-plan' || workshop.kind === 'hiring-plan') return 'Keep it to add the plan; slide a task and what waits on it follows.'
  if (KIT_KINDS.includes(workshop.kind)) return null
  return 'Drag notes onto it after Keep: each becomes a card.'
}

/**
 * The preview artwork for a draft.
 *
 * @param canvas   the draft's `canvas` from nativeCanvas.preview: { nodes, links } or { workshop }
 * @param existing the slate's own notes as { id, x, y, width, height } in world units
 * @param style    the workshop note style, for a workshop draft
 * @param landing  what is being saved this moment (nothing on it to decide): in its own look, with no dashes and no frame
 * @returns { notes, links, bounds, page, change } where each note is a v1 note and each link is
 *   { holderId, targetId, association } (a v1 association held by a preview note), `page` is whether it is one thing to
 *   look at whole (a flyer, a menu, one note), not a drawing to read from its start, `change` that it only changes
 *   what is there, and `unlined` the slate's own lines that are out of sight meanwhile, because they are drawn again (a link
 *   that is `asIs`: a line that was there, in its own look) or go
 */
export function previewArtwork(canvas, existing = [], style = undefined, { landing = false } = {}) {
  // (landing: it is on its way onto the slate already, so it is drawn just as it will be)
  const known = new Map(existing.map(note => [note.id, note]))
  let source, outside = []
  if (canvas?.workshop) {
    // A board added beside the slate's other boards is shown where Keep puts it (the server's `origin`).
    const origin = Number.isFinite(canvas.origin?.x) && Number.isFinite(canvas.origin?.y) ? canvas.origin : besideExisting(existing)
    source = workshopToSlate(canvas.workshop, { native: true, origin, style, beside: known.keys() }).nodes
  } else if (Array.isArray(canvas?.nodes)) {
    source = canvas.nodes
    outside = Array.isArray(canvas.links) ? canvas.links : []
  } else throw new Error('This draft has nothing to show on the canvas.')
  // What is there and changes (the server's `changed`) is drawn whole, right over the note it changes (`over`): a drawing painted
  // anew with the preview's outline, anything else just as it will be (`asIs`), for its own look is what there is to judge.
  const changed = (canvas.changed ?? []).filter(({ options }) => known.has(options?.id)).map(({ options, asIs }) => ({
    options: { ...options, ...(!asIs && provisional), opacity: options.opacity ?? 1, id: previewId(options.id) }, relationships: { associations: [] }, over: options.id,
  }))
  // what it takes out is out of sight while the change is on show (`gone`)
  const gone = (canvas.gone ?? []).filter(id => known.has(id))
  // a design is shown as it will be: its colors are what there is to judge. One quiet dashed line round its page, with the
  // caption, says it is not on the slate yet.
  const around = canvas.design && ['x', 'y', 'width', 'height'].every(key => Number.isFinite(canvas.design[key])) ? canvas.design : null
  // several pages side by side, to choose from: each its own dashed line, and its name in place of the caption
  const designs = Array.isArray(canvas.designs) && canvas.designs.length ? canvas.designs : null
  const shown = designs ?? (around ? [around] : null)
  const fresh = new Set(source.map(node => node.options.id)), drawnOver = new Set(changed.map(({ over }) => over))
  const notes = source.map(node => ({
    options: { ...node.options, ...(shown || landing || onInfographic(node.options) ? {} : provisional), id: previewId(node.options.id), ...Object.fromEntries(['pageId', 'pageSet'].filter(key => fresh.has(node.options[key])).map(key => [key, previewId(node.options[key])])) },
    relationships: { associations: [] },
  }))
  notes.push(...changed)
  const names = designs ? pageNames(designs, canvas.yours) : []
  // (a shape drawn at its own size, so its line is as thin as it says: a plain rectangle's is stretched with it; and two pixels
  // on the screen, whether the pages in view are invitations or posters)
  const line = shown ? Math.max(2, Math.round((Math.max(...shown.map(one => one.x + one.width)) - Math.min(...shown.map(one => one.x))) / 550)) : 2
  if (shown && !landing) notes.unshift(...shown.map((one, i) => ({ options: { id: PREVIEW_AROUND + (i ? '-' + (i + 1) : ''), text: '', xPos: one.x - 10, yPos: one.y - 10, width: one.width + 20, height: one.height + 20,
    shape: 'roundedrectangle', backgroundColor: 'transparent', borderStyle: 'dashed', borderWidth: line, borderColor: designs ? quiet.line : accent }, relationships: { associations: [] } })), ...names.slice(1))
  // An infographic is shown as it will look: its notes as they are, and one dashed line around the page (first, as a
  // frame is: the engine paints a note that holds others behind them, and would put the whole list in another order).
  const laid = boundsOf(source.map(node => node.options).filter(onInfographic).map(frame))
  if (laid && !shown) notes.unshift({ options: { id: PREVIEW_PAGE, text: '', xPos: laid.x - PAGE_ROOM, yPos: laid.y - PAGE_ROOM, width: laid.width + 2 * PAGE_ROOM, height: laid.height + 2 * PAGE_ROOM,
    shape: 'roundedRectangle', backgroundColor: 'transparent', borderStyle: 'dashed', borderWidth: 2, borderColor: accent }, relationships: { associations: [] }, overlay: true })
  const links = []
  // A see-through preview note laid over an existing note, to hold the lines that start there.
  const over = id => {
    const holderId = previewId('over-' + id)
    if (!notes.some(note => note.options.id === holderId)) {
      const target = known.get(id)
      notes.push({ options: { id: holderId, text: '', xPos: finite(target.x), yPos: finite(target.y), width: finite(target.width), height: finite(target.height),
        backgroundColor: 'transparent', opacity: 0, borderWidth: 0 }, relationships: { associations: [] }, overlay: true })
    }
    return holderId
  }
  // (a note that changes is drawn as it will be, maybe elsewhere: its lines leave from there)
  const here = id => fresh.has(id) || drawnOver.has(id)
  const add = (parentId, association, asIs = false) => {
    const childId = association.childId
    const targetId = here(childId) ? previewId(childId) : known.has(childId) ? childId : null
    const holderId = here(parentId) ? previewId(parentId) : known.has(parentId) ? over(parentId) : null
    if (!targetId || !holderId) return
    links.push({ holderId, targetId, ...(asIs && { asIs }), association: { ...association, id: previewId(association.id ?? parentId + '->' + childId), parentId: holderId, childId: targetId, ...(!asIs && { lineColor: accent, lineOpacity: 0.85 }) } })
  }
  for (const node of source) for (const association of node.relationships?.associations ?? []) add(node.options.id, association, landing)
  for (const { parentId, association } of outside) add(parentId, association, landing)
  // the slate's own lines that will not be as they are
  const lines = (canvas.lines ?? []).filter(({ parentId }) => known.has(parentId))
  const fromHere = links.length
  for (const { parentId, association } of lines) if (association) add(parentId, association, true)
  const unlined = lines.map(({ parentId, id, childId }) => ({ parentId, id, childId }))
  const drawn = shown ? shown.map(one => ({ x: one.x - 10, y: one.y - 10, width: one.width + 20, height: one.height + 20 })) : [...notes.filter(note => !note.overlay).map(note => frame(note.options)), ...gone.map(id => { const { x, y, width, height } = known.get(id); return { x: finite(x), y: finite(y), width: finite(width), height: finite(height) } })]
  const bounds = boundsOf(drawn) ?? boundsOf(notes.map(note => frame(note.options)))
  // One of its notes is as large as all of it, or it has pages (design-draft.mjs PAGE_ID).
  const page = Boolean(designs) || drawn.some(f => f.x <= bounds.x + 1 && f.y <= bounds.y + 1 && f.x + f.width >= bounds.x + bounds.width - 1 && f.y + f.height >= bounds.y + bounds.height - 1) ||
    source.some(node => String(node.options.id).startsWith('design-page'))
  return { notes, links, bounds, page, ...(names.length && { caption: names[0] }), ...(gone.length && { gone }), ...(unlined.length && { unlined }), ...(changed.length + gone.length + unlined.length > 0 && !source.length && !fromHere && { change: true }) }
}

/** The names over pages that wait to be chosen, and "Yours" over the one they were made from: as large as can be read with those pages in view. */
function pageNames(designs, yours) {
  // (yours may be far to the left, past everything else on the slate: the view goes to the pages to choose from)
  const wide = Math.max(...designs.map(one => one.x + one.width)) - Math.min(...designs.map(one => one.x))
  const size = Math.max(15, Math.round(wide / 62)), height = Math.round(size * 2.1)
  return [...designs, ...(yours ? [{ ...yours, name: 'Yours', own: true }] : [])].map((one, i) => ({ options: {
    id: i ? PREVIEW_CAPTION + '-' + (i + 1) : PREVIEW_CAPTION, text: String(one.name ?? '').slice(0, 40), xPos: Math.round(one.x - 10), yPos: Math.round(one.y - 10 - height - size * 0.5),
    width: Math.round(Math.min(Math.max(one.width + 20, size * 8), size * (String(one.name ?? '').length * 0.62 + 2))), height, fontSize: size, borderWidth: 0,
    fontFamily: quiet.font, fontWeight: 600, textXAlign: 'left', foregroundColor: quiet.ink, backgroundColor: 'transparent' }, relationships: { associations: [] } }))
}

/** The smallest scale at which a preview note's text can still be read (1 = 100%). */
export const READABLE_ZOOM = 0.6
/** On a phone a drawing that does not fit at that scale is still shown whole down to this one: three steps in a row, all of them, at 320 px too. */
export const WHOLE_ZOOM = 0.34

/**
 * Where the canvas should look to show a preview (`box`, world units, caption included), given
 * the current `view` ({ x, y, width, height } in world units, `zoom` in screen pixels per unit).
 * Returns the new view box, or null when the preview is already in view.
 *
 * In view already: nothing moves. Just outside it: the shortest pan. Larger than the canvas: zoomed
 * out only as far as it needs, never below READABLE_ZOOM (and never in, for someone already further
 * out). If it still does not fit, the view shows its start, the caption and first steps, and the
 * rest is a pan away.
 *
 * `sheetUnder`: Ask Slatebox sits under the canvas (narrower than 1000px), leaving the canvas a short strip. There,
 * someone already zoomed out past READABLE_ZOOM (a phone opens the welcome page at about 19%) reads nothing at their
 * zoom anyway, so a preview that does not fit at it is zoomed out until it does: shown whole, not cut off at the
 * strip's foot, behind the sheet (kc3/kc4 walks at 390, 2026-12-06). Beside the canvas nothing changes.
 */
export function previewView(box, view, { margin = 24, readable = READABLE_ZOOM, sheetUnder = false } = {}) {
  if (!box || !view || !(view.width > 0) || !(view.height > 0) || !(view.zoom > 0)) return null
  const needW = box.width + margin * 2, needH = box.height + margin * 2
  if (needW <= view.width && needH <= view.height) {
    const shift = (start, size, from, extent) => start - margin < from ? start - margin - from
      : start + size + margin > from + extent ? start + size + margin - (from + extent) : 0
    const x = shift(box.x, box.width, view.x, view.width), y = shift(box.y, box.height, view.y, view.height)
    return x || y ? { x: view.x + x, y: view.y + y, width: view.width, height: view.height } : null
  }
  const pxW = view.width * view.zoom, pxH = view.height * view.zoom
  const fit = Math.min(pxW / needW, pxH / needH)
  const zoom = sheetUnder && view.zoom < readable ? Math.min(view.zoom, fit) : Math.min(view.zoom, Math.max(readable, fit))
  const width = pxW / zoom, height = pxH / zoom
  const x = needW <= width ? box.x + box.width / 2 - width / 2 : box.x - margin
  const y = needH <= height ? box.y + box.height / 2 - height / 2 : box.y - margin
  return { x, y, width, height }
}

// Centered on `art` (a preview without its caption) at the person's zoom, or zoomed out until `box` (all of it) fits, then
// moved the little it takes to have the caption in view too. Null when it cannot be read whole here.
function previewCentered(art, box, view, { margin = 8, readable = READABLE_ZOOM } = {}) {
  const pxW = view.width * view.zoom, pxH = view.height * view.zoom
  const fit = Math.min((pxW - margin * 2) / box.width, (pxH - margin * 2) / box.height)
  const zoom = Math.min(view.zoom, fit)
  if (!(zoom >= Math.min(readable, view.zoom) - 1e-9)) return null
  const width = pxW / zoom, height = pxH / zoom, room = margin / zoom
  const at = (artStart, artSize, start, size, extent) =>
    Math.max(start + size + room - extent, Math.min(start - room, artStart + artSize / 2 - extent / 2))
  return { x: at(art.x, art.width, box.x, box.width, width), y: at(art.y, art.height, box.y, box.height, height), width, height }
}

/**
 * Where the canvas looks when a preview arrives: `box` (all of it, its caption too) in view as previewView shows it, or, on
 * a slate with nothing else on it (`center`), with `art` (the preview without its caption) in the middle of the canvas.
 * `bars`: what floats over the canvas (Undo, the zoom control; canvas pixels). When the preview would lie under one, it is
 * placed in the part of the canvas they leave free, unless that would make it much smaller. Null when nothing need move.
 * `readable`: how small it may get; 0 for designs, which are looked at whole before they are read.
 * `sheetUnder` (a phone): what is cut off, or lies under a bar, at a size that can be read is shown whole a little smaller
 * (WHOLE_ZOOM), and where even that is too small its start stands clear of the bars: a third step was drawn beside the
 * screen, behind the zoom bar, and nobody saw that it was there (2026-12-28). Where the bars leave no room for either (320 px, the
 * strip over Ask Slatebox), all of it is shown, its edge under a bar: kept, it is given the screen (keptDrawing.mjs).
 */
export function previewPlace({ box, art = box, view, bars = [], center = false, sheetUnder = false, readable = READABLE_ZOOM }) {
  if (!box || !art || !view || !(view.width > 0) || !(view.height > 0) || !(view.zoom > 0)) return null
  const size = { w: view.width * view.zoom, h: view.height * view.zoom }
  const placedIn = region => {
    const part = { x: view.x + region.x / view.zoom, y: view.y + region.y / view.zoom, width: region.width / view.zoom, height: region.height / view.zoom, zoom: view.zoom }
    const next = (center && previewCentered(art, box, part, { readable })) || previewView(box, part, { sheetUnder, readable }) || part
    const zoom = region.width / next.width
    return { x: next.x - region.x / zoom, y: next.y - region.y / zoom, width: size.w / zoom, height: size.h / zoom }
  }
  const zoomOf = v => size.w / v.width
  const usual = placedIn({ x: 0, y: 0, width: size.w, height: size.h })
  const panels = panelsOn(bars, size)
  let best = null
  if (panels.some(panel => overlaps(toScreen(box, usual, size), panel))) {
    const least = Math.max(Math.min(readable, view.zoom), zoomOf(usual) * 0.7)
    const far = v => Math.hypot(v.x - usual.x, v.y - usual.y)
    for (const region of freeRegions(panels, size)) {
      const next = placedIn(region), on = toScreen(box, next, size)
      const whole = on.x >= region.x - 0.5 && on.y >= region.y - 0.5 && on.x + on.width <= region.x + region.width + 0.5 && on.y + on.height <= region.y + region.height + 0.5
      if (!whole || zoomOf(next) < least - 1e-9) continue
      if (!best || zoomOf(next) > zoomOf(best) + 1e-9 || (zoomOf(next) > zoomOf(best) - 1e-9 && far(next) < far(best))) best = next
    }
  }
  if (!best && sheetUnder && readable > 0) {
    const on = toScreen(box, usual, size), cut = on.x < -0.5 || on.y < -0.5 || on.x + on.width > size.w + 0.5 || on.y + on.height > size.h + 0.5
    if (cut || panels.some(panel => overlaps(on, panel))) {
      const wholeBeside = reserved => {
        const whole = wholeView({ content: box, view, size, reserved, margin: 8, maxZoom: Math.min(readable, view.zoom), again: true })
        return whole && zoomOf(whole) >= WHOLE_ZOOM ? whole : null
      }
      best = wholeBeside(bars) ?? clearStart() ?? wholeBeside([])
    }
  }
  // Its start, in the free part of the canvas that shows the most of it with nothing of it under a bar.
  function clearStart() {
    let most = null
    for (const region of freeRegions(panels, size)) {
      const next = placedIn(region), on = toScreen(box, next, size)
      if (panels.some(panel => overlaps(on, panel))) continue
      const shown = Math.max(0, Math.min(on.x + on.width, size.w) - Math.max(on.x, 0)) * Math.max(0, Math.min(on.y + on.height, size.h) - Math.max(on.y, 0))
      if (shown > (most?.shown ?? 0)) most = { ...next, shown }
    }
    return most && { x: most.x, y: most.y, width: most.width, height: most.height }
  }
  const next = best ?? usual
  return sameView(next, view, 1e-6) ? null : next
}

/**
 * Where the canvas looks once a preview is kept: where it does now (null) when all of `box` is in view, or when it is too
 * big to be read whole and some of it is; otherwise the smallest move that shows all of it.
 */
export function keptView(box, view, { margin = 8, readable = READABLE_ZOOM, sheetUnder = false } = {}) {
  if (!box || !view || !(view.width > 0) || !(view.height > 0) || !(view.zoom > 0)) return null
  const seen = box.x >= view.x - 0.5 && box.y >= view.y - 0.5 && box.x + box.width <= view.x + view.width + 0.5 && box.y + box.height <= view.y + view.height + 0.5
  if (seen) return null
  const fit = Math.min(view.width * view.zoom / (box.width + margin * 2), view.height * view.zoom / (box.height + margin * 2))
  if (fit < Math.min(readable, view.zoom) && overlaps(box, view)) return null
  return previewView(box, view, { margin, readable, sheetUnder })
}

/**
 * The box to bring into view for a board draft: its frame (`frame`, the engine's board.frame, which takes the draft's
 * tag at its size at 100%), grown upward by what the tag gains at the zoom it is shown at (a tag keeps its size on
 * screen) and by `above` screen pixels the page lays over the canvas's top (a phone's
 * floating toolbar buttons). So the tag "Preview · not added yet" is never under the page's header.
 */
export function draftShownBox(frame, { zoom = 1, above = 0 } = {}) {
  if (!frame || !(zoom > 0)) return frame
  const tag = (z) => 12 * chromeTagScaleAt(z, false, chromeScaleAt(z))
  const grow = Math.max(0, tag(zoom) - tag(1)) + above / zoom
  return { x: frame.x, y: frame.y - grow, width: frame.width, height: frame.height + grow }
}

/**
 * The whole of a preview to bring into view: its frame (`bounds`), its caption (previewCaption's note) and what it
 * changes (`focus`, as for previewShown; its last box is the change alone). A workshop proposal's frame is the board's
 * own, and the cards it adds can lie past it: growth tick 25 (2026-12-02, prod, 1440 and 1920 wide) found the three goals
 * "Add three goals with an owner for each" puts on Goals & owners drawn to the right of the board's frame, under Ask
 * Slatebox, while the frame itself was in view, so the view never moved and the guest saw no change at all.
 */
export function previewWhole(bounds, caption, focus = null) {
  const o = caption?.options
  const captionBox = o ? { x: o.xPos, y: o.yPos, width: o.width, height: o.height } : null
  const changes = (Array.isArray(focus) ? focus : [focus]).filter(Boolean).at(-1) ?? null
  return boundsOf([bounds, captionBox, changes].filter(box => box && [box.x, box.y, box.width, box.height].every(Number.isFinite)))
}

/**
 * Which box to bring into view for a preview: `whole` (the preview and its caption), unless it
 * cannot be read whole on this canvas (`view` as for previewView) and `focus`, what the preview
 * changes, is known. `focus` is a box, or boxes from the most to the least context: the first that
 * can be read whole is shown, or else the last. A workshop proposal on a phone, where the lanes are
 * stacked, shows the cards it adds (with their lane's name when that fits) rather than the top of a
 * board too tall to read.
 */
export function previewShown(whole, focus, view, { margin = 24, readable = READABLE_ZOOM } = {}) {
  const choices = (Array.isArray(focus) ? focus : [focus]).filter(Boolean)
  if (!whole || !choices.length || !view || !(view.zoom > 0)) return whole
  const pxW = view.width * view.zoom, pxH = view.height * view.zoom
  const fits = box => {
    const zoom = Math.min(view.zoom, Math.max(readable, Math.min(pxW / (box.width + margin * 2), pxH / (box.height + margin * 2))))
    return (box.width + margin * 2) * zoom <= pxW + 0.5 && (box.height + margin * 2) * zoom <= pxH + 0.5
  }
  return [whole, ...choices].find(fits) ?? choices.at(-1)
}

// ---- What the chat says of a preview (NativeCanvasConversation): pure, so the page and the tests read the same ----
const BOARD_NAMES = { 'launch-plan': 'A launch plan', 'hiring-plan': 'A hiring plan', pipeline: 'A sales pipeline', budget: 'A budget', grid: 'A printable page' }

const counted = (n, word) => `${n} ${n === 1 ? word : word + 's'}`
const LEN = 80
const plainOf = (text) => String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()

/** What a page says largest: the name a person would call it by ("January Sledding Tournament"); '' when nothing stands out. */
function largestWords(draft) {
  const words = (draft.canvas?.nodes ?? []).map(({ options: o }) => ({ text: plainOf(o?.text), size: Number(o?.fontSize) || 0 })).filter(({ text }) => text)
  if (words.length < 2) return ''
  const [first, second] = [...words].sort((a, b) => b.size - a.size)
  return first.size > second.size && first.text.length <= LEN ? first.text : ''
}

/** Whether what is shown is more than one thing: "They are on the slate", not "It is". */
const several = (draft) => Boolean(draft.repaints ? draft.repaints > 1 : !draft.drawing && !draft.run && !draft.component && draft.mode !== 'play' && !draft.links && !draft.canvas?.workshop && !draft.imported && draft.format !== 'design'
  && ((draft.changes?.length ?? 0) + (draft.removed?.length ?? 0) > 1 || (draft.canvas?.nodes?.length ?? draft.labels?.length ?? 0) > 1))

/** Whether a change can't be looked at before it is kept: more notes at once than are drawn, or nothing the page could draw. */
const cannotShow = (draft) => Boolean(draft?.canvas?.unseen || (draft?.canvas === null && [draft.changes, draft.removed, draft.what, draft.labels].some((list) => list?.length > 0)))
/**
 * Where to look, and what to do with it: keep it, or say what to change (the message box takes that while it waits). `tell`: what the
 * agent says of its change (server/exec/tell.mjs); `change`: a design or a picture changed by the person's words, in one sentence.
 */
export function previewShownLine(draft) {
  const [it, are] = several(draft) ? ['them', 'They are'] : ['it', 'It is']
  const then = `Keep ${it}, or tell me what to change.`
  // (what is asked about a number on the page, or was taken off it, is said beside any change)
  const held = draft?.change && draft.change !== PANE_WORDS.undone ? heldLine(draft.tell) : '', said = [asStop(draft?.change || draft?.tell || ''), held].filter(Boolean).join(' ')
  if (cannotShow(draft)) return `${said ? `${said} ` : ''}I can’t show you this one on the slate before you keep it${draft.canvas?.unseen ? `: ${draft.canvas.unseen} notes change at once` : ''}. You can take it back afterwards. ${then}`
  if (said) return `${said} ${then}`
  // (what it does to what was there stands under it: PreviewChanges)
  if (draft?.revised) return `${draft.what?.length ? 'Here it is with that change.' : 'Changed.'} ${then}`
  if (draft?.mode === 'play' && !draft.component) return `Try it on the slate. ${then}`
  if (draft?.repaints) return `${are} on the slate in ${draft.repaints === 1 ? 'its' : 'their'} new colors. ${then}`
  return `${are} on the slate to look at. ${then}`
}
const asStop = (text) => (!String(text).trim() ? '' : /[.!?…。！？]["”’)]*$/.test(String(text).trim()) ? String(text).trim() : `${String(text).trim()}.`)

/**
 * Whether a preview holds nothing at all: no note, line, board or picture, and no change. It is never offered to keep (Keep
 * could only fail, and the message box waited for it, 2026-12-24): the conversation says so (NOTHING_MADE), their words in the box.
 */
export function previewIsEmpty(draft) {
  if (!draft || draft.lands || draft.reply || draft.run || draft.action || draft.component || draft.beside || draft.replace || draft.imported || draft.drawing || draft.picker || draft.repaints || draft.mode === 'play') return false
  if (draft.nothing) return true
  const canvas = draft.canvas ?? {}
  return !draft.links && !canvas.workshop && !canvas.background && ![draft.labels, draft.changes, draft.removed, draft.what, canvas.nodes, canvas.links, canvas.changed, canvas.gone, canvas.lines].some((list) => list?.length > 0)
}
/** Why a preview can't be kept, by what came back; it stays in the talk, and is made again with one press or in other words. */
export const KEEP_WHY = Object.freeze({
  stale: 'Your slate changed after this preview, so it is no longer shown.',
  gone: 'I no longer have this one, so I can’t keep it. Your slate is as it was, and I can make it again.',
  refused: 'The slate didn’t take this one, so nothing was added. I can make it again.',
})
/** Which of those an error of Keep is ('stale' | 'gone' | 'refused'), or null: anything else can simply be tried again. */
export const keepProblem = (error) => (Object.hasOwn(KEEP_WHY, error?.error ?? '') ? error.error : null)
export const NOTHING_MADE = 'Nothing came of that, so there is nothing to keep and your slate is as it was. Say it another way, or try again.'

/** The preview's heading: what it is, in the words a person would use. Never who made it, never a count of nothing. */
export function previewHeading(draft) {
  if (draft.repaints) return `${counted(draft.repaints, 'drawing')} in the design’s colors`
  if (draft.imported) return `${draft.imported.name || 'An imported drawing'}, as ${[draft.imported.notes && counted(draft.imported.notes, 'note'), draft.imported.lines && counted(draft.imported.lines, 'line')].filter(Boolean).join(' and ') || 'a drawing'}`
  if (draft.format === 'design') {
    const kind = plainOf(draft.title) || 'design', name = largestWords(draft)
    return `${an(kind)}${name ? `: ${name}` : ''}`
  }
  if (draft.drawing) {
    const name = plainOf(draft.labels?.[0])
    if (draft.drawing.change) return `${name || 'The drawing'}, changed`
    return name ? `A drawing: ${name}` : 'A drawing'
  }
  if (draft.relaid) return 'A change to the infographic'
  if (draft.picker) return 'An infographic'
  if (draft.smart || draft.component) return `A board${draft.title ? `: ${draft.title}` : ''}`
  if (BOARD_NAMES[draft.format]) return `${BOARD_NAMES[draft.format]}${draft.title ? `: ${draft.title}` : ''}`
  if (draft.format === 'lanes') return `A board${draft.labels?.length ? ` with ${listWords(draft.labels.slice(0, 6))}` : ''}`
  if (draft.mode === 'play') return `A route you can play${draft.labels?.length ? `: ${draft.labels.length > 5 ? `${draft.labels[0]} to ${draft.labels.at(-1)}, ${draft.labels.length} steps` : draft.labels.join(' → ')}` : ''}`
  const notes = draft.canvas?.nodes?.length ?? draft.labels?.length ?? 0, touched = (draft.changes?.length ?? 0) + (draft.canvas?.nodes?.length ? 0 : draft.canvas?.changed?.length && !draft.changes?.length ? draft.canvas.changed.length : 0)
  if (notes && draft.links) return `A drawing with ${counted(notes, 'note')} and ${counted(draft.links, 'line')}`
  if (notes) return counted(notes, 'note')
  if (touched) return `Changes to ${counted(touched, 'note')}`
  if (draft.removed?.length) return `Takes away ${counted(draft.removed.length, 'note')}`
  return draft.links ? counted(draft.links, 'line') : 'A drawing'
}
const an = (kind) => { const low = /^[A-Z][a-z]/.test(kind) ? kind[0].toLowerCase() + kind.slice(1) : kind; return `${/^[aeiou]/i.test(low) ? 'An' : 'A'} ${low}` }

/** The preview's sentence of what was made (the server's `said`), ending once with a full stop; null without one. */
export function previewSaidLine(draft) {
  if (!draft.said) return null
  const line = draft.said.replace(/^Added /, 'Keep this to add ')
  return /[.!?]$/.test(line) ? line : line + '.'
}

/** What to know of a drawing before keeping it: a contact or a price that is not theirs, or one the agent worked out; that it holds examples, or places for what only they know. */
export const previewCheck = (draft) => (draft?.warnings ?? []).filter(({ rule, words }) => words && (rule === 'design_check' || rule === 'own_facts')).map(({ words }) => words).join(' ')

/** Whether the preview asks for cards after Keep: only a board of lanes that comes with none. */
export function previewAsksForCards(draft) {
  // (one that lacks what only they know says itself where its cards come from)
  return draft.format === 'lanes' && !draft.component && !draft.canvas?.workshop?.cards?.length && !draft.warnings?.some(({ rule }) => rule === 'own_facts')
}

/** What the talk remembers of a preview that is no longer its newest answer: what it was, and what was said of it. */
export const previewSaid = (draft, heading = previewHeading(draft)) => [`${heading}.`, asStop(draft.tell || (draft.change && draft.change !== PANE_WORDS.undone ? draft.change : ''))].filter(Boolean).join(' ')

/** Whether a waiting change can be played (ui/components/presentations/previewPlay.mjs): one of a slate somebody presents, or that is asked for as a presentation, or slides. */
export function canPlay(draft) {
  const canvas = draft?.canvas
  if (!canvas || canvas.workshop || canvas.design || canvas.designs || canvas.unseen) return false
  if (!canvas.background && ![canvas.nodes, canvas.changed, canvas.gone, canvas.lines].some((list) => list?.length > 0)) return false
  return Boolean(draft.present || draft.presented || (canvas.nodes ?? []).filter(({ options }) => options?.page && typeof options.page === 'object').length > 1)
}
