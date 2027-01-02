import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { componentSlate, drawStill } from '../../workshop/boardRender'
import libraryApi from '../../../../api/client/library'
import { oneTaskEach } from '../../../../api/client/boot-slices.mjs'
import { stepPicture } from '../pictureStep.mjs'

// A library item's picture, drawn by the one renderer (slateboxjs/boards/still, through boardRender): a component as
// its board alone, a slate as its notes and boards, a presentation as one of its steps. Read-only, fitted to its box. A card's picture
// fetches the item's content and draws only when it nears the viewport; the item page hands its content in.

// Each picture is drawn in a task of its own, one after another, so the cards on screen never draw as one long task.
const inTurn = oneTaskEach()
// A picture draws its notes a slice at a time, giving the page back in between (the engine's renderStill slice,
// engine-lean 2026-12-12). Two notes a slice (public pages TBT 4, 2026-12-13): the cost is in the lines, about 13 ms
// each at 4x CPU (the engine finds where a line meets each note's outline), so a slice of 24 notes, or of 8 with 15
// lines between them, was still a 0.1-0.25 s task on /library. Measured on the library's first 12 slates at 4x CPU:
// blocking time 1,517 ms at 24, 558 at 8, 181 at 3, 73 at 2; the whole drawing takes as long either way (3.1 s).
export const STILL_SLICE = 2

const contents = new Map()
/** The published content of an item, fetched once per page visit. */
export function itemContent(itemId) {
  if (!contents.has(itemId)) {
    contents.set(itemId, libraryApi.get({ itemId }).then(answer => answer.version.content, (err) => { contents.delete(itemId); throw err }))
  }
  return contents.get(itemId)
}
/** Remember content already read (the item page's), so a card for the same item does not fetch it again. */
export const rememberContent = (itemId, content) => { if (itemId && content) contents.set(itemId, Promise.resolve(content)) }

/** The slate the renderer draws for an item's content. */
export function stillSlate(content, title) {
  if (!content) return null
  // a component as a copy of it will be: a new board, in the studio look (component-add.mjs componentSet)
  if (content.kind === 'component') return content.workshop ? componentSlate({ ...content.workshop, look: 'studio' }, title) : null
  // a presentation is shown by one step: its slate holds the words of every step at once
  return stepPicture(content)?.slate ?? content.slate ?? null
}

/**
 * A fitted picture's height on a phone (xs), the same before and after it is drawn (library item CLS, 2026-12-14): it
 * waited at the page's 260 px and took 280 once drawn, moving everything under it 20 px down after the app had drawn
 * the page (Lighthouse mobile CLS 0.019 on /library/reorg-sandbox).
 */
export const FIT_PHONE_HEIGHT = 280
/**
 * A fitted picture's shape on wider windows (sm and up, height / width), the same before and after it is drawn (library
 * item CLS, 2026-12-15). It waited at the page's 380/480 px and then took the drawn shape (a third to two thirds of its
 * width), so on a 1280 px window everything under it moved up 138 px once the picture was drawn (Lighthouse desktop CLS
 * 0.032 on /library/reorg-sandbox). The shape is known only once drawn, so the box keeps this middle one from the start
 * and the drawing is fitted into it (centered, a margin on its short side).
 */
export const FIT_SHAPE = 0.5

export default function LibraryStill({ itemId, content, title, label, height = 180, eager = false, fitShape = false }) {
  const host = useRef(null)
  const [state, setState] = useState('waiting')

  useEffect(() => {
    const el = host.current
    if (!el) return undefined
    let still = null
    let gone = false
    const draw = async () => {
      try {
        const body = content ?? (await itemContent(itemId))
        const slate = stillSlate(body, title)
        if (gone) return
        if (!slate) { setState('empty'); return }
        still = await inTurn(() => (gone ? null : drawStill(el, slate, { slice: STILL_SLICE, frame: stepPicture(body)?.frame })))
        if (!still) return
        if (gone) { still.destroy(); return }
        setState('drawn')
      } catch (err) {
        if (!gone) setState('failed')
        console.warn('A library picture could not be drawn.', err)
      }
    }
    let observer = null
    if (eager || typeof IntersectionObserver === 'undefined') draw()
    else {
      observer = new IntersectionObserver((entries) => {
        if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); draw() }
      }, { rootMargin: '400px' })
      observer.observe(el)
    }
    return () => { gone = true; observer?.disconnect(); still?.destroy() }
  }, [itemId, content, eager])

  // a fitted picture's box, drawn or not: FIT_PHONE_HEIGHT on a phone, FIT_SHAPE wider
  const fittedBox = { height: { xs: FIT_PHONE_HEIGHT, sm: 'auto' }, aspectRatio: { sm: `1 / ${FIT_SHAPE}` } }
  return (
    <Box
      role="img"
      aria-label={label}
      data-library-still={itemId}
      data-state={state}
      sx={{ position: 'relative', ...(fitShape ? fittedBox : { height }), borderRadius: 1.5, overflow: 'hidden', bgcolor: 'background.default', border: 1, borderColor: 'divider' }}
    >
      {/* (a picture, wherever it stands: its notes are the canvas's own, which the Tab key goes into) */}
      {/* It comes up a few notes at a time: once it has begun, the word would stand over the picture. */}
      <Box ref={host} inert sx={{ position: 'absolute', inset: 0, pointerEvents: 'none', '& svg': { display: 'block' }, ...(state === 'waiting' && { '&:has(svg) + *': { visibility: 'hidden' } }) }} />
      {state !== 'drawn' && (
        <Typography variant="caption" color="text.secondary" sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', px: 2, textAlign: 'center' }}>
          {state === 'failed' ? 'The picture could not be drawn.' : state === 'empty' ? 'Nothing to show yet.' : 'Drawing…'}
        </Typography>
      )}
    </Box>
  )
}
