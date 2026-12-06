// Publishing a course from the builder (public courses u07): the author's name (a guest gives one; no email), the
// catalog topic, up to five tags and "Only people with the link" (unlisted). Public is the default. The course is
// published as the slates the preview played (courses.publish: compileCourse() slates); the server runs the same
// checklist again, checks the sources, and says in plain words what to change if anything stops it.
import React, { useEffect, useState } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import { AUTHOR_MAX, COURSE_TOPICS, publishInput, refusalWords } from '../../../../api/common/learn/course-builder-ui.mjs'

/**
 * open, draftId, title, guest (a guest must name themselves), defaultName (a signed-in person's name),
 * onPublish(input) → the published course ({ url, ... }) or throws; onClose(); onDone(result)
 */
export default function CoursePublishDialog({ open, draftId, title = '', guest = false, defaultName = '', belowBar = false, onPublish, onClose, onDone }) {
  const [authorName, setAuthorName] = useState(defaultName)
  const [topic, setTopic] = useState('')
  const [tags, setTags] = useState('')
  const [unlisted, setUnlisted] = useState(false)
  const [errors, setErrors] = useState({})
  const [refused, setRefused] = useState('')
  const [sending, setSending] = useState(false)
  useEffect(() => { if (open) { setRefused(''); setErrors({}) } }, [open])

  const send = async (event) => {
    event?.preventDefault?.()
    const checked = publishInput({ draftId, authorName, topic, tags, unlisted, guest })
    setErrors(checked.errors)
    if (!checked.ok) return
    setSending(true)
    setRefused('')
    try {
      const out = await onPublish(checked.input)
      onDone?.({ ...out, visibility: checked.input.visibility })
    } catch (error) {
      const field = error?.details?.field
      if (field && ['authorName', 'topic', 'tags'].includes(field)) setErrors({ [field]: refusalWords(error).text })
      else setRefused(refusalWords(error).text)
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog open={open} onClose={sending ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="publish-course-title">
      <form onSubmit={send} noValidate data-publish-dialog="">
        <DialogTitle id="publish-course-title">Publish “{title}”</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
          <Typography variant="body2" color="text.secondary" data-publish-bar={belowBar ? 'below' : 'meets'}>{belowBar
            ? 'Anyone with the link can play it and earn its badge, so you can share it with your team now. It is under the bar for the public catalog: unless you keep it to the link, it goes to review for the catalog.'
            : 'Your course is public: anyone can find it, play it and earn its badge.'}</Typography>
          <TextField label="Your name as the author" value={authorName} onChange={(e) => setAuthorName(e.target.value)} required={guest} inputProps={{ maxLength: AUTHOR_MAX + 1, 'data-field': 'authorName' }}
            error={Boolean(errors.authorName)} helperText={errors.authorName || (guest ? 'People see this name. No email needed.' : 'People see this name.')} autoFocus />
          <TextField select label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)} required error={Boolean(errors.topic)} helperText={errors.topic || 'Where it sits in the catalog.'}
            SelectProps={{ inputProps: { 'data-field': 'topic' } }}>
            {COURSE_TOPICS.map((t) => <MenuItem key={t.slug} value={t.slug}>{t.title}</MenuItem>)}
          </TextField>
          <TextField label="Tags (optional)" value={tags} onChange={(e) => setTags(e.target.value)} inputProps={{ 'data-field': 'tags' }}
            error={Boolean(errors.tags)} helperText={errors.tags || 'Up to 5, separated by commas.'} />
          <FormControlLabel control={<Switch checked={unlisted} onChange={(e) => setUnlisted(e.target.checked)} inputProps={{ 'data-field': 'unlisted' }} />} label="Only people with the link" />
          {refused && <Alert severity="warning" data-publish-refused="">{refused}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={sending} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button type="submit" variant="contained" disableElevation disabled={sending} sx={{ textTransform: 'none' }} data-publish-send="">{sending ? 'Publishing…' : 'Publish'}</Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
