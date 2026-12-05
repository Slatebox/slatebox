// Taking a library course (/library/<slug>/play): a course IS a slate. Opening it enrolls the person (a visitor
// becomes a guest first; their progress comes with them when they sign up): no copy of the course is made, its slates
// stay read-only, and answers go to their own records. The course's real slates play in the core presenter's learn
// mode under the course bar (CourseSlatePlayer). ?step=<id> opens a stop (the course page's path links here);
// otherwise they pick up where they left off, on any device. The address names the stop the learner is on.
// ?recall=<day> plays the quick recall due now (recall.mjs: the course's own check stops again, on the same slate);
// one not due plays the course as usual.
import React, { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from '../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Snackbar from '@mui/material/Snackbar'
import learnApi from '../../api/client/learn'
import { coursePlayable } from '../../api/common/learn/course-play.mjs'
import CourseSlatePlayer from '../components/learn/CourseSlatePlayer'
import CertificateToast from '../components/learn/CertificateToast'

const UNAVAILABLE = 'This course can’t be opened just now. Try again in a moment.'

export default function CoursePlayer() {
  const { slug } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [state, setState] = useState(null)
  const [failure, setFailure] = useState(null)
  const [earned, setEarned] = useState(null)
  // the server moved this enrollment to a newer version of the course (learn.enroll updatedFrom): said once
  const [updated, setUpdated] = useState(false)
  const [asked] = useState(() => new URLSearchParams(location.search).get('step'))
  const [recallDay] = useState(() => Number(new URLSearchParams(location.search).get('recall')) || null)

  useEffect(() => {
    let gone = false
    setFailure(null)
    ;(async () => {
      let taken = await learnApi.player.enroll({ itemId: slug })
      // an enrollment on a version from before its slates moves to the latest (its place comes along)
      if (coursePlayable(taken) === 'latest') taken = await learnApi.player.enroll({ itemId: slug, latest: true })
      if (gone) return
      if (coursePlayable(taken) !== 'play') { setFailure(UNAVAILABLE); return }
      setUpdated(Boolean(taken.updatedFrom))
      setState(taken)
      document.title = `${taken.item.title} · Slatebox Learn`
    })().catch((err) => {
      if (!gone) setFailure(err?.error === 'not_found' ? 'This course isn’t in the library. It may have been taken down.' : (err?.reason || UNAVAILABLE))
    })
    return () => { gone = true }
  }, [slug])

  // the address names the stop the learner is on (Back and reload come back to it)
  const onPlace = useCallback((stop) => {
    if (!stop?.id) return
    const params = new URLSearchParams(window.location.search)
    if (params.get('step') === stop.id) return
    params.set('step', stop.id)
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}`)
  }, [])
  const onClose = useCallback(() => navigate(`/library/${state?.item?.slug || slug}`), [navigate, state?.item?.slug, slug])

  if (failure) {
    return (
      <Box sx={{ maxWidth: 560, mx: 'auto', mt: '18vh', px: 3, display: 'grid', gap: 2 }}>
        <Typography variant="h4" component="h1">The course didn’t open</Typography>
        <Typography>{failure}</Typography>
        <Button variant="contained" onClick={() => navigate(`/library/${slug}`)} sx={{ justifySelf: 'start' }}>Back to the course page</Button>
      </Box>
    )
  }
  if (!state) {
    return <Box sx={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', bgcolor: '#15110e', color: '#f6efe3' }} role="status" aria-label="Opening the course"><CircularProgress color="inherit" /></Box>
  }
  const recall = recallDay && state.recall?.due?.day === recallDay ? state.recall.due : null
  return (
    <>
      <CourseSlatePlayer state={state} asked={recall ? null : asked} recall={recall} onClose={onClose} onEarned={setEarned} onPlace={onPlace} />
      {earned && <CertificateToast credential={earned} title={state.item.title} onClose={() => setEarned(null)} />}
      <Snackbar open={updated} autoHideDuration={8000} onClose={() => setUpdated(false)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        message="This course was updated since you started. Your place came along." />
    </>
  )
}
