// What a note that opens another slate holds, over it on hover and on keyboard focus: "Components · API — 14 notes,
// 3 slates inside ›" (slate-links.mjs drillHint, from slates.trail's answer). One small tip at a time, in the
// canvas's own area; the focused pile names it as its description (aria-describedby). No motion.
import React from 'react'
import { drillHint, linkText, slateLinkOf } from '../../api/common/slate-links.mjs'

const TIP_ID = 'sb-drill-hint'

export default function DrillHint({ canvas, v2, status, origins }) {
  const [tip, setTip] = React.useState(null)
  const statusRef = React.useRef(status)
  statusRef.current = status
  React.useEffect(() => {
    if (!canvas || !v2) return undefined
    let shownFor = null
    let described = null
    const hide = () => {
      shownFor = null
      described?.removeAttribute('aria-describedby')
      described = null
      setTip(null)
    }
    const show = (group, badge) => {
      const id = group?.getAttribute('data-node-id')
      const node = id && v2.getNode?.(id)
      const to = node && slateLinkOf(node.options?.link, origins)
      if (!to) { if (shownFor) hide(); return }
      if (shownFor === id && !badge) return
      shownFor = id
      const c = canvas.getBoundingClientRect()
      const n = group.getBoundingClientRect()
      const above = n.top - c.top > 36
      setTip({
        text: drillHint(statusRef.current?.get?.(to.shareId), linkText(node.options?.text)),
        left: Math.max(4, Math.min(n.left - c.left, c.width - 260)),
        top: above ? n.top - c.top - 32 : n.bottom - c.top + 6,
      })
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
      if (from && from !== into && document.activeElement?.closest?.('[data-node-id]') !== from) hide()
    }
    const onFocus = (event) => {
      const badge = event.target?.closest?.('.node-link-badge')
      if (badge) show(badge.closest('[data-node-id]'), badge)
    }
    const listen = [['pointerover', onOver], ['pointerout', onOut], ['focusin', onFocus], ['focusout', hide], ['pointerdown', hide], ['wheel', hide]]
    for (const [name, fn] of listen) canvas.addEventListener(name, fn, { passive: true })
    return () => {
      for (const [name, fn] of listen) canvas.removeEventListener(name, fn)
      described?.removeAttribute('aria-describedby')
    }
  }, [canvas, v2, origins])
  if (!tip) return null
  return (
    <div id={TIP_ID} role="tooltip" data-drill-hint=""
      style={{ position: 'absolute', left: tip.left, top: tip.top, zIndex: 7, maxWidth: 256, pointerEvents: 'none',
        background: '#1f2a37', color: '#fff', fontSize: 12, lineHeight: '16px', padding: '5px 8px', borderRadius: 6,
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', boxShadow: '0 2px 6px rgba(0,0,0,0.18)' }}>
      {tip.text}
    </div>
  )
}
