// singleton(name, everyMs, fn, { firstAfterMs }): periodic work one server does for all of them (startup-lease.mjs
// createSingleton). Every server-side setInterval (Meteor., timers. or bare) goes through it, or says on its line or
// the line above why it is per server ("// per-pod: <why>"); scripts/server-timers.test.mjs keeps that true.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { createSingleton } from './startup-lease.mjs'

let made = null

export function singleton(name, everyMs, fn, options) {
  made ??= createSingleton({
    locks: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('startupLeases'),
    holder: `${process.env.HOSTNAME || 'server'}:${process.pid}`,
    setTimeout: Meteor.setTimeout,
    setInterval: Meteor.setInterval,
    clearTimeout: Meteor.clearTimeout,
    clearInterval: Meteor.clearInterval,
    log: (what, error) => console.error(`[singleton] ${what}`, error?.message || ''), // eslint-disable-line no-console
  })
  return made.singleton(name, everyMs, fn, options)
}
