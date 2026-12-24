import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import SubjectIcon from '@mui/icons-material/Subject'
import FollowPresentation from '../presentations/FollowPresentation'
import PresenterFrame from '../presentations/PresenterFrame'
import { frameOf } from '../presentations/presentationSteps.mjs'
import { currentPresentation, slateBackgroundColorAtom } from '../../jotai/atoms'
import { chapterAt, clock, transcriptNotice } from '../../../api/common/walkthroughs.mjs'
import { fromParts } from './recording.mjs'

const POLL_MS = 5000
const POLL_FOR_MS = 4 * 60_000

/**
 * Playing a walkthrough: the recorded voice, with this person's own drawing of the slate moving through
 * the steps the presenter showed as they spoke (FollowPresentation, as following a live presentation:
 * not a video of the canvas). Chapters jump the voice and the slate together; the transcript and summary
 * sit beside it, and arrive by themselves while they are still being made.
 */
export default function WalkthroughPlayer({ slate, shareId, id, title, workshop, onClose }) {
  const background = useAtomValue(slateBackgroundColorAtom)
  const playing = useAtomValue(currentPresentation)
  const [walkthrough, setWalkthrough] = useState(null)
  const [deck, setDeck] = useState(null)
  const [src, setSrc] = useState(null)
  const [error, setError] = useState('')
  const [ms, setMs] = useState(0)
  const [showText, setShowText] = useState(() => typeof window === 'undefined' || window.innerWidth >= 900)
  const audio = useRef(null)

  // The walkthrough and its deck, then its audio, part by part.
  useEffect(() => {
    let alive = true
    let url = null
    ;(async () => {
      try {
        const got = await Meteor.callAsync('walkthroughs.get', { shareId, id })
        if (!alive) return
        const { deck: played, ...view } = got
        setDeck(played)
        setWalkthrough(view)
        const first = await Meteor.callAsync('walkthroughs.audio', { shareId, id, index: 0 })
        const parts = [first.data]
        for (let i = 1; i < first.parts; i += 1) {
          if (!alive) return
          parts.push((await Meteor.callAsync('walkthroughs.audio', { shareId, id, index: i })).data)
        }
        if (!alive) return
        url = URL.createObjectURL(new Blob([fromParts(parts)], { type: first.type }))
        setSrc(url)
      } catch (err) {
        if (alive) setError(err.reason || err.message || 'This walkthrough could not be opened.')
      }
    })()
    return () => { alive = false; if (url) URL.revokeObjectURL(url) }
  }, [shareId, id])

  // The transcript and summary arrive a minute after the save: ask again while they are on their way.
  useEffect(() => {
    if (walkthrough?.transcript !== 'waiting') return undefined
    const until = Date.now() + POLL_FOR_MS
    const timer = window.setInterval(async () => {
      if (Date.now() > until) { window.clearInterval(timer); return }
      try {
        const { deck: _deck, ...view } = await Meteor.callAsync('walkthroughs.get', { shareId, id })
        if (view.transcript !== 'waiting') setWalkthrough(view)
      } catch { /* asked again next time */ }
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [walkthrough?.transcript, shareId, id])

  // Chapters in ms, for the sync: the view gives seconds.
  const chapters = useMemo(() => (walkthrough?.chapters || []).map((c) => ({ ...c, t0: c.start * 1000, t1: c.end * 1000 })), [walkthrough])
  const chapter = chapterAt(chapters, ms)
  // The canvas follows the chapter the voice is in; it moves only when the chapter changes.
  const step = chapter ? chapter.step : -1
  const followed = useMemo(() => deck, [deck])

  const seek = (c) => {
    const player = audio.current
    if (!player) return
    player.currentTime = c.t0 / 1000 + 0.01
    setMs(c.t0 + 10)
    player.play?.().catch(() => {})
  }

  const status = walkthrough ? `${walkthrough.title} · ${chapter ? `chapter ${chapter.index + 1} of ${chapters.length}` : ''}` : 'Opening the walkthrough…'
  const notice = walkthrough ? transcriptNotice(walkthrough.transcript, walkthrough.transcriptReason) : ''

  return <PresenterFrame open label="Walkthrough" title={title} background={background} error={error} status={status} exitLabel="Close walkthrough" ownInk={frameOf(playing?.deckLook).ownInk} onExit={onClose}>
    {/* The slate plays beside the transcript and above the controls, never under them. */}
    <Box sx={{ position: 'absolute', top: 0, left: 0, bottom: 64, right: showText ? { xs: 0, md: 360 } : 0 }}>
      {followed && <FollowPresentation slate={slate} deck={followed} step={step} workshop={workshop} />}
    </Box>
    <Box data-walkthrough-player="" sx={{ position: 'absolute', left: 0, right: showText ? { xs: 0, md: 360 } : 0, bottom: 0, zIndex: 30, p: { xs: 1, sm: 1.5 },
      display: 'flex', alignItems: 'center', gap: 1, bgcolor: 'rgba(20,20,24,.88)', color: '#fff' }}>
      {/* The browser's own audio controls: play, pause, seek, speed and volume, every one of them keyboard-ready. */}
      <Box component="audio" ref={audio} src={src || undefined} controls preload="auto" aria-label={`Walkthrough audio: ${walkthrough?.title || ''}`}
        onTimeUpdate={(event) => setMs(Math.round(event.currentTarget.currentTime * 1000))}
        onSeeked={(event) => setMs(Math.round(event.currentTarget.currentTime * 1000))}
        sx={{ flex: 1, minWidth: 0, height: 40 }} />
      {walkthrough && <Typography variant="caption" sx={{ display: { xs: 'none', sm: 'block' }, whiteSpace: 'nowrap', opacity: 0.85 }}>
        {walkthrough.by ? `${walkthrough.by} · ` : ''}{clock(walkthrough.seconds * 1000)}</Typography>}
      <Button size="small" color="inherit" variant="outlined" startIcon={<SubjectIcon />} aria-pressed={showText} onClick={() => setShowText((on) => !on)}>
        Transcript</Button>
    </Box>
    {showText && walkthrough && <Box component="aside" aria-label="Chapters and transcript" data-walkthrough-chapters="" sx={{
      position: 'absolute', top: 0, right: 0, bottom: { xs: 64, md: 0 }, width: { xs: '100%', md: 360 }, zIndex: 31, overflowY: 'auto',
      bgcolor: 'background.paper', color: 'text.primary', borderLeft: 1, borderColor: 'divider', p: 2,
    }}>
      {walkthrough.summary && <><Typography variant="overline" component="h3">Summary</Typography>
        <Typography variant="body2" sx={{ mb: 2 }}>{walkthrough.summary}</Typography></>}
      {notice && <Typography variant="body2" role="status" sx={{ mb: 2, color: 'text.secondary' }}>{notice}</Typography>}
      <Typography variant="overline" component="h3">Chapters</Typography>
      <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {chapters.map((c) => {
          const here = chapter?.index === c.index
          return <Box component="li" key={c.index} sx={{ mb: 1.5 }}>
            <Button fullWidth color={here ? 'primary' : 'inherit'} aria-current={here ? 'step' : undefined} onClick={() => seek(c)}
              sx={{ justifyContent: 'space-between', textAlign: 'left', fontWeight: here ? 700 : 500, textTransform: 'none' }}>
              <span>{c.title}</span><span style={{ fontVariantNumeric: 'tabular-nums', marginLeft: 8 }}>{clock(c.t0)}</span>
            </Button>
            {c.transcript && <Typography variant="body2" sx={{ px: 1, color: here ? 'text.primary' : 'text.secondary' }}>{c.transcript}</Typography>}
          </Box>
        })}
      </Box>
    </Box>}
  </PresenterFrame>
}
