// The regular pass (regular-pass.mjs) on this server: every feed open on a slate is watched, and the pass runs every half
// minute on every server (not one at a time: each server watches its own feeds).
import { Meteor } from 'meteor/meteor'
import { seatPrints } from '../common/relay-seats-meteor'
import { createRegularPass } from './regular-pass.mjs'

export const regularPass = createRegularPass({
  // asked when used, so an import cycle can never leave it unset
  prints: (seats) => seatPrints(seats),
  // a page opens its feeds together
  gather: () => new Promise((done) => { Meteor.setTimeout(done, 250) }),
  onError: (error) => console.warn('What open pages may read is checked again:', error?.message ?? error), // eslint-disable-line no-console
})

// looked at more often than it runs: look() asks only once half a minute has gone by
Meteor.startup(() => {
  // per-pod: each server rechecks the feeds open on it (a feed lives on one server) and runs its own sign-in recheck hook
  Meteor.setInterval(() => { regularPass.look().catch(() => {}) }, 10_000)
})
