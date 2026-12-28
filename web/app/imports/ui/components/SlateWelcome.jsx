// What a new, empty slate shows in the middle of its canvas: the tile mark with its first tile
// placed, "Your slate is ready", and the two ways to begin (a note, or a board from the library).
// It is not on the slate: nothing is saved, and it goes as soon as the slate holds a note or a
// board (and comes back if the slate is emptied). It covers only itself: a double-click on the
// canvas around it makes the same note Add a note does (common/newNote.mjs). Theme tokens only, so
// it reads the same in light and dark.
import React, { useEffect, useId, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { keyframes } from '@mui/material/styles'
import EditNoteIcon from '@mui/icons-material/EditNote'
import DashboardCustomizeOutlined from '@mui/icons-material/DashboardCustomizeOutlined'
import { TileLoader } from './SlateLoading'
import { requestLibrary } from './library/libraryBus'
import { addNoteInView } from '../common/newNote.mjs'
import useCallRoom from '../common/useCallRoom'
import { slateIsEmpty } from '../common/slateEmpty'
import { space } from '../common/AccountLayout' // the app's spacing scale
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../router'
import { startGroup } from '../../api/common/first-slate.mjs'
import { useAtomValue, useSetAtom } from 'jotai'
import { slateDrawing, slateDrawingOnCard } from '../jotai/atoms'
import { usePayAction } from './PayNotice'
import { asksPerson, drawingWayOn, withAnswer } from './ai/drawing.mjs'
import { designHere } from '../../api/common/design/flag.mjs'
import { lazy } from '../common/guarded'

// "What should we make?" on the canvas (designs on): its own chunk.
const DoorCanvas = lazy(() => import('./make/DoorCanvas'))
DoorCanvas.what = 'The empty slate'

const arrive = keyframes`from { opacity: 0; transform: translateY(8px) scale(.98) } to { opacity: 1; transform: none }`
// Sized by the canvas it sits in (a container), not the screen: on a phone the canvas is what Ask
// Slatebox's sheet leaves above it, so a short canvas gets the compact card.
const compact = '@container (max-height: 360px)'
const tiny = '@container (max-height: 230px)'
// hardly any canvas (the slate's call has its corner of it): the first button alone
const bare = '@container (max-height: 150px)'

/** The slate's emptiness, watched: the canvas's drawing changes whenever a note or board comes or goes. */
function useEmpty(slate, canvasId, active) {
  const [empty, setEmpty] = useState(false)
  useEffect(() => {
    if (!active || !slate) { setEmpty(false); return undefined }
    const canvas = document.getElementById(canvasId)
    let frame = 0
    // A moment's grace before it first shows, so a slate whose notes are still being drawn never flashes it.
    let settled = false
    const check = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setEmpty(settled && slateIsEmpty(slate, canvas))) }
    const timer = setTimeout(() => { settled = true; check() }, 450)
    const observer = typeof MutationObserver === 'function' && canvas ? new MutationObserver(check) : null
    observer?.observe(canvas, { childList: true, subtree: true })
    return () => { clearTimeout(timer); cancelAnimationFrame(frame); observer?.disconnect() }
  }, [slate, canvasId, active])
  return empty
}

/** The place to answer what the agent asked: the answer goes out with the first words, as one request. */
function Answer({ drawing, phone }) {
  const [answer, setAnswer] = useState('')
  const field = useRef(null)
  // On a computer the caret stands in it, unless the person is writing somewhere else. A phone's keyboard would cover the question.
  useEffect(() => {
    const at = document.activeElement
    if (!phone && !window.matchMedia?.('(pointer: coarse)').matches && !at?.closest?.('input, textarea, [contenteditable="true"]')) field.current?.focus({ preventScroll: true })
  }, [phone])
  const send = (event) => {
    event.preventDefault()
    if (answer.trim()) drawing.ask(withAnswer(drawing, answer))
  }
  return <Box component="form" onSubmit={send} data-slate-answer="" sx={{ display: 'flex', gap: space.tight, alignItems: 'stretch', mt: space.group, [compact]: { mt: space.text } }}>
    <TextField inputRef={field} size="small" fullWidth label="Your answer" value={answer} onChange={(event) => setAnswer(event.target.value)} autoComplete="off" slotProps={{ htmlInput: { maxLength: 500 } }} />
    <Button type="submit" variant="contained" disableElevation disabled={!answer.trim()} sx={{ borderRadius: 6, px: space.block, flexShrink: 0 }}>Send</Button>
  </Box>
}

export default function SlateWelcome({ slate, canvasId, active, asked = false, phone = false, askOpen = false, canPick = true }) {
  const nothingYet = useEmpty(slate, canvasId, active)
  const titleId = useId()
  // The agent was asked to draw here (ai/SlateAIRunner.jsx): the card says so while it works, and says when nothing came.
  const running = useAtomValue(slateDrawing)
  const drawing = running && running.shareId === slate?.shareId ? running : null
  // `asked`: a talk began this slate (its person said what it is for). Slatebox answers in the talk, so the slate stays
  // empty, with no question over it, until something is drawn (owner, 2026-12-26).
  const empty = nothingYet && (!asked || Boolean(drawing))
  const setOnCard = useSetAtom(slateDrawingOnCard)
  const onCard = Boolean(empty && drawing)
  useEffect(() => {
    if (!onCard) return undefined
    setOnCard(true)
    return () => setOnCard(false)
  }, [onCard, setOnCard])
  const payAction = usePayAction()
  // With designs on the door asks what to make here, and puts a picked design on the slate; while the agent draws, or when
  // nothing came of it, the card below says so in the door's place, as it does with them off.
  const door = active && designHere()
    ? <React.Suspense fallback={null}><DoorCanvas slate={slate} canvasId={canvasId} empty={empty} drawing={onCard} phone={phone} askOpen={askOpen} canPick={canPick} /></React.Suspense>
    : null
  const [box, setBox] = useState(null)
  const room = useCallRoom(box, { foot: phone ? 72 : 16 })
  if (!empty || (door && !onCard)) return <>{door}</>
  const undone = drawing?.state === 'nothing'
  const asks = asksPerson(drawing)
  const wayOn = undone && !asks ? drawingWayOn(drawing, payAction) : null
  // With Ask Slatebox open beside the canvas (or under it on a phone) its boards are in sight already.
  const boardsInSight = askOpen && canPick
  const where = phone ? 'below' : 'from Ask Slatebox'
  const lede = boardsInSight ? `Write a first note, or pick a board ${where}.` : 'Write a first note, or let Slatebox set up a board for the work in front of you.'
  // On a phone the zoom control floats at the canvas's foot: the card keeps clear of it.
  return <>{door}<Box ref={setBox} data-slate-welcome="" sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
    // No stacking of its own: what floats over the canvas after it (a huddle's strip, the style bar) stays on top.
    p: space.group, pb: phone ? 9 : space.group, ...(room && !room.hidden && { pt: `${room.top}px`, pb: `${room.bottom}px` }), pointerEvents: 'none', boxSizing: 'border-box', containerType: 'size' }}>
    {!room?.hidden && <Box component="section" aria-labelledby={titleId} data-slate-drawing={drawing?.state} sx={{
      pointerEvents: 'auto', textAlign: 'center', maxWidth: 440, width: '100%', boxSizing: 'border-box',
      px: { xs: space.block, sm: space.section }, py: { xs: space.block, sm: space.section }, borderRadius: '20px', border: 1, borderColor: 'divider',
      bgcolor: 'background.paper', color: 'text.primary',
      boxShadow: theme => (theme.palette.mode === 'dark' ? '0 18px 48px rgb(0 0 0 / 45%)' : '0 18px 48px rgb(25 53 41 / 12%)'),
      animation: `${arrive} .35s ease-out both`, '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      [compact]: { py: space.group, px: space.block, borderRadius: '16px' },
      [bare]: { py: space.tight, px: space.tight, width: 'auto', borderRadius: '32px' },
    }}>
      <Box sx={{ display: 'flex', justifyContent: 'center', mb: space.group, [compact]: { display: 'none' } }}>
        <TileLoader key={drawing?.state ?? 'ready'} once={drawing?.state !== 'drawing'} size={phone ? 72 : 96} />
      </Box>
      <Typography id={titleId} component="h2" variant={phone ? 'h6' : 'h5'} sx={{ fontWeight: 700, letterSpacing: '-.02em', lineHeight: 1.15, [compact]: { typography: 'h6', fontWeight: 700 }, [asks ? tiny : bare]: { display: 'none' } }}>
        {!drawing ? 'Your slate is ready' : !undone ? 'Drawing your slate' : asks ? 'One question first' : drawing.answered ? 'The agent answered' : 'Nothing was drawn this time'}
      </Typography>
      <Typography variant="body1" sx={{ color: asks ? 'text.primary' : 'text.secondary', lineHeight: 1.5, mt: space.tight, mx: 'auto', maxWidth: 340,
        // (what the agent asks is read before it is answered, however low the canvas: the title and the person's own words go first)
        [compact]: { typography: 'body2', mt: space.hair }, ...(!asks && { [tiny]: { display: 'none' } }) }}>{drawing ? (undone ? drawing.text : 'It usually takes less than a minute.') : lede}</Typography>
      {drawing?.words && <Typography variant="body2" sx={{ fontStyle: 'italic', color: 'text.primary', mt: space.text, mx: 'auto', maxWidth: 340, overflow: 'hidden', overflowWrap: 'anywhere',
        display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 3, [compact]: { WebkitLineClamp: 1 }, ...(asks && { [tiny]: { display: 'none' } }) }}>“{drawing.words}”</Typography>}
      {asks && <Answer key={drawing.aid} drawing={drawing} phone={phone} />}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: space.tight, mt: asks ? space.text : space.group, [compact]: { mt: space.text }, [bare]: { mt: 0 } }}>
        {wayOn && <Button variant="contained" disableElevation size={phone ? 'medium' : 'large'} onClick={wayOn.run} sx={{ borderRadius: 6, px: space.block }}>{wayOn.label}</Button>}
        <Button variant={asks ? 'text' : drawing ? 'outlined' : 'contained'} disableElevation size={phone ? 'medium' : 'large'} startIcon={<EditNoteIcon />} onClick={() => addNoteInView(slate, canvasId)}
          sx={{ borderRadius: 6, px: space.block }}>Add a note</Button>
        {canPick && !boardsInSight && !drawing && <Button variant="outlined" size={phone ? 'medium' : 'large'} startIcon={<DashboardCustomizeOutlined />}
          onClick={() => requestLibrary({ start: startGroup(Meteor.user()?.profile?.start) ? { group: startGroup(Meteor.user()?.profile?.start) } : {} })} sx={{ borderRadius: 6, px: space.block }}>Pick a board</Button>}
      </Box>
      {!phone && !drawing && <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: space.group, mb: 0, '@media (pointer: coarse)': { display: 'none' }, [bare]: { display: 'none' } }}>
        Or double-click anywhere on the canvas.
      </Typography>}
      {/* The first run again: a working board for a job, set up from a one-click answer. */}
      {drawing?.state !== 'drawing' && <Button component={RouterLink} to="/new?again=1" size="small" data-start-from-job="" sx={{ mt: space.text, textTransform: 'none', color: 'text.secondary', [tiny]: { display: 'none' } }}>Start from a job</Button>}
    </Box>}
  </Box></>
}
