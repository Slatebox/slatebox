import { SlateOperationRuns } from '../imports/api/common/models'
import { loadMasterKey } from './metering/vault.mjs'
import { createReplacedValues } from './replaced-values.mjs'

export const replacedValues = createReplacedValues({ masterKey: loadMasterKey()?.key ?? null, runs: SlateOperationRuns.rawCollection() })
