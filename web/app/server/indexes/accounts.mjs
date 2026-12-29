// An account a school's LMS opened until it was set up again for its address: the next launch looks for it by the id it
// had there (server/lti/meteor.js). Sparse: only those accounts are in it.
export default [
  ['users', { launchesEnded: 1 }, { name: 'launches_ended', sparse: true }],
  // launches that wait for somebody to say whose they are (server/lti/launch-names.mjs); sparse: only while one waits
  ['users', { 'services.lti.asks.ask': 1 }, { name: 'launch_asks', sparse: true }],
  // what goes with an account that ends (account-data/private-rows.mjs), found by the person
  ['aiContent', { userId: 1 }, { name: 'account_ends_user' }],
  ['execRuns', { userId: 1 }, { name: 'account_ends_user' }],
  ['libraryCounters', { userId: 1 }, { name: 'account_ends_user' }],
  ['archivedSlates', { userId: 1 }, { name: 'account_ends_user' }],
  // the guests an account was before its person signed in (account-data/guests.mjs); sparse: only guests handed over
  ['users', { handedOverTo: 1 }, { name: 'account_ends_guests', sparse: true }],
  // an invitation to a team by the link in its mail (teams/teams-core.mjs)
  ['teamInvitations', { 'mailKeys.hash': 1 }, { sparse: true }],
  // an account being made at a first launch from a learning platform (lti/first-account.mjs)
  ['ltiFirstLaunches', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  // what a tab a deleted team's sign-on had signed in hears at its next sign-in (sso/index.js endedSessions): 30 days
  ['endedSessions', { at: 1 }, { name: 'ended_sessions_expire', expireAfterSeconds: 30 * 86400 }],
  // what was handed over, by who had it before: an account that ends is forgotten there (account-data/private-rows.mjs
  // formerOwner); sparse: only what was handed over
  ['slates', { formerOwnerId: 1 }, { sparse: true }],
  ['slateTrash', { 'slate.formerOwnerId': 1 }, { sparse: true }],
  ['projects', { formerOwnerId: 1 }, { sparse: true }],
  ['projects', { 'teamGrantsBefore.ownerId': 1 }, { sparse: true }],
  ['slates', { heldOwnerId: 1 }, { sparse: true }],
  ['slateTrash', { heldOwnerId: 1 }, { sparse: true }],
  ['slateTrash', { 'slate.heldOwnerId': 1 }, { sparse: true }],
  ['slatePresentations', { sourceOwnerId: 1 }, { sparse: true }],
  ['libraryItems', { sourceOwnerId: 1 }, { sparse: true }],
  // the link to the quiz results waiting for an invited person (server/team-export/moved-results.mjs): opened without an account
  ['users', { 'importPlaceholder.results.tokenHash': 1 }, { name: 'moved_results_link', sparse: true }],
]
