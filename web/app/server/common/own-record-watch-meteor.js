import { MongoInternals } from 'meteor/mongo'
import { watchOwnRecords } from './own-record-watch.mjs'

watchOwnRecords(MongoInternals.defaultRemoteCollectionDriver().mongo, {
  say: text => console.warn('[watching]', text), // eslint-disable-line no-console
})
