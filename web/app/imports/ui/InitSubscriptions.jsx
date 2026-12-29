/* eslint-disable no-underscore-dangle */
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import CONSTANTS from '../api/common/constants'
import { keptFeed } from './common/kept-feed-meteor'
import { heldTeam, teamWatch } from './common/team-reload'
import { pageShows, tellTeam } from './common/page-team'
import { TEAM_PEOPLE } from '../api/common/team-people.mjs'

export default function InitSubscriptions({ children }) {
  const orgId = useTracker(() => Meteor.user()?.orgId, [])
  const userId = useTracker(() => Meteor.userId(), [])
  // the account's team field comes with users.me: no team counts only while this page's subscription is ready
  const meReady = useTracker(() => Meteor.subscribe(CONSTANTS.publications.users.me).ready(), [])
  const seen = React.useRef({ userId: null, orgId: undefined })

  // The current team changed (a switch here or in another tab, a team left or lost): reload, so the
  // page shows only the new team (common/team-reload.js). Not while signing out, nor for a first team,
  // nor for a team missing while users.me is not ready (its fields are away for a moment while subscriptions change hands).
  React.useEffect(() => {
    const user = Meteor.user()
    const step = teamWatch(seen.current, { userId, orgId, userLoaded: user !== null && user !== undefined, meReady, loggingOut: Meteor.loggingOut() })
    if (step.reload) {
      window.location.reload()
      return
    }
    seen.current = step.seen
    pageShows(step.seen)
  }, [userId, orgId, meReady])

  // a new connection knows nothing of this page yet
  const connected = useTracker(() => Meteor.status().connected, [])
  React.useEffect(() => { if (connected && meReady) tellTeam() }, [connected, userId, orgId, meReady])

  const team = React.useRef(null)
  team.current = heldTeam(team.current, { userId, orgId, meReady })
  const teamId = team.current?.orgId ?? null
  useTracker(() => {
    if (teamId) {
      // each is asked for again when the server ends it or could not answer
      keptFeed(CONSTANTS.publications.organizations)
      keptFeed(CONSTANTS.publications.orgUsers)
      // owner and turned off, as the team sees each member (a person may be in several teams)
      keptFeed(TEAM_PEOPLE)
      keptFeed(CONSTANTS.publications.permissions)
      keptFeed(CONSTANTS.publications.claims)
    }
  }, [teamId])

  return children
}
