/* eslint-disable no-underscore-dangle */
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import CONSTANTS from '../api/common/constants'
import { teamChanged, teamReloadHeld } from './common/team-reload'
import { TEAM_PEOPLE } from '../api/common/team-people.mjs'

export default function InitSubscriptions({ children }) {
  const orgId = useTracker(() => Meteor.user()?.orgId, [])
  const userId = useTracker(() => Meteor.userId(), [])
  const seen = React.useRef({ userId: null, orgId: undefined })

  // The current team changed (a switch here or in another tab, a team left or lost): reload, so the
  // page shows only the new team (common/team-reload.js). Not while signing out, nor for a first team.
  React.useEffect(() => {
    const ready = Boolean(userId) && Meteor.user() !== null && Meteor.user() !== undefined && !Meteor.loggingOut()
    if (!ready) return
    const next = { userId, orgId: orgId || null }
    if (teamChanged(seen.current, next) && !teamReloadHeld()) {
      window.location.reload()
      return
    }
    seen.current = next
  }, [userId, orgId])

  useTracker(() => {
    if (orgId) {
      Meteor.subscribe(CONSTANTS.publications.organizations)
      Meteor.subscribe(CONSTANTS.publications.orgUsers)
      // owner and turned off, as the team sees each member (a person may be in several teams)
      Meteor.subscribe(TEAM_PEOPLE)
      Meteor.subscribe(CONSTANTS.publications.permissions)
      Meteor.subscribe(CONSTANTS.publications.claims)
    }
  }, [orgId])

  useTracker(() => {
    Meteor.subscribe(CONSTANTS.publications.users.me)
  }, [])

  return children
}
