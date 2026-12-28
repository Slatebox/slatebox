import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import Close from '@mui/icons-material/Close'
import CONSTANTS from '../../api/common/constants'
import { TOGETHER_COPY, doneWords, personLine } from '../../api/common/together-card.mjs'
import { useSetAtom } from 'jotai'
import { useTracker } from 'meteor/react-meteor-data'
import { registrationDetails } from '../jotai/atoms'
import { cardSurface } from './cards/BalancedCard'
import { CARD } from '../../api/common/card-tokens.mjs'
import { callForTeam } from '../common/page-team'

const errorWords = (error) => (typeof error?.reason === 'string' && error.reason) || (typeof error?.message === 'string' && error.message) || 'That did not work. Try again.'

/**
 * The worked-together card (Team from a shared slate, server/teams/from-slate-core.mjs), one body for the canvas
 * (TogetherCardDock.jsx) and Ask Slatebox (chat-cards: together-team).
 *   view 'owner': "2 people worked on this together. Add them to your team and keep it in a project.", who is live now
 *                 (a member's name; Guest with Ask them to sign up), Add to my team and Start a project with this slate:
 *                 both run team.fromSlate. onDismiss: the canvas card's inline X (never again for that slate), its
 *                 only close: no second Dismiss, Not now or Done button. The buttons share a row when both fit, else
 *                 each takes the full width.
 *   view 'guest': "Join <owner>'s team to keep working here": a guest signs up first, then accepts the invitation
 *                 (teams.accept). Never an automatic join.
 */
// On a phone or a touch screen the X keeps its look (30px) and is tapped in a 44px square: 7px out at the sides (the
// title is 8px away), 10px up into the card's padding and 4px down, where the text below begins, so it covers no words.
const CLOSE_TAP = { '@media (max-width:599.95px), (pointer: coarse)': { overflow: 'visible', '&::after': { content: '""', position: 'absolute', top: -10, bottom: -4, left: -7, right: -7 } } }

export default function TogetherTeamCard({ shareId, data, focus = 'team', onDismiss = null, onSettled = null, elevation = 4, framed = true, kept = null, onResult = null }) {
  const [busy, setBusy] = useState(false)
  // kept/onResult: the canvas dock keeps what was saved, so the card a call took off screen comes back with it, not
  // with its buttons again
  const [result, setOwnResult] = useState(kept)
  const setResult = (value) => { setOwnResult(value); onResult?.(value) }
  const [problem, setProblem] = useState('')
  // the Save your work dialog, as the account menu opens it (AccountMenu.jsx useSaveYourWork), back here after
  const setRegistration = useSetAtom(registrationDetails)
  const saveYourWork = ({ message }) => setRegistration({ type: 'registration', registrationOpen: true, registrationMessage: message, returnAfterSave: true })
  // a guest who saves their account from this card stays on the page (same account id): Join the team, not Sign up again
  const savedNow = useTracker(() => { const user = Meteor.user({ fields: { isAnonymous: 1 } }); return Boolean(user && user.isAnonymous !== true) }, [])
  if (!data || (data.view !== 'owner' && data.view !== 'guest')) return null

  async function run(options) {
    if (busy) return
    setBusy(true)
    setProblem('')
    try {
      const answer = await callForTeam(CONSTANTS.methods.team.fromSlate, { shareId, ...options })
      setResult(answer)
      onSettled?.(doneWords(answer))
    } catch (error) {
      setProblem(errorWords(error))
    } finally {
      setBusy(false)
    }
  }
  async function accept() {
    if (busy) return
    setBusy(true)
    setProblem('')
    try {
      await Meteor.callAsync(CONSTANTS.methods.teams.accept, data.invitationId)
      setResult({ joined: true })
      onSettled?.(`You joined ${data.team || `${data.owner}'s team`}.`)
    } catch (error) {
      setProblem(errorWords(error))
    } finally {
      setBusy(false)
    }
  }

  const owner = data.view === 'owner'
  const people = result?.people?.length ? result.people : data.people || []
  // asked for a project in Ask Slatebox with no one else here: the project only
  const alone = owner && !(data.people || []).length
  const title = alone ? TOGETHER_COPY.project : owner ? TOGETHER_COPY.title(data.count || 2) : TOGETHER_COPY.guestTitle(data.owner || 'the owner')
  const saved = data.saved === true || savedNow
  // the server says when Add to my team cannot work for this owner (one team per person here, or no invite permission)
  const addTeam = owner && data.addTeam !== false
  const body = alone ? TOGETHER_COPY.projectAlone : owner ? (addTeam ? TOGETHER_COPY.body : TOGETHER_COPY.bodyNoTeam) : saved ? TOGETHER_COPY.guestBodyMember : TOGETHER_COPY.guestBodyGuest
  const done = Boolean(result)
  const projectFirst = owner && focus === 'project'

  const inner = <>
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
      <Typography variant="subtitle2" component="h2" sx={{ flex: 1, fontWeight: 700 }}>{title}</Typography>
      {onDismiss && <IconButton size="small" aria-label={TOGETHER_COPY.dismiss} onClick={onDismiss} sx={{ mt: -.5, mr: -.5, ...CLOSE_TAP }}><Close fontSize="small" /></IconButton>}
    </Box>
    <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }} role={done ? 'status' : undefined}>
      {done ? (owner ? doneWords(result) : `You joined ${data.team || `${data.owner}'s team`}.`) : body}
    </Typography>
    {owner && people.length > 0 && <Box component="ul" aria-label="Who is here now" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1, display: 'grid', gap: .5 }}>
      {people.map((person, index) => {
        const line = personLine(person)
        return <Box component="li" key={`${line.name}-${index}`} data-together-person={person.kind} sx={{ display: 'flex', gap: 1, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{line.name}</Typography>
          {line.note && <Typography variant="caption" color="text.secondary">{line.note}</Typography>}
        </Box>
      })}
    </Box>}
    {problem && <Typography variant="body2" color="error" role="alert" sx={{ mt: 1 }}>{problem}</Typography>}
    {!done && <Box data-together-actions="" sx={{ display: 'flex', gap: 1, mt: 1.5, flexWrap: 'wrap', '& > .MuiButton-root': { flex: '1 1 auto', whiteSpace: 'nowrap' } }}>
      {owner && <>
        {!alone && addTeam && <Button size="small" variant={projectFirst ? 'outlined' : 'contained'} disabled={busy} data-together-add="" sx={{ textTransform: 'none' }}
          onClick={() => run({ team: true, project: false })}>{TOGETHER_COPY.addTeam}</Button>}
        <Button size="small" variant={projectFirst || alone || !addTeam ? 'contained' : 'outlined'} disabled={busy} data-together-project="" sx={{ textTransform: 'none' }}
          onClick={() => run({ team: false, project: true })}>{TOGETHER_COPY.project}</Button>
      </>}
      {!owner && (saved
        ? <Button size="small" variant="contained" disabled={busy} data-together-join="" sx={{ textTransform: 'none' }} onClick={accept}>{TOGETHER_COPY.join}</Button>
        : <Button size="small" variant="contained" disabled={busy} data-together-signup="" sx={{ textTransform: 'none' }}
          onClick={() => saveYourWork({ message: TOGETHER_COPY.guestTitle(data.owner || 'the owner'), returnAfterSave: true })}>{TOGETHER_COPY.signUp}</Button>)}
    </Box>}
  </>
  if (!framed) return <Box data-together-card={data.view}>{inner}</Box>
  return <Paper elevation={elevation} role="region" aria-label={title} data-together-card={data.view}
    sx={{ ...cardSurface, p: `${CARD.pad}px`, width: 340, maxWidth: 'min(100%, calc(100vw - 32px))' }}>{inner}</Paper>
}
