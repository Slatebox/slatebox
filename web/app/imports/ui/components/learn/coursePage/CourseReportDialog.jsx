import React from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import FormControlLabel from '@mui/material/FormControlLabel'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import { REPORT_CHOICES, REPORT_NOTE_MAX, noteCount, reportResultWords } from './courseModeration.mjs'

/**
 * Report a public course (courses.report): a reason and an optional note of up to 500 characters. onSend({ reason,
 * note }) → the action's answer; the page passes coursesApi.report (a visitor becomes a guest first, as copying does).
 */
export default function CourseReportDialog({ open, title, onClose, onSend, initialReason = '', initialNote = '', initialDone = null }) {
  const [reason, setReason] = React.useState(initialReason)
  const [note, setNote] = React.useState(initialNote)
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState('')
  const [done, setDone] = React.useState(initialDone)
  React.useEffect(() => {
    if (open) return
    setReason(initialReason); setNote(initialNote); setProblem(''); setDone(initialDone); setBusy(false)
  }, [open])

  async function send() {
    if (!reason || busy) return
    setBusy(true)
    setProblem('')
    try {
      setDone(await onSend({ reason, ...(note.trim() && { note: note.trim() }) }))
    } catch (error) {
      setProblem(error?.reason || 'The report could not be sent. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="course-report-title" data-course-report="">
      <DialogTitle id="course-report-title">Report “{title}”</DialogTitle>
      <DialogContent>
        {done ? (
          <Alert severity="success" role="status" data-course-report-done="">{reportResultWords(done)}</Alert>
        ) : (
          <>
            <Typography variant="body2" sx={{ mb: 1.5 }}>What is wrong with this course? An administrator reads every report.</Typography>
            <RadioGroup aria-label="Reason" value={reason} onChange={(event) => setReason(event.target.value)}>
              {REPORT_CHOICES.map((choice) => (
                <FormControlLabel key={choice.id} value={choice.id} control={<Radio size="small" />} label={choice.label} />
              ))}
            </RadioGroup>
            <TextField
              label="Note (optional)" value={note} onChange={(event) => setNote(event.target.value.slice(0, REPORT_NOTE_MAX))}
              multiline minRows={2} fullWidth sx={{ mt: 1.5 }} helperText={noteCount(note)} slotProps={{
              htmlInput: { maxLength: REPORT_NOTE_MAX }
            }}
            />
            {problem && <Alert severity="error" sx={{ mt: 1.5 }} role="status">{problem}</Alert>}
          </>
        )}
      </DialogContent>
      <DialogActions>
        {done ? <Button onClick={onClose}>Done</Button> : <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="contained" color="error" onClick={send} disabled={!reason || busy} data-course-report-send="">Send report</Button>
        </>}
      </DialogActions>
    </Dialog>
  );
}
