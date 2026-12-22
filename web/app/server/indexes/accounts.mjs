// An account a school's LMS opened until it was set up again for its address: the next launch looks for it by the id it
// had there (server/lti/meteor.js). Sparse: only those accounts are in it.
export default [
  ['users', { launchesEnded: 1 }, { name: 'launches_ended', sparse: true }],
  // what goes with an account that ends (account-data/private-rows.mjs), found by the person
  ['aiContent', { userId: 1 }, { name: 'account_ends_user' }],
  ['execRuns', { userId: 1 }, { name: 'account_ends_user' }],
  ['libraryCounters', { userId: 1 }, { name: 'account_ends_user' }],
]
