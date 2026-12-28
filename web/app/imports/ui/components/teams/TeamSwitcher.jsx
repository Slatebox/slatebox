// Being in more than one team (server/teams): the person's teams and the invitations waiting for
// them, read with teams.mine. Three places show them:
//   TeamsMenuSection   the Teams part of the account menu: switch, accept or decline an invitation,
//                      make another team
//   HeaderTeamSwitcher the current team's name in the header (every page outside a slate: Team
//                      slates, Manage team, Team settings, billing): a menu of the teams
//   TeamInvitations    the team page of someone in no team, or opened from an invitation's mail: the invitations waiting
//                      for them, first
// The first two appear only where people may be in more than one team (Meteor.settings.public.teams.multi), but an invitation
// to someone in no team shows everywhere: one who was removed, or left, comes back this way.
// A switch reloads the page, so nothing of the team before stays on screen (a slate's page goes
// back to My slates: it may be the other team's).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Divider from '@mui/material/Divider'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import ListSubheader from '@mui/material/ListSubheader'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'
import Check from '@mui/icons-material/Check'
import GroupAdd from '@mui/icons-material/GroupAdd'
import Groups from '@mui/icons-material/Groups'
import ExpandMore from '@mui/icons-material/ExpandMore'
import CONSTANTS from '../../../api/common/constants'
import { joinedTeamWords, sayAfterReload } from '../../common/after-reload-message.mjs'
import { INVITATIONS_PATH } from '../../../api/common/invitation-link.mjs'
import { afterSwitchPath, teamsMenuModel } from './team-switcher-model.mjs'
import VerifyEmailPanel from './VerifyEmailPanel'

export const multiTeamHere = () => Meteor.settings?.public?.teams?.multi === true
/** Whether there is anything to ask for: several teams per person, or a person in none (who may be invited to one). */
export const mayHaveInvitation = () => multiTeamHere() || Boolean(Meteor.user() && !Meteor.user().isAnonymous && !Meteor.user().orgId)

const myAddress = () => Meteor.user()?.emails?.[0]?.address || ''

/** The person's teams and invitations (teams.mine), read when `when` turns true and again on refresh(). */
export function useMyTeams(when = true) {
  const [mine, setMine] = React.useState(null)
  const orgId = useTracker(() => Meteor.user()?.orgId, [])
  const userId = useTracker(() => Meteor.userId(), [])
  // read again once the address is confirmed, here or in another tab
  const confirmed = useTracker(() => Meteor.user()?.emails?.[0]?.verified === true, [])
  const refresh = React.useCallback(() => {
    if (!userId || !mayHaveInvitation()) return Promise.resolve(null)
    return Meteor.callAsync(CONSTANTS.methods.teams.mine).then((next) => { setMine(next); return next }).catch(() => null)
  }, [userId])
  React.useEffect(() => { if (when) refresh() }, [when, refresh, orgId, confirmed])
  return { mine, refresh }
}

/** Make orgId the current team, then reload where the person is (a slate's page: My slates). */
export async function switchTeam(orgId) {
  await Meteor.callAsync(CONSTANTS.methods.teams.switch, orgId)
  window.location.assign(afterSwitchPath(window.location.pathname, window.location.search))
}

/** One invitation waiting: the team, who asked, Join and Decline. */
function InvitationCard({ invitation, busy, onJoin, onDecline, sx }) {
  return (
    <Box role="group" aria-label={`Invitation to ${invitation.teamName}`} data-team-invitation={invitation.orgId}
      sx={{ px: 2, py: 1, borderRadius: 1, bgcolor: 'action.hover', ...sx }}>
      <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{invitation.teamName}</Typography>
      <Typography variant="caption" component="p" sx={{ color: 'text.secondary', whiteSpace: 'normal' }}>{invitation.line}</Typography>
      {invitation.confirmHere && <VerifyEmailPanel lead={invitation.waits} back={INVITATIONS_PATH} sx={{ my: 1, whiteSpace: 'normal' }} />}
      {invitation.waits && !invitation.confirmHere && <Typography variant="body2" sx={{ mt: .75, whiteSpace: 'normal' }} data-invitation-waits="">{invitation.waits}</Typography>}
      <Box sx={{ display: 'flex', gap: 1, mt: .75 }}>
        {!invitation.waits && <Button size="small" variant="contained" disableElevation disabled={busy} onClick={onJoin} data-team-accept={invitation._id}>Join</Button>}
        <Button size="small" disabled={busy} onClick={onDecline} data-team-decline={invitation._id}>Decline</Button>
      </Box>
    </Box>
  )
}

// join and decline, one at a time; what went wrong is said. onJoined: after joining a team beside one's own, instead of
// reading the list again
function useInvitationActions(refresh, onJoined = null) {
  const [busy, setBusy] = React.useState(null)
  const [error, setError] = React.useState('')
  const act = (key, run) => async () => {
    if (busy) return
    setBusy(key)
    setError('')
    try {
      await run()
    } catch (err) {
      setError(err?.reason || err?.message || 'That did not work. Try again.')
      setBusy(null)
    }
  }
  const accept = (invitation) => act(`accept:${invitation._id}`, async () => {
    const joined = await Meteor.callAsync(CONSTANTS.methods.teams.accept, invitation._id)
    // a first team is the current one at once: open it
    if (joined?.current) { window.location.assign('/team'); return }
    if (onJoined) { onJoined(invitation); return }
    await refresh()
    setBusy(null)
  })
  const decline = (invitation) => act(`decline:${invitation._id}`, async () => {
    await Meteor.callAsync(CONSTANTS.methods.teams.decline, invitation._id)
    await refresh()
    setBusy(null)
  })
  return { busy, error, act, accept, decline }
}

// on the team page the new team is nowhere to be seen: say so, and load the page again, so the header has it too
const sayJoined = (invitation) => {
  sayAfterReload(window.sessionStorage, joinedTeamWords(invitation.teamName))
  window.location.reload()
}

/** The invitations waiting for someone, on the team page; nothing when there are none. */
export function TeamInvitations() {
  const { mine, refresh } = useMyTeams(mayHaveInvitation())
  const { busy, error, accept, decline } = useInvitationActions(refresh, sayJoined)
  const { invitations } = teamsMenuModel(mine, { multi: multiTeamHere(), address: myAddress() })
  if (!invitations.length) return null
  return (
    <Box component="section" aria-label="Team invitations" sx={{ display: 'grid', gap: 1 }}>
      {invitations.map((invitation) => (
        <InvitationCard key={invitation._id} invitation={invitation} busy={Boolean(busy)} onJoin={accept(invitation)} onDecline={decline(invitation)} sx={{ py: 1.5 }} />
      ))}
      {error && <Typography role="alert" variant="body2" sx={{ color: 'error.main' }}>{error}</Typography>}
    </Box>
  )
}

/** The account menu's Teams part: a list of MenuItems (and a heading), or nothing. */
export function TeamsMenuSection({ open, onDone }) {
  const { mine, refresh } = useMyTeams(open)
  const { busy, error, act, accept, decline } = useInvitationActions(refresh)
  const model = teamsMenuModel(mine, { multi: multiTeamHere(), address: myAddress() })
  if (!model.show) return null
  return [
    <Divider key="teams-divider" />,
    <ListSubheader key="teams-heading" disableSticky sx={{ lineHeight: '32px', bgcolor: 'transparent' }}>Teams</ListSubheader>,
    ...model.teams.map((team) => (
      <MenuItem key={`team:${team.orgId}`} role="menuitemradio" aria-checked={team.current} data-team-switch={team.orgId}
        disabled={Boolean(busy)} onClick={team.current ? onDone : act(`switch:${team.orgId}`, () => switchTeam(team.orgId))}>
        <ListItemIcon>{team.current ? <Check fontSize="small" /> : <Groups fontSize="small" />}</ListItemIcon>
        <ListItemText primary={team.name} secondary={team.owner ? 'Owner' : null} primaryTypographyProps={{ noWrap: true }} />
      </MenuItem>
    )),
    ...model.invitations.map((invitation) => (
      <InvitationCard key={`invitation:${invitation._id}`} invitation={invitation} busy={Boolean(busy)} onJoin={accept(invitation)} onDecline={decline(invitation)} sx={{ mx: 1, my: .5 }} />
    )),
    error ? <Typography key="teams-error" role="alert" variant="caption" component="p" sx={{ color: 'error.main', px: 2, py: .5, whiteSpace: 'normal' }}>{error}</Typography> : null,
    model.canCreate ? (
      <MenuItem key="team-new" onClick={() => { onDone?.(); window.location.assign('/team?new=1') }} data-team-new="">
        <ListItemIcon><GroupAdd fontSize="small" /></ListItemIcon><ListItemText>New team</ListItemText>
      </MenuItem>
    ) : null,
  ].filter(Boolean)
}

/** The current team's name in the header; with two or more teams, a menu to switch between them. */
export function HeaderTeamSwitcher({ name, sx }) {
  const [anchorEl, setAnchorEl] = React.useState(null)
  const { mine } = useMyTeams(multiTeamHere())
  const [error, setError] = React.useState('')
  const model = teamsMenuModel(mine, { multi: multiTeamHere(), address: myAddress() })
  const label = model.currentName || name
  if (!label) return null
  if (model.teams.length < 2) return <Typography noWrap sx={sx}>{label}</Typography>
  return <>
    <ButtonBase onClick={(event) => setAnchorEl(event.currentTarget)} aria-haspopup="menu" aria-expanded={Boolean(anchorEl)}
      aria-label={`Team: ${label}. Switch team`} data-team-switcher=""
      sx={{ ...sx, display: 'inline-flex', alignItems: 'center', gap: .5, borderRadius: 1, pr: .5, font: 'inherit', textAlign: 'left' }}>
      <Typography noWrap component="span">{label}</Typography>
      <ExpandMore fontSize="small" aria-hidden="true" />
    </ButtonBase>
    <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)} MenuListProps={{ 'aria-label': 'Your teams' }}>
      {model.teams.map((team) => (
        <MenuItem key={team.orgId} role="menuitemradio" aria-checked={team.current} data-team-switch={team.orgId}
          onClick={team.current ? () => setAnchorEl(null) : async () => {
            setError('')
            try { await switchTeam(team.orgId) } catch (err) { setError(err?.reason || err?.message || 'That did not work. Try again.') }
          }}>
          <ListItemIcon>{team.current ? <Check fontSize="small" /> : <Groups fontSize="small" />}</ListItemIcon>
          <ListItemText primary={team.name} secondary={team.owner ? 'Owner' : null} />
        </MenuItem>
      ))}
      {error && <Typography role="alert" variant="caption" component="p" sx={{ color: 'error.main', px: 2, py: .5, maxWidth: 280 }}>{error}</Typography>}
    </Menu>
  </>
}
