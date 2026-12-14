// Every write to a collection that may name a stored file drops that document's fileKeys (common/file-keys.mjs), so
// the upload-removal check's index never says a document names fewer files than it does. Installed on the MongoDB
// driver's own Collection class, which Meteor's collections and every rawCollection() write through. Imported first
// by server/main.js, before any write.
import { MongoInternals } from 'meteor/mongo'
import { installFileKeysWrites } from './common/file-keys.mjs'

const { stamp } = installFileKeysWrites(MongoInternals.NpmModules.mongodb.module.Collection.prototype)

/** The one write that sets fileKeys (the check's and the backfill's stamp), around the wrapping. */
export const stampFileKeys = stamp
