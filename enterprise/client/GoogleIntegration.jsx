// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Google in the app (enterprise/server/google): its section on the Integrations page (connect once,
// what Slatebox may reach in plain words, when the Drive agent joins slates, disconnect), the slate
// export's "Save to Google Drive" and "Export to Google Docs" (the slate.export.google slot), the +
// menu's "Import from Google Drive" (addmenu.import), and the Drive agent's "Drive files" on its chip.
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
import ExportCard from '/imports/ui/components/slate/ExportCard.jsx'
import { currentSlate, globalMessage } from '/imports/ui/jotai/atoms'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { openExportWindow } from '/imports/api/client/exportWindow.mjs'
import { connectGoogle, pickFiles, preloadGoogle } from './google'
import { sectionSx, useSheet } from './sheet'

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
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.75, mb: 0 }} data-google-scope="">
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
          <TextField select size="small" label="Drive agent joins slates" value={row.rule} onChange={(e) => setRule(e.target.value)} sx={{ minWidth: 220 }} inputProps={{ 'data-google-rule': '' }}>
            <MenuItem value="ask">When I invite it</MenuItem>
            <MenuItem value="my_slates">On every slate I own</MenuItem>
          </TextField>
          {row.rule === 'my_slates' && <Typography variant="caption" color="text.secondary" component="div" sx={{ flexBasis: '100%' }}>It shows on those slates to everyone who can open them. Slates anyone with the link can view get it only when you invite it.</Typography>}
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
  )
}

// Runs fn once Google is connected: Connect Google first when not connected.
function useGoogleAction() {
  const setMessage = useSetAtom(globalMessage)
  const say = (text, line2, severity = 'info') => setMessage({ visible: true, text, line2, severity, autoHide: 6000 })
  const [status, refresh] = useGoogleStatus()
  const run = async (fn, { tab = null } = {}) => {
    if (!status?.enabled) return tab?.close()
    // No Google client on this server (Integrations says "Google is not set up on this server yet"):
    // nothing to connect to, so say that instead of Google's own "Missing required parameter client_id".
    if (!status.configured) {
      tab?.fail(GOOGLE_NOT_SET_UP, 'An admin of this server connects Google under Integrations.')
      return say(GOOGLE_NOT_SET_UP, undefined, 'warning')
    }
    try {
      if (!status.connected) {
        await connectGoogle(status.clientId)
        refresh()
      }
      await fn()
    } catch (e) {
      // The tab says what went wrong (never a blank page); the slate's page says it too.
      tab?.fail(errorText(e))
      say(errorText(e), undefined, 'error')
    }
  }
  // A tab for the result, opened inside the click (a tab opened after waiting is blocked as a pop-up),
  // showing Slatebox's steps until the result opens in it (api/client/exportWindow.mjs); only when Google
  // is connected already (otherwise Google's own window comes first).
  const tabNow = (title, steps) => (status?.connected ? openExportWindow({ title, steps }) : null)
  return { status, run, say, tabNow }
}

/** slate.export.google: "Save to Google Drive" and "Export to Google Docs" in the slate's export panel. */
export function GoogleExport({ onExport }) {
  const slate = useAtomValue(currentSlate)
  const { status, run, say, tabNow } = useGoogleAction()
  const [last, setLast] = useState(null)
  useEffect(() => { if (status?.enabled) preloadGoogle().catch(() => {}) }, [status?.enabled])
  useEffect(() => {
    if (!status?.connected || !slate?.shareId) return
    Meteor.callAsync('google.lastDoc', { shareId: slate.shareId }).then((answer) => setLast(answer?.url ? answer : null)).catch(() => {})
  }, [status?.connected, slate?.shareId])
  // Shown only where Google can be used: on, and set up on this server (a client id and secret).
  if (!status?.enabled || !status?.configured || !slate?.shareId) return null
  const png = () => new Promise((resolve) => onExport('png', { base64: true }, resolve))
  // The picture is drawn first; an empty one is not sent.
  const picture = async () => {
    const data = await png()
    if (!data) throw new Error('The picture of the slate could not be drawn.')
    return data
  }
  const show = (tab, url) => tab?.go(url)
  const saveToDrive = () => {
    const tab = tabNow('Saving to Google Drive…', ['Drawing the picture', 'Uploading', 'Opening in Drive'])
    run(async () => {
      say('Saving to Google Drive…')
      const data = await picture()
      tab?.step(1)
      const saved = await Meteor.callAsync('google.saveToDrive', { shareId: slate.shareId, format: 'png', data })
      tab?.step(2)
      say('Saved to Google Drive.', saved.webViewLink)
      show(tab, saved.webViewLink)
    }, { tab })
  }
  const exportDoc = (update) => {
    const tab = tabNow(update ? 'Updating your Google Doc…' : 'Exporting to Google Docs…', ['Drawing the picture', update ? 'Updating the Doc' : 'Making the Doc', 'Opening in Docs'])
    run(async () => {
      say(update ? 'Updating your Google Doc…' : 'Exporting to Google Docs…')
      const image = await png()
      tab?.step(1)
      const made = await Meteor.callAsync('google.exportDoc', { shareId: slate.shareId, image, ...(update && { update: true }) })
      setLast({ url: made.url, documentId: made.documentId })
      const done = update ? 'Google Doc updated' : 'Exported to Google Docs'
      say(made.picture === false && image ? `${done}, without the slate's picture (Google couldn't fetch it from this server).` : `${done}.`, made.url)
      tab?.step(2)
      show(tab, made.url)
    }, { tab })
  }
  // Its own card in the Export dialog (ExportCard: the same look as the dialog's other groups).
  return (
    <ExportCard title="Save to" description="A picture of the slate in your Google Drive, or a Google Doc of its notes and picture." data-export-card="google">
      <Box sx={{ mt: 'auto' }} />
      <Button variant="outlined" color="secondary" fullWidth data-google-save-drive="" onClick={saveToDrive}>Save to Google Drive</Button>
      <Box sx={{ display: 'grid', gridTemplateColumns: last ? '1fr 1fr' : '1fr', gap: 1 }}>
        <Button variant="outlined" color="secondary" fullWidth data-google-export-doc="" onClick={() => exportDoc(false)}>Export to Google Docs</Button>
        {last && <Button variant="outlined" color="secondary" fullWidth data-google-update-doc="" onClick={() => exportDoc(true)}>Update this Doc</Button>}
      </Box>
    </ExportCard>
  )
}

/** addmenu.import: "Import from Google Drive" in the + menu: the Picker, then one suggestion on the slate. */
export function GoogleImport({ onDone, variant = 'row' }) {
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
    return <ButtonBase onClick={go} data-import-google-open="" sx={{ whiteSpace: 'nowrap', fontSize: 13, px: 1, py: 0.5, fontWeight: 600, color: 'primary.main', borderRadius: 1 }}>Import from Google Drive</ButtonBase>
  }
  return <button type="button" className="sb-btn" data-import-google-open="" onClick={go} style={{ marginTop: 6, marginLeft: 6, height: 'auto' }}>Import from Google Drive</button>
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
      <Typography variant="caption" color="text.secondary" component="div">
        {files?.length ? `Reads: ${files.map((file) => file.name).join(', ')}` : 'It reads only the Drive files you pick for this slate.'}
      </Typography>
      <Button size="small" variant="outlined" sx={{ mt: 0.5 }} data-drive-files-pick="" onClick={pick}>Drive files</Button>
    </Box>
  )
}
