// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Connect: one row per integration the recipe needs and is not connected yet, each saying in plain words
// what it is given, then one button. GitHub, Slack, Linear and Microsoft go in this same tab (no window to block,
// which also works on a phone) and come back to this step: GitHub's install screen with the install's
// id in Slatebox's signed state, Slack's and Linear's sign-in naming the install (their Connect takes
// installId). Google's sign-in stays its own small window (Google's Picker needs this page). Where an
// integration is not set up on this server: an admin gets a link that comes back here, anyone else a
// link to send their admin. An organization that approves apps first: "Check again".
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import useServerAdmin from '/imports/ui/common/useServerAdmin'
import { VendorName } from '/imports/ui/components/VendorLogo.jsx'
import { claimFlow } from '../../../signin'
import { connectGoogle, preloadGoogle } from '../../../google'
import { refreshCatalog } from '../../availability'
import { notSetUpWords } from '../../recipesModel.mjs'
import { adminSetupLink } from '../wizardModel.mjs'
import StepActions from './StepActions'

// Slatebox's own sign-ins, in this tab: the server makes the flow for this install, this page claims it, the tab goes to the vendor.
const SIGN_INS = { slack: 'slack.connect', linear: 'linear.connect', microsoft: 'microsoft.connect' }
// Sign-ins whose server says first whether its app is set up (no Connect button that can only fail).
const SET_UP_CHECKS = { microsoft: 'microsoft.status' }

function Row({ row, installId, path, refresh, waiting }) {
  const admin = useServerAdmin()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [google, setGoogle] = useState(null)
  const [copied, setCopied] = useState(false)
  // null: asking; true or false: whether the vendor's app is set up (and turned on) on this server
  const [setUp, setSetUp] = useState(null)
  const check = SET_UP_CHECKS[row.vendor]
  useEffect(() => {
    if (!check || row.connected) return undefined
    let live = true
    Meteor.callAsync(check, {}).then((s) => live && setSetUp(Boolean(s?.enabled !== false && s?.configured)), () => live && setSetUp(false))
    return () => { live = false }
  }, [check, row.connected])
  // Google's window must open inside the click: its client and script are loaded ahead of it.
  useEffect(() => {
    if (row.vendor !== 'google' || row.connected) return undefined
    let live = true
    Meteor.callAsync('google.status', {}).then((s) => { if (!live) return; setGoogle(s || { configured: false }); if (s?.configured) preloadGoogle().catch(() => {}) }, () => live && setGoogle({ configured: false }))
    return () => { live = false }
  }, [row.vendor, row.connected])
  async function go() {
    setNote(''); setBusy(true)
    try {
      if (row.vendor === 'github') { window.location.assign(row.url); return }
      if (row.vendor === 'google') {
        await connectGoogle(google.clientId)
        refreshCatalog()
        await refresh()
        setBusy(false)
        return
      }
      const started = await Meteor.callAsync(SIGN_INS[row.vendor], { installId })
      window.location.assign(await claimFlow(started.flowId))
    } catch (e) {
      setNote(e?.reason || e?.message || `${row.name} didn't start connecting. Try again.`)
      setBusy(false)
    }
  }
  const notSetUp = (row.vendor === 'github' && !row.url) || (row.vendor === 'google' && google && !google.configured) || (Boolean(check) && setUp === false)
  const adminLink = adminSetupLink(path)
  async function copyAsk() {
    try { await navigator.clipboard.writeText(`${String(Meteor.absoluteUrl()).replace(/\/$/, '')}${adminLink}`); setCopied(true) } catch { setCopied(false) }
  }
  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1 }} data-install-connect={row.vendor}>
      <Typography sx={{
        fontWeight: 700
      }}><VendorName vendor={row.vendor}>{row.name}{row.connected ? ': connected' : ''}</VendorName></Typography>
      <Typography variant="body2">{row.access}</Typography>
      {!row.connected && waiting && <Typography role="status" variant="body2">Waiting for approval. Check again once they approve.</Typography>}
      {!row.connected && !notSetUp && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" disableElevation onClick={go} disabled={busy || (row.vendor === 'google' && !google) || (Boolean(check) && setUp === null)} data-recipe-connect={row.vendor}>{busy ? 'Connecting…' : `Connect ${row.name}`}</Button>
          {waiting && <Button onClick={refresh}>Check again</Button>}
        </Box>
      )}
      {!row.connected && notSetUp && (
        <Box sx={{ display: 'grid', gap: 1, justifyItems: 'start' }} data-recipe-not-set-up={row.vendor}>
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>{notSetUpWords(row.vendor, { admin: admin === true })}</Typography>
          {admin === true
            ? <Button component={RouterLink} to={adminLink} variant="contained" disableElevation data-recipe-setup={row.vendor}>Set it up</Button>
            : <Button variant="outlined" onClick={copyAsk} data-recipe-ask-admin={row.vendor}>{copied ? 'Link copied: send it to your admin' : 'Ask an admin: copy the link'}</Button>}
        </Box>
      )}
      {note && <Typography role="alert" color="error" variant="body2">{note}</Typography>}
    </Box>
  );
}

export default function Connect({ view, busy, refresh, installId, note = null }) {
  const rows = view.connect || []
  return (
    <Box sx={{ display: 'grid', gap: 1.5 }}>
      {rows.map((row) => <Row key={row.vendor} row={row} installId={installId} path={view.path} refresh={refresh} waiting={note?.tone === 'waiting' && note.vendor === row.vendor} />)}
      <StepActions>
        <Button onClick={refresh} disabled={Boolean(busy)}>Check again</Button>
      </StepActions>
    </Box>
  )
}
