// Profile › Education (/profile?tab=education): free Slatebox Pro for teachers and staff. The
// person's status, and the three ways to verify: a link to their school email, their school Google
// or Microsoft sign-in, or "My school isn't recognized" for a person at Slatebox to check. Every
// way asks the same confirmation. The server decides everything (server/education/meteor.js).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { AccountActions, AccountPanel, AccountSection, FinePrint, SPACE } from '../../common/AccountLayout'
import { EDUCATION_METHODS, EDUCATION_WORDS as W } from '../../../api/education/methods.mjs'
import { STAFF_WORDS } from '../../../api/education/staff-mode.mjs'

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : '')
const field = { maxWidth: 480 }

function statusLine(status) {
  if (!status) return null
  if (status.active && status.inGrace) return { severity: 'warning', text: W.grace(day(status.renewsBy)) }
  if (status.active) return { severity: 'success', text: W.verified(day(status.renewsBy)) }
  if (status.inReview || status.status === 'review') return { severity: 'info', text: W.review }
  if (status.status === 'pending') return { severity: 'info', text: W.pending }
  if (status.status === 'denied') return { severity: 'warning', text: W.denied }
  if (status.status === 'revoked') return { severity: 'warning', text: W.revoked }
  if (status.status === 'lapsed') return { severity: 'warning', text: W.lapsed }
  return null
}

export default function EducationPane() {
  const [status, setStatus] = React.useState(null)
  const [email, setEmail] = React.useState('')
  const [attest, setAttest] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [answer, setAnswer] = React.useState(null)
  const [asking, setAsking] = React.useState(false)
  const [school, setSchool] = React.useState({ schoolName: '', website: '', country: '', track: '', role: 'teacher' })

  const load = React.useCallback(() => Meteor.callAsync(EDUCATION_METHODS.status).then(setStatus, () => setStatus({ here: false })), [])
  React.useEffect(() => { load() }, [load])

  const run = async (method, input) => {
    setBusy(true)
    setAnswer(null)
    try {
      const out = await Meteor.callAsync(method, input)
      setAnswer({ severity: 'success', text: out?.message || W.verified(day(out?.renewsBy)) })
      if (method === EDUCATION_METHODS.request) setAsking(false)
      await load()
    } catch (error) {
      setAnswer({ severity: 'error', text: error.reason || error.message })
      if (error.details?.canRequest) setAsking(true)
    } finally {
      setBusy(false)
    }
  }

  if (status && status.here === false) {
    return <AccountPanel><AccountSection title={W.title}><Typography>{W.notHere}</Typography></AccountSection></AccountPanel>
  }
  // Slatebox staff's educator mode: a preview, said plainly, with the school type to preview as and the way off
  if (status?.source === 'staff') {
    // only a refusal is worth saying here: the page itself shows the change
    const staff = async (input) => { await run(EDUCATION_METHODS.staffMode, input); setAnswer((a) => (a?.severity === 'error' ? a : null)) }
    return (
      <AccountPanel data-education-pane="" data-educator-mode="on">
        <AccountSection title={STAFF_WORDS.toggle}>
          <Alert severity="warning" data-educator-mode-note="">{STAFF_WORDS.preview}</Alert>
          <TextField select label={STAFF_WORDS.trackLabel} value={status.track || 'k12'} disabled={busy} sx={{ ...field, mt: SPACE.tight }}
            onChange={(e) => staff({ on: true, track: e.target.value })} slotProps={{
            htmlInput: { 'data-educator-mode-track': '' }
          }}>
            {Object.entries(W.tracks).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <AccountActions>
            <Button variant="contained" color="secondary" component={RouterLink} to="/teach">Start teaching</Button>
            <Button variant="outlined" disabled={busy} onClick={() => staff({ on: false })} data-educator-mode-off="">Turn off educator mode</Button>
          </AccountActions>
          {answer?.severity === 'error' && <Alert severity="error" sx={{ mt: SPACE.tight }} role="status">{answer.text}</Alert>}
        </AccountSection>
      </AccountPanel>
    );
  }
  const line = statusLine(status)
  // renewal opens 30 days before the date; until then a verified person has nothing to do here
  const canVerify = status && status.on !== false && (!status.active || status.inGrace || (status.renewsBy && new Date(status.renewsBy).getTime() - Date.now() < 30 * 86_400_000))
  const confirm = (
    <FormControlLabel
      control={<Checkbox checked={attest} onChange={(e) => setAttest(e.target.checked)} color="secondary" data-education-attest="" />}
      label={W.attest}
    />
  )
  return (
    <AccountPanel data-education-pane="">
      <AccountSection title={W.title}>
        <Typography>{W.lead}</Typography>
        {line && <Alert severity={line.severity} sx={{ mt: SPACE.tight }} data-education-status={status.status}>{line.text}</Alert>}
        {status?.active && <AccountActions><Button variant="contained" color="secondary" component={RouterLink} to="/teach" data-education-start="">Start teaching</Button></AccountActions>}
        {status?.active && <FinePrint>{W.ownKey} <RouterLink to="/profile?tab=credits">Credits</RouterLink></FinePrint>}
      </AccountSection>
      {canVerify && (
        <AccountSection title={status?.active ? W.renew : W.confirmTitle}>
          <TextField
            type="email" autoComplete="email" variant="outlined" color="secondary" fullWidth
            label={W.emailLabel} value={email} onChange={(e) => setEmail(e.target.value)}
            sx={{ ...field, mt: SPACE.tight }} slotProps={{
            htmlInput: { 'data-education-email': '' }
          }}
          />
          {confirm}
          <AccountActions>
            <Button variant="contained" color="secondary" disabled={busy || !attest || !email.includes('@')} onClick={() => run(EDUCATION_METHODS.start, { email, attest })} data-education-send="">
              {W.send}
            </Button>
            <Button variant="outlined" disabled={busy || !attest} onClick={() => run(EDUCATION_METHODS.signIn, { provider: 'google', attest })}>{W.signInGoogle}</Button>
            <Button variant="outlined" disabled={busy || !attest} onClick={() => run(EDUCATION_METHODS.signIn, { provider: 'microsoft', attest })}>{W.signInMicrosoft}</Button>
          </AccountActions>
          {answer && <Alert severity={answer.severity} sx={{ mt: SPACE.tight }} role="status">{answer.text}</Alert>}
          <Box sx={{ mt: SPACE.tight }}>
            <Button size="small" onClick={() => setAsking(!asking)} aria-expanded={asking} data-education-not-recognized="">{W.notRecognized}</Button>
          </Box>
          {asking && (
            <Box sx={{ display: 'grid', gap: 1.5, mt: 1, ...field }} data-education-request="">
              <TextField label={W.schoolName} value={school.schoolName} onChange={(e) => setSchool({ ...school, schoolName: e.target.value })} />
              <TextField label={W.website} value={school.website} onChange={(e) => setSchool({ ...school, website: e.target.value })} />
              <TextField label={W.country} value={school.country} onChange={(e) => setSchool({ ...school, country: e.target.value })} slotProps={{
                htmlInput: { maxLength: 2 }
              }} />
              <TextField select label={W.track} value={school.track} onChange={(e) => setSchool({ ...school, track: e.target.value })}>
                {Object.entries(W.tracks).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
              </TextField>
              <TextField select label={W.role} value={school.role} onChange={(e) => setSchool({ ...school, role: e.target.value })}>
                {Object.entries(W.roles).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
              </TextField>
              <AccountActions>
                <Button variant="contained" color="secondary" disabled={busy || !attest || !email.includes('@') || !school.schoolName || !school.website}
                  onClick={() => run(EDUCATION_METHODS.request, { email, attest, schoolName: school.schoolName, website: school.website, country: school.country || null, track: school.track || null, role: school.role || null })}>
                  {W.sendRequest}
                </Button>
              </AccountActions>
            </Box>
          )}
        </AccountSection>
      )}
      <AccountSection>
        <FinePrint data-education-students="">{W.students}</FinePrint>
      </AccountSection>
    </AccountPanel>
  );
}
