// On a phone an agent's waiting changes are kept or discarded in one bar that stays inside the screen, whatever the canvas
// shows. (On the canvas Keep all and Discard all stand beside the change: on a wide slate that is off a phone's screen, or
// under the zoom bar.) The view moves only when the person presses Show me. One Keep at a time: while Ask Slatebox is open,
// or 3D or the conversation's bar asks, this one waits (otherKeep.mjs).
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAtomValue } from 'jotai'
import { useTheme } from '@mui/material/styles'
import useMediaQuery from '@mui/material/useMediaQuery'
import Hexagon from '../AgentMark'
import { agentColor } from '../agentPresenceAtoms.mjs'
import { barColors } from '../stylebar/colors.mjs'
import { PHOTO_CARD_MOVED } from '../photos/photoBus'
import { conversationMinimised, conversationOpen } from '../../jotai/atoms'
import usePhoneView from '../../common/usePhoneView'
import { canvasReserve, over, OVER } from '../../../api/client/canvas-reserve.mjs'
import { shownBox } from '../../../api/client/shown-box.mjs'
import { useBottomTurn } from '../../../api/client/bottom-popups.mjs'
import { keepBarAgent, keepBarPlace } from '../../../api/common/keep-bar.mjs'
import { useOtherKeep } from './otherKeep.mjs'
import { ownKeys, useKeysBack } from './ownKeys.mjs'
import './keep-bar.css'

// What stands along the canvas's lower edge.
const FOOT = over('undo', 'people', 'dock', 'callAll', 'madeWith')
/** A bar that has just come up, or now asks for another agent, takes no press yet: it may be one meant for what was there before. */
export const SETTLE_MS = 400
const stop = (event) => event.stopPropagation()

function usePlace(element, up) {
  const [place, setPlace] = useState(null)
  useEffect(() => {
    if (!element || !up) { setPlace(null); return undefined }
    const measure = () => {
      const canvas = element.getBoundingClientRect()
      const within = (box) => ({ left: box.left - canvas.left, right: box.right - canvas.left, top: box.top - canvas.top, bottom: box.bottom - canvas.top })
      const foot = [...document.querySelectorAll(FOOT)].map((one) => shownBox(one)).filter(Boolean).map(within)
        .filter((box) => box.bottom > canvas.height / 2 && box.top < canvas.height)
      const zoom = shownBox(element.querySelector(`:scope > ${OVER.zoom}`))
      const next = keepBarPlace({ width: canvas.width, height: canvas.height, foot, zoom: zoom && within(zoom) })
      setPlace((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
    }
    measure()
    // (Undo, the faces and the zoom bar come, grow and go on their own)
    const again = setInterval(measure, 500)
    window.addEventListener('resize', measure)
    return () => { clearInterval(again); window.removeEventListener('resize', measure) }
  }, [element, up])
  return place
}

/**
 * element: the canvas's; actions: the waiting changes as they are drawn there; decide(decision, agent): keeps or discards all of
 * that agent's; show(agent, foot): moves the canvas to its change, foot: px the bar takes at the lower edge.
 */
export default function KeepBar({ element, actions, decide, show }) {
  const theme = useTheme(), touch = usePhoneView(), narrow = useMediaQuery('(max-width:599.95px)', { noSsr: true })
  const talking = useAtomValue(conversationOpen), minimised = useAtomValue(conversationMinimised), other = useOtherKeep()
  const agent = keepBarAgent(actions), id = agent?.agentId ?? null
  const wanted = Boolean(element && agent && (touch || narrow) && !(talking && !minimised) && !other)
  const turn = useBottomTurn('suggestion', wanted), up = wanted && turn
  const place = usePlace(element, up), placed = Boolean(place)
  const [bar, setBar] = useState(null)
  useKeysBack(bar)
  const [busy, setBusy] = useState(false)
  const since = useRef(0)
  useEffect(() => { since.current = performance.now() }, [id, placed])
  useEffect(() => {
    if (!element || !up || !placed) return undefined
    element.setAttribute('data-keep-bar', 'on')
    return () => element.removeAttribute('data-keep-bar')
  }, [element, up, placed])
  // The tools of what is in hand look for their place again when the bar comes, moves or goes (StyleBar.jsx).
  useLayoutEffect(() => { window.dispatchEvent(new Event(PHOTO_CARD_MOVED)) }, [place])
  // Fit to screen keeps clear of the bar; that it comes or goes moves nothing.
  useEffect(() => (bar ? canvasReserve.add(bar, { quiet: true }) : undefined), [bar])
  // Said once for each agent: not again with every note it adds, nor when the bar is back after the chat had its turn.
  const [said, setSaid] = useState('')
  const label = agent?.label ?? '', told = useRef(null)
  useEffect(() => {
    if (told.current === id || (id && !placed)) return
    told.current = id
    setSaid(id ? `${label} suggests changes. Keep or discard them at the foot of the slate.` : '')
  }, [placed, id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!element) return null
  const press = (work) => async () => {
    if (busy || performance.now() - since.current < SETTLE_MS) return
    setBusy(true)
    try { await work() } finally { since.current = performance.now(); setBusy(false) }
  }
  const changes = agent && `${agent.count} ${agent.count === 1 ? 'change' : 'changes'}${agent.more ? `, ${agent.more} more ${agent.more === 1 ? 'agent' : 'agents'}` : ''}`
  const button = (words, className, name, onClick) => <button type="button" className={className} data-keep-bar-button={name} aria-disabled={busy || undefined} onClick={onClick}>{words}</button>
  return createPortal(<>
    <span className="sb-keep-said" role="status" aria-live="polite">{said}</span>
    {up && <section ref={setBar} className="sb-keep-bar" aria-label={`Changes from ${label}`} data-keep-bar-for={id} data-placed={placed ? 'yes' : 'no'} data-line={place?.line ? '' : undefined}
      style={{ ...barColors(theme), left: place?.left ?? 12, right: place?.right ?? 12, bottom: place?.bottom ?? 12 }}
      onPointerDown={stop} onMouseDown={stop} onTouchStart={stop} onDoubleClick={stop} onWheel={stop} onKeyDown={ownKeys}>
      <div className="sb-keep-who">
        <Hexagon color={agentColor(agent.colorIndex)} size={18} style={{}} />
        <p><b>{label}</b><span>{changes}</span></p>
        {agent.seen && button('Show me', 'sb-keep-show', 'show', () => show(agent, element.getBoundingClientRect().bottom - bar.getBoundingClientRect().top))}
      </div>
      {agent.sets && <p className="sb-keep-sets" data-keep-bar-sets="">{agent.sets}</p>}
      <div className="sb-keep-do">
        {button('Keep all', 'sb-keep-main', 'keep', press(() => decide('keep', agent)))}
        {button('Discard all', 'sb-keep-other', 'discard', press(() => decide('discard', agent)))}
      </div>
    </section>}
  </>, element)
}
