import { useCallback, useEffect, useRef } from 'react'
import { compat } from 'slateboxjs'
import { PREVIEW_CAPTION, PREVIEW_GOES, READABLE_ZOOM, draftShownBox, showingPreview, previewArtwork, previewBoardOf, previewCaption, previewPlace, previewShown, previewView, previewWhole } from '../../api/common/conversation-preview.mjs'
import { movedClear, overlaps, wholeView } from '../../api/common/fit-clear.mjs'
import { columnLayout, workshopStyle } from '../../api/common/workshop-look.mjs'
import { PREVIEW_GONE, PREVIEW_SHOWN, holdView, keptHere, letGo, previewOnShow, sheetUnderCanvas } from '../../api/client/kept-view.mjs'
import { overCanvas, previewCamera, releaseView, viewOf } from '../common/previewCamera.mjs'
import { LOOK, lookAt } from '../common/beforeAfter.mjs'
import { paintGround } from '../common/previewGround.mjs'
import { drawBoard } from './workshop/boardRender'

// A preview note is drawn but not part of the slate: nobody can select, move, edit, connect or
// delete it, and the engine leaves it out of saves, undo, exports and what it sends to collaborators.
const inert = Object.freeze({ canMove: false, canResize: false, canRotate: false, canDelete: false, canDuplicate: false,
  canConnect: false, canEditText: false, canSelect: false, persist: false, exportable: false })

// Every preview (a drawing, notes, a flow, a board, a proposal) leaves the same way: a board that waited to be fitted while
// it was up hears that it can (useWorkshopOnCanvas.js).
const said = (engine, kept) => engine.element?.dispatchEvent?.(new CustomEvent(PREVIEW_GONE, { detail: { kept } }))

// The fonts a design's preview has waited for already: the next ones to choose from are drawn without a wait.
const fontsIn = new Set()
const fontsOf = notes => [...new Set(notes.filter(({ options: o }) => o.text && o.fontFamily).map(({ options: o }) => `${o.fontStyle ?? ''} ${o.fontWeight ?? ''} ${o.fontFamily}`))]

/**
 * Draw a conversation preview on the live slate (`engine`, the page's v2 Slate) as native notes
 * and connectors, plainly marked as a preview, until `preview` changes or the page leaves.
 *
 * `preview` is { canvas } for a draft from nativeCanvas.preview (drawn in full, in the places
 * Keep would put it), or { frame, focus } for a proposal the canvas already shows in place (a
 * workshop's proposal), which only gains the caption above `frame`. `landing` with a `canvas`: it is being saved on an empty
 * slate this moment, and is drawn as it will be. `focus` is what the proposal
 * changes (boxes, most context first; see previewShown), brought into view when the whole cannot be
 * read at once (stacked lanes on a phone).
 *
 * Once kept (`keepView()`, or stayAtPreview in kept-view.mjs) the view stays with what was made when the preview goes,
 * instead of returning to where the person was. Returns `keepView()`, for the page to call as a drawing on show is kept; it
 * answers { page, small } (page: a flyer, a menu, one thing to look at whole; small: a phone's canvas has no room to read
 * it above Ask Slatebox), or null with no drawing on show.
 */
export default function useConversationPreview(engine, preview, { plainCards = false } = {}) {
  const shown = useRef(null)
  useEffect(() => () => { if (engine) { releaseView(engine); letGo(engine) } }, [engine])
  // The slate's own background, where the change touches it: the whole canvas is what is looked at, with other changes or alone.
  const background = preview?.canvas?.background ?? null
  useEffect(() => {
    if (!engine || !background) return undefined
    const paint = () => paintGround(engine, background), heard = ({ detail }) => paintGround(engine, detail.at === 'before' ? null : background)
    paint()
    window.addEventListener(LOOK, heard)
    return () => { window.removeEventListener(LOOK, heard); paintGround(engine, null) }
  }, [engine, background])
  useEffect(() => {
    if (!engine || !preview || typeof engine.setDragPolicy !== 'function') return undefined
    const existing = engine.freeNodes().map(({ id, options: o }) => ({ id, x: o.x, y: o.y, width: o.width, height: o.height }))
    const had = new Set(existing.map(({ id }) => id))
    // A whole board (a library add, an interactive route) is drawn by the board renderer itself, see-through in
    // its dashed "Preview · not added yet" frame: every kind of board shows, a plan's bars and grid included.
    const draftBoard = preview.canvas ? previewBoardOf(preview.canvas, existing) : null
    if (draftBoard) return drawBoardDraft(engine, draftBoard, preview, plainCards)
    let artwork
    try {
      // A workshop draft's cards are drawn as the kept board's will be: as this slate's own notes (workshop-look.mjs).
      artwork = preview.canvas ? previewArtwork(preview.canvas, existing, workshopStyle(engine.freeNodes?.() ?? [], { plainCards }), { landing: preview.landing === true }) : { notes: [], links: [], bounds: preview.frame }
    } catch (err) {
      console.warn('The preview could not be drawn on the canvas.', err)
      return undefined
    }
    // (a change of the background alone has no notes to draw)
    if (!artwork.bounds) return undefined
    // A proposal for a board already here (no canvas of its own, only that board's frame) is a change, not an addition,
    // and so are drawings painted anew.
    const change = !preview.canvas || Boolean(artwork.change)
    const alone = !existing.length && !engine.nodes?.allNodes?.length
    // (what is on its way onto an empty slate already is no preview to decide on: no caption)
    const caption = preview.landing ? null : artwork.caption ?? previewCaption(artwork.bounds, { change })
    const designed = Boolean(preview.canvas?.design || preview.canvas?.designs)
    const notes = [...artwork.notes, ...(caption ? [caption] : [])]
    const wanted = new Set(notes.map(note => note.options.id))
    const owned = new Map()
    const linked = new Map()
    const covered = new Set()
    let gone = false
    // Before: the preview is out of sight and what it covers is there again (BeforeAfter.jsx)
    let before = false
    let drawing = Promise.resolve()
    const mine = { page: Boolean(artwork.page), kept: false, small: () => sheetUnderCanvas() && viewOf(engine)?.zoom < READABLE_ZOOM * 0.99 }
    if (preview.canvas) shown.current = mine

    const release = engine.setDragPolicy({
      governs: node => (wanted.has(node?.id) ? inert : null),
      onEnd: () => ({ accept: false }),
      // A load from the room replaced every note, the preview's too: draw it again.
      // (one taken down for the run that keeps it stays down: an Undo of that Keep replaces every note too)
      onNotesReplaced() { if (gone) return; owned.clear(); linked.clear(); draw(false) },
    })

    function mark(node, note) {
      const group = node.svgGroup?.node
      if (!group) return
      group.style.pointerEvents = 'none'
      if (note.overlay) return
      // A drawing painted anew takes the place of the one it changes, at its height in the stack, while it is on show.
      const under = note.over && engine.nodes.one(note.over)?.svgGroup?.node
      if (under) {
        under.after(group)
        covered.add(under)
      }
      if (note.options.id.startsWith(PREVIEW_CAPTION)) group.setAttribute('aria-hidden', 'true')
      else {
        group.setAttribute('data-conversation-preview', '')
        if (!preview.landing) group.setAttribute('aria-label', 'Preview, not kept yet: ' + String(note.options.text ?? ''))
      }
    }

    // the slate's own lines that are drawn again or go: out of sight while the change is on show, each with its words and handles
    const unlined = new Set()
    function ownLines() {
      for (const { parentId, id, childId } of artwork.unlined ?? []) {
        const line = engine.nodes.one(parentId)?.connector?.getConnections?.().find(c => (id == null ? c.target?.id === childId : c.id === id))?.connectable
        const handles = [line?.sourceHandle, line?.targetHandle].flatMap(one => [one?.element, one?.glyph])
        for (const part of [line?.connector, line?.hitArea, line?.label, line?.labelBg, ...handles]) if (part?.node) unlined.add(part.node)
      }
      return unlined
    }

    function look() {
      for (const part of ownLines()) if (before) part.style.removeProperty('visibility'); else part.style.visibility = 'hidden'
      for (const id of artwork.gone ?? []) { const node = engine.nodes.one(id)?.svgGroup?.node; if (node) { covered.add(node); node.setAttribute(PREVIEW_GOES, '') } }
      for (const under of covered) if (before) under.style.removeProperty('opacity'); else under.style.opacity = '0'
      const parts = [...owned.values()].map(node => node.svgGroup)
      for (const [id, holder] of linked) { const line = holder.connector?.getConnections?.().find(c => c.id === id)?.connectable; parts.push(line?.connector, line?.hitArea, line?.label, line?.labelBg) }
      for (const part of parts) if (part?.node) part.node.style.visibility = before ? 'hidden' : ''
    }
    // (a new preview starts with what it changes, whatever the last one was looked at as)
    lookAt('after')
    const heard = ({ detail }) => { before = detail.at === 'before'; look() }
    window.addEventListener(LOOK, heard)

    function connect() {
      engine.withPolicyAuthority(() => {
        for (const { holderId, targetId, association, asIs } of artwork.links) {
          if (linked.has(association.id)) continue
          const holder = owned.get(holderId), target = owned.get(targetId) ?? engine.nodes.one(targetId)
          if (!holder?.relationships || !target?.svgGroup) continue
          holder.relationships.addAssociation(target, compat.v1AssociationToV2(association))
          linked.set(association.id, holder)
          // Dashed like the preview's outlines, and as inert as its notes: no press selects,
          // re-plugs or deletes it (the engine does this itself for a line between two governed notes). One that was
          // there and only leaves from another place keeps its own look.
          const line = holder.connector?.getConnections?.().find(c => c.id === association.id)?.connectable
          line?.connector?.attr?.({ ...(!asIs && { 'stroke-dasharray': '8 6' }), 'pointer-events': 'none', 'data-governed': 'line' })
          line?.hitArea?.attr?.({ 'pointer-events': 'none' })
        }
      })
      engine.notifyNodeChanged?.()
    }

    // Bring the preview into view at a size that can be read (see previewView), a page of a design whole and clear of what
    // floats over the canvas (wholeView), a small drawing too where there is room for it (movedClear), and one on a slate
    // with nothing else on it in the middle (previewPlace); and give the person's view back when it goes (previewCamera.mjs).
    const whole = previewWhole(artwork.bounds, caption, preview.focus)
    const camera = previewCamera(engine, (view, { again, kept, zoom }) => {
      const size = { w: view.rect.width, h: view.rect.height }, reserved = overCanvas(view.rect)
      // On a phone, someone far out (a board, a flyer at a quarter of its size) could read none of it at their size: it is
      // shown whole, as large as there is room for, up to a size that can be read. Discard gives their view back.
      if (preview.canvas && !artwork.page && zoom < READABLE_ZOOM && sheetUnderCanvas()) {
        return wholeView({ content: kept ? artwork.bounds : whole, view, size, reserved, maxZoom: READABLE_ZOOM, again: again || (!kept && view.zoom < READABLE_ZOOM) })
      }
      // Kept there at a size only a phone shows it at (previewPlace): whole still, larger as the canvas grows.
      if (kept && preview.canvas && !artwork.page && mine.small()) return wholeView({ content: artwork.bounds, view, size, reserved, maxZoom: READABLE_ZOOM, again })
      const box = previewShown(whole, preview.focus ?? null, view)
      if (alone && !change && !kept && !(artwork.page && zoom < READABLE_ZOOM)) {
        // (the canvas changed size meanwhile: from their own zoom again, not the one it was shown at)
        const theirs = again ? { x: view.cx - size.w / zoom / 2, y: view.cy - size.h / zoom / 2, width: size.w / zoom, height: size.h / zoom, zoom } : view
        return previewPlace({ art: artwork.bounds, box, view: theirs, bars: reserved, center: true, ...(artwork.page && { readable: 0 }), sheetUnder: sheetUnderCanvas() }) ?? (again ? theirs : null)
      }
      if (artwork.page) return wholeView({ content: kept ? artwork.bounds : whole, view, size, reserved, maxZoom: Math.max(zoom, READABLE_ZOOM), again })
      const read = whole && previewView(box, view, { sheetUnder: sheetUnderCanvas() })
      return movedClear({ content: kept ? artwork.bounds : whole, view: read || view, size, reserved }) ?? read
    }, { hold: Boolean(preview.canvas),
      // a note that was not here before, wherever it stands now, or one of theirs that the drawing changed in its place
      made: () => engine.freeNodes().some(({ id, options: o }) => !had.has(id) || overlaps({ x: o.x, y: o.y, width: o.width, height: o.height }, artwork.bounds)) })
    // The preview goes. Kept, the view stays: to the pixel where it can be read, and growing with the canvas where it cannot
    // yet; a change to what is there leaves it as the person has it.
    function leave() {
      const kept = keptHere(engine) || mine.kept
      if (shown.current === mine) shown.current = null
      previewOnShow(engine, null)
      try {
        if (!kept) camera.end()
        else if (change) camera.leave()
        else if (viewOf(engine)?.zoom < READABLE_ZOOM * 0.99 && (artwork.page || mine.small())) camera.keep()
        else camera.rest(hears => holdView(engine, artwork.bounds, undefined, hears))
      } catch { /* The page is leaving. */ }
      said(engine, kept)
    }

    function draw(show) {
      const waiting = []
      engine.withPolicyAuthority(() => {
        for (const note of notes) {
          const id = note.options.id
          if (owned.has(id)) continue
          const node = engine.nodes.add(compat.v1NodeToV2(note.options))
          owned.set(id, node)
          waiting.push(Promise.resolve(node.ready).then(() => {
            if (gone || owned.get(id) !== node) return
            node.applyGovernance?.()
            mark(node, note)
          }).catch(() => undefined))
        }
      })
      drawing = Promise.all([drawing, ...waiting]).then(() => {
        if (gone) return
        connect()
        look()
        if (!show) return
        previewOnShow(engine, artwork.bounds)
        camera.show()
        engine.element?.dispatchEvent?.(new CustomEvent(PREVIEW_SHOWN))
      })
    }
    // a design's words are fitted with its own fonts, so those are in first; one that has them is drawn at once
    const fonts = designed ? fontsOf(notes).filter(font => !fontsIn.has(font)) : []
    if (!fonts.length) draw(true)
    else import('./presentations/slateFaces.mjs').then(faces => faces.loadSlateFaces({ nodes: notes }, { timeoutMs: 2500 })).catch(() => null)
      .then(() => { fonts.forEach(font => fontsIn.add(font)); if (!gone) draw(true) })

    // Its notes off the canvas: when it goes, or right before the run that keeps it is drawn (takeDownPreviewsOf).
    function takeDown() {
      gone = true
      window.removeEventListener(LOOK, heard)
      engine.withPolicyAuthority(() => {
        for (const [id, holder] of linked) holder.relationships?.removeAssociation(id)
        for (const [id, node] of owned) if (engine.nodes.one(id) === node) engine.nodes.remove(id)
      })
      // (kept, the real notes came in over the preview's: the lines, laid over its frame, would stay under the real one)
      engine.keepLinesUnderNotes?.()
      for (const under of covered) { under.style.removeProperty('opacity'); under.removeAttribute(PREVIEW_GOES) }
      for (const part of unlined) part.style.removeProperty('visibility')
      linked.clear()
      owned.clear()
    }
    const forget = showingPreview(engine, [...wanted], takeDown)

    return () => {
      forget()
      takeDown()
      // What was kept is drawn while the preview is still up, so its lines were placed among the preview's notes; taking a
      // note away does not place them again, and they would stay hidden behind the page just kept.
      engine.keepLinesUnderNotes?.()
      release()
      leave()
      engine.notifyNodeChanged?.()
    }
  }, [engine, preview, plainCards])
  return useCallback(() => {
    if (!shown.current) return null
    shown.current.kept = true
    return { page: shown.current.page, small: Boolean(shown.current.small()) }
  }, [])
}

/**
 * Draw a board draft with attachWorkshop (`draft: true`, view-only, in the scope `pv`) where Keep will put it, bring its
 * frame into view, and take it away (and give the view back) when the preview goes. Its kit and rules load first.
 */
function drawBoardDraft(engine, { workshop, origin }, preview, plainCards = false) {
  let gone = false
  let board = null
  const alone = !engine.nodes?.allNodes?.length
  const camera = previewCamera(engine, view => {
    // On a phone the toolbar's floating buttons lie over the canvas's top (52px, as for a board's own fit).
    const whole = draftShownBox(board.frame, { zoom: view.zoom, above: view.rect.width < 600 ? 52 : 0 })
    return previewPlace({ art: board.frame, box: previewShown(whole, preview.focus ?? null, view), view, bars: overCanvas(view.rect), center: alone, sheetUnder: sheetUnderCanvas() })
  }, { hold: false })
  ;(async () => {
    try {
      // The one renderer (boardRender.js): the same kit, rules and layout as the kept board, drawn as a draft.
      const width = engine.element?.clientWidth || window.innerWidth
      const drawn = await drawBoard(engine, workshop, { how: 'draft', origin, width, style: workshopStyle(engine.freeNodes?.() ?? [], { plainCards }) })
      if (gone) { drawn.destroy(); return }
      board = drawn
      // On a phone, the columns the board Keep adds has there (useWorkshopOnCanvas.js layoutFor); a board with a kit lays itself out.
      if (width < 600 && !workshop.kind) board.setLayout(columnLayout(width, workshop))
      await board.whenDrawn()
      if (gone) return
      // Into view at a size that can be read, the dashed frame and its tag included; the person's view comes back after.
      previewOnShow(engine, board.frame)
      camera.show()
    } catch (err) {
      console.warn('The preview could not be drawn on the canvas.', err)
    }
  })()
  return () => {
    gone = true
    const kept = keptHere(engine), box = board?.frame
    previewOnShow(engine, null)
    try { board?.destroy() } catch { /* The slate is already gone. */ }
    try {
      if (!kept) camera.end()
      else { camera.leave(); if (box) holdView(engine, box) }
    } catch { /* The page is leaving. */ }
    said(engine, kept)
  }
}
