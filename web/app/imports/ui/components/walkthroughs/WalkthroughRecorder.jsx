import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useTheme } from '@mui/material/styles'
import MicIcon from '@mui/icons-material/Mic'
import StopIcon from '@mui/icons-material/Stop'
import PresentSlate from '../PresentSlate'
import confirmService from '../../common/confirm'
import { stepOf } from '../presentations/presentationSteps.mjs'
import PresenterFrame from '../presentations/PresenterFrame'
import { frameOf } from '../presentations/presentationSteps.mjs'
import { currentPresentation, slateBackgroundColorAtom, slatePrivacy } from '../../jotai/atoms'
import { WALKTHROUGH_LIMITS, clock, walkthroughPath } from '../../../api/common/walkthroughs.mjs'
import { useStageHold } from '../../../api/client/release-hold.mjs'
import { createMarks, recordingType, toParts } from './recording.mjs'
import { COPY_LINK_WORDS } from '../../../api/common/copy-link.mjs'

const LIMIT_MS = WALKTHROUGH_LIMITS.maxMinutes * 60_000

/**
 * Recording a walkthrough: the slate's presentation plays as Present to everyone here plays it (its deck
 * comes from the presenter: the published one, else the agent's plan, else the slate's own order), and
 * the person's voice is recorded while they move through it. Each step they move to is a mark; nothing of
 * the canvas is filmed. Stop saves: the recording goes up in parts, then the server makes the chapters and,
 * with the models AI control binds, the transcript and summary. It stops and saves itself at the limit.
 */
export default function WalkthroughRecorder({ slate, shareId, title, workshop, onClose, onSaved }) {
  // on a private slate the link opens only for people the slate is shared with (copy-link.mjs)
  const closed = useAtomValue(slatePrivacy)?.isPrivate === true
  const theme = useTheme()
  const background = useAtomValue(slateBackgroundColorAtom)
  const playing = useAtomValue(currentPresentation)
  const [deck, setDeck] = useState(null)
  const [phase, setPhase] = useState('ready') // ready | recording | saving | saved
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [progress, setProgress] = useState('')
  const [saved, setSaved] = useState(null)
  const step = useRef(-1)
  const marks = useRef(createMarks())
  const media = useRef(null)
  const closing = useRef(false)
  useStageHold() // (what is recorded, or could not be saved yet, is only on this page)
  // A recording whose save failed (the network, the server): kept here so Save again sends it, never lost.
  const [unsaved, setUnsaved] = useState(null)

  const release = () => {
    media.current?.stream?.getTracks().forEach((track) => track.stop())
  }
  useEffect(() => () => {
    closing.current = true
    const current = media.current
    if (current?.recorder?.state === 'recording') current.recorder.stop()
    release()
  }, [])

  // The clock, and the stop at the limit.
  useEffect(() => {
    if (phase !== 'recording') return undefined
    const timer = window.setInterval(() => {
      const ms = marks.current.elapsed(performance.now())
      setElapsed(ms)
      if (ms >= LIMIT_MS) stop()
    }, 250)
    return () => window.clearInterval(timer)
  }, [phase])

  async function start() {
    setError('')
    const type = recordingType()
    if (!type) { setError('This browser cannot record audio. Try Chrome, Edge, Firefox or Safari.'); return }
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch {
      setError('Slatebox could not use your microphone. Allow it for this site in your browser, then try again.')
      return
    }
    const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32_000 })
    const chunks = []
    recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data) }
    media.current = { stream, recorder, chunks, type }
    recorder.start(1000)
    marks.current.start(step.current, performance.now())
    setElapsed(0)
    setPhase('recording')
  }

  function stop() {
    const current = media.current
    if (!current || current.recorder.state !== 'recording') return
    const durationMs = Math.min(LIMIT_MS, Math.round(marks.current.elapsed(performance.now())))
    const list = marks.current.marks().filter((mark) => mark.at <= durationMs)
    current.recorder.onstop = () => {
      release()
      if (!closing.current) save(new Blob(current.chunks, { type: current.type }), current.type, durationMs, list)
    }
    current.recorder.stop()
    setPhase('saving')
  }

  async function save(blob, type, durationMs, list) {
    setUnsaved(null)
    setPhase('saving')
    try {
      if (durationMs < 1000 || !blob.size) throw new Error('This recording is too short to keep. Record at least a second.')
      const parts = toParts(new Uint8Array(await blob.arrayBuffer()))
      const opened = await Meteor.callAsync('walkthroughs.start', { shareId, deck, type, title: (deck?.name || title || '').slice(0, WALKTHROUGH_LIMITS.title) || undefined })
      for (let i = 0; i < parts.length; i += 1) {
        setProgress(parts.length > 1 ? `Saving ${i + 1} of ${parts.length}` : 'Saving')
        await Meteor.callAsync('walkthroughs.addAudio', { shareId, id: opened.id, index: i, data: parts[i] })
      }
      const view = await Meteor.callAsync('walkthroughs.finish', { shareId, id: opened.id, durationMs, marks: list })
      setSaved(view)
      setPhase('saved')
      onSaved?.(view)
    } catch (err) {
      setError(err.reason || err.message || 'The walkthrough could not be saved. Try again.')
      if (durationMs >= 1000 && blob.size) setUnsaved({ blob, type, durationMs, list })
      setPhase('ready')
    } finally {
      setProgress('')
    }
  }

  async function exit() {
    // Leaving while recording keeps what was said: it saves first.
    if (phase === 'recording') { stop(); return }
    if (phase === 'saving') return
    if (unsaved && !(await confirmService.show({
      theme, title: 'Close without saving?', message: 'This recording has not been saved. Closing now loses it.',
      actionItems: [{ key: 'close', label: 'Close without saving', return: true }, { key: 'stay', label: 'Keep it', return: false }],
    }))) return
    onClose()
  }

  async function copy() {
    try { await navigator.clipboard.writeText(new URL(walkthroughPath(shareId, saved.id), window.location.origin).href); setProgress(closed ? COPY_LINK_WORDS.walkthroughPrivate : 'Link copied') }
    catch { setProgress('Copy the link from the address bar after you press Play') }
  }

  const at = stepOf(playing?.currentView ?? -1, playing?.viewpoints, { live: Boolean(playing?.deckLook) })
  const where = playing?.viewpoints?.length && playing.currentView >= 0 ? ` · ${at.step ? `step ${at.step} of ${at.total}` : 'the opening'}` : ''
  const status = phase === 'recording' ? `Recording ${clock(elapsed)} of ${WALKTHROUGH_LIMITS.maxMinutes}:00${where}`
    : phase === 'saving' ? (progress || 'Saving') : phase === 'saved' ? 'Walkthrough saved' : deck ? 'Ready to record' : 'Opening the presentation…'

  return <PresenterFrame open keepOutOfFullScreen escapeExits={phase !== 'recording'} label="Record a walkthrough" title={title} background={background}
    error={error} {...frameOf(playing?.deckLook)} status={status} exitLabel={phase === 'recording' ? 'Stop and save' : 'Close'} onExit={exit}>
    <PresentSlate slate={slate} workshop={workshop} live={{
      onDeck: (next) => setDeck(next),
      onViewChange: (next) => { step.current = next; marks.current.step(next, performance.now()) },
      onFail: (message) => setError(message),
      resume: null,
    }} />
    <Box data-walkthrough-recorder="" role="region" aria-label="Walkthrough recorder" sx={{
      position: 'absolute', left: { xs: 8, sm: 16 }, bottom: { xs: 72, sm: 80 }, zIndex: 30, maxWidth: 360, p: 1.5, borderRadius: 2,
      bgcolor: 'rgba(20,20,24,.88)', color: '#fff', boxShadow: 6, display: 'flex', flexDirection: 'column', gap: 1,
    }}>
      {phase === 'ready' && <>
        <Typography variant="body2">Talk through your slate while you move between steps. Viewers replay your voice with the slate moving along.</Typography>
        {unsaved && <Button variant="contained" onClick={() => save(unsaved.blob, unsaved.type, unsaved.durationMs, unsaved.list)}>Save again</Button>}
        {deck && !deck.viewpoints?.length && <Typography variant="body2" role="alert">This slate has nothing to present yet. Add a note, then record.</Typography>}
        <Button variant={unsaved ? 'outlined' : 'contained'} color="error" startIcon={<MicIcon />} onClick={start} disabled={!deck?.viewpoints?.length} data-walkthrough-start="">{unsaved ? 'Record again' : 'Start recording'}</Button>
      </>}
      {phase === 'recording' && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box component="span" aria-hidden="true" sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: '#ff4d4f', animation: 'sbPulse 1.2s infinite', '@keyframes sbPulse': { '50%': { opacity: 0.3 } } }} />
        <Typography variant="body2" role="timer" aria-live="off" sx={{ fontVariantNumeric: 'tabular-nums', flex: 1 }}>{clock(elapsed)}</Typography>
        <Button variant="contained" color="inherit" sx={{ color: '#111' }} startIcon={<StopIcon />} onClick={stop} data-walkthrough-stop="">Stop and save</Button>
      </Box>}
      {phase === 'saving' && <Typography variant="body2" role="status">{progress || 'Saving'}…</Typography>}
      {phase === 'saved' && saved && <>
        <Typography variant="body2" role="status">Saved. Chapters are ready; the transcript and summary follow in a minute.</Typography>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" onClick={() => onClose(saved)} data-walkthrough-play="">Play it</Button>
          <Button variant="outlined" color="inherit" onClick={copy}>Copy link</Button>
          <Button color="inherit" onClick={() => onClose()}>Done</Button>
        </Box>
        {progress && <Typography variant="caption" role="status">{progress}</Typography>}
      </>}
    </Box>
  </PresenterFrame>
}
