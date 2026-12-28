// Compare looks (G1, 2026-12-03): an infographic made in the conversation comes from a plan with three looks; the
// preview shows the first. This opens the picker (VariantPicker.jsx) with all three drawn side by side from the plan's
// content, the page switch and the fact sheet, and "Use this one" places the look picked as a suggestion the person
// keeps or discards (infographics.create with the plan and the look, mode propose: no agent asked again). The
// conversation shows it only where infographics are turned on (infographics/flag.mjs).
//   picker: the conversation preview's ({ planId, shareId, frame, content, looks, placing?: what placing one costs, in words });
//   charged: showing the preview was charged already, so placing one costs nothing more; onUsed(index, result): after it is
//   placed (result: infographics.create's answer, whose suggestion the conversation offers to keep or discard)
import React, { useMemo, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import { compile } from '../../../api/common/infographics/compile.mjs'
import VariantPicker from './VariantPicker.jsx'
import { drawLooks, leftOutLine, useLookInput, withApproved } from './picker-model.mjs'

export default function InfographicLooks({ picker, onUsed, charged = false, disabled = false }) {
  const [open, setOpen] = useState(false)
  const [frame, setFrame] = useState(picker.frame || undefined)
  const [approved, setApproved] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const content = useMemo(() => withApproved(picker.content, approved), [picker, approved])
  // drawn only once opened: three compiled pages are no work for a preview nobody compares
  const variants = useMemo(() => (open ? drawLooks(compile, picker, frame) : []), [open, picker, frame])
  async function use(index) {
    const input = useLookInput(picker, index, { frame, approve: approved })
    if (!input) return
    setBusy(true)
    setError('')
    try {
      const placed = await Meteor.callAsync('infographics.create', input)
      setOpen(false)
      onUsed?.(index, placed)
    } catch (e) {
      setError(e.reason || e.message || 'That look could not be placed.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button size="small" variant="outlined" disabled={disabled} onClick={() => setOpen(true)} data-compare-looks="">Compare looks</Button>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="lg" aria-labelledby="ig-looks-title">
        <DialogTitle id="ig-looks-title">Compare looks</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Every look has the same words and numbers. Use this one places it on the slate as a suggestion you keep or discard.
          </Typography>
          {picker.placing && !charged && <Typography variant="body2" role="note" sx={{ mb: 2 }} data-placing-look="">{picker.placing}</Typography>}
          {leftOutLine(picker) && <Typography variant="body2" role="note" sx={{ mb: 2 }} data-left-out="">{leftOutLine(picker)}</Typography>}
          <VariantPicker
            variants={variants}
            content={content}
            frame={frame || picker.frame || 'portrait'}
            onFrame={setFrame}
            onPick={use}
            onApprove={(id) => setApproved((ids) => (ids.includes(id) ? ids : [...ids, id]))}
            busy={busy}
            pickId="ig-looks"
          />
          {error && <Typography variant="body2" color="error" role="alert" sx={{ mt: 1 }}>{error}</Typography>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={busy}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
