// Admin › Sign-in providers (/admin/sign-in): Continue with Google, GitHub and Microsoft. For each, the
// OAuth client this server signs people in with: an administrator registers the app with the provider
// (its redirect address is shown here to copy), then pastes the client id and secret. The secret is
// stored encrypted on the server and never sent back, only which secret it is (a fingerprint). A
// provider's button shows on the sign-in page only once it is set up here, or in the server's settings
// file or environment (a self-hosted server may use those instead: signInProviders.<provider> or
// SLATEBOX_<PROVIDER>_CLIENT_ID / _SECRET). The server: server/social-signin.
import { ChartPanel, Ranking } from './AdminCharts'
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Skeleton from '@mui/material/Skeleton'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import AppPage from '../../common/AppPage'
import AdminNavigation from './AdminNavigation'
import CONSTANTS from '../../../api/common/constants'
import { plainInputAttrs, secretInputAttrs } from '/imports/ui/common/secretInput.mjs'

const M = CONSTANTS.methods.signInProviders
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.8rem', wordBreak: 'break-all' }
const failure = (err, fallback) => err?.reason || err?.message || fallback
const SOURCE = { admin: 'Set here', settings: 'From the settings file', env: 'From the environment', none: 'Not set up' }
const STYLES = [
  { value: 'auto', label: 'Automatic: a window on a computer, the whole page on a phone or installed app' },
  { value: 'popup', label: 'A window (the whole page on a phone or installed app)' },
  { value: 'redirect', label: 'The whole page, everywhere' },
]
// What each provider needs beyond the client id and secret.
const NOTES = {
  google: 'OAuth consent screen with the openid, email and profile scopes; an OAuth client of type Web application.',
  github: 'An OAuth App (not a GitHub App). GitHub takes one callback address per app, so test and production each need their own.',
  microsoft: 'An app registration for accounts in any organizational directory and personal Microsoft accounts, a client secret, and the optional ID token claims email and xms_edov (without xms_edov, work accounts cannot prove their address and are refused).',
}

function Provider({ provider, canStoreSecrets, onChanged }) {
  const [clientId, setClientId] = useState(provider.source === 'admin' ? provider.clientId || '' : '')
  const [secret, setSecret] = useState('')
  const [loginStyle, setLoginStyle] = useState(provider.loginStyle || 'auto')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const [copied, setCopied] = useState(false)

  const save = async (event) => {
    event.preventDefault()
    setBusy(true); setNote(null)
    try {
      await Meteor.callAsync(M.set, { service: provider.service, clientId, ...(secret ? { secret } : {}), loginStyle })
      setSecret('')
      setNote({ severity: 'success', text: `Saved. Continue with ${provider.name} shows on the sign-in page now.` })
      onChanged()
    } catch (err) {
      setNote({ severity: 'error', text: failure(err, 'Not saved.') })
    } finally {
      setBusy(false)
    }
  }
  const clear = async () => {
    setBusy(true); setNote(null)
    try {
      await Meteor.callAsync(M.clear, { service: provider.service })
      setClientId(''); setSecret('')
      setNote({ severity: 'info', text: 'Cleared. The settings file or environment applies again, if it sets one.' })
      onChanged()
    } catch (err) {
      setNote({ severity: 'error', text: failure(err, 'Not cleared.') })
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(provider.redirectUri); setCopied(true) } catch { setCopied(false) }
  }

  return (
    <Box component="section" data-sign-in-provider={provider.service} aria-labelledby={`sign-in-${provider.service}`}
      sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: { xs: 2, sm: 3 }, display: 'grid', gap: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <Typography component="h2" variant="h6" id={`sign-in-${provider.service}`}>{provider.name}</Typography>
        <Chip size="small" label={provider.on ? 'On' : 'Off'} color={provider.on ? 'success' : 'default'} variant={provider.on ? 'filled' : 'outlined'} />
        <Typography variant="body2" color="text.secondary">{SOURCE[provider.source]}</Typography>
      </Box>
      <Typography variant="body2" color="text.secondary">
        Register the app at <Link href={provider.console.url} target="_blank" rel="noopener noreferrer">{provider.console.label}</Link>. {NOTES[provider.service]}
      </Typography>
      <Box>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>Redirect address to register</Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography component="code" sx={mono} data-redirect-uri="">{provider.redirectUri}</Typography>
          <Button size="small" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
        </Box>
      </Box>
      {provider.secretUnreadable && <Alert severity="warning">The saved secret was stored under another SLATEBOX_KEY_ENCRYPTION_KEY and cannot be read. Enter it again.</Alert>}
      {provider.source !== 'admin' && provider.source !== 'none' && (
        <Typography variant="body2" color="text.secondary">
          Client <Box component="span" sx={mono}>{provider.clientId}</Box>, secret {provider.secretFingerprint}. Saving here takes over from it.
        </Typography>
      )}
      <Box component="form" onSubmit={save} sx={{ display: 'grid', gap: 1.5, maxWidth: 640 }}>
        <TextField size="small" label="Client id" value={clientId} onChange={(e) => setClientId(e.target.value)} slotProps={{ htmlInput: { spellCheck: false, ...plainInputAttrs('sign-in provider client id') } }} disabled={!canStoreSecrets || busy} />
        <TextField size="small" label="Client secret" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} slotProps={{ htmlInput: secretInputAttrs('provider client secret') }}
          helperText={provider.source === 'admin' && provider.secretFingerprint ? `Saved: ${provider.secretFingerprint}. Leave empty to keep it.` : 'Stored encrypted; never shown again.'}
          disabled={!canStoreSecrets || busy} />
        <TextField select size="small" label="Sign-in window" value={loginStyle} onChange={(e) => setLoginStyle(e.target.value)} disabled={!canStoreSecrets || busy}>
          {STYLES.map((style) => <MenuItem key={style.value} value={style.value}>{style.label}</MenuItem>)}
        </TextField>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button type="submit" variant="contained" disableElevation disabled={!canStoreSecrets || busy || !clientId.trim()}>Save</Button>
          {provider.source === 'admin' && <Button type="button" color="inherit" onClick={clear} disabled={busy}>Clear</Button>}
        </Box>
      </Box>
      {note && <Alert severity={note.severity}>{note.text}</Alert>}
    </Box>
  )
}

export default function SignInProviders() {
  const [data, setData] = useState(null)
  const [stats, setStats] = useState(null)
  useEffect(() => {
    let current = true
    Meteor.callAsync(CONSTANTS.methods.admin.dashboard, {section:'providers'})
      .then(result=>{ if (current) setStats(result?.providers || {ok:false}) },
        ()=>{ if (current) setStats({ok:false}) })
    return ()=>{ current = false }
  }, [])
  const [error, setError] = useState(null)
  const load = async () => {
    try { setData(await Meteor.callAsync(M.list)); setError(null) } catch (err) { setError(failure(err, 'Could not load the sign-in providers.')) }
  }
  useEffect(() => { load() }, [])

  return (
    <AppPage navigation={<AdminNavigation />} title="Sign-in providers"
      subtitle="Let people continue with Google, GitHub or Microsoft. A provider's button shows on the sign-in page only once it is set up here.">
      <Box sx={{ display: 'grid', gap: 2.5, py: 2 }}>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 720 }}>
          A provider signs a person in to the account with the same address only when the provider has verified the address;
          otherwise it makes a new account. A guest who signs in keeps their slates. Teams that require single sign-on for
          their domain keep requiring it: their members cannot use these buttons. A self-hosted server can also set these in its
          settings file (signInProviders) or environment instead.
        </Typography>
        {error && <Alert severity="error">{error}</Alert>}
        {!data && !error && <Skeleton variant="rounded" height={240} />}
        {data && stats?.ok && <ChartPanel sx={{mb:0}}><Ranking title="Accounts linked by provider"
          note="A person can link more than one provider. These are linked accounts, regardless of when they last signed in."
          rows={data.providers.map(p=>({label:p.name, value:stats[p.service]}))}
          empty="No accounts have linked these providers." /></ChartPanel>}
        {stats?.ok === false && <Alert severity="warning">Linked account counts are unavailable.</Alert>}
        {data?.ssoOnly && <Alert severity="info">This server signs in with single sign-on only, so these providers stay off.</Alert>}
        {data && !data.canStoreSecrets && <Alert severity="warning">Set SLATEBOX_KEY_ENCRYPTION_KEY on this server to store client secrets here, or use the settings file or environment.</Alert>}
        {data?.providers?.map((provider) => (
          <Provider key={`${provider.service}:${provider.updatedAt || ''}:${provider.source}`} provider={provider} canStoreSecrets={data.canStoreSecrets && !data.ssoOnly} onChanged={load} />
        ))}
      </Box>
    </AppPage>
  )
}
