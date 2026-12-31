// What agents suggest for a note that stands already: under the note one row for each change, with the agent's name, what it
// suggests, and its own Keep and Discard. Pointing at a row, or coming to its buttons with the keyboard, shows that change on the
// note. The rows stand on no note and on no other rows (note-suggestions.mjs), and go with their note as the view moves.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTheme } from '@mui/material/styles'
import { agentName } from 'slateboxjs/presence'
import Hexagon from '../AgentMark'
import { agentColor } from '../agentPresenceAtoms.mjs'
import { barColors } from '../stylebar/colors.mjs'
import { OVER } from '../../../api/client/canvas-reserve.mjs'
import { shownBox } from '../../../api/client/shown-box.mjs'
import { buttonsFor, leadLine, noteRows, onItsNote, placeRows, removeSays } from '../../../api/common/note-suggestions.mjs'
import { SUGGESTED_PREFIX, writesIn } from '../../common/suggestedNote.mjs'
import SuggestedNotes from './SuggestedNotes'
import { ownKeys, useKeysBack } from './ownKeys.mjs'
import './note-rows.css'

/** After a row has gone the next one stands where it stood: a second press right after was meant for the first. So is one right after a row moved, or would now do something else. */
export const SETTLE_MS = 400
/** How long after an answer its row may still go, for the keyboard to go on at the next one. */
const GOES_MS = 1000
const CHROME = [OVER.undo, OVER.people, OVER.dock, OVER.zoom, OVER.add].join()
const stop = (event) => event.stopPropagation()

/** Marks a line whose words don't all fit: they are read whole in a line of their own while its row is pointed at. */
const isCut = (line) => { if (line) line.parentElement.toggleAttribute('data-cut', line.scrollWidth > line.clientWidth + 1 || line.textContent.includes('…')) }

const boxOf = (node) => {
  const { x, y, width: w, height: h } = node?.options ?? {}
  return [x, y, w, h].every(Number.isFinite) ? { x, y, w, h } : null
}
const notesOf = (engine) => (engine?.nodes?.allNodes ?? []).filter(({ id }) => !String(id).startsWith(SUGGESTED_PREFIX))

/** Whether the canvas has had time to draw its notes: from then on one that isn't there is gone. */
export function useLoaded(element) {
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    setLoaded(false)
    if (!element) return undefined
    const timer = setTimeout(() => setLoaded(true), 4000)
    return () => clearTimeout(timer)
  }, [element])
  return loaded
}

/** engine: the canvas's; actions: the waiting changes as they are drawn; canEdit; drawnBoxes(): what else the canvas draws of them (its frames' labels); decide(decision, row). */
export default function NoteRows({ engine, actions, canEdit, drawnBoxes, decide }) {
  const theme = useTheme(), element = engine?.element ?? null
  const [seen, setSeen] = useState(0) // the notes changed: what the rows say is read again
  const known = useRef(new Map()) // each note as it was last there: a change that no longer fits is said where its note stood
  const loaded = useLoaded(element)
  const groups = useMemo(() => {
    const noteOf = (id) => {
      const o = engine?.getNode?.(id)?.options
      if (o) known.current.set(id, { box: boxOf({ options: o }), text: o.text })
      return o ? { ...o, foregroundColor: o.fontColor ?? o.foregroundColor } : null
    }
    // (a slate that is still opening has not drawn its notes yet: none of them is called gone)
    return element ? noteRows(actions, noteOf, agentName).filter(({ nodeId, rows }) => loaded || known.current.has(nodeId) || rows.every(({ fits }) => fits !== 'gone'))
      .map((one) => ({ ...one, text: one.text || String(known.current.get(one.nodeId)?.text ?? '') })) : []
  }, [element, actions, seen, loaded]) // eslint-disable-line react-hooks/exhaustive-deps
  const cards = useRef(new Map()), leads = useRef(new Map()), placed = useRef(new Map()), hovered = useRef(null)
  const [layer, setLayer] = useState(null), since = useRef(0)
  const shown = groups.length > 0, waits = (actions ?? []).length > 0

  // Where every note's rows stand. `full` looks for the places anew; else they go along with their notes (a view that moves).
  const put = useCallback((full) => {
    const box = engine?.canvas?.viewbox?.(), rect = element?.getBoundingClientRect()
    if (!box || !(box.width > 0) || !(rect?.width > 0)) return
    const k = rect.width / box.width, view = { width: rect.width, height: rect.height }
    const at = (one) => one && { x: (one.x - box.x) * k, y: (one.y - box.y) * k, w: one.w * k, h: one.h * k }
    const list = groups.map(({ nodeId }) => ({ id: nodeId, note: at(boxOf(engine.getNode?.(nodeId)) ?? known.current.get(nodeId)?.box), card: cards.current.get(nodeId) })).filter(({ card }) => card)
    // (a place is remembered from the edge of the note it stands at, so it holds while the note grows and shrinks with the view)
    const edge = (note, side) => ({ x: side === 'right' ? note.x + note.w : note.x, y: side === 'under' ? note.y + note.h : note.y })
    if (full) {
      const chrome = [...document.querySelectorAll(CHROME)].map((one) => shownBox(one)).filter(Boolean).map((one) => ({ x: one.left - rect.left, y: one.top - rect.top, w: one.right - one.left, h: one.bottom - one.top }))
      // (and where a note would go, as long as that is shown without pointing)
      const goes = groups.map((group) => { const o = boxOf(engine.getNode?.(group.nodeId)), to = onItsNote(group, null)?.item.changes; return o && to ? { x: to.x ?? o.x, y: to.y ?? o.y, w: to.width ?? o.w, h: to.height ?? o.h } : null })
      const taken = [...notesOf(engine).map(boxOf), ...goes, ...(drawnBoxes?.() ?? [])].filter(Boolean).map(at)
      const places = placeRows(list.map(({ id, note, card }) => ({ id, note, w: card.offsetWidth, h: card.offsetHeight, was: placed.current.get(id) })), [...taken, ...chrome], view)
      placed.current = new Map(list.map(({ id, note }) => {
        const place = places.get(id), from = place && note && edge(note, place.side)
        return [id, place && { ...place, ...(from && { dx: place.x - from.x, dy: place.y - from.y }) }]
      }))
    }
    for (const { id, note, card } of list) {
      const place = placed.current.get(id), from = place && note && edge(note, place.side)
      const now = place && { ...place, ...(from && { x: from.x + place.dx, y: from.y + place.dy }) }
      card.style.visibility = now ? '' : 'hidden'
      if (now) card.dataset.whole = now.side === 'over' && now.y > 90 ? 'over' : 'under'
      const to = now && `translate(${Math.round(now.x)}px, ${Math.round(now.y)}px)`
      if (full && to && card.style.transform && card.style.transform !== to) since.current = performance.now()
      if (to) card.style.transform = to
      const lead = leads.current.get(id), line = leadLine(note, now)
      if (lead) {
        lead.style.display = line ? '' : 'none'
        if (line) Object.assign(lead.style, { transform: `translate(${Math.round(line.x)}px, ${Math.round(line.y)}px)`, width: `${Math.max(1, Math.round(line.w))}px`, height: `${Math.max(1, Math.round(line.h))}px` })
      }
    }
  }, [engine, element, groups, drawnBoxes])
  useLayoutEffect(() => { if (shown) put(true) }, [shown, put])

  useEffect(() => {
    const svg = engine?.canvas?.node
    if (!waits || !svg) return undefined
    const moved = new MutationObserver(() => put(false))
    moved.observe(svg, { attributes: true, attributeFilter: ['viewBox'] })
    const read = () => {
      const sum = notesOf(engine).reduce((all, node) => { const box = boxOf(node); return box ? all + box.x * 3 + box.y * 5 + box.w * 7 + box.h * 11 : all }, 0)
      const about = groups.map(({ nodeId }) => { const o = engine.getNode?.(nodeId)?.options; return o ? [o.x, o.y, o.width, o.height, o.text, o.backgroundColor, o.fontColor, o.borderColor, o.shape, writesIn(engine, nodeId)] : null })
      return { notes: JSON.stringify([sum, about]), view: `${svg.getAttribute('viewBox')} ${element.clientWidth} ${element.clientHeight}` }
    }
    let was = read(), last = was
    const timer = setInterval(() => {
      const now = read()
      // the view stands still again (or a note changed), and nobody is about to press a row: the places are looked for anew
      if (now.notes !== was.notes) { was = now; last = now; setSeen((n) => n + 1) }
      else if (now.view === last.view && now.view !== was.view && !hovered.current) { was = now; put(true) }
      last = now
    }, 200)
    return () => { moved.disconnect(); clearInterval(timer) }
  }, [engine, element, waits, groups, put])

  // The change that is pointed at, on its note.
  const [pointed, setPointed] = useState(null)

  // A row that was decided with the keyboard goes, and the keyboard goes on at the next one, unless it is at work somewhere else by then.
  const [busy, setBusy] = useState(null), next = useRef(null)
  useKeysBack(layer, () => { next.current = null })
  const asks = JSON.stringify(groups.flatMap(({ rows }) => rows.map(({ itemId, item, words }) => [itemId, item.kind, item.changes ?? null, words])))
  useLayoutEffect(() => {
    since.current = performance.now()
    if (next.current === null || !layer) return
    const { index, from } = next.current, at = document.activeElement
    if (layer.querySelector(`[data-note-row="${CSS.escape(from)}"]`)) return
    next.current = null
    if (at && at !== document.body && !layer.contains(at)) return
    const rows = [...layer.querySelectorAll('[data-note-row]')]
    rows[Math.min(index, rows.length - 1)]?.querySelector('button')?.focus({ preventScroll: true })
  }, [asks]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!element || !shown) return null
  const press = (decision, one) => async (event) => {
    if (busy || performance.now() - since.current < SETTLE_MS) return
    const goes = event.detail === 0 ? { index: groups.flatMap(({ rows }) => rows).findIndex(({ itemId }) => itemId === one.itemId), from: one.itemId } : null
    next.current = goes
    setBusy(one.itemId)
    try { await decide(decision, one) } finally {
      setBusy(null)
      // (the answer was no and the row stays: it may go much later, when somebody else decides it)
      setTimeout(() => { if (next.current === goes) next.current = null }, GOES_MS)
    }
  }
  const leave = (itemId) => setPointed((now) => (now === itemId ? null : now))
  return createPortal(<><SuggestedNotes engine={engine} groups={groups} pointed={pointed} /><div ref={setLayer} className="sb-note-rows" style={barColors(theme)} data-export-never="">
    {groups.map(({ nodeId, text, rows }) => <React.Fragment key={nodeId}>
      <i className="sb-note-lead" style={{ display: 'none' }} ref={(one) => { if (one) leads.current.set(nodeId, one); else leads.current.delete(nodeId) }} />
      <section className="sb-note-card" data-note-rows={nodeId} aria-label={text ? `Suggested for “${text}”` : 'Suggested for a note'} style={{ visibility: 'hidden' }}
        ref={(one) => { if (one) cards.current.set(nodeId, one); else cards.current.delete(nodeId) }}
        onPointerEnter={() => { hovered.current = nodeId }} onPointerLeave={() => { hovered.current = null }}
        onPointerDown={stop} onMouseDown={stop} onTouchStart={stop} onDoubleClick={stop} onContextMenu={stop} onKeyDown={ownKeys}>
        {rows.map((one) => {
          const { itemId, name, words, whole, fits, colorIndex, item } = one, waits = busy === itemId || undefined, { yes, no } = buttonsFor([item])
          const what = whole.replace(/^suggests /, '')
          const button = (label, className, decision) => <button type="button" className={className} data-note-button={decision} aria-disabled={waits} aria-label={(decision === 'keep' && removeSays([item], name)) || `${label} the suggestion from ${name}: ${what}`} onClick={press(decision, one)}>{label}</button>
          return <div key={itemId} className="sb-note-row" data-note-row={itemId} data-pointed={pointed === itemId ? '' : undefined}
            onPointerEnter={() => setPointed(itemId)} onPointerLeave={(event) => { if (event.pointerType !== 'touch') leave(itemId) }}
            onFocus={() => setPointed(itemId)} onBlur={() => leave(itemId)}>
            <Hexagon color={agentColor(colorIndex)} size={16} style={{}} />
            <p ref={isCut}><b>{name}</b> <span>{words}</span></p>
            {canEdit && fits === 'yes' && button(yes, 'sb-note-keep', 'keep')}
            {canEdit && button(fits === 'yes' ? no : 'OK', 'sb-note-other', 'discard')}
            {pointed === itemId && !writesIn(engine, nodeId) && <p className="sb-note-whole" aria-hidden={canEdit || undefined}><b>{name}</b> {whole}</p>}
          </div>
        })}
      </section>
    </React.Fragment>)}
  </div></>, element)
}
