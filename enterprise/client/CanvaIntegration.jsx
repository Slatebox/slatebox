// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Integrations page's Canva section (enterprise/server/canva): connect once in one click (Connect,
// Allow on Canva, done), what Slatebox may do there in plain words, and disconnect. Canva then shows
// in Export › Save to (a design you can edit, or a graphic) and in Import (From Canva). Where the
// server has no Canva integration yet, it says so and offers no Connect button.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { connectCanva } from './canva'
import { sectionSx, useSheet } from './sheet'

export const CANVA_NOT_SET_UP = 'Canva isn\'t set up on this server yet.'

const errorText = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

/** Canva for this person: { status, refresh, ready } (the Integrations page's tiles read it too). */
export function useCanvaStatus() {
  const [status, setStatus] = useState(null)
  const [ready, setReady] = useState(false)
  const refresh = () => Meteor.callAsync('canva.status', {}).then(setStatus).catch((e) => {
    enterpriseSlots.lockIfRefused(e)
    setStatus(null)
  }).finally(() => setReady(true))
  useEffect(() => { refresh() }, [])
  return { status, refresh, ready }
}

/** The Integrations page's Canva section (in Canva's side sheet there). */
export default function CanvaIntegration() {
  const { status, refresh: refreshOwn } = useCanvaStatus()
  const sheet = useSheet()
  const bare = Boolean(sheet?.bare)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const refresh = () => { sheet?.onChanged?.(); return refreshOwn() }
  if (!status?.enabled) return null
  const needsSignIn = status.status === 'needs_sign_in'
  let state = 'none'
  if (!status.configured) state = 'unset'
  else if (status.connected) state = 'connected'
  else if (needsSignIn) state = 'needs_sign_in'
  // Inside the click: the sign-in window opens at once (connectCanva).
  const connect = () => {
    setNote('')
    setBusy(true)
    connectCanva().then((outcome) => {
      if (!outcome.ok) setNote(outcome.message || 'Canva didn\'t finish connecting. Try again.')
      return refresh()
    }).catch((e) => setNote(errorText(e))).finally(() => setBusy(false))
  }
  const disconnect = () => Meteor.callAsync('canva.disconnect', {}).then(() => { setNote('Canva is disconnected. Designs you saved there and slates you brought in stay as they are.'); refresh() }).catch((e) => setNote(errorText(e)))
  return (
    <Box data-canva-integration={state} sx={sectionSx(bare)}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant={bare ? 'subtitle1' : 'h6'} component={bare ? 'h3' : 'h2'} sx={{ flex: 1, fontWeight: 700 }}>Save to and import from Canva</Typography>
        {status.configured && !status.connected && !needsSignIn && <Button variant="contained" data-canva-connect="" disabled={busy} onClick={connect}>{busy ? 'Connecting…' : 'Connect Canva'}</Button>}
        {(status.connected || needsSignIn) && !confirming && <Button color="error" data-canva-disconnect="" onClick={() => setConfirming(true)}>Disconnect</Button>}
      </Box>
      <Typography variant="body2" sx={{ mt: 0.5 }}>
        Save a slate to Canva as a design you can edit or as a graphic, from Export › Save to. Bring a Canva design in as notes you can edit, from Import.
      </Typography>
      <Typography
        variant="caption"
        component="p"
        data-canva-scope=""
        sx={{
          color: "text.secondary",
          mt: 0.75,
          mb: 0
        }}>
        Slatebox reads your designs, makes new designs from the files you send, and uploads pictures you send. It only acts when you click.
      </Typography>
      {!status.configured && <Typography variant="body2" sx={{ mt: 1 }} data-canva-unset="">{status.message || CANVA_NOT_SET_UP}</Typography>}
      {(status.connected || needsSignIn) && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mt: 1.25 }}>
          <Typography variant="body2" sx={{ flex: 1, minWidth: 200 }}>
            {needsSignIn ? 'Canva needs you to connect again.' : 'Connected.'}
          </Typography>
          {needsSignIn && <Button size="small" variant="contained" data-canva-reconnect="" disabled={busy} onClick={connect}>Connect again</Button>}
        </Box>
      )}
      {confirming && (
        <Box role="alertdialog" aria-label="Disconnect Canva?" sx={{ mt: 1 }}>
          <Typography variant="body2">Disconnect Canva? Slatebox&apos;s access ends at Canva. Designs you saved there and slates you brought in stay.</Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 0.5 }}>
            <Button size="small" variant="contained" color="error" data-canva-disconnect-yes="" onClick={() => { setConfirming(false); disconnect() }}>Disconnect</Button>
            <Button size="small" onClick={() => setConfirming(false)}>Cancel</Button>
          </Box>
        </Box>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 1 }}>{note}</Typography>}
    </Box>
  );
}
