import React from 'react'
import SnapSlate from './SnapSlate'
import { savedMark } from '../common/listAgain.mjs'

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
  return (
    <div ref={place} style={{ width: '100%', height: '100%' }}>
      <SnapSlate key={savedMark(drawn)} slate={drawn} allowDrag={false} allowZoom={false} index={index} />
    </div>
  )
}
