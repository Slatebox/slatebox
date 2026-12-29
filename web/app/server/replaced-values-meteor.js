import { SlateOperationRuns } from '../imports/api/common/models'
import { loadMasterKey } from './metering/vault.mjs'
import { createReplacedValues } from './replaced-values.mjs'
import { SlateEvents } from './slate-save'

export const replacedValues = createReplacedValues({
  masterKey: loadMasterKey()?.key ?? null,
  runs: SlateOperationRuns.rawCollection(),
  // (by the index on slate and revision)
  savesAfter: (slateId, revision) => SlateEvents.rawCollection().find({ slateId, revision: { $gt: revision } }, { projection: { stored: 1 } }).toArray(),
})
