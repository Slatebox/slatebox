// Taking a library course (/library/<slug>/play): the guided course player. Opening it enrolls the person (a visitor
// becomes a guest first; their progress comes with them when they sign up): no copy of the course is made, its slates
// stay read-only, and answers go to their own records. ?step=<id> opens a step (the course page's path links here);
// otherwise they pick up where they left off. Each step opened or left is told to the server, which times it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from '../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import learnApi from '../../api/client/learn'
import libraryApi from '../../api/client/library'
import { resumeIndex } from '../../api/common/learn/course-script.mjs'
import LibraryStill from '../components/library/gallery/LibraryStill'
import CoursePlayerView from '../components/learn/player/CoursePlayerView'
import CertificateToast from '../components/learn/CertificateToast'
import usePhoneView from '../common/usePhoneView'

const boardOf = (slate) => slate?.creative?.model?.workshop || null

export default function CoursePlayer() {
  const { slug } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const phone = usePhoneView()
  const [state, setState] = useState(null)
  const [content, setContent] = useState(null)
  const [failure, setFailure] = useState(null)
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [earned, setEarned] = useState(null)
  const opened = useRef(null)

  useEffect(() => {
    let gone = false
    setFailure(null)
    Promise.all([learnApi.player.enroll({ itemId: slug }), libraryApi.get({ itemId: slug })]).then(([taken, lib]) => {
      if (gone) return
      setState(taken)
      setContent(lib.version?.content || null)
      const asked = new URLSearchParams(location.search).get('step')
      // a course slate's stop (an era frame, the overview) resumes here at the script step it stands for
      setIndex(resumeIndex(taken.script, asked || taken.enrollment.atStep || taken.enrollment.at))
      document.title = `${taken.item.title} · Slatebox Learn`
    }, (err) => {
      if (!gone) setFailure(err?.error === 'not_found' ? 'This course isn’t in the library. It may have been taken down.' : (err?.reason || 'This course could not be opened. Try again in a moment.'))
    })
    return () => { gone = true }
  }, [slug])

  const script = state?.script
  const step = script?.steps?.[index]

  // the step opened: the server times it and keeps it as where to resume; the address names it (Back and reload work)
  useEffect(() => {
    if (!step || opened.current === step.id) return
    opened.current = step.id
    const params = new URLSearchParams(location.search)
    if (params.get('step') !== step.id) {
      params.set('step', step.id)
      navigate({ search: '?' + params.toString() }, { replace: true })
    }
    learnApi.player.step({ itemId: state.item.id, stepId: step.id, event: 'open' }).then((out) => {
      setState((had) => (had ? { ...had, progress: out.progress, enrollment: { ...had.enrollment, at: step.id, seen: [...new Set([...(had.enrollment.seen || []), step.id])] } } : had))
      if (out.progress?.credential?.issuedNow) setEarned(out.progress.credential)
    }, () => {})
  }, [step?.id])

  // leaving the page (closed, another address) stops the clock on the step
  useEffect(() => {
    if (!state) return undefined
    const leave = () => { if (opened.current) learnApi.player.step({ itemId: state.item.id, stepId: opened.current, event: 'leave' }).catch(() => {}) }
    window.addEventListener('pagehide', leave)
    return () => { window.removeEventListener('pagehide', leave); leave() }
  }, [state?.item?.id])

  const onAnswer = useCallback(async (s, answer) => {
    setBusy(true)
    setNotice(null)
    try {
      const out = await learnApi.player.respond({ itemId: state.item.id, stepId: s.id, answer })
      setState((had) => ({
        ...had,
        answers: { ...had.answers, [out.interactionId]: { stepId: s.id, kind: out.kind, answer: s.kind === 'eraCheck' ? null : answer, correct: out.correct, reveal: out.reveal, explain: out.explain, score: out.score, max: out.max, percent: out.percent, perQuestion: out.perQuestion } },
        ...(out.progress && { progress: out.progress }),
      }))
      if (out.progress?.credential?.issuedNow) setEarned(out.progress.credential)
    } catch (err) {
      setNotice(err?.reason || 'That answer did not go through. Try again.')
    } finally {
      setBusy(false)
    }
  }, [state?.item?.id])

  const boards = useMemo(() => Object.fromEntries(Object.entries(content?.steps || {}).map(([stepId, own]) => [stepId, boardOf(own.slate)]).filter(([, board]) => board?.quiz)), [content])
  const slates = useMemo(() => Object.fromEntries(Object.entries(content?.steps || {}).map(([stepId, own]) => [stepId, own.slate]).filter(([, slate]) => slate)), [content])

  if (failure) {
    return (
      <Box sx={{ maxWidth: 560, mx: 'auto', mt: '18vh', px: 3, display: 'grid', gap: 2 }}>
        <Typography variant="h4" component="h1">The course didn’t open</Typography>
        <Typography>{failure}</Typography>
        <Button variant="contained" onClick={() => navigate(`/library/${slug}`)} sx={{ justifySelf: 'start' }}>Back to the course page</Button>
      </Box>
    )
  }
  if (!state || !step) {
    return <Box sx={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', bgcolor: '#15110e', color: '#f6efe3' }} role="status" aria-label="Opening the course"><CircularProgress color="inherit" /></Box>
  }
  return (
    <>
      <CoursePlayerView
        script={script} title={state.item.title} course={state.course} progress={state.progress} answers={state.answers} index={index} seen={state.enrollment.seen || []}
        onGo={(i) => setIndex(Math.max(0, Math.min(script.steps.length - 1, i)))} onAnswer={onAnswer} busy={busy} boards={boards} slates={slates} Still={LibraryStill}
        phone={phone} error={notice} onClose={() => navigate(`/library/${state.item.slug}`)}
      />
      {earned && <CertificateToast credential={earned} title={state.item.title} onClose={() => setEarned(null)} />}
    </>
  )
}
