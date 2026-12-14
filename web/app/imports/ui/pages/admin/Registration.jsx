// Admin › Registration (/admin/registration), on a self-hosted server: whether the person who
// installed it chose to register it with Slatebox, exactly what was sent, and Remove; and the
// anonymous install count's switch. This server sends Slatebox only its weekly install count (off
// here, or with SLATEBOX_TELEMETRY=0) and feedback a person chooses to send there (off in
// Admin > Feedback): the installer sent the registration (opt-in), and Remove here goes from this
// browser straight to Slatebox Cloud with the install's removal token
// (server/installs/registration-local.mjs).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import Link from '@mui/material/Link'
import Skeleton from '@mui/material/Skeleton'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import AppPage from '../../common/AppPage'
import { AccountSection, FinePrint, MONO } from '../../common/AccountLayout'
import CONSTANTS from '../../../api/common/constants'
import { ADMIN_SECTIONS, SELF_HOST_SECTIONS } from '../../../api/common/server-admin.mjs'
import { METHOD_LABELS, SIZE_LABELS, TELEMETRY_WORDS, removeAtCloud, telemetryNote } from './registration-view.mjs'

const M = CONSTANTS.methods.registration
const T = CONSTANTS.methods.telemetry
const when = (d) => (d ? new Date(d).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '–')

function Row({ label, children }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '180px 1fr' }, gap: { xs: 0.25, sm: 2 }, py: 0.75 }}>
      <Typography sx={{
        color: "text.secondary"
      }}>{label}</Typography>
      <Box>{children}</Box>
    </Box>
  );
}

// The anonymous install count: on unless this server's settings or an administrator turned it off.
function TelemetryCard() {
  const [view, setView] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { Meteor.callAsync(T.status).then(setView, (e) => setError(e.reason || e.message)) }, [])
  if (!view?.selfHosted) return error ? <Alert severity="warning">{error}</Alert> : null
  const change = async (event) => {
    setBusy(true)
    setError('')
    try { setView(await Meteor.callAsync(T.set, event.target.checked)) } catch (e) { setError(e.reason || e.message) } finally { setBusy(false) }
  }
  return (
    <AccountSection title={TELEMETRY_WORDS.title} data-telemetry="" data-telemetry-on={view.on ? 'true' : 'false'}>
      <FormControlLabel control={<Switch checked={view.on} onChange={change} disabled={busy || view.locked} slotProps={{
        input: { 'data-telemetry-switch': '' }
      }} />}
        label={view.on ? TELEMETRY_WORDS.on : TELEMETRY_WORDS.off} />
      <FinePrint>{telemetryNote(view)}</FinePrint>
      {error && <FinePrint role="alert">{error}</FinePrint>}
    </AccountSection>
  );
}

export default function Registration() {
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)

  useEffect(() => {
    Meteor.callAsync(M.status).then(setView).catch((e) => setError(e.reason || e.message))
  }, [])

  const remove = async () => {
    setBusy(true)
    setNote(null)
    try {
      const removed = await removeAtCloud(view, { fetch: window.fetch.bind(window) })
      setView(await Meteor.callAsync(M.forget, removed))
      setNote(removed
        ? { severity: 'success', text: 'Removed. Slatebox deleted the registration, and nothing is sent again.' }
        : { severity: 'warning', text: 'Slatebox Cloud could not be reached from this browser. The registration is cleared here, and the installer removes it at Slatebox at its next run (slatebox upgrade or slatebox register --off). You can also open the removal link below.' })
    } catch (e) {
      setError(e.reason || e.message)
    } finally {
      setBusy(false)
    }
  }

  const removeUrl = view?.removeUrl
  return (
    <AppPage title="Registration" subtitle="Registering is optional. It tells Slatebox who runs this install, so we can reach you about security fixes and new releases. Apart from that, this server sends only an anonymous install count once a week (you can turn it off below) and feedback someone here chooses to send to Slatebox (you can turn that off in Feedback).">
      <Box component="nav" aria-label="Admin sections" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 3 }} data-admin-sections="">
        {[...ADMIN_SECTIONS, ...SELF_HOST_SECTIONS].map((section) => (
          <Button key={section.id} component={RouterLink} to={section.to} size="small" disableElevation
            variant={section.id === 'registration' ? 'contained' : 'outlined'} aria-current={section.id === 'registration' ? 'page' : undefined}>
            {section.id === 'overview' ? 'Overview' : section.title}
          </Button>
        ))}
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {note && <Alert severity={note.severity} sx={{ mb: 2 }} data-registration-note="">{note.text}</Alert>}
      {!error && !view && <Skeleton variant="rounded" height={200} />}
      {view && (
        <Box sx={{ display: 'grid', gap: 3 }} data-testid="admin-registration" data-registration-state={view.state}>
          {view.state === 'registered' && (
            <AccountSection title="Registered with Slatebox">
              <Typography sx={{ mb: 1 }}>The installer sent these details once, and sends them again only when you run slatebox upgrade.</Typography>
              <Row label="Email"><Typography data-registration-email="">{view.sent.email}</Typography></Row>
              <Row label="Company"><Typography>{view.sent.company || 'Not given'}</Typography></Row>
              <Row label="Installer version"><Typography>{view.sent.version}</Typography></Row>
              <Row label="Installed with"><Typography>{METHOD_LABELS[view.sent.method] || view.sent.method}</Typography></Row>
              <Row label="Computer"><Typography>{view.sent.os} {view.sent.arch}</Typography></Row>
              <Row label="Size"><Typography>{SIZE_LABELS[view.sent.teamSize] || view.sent.teamSize}</Typography></Row>
              <Row label="Install id"><Typography sx={{ fontFamily: MONO }}>{view.installId}</Typography></Row>
              <Row label="Registered"><Typography>{when(view.registeredAt)}</Typography></Row>
              <Row label="Last sent"><Typography>{when(view.lastSentAt)}</Typography></Row>
              <Box sx={{ mt: 2, display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                <Button variant="outlined" color="error" onClick={remove} disabled={busy} data-registration-remove="">Remove registration</Button>
                {removeUrl && <Link href={removeUrl} target="_blank" rel="noreferrer noopener">Or open the removal link</Link>}
              </Box>
              <FinePrint>Remove deletes it at Slatebox at once. From a terminal: slatebox register --off.</FinePrint>
            </AccountSection>
          )}
          {view.state === 'removed' && (
            <AccountSection title="Not registered">
              <Typography>{`This install's registration was removed ${when(view.removedAt)}.`}{view.removedAtCloud ? '' : ' The installer finishes removing it at Slatebox at its next run.'}</Typography>
              <FinePrint>To register again, run slatebox register you@example.com on the computer that installed it.</FinePrint>
            </AccountSection>
          )}
          {view.state === 'none' && (
            <AccountSection title="Not registered">
              <Typography>This install is not registered. It sends Slatebox no email or name: only the anonymous install count below, and feedback someone here chooses to send there.</Typography>
              <FinePrint>{'To register, run slatebox register you@example.com on the computer that installed it. It sends your email, an optional company, the installer version, how it was installed, the computer\'s operating system and processor type, the install size and a random install id.'}</FinePrint>
            </AccountSection>
          )}
          {view.selfHosted === false && <Alert severity="info">Registration is for self-hosted servers.</Alert>}
          <TelemetryCard />
        </Box>
      )}
    </AppPage>
  )
}
