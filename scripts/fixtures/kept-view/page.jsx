// The page kept-view.spec.mjs opens: the real engine on a canvas of the size the spec gives it, with the app's own preview
// hook and board hook over it, and nothing else of the app. `window.page` is what the spec does to it.
import React, { useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Slate, compat } from 'slateboxjs'
import { createLaneWorkshop } from 'slateboxjs/workshops/model'
import usePreview from '@app/imports/ui/components/useConversationPreview.js'
import useBoard from '@app/imports/ui/components/workshop/useWorkshopOnCanvas.js'
import { rememberView, stayAtPreview, viewNow } from '@app/imports/api/client/kept-view.mjs'
import { set } from './stubs.js'

const HEADER = 65
const at = new URLSearchParams(window.location.search)
let engine, change

function Page() {
  const [now, setNow] = useState({ width: Number(at.get('w')), height: Number(at.get('h')), preview: null, board: false, origin: null, second: false })
  const [, drawn] = useState(false)
  change = (part) => setNow((was) => ({ ...was, ...part }))
  useLayoutEffect(() => {
    engine = new Slate(document.getElementById('canvas'), { id: 's1', name: 'Kept', viewPort: {}, showZoom: false, showUndoRedo: false, showBirdsEye: false })
    drawn(true)
  }, [])
  useBoard({ engine: now.board ? engine : null, shareId: 's1', enabled: now.board, embedded: false, namesSlate: false, onTitle() {}, origin: now.origin, onPlaced() {} })
  // a second board on the slate, which never frames the page (its record is s1:b2)
  useBoard({ engine: now.board && now.second ? engine : null, shareId: 's1', boardId: 'b2', frames: false, enabled: now.board && now.second, embedded: false, namesSlate: false, onTitle() {}, onPlaced() {} })
  usePreview(engine, now.preview)
  useLayoutEffect(() => { engine?.resizePanZoom?.() }, [now.width, now.height])
  return <div style={{ position: 'absolute', left: 0, top: HEADER, width: now.width, height: now.height }}><div id="canvas" style={{ width: '100%', height: '100%' }} /></div>
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
window.page = {
  wait,
  ready: () => Boolean(engine),
  change: async (part, ms = 400) => { change(part); await wait(ms) },
  look(x, y, zoom = 1) {
    const { width, height } = engine.element.getBoundingClientRect()
    engine.canvas.viewbox(x, y, width / zoom, height / zoom)
    engine.frameViewChanged?.()
  },
  pan: (x, y) => engine.panBy({ x, y }),
  view: () => { const { x, y, zoom } = viewNow(engine); return { x, y, zoom } },
  addNote: (options) => { engine.nodes.add(compat.v1NodeToV2(options)) },
  stay: () => stayAtPreview(engine),
  remember: () => rememberView(engine, 's1'),
  retro: () => createLaneWorkshop('retro'),
  saveBoard: (workshop, origin, id = 's1') => set(id, { model: { kind: 'workshop', workshop }, revision: 1, canEdit: true, origin }),
  // The first lane on show, a draft's (its notes are pv:…) or the board's own.
  lane: () => [...document.querySelectorAll('[data-node-id]')].map((one) => one.dataset.nodeId).find((id) => /^(pv:)?lane-/.test(id)) ?? null,
  /** Where a note is on the canvas, in pixels: { left, top, width, height }, or null. */
  spot(id) {
    const note = document.querySelector(`[data-node-id="${id}"]`)?.getBoundingClientRect()
    return note ? { left: note.left, top: note.top - HEADER, width: note.width, height: note.height } : null
  },
}
createRoot(document.getElementById('root')).render(<Page />)
