// Play on a library item (/library/<slug>/play): a course plays as the course slate it is, in the presenter's learn
// mode (CoursePlayer: opening it enrolls); any other item's presentation plays as a published presentation does
// (Present). One address, so the gallery, the course page, Continue and the course mails all link the same way. The
// item is read first (library.get, signed out too), so watching a presentation never makes anyone a guest.
// Until the first step is drawn the Slatebox tile mark waits on the player's ground (PlayLoading): here while the item
// is read and its player's chunk loads, then in the player itself. Both players' chunks are fetched with the read, not
// after it, and a presentation's player takes this read's answer (libraryItemRead) instead of reading the item again.
import React, { Suspense, lazy, useEffect, useState } from 'react'
import { useParams } from '../router'
import readLibraryItem from '../components/library/libraryItemRead'
import reportLibraryDemand from '../components/library/libraryDemand'
import { PlayLoading } from '../components/SlateLoading'
import { PLAY_BG, PLAY_INK, loadingLabel } from '../components/library/playLoading.mjs'

const loadCoursePlayer = () => import('./CoursePlayer')
const loadPresent = () => import('./Present')
const CoursePlayer = lazy(loadCoursePlayer)
const Present = lazy(loadPresent)

const opening = (label) => <PlayLoading label={label} bg={PLAY_BG} ink={PLAY_INK} />

export default function LibraryPlay() {
  const { slug } = useParams()
  const [kind, setKind] = useState(null)
  const [label, setLabel] = useState('Loading')
  useEffect(() => {
    let gone = false
    setKind(null)
    // the players' chunks come with the read (a failed fetch is tried again by lazy())
    loadCoursePlayer().catch(() => {})
    loadPresent().catch(() => {})
    readLibraryItem(slug).then(
      (answer) => {
        if (gone) return
        setLabel(loadingLabel(answer?.item))
        setKind(answer?.item?.kind === 'course' ? 'course' : 'other')
        // the player started: library demand's play (once per item in a tab)
        if (answer?.item) reportLibraryDemand('play', answer.item)
      },
      // not readable here: Present says so as it says it for any presentation
      () => { if (!gone) setKind('other') },
    )
    return () => { gone = true }
  }, [slug])
  if (!kind) return opening(label)
  return <Suspense fallback={opening(label)}>{kind === 'course' ? <CoursePlayer /> : <Present />}</Suspense>
}
