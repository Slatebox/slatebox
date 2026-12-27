// The shapes a photo can wear, and the bar while it is cropped: closer, straighter, mirrored. ThingBar.jsx loads it when a crop or a
// phone's Crop sheet opens, and does what is pressed; what each press comes to is act.mjs'.
import React from 'react'
import { createPortal } from 'react-dom'
import FlipIcon from '@mui/icons-material/Flip'
import { BarButton, useRoving } from '../stylebar/parts'
import { useBottomTurn } from '../../../api/client/bottom-popups.mjs'
import { PHOTO_SHAPES, outlineOf } from '../../../api/common/design/photo-shapes.mjs'
import './photo-shapes.css'

const box = (width, height) => ({ width, height, x: (24 - width) / 2, y: (24 - height) / 2 })
const BOXES = { square: box(17, 17), tall: box(14, 19), circle: box(18, 18), arch: box(15, 19), heart: box(19, 18) }
// (a tear and round corners as fine as the page's own could not be seen this small)
const TORN = 'M2.5 5L6 3.8 9 5.4 12.5 3.9 16 5.2 19 4 21.5 5 20.3 8.5 21.6 12 20.2 15.4 21.4 19 18 20.2 14.8 18.8 11.4 20.1 8 18.9 5 20 2.6 19 3.8 15.6 2.5 12 3.9 8.6Z'
/** A shape as its own small picture. */
function ShapeIcon({ id }) {
  const at = BOXES[id] ?? box(20, 16), d = ['arch', 'heart'].includes(id) ? outlineOf(id, at) : null
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden className="sb-shape-icon">
    {d ? <path d={d} transform={`translate(${at.x} ${at.y})`} /> : id === 'torn' ? <path d={TORN} /> : id === 'circle' ? <circle cx="12" cy="12" r="9" /> : <rect {...at} rx={id === 'rounded' ? 5 : 0} />}
  </svg>
}
const [plain, ...shapes] = PHOTO_SHAPES
/** Straight edges, a square, a tall one, then the shapes: what is pressed is a row of the design table with its input. */
const CHOICES = [plain, { id: 'square', label: 'Square', crop: 'square' }, { id: 'tall', label: 'Tall', crop: 'portrait' }, ...shapes]

/** now: the shape the photo wears; onPick(action, input). named: with the words under each, in a phone's sheet. */
export function ShapeRow({ now, onPick, named = false, disabled = false }) {
  return <div className={`sb-photo-shapes${named ? ' sb-named' : ''}`} role="group" aria-label="Shape of the photo">
    {CHOICES.map(({ id, label, crop }) => <BarButton key={id} label={label} tip={!named} pressed={crop ? undefined : now === id} disabled={disabled} data-photo-shape={id}
      onClick={() => (crop ? onPick('crop', { shape: crop }) : onPick('photoShape', { shape: id }))}><ShapeIcon id={id} />{named && <span>{label}</span>}</BarButton>)}
  </div>
}

const within = (n, low, high) => Math.min(high, Math.max(low, n))
/**
 * crop: the engine's crop, null for the moment in which another shape is put on; look: { zoom, turn, mirrored }, as it was last.
 * On a phone it is a sheet from the screen's edge, over the bar under the canvas (one Done), and says so to the style bar
 * (phoneSheet 'cropping'), which shows the photo above it and gives the view back afterwards. children: what is said under it.
 */
export default function CropBar({ crop, look, now, mode, barRef, phoneSheet = null, setPhoneSheet, onPick, onCancel, onReady, children = null }) {
  const off = !crop, turn = Math.round(look.turn * 10) / 10, phone = mode === 'phone'
  useBottomTurn('inHand')
  // (the style bar closes its sheet when what is selected is told anew: a crop that is still open says it again)
  React.useEffect(() => { if (phone && phoneSheet !== 'cropping') setPhoneSheet?.('cropping') }, [phone, phoneSheet]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => () => setPhoneSheet?.((was) => (was === 'cropping' ? null : was)), []) // eslint-disable-line react-hooks/exhaustive-deps
  useRoving(barRef, [mode])
  React.useLayoutEffect(() => { onReady?.() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const bar = <div ref={barRef} className="sb-style-bar sb-crop-bar" data-mode={mode} role="toolbar" aria-label="Crop the photo" data-crop-bar="">
    <ShapeRow now={now} onPick={onPick} disabled={off} />
    <div className="sb-crop-tools">
      <label className="sb-thing-zoom">Closer<input type="range" min="1" max="4" step="0.02" disabled={off} value={within(look.zoom, 1, 4)} onChange={(event) => crop.zoomTo(Number(event.target.value))} aria-label="Closer" /></label>
      <label className="sb-thing-zoom">Straighten<input type="range" min="-45" max="45" step="0.5" disabled={off} value={within(turn, -45, 45)} onChange={(event) => crop.turnTo(Number(event.target.value))}
        aria-label="Straighten the photo in its frame" aria-valuetext={`${turn} degrees`} data-crop-straighten="" /><output aria-hidden>{turn}°</output></label>
      <div className="sb-crop-ends">
        <BarButton label="Mirror the photo" tip={false} pressed={look.mirrored} disabled={off} onClick={() => crop.flip(true)} data-crop-mirror=""><FlipIcon aria-hidden />Mirror</BarButton>
        <span className="sb-sep" aria-hidden />
        <BarButton label="Cancel: the photo as it was" tip={false} disabled={off} onClick={onCancel}>Cancel</BarButton>
        <BarButton label="Done: keep this crop" tip={false} className="sb-ask" disabled={off} onClick={() => crop.keep()} data-crop-keep="">Done</BarButton>
      </div>
    </div>
  </div>
  return phone ? createPortal(<div className="sb-sheet sb-crop-sheet">{bar}{children}</div>, document.body) : <>{bar}{children}</>
}
