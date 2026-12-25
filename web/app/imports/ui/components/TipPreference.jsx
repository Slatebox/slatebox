import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { ProfileInterests } from './OnboardingInterests'
import { privacySignal } from '../../api/common/privacy-signal.mjs'

export default function TipPreference() {
  const id = useTracker(() => Meteor.userId(), [])
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    let current = true
    setState(null)
    if (id && Meteor.settings.public.personalizedTips && !privacySignal()) {
      Meteor.callAsync('tips.preference').then(value => { if (current) setState(value) }, () => {})
    }
    return () => { current = false }
  }, [id])
  const questions = id && !privacySignal() && <ProfileInterests key={id} id={id} showExample={state === 'available' || state === 'held'} />
  if (!state) return questions
  const joined = state === 'joined'
  async function change(value) {
    setBusy(true)
    setError(false)
    try { setState(await Meteor.callAsync('tips.preference', value)) }
    catch { setError(true) }
    finally { setBusy(false) }
  }
  return <>{questions}<div style={{ marginTop: 12 }} aria-live="polite">
    <Typography variant="body2">{state === 'finished' ? 'Your Slatebox email series has ended.' :
      (joined ? 'You’re signed up for personalized Slatebox tips.' :
        'Get up to 3 visual tips by email over 2 weeks, based on how you use Slatebox. We measure opens, clicks and in-app results. Unsubscribe anytime.')}</Typography>
    {state !== 'finished' && <Button size="small" disabled={busy} onClick={() => change(!joined)}>{joined ? 'Unsubscribe' : 'Email me personalized tips'}</Button>}
    {state === 'held' && <Button size="small" disabled={busy} onClick={() => change(false)}>No thanks</Button>}
    {error && <Typography variant="body2" role="alert">Couldn’t save that. Try again.</Typography>}
  </div></>
}
