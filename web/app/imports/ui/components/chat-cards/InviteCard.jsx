// "Invite GitHub onto this slate": the agent, what it may see here (only what you ask it, until you
// change that on its chip), and Invite (integrations.invite, the invite_integration_to_slate tool), with
// no new sign-in. Not connected yet: the Connect card instead, so the person connects it first.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { connectState, runInvite } from '../../../api/common/chat-intents/connect-card.mjs'
import ConnectCard from './ConnectCard'
import { VendorCardFrame, callAction, sayError, useConnectLink } from './connect-shared'

export default function InviteCard({ intent, shareId = null, onSettled = null }) {
  const cardId = intent?.args?.cardId
  const [link, loadError, reload] = useConnectLink(cardId, shareId)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  if (loadError) return <Typography variant="body2" role="alert" data-chat-card-error="">{loadError}</Typography>
  if (!link) return (
    <Typography variant="body2" data-chat-card-loading="" sx={{
      color: "text.secondary"
    }}>Checking {intent?.args?.vendor || 'it'}…</Typography>
  );
  if (connectState(link) !== 'connected') return <ConnectCard intent={intent} shareId={shareId} onSettled={onSettled} />
  const name = link.card?.name || cardId
  const invite = async () => {
    setBusy(true)
    setNote('')
    try {
      const outcome = await runInvite({ link, call: callAction, shareId })
      if (!outcome.ok) {
        setNote(outcome.message || '')
        return
      }
      onSettled?.(`${name} is on this slate. Ask it with @${name}.`)
      await reload()
    } catch (e) {
      setNote(sayError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <VendorCardFrame cardId={cardId} name={name} job={link.card?.job} data="invite">
      <Box data-invite-state={link.onSlate ? 'here' : 'invite'} sx={{ display: 'grid', gap: 0.5 }}>
        {link.onSlate
          ? <Typography variant="body2" role="status">{name} is on this slate. Ask it with @{link.onSlate.name || name}.</Typography>
          // Connected, but there is no agent of it to invite (Canva, Vanta: they work from Save to and Import): say so, no button.
          : !link.invite ? <Typography variant="body2" role="status" data-invite-none="">{name} is connected. It has no agent to invite onto a slate: use it from Save to or Import.</Typography>
          : <>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>Invite {name} onto this slate?</Typography>
            {link.card?.lands && <Typography variant="body2">{link.card.lands}</Typography>}
            <Typography variant="body2" data-invite-sees="" sx={{
              color: "text.secondary"
            }}>It may see only what you ask it. You can let it see your selection or the whole slate from its chip. Only you can ask it; anyone who can edit may keep or discard what it suggests.</Typography>
            {note && <Typography variant="body2" role="alert" sx={{
              color: "warning.main"
            }}>{note}</Typography>}
            <Box><Button size="small" variant="contained" disabled={busy} data-invite-go="" onClick={invite}>{busy ? 'Inviting…' : `Invite ${name}`}</Button></Box>
          </>}
      </Box>
    </VendorCardFrame>
  );
}
