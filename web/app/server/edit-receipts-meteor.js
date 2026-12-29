// The words of saved edits' receipts go after three days (edit-receipts.mjs), looked at every hour by one server for all.
import { Meteor } from 'meteor/meteor'
import { Slates, SlateOperationRuns } from '../imports/api/common/models'
import { deletedSlates } from './deleted-slates/meteor'
import { createEditReceipts, createReceiptCheck } from './edit-receipts.mjs'
import { singleton } from './singleton'
import { SlateTrash } from './trash/meteor'

export const editReceipts = createEditReceipts({ runs: SlateOperationRuns.rawCollection() })

const goneMeanwhile = createReceiptCheck({ runs: SlateOperationRuns.rawCollection(), slates: Slates.rawCollection(), trash: SlateTrash.rawCollection(), recorded: (id) => deletedSlates.holds({ id }) })
/** The receipts as the actions write them: each is looked at once more after it is written. The edit is saved by then, whatever the look says. */
export const receiptsOfEdits = Object.create(SlateOperationRuns, {
  insertAsync: {
    async value(row) {
      const id = await SlateOperationRuns.insertAsync(row)
      await goneMeanwhile(row.slateId).catch((error) => console.log('[edit receipts] the look at a slate failed', { name: error?.name })) // eslint-disable-line no-console
      return id
    },
  },
})

Meteor.startup(() => {
  singleton('editReceipts.words', 60 * 60 * 1000, () => editReceipts.sweep()
    .catch((error) => console.log('[edit receipts] the look failed; it runs again in an hour', { name: error?.name })), { firstAfterMs: 8 * 60 * 1000 }) // eslint-disable-line no-console
})
