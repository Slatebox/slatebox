import React from 'react'
import { Meteor } from 'meteor/meteor'
import { createPortal } from 'react-dom'
import IconButton from '@mui/material/IconButton'
import Snackbar from '@mui/material/Snackbar'
import Tooltip from '@mui/material/Tooltip'
import UndoIcon from '@mui/icons-material/Undo'
import RedoIcon from '@mui/icons-material/Redo'
import { undoRedoKeys } from '../../api/common/undo-redo-keys.mjs'
import { CORNER_RAISED, DOCK_MOVE, UNDO_RISE_VAR } from '../../api/common/corner-dock.mjs'
import { undoAway } from '../common/undo-away.mjs'
import { UNDO_LEFT } from '../../api/common/undone-notes.mjs'
import { undoSaid } from '../../api/common/open-comments.mjs'

const stop = (event) => event.stopPropagation()

/**
 * Undo and Redo for the person at this canvas: their own steps only (a teammate's or an agent's
 * changes are not theirs to take back), in the engine's history, which also holds their changes to
 * a board (useWorkshopOnCanvas). Drawn inside the canvas, at its bottom-left corner from a tablet up
 * and as a slim column at the left on a phone, level with the zoom control. Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z
 * and Ctrl+Y do the same from the keyboard. What an undo could not do is said under the canvas, and that it
 * took a note away somebody else commented on (talk: createUndoTalk; comments(): the slate's comments).
 */
export default function UndoRedoControls({ slate, narrow = false, talk = null, comments = null }) {
  const engine = slate?.v2 ?? slate
  const element = engine?.element ?? null
  const [state, setState] = React.useState({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null })
  const [said, setSaid] = React.useState(null)
  const rows = React.useRef(comments)
  rows.current = comments
  React.useEffect(() => {
    if (!slate?.onUndoRedo) return undefined
    return slate.onUndoRedo((next, outcome) => {
      setState(next)
      // (a board's step whose undo the page does not have yet: it stays, and why is said)
      const there = talk && rows.current ? rows.current() : []
      const took = talk?.said(outcome, there, Meteor.userId())
      talk?.know(slate.nodes?.allNodes, there)
      const text = [outcome && undoSaid(outcome), took].filter(Boolean).join(' ') || (outcome?.reason === 'not-loaded' && undoAway(outcome.action === 'undo', navigator.onLine === false || !Meteor.status().connected))
      if (text) setSaid({ key: Date.now(), text })
    })
  }, [slate, talk])
  // (a teammate's change that was on its way as this person pressed Undo: known a moment later)
  React.useEffect(() => {
    const left = ({ detail }) => { if (detail?.slate === slate || detail?.slate === engine) setSaid({ key: Date.now(), text: detail.text }) }
    window.addEventListener(UNDO_LEFT, left)
    return () => window.removeEventListener(UNDO_LEFT, left)
  }, [slate, engine])
  // The pill sits in the bottom-left corner (a column on a phone), where the presence pill
  // (CornerPresence) would cover it: that starts right of where it ends (--sb-undo-redo-end, in the viewport).
  // The corner dock (CanvasCornerDock.jsx) stacks above it: how far its top rises above the canvas's foot
  // (UNDO_RISE_VAR; a phone's column is taller than the row) moves the dock when it changes.
  const pill = React.useRef(null)
  React.useLayoutEffect(() => {
    const node = pill.current
    if (!node || typeof document === 'undefined') return undefined
    const root = document.documentElement
    const place = () => {
      const box = node.getBoundingClientRect()
      root.style.setProperty('--sb-undo-redo-end', `${Math.round(box.right)}px`)
      // (the foot of the canvas's own area: a reader's canvas may reach on under a cookie notice, READER_ROOM_CSS)
      const foot = element?.parentElement?.getBoundingClientRect?.().bottom
      const rise = Number.isFinite(foot) && box.height > 0 ? Math.max(0, Math.round(foot - box.top)) : null
      if (rise === null) root.style.removeProperty(UNDO_RISE_VAR)
      else root.style.setProperty(UNDO_RISE_VAR, `${rise}px`)
      window.dispatchEvent(new Event(DOCK_MOVE))
    }
    place()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    watch?.observe(node)
    window.addEventListener('resize', place)
    window.addEventListener(CORNER_RAISED, place)
    return () => {
      watch?.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener(CORNER_RAISED, place)
      root.style.removeProperty('--sb-undo-redo-end')
      root.style.removeProperty(UNDO_RISE_VAR)
      window.dispatchEvent(new Event(DOCK_MOVE))
    }
  }, [narrow, element, slate])
  if (!element || !slate?.onUndoRedo) return null
  const keys = undoRedoKeys(typeof navigator === 'undefined' ? '' : navigator.platform || navigator.userAgent)
  // A phone has no keyboard to name.
  const hint = (key) => narrow ? '' : ` (${key})`
  const undoTitle = (state.undoLabel ? `Undo ${lower(state.undoLabel)}` : 'Undo') + hint(keys.undo)
  const redoTitle = (state.redoLabel ? `Redo ${lower(state.redoLabel)}` : 'Redo') + hint(keys.redo)
  const size = narrow ? 40 : 32
  const button = { width: size, height: size, color: 'inherit', '&.Mui-disabled': { color: 'inherit', opacity: 0.35 } }
  return <>
    {createPortal(
      <div ref={pill} className="sb-undo-redo" role="group" aria-label="Undo and redo" data-compact={narrow ? '' : undefined}
        // Presses here are not presses on the canvas: no marquee, no new note on a double-click.
        onPointerDown={stop} onMouseDown={stop} onTouchStart={stop} onDoubleClick={stop} onClick={stop}
        style={{
          position: 'absolute', zIndex: 1000, left: narrow ? 12 : 16,
          bottom: narrow ? 'calc(var(--slatebox-zoom-offset, 0px) + 12px)' : 21,
          display: 'flex', flexDirection: narrow ? 'column' : 'row', alignItems: 'center', gap: narrow ? 0 : 2,
          padding: narrow ? '4px 0' : '2px 6px', borderRadius: 18,
          background: 'var(--sb-surface, #fffef8)', color: 'var(--sb-ink, #193c2f)',
          border: '1px solid var(--sb-border, #c6d1bf)', boxShadow: '0 2px 10px rgb(25 53 41 / 12%)',
        }}>
        <Tooltip title={undoTitle} placement={narrow ? 'right' : 'top'}>
          <span><IconButton aria-label="Undo" aria-keyshortcuts={keys.undoAria} disabled={!state.canUndo} sx={button}
            onClick={() => slate.undo()}><UndoIcon fontSize={narrow ? 'medium' : 'small'} /></IconButton></span>
        </Tooltip>
        <Tooltip title={redoTitle} placement={narrow ? 'right' : 'top'}>
          <span><IconButton aria-label="Redo" aria-keyshortcuts={keys.redoAria} disabled={!state.canRedo} sx={button}
            onClick={() => slate.redo()}><RedoIcon fontSize={narrow ? 'medium' : 'small'} /></IconButton></span>
        </Tooltip>
      </div>,
      element,
    )}
    <Snackbar data-undo-notice key={said?.key} open={Boolean(said)} message={said?.text} autoHideDuration={6000}
      onClose={(_, reason) => { if (reason !== 'clickaway') setSaid(null) }}
      anchorOrigin={{ vertical: narrow ? 'top' : 'bottom', horizontal: 'center' }} sx={narrow ? { top: '64px !important' } : undefined} />
  </>
}

const lower = (label) => label.charAt(0).toLowerCase() + label.slice(1)
