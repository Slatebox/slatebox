// The form behind "Report this slate": what is wrong, a few words, and "Also block this person". Its own chunk, fetched
// when it opens (ReportSlate.jsx). The words are the model's (api/common/slate-reports/model.mjs), and docs/slate-reports.md
// says what happens to a report.
import React from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControl from '@mui/material/FormControl'
import FormControlLabel from '@mui/material/FormControlLabel'
import FormLabel from '@mui/material/FormLabel'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { ThemeProvider } from '@mui/material/styles'
import { Meteor } from 'meteor/meteor'
import { isCloudEdition } from '../../../api/common/edition.mjs'
import { BLOCK_WORDS, REPORT_NOTE_MAX, REPORT_THANKS, REPORT_THANKS_CLASS, REPORT_THANKS_SELF_HOSTED, SLATE_REPORT_REASONS } from '../../../api/common/slate-reports/model.mjs'
import slateReportsApi from '../../../api/client/slateReports'
import sbTheme from '../../common/muiThemes'

const label = { color: 'text.primary', fontWeight: 650, fontSize: 15, '&.Mui-focused': { color: 'text.primary' } }
const row = { mx: 0, columnGap: 1, minHeight: 40, '& .MuiRadio-root, & .MuiCheckbox-root': { p: 1, ml: -1 } }

/**
 * where: { key, projectKey, presenting }: what this page has open. onClose({ blocked }) once it is done or put away.
 * onSend(true) as it is sent, onSend(false) when it was not taken.
 * Over a presentation the form wears the app's own theme (as Main.jsx nests it): the player's draws its buttons black on black.
 */
export default function ReportSlateDialog(props) {
  return props.where?.presenting ? <ThemeProvider theme={sbTheme} defaultMode="light"><ReportForm {...props} /></ThemeProvider> : <ReportForm {...props} />
}

function ReportForm({ where, onClose, onSend = () => {}, api = slateReportsApi, cloud = isCloudEdition(Meteor.settings) }) {
  // a visitor who is nobody yet: the block is offered; the server leaves it out where it would do nothing
  const [may, setMay] = React.useState({ report: true, block: true, klass: false })
  const [reason, setReason] = React.useState('')
  const [child, setChild] = React.useState(false)
  const [note, setNote] = React.useState('')
  const [block, setBlock] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState('')
  const [done, setDone] = React.useState(null)
  const closeButton = React.useRef(null)
  React.useEffect(() => {
    let live = true
    if (Meteor.userId()) api.may(where).then((answer) => { if (live && answer) setMay(answer) }).catch(() => {})
    return () => { live = false }
  }, [])
  // Send gave way to Close: the keyboard and a screen reader go on from there
  React.useEffect(() => { if (done) closeButton.current?.focus() }, [done])

  async function send(event) {
    event.preventDefault()
    if (busy) return
    if (!reason) { setProblem('Choose what is wrong.'); return }
    setBusy(true)
    setProblem('')
    onSend(true)
    try {
      setDone(await api.report({ ...where, reason, ...(note.trim() && { note: note.trim() }), child: reason === 'sexual' && child, block: may.block && block }))
    } catch (error) {
      onSend(false)
      setProblem(error?.error === 'too-many-requests' ? 'Too many reports at once. Wait a minute and try again.' : error?.reason || 'The report could not be sent. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }
  const close = () => { if (!busy) onClose({ blocked: done?.blocked === true }) }
  const thanks = done?.klass ? REPORT_THANKS_CLASS : cloud ? REPORT_THANKS : REPORT_THANKS_SELF_HOSTED

  return (
    <Dialog open onClose={close} fullWidth maxWidth="xs" aria-labelledby="slate-report-title" data-slate-report=""
      slotProps={{ paper: { sx: { m: { xs: 2, sm: 4 }, width: { xs: 'calc(100% - 32px)', sm: '100%' }, maxHeight: { xs: 'calc(100% - 32px)', sm: 'calc(100% - 64px)' } } } }}>
      <DialogTitle id="slate-report-title" sx={{ px: 3, pt: 2.5, pb: 1.5 }}>{done ? 'Report sent' : 'Report this slate'}</DialogTitle>
      {done ? (
        <>
          <DialogContent sx={{ px: 3 }} data-slate-report-done="">
            <Typography role="status">{thanks}</Typography>
            {done.blocked && <Typography sx={{ mt: 1.5 }}>You blocked this person. Their slates no longer open for you.</Typography>}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5, pt: 1 }}><Button ref={closeButton} variant="contained" disableElevation onClick={close}>Close</Button></DialogActions>
        </>
      ) : (
        <Box component="form" onSubmit={send} noValidate sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          {/* (MUI drops this space only right after a title, and the form is between them) */}
          <DialogContent sx={{ px: 3, pt: 0.5, display: 'grid', gap: 2.5 }}>
            {!may.report && <Alert severity="info">You can’t report this slate from here.</Alert>}
            <FormControl component="fieldset" disabled={!may.report}>
              <FormLabel component="legend" sx={{ ...label, mb: 0.5 }}>What is wrong?</FormLabel>
              <RadioGroup name="reason" value={reason} onChange={(event) => { setReason(event.target.value); setProblem('') }}>
                {SLATE_REPORT_REASONS.map((choice) => (
                  <React.Fragment key={choice.id}>
                    <FormControlLabel value={choice.id} control={<Radio size="small" />} label={choice.label} sx={row} />
                    {choice.id === 'sexual' && reason === 'sexual' && (
                      <FormControlLabel sx={{ ...row, ml: 3.5 }} control={<Checkbox size="small" checked={child} onChange={(event) => setChild(event.target.checked)} data-report-child="" />} label="A child is at risk" />
                    )}
                  </React.Fragment>
                ))}
              </RadioGroup>
            </FormControl>
            <TextField label="Anything to add? (optional)" value={note} onChange={(event) => setNote(event.target.value.slice(0, REPORT_NOTE_MAX))} disabled={!may.report}
              multiline minRows={2} maxRows={6} fullWidth helperText={`${may.klass ? 'Your teacher reads this. ' : ''}${note.length} of ${REPORT_NOTE_MAX}`} slotProps={{ htmlInput: { maxLength: REPORT_NOTE_MAX } }} />
            {may.report && may.block && (
              <FormControlLabel sx={{ ...row, alignItems: 'flex-start' }}
                control={<Checkbox size="small" checked={block} onChange={(event) => setBlock(event.target.checked)} slotProps={{ input: { 'aria-describedby': 'slate-report-block' } }} data-report-block="" />}
                label={<Box sx={{ pt: 1 }}><Typography sx={{ fontWeight: 650, lineHeight: 1.35 }}>{BLOCK_WORDS.label}</Typography><Typography id="slate-report-block" variant="body2" color="text.secondary">{BLOCK_WORDS.help}</Typography></Box>} />
            )}
            {problem && <Alert severity="error" role="alert">{problem}</Alert>}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5, pt: 1.5 }}>
            <Button onClick={close} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="contained" disableElevation disabled={busy || !may.report} data-slate-report-send="">{busy ? 'Sending…' : 'Send'}</Button>
          </DialogActions>
        </Box>
      )}
    </Dialog>
  )
}
