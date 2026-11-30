// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Send to Vanta, beside a signed-off (attested) version: the app renders
// <EnterpriseSlot name="attestation.sendToVanta" attestationId={id} /> and this fills it. Paste the
// Vanta document's link, Send, and the version's PDF lands on that document (vanta.send); the
// places it already went are listed (vanta.sent). Renders nothing until an admin has entered
// Vanta's app; not connected yet, it offers Connect Vanta in the same click.
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { connectVanta } from './vanta'
import { RegionPicker, useVanta } from './VantaIntegration'

const errorText = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}
const when = (iso) => {
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

export default function SendToVanta({ attestationId }) {
  const { status, refresh } = useVanta()
  const [region, setRegion] = useState('us')
  const [documentRef, setDocumentRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [sent, setSent] = useState([])
  const loadSent = () => Meteor.callAsync('vanta.sent', { attestationId }).then((r) => setSent(r.deliveries || [])).catch(() => setSent([]))
  useEffect(() => { if (status?.connected && attestationId) loadSent() }, [status?.connected, attestationId])
  // Nothing until Vanta is set up here and this server can send signed-off versions.
  if (!status?.enabled || !status.configured || !status.sendable || !attestationId) return null
  const connect = () => {
    setNote('')
    setBusy(true)
    connectVanta({ region }).then((outcome) => {
      if (!outcome.ok) setNote(outcome.message || 'Vanta didn\'t finish connecting. Try again.')
      return refresh()
    }).catch((e) => setNote(errorText(e))).finally(() => setBusy(false))
  }
  const send = () => {
    setNote('')
    setBusy(true)
    Meteor.callAsync('vanta.send', { attestationId, document: documentRef.trim() }).then((r) => {
      setNote('Sent. Check it in Vanta and submit the document there.')
      setDocumentRef('')
      setSent((rows) => [{ documentId: r.documentId, url: r.url, fileName: r.fileName, sentAt: r.sentAt }, ...rows])
    }).catch((e) => {
      setNote(errorText(e))
      if (e?.error === 'needs_sign_in') refresh()
    }).finally(() => setBusy(false))
  }
  return (
    <Box data-send-to-vanta={status.connected ? 'connected' : 'none'} sx={{ display: 'grid', gap: 1 }}>
      <Typography variant="subtitle2">Send to Vanta</Typography>
      {status.connected ? (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <TextField size="small" label="Vanta document link" placeholder="https://app.vanta.com/documents/…" value={documentRef} onChange={(e) => setDocumentRef(e.target.value)}
            helperText="Open the document in Vanta and copy its address." inputProps={{ spellCheck: false, 'data-vanta-document': '' }} sx={{ flex: '1 1 260px' }} />
          <Button variant="contained" data-vanta-send="" disabled={busy || !documentRef.trim()} onClick={send}>{busy ? 'Sending…' : 'Send'}</Button>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <Typography variant="body2" sx={{ flex: '1 1 200px' }}>{status.status === 'needs_sign_in' ? 'Vanta needs you to connect again.' : 'Connect Vanta to send this version there.'}</Typography>
          <RegionPicker value={region} onChange={setRegion} regions={status.regions} disabled={busy} />
          <Button variant="outlined" data-vanta-connect="" disabled={busy} onClick={connect}>Connect Vanta</Button>
        </Box>
      )}
      {note && <Typography role="status" variant="body2">{note}</Typography>}
      {sent.length > 0 && (
        <Box component="ul" sx={{ m: 0, pl: 2.5 }} data-vanta-sent="">
          {sent.map((d) => (
            <Typography component="li" variant="body2" key={`${d.documentId}-${d.sentAt}`}>
              {d.url ? <Link href={d.url} target="_blank" rel="noopener noreferrer">{d.documentId}</Link> : d.documentId} · {when(d.sentAt)}
            </Typography>
          ))}
        </Box>
      )}
    </Box>
  )
}
SendToVanta.propTypes = { attestationId: PropTypes.string }
