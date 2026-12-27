// My learning: moving a class account's certificates to the student's own account (server/learn/certificate-move.mjs),
// only where the school allows it. The student starts in their OWN account (Bring certificates: a request kept in this
// tab only, for 15 minutes), signs in to the class account through the ordinary Sign out, and moves them there, where the
// page names the account they go to. Nothing opens by itself: each step starts with a click. In the app only: no agent,
// tool or API key asks for or confirms a move.
import React, { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import learnApi from '../../../api/client/learn'
import { signOut } from '../../../api/client/signOut'

import { bringAsked as bringAskedIn, heldMove as heldMoveIn, holdMove as holdMoveIn } from './certificateMoveSteps.mjs'

const tabStorage = () => { try { return window.sessionStorage } catch { return null } }
export const heldMove = () => heldMoveIn(tabStorage())
const holdMove = (value) => holdMoveIn(tabStorage(), value)
export const bringAsked = () => bringAskedIn(tabStorage(), typeof window === 'undefined' ? '' : window.location.search)

const reasonOf = (error, fallback) => error?.reason || error?.message || fallback
const plural = (n) => `${n} certificate${n === 1 ? '' : 's'}`

export default function CertificateMove({ onMoved }) {
  const [status, setStatus] = useState(null)
  const [held, setHeld] = useState(() => heldMove())
  const [open, setOpen] = useState(null) // 'explain' | 'next' | { count, to }
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [done, setDone] = useState(false)
  useEffect(() => {
    let live = true
    learnApi.moveStatus().then((s) => { if (live) setStatus(s) }, () => {})
    return () => { live = false }
  }, [])
  if (!status) return null
  const keep = (value) => { holdMove(value); setHeld(value) }
  const close = () => { if (!busy) { setOpen(null); setProblem('') } }
  const leave = () => { setOpen(null); signOut() }
  // Not now in one's own account: the step is forgotten, and an address that asked for it (?certificates=bring) no more
  const dismiss = () => {
    keep(null)
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.has('certificates')) {
        url.searchParams.delete('certificates')
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
      }
    } catch { /* no address to change */ }
  }

  // ---------- the class account ----------
  if (status.canMove) {
    if (done || (status.moved && !status.waiting)) return <Typography variant="body2" color="text.secondary" data-certificate-move="moved">Your certificates moved to your own account.</Typography>
    if (!status.waiting) return null
    // signed in here on the way to their own account: a Google or Microsoft sign-in linked to this class account lands here
    if (held?.step === 'bring') {
      return (
        <Box data-certificate-move="wrong-account" sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography variant="body2" color="text.secondary">This is your class account. This sign-in belongs to your class account. Use another one to reach your own account.</Typography>
          <Button size="small" variant="outlined" onClick={leave}>Sign out and try again</Button>
          <Button size="small" onClick={() => keep(null)}>Not now</Button>
        </Box>
      )
    }
    const start = async () => {
      setProblem('')
      if (held?.step !== 'confirm') { setOpen('explain'); return }
      setBusy(true)
      try {
        setOpen(await learnApi.previewMove(held.token))
      } catch (error) {
        if (error?.error === 'expired' || error?.error === 410) keep(null)
        setProblem(reasonOf(error, 'That did not work. Try again.'))
      }
      setBusy(false)
    }
    const move = async () => {
      setBusy(true)
      setProblem('')
      try {
        await learnApi.confirmMove(held.token)
        keep(null)
        setDone(true)
        setOpen(null)
        onMoved?.()
      } catch (error) {
        setProblem(reasonOf(error, 'The certificates could not be moved. Try again.'))
      }
      setBusy(false)
    }
    return (
      <Box data-certificate-move="class" sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="body2" color="text.secondary">This account belongs to your school. Move your certificates to your own account while you can still sign in.</Typography>
        <Button size="small" variant="outlined" disabled={busy} onClick={start}>{held?.step === 'confirm' ? 'Move them now' : 'Move them'}</Button>
        {problem && !open && <Alert severity="error" sx={{ width: '100%' }}>{problem}</Alert>}
        <Dialog open={open === 'explain'} onClose={close} fullWidth maxWidth="xs" data-certificate-move-dialog="explain">
          <DialogTitle>Move your certificates</DialogTitle>
          <DialogContent>
            <Typography variant="body2" sx={{ mb: 1 }}>First sign in to your own Slatebox account, not this one. In My learning, choose Bring certificates.</Typography>
            <Typography variant="body2">Then sign in to this class account again and move them here.</Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={close}>Cancel</Button>
            <Button variant="contained" onClick={() => { keep({ step: 'bring' }); leave() }}>Sign out and continue</Button>
          </DialogActions>
        </Dialog>
        <Dialog open={Boolean(open && typeof open === 'object')} onClose={close} fullWidth maxWidth="xs" data-certificate-move-dialog="confirm">
          {open && typeof open === 'object' && (
            <>
              <DialogTitle>Move {plural(open.count)}?</DialogTitle>
              <DialogContent>
                <Typography variant="body2" sx={{ mb: 1 }}>They go to the account of {open.to.name}, {open.to.signIn}.</Typography>
                <Typography variant="body2">This class account keeps none of them, and a move can&apos;t be undone.</Typography>
                {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
              </DialogContent>
              <DialogActions>
                <Button onClick={close} disabled={busy}>Cancel</Button>
                <Button variant="contained" onClick={move} disabled={busy || open.count === 0}>{busy ? 'Moving…' : 'Move them'}</Button>
              </DialogActions>
            </>
          )}
        </Dialog>
      </Box>
    )
  }

  // ---------- the student's own account ----------
  if (!status.canReceive) return null
  if (held?.step === 'confirm') {
    return (
      <Box data-certificate-move="next" sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="body2" color="text.secondary">Now sign in to your class account to move your certificates here.</Typography>
        <Button size="small" variant="outlined" onClick={leave}>Sign out and continue</Button>
        <Button size="small" onClick={() => keep(null)}>Not now</Button>
      </Box>
    )
  }
  if (!bringAsked()) return null
  const bring = async () => {
    setBusy(true)
    setProblem('')
    try {
      const { token, expiresAt } = await learnApi.requestMove()
      keep({ step: 'confirm', token, expiresAt })
      setOpen('next')
    } catch (error) {
      setProblem(reasonOf(error, 'That did not work. Try again.'))
    }
    setBusy(false)
  }
  return (
    <Box data-certificate-move="bring" sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      <Typography variant="body2" color="text.secondary">Bring the certificates of a class account to this account.</Typography>
      <Button size="small" variant="outlined" disabled={busy} onClick={bring}>Bring certificates</Button>
      <Button size="small" onClick={dismiss}>Not now</Button>
      {problem && <Alert severity="error" sx={{ width: '100%' }}>{problem}</Alert>}
      <Dialog open={open === 'next'} onClose={close} fullWidth maxWidth="xs" data-certificate-move-dialog="next">
        <DialogTitle>Now sign in to your class account</DialogTitle>
        <DialogContent>
          <Typography variant="body2">There, open My learning and choose Move them now. This works for 15 minutes, in this tab only.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={close}>Later</Button>
          <Button variant="contained" onClick={leave}>Sign out and continue</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
