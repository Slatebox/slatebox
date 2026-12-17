import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'

// Admin › AI control › Registered agent apps: the agent apps (MCP clients) that registered themselves with this server
// over OAuth (server/oauth/core.mjs). Each shows its live connections and when it is removed on its own if it stays
// unused (server/oauth/client-housekeeping.mjs). An app with no live connection can be removed here
// (oauthClients.list, oauthClients.remove); an app in use cannot. Every removal is in Changes.
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.75rem' }
const failure = (err, fallback) => err?.reason || err?.message || fallback
const when = (ms) => (ms ? new Date(ms).toLocaleDateString() : 'never')

function AppRow({ app, onRemoved }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const remove = async () => {
    setBusy(true)
    setProblem('')
    try {
      await Meteor.callAsync('oauthClients.remove', { clientId: app.clientId })
      await onRemoved(app)
    } catch (err) {
      setProblem(failure(err, 'That did not work.'))
    } finally {
      setBusy(false)
    }
  }
  const live = app.liveConnections > 0 ? `${app.liveConnections} live connection${app.liveConnections === 1 ? '' : 's'}` : null
  const inUse = live || (app.signingIn ? 'Signing in now' : null)
  return (
    <Box data-oauth-client={app.clientId} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5, mb: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="subtitle2" sx={{ flex: '1 1 160px' }}>{app.name}</Typography>
        <Chip size="small" variant={inUse ? 'filled' : 'outlined'} color={inUse ? 'success' : 'default'} label={inUse || 'Unused'} />
        <Button size="small" color="error" disabled={busy || !app.canRemove} onClick={remove} data-oauth-client-remove={app.clientId}>Remove</Button>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        Client id: <Box component="span" sx={mono}>{app.clientId}</Box>
      </Typography>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
        Registered {when(app.createdAt)}. Last used {when(app.lastUsedAt)}.
        {app.removableAt ? ` Removed on its own after ${when(app.removableAt)} if it stays unused.` : ''}
        {app.redirects.length ? ` Sends people back to ${app.redirects.join(', ')}.` : ''}
      </Typography>
      {problem && <Alert severity="warning" sx={{ mt: 1 }}>{problem}</Alert>}
    </Box>
  )
}

export default function RegisteredApps() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const load = async () => {
    try {
      setData(await Meteor.callAsync('oauthClients.list', {}))
      setError('')
    } catch (err) {
      setError(failure(err, 'The registered agent apps could not be read.'))
    }
  }
  useEffect(() => { load() }, [])
  const removed = async (app) => {
    setNote(`${app.name} was removed.`)
    await load()
  }
  if (error) return <Alert severity="warning">{error}</Alert>
  if (!data) return <Typography variant="body2">Reading the registered agent apps…</Typography>
  return (
    <Box data-oauth-clients="">
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Agent apps register themselves when someone connects them to Slatebox. An app with no live connection is removed on its own after {data.days} days.
        You can remove an unused app now. An app with a live connection can&apos;t be removed: the person disconnects it under Profile › Developer.
      </Typography>
      {note && <Alert severity="success" sx={{ mb: 1 }}>{note}</Alert>}
      {!data.clients.length && <Alert severity="info">No agent apps have registered with this server.</Alert>}
      {data.clients.map((app) => <AppRow key={app.clientId} app={app} onRemoved={removed} />)}
    </Box>
  )
}
