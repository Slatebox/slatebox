import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'

// Admin › AI control › Apps that sign in to Slatebox: the automation services (Zapier, Make) that sign in
// to this server as Slatebox's own OAuth clients (server/oauth/integrations.mjs). An administrator
// pastes the redirect address the service gives, makes the client secret (shown here once, then only
// its fingerprint: the server keeps its hash) and turns the service on. Only a person changes them
// (oauthIntegrations.get, oauthIntegrations.set); every change is in Changes.
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.75rem' }
const failure = (err, fallback) => err?.reason || err?.message || fallback
const linesOf = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean)

function ServiceRow({ service, onChanged }) {
  const [redirects, setRedirects] = useState(service.redirects.join('\n'))
  const [secret, setSecret] = useState('')
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => { setRedirects(service.redirects.join('\n')) }, [service.redirects.join('\n')])
  const send = async (input, done) => {
    setBusy(true)
    setProblem('')
    setNote('')
    try {
      const answer = await Meteor.callAsync('oauthIntegrations.set', { integration: service.integration, ...input })
      if (answer?.secret) setSecret(answer.secret)
      setNote(done)
      await onChanged()
    } catch (err) {
      setProblem(failure(err, 'That did not work.'))
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  const saveRedirects = () => send({ redirects: linesOf(redirects) }, 'Redirects saved.')
  const makeSecret = () => send({ rotateSecret: true }, service.hasSecret ? `New secret made. The old one stopped working: give ${service.name} the new one.` : 'Secret made.')
  const toggle = (on) => send({ enabled: on }, on ? `${service.name} can sign in now.` : `${service.name} is off. Its connections stop working until it is on again.`)
  return (
    <Box data-oauth-integration={service.integration} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5, mb: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="subtitle2" sx={{ flex: '1 1 160px' }}>{service.name}</Typography>
        <Chip size="small" variant={service.enabled ? 'filled' : 'outlined'} color={service.enabled ? 'success' : 'default'} label={service.enabled ? 'On' : 'Off'} data-oauth-integration-state={service.enabled ? 'on' : 'off'} />
        <FormControlLabel control={<Switch checked={service.enabled} disabled={busy} onChange={(e) => toggle(e.target.checked)} />} label="Allow sign-in" />
      </Box>
      <Typography variant="body2" sx={{ mt: 1 }}>
        Client id: <Box component="span" sx={mono}>{service.clientId}</Box>
      </Typography>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mt: 0.5
        }}>
        Client secret: {service.hasSecret ? <Box component="span" sx={mono}>{service.secretFingerprint}</Box> : 'none yet.'}
      </Typography>
      <TextField size="small" fullWidth multiline minRows={2} sx={{ mt: 1.5 }} label="Redirect addresses (one per line, https)" value={redirects} onChange={(e) => setRedirects(e.target.value)}
        helperText={`Paste the redirect address ${service.name} gives you for this app.`}
        slotProps={{
          htmlInput: { spellCheck: false, 'data-oauth-integration-redirects': service.integration }
        }} />
      {secret && (
        <Alert severity="info" sx={{ mt: 1 }} data-oauth-integration-secret={service.integration}
          action={<Button size="small" color="inherit" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>}>
          Give {service.name} this client secret now. It is not shown again: <Box component="span" sx={{ ...mono, wordBreak: 'break-all' }}>{secret}</Box>
        </Alert>
      )}
      {problem && <Alert severity="warning" sx={{ mt: 1 }}>{problem}</Alert>}
      {note && <Alert severity="success" sx={{ mt: 1 }}>{note}</Alert>}
      <Box sx={{ mt: 1, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button variant="contained" size="small" disabled={busy} onClick={saveRedirects}>Save redirects</Button>
        <Button size="small" disabled={busy} onClick={makeSecret}>{service.hasSecret ? 'Replace secret' : 'Make secret'}</Button>
      </Box>
      <Typography
        variant="caption"
        component="div"
        sx={{
          color: "text.secondary",
          mt: 1
        }}>
        Its sign-in may: {service.scopes.join(', ')}.
        {service.updatedAt ? ` Changed ${new Date(service.updatedAt).toLocaleString()}.` : ''}
      </Typography>
    </Box>
  );
}

export default function SignInApps() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = async () => {
    try {
      setData(await Meteor.callAsync('oauthIntegrations.get', {}))
      setError('')
    } catch (err) {
      setError(failure(err, 'The apps that sign in to Slatebox could not be read.'))
    }
  }
  useEffect(() => { load() }, [])
  if (error) return <Alert severity="warning">{error}</Alert>
  if (!data) return <Typography variant="body2">Reading the apps that sign in to Slatebox…</Typography>
  if (!data.integrations.length) return <Alert severity="info">No automation services sign in to this server. They sign in to Slatebox Cloud.</Alert>
  return (
    <Box data-oauth-integrations="">
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 2
        }}>
        Automation services sign in to Slatebox as people do: each person connects their own account and can disconnect it under Profile › Developer › Connected apps.
        A service may only do what its sign-in lists: read and add to slates, comment, ask the Slatebox agent, and follow recipe runs. It never deletes, shares or changes settings.
      </Typography>
      {data.integrations.map((service) => <ServiceRow key={service.integration} service={service} onChanged={load} />)}
    </Box>
  );
}
