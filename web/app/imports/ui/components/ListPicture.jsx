import React from 'react'
import Box from '@mui/material/Box'
import SnapSlate from './SnapSlate'
import { savedMark } from '../common/listAgain.mjs'

/** A slate with nothing on it yet, by its name: a talk that has not drawn anything, for one. One nobody named stays blank. */
export const blankName = (slate) => {
  if (slate?.nodes?.length || slate?.creative || Object.keys(slate?.boards ?? {}).length) return null
  const name = String(slate?.options?.name ?? '').trim()
  return !name || /^untitled( slate)?$/i.test(name) ? null : name
}

/**
 * A slate's picture on its card. Saved again since it was drawn (the list was asked again), it is drawn again, once it is
 * in view; every other card keeps the drawing it has.
 */
export default function ListPicture({ slate, index }) {
  const place = React.useRef(null)
  const [drawn, setDrawn] = React.useState(slate)
  const old = savedMark(drawn) !== savedMark(slate)
  React.useEffect(() => {
    if (!old) return undefined
    if (typeof IntersectionObserver !== 'function') { setDrawn(slate); return undefined }
    const seen = new IntersectionObserver((entries) => { if (entries.some((one) => one.isIntersecting)) setDrawn(slate) })
    seen.observe(place.current)
    return () => seen.disconnect()
  }, [old, slate])
  // (its name on plain paper, said to be nothing more: it is not on the slate)
  const name = blankName(drawn)
  return (
    <div ref={place} style={{ width: '100%', height: '100%' }}>
      {name ? <Box data-blank-slate="" sx={{ height: '100%', boxSizing: 'border-box', p: 2.5, display: 'grid', placeItems: 'center', bgcolor: 'background.default' }}>
        <Box sx={{ color: 'text.secondary', textAlign: 'center', fontWeight: 600, lineHeight: 1.35, overflowWrap: 'anywhere', overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 3 }}>{name}</Box>
      </Box> : <SnapSlate key={savedMark(drawn)} slate={drawn} allowDrag={false} allowZoom={false} index={index} />}
    </div>
  )
}
