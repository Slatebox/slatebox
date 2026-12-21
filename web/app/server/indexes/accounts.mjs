// An account a school's LMS opened until it was set up again for its address: the next launch looks for it by the id it
// had there (server/lti/meteor.js). Sparse: only those accounts are in it.
export default [
  ['users', { launchesEnded: 1 }, { name: 'launches_ended', sparse: true }],
]
