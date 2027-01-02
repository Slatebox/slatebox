import React, { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import BadgesEarned from './BadgesEarned'
import coursesApi from '../../../../api/client/courses'
import { Link } from '../../../router'

/** The person's own badges, where they are kept: Profile (which says so when there is none yet) and My courses. */
export default function EarnedBadges({ empty = false }) {
  const [badges, setBadges] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    coursesApi.shelves().then((home) => { if (live) setBadges(home?.badges || []) }, () => { if (live) setFailed(true) })
    return () => { live = false }
  }, [])
  if (badges?.length) return <BadgesEarned badges={badges} />
  if (!empty) return null
  if (failed) return <Alert severity="info" variant="outlined">Your badges could not be loaded. Try again shortly.</Alert>
  if (!badges) return <Typography role="status" color="text.secondary">Loading your badges.</Typography>
  return (
    <div data-badges-empty="">
      <Typography color="text.secondary" sx={{ mb: 2 }}>No badges yet. Finish a course and its badge is kept here.</Typography>
      <Button component={Link} to="/courses/mine" variant="outlined">My courses</Button>
    </div>
  )
}
