// Send feedback: one text box, in every Slatebox. Mounted once (Main.jsx) and opened through
// feedbackOpenAtom: from Help and support (empty), or from Ask Slatebox's feedback card (Edit, with the
// draft). The rules and words: imports/api/common/feedback.mjs; sending: the feedback.send action.
//
// Slatebox Cloud: one button, Send to Slatebox. A self-hosted server: Send to Slatebox (said plainly:
// it goes to the Slatebox team, not your admin, with the picture when attached and the install id while
// registered) and Send to my admin (said plainly: it stays on this server), neither chosen for the person;
// only Send to my admin when the admin has turned sending to Slatebox off. The admin of a self-hosted server
// gets Send to Slatebox alone (Send to my admin would be their own queue), or "Keep it here" when sending to
// Slatebox is off. The thanks says where it went. The picture of the slate is offered only on a slate, off
// until ticked, and shown before it goes. Contact only when ticked.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtom, useAtomValue } from 'jotai'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import { FEEDBACK_WORDS, KINDS, KIND_LABELS, LIMITS } from '../../../api/common/feedback.mjs'
import { describeBrowser } from '../../common/supportLinks.mjs'
import { feedbackOpenAtom, onCanvas } from '../../jotai/atoms'
import { canCapture, captureSlate } from './capture.mjs'

const pageOf = (path, canvas) => (canvas ? 'canvas' : path.startsWith('/admin') ? 'admin' : path === '/' || path.startsWith('/home') || path.startsWith('/slates') ? 'home' : 'other')

export default function FeedbackDialog() {
  const [opened, setOpened] = useAtom(feedbackOpenAtom)
  const isOnCanvas = useAtomValue(onCanvas)
  const [options, setOptions] = useState(null)
  const [text, setText] = useState('')
  const [kind, setKind] = useState(null)
  const [attach, setAttach] = useState(false)
  const [shot, setShot] = useState(null)
  const [contactOk, setContactOk] = useState(false)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unreachable, setUnreachable] = useState(false)
  const [sent, setSent] = useState(null)
  const [shotPossible, setShotPossible] = useState(false)
  const field = useRef(null)
  const open = Boolean(opened)

  useEffect(() => {
    if (!open) return undefined
    let live = true
    setText(opened.text || '')
    setKind(KINDS.includes(opened.kind) ? opened.kind : null)
    setAttach(false); setShot(null); setContactOk(false); setError(''); setUnreachable(false); setSent(null); setBusy(false); setOptions(null)
    setShotPossible(Boolean(isOnCanvas) && canCapture())
    Meteor.callAsync(CONSTANTS.methods.feedback.options).then((answer) => {
      if (!live) return
      setOptions(answer)
      setEmail(answer?.email || '')
    }, () => { if (live) setError('Feedback cannot be sent just now. Try again in a moment.') })
    return () => { live = false }
  }, [opened])

  const close = () => { if (!busy) setOpened(null) }

  const toggleShot = async (event) => {
    const on = event.target.checked
    setAttach(on)
    setShot(null)
    setError('')
    if (!on) return
    try {
      const picture = await captureSlate()
      if (!picture) throw new Error('none')
      setShot(picture)
    } catch {
      setAttach(false)
      setError('The slate could not be drawn just now. Send without a picture, or try again.')
    }
  }

  const send = async (to) => {
    setBusy(true); setError(''); setUnreachable(false)
    try {
      await Meteor.callAsync('feedback.send', {
        text,
        ...(kind && { kind }),
        to,
        ...(contactOk && { contactOk: true, ...(email.trim() && { email: email.trim() }) }),
        ...(attach && shot && { screenshot: { type: shot.type, data: shot.data } }),
        page: pageOf(window.location.pathname, isOnCanvas),
        via: opened?.via === 'chat' ? 'chat' : 'app',
        browser: describeBrowser(navigator.userAgent).slice(0, LIMITS.browser),
      })
      setSent(to === 'slatebox' ? FEEDBACK_WORDS.thanksSlatebox : options?.admin ? FEEDBACK_WORDS.thanksKept : FEEDBACK_WORDS.thanksAdmin)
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
  // Send to my admin: everyone but this server's admin, who gets "Keep it here" only when Slatebox is off or out of reach.
  const adminButton = options && !cloud && (!admin || !central || unreachable) ? (admin ? FEEDBACK_WORDS.keepHere : FEEDBACK_WORDS.toAdmin) : null
  const ready = Boolean(options) && text.trim().length > 0 && text.length <= LIMITS.text && (!contactOk || email.trim().length > 0) && !(attach && !shot)
  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm" aria-labelledby="feedback-title" data-feedback-dialog="">
      <DialogTitle id="feedback-title">{FEEDBACK_WORDS.title}</DialogTitle>
      {sent ? (
        <>
          <DialogContent>
            <Typography data-feedback-sent="">{sent}</Typography>
            {contactOk && <Typography
              sx={{
                color: "text.secondary",
                mt: 1
              }}>{`If there is a reply, it goes to ${email.trim() || 'your email'}.`}</Typography>}
          </DialogContent>
          <DialogActions><Button onClick={close} variant="contained" disableElevation>Close</Button></DialogActions>
        </>
      ) : (
        <>
          <DialogContent>
            <Box role="group" aria-label="What kind" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
              {KINDS.map((id) => (
                <Chip key={id} label={KIND_LABELS[id]} clickable color={kind === id ? 'primary' : 'default'} variant={kind === id ? 'filled' : 'outlined'}
                  aria-pressed={kind === id} data-feedback-kind={id} onClick={() => setKind(kind === id ? null : id)} />
              ))}
            </Box>
            <TextField inputRef={field} autoFocus fullWidth multiline minRows={4} maxRows={12} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={FEEDBACK_WORDS.placeholder} helperText={text.length > LIMITS.text - 200 ? `${LIMITS.text - text.length} characters left` : ' '}
              slotProps={{
                htmlInput: { maxLength: LIMITS.text, 'aria-label': 'Your feedback', 'data-feedback-text': '' }
              }} />
            {shotPossible && (
              <Box sx={{ mt: 0.5 }}>
                <FormControlLabel control={<Checkbox checked={attach} onChange={toggleShot} disabled={busy} slotProps={{
                  input: { 'data-feedback-shot': '' }
                }} />} label={FEEDBACK_WORDS.shot} />
                {attach && shot && <Box component="img" src={shot.url} alt="The picture of this slate that will be sent"
                  sx={{ display: 'block', maxWidth: '100%', maxHeight: 180, border: 1, borderColor: 'divider', borderRadius: 1, mt: 0.5 }} />}
                {attach && !shot && <Typography variant="body2" sx={{
                  color: "text.secondary"
                }}>Drawing the slate…</Typography>}
              </Box>
            )}
            <FormControlLabel control={<Checkbox checked={contactOk} onChange={(e) => setContactOk(e.target.checked)} disabled={busy} slotProps={{
              input: { 'data-feedback-contact': '' }
            }} />}
              label={FEEDBACK_WORDS.contact} />
            {contactOk && (
              <TextField fullWidth size="small" type="email" label="Email" value={email} onChange={(e) => setEmail(e.target.value)}
                sx={{ mt: 0.5 }} slotProps={{
                htmlInput: { maxLength: LIMITS.email, 'data-feedback-email': '' }
              }} />
            )}
            {options && !cloud && central && (
              <Typography
                variant="body2"
                data-feedback-selfhost-line=""
                sx={{
                  color: "text.secondary",
                  mt: 2
                }}>
                {[`${FEEDBACK_WORDS.toSlatebox}: ${FEEDBACK_WORDS.selfHostLine}`, attach && shot ? FEEDBACK_WORDS.shotGoes : null, options.registered ? FEEDBACK_WORDS.installGoes : null].filter(Boolean).join(' ')}
              </Typography>
            )}
            {adminButton && !admin && (
              <Typography
                variant="body2"
                data-feedback-admin-line=""
                sx={{
                  color: "text.secondary",
                  mt: central ? 0.5 : 2
                }}>{FEEDBACK_WORDS.adminLine}</Typography>
            )}
            {unreachable && (
              <Alert severity="warning" sx={{ mt: 2 }} data-feedback-unreachable=""
                action={<Button color="inherit" size="small" disabled={busy} onClick={() => send('admin')}>{admin ? FEEDBACK_WORDS.keepHere : FEEDBACK_WORDS.toAdmin}</Button>}>
                {FEEDBACK_WORDS.unreachable}
              </Alert>
            )}
            {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
          </DialogContent>
          <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Button onClick={close} disabled={busy}>Cancel</Button>
            {cloud && <Button variant="contained" disableElevation disabled={!ready || busy} onClick={() => send('slatebox')} data-feedback-send="slatebox">{FEEDBACK_WORDS.toSlatebox}</Button>}
            {options && !cloud && central && <Button variant={admin ? 'contained' : 'outlined'} disableElevation disabled={!ready || busy} onClick={() => send('slatebox')} data-feedback-send="slatebox">{FEEDBACK_WORDS.toSlatebox}</Button>}
            {adminButton && <Button variant="outlined" disabled={!ready || busy} onClick={() => send('admin')} data-feedback-send="admin">{adminButton}</Button>}
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
