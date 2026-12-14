import React from 'react'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import libraryApi from '../../../api/client/library'
import { CREDIT_HELP, CREDIT_QUESTION, needsCreditName, readCreditName } from '../../../api/common/library-model.mjs'
import LibraryPreview from './LibraryPreview'
import { publishLineFor, kindLabel, offersPresentation, presentationChoice, publishDefaults, publishInput } from './libraryCopy.mjs'

// "Publish to the library" for a slate (Share) or a presentation (its settings): a preview of what
// goes, the details people find it by, and a note for the reviewer. A category is a smart component's
// (the reviewer may still give a slate one). It sends library.submit. A presentation or infographic is published at
// once (in the library under New, noindex until an administrator indexes it; link only in review when it misses a
// check); a slate waits in the review queue until an administrator approves it.
export default function PublishDialog({ open = false, onClose, onSubmitted = null, kind, shareId = null, name = '', description = '', libraryOrigin = null, existing = null, previewSlate = null }) {
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'))
  const [fields, setFields] = React.useState(() => publishDefaults({ kind, name, description, libraryOrigin }))
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState('')
  const [deckChoice, setDeckChoice] = React.useState(null)
  // Signed in with no name: asked how to credit them, saved to their profile before the item is sent.
  const askName = useTracker(() => needsCreditName(Meteor.user()), [])
  const [credit, setCredit] = React.useState('')
  const [creditProblem, setCreditProblem] = React.useState('')
  React.useEffect(() => {
    if (!open) return
    const start = publishDefaults({ kind, name, description, libraryOrigin })
    if (existing) Object.assign(start, { title: existing.title || start.title, summary: existing.summary || start.summary, description: existing.description || '' })
    setFields(start)
    setProblem('')
    setDeckChoice(null)
    // The slate's presentation, if any: offered ticked only when it is already published.
    let live = true
    if (offersPresentation(kind) && shareId) {
      libraryApi.presentationOffer({ shareId }).then((offer) => {
        if (!live) return
        const choice = presentationChoice(offer)
        setDeckChoice(choice)
        if (choice) setFields((now) => ({ ...now, withPresentation: choice.checked }))
      }, () => {})
    }
    return () => { live = false }
  }, [open, kind, shareId])
  const set = (field) => (event) => setFields((now) => ({ ...now, [field]: event.target.value }))
  const what = kindLabel(kind)
  const ready = fields.title.trim() && fields.summary.trim()

  async function submit() {
    if (!ready || busy) return
    const credited = askName ? readCreditName(credit) : null
    if (credited?.problem) { setCreditProblem(credited.problem); return }
    setCreditProblem('')
    setBusy(true)
    setProblem('')
    try {
      if (credited) await Meteor.callAsync('users.setCreditName', credited.name)
      const result = await libraryApi.submit(publishInput(fields, { shareId }))
      // The result shows where the dialog was opened (the Share dialog's or the presentation settings' Library
      // section), not in a second dialog on top of the first.
      onSubmitted?.(result)
      onClose()
    } catch (error) {
      setProblem(error?.reason || error?.message || 'It could not be published. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={Boolean(open)} onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" fullScreen={phone} aria-labelledby="publish-library-title">
      <DialogTitle id="publish-library-title">{existing?.status === 'published' ? `Send an update of this ${what}` : `Publish this ${what} to the library`}</DialogTitle>
      <DialogContent>
        <Box component="form" onSubmit={(event) => { event.preventDefault(); submit() }} sx={{ display: 'grid', gap: 2, pt: 1 }}>
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>
            An administrator reviews everything before it is public. People can then open a copy of your {what} and change it as their own.
          </Typography>
          {previewSlate && <LibraryPreview content={{ kind: kind === 'infographic' ? 'infographic' : 'slate', slate: previewSlate }} title={fields.title} height={phone ? 140 : 180} />}
          {fields.basedOn && <Typography variant="body2" data-testid="publish-based-on">Based on {fields.basedOn}</Typography>}
          <TextField label="Title" value={fields.title} onChange={set('title')} required fullWidth autoFocus slotProps={{
            htmlInput: { maxLength: 80 }
          }} />
          <TextField label="One line about it" value={fields.summary} onChange={set('summary')} required helperText="What it is and what it holds, in one line."
            fullWidth slotProps={{
            htmlInput: { maxLength: 160 }
          }} />
          <TextField
            label="Description (optional)"
            value={fields.description}
            onChange={set('description')}
            multiline
            minRows={2}
            fullWidth
            slotProps={{
              htmlInput: { maxLength: 2000 },
              inputLabel: { shrink: true }
            }} />
          {offersPresentation(kind) && deckChoice && (
            <FormControlLabel
              control={<Checkbox checked={fields.withPresentation === true} onChange={(event) => setFields((now) => ({ ...now, withPresentation: event.target.checked }))} slotProps={{
                input: { 'data-publish-with-presentation': '' }
              }} />}
              label={deckChoice.label}
            />
          )}
          <TextField
            label="Note for the reviewer (optional)"
            value={fields.note}
            onChange={set('note')}
            multiline
            minRows={2}
            fullWidth
            slotProps={{
              htmlInput: { maxLength: 2000 },
              inputLabel: { shrink: true }
            }} />
          {askName && <TextField
            label={CREDIT_QUESTION}
            value={credit}
            onChange={(event) => setCredit(event.target.value)}
            required
            fullWidth
            error={Boolean(creditProblem)}
            helperText={creditProblem || CREDIT_HELP}
            slotProps={{
              htmlInput: { maxLength: 80, 'data-credit-name': '' },
              inputLabel: { shrink: true }
            }} />}
          <Typography variant="caption" sx={{
            color: "text.secondary"
          }}>{publishLineFor(kind)}</Typography>
          {problem && <Alert severity="error" role="alert">{problem}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={!ready || busy} data-testid="publish-submit">
          {busy ? 'Sending…' : 'Send for review'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
