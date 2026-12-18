// Taking a library course (/library/<slug>/play): a course IS a slate. Opening it enrolls the person (a visitor
// becomes a guest first; their progress comes with them when they sign up): no copy of the course is made, its slates
// stay read-only, and answers go to their own records. The course's real slates play in the core presenter's learn
// mode under the course bar (CourseSlatePlayer). ?step=<id> opens a stop (the course page's path links here);
// otherwise they pick up where they left off, on any device. The address names the stop the learner is on.
// ?recall=<day> plays the quick recall due now (recall.mjs: the course's own check stops again, on the same slate);
// one not due plays the course as usual. ?run=quick plays the quick run (course-quick.mjs quickTour: the opening, a few
// core exhibits and badge checks on the same slate, ending on the finale; its progress is the course's own). Nobody is asked to sign in before the course starts (owner 2026-12-10): a guest
// is asked just before their first badge check (course-start.mjs checkAsk, drawn by CourseSlatePlayer).
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useLocation, useNavigate, useParams } from '../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import learnApi from '../../api/client/learn'
import { settleKeptCourseAnswers } from '../../api/client/leaveSave'
import { coursePlayable } from '../../api/common/learn/course-play.mjs'
import { accountKind } from '../../api/common/account-kind.mjs'
import { guestChoiceKey, startAsk } from '../../api/common/learn/course-start.mjs'
import { QUICK_WORDS, asksQuick, stopUrl } from '../../api/common/learn/course-quick.mjs'
import CourseSlatePlayer from '../components/learn/CourseSlatePlayer'
import CertificateToast from '../components/learn/CertificateToast'
import CourseUpdatedNote from '../components/learn/CourseUpdatedNote'
import { PlayLoading } from '../components/SlateLoading'
import { PLAY_BG, PLAY_INK } from '../components/library/playLoading.mjs'
import readLibraryItem from '../components/library/libraryItemRead'
import CoursePoster from '../components/learn/CoursePoster'
import reportLibraryDemand from '../components/library/libraryDemand'
import { markPageDrawn } from '../../api/client/page-drawn.mjs'
import { courseShellUp, whenPageDrawn } from '../../api/client/course-shell.mjs'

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
  const [quick] = useState(() => asksQuick(location.search))
  // the course's title on its poster while the learner is enrolled (the item /play read already: one shared read)
  const [poster, setPoster] = useState(null)
  // a course served with its first stop (server/first-load/course-shell.mjs) keeps that stop up instead: no poster, so
  // no read (134 KB of the item, for a poster that never shows); library demand's play comes from the enrollment
  const [shell] = useState(() => courseShellUp())
  useEffect(() => {
    if (shell) return undefined
    let gone = false
    readLibraryItem(slug).then((answer) => { if (!gone && answer?.item?.title) setPoster(answer.item) }, () => {})
    return () => { gone = true }
  }, [slug, shell])
  // a visitor or a guest plays the lessons first and is asked to sign in just before the first badge check
  // (course-start.mjs checkAsk); continuing as a guest is remembered for this course in this browser
  const account = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  const [chose, setChose] = useState(() => { try { return window.localStorage.getItem(guestChoiceKey(slug)) === '1' } catch { return false } })
  const asGuest = useCallback(() => {
    try { window.localStorage.setItem(guestChoiceKey(slug), '1') } catch { /* asked again next time */ }
    setChose(true)
  }, [slug])
  // once the course starts it stays started: a visitor becoming a guest as they enroll passes through 'loading', which
  // must not cancel the enrollment it is part of
  const [started, setStarted] = useState(false)
  const decision = started ? 'play' : startAsk({ account })
  useEffect(() => { if (decision === 'play' && !started) setStarted(true) }, [decision, started])

  useEffect(() => {
    if (decision !== 'play') return undefined
    let gone = false
    setFailure(null)
    ;(async () => {
      // the run this opening plays is kept on the enrollment (enrollments.mjs runFields: quick, then full: true if they go
      // on); a quick recall plays neither and says none
      const run = recallDay ? {} : { run: quick ? 'quick' : 'full' }
      // a course answer this tab sent while the connection was down, the page gone before it was answered (a reload),
      // is in before the course is read: the read is what the player draws, once (leaveSave.js)
      await settleKeptCourseAnswers()
      if (gone) return
      let taken = await learnApi.player.enroll({ itemId: slug, ...run })
      // an enrollment on a version from before its slates moves to the latest (its place comes along)
      if (coursePlayable(taken) === 'latest') taken = await learnApi.player.enroll({ itemId: slug, latest: true, ...run })
      if (gone) return
      if (coursePlayable(taken) !== 'play') { setFailure(UNAVAILABLE); return }
      setUpdated(Boolean(taken.updatedFrom))
      setState(taken)
      // the player started (library demand's play, once per item in a tab): /play reads no item under the shell, so it is
      // said here, once the course has drawn its first stop
      if (shell) whenPageDrawn().then(() => { if (!gone) reportLibraryDemand('play', taken.item) })
      document.title = `${taken.item.title} · Slatebox Learn`
    })().catch((err) => {
      if (!gone) setFailure(err?.error === 'not_found' ? 'This course isn’t in the library. It may have been taken down.' : (err?.reason || UNAVAILABLE))
    })
    return () => { gone = true }
  }, [slug, decision === 'play'])

  // the address names the stop the learner is on (Back and reload come back to it)
  const onPlace = useCallback((stop) => {
    const to = stopUrl(window.location.pathname, window.location.search, stop?.id)
    if (to) window.history.replaceState(window.history.state, '', to)
  }, [])
  const onClose = useCallback(() => navigate(`/library/${state?.item?.slug || slug}`), [navigate, state?.item?.slug, slug])
  // the server's first stop gives way to the reason the course did not open (page-drawn.mjs)
  useEffect(() => { if (failure) markPageDrawn() }, [failure])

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
    // the Slatebox mark waits on until the course slate has drawn its first stop (CourseSlatePlayer keeps it up)
    return courseShellUp() ? null : (
      <>
        <PlayLoading label="Loading course" bg={PLAY_BG} ink={PLAY_INK} />
        {poster && <CoursePoster title={poster.title} summary={poster.summary || ''} kicker={quick ? QUICK_WORDS.title : undefined} bg={PLAY_BG} ink={PLAY_INK} />}
      </>
    )
  }
  const recall = recallDay && state.recall?.due?.day === recallDay ? state.recall.due : null
  return (
    <>
      <CourseSlatePlayer state={state} asked={recall ? null : asked} recall={recall} quick={!recall && quick} onClose={onClose} onEarned={setEarned} onPlace={onPlace} account={account} choseGuest={chose} onGuest={asGuest} />
      {earned && <CertificateToast credential={earned} title={state.item.title} onClose={() => setEarned(null)} />}
      <CourseUpdatedNote open={updated} onClose={() => setUpdated(false)} />
    </>
  )
}
