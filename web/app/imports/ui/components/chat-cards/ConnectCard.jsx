// The Connect card Ask Slatebox answers "connect to PostHog" with (owner, 2026-12-04): the vendor's
// logo, what it is for and what lands on the slate, how the person signs in and what it costs, and
// one of four states (chat-intents/connect-card.mjs connectState):
//   connected  says so (and, on a slate it is not on yet, Invite here)
//   connect    Connect: the vendor's own sign-in in the person's window, then the tools it may use,
//              chosen here (integrations.discover, then integrations.connect), or on the Integrations page
//   add        no sign-in (Context7): Add puts it straight onto this slate (connectors.connect)
//   unset      "not set up on this server": nothing to click
// The person's click is the only thing that signs in or consents; an outside agent gets the same
// link (get_connect_link) to hand the person.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import { connectView, consentTools, runConnect, runInvite, saveConsent } from '../../../api/common/chat-intents/connect-card.mjs'
import { VendorCardFrame, callAction, sayError, signInRunner, useConnectLink } from './connect-shared'

export default function ConnectCard({ intent, shareId = null, onSettled = null }) {
  const cardId = intent?.args?.cardId
  const [link, loadError, reload] = useConnectLink(cardId, shareId)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  // After sign-in: the tools the person chooses for it (null until then).
  const [tools, setTools] = useState(null)
  const [done, setDone] = useState(false)
  if (loadError) return <Typography variant="body2" role="alert" data-chat-card-error="">{loadError}</Typography>
  if (!link) return (
    <Typography variant="body2" data-chat-card-loading="" sx={{
      color: "text.secondary"
    }}>Checking {intent?.args?.vendor || 'it'}…</Typography>
  );
  const view = connectView(link, { onSlate: Boolean(shareId) })

  const connect = async () => {
    setBusy(true)
    setNote('')
    // Read at the click: the enterprise chunk may have loaded after this card first showed.
    const runner = signInRunner()
    try {
      // No runner (enterprise code missing here): the Integrations page, in a new tab, is the way.
      if (!runner && link.connect?.actionId !== 'connectors.connect') {
        window.open(link.url, '_blank', 'noopener,noreferrer')
        return
      }
      const outcome = await runConnect({ link, call: callAction, signIn: runner, shareId })
      if (!outcome.ok) {
        setNote(outcome.message || '')
        return
      }
      if (outcome.next === 'consent') {
        setTools(await consentTools({ link, call: callAction }))
        return
      }
      setDone(true)
      onSettled?.(`${view.name} is ${link.connect?.actionId === 'connectors.connect' ? 'on this slate' : 'connected'}.`)
      await reload()
    } catch (e) {
      setNote(sayError(e))
    } finally {
      setBusy(false)
    }
  }
  const allow = async () => {
    setBusy(true)
    setNote('')
    try {
      await saveConsent({ link, call: callAction, tools })
      setTools(null)
      setDone(true)
      onSettled?.(`${view.name} is connected.`)
      await reload()
    } catch (e) {
      setNote(sayError(e))
    } finally {
      setBusy(false)
    }
  }
  const invite = async () => {
    setBusy(true)
    setNote('')
    try {
      await runInvite({ link, call: callAction, shareId })
      onSettled?.(`${view.name} is on this slate.`)
      await reload()
    } catch (e) {
      setNote(sayError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <VendorCardFrame cardId={cardId} name={view.name} job={view.job} data="connect">
      <Box data-connect-state={tools ? 'consent' : view.state} sx={{ display: 'grid', gap: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>{tools ? `Choose what ${view.name} may do` : view.heading}</Typography>
        {!tools && view.lands && <Typography variant="body2">{view.lands}</Typography>}
        {!tools && <Typography variant="body2" data-connect-signin="" sx={{
          color: "text.secondary"
        }}>{view.line}</Typography>}
        {!tools && view.cost && view.state !== 'unset' && <Typography variant="caption" data-connect-cost="" sx={{
          color: "text.secondary"
        }}>{view.cost}</Typography>}
        {tools && <Box component="ul" aria-label={`Tools ${view.name} may use`} sx={{ listStyle: 'none', p: 0, m: 0, maxHeight: 220, overflow: 'auto' }}>
          {tools.map((tool, i) => <li key={tool.name}>
            <FormControlLabel sx={{ m: 0 }} control={<Checkbox size="small" checked={tool.allow} onChange={(e) => setTools(tools.map((t, at) => (at === i ? { ...t, allow: e.target.checked } : t)))} />}
              label={<Typography variant="body2">{tool.title}{tool.group !== 'lookup' ? ' (makes changes, each on a card you approve)' : ''}{tool.destructive ? ' (deletes or closes things)' : ''}</Typography>} />
          </li>)}
        </Box>}
        {note && <Typography variant="body2" role="alert" sx={{
          color: "warning.main"
        }}>{note}</Typography>}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.25 }}>
          {tools && <Button size="small" variant="contained" disabled={busy} data-connect-allow="" onClick={allow}>{busy ? 'Connecting…' : 'Allow and connect'}</Button>}
          {!tools && !done && view.button && view.state !== 'connected' && <Button size="small" variant="contained" disabled={busy} data-connect-go={view.state} onClick={connect}>{busy ? 'Waiting for you to sign in…' : view.button}</Button>}
          {!tools && view.button && view.state === 'connected' && <Button size="small" variant="contained" disabled={busy} data-connect-invite="" onClick={invite}>{view.button}</Button>}
          {view.state !== 'unset' && view.url && <Button size="small" component="a" href={view.url} target="_blank" rel="noopener noreferrer" data-connect-link="">{view.state === 'connected' ? 'Manage in Integrations' : 'Open in Integrations'}</Button>}
        </Box>
      </Box>
    </VendorCardFrame>
  );
}
