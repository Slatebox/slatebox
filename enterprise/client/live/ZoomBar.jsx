// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The slate inside Zoom's side panel (canvas.live, when the panel opened this slate: zoom-panel-model
// readPanel): Start listening, then the Listening bar, driven by live.zoom.state (the stream runs on
// the server that Zoom streams to, not in this page). Start runs live.zoom.prepare, then posts the
// notice in the meeting chat, then Zoom's startRTMS (Zoom asks the host where it must): never
// unannounced. Where the chat refuses the notice nothing starts: the person copies it into the chat
// and presses "I posted it: start listening". Pause and
// Stop ask the server and Zoom's stopRTMS; Resume is Start again (the call carries on). Undo, Undo
// everything, Opt out, Tell the agent and Catch up are the same actions as in the browser.
import React, { useCallback, useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import { paymentsHere } from '/imports/ui/components/billing/pay/pay-env.js'
import { UI_WORDS, ZOOM_WORDS, liveWords } from '../../common/live/words.mjs'
import { liveContext } from './live-context.js'
import { liveGate } from './gate-model.mjs'
import GateNotice from './GateAction'
import { startListening, stopListening, zoomBar } from './zoom-panel-model.mjs'
import { zoomClient } from './zoom-sdk.js'
import ListeningBar, { useTick } from './ListeningBar'

const PLACE = { position: 'fixed', left: 8, right: 8, bottom: 8, zIndex: 1250 }
const POLL_MS = 3000

// live.status for this slate (the plan, the switches, edit rights), as the browser's Listen button asks it
function useSlateStatus(shareId, on) {
  const [status, setStatus] = useState(null)
  useEffect(() => {
    if (!shareId || !on) return
    Meteor.callAsync('live.status', { shareId }).then(setStatus).catch(() => setStatus(null))
  }, [shareId, on])
  return status
}

export default function ZoomBar({ slate, canEdit, meetingUuid }) {
  const { cloud } = liveContext()
  const words = liveWords({ cloud })
  const shareId = slate?.shareId || null
  const status = useSlateStatus(shareId, Boolean(canEdit))
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const [notice, setNotice] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const view = zoomBar(state, { cloud })
  useTick(view.kind === 'bar')

  const load = useCallback(() => {
    Meteor.callAsync('live.zoom.state', { meetingUuid }).then(setState).catch(() => {})
  }, [meetingUuid])
  useEffect(() => {
    load()
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [load])

  const call = (method, input) => Meteor.callAsync(method, input)
  async function start(told = false) {
    if (busy) return
    setBusy(true)
    setProblem(null)
    setNotice(null)
    try {
      const { sdk } = await zoomClient()
      const out = await startListening({ sdk, call, meetingUuid, shareId, origin: window.location.origin, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, told: told === true })
      if (!out.ok && out.step === 'tell') setNotice(out.notice)
      else if (!out.ok) setProblem(out.message)
      load()
    } catch {
      setProblem(ZOOM_WORDS.notInMeeting)
    } finally {
      setBusy(false)
    }
  }
  async function stop(pause) {
    const { sdk } = await zoomClient().catch(() => ({ sdk: { stopRTMS: async () => {} } }))
    await stopListening({ sdk, call, meetingUuid, pause })
    load()
  }
  const run = (method) => async (extra = {}) => {
    if (!state?.sessionId) return
    const out = await call(method, { sessionId: state.sessionId, ...extra }).catch((error) => ({ message: error?.reason || error?.message }))
    if (out?.message) setProblem(out.message)
    load()
  }

  if (!canEdit) return null
  if (view.kind === 'bar') {
    return (
      <Box data-live="" data-live-zoom="">
        <ListeningBar bar={view.bar} cloud={cloud} notice=""
          onPause={() => stop(true)} onResume={() => start()} onStop={() => stop(false)}
          onUndo={() => run('live.undo')()} onUndoAll={() => run('live.undoAll')()}
          onOptOut={(speaker) => run('live.optOut')({ speaker })} onInstruct={(text) => run('live.instruct')({ text })}
          onCatchUp={() => run('live.catchUp')()} onClose={() => {}} />
      </Box>
    )
  }
  const unavailable = status && !status.available ? status.message : null
  // the upgrade notice with its action (a link opens in the person's browser, not inside Zoom)
  const gate = unavailable ? liveGate({ status, cloud, ...(status.gate || {}), billingHere: paymentsHere() }) : null
  const openUrl = (url) => { zoomClient().then(({ sdk }) => sdk.openUrl({ url })).catch(() => window.open(url, '_blank', 'noopener')) }
  return (
    <Paper elevation={3} sx={{ ...PLACE, p: 1.25, display: 'grid', gap: 0.75 }} data-live="" data-live-zoom="">
      {view.text && <Typography variant="body2" role="status" aria-live="polite">{view.text}</Typography>}
      {view.kind === 'ended' && view.undoAll && (
        <Button size="small" onClick={() => setConfirm(true)} sx={{ justifySelf: 'start' }} data-live-zoom-undo-all="">{words.undoAll}</Button>
      )}
      {unavailable && (gate ? <GateNotice gate={gate} openUrl={openUrl} /> : <Typography variant="body2" role="alert">{unavailable}</Typography>)}
      {!unavailable && view.kind !== 'waiting' && (
        <Button variant="contained" size="small" onClick={() => start()} disabled={busy || !status} sx={{ justifySelf: 'start' }} data-live-zoom-start="">
          {busy ? ZOOM_WORDS.starting : words.start}
        </Button>
      )}
      {problem && <Typography variant="body2" role="alert">{problem}</Typography>}
      {notice && (
        <>
          <Typography variant="caption">{ZOOM_WORDS.chatFailed}</Typography>
          <TextField size="small" value={notice} multiline slotProps={{ input: { readOnly: true } }} onFocus={(e) => e.target.select()} />
          <Button size="small" variant="outlined" onClick={() => start(true)} disabled={busy} sx={{ justifySelf: 'start' }} data-live-zoom-told="">{ZOOM_WORDS.chatToldAction}</Button>
        </>
      )}
      <Typography variant="caption" color="text.secondary">{words.privacy}</Typography>
      <Dialog open={confirm} onClose={() => setConfirm(false)} aria-labelledby="live-zoom-undo-all-title">
        <DialogTitle id="live-zoom-undo-all-title">{UI_WORDS.undoAllTitle}</DialogTitle>
        <DialogContent><DialogContentText>{UI_WORDS.undoAllBody}</DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(false)} autoFocus>{UI_WORDS.undoAllKeep}</Button>
          <Button color="error" onClick={() => { setConfirm(false); run('live.undoAll')() }}>{UI_WORDS.undoAllConfirm}</Button>
        </DialogActions>
      </Dialog>
    </Paper>
  )
}

ZoomBar.propTypes = { slate: PropTypes.object, canEdit: PropTypes.bool, meetingUuid: PropTypes.string.isRequired }
