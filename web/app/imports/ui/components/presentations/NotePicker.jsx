import React, { useEffect, useMemo, useRef, useState } from 'react'
import { withoutTags } from '../../../api/common/mermaid/text-scan.mjs'
import { slatePng } from '../../common/slatePicture.mjs'
import { slateNoteBoxes } from './presentationDim.mjs'
import { isDecoration, isStyleArt } from './presentationBake.mjs'

// The whole slate, flat, in the place of the stage while somebody chooses which notes a step shows (SceneEditor.jsx): a press
// takes a note or leaves it, a frame dragged around some takes them all.

const AIR = 0.94, MOST = 2600
/** The notes that can be chosen, the largest first so that one that lies on it can be pressed: [{ id, box, words }], and what holds them all. */
export function pickable(slate, hidden = new Set()) {
  const { boxes } = slateNoteBoxes(slate?.nodes || [])
  const notes = (slate?.nodes || []).filter((node) => !isDecoration(node) && !isStyleArt(node)).map((node) => ({ id: String(node.options?.id), words: withoutTags(String(node.options?.text ?? '')).replace(/\s+/g, ' ').trim() }))
    .filter(({ id }) => boxes.has(id) && !hidden.has(id)).map((note) => ({ ...note, box: boxes.get(note.id) })).sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)
  if (!notes.length) return { notes, frame: null }
  const [x, y] = ['x', 'y'].map((key) => Math.min(...notes.map(({ box }) => box[key])))
  return { notes, frame: { x, y, width: Math.max(...notes.map(({ box }) => box.x + box.width)) - x, height: Math.max(...notes.map(({ box }) => box.y + box.height)) - y } }
}
/** The notes whose middle lies in a frame drawn from one corner to the other. */
export const framedBy = (notes, a, b) => {
  const [left, right] = [a.x, b.x].sort((p, q) => p - q), [top, bottom] = [a.y, b.y].sort((p, q) => p - q)
  return notes.filter(({ box }) => { const x = box.x + box.width / 2, y = box.y + box.height / 2; return x >= left && x <= right && y >= top && y <= bottom }).map(({ id }) => id)
}

/** slate: { options, nodes } as the stage draws it; engine: what its picture is drawn from; box: where on the page; ids: a Set of those chosen; hidden: ids of what a board hides now, one a line. */
export default function NotePicker({ slate, engine, ground, box, ids, hidden = '', onChange }) {
  const { notes, frame } = useMemo(() => pickable(slate, new Set(hidden.split('\n').filter(Boolean))), [slate, hidden])
  const scale = frame ? Math.min(box.width / Math.max(1, frame.width), box.height / Math.max(1, frame.height)) * AIR : 1
  const at = frame ? { x: (box.width - frame.width * scale) / 2 - frame.x * scale, y: (box.height - frame.height * scale) / 2 - frame.y * scale } : { x: 0, y: 0 }
  const [picture, setPicture] = useState(null)
  useEffect(() => {
    if (!frame || !engine) return undefined
    let on = true, url = null
    const sharp = Math.min(MOST / Math.max(frame.width, frame.height), scale * (window.devicePixelRatio || 1))
    slatePng(engine.v2 ?? engine, { frame, scale: sharp, asBinary: true }).then((blob) => { if (on && blob?.size) { url = URL.createObjectURL(blob); setPicture(url) } }).catch((error) => console.error('The slate could not be pictured:', error))
    return () => { on = false; if (url) URL.revokeObjectURL(url) }
  }, [engine, JSON.stringify(frame), hidden])
  const root = useRef(null), from = useRef(null)
  const [drag, setDrag] = useState(null) // in the slate's units: { a, b }
  const there = (event) => { const seen = root.current.getBoundingClientRect(); return { x: (event.clientX - seen.left - at.x) / scale, y: (event.clientY - seen.top - at.y) / scale } }
  const toggle = (id) => { const next = new Set(ids); if (!next.delete(id)) next.add(id); onChange(next) }
  useEffect(() => { root.current?.querySelector('[role="checkbox"]')?.focus({ preventScroll: true }) }, [])
  const down = (event) => { if (event.button) return; from.current = { ...there(event), px: event.clientX, py: event.clientY, id: event.pointerId } }
  const move = (event) => {
    if (!from.current || (!drag && Math.hypot(event.clientX - from.current.px, event.clientY - from.current.py) < 5)) return
    if (!drag) root.current.setPointerCapture(from.current.id)
    setDrag({ a: from.current, b: there(event) })
  }
  const dragged = useRef(false)
  const up = () => {
    from.current = null
    if (!drag) return
    onChange(new Set([...ids, ...framedBy(notes, drag.a, drag.b)]))
    setDrag(null)
    // (the press that ends a frame is no press on a note)
    dragged.current = true
    setTimeout(() => { dragged.current = false }, 0)
  }
  const place = ({ x, y, width, height }) => ({ left: at.x + x * scale, top: at.y + y * scale, width: width * scale, height: height * scale })
  const drawn = drag && { x: Math.min(drag.a.x, drag.b.x), y: Math.min(drag.a.y, drag.b.y), width: Math.abs(drag.a.x - drag.b.x), height: Math.abs(drag.a.y - drag.b.y) }
  return (
    <div ref={root} className={`sb-scene-pick${picture ? '' : ' plain'}`} data-note-picker role="group" aria-label="Notes on the slate" style={{ ...box, background: ground }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; setDrag(null) }}>
      {/* (until the slate's picture is there, and where there is none, each note is a card with its words) */}
      {picture && frame && <img alt="" src={picture} draggable={false} style={place(frame)} />}
      {notes.map(({ id, box: one, words }) => <button key={id} type="button" role="checkbox" aria-checked={ids.has(id)} aria-label={words || 'A note without words'} data-pick={id} style={place(one)} onClick={() => { if (!dragged.current) toggle(id) }}>{!picture && <span>{words}</span>}</button>)}
      {drawn && <i style={place(drawn)} />}
      {!notes.length && <p>There are no notes on this slate to choose.</p>}
    </div>
  )
}
