import React, { memo, useLayoutEffect, useRef, useState } from 'react'
import DrawingImage from '../shapes/DrawingImage'
import { loadsNothing, plainColor } from '../../../api/common/svg-values.mjs'
import { cssUrl } from '../presentations/presentationBackground.mjs'
import { fallbackOf, fontStack, onPage } from '../../../api/common/library-designs/kit.mjs'

// One page of a finished design, drawn from the notes it will be made of, in these words: what a person sees while they type and
// what opens when they pick it. Laid out in the page's own units and scaled as one, so a small picture breaks its lines where the
// large one does. Drawings are pictures of their own (their inner names never meet), and only the words change as someone types.
const INSET = 7 // the room a page keeps around words (slateboxjs src/design/fit.ts ROOM / 2)

/** A page somebody has worked on may be in any font there is, not only the starters': a small picture that knew no more than those was not drawn at all. */
const stackOf = (family) => (fallbackOf(family) ? fontStack(family) : `'${String(family || 'Manrope').split(',')[0].replace(/['"\\]/g, '').trim()}', Manrope, sans-serif`)

const Drawing = memo(function Drawing({ note }) {
  return <div style={{ position: 'absolute', left: note.x, top: note.y, width: note.width, height: note.height }}><DrawingImage plain drawing={note.style.artwork} sx={{ p: 0, bgcolor: 'transparent', height: '100%' }} /></div>
})

/** A photo in its frame: the part of it that shows (crop, 0 to 1), or all it takes to cover the frame. */
function Photo({ note: { x, y, width, height, photo: { src, crop, clip } } }) {
  const part = crop ?? { x: 0, y: 0, w: 1, h: 1 }, left = (-Number(part.x) * width) / part.w, top = (-Number(part.y) * height) / part.h, turned = part.rotate || part.flipX || part.flipY
  const frame = clip && loadsNothing(clip) ? clip : undefined // the shape it wears (photo-shapes.mjs clipFor)
  return <div style={{ position: 'absolute', left: x, top: y, width, height, overflow: 'hidden', clipPath: frame }}>
    <div style={{ position: 'absolute', width: width / Number(part.w), height: height / Number(part.h), left, top,
      ...(turned && { transformOrigin: `${width / 2 - left}px ${height / 2 - top}px`, transform: `rotate(${Number(part.rotate) || 0}deg) scale(${part.flipX ? -1 : 1}, ${part.flipY ? -1 : 1})` }),
      backgroundImage: cssUrl(src), backgroundSize: crop ? '100% 100%' : 'cover', backgroundPosition: 'center' }} />
  </div>
}

/** Words in their box, made smaller together until they fit, as the page does. */
function Words({ note: given }) {
  // one that is on no page yet stands where a page will put it
  const note = given.style.textBox === undefined ? { ...given, ...onPage(given) } : given
  const box = useRef(null), inner = useRef(null)
  const { style: s } = note
  const badge = s.role === 'badge'
  const area = badge ? null : s.textBox // the part of the note its words keep to: the slate starts them 5 in from its edges (slateboxjs Node.centerText)
  const room = badge ? { x: note.width * 0.08, y: note.height * 0.2 } : area ? { x: Number(area.x) * note.width + INSET, y: Number(area.y) * note.height + 5 } : { x: INSET, y: s.textYAlign === 'middle' ? INSET : 5 }
  const nudge = area ? { left: -2, right: 2 }[s.textXAlign] ?? 0 : 0
  const fit = () => {
    const el = inner.current, holder = box.current
    if (!el || !holder) return
    let low = s.fontSize * 0.3, high = s.fontSize
    const over = (size) => { el.style.fontSize = `${size}px`; return el.offsetHeight > holder.clientHeight - (badge || area ? 2 * room.y : 2 * INSET) + 1 || el.scrollWidth > el.clientWidth + 1 }
    if (!over(high)) return
    for (let i = 0; i < 7; i++) { const middle = (low + high) / 2; if (over(middle)) high = middle; else low = middle }
    el.style.fontSize = `${low}px`
  }
  useLayoutEffect(fit)
  useLayoutEffect(() => {
    let live = true
    // measured again in its own font, once that is here
    document.fonts?.load?.(`${s.fontStyle === 'italic' ? 'italic ' : ''}${s.fontWeight || 400} 20px "${s.fontFamily}"`, note.text).then(() => { if (live) fit() }).catch(() => {})
    return () => { live = false }
  }, [note.text]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} style={{ position: 'absolute', left: note.x, top: note.y, width: note.width, height: note.height, boxSizing: 'border-box', display: 'flex', flexDirection: 'column',
    justifyContent: { top: 'flex-start', bottom: 'flex-end' }[s.textYAlign] ?? 'center', padding: `${room.y}px ${room.x - nudge}px ${room.y}px ${room.x + nudge}px`,
    background: badge ? plainColor(s.backgroundColor) : undefined, borderRadius: badge ? '50%' : undefined, transform: s.rotationAngle ? `rotate(${s.rotationAngle}deg)` : undefined }}>
    <div ref={inner} style={{ transform: s.textOffset ? `translate(${Number(s.textOffset.x) || 0}px, ${Number(s.textOffset.y) || 0}px)` : undefined, color: s.foregroundColor, fontFamily: stackOf(s.fontFamily), fontSize: s.fontSize, fontWeight: s.fontWeight || 400, fontStyle: s.fontStyle === 'italic' ? 'italic' : 'normal', lineHeight: s.lineHeight || 1.3, letterSpacing: s.letterSpacing ? `${s.letterSpacing}em` : undefined,
      textTransform: s.textTransform, textAlign: { middle: 'center', right: 'right' }[s.textXAlign] ?? 'left', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' }}>{note.text}</div>
  </div>
}

/** page: { shape, notes }. It fills the width it is given, or the height with `tall`. label: what it is, for a screen reader. */
export default function StarterPage({ page, label = null, ...rest }) {
  const holder = useRef(null)
  const [scale, setScale] = useState(0)
  const { shape, notes } = page
  useLayoutEffect(() => {
    const el = holder.current
    if (!el) return undefined
    const measure = () => setScale(el.clientWidth / shape.width)
    measure()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    watch?.observe(el)
    return () => watch?.disconnect()
  }, [shape])
  return <div {...rest} ref={holder} role={label ? 'img' : undefined} aria-label={label ?? undefined} aria-hidden={label ? undefined : true} data-starter-page={shape.id}
    style={{ position: 'relative', width: '100%', aspectRatio: Number(shape.width) / Number(shape.height), overflow: 'hidden' }}>
    <div style={{ position: 'absolute', left: 0, top: 0, width: shape.width, height: shape.height, transformOrigin: '0 0', transform: `scale(${scale || 0.0001})` }}>
      {notes.map((note) => (note.photo ? <Photo key={note.ids[0]} note={note} /> : note.style.artwork ? <Drawing key={note.ids[0]} note={note} /> : String(note.text || '').trim() ? <Words key={note.ids[0]} note={note} />
        : <div key={note.ids[0]} style={{ position: 'absolute', left: note.x, top: note.y, width: note.width, height: note.height, background: plainColor(note.style.backgroundColor) }} />))}
    </div>
  </div>
}
