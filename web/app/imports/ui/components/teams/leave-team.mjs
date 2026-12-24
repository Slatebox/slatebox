// Leaving a team, step by step (ManageOrganization.jsx). The account's team changes on the page before the server's answer
// is here, and a change of team reloads the page at once (common/team-reload.js): that reload is held, so that what is said
// after leaving is kept first and the person goes to their own slates. It is let go only when leaving fails.
/** leave: asks the server; hold: holdTeamReload; say: keeps the sentence for the next load; go: the full load that follows. */
export async function leaveTeam({ leave, hold, say, go }) {
  const release = hold()
  try {
    await leave()
  } catch (error) {
    release()
    throw error
  }
  say()
  go()
}
