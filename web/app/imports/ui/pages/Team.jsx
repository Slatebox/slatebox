// /team: a person in a team manages it here (ManageOrganization: the header, Slatebox Business and
// the people); a person without one makes one (CreateOrganization), once they have saved their work (an
// unconfirmed email makes the team too: team-verify.mjs). Opened from "Get Slatebox Business" (?pay=business), the page first says what
// Business costs and brings, and the next step (BusinessWall, growth tick 64).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useSetAtom } from 'jotai'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import CreateOrganization from '../components/teams/CreateOrganization'
import ManageOrganization from '../components/teams/ManageOrganization'
import { Organizations } from '../../api/common/models'
import CONSTANTS from '../../api/common/constants'
import { registrationDetails } from '../jotai/atoms'
import { TeamInvitations, multiTeamHere } from '../components/teams/TeamSwitcher'
import { educationActive } from '../../api/education/entitlement.mjs'
import BusinessWall, { useBusinessWall } from '../components/teams/BusinessWall'
import { wallAccount } from '../components/teams/business-wall.mjs'
import { VERIFY_WORDS, teamAllows } from '../components/teams/team-verify.mjs'
import VerifyEmailPanel from '../components/teams/VerifyEmailPanel'

export default function Team() {
  const setRegistrationDetails = useSetAtom(registrationDetails)
  const org = useTracker(() => Organizations.findOne())
  const user = useTracker(() => Meteor.user())
  // the account's team field comes with users.me (the same subscription InitSubscriptions holds)
  // ([]: asked for once. Without it every drawing of the page subscribed again and dropped the one before.)
  const meReady = useTracker(() => Boolean(Meteor.userId()) && Meteor.subscribe(CONSTANTS.publications.users.me).ready(), [])
  const orgNameType = educationActive(user?.education) ? 'Classroom' : 'Team'
  const lower = orgNameType.toLowerCase()

  // the shared page layout: full width, the same edges as every other page
  const page = (children, header) => (
    <AppPage data-team-route="" {...header}>{children}</AppPage>
  )

  const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  // "Get Slatebox Business" from the pricing page, before there is a team to buy it for: its price and the next step
  const wall = useBusinessWall({ pay: params.get('pay'), plan: params.get('plan'), account: meReady ? wallAccount(user) : null })
  // another team, for a person already in one (server/teams; the account menu's "New team")
  if (org && multiTeamHere() && params.get('new') === '1') {
    return page(<CreateOrganization privateBetaAccess another />, {
      title: `Make another ${lower}`,
      subtitle: `It becomes your current ${lower}. Your other ${lower}s and their slates stay as they are; switch between them from your account menu.`,
    })
  }
  // the link in an invitation mail, for somebody who is in a team already: the invitation first, then their team
  if (org && params.get('invitations') === '1') return page(<><Box sx={{ mb: 2, '&:empty': { display: 'none' } }}><TeamInvitations /></Box><ManageOrganization /></>)
  if (org) return page(<ManageOrganization />)
  // in a team whose details have not arrived yet: wait, never flash "Create your team"
  if (!meReady || user?.orgId) {
    return page(<Box role="status" aria-label="Loading your team" sx={{ display: 'grid', placeItems: 'center', py: 8 }}><CircularProgress size={28} /></Box>)
  }

  // A guest saves their work first. An account whose email is not confirmed yet makes its team now; only email
  // invitations and paying for Business wait for the confirmation (team-verify.mjs, arrival-friction-2).
  const account = wallAccount(user)
  const blocked = user && !teamAllows(account).makeTeam
  const registrationMessage = wall
    ? `Create a free account to get Slatebox Business for your ${lower}. Your work comes with you.`
    : `Save your work before creating a ${lower}.`
  const register = () => setRegistrationDetails({ type: 'registration', registrationOpen: true, registrationMessage })
  const confirming = account === 'unverified' && Meteor.settings.public?.payments?.cloud === true

  let start = (
    <>
      {confirming && <VerifyEmailPanel lead={wall ? `${VERIFY_WORDS.team} ${VERIFY_WORDS.business}` : VERIFY_WORDS.team} />}
      <CreateOrganization privateBetaAccess inviteLater={confirming} />
    </>
  )
  if (blocked && wall) start = <BusinessWall wall={wall} onAction={register} titled={false} />
  else if (blocked) {
    start = (
      <Box sx={(theme) => ({ bgcolor: 'shell.surface', border: '1px solid', borderColor: 'shell.border', borderRadius: '14px', p: 2,
        ...theme.applyStyles('dark', { bgcolor: 'background.paper' }) })}>
        <Typography variant="body2" sx={{ mb: 1.5 }}>Save your work before making a {lower}.</Typography>
        <Button variant="contained" onClick={register}>Save my Slatebox</Button>
      </Box>
    )
  }

  return page(
    <Box sx={{ display: 'grid', gap: 2 }}>
      {!blocked && <TeamInvitations />}
      {wall && !blocked && <BusinessWall wall={wall} />}
      {start}
    </Box>,
    blocked && wall ? { title: wall.title, subtitle: wall.next } : {
      title: `Create your ${lower}`,
      subtitle: `Work on slates together, share them with everyone on the ${lower}, and manage who can do what.`,
    },
  )
}
