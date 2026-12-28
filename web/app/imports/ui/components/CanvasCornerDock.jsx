// The canvas's bottom-left corner has one owner (owner, 2026-12-02: "the messages on the left are
// obscuring?"). Listen to a call, its Listening bar and badge, Action items, the recipe row (the Synced
// chip beside "Kept up to date by N recipes", CanvasRecipes), a board's status (WorkshopStatus) and the
// guest save nudge each used to place itself with its own fixed offset above Undo/Redo, so any one that
// grew ran into the next, and the board's status lay under Listen to a call (owner, 2026-12-24). Now each
// renders into this one dock (CornerDockItem), a column that grows upward from just above the Undo/Redo
// and who's-here row, in a fixed order, so they stack and never overlap.
//
// The camera's fit keeps the diagram clear of the dock's chips: the recipe row and Listen to a call
// register their own boxes (useCanvasReserve -> useFitClear), not the dock's full-width column.
//
// The dock also says how much of the canvas's foot it covers (setCornerReserve, --sb-corner-reserve: from the canvas's
// bottom edge up to the dock's top), so the Pen stays above it (ink.css) and the agents' pointers,
// tags and step lists rest above it (AgentPresenceListener coveredEdges).
//
// Z-order in the corner (low to high): the canvas SVG (agent pointer, tag, steps) < the Pen 6 <
// Undo/Redo 1000 < this dock and CornerPresence 1200 < popovers, menus and the Listen gate 1300 < dialogs.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import Box from '@mui/material/Box'
import { DOCK_BOTTOM, DOCK_FOOT_VAR, DOCK_LEFT_VAR, DOCK_MAX_WIDTH, DOCK_MOVE, DOCK_ORDER, DOCK_RIGHT_VAR, dockFoot, dockLeft, dockReserve, dockRightRoom, overDesign, setCornerReserve, visibleCards } from '../../api/common/corner-dock.mjs'
import { canvasReserve, OVER } from '../../api/client/canvas-reserve.mjs'
import { useBottomTurn } from '../../api/client/bottom-popups.mjs'
import { onHandsOff } from '../../api/client/hands.mjs'
import useDialogOpen from '../common/useDialogOpen'

export { DOCK_ORDER }
/** Where a card of the corner stands on a page that has no dock. */
export const CORNER_CARD = Object.freeze({ position: 'fixed', left: 16, bottom: DOCK_BOTTOM, zIndex: 1250 })

// The dock's element while a canvas shows it (one at a time), for the items to render into.
let dockElement = null
let dockHidden = false
const listeners = new Set()
const setDock = (element) => {
  if (dockElement === element) return
  dockElement = element
  for (const listener of listeners) listener()
}
const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const useDock = () => useSyncExternalStore(subscribe, () => dockElement, () => null)
const useDockHidden = () => useSyncExternalStore(subscribe, () => dockHidden, () => false)

// A box in the corner the dock stands on, or null while it is not shown (display none, not placed yet: visibility hidden).
function cornerBox(selector) {
  const element = typeof selector === 'string' ? document.querySelector(selector) : selector
  if (!element || getComputedStyle(element).visibility === 'hidden') return null
  const box = element.getBoundingClientRect()
  return box.width > 0 && box.height > 0 ? box : null
}
// The Made with mark in the bottom-left corner only: a mark set inline or centred elsewhere (a course's player) is not
// what the dock stands on.
const cornerMark = () => {
  const marks = [...document.querySelectorAll('[data-made-with-chip]')].map(cornerBox).filter(Boolean)
  return marks.find((box) => box.left < window.innerWidth / 3 && box.bottom > window.innerHeight * 2 / 3) || null
}

/** Fired on window when the dock changes size: agent pointers resting in a corner move with it. */
export const DOCK_RESIZED = 'sb-corner-dock-resized'

/**
 * The dock: mounted once by the canvas page. Its bottom sits 8px above the Undo/Redo and who's-here
 * row (21px off the canvas's foot, 38px tall, above any board footer; on a phone 8px above Undo/Redo's
 * taller column), or 8px above a huddle's row of call tiles while one shows, its items stacked upward.
 */
// designs: () → the pages of designs on the screen, where the design studio is on (Canvas.jsx).
export default function CanvasCornerDock({ hidden = false, designs = null }) {
  const ref = useRef(null)
  designsHere = designs
  useLayoutEffect(() => () => { designsHere = null }, [])
  // out of sight (a phone's conversation is open), its cards hold no turn at the foot: the cookie notice waited for a card
  // nobody could see, over an empty strip
  useLayoutEffect(() => {
    dockHidden = hidden
    for (const listener of listeners) listener()
    return () => { dockHidden = false }
  }, [hidden])
  // The items render into it for as long as it is mounted (hiding it keeps them, and their state).
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return undefined
    setDock(node)
    return () => {
      if (dockElement === node) setDock(null)
    }
  }, [])
  useLayoutEffect(() => {
    const node = ref.current
    if (!node || typeof document === 'undefined') return undefined
    const root = document.documentElement
    const place = () => {
      const css = getComputedStyle(root)
      const canvasBottom = parseFloat(css.getPropertyValue('--sb-canvas-bottom')) || 0
      // First where it stands: on what lies under it, at one left edge with it (Undo/Redo, who's here, the Made with mark in
      // the bottom-left corner; a visitor has no Undo/Redo). Then it is measured once, where it now is.
      const left = dockLeft({ undo: cornerBox(OVER.undo), mark: cornerMark() })
      if (left === null) node.style.removeProperty(DOCK_LEFT_VAR)
      else if (node.style.getPropertyValue(DOCK_LEFT_VAR) !== `${left}px`) node.style.setProperty(DOCK_LEFT_VAR, `${left}px`)
      const floor = canvasBottom + (parseFloat(css.getPropertyValue('--sb-board-footer')) || 0) + 8
      const below = [cornerBox(OVER.undo), cornerBox(OVER.people), cornerMark()]
      const foot = dockFoot({ dock: node.getBoundingClientRect(), below, innerHeight: window.innerHeight, floor })
      if (node.style.getPropertyValue(DOCK_FOOT_VAR) !== `${foot}px`) node.style.setProperty(DOCK_FOOT_VAR, `${foot}px`)
      // Hidden (a narrow window showing the chat): only the Undo/Redo row is reserved.
      const hiddenNow = node.offsetParent === null && getComputedStyle(node).display === 'none'
      const box = node.getBoundingClientRect()
      setCornerReserve(`${dockReserve({ dockTop: hiddenNow ? null : box.top, innerHeight: window.innerHeight, canvasBottom })}px`)
      // Clear of a phone's zoom control (the engine's slim column at the canvas's right edge), never under it.
      const zoom = document.querySelector(OVER.zoom)?.getBoundingClientRect() || null
      const canvasRight = parseFloat(css.getPropertyValue('--sb-canvas-right')) || 0
      const room = dockRightRoom({ innerWidth: window.innerWidth, canvasRight, zoom, dockBottom: box.bottom })
      if (node.style.getPropertyValue(DOCK_RIGHT_VAR) !== `${room}px`) node.style.setProperty(DOCK_RIGHT_VAR, `${room}px`)
      window.dispatchEvent(new Event(DOCK_RESIZED))
      // The chips the fit keeps clear of (the recipe row, Listen to a call) moved with the dock, though
      // their own size did not change (an item came or went under them, a huddle's tiles showed).
      canvasReserve.changed()
    }
    // Placed in the next frame, before it paints: measured here, in the commit that mounts the canvas's chrome, it forced
    // the page's whole layout (the slate's drawing too) inside that commit's task (canvas boot TBT, 2026-12-17).
    const frames = typeof requestAnimationFrame === 'function'
    const first = frames ? requestAnimationFrame(place) : setTimeout(place, 0)
    // The zoom control is drawn by the engine after the board loads.
    const later = setTimeout(place, 1500)
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    watch?.observe(node)
    window.addEventListener('resize', place)
    // Moved without changing size (a huddle's tiles came or went under it, Undo/Redo became a column).
    window.addEventListener(DOCK_MOVE, place)
    return () => {
      if (frames) cancelAnimationFrame(first)
      else clearTimeout(first)
      clearTimeout(later)
      watch?.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener(DOCK_MOVE, place)
      setCornerReserve(null)
      node.style.removeProperty(DOCK_RIGHT_VAR)
      node.style.removeProperty(DOCK_FOOT_VAR)
      node.style.removeProperty(DOCK_LEFT_VAR)
    }
  }, [hidden])
  return (
    <Box ref={ref} data-corner-dock="" data-canvas-chrome=""
      sx={{
        position: 'fixed',
        // Above Undo/Redo and who's here, and above a huddle's row of call tiles while one shows.
        bottom: DOCK_BOTTOM,
        zIndex: 1200,
        // Undo and Redo's own left edge (12 on a phone), or the Made with mark's where there is no Undo/Redo (measured)
        left: { xs: `var(${DOCK_LEFT_VAR}, 12px)`, sm: `var(${DOCK_LEFT_VAR}, 16px)` },
        display: hidden ? 'none' : 'flex',
        flexDirection: 'column-reverse',
        alignItems: 'flex-start',
        gap: 1,
        // As wide as its widest item (the Listening bar's 380px, the recipe row's two chips side by side,
        // never squeezed so a chip wraps or runs past its reserved box), never past the canvas's right, and never under
        // a phone's zoom column (DOCK_RIGHT_VAR, measured in place()).
        maxWidth: DOCK_MAX_WIDTH,
        // Only the items take presses: the gaps between them are the canvas's.
        pointerEvents: 'none',
        // An item is as wide as what it paints (its own limit, CornerDockItem maxWidth): no unseen part beside it takes presses.
        '& > [data-corner-dock-item]': { pointerEvents: 'auto', maxWidth: 'min(var(--sb-dock-item-max, 100%), 100%)' },
        '& > [data-corner-dock-item]:empty': { display: 'none' },
        // An item whose only content is empty (the recipe row before its answers come) takes no gap either.
        '& > [data-corner-dock-item]:not(:has(> :not(:empty)))': { display: 'none' },
        // Listen to a call and Action items keep the stack's gap between them; on a small window, where both are away, so does theirs.
        '& > [data-corner-dock-item] > [data-live]': { gap: 1 },
        '& > [data-corner-dock-item]:has(> [data-live])': { display: { xs: 'none', md: 'block' } },
      }} />
  )
}

// A growth card never lies over a design being worked on (corner-dock.mjs overDesign): looked at while one wants to show.
let designsHere = null
function useOverDesign(wanted, dock) {
  const [over, setOver] = useState(false)
  const watching = Boolean(wanted && dock && designsHere)
  useLayoutEffect(() => {
    if (!watching) { setOver(false); return undefined }
    const look = () => setOver(overDesign({ pages: designsHere?.() ?? [], dockBottom: dock.getBoundingClientRect().bottom, innerWidth: window.innerWidth }))
    look()
    const every = setInterval(look, 500)
    return () => clearInterval(every)
  }, [watching, dock])
  return watching && over
}

// The growth cards up now (guestSave, together, teammate: corner-dock.mjs GROWTH_CARDS), for one at a time.
const growthUp = new Map()
const growthListeners = new Set()
let growthSnapshot = []
const growthChanged = () => {
  growthSnapshot = [...growthUp.keys()].filter((kind) => growthUp.get(kind) > 0)
  for (const listener of growthListeners) listener()
}
const subscribeGrowth = (listener) => {
  growthListeners.add(listener)
  return () => growthListeners.delete(listener)
}
/** The growth cards up now, shown or waiting. */
export const useGrowthUp = () => useSyncExternalStore(subscribeGrowth, () => growthSnapshot, () => growthSnapshot)

/**
 * One item in the dock, at its place in the stack (DOCK_ORDER: lower is nearer Undo/Redo). Where
 * no canvas shows the dock (another page), it sits where it always did: fallback, a fixed place.
 * growth: a growth card's kind (corner-dock.mjs GROWTH_CARDS): only the first one up shows; the others stay mounted,
 * hidden, until it goes (fun P2-7), and until the person's hands are off (hands.mjs).
 */
export function CornerDockItem({ order, fallback = null, growth = null, maxWidth = null, children }) {
  const dock = useDock()
  const up = useGrowthUp()
  useLayoutEffect(() => {
    if (!growth) return undefined
    growthUp.set(growth, (growthUp.get(growth) || 0) + 1)
    growthChanged()
    return () => {
      growthUp.set(growth, (growthUp.get(growth) || 1) - 1)
      growthChanged()
    }
  }, [growth])
  const queued = Boolean(growth) && !visibleCards({ cards: up }).includes(growth)
  // and never while a dialog is open: it would lie under its backdrop, or beside it on a small screen
  const dialog = useDialogOpen(Boolean(growth) && !queued)
  const covered = useOverDesign(Boolean(growth) && !queued, dock) || dialog
  const unseen = useDockHidden() && Boolean(dock)
  // a growth card is the foot of the screen's save card (bottom-popups.mjs saveCard): it waits while a Pro offer is up,
  // and the architecture bar and the Made with mark wait for it
  const turn = useBottomTurn('saveCard', Boolean(growth) && !queued && !covered && !unseen)
  // it waited behind another popup: once that one goes it comes back, but never while they type or hold a press
  const behind = Boolean(growth) && up.includes(growth) && (queued || !turn)
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (behind) { setHeld(true); return undefined }
    return held ? onHandsOff(() => setHeld(false)) : undefined
  }, [behind, held])
  const waiting = queued || covered || (Boolean(growth) && !turn) || held
  const hide = waiting ? { display: 'none' } : null
  if (dock) return createPortal(<Box data-corner-dock-item="" data-growth-card={growth || undefined} sx={{ order, ...(maxWidth && { '--sb-dock-item-max': maxWidth }), ...hide }}>{children}</Box>, dock)
  return fallback ? <Box sx={{ ...fallback, ...hide }}>{children}</Box> : <>{children}</>
}
