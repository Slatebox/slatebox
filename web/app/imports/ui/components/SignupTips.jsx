import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { privacySignal } from '../../api/common/privacy-signal.mjs'
import { FOUND_US_ABOVE_COOKIE, foundUsCardDue } from '../../api/common/found-us.mjs'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import { registrationDetails } from '../jotai/atoms'

// Share the post-signup slot with the optional referral survey. Registration and
// the canvas never wait for email preferences. Each account owns its own UI state.
export default function SignupTips({ children }) {
  const user = useTracker(() => {
    const u = Meteor.user()
    return u && { id: u._id, member: u.isAnonymous === false, student: !!u.classroom?.student, ask: u.foundUsAsk }
  }, [])
  const dialogOpen = Boolean(useAtomValue(registrationDetails)?.registrationOpen)
  const due = Meteor.settings.public.personalizedTips && foundUsCardDue({
    ...user, cloud: Meteor.settings.public.growth?.on === true, privacy: privacySignal(), dialogOpen,
  })
  const returning = Meteor.settings.public.personalizedTips && user?.member && !user.student &&
    Meteor.settings.public.growth?.on === true && !privacySignal() && !dialogOpen && !due
  return <Invitation key={user?.id} id={user?.id} welcome={!!due} due={!!(due || returning)}>{children}</Invitation>
}

function Invitation({ id, due, welcome, children }) {
  const [phase, setPhase] = useState('check')
  const [automatic, setAutomatic] = useState(false)
  useEffect(() => {
    if (!due || phase !== 'check') return undefined
    let current = true
    const timer = setTimeout(async () => {
      if (Meteor.userId() !== id || privacySignal()) return setPhase('done')
      try {
        const ticket = await Meteor.callAsync('tips.preference', welcome ? 'offer' : 'return', 'signup')
        if (!current) return
        if (!ticket || Meteor.userId() !== id || privacySignal()) return setPhase('done')
        const response = await fetch('/tips-signup', { method:'POST', cache:'no-store', redirect:'error',
          headers:{ 'X-Slatebox-Member':id, 'X-Slatebox-Offer':ticket } })
        if (!response.ok) throw Error('Unavailable')
        const reply = await response.json()
        if (!current) return
        setAutomatic(reply === 'default')
        setPhase(reply === 'available' || reply === 'default' ? 'ask' : 'done')
      } catch {
        if (!current) return
        // The response could be lost after the server recorded the default.
        const status = await Meteor.callAsync('tips.preference').catch(() => null)
        if (!current) return
        setAutomatic(status === 'joined')
        setPhase(status === 'joined' || status === 'held' ? 'ask' : 'done')
      }
    }, 1200)
    return () => { current = false; clearTimeout(timer) }
  }, [id, due, welcome, phase])
  useEffect(() => {
    if (phase !== 'saved' && phase !== 'off') return undefined
    const timer = setTimeout(() => setPhase('done'), 3000)
    return () => clearTimeout(timer)
  }, [phase])
  async function decline() {
    if (Meteor.userId() !== id) return setPhase('done')
    setPhase('saving')
    try {
      const result = await Meteor.callAsync('tips.preference', false)
      setPhase(result === 'finished' || !automatic ? 'off' : 'error')
    } catch { setPhase('error') }
  }
  async function join() {
    if (Meteor.userId() !== id || privacySignal()) return setPhase('done')
    setPhase('saving')
    try {
      const reply = await Meteor.callAsync('tips.preference', true, 'signup')
      setPhase(reply === 'joined' ? 'saved' : 'error')
    } catch { setPhase('error') }
  }
  if (!due || phase === 'done') return children
  if (phase === 'check') return null
  const busy = phase === 'saving'
  const card = <Paper role="region" aria-label="Slatebox email tips" elevation={4} data-signup-tips={phase}
    sx={{ p:2, borderRadius:2,
      width:380, maxWidth:'calc(100vw - 24px)', boxSizing:'border-box', maxHeight:'60dvh', overflowY:'auto' }}>
    {phase === 'off' ? <Typography variant="body2" role="status">You won’t receive Slatebox tips.</Typography> : phase === 'saved' ? <Typography variant="body2" role="status">
      You’re signed up. Tips go to your verified email. You can unsubscribe in Profile.
    </Typography> : <>
      <Typography variant="subtitle2" component="h2" sx={{fontWeight:700}}>{automatic ? 'Slatebox tips are on' : 'Want a few tips for your first slates?'}</Typography>
      <Typography variant="body2" sx={{mt:0.5}}>{automatic ? 'You’re signed up for' : 'Get'} up to 3 emails in 2 weeks with demos based on how you use Slatebox. Unsubscribe anytime.</Typography>
      {phase === 'error' && <Typography variant="body2" role="alert">Couldn’t confirm your choice. Try again or check Profile.</Typography>}
      <Box sx={{display:'flex', flexWrap:'wrap', gap:1, mt:1.5}}>
        <Button variant="contained" size="small" disabled={busy} onClick={automatic ? () => setPhase('done') : join}>{busy ? 'Saving…' : automatic ? 'Got it' : 'Yes, email me tips'}</Button>
        <Button size="small" disabled={busy} onClick={decline}>No thanks</Button>
      </Box>
    </>}
  </Paper>
  const position = { position:'fixed', zIndex:1250, left:12, bottom:FOUND_US_ABOVE_COOKIE }
  if (window.matchMedia?.('(max-width: 600px)').matches) return <Box sx={position}>{card}</Box>
  return <CornerDockItem order={DOCK_ORDER.guestSave} fallback={position}>{card}</CornerDockItem>
}
