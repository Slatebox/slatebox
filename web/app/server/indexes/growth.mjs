// The day totals a server counts for itself (server/growth/own-counting.mjs), on a self-hosted server too. Slatebox Cloud's
// funnel makes the same two at its start (funnel-core.mjs ensureGrowthIndexes).
import { AGGREGATE_TTL_DAYS } from '../growth/funnel-core.mjs'

export default [
  ['growthDays', { at: 1 }, { expireAfterSeconds: AGGREGATE_TTL_DAYS * 86400 }],
  ['growthDays', { day: 1 }],
]
