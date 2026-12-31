import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Close from '@mui/icons-material/Close'
import { registrationDetails } from '../jotai/atoms'
import { useReleaseHold } from '../../api/client/release-hold.mjs'
import CONSTANTS from '../../api/common/constants'
import { privacySignal, readRemembered } from '../../api/common/growth.mjs'
import {
  FOUND_US_ABOVE_COOKIE, FOUND_US_AGENTS, FOUND_US_AGENT_LABELS, FOUND_US_COPY, FOUND_US_HINTS, FOUND_US_LABELS, FOUND_US_OTHER_MAX,
  foundUsCardDue, foundUsGuess, foundUsHeldOn, foundUsOrder,
} from '../../api/common/found-us.mjs'
import { useLocation } from '../router'
import { onHandsOff } from '../../api/client/hands.mjs'
import useQuestionTurn, { useOnStage } from '../common/useQuestionTurn'
import SignupTips from './SignupTips'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'

const matches = (query) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches
const call = (input) => Meteor.callAsync(CONSTANTS.methods.growth.foundUs, input)
// a moment after the account dialog closes, so the "saved" message is read first
const SETTLE_MS = 1200
const THANKS_MS = 2500
const HEADINGS = { thanks: FOUND_US_COPY.thanks, agent: FOUND_US_COPY.whichAgent }
const NEXT = { agent: 'agent', other: 'other' }

/**
 * "How did you hear about Slatebox?" (imports/api/common/found-us.mjs): once, right after someone makes an account, a
 * small card with one-tap choices, in the guest's save card's place (the person just saved). It is the post-sign-up
 * screen: "Your account is ready." over the question, as soon as the account dialog closes (or the page is back from
 * Google, GitHub or Microsoft; on a slate, once they have made something there and paused, foundUsWaits), never waiting for the cookie notice; on a phone it sits just above that notice. Any choice is saved as it
 * is tapped; "An agent" then asks which one and "Other" offers a short line, both optional. Skip and × put it away for
 * good. It never blocks anything: errors are swallowed and the card simply goes. On a phone it sits along the bottom.
 */
export default function FoundUsCard() {
  return <SignupTips><ReferralSurvey /></SignupTips>
}

function ReferralSurvey() {
  const user = useTracker(() => {
    const u = Meteor.user()
    return u ? { member: u.isAnonymous === false, student: Boolean(u.classroom?.student), ask: u.foundUsAsk ?? null } : null
  }, [])
  const dialogOpen = Boolean(useAtomValue(registrationDetails)?.registrationOpen)
  // not on the start page a new account lands on: one thing at a time there (found-us.mjs foundUsHeldOn)
  const { pathname } = useLocation()
  // 'ask' (the choices), 'agent' (which one), 'other' (the short line), 'thanks', or null (not showing)
  const [phase, setPhase] = useState(null)
  const [choice, setChoice] = useState(null)
  const [other, setOther] = useState('')
  const asked = useRef(false)
  // on a slate: once they have made something there, and no other card or dialog is up
  const onStage = useOnStage()
  const turn = useQuestionTurn(pathname, !asked.current && user?.ask === 'due')
  useReleaseHold(phase && phase !== 'thanks') // (it is asked once: a reload would lose it)
  const due = !asked.current && foundUsCardDue({
    member: user?.member, student: user?.student, ask: user?.ask, cloud: Meteor.settings.public?.growth?.on === true, privacy: privacySignal(), dialogOpen,
  }) && !foundUsHeldOn(pathname) && turn

  useEffect(() => {
    if (!due) return undefined
    let stop = null
    // and never while they type or hold a press
    const timer = setTimeout(() => { stop = onHandsOff(() => {
      if (asked.current) return
      asked.current = true
      // only the card whose call moved the account from 'due' shows (a second tab's does not)
      call({ step: 'shown' }).then((mine) => { if (mine === true) setPhase('ask') }, () => {})
    }) }, SETTLE_MS)
    return () => { clearTimeout(timer); stop?.() }
  }, [due])

  useEffect(() => {
    if (phase !== 'thanks') return undefined
    const timer = setTimeout(() => setPhase(null), THANKS_MS)
    return () => clearTimeout(timer)
  }, [phase])

  // up already when a room opens or somebody presents: out of the way until that is over
  if (!phase || onStage) return null
  const close = () => {
    if (phase === 'ask') call({ step: 'skip' }).catch(() => {})
    setPhase(null)
  }
  const pick = (value) => {
    setChoice(value)
    call({ step: 'answer', choice: value }).catch(() => {})
    // which agent, or the short line, may follow; any other choice is done
    setPhase(NEXT[value] || 'thanks')
  }
  const pickAgent = (agent) => {
    call({ step: 'answer', choice: 'agent', agent }).catch(() => {})
    setPhase('thanks')
  }
  const sendOther = (event) => {
    event.preventDefault()
    const line = other.trim()
    if (line) call({ step: 'answer', choice: 'other', other: line.slice(0, FOUND_US_OTHER_MAX) }).catch(() => {})
    setPhase('thanks')
  }

  // Arrived from Show HN or Product Hunt (the first-touch source this browser remembers): that choice comes first, picked out.
  const guess = foundUsGuess(readRemembered()?.s)
  const phone = matches('(max-width: 600px)')
  const chipSx = { height: 'auto', minHeight: 32, py: 0.5, '& .MuiChip-label': { whiteSpace: 'normal' } }
  const card = (
    <Paper elevation={4} role="region" aria-label={FOUND_US_COPY.title} data-found-us-card={phase}
      sx={{ width: phone ? '100%' : 360, maxWidth: phone ? '100%' : 'min(100%, calc(100vw - 32px))', p: 2, borderRadius: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {phase === 'ask' && <Typography variant="body2" color="text.secondary" data-found-us-welcome="" sx={{ mb: 0.25 }}>{FOUND_US_COPY.welcome}</Typography>}
          <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 700 }}>
            {HEADINGS[phase] || FOUND_US_COPY.title}
          </Typography>
        </Box>
        <IconButton size="small" aria-label="Close" onClick={close} data-found-us-close="" sx={{ mt: -0.5, mr: -0.5 }}><Close fontSize="small" /></IconButton>
      </Box>
      {phase === 'ask' && <>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{guess ? FOUND_US_COPY.guessed.replace('{choice}', FOUND_US_LABELS[guess]) : FOUND_US_COPY.body}</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.5 }}>
          {foundUsOrder(guess).map((value) => (
            <Chip key={value} label={FOUND_US_LABELS[value]} title={FOUND_US_HINTS[value]} variant={value === guess ? 'filled' : 'outlined'}
              color={value === guess ? 'primary' : 'default'} clickable aria-pressed={value === guess ? 'true' : undefined}
              data-found-us-choice={value} data-found-us-guess={value === guess ? '' : undefined} onClick={() => pick(value)} sx={chipSx} />
          ))}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Button size="small" color="inherit" data-found-us-skip="" sx={{ textTransform: 'none' }} onClick={close}>{FOUND_US_COPY.skip}</Button>
        </Box>
      </>}
      {phase === 'agent' && <>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
          {FOUND_US_AGENTS.map((agent) => (
            <Chip key={agent} label={FOUND_US_AGENT_LABELS[agent]} variant="outlined" clickable size="small"
              data-found-us-agent={agent} onClick={() => pickAgent(agent)} sx={chipSx} />
          ))}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Button size="small" color="inherit" data-found-us-done="" sx={{ textTransform: 'none' }} onClick={() => setPhase('thanks')}>{FOUND_US_COPY.skip}</Button>
        </Box>
      </>}
      {phase === 'other' && (
        <Box component="form" onSubmit={sendOther} sx={{ display: 'flex', gap: 1, mt: 1.5, alignItems: 'flex-start' }}>
          <TextField size="small" fullWidth label={FOUND_US_COPY.otherLabel} value={other} autoComplete="off"
            onChange={(event) => setOther(event.target.value.slice(0, FOUND_US_OTHER_MAX))}
            slotProps={{ htmlInput: { maxLength: FOUND_US_OTHER_MAX, 'data-found-us-other': '' } }} />
          <Button type="submit" size="small" variant="contained" data-found-us-send="" sx={{ textTransform: 'none', mt: 0.5 }}>{FOUND_US_COPY.send}</Button>
        </Box>
      )}
      {phase === 'thanks' && choice && <Typography variant="body2" color="text.secondary" role="status" sx={{ mt: 0.5 }}>{FOUND_US_LABELS[choice]}</Typography>}
    </Paper>
  )
  if (phone) {
    return <Box sx={{ position: 'fixed', left: 12, right: 12, bottom: FOUND_US_ABOVE_COOKIE, zIndex: 1250 }}>{card}</Box>
  }
  // On a canvas, in the corner dock where the guest's save card was (CanvasCornerDock.jsx); elsewhere, its own place.
  return <CornerDockItem order={DOCK_ORDER.guestSave} growth="foundUs" fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
    {card}
  </CornerDockItem>
}
