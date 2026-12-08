// Taking a library course (/library/<slug>/play): a course IS a slate. Opening it enrolls the person (a visitor
// becomes a guest first; their progress comes with them when they sign up): no copy of the course is made, its slates
// stay read-only, and answers go to their own records. The course's real slates play in the core presenter's learn
// mode under the course bar (CourseSlatePlayer). ?step=<id> opens a stop (the course page's path links here);
// otherwise they pick up where they left off, on any device. The address names the stop the learner is on.
// ?recall=<day> plays the quick recall due now (recall.mjs: the course's own check stops again, on the same slate);
// one not due plays the course as usual.
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useLocation, useNavigate, useParams } from '../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import learnApi from '../../api/client/learn'
import { coursePlayable, courseSignupPath } from '../../api/common/learn/course-play.mjs'
import { accountKind } from '../../api/common/account-kind.mjs'
import { courseSignInPath, guestChoiceKey, startAsk } from '../../api/common/learn/course-start.mjs'
import GuestStartAsk from '../components/learn/GuestStartAsk'
import CourseSlatePlayer from '../components/learn/CourseSlatePlayer'
import CertificateToast from '../components/learn/CertificateToast'
import CourseUpdatedNote from '../components/learn/CourseUpdatedNote'
import { PlayLoading } from '../components/SlateLoading'
import { PLAY_BG, PLAY_INK } from '../components/library/playLoading.mjs'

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
  // a visitor or a guest is asked to sign in first, so the certificate counts (course-start.mjs); continuing as a guest
  // is remembered for this course in this browser
  const account = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  const [chose, setChose] = useState(() => { try { return window.localStorage.getItem(guestChoiceKey(slug)) === '1' } catch { return false } })
  const decision = startAsk({ account, chose })
  const asGuest = useCallback(() => {
    try { window.localStorage.setItem(guestChoiceKey(slug), '1') } catch { /* asked again next time */ }
    setChose(true)
  }, [slug])

  useEffect(() => {
    if (decision !== 'play') return undefined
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
  }, [slug, decision === 'play'])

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
  if (decision === 'ask' && !state) {
    return <GuestStartAsk title={slug.replace(/-/g, ' ')} signInTo={courseSignInPath(slug, asked)} createTo={courseSignupPath(slug, asked)} onGuest={asGuest} bg={PLAY_BG} ink={PLAY_INK} />
  }
  if (!state) {
    // the Slatebox mark waits on until the course slate has drawn its first stop (CourseSlatePlayer keeps it up)
    return <PlayLoading label="Loading course" bg={PLAY_BG} ink={PLAY_INK} />
  }
  const recall = recallDay && state.recall?.due?.day === recallDay ? state.recall.due : null
  return (
    <>
      <CourseSlatePlayer state={state} asked={recall ? null : asked} recall={recall} onClose={onClose} onEarned={setEarned} onPlace={onPlace} />
      {earned && <CertificateToast credential={earned} title={state.item.title} onClose={() => setEarned(null)} />}
      <CourseUpdatedNote open={updated} onClose={() => setUpdated(false)} />
    </>
  )
}
