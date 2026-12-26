// Before | After, beside Keep: the canvas shows the slate as it is, or as it would be. One switch for every change that waits
// for Keep, wherever its card is. "After" is what the preview starts with.
import React from 'react'
import Box from '@mui/material/Box'
import { LOOK, lookAt } from '../common/beforeAfter.mjs'

// one switch with two halves, as high as the buttons beside it, in the ink it stands in
const look = {
  display: 'inline-flex', flex: 'none', gap: '2px', p: '2px', border: '1px solid currentColor', borderRadius: '8px', verticalAlign: 'middle',
  '& button': { appearance: 'none', m: 0, border: 0, borderRadius: '6px', p: '3px 10px', minHeight: 26, bgcolor: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, lineHeight: 1.35, cursor: 'pointer' },
  "& button[aria-checked='true']": { backgroundColor: 'color-mix(in srgb, currentColor 14%, transparent)', boxShadow: 'inset 0 0 0 1px currentColor', fontWeight: 800 },
  '& button:focus-visible': { outline: '2px solid currentColor', outlineOffset: '2px' },
  '& button:disabled': { opacity: 0.55, cursor: 'default' },
  '@media (pointer: coarse)': { '& button': { minHeight: 34, p: '3px 14px' } },
}
const HALVES = [['before', 'Before'], ['after', 'After']]
export default function BeforeAfter({ disabled = false }) {
  const [at, setAt] = React.useState('after')
  // (Keep stands under the message and over the canvas: both switches say the same)
  React.useEffect(() => {
    const heard = ({ detail }) => setAt(detail.at)
    window.addEventListener(LOOK, heard)
    return () => { window.removeEventListener(LOOK, heard) }
  }, [])
  const arrows = (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const next = at === 'after' ? 'before' : 'after'
    lookAt(next)
    event.currentTarget.querySelector(`[data-look="${next}"]`)?.focus()
  }
  return <Box component="span" sx={look} role="radiogroup" aria-label="What the slate shows" data-before-after={at} onKeyDown={arrows}>
    {HALVES.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={at === key} tabIndex={at === key ? 0 : -1} data-look={key} disabled={disabled} onClick={() => lookAt(key)}>{label}</button>)}
  </Box>
}
