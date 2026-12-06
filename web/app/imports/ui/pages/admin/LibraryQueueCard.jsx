// Admin tools › Library: what waits in /admin/library across every kind: smart components, slates, recipes and
// integrations sent for review, and courses, presentations and infographics published at once (link only in review,
// reported or hidden, and new ones not indexed yet).
import React from 'react'
import { Link as RouterLink } from '../../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import libraryApi from '../../../api/client/library'
import { AccountSection, FinePrint } from '../../common/AccountLayout'
import { QUEUE_CARD_FINE, QUEUE_CARD_STATES, queueCardLine } from '../../components/library/libraryCopy.mjs'

export default function LibraryQueueCard() {
  const [counts, setCounts] = React.useState(null)
  React.useEffect(() => {
    let live = true
    Promise.all(QUEUE_CARD_STATES.map((status) => libraryApi.review.queue({ status }).then((answer) => [status, answer.total])))
      .then((rows) => { if (live) setCounts(Object.fromEntries(rows)) }, () => { if (live) setCounts(null) })
    return () => { live = false }
  }, [])
  return (
    <AccountSection title="Library" data-testid="admin-library-card">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
        <Typography>{queueCardLine(counts)}</Typography>
        <Button variant="contained" component={RouterLink} to="/admin/library">Open the review queue</Button>
      </Box>
      <FinePrint>{QUEUE_CARD_FINE}</FinePrint>
    </AccountSection>
  )
}
