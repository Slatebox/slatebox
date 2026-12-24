import React from 'react'
import { startInkTool, tidyInk } from 'slateboxjs'
import Tooltip from '@mui/material/Tooltip'
import Snackbar from '@mui/material/Snackbar'
import DrawIcon from '@mui/icons-material/Draw'
import BorderColorIcon from '@mui/icons-material/BorderColor'
import AutoFixNormalIcon from '@mui/icons-material/AutoFixNormal'
import CloseIcon from '@mui/icons-material/Close'
import { INK_COLORS, INK_SIZES, INK_TOOL_NAMES, inkDefaults, inkToolLabel, tidyInkMessage } from './ink-choices.mjs'
import './ink.css'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { useCornerReserve } from '../../../api/client/corner-reserve.mjs'

const EraserIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden focusable="false">
    <path fill="currentColor" d="M15.1 3.6a2 2 0 0 1 2.8 0l3.5 3.5a2 2 0 0 1 0 2.8L12.3 19H20v2H9.7l-6.1-6.1a2 2 0 0 1 0-2.8zM9.6 9.1 5 13.7 9.3 18h.2l4.6-4.4z" />
  </svg>
)
const ICONS = { pen: <DrawIcon />, highlighter: <BorderColorIcon />, eraser: <EraserIcon /> }

/**
 * The Pen: draw freehand on the slate with a pen, a highlighter or the eraser, and tidy ink into shapes.
 * Free for everyone who may edit. Closed, nothing shows: Draw in the + menu opens it (on a phone, "+ Add" →
 * Draw), never a button floating at the canvas's left (owner 2026-12-02); open, it lists the tools, colors
 * and sizes, Tidy ink and Done, at the left of the canvas. The drawing
 * is the engine's (slateboxjs startInkTool): each stroke is a note, saved, shared live and undone like
 * any note. `current` is what the engine says is on (events.onInkToolChanged), null when off.
 */
export default function InkTools({ engine, current, phone = false, open: openWanted = false, onClosed }) {
  const [told, setTold] = React.useState('')
  const reserve = useCornerReserve()
  // The last color and size each tool was used with, for when it is picked again.
  const kept = React.useRef({ pen: inkDefaults('pen'), highlighter: inkDefaults('highlighter'), eraser: inkDefaults('eraser') })
  const on = Boolean(current)

  const choose = (next) => {
    if (!engine) return
    const settings = { ...kept.current[next.tool ?? current?.tool ?? 'pen'], ...next }
    kept.current[settings.tool] = settings
    const handle = engine._inkTool
    if (handle) handle.update(settings)
    else startInkTool(engine, settings)
  }
  const stop = () => {
    engine?._inkTool?.stop()
    onClosed?.()
  }
  // Draw in the + menu (the desktop dock, a phone's "+ Add") asks for the pen.
  React.useEffect(() => {
    if (openWanted && engine && !engine._inkTool) choose({ tool: 'pen' })
  }, [openWanted, engine])
  // The tool goes with the slate: leaving the page turns it off.
  React.useEffect(() => () => engine?._inkTool?.stop(), [engine])

  const tidy = () => {
    if (!engine) return
    const selected = (engine.getSelectedNodes?.() ?? []).filter((node) => node.options?.ink)
    Promise.resolve(tidyInk(engine, selected.length ? selected : undefined))
      .then((result) => setTold(tidyInkMessage(result?.tidied ?? 0)))
      .catch(() => setTold('The ink could not be tidied. Try again.'))
  }

  const snackbar = (
    <Snackbar open={Boolean(told)} autoHideDuration={4000} onClose={() => setTold('')} message={told}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} ContentProps={{ role: 'status' }} />
  )

  // Closed: only Tidy ink's message, if one is still showing.
  if (!on) return snackbar

  const tool = current.tool ?? 'pen'
  const sizes = INK_SIZES[tool]
  return (
    <div className={'sb-ink sb-ink--open' + (phone ? ' sb-ink--phone' : '')} style={reserve} role="toolbar" aria-label="Draw" aria-orientation={phone ? 'horizontal' : 'vertical'}
      data-ink-tools={tool}>
      {INK_TOOL_NAMES.map((name) => (
        <Tooltip key={name} title={inkToolLabel(name)} placement={phone ? 'top' : 'right'}>
          <button type="button" className="sb-ink__btn" aria-label={inkToolLabel(name)} aria-pressed={tool === name}
            onClick={() => choose({ tool: name })}>{ICONS[name]}</button>
        </Tooltip>
      ))}
      {tool !== 'eraser' && <>
        <span className="sb-ink__rule" aria-hidden />
        <div className="sb-ink__group sb-ink__colors" role="group" aria-label="Color">
          {INK_COLORS.map((color) => (
            <button key={color.value} type="button" className="sb-ink__swatch" aria-label={color.name} title={color.name}
              aria-pressed={current.color === color.value} style={{ '--ink': color.value }} onClick={() => choose({ tool, color: color.value })} />
          ))}
        </div>
        <span className="sb-ink__rule" aria-hidden />
        <div className="sb-ink__group" role="group" aria-label="Size">
          {sizes.map((size) => (
            <button key={size.value} type="button" className="sb-ink__size" aria-label={size.name} title={size.name}
              aria-pressed={current.size === size.value} onClick={() => choose({ tool, size: size.value })}>
              <span style={{ width: Math.min(20, 3 + size.value * 1.2), height: Math.min(20, 3 + size.value * 1.2), background: plainColor(current.color, '#1b1f1d') }} />
            </button>
          ))}
        </div>
      </>}
      <span className="sb-ink__rule" aria-hidden />
      <Tooltip title="Tidy ink: boxes, ovals, triangles, diamonds and lines become shapes" placement={phone ? 'top' : 'right'}>
        <button type="button" className="sb-ink__btn" aria-label="Tidy ink" onClick={tidy}><AutoFixNormalIcon /></button>
      </Tooltip>
      <Tooltip title="Done (Esc)" placement={phone ? 'top' : 'right'}>
        <button type="button" className="sb-ink__btn" aria-label="Done drawing" onClick={stop}><CloseIcon /></button>
      </Tooltip>
      {snackbar}
    </div>
  )
}
