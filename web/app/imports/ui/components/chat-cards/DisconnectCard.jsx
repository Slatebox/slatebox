// "Disconnect GitHub": destructive, so nothing happens until the person confirms here. Confirm runs
// the link's own disconnect (integrations.disconnect for an integration, the vendor's own for Canva or
// Vanta) or, for "remove GitHub from this slate", takes its agent off this slate (connectors.disconnect).
// Cancel runs nothing. An agent on this slate named by its own connection (a custom MCP server too) is removed without
// a gallery read. Removed from this slate by chat, its agent's "Show <agent> in your menus?" card goes too, at once
// and after a reload, the same as Remove on the agent's chip (AgentsOnSlate, removedAgentCards).
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { runDisconnect, runSlateAgentRemove } from '../../../api/common/chat-intents/connect-card.mjs'
import { VendorCardFrame, callAction, sayError, useConnectLink } from './connect-shared'
import { removedIntegrationsAtom } from '../agentPresenceAtoms.mjs'
import { rememberRemovedAgentCard } from '../presence/removedAgentCards.mjs'

// An agent on this slate named in words ("remove Walk Ideas", "take DeepWiki off this slate"): the intent names its own
// connection, so a custom MCP server with no gallery card is removed the same way (r2w4-1213 walk B).
export default function DisconnectCard(props) {
  return props.intent?.args?.connectionId ? <SlateAgentRemoveCard {...props} /> : <VendorDisconnectCard {...props} />
}

function SlateAgentRemoveCard({ intent, onSettled = null }) {
  const name = intent?.args?.vendor || 'This agent'
  const cardId = intent?.args?.cardId || null
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [settled, setSettled] = useState(null)
  const setRemovedIntegrations = useSetAtom(removedIntegrationsAtom)
  const confirm = async () => {
    setBusy(true)
    setNote('')
    try {
      const outcome = await runSlateAgentRemove({ args: intent.args, call: callAction })
      if (!outcome.ok) {
        setNote(outcome.message || '')
        return
      }
      const gone = outcome.removedIntegrationId
      if (gone) {
        setRemovedIntegrations((ids) => (ids.includes(gone) ? ids : [...ids, gone]))
        rememberRemovedAgentCard(Meteor.userId(), gone)
      }
      const said = `${name} left this slate.`
      setSettled(said)
      onSettled?.(said)
    } catch (e) {
      setNote(sayError(e))
    } finally {
      setBusy(false)
    }
  }
  const cancel = () => {
    const said = `Kept ${name} on this slate.`
    setSettled(said)
    onSettled?.(said)
  }
  return (
    <VendorCardFrame cardId={cardId} name={name} data="disconnect">
      <Box data-disconnect-from="slate" data-disconnect-agent="" sx={{ display: 'grid', gap: 0.5 }}>
        {settled && <Typography variant="body2" role="status">{settled}</Typography>}
        {!settled && <>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>Remove {name} from this slate?</Typography>
          <Typography variant="body2">Its suggestions still waiting here go with it. It stays connected for your other slates.</Typography>
          {note && <Typography variant="body2" role="alert" sx={{
            color: "warning.main"
          }}>{note}</Typography>}
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            <Button size="small" variant="contained" color="error" disabled={busy} data-disconnect-confirm="" onClick={confirm}>{busy ? 'Removing…' : 'Remove'}</Button>
            <Button size="small" disabled={busy} data-disconnect-cancel="" onClick={cancel}>Cancel</Button>
          </Box>
        </>}
      </Box>
    </VendorCardFrame>
  );
}

function VendorDisconnectCard({ intent, shareId = null, onSettled = null }) {
  const cardId = intent?.args?.cardId
  const from = intent?.args?.from === 'slate' ? 'slate' : 'account'
  const [link, loadError] = useConnectLink(cardId, shareId)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [settled, setSettled] = useState(null)
  const setRemovedIntegrations = useSetAtom(removedIntegrationsAtom)
  if (loadError) return <Typography variant="body2" role="alert" data-chat-card-error="">{loadError}</Typography>
  if (!link) return (
    <Typography variant="body2" data-chat-card-loading="" sx={{
      color: "text.secondary"
    }}>Checking {intent?.args?.vendor || 'it'}…</Typography>
  );
  const name = link.card?.name || cardId
  const possible = from === 'slate' ? Boolean(link.onSlate) : Boolean(link.disconnect)
  const confirmLabel = from === 'slate' ? 'Remove' : 'Disconnect'
  const confirm = async () => {
    setBusy(true)
    setNote('')
    try {
      const outcome = await runDisconnect({ link, call: callAction, from })
      if (!outcome.ok) {
        setNote(outcome.message || '')
        return
      }
      const gone = from === 'slate' ? outcome.removedIntegrationId : null
      if (gone) {
        setRemovedIntegrations((ids) => (ids.includes(gone) ? ids : [...ids, gone]))
        rememberRemovedAgentCard(Meteor.userId(), gone)
      }
      const said = from === 'slate' ? `${name} left this slate.` : `${name} is disconnected.`
      setSettled(said)
      onSettled?.(said)
    } catch (e) {
      setNote(sayError(e))
    } finally {
      setBusy(false)
    }
  }
  const cancel = () => {
    const said = from === 'slate' ? `Kept ${name} on this slate.` : `Kept ${name} connected.`
    setSettled(said)
    onSettled?.(said)
  }
  return (
    <VendorCardFrame cardId={cardId} name={name} job={link.card?.job} data="disconnect">
      <Box data-disconnect-from={from} sx={{ display: 'grid', gap: 0.5 }}>
        {settled && <Typography variant="body2" role="status">{settled}</Typography>}
        {!settled && !possible && <Typography variant="body2">{from === 'slate' ? `${name} isn't on this slate.` : `${name} isn't connected, so there is nothing to disconnect.`}</Typography>}
        {!settled && possible && <>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>{from === 'slate' ? `Remove ${name} from this slate?` : `Disconnect ${name}?`}</Typography>
          <Typography variant="body2">{from === 'slate'
            ? 'Its suggestions still waiting here go with it. It stays connected for your other slates.'
            : 'It leaves every slate it is on, its waiting suggestions are discarded, and your sign-in is ended. Work you kept stays.'}</Typography>
          {note && <Typography variant="body2" role="alert" sx={{
            color: "warning.main"
          }}>{note}</Typography>}
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            <Button size="small" variant="contained" color="error" disabled={busy} data-disconnect-confirm="" onClick={confirm}>{busy ? 'Disconnecting…' : confirmLabel}</Button>
            <Button size="small" disabled={busy} data-disconnect-cancel="" onClick={cancel}>Cancel</Button>
          </Box>
        </>}
      </Box>
    </VendorCardFrame>
  );
}
