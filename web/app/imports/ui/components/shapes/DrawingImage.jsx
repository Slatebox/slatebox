// One described drawing, shown before it is on the slate: as an image, where nothing in a file can run or load. It
// stands on a light card in both themes, as it will on a slate's paper, so dark parts never sink into a dark page.
import React from 'react'
import Box from '@mui/material/Box'

export const drawingUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

export const drawingTileSx = (on) => ({
  display: 'block', width: '100%', minWidth: 0, borderRadius: 2, overflow: 'hidden', boxShadow: (theme) => `0 0 0 ${on ? 2 : 1}px ${on ? theme.palette.primary.main : theme.palette.divider}`,
  '&:hover': { boxShadow: (theme) => `0 0 0 2px ${theme.palette.primary.main}` },
  '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 3 },
})

/** plain: inside a tile that carries the name and the edge already. */
export default function DrawingImage({ drawing, plain = false, sx }) {
  return (
    <Box sx={{ boxSizing: 'border-box', p: 1.5, bgcolor: '#fbfaf7', ...(plain ? {} : { borderRadius: 2, border: '1px solid', borderColor: 'divider' }), ...sx }}>
      <img src={drawingUrl(drawing.svg)} alt={plain ? '' : drawing.title} draggable={false} style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain' }} />
    </Box>
  )
}
