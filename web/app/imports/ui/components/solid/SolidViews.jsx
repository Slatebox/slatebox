// 3D's part of the zoom control (SolidButton puts it there): fit, the angle with the grid, and the layers taken apart.
import React, { useEffect, useRef, useState } from 'react'
import ViewInArOutlinedIcon from '@mui/icons-material/ViewInArOutlined'
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined'
import FitScreenOutlinedIcon from '@mui/icons-material/FitScreenOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import CheckIcon from '@mui/icons-material/Check'

export const ANGLES = Object.freeze([['corner', 'Corner'], ['top', 'Top'], ['front', 'Front'], ['side', 'Side']])

export default function SolidViews({ phone, angle, onAngle, layers, apart, onApart, onFit, grid, onGrid }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (event) => { if (!box.current?.contains(event.target)) setOpen(false) }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [open])
  const pick = (key) => { setOpen(false); onAngle(key) }
  const keys = (event) => {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); box.current?.querySelector('[aria-haspopup]')?.focus() }
    const items = [...(box.current?.querySelectorAll('[role^=menuitem]') ?? [])], at = items.indexOf(document.activeElement), step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (at >= 0 && step) { event.preventDefault(); items[(at + step + items.length) % items.length].focus() }
  }
  useEffect(() => { if (open) box.current?.querySelector('[aria-checked=true]')?.focus({ preventScroll: true }) }, [open])
  const name = ANGLES.find(([key]) => key === angle)?.[1]
  return (
    <span className="sb-solid-views" ref={box} onKeyDown={keys}>
      {onFit && <button type="button" className="sb-solid-tool" aria-label="Fit to screen" title="Fit to screen" onClick={onFit}><FitScreenOutlinedIcon aria-hidden /></button>}
      <span className="sb-solid-angle">
        <button type="button" className="sb-solid-tool" aria-haspopup="menu" aria-expanded={open} aria-label={`Look from: ${name}`} title="Look from" onClick={() => setOpen(!open)}>
          <ViewInArOutlinedIcon aria-hidden />{!phone && <>{name}<ExpandMoreIcon aria-hidden className="sb-solid-caret" /></>}
        </button>
        {open && <span className="sb-solid-menu" role="menu" aria-label="Look from">
          {ANGLES.map(([key, label]) => <button key={key} type="button" role="menuitemradio" aria-checked={key === angle} onClick={() => pick(key)}>{label}</button>)}
          {onGrid && <button type="button" role="menuitemcheckbox" aria-checked={grid} onClick={() => onGrid(!grid)}>Grid{grid && <CheckIcon aria-hidden />}</button>}
        </span>}
      </span>
      {layers && <button type="button" className="sb-solid-tool" aria-pressed={apart} aria-label="Layers apart" title={apart ? 'Put the layers together' : 'Take the layers apart'} onClick={() => onApart(!apart)}>
        <LayersOutlinedIcon aria-hidden />{!phone && 'Layers'}
      </button>}
    </span>
  )
}
