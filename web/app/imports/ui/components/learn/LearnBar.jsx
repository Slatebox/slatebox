// Learn mode on the canvas (Slatebox Learn): a slate opened from a course (/canvas/<shareId>?learn=<projectId>) shows
// the course bar at the top left of the canvas: the course's name (back to its path), "Step 4 of 18", Back and Next.
// The course is kept for this tab (api/client/learn.js), so a drill-in through a "›" note keeps the bar when the slate
// it opens is a step too. What the learner does is told to the server (learn.markSeen), which decides what is done:
//   a lesson (read)      opened, and still open READ_DWELL_SECONDS later (the server's clock)
//   an overview          Present opens on its deck when the step opens (for a learner); its last slide is told
//   a knowledge check    taken on the canvas (CheckBar under the bar, useComponentTaking): its attempts count on their own
//                        (learn.submit); a graded attempt reads the progress again, and says a certificate it earned
//   a group exercise     its strip under the bar (ExerciseBar): the facilitator runs it, learners join and take part;
//                        ending it credits each who took part
// The bar is a small strip like the slate trail beside it, never over the notes: everything else is the canvas.
import React from 'react'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import CloseIcon from '@mui/icons-material/Close'
import { useNavigate } from '../../router'
import learnApi, { learnPath, rememberLearning } from '../../../api/client/learn'
import { useStageHold } from '../../../api/client/release-hold.mjs'
import { READ_DWELL_SECONDS, STEP_KIND_WORDS } from '../../../api/common/learn/course-model.mjs'
import { isLastSlide } from '../projects/courseModel.mjs'
import { isPresentOpen } from '../../jotai/atoms'
import CertificateToast from './CertificateToast'
import ExerciseBar from './ExerciseBar'
import CheckBar from './CheckBar'
import useLearnMode from './useLearnMode'

export const PRESENT_VIEW_EVENT = 'slatebox:present-view'

// useLearnMode lives in its own small module, so the canvas reads it without loading the bar (first load).
export { useLearnMode }

/**
 * `mode`: the page's own useLearnMode (the canvas reads it too, to take a check step's knowledge check); left out, the
 * bar reads it. `check`: the page's useComponentTaking, drawn under the bar on a check step.
 */
export default function LearnBar({ shareId, top = 12, mode = null, check = null, mayEdit = false }) {
  const history = useNavigate()
  const own = useLearnMode(mode ? null : shareId)
  const { projectId, linkKey, answer, setAnswer, place, leave } = mode ?? own
  const openPresent = useSetAtom(isPresentOpen)
  const stepId = place?.step.stepId
  useStageHold(place) // (a step somebody is reading or taking is never reloaded under them, as a course being played is not)
  const kind = place?.step.kind
  // the certificate this learner earned by the step just done (the server says issuedNow once)
  const [earned, setEarned] = React.useState(null)
  const seen = React.useCallback((event) => learnApi.markSeen({ projectId, stepId, event, ...(linkKey && { linkKey }) })
    .then((a) => {
      setAnswer((had) => (had ? { ...had, progress: a.progress } : had))
      if (a?.progress?.credential?.issuedNow) setEarned(a.progress.credential)
    }, () => {}), [projectId, stepId, linkKey])

  // Arriving at a step: it was opened; a lesson is still open READ_DWELL_SECONDS later; an overview plays its deck for a
  // learner (once the slate has settled: the presenter closes as a slate changes). Someone who can edit the course opens
  // Present themselves: theirs plans a deck with the agent when there is none, which spends agent requests.
  const learner = answer ? !answer.course.canEdit : false
  React.useEffect(() => {
    if (!stepId) return undefined
    seen('open')
    const timers = []
    if (kind === 'read') timers.push(setTimeout(() => seen('stay'), (READ_DWELL_SECONDS + 1) * 1000))
    if (kind === 'present' && learner) timers.push(setTimeout(() => openPresent(true), 800))
    return () => timers.forEach(clearTimeout)
  }, [stepId, shareId, learner])
  // A knowledge check graded on this step: the path's ticks are read again, and a certificate it earned is said.
  const graded = check?.attempt?.state === 'submitted' ? check.attempt : null
  React.useEffect(() => {
    if (!graded || !projectId) return
    if (graded.credential?.verifyUrl) setEarned(graded.credential)
    learnApi.progress({ projectId, ...(linkKey && { linkKey }) }).then((a) => setAnswer(a), () => {})
  }, [graded?.attemptId, projectId])
  // An overview's deck reaching its last slide (PresentSlate tells every slide it shows).
  React.useEffect(() => {
    if (kind !== 'present') return undefined
    let told = false
    const onView = (event) => {
      const { index, count, shareId: on } = event.detail || {}
      if (told || (on && on !== shareId) || !isLastSlide(index, count)) return
      told = true
      seen('lastSlide')
    }
    window.addEventListener(PRESENT_VIEW_EVENT, onView)
    return () => window.removeEventListener(PRESENT_VIEW_EVENT, onView)
  }, [kind, shareId, seen])

  // One line, 32 px high; with very large text it takes more, and the strip under it moves down with it.
  const [bar, setBar] = React.useState(null)
  const [high, setHigh] = React.useState(32)
  React.useLayoutEffect(() => {
    if (!bar) return undefined
    const measure = () => setHigh(bar.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const sized = new ResizeObserver(measure)
    sized.observe(bar)
    return () => sized.disconnect()
  }, [bar])

  if (!place) return earned ? <CertificateToast credential={earned} onClose={() => setEarned(null)} /> : null
  const go = (step) => {
    rememberLearning({ projectId, linkKey, stepId: step.stepId })
    history(learnPath(step.shareId, projectId) + (linkKey ? `&p=${encodeURIComponent(linkKey)}` : ''))
  }
  const done = answer?.progress?.steps?.find((s) => s.stepId === stepId)?.done
  const crumb = { fontSize: '0.8125rem', px: 1, minHeight: 28, flex: 'none', borderRadius: 1, color: '#1f2a37', whiteSpace: 'nowrap', '&:hover': { bgcolor: 'rgba(31,42,55,0.08)' }, '&:focus-visible': { outline: '2px solid #2d6cdf' } }
  return (
    <>
    <Box ref={setBar} component="nav" aria-label="Course" data-learn-bar={projectId} data-learn-step={stepId}
      sx={{ position: 'absolute', top, left: 12, zIndex: 6, minHeight: 32, boxSizing: 'border-box', display: 'flex', alignItems: 'flex-start', gap: 0.25, py: '1px', px: 0.5,
        bgcolor: 'rgba(255,255,255,0.96)', border: '1px solid rgba(45,108,223,0.35)', borderRadius: 1.5, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', maxWidth: 'calc(100% - 24px)' }}>
      {/* where there is no room for one line, Back and Next go to the next one together; the X stays at the top right */}
      <Box sx={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 0.25 }}>
        <ButtonBase component="a" href={`/projects/${projectId}?tab=course`} onClick={(e) => { e.preventDefault(); history(`/projects/${projectId}?tab=course${linkKey ? `&p=${encodeURIComponent(linkKey)}` : ''}`) }}
          sx={{ ...crumb, flex: '1 1 5rem', minWidth: 0, maxWidth: 'max-content', fontWeight: 600 }} title="The course path">
          {/* the title gives way first, and ends in "…" */}
          <Box component="span" data-learn-title="" sx={{ minWidth: 0, maxWidth: '11.5rem', overflow: 'hidden', textOverflow: 'ellipsis' }}>{answer.course.title}</Box>
        </ButtonBase>
        <Box component="span" aria-hidden="true" sx={{ color: '#6b7280', display: { xs: 'none', sm: 'inline' } }}>·</Box>
        <Box component="span" data-learn-place="" sx={{ fontSize: '0.8125rem', px: 1, flex: 'none', display: 'flex', alignItems: 'center', gap: 0.5, whiteSpace: 'nowrap' }}>
          {place.text}
          {/* no room for the kind of step on a phone: only a screen reader says it there */}
          <Box component="span" sx={{ color: '#6b7280', '@media (max-width: 599.95px)': { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)' } }}>{STEP_KIND_WORDS[kind]}</Box>
          {done && <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main' }} aria-label="Done" />}
        </Box>
        <Box sx={{ minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 0.25 }}>
          {place.prev && <ButtonBase aria-label={`Back: ${place.prev.title}`} title={place.prev.title} onClick={() => go(place.prev)} sx={crumb} data-learn-back="">‹ Back</ButtonBase>}
          {place.next && <ButtonBase aria-label={`Next: ${place.next.title}`} title={place.next.title} onClick={() => go(place.next)} sx={{ ...crumb, color: '#2d6cdf', fontWeight: 600 }} data-learn-next="">Next ›</ButtonBase>}
          {/* Opened as a learner sees it: whoever may edit the slate opens it whole, outside the course. */}
          {mayEdit && <ButtonBase onClick={() => { rememberLearning(null); window.location.assign(`/canvas/${shareId}${linkKey ? `?p=${encodeURIComponent(linkKey)}` : ''}`) }} sx={{ ...crumb, color: '#2d6cdf' }} data-learn-edit="">Edit slate</ButtonBase>}
        </Box>
      </Box>
      <ButtonBase aria-label="Leave the course" title="Leave the course" onClick={leave} sx={{ ...crumb, px: 0.5 }}><CloseIcon sx={{ fontSize: 16 }} /></ButtonBase>
      <CertificateToast credential={earned} title={answer.course.title} onClose={() => setEarned(null)} />
    </Box>
    {kind === 'check' && <CheckBar check={check} top={top + high + 8} />}
    {kind === 'exercise' && (
      <ExerciseBar projectId={projectId} stepId={stepId} shareId={shareId} linkKey={linkKey} canRun={answer.course.canEdit} top={top + high + 8}
        onCredited={() => seen('open')} />
    )}
    </>
  )
}
