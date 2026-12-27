import React from 'react'
import { createPortal } from 'react-dom'
import Tooltip from '@mui/material/Tooltip'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { useBottomTurn } from '../../../api/client/bottom-popups.mjs'
import { designHere } from '../../../api/common/design/flag.mjs'
import { placePop } from './pop-place.mjs'

/**
 * A bar button. An icon-only button shows its name on hover and on keyboard focus (the same
 * words as its accessible name); a button with words needs no tooltip. Nothing shows a shortcut.
 */
export const BarButton = React.forwardRef(function BarButton(
  { label, tip = true, children, caret = false, className = '', pressed, checked, expanded, controls, role, ...rest },
  ref
) {
  const button = (
    <button
      ref={ref}
      type="button"
      className={`sb-btn ${className}`}
      aria-label={label}
      aria-pressed={pressed}
      aria-checked={checked}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      role={role}
      data-roving=""
      {...rest}
    >
      {children}
      {caret && <ExpandMoreIcon className="sb-caret" aria-hidden />}
    </button>
  )
  if (!tip) return button
  return (
    <Tooltip title={label} placement="top" disableInteractive enterDelay={250} describeChild={false}>
      {button}
    </Tooltip>
  )
})

/**
 * The toolbar keyboard pattern: Tab reaches the bar once, the arrows (and Home, End) move along
 * it, and Escape goes back to the canvas.
 */
export function useRoving(ref, deps = []) {
  React.useEffect(() => {
    const bar = ref.current
    if (!bar) return undefined
    const items = () => [...bar.querySelectorAll('[data-roving]')].filter((el) => !el.disabled && el.offsetParent !== null)
    const reset = () => {
      const list = items()
      if (!list.some((el) => el.tabIndex === 0)) list.forEach((el, i) => { el.tabIndex = i === 0 ? 0 : -1 })
      else list.forEach((el) => { if (el.tabIndex !== 0) el.tabIndex = -1 })
    }
    reset()
    const key = (event) => {
      const list = items()
      const at = list.indexOf(document.activeElement)
      if (at < 0) return
      let next = null
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (at + 1) % list.length
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (at - 1 + list.length) % list.length
      else if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = list.length - 1
      if (next === null) return
      event.preventDefault()
      list.forEach((el, i) => { el.tabIndex = i === next ? 0 : -1 })
      list[next].focus()
    }
    const focus = (event) => {
      const list = items()
      if (list.includes(event.target)) list.forEach((el) => { el.tabIndex = el === event.target ? 0 : -1 })
    }
    bar.addEventListener('keydown', key)
    bar.addEventListener('focusin', focus)
    return () => { bar.removeEventListener('keydown', key); bar.removeEventListener('focusin', focus) }
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
}

const focusable = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])'

const GROUPS = '[role="radiogroup"], [role="tablist"]'
const inGroup = (g) => [...g.querySelectorAll('button')].filter((el) => !el.disabled && el.closest(GROUPS) === g)

/**
 * Inside a popover or sheet, each group of choices (swatches, tabs, options) is one Tab stop:
 * the chosen one, or the first. The arrows (and Home, End) move within the group.
 */
export function groupStops(container) {
  if (!container) return
  container.querySelectorAll(GROUPS).forEach((g) => {
    const items = inGroup(g)
    if (!items.length) return
    const keep = items.find((el) => el === document.activeElement)
      ?? items.find((el) => el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true')
      ?? items[0]
    items.forEach((el) => { el.tabIndex = el === keep ? 0 : -1 })
  })
}

export function groupKeys(event) {
  const g = event.target.closest?.(GROUPS)
  if (!g) return
  const items = inGroup(g)
  const at = items.indexOf(event.target)
  if (at < 0) return
  let next = null
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (at + 1) % items.length
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (at - 1 + items.length) % items.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = items.length - 1
  if (next === null) return
  event.preventDefault()
  event.stopPropagation()
  items.forEach((el, i) => { el.tabIndex = i === next ? 0 : -1 })
  items[next].focus()
}

/** Put the keyboard on what opened: its [data-autofocus], or the first thing that takes it. */
export function focusInto(container) {
  const go = () => (container?.querySelector('[data-autofocus]') ?? container?.querySelector(focusable))?.focus({ preventScroll: true })
  // At once, so the first keys typed land in it; again a frame later if it was not ready.
  go()
  if (!container?.contains(document.activeElement)) requestAnimationFrame(go)
}

// What the keyboard reaches is wholly in sight (Firefox leaves it half behind the edge). Not for a press: what is under it stays.
const keepInSight = (el) => { if (el.matches(':focus-visible')) el.scrollIntoView({ block: 'nearest' }) }

/**
 * A popover of the bar. It opens away from the note (up, or beside it), stays inside the canvas and above the controls at its
 * foot (pop-place.mjs), scrolls inside when the window is low,
 * takes the keyboard when opened from the keyboard, and closes on Escape (back to its button)
 * or a press outside.
 */
export function Pop({ id, open, onClose, anchor, layer, note, label, children, className = '', side = false, takeFocus = false, follow = false, stay = false }) {
  const ref = React.useRef(null)
  const again = React.useRef(null)
  React.useLayoutEffect(() => { if (open) groupStops(ref.current) })
  const [at, setAt] = React.useState(null)
  React.useLayoutEffect(() => {
    if (!open || !ref.current || !anchor || !layer) return
    const place = () => {
      const el = ref.current
      const box = layer.getBoundingClientRect()
      const a = anchor.getBoundingClientRect()
      const bar = anchor.closest('.sb-style-bar')?.getBoundingClientRect() ?? a
      // its height with nothing cut off, also while it scrolls inside
      const size = { width: el.offsetWidth, height: el.scrollHeight + el.offsetHeight - el.clientHeight }
      const { left, top, maxHeight } = placePop({ box, size, bar, anchor: a, note: note ?? null, side })
      // Placed in the page's terms, then written relative to whatever holds the popover.
      const parent = el.offsetParent?.getBoundingClientRect() ?? box
      const next = { left: Math.round(left - parent.left), top: Math.round(top - parent.top), maxHeight: Math.floor(maxHeight), scrolls: size.height > Math.ceil(maxHeight) }
      setAt((prev) => (prev?.left === next.left && prev?.top === next.top && prev?.maxHeight === next.maxHeight && prev?.scrolls === next.scrolls ? prev : next))
    }
    place()
    again.current = place
    const watch = new ResizeObserver(place)
    watch.observe(ref.current)
    return () => { again.current = null; watch.disconnect() }
  }, [open, anchor, layer, note?.top, note?.left, side])
  // follow: placed again whenever its bar was (a page made smaller in its own size panel moves the bar up, and the panel, held
  // by the bar, went under the header with it).
  React.useLayoutEffect(() => { if (follow) again.current?.() })
  React.useEffect(() => {
    if (!open) return undefined
    const outside = (event) => {
      if (ref.current?.contains(event.target) || anchor?.contains(event.target)) return
      // A press inside another of the bar's popovers (the custom colour beside this one) is not outside.
      if (event.target.closest?.('.sb-pop')) return
      // stay: it holds something that is being made or compared, so only its own buttons, Escape and another selection close it.
      if (stay && !event.target.closest?.('.sb-style-bar')) return
      onClose(false)
    }
    // Escape with the keyboard handed back (after a swatch was pressed) closes the popover and
    // does only that: the canvas does not also clear the selection on the same press.
    const escape = (event) => {
      if (event.key !== 'Escape' || document.querySelector('.sb-inline-editor')) return
      const at = document.activeElement
      const free = !at || at === document.body || at === document.documentElement || at.closest?.('#slateCanvas') || at.closest?.('.sb-style-bar')
      if (!free) return
      event.stopImmediatePropagation()
      event.preventDefault()
      onClose(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape, true) }
  }, [open, anchor, onClose])
  React.useLayoutEffect(() => {
    // Opened from the keyboard, or a popover for typing (a label, a size): the keyboard goes in.
    if (open && (takeFocus || (document.activeElement === anchor && anchor?.matches(':focus-visible')))) focusInto(ref.current)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null
  return (
    <div
      ref={ref}
      id={id}
      role="group"
      aria-label={label}
      className={`sb-pop ${className}`}
      data-scrolls={at?.scrolls ? '' : undefined}
      style={{ left: at?.left ?? -9999, top: at?.top ?? -9999, opacity: at ? 1 : 0, maxHeight: at?.maxHeight, overflowY: at?.scrolls ? 'auto' : undefined }}
      onFocus={at?.scrolls ? (event) => keepInSight(event.target) : undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          event.preventDefault()
          onClose(true)
          return
        }
        groupKeys(event)
      }}
    >
      {children}
    </div>
  )
}

/** A phone sheet from the bottom edge. */
export function Sheet({ title, onClose, children, id, style }) {
  const ref = React.useRef(null)
  useBottomTurn('inHand')
  React.useLayoutEffect(() => { groupStops(ref.current) })
  // Focus goes to the sheet's first control, or to the one marked data-autofocus (a text box that already took the
  // keyboard in the tap that opened it: moving focus to Close would put the phone's keyboard away again).
  React.useEffect(() => {
    requestAnimationFrame(() => (ref.current?.querySelector('[data-autofocus]') ?? ref.current?.querySelector(focusable))?.focus({ preventScroll: true }))
  }, [])
  // On the page itself, above everything beside the canvas (the conversation, the zoom control).
  return createPortal(
    <div
      ref={ref}
      id={id}
      className="sb-sheet"
      data-design={designHere() ? '' : undefined}
      style={style}
      role="dialog"
      aria-label={title}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); return } groupKeys(event) }}
    >
      <div className="sb-sheet-grip" aria-hidden />
      <div className="sb-sheet-head">
        <h2>{title}</h2>
        <button type="button" className="sb-sheet-close" aria-label="Close" onClick={onClose}><CloseIcon /></button>
      </div>
      {children}
    </div>,
    document.body
  )
}

/** A row of mutually exclusive choices, as radio buttons. */
export function Choices({ label, value, options, onPick, className = 'sb-choices' }) {
  return (
    <div role="radiogroup" aria-label={label} className={className}>
      {options.map((o) => (
        <BarButton key={o.key} role="radio" checked={value === o.key} label={o.label ?? o.name} tip={!o.text && Boolean(o.icon)}
          onClick={() => onPick(o.key)}>
          {o.icon ?? o.text ?? o.name}
        </BarButton>
      ))}
    </div>
  )
}
