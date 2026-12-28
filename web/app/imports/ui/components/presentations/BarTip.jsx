import React, { useEffect, useRef, useState } from 'react'
import Tooltip from '@mui/material/Tooltip'

/**
 * What a control of the step on screen does, said while a mouse rests on it. A press ends it, and so does the mouse anywhere else: what
 * a control says changes under the hand that pressed it, and a tip that waits for the mouse to leave a button that
 * has changed stayed over the steps.
 */
export default function BarTip({ title, children }) {
  const [open, setOpen] = useState(false)
  const over = useRef(null)
  const close = () => setOpen(false)
  useEffect(close, [title])
  useEffect(() => {
    if (!open) return undefined
    const moved = (event) => { if (!over.current?.contains(event.target)) close() }
    document.addEventListener('pointermove', moved, true)
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', close, true)
    window.addEventListener('blur', close)
    return () => {
      document.removeEventListener('pointermove', moved, true)
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('keydown', close, true)
      window.removeEventListener('blur', close)
    }
  }, [open])
  return <Tooltip ref={over} title={title} open={open && Boolean(title)} onOpen={() => setOpen(true)} onClose={close} disableTouchListener disableFocusListener>{children}</Tooltip>
}
