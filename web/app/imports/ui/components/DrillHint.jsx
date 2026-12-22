// The label of a note that opens another slate: "Components · API — 14 notes, 3 slates inside ›" (slate-links.mjs
// drillHint, from slates.trail's answer). It shows by the note under the pointer, the note tapped and the pile with
// the keyboard focus (which it describes, aria-describedby; Enter there opens the slate). The label is a button: a
// click or tap opens the slate, Cmd/Ctrl in a new tab. It stands clear of the note's line dots and of other notes
// (drill-links.mjs labelPlace); with no such place, or for a slate that will not open, it is words only. One at a
// time, in the canvas's own area. No motion.
import React from 'react'
import { drillHint, linkText, slateLinkOf } from '../../api/common/slate-links.mjs'
import { isClick, labelPlace } from '../../api/common/drill-links.mjs'

const TIP_ID = 'sb-drill-hint'
const WIDTH = 256
// The pointer's time to get from the note to its label, across the line dots.
const LINGER_MS = 400
// What the label never covers: other notes, the selected note's bar and its turn knob.
const IN_THE_WAY = '[data-node-id], .sb-style-bar, .svg_select_handle_rot_hit'

const look = {
  position: 'absolute', zIndex: 7, maxWidth: WIDTH, boxSizing: 'border-box', background: '#1f2a37', color: '#fff', fontFamily: 'inherit',
  fontSize: 12, lineHeight: '16px', padding: '5px 8px', border: 0, borderRadius: 6, whiteSpace: 'nowrap', overflow: 'hidden',
  textOverflow: 'ellipsis', textAlign: 'left', boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
}

export default function DrillHint({ canvas, v2, status, origins, open }) {
  const [tip, setTip] = React.useState(null)
  const statusRef = React.useRef(status)
  statusRef.current = status
  const leaving = React.useRef(null)
  const stay = React.useCallback(() => { clearTimeout(leaving.current); leaving.current = null }, [])
  const hideRef = React.useRef(() => {})
  const leave = React.useCallback(() => { stay(); leaving.current = setTimeout(() => hideRef.current(), LINGER_MS) }, [stay])
  React.useEffect(() => {
    if (!canvas || !v2) return undefined
    let shownFor = null
    let described = null
    let press = null
    const hide = () => {
      stay()
      shownFor = null
      described?.removeAttribute('aria-describedby')
      described = null
      setTip(null)
    }
    hideRef.current = hide
    const linkOf = (group) => {
      const node = group && v2.getNode?.(group.getAttribute('data-node-id'))
      const to = node && slateLinkOf(node.options?.link, origins)
      return to ? { node, to } : null
    }
    const show = (group, badge, touch = false) => {
      const found = linkOf(group)
      if (!found) { if (shownFor && !leaving.current) leave(); return }
      stay()
      const id = group.getAttribute('data-node-id')
      if (shownFor === id && !badge) return
      shownFor = id
      const { node, to } = found
      const entry = statusRef.current?.get?.(to.shareId)
      const text = drillHint(entry, linkText(node.options?.text))
      const c = canvas.getBoundingClientRect()
      const size = { width: Math.min(WIDTH, 24 + text.length * 7), height: touch ? 44 : 26 }
      const avoid = [...canvas.parentElement.querySelectorAll(IN_THE_WAY)].filter((el) => !group.contains(el) && !el.contains(group)).map((el) => el.getBoundingClientRect())
      const place = labelPlace({ note: group.getBoundingClientRect(), area: c, size, avoid })
      const opens = place.clear && (!entry || entry.state === 'open')
      setTip({ text: opens ? text : text.replace(/ ›$/, ''), opens, touch, shareId: to.shareId, noteId: id, left: place.left - c.left, top: place.top - c.top })
      if (badge) {
        described?.removeAttribute('aria-describedby')
        badge.setAttribute('aria-describedby', TIP_ID)
        described = badge
      }
    }
    const onOver = (event) => {
      if (event.pointerType === 'touch' || event.buttons) return
      show(event.target?.closest?.('[data-node-id]'), null)
    }
    const onOut = (event) => {
      const from = event.target?.closest?.('[data-node-id]')
      const into = event.relatedTarget?.closest?.('[data-node-id]')
      if (event.pointerType !== 'touch' && from && from !== into && document.activeElement?.closest?.('[data-node-id]') !== from) leave()
    }
    const onFocus = (event) => {
      const badge = event.target?.closest?.('.node-link-badge')
      if (badge) show(badge.closest('[data-node-id]'), badge)
    }
    const onDown = (event) => {
      hide()
      press = event.pointerType === 'touch' && event.isPrimary ? { x: event.clientX, y: event.clientY } : null
    }
    // A finger has no hover: a tap on the note shows the label, once the tap's own selection (and its bar) is there.
    // Where a tap opens the slate itself (one only viewed), there is nothing to add.
    const onUp = (event) => {
      const from = press
      press = null
      const group = event.target?.closest?.('[data-node-id]')
      if (!from || !group || v2.isReadOnly?.() || !isClick(from, { x: event.clientX, y: event.clientY })) return
      setTimeout(() => { if (group.isConnected && !press) show(group, null, true) }, 250)
    }
    const listen = [['pointerover', onOver], ['pointerout', onOut], ['focusin', onFocus], ['focusout', hide], ['pointerdown', onDown], ['pointerup', onUp], ['wheel', hide]]
    for (const [name, fn] of listen) canvas.addEventListener(name, fn, { passive: true })
    return () => {
      for (const [name, fn] of listen) canvas.removeEventListener(name, fn)
      stay()
      described?.removeAttribute('aria-describedby')
    }
  }, [canvas, v2, origins, stay, leave])
  if (!tip) return null
  const at = { ...look, left: tip.left, top: tip.top }
  if (!tip.opens) return <div id={TIP_ID} role="tooltip" data-drill-hint="" style={{ ...at, pointerEvents: 'none' }}>{tip.text}</div>
  return (
    // the press keeps the focus where it is: on the pile, the label would go before its click
    <button id={TIP_ID} type="button" tabIndex={-1} data-drill-hint="" onPointerEnter={stay} onPointerLeave={(event) => { if (event.pointerType !== 'touch') leave() }}
      onMouseDown={(event) => event.preventDefault()} onClick={(event) => { hideRef.current(); open(tip.shareId, { event, noteId: tip.noteId }) }}
      style={{ ...at, cursor: 'pointer', ...(tip.touch && { minHeight: 44, fontSize: 14, padding: '5px 12px' }) }}>
      {tip.text}
    </button>
  )
}
