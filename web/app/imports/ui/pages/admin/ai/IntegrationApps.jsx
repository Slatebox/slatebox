import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import CheckCircleOutlined from '@mui/icons-material/CheckCircleOutlined'
import ErrorOutlineOutlined from '@mui/icons-material/ErrorOutlineOutlined'
import Link from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { VendorName } from '/imports/ui/components/VendorLogo.jsx'
import { ReasonDialog } from './ReasonDialog'
import GithubAppCard from './GithubAppCard'
import LtiPlatforms from './LtiPlatforms'
import { clientIdProblem, normalizeClientId, sameClientId } from '/imports/api/common/integration-client-ids.mjs'
import { ALL_CLASSROOM_SCOPES } from '../../../../api/common/google-classroom.mjs'
import { secretInputAttrs } from '/imports/ui/common/secretInput.mjs'

// Admin › AI control › Integration apps: the OAuth app this server signs people in to outside tools
// with, for each vendor that offers no automatic registration (Slack, Asana, HubSpot, ...). An
// administrator pastes the client id and the client secret here instead of editing the settings
// file. The secret field is always empty: the secret is stored encrypted on the server and never
// sent back, only which secret it is (a fingerprint). What is entered here wins over the settings
// file at once, with no restart; clearing it goes back to the settings file. Google's apps stay in
// the settings file. Only a person saves (connectors.apps.list, .set, .clear). Slack is a native
// app (its Web API): it also takes the signing secret Slack signs its requests with (shown, like the
// client secret, only as a fingerprint), and offers its app manifest with this server's addresses
// filled in (connectors.apps.slackManifest): paste it at api.slack.com/apps, install, enter three values.
// First, where recipes run: the GitHub App recipes read GitHub through, made in one click (GithubAppCard).
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.75rem' }
const failure = (err, fallback) => err?.reason || err?.message || fallback
const SOURCE = { admin: 'Set here', settings: 'From the settings file', none: 'Not set up' }

function secretTextOf(app) {
  if (app.secretUnreadable) return 'The saved secret was stored under another SLATEBOX_KEY_ENCRYPTION_KEY and cannot be read. Enter it again.'
  if (!app.hasSecret) return 'No secret set.'
  return `Secret set (${app.secretSource === 'admin' ? 'here' : 'settings file'}): ${app.secretFingerprint}`
}

// What stays off until a provider's signing secret is set.
const SIGNING_OFF = {
  slack: 'No signing secret set: Slack\'s link previews, Send to slate and /slatebox stay off until it is.',
  linear: 'No signing secret set: Linear\'s webhooks are refused until it is, so recipes only see changes on their schedule.',
  zoom: 'No webhook secret token set: Zoom\'s events (listening inside a meeting, and Zoom telling Slatebox its app was removed) are refused until it is.',
}

// Zoom calls its signing secret the webhook "Secret Token"
const signingName = (provider) => (provider === 'zoom' ? 'Webhook secret token' : 'Signing secret')

function signingTextOf(signing, provider) {
  if (signing.secretUnreadable) return 'The saved signing secret was stored under another SLATEBOX_KEY_ENCRYPTION_KEY and cannot be read. Enter it again.'
  if (!signing.hasSecret) return SIGNING_OFF[provider] || 'No signing secret set.'
  return `${signingName(provider)} set (${signing.secretSource === 'admin' ? 'here' : 'settings file'}): ${signing.secretFingerprint}`
}

// The Slack app's manifest for this server, to paste when creating the app (read-only, nothing secret).
function SlackManifest() {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState(false)
  const show = async () => {
    try {
      const answer = await Meteor.callAsync('connectors.apps.slackManifest', {})
      setText(JSON.stringify(answer.manifest, null, 2))
    } catch (err) {
      setProblem(failure(err, 'The manifest could not be read.'))
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  return (
    <Box sx={{ mt: 1.5 }} data-integration-app-manifest="">
      <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>
        Create the Slack app from this manifest (Slack › Your apps › Create New App › From a manifest), install it to your workspace,
        then enter its client id, client secret and signing secret above.
      </Typography>
      {!text && <Button size="small" sx={{ mt: 0.5 }} onClick={show}>Show the Slack app manifest</Button>}
      {text && (
        <Box>
          <Button size="small" onClick={copy}>{copied ? 'Copied' : 'Copy manifest'}</Button>
          <Box component="pre" sx={{ ...mono, maxHeight: 280, overflow: 'auto', p: 1, bgcolor: 'action.hover', borderRadius: 1 }}>{text}</Box>
        </Box>
      )}
      {problem && <Alert severity="warning" sx={{ mt: 1 }}>{problem}</Alert>}
    </Box>
  );
}

// At a glance: which secret is saved and which is missing (green or amber), never the value.
function SecretStatus({ name, saved, unreadable, kind }) {
  const ok = saved && !unreadable
  const label = ok ? `${name} saved` : unreadable ? `${name} unreadable` : `${name} missing`
  return (
    <Chip size="small" variant="outlined" color={ok ? 'success' : 'warning'} label={label}
      icon={ok ? <CheckCircleOutlined /> : <ErrorOutlineOutlined />}
      data-integration-app-status={kind} data-saved={ok ? 'true' : 'false'} />
  )
}

const SAVED_PLACEHOLDER = 'Saved. Paste a new one to replace it'
export const NEW_APP_CLEARS = 'A new client id clears the saved client secret: paste the new app\'s secret too.'

function clientIdHint(app) {
  if (app.source === 'settings') return 'From the settings file. Save to use it from here.'
  if (app.settingsClientId && app.settingsClientId !== app.clientId) return 'The settings file has another client id; this one wins.'
  return ' '
}

function AppRow({ app, secretsAvailable, onChanged }) {
  const [clientId, setClientId] = useState(app.clientId || '')
  const [secret, setSecret] = useState('')
  const [signing, setSigning] = useState('')
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [replacing, setReplacing] = useState(false)
  useEffect(() => { setClientId(app.clientId || '') }, [app.clientId])
  const run = async (fn, done) => {
    setBusy(true)
    setProblem('')
    setNote('')
    try {
      await fn()
      setSecret('')
      setSigning('')
      setNote(done)
      await onChanged()
    } catch (err) {
      setProblem(failure(err, 'That did not work.'))
    } finally {
      setBusy(false)
    }
  }
  // The client id tidied (spaces, a trailing period dropped) and checked against its vendor's shape
  // before it is sent; the server checks the same (integration-client-ids.mjs).
  const inputOf = () => {
    const input = { provider: app.provider }
    const id = normalizeClientId(clientId)
    if (id && (id !== app.clientId || app.source !== 'admin')) input.clientId = id
    if (secret.trim()) input.clientSecret = secret.trim()
    if (app.signing && signing.trim()) input.signingSecret = signing.trim()
    return input
  }
  const send = (input) => run(() => Meteor.callAsync('connectors.apps.set', input), `Saved. ${app.name} sign-ins use it now.`)
  const save = () => {
    const input = inputOf()
    if (!input.clientId && !input.clientSecret && !input.signingSecret) return setProblem('Nothing changed.')
    const idProblem = input.clientId ? clientIdProblem(app.provider, input.clientId) : null
    if (idProblem) return setProblem(idProblem)
    if (input.clientId && input.clientSecret && input.clientId === input.clientSecret) return setProblem('The client id and the client secret are the same: paste each in its own field.')
    // A truly new app drops the saved secrets: said first, unless its new secret comes with it.
    const savedSecrets = app.adminSaved && (app.hasSecret || app.signing?.hasSecret)
    if (input.clientId && savedSecrets && !sameClientId(app.clientId || '', input.clientId) && !input.clientSecret) return setReplacing(true)
    return send(input)
  }
  const clear = async (reason) => {
    await Meteor.callAsync('connectors.apps.clear', { provider: app.provider, ...(reason && { reason }) })
    setClearing(false)
    setSecret('')
    setNote('Cleared.')
    await onChanged()
  }
  const secretText = secretTextOf(app)
  return (
    <Box data-integration-app={app.provider} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5, mb: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="subtitle2" sx={{ flex: '1 1 160px' }}><VendorName vendor={app.provider} size={24} mark={14}>{app.name}</VendorName></Typography>
        <Chip size="small" variant={app.source === 'none' ? 'outlined' : 'filled'} color={app.source === 'admin' ? 'primary' : 'default'} label={SOURCE[app.source] || app.source} data-integration-app-source={app.source} />
        {app.editable && <SecretStatus kind="client" name="Client secret" saved={app.hasSecret} unreadable={app.secretUnreadable} />}
        {app.editable && app.signing && <SecretStatus kind="signing" name={signingName(app.provider)} saved={app.signing.hasSecret} unreadable={app.signing.secretUnreadable} />}
        {app.console && <Link href={app.console.url} target="_blank" rel="noopener noreferrer" variant="body2">{app.console.label}</Link>}
      </Box>
      {app.redirectUrl && (
        <Typography
          variant="body2"
          data-integration-app-redirect={app.provider}
          sx={{
            color: "text.secondary",
            mt: 1
          }}>
          Its own redirect URL, to give {app.name}: <Box component="code" sx={mono}>{app.redirectUrl}</Box>
          {app.source === 'none' ? `. Until it is set up, ${app.name} sign-in and rosters stay off and no ${app.name} button shows.` : '.'}
        </Typography>
      )}
      {!app.editable ? (
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mt: 1
          }}>
          {app.provider === 'google'
            ? 'Google\'s apps are set in the settings file: connectors.oauthApps.google for Gmail, Calendar, Docs, Sheets and Chat, and googleDocs.web for Google Drive.'
            : 'This app is set in the settings file.'}
          {app.clientId ? <> Client id in use: <Box component="span" sx={mono}>{app.clientId}</Box>.</> : ''}
        </Typography>
      ) : null}
      {app.provider === 'google' && !app.editable ? <ClassroomSetup /> : null}
      {app.editable && (
        <Box sx={{ mt: 1.5, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
          <TextField size="small" label="Client id" value={clientId} onChange={(e) => setClientId(e.target.value)}
            helperText={clientIdHint(app)}
            slotProps={{
              htmlInput: { spellCheck: false, autoComplete: 'off', 'data-integration-app-client-id': app.provider }
            }} />
          <TextField
            size="small"
            type="password"
            label="Client secret"
            placeholder={app.hasSecret && !app.secretUnreadable ? SAVED_PLACEHOLDER : ''}
            value={secret}
            onChange={(e) => { setSecret(e.target.value); setReplacing(false) }}
            disabled={!secretsAvailable}
            helperText={secretsAvailable ? secretText : 'Set SLATEBOX_KEY_ENCRYPTION_KEY on this server to store client secrets.'}
            slotProps={{
              htmlInput: { ...secretInputAttrs(`${app.provider} client secret`), 'data-integration-app-secret': app.provider },
              inputLabel: { shrink: true }
            }} />
          {app.signing && (
            <TextField
              size="small"
              type="password"
              label={signingName(app.provider)}
              placeholder={app.signing.hasSecret && !app.signing.secretUnreadable ? SAVED_PLACEHOLDER : ''}
              value={signing}
              onChange={(e) => setSigning(e.target.value)}
              disabled={!secretsAvailable}
              helperText={secretsAvailable ? signingTextOf(app.signing, app.provider) : 'Set SLATEBOX_KEY_ENCRYPTION_KEY on this server to store secrets.'}
              slotProps={{
                htmlInput: { ...secretInputAttrs(`${app.provider} signing secret`), 'data-integration-app-signing-secret': app.provider },
                inputLabel: { shrink: true }
              }} />
          )}
        </Box>
      )}
      {app.provider === 'slack' && app.editable && <SlackManifest />}
      {app.updatedAt && <Typography
        variant="caption"
        component="div"
        sx={{
          color: "text.secondary",
          mt: 0.5
        }}>Changed here {new Date(app.updatedAt).toLocaleString()}</Typography>}
      {replacing && (
        <Alert severity="warning" sx={{ mt: 1 }} data-integration-app-new-id={app.provider}
          action={(
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button size="small" color="inherit" onClick={() => setReplacing(false)}>Cancel</Button>
              <Button size="small" color="inherit" disabled={busy} onClick={() => { setReplacing(false); send(inputOf()) }}>Save without a secret</Button>
            </Box>
          )}>
          {NEW_APP_CLEARS}
        </Alert>
      )}
      {problem && <Alert severity="warning" sx={{ mt: 1 }}>{problem}</Alert>}
      {note && <Alert severity="success" sx={{ mt: 1 }}>{note}</Alert>}
      {app.editable && (
        <Box sx={{ mt: 1, display: 'flex', gap: 1 }}>
          <Button variant="contained" size="small" disabled={busy} onClick={save}>Save</Button>
          {app.adminSaved && <Button size="small" color="error" disabled={busy} onClick={() => setClearing(true)}>Clear</Button>}
        </Box>
      )}
      <ReasonDialog open={clearing} optional danger title={`Clear the ${app.name} app?`}
        body={`The client id and secret entered here are forgotten. ${app.settingsClientId ? 'The app in the settings file is used again.' : `${app.name} is then not set up on this server, and people cannot sign in to it.`}`}
        action="Clear" onClose={() => setClearing(false)} onConfirm={clear} />
    </Box>
  );
}

export default function IntegrationApps() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const load = async () => {
    try {
      setData(await Meteor.callAsync('connectors.apps.list', {}))
      setError('')
    } catch (err) {
      setError(err?.error === 404 || /not found|no such action/i.test(err?.reason || err?.message || '')
        ? 'This build of Slatebox carries no integrations code, so there are no integration apps here.'
        : failure(err, 'The integration apps could not be read.'))
    }
  }
  useEffect(() => { load() }, [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.redirectUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  // LMSs (LTI 1.3) are in every build: they show even where the integrations code is not
  if (error) return <><Alert severity="info">{error}</Alert><LtiPlatforms /></>
  if (!data) return <Typography variant="body2">Reading the integration apps…</Typography>
  return (
    <Box data-integration-apps="">
      <GithubAppCard />
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 2
        }}>
        These tools have no automatic sign-up, so people sign in to them through one app you register with each vendor.
        Register the app in the vendor&apos;s console, give it the redirect URL below, then paste its client id and client secret here.
        The secret is stored encrypted and never shown again; what you enter here is used right away and wins over the settings file.
        Each tool&apos;s card shows in the agent gallery once its app has a client id.
      </Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 2 }}>
        <Typography variant="body2">Redirect URL:</Typography>
        <Box component="code" sx={mono} data-integration-apps-redirect="">{data.redirectUrl}</Box>
        <Button size="small" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
      </Box>
      {!data.secretsAvailable && <Alert severity="warning" sx={{ mb: 2 }}>SLATEBOX_KEY_ENCRYPTION_KEY is not set on this server, so client secrets cannot be stored and tools that need sign-in are not offered.</Alert>}
      {data.apps.map((app) => <AppRow key={app.provider} app={app} secretsAvailable={data.secretsAvailable} onChanged={load} />)}
      <LtiPlatforms />
    </Box>
  );
}

// Google Classroom on the same Google app (server/classroom): whether it is on here, how to turn it on,
// and the scopes the Google Cloud console must list (sensitive scopes: Google verifies the app first).
function ClassroomSetup() {
  const [on, setOn] = useState(null)
  useEffect(() => {
    let live = true
    Meteor.callAsync('classroom.status', {}).then((answer) => live && setOn(answer?.available === true), () => live && setOn(false))
    return () => { live = false }
  }, [])
  return (
    <Box data-integration-app-classroom="" sx={{ mt: 1.5 }}>
      <Typography variant="subtitle2" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        Google Classroom
        {on !== null && <Chip size="small" variant={on ? 'filled' : 'outlined'} color={on ? 'primary' : 'default'} label={on ? 'On' : 'Off'} data-integration-app-classroom-state={on ? 'on' : 'off'} />}
      </Typography>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mt: 0.5
        }}>
        Teachers bring classes in, post slates and Learn courses as assignments, and (with classroom.gradePassback) send scores back as draft grades.
        It uses the Google Drive app above (googleDocs.web) and is turned on with classroom.enabled in the settings file. In the Google Cloud console,
        turn on the Google Classroom API and add these scopes to the OAuth consent screen: {ALL_CLASSROOM_SCOPES.map((scope) => scope.replace('https://www.googleapis.com/auth/', '')).join(', ')}.
        Google treats them as sensitive: until it verifies the app, only test users you list there can connect.
      </Typography>
    </Box>
  );
}
