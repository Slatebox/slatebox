// Join by phone on the presenter's screen (a lazy chunk: CanvasToolbar loads it only when someone lets people join
// or asks the room something, so the first load of every page stays as it was). Everything here is presenter chrome,
// never saved: the corner badge (the code people type and how many are in), the room panel (seats, lock, a new code,
// end, the question queue, the open question's live count without its results, reveal) and reactions floating up
// over the presentation. What goes on the slate (the join card, Ask the room, the results) is drawn by the server's
// rooms.* actions through the save core; phones never write to the slate.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Divider from '@mui/material/Divider'
import Drawer from '@mui/material/Drawer'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { currentPresentation, openRoom, presenterWindowOpen, presentersOnScreen } from '../../jotai/atoms'
import { ROOM_BADGE_RISE_VAR, answerArrived, arrivalAt, askForStep, askInPanel, asksInPanel, badgeAway, badgeBottom, badgeRise, badgeText, drawnOnSlate, floatsFor, isAskOf, lastRoundOf, liveCount, pressesFor, questionQueue, questionsLine, personLabel } from './room-chrome.mjs'
import { rememberRoomCode, roomForPresenter } from './room-codes.mjs'
import { HostRooms } from './host-rooms'
import JoinCodeWindow from './JoinCodeWindow'
import { cheerEverywhere } from '../../delight/cheer'
import { useCornerReserve } from '../../../api/client/corner-reserve.mjs'

// The presenter's view of their room, as rooms.forHost publishes it (never the code hashes, never who answered).
const HostTallies = new Mongo.Collection('roomTallies')
const HostQuestions = new Mongo.Collection('roomQuestions')
const HostReactions = new Mongo.Collection('roomReactions')

// Above the presenter's full-screen frame (MUI dialogs sit at 1300).
const OVER_FRAME = 1450
const call = (name, input) => Meteor.callAsync(name, input)
const reason = (err) => err?.reason || err?.message || 'Something went wrong. Try again.'

// A join card drawn again with a new code: a running presentation plays a copy of the slate made when it started, so
// it is told to take a new one (PresentSlate, slatebox:room-drawn), or the screen would show the old code.
const cardDrawn = (shareId, card, show = false) => {
  if (card?.noteIds?.length) window.dispatchEvent(new CustomEvent('slatebox:room-drawn', { detail: { shareId, noteIds: card.noteIds.map(String), ...(show && { show }) } }))
}

/** What the presenter's bar takes of the window's foot, and whether the window is narrow: the badge stands clear of it. */
function useBarFoot(presenting, playing) {
  const [foot, setFoot] = useState({ height: 0, narrow: false })
  // (looked for again as the presentation moves on: the bar comes with the stage)
  useEffect(() => {
    const bar = presenting ? document.querySelector('.sb-presentation-controls') : null
    const measure = () => {
      const box = bar?.getBoundingClientRect(), next = { height: box?.height ? Math.max(0, Math.round(window.innerHeight - box.top)) : 0, narrow: window.innerWidth < 600 }
      setFoot((was) => (was.height === next.height && was.narrow === next.narrow ? was : next))
    }
    measure()
    const watch = bar && typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    watch?.observe(bar)
    window.addEventListener('resize', measure)
    return () => { watch?.disconnect(); window.removeEventListener('resize', measure) }
  }, [presenting, playing])
  return foot
}

function FloatingReactions({ roomId }) {
  const [floats, setFloats] = useState([])
  const last = useRef(null)
  const bucket = useTracker(() => {
    if (!roomId) return null
    Meteor.subscribe('rooms.reactionsForHost', roomId)
    return HostReactions.findOne(roomId)
  }, [roomId])
  useEffect(() => {
    if (!bucket || bucket.at === last.current) return undefined
    last.current = bucket.at
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    if (reduce) return undefined
    const born = Date.now()
    const next = floatsFor(bucket.counts).map((f, i) => ({ ...f, id: `${born}-${i}`, left: 6 + ((i * 37) % 26), delay: i * 90 }))
    setFloats((list) => [...list, ...next].slice(-48))
    const timer = setTimeout(() => setFloats((list) => list.filter((f) => !f.id.startsWith(`${born}-`))), 3600)
    return () => clearTimeout(timer)
  }, [bucket?.at])
  return createPortal(<Box aria-hidden sx={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: OVER_FRAME, overflow: 'hidden',
    '@keyframes sbRoomFloat': { from: { transform: 'translateY(0)', opacity: 1 }, to: { transform: 'translateY(-70vh)', opacity: 0 } } }}>
    {floats.map((f) => <Box key={f.id} component="span" data-reaction={f.key} sx={{ position: 'absolute', bottom: 24, right: `${f.left}%`, fontSize: 40,
      animation: `sbRoomFloat 3.2s ease-out ${f.delay}ms both` }}>{f.symbol}</Box>)}
  </Box>, document.body)
}

function RoomPanel({ open, onClose, room, tally, questions, code, busy, act, asks, view, keptStep, steps, people, onPeople }) {
  const count = liveCount(room, tally)
  // not presenting: the slate's first question, so a slate with no presentation can still open its poll; presenting,
  // the one the step shown frames (a poll asked before the deck was made sits on the step the deck put it in)
  const ask = askInPanel(asks, view, steps)
  // every question the step shows (two polls framed together each get their own Open)
  const listed = asksInPanel(asks, view, steps)
  const activity = room?.activity
  const queue = questionQueue(questions), line = questionsLine(room, queue)
  const named = room?.settings?.identity && room.settings.identity !== 'anonymous'
  useEffect(() => { if (open) onPeople() }, [open, room?.seatCount])
  return <Drawer anchor="right" open={open} onClose={onClose} sx={{ zIndex: OVER_FRAME + 1 }}
    slotProps={{ paper: { 'aria-label': 'Room panel', sx: { width: { xs: '100%', sm: 380 }, p: 2 } } }}>
    <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
      <Typography component="h2" sx={{ fontWeight: 800, fontSize: 18, flex: 1 }}>Join by phone</Typography>
      <IconButton aria-label="Close room panel" onClick={onClose}><CloseIcon /></IconButton>
    </Box>
    <Typography sx={{ fontSize: 28, fontWeight: 800, letterSpacing: 1 }} aria-label={`Room code ${code || 'not shown'}`}>{code || '…'}</Typography>
    <Typography variant="body2" sx={{ mb: 1 }}>{room?.seatCount === 1 ? '1 person is in' : `${room?.seatCount || 0} people are in`}{room?.status === 'locked' ? ' · locked' : ''}</Typography>
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2 }}>
      <Button size="small" variant="outlined" disabled={busy} onClick={() => act(room?.status === 'locked' ? 'rooms.unlock' : 'rooms.lock')}>{room?.status === 'locked' ? 'Unlock' : 'Lock'}</Button>
      <Button size="small" variant="outlined" disabled={busy} onClick={() => act('rooms.rotateCode')}>New code</Button>
      <Button size="small" variant="outlined" disabled={busy || !code} onClick={() => act('rooms.showJoinCard', { stepIndex: Math.max(0, keptStep) })}>Show join card here</Button>
      <Button size="small" color="error" variant="outlined" disabled={busy} onClick={() => act('rooms.end')}>End room</Button>
    </Box>
    <Divider />
    <Typography component="h3" sx={{ fontWeight: 700, mt: 2 }}>{view >= 0 ? 'This step' : 'Question'}</Typography>
    {!ask && <Typography variant="body2" sx={{ color: 'text.secondary' }}>This step asks the room nothing. Present ▾ › Ask the room adds a question.</Typography>}
    {listed.map((each) => <Box key={each.askId} data-ask={each.askId} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mt: .5 }}>
      <Typography variant="body2" sx={{ flex: '1 1 160px', minWidth: 0, overflowWrap: 'anywhere', fontWeight: isAskOf(activity, each) ? 700 : 400 }}>{each.publicPart?.question || 'A question for the room'}</Typography>
      {pressesFor(room, each).map(({ words, input }, i) => <Button key={words} size="small" variant={i ? 'outlined' : 'contained'} disabled={busy} aria-label={`${words}: ${each.publicPart?.question || 'the question'}`} onClick={() => act('rooms.openActivity', input)}>{words}</Button>)}
    </Box>)}
    {count && <Typography variant="body2" role="status" sx={{ mt: .5 }}>{count.text}</Typography>}
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, my: 1 }}>
      {activity?.status === 'open' && <Button size="small" variant="outlined" disabled={busy} onClick={() => act('rooms.closeActivity')}>Close</Button>}
      {activity && activity.status !== 'revealed' && <Button size="small" variant="contained" disabled={busy} onClick={() => act('rooms.reveal')}>Reveal results</Button>}
    </Box>
    <Divider />
    <Typography component="h3" sx={{ fontWeight: 700, mt: 2 }}>Questions</Typography>
    {line && <Typography variant="body2" sx={{ color: 'text.secondary' }}>{line}</Typography>}
    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
      {queue.map((q) => <Box component="li" key={q._id} sx={{ py: 1, borderBottom: 1, borderColor: 'divider' }}>
        <Typography variant="body2" sx={{ textDecoration: q.status === 'answered' ? 'line-through' : 'none' }}>{q.text}</Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>{q.status} · {q.votes || 0} up</Typography>
        <Box sx={{ display: 'flex', gap: .5, mt: .5 }}>
          {q.status === 'pending' && <Button size="small" disabled={busy} onClick={() => act('rooms.moderateQuestion', { questionId: q._id, status: 'shown' })}>Show</Button>}
          {q.status !== 'answered' && <Button size="small" disabled={busy} onClick={() => act('rooms.moderateQuestion', { questionId: q._id, status: 'answered' })}>Mark answered</Button>}
          <Button size="small" disabled={busy} onClick={() => act('rooms.moderateQuestion', { questionId: q._id, status: 'hidden' })}>Hide</Button>
        </Box>
      </Box>)}
    </Box>
    {queue.some((q) => q.status !== 'pending') && <Button size="small" sx={{ mt: 1 }} disabled={busy} onClick={() => act('rooms.reveal', { what: 'questions' })}>Put questions on the slate</Button>}
    <Divider sx={{ mt: 2 }} />
    <Typography component="h3" sx={{ fontWeight: 700, mt: 2 }}>People</Typography>
    {!named && <Typography variant="body2" sx={{ color: 'text.secondary' }}>This room is anonymous: nobody is named.</Typography>}
    {named && <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
      {people.map((person, i) => <Box component="li" key={person.seatId} sx={{ display: 'flex', alignItems: 'center', py: .5 }}>
        <Typography variant="body2" sx={{ flex: 1 }}>{personLabel(person, i)}</Typography>
        <Button size="small" color="error" disabled={busy} onClick={() => act('rooms.removeSeat', { seatId: person.seatId })} aria-label={`Remove ${personLabel(person, i)}`}>Remove</Button>
      </Box>)}
    </Box>}
  </Drawer>
}

/**
 * The room on the presenter's screen. shareId: the slate. onClose: the room ended (or never opened).
 * Opens the room and draws the join card when it mounts (room-codes.mjs roomForPresenter: a room the slate has already
 * is taken up, with the code this screen was shown, else a new one). adopt: a room already open on the slate, taken up
 * when presenting started (opened from Ask Slatebox, by an agent, in another tab): its badge shows at once, it is
 * never opened again, and no join card is added to the slate being presented.
 * slate: the open slate, where its notes are on the screen (JoinCodeWindow: the code large, on this screen only).
 */
export default function RoomChrome({ shareId, slate = null, adopt = null, onClose }) {
  const reserve = useCornerReserve()
  const [state, setState] = useState({ roomId: null, code: null, link: null })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState(false)
  const [codeShown, setCodeShown] = useState(false)
  // Closed with its button or Escape while it had the keyboard (`keyboard`), that goes back to the badge. (A press elsewhere takes it
  // there itself, and a presentation keeps its own keys.)
  const closeCode = ({ keyboard = false } = {}) => {
    setCodeShown(false)
    if (keyboard && !presenting) requestAnimationFrame(() => document.querySelector('.sb-room-badge')?.focus({ preventScroll: true }))
  }
  const [asks, setAsks] = useState([])
  const [people, setPeople] = useState([])
  const playing = useAtomValue(currentPresentation)
  const view = playing?.currentView ?? -1
  // (a design is presented page by page: the presentation's own step that page stands for)
  const keptStep = playing?.stepsOfPages?.[Math.max(0, view)] ?? view
  const steps = playing?.viewpoints
  const { roomId, code, link } = state
  // the corner it rests in (badgeBottom), and what it takes from the window's foot while presenting, so the voice chip
  // rests above it rather than under it
  const presenting = useAtomValue(presentersOnScreen) > 0, windowOpen = useAtomValue(presenterWindowOpen), setOpenRoom = useSetAtom(openRoom)
  const bar = useBarFoot(presenting, playing)
  const stack = useRef(null)
  useEffect(() => {
    const node = stack.current
    if (!node || typeof document === 'undefined') return undefined
    const root = document.documentElement
    const rise = () => root.style.setProperty(ROOM_BADGE_RISE_VAR, `${badgeRise(presenting, node.getBoundingClientRect().height, bar.height)}px`)
    rise()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(rise) : null
    watch?.observe(node)
    return () => {
      watch?.disconnect()
      root.style.removeProperty(ROOM_BADGE_RISE_VAR)
    }
  }, [presenting, roomId, bar.height])

  // The slate's questions for the room, listed again when the panel opens (a poll added while the room is open, or a
  // deck made since, is found there).
  async function loadAsks() {
    try { setAsks((await call('rooms.asks', { shareId })).asks || []) } catch { /* the panel keeps the list it has */ }
  }
  useEffect(() => { if (panel) loadAsks() }, [panel])

  // An error never stays over the presenter's bar: it goes by itself, with its close button, and on another step.
  useEffect(() => {
    if (!error || !roomId) return undefined
    const timer = setTimeout(() => setError(''), 8000)
    return () => clearTimeout(timer)
  }, [error, roomId])
  useEffect(() => { setError('') }, [view])
  // The presenter goes on to another step: the code has been seen. (A presentation that plays by itself does not take it away.)
  useEffect(() => { if (!playing?.isPlaying) setCodeShown(false) }, [view])

  useEffect(() => {
    let gone = false
    ;(async () => {
      try {
        const opened = await roomForPresenter(call, shareId, adopt)
        if (gone) return
        setState({ roomId: opened.room.roomId, code: opened.code, link: opened.link, status: opened.room.status })
        // The card lands beside the slate's notes, often off the screen: whoever let people join sees the code at once.
        if (!adopt) setCodeShown(true)
        // rooms.rotateCode draws the card again when the slate has one; a new room's goes on the first step (a room
        // taken up while presenting adds nothing to the slate on the screen).
        cardDrawn(shareId, opened.card)
        if (!opened.card && !adopt) await call('rooms.showJoinCard', { roomId: opened.room.roomId, code: opened.code, link: opened.link, stepIndex: 0 })
        const listed = await call('rooms.asks', { shareId })
        if (!gone) setAsks(listed.asks || [])
      } catch (err) {
        // a room taken up that ended meanwhile: nothing to show
        if (!gone && adopt && ['room_ended', 'not_found'].includes(err?.error)) onClose?.()
        else if (!gone) setError(reason(err))
      }
    })()
    return () => { gone = true }
  }, [shareId, adopt])

  const { room, tally, questions } = useTracker(() => {
    if (!roomId) return {}
    Meteor.subscribe('rooms.forHost', roomId)
    const found = HostRooms.findOne(roomId)
    const activityId = found?.activity?.id
    return {
      room: found,
      tally: activityId ? HostTallies.findOne({ roomId, activityId }) : null,
      questions: HostQuestions.find({ roomId }).fetch(),
    }
  }, [roomId])

  // Feedback is fun: each phone's answer to the open question pulses its note on the slate (and on a presentation's
  // copy of it), a still outline with reduced motion.
  const answersSeen = useRef(null)
  useEffect(() => {
    const { seen, noteId } = answerArrived(answersSeen.current, room, tally, asks)
    answersSeen.current = seen
    if (noteId) cheerEverywhere('phone-answer', 'arrive', String(noteId))
  }, [room?.activity?.id, room?.activity?.status, tally?.counts?.responders, asks])

  // A design presented meanwhile shows this room's join card before its pages, for as long as people can join.
  const joinable = roomId && room?.status !== 'ended' ? roomId : null
  useEffect(() => { setOpenRoom(joinable); return () => setOpenRoom(null) }, [joinable])

  // A reveal (from this panel, another device or an agent) draws on the slate: a running presentation plays a copy of
  // the slate made when it started, so it is told to take a new one (PresentSlate, slatebox:room-drawn). What was
  // drawn before this panel opened is in the copy already.
  const drawn = drawnOnSlate(room)
  const lastDrawn = useRef(undefined)
  useEffect(() => {
    if (!room) return
    const key = drawn?.key || ''
    if (lastDrawn.current === undefined) { lastDrawn.current = key; return }
    if (key === lastDrawn.current) return
    lastDrawn.current = key
    if (drawn) window.dispatchEvent(new CustomEvent('slatebox:room-drawn', { detail: { shareId, noteIds: drawn.noteIds } }))
  }, [Boolean(room), drawn?.key])

  // Arriving at a step that asks the room something opens it, once per arrival and only while nobody has answered it (the panel
  // offers the rest). By its last round's id: an arrival never starts a new round.
  const arrival = useRef(null)
  useEffect(() => {
    if (!roomId) return
    const ask = askForStep(asks, view, steps)
    const { had, open } = arrivalAt(arrival.current, { view, ask, room })
    arrival.current = had
    if (open) call('rooms.openActivity', { roomId, askId: ask.askId, activityId: lastRoundOf(room, ask) }).catch((err) => setError(reason(err)))
  }, [roomId, view, asks, steps, room?.activity?.id])

  async function loadPeople() {
    if (!roomId) return
    try { setPeople((await call('rooms.people', { roomId })).people || []) } catch { /* the panel shows the count anyway */ }
  }
  async function act(name, extra = {}) {
    if (!roomId || busy) return
    setBusy(true)
    setError('')
    // (a design's pages have the card before them: that one is shown, below)
    if (name === 'rooms.showJoinCard' && !playing?.stepsOfPages) { setPanel(false); setCodeShown(true) }
    try {
      const input = { roomId, ...extra, ...(name === 'rooms.showJoinCard' && { code, link }) }
      const answer = await call(name, input)
      if (name === 'rooms.rotateCode') {
        rememberRoomCode(answer)
        setState((s) => ({ ...s, code: answer.code, link: answer.link }))
        cardDrawn(shareId, answer.card)
      }
      // a design's pages have the card before them, not on one: it is shown there
      if (name === 'rooms.showJoinCard' && playing?.stepsOfPages) cardDrawn(shareId, answer, true)
      if (name === 'rooms.end') onClose?.()
      if (name === 'rooms.removeSeat') await loadPeople()
    } catch (err) {
      setError(reason(err))
    } finally { setBusy(false) }
  }

  const label = useMemo(() => badgeText(code, room?.seatCount), [code, room?.seatCount])
  if (error && !roomId) {
    return createPortal(<Box role="alert" style={reserve} sx={{ position: 'fixed', left: 16, bottom: badgeBottom(presenting, bar.height), zIndex: OVER_FRAME, bgcolor: 'error.main', color: 'error.contrastText', px: 2, py: 1, borderRadius: 1 }}>
      {error} <Button color="inherit" size="small" onClick={onClose}>Close</Button></Box>, document.body)
  }
  return <>
    {createPortal(<Box ref={stack} data-room-badge-stack="" style={reserve} sx={{ position: 'fixed', left: 16, bottom: badgeBottom(presenting, bar.height), visibility: badgeAway(presenting, bar.narrow, windowOpen) ? 'hidden' : 'visible', zIndex: OVER_FRAME, display: 'flex', flexDirection: 'column', gap: .5, alignItems: 'flex-start', pointerEvents: 'none' }}>
      {error && <Box role="alert" className="sb-room-error" sx={{ display: 'flex', alignItems: 'center', gap: .5, maxWidth: 'min(420px, calc(100vw - 32px))', bgcolor: 'error.main', color: 'error.contrastText', pl: 1.5, pr: .5, py: .25, borderRadius: 1, pointerEvents: 'none' }}>
        <Typography variant="body2" sx={{ pointerEvents: 'none' }}>{error}</Typography>
        <IconButton size="small" color="inherit" aria-label="Dismiss" onClick={() => setError('')} sx={{ pointerEvents: 'auto' }}><CloseIcon fontSize="small" /></IconButton>
      </Box>}
      <ButtonBase className="sb-room-badge" onClick={() => setPanel(true)} aria-label={`Join by phone: code ${code || 'not shown yet'}, ${label.split(' · ')[1]}. Open the room panel.`}
        sx={{ pointerEvents: 'auto', px: 1.5, py: .75, borderRadius: '999px', bgcolor: 'rgba(0,0,0,.72)', color: '#fff', fontWeight: 700, fontSize: 15, minHeight: 44 }}>
        {label}
      </ButtonBase>
    </Box>, document.body)}
    {roomId && room?.settings?.reactions !== false && <FloatingReactions roomId={roomId} />}
    <RoomPanel open={panel} onClose={() => setPanel(false)} room={room} tally={tally} questions={questions} code={code} busy={busy} act={act}
      asks={asks} view={view} keptStep={keptStep} steps={steps} people={people} onPeople={loadPeople} />
    {codeShown && code && link && room?.status !== 'ended' && <JoinCodeWindow slate={slate} code={code} link={link} presenting={presenting} foot={bar.height} zIndex={OVER_FRAME}
      busy={busy} under={panel} onUnlock={(room?.status ?? state.status) === 'locked' ? () => act('rooms.unlock') : null} onClose={closeCode} />}
  </>
}

/** Present ▾ › Ask the room: a step of the presentation becomes a poll, a rating or a pace check (rooms.ask). */
export function AskTheRoomDialog({ shareId, open, onClose }) {
  const [steps, setSteps] = useState(0)
  useEffect(() => {
    if (!open) return
    call('rooms.asks', { shareId }).then((listed) => setSteps(listed.steps || 0), () => setSteps(0))
  }, [open, shareId])
  const [kind, setKind] = useState('poll')
  const [stepIndex, setStep] = useState(0)
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState('Yes\nNo')
  const [multi, setMulti] = useState(false)
  const [low, setLow] = useState('')
  const [high, setHigh] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save() {
    setBusy(true)
    setError('')
    const parts = {
      poll: () => ({ question, options: options.split('\n').map((o) => o.trim()).filter(Boolean), multi }),
      rating: () => ({ question, ...(low.trim() && { low }), ...(high.trim() && { high }) }),
      pulse: () => (question.trim() ? { question } : {}),
    }
    const publicPart = parts[kind]()
    try {
      await call('rooms.ask', { shareId, stepIndex, kind, publicPart })
      onClose(true)
    } catch (err) { setError(reason(err)) } finally { setBusy(false) }
  }
  return <Dialog open={open} onClose={() => onClose(false)} aria-labelledby="ask-room-title" fullWidth maxWidth="xs">
    <DialogTitle id="ask-room-title">Ask the room</DialogTitle>
    <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
      <TextField select label="Kind" value={kind} onChange={(e) => setKind(e.target.value)}>
        <MenuItem value="poll">Poll</MenuItem>
        <MenuItem value="rating">Rating 1 to 5</MenuItem>
        <MenuItem value="pulse">Pace check</MenuItem>
      </TextField>
      <TextField select label="Step" value={stepIndex} onChange={(e) => setStep(Number(e.target.value))}
        helperText={steps ? 'The step of your presentation it goes on' : 'No presentation yet: it goes beside the slate\'s notes'}>
        {Array.from({ length: Math.max(1, steps) }, (_, i) => <MenuItem key={i} value={i}>Step {i + 1}</MenuItem>)}
      </TextField>
      <TextField label={kind === 'pulse' ? 'Question (optional)' : 'Question'} value={question} onChange={(e) => setQuestion(e.target.value)} inputProps={{ maxLength: 200 }} />
      {kind === 'poll' && <>
        <TextField label="Options, one per line" multiline minRows={3} value={options} onChange={(e) => setOptions(e.target.value)} helperText="2 to 10 options" />
        <FormControlLabel control={<Switch checked={multi} onChange={(e) => setMulti(e.target.checked)} />} label="People may pick more than one" />
      </>}
      {kind === 'rating' && <>
        <TextField label="What 1 means (optional)" value={low} onChange={(e) => setLow(e.target.value)} inputProps={{ maxLength: 40 }} />
        <TextField label="What 5 means (optional)" value={high} onChange={(e) => setHigh(e.target.value)} inputProps={{ maxLength: 40 }} />
      </>}
      {error && <Typography role="alert" variant="body2" sx={{ color: 'error.main' }}>{error}</Typography>}
    </DialogContent>
    <DialogActions>
      <Button onClick={() => onClose(false)}>Cancel</Button>
      <Button variant="contained" disabled={busy} onClick={save}>Add to the step</Button>
    </DialogActions>
  </Dialog>
}
