// /education/verify: where the link to a school email lands (server/education/mail.mjs), and where
// slatebox.com/education sends a teacher to start. With ?token= it asks the one confirmation and
// finishes; without one it starts at Profile › Education. Signed out, it asks to sign in first (or to make an
// account) and comes back here. Confirmed, it offers a teacher's three starts (EducatorStart.jsx): a live poll, a
// lesson slate, a course.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink, Navigate, useSearchParams } from '../router'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import { AccountActions, AccountPanel, AccountSection, FinePrint, SPACE } from '../common/AccountLayout'
import { EDUCATION_METHODS, EDUCATION_WORDS as W } from '../../api/education/methods.mjs'
import { EducatorStarts } from './EducatorStart'

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : '')

export default function EducationVerify() {
  const [params] = useSearchParams()
  const token = params.get('token')
  const { userId, loggingIn, guest } = useTracker(() => ({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), guest: Meteor.user()?.isAnonymous === true }))
  const [attest, setAttest] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [answer, setAnswer] = React.useState(null)

  if (loggingIn) return null
  if (!userId || guest) {
    return (
      <AppPage title={W.confirmTitle}>
        <AccountPanel>
          <AccountSection>
            <Typography>{W.lead}</Typography>
            <AccountActions>
              <Button variant="contained" color="secondary" component={RouterLink} to={`/login?education=${token || 1}`}>Sign in</Button>
              <Button variant="outlined" component={RouterLink} to={`/signup?education=${token || 1}`}>Make a free account</Button>
            </AccountActions>
            <FinePrint>{W.students}</FinePrint>
          </AccountSection>
        </AccountPanel>
      </AppPage>
    )
  }
  if (!token) return <Navigate to="/profile?tab=education" replace />

  const confirm = async () => {
    setBusy(true)
    try {
      const status = await Meteor.callAsync(EDUCATION_METHODS.confirm, { token, attest })
      setAnswer({ ok: true, text: W.verified(day(status?.renewsBy)) })
    } catch (error) {
      setAnswer({ ok: false, text: error.reason || error.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppPage title={W.confirmTitle}>
      <AccountPanel data-education-verify="">
        <AccountSection>
          {answer?.ok ? (
            <>
              <Alert severity="success" data-education-verified="">{answer.text}</Alert>
              <Typography component="h2" sx={{ fontWeight: 800, fontSize: { xs: 20, sm: 24 }, mt: SPACE.block, mb: SPACE.tight }}>Start teaching</Typography>
              <EducatorStarts />
              <AccountActions>
                <Button variant="text" component={RouterLink} to="/profile?tab=education">See my account</Button>
              </AccountActions>
            </>
          ) : (
            <>
              <Typography>{W.lead}</Typography>
              <FormControlLabel
                sx={{ mt: SPACE.tight }}
                control={<Checkbox checked={attest} onChange={(e) => setAttest(e.target.checked)} color="secondary" data-education-attest="" />}
                label={W.attest}
              />
              <AccountActions>
                <Button variant="contained" color="secondary" disabled={!attest || busy} onClick={confirm} data-education-confirm="">{W.confirm}</Button>
                <Button variant="text" component={RouterLink} to="/profile?tab=education">{W.notRecognized}</Button>
              </AccountActions>
              {answer && <Alert severity="error" sx={{ mt: SPACE.tight }} role="status">{answer.text}</Alert>}
              <FinePrint>{W.students}</FinePrint>
            </>
          )}
        </AccountSection>
      </AccountPanel>
    </AppPage>
  )
}
