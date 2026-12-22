// The regular pass (regular-pass.mjs) on this server: every open subscription on a school's slates is watched, and the
// pass runs every minute on every server (not one at a time: each server watches its own subscriptions).
import { Meteor } from 'meteor/meteor'
import { Projects } from '../../imports/api/common/models'
import { seatPrints } from '../common/relay-seats-meteor'
import { createRegularPass } from './regular-pass.mjs'

export const regularPass = createRegularPass({
  // asked when used, so an import cycle can never leave it unset
  prints: (seats) => seatPrints(seats),
  projects: Projects.rawCollection(),
  users: Meteor.users.rawCollection(),
})

// looked at more often than it runs: look() asks only once a minute has gone by
Meteor.startup(() => {
  Meteor.setInterval(() => { regularPass.look().catch(() => {}) }, 15_000) // per-pod: rechecks the subscriptions open on this server
})
