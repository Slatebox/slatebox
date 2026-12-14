// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Import from SharePoint or OneDrive, inside the app's Import a diagram dialog (the
// diagramimport.sources slot): shown only where the server has the Microsoft app (an admin added it
// once in Integration apps). Connect is one click (Accept on Microsoft's page); then pick a recent
// file, search, open a SharePoint site's libraries, or paste a file's link, and the diagram is drawn
// as notes, lines and frames, on a new slate or beside the open one. Free for everyone.
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { claimFlow, followSignIn, openSignInWindow } from './signin'
import { CLOSED_FOCUSED_GRACE_MS } from './signin-watch.mjs'
import { MICROSOFT_CHAT_NOT_FINISHED, MICROSOFT_NOT_FINISHED } from '../common/microsoft-words.mjs'

/** Must be called inside the click: the sign-in window opens at once. → { ok, code?, message? } */
export async function connectMicrosoft({ onPending = () => {} } = {}) {
  const win = openSignInWindow()
  try {
    const started = await Meteor.callAsync('microsoft.connect', {})
    // Closing the window (focus back here as it reads closed) resets Connect in seconds, not 12 s. A page that cut the
    // window off would read closed while the person is still in it (no focus here), and keeps the long rules.
    const follow = followSignIn(win, started, { closedFocusedGraceMs: CLOSED_FOCUSED_GRACE_MS })
    onPending(follow.cancel)
    const outcome = await follow.promise
    try { if (win && !win.closed) win.close() } catch {}
    return outcome
  } catch (error) {
    try { win?.close() } catch {}
    throw error
  }
}

/**
 * Ask Slatebox's Connect for SharePoint and OneDrive (its picker card). On a slate: Microsoft's page in this
 * same tab, which comes back to this slate's chat and asks the import again (microsoft.connect with shareId).
 * Elsewhere: the sign-in window, as Import a diagram opens it. Must be called inside the click.
 * → { ok, leaving?, message? }
 */
export async function connectMicrosoftFromChat({ shareId = null } = {}) {
  if (shareId) {
    const started = await Meteor.callAsync('microsoft.connect', { shareId })
    window.location.assign(await claimFlow(started.flowId))
    return { ok: true, leaving: true }
  }
  const outcome = await connectMicrosoft()
  if (outcome.ok) return outcome
  return { ...outcome, message: outcome.code === 'cancelled' || outcome.code === 'timeout' || !outcome.message ? MICROSOFT_CHAT_NOT_FINISHED : outcome.message }
}

const say = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

const KIND_WORDS = { folder: 'Folder', site: 'SharePoint site', library: 'Document library' }

/**
 * onImport(method, input): the dialog's own import (it adds shareId or name, runs it, and goes
 * to the slate); busy: the dialog is importing.
 */
export default function MicrosoftImport({ onImport, busy = false }) {
  const [status, setStatus] = useState(null)
  const [where, setWhere] = useState('recent')
  const [query, setQuery] = useState('')
  // Where the person has opened: [{ label, ask }] (a site, a library, folders inside it)
  const [trail, setTrail] = useState([])
  const [entries, setEntries] = useState(null)
  const [link, setLink] = useState('')
  const [note, setNote] = useState('')
  const [working, setWorking] = useState(false)
  const refresh = () => Meteor.callAsync('microsoft.status', {}).then(setStatus).catch((e) => {
    enterpriseSlots.lockIfRefused(e)
    setStatus(null)
  })
  useEffect(() => { refresh() }, [])
  const list = (ask) => {
    setNote('')
    setEntries(null)
    return Meteor.callAsync('microsoft.browse', ask).then((answer) => setEntries(answer.entries || [])).catch((e) => {
      setEntries([])
      setNote(say(e))
    })
  }
  useEffect(() => {
    if (!status?.connected) return
    setTrail([])
    if (where === 'recent') list({ where: 'recent' })
    else if (where === 'sites') list({ where: 'sites' })
    else setEntries(null)
  }, [status?.connected, where])
  // Nothing at all until the operator added the Microsoft app (no greyed-out button with no way forward).
  if (!status?.enabled || !status?.configured) return null

  const connect = () => {
    setNote('')
    setWorking(true)
    connectMicrosoft().then((outcome) => {
      if (!outcome.ok) setNote(outcome.code === 'cancelled' || outcome.code === 'timeout' || !outcome.message ? MICROSOFT_NOT_FINISHED : outcome.message)
      return refresh()
    }).catch((e) => setNote(say(e))).finally(() => setWorking(false))
  }
  const disconnect = () => Meteor.callAsync('microsoft.disconnect', {}).then((answer) => {
    setEntries(null)
    setNote(`Microsoft is disconnected here. Slates you imported stay as they are. To remove Slatebox from your Microsoft account too, open ${answer.manageUrl || 'My Apps'}.`)
    return refresh()
  }).catch((e) => setNote(say(e)))
  const open = (entry) => {
    const ask = entry.kind === 'site' ? { where: 'site', siteId: entry.siteId } : entry.kind === 'library' ? { where: 'folder', driveId: entry.driveId } : { where: 'folder', driveId: entry.driveId, itemId: entry.itemId }
    setTrail([...trail, { label: entry.name, ask }])
    list(ask)
  }
  const back = (index) => {
    const kept = trail.slice(0, index + 1)
    setTrail(kept)
    if (kept.length) list(kept[kept.length - 1].ask)
    else if (query.trim() && where !== 'recent') list({ where: where === 'sites' ? 'sites' : 'search', query: query.trim() })
    else if (where === 'search') setEntries(null)
    else list({ where })
  }
  const search = () => {
    if (!query.trim()) return
    setTrail([])
    list({ where: where === 'sites' ? 'sites' : 'search', query: query.trim() })
  }
  const importEntry = (entry) => {
    setNote('')
    onImport('microsoft.importFile', { driveId: entry.driveId, itemId: entry.itemId })
  }
  const importLink = () => {
    if (!link.trim()) return
    setNote('')
    onImport('microsoft.importFile', { link: link.trim() })
  }
  const approve = status.adminConsentUrl && (
    <Typography
      variant="caption"
      component="p"
      sx={{
        color: "text.secondary",
        mt: 1
      }}>
      Microsoft 365 admin? <Link href={status.adminConsentUrl} target="_blank" rel="noopener noreferrer" data-microsoft-admin-consent="">Approve Slatebox for your organization</Link> once, so people can connect without asking.
    </Typography>
  )

  return (
    <Box data-microsoft-import={status.connected ? 'connected' : status.status === 'needs_sign_in' ? 'needs_sign_in' : 'none'} sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 2 }}>
      <Typography variant="subtitle2" component="h3">Import from SharePoint or OneDrive</Typography>
      {!status.connected ? (
        <>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mb: 1
            }}>
            {status.status === 'needs_sign_in'
              ? 'Microsoft needs you to connect again.'
              : 'Connect your work Microsoft account once, then pick a Visio, draw.io or other diagram file. Microsoft asks to let Slatebox read files you can open; Slatebox reads only the files you pick here. Anyone who can see the slate sees what is drawn, even without access to the file.'}
          </Typography>
          <Button variant="outlined" data-microsoft-connect="" disabled={working || busy} onClick={connect}>{working ? 'Connecting…' : status.status === 'needs_sign_in' ? 'Connect again' : 'Connect Microsoft'}</Button>
          {approve}
        </>
      ) : (
        <>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mt: 1 }}>
            <ToggleButtonGroup size="small" exclusive value={where} onChange={(e, value) => value && setWhere(value)} aria-label="Where to look">
              <ToggleButton value="recent" data-microsoft-where="recent">Recent</ToggleButton>
              <ToggleButton value="search" data-microsoft-where="search">Search</ToggleButton>
              {status.sites && <ToggleButton value="sites" data-microsoft-where="sites">Sites</ToggleButton>}
            </ToggleButtonGroup>
            {where !== 'recent' && (
              <>
                <TextField size="small" label={where === 'sites' ? 'Find a site' : 'Find a file'} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') search() }} sx={{ minWidth: 200, flex: 1 }} slotProps={{
                  htmlInput: { 'data-microsoft-query': '', maxLength: 120 }
                }} />
                <Button size="small" onClick={search} disabled={!query.trim()}>Search</Button>
              </>
            )}
          </Box>
          {trail.length > 0 && (
            <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center', flexWrap: 'wrap', mt: 1 }} aria-label="Where you are">
              <Button size="small" onClick={() => back(-1)}>Start</Button>
              {trail.map((step, i) => (
                <React.Fragment key={`${i}:${step.label}`}>
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>›</Typography>
                  <Button size="small" onClick={() => back(i)} disabled={i === trail.length - 1}>{step.label}</Button>
                </React.Fragment>
              ))}
            </Box>
          )}
          {entries === null && (where === 'recent' || trail.length) ? <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mt: 1
            }}>Looking…</Typography> : null}
          {entries?.length === 0 && <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mt: 1
            }}>Nothing here.</Typography>}
          {entries?.length > 0 && (
            <List dense sx={{ maxHeight: 220, overflow: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1, mt: 1 }} data-microsoft-entries="">
              {entries.map((entry) => {
                const opens = entry.kind !== 'file'
                const can = opens || entry.importable
                return (
                  <ListItemButton key={`${entry.kind}:${entry.siteId || entry.driveId}:${entry.itemId || ''}`} disabled={busy || !can} onClick={() => (opens ? open(entry) : importEntry(entry))} data-microsoft-entry={entry.kind}>
                    <ListItemText primary={entry.name} secondary={opens ? KIND_WORDS[entry.kind] : entry.importable ? 'Import this diagram' : 'Slatebox can\'t draw this kind of file yet'} />
                  </ListItemButton>
                )
              })}
            </List>
          )}
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', flexWrap: 'wrap', mt: 1 }}>
            <TextField size="small" label="Or paste a SharePoint or OneDrive link" value={link} onChange={(e) => setLink(e.target.value)} sx={{ minWidth: 240, flex: 1 }} slotProps={{
              htmlInput: { 'data-microsoft-link': '', maxLength: 2000 }
            }} />
            <Button variant="contained" data-microsoft-import-go="" disabled={busy || !link.trim()} onClick={importLink}>Import</Button>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
            <Typography
              variant="caption"
              sx={{
                color: "text.secondary",
                flex: 1
              }}>{status.account ? `Connected as ${status.account}${status.organization ? ` (${status.organization})` : ''}.` : 'Connected.'}</Typography>
            <Button size="small" color="inherit" data-microsoft-disconnect="" disabled={busy} onClick={disconnect}>Disconnect</Button>
          </Box>
        </>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 1 }}>{note}</Typography>}
    </Box>
  );
}
MicrosoftImport.propTypes = { onImport: PropTypes.func.isRequired, busy: PropTypes.bool }
