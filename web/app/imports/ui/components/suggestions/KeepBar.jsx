// On a phone an agent's waiting changes are kept or discarded in one bar that stays inside the screen, whatever the canvas
// shows. (On the canvas Keep all and Discard all stand beside the change: on a wide slate that is off a phone's screen, or
// under the zoom bar.) The view moves only when the person presses Show me. One Keep at a time: while Ask Slatebox is open,
// or 3D or the conversation's bar asks, this one waits (otherKeep.mjs). Several agents have a row each, with their own Keep and
// Discard: two in sight, the others behind "1 more". Held sideways there is room for one line: one agent, and a way to the next.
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
import { asksNow, keepBarAgents, keepBarPlace, rowsTall } from '../../../api/common/keep-bar.mjs'
import { buttonsFor, changeSays, countSays, noteRows, removeSays } from '../../../api/common/note-suggestions.mjs'
import SuggestedNotes from './SuggestedNotes'
import { useOtherKeep } from './otherKeep.mjs'
import { useLoaded } from './NoteRows'
import { ownKeys, useKeysBack } from './ownKeys.mjs'
import './keep-bar.css'

// What stands along the canvas's lower edge.
const FOOT = over('undo', 'people', 'dock', 'callAll', 'madeWith')
/** A bar that has just come up, or whose buttons would now do something else, takes no press yet: it may be one meant for what was there before. */
export const SETTLE_MS = 400
const stop = (event) => event.stopPropagation()

function usePlace(element, up, tall) {
  const [place, setPlace] = useState(null)
  useEffect(() => {
    if (!element || !up) { setPlace(null); return undefined }
    const measure = () => {
      const canvas = element.getBoundingClientRect()
      const within = (box) => ({ left: box.left - canvas.left, right: box.right - canvas.left, top: box.top - canvas.top, bottom: box.bottom - canvas.top })
      const foot = [...document.querySelectorAll(FOOT)].map((one) => shownBox(one)).filter(Boolean).map(within)
        .filter((box) => box.bottom > canvas.height / 2 && box.top < canvas.height)
      const zoom = shownBox(element.querySelector(`:scope > ${OVER.zoom}`))
      const next = keepBarPlace({ width: canvas.width, height: canvas.height, foot, zoom: zoom && within(zoom), tall })
      setPlace((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
    }
    measure()
    // (Undo, the faces and the zoom bar come, grow and go on their own)
    const again = setInterval(measure, 500)
    window.addEventListener('resize', measure)
    return () => { clearInterval(again); window.removeEventListener('resize', measure) }
  }, [element, up, tall])
  return place
}

/**
 * engine: the canvas's own; element: its box on the page; actions: the waiting changes as they are drawn there; decide(decision, agent): keeps or discards all of
 * that agent's; show(agent, foot): moves the canvas to its change, foot: px the bar takes at the lower edge.
 */
export default function KeepBar({ engine = null, element, actions, decide, show }) {
  const theme = useTheme(), touch = usePhoneView(), narrow = useMediaQuery('(max-width:599.95px)', { noSsr: true })
  const talking = useAtomValue(conversationOpen), minimised = useAtomValue(conversationMinimised), other = useOtherKeep()
  const agents = keepBarAgents(actions), [turned, setTurned] = useState(0), [all, setAll] = useState(false)
  // (sideways, the agent the person went on to; upright all of them have a row)
  const agent = agents[turned % (agents.length || 1)] ?? null, id = agent?.agentId ?? null, others = agents.length - 1
  const wanted = Boolean(element && agent && (touch || narrow) && !(talking && !minimised) && !other)
  const turn = useBottomTurn('suggestion', wanted), up = wanted && turn
  const inSight = all ? agents : agents.slice(0, 2), hidden = agents.length - inSight.length
  const place = usePlace(element, up, others > 0 || agent?.count === 1 ? rowsTall(Math.min(inSight.length, 4), agents.length > 2) : undefined), placed = Boolean(place)
  const rows = Boolean(agent) && (others > 0 || agent.count === 1) && !place?.line
  const [bar, setBar] = useState(null)
  useKeysBack(bar)
  const [busy, setBusy] = useState(false), loaded = useLoaded(element)
  const since = useRef(0)
  const asks = asksNow(actions)
  useEffect(() => { since.current = performance.now() }, [id, asks, all, placed])
  // The change somebody asked to see is on its note until it is decided, or another one is asked for.
  const [looking, setLooking] = useState(null), [, readAgain] = useState(0)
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
    setSaid(id ? `${rows ? agents.map((one) => one.label).join(' and ') : label} suggest${rows && others > 0 ? '' : 's'} changes. Keep or discard them at the foot of the slate.` : '')
  }, [placed, id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!element) return null
  const press = (work) => async () => {
    if (busy || performance.now() - since.current < SETTLE_MS) return
    setBusy(true)
    try { await work() } finally { since.current = performance.now(); setBusy(false) }
  }
  const noteOf = (nodeId) => { const o = engine?.getNode?.(nodeId)?.options; return o ? { ...o, foregroundColor: o.fontColor ?? o.foregroundColor } : null }
  // (its one change is said as the canvas says it, with the note it is about)
  const says = (one) => {
    const note = one.only && noteOf(one.only.nodeId)
    if (!one.only || !engine || (!note && !loaded)) return { words: countSays(one.items), whole: countSays(one.items), fits: 'yes' }
    const said = changeSays(one.only, note), name = String(note?.text ?? '').replace(/\s+/g, ' ').trim(), about = (words) => `${name ? `${name}: ` : ''}${words.replace(/^suggests /, '')}`
    return said.fits === 'yes' ? { ...said, words: about(said.words), whole: about(said.whole) } : said
  }
  const look = (one) => { setLooking(one.agentId); show(one, element.getBoundingClientRect().bottom - bar.getBoundingClientRect().top) }
  // (what the canvas doesn't draw, a board to delete, is named and can't be shown)
  const named = (one, words, whole) => {
    const inside = <><Hexagon color={agentColor(one.colorIndex)} size={18} style={{}} /><span><b>{one.label}</b><small>{words}</small></span></>
    return one.seen ? <button type="button" className="sb-keep-name" data-keep-bar-button="show" aria-label={`Show me what ${one.label} suggests: ${whole}`} onClick={() => look(one)}>{inside}</button> : <div className="sb-keep-name">{inside}</div>
  }
  const button = (words, className, name, onClick, aria) => <button type="button" className={className} data-keep-bar-button={name} aria-label={aria} aria-disabled={busy || undefined} onClick={onClick}>{words}</button>
  return createPortal(<>
    <span className="sb-keep-said" role="status" aria-live="polite">{said}</span>
    {up && <section ref={setBar} className="sb-keep-bar" aria-label={rows ? 'Changes agents suggest' : `Changes from ${label}`} data-keep-bar-for={id} data-placed={placed ? 'yes' : 'no'} data-line={place?.line ? '' : undefined} data-rows={rows ? '' : undefined}
      style={{ ...barColors(theme), left: place?.left ?? 12, right: place?.right ?? 12, bottom: place?.bottom ?? 12 }}
      onPointerDown={stop} onMouseDown={stop} onTouchStart={stop} onDoubleClick={stop} onWheel={stop} onKeyDown={ownKeys}>
      <SuggestedNotes engine={engine} groups={engine ? noteRows(actions, noteOf) : []} pointed={agents.find(({ agentId }) => agentId === looking)?.only?.id ?? null} onChange={() => readAgain((n) => n + 1)} />
      {rows ? <>
        <div className="sb-keep-rows">
          {inSight.map((one) => {
            const { words, whole, fits } = says(one), { yes, no } = buttonsFor(one.items), whose = `${one.count > 1 ? 'suggestions' : 'the suggestion'} from ${one.label}: ${whole}`
            return <div key={one.agentId} className="sb-keep-row" data-keep-row={one.agentId} data-looked={looking === one.agentId ? '' : undefined} data-many={one.count > 1 ? '' : undefined}>
              {named(one, looking === one.agentId ? whole : words, whole)}
              <div className="sb-keep-two">
                {fits === 'yes' && button(yes, 'sb-keep-main', 'keep', press(() => decide('keep', one)), removeSays(one.items, one.label) ?? `${yes} ${whose}`)}
                {button(fits === 'yes' ? no : 'OK', 'sb-keep-other', 'discard', press(() => decide('discard', one)), fits === 'yes' ? `${no} ${whose}` : `OK. ${one.label}: ${words}`)}
              </div>
              {one.sets && <p className="sb-keep-sets" data-keep-bar-sets="">{one.sets}</p>}
            </div>
          })}
        </div>
        {(hidden > 0 || (all && agents.length > 2)) && <button type="button" className="sb-keep-more" data-keep-bar-button="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${hidden} more`}</button>}
      </> : <>
        <div className="sb-keep-who">
          <Hexagon color={agentColor(agent.colorIndex)} size={18} style={{}} />
          <p><b>{label}</b><span>{says(agent).words}{others > 0 && ', '}{others > 0 && <button type="button" className="sb-keep-next" data-keep-bar-button="more" onClick={() => { since.current = performance.now(); setTurned((turned + 1) % agents.length) }}>{others} more</button>}</span></p>
          {agent.seen && button('Show me', 'sb-keep-show', 'show', () => look(agent))}
        </div>
        {agent.sets && <p className="sb-keep-sets" data-keep-bar-sets="">{agent.sets}</p>}
        <div className="sb-keep-do">
          {says(agent).fits === 'yes' && button(buttonsFor(agent.items).yes, 'sb-keep-main', 'keep', press(() => decide('keep', agent)), removeSays(agent.items, label))}
          {button(says(agent).fits === 'yes' ? buttonsFor(agent.items).no : 'OK', 'sb-keep-other', 'discard', press(() => decide('discard', agent)))}
        </div>
      </>}
    </section>}
  </>, element)
}
