// Play on a library item (/library/<slug>/play): a course plays as the course slate it is, in the presenter's learn
// mode (CoursePlayer: opening it enrolls); any other item's presentation plays as a published presentation does
// (Present). One address, so the gallery, the course page, Continue and the course mails all link the same way. The
// item is read first (library.get, signed out too), so watching a presentation never makes anyone a guest.
// Until the first step is drawn the Slatebox tile mark waits on the player's ground (PlayLoading): here while the item
// is read and its player's chunk loads, then in the player itself. Both players' chunks are fetched with the read, not
// after it, and a presentation's player takes this read's answer (libraryItemRead) instead of reading the item again.
// A course served with its first stop in the HTML (server/first-load/course-shell.mjs) is known to be a course before
// any read: only the course player's chunk is fetched (evaluated in slices, sliced-import-meteor.js), never the
// presentation player's, and nothing is drawn over the server's stop while it stays up (course-shell.mjs courseShellUp).
// The item is not read at all then (the course player reports library demand's play), and the course slate the shell
// names is read at once, in pieces, while the player's chunk loads (course-shell.mjs readCourseSlateAhead).
import React, { Suspense, lazy, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useParams } from '../router'
import readLibraryItem from '../components/library/libraryItemRead'
import reportLibraryDemand from '../components/library/libraryDemand'
import { PlayLoading } from '../components/SlateLoading'
import { PLAY_BG, PLAY_INK, loadingLabel } from '../components/library/playLoading.mjs'
import { slicedImport } from '../../api/client/sliced-import-meteor'
import { hasCourseShell } from '../../api/client/page-drawn.mjs'
import { courseShellSlate, courseShellUp, readCourseSlateAhead, readCourseSlatePieces } from '../../api/client/course-shell.mjs'

// one load for the warm-up and the lazy page (a failed fetch is tried again)
let coursePlayerLoad = null
// (`module` is Meteor's, per file; a test that runs this file outside Meteor has none, and slicedImport then just imports)
const loadCoursePlayer = () => (coursePlayerLoad ??= slicedImport(typeof module === 'undefined' ? null : module, './CoursePlayer', () => import('./CoursePlayer')).catch((error) => { coursePlayerLoad = null; throw error }))
const loadPresent = () => import('./Present')
const CoursePlayer = lazy(loadCoursePlayer)
const Present = lazy(loadPresent)

// (the server's first stop stays the page until the course player has drawn its own: nothing over it)
const opening = (label) => (courseShellUp() ? null : <PlayLoading label={label} bg={PLAY_BG} ink={PLAY_INK} />)

export default function LibraryPlay() {
  const { slug } = useParams()
  // a course served with its first stop starts its player at once: the item's read (134 KB) is not waited for
  const [first] = useState(() => ({ slug, shell: courseShellUp() }))
  const shellCourse = first.shell && first.slug === slug
  const [kind, setKind] = useState(shellCourse ? 'course' : null)
  const [label, setLabel] = useState('Loading')
  useEffect(() => {
    let gone = false
    setKind(shellCourse ? 'course' : null)
    // the players' chunks come with the read (a failed fetch is tried again by lazy()); a course's shell says it is one
    loadCoursePlayer().catch(() => {})
    // and names the course slate it opens on: read now, while the player's chunk loads and the visitor enrolls (a
    // course slate is open to anyone with its address: presentations.stepSlate, course-publish.mjs)
    if (shellCourse) readCourseSlateAhead(courseShellSlate(), (shareId) => readCourseSlatePieces((input) => Meteor.callAsync('presentations.stepSlate', input), shareId))
    if (!hasCourseShell()) loadPresent().catch(() => {})
    const read = () => readLibraryItem(slug).then(
      (answer) => {
        if (gone) return
        setLabel(loadingLabel(answer?.item))
        setKind(answer?.item?.kind === 'course' ? 'course' : 'other')
        // the player started: library demand's play (once per item in a tab)
        if (answer?.item) reportLibraryDemand('play', answer.item)
      },
      // not readable here: Present says so as it says it for any presentation
      () => { if (!gone && !shellCourse) setKind('other') },
    )
    // with the shell up, nothing is read: the shell said it is a course, and the course player reports library demand's
    // play from its enrollment (the item's read was 134 KB a course page never drew)
    if (!shellCourse) read()
    return () => { gone = true }
  }, [slug, shellCourse])
  if (!kind) return opening(label)
  return <Suspense fallback={opening(label)}>{kind === 'course' ? <CoursePlayer /> : <Present />}</Suspense>
}
