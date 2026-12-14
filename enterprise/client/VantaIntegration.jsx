// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Integrations page's Vanta section (enterprise/server/vanta): connect once (pick the region of
// your Vanta account, Connect, Allow on Vanta), what Slatebox may do there, and disconnect. Sending
// a signed-off version happens from that version (Send to compliance tool, SendToCompliance). Shows only once an admin has
// entered Vanta's app in Admin › AI control › Integration apps.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import VendorLogo from '/imports/ui/components/VendorLogo.jsx'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { connectVanta } from './vanta'
import { sectionSx, useSheet } from './sheet'

const errorText = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

/** Vanta's connection for this person: status, connect (in the click), disconnect. */
export function useVanta() {
  const [status, setStatus] = useState(null)
  // answered once (status or refusal): the Integrations page waits for it before picking its tab
  const [ready, setReady] = useState(false)
  const refresh = () => Meteor.callAsync('vanta.status', {}).then(setStatus).catch((e) => {
    enterpriseSlots.lockIfRefused(e)
    setStatus(null)
  }).finally(() => setReady(true))
  useEffect(() => { refresh() }, [])
  return { status, refresh, ready }
}

export function RegionPicker({ value, onChange, regions = [], disabled = false }) {
  return (
    <TextField select size="small" label="Your Vanta region" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}
      sx={{ minWidth: 190 }} slotProps={{
      htmlInput: { 'data-vanta-region': '' }
    }}>
      {regions.map((r) => <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>)}
    </TextField>
  );
}

/** The Integrations page's Vanta section (in Vanta's side sheet there: no card of its own). */
export default function VantaIntegration() {
  const { status, refresh: refreshOwn } = useVanta()
  const sheet = useSheet()
  const bare = Boolean(sheet?.bare)
  const refresh = () => { sheet?.onChanged?.(); return refreshOwn() }
  const [region, setRegion] = useState('us')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  useEffect(() => { if (status?.region) setRegion(status.region) }, [status?.region])
  // Nothing until Vanta is set up here and this server can send signed-off versions.
  if (!status?.enabled || !status.configured || !status.sendable) return null
  const needsSignIn = status.status === 'needs_sign_in'
  const regionName = (status.regions || []).find((r) => r.id === status.region)?.name
  const connect = () => {
    setNote('')
    setBusy(true)
    connectVanta({ region }).then((outcome) => {
      if (!outcome.ok) setNote(outcome.message || 'Vanta didn\'t finish connecting. Try again.')
      return refresh()
    }).catch((e) => setNote(errorText(e))).finally(() => setBusy(false))
  }
  const disconnect = () => Meteor.callAsync('vanta.disconnect', {}).then(() => { setNote('Vanta is disconnected. Files you sent stay in Vanta.'); refresh() }).catch((e) => setNote(errorText(e)))
  let state = 'none'
  if (status.connected) state = 'connected'
  else if (needsSignIn) state = 'needs_sign_in'
  return (
    <Box data-vanta-integration={state} sx={sectionSx(bare)}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
          {!bare && <VendorLogo vendor="vanta" size={30} mark={18} radius="8px" decorative />}
          <Typography variant={bare ? 'subtitle1' : 'h6'} component={bare ? 'h3' : 'h2'} sx={{ fontWeight: 700 }}>{bare ? 'For signed-off versions' : 'Vanta evidence'}</Typography>
        </Box>
        {!status.connected && !needsSignIn && <RegionPicker value={region} onChange={setRegion} regions={status.regions} disabled={busy} />}
        {!status.connected && !needsSignIn && <Button variant="contained" data-vanta-connect="" disabled={busy} onClick={connect}>{busy ? 'Connecting…' : 'Connect Vanta'}</Button>}
        {(status.connected || needsSignIn) && !confirming && <Button color="error" data-vanta-disconnect="" onClick={() => setConfirming(true)}>Disconnect</Button>}
      </Box>
      <Typography variant="body2" sx={{ mt: 0.5 }}>
        Send a signed-off diagram version to the Vanta document you pick. Vanta gets its PDF: who reviewed it, when, the source commit and the content hash.
      </Typography>
      <Typography
        variant="caption"
        component="p"
        data-vanta-scope=""
        sx={{
          color: "text.secondary",
          mt: 0.75,
          mb: 0
        }}>
        Slatebox may only upload documents to Vanta, and only when you send one. It reads nothing else there.
      </Typography>
      {(status.connected || needsSignIn) && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mt: 1.25 }}>
          <Typography variant="body2" sx={{ flex: 1, minWidth: 200 }}>
            {needsSignIn ? 'Vanta needs you to connect again.' : `Connected${regionName ? ` (${regionName})` : ''}.`}
          </Typography>
          {needsSignIn && <Button size="small" variant="contained" data-vanta-reconnect="" disabled={busy} onClick={connect}>Connect again</Button>}
        </Box>
      )}
      {confirming && (
        <Box role="alertdialog" aria-label="Disconnect Vanta?" sx={{ mt: 1 }}>
          <Typography variant="body2">Disconnect Vanta? Slatebox&apos;s access ends at Vanta. Files you sent stay there.</Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 0.5 }}>
            <Button size="small" variant="contained" color="error" data-vanta-disconnect-yes="" onClick={() => { setConfirming(false); disconnect() }}>Disconnect</Button>
            <Button size="small" onClick={() => setConfirming(false)}>Cancel</Button>
          </Box>
        </Box>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 1 }}>{note}</Typography>}
    </Box>
  );
}
