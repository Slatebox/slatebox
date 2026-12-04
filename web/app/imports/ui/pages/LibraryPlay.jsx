// Play on a library item (/library/<slug>/play): a course plays as the course slate it is, in the presenter's learn
// mode (CoursePlayer: opening it enrolls); any other item's presentation plays as a published presentation does
// (Present). One address, so the gallery, the course page, Continue and the course mails all link the same way. The
// item is read first (library.get, signed out too), so watching a presentation never makes anyone a guest.
import React, { Suspense, lazy, useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import { useParams } from '../router'
import libraryApi from '../../api/client/library'

const CoursePlayer = lazy(() => import('./CoursePlayer'))
const Present = lazy(() => import('./Present'))

const opening = <Box sx={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', bgcolor: '#15110e', color: '#f6efe3' }} role="status" aria-label="Opening"><CircularProgress color="inherit" /></Box>

export default function LibraryPlay() {
  const { slug } = useParams()
  const [kind, setKind] = useState(null)
  useEffect(() => {
    let gone = false
    setKind(null)
    libraryApi.get({ itemId: slug }).then(
      (answer) => { if (!gone) setKind(answer?.item?.kind === 'course' ? 'course' : 'other') },
      // not readable here: Present says so as it says it for any presentation
      () => { if (!gone) setKind('other') },
    )
    return () => { gone = true }
  }, [slug])
  if (!kind) return opening
  return <Suspense fallback={opening}>{kind === 'course' ? <CoursePlayer /> : <Present />}</Suspense>
}
