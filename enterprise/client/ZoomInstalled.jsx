// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// /integrations/zoom/installed?flow=<id>: where Slatebox added from Zoom's side (the Zoom App
// Marketplace's Add button, or the listing's Direct Install URL) lands after Allow (routes.mjs
// INSTALLED_PAGE). Signed out or a guest: create an account here (the account form opens over this
// page) or sign in (and come back: login-return.mjs ?zoominstall=); then the page checks the install
// is this browser's (GET /connectors/oauth/claim with the install's cookie) and asks "Connect Zoom
// to this account?". Only Connect claims it (POST with the login token and the cookie); then the
// page offers the one step left, choosing what the Zoom agent may read (Integrations, on Zoom).
// A claim refused (too late, another browser, already done) says so, with the way to connect from
// Integrations.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { useTracker } from 'meteor/react-meteor-data'
import { Link, useSearchParams } from '/imports/ui/router'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import createAnonymousUser from '/imports/api/client/createAnonymousUser'
import { registrationDetails } from '/imports/ui/jotai/atoms'
import { zoomInstalledView, ZOOM_CHOOSE_PATH, ZOOM_HELP_URL, ZOOM_INSTALLED_WORDS as WORDS } from '../common/zoom-installed.mjs'

const CLAIM_PATH = '/connectors/oauth/claim'

async function claim(flowId) {
  const response = await fetch(CLAIM_PATH, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'X-Slatebox-Login-Token': Accounts._storedLoginToken() || '' },
    body: JSON.stringify({ flow: flowId }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || !body.ok) throw { code: body.error || 'failed', message: body.message || WORDS.failed }
  return body
}

async function preview(flowId) {
  const response = await fetch(`${CLAIM_PATH}?flow=${encodeURIComponent(flowId)}`, { credentials: 'same-origin', headers: { accept: 'application/json' } })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) return { ok: false, message: body.message || WORDS.failed }
  // an install of another kind (a Slack flow id typed here) is not this page's to finish
  return body.kind === 'zoom' ? { ok: true } : { ok: false, message: WORDS.failed }
}

export default function ZoomInstalled() {
  const [query] = useSearchParams()
  const flowId = query.get('flow') || ''
  const { user, loggingIn } = useTracker(() => ({ user: Meteor.user(), loggingIn: Meteor.loggingIn() }), [])
  const setRegistration = useSetAtom(registrationDetails)
  const [outcome, setOutcome] = useState(null)
  const [opening, setOpening] = useState(false)
  const [found, setFound] = useState(null)
  const [confirmed, setConfirmed] = useState(false)
  const tried = useRef(false)
  const looked = useRef(false)
  const view = zoomInstalledView({ flowId, user, loggingIn, preview: found, confirmed, outcome })

  useEffect(() => {
    if (view.kind !== 'checking' || looked.current) return
    looked.current = true
    preview(flowId).then(setFound).catch(() => setFound({ ok: false, message: WORDS.failed }))
  }, [view.kind, flowId])

  useEffect(() => {
    if (view.kind !== 'claiming' || tried.current) return
    tried.current = true
    claim(flowId).then(() => setOutcome({ ok: true })).catch((error) => setOutcome({ ok: false, code: error?.code, message: error?.message || WORDS.failed }))
  }, [view.kind, flowId])

  // An account, made here: a guest first if there is no one, then the account form over this page.
  async function makeAccount() {
    if (opening) return
    setOpening(true)
    try {
      if (!Meteor.userId()) await createAnonymousUser()
      setRegistration({ type: 'registration', registrationOpen: true, intent: 'signup', registrationMessage: WORDS.accountMessage })
    } catch {
      setOutcome({ ok: false, code: 'failed', message: WORDS.accountFailed })
    } finally {
      setOpening(false)
    }
  }

  return (
    <Box sx={{ maxWidth: 560, mx: 'auto', my: { xs: 3, md: 8 }, px: 2, display: 'grid', gap: 2 }} data-zoom-installed={view.kind}>
      <Typography component="h1" variant="h5" sx={{ fontWeight: 'fontWeightBold' }}>{view.title}</Typography>
      {view.lines.map((line) => <Typography key={line} variant="body1">{line}</Typography>)}
      {(view.kind === 'claiming' || view.kind === 'checking') && <CircularProgress size={24} aria-label={WORDS.finishing} />}
      {view.kind === 'confirm' && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" onClick={() => setConfirmed(true)} data-zoom-installed-connect="">{WORDS.connect}</Button>
          <Button variant="outlined" component={Link} to="/integrations">{WORDS.openIntegrations}</Button>
        </Box>
      )}
      {view.kind === 'sign-in' && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" onClick={makeAccount} disabled={opening} data-zoom-installed-signup="">{WORDS.makeAccount}</Button>
          <Button variant="outlined" component={Link} to={`/login?zoominstall=${encodeURIComponent(flowId)}`} data-zoom-installed-login="">{WORDS.signIn}</Button>
        </Box>
      )}
      {view.kind === 'done' && (
        <Box component="ol" sx={{ m: 0, pl: 3, display: 'grid', gap: 1 }} data-zoom-installed-steps="">
          {WORDS.nextSteps.map((step) => <Typography component="li" key={step} variant="body1">{step}</Typography>)}
        </Box>
      )}
      {view.kind === 'done' && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" component={Link} to={ZOOM_CHOOSE_PATH} data-zoom-installed-choose="">{WORDS.chooseTools}</Button>
          <Button variant="outlined" component={Link} to="/">{WORDS.openSlates}</Button>
        </Box>
      )}
      {(view.kind === 'refused' || view.kind === 'no-flow') && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" component={Link} to="/integrations">{WORDS.openIntegrations}</Button>
        </Box>
      )}
      <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>
        {WORDS.helpLead} <a href={ZOOM_HELP_URL} target="_blank" rel="noopener noreferrer">{WORDS.helpLink}</a>
      </Typography>
    </Box>
  );
}
