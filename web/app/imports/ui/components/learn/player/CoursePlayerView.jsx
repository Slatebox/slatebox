// The guided course player's frame (Slatebox Learn v2): full screen, the step's era palette and type, a progress
// track colored by era, the step itself, and Back / Next. Pure: the page (pages/CoursePlayer.jsx) loads the course and
// sends the answers; this draws what it is given. The course's slates are read-only here: "Explore the slate" opens a
// still of the slate, never an editor.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Dialog from '@mui/material/Dialog'
import Alert from '@mui/material/Alert'
import CloseIcon from '@mui/icons-material/Close'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import { eraOfStep, paletteVars, playerKey, scriptCounts, stepPlaceText } from '../../../../api/common/learn/course-script.mjs'
import { faces, SideReader } from './playerParts'
import { delightFor, playerDelightEvent } from '../../../../api/common/delight.mjs'
import { playDelight } from '../../../delight'
import {
  ArtifactStep, ChapterStep, CheckStep, ConfidenceStep, EraCheckStep, ExerciseStep, ExhibitStep, FinaleStep, PollStep, PredictStep, ReflectStep, VideoStep,
} from './PlayerSteps'

const STEP_WORDS = { chapter: 'Chapter', exhibit: 'Moment', artifact: 'Source', video: 'Video', poll: 'Poll', confidence: 'Confidence', predict: 'Predict', check: 'Check', reflect: 'Reflect', eraCheck: 'Knowledge check', exercise: 'Group exercise', finale: 'Finish' }

/** Whether a step has been answered (its dot on the track fills). */
const answeredOf = (step, answers) => (step.kind === 'eraCheck' ? Boolean(answers['check:' + step.pathStepId]) : Boolean(step.interactionId && answers[step.interactionId]))

export default function CoursePlayerView({
  script, title, course, progress, answers = {}, index, onGo, onAnswer, busy = false, boards = {}, Still = null, slates = {}, phone = false, onClose, error = null, seen = [],
}) {
  const steps = script.steps
  const step = steps[index]
  const era = eraOfStep(script, step)
  const vars = paletteVars(era.palette)
  const f = faces(script.type)
  const headingId = `step-${step.id}-heading`
  const [reading, setReading] = useState(null)
  const [exploring, setExploring] = useState(null)
  const counts = useMemo(() => scriptCounts(script), [script])
  const stage = useRef(null)
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  // the check kit's delight (api/common/delight.mjs), played once when this step's answer comes back from the server:
  // a right check or prediction chimes, an era check passed bursts; nothing before the server has graded it
  const stepAnswer = step.kind === 'eraCheck' ? answers['check:' + step.pathStepId] : (step.interactionId ? answers[step.interactionId] : null)
  const celebrated = useRef(new Set())
  useEffect(() => {
    const event = playerDelightEvent(step, stepAnswer)
    const key = `${step.id}:${event}:${stepAnswer?.score ?? ''}:${stepAnswer?.at ?? ''}`
    if (!event || celebrated.current.has(key)) return
    celebrated.current.add(key)
    playDelight(delightFor('knowledge-check', event), { reason: event })
  }, [step.id, stepAnswer])

  // a new step: its heading takes focus (a screen reader reads where you are), the stage scrolls to the top
  useEffect(() => {
    stage.current?.scrollTo?.({ top: 0 })
    const heading = document.getElementById(headingId)
    heading?.focus?.({ preventScroll: true })
  }, [step.id])

  useEffect(() => {
    const onKey = (event) => {
      const action = playerKey(event)
      if (!action) return
      if (action === 'close') { if (reading) setReading(null); else if (exploring) setExploring(null); return }
      if (reading || exploring) return
      event.preventDefault()
      if (action === 'next' && index < steps.length - 1) onGo(index + 1)
      if (action === 'back' && index > 0) onGo(index - 1)
      if (action === 'first') onGo(0)
      if (action === 'last') onGo(steps.length - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, steps.length, reading, exploring])

  const answerOf = (s) => answers[s.interactionId]
  const shared = { step, era, f, headingId, busy }
  const explore = step.slateRef && slates[step.slateRef] && Still ? () => setExploring(step.slateRef) : null
  let body
  switch (step.kind) {
    case 'chapter': body = <ChapterStep {...shared} counts={index === 0 ? counts : null} badge={index === 0 ? course?.badge : null} onExplore={explore} />; break
    case 'exhibit': body = <ExhibitStep {...shared} onRead={setReading} onExplore={explore} />; break
    case 'artifact': body = <ArtifactStep {...shared} onRead={setReading} />; break
    case 'video': body = <VideoStep {...shared} />; break
    case 'poll': body = <PollStep {...shared} answer={answerOf(step)} onAnswer={(a) => onAnswer(step, a)} />; break
    case 'confidence': body = <ConfidenceStep {...shared} answer={answerOf(step)} onAnswer={(a) => onAnswer(step, a)} />; break
    case 'predict': body = <PredictStep {...shared} answer={answerOf(step)} onAnswer={(a) => onAnswer(step, a)} />; break
    case 'check': body = <CheckStep {...shared} answer={answerOf(step)} onAnswer={(a) => onAnswer(step, a)} />; break
    case 'reflect': body = <ReflectStep {...shared} answer={answerOf(step)} onAnswer={(a) => onAnswer(step, a)} />; break
    case 'eraCheck': {
      const pathStep = course?.path?.find((p) => p.stepId === step.pathStepId)
      body = <EraCheckStep {...shared} board={boards[step.pathStepId]} answer={answers['check:' + step.pathStepId]} onAnswer={(a) => onAnswer(step, a)} passMark={pathStep?.passMark ?? course?.passMark ?? 80} />
      break
    }
    case 'exercise': body = <ExerciseStep {...shared} />; break
    default: {
      // the recap: each era that holds moments, in its accent; the closing chapter's scene beside it
      const eras = script.eras.map((e) => ({ id: e.id, span: e.span || '', title: e.title, accent: e.palette.accent, moments: steps.filter((s) => s.kind === 'exhibit' && s.era === e.id).length })).filter((e) => e.moments)
      const close = [...steps].reverse().find((s) => s.kind === 'chapter' && s.hero?.scene)
      body = <FinaleStep {...shared} badge={course?.badge} progress={progress} eras={eras} hero={close ? { scene: close.hero.scene, palette: era?.palette } : null} />
    }
  }

  const eraBands = script.eras.map((e) => ({ id: e.id, color: e.palette.accent, count: steps.filter((s) => s.era === e.id).length }))
  return (
    <Box data-course-player="" data-step-id={step.id} data-era={era.id} role="region" aria-label={`${title}: course player`} sx={{
      ...vars, position: 'fixed', inset: 0, zIndex: 1300, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr) auto', gridTemplateColumns: 'minmax(0, 1fr)', color: 'var(--sb-ink)',
      background: 'radial-gradient(120% 90% at 85% 0%, var(--sb-bg2) 0%, var(--sb-bg) 62%)', transition: reduced ? 'none' : 'background 600ms ease',
      '& ::selection': { bgcolor: 'var(--sb-accent)', color: 'var(--sb-bg)' },
    }}>
      {/* the top: the course, the era, the track (a dot per step, colored by era) and Close */}
      <Box component="header" sx={{ px: { xs: 2, md: 4 }, pt: { xs: 1.5, md: 2 }, pb: 1, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1, minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Typography sx={{ fontFamily: f.mono, fontSize: 12, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--sb-muted)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {title}{era.title && era.id !== 'opening' ? <Box component="span" sx={{ color: 'var(--sb-accent)' }}>{` · ${era.span ? era.span + ' · ' : ''}${era.title}`}</Box> : null}
          </Typography>
          {progress && <Typography sx={{ display: { xs: 'none', sm: 'block' }, fontFamily: f.mono, fontSize: 12, color: 'var(--sb-muted)' }} data-player-progress="">{`${progress.percent}% of the badge`}</Typography>}
          <IconButton onClick={onClose} aria-label="Leave the course (your place is kept)" sx={{ color: 'var(--sb-ink)', '&:focus-visible': { outline: '3px solid var(--sb-accent)' } }} data-player-close=""><CloseIcon /></IconButton>
        </Box>
        <Box component="nav" aria-label="Course steps" sx={{ display: 'flex', gap: { xs: '2px', md: '3px' }, alignItems: 'center' }} data-player-track="">
          {steps.map((s, i) => {
            const band = eraBands.find((b) => b.id === s.era)
            const on = i === index
            const filled = i < index || seen.includes(s.id) || answeredOf(s, answers)
            return (
              <Box key={s.id} component="button" type="button" onClick={() => onGo(i)} aria-label={`${stepPlaceText(i, steps.length)}: ${STEP_WORDS[s.kind]}, ${s.title}`} aria-current={on ? 'step' : undefined}
                sx={{ flex: 1, height: on ? 8 : 5, minWidth: 0, p: 0, border: 0, borderRadius: 99, cursor: 'pointer', bgcolor: band?.color || 'var(--sb-accent)', opacity: on ? 1 : filled ? 0.75 : 0.22, transition: reduced ? 'none' : 'opacity 200ms, height 200ms', '&:focus-visible': { outline: '2px solid var(--sb-ink)', outlineOffset: 2 } }} />
            )
          })}
        </Box>
      </Box>

      {/* the step */}
      <Box ref={stage} component="main" sx={{ overflowY: 'auto', px: { xs: 2.5, md: 8, lg: 12 }, pb: 2 }}>
        <Box key={step.id} sx={{ maxWidth: 1360, mx: 'auto', height: '100%', animation: reduced ? 'none' : 'sbStepIn 520ms cubic-bezier(.2,.7,.2,1) both', '@keyframes sbStepIn': { from: { opacity: 0, transform: 'translateY(18px)' }, to: { opacity: 1, transform: 'none' } } }}>
          {error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}
          {body}
          {step.credits?.length > 0 && (
            <Typography data-step-credits="" sx={{ mt: 3, fontFamily: f.ui, fontSize: 12, color: 'var(--sb-muted)' }}>
              {step.credits.map((c) => `${c.what}: ${c.who} (${c.license})`).join(' · ')}
            </Typography>
          )}
        </Box>
      </Box>

      {/* the bottom: Back, where you are, Next */}
      <Box component="footer" sx={{ px: { xs: 2, md: 4 }, py: { xs: 1.25, md: 1.75 }, display: 'flex', alignItems: 'center', gap: 2, borderTop: '1px solid color-mix(in srgb, var(--sb-ink) 12%, transparent)', bgcolor: 'color-mix(in srgb, var(--sb-bg) 80%, transparent)', backdropFilter: 'blur(8px)' }}>
        <Button onClick={() => onGo(index - 1)} disabled={index === 0} startIcon={<ArrowBackIcon />} data-player-back="" aria-label="Back"
          sx={{ fontFamily: f.ui, textTransform: 'none', fontWeight: 600, color: 'var(--sb-ink)', borderRadius: 99, '&.Mui-disabled': { color: 'color-mix(in srgb, var(--sb-ink) 30%, transparent)' }, '&:focus-visible': { outline: '3px solid var(--sb-accent)' } }}>
          {phone ? '' : 'Back'}
        </Button>
        <Typography aria-live="polite" sx={{ flex: 1, textAlign: 'center', fontFamily: f.mono, fontSize: { xs: 12, md: 13 }, color: 'var(--sb-muted)' }} data-player-place="">
          {stepPlaceText(index, steps.length)}<Box component="span" sx={{ display: { xs: 'none', md: 'inline' } }}>{` · ${STEP_WORDS[step.kind]}`}</Box>
        </Typography>
        {index < steps.length - 1 ? (
          <Button onClick={() => onGo(index + 1)} endIcon={<ArrowForwardIcon />} variant="contained" disableElevation data-player-next=""
            sx={{ fontFamily: f.ui, textTransform: 'none', fontWeight: 700, borderRadius: 99, px: 3, bgcolor: 'var(--sb-accent)', color: 'var(--sb-bg)', '&:hover': { bgcolor: 'var(--sb-accent2)' }, '&:focus-visible': { outline: '3px solid var(--sb-ink)', outlineOffset: 2 } }}>
            {['poll', 'confidence', 'predict', 'check', 'reflect', 'eraCheck'].includes(step.kind) && !answeredOf(step, answers) ? 'Skip' : 'Next'}
          </Button>
        ) : (
          <Button onClick={onClose} variant="contained" disableElevation data-player-done="" sx={{ fontFamily: f.ui, textTransform: 'none', fontWeight: 700, borderRadius: 99, px: 3, bgcolor: 'var(--sb-accent)', color: 'var(--sb-bg)', '&:hover': { bgcolor: 'var(--sb-accent2)' } }}>Done</Button>
        )}
      </Box>

      <SideReader artifact={reading} onClose={() => setReading(null)} f={f} phone={phone} vars={vars} />
      <Dialog open={Boolean(exploring)} onClose={() => setExploring(null)} fullScreen={phone} maxWidth="xl" fullWidth aria-labelledby="explore-title"
        PaperProps={{ sx: { ...vars, bgcolor: 'var(--sb-bg2)', color: 'var(--sb-ink)', p: 2 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <Typography id="explore-title" sx={{ fontFamily: f.display, fontWeight: 700, fontSize: 22, flex: 1 }}>The slate, view only</Typography>
          <IconButton onClick={() => setExploring(null)} aria-label="Close the slate" sx={{ color: 'var(--sb-ink)' }}><CloseIcon /></IconButton>
        </Box>
        {exploring && Still && <Box sx={{ bgcolor: '#fff', borderRadius: 2, overflow: 'hidden' }}><Still itemId={`player#${exploring}`} content={{ kind: 'slate', slate: slates[exploring] }} title={step.title} label={`${step.title}, view only`} height={{ xs: '70vh', md: '72vh' }} eager /></Box>}
        <Typography sx={{ mt: 1, fontFamily: f.ui, fontSize: 13, color: 'var(--sb-muted)' }}>Course slates are read-only. To change this course, use Copy this course to edit it on its library page.</Typography>
      </Dialog>
    </Box>
  )
}
