// The Meteor side of server/indexes: every declared index (all.mjs), made by one server per build under the start-up
// lease (ensure.mjs ensureIndexesOnce). Beside the start, never in its way: the others skip once it is done.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { statSync } from 'fs'
import { bundleBuild, createStartupLease } from '../startup-lease.mjs'
import { ensureIndexesOnce } from './ensure.mjs'
import { ALL_INDEXES } from './all.mjs'

export function ensureDeclaredIndexes() {
  const db = MongoInternals.defaultRemoteCollectionDriver().mongo.db
  const holder = `${process.env.HOSTNAME || 'server'}:${process.pid}`
  const lease = createStartupLease({ locks: db.collection('startupLeases'), holder })
  const build = bundleBuild({ env: process.env, serverDir: globalThis.__meteor_bootstrap__?.serverDir, statSync, commit: Meteor.gitCommitHash }) || holder
  const run = ensureIndexesOnce({ lease, build, specs: ALL_INDEXES, collection: (name) => db.collection(name) })
  run.why.then((why) => {
    if (why === 'seeded') console.log('[indexes] skipped: this build already made them') // eslint-disable-line no-console
    else if (why === 'held') console.log('[indexes] held by another server: this one skips them once that run is done') // eslint-disable-line no-console
  })
  run.settled.catch((error) => console.error('[indexes] failed', error?.message)) // eslint-disable-line no-console
  return run
}
