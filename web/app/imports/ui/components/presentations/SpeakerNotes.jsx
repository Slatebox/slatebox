import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import CONSTANTS from '../../../api/common/constants'
import { MAX_SPEAKER_NOTE_CHARS, goneNotes, hiddenNotes, notesForSteps } from '../../../api/common/speaker-notes.mjs'
import { presenterClock, presenterView } from './speakerNotesView.mjs'

/**
 * Presenter view: the presenter's own speaker notes for the step on screen (theirs to edit; saved
 * when the box loses focus, through presentations.notes.set, the action agents call), what comes
 * next, and how long they have been presenting. Only the deck's author sees it: the notes are never
 * on the slate, never sent to people following a live presentation, never in the published deck.
 * The Slatebox agent drafts the notes when it plans the deck.
 */
/** Where held words are kept: by presentation and step (a presentation may become another one while the box is open). */
const spot = (presentationId, step) => `${presentationId} ${step}`
/** The held words without those at `key`. */
const without = (key) => (all) => Object.fromEntries(Object.entries(all).filter(([at]) => at !== key))

export default function SpeakerNotes({ shareId, presentationId, viewpoints, currentView, live = false, page = null, onClose }) {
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

  // The saved deck's notes: the presenter's own row, read fresh when the deck changes.
  useEffect(() => {
    let alive = true
    setLoaded(false)
    if (!presentationId || !shareId) return undefined
    Meteor.callAsync(CONSTANTS.methods.presentations.forPlayer, { slateShareId: shareId, asPublished: false })
      .then((got) => {
        if (!alive) return
        setRow((got?.presentations || []).find((p) => p._id === presentationId) || null)
        setLoaded(true)
      })
      .catch(() => alive && setLoaded(true))
    return () => { alive = false }
  }, [shareId, presentationId])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const view = presenterView({ row, viewpoints, currentView, presentationId, loaded, live, page })
  const said = view.editable ? notesForSteps(row.viewpoints, row.speakerNotes) : []
  const current = view.editable ? said[currentView] || '' : ''
  const hidden = Boolean(view.editable && hiddenNotes(row.viewpoints, row.speakerNotes)[currentView])
  // Words written for steps this version no longer has: kept, for the presenter alone to read or copy back.
  const gone = view.editable ? goneNotes(row.viewpoints, row.speakerNotes) : []

  // The box shows the step's saved notes whenever the step changes (or the saved notes do).
  // Words typed and not saved when the box moves on without a click away (another step, or another presentation now) are
  // held where they were typed, not dropped.
  const left = useRef(null)
  left.current = view.editable ? { key: here, typed: draft, said: current } : null
  const before = useRef(null) // (the box as the render before this one left it)
  useEffect(() => {
    const was = before.current
    if (was && was.key !== here && was.typed.trim() !== was.said.trim() && !heldRef.current[was.key]) setHeld((all) => ({ ...all, [was.key]: { text: was.typed } }))
    editedStep.current = view.editable ? currentView : null
    if (keepTyped.current) { keepTyped.current = false; return }
    setDraft(heldRef.current[here]?.text ?? current)
    setError('')
    setTheirs(null)
  }, [currentView, current, view.editable, presentationId])
  useEffect(() => { before.current = left.current })
  const refused = view.editable ? held[here] : null

  const openAgain = async () => {
    try {
      const got = await Meteor.callAsync(CONSTANTS.methods.presentations.forPlayer, { slateShareId: shareId, asPublished: false })
      const now = (got?.presentations || []).find((p) => p._id === presentationId) || null
      // (the box's words stay: the step's notes read now become what the next save is checked against, shown beside them)
      const there = now ? notesForSteps(now.viewpoints, now.speakerNotes)[currentView] || '' : ''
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
    const step = editedStep.current, text = draft, was = current, id = presentationId, key = spot(id, step)
    if (step == null || heldRef.current[key]?.changed) return
    if (text.trim() === was.trim()) { if (heldRef.current[key]) setHeld(without(key)); return }
    setSaving(true)
    setError('')
    try {
      // (with the words as this box read them: the same step changed meanwhile somewhere else is refused, not overwritten)
      await Meteor.callAsync('presentations.notes.set', { shareId, presentationId: id, notes: [{ step, text, was }] })
      // Kept as the server keeps them, read back with the deck.
      const got = await Meteor.callAsync(CONSTANTS.methods.presentations.forPlayer, { slateShareId: shareId, asPublished: false })
      setHeld((all) => (all[key]?.text === text ? without(key)(all) : all))
      // (the box may show another presentation by now: its own row and words stay)
      if (shownId.current !== id) return
      if (editedStep.current === step) setTheirs(null)
      setRow((got?.presentations || []).find((p) => p._id === id) || row)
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
