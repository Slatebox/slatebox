// launch-indexes-001: the indexes a first visit to a shared slate reads by, made where they are missing. The list is
// server/indexes/launch.mjs; since 2026-12-11 the start makes it with every other declared index, on one server per
// build (server/indexes/ensure.mjs ensureIndexesOnce). This keeps the migration's own report (index names only).
// Idempotent: an index whose keys already exist (under any name or options) is left as it is, so Cloud's own shareId
// index is never touched or rebuilt.
import { ensureIndexes } from '../indexes/ensure.mjs'
import { LAUNCH_INDEXES } from '../indexes/launch.mjs'

export const LAUNCH_INDEXES_001 = 'migration:launch-indexes-001'
export { LAUNCH_INDEXES }

const bare = (label) => label.slice(label.indexOf('.') + 1)

/**
 * deps: collection(name) -> a raw collection (indexes(), createIndex(key, options)), log.
 * -> { made: [names], kept: [names], failed: [{ name, error }] }
 */
export async function ensureLaunchIndexes({ collection, indexes = LAUNCH_INDEXES, log = console }) {
  const quiet = { info() {}, warn() {} }
  const report = await ensureIndexes({ collection, specs: indexes, log: quiet })
  const out = {
    made: report.made.map(bare),
    kept: [...report.kept, ...report.differs].map(bare),
    failed: report.failed.map((f) => ({ name: bare(f.name), error: f.error })),
  }
  if (out.made.length) log.info?.(`launch-indexes-001: made ${out.made.join(', ')}`)
  if (out.failed.length) log.warn?.(`launch-indexes-001: could not make ${out.failed.map((f) => `${f.name} (${f.error})`).join(', ')}`)
  return out
}
