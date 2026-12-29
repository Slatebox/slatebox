// The words of saved edits' receipts go after three days (edit-receipts.mjs), looked at every hour by one server for all.
import { Meteor } from 'meteor/meteor'
import { SlateOperationRuns } from '../imports/api/common/models'
import { createEditReceipts } from './edit-receipts.mjs'
import { singleton } from './singleton'

export const editReceipts = createEditReceipts({ runs: SlateOperationRuns.rawCollection() })

Meteor.startup(() => {
  singleton('editReceipts.words', 60 * 60 * 1000, () => editReceipts.sweep()
    .catch((error) => console.log('[edit receipts] the look failed; it runs again in an hour', { name: error?.name })), { firstAfterMs: 8 * 60 * 1000 }) // eslint-disable-line no-console
})
