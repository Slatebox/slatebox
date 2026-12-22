// The Meteor side of what goes with an account (private-rows.mjs), on the accountRemoved hook every way an account
// ends calls (removal-hooks.mjs). The hook runs before the account's own uploads are queued (removeUploadsOfAccount), so
// a file only a removed draft named goes with them.
import { MongoInternals } from 'meteor/mongo'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { forgetGrowthOf } from '../growth/meteor'
import { releaseUploadsOfDocs } from '../upload-removal'
import { createPrivateRemoval } from './private-rows.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)

export const removePrivateRows = createPrivateRemoval({ collection, releaseUploadsOfDocs })

addRemovalHooks({ accountRemoved: removePrivateRows })
// what the growth funnel kept for the account (its source and steps), however it ends; read before the account goes
addRemovalHooks({ accountRemoved: forgetGrowthOf })
