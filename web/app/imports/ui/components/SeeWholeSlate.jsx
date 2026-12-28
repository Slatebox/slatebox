// "See the whole slate", in the canvas's corner of a slate an agent made that opened at its beginning
// (common/first-view.mjs): it stays until it is pressed once, also in later visits. The press shows all of it, and one more
// goes back, until the person moves the view themselves. A view they moved is kept, and the slate opens there
// the next time (client/last-view.mjs). Until they move it, it is framed again when the canvas changes size
// (client/beginning-view.mjs). In 3D, which has a camera and a Fit of its own, it is away (solid.css).
import React from 'react'
import Button from '@mui/material/Button'
import FitScreenOutlinedIcon from '@mui/icons-material/FitScreenOutlined'
import UndoOutlinedIcon from '@mui/icons-material/UndoOutlined'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import { sameView } from '../../api/common/fit-clear.mjs'
import { keepLastView } from '../../api/client/last-view.mjs'
import { viewOf } from '../common/showPage.mjs'

const LOOK_MS = 500
const HAND_MS = 2000

export default function SeeWholeSlate({ slate, shareId }) {
  // 'start' (not pressed yet) | 'whole' (just pressed) | null (pressed, and moved on)
  const [shown, setShown] = React.useState(() => (slate?.firstView?.seen ? null : 'start'))
  const placed = React.useRef(null) // the view as this component, not the person, placed it
  const seen = React.useRef(Boolean(slate?.firstView?.seen))
  React.useEffect(() => {
    const engine = slate?.v2
    if (!engine) return undefined
    // (a window or a panel that changes the canvas's size is not the person moving it)
    const size = () => `${engine.element?.clientWidth}x${engine.element?.clientHeight}`
    let box = size(), touched = 0
    placed.current = viewOf(engine)
    // a view that moves with nobody's hand on it (a tour, following somebody, a preview) is not theirs to keep
    const hand = (event) => { if (event.type !== 'pointermove' || event.buttons) touched = Date.now() }
    // (after the engine's own look at the size, which was asked for first)
    const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { if (slate.firstView?.resized()) placed.current = viewOf(engine) })
    sized?.observe(engine.element)
    const HANDS = ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'keydown']
    HANDS.forEach((name) => window.addEventListener(name, hand, { capture: true, passive: true }))
    const timer = setInterval(() => {
      const now = viewOf(engine)
      if (!now) return
      if (size() !== box) { box = size(); placed.current = now; return }
      if (!placed.current) { placed.current = now; return }
      if (sameView(now, placed.current)) return
      placed.current = now
      if (Date.now() - touched > HAND_MS) return
      keepLastView(shareId, now, { seen: seen.current })
      slate.phoneFrame = null // eslint-disable-line no-param-reassign
      if (seen.current) setShown(null)
    }, LOOK_MS)
    return () => { clearInterval(timer); sized?.disconnect(); HANDS.forEach((name) => window.removeEventListener(name, hand, { capture: true })) }
  }, [slate, shareId])
  if (!shown) return null
  const whole = shown === 'whole'
  const press = () => {
    if (whole) slate.firstView.start()
    else slate.firstView.whole()
    slate.phoneFrame = whole ? slate.firstView.start : null // eslint-disable-line no-param-reassign
    placed.current = viewOf(slate.v2)
    seen.current = true
    keepLastView(shareId, placed.current, { seen: true })
    setShown(whole ? 'start' : 'whole')
  }
  return (
    <CornerDockItem order={DOCK_ORDER.whole}>
      <Button
        size="small" variant="outlined" color="inherit" data-see-whole={shown} onClick={press}
        startIcon={whole ? <UndoOutlinedIcon aria-hidden /> : <FitScreenOutlinedIcon aria-hidden />}
        sx={{ bgcolor: 'background.paper', borderColor: 'divider', borderRadius: 999, px: 1.75, textTransform: 'none', whiteSpace: 'nowrap', '&:hover': { bgcolor: 'background.paper', borderColor: 'text.secondary' } }}
      >
        {whole ? 'Back to the start' : 'See the whole slate'}
      </Button>
    </CornerDockItem>
  )
}
