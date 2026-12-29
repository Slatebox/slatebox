import React from 'react'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'

// Someone else's change this page cannot draw in place: a reload shows it. Nothing is lost by waiting.
// In the corner's stack with the other cards: on its own place there a card, or a phone's message box, lay over its button.
export default function NewerSlate({ onReload = () => window.location.reload() }) {
  return <CornerDockItem order={DOCK_ORDER.newer} fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250, maxWidth: 'calc(100vw - 32px)' }}><Paper role="status" elevation={3} data-newer-slate="" sx={{ boxSizing: 'border-box',
    display: 'flex', alignItems: 'center', gap: 1, pl: 2, pr: 1, py: 0.75, borderRadius: 2, fontSize: 14 }}>
    <span>A teammate updated this slate.</span>
    <Button size="small" onClick={onReload} sx={{ textTransform: 'none', fontWeight: 700, minHeight: 36, flex: 'none' }}>Reload</Button>
  </Paper></CornerDockItem>
}
