// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// /integrations/slack/installed?flow=<id>: where Add to Slack begun at Slack (the Marketplace's
// direct install link, the site's button) lands after Allow (routes.mjs INSTALLED_PAGE). Signed out
// or a guest: create an account here (the account form opens over this page) or sign in (and come
// back: login-return.mjs ?slack=); then the page reads which workspace the install is (GET
// /connectors/oauth/claim with the install's cookie) and asks "Connect workspace X to this account?".
// Only Connect claims it (POST with the login token and the cookie); then the page says what to do
// next in Slack and on a slate. A claim refused (too late, another browser, already done) says so, with the way to connect
// from Integrations.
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
import { slackInstalledView, SLACK_INSTALLED_WORDS as WORDS } from '../common/slack-installed.mjs'

export const CLAIM_PATH = '/connectors/oauth/claim'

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
  return { workspace: typeof body.workspace === 'string' ? body.workspace : null }
}

export default function SlackInstalled() {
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
  const view = slackInstalledView({ flowId, user, loggingIn, preview: found, confirmed, outcome })

  useEffect(() => {
    if (view.kind !== 'checking' || looked.current) return
    looked.current = true
    preview(flowId).then(setFound).catch(() => setFound({ ok: false, message: WORDS.failed }))
  }, [view.kind, flowId])

  useEffect(() => {
    if (view.kind !== 'claiming' || tried.current) return
    tried.current = true
    claim(flowId).then((out) => setOutcome({ ok: true, workspace: out.workspace || null })).catch((error) => setOutcome({ ok: false, code: error?.code, message: error?.message || WORDS.failed }))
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
    <Box sx={{ maxWidth: 560, mx: 'auto', my: { xs: 3, md: 8 }, px: 2, display: 'grid', gap: 2 }} data-slack-installed={view.kind}>
      <Typography component="h1" variant="h5" sx={{ fontWeight: 'fontWeightBold' }}>{view.title}</Typography>
      {view.lines.map((line) => <Typography key={line} variant="body1">{line}</Typography>)}
      {(view.kind === 'claiming' || view.kind === 'checking') && <CircularProgress size={24} aria-label={WORDS.finishing} />}
      {view.kind === 'confirm' && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" onClick={() => setConfirmed(true)} data-slack-installed-connect="">{WORDS.connect}</Button>
          <Button variant="outlined" component={Link} to="/integrations">{WORDS.openIntegrations}</Button>
        </Box>
      )}
      {view.kind === 'sign-in' && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" onClick={makeAccount} disabled={opening} data-slack-installed-signup="">{WORDS.makeAccount}</Button>
          <Button variant="outlined" component={Link} to={`/login?slack=${encodeURIComponent(flowId)}`} data-slack-installed-login="">{WORDS.signIn}</Button>
        </Box>
      )}
      {view.kind === 'done' && (
        <Box component="ol" sx={{ m: 0, pl: 3, display: 'grid', gap: 1 }} data-slack-installed-steps="">
          {WORDS.nextSteps.map((step) => <Typography component="li" key={step} variant="body1">{step}</Typography>)}
        </Box>
      )}
      {(view.kind === 'done' || view.kind === 'refused' || view.kind === 'no-flow') && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {view.kind === 'done' && <Button variant="contained" component={Link} to="/">{WORDS.openSlates}</Button>}
          <Button variant={view.kind === 'done' ? 'outlined' : 'contained'} component={Link} to="/integrations">{WORDS.openIntegrations}</Button>
        </Box>
      )}
      <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>
        {WORDS.helpLead} <a href="https://slatebox.com/integrations/slack/" target="_blank" rel="noopener noreferrer">{WORDS.helpLink}</a>
      </Typography>
    </Box>
  );
}
