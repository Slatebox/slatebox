// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Turn a past Zoom meeting into a slate" (live.zoom.import): a meeting id or words from its title
// (empty: the most recent meeting with a transcript), then the agent builds this slate from the
// meeting's transcript, read through the person's own Zoom connection. In Listen to a call (Zoom),
// and in the + menu (addmenu.import: ZoomImportEntry). Offered only where the import is on and the
// person's Zoom card is connected (live.zoom.importReady); where it is on and Zoom is not connected,
// Listen to a call says so with the way to connect it, and the + menu shows nothing.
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
import Typography from '@mui/material/Typography'
import { currentSlate } from '/imports/ui/jotai/atoms'
import { UI_WORDS, ZOOM_WORDS } from '../../common/live/words.mjs'

/** live.zoom.importReady: { on, connected } | null (unknown, or not a person). */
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

/** The form: a meeting, then Build the slate. */
export default function PastMeetingImport({ shareId, onDone = null }) {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState(null)
  async function go(e) {
    e?.preventDefault?.()
    if (busy || !shareId) return
    setBusy(true)
    setSaid(null)
    try {
      const out = await Meteor.callAsync('live.zoom.import', { shareId, ...(query.trim() && { query: query.trim() }) })
      setSaid({ ok: Boolean(out?.ok), text: out?.message || ZOOM_WORDS.importNothing, connect: false })
      if (out?.ok) onDone?.(out)
    } catch (error) {
      const code = error?.error || error?.code
      setSaid({ ok: false, text: String(error?.reason || error?.message || ZOOM_WORDS.importFailed), connect: code === 'not-connected' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Box component="form" onSubmit={go} sx={{ display: 'grid', gap: 1 }} data-live-zoom-import="">
      <Typography variant="subtitle2">{ZOOM_WORDS.importTitle}</Typography>
      <Typography variant="body2" color="text.secondary">{ZOOM_WORDS.importHint}</Typography>
      <TextField size="small" label={ZOOM_WORDS.importField} helperText={ZOOM_WORDS.importFieldHint} value={query}
        onChange={(e) => setQuery(e.target.value)} inputProps={{ maxLength: 200 }} disabled={busy} />
      <Button type="submit" variant="contained" size="small" disabled={busy || !shareId} sx={{ justifySelf: 'start' }} data-live-zoom-import-go="">
        {busy ? ZOOM_WORDS.importing : ZOOM_WORDS.importAction}
      </Button>
      {said && <Typography variant="body2" role="status" aria-live="polite" color={said.ok ? 'text.primary' : 'error'}>{said.text}</Typography>}
      {said?.connect && <Button component={Link} to="/integrations" size="small" sx={{ justifySelf: 'start' }}>{ZOOM_WORDS.connectAction}</Button>}
    </Box>
  )
}
PastMeetingImport.propTypes = { shareId: PropTypes.string, onDone: PropTypes.func }

/** In Listen to a call, under Zoom: the form, or how to connect Zoom first, or nothing where the import is off. */
export function PastMeetingSection({ shareId }) {
  const ready = useZoomImportReady(Boolean(shareId))
  if (!ready?.on) return null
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
  const slate = useAtomValue(currentSlate)
  const ready = useZoomImportReady(Boolean(slate?.shareId))
  const [open, setOpen] = useState(false)
  if (!ready?.on || !ready.connected || !slate?.shareId) return null
  const openIt = () => { onDone?.(); setOpen(true) }
  const button = variant === 'dock'
    ? <ButtonBase onClick={openIt} data-import-zoom-open="" sx={{ whiteSpace: 'nowrap', fontSize: 13, px: 1, py: 0.5, fontWeight: 'fontWeightBold', color: 'primary.main', borderRadius: 1 }}>{ZOOM_WORDS.importTitle}</ButtonBase>
    : <button type="button" className="sb-btn" data-import-zoom-open="" onClick={openIt} style={{ marginTop: 6, marginLeft: 6, height: 'auto' }}>{ZOOM_WORDS.importTitle}</button>
  return (
    <>
      {button}
      <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby="live-zoom-import-title" maxWidth="sm" fullWidth>
        <DialogTitle id="live-zoom-import-title">{ZOOM_WORDS.importTitle}</DialogTitle>
        <DialogContent><PastMeetingImport shareId={slate.shareId} /></DialogContent>
        <DialogActions><Button onClick={() => setOpen(false)}>{UI_WORDS.close}</Button></DialogActions>
      </Dialog>
    </>
  )
}
ZoomImportEntry.propTypes = { onDone: PropTypes.func, variant: PropTypes.oneOf(['row', 'dock']) }
