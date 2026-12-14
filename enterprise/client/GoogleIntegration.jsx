// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Google in the app (enterprise/server/google): its section on the Integrations page (connect once,
// what Slatebox may reach in plain words, when the Drive agent joins slates, disconnect), the +
// menu's "Import from Google Drive" (addmenu.import), and the Drive agent's "Drive files" on its chip.
// Saving to Drive, Docs and Slides are Agent places entries now (the googledrive card's places, drawn by
// places/PlaceEntries in Export > Save to and the Present menu), like every other agent's.
// Free for everyone; where enterprise code is not running none of this exists (empty slots).
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import IntegrationLogo from './IntegrationLogo'
import { currentSlate, globalMessage } from '/imports/ui/jotai/atoms'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { connectGoogle, pickFiles, preloadGoogle } from './google'
import { sectionSx, useSheet } from './sheet'
import { dockLinkSx } from '/imports/ui/components/library/dockLink.mjs'

const errorText = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}
export const GOOGLE_NOT_SET_UP = 'Google is not set up on this server yet.'

// One answer from google.status per page view, shared by every Google control on it.
let statusPromise = null
export function googleStatus({ fresh = false } = {}) {
  if (fresh || !statusPromise) statusPromise = Meteor.callAsync('google.status', {}).catch((error) => {
    statusPromise = null
    enterpriseSlots.lockIfRefused(error)
    return null
  })
  return statusPromise
}

function useGoogleStatus() {
  const [status, setStatus] = useState(null)
  useEffect(() => {
    let live = true
    googleStatus().then((answer) => live && setStatus(answer))
    return () => { live = false }
  }, [])
  return [status, () => googleStatus({ fresh: true }).then(setStatus)]
}

/** The Integrations page's Google section (in Google's side sheet there: no card of its own). */
export default function GoogleIntegration({ integrations = [], onChanged }) {
  const [status, refresh] = useGoogleStatus()
  const bare = Boolean(useSheet()?.bare)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const row = integrations.find((integration) => integration.kind === 'google')
  useEffect(() => { if (status?.enabled && status?.configured) preloadGoogle().catch(() => {}) }, [status?.enabled, status?.configured])
  if (!status?.enabled) return null
  const connect = () => {
    setNote('')
    setBusy(true)
    connectGoogle(status.clientId).then(() => { refresh(); onChanged?.() }).catch((e) => setNote(errorText(e))).finally(() => setBusy(false))
  }
  const disconnect = () => Meteor.callAsync('integrations.disconnect', { integrationId: row.integrationId }).then((answer) => { setNote([answer?.say, answer?.note].filter(Boolean).join(' ')); refresh(); onChanged?.() }).catch((e) => setNote(errorText(e)))
  const setRule = (rule) => Meteor.callAsync('integrations.setRule', { integrationId: row.integrationId, rule }).then(() => onChanged?.()).catch((e) => setNote(errorText(e)))
  return (
    <Box data-google-integration={row ? row.status : 'none'} sx={sectionSx(bare)}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        {!bare && <IntegrationLogo card="googledrive" decorative size={30} mark={18} radius="8px" />}
        <Typography variant={bare ? 'subtitle1' : 'h6'} component={bare ? 'h3' : 'h2'} sx={{ flex: 1, fontWeight: 700 }}>{bare ? 'Drive and Docs' : 'Google Drive and Docs'}</Typography>
        {!row && <Button variant="contained" data-google-connect="" disabled={busy || !status.configured} onClick={connect}>{busy ? 'Connecting…' : 'Connect Google'}</Button>}
        {row && !confirming && <Button color="error" data-google-disconnect="" onClick={() => setConfirming(true)}>Disconnect</Button>}
      </Box>
      <Typography variant="body2" sx={{ mt: 0.5 }}>
        Save slates to your Drive, export them to Google Docs, bring Docs and sheets in as notes, and invite Google Drive onto a slate as an agent that reads the files you pick for it.
      </Typography>
      <Typography
        variant="caption"
        component="p"
        data-google-scope=""
        sx={{
          color: "text.secondary",
          mt: 0.75,
          mb: 0
        }}>
        Slatebox asks Google only for the files it makes and the files you pick. It cannot see the rest of your Drive.
      </Typography>
      {!status.configured && <Typography variant="body2" sx={{ mt: 1 }}>{GOOGLE_NOT_SET_UP}</Typography>}
      {row && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mt: 1.25 }}>
          <Typography variant="body2" sx={{ flex: 1, minWidth: 200 }}>
            {row.status === 'needs_sign_in' ? 'Google needs you to connect again.' : row.status === 'paused' ? 'Google Drive\'s tools changed: connect again to resume it.' : status.account ? `Connected as ${status.account}.` : 'Connected.'}
            {row.slateCount ? ` The Drive agent is on ${row.slateCount} ${row.slateCount === 1 ? 'slate' : 'slates'}.` : ''}
          </Typography>
          {['needs_sign_in', 'paused'].includes(row.status) && <Button size="small" variant="contained" data-google-reconnect="" onClick={connect}>Connect again</Button>}
          <TextField select size="small" label="Drive agent joins slates" value={row.rule} onChange={(e) => setRule(e.target.value)} sx={{ minWidth: 220 }} slotProps={{
            htmlInput: { 'data-google-rule': '' }
          }}>
            <MenuItem value="ask">When I invite it</MenuItem>
            <MenuItem value="my_slates">On every slate I own</MenuItem>
          </TextField>
          {row.rule === 'my_slates' && <Typography
            variant="caption"
            component="div"
            sx={{
              color: "text.secondary",
              flexBasis: '100%'
            }}>It shows on those slates to everyone who can open them. Slates anyone with the link can view get it only when you invite it.</Typography>}
        </Box>
      )}
      {confirming && (
        <Box role="alertdialog" aria-label="Disconnect Google?" sx={{ mt: 1 }}>
          <Typography variant="body2">Disconnect Google? Slatebox&apos;s access is revoked at Google and the Drive agent leaves every slate. Files already in your Drive stay.</Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 0.5 }}>
            <Button size="small" variant="contained" color="error" data-google-disconnect-yes="" onClick={() => { setConfirming(false); disconnect() }}>Disconnect</Button>
            <Button size="small" onClick={() => setConfirming(false)}>Cancel</Button>
          </Box>
        </Box>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 1 }}>{note}</Typography>}
    </Box>
  );
}

// Runs fn once Google is connected: Connect Google first when not connected.
function useGoogleAction() {
  const setMessage = useSetAtom(globalMessage)
  const say = (text, line2, severity = 'info') => setMessage({ visible: true, text, line2, severity, autoHide: 6000 })
  const [status, refresh] = useGoogleStatus()
  const run = async (fn) => {
    if (!status?.enabled) return
    // No Google client on this server (Integrations says "Google is not set up on this server yet"):
    // nothing to connect to, so say that instead of Google's own "Missing required parameter client_id".
    if (!status.configured) return say(GOOGLE_NOT_SET_UP, undefined, 'warning')
    try {
      if (!status.connected) {
        await connectGoogle(status.clientId)
        refresh()
      }
      await fn()
    } catch (e) {
      say(errorText(e), undefined, 'error')
    }
  }
  return { status, run, say }
}

/** addmenu.import: "Import from Google Drive" in the + menu: the Picker, then one suggestion on the slate. */
export function GoogleImport({ onDone, variant = 'row', dark = false }) {
  const slate = useAtomValue(currentSlate)
  const { status, run, say } = useGoogleAction()
  useEffect(() => { if (status?.enabled && status?.pickerReady) preloadGoogle({ picker: true }).catch(() => {}) }, [status?.enabled, status?.pickerReady])
  if (!status?.enabled || !status?.pickerReady || !slate?.shareId) return null
  const go = () => run(async () => {
    const [file] = await pickFiles({ clientId: status.clientId, apiKey: Meteor.settings.public?.google?.pickerApiKey, appId: Meteor.settings.public?.google?.appId, account: status.account || null })
    onDone?.()
    if (!file) return
    say(`Bringing in ${file.name}…`)
    const result = await Meteor.callAsync('google.importFile', { shareId: slate.shareId, fileId: file.id })
    say(`${result.name}: ${result.added.notes} ${result.added.notes === 1 ? 'note' : 'notes'} to keep or discard.`)
  })
  if (variant === 'dock') {
    return <ButtonBase onClick={go} data-import-google-open="" sx={dockLinkSx(dark)}>Import from Google Drive</ButtonBase>
  }
  return <button type="button" className="sb-btn" data-import-google-open="" onClick={go} style={{ marginTop: 6, marginLeft: 6, height: 'auto' }}>Import from Google Drive</button>
}

/**
 * chat.googlePicker: Ask Slatebox's "Choose in Google Picker" (the google.picker hook): Google's own Picker
 * from the person's click, connecting Google first where needed; onChosen gets the file (or null). The chat's
 * Google card sends it to google.importFile.
 */
export function ChatGooglePick({ onChosen, disabled = false, label = 'Choose in Google Picker' }) {
  const { status, run } = useGoogleAction()
  useEffect(() => { if (status?.enabled && status?.pickerReady) preloadGoogle({ picker: true }).catch(() => {}) }, [status?.enabled, status?.pickerReady])
  if (status && (!status.enabled || !status.configured || !status.pickerReady)) return (
    <Typography variant="body2" data-chat-google-pick="unset" sx={{
      color: "text.secondary"
    }}>{GOOGLE_NOT_SET_UP}</Typography>
  );
  const go = () => run(async () => {
    const [file] = await pickFiles({ clientId: status.clientId, apiKey: Meteor.settings.public?.google?.pickerApiKey, appId: Meteor.settings.public?.google?.appId, account: status.account || null })
    onChosen(file || null)
  })
  return <Button size="small" variant="contained" data-chat-google-pick="" disabled={disabled || !status} onClick={go}>{label}</Button>
}

/** On the Google Drive agent's chip (its owner only): the Drive files it may read on this slate. */
export function DriveFiles({ shareId }) {
  const { status, run, say } = useGoogleAction()
  const [files, setFiles] = useState(null)
  const live = useRef(true)
  useEffect(() => () => { live.current = false }, [])
  useEffect(() => {
    if (!shareId) return
    Meteor.callAsync('google.slateFiles', { shareId }).then((answer) => live.current && setFiles(answer.files || [])).catch(() => {})
  }, [shareId])
  useEffect(() => { if (status?.pickerReady) preloadGoogle({ picker: true }).catch(() => {}) }, [status?.pickerReady])
  if (!status?.pickerReady) return null
  const pick = () => run(async () => {
    const picked = await pickFiles({ clientId: status.clientId, apiKey: Meteor.settings.public?.google?.pickerApiKey, appId: Meteor.settings.public?.google?.appId, account: status.account || null, multiple: true })
    if (!picked.length) return
    const answer = await Meteor.callAsync('google.attachFiles', { shareId, files: picked })
    if (live.current) setFiles(answer.files)
    say(`Google Drive may read ${answer.files.length} ${answer.files.length === 1 ? 'file' : 'files'} on this slate.`)
  })
  return (
    <Box sx={{ mt: 1 }} data-drive-files={files?.length ?? 0}>
      <Typography variant="caption" component="div" sx={{
        color: "text.secondary"
      }}>
        {files?.length ? `Reads: ${files.map((file) => file.name).join(', ')}` : 'It reads only the Drive files you pick for this slate.'}
      </Typography>
      <Button size="small" variant="outlined" sx={{ mt: 0.5 }} data-drive-files-pick="" onClick={pick}>Drive files</Button>
    </Box>
  );
}
