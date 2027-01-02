import React from 'react'
import { barColors } from './colors.mjs'
import { useAtomValue } from 'jotai'
import { useTheme } from '@mui/material/styles'
import useMediaQuery from '@mui/material/useMediaQuery'
import { notePos } from 'slateboxjs/operations'
import { workshopDestinations, workshopNodeIds, workshopOverrideCandidate } from 'slateboxjs/workshops/model'
import { placeBar, barMode, barOffWords, cardBar, forNote, raisedOverBar, besideZoom } from '../../../api/common/note-style.mjs'
import { CORNER_RAISED, DOCK_MOVE } from '../../../api/common/corner-dock.mjs'
import { over, OVER } from '../../../api/client/canvas-reserve.mjs'
import { shownBox } from '../../../api/client/shown-box.mjs'
import { boxOf, EDITOR, noteWords } from '../../common/noteWords.mjs'
import NoteBar from './NoteBar'
import LineBar from './LineBar'
import CardBar from './CardBar'
import BoardBar from './BoardBar'
import BoardGear from './BoardGear'
import MaintainedBar from './MaintainedBar'
import { PHOTO_CARD_MOVED } from '../photos/photoBus'
import { groupCrumbName } from '../../../api/common/group-edit.mjs'
import { useBottomTurn } from '../../../api/client/bottom-popups.mjs'
import { conversationOpen, maintainedNoteIds } from '../../jotai/atoms'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import held from '../../../api/common/design/held.mjs'
import { designHere } from '../../../api/common/design/flag.mjs'
import { lazyInside as lazy } from '../../common/guarded'
import { LEARN_STRIPS } from '../learn/learnStripsClear.mjs'
import './bar.css'

// The bar over a page of a design: fetched when one is selected (designs on).
const PageBar = lazy(() => import('../design/PageBar'))
PageBar.what = "The page's bar"
// Where the studio is off its helpers (ui/studioParts.js) are not here, and nothing asks for them.
const NO_STUDIO = { besideControls: () => null, offPage: () => null, useSheetView: () => {}, useTalkView: () => {} }
// The bar over a photo or a drawing on one.
const ThingBar = lazy(() => import('../design/ThingBar'))
ThingBar.what = 'The bar of a photo or a drawing'

// The dot vote / timer and ideas bars along the top of the canvas (Canvas.jsx): the bar keeps clear of them.
const FACILITATION_BARS = '[data-facilitation-bars]'
// What the bar keeps clear of where it can choose: the canvas's own tools, and the buttons of the slate's call.
const TOOLS = over('undo', 'people', 'zoom', 'dock', 'add', 'call')
export function facilitationRects(root = typeof document === 'undefined' ? null : document) {
  const host = root?.querySelector?.(FACILITATION_BARS)
  // The photo layer's card (PhotoLayer.jsx): there too on a phone, at the foot on a computer.
  // and a phone's bar in which an agent's changes are kept or discarded (KeepBar.jsx), at the foot
  const cards = root?.querySelectorAll?.('[data-photo-card], .sb-keep-bar[data-placed=yes]') ?? []
  // and of a course's strips along the top: the course bar, a check's question and result
  const strips = root?.querySelectorAll?.(LEARN_STRIPS) ?? []
  // and of the words that a board was deleted, with their Undo: on a phone they stand where this bar would
  const away = root?.querySelectorAll?.('[data-board-away]') ?? []
  return [...(host?.children ?? []), ...cards, ...strips, ...away].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
}

// The client box of a selected map line. A map line is a stroked <path>; in Firefox getBoundingClientRect over-reports
// a stroked path's box by about twice the stroke width on each side (a Firefox quirk, not the painted extent), so the
// frame sat ~22px too large there against Chromium. getBBox (the geometry, stroke aside) through getScreenCTM is the
// same to the pixel in every browser. Falls back to the client rect when the SVG geometry is not available.
function pathClientRect(el) {
  const box = el.getBBox?.()
  const m = el.getScreenCTM?.()
  if (!box || !m) return el.getBoundingClientRect()
  const pts = [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]
    .map(([x, y]) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f }))
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const top = Math.min(...ys)
  const bottom = Math.max(...ys)
  return { left, top, right, bottom, width: right - left, height: bottom - top }
}

const cornerControls = () => [...document.querySelectorAll(over('zoom', 'undo', 'people', 'addButton'))]
  .map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)

// Undo and who's here on a phone, raised while a bar has their corner (bar.css).
const RAISED = '--sb-raised'
/** The width a phone's bar may have beside the zoom bar (bar.css). */
const ROOM = '--sb-bar-room'
function raise(to) {
  if (to === (parseFloat(document.documentElement.style.getPropertyValue(RAISED)) || 0)) return
  if (to) document.documentElement.style.setProperty(RAISED, `${to}px`)
  else document.documentElement.style.removeProperty(RAISED)
  window.dispatchEvent(new Event(CORNER_RAISED))
}
const IN_CORNER = over('undo', 'people')
/**
 * The box of one of the canvas's tools; one that is raised, or stands on what is (the dock on Undo), where it stands otherwise. How far
 * is read from the page: a raise that moved nothing, taken as done, had the two go up and down until React stopped the bar.
 */
const restBox = (el) => {
  const box = boxOf(el), raised = box && (el.matches(IN_CORNER) ? el : el.matches(OVER.dock) && document.querySelector(OVER.undo))
  const up = raised ? parseFloat(getComputedStyle(raised).marginBottom) || 0 : 0
  return up ? { left: box.left, right: box.right, top: box.top + up, bottom: box.bottom + up } : box
}

const smallMap = () => [...document.querySelectorAll(`#slateCanvas ${OVER.map}`)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)

/**
 * The small bar over whatever is selected on the canvas, drawn from the engine's selection
 * frame (`onSelectionFrame`): a note, several notes, a line, or a workshop card. It sits 12px
 * above the top connect dot (below the selection when there is no room), stays inside the
 * visible canvas, and steps aside while the selection is dragged, resized, turned, panned
 * or zoomed. On a phone it is five buttons whose choices open in sheets from the bottom.
 * `simple`: a touch phone (phoneView.mjs) gets the simple note bar (NoteBar).
 */
export default function StyleBar({
  slate, frame, editable, simple = false, conversation, author, updateNode, updateLine, onAsk, workshop, boards, tick, onBarTick, onChangeBoard: changeBoard, boardAway = null,
  onConnect = null, connectable = null,
  enteredGroup = null,
}) {
  const theme = useTheme()
  // A touch phone on its side keeps the phone's bar too (`simple`).
  const phone = useMediaQuery('(max-width:599.95px)') || simple
  const layerRef = React.useRef(null)
  const barRef = React.useRef(null)
  const [at, setAt] = React.useState(null)
  const [phoneSheet, setPhoneSheet] = React.useState(null)
  const [, setLocalTick] = React.useState(0)
  const v2 = slate?.v2
  const maintained = useAtomValue(maintainedNoteIds)
  const vars = barColors(theme)

  // The same colours for what is drawn outside the bar's layer (the phone's sheets).
  React.useEffect(() => {
    const root = document.documentElement.style
    Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v))
  }, [theme.palette.mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Change this board" for the board the bar is about (a slate holds up to 8; each has its own gear).
  const onChangeBoard = changeBoard ? () => changeBoard(workshop?.boardId ?? 'main') : null
  // What the bar is about.
  const kind = frame?.kind
  const selected = (kind === 'node' || kind === 'nodes') && v2 ? frame.ids.map((id) => v2.getNode(id)).filter(Boolean) : []
  // Notes a recipe keeps up to date take no edits here (owner 2026-12-02): all of them selected, their own
  // bar (the notice, Open, Ask); mixed with others, the edit bar is for the others only.
  const isMaintained = (n) => maintained.has(n.options?.id ?? n.id)
  const keptNotes = selected.filter(isMaintained)
  const allKept = selected.length > 0 && keptNotes.length === selected.length
  const nodes = allKept ? selected : selected.filter((n) => !isMaintained(n))
  const studio = (designHere() && held.bar) || NO_STUDIO
  const selectedCard = workshop?.ready && kind === 'node' && workshop.selection?.kind === 'card' ? workshop.selection.id : null
  const governed = nodes.some((n) => v2?.governanceOf?.(n))
  const line = kind === 'line' ? slate?.getSelectedLine?.() : null
  // A lane of the board selected (its header, or its caption or column, which select it): the board's
  // bar, with "Change this board", for a phone and the keyboard. Only where the board can be changed.
  const selectedLane = workshop?.ready && onChangeBoard && kind === 'node' && nodes.length === 1 && workshop.selection?.kind === 'lane'
    ? workshop.model?.lanes?.find((l) => l.id === workshop.selection.id) : null
  // A map's path picked (outside focus, where a map's paths are fixed): the same bar, "Change this board" (boards S2b).
  const selectedPath = workshop?.ready && onChangeBoard && !workshop.focus && workshop.selection?.kind === 'path'
    ? workshop.selection : null
  const pathEl = selectedPath ? document.querySelector(`#slateCanvas [data-board-link="${CSS.escape(selectedPath.id)}"]`) : null
  const pathRect = pathEl ? pathClientRect(pathEl) : undefined
  const pathFrame = pathRect ? { kind: 'path', ids: [], rect: { left: pathRect.left, top: pathRect.top, right: pathRect.right, bottom: pathRect.bottom,
    width: pathRect.width, height: pathRect.height } } : null
  const stepName = (id) => workshop?.model?.lanes?.find((l) => l.id === id)?.label ?? id
  let what = null
  if (selectedCard) what = 'card'
  else if (selectedLane) what = 'board'
  else if (pathFrame) what = 'path'
  else if (kind === 'line' && line && editable) what = 'line'
  else if (allKept && !governed && editable) what = 'maintained'
  else if (nodes.length && !governed && editable) what = 'note'

  const layerBox = layerRef.current?.getBoundingClientRect()
  const canvasWidth = layerBox?.width ?? window.innerWidth
  const mode = phone ? 'phone' : barMode({ kind: what === 'note' && nodes.length > 1 ? 'nodes' : what ?? 'note', canvasWidth })
  // The card's bar sits above its lane, so the lane's title and the other cards stay readable.
  let anchorTop = null
  if (what === 'card' && v2) {
    const card = workshop.model?.cards?.find((c) => c.id === selectedCard)
    // The workshop's own lane note (a slate's ordinary note may carry the same name).
    const name = card && workshopNodeIds.of(workshop.boardId === 'main' ? undefined : workshop.boardId).lane(card.laneId)
    const lane = card && v2.getAllNodes().find((n) => (n.id === name || n.id.startsWith(`${name}--`)) && v2.governanceOf?.(n))
    if (lane) anchorTop = v2.worldToClient({ x: lane.options.x ?? 0, y: lane.options.y ?? 0 }).y
  }
  // The board's bar sits above the board, clear of its lanes' names.
  if (what === 'board' && v2 && workshop.frame) anchorTop = v2.worldToClient({ x: workshop.frame.x, y: workshop.frame.y }).y
  // Something on a page of a design: the bar stays off the whole page, where there is room beside it (note-style.mjs placeBar `avoid`).
  const onPage = what === 'note' && designHere() && !frame?.avoid && nodes[0]?.options?.pageId ? v2.getNode?.(nodes[0].options.pageId)?.options : null
  const at0 = onPage ? notePos(onPage) : null
  const clearOf = at0 ? [v2.worldToClient(at0), v2.worldToClient({ x: at0.x + onPage.width, y: at0.y + onPage.height })] : null
  const placed = clearOf ? { ...frame, avoid: [{ left: clearOf[0].x, top: clearOf[0].y, right: clearOf[1].x, bottom: clearOf[1].y }] } : frame
  // A page, or words on one, spoken about on a phone: Ask Slatebox has the lower half, and a bar would lie over the page and under
  // the zoom and undo buttons. The tag and its sentences do the bar's work until the conversation is closed.
  const talking = useAtomValue(conversationOpen) && phone && designHere()
  const spoken = talking && what === 'note' && Boolean(nodes[0]?.options?.page || (onPage && !nodes[0].options.image && !nodes[0].options.artwork))
  // a page, or something on one, that is wholly out of view has no bar left behind at the edge
  const ofDesign = designHere() && what === 'note' && nodes.length > 0 && nodes.every((n) => n.options?.page || n.options?.pageId)
  // On a phone a card in the corner would lie over this bar: it waits (bottom-popups.mjs barInUse) for as long as this is selected,
  // not only while the bar has its place. What waits may move the canvas, a moving canvas takes the bar's place away, and a wish
  // that ended with the place brought everything back: 3 to 4 new bars a second, none of which a finger could press.
  useBottomTurn('barInUse', Boolean(phone && what && !spoken && (ofDesign || window.innerHeight <= 500)))
  const cardModel = what === 'card' ? cardBar({
    workshop: workshop.visible ?? workshop.model,
    cardId: selectedCard,
    destinations: workshopDestinations,
    asksFirst: (board, cardId, laneId) => workshopOverrideCandidate(board, cardId, laneId, { by: 'check', at: new Date(0).toISOString() }) !== null,
    editable: workshop.editable,
    canEdit: nodes[0] ? v2?.capabilitiesOf?.(nodes[0])?.canEdit !== false : false,
    author,
    conversation,
    answering: Boolean(workshop.taking),
  }) : null

  const placeNow = React.useRef(null)
  React.useLayoutEffect(() => { placeNow.current = putBar; putBar() })
  function putBar() {
    const layer = layerRef.current
    const bar = barRef.current
    // (Swap and a crop stay open while the view moves under them, and Swap closed, the keyboard is at its button: the bar keeps its place
    // then. Taken down, the drawing in hand ended; and what waits for a crop came back, which moved the view again, without end)
    const kept = ofDesign && (layer?.querySelector('.sb-pop-swap, [data-crop-bar]') || bar?.querySelector('[data-thing-swap]:focus-visible'))
    const set = (next) => (next || !kept) && setAt((prev) => (prev?.left === next?.left && prev?.top === next?.top ? prev : next))
    // on a narrow canvas the small map would lie over this bar: it is put away while part of a page is selected
    document.querySelector('#slateCanvas')?.toggleAttribute('data-narrow-part', Boolean(clearOf) && canvasWidth < 1000)
    // While a call is on, a note being written has its bar where neither covers its words (huddle/useWordsInSight.js).
    const call = slate?.duringCall
    if (!what || spoken || !phone || ofDesign) raise(0)
    if (!layer || !bar || !what || spoken) { call?.bar(null); set(null); return }
    const box = layer.getBoundingClientRect()
    const seen = ofDesign && frame?.rect
    if (seen && (seen.right < box.left || seen.left > box.right || seen.bottom < box.top || seen.top > box.bottom)) { set(null); return }
    bar.style.removeProperty(ROOM) // (measured as wide as it is by itself, then made narrower where the zoom bar stands: besideZoom)
    const size = bar.getBoundingClientRect()
    const beside = what === 'note' ? call?.bar(frame, size) : null
    const planned = placeBar({ frame: what === 'path' ? pathFrame : placed, bar: { width: size.width, height: size.height }, canvas: box, anchorTop, keepClear: facilitationRects() })
    const writing = what === 'note' && kind === 'node' ? noteWords(v2, frame.ids[0]) : null
    let place = planned
    if (beside === 'none') place = null
    else if (writing) place = barOffWords({ places: [beside, planned], bar: size, canvas: box, keepClear: facilitationRects(), ...writing, tools: () => [...document.querySelectorAll(TOOLS)].map(restBox).filter(Boolean) })
    const own = bar.hasAttribute('data-page-bar')
    // (on a phone the bar of what lies on a page comes as low as those controls too, and was under them)
    if (place && (own || (phone && ofDesign))) Object.assign(place, studio.besideControls(place, size, box, cornerControls()))
    const page = place && !phone ? (own ? frame.rect : clearOf && placed.avoid[0]) : null
    if (page) {
      // (the small map lay over More and Delete on a laptop, also where the bar was off the page already)
      Object.assign(place, studio.offPage(place, size, box, page))
      Object.assign(place, studio.besideControls(place, size, box, [...cornerControls(), ...smallMap()]))
    }
    if (place && phone && !ofDesign) {
      // (behind an open panel the zoom buttons wait, bar.css, and keep their place)
      const zoom = shownBox(document.querySelector(OVER.zoom), { waiting: Boolean(layer.querySelector('.sb-pop')) })
      const { room, ...at } = besideZoom({ place, canvas: box, zoom,
        bar: { width: size.width, height: size.height, least: () => {
          if (bar.dataset.mode !== 'phone') return Infinity // (only the phone's own buttons can share less room)
          bar.style.setProperty(ROOM, 'max-content')
          const { width } = bar.getBoundingClientRect()
          bar.style.removeProperty(ROOM)
          return Math.ceil(width)
        } },
        words: writing?.typing ? writing.words : null, keepClear: facilitationRects() })
      if (room) bar.style.setProperty(ROOM, `${room}px`)
      Object.assign(place, at, { width: room ?? size.width })
    }
    // Never a NaN place: NaN !== NaN, so set would take it as new on every render and loop (React #185).
    const ok = place && Number.isFinite(place.left) && Number.isFinite(place.top)
    set(ok ? { left: Math.round(place.left - box.left), top: Math.round(place.top - box.top) } : null)
    // (while the view moves the bar has no place, and they stay where they are: they would jump at every touch)
    if (ok && phone && !ofDesign) raise(raisedOverBar({ bar: { left: place.left, top: place.top, right: place.left + (place.width ?? size.width), bottom: place.top + size.height },
      tools: [...document.querySelectorAll(IN_CORNER)].map(restBox).filter(Boolean) }))
  }
  React.useEffect(() => () => raise(0), [])
  // As a note's words grow, and when the writing ends.
  React.useEffect(() => {
    let frames = []
    const soon = ({ target }) => {
      if (!target?.classList?.contains(EDITOR) || frames.length) return
      const later = (left) => frames.push(requestAnimationFrame(() => { if (left) { later(left - 1); return } frames = []; placeNow.current?.() }))
      later(1)
    }
    for (const type of ['focusin', 'input', 'focusout']) document.addEventListener(type, soon)
    return () => { frames.forEach(cancelAnimationFrame); for (const type of ['focusin', 'input', 'focusout']) document.removeEventListener(type, soon) }
  }, [])
  // The vote and ideas bars at the top of the canvas grow and shrink (a vote starts, results come in):
  // place again when they do, so this bar never ends up over Reveal results.
  const [, setClearTick] = React.useState(0)
  React.useEffect(() => {
    const again = () => setClearTick((t) => t + 1)
    window.addEventListener(PHOTO_CARD_MOVED, again)
    window.addEventListener(DOCK_MOVE, again)
    return () => {
      window.removeEventListener(PHOTO_CARD_MOVED, again)
      window.removeEventListener(DOCK_MOVE, again)
    }
  }, [])
  React.useEffect(() => {
    const bars = what ? [...document.querySelectorAll(`${FACILITATION_BARS},${LEARN_STRIPS}`)] : []
    if (!bars.length || typeof ResizeObserver !== 'function') return undefined
    const watch = new ResizeObserver(() => setClearTick((t) => t + 1))
    bars.forEach((bar) => watch.observe(bar))
    return () => watch.disconnect()
  }, [what])

  // A phone sheet keeps the note in view above it.
  React.useEffect(() => {
    if (!phoneSheet || !frame?.rect || !v2 || ofDesign) return
    requestAnimationFrame(() => {
      const sheet = document.querySelector('.sb-sheet')
      if (!sheet) return
      const top = sheet.getBoundingClientRect().top
      const overlap = frame.rect.bottom + 16 - top
      if (overlap > 0) v2.panBy({ x: 0, y: overlap / (v2.getZoom?.() || 1) })
    })
  }, [phoneSheet]) // eslint-disable-line react-hooks/exhaustive-deps
  studio.useTalkView(v2, talking)
  studio.useSheetView(v2, phone ? phoneSheet : null, ofDesign ? nodes[0] : null)
  React.useEffect(() => { setPhoneSheet(null) }, [frame?.ids?.join(','), phone])

  // A note locked meanwhile (by someone else, before this bar heard of it) takes no style change.
  const send = (pkgs) => {
    updateNode((node) => forNote(node.options, typeof pkgs === 'function' ? pkgs(node) : pkgs), nodes)
    setLocalTick((t) => t + 1)
    onBarTick?.()
  }
  const sendLine = (pkg) => { updateLine(pkg, line); setLocalTick((t) => t + 1) }

  // Keyboard: Tab goes note, its connect dots, then the bar (before the zoom controls and the
  // rest of the page); Shift+Tab goes back; Escape on a bar button goes back to the note, which
  // stays selected.
  const ids = frame?.ids?.join(',') ?? ''
  React.useEffect(() => {
    if (!what) return undefined
    const noteEl = () => {
      const id = what === 'line' ? frame?.line?.nodeId : frame?.ids?.[0]
      return id ? document.querySelector(`#slateCanvas [data-node-id="${CSS.escape(id)}"]`) : null
    }
    const key = (event) => {
      const bar = barRef.current
      if (!bar || (event.key !== 'Tab' && event.key !== 'Escape')) return
      const active = document.activeElement
      const items = [...bar.querySelectorAll('[data-roving]')].filter((el) => !el.disabled && el.offsetParent !== null)
      const inBar = items.includes(active)
      // The note's connect dots of this selection, in order (the engine puts them right after the note).
      const dots = () => {
        const n = noteEl()
        const r = n?.getBoundingClientRect()
        return r ? [...document.querySelectorAll('#slateCanvas .connection-handle')].filter((d) => {
          const box = d.getBoundingClientRect()
          return box.width > 0 && box.left >= r.left - 40 && box.right <= r.right + 40 && box.top >= r.top - 60 && box.bottom <= r.bottom + 60
        }) : []
      }
      if (event.key === 'Tab' && !event.shiftKey && !inBar) {
        // Note, its connect dots, then the bar: Tab from the last dot (or from the note when it
        // has no dots) comes here. The engine may already have moved focus in the same press,
        // so the press's own target is what counts.
        if (document.querySelector('.sb-inline-editor')) return
        const from = event.target instanceof Element ? event.target : active
        const list = dots()
        const fromNote = from?.closest?.('#slateCanvas [data-node-id]')
        const lastDot = list.length && from === list[list.length - 1]
        const noteWithoutDots = fromNote && frame?.ids?.includes(fromNote.getAttribute('data-node-id')) && !list.length
        if (!lastDot && !noteWithoutDots) return
        const first = items.find((el) => el.tabIndex === 0) ?? items[0]
        if (!first) return
        event.preventDefault()
        event.stopImmediatePropagation()
        first.focus()
      } else if (event.key === 'Tab' && event.shiftKey && inBar && what !== 'line') {
        // Back to the last connect dot, or the note.
        const list = dots()
        const back = list[list.length - 1] ?? noteEl()
        if (!back) return
        event.preventDefault()
        event.stopPropagation()
        back.focus({ preventScroll: true })
      } else if (inBar && ((event.key === 'Tab' && event.shiftKey) || event.key === 'Escape')) {
        // An open popover closes first (its own Escape); the next Escape comes here.
        if (event.key === 'Escape' && document.querySelector('.sb-pop')) return
        const n = noteEl()
        if (!n) return
        event.preventDefault()
        event.stopPropagation()
        n.focus({ preventScroll: true })
      }
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [what, ids]) // eslint-disable-line react-hooks/exhaustive-deps

  // Inside a group: which note of it is being edited, and the way back out (Escape does the same).
  const crumbNote = enteredGroup && selected.length === 1 ? groupCrumbName(selected[0]) : null
  const crumb = enteredGroup && editable ? (
    <div className="sb-group-crumb" role="status" data-entered-group={enteredGroup}>
      <span className="sb-group-crumb-path">
        <span>Group</span>
        {crumbNote && <><span aria-hidden="true">›</span><span className="sb-group-crumb-note">{crumbNote}</span></>}
      </span>
      <button type="button" className="sb-group-crumb-exit" onClick={() => slate?.exitGroup?.()}>
        Exit group <kbd>Esc</kbd>
      </button>
    </div>
  ) : null

  const noteRect = frame?.rect ?? null
  const noteBar = what === 'note' ? (
    <NoteBar slate={slate} nodes={nodes} mode={mode} simple={simple && mode === 'phone'} send={send} onAsk={onAsk} canAsk={conversation}
      layer={layerRef.current} barRef={barRef} noteRect={noteRect} phoneSheet={phoneSheet} setPhoneSheet={setPhoneSheet}
      onConnect={onConnect} connectable={connectable} />
  ) : null
  // a page (or a design's plain background, with its parts): the page's bar decides, and gives way to the note's
  const page = noteBar && designHere() && nodes.some((n) => n.options?.page || n.options?.sbRole === 'background')
  const [only] = nodes.length === 1 ? nodes : []
  const thing = noteBar && !page && designHere() && only?.options?.pageId && (only.options.image || only.options.artwork)
  const OfDesign = page ? PageBar : thing ? ThingBar : null
  const hidden = !at
  // A phone's sheet about something of a design does the bar's work: the bar would lie over the page shown above it. It is
  // hidden and stays (taken down while the view moves for a taller sheet, it took the fonts just opened in the sheet with it).
  const covered = phone && ofDesign && Boolean(phoneSheet)
  // A sheet is part of its bar and makes the foot of the screen wait: it stays, whatever moves the canvas under it.
  const stays = phone && Boolean(phoneSheet)
  const style = { left: at?.left ?? -9999, top: at?.top ?? -9999, visibility: hidden || covered ? 'hidden' : 'visible' }
  return (
    <div ref={layerRef} className="sb-style-layer" style={vars} data-tick={tick}>
      {crumb}
      {what && (stays || !(hidden && frame?.moving)) && (
        <div style={{ position: 'absolute', ...style }} className="sb-style-anchor" data-placement-ready={at ? 'true' : 'false'}>
          {OfDesign ? (
            <React.Suspense fallback={null}>
              <OfDesign slate={slate} nodes={nodes} mode={mode} onAsk={onAsk} canAsk={conversation} layer={layerRef.current} barRef={barRef} noteRect={noteRect}
                phoneSheet={phoneSheet} setPhoneSheet={setPhoneSheet} onReady={() => setLocalTick((t) => t + 1)} fallback={noteBar} />
            </React.Suspense>
          ) : noteBar}
          {what === 'line' && (
            <LineBar slate={slate} line={line} mode={mode} sendLine={sendLine} layer={layerRef.current} barRef={barRef} noteRect={noteRect} />
          )}
          {what === 'board' && (
            <BoardBar title={workshop.model.title} lane={selectedLane.label} mode={mode} barRef={barRef}
              onChangeBoard={onChangeBoard} onAsk={() => onAsk(nodes, { card: true })} board={workshop} away={boardAway} />
          )}
          {what === 'path' && (
            <BoardBar title={workshop.model.title} path={`${stepName(selectedPath.from)} to ${stepName(selectedPath.to)}`} mode={mode} barRef={barRef}
              onChangeBoard={onChangeBoard} />
          )}
          {/* Notes a recipe keeps up to date: "These notes update automatically" and Stop updating, over the bar
              (under it when the bar is near the top of the canvas); enterprise code, nothing elsewhere. */}
          {what === 'maintained' && (
            <MaintainedBar slate={slate} nodes={nodes} mode={mode} barRef={barRef} onAsk={onAsk} canAsk={conversation} editable={editable} />
          )}
          {(what === 'note' || what === 'card') && at && !frame?.moving && (
            <EnterpriseSlot name="note.recipes" slate={slate} noteIds={frame?.ids ?? []} editable={editable} placement={at.top < 160 ? 'below' : 'above'} />
          )}
          {what === 'card' && cardModel.controls.length > 0 && (
            <CardBar bar={cardModel} mode={mode} layer={layerRef.current} barRef={barRef} noteRect={noteRect}
              onEdit={() => nodes[0]?.editor?.startInline?.()}
              onMove={(laneId) => workshop.move?.(selectedCard, laneId)}
              onAsk={() => onAsk(nodes, { card: true })}
              onRemove={() => workshop.removeCard?.(selectedCard)} />
          )}
        </div>
      )}
      {/* The gear over each board, on a laptop: "Change this board", and the board's menu. */}
      {changeBoard && !phone && (boards?.length ? boards : workshop ? [workshop] : []).map((board) => board.ready && board.frame && (
        <BoardGear key={board.boardId ?? 'main'} v2={v2} board={board} layer={layerRef.current} away={boardAway}
          onChangeBoard={() => changeBoard(board.boardId ?? 'main')} />
      ))}
    </div>
  )
}
