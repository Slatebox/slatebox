// Ask Slatebox's answer to feedback said in the conversation ("feedback: …", "I wish it could …";
// imports/api/common/feedback.mjs isFeedbackRequest): the draft, its kind, and Send, Edit, Dismiss and "No, do
// it on the slate" (the words were a request for the slate: asked again, as they are). Nothing is sent until
// the person presses Send (that is their agreement); Edit opens the Send feedback dialog with the draft, for a
// picture or a way to be contacted. No agent call is made for any of it. On a self-hosted server its admin
// has no "Send to my admin" (it would be their own queue) unless sending to Slatebox is off ("Keep it here").
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import { FEEDBACK_WORDS, KIND_LABELS, LIMITS } from '../../../api/common/feedback.mjs'
import { describeBrowser } from '../../common/supportLinks.mjs'

export default function FeedbackChatCard({ draft, onSent, onEdit, onDismiss, onNotFeedback = null }) {
  const [options, setOptions] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unreachable, setUnreachable] = useState(false)
  useEffect(() => {
    let live = true
    Meteor.callAsync(CONSTANTS.methods.feedback.options).then((answer) => { if (live) setOptions(answer) }, () => { if (live) setError('Feedback cannot be sent just now.') })
    return () => { live = false }
  }, [])
  const text = String(draft?.text || '')
  const send = async (to) => {
    setBusy(true); setError(''); setUnreachable(false)
    try {
      await Meteor.callAsync('feedback.send', { text, ...(draft?.kind && { kind: draft.kind }), to, page: 'canvas', via: 'chat', browser: describeBrowser(navigator.userAgent).slice(0, LIMITS.browser) })
      onSent(to, { admin: options?.admin === true })
    } catch (e) {
      if (e?.error === 'unreachable' && options && !options.cloud) setUnreachable(true)
      else setError(e?.reason || e?.message || 'That did not send. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const cloud = options?.cloud === true
  const central = cloud || options?.central === true
  const admin = options?.admin === true
  // Send to my admin: offered to everyone but the admin, who gets "Keep it here" only when Slatebox is off or out of reach.
  const adminButton = options && !cloud && (!admin || !central || unreachable) ? (admin ? FEEDBACK_WORDS.keepHere : FEEDBACK_WORDS.toAdmin) : null
  const empty = !text.trim()
  return <Box data-feedback-card="" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1 }}>
    {draft?.kind && <Typography variant="caption" color="text.secondary" data-feedback-card-kind={draft.kind}>{KIND_LABELS[draft.kind]}</Typography>}
    {empty
      ? <Typography variant="body2" color="text.secondary">Write what you would like to tell us: choose Edit.</Typography>
      : <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }} data-feedback-card-text="">{text}</Typography>}
    {options && !cloud && central && <Typography variant="caption" color="text.secondary">{`${FEEDBACK_WORDS.toSlatebox}: ${FEEDBACK_WORDS.selfHostLine}${options.registered ? ` ${FEEDBACK_WORDS.installGoes}` : ''}`}</Typography>}
    {adminButton && !admin && <Typography variant="caption" color="text.secondary">{FEEDBACK_WORDS.adminLine}</Typography>}
    {unreachable && <Typography variant="body2" role="alert">{FEEDBACK_WORDS.unreachable}</Typography>}
    {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
      {options && cloud && <Button size="small" variant="contained" disableElevation disabled={busy || empty} onClick={() => send('slatebox')} data-feedback-card-send="slatebox">Send</Button>}
      {options && !cloud && central && !unreachable && <Button size="small" variant={admin ? 'contained' : 'outlined'} disableElevation disabled={busy || empty} onClick={() => send('slatebox')} data-feedback-card-send="slatebox">{FEEDBACK_WORDS.toSlatebox}</Button>}
      {adminButton && <Button size="small" variant="outlined" disabled={busy || empty} onClick={() => send('admin')} data-feedback-card-send="admin">{adminButton}</Button>}
      <Button size="small" disabled={busy} onClick={onEdit} data-feedback-card-edit="">Edit</Button>
      <Button size="small" disabled={busy} onClick={onDismiss} data-feedback-card-dismiss="">Dismiss</Button>
      {onNotFeedback && <Button size="small" disabled={busy} onClick={onNotFeedback} data-feedback-card-not="">{FEEDBACK_WORDS.notFeedback}</Button>}
    </Box>
  </Box>
}

FeedbackChatCard.propTypes = {
  draft: PropTypes.shape({ text: PropTypes.string, kind: PropTypes.string }).isRequired,
  onSent: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDismiss: PropTypes.func.isRequired,
  onNotFeedback: PropTypes.func,
}
