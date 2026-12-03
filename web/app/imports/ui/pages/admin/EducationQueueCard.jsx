// Admin tools › Education: how many school requests wait for a person to look, and the way to
// Admin › Education (/admin/education). Slatebox Cloud only.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { AccountSection, FinePrint } from '../../common/AccountLayout'
import { EDUCATION_METHODS } from '../../../api/education/methods.mjs'

export default function EducationQueueCard() {
  const [waiting, setWaiting] = React.useState(null)
  React.useEffect(() => {
    let live = true
    Meteor.callAsync(EDUCATION_METHODS.adminQueue).then((rows) => { if (live) setWaiting(rows.length) }, () => { if (live) setWaiting(null) })
    return () => { live = false }
  }, [])
  return (
    <AccountSection title="Education" data-testid="admin-education-card">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
        <Typography>{waiting === null ? 'Teachers and staff whose school needs a person to check it.' : `${waiting} waiting for review.`}</Typography>
        <Button variant="contained" component={RouterLink} to="/admin/education">Open Education</Button>
      </Box>
      <FinePrint>Approving a school adds it and sends the person their link. Nothing is granted until they confirm it.</FinePrint>
    </AccountSection>
  )
}
