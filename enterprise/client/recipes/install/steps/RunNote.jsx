// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A run's note in the install wizard (runner.mjs runNote): drawn from the code only because agent credits ran
// out, a repository the GitHub App cannot read. Its words, and the buttons that help (recipesModel noteActions).
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { noteActions } from '../../recipesModel.mjs'

export default function RunNote({ text = '', action = null, githubUrl = null, tone = 'note' }) {
  const actions = noteActions(action, { githubUrl })
  if (!text && !actions.length) return null
  return (
    <Box sx={{ display: 'grid', gap: 1 }} data-install-note={action || 'note'}>
      {text && <Typography variant="body2" role={tone === 'error' ? undefined : 'status'} color={tone === 'error' ? 'error' : 'text.primary'}>{text}</Typography>}
      {actions.length > 0 && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {actions.map((a) => <Button key={a.label} size="small" variant="outlined" href={a.href} data-install-note-action={a.label}>{a.label}</Button>)}
        </Box>
      )}
    </Box>
  )
}
