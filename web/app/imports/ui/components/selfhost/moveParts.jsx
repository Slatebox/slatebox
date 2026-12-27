// What the move to Slatebox Cloud (MoveToCloudPanel.jsx) and sending slates again (SendSlates.jsx) are made of: the sign-in there,
// its steps, and following it on the server.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import Alert from '@mui/material/Alert'
import CheckIcon from '@mui/icons-material/Check'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { FLOW_WORDS } from '../../../api/common/selfhost-options.mjs'

export const INK = '#193c2f'
export const GOLD = '#f2cf87'
export const primarySx = { bgcolor: INK, color: '#fff', '&:hover': { bgcolor: '#2c5444' }, textTransform: 'none', fontWeight: 800 }
// The states the panel follows (review waits for the administrator, so it is not followed).
export const ACTIVE = ['signing_in', 'exporting', 'uploading', 'confirming']
export const reasonOf = (error) => error?.reason || error?.message || 'Something went wrong. Try again.'
export const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(bytes > 10 * 1024 * 1024 ? 0 : 1)} MB`
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// Slatebox Cloud's approval page in a window of its own. The window is opened on the click itself
// (a window opened after waiting for the server is blocked), then pointed at the page; where none
// opens (blocked, or no browser here), the panel says so and shows the link for another device.
export function cloudWindow() {
  let win = null
  try {
    win = window.open('', 'slatebox-cloud', 'width=520,height=720')
  } catch {
    win = null
  }
  return {
    blocked: !win,
    go(url) {
      if (!win || win.closed) return false
      try {
        win.location.href = url
        return true
      } catch {
        return false
      }
    },
    close() {
      try { win?.close() } catch { /* already closed */ }
    },
  }
}

// Follows the move on the server every 1.5 seconds while it is under way.
export function useFlow(initial) {
  const [flow, setFlow] = React.useState(initial || null)
  React.useEffect(() => setFlow((now) => (initial && (!now || initial._id !== now._id || initial.updatedAt > (now.updatedAt || 0)) ? initial : now)), [initial])
  const id = flow?._id
  const state = flow?.state
  React.useEffect(() => {
    if (!id || !ACTIVE.includes(state)) return undefined
    let live = true
    const timer = setInterval(() => {
      Meteor.callAsync('selfhost.follow', id).then((next) => { if (live && next) setFlow(next) }, () => {})
    }, 1500)
    return () => { live = false; clearInterval(timer) }
  }, [id, state])
  return [flow, setFlow]
}

// A device sign-in under way: the code, the link (opened for the person), and the same link
// printed for any other device, since a server's admin may well be on another computer than the browser that would open.
export function SignInBox({ signIn, popupBlocked, onOpen, onCancel, busy }) {
  const [copied, setCopied] = React.useState(false)
  if (!signIn) return null
  const copy = () => navigator.clipboard?.writeText(signIn.verificationUriComplete).then(() => setCopied(true), () => {})
  return (
    <Box data-testid="cloud-sign-in" sx={{ borderRadius: 2, border: '1px solid', borderColor: 'shell.border', p: 1.5, display: 'grid', gap: 1 }}>
      <Typography variant="body2"><b>{FLOW_WORDS.signing_in}.</b> Approve this code on Slatebox Cloud, signed in with your account there (or create one, free).</Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <Typography data-testid="cloud-user-code" sx={{ fontFamily: 'ui-monospace, monospace', fontSize: 24, fontWeight: 800, letterSpacing: '.12em' }}>{signIn.userCode}</Typography>
        <Button variant="contained" size="small" endIcon={<OpenInNewIcon />} onClick={onOpen} data-testid="cloud-open">Open Slatebox Cloud</Button>
        {onCancel && <Button size="small" disabled={busy} onClick={onCancel} data-testid="cloud-cancel" sx={{ textTransform: 'none' }}>Cancel</Button>}
      </Box>
      {popupBlocked && <Alert severity="info" sx={{ py: 0 }} data-testid="popup-blocked">No window opened (this browser blocked it). Open the link below here or on another device.</Alert>}
      <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
        Not on this computer? Open this link on any device, your phone included:{' '}
        <Link href={signIn.verificationUriComplete} target="_blank" rel="noopener" data-testid="cloud-link" sx={{ wordBreak: 'break-all' }}>{signIn.verificationUriComplete}</Link>
        <IconButton size="small" aria-label="Copy the link" onClick={copy} sx={{ ml: 0.5 }}><ContentCopyIcon sx={{ fontSize: 14 }} /></IconButton>
        {copied && 'Copied.'}
      </Typography>
    </Box>
  )
}

export function Steps({ order, state, words = FLOW_WORDS }) {
  const at = order.indexOf(state)
  return (
    <Box component="ol" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.5 }} data-testid="flow-steps">
      {order.map((step, i) => (
        <Box component="li" key={step} data-step={step} data-done={i < at ? 'true' : 'false'} sx={{ display: 'flex', gap: 1, alignItems: 'center', opacity: i > at ? 0.5 : 1 }}>
          <Box sx={{ width: 18, height: 18, borderRadius: '50%', flex: 'none', display: 'grid', placeItems: 'center', bgcolor: i < at ? '#2f7a4f' : i === at ? GOLD : 'shell.border', color: '#fff' }}>
            {i < at && <CheckIcon sx={{ fontSize: 14 }} />}
          </Box>
          <Typography variant="body2" sx={{ fontWeight: i === at ? 700 : 400 }}>{words[step]}</Typography>
        </Box>
      ))}
    </Box>
  )
}
