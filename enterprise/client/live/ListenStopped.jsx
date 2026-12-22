// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// In Listen to a call's place when it broke (ListenButton.jsx): what became of the call, and the way to start again.
import React from 'react'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { UI_WORDS } from '../../common/live/words.mjs'

const LINES = { listening: UI_WORDS.brokeListening, zoom: UI_WORDS.brokeZoom, button: UI_WORDS.broke }

/** kind: 'listening' (this page was), 'zoom' (the call goes on, on the server), or 'button' (no call was on). */
export default function ListenStopped({ kind, onAgain, onClose }) {
  return (
    <Paper elevation={3} role="alert" data-live-stopped={kind} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, maxWidth: 420, py: 1, pl: 2, pr: 1, borderRadius: '12px' }}>
      <Typography variant="body2" sx={{ flex: 1, textWrap: 'balance' }}>{LINES[kind]}</Typography>
      <Button size="small" variant="outlined" onClick={onAgain} sx={{ flex: 'none' }}>{kind === 'listening' ? UI_WORDS.listenAgain : UI_WORDS.tryAgain}</Button>
      <IconButton size="small" aria-label={UI_WORDS.close} onClick={onClose} sx={{ flex: 'none', ml: -1 }}><CloseIcon fontSize="small" /></IconButton>
    </Paper>
  )
}
