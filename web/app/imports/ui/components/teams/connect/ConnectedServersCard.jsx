// Connected servers (Slatebox Cloud only), on the team page for its owners and admins: the self-hosted
// servers paired with this team through Slatebox Cloud Connect (enterprise/server/connect-hub/admin.mjs).
// Shows nothing until the hub answers (it is off by default, and then connectHub.servers is refused).
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { CONNECT_WORDS, HUB_WORDS } from '../../../../api/common/connect-words.mjs'
import { CONNECT_DATA_FLOWS } from '../../../../api/common/connect-protocol.mjs'

const when = (d) => (d ? new Date(d).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '–')

export default function ConnectedServersCard() {
  const orgId = useTracker(() => Meteor.user({ fields: { orgId: 1 } })?.orgId || null, [])
  const [servers, setServers] = useState(null)
  const [error, setError] = useState(null)
  const load = useCallback(() => {
    if (!orgId) return
    Meteor.callAsync('connectHub.servers', orgId).then(setServers).catch(() => setServers(null))
  }, [orgId])
  useEffect(load, [load])
  if (!Array.isArray(servers)) return null
  const act = async (name, installId) => {
    if (name === 'connectHub.remove' && !window.confirm(`${HUB_WORDS.remove}? ${HUB_WORDS.removeNote}`)) return
    setError(null)
    try {
      await Meteor.callAsync(name, orgId, installId)
      load()
    } catch (e) {
      setError(e.reason || e.message)
    }
  }
  return (
    <Box component="section" aria-labelledby="team-connected-servers" sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 2 }} data-testid="connected-servers">
      <Typography id="team-connected-servers" sx={{ fontWeight: 700, mb: 0.5 }}>{HUB_WORDS.title}</Typography>
      <Typography
        sx={{
          color: "text.secondary",
          mb: 1.5
        }}>{HUB_WORDS.intro}</Typography>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {!servers.length && <Typography>{HUB_WORDS.none}</Typography>}
      {servers.map((server) => (
        <Box key={server.id} sx={{ py: 1.25, borderTop: '1px solid', borderColor: 'divider' }} data-connect-server={server.id} data-connect-status={server.status}>
          <Typography sx={{ fontWeight: 600 }}>{server.label} <Typography component="span" sx={{
            color: "text.secondary"
          }}>{server.origin} ({server.originVerified ? CONNECT_WORDS.consentAddressConfirmed : CONNECT_WORDS.consentAddressUnconfirmed})</Typography></Typography>
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>
            {`Key ${server.fingerprint} · version ${server.version || '–'} · last seen ${when(server.lastSeenAt)} · ${server.usage?.people ?? 0} people this month · ${server.usage?.requests ?? 0} agent requests, ${server.usage?.minutes ?? 0} listening minutes`}
          </Typography>
          {Object.keys(server.grants || {}).length > 0 && (
            <Typography variant="body2">{Object.entries(server.grants).map(([vendor, n]) => `${vendor}: ${n}`).join(' · ')}</Typography>
          )}
          <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
            {server.status === 'active' && <Button size="small" onClick={() => act('connectHub.suspend', server.id)}>{HUB_WORDS.suspend}</Button>}
            {server.status === 'suspended' && <Button size="small" onClick={() => act('connectHub.resume', server.id)}>{HUB_WORDS.resume}</Button>}
            <Button size="small" color="error" onClick={() => act('connectHub.remove', server.id)}>{HUB_WORDS.remove}</Button>
          </Box>
        </Box>
      ))}
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mt: 1.5
        }}>{HUB_WORDS.removeNote}</Typography>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mt: 0.5
        }}>{`What passes through Slatebox Cloud: ${CONNECT_DATA_FLOWS.map((f) => f.flow.toLowerCase()).join(', ')}.`}</Typography>
    </Box>
  );
}
