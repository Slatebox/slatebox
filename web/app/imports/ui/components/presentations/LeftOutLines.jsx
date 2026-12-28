import React, { useEffect, useState } from 'react'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import { leftOutLabels, leftOutTitle } from './leftOutWords.mjs'

/**
 * Before a presentation is published while a board hides an answer some of its lines give (presentations.publish answers
 * lines-left-out): which lines go out empty, each with a place for other words. Nothing is published until its owner says so.
 * lines: [{ line (its mark), step, what, again? }] (again: the new words give an answer away too), or null.
 */
export default function LeftOutLines({ lines, opening = -1, busy = false, error = '', onCancel, onPublish, onOpenAgain = null }) {
  const [words, setWords] = useState({})
  const open = Boolean(lines?.length)
  useEffect(() => { if (!open) setWords({}) }, [open])
  const labels = leftOutLabels(lines ?? [], opening)
  return <Dialog open={open} onClose={() => !busy && onCancel()} fullWidth maxWidth="sm" aria-labelledby="left-out-title" aria-describedby="left-out-text" data-left-out-lines="">
    <DialogTitle id="left-out-title">{leftOutTitle(lines ?? [])}</DialogTitle>
    <DialogContent>
      <DialogContentText id="left-out-text">
        A board on this slate still hides the answer {lines?.length === 1 ? 'it gives' : 'they give'}. What you write here takes {lines?.length === 1 ? 'its' : 'their'} place in your presentation.
        If you leave a line empty, only the published presentation goes without it: your presentation keeps your words. Publish again when the board is answered to show them.
      </DialogContentText>
      <Stack spacing={2} sx={{ mt: 2.5 }}>
        {(lines ?? []).map(({ line, again }, at) => <TextField key={line} fullWidth multiline maxRows={4} label={labels[at]} placeholder="Left empty" value={words[line] ?? ''}
          error={Boolean(again)} helperText={again ? 'This gives an answer away too.' : undefined} disabled={busy}
          onChange={(event) => setWords((now) => ({ ...now, [line]: event.target.value }))}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 500 } }} />)}
      </Stack>
      {error && <DialogContentText role="alert" color="error" variant="body2" sx={{ mt: 2 }}>{error}</DialogContentText>}
    </DialogContent>
    <DialogActions sx={{ px: 3, pb: 2 }}>
      <Button onClick={onCancel} disabled={busy}>Cancel</Button>
      {onOpenAgain ? <Button variant="contained" disableElevation disabled={busy} onClick={onOpenAgain}>Open it again</Button> : <Button variant="contained" disableElevation disabled={busy} onClick={() => onPublish(lines.map(({ line }) => ({ line, text: (words[line] ?? '').trim() })))}>Publish</Button>}
    </DialogActions>
  </Dialog>
}
