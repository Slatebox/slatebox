// The moment while a slate opens: the Slatebox tile mark in the middle of the page, its tiles
// settling into place one after another, and "Opening your slate…" under it. Calm, centred, and
// still for reduced motion (the tiles are simply there). Theme tokens only.
import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { keyframes } from '@mui/material/styles'
import { TILES, AMBER } from './EmptyState'
import { SPACE } from '../common/account-space.mjs'

// Each tile fades in amber in turn, holds, and the loop starts again.
const settle = keyframes`0%, 8% { fill-opacity: 0 } 22%, 78% { fill-opacity: 1 } 92%, 100% { fill-opacity: 0 }`
const breathe = keyframes`0%, 100% { opacity: .65 } 50% { opacity: 1 }`

// Once: each tile settles in and stays, so the mark is whole (a new slate's welcome).
const placed = keyframes`from { fill-opacity: 0; transform: translateY(-4px) } to { fill-opacity: 1; transform: none }`

/**
 * The tile mark, its tiles settling in turn: on a loop while something loads, or `once` to arrive and stay. `snug`: the mark
 * alone, with no room around it, so it stays whole and readable beside a line of words (a chat's wait).
 */
export function TileLoader({ size = 96, once = false, snug = false, ink = 'text.secondary' }) {
  const [viewBox, ratio] = snug ? ['-26 -24 52 48', 48 / 52] : ['-34 -42 84 70', 70 / 84]
  return <Box component="svg" viewBox={viewBox} width={size} height={size * ratio} aria-hidden="true" focusable="false"
    sx={{ color: ink, overflow: 'visible', display: 'block',
      '& rect': { fill: AMBER, stroke: 'currentColor', strokeWidth: .9, strokeOpacity: once ? 0 : .6, vectorEffect: 'non-scaling-stroke' },
      '@media (prefers-reduced-motion: reduce)': { '& rect': { animation: 'none !important', fillOpacity: 1 } } }}>
    {TILES.map((t, i) => <Box component="rect" key={`${t.x},${t.y}`} x={t.x} y={t.y} width={t.w} height={t.h} rx={1.2}
      sx={once ? { fillOpacity: 0, animation: `${placed} .45s ${.15 + i * .09}s ease-out forwards` }
        // Started part way in, so the first frame already shows the first tiles placed: the mark reads at once.
        : { fillOpacity: 0, animation: `${settle} 2.4s ${(i * .18 - .55).toFixed(2)}s infinite ease-in-out` }} />)}
  </Box>
}

/** The whole page, or (`fill={false}`) the area it is placed in. */
export default function SlateLoading({ label = 'Opening your slate…', fill = true }) {
  return <Box role="status" aria-live="polite" sx={{
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: SPACE.block, textAlign: 'center',
    ...(fill ? { minHeight: '100svh' } : { position: 'absolute', inset: 0, pointerEvents: 'none' }),
    bgcolor: fill ? 'background.default' : 'transparent', color: 'text.primary', p: SPACE.block, boxSizing: 'border-box',
  }}>
    <TileLoader />
    <Typography variant="body1" sx={{ color: 'text.secondary', fontWeight: 500, letterSpacing: '.01em',
      animation: `${breathe} 2.4s ease-in-out infinite`, '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }}>{label}</Typography>
  </Box>
}

// Words a screen reader hears and the page does not show.
const VISUALLY_HIDDEN = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

/**
 * A player's wait (a library course, presentation, infographic or slate, playLoading.mjs): the same tile mark, alone,
 * centered on the player's own background (`bg`, its strokes in `ink`), from the first paint until the first step is
 * drawn. Its words (`label`, "Loading course") are for a screen reader only. `fixed`: over the whole window; else over
 * the box it is placed in (above the stage, under the player's own bar; `zIndex` to stand above a player's own layers).
 */
export function PlayLoading({ label, bg = 'background.default', ink = 'text.secondary', fixed = true, size = 96, zIndex = null }) {
  return <Box role="status" aria-live="polite" data-play-loading="" sx={{
    position: fixed ? 'fixed' : 'absolute', inset: 0, zIndex: zIndex ?? (fixed ? 'modal' : 1), display: 'grid', placeItems: 'center', bgcolor: bg, pointerEvents: 'none',
  }}>
    <TileLoader size={size} ink={ink} />
    <Box component="span" sx={VISUALLY_HIDDEN}>{label}</Box>
  </Box>
}
