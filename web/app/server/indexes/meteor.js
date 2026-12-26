// The Meteor side of server/indexes: every declared index (all.mjs), made by one server per build under the start-up
// lease (ensure.mjs ensureIndexesOnce). Beside the start, never in its way: the others skip once it is done.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { statSync } from 'fs'
import { bundleBuild, createStartupLease, goneHere } from '../startup-lease.mjs'
import { ensureIndexesOnce } from './ensure.mjs'
import { ALL_INDEXES } from './all.mjs'

/** name and specs: another group under its own lease (enterprise recipes); every declared index by default. */
export function ensureDeclaredIndexes({ name = 'indexes', specs = ALL_INDEXES } = {}) {
  const db = MongoInternals.defaultRemoteCollectionDriver().mongo.db
  const holder = `${process.env.HOSTNAME || 'server'}:${process.pid}`
  const lease = createStartupLease({ locks: db.collection('startupLeases'), holder, gone: goneHere() })
  const build = bundleBuild({ env: process.env, serverDir: globalThis.__meteor_bootstrap__?.serverDir, statSync, commit: Meteor.gitCommitHash }) || holder
  const run = ensureIndexesOnce({ lease, build, name, specs, collection: (collectionName) => db.collection(collectionName) })
  const label = name === 'indexes' ? '[indexes]' : `[indexes] ${name}`
  run.why.then((why) => {
    if (why === 'seeded') console.log(`${label} skipped: this build already made them`) // eslint-disable-line no-console
    else if (why === 'held') console.log(`${label} held by another server: this one skips them once that run is done`) // eslint-disable-line no-console
  })
  run.settled.catch((error) => console.error(`${label} failed`, error?.message)) // eslint-disable-line no-console
  return run
}
