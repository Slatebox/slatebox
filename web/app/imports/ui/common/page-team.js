// The team this page shows. An action for "the team" names it (server/teams/named-team.mjs), so a switch in another tab
// never turns what was pressed here into a change of the other team.
// Only for pages inside <App/>: a page outside it (client/main.jsx) knows no team unless it asks for one itself, and is
// held to that by scripts/named-team-pages.test.mjs.
import { Meteor } from 'meteor/meteor'

let shown = null

/** InitSubscriptions tells it: { userId, orgId } as the page's watch last read them (team-reload.js teamWatch). */
export const pageShows = (seen) => { shown = seen }

/**
 * The server is told too, on every connection: what this page asks for without a slate is for the team it shows
 * (server/teams/working-on-meteor.js). A page that could not say it goes by the current team, as before.
 */
export function tellTeam() {
  if (!Meteor.userId() || Meteor.user()?.isAnonymous) return
  const teamId = pageTeam()
  if (teamId) Meteor.callAsync('teams.pageShows', teamId).catch(() => {})
}

/**
 * → the team's id, or null for a person in no team. A page keeps its team until it reloads; a first team is taken as it
 * comes, without a reload.
 */
export function pageTeam() {
  const user = Meteor.user()
  if (!user) return null
  return (shown?.userId === user._id && shown.orgId) || user.orgId || null
}

/** Call a registry action that acts on the team: the team goes beside the input. */
export const callForTeam = (method, input = {}, teamId = pageTeam()) => Meteor.callAsync(method, input, { teamId })
