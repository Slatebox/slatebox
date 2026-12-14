// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Import from Miro, inside the app's Import a diagram dialog (the diagramimport.sources slot): shown
// only where the server has the Miro app (an admin added it once). Connect is one click (Allow on
// Miro); then pick a board, or paste its link, and it is drawn as notes, lines and frames, on a new
// slate or beside the open one (the dialog says which). Free for everyone.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { VendorName } from '/imports/ui/components/VendorLogo.jsx'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { followSignIn, openSignInWindow } from './signin'
import { MIRO_NOT_FINISHED } from '../common/miro-words.mjs'

/** Must be called inside the click: the sign-in window opens at once. → { ok, message? } */
export async function connectMiro() {
  const win = openSignInWindow()
  try {
    const started = await Meteor.callAsync('miro.connect', {})
    const outcome = await followSignIn(win, started).promise
    try { if (win && !win.closed) win.close() } catch {}
    return outcome
  } catch (error) {
    try { win?.close() } catch {}
    throw error
  }
}

const say = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

/**
 * onImport(method, input): the dialog's own import (it adds shareId or name, runs it, and goes
 * to the slate); busy: the dialog is importing.
 */
export default function MiroImport({ onImport, busy = false }) {
  const [status, setStatus] = useState(null)
  const [boards, setBoards] = useState(null)
  const [board, setBoard] = useState('')
  const [note, setNote] = useState('')
  const [working, setWorking] = useState(false)
  const refresh = () => Meteor.callAsync('miro.status', {}).then(setStatus).catch((e) => {
    enterpriseSlots.lockIfRefused(e)
    setStatus(null)
  })
  useEffect(() => { refresh() }, [])
  useEffect(() => {
    if (!status?.connected) return
    Meteor.callAsync('miro.boards', {}).then((answer) => setBoards(answer.boards || [])).catch((e) => setNote(say(e)))
  }, [status?.connected])
  // Nothing at all until the operator added the Miro app (no greyed-out button with no way forward).
  if (!status?.enabled || !status?.configured) return null
  const connect = () => {
    setNote('')
    setWorking(true)
    connectMiro().then((outcome) => {
      // Miro's own refusal comes with its words (miro_not_allowed); a window closed or left (Install &
      // authorize greyed out by a team admin) says where the admin allows the app.
      if (!outcome.ok) setNote(outcome.code === 'cancelled' || outcome.code === 'timeout' || !outcome.message ? MIRO_NOT_FINISHED : outcome.message)
      return refresh()
    }).catch((e) => setNote(say(e))).finally(() => setWorking(false))
  }
  const disconnect = () => Meteor.callAsync('miro.disconnect', {}).then(() => {
    setBoards(null)
    setBoard('')
    setNote('Miro is disconnected. Slates you imported stay as they are.')
    return refresh()
  }).catch((e) => setNote(say(e)))
  const go = () => {
    if (!board.trim()) return
    setNote('')
    onImport('miro.importBoard', { board: board.trim() })
  }
  return (
    <Box data-miro-import={status.connected ? 'connected' : status.status === 'needs_sign_in' ? 'needs_sign_in' : 'none'} sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 2 }}>
      <Typography variant="subtitle2" component="h3"><VendorName vendor="miro" size={24} mark={14}>Import from Miro</VendorName></Typography>
      {!status.connected ? (
        <>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mb: 1
            }}>
            {status.status === 'needs_sign_in' ? 'Miro needs you to connect again.' : 'Connect Miro once, then pick a board. Slatebox only reads your boards.'}
          </Typography>
          <Button variant="outlined" data-miro-connect="" disabled={working || busy} onClick={connect}>{working ? 'Connecting…' : status.status === 'needs_sign_in' ? 'Connect again' : 'Connect Miro'}</Button>
        </>
      ) : (
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', flexWrap: 'wrap', mt: 1 }}>
          {boards?.length ? (
            <TextField select size="small" label="Board" value={boards.some((b) => b.id === board) ? board : ''} onChange={(e) => setBoard(e.target.value)} sx={{ minWidth: 220, flex: 1 }} slotProps={{
              htmlInput: { 'data-miro-board': '' }
            }}>
              {boards.map((b) => <MenuItem key={b.id} value={b.id}>{b.name}</MenuItem>)}
            </TextField>
          ) : null}
          <TextField size="small" label="Or paste a board link" value={boards?.some((b) => b.id === board) ? '' : board} onChange={(e) => setBoard(e.target.value)} sx={{ minWidth: 220, flex: 1 }} slotProps={{
            htmlInput: { 'data-miro-link': '' }
          }} />
          <Button variant="contained" data-miro-import-go="" disabled={busy || !board.trim()} onClick={go}>Import from Miro</Button>
        </Box>
      )}
      {status.connected && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              flex: 1
            }}>{status.team ? `Connected to ${status.team}.` : 'Connected.'}</Typography>
          <Button size="small" color="inherit" data-miro-disconnect="" disabled={busy} onClick={disconnect}>Disconnect</Button>
        </Box>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 1 }}>{note}</Typography>}
    </Box>
  );
}
