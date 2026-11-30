// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Turn a past Zoom meeting into a slate" (live.zoom.import): Find meetings lists the person's recent
// Zoom meetings (live.zoom.meetings, or those matching the words typed) to pick one, or a meeting id
// or words from its title (empty: the most recent meeting with a transcript); then the agent builds
// this slate from the meeting's transcript, or Zoom's summary of it (Build it from), read through the
// person's own Zoom connection. In Listen to a call (Zoom),
// and in the + menu (addmenu.import: ZoomImportEntry). Offered where the import is on and the
// person's Zoom card is connected (live.zoom.importReady); where it is on and Zoom is not connected,
// Listen to a call says so with the way to connect it, and the + menu shows nothing. Where their plan
// does not include it (a free Slatebox Cloud account), both show the upgrade notice with its action
// up front, never a form that is refused. After an import, Undo everything from this call takes the
// agent's updates back (live.undoAll on the import's session).
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { useAtomValue } from 'jotai'
import { Link } from 'react-router-dom'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import TextField from '@mui/material/TextField'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import FormControl from '@mui/material/FormControl'
import FormControlLabel from '@mui/material/FormControlLabel'
import FormLabel from '@mui/material/FormLabel'
import Typography from '@mui/material/Typography'
import DialogContentText from '@mui/material/DialogContentText'
import { currentSlate } from '/imports/ui/jotai/atoms'
import { paymentsHere } from '/imports/ui/components/billing/pay/pay-env.js'
import { UI_WORDS, ZOOM_WORDS, liveWords } from '../../common/live/words.mjs'
import { liveContext } from './live-context.js'
import { liveGate } from './gate-model.mjs'
import GateNotice from './GateAction'

/** live.zoom.importReady: { on, connected, available, code?, message?, gate? } | null (unknown, or not a person). */
export function useZoomImportReady(on = true) {
  const [ready, setReady] = useState(null)
  useEffect(() => {
    if (!on) return undefined
    let live = true
    Meteor.callAsync('live.zoom.importReady', {}).then((answer) => live && setReady(answer)).catch(() => live && setReady(null))
    return () => { live = false }
  }, [on])
  return ready
}

/** The upgrade notice where the person's plan does not include the import, else null. */
function importGate(ready, cloud) {
  if (!ready?.on || ready.available !== false) return null
  return liveGate({ status: ready, cloud, ...(ready.gate || {}), billingHere: paymentsHere() })
}

/** Undo everything from this call, for an import's session (after a confirm). */
function UndoImport({ sessionId }) {
  const { cloud } = liveContext()
  const [confirm, setConfirm] = useState(false)
  const [said, setSaid] = useState(null)
  const [done, setDone] = useState(false)
  async function undoAll() {
    setConfirm(false)
    try {
      const out = await Meteor.callAsync('live.undoAll', { sessionId })
      setSaid(out?.message || null)
      if (out?.ok || out?.code === 'nothing_to_undo') setDone(true)
    } catch (error) {
      setSaid(String(error?.reason || error?.message || UI_WORDS.failed))
    }
  }
  return (
    <Box sx={{ display: 'grid', gap: 0.5, justifyItems: 'start' }}>
      {!done && <Button size="small" onClick={() => setConfirm(true)} data-live-zoom-import-undo="">{liveWords({ cloud }).undoAll}</Button>}
      {said && <Typography variant="body2" role="status" aria-live="polite">{said}</Typography>}
      <Dialog open={confirm} onClose={() => setConfirm(false)} aria-labelledby="live-import-undo-title">
        <DialogTitle id="live-import-undo-title">{UI_WORDS.undoAllTitle}</DialogTitle>
        <DialogContent><DialogContentText>{UI_WORDS.undoAllBody}</DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(false)} autoFocus>{UI_WORDS.undoAllKeep}</Button>
          <Button color="error" onClick={undoAll}>{UI_WORDS.undoAllConfirm}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
UndoImport.propTypes = { sessionId: PropTypes.string.isRequired }

// "Mon, Nov 27, 10:00 AM · 20 min" in the person's own time zone
function meetingWhen(meeting) {
  const at = meeting?.startTime ? new Date(meeting.startTime) : null
  const when = at && !Number.isNaN(at.getTime()) ? at.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null
  return [when, Number.isFinite(meeting?.minutes) && meeting.minutes > 0 ? `${Math.round(meeting.minutes)} min` : null].filter(Boolean).join(' · ')
}
const meetingKey = (meeting) => meeting?.uuid || meeting?.meetingId || ''

/** The form: find and pick a meeting (or type one), what to build it from, then Build the slate. */
export default function PastMeetingImport({ shareId, onDone = null }) {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState(null)
  const [found, setFound] = useState(null)
  const [finding, setFinding] = useState(false)
  const [picked, setPicked] = useState('')
  const [prefer, setPrefer] = useState('transcript')
  const failed = (error) => {
    const code = error?.error || error?.code
    setSaid({ ok: false, text: String(error?.reason || error?.message || ZOOM_WORDS.importFailed), connect: code === 'not-connected' })
  }
  async function find() {
    if (finding || busy) return
    setFinding(true)
    setSaid(null)
    try {
      const out = await Meteor.callAsync('live.zoom.meetings', { ...(query.trim() && { query: query.trim() }) })
      const list = Array.isArray(out?.meetings) ? out.meetings.filter((m) => meetingKey(m)) : []
      setFound(list)
      setPicked(list[0] ? meetingKey(list[0]) : '')
    } catch (error) {
      setFound(null)
      failed(error)
    } finally {
      setFinding(false)
    }
  }
  async function go(e) {
    e?.preventDefault?.()
    if (busy || !shareId) return
    setBusy(true)
    setSaid(null)
    const meeting = picked && found ? found.find((m) => meetingKey(m) === picked) : null
    const which = meeting ? (meeting.uuid ? { uuid: meeting.uuid } : { meetingId: String(meeting.meetingId) }) : query.trim() ? { query: query.trim() } : {}
    try {
      const out = await Meteor.callAsync('live.zoom.import', { shareId, prefer, ...which })
      setSaid({ ok: Boolean(out?.ok), text: out?.message || ZOOM_WORDS.importNothing, connect: false, sessionId: out?.ok && out?.updates ? out.sessionId : null })
      if (out?.ok) onDone?.(out)
    } catch (error) {
      failed(error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Box component="form" onSubmit={go} sx={{ display: 'grid', gap: 1 }} data-live-zoom-import="">
      <Typography variant="subtitle2">{ZOOM_WORDS.importTitle}</Typography>
      <Typography variant="body2" color="text.secondary">{ZOOM_WORDS.importHint}</Typography>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <TextField size="small" label={ZOOM_WORDS.importField} helperText={ZOOM_WORDS.importFieldHint} value={query} sx={{ flex: '1 1 220px' }}
          onChange={(e) => setQuery(e.target.value)} inputProps={{ maxLength: 200 }} disabled={busy} />
        <Button size="small" variant="outlined" onClick={find} disabled={busy || finding} sx={{ mt: 0.5 }} data-live-zoom-find="">
          {finding ? ZOOM_WORDS.importFinding : ZOOM_WORDS.importFind}
        </Button>
      </Box>
      {found && !found.length && <Typography variant="body2" role="status">{ZOOM_WORDS.importNoneListed}</Typography>}
      {found && found.length > 0 && (
        <FormControl component="fieldset" disabled={busy} data-live-zoom-meetings="">
          <FormLabel component="legend" sx={{ fontSize: 13 }}>{ZOOM_WORDS.importListLabel}</FormLabel>
          <RadioGroup value={picked} onChange={(e) => setPicked(e.target.value)} sx={{ maxHeight: 240, overflowY: 'auto', flexWrap: 'nowrap' }}>
            {found.map((meeting) => (
              <FormControlLabel key={meetingKey(meeting)} value={meetingKey(meeting)} control={<Radio size="small" />} data-live-zoom-meeting=""
                label={<span><Typography component="span" variant="body2" sx={{ display: 'block' }}>{meeting.topic || 'Zoom meeting'}</Typography>
                  <Typography component="span" variant="caption" color="text.secondary">{meetingWhen(meeting)}</Typography></span>} />
            ))}
            <FormControlLabel value="" control={<Radio size="small" />} label={<Typography variant="body2">{ZOOM_WORDS.importTyped}</Typography>} />
          </RadioGroup>
        </FormControl>
      )}
      <FormControl component="fieldset" disabled={busy}>
        <FormLabel component="legend" sx={{ fontSize: 13 }}>{ZOOM_WORDS.importUse}</FormLabel>
        <RadioGroup row value={prefer} onChange={(e) => setPrefer(e.target.value)} data-live-zoom-prefer="">
          <FormControlLabel value="transcript" control={<Radio size="small" />} label={<Typography variant="body2">{ZOOM_WORDS.importUseTranscript}</Typography>} />
          <FormControlLabel value="summary" control={<Radio size="small" />} label={<Typography variant="body2">{ZOOM_WORDS.importUseSummary}</Typography>} />
        </RadioGroup>
      </FormControl>
      <Button type="submit" variant="contained" size="small" disabled={busy || !shareId} sx={{ justifySelf: 'start' }} data-live-zoom-import-go="">
        {busy ? ZOOM_WORDS.importing : ZOOM_WORDS.importAction}
      </Button>
      {said && <Typography variant="body2" role="status" aria-live="polite" color={said.ok ? 'text.primary' : 'error'}>{said.text}</Typography>}
      {said?.connect && <Button component={Link} to="/integrations" size="small" sx={{ justifySelf: 'start' }}>{ZOOM_WORDS.connectAction}</Button>}
      {said?.sessionId && <UndoImport key={said.sessionId} sessionId={said.sessionId} />}
    </Box>
  )
}
PastMeetingImport.propTypes = { shareId: PropTypes.string, onDone: PropTypes.func }

/** In Listen to a call, under Zoom: the form, or how to connect Zoom first, or nothing where the import is off. */
export function PastMeetingSection({ shareId }) {
  const { cloud } = liveContext()
  const ready = useZoomImportReady(Boolean(shareId))
  if (!ready?.on) return null
  const gate = importGate(ready, cloud)
  if (gate) {
    return (
      <Box sx={{ display: 'grid', gap: 0.5 }} data-live-zoom-import-gate="">
        <Typography variant="subtitle2">{ZOOM_WORDS.importTitle}</Typography>
        <GateNotice gate={gate} />
      </Box>
    )
  }
  if (!ready.connected) {
    return (
      <Box sx={{ display: 'grid', gap: 0.5 }} data-live-zoom-connect="">
        <Typography variant="subtitle2">{ZOOM_WORDS.importTitle}</Typography>
        <Typography variant="body2">{ZOOM_WORDS.importNotConnected}</Typography>
        <Button component={Link} to="/integrations" size="small" sx={{ justifySelf: 'start' }}>{ZOOM_WORDS.connectAction}</Button>
      </Box>
    )
  }
  return <PastMeetingImport shareId={shareId} />
}
PastMeetingSection.propTypes = { shareId: PropTypes.string }

/** addmenu.import: "Turn a past Zoom meeting into a slate" in the + menu, where it can run. */
export function ZoomImportEntry({ onDone, variant = 'row' }) {
  const { cloud } = liveContext()
  const slate = useAtomValue(currentSlate)
  const ready = useZoomImportReady(Boolean(slate?.shareId))
  const [open, setOpen] = useState(false)
  const gate = importGate(ready, cloud)
  // a plan without it: the entry opens the upgrade notice; else only once Zoom is connected
  if (!ready?.on || (!gate && !ready.connected) || !slate?.shareId) return null
  const openIt = () => { onDone?.(); setOpen(true) }
  const button = variant === 'dock'
    ? <ButtonBase onClick={openIt} data-import-zoom-open="" sx={{ whiteSpace: 'nowrap', fontSize: 13, px: 1, py: 0.5, fontWeight: 'fontWeightBold', color: 'primary.main', borderRadius: 1 }}>{ZOOM_WORDS.importTitle}</ButtonBase>
    : <button type="button" className="sb-btn" data-import-zoom-open="" onClick={openIt} style={{ marginTop: 6, marginLeft: 6, height: 'auto' }}>{ZOOM_WORDS.importTitle}</button>
  return (
    <>
      {button}
      <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby="live-zoom-import-title" maxWidth="sm" fullWidth>
        <DialogTitle id="live-zoom-import-title">{ZOOM_WORDS.importTitle}</DialogTitle>
        <DialogContent>{gate ? <GateNotice gate={gate} /> : <PastMeetingImport shareId={slate.shareId} />}</DialogContent>
        <DialogActions><Button onClick={() => setOpen(false)}>{UI_WORDS.close}</Button></DialogActions>
      </Dialog>
    </>
  )
}
ZoomImportEntry.propTypes = { onDone: PropTypes.func, variant: PropTypes.oneOf(['row', 'dock']) }
