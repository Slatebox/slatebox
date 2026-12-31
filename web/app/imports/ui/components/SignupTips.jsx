import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { InterestFields, TipExample } from './OnboardingInterests'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { privacySignal } from '../../api/common/privacy-signal.mjs'
import { FOUND_US_ABOVE_COOKIE, foundUsCardDue } from '../../api/common/found-us.mjs'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import { registrationDetails } from '../jotai/atoms'
import { useLocation } from '../router'
import { onHandsOff } from '../../api/client/hands.mjs'
import useQuestionTurn, { useOnStage } from '../common/useQuestionTurn'
import { useReleaseHold } from '../../api/client/release-hold.mjs'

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
  const [answers,setAnswers] = useState({})
  const [subscribe,setSubscribe] = useState(false)
  const [answered,setAnswered] = useState(false)
  const [automatic, setAutomatic] = useState(false)
  // On a slate it waits as the question does, until they have made something there (useQuestionTurn). Its turn come, it
  // keeps it: the next card never takes it away while they answer.
  const [mine, setMine] = useState(false)
  const onStage = useOnStage()
  const turn = useQuestionTurn(useLocation().pathname, due && phase === 'check' && !mine)
  useEffect(() => { if (due && turn) setMine(true) }, [due, turn])
  useReleaseHold(['ask', 'saving', 'error'].includes(phase)) // (offered once, and what is chosen is only here)
  useEffect(() => {
    if (!due || !mine || phase !== 'check') return undefined
    let current = true, stop = null
    const offer = async () => {
      if (Meteor.userId() !== id || privacySignal()) return setPhase('done')
      try {
        const ticket = await Meteor.callAsync('tips.preference', welcome ? 'offer' : 'return', 'signup')
        if (!current) return
        if (!ticket || Meteor.userId() !== id || privacySignal()) return setPhase('done')
        if (ticket === 'confirm') return setPhase('ask')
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
        setAutomatic(false)
        setPhase(status === 'held' ? 'ask' : 'done')
      }
    }
    const timer = setTimeout(() => { stop = onHandsOff(offer) }, 1200)
    return () => { current = false; clearTimeout(timer); stop?.() }
  }, [id, due, mine, welcome, phase])
  useEffect(() => {
    if (phase !== 'saved' && phase !== 'off') return undefined
    const timer = setTimeout(() => setPhase('done'), 3000)
    return () => clearTimeout(timer)
  }, [phase])
  async function decline() {
    if (Meteor.userId() !== id) return setPhase('done')
    setPhase('saving')
    try {
      if (welcome) {
        if (automatic) await Meteor.callAsync('tips.preference', 'dismiss', 'signup')
        return setPhase('off')
      }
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
  async function saveChoices() {
    if (Meteor.userId() !== id || privacySignal()) return setPhase('done')
    setPhase('saving')
    if (answers.role || answers.goal) {
      try {
        if (!await Meteor.callAsync('tips.interests', answers)) throw Error()
        setAnswered(true)
      } catch { return setPhase('error') }
    }
    if (Meteor.userId() !== id || privacySignal()) return setPhase('done')
    return subscribe ? join() : decline()
  }
  if (!due || phase === 'done') return children
  // (others look at this screen: out of the way until that is over)
  if (phase === 'check' || onStage) return null
  const busy = phase === 'saving'
  const hasChoices = !!(answers.role || answers.goal || subscribe)
  const card = <Paper role="region" aria-label={welcome ? 'Your Slatebox goals' : 'Slatebox email tips'} elevation={4} data-signup-tips={phase}
    sx={{ p:2, borderRadius:2,
      width:396, maxWidth:'calc(100vw - 24px)', boxSizing:'border-box', maxHeight:'min(76dvh, calc(100dvh - 124px))', overflowY:'auto' }}>
    {phase === 'off' ? <Typography variant="body2" role="status">{answered ? 'Preferences saved.' : welcome ? 'You can set your preferences in Profile.' : 'You won’t receive Slatebox tips.'}</Typography> : phase === 'saved' ? <Typography variant="body2" role="status">
      {answered && 'Preferences saved. '}You’re signed up. Tips go to your verified email. You can unsubscribe in Profile.
    </Typography> : welcome ? <>
      <Typography variant="h6" component="h2">What brings you to Slatebox?</Typography>
      <Typography variant="body2" color="text.secondary" sx={{mt:.5,mb:1.5}}>
        Help us understand who uses Slatebox and tailor your tips. You can change or clear your answers in Profile.
      </Typography>
      <InterestFields value={answers} onChange={setAnswers} disabled={busy} />
      <Box component="label" sx={{display:'flex',gap:1,mt:1.5,alignItems:'flex-start',cursor:'pointer'}}>
        <Box component="input" type="checkbox" checked={subscribe} disabled={busy} onChange={e=>setSubscribe(e.target.checked)}
          sx={{width:18,height:18,m:0,mt:.25,flexShrink:0}} />
        <Box>
          <Typography component="span" display="block" variant="subtitle2">Email me personalized tips</Typography>
          <Typography component="span" display="block" variant="body2" color="text.secondary">
            Up to 3 emails in 2 weeks based on your choices and activity. We measure opens, clicks and in-app results. Unsubscribe anytime.
          </Typography>
        </Box>
      </Box>
      <TipExample answers={answers} />
      {phase === 'error' && <Typography variant="body2" role="alert">Couldn’t save all your choices. Try again or check Profile.</Typography>}
      <Box sx={{display:'flex',gap:1,mt:1.5,flexWrap:'wrap'}}>
        <Button variant="contained" size="small" disabled={busy || !hasChoices} onClick={saveChoices}>
          {busy ? 'Saving…' : subscribe ? 'Save and email me tips' : 'Save preferences'}
        </Button>
        <Button size="small" disabled={busy} onClick={decline}>Skip</Button>
      </Box>
    </> : <>
      <Typography variant="subtitle2" component="h2" sx={{fontWeight:700}}>{automatic ? 'Confirm your Slatebox tips' : 'Want a few tips for your first slates?'}</Typography>
      <Typography variant="body2" sx={{mt:0.5}}>Get up to 3 emails in 2 weeks with demos based on how you use Slatebox. We measure opens, clicks and in-app results. Unsubscribe anytime.</Typography>
      <TipExample />
      {phase === 'error' && <Typography variant="body2" role="alert">Couldn’t confirm your choice. Try again or check Profile.</Typography>}
      <Box sx={{display:'flex', flexWrap:'wrap', gap:1, mt:1.5}}>
        <Button variant="contained" size="small" disabled={busy} onClick={join}>{busy ? 'Saving…' : 'Yes, email me tips'}</Button>
        <Button size="small" disabled={busy} onClick={decline}>No thanks</Button>
      </Box>
    </>}
  </Paper>
  const position = { position:'fixed', zIndex:1250, left:12, bottom:FOUND_US_ABOVE_COOKIE }
  if (window.matchMedia?.('(max-width: 600px)').matches) return <Box sx={position}>{card}</Box>
  return <CornerDockItem order={DOCK_ORDER.guestSave} growth="foundUs" fallback={position}>{card}</CornerDockItem>
}
