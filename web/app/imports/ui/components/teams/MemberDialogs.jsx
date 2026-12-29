/* eslint-disable no-underscore-dangle */
// The team page's dialogs for one person: change their email address, remove them (the slates they own
// in the team; their account stays, a school-made student account and one nobody ever used that the team made excepted: the
// dialog says which first), and Advanced permissions (every stored claim, one switch each). The server calls are
// the ones the old table made (users.update, users.get, users.changeRoles), and removal is one
// organizations.removeMember call that checks who may be removed.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import CONSTANTS from '../../../api/common/constants'
import { CHANGED, PREVIEW_WAIT_MS, REMOVAL_WORDS, REMOVE_WAITS, TAKE_BACK_WORDS, accountLine, callOnce, handOverLines, isOpenInvitation, projectsLine, removalPlan, removalState, scoresLine, slatesLine } from './remove-member-model.mjs'
import { ADMIN, SERVER_ADMIN, claimWords, displayName, roleOf, sortClaims } from './team-roles.mjs'

const useFullScreen = () => useMediaQuery(useTheme().breakpoints.down('sm'))

export function ChangeEmailDialog({ member, onClose, say }) {
  const current = member.emails[0].address
  const [email, setEmail] = useState(current)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fullScreen = useFullScreen()
  const save = async (event) => {
    event.preventDefault()
    const next = email.trim()
    if (next === current) { setError('That is their address already.'); return }
    setBusy(true)
    setError('')
    try {
      // the address must not be in use elsewhere (as before)
      const others = await Meteor.callAsync(CONSTANTS.methods.users.get, { email: next, count: true })
      if (others > 0) { setError('This address is already in use. Choose a different one or contact support.'); return }
      const answer = await Meteor.callAsync(CONSTANTS.methods.users.update, { email: next, userId: member._id })
      if (typeof answer === 'string' && /updated/.test(answer)) { say(answer, 'info'); onClose() } else setError(answer || 'The address was not changed.')
    } catch (err) {
      setError(err?.reason || 'The address was not changed. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" fullScreen={fullScreen} aria-labelledby="team-email-title">
      <Box component="form" onSubmit={save} noValidate>
        <DialogTitle id="team-email-title">Change {displayName(member)}&apos;s email</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            We send a new invitation to sign in to the new address. The old address stops working for sign-in.
          </Typography>
          {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
          <TextField autoFocus fullWidth type="email" label="Email address" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }}
            error={Boolean(error)} helperText={error || ' '} />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={busy || !email.trim()}>Change email</Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}

export function RemoveMemberDialog({ member, teamId, teamName, onClose, say, waits = REMOVE_WAITS }) {
  // what goes with them, once the server has answered or could not be read (removalPlan)
  const [preview, setPreview] = useState(null)
  const [attempt, setAttempt] = useState(0)
  // the server refused: more would go now than this dialog said, so it reads and asks again
  const [changed, setChanged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // pressed, and not known yet whether it is done: 'waiting' or 'unknown' (removalState)
  const [open, setOpen] = useState(null)
  // what is asked after a press: `done` once its end is known, so a late answer says nothing twice
  const pressed = useRef({ done: true })
  const cancel = useRef(null)
  const fullScreen = useFullScreen()
  useEffect(() => {
    let live = true
    // no answer (a lost connection waits without an error) reads as a failure too; a late answer still counts
    const slow = setTimeout(() => { if (live) setPreview(removalPlan(null)) }, PREVIEW_WAIT_MS)
    Meteor.callAsync('organizations.removalPreview', member._id, teamId)
      .then((answer) => removalPlan(answer), (err) => removalPlan(null, err))
      .then((plan) => { clearTimeout(slow); if (live) setPreview(plan) })
    return () => { live = false; clearTimeout(slow) }
  }, [member._id, teamId, attempt])
  // the button pressed goes or turns off while it reads again: the focus stays in the dialog, on Cancel
  useEffect(() => { if (attempt) cancel.current?.focus() }, [attempt])
  const name = displayName(member)
  const team = teamName || 'the team'
  const plan = preview || { state: 'loading' }
  const again = () => {
    setPreview(null)
    setAttempt((n) => n + 1)
  }
  // closed while it is not known yet: nothing more is asked, and a late answer is still said
  useEffect(() => () => {
    pressed.current.closed = true
    clearTimeout(pressed.current.timer)
  }, [])
  // Remove is pressed once and sent once (callOnce): nothing here ever sends it again. It ends with what is true: the
  // server's answer, or, when none comes or it failed, whether the person is still in the team.
  const remove = () => {
    const press = { done: false, error: null, timer: null }
    pressed.current = press
    const end = (then) => {
      if (press.done) return
      press.done = true
      clearTimeout(press.timer)
      then()
    }
    const gone = () => end(() => {
      say(press.error?.error === 'remove-denied' ? `${name} is no longer in ${team}.` : `${name} was removed from ${team}.`, 'success')
      onClose()
    })
    const look = () => {
      clearTimeout(press.timer)
      let answered = false
      const heard = (inTeam) => {
        if (press.done) return
        const state = removalState(press.error, inTeam)
        if (state === 'gone') { gone(); return }
        if (press.closed) return
        if (state === 'waiting' || state === 'unknown') {
          setBusy(false)
          setOpen(state)
          clearTimeout(press.timer)
          press.timer = setTimeout(look, waits.again)
          return
        }
        end(() => {
          setBusy(false)
          setOpen(null)
          setError(state === 'refused' ? (press.error.error === 400 ? REMOVAL_WORDS.updating(name) : press.error.reason || 'They were not removed. Try again.') : REMOVAL_WORDS.stopped(name, team, Boolean(plan.slatesTo)))
          // what is left to delete has changed
          if (state === 'stopped') again()
        })
      }
      // no answer in time is "unknown", and a late one still counts
      press.timer = setTimeout(() => { if (!answered) heard(null) }, waits.check)
      callOnce(Meteor.applyAsync.bind(Meteor), 'organizations.isMember', [member._id, teamId], { dataMs: 0 })
        .then((answer) => answer?.inTeam ?? null, () => null)
        .then((inTeam) => { answered = true; heard(inTeam) })
    }
    setBusy(true)
    setError('')
    setOpen(null)
    press.timer = setTimeout(look, waits.answer)
    // one server call: it checks this person may be removed, then hands their slates and projects here to who is named above
    // (never the account, a school-made student account and one nobody ever used that the team made excepted) and refuses,
    // with nothing removed, when more would go, or to somebody else, than is said here. slatesTo: a server from before slates
    // were handed over deletes them, and refuses a confirmation that has it
    callOnce(Meteor.applyAsync.bind(Meteor), 'organizations.removeMember', [member._id, { teamId, slateCount: plan.slateCount, account: plan.account, projectCount: plan.projects?.length || 0, ...(plan.slatesTo && { slatesTo: plan.slatesTo.id }) }], { dataMs: waits.data })
      .then(gone, (err) => {
        if (press.done) return
        if (err?.error === 'removal-changed') {
          end(() => {
            setBusy(false)
            setOpen(null)
            setChanged(true)
            again()
          })
          return
        }
        press.error = err
        if (!press.closed) look()
      })
  }
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs" fullScreen={fullScreen} role="alertdialog"
      aria-labelledby="team-remove-title" aria-describedby="team-remove-body">
      <DialogTitle id="team-remove-title">Remove {name}?</DialogTitle>
      <DialogContent id="team-remove-body">
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
          {name} ({member.emails?.[0]?.address || 'not invited yet'}) will be removed from {team}.
        </Typography>
        {changed && plan.state === 'ready' && <Alert severity="warning" sx={{ mt: 1.5 }} data-team-remove-changed="">{CHANGED}</Alert>}
        <Box aria-live="polite" data-team-remove-plan={plan.state}>
          {plan.state === 'loading' && <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>Checking what happens to their slates…</Typography>}
          {plan.state === 'ready' && (
            <>
              {plan.slatesTo && handOverLines(plan, team).map((line) => <Typography key={line} variant="body2" sx={{ mt: 1.5, overflowWrap: 'anywhere' }} data-team-remove-goes-to="">{line}</Typography>)}
              {!plan.slatesTo && !isOpenInvitation(plan) && <Typography variant="body2" sx={{ mt: 1.5, overflowWrap: 'anywhere' }}>{slatesLine(plan.slateCount, team, plan.why)}</Typography>}
              {!plan.slatesTo && plan.projects && <Typography variant="body2" sx={{ mt: 1.5, overflowWrap: 'anywhere' }} data-team-remove-projects="">{projectsLine(plan.projects, team)}</Typography>}
              {plan.scores > 0 && <Typography variant="body2" sx={{ mt: 1.5 }} data-team-remove-scores="">{scoresLine(plan.scores)}</Typography>}
              <Typography variant="body2" sx={{ mt: 1.5, overflowWrap: 'anywhere' }} data-team-remove-account={plan.account}>{accountLine(plan.account, team, plan.why, plan.off)}</Typography>
              {!plan.slatesTo && !isOpenInvitation(plan) && <Typography variant="body2" sx={{ mt: 1.5, fontWeight: 700 }}>This can&apos;t be undone.</Typography>}
            </>
          )}
        </Box>
        {plan.state === 'failed' && (
          <Alert severity="warning" sx={{ mt: 1.5 }} action={<Button color="inherit" size="small" onClick={again} sx={{ whiteSpace: 'nowrap' }}>Try again</Button>}>{plan.message}</Alert>
        )}
        {busy && <Typography role="status" variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>Removing {name}…</Typography>}
        {open && <Alert severity="warning" sx={{ mt: 1.5 }} data-team-remove-open={open}>{REMOVAL_WORDS[open](name, team)}</Alert>}
        {error && <Typography role="alert" variant="body2" color="error" sx={{ mt: 1.5 }}>{error}</Typography>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <Button ref={cancel} onClick={onClose} disabled={busy} autoFocus>{open ? 'Close' : 'Cancel'}</Button>
        <Button variant="contained" color="error" onClick={remove} disabled={busy || Boolean(open) || plan.state !== 'ready'} data-team-remove-confirm="">Remove</Button>
      </DialogActions>
    </Dialog>
  )
}

/**
 * Take back an invitation not accepted yet. The same dialog, words, call and result for a new address and for an existing
 * account (teamInvitations.takeBack), so the team never learns which it was. Someone who got in meanwhile is no invited
 * row any more: the answer is that it was taken back or answered already, and the list is read again.
 */
// one call for both kinds of invited row (server/teams/invited-rows.mjs): an invitation, or the account a new address got
export function TakeBackDialog({ member, teamName, onClose, say }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fullScreen = useFullScreen()
  const name = displayName(member)
  const takeBack = async () => {
    setBusy(true)
    setError('')
    try {
      await Meteor.callAsync(CONSTANTS.methods.teams.withdrawInvitation, { invitationId: member.invitationId })
      say(TAKE_BACK_WORDS.done(name), 'success')
      onClose(true)
    } catch (err) {
      setError(err?.reason || 'The invitation was not taken back. Try again.')
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={busy ? undefined : () => onClose(false)} fullWidth maxWidth="xs" fullScreen={fullScreen} role="alertdialog"
      aria-labelledby="team-take-back-title" aria-describedby="team-take-back-body" data-team-take-back="">
      <DialogTitle id="team-take-back-title">{TAKE_BACK_WORDS.title(name)}</DialogTitle>
      <DialogContent id="team-take-back-body">
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{TAKE_BACK_WORDS.body(teamName || 'the team')}</Typography>
        {error && <Typography role="alert" variant="body2" color="error" sx={{ mt: 1.5 }}>{error}</Typography>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <Button onClick={() => onClose(false)} disabled={busy} autoFocus>Cancel</Button>
        <Button variant="contained" color="error" onClick={takeBack} disabled={busy} data-team-take-back-confirm="">Take back</Button>
      </DialogActions>
    </Dialog>
  )
}

export function AdvancedPermissionsDialog({ member, teamId, claims, claimIds, canEdit, onClose, say }) {
  const [busy, setBusy] = useState(null)
  // the switch moves at once; the server's rows take over when the call returns
  const [pending, setPending] = useState({})
  const fullScreen = useFullScreen()
  const isAdmin = claimIds.includes(ADMIN)
  const role = roleOf({ isOrgOwner: member.isOrgOwner, claimIds })
  const toggle = async (claim, on) => {
    setBusy(claim._id)
    setPending({ [claim._id]: on })
    try {
      const done = await Meteor.callAsync(CONSTANTS.methods.users.changeRoles, {
        orgId: teamId ?? null,
        users: [{ userId: member._id, claimIds: [claim._id], action: on ? 'add' : 'delete' }],
      })
      if (!done) say('You do not have permission to change roles.', 'error')
    } catch (err) {
      say(err?.reason || err?.message || 'That permission was not changed.', 'error')
    } finally {
      setBusy(null)
      setPending({})
    }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" fullScreen={fullScreen} aria-labelledby="team-advanced-title" data-team-advanced={member._id}>
      <DialogTitle id="team-advanced-title" sx={{ pb: 0.5 }}>Advanced permissions</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {displayName(member)} is {role.id === 'admin' ? 'an' : 'a'} <b>{role.label}</b>. Turn single permissions on or off; the role follows.
          {isAdmin && ' An admin has every permission.'}
        </Typography>
        <Box component="ul" sx={{ m: 0, p: 0 }}>
          {sortClaims(claims).map((claim) => {
            const words = claimWords(claim)
            const held = pending[claim._id] ?? claimIds.includes(claim._id)
            const included = isAdmin && claim._id !== ADMIN && claim._id !== SERVER_ADMIN
            const id = `team-claim-${claim._id}`
            return (
              <Box component="li" key={claim._id} sx={{ listStyle: 'none', display: 'flex', alignItems: 'center', gap: 2, py: 1, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography id={id} sx={{ fontWeight: 600 }}>{words.label}</Typography>
                  <Typography variant="body2" color="text.secondary">{included ? 'Included with Admin.' : words.description}</Typography>
                </Box>
                <Switch checked={held || included} disabled={!canEdit || included || claim._id === SERVER_ADMIN || busy !== null}
                  onChange={(e) => toggle(claim, e.target.checked)} inputProps={{ 'aria-labelledby': id }} />
              </Box>
            )
          })}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button variant="contained" onClick={onClose}>Done</Button>
      </DialogActions>
    </Dialog>
  )
}
