import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import CONSTANTS from '../../../api/common/constants'
import { MAX_SPEAKER_NOTE_CHARS, goneNotes, hiddenNotes, notesForSteps, stepKey } from '../../../api/common/speaker-notes.mjs'
import { idField, stepId } from '../../../api/common/step-ids.mjs'
import { sentPlaces, talkPlaces } from '../../../api/common/presentation-lift.mjs'
import { presenterClock, presenterView } from './speakerNotesView.mjs'

/** Where held words are kept: by presentation and step (a presentation may become another one while the box is open). */
const spot = (presentationId, step) => `${presentationId} ${step}`
/** The held words without those at `key`. */
const without = (key) => (all) => Object.fromEntries(Object.entries(all).filter(([at]) => at !== key))
/** The key of a step's held words once the steps are others (from: which step each of them was): '' for a step that is gone. */
const movedTo = (key, presentationId, from) => {
  const [id, at] = [key.slice(0, key.lastIndexOf(' ')), Number(key.slice(key.lastIndexOf(' ') + 1))]
  if (id !== String(presentationId)) return key
  return from.includes(at) ? spot(id, from.indexOf(at)) : ''
}

/**
 * Presenter view: the presenter's own speaker notes for the step on screen (theirs to edit; saved
 * when the box loses focus, through presentations.notes.set, the action agents call), what comes
 * next, and how long they have been presenting. Only the deck's author sees it: the notes are never
 * on the slate, never sent to people following a live presentation, never in the published deck.
 * The Slatebox agent drafts the notes when it plans the deck.
 * settled: every change of the steps made here is saved.
 */
export default function SpeakerNotes({ shareId, presentationId, viewpoints, currentView, settled = true, live = false, page = null, planWaits = false, onClose }) {
  const [row, setRow] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [started, setStarted] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const editedStep = useRef(null)
  // Words typed and not saved yet stay with the step they were typed on, also when the presenter has moved on, whatever the
  // reason ({ [step]: { text, error, changed } }): refused because the step's notes were changed meanwhile (another tab,
  // another person; changed: no save until Open it again, which reads the deck as it is now, keeps the typed words and shows
  // what was saved meanwhile beside them, theirs), a save that failed otherwise (error: the next click away tries again), or
  // words kept after Open it again that no click away has saved yet. A saved text leaves it. Kept by presentation and step
  // (spot): words typed for one presentation never show on the same step of another, and come back with it.
  const [held, setHeld] = useState({})
  const heldRef = useRef(held)
  heldRef.current = held
  const shownId = useRef(presentationId)
  shownId.current = presentationId
  const here = spot(presentationId, currentView)
  const [theirs, setTheirs] = useState(null)
  const keepTyped = useRef(false)

  const read = async (id = presentationId) => {
    const got = await Meteor.callAsync(CONSTANTS.methods.presentations.forPlayer, { slateShareId: shareId, asPublished: false })
    return (got?.presentations || []).find((p) => p._id === id) || null
  }
  // The saved deck's notes: the presenter's own row, read fresh when the deck changes, and once its steps do and are saved.
  const nameOf = (step) => stepId(step) || stepKey(step)
  const shape = (viewpoints || []).map(nameOf).join()
  const seen = useRef(null)
  useEffect(() => {
    let alive = true
    const first = seen.current !== presentationId
    if (first) setLoaded(false)
    if (!presentationId || !shareId || (!first && !settled)) return undefined
    read()
      .then((mine) => {
        if (!alive) return
        seen.current = presentationId
        if (first || mine) setRow(mine)
        setLoaded(true)
      })
      .catch(() => alive && setLoaded(true))
    return () => { alive = false }
  }, [shareId, presentationId, shape, settled])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const view = presenterView({ row, viewpoints, currentView, presentationId, loaded, live, page, planWaits })
  const said = view.editable ? notesForSteps(row.viewpoints, row.speakerNotes) : []
  const place = view.place ?? currentView
  const current = view.editable ? said[place] || '' : ''
  const hidden = Boolean(view.editable && hiddenNotes(row.viewpoints, row.speakerNotes)[place])
  // Words written for steps this version no longer has: kept, for the presenter alone to read or copy back.
  const gone = view.editable ? goneNotes(row.viewpoints, row.speakerNotes) : []

  const draftOf = useRef(here) // (where the words in the box were written: the next step's come a render after it is shown)
  const left = useRef(null)
  left.current = view.editable ? { key: draftOf.current, typed: draft, said: current } : null
  const before = useRef(null) // (the box as the render before this one left it)
  const savedHere = useRef(null) // (what this box saved last)
  // A scene added or a step taken off moves the steps after it: the words not saved yet go with their steps.
  const steps = useRef({ id: presentationId, list: viewpoints })
  useEffect(() => {
    const was = steps.current
    steps.current = { id: presentationId, list: viewpoints }
    if (was.id !== presentationId || was.list === viewpoints || !was.list?.length || !viewpoints?.length || (was.list.map(nameOf).join() === shape)) return
    const from = sentPlaces({ viewpoints: was.list }, viewpoints)
    const moved = Object.fromEntries(Object.entries(heldRef.current).map(([key, one]) => [movedTo(key, presentationId, from), one]).filter(([key]) => key))
    heldRef.current = moved
    setHeld(moved)
    draftOf.current = movedTo(draftOf.current, presentationId, from)
    if (before.current) before.current = { ...before.current, key: movedTo(before.current.key, presentationId, from) }
  }, [presentationId, viewpoints])
  // The box shows the step's saved notes whenever the step changes (or the saved notes do, but over nothing half written).
  // Words typed and not saved when the box moves on without a click away (another step, or another presentation now) are
  // held where they were typed, not dropped.
  useEffect(() => {
    const was = before.current, unsaved = Boolean(was?.key) && was.typed.trim() !== was.said.trim()
    if (unsaved && (was.key !== here || !view.editable) && !heldRef.current[was.key]) { heldRef.current = { ...heldRef.current, [was.key]: { text: was.typed } }; setHeld(heldRef.current) }
    editedStep.current = view.editable ? currentView : null
    if (keepTyped.current) { keepTyped.current = false; return }
    draftOf.current = here
    if (unsaved && was.key === here && view.editable && was.typed.trim() !== current.trim()) {
      // (what somebody else saved meanwhile is shown beside the words being written, so the next save never replaces it unseen)
      if (was.said.trim() !== current.trim() && current.trim() !== savedHere.current?.trim()) setTheirs(current)
      return
    }
    setDraft(heldRef.current[here]?.text ?? current)
    setError('')
    setTheirs(null)
  }, [currentView, current, view.editable, presentationId])
  useEffect(() => { before.current = left.current })
  const refused = view.editable ? held[here] : null

  const openAgain = async () => {
    try {
      const now = await read()
      // (the box's words stay: the step's notes read now become what the next save is checked against, shown beside them)
      const there = now ? notesForSteps(now.viewpoints, now.speakerNotes)[talkPlaces(now, viewpoints)?.[currentView] ?? currentView] || '' : ''
      keepTyped.current = Boolean(now) && there !== current
      setRow(now)
      // (still not saved: kept with the step until a click away saves it)
      setHeld((all) => ({ ...all, [here]: { text: draft } }))
      setTheirs(there)
      setError('')
    } catch (e) {
      setError(e?.reason || e?.message || 'It could not be opened. Try again in a moment.')
    }
  }

  const save = async () => {
    const shown = editedStep.current, text = draft, was = current, id = presentationId, key = spot(id, shown)
    if (shown == null || heldRef.current[key]?.changed) return
    if (text.trim() === was.trim()) { if (heldRef.current[key]) setHeld(without(key)); return }
    setSaving(true)
    setError('')
    try {
      // a scene added in another window moves the steps after it: the words go to the step they were written for
      const step = talkPlaces(await read(id), viewpoints)?.[shown] ?? -1
      if (step < 0) throw new Error('These notes are not saved: the presentation changed somewhere else. Copy them, and open it again.')
      // (with the words as this box read them: the same step changed meanwhile somewhere else is refused, not overwritten)
      await Meteor.callAsync('presentations.notes.set', { shareId, presentationId: id, notes: [{ step, ...idField(viewpoints[shown]), text, was }] })
      savedHere.current = text
      // Kept as the server keeps them, read back with the deck.
      const kept = await read(id)
      setHeld((all) => (all[key]?.text === text ? without(key)(all) : all))
      // (the box may show another presentation by now: its own row and words stay)
      if (shownId.current !== id) return
      if (editedStep.current === shown) setTheirs(null)
      setRow(kept || row)
    } catch (e) {
      const message = e?.reason || e?.message || 'The notes could not be saved. Try again.'
      // (kept with the step it was typed on: the presenter may be on the next one by now)
      const changed = e?.error === 'presentation_changed' || e?.error === 'presentation-changed'
      setHeld((all) => ({ ...all, [key]: { text, error: message, changed } }))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box
      role="complementary"
      aria-label="Speaker notes"
      data-speaker-notes=""
      sx={{
        position: 'absolute', right: { xs: 8, sm: 16 }, top: { xs: 56, sm: 72 }, zIndex: 12,
        width: 'min(380px, calc(100% - 16px))', maxHeight: 'calc(100% - 160px)', overflow: 'auto',
        bgcolor: 'background.paper', color: 'text.primary', borderRadius: 2, boxShadow: 6, p: 2,
        display: 'flex', flexDirection: 'column', gap: 1,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, flex: 1 }}>Speaker notes</Typography>
        <Typography variant="subtitle1" aria-label="Time presenting" data-presenter-clock="" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          {presenterClock(now - started)}
        </Typography>
        <Button size="small" onClick={() => { setStarted(Date.now()); setNow(Date.now()) }}>Restart</Button>
        <IconButton size="small" aria-label="Close speaker notes" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
      </Box>
      <Typography variant="caption" color="text.secondary">Only you see these. They are not on the slate or in the published presentation.</Typography>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>{view.heading}</Typography>
      {view.editable ? (
        <TextField
          multiline
          minRows={4}
          maxRows={12}
          fullWidth
          value={draft}
          onChange={(e) => { const text = e.target.value; setDraft(text); if (heldRef.current[here]) setHeld((all) => ({ ...all, [here]: { ...all[here], text } })) }}
          onBlur={save}
          placeholder="What you will say on this step"
          inputProps={{ maxLength: MAX_SPEAKER_NOTE_CHARS, 'aria-label': 'Speaker notes for this step', 'data-speaker-notes-text': '' }}
          helperText={refused?.error || error || (saving ? 'Saving…' : refused ? 'Not saved yet. It is saved when you click away.' : hidden && !draft ? 'Hidden, not empty: it gives an answer a board still hides. It comes back once the board is answered.' : 'Saved when you click away.')}
          error={Boolean(refused?.error || error)}
        />
      ) : (
        <Typography variant="body2" color="text.secondary" data-speaker-notes-wait="">{view.message}</Typography>
      )}
      {refused?.changed && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }} data-speaker-notes-changed="">
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>Your words stay here.</Typography>
          <Button size="small" variant="outlined" onClick={openAgain}>Open it again</Button>
        </Box>
      )}
      {view.editable && theirs !== null && !refused?.changed && (
        <Typography variant="body2" color="text.secondary" data-speaker-notes-theirs="" sx={{ whiteSpace: 'pre-wrap', userSelect: 'text' }}>
          <strong>Saved meanwhile:</strong> {theirs || '(empty)'}. What you save now takes its place.
        </Typography>
      )}
      {gone.length > 0 && (
        <Box component="details" data-speaker-notes-gone="" sx={{ borderTop: 1, borderColor: 'divider', pt: 1 }}>
          <Typography component="summary" variant="body2" sx={{ cursor: 'pointer', fontWeight: 600 }}>
            {gone.length === 1 ? 'Notes from a step that is gone' : `Notes from ${gone.length} steps that are gone`}
          </Typography>
          {gone.map((text, i) => (
            <Typography key={i} variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap', mt: 1, userSelect: 'text' }}>{text}</Typography>
          ))}
        </Box>
      )}
      {view.next && (
        <Typography variant="body2" color="text.secondary" data-speaker-notes-next="">
          <strong>Next:</strong> {view.next}
        </Typography>
      )}
    </Box>
  )
}
