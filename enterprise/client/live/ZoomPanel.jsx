// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// page.zoomPanel (/zoom/panel): Slatebox inside a Zoom meeting's Apps panel. One thing at a time
// (zoom-panel-model panelView): sign in (by Zoom's app context alone for a Zoom user who paired
// before; else the normal sign-in, back here after; or, where Google or single sign-on will not run in
// Zoom's window, a code from Slatebox in the person's own browser: zoom/sign-in.mjs). The code way asks first which account it signs Zoom in as ("This signs Zoom
// in as <email>. Continue?"), and the panel always says who is signed in, with "Not you? Sign out
// and forget this Zoom" inside Zoom. Then, once Zoom turned listening inside meetings on for this server (live.status zoom.panel
// and .rtms), the slate the agent builds: a new one, or one of the person's recent slates. The slate
// then opens as itself, in the panel (the canvas, with the Zoom bar: ZoomBar.jsx). Until Zoom turned
// it on, one sentence and the way that works now (Listen to a call in the browser). Outside Zoom, on
// a Zoom older than 6.5.5, or outside a meeting, it says so.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { useTracker } from 'meteor/react-meteor-data'
import { mayLeave, signOutHere } from '/imports/api/client/signOut'
import { useNavigate } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { ZOOM_WORDS } from '../../common/live/words.mjs'
import { forgetThisZoom, panelView, savePanel, zoomSignIn } from './zoom-panel-model.mjs'
import { zoomClient } from './zoom-sdk.js'

const storage = () => { try { return window.sessionStorage } catch { return null } }
const login = (options) => new Promise((resolve, reject) => {
  Accounts.callLoginMethod({ methodArguments: [options], userCallback: (error) => (error ? reject(error) : resolve()) })
})

export default function ZoomPanel() {
  const navigate = useNavigate()
  const user = useTracker(() => Meteor.user(), [])
  const loggingIn = useTracker(() => Meteor.loggingIn(), [])
  const signedIn = Boolean(user && !user.isAnonymous)
  const [flags, setFlags] = useState(null)
  const [zoom, setZoom] = useState(null)
  const [slates, setSlates] = useState(null)
  const [silent, setSilent] = useState(null)
  const [code, setCode] = useState('')
  const [codeState, setCodeState] = useState({ busy: false, message: null })
  const [shown, setShown] = useState(null)
  // the account a typed code would sign Zoom in as, while the panel asks "Continue?"
  const [confirmFor, setConfirmFor] = useState(null)
  const email = user?.emails?.[0]?.address || null

  useEffect(() => {
    if (!signedIn) return
    Meteor.callAsync('live.status', {}).then((s) => setFlags(s?.zoom || { rtms: false, panel: false })).catch(() => setFlags({ rtms: false, panel: false }))
  }, [signedIn])
  // ask Zoom once: signed out, so a Zoom user who paired is signed in by Zoom's app context alone;
  // signed in, for Not you? and the pieces once they are on for this person
  useEffect(() => {
    if (loggingIn || zoom) return
    zoomClient()
      .then(({ config, meetingUuid }) => setZoom({ inZoom: true, runningContext: config?.runningContext, clientVersion: config?.clientVersion, meetingUuid }))
      .catch(() => setZoom({ inZoom: false }))
  }, [loggingIn, zoom])
  useEffect(() => {
    if (signedIn || loggingIn || !zoom?.inZoom || silent) return
    setSilent('trying')
    zoomClient().then(({ sdk }) => zoomSignIn({ sdk, login })).then((out) => setSilent(out.ok ? 'done' : 'failed')).catch(() => setSilent('failed'))
  }, [signedIn, loggingIn, zoom?.inZoom, silent])
  const view = panelView({ flags, zoom, signedIn, loggingIn, silent })

  // first: which account the code signs Zoom in as (nothing is used yet); then Continue signs in
  async function signInWithCode(event, confirm = false) {
    event?.preventDefault?.()
    if (!code.trim() || codeState.busy) return
    setCodeState({ busy: true, message: null })
    const out = await zoomClient().then(({ sdk }) => zoomSignIn({ sdk, login, code, confirm })).catch(() => ({ ok: false, message: ZOOM_WORDS.notInZoom }))
    if (!confirm && out.code === 'confirm-account') {
      setConfirmFor({ email: out.email || null })
      setCodeState({ busy: false, message: null })
      return
    }
    setConfirmFor(null)
    setCodeState({ busy: false, message: out.ok ? null : out.message })
  }
  async function notMe() {
    setCodeState({ busy: true, message: null })
    // somebody else is at this Zoom: the account goes as with a class card, what this browser keeps of it too, asked first
    const leave = () => signOutHere({ forget: true, asked: true })
    const out = await zoomClient()
      .then(({ sdk }) => forgetThisZoom({ sdk, call: (method, input) => Meteor.callAsync(method, input), logout: leave, mayGo: mayLeave }))
      .catch(async () => ((await mayLeave()) ? leave() : { stayed: true }))
    if (out?.stayed) { setCodeState({ busy: false, message: null }); return }
    // forgotten: never signed straight back in by Zoom
    setSilent('failed')
    setFlags(null)
    setCode('')
    setCodeState({ busy: false, message: null })
  }
  async function openBrowser() {
    const url = `${window.location.origin}/zoom/panel`
    try {
      const { sdk } = await zoomClient()
      await sdk.openUrl({ url })
    } catch {
      window.open(url, '_blank', 'noopener')
    }
  }
  async function getCode() {
    setCodeState({ busy: true, message: null })
    try {
      const out = await Meteor.callAsync('live.zoom.signInCode', {})
      setShown(out.code)
      setCodeState({ busy: false, message: null })
    } catch (error) {
      setCodeState({ busy: false, message: String(error?.reason || error?.message || ZOOM_WORDS.notSetUp) })
    }
  }
  useEffect(() => {
    if (view.kind !== 'pick') return
    Meteor.callAsync('live.zoom.slates', {}).then((answer) => setSlates(answer?.slates || [])).catch(() => setSlates([]))
  }, [view.kind])

  const open = (path) => {
    savePanel(storage(), { meetingUuid: zoom.meetingUuid })
    navigate(path)
  }

  return (
    <Box sx={{ p: 2, display: 'grid', gap: 1.5, maxWidth: 520 }} data-zoom-panel={view.kind}>
      <Typography variant="h6" component="h1">{ZOOM_WORDS.panelTitle}</Typography>
      {signedIn && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }} data-zoom-panel-who="">
          <Typography variant="body2" color="text.secondary">{ZOOM_WORDS.signedInAs(email)}</Typography>
          {zoom?.inZoom && <Button size="small" onClick={notMe} disabled={codeState.busy} data-zoom-panel-not-me="">{ZOOM_WORDS.notYou}</Button>}
        </Box>
      )}
      {view.kind === 'sign-in' && (
        <>
          <Typography variant="body2">{view.text}</Typography>
          <Button variant="contained" href="/login?zoom=panel" sx={{ justifySelf: 'start' }}>{view.code ? ZOOM_WORDS.signInHere : ZOOM_WORDS.signInAction}</Button>
          {view.code && (
            <Box component="form" onSubmit={signInWithCode} sx={{ display: 'grid', gap: 1, mt: 1 }} data-zoom-panel-code="">
              <Typography variant="body2">{ZOOM_WORDS.signInBrowserHint}</Typography>
              <Button variant="outlined" onClick={openBrowser} sx={{ justifySelf: 'start' }}>{ZOOM_WORDS.openBrowser}</Button>
              <TextField size="small" label={ZOOM_WORDS.codeLabel} value={code} onChange={(e) => { setCode(e.target.value); setConfirmFor(null) }} autoComplete="one-time-code"
                inputProps={{ maxLength: 12, autoCapitalize: 'characters', spellCheck: false }} sx={{ maxWidth: 240 }} />
              {confirmFor ? (
                <Box sx={{ display: 'grid', gap: 1 }} role="alertdialog" aria-live="assertive" data-zoom-panel-confirm="">
                  <Typography variant="body2" fontWeight="bold">{ZOOM_WORDS.signInConfirm(confirmFor.email)}</Typography>
                  <Box sx={{ display: 'flex', gap: 1 }}>
                    <Button variant="contained" onClick={() => signInWithCode(null, true)} disabled={codeState.busy}>
                      {codeState.busy ? ZOOM_WORDS.codeSigningIn : ZOOM_WORDS.signInConfirmAction}
                    </Button>
                    <Button onClick={() => { setConfirmFor(null); setCode('') }} disabled={codeState.busy}>{ZOOM_WORDS.signInConfirmCancel}</Button>
                  </Box>
                </Box>
              ) : (
                <Button type="submit" variant="contained" disabled={!code.trim() || codeState.busy} sx={{ justifySelf: 'start' }}>
                  {codeState.busy ? ZOOM_WORDS.codeSigningIn : ZOOM_WORDS.codeAction}
                </Button>
              )}
              {codeState.message && <Typography variant="body2" role="alert">{codeState.message}</Typography>}
            </Box>
          )}
        </>
      )}
      {view.kind === 'off' && (
        <>
          <Typography variant="body2" data-zoom-panel-off="">{view.text}</Typography>
          <Button variant="outlined" onClick={() => navigate('/')} sx={{ justifySelf: 'start' }}>{ZOOM_WORDS.openSlatebox}</Button>
        </>
      )}
      {['not-in-zoom', 'old-client', 'not-in-meeting'].includes(view.kind) && <Typography variant="body2" role="status">{view.text}</Typography>}
      {view.kind === 'not-in-zoom' && view.code && (
        <Box sx={{ display: 'grid', gap: 1, mt: 1 }} data-zoom-panel-get-code="">
          <Typography variant="subtitle2" component="h2">{ZOOM_WORDS.signInCodeTitle}</Typography>
          <Typography variant="body2">{ZOOM_WORDS.signInCodeHint}</Typography>
          {shown
            ? <Typography variant="body1" fontWeight="bold" role="status" data-zoom-panel-code-shown="">{ZOOM_WORDS.signInCodeShown(shown)}</Typography>
            : <Button variant="contained" onClick={getCode} disabled={codeState.busy} sx={{ justifySelf: 'start' }}>{ZOOM_WORDS.signInCodeAction}</Button>}
          {codeState.message && <Typography variant="body2" role="alert">{codeState.message}</Typography>}
        </Box>
      )}
      {view.kind === 'pick' && (
        <>
          <Typography variant="body2">{ZOOM_WORDS.pickSlate}</Typography>
          <Button variant="contained" onClick={() => open('/new?empty=1')} sx={{ justifySelf: 'start' }} data-zoom-panel-new="">{ZOOM_WORDS.newSlate}</Button>
          <Typography variant="subtitle2">{ZOOM_WORDS.recent}</Typography>
          {slates && !slates.length && <Typography variant="body2" color="text.secondary">{ZOOM_WORDS.noRecent}</Typography>}
          {slates?.length > 0 && (
            <List dense disablePadding>
              {slates.map((s) => (
                <ListItemButton key={s.shareId} onClick={() => open(`/canvas/${encodeURIComponent(s.shareId)}`)}>
                  <ListItemText primary={s.name} />
                </ListItemButton>
              ))}
            </List>
          )}
        </>
      )}
    </Box>
  )
}
