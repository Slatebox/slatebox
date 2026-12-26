// What 3D says while nothing on the slate stands up. With a board, words or pictures on it, the slate is there to be seen
// and turned, so it is one quiet line; a card over the middle lay on the very board it spoke of (2026-12-24). Only an
// empty slate, where there is nothing to cover, gets the card. The line goes with the first note that stands up, and once
// closed it stays away for the visit. While a board is still loading the slate only looks empty, so nothing is said.
import React, { useEffect, useRef, useState } from 'react'
import CloseIcon from '@mui/icons-material/Close'
import { boardsComing, boardsOn } from '../../common/boardPlaces.mjs'

const CLOSED = 'slatebox:solid-flat'
let closedHere = false // where the browser keeps nothing
const wasClosed = () => { try { return closedHere || window.sessionStorage.getItem(CLOSED) === 'closed' } catch { return closedHere } }

/** slate: the page's. known: what 3D knows of it. aside: something else is said or open. over: clear of the list beside a picture. */
export default function SolidNothing({ slate, known, aside = false, over = false, onLeave }) {
  const [closed, setClosed] = useState(wasClosed)
  const { v2 } = slate
  const holds = (v2.nodes?.allNodes ?? []).length > 0 || boardsOn(v2).length > 0
  const line = !known.parts.size && holds && !closed && !aside
  // Back after a card or a message, it is not read out again.
  const told = useRef(false)
  useEffect(() => (line ? () => { told.current = true } : undefined), [line])
  if (known.parts.size) return null
  if (!holds && boardsComing(v2, slate.creativeKind === 'workshop')) return null
  if (holds && !known.flats?.length && !boardsOn(v2).length &&
    known.issues?.some(issue => issue.level === 'stop' && issue.code === 'too_complex')) {
    if (aside) return null
    return (
      <div className="sb-solid-empty" role="status">
        <h2>Too much detail for this 3D view</h2>
        <p>Your work is still in 2D. Try viewing a smaller section on a separate slate.</p>
        <button type="button" className="sb-primary" onClick={onLeave}>Back to 2D</button>
      </div>
    )
  }
  if (!holds) return (
    <div className="sb-solid-empty">
      <h2>This slate is empty</h2>
      <p>Add a note or draw a shape in 2D. In 3D it stands up as a solid.</p>
      <button type="button" className="sb-primary" onClick={onLeave}>Back to 2D</button>
    </div>
  )
  if (!line) return null
  const close = () => {
    closedHere = true
    try { window.sessionStorage.setItem(CLOSED, 'closed') } catch { /* closedHere has it */ }
    setClosed(true)
  }
  return (
    <div className="sb-solid-note sb-solid-flat" data-over={over ? '' : undefined}>
      <span role={told.current ? undefined : 'status'}>Boards, words and pictures stay flat in 3D. Notes with a fill color stand up.</span>
      <button type="button" aria-label="Close" onClick={close}><CloseIcon fontSize="inherit" aria-hidden="true" /></button>
    </div>
  )
}
