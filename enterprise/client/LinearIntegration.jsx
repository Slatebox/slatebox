// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Integrations page's Linear section (enterprise/server/linear): connect once in one click
// (Connect, Authorize on Linear, done), what Slatebox may do there in plain words, the one-click
// offer to let recipes change project target dates (a second Authorize: Linear has no narrower
// access for a project's dates than write), and disconnect. This is Linear for recipes (the live
// roadmap, cycle boards, release maps and the digest's Linear frame); Linear's own agent for chat
// on a slate is under Agents. Free for everyone; where enterprise code is not running none of this
// exists (an empty slot).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import IntegrationLogo from './IntegrationLogo'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { connectLinear } from './linear'
import { sectionSx, useSheet } from './sheet'

export const LINEAR_NOT_SET_UP = 'Linear is not set up on this server yet. An admin adds it in Admin › AI control › Integration apps.'

const errorText = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

/** Linear for recipes, for this person: { status, refresh } (the Integrations page's tiles read it too). */
export function useLinearStatus() {
  const [status, setStatus] = useState(null)
  // answered once (status or refusal): the Integrations page waits for it before picking its tab
  const [ready, setReady] = useState(false)
  const refresh = () => Meteor.callAsync('linear.status', {}).then(setStatus).catch((e) => {
    enterpriseSlots.lockIfRefused(e)
    setStatus(null)
  }).finally(() => setReady(true))
  useEffect(() => { refresh() }, [])
  return { status, refresh, ready }
}

/** The Integrations page's Linear section (in Linear's side sheet there: no card of its own). */
export default function LinearIntegration() {
  const { status, refresh: refreshOwn } = useLinearStatus()
  const sheet = useSheet()
  const bare = Boolean(sheet?.bare)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const refresh = () => { sheet?.onChanged?.(); return refreshOwn() }
  if (!status?.enabled) return null
  const needsSignIn = status.status === 'needs_sign_in'
  let state = 'none'
  if (status.connected) state = 'connected'
  else if (needsSignIn) state = 'needs_sign_in'
  let connectedText = 'Connected.'
  if (needsSignIn) connectedText = 'Linear needs you to connect again. Your Linear recipes wait until you do.'
  else if (status.workspace) connectedText = `Connected to ${status.workspace}.`
  // Inside the click: the sign-in window opens at once (connectLinear).
  const connect = (projectDates = false) => {
    setNote('')
    setBusy(true)
    connectLinear({ projectDates }).then((outcome) => {
      if (!outcome.ok) setNote(outcome.message || 'Linear didn\'t finish connecting. Try again.')
      else if (projectDates) setNote('Recipes may change project target dates now. Each change still needs your permission on the recipe or your approval.')
      return refresh()
    }).catch((e) => setNote(errorText(e))).finally(() => setBusy(false))
  }
  const disconnect = () => Meteor.callAsync('linear.disconnect', {}).then(() => { setNote('Linear is disconnected. Recipes that read it wait until you connect again; the slates they made stay.'); refresh() }).catch((e) => setNote(errorText(e)))
  return (
    <Box data-linear-integration={state} sx={sectionSx(bare)}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        {!bare && <IntegrationLogo card="linear-recipes" decorative size={30} mark={18} radius="8px" />}
        <Typography variant={bare ? 'subtitle1' : 'h6'} component={bare ? 'h3' : 'h2'} sx={{ flex: 1, fontWeight: 700 }}>{bare ? 'For recipes' : 'Linear projects and issues'}</Typography>
        {!status.connected && !needsSignIn && <Button variant="contained" data-linear-connect="" disabled={busy || !status.configured} onClick={() => connect(false)}>{busy ? 'Connecting…' : 'Connect Linear'}</Button>}
        {(status.connected || needsSignIn) && !confirming && <Button color="error" data-linear-disconnect="" onClick={() => setConfirming(true)}>Disconnect</Button>}
      </Box>
      <Typography variant="body2" sx={{ mt: 0.5 }}>
        Keep a live roadmap, your team&apos;s cycle board and release maps from Linear on your slates, and add Linear to the weekly digest. Recipes read Linear as you, with your access there.
      </Typography>
      <Typography
        variant="caption"
        component="p"
        data-linear-scope=""
        sx={{
          color: "text.secondary",
          mt: 0.75,
          mb: 0
        }}>
        {status.projectDates
          ? 'Slatebox may move issues, add comments and change project target dates in Linear, and only when you allow it on a recipe or approve the change.'
          : 'Slatebox reads Linear, and moves issues or adds comments only when you allow it on a recipe or approve the change.'}
      </Typography>
      {!status.configured && <Typography variant="body2" sx={{ mt: 1 }}>{LINEAR_NOT_SET_UP}</Typography>}
      {(status.connected || needsSignIn) && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mt: 1.25 }}>
          <Typography variant="body2" sx={{ flex: 1, minWidth: 200 }}>
            {connectedText}
          </Typography>
          {needsSignIn && <Button size="small" variant="contained" data-linear-reconnect="" disabled={busy} onClick={() => connect(false)}>Connect again</Button>}
          {status.connected && !status.projectDates && (
            <Button size="small" variant="outlined" data-linear-project-dates="" disabled={busy} onClick={() => connect(true)}>Let recipes change project target dates</Button>
          )}
          {status.connected && !status.projectDates && (
            <Typography
              variant="caption"
              component="div"
              sx={{
                color: "text.secondary",
                flexBasis: '100%'
              }}>
              Moving a card on the live roadmap can then change that project&apos;s target date in Linear. Linear asks you to allow write access, because it has no narrower access for project dates; Slatebox still changes only the date, and only when you allow it.
            </Typography>
          )}
        </Box>
      )}
      {confirming && (
        <Box role="alertdialog" aria-label="Disconnect Linear?" sx={{ mt: 1 }}>
          <Typography variant="body2">Disconnect Linear? Slatebox&apos;s access ends at Linear, and recipes that read Linear wait until you connect again. The slates they made stay.</Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 0.5 }}>
            <Button size="small" variant="contained" color="error" data-linear-disconnect-yes="" onClick={() => { setConfirming(false); disconnect() }}>Disconnect</Button>
            <Button size="small" onClick={() => setConfirming(false)}>Cancel</Button>
          </Box>
        </Box>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 1 }}>{note}</Typography>}
    </Box>
  );
}
