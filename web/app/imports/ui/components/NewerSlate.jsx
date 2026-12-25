import React from 'react'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'

// Someone else's change this page cannot draw in place: a reload shows it. Nothing is lost by waiting.
export default function NewerSlate({ onReload = () => window.location.reload() }) {
  return <Paper role="status" elevation={3} data-newer-slate="" sx={{ position: 'fixed', left: 16, bottom: 72, zIndex: 6, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box',
    display: 'flex', alignItems: 'center', gap: 1, pl: 2, pr: 1, py: 0.75, borderRadius: 2, fontSize: 14 }}>
    <span>A teammate updated this slate.</span>
    <Button size="small" onClick={onReload} sx={{ textTransform: 'none', fontWeight: 700, minHeight: 36, flex: 'none' }}>Reload</Button>
  </Paper>
}
