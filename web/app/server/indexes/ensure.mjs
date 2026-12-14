// The indexes Slatebox reads by, made by one server per build (MIT, runs without Meteor: scripts/indexes-once.test.mjs).
//
// Why: every server used to send every createIndex at every start. A 24-server rollout sent about 10,000 of them to
// the one mongod in about 80 s, each a lock round trip even when the index existed, and a changed spec had 24 servers
// race to build it (the E11000 / "index exists with different options" class of 2026-12-09). Now:
//   - the specs are data: server/indexes/*.mjs each export rows [collection, key, options] (all.mjs gathers them);
//   - ensureIndexes lists each collection's indexes once and creates only the missing ones, one at a time;
//   - ensureIndexesOnce runs that under the start-up lease (server/startup-lease.mjs seedOnce) keyed by this build and
//     a hash of the specs: one server per build does it, the others skip once it is recorded done.
// An index whose keys already exist (under any name) is kept as it is; when its options differ from the spec it is
// reported as `differs` and left alone (never dropped or rebuilt behind anyone's back), unless the spec names it in
// `replaces` (an index the spec supersedes, dropped by name first).
import { createHash } from 'node:crypto'
import { seedOnce } from '../startup-lease.mjs'

// The options that make two indexes over the same keys behave differently.
const BEHAVIOR = ['unique', 'sparse', 'expireAfterSeconds', 'partialFilterExpression']

/** [collection, key, options?] or { collection, key, name?, options? } → { collection, key, options, replaces, name } */
export function toSpec(row) {
  const [collection, key, raw = {}] = Array.isArray(row) ? row : [row.collection, row.key, { ...(row.options || {}), ...(row.name && { name: row.name }) }]
  if (typeof collection !== 'string' || !collection || !key || typeof key !== 'object' || !Object.keys(key).length) {
    throw new Error(`index spec needs a collection and a key: ${JSON.stringify(row)}`)
  }
  const { replaces = [], ...options } = raw
  return { collection, key, options, replaces, name: options.name || defaultName(key) }
}

/** MongoDB's own default name for a key ({ a: 1, b: -1 } → a_1_b_-1). */
export function defaultName(key) {
  return Object.entries(key).map(([field, dir]) => `${field}_${dir}`).join('_')
}

const sameKey = (a, b) => JSON.stringify(Object.entries(a)) === JSON.stringify(Object.entries(b))
// unique: false is the same as no unique at all (Cloud's shareId_1 says so out loud)
const behaviorOf = (options) => JSON.stringify(BEHAVIOR.map((option) => (option === 'unique' || option === 'sparse' ? Boolean(options?.[option]) : options?.[option] ?? null)))

/** A stable hash of the specs: a changed, added or removed index changes it. */
export function specsHash(rows) {
  const specs = rows.map(toSpec).map(({ collection, key, options, replaces }) => [collection, Object.entries(key), Object.entries(options).sort(([a], [b]) => a.localeCompare(b)), replaces])
  return createHash('sha256').update(JSON.stringify(specs)).digest('hex').slice(0, 16)
}

/**
 * Make the missing indexes.
 *   collection  name → a raw collection (indexes(), createIndex(key, options), dropIndex(name))
 *   specs       rows as toSpec reads them
 * → { made, kept, differs, dropped, failed: [{ name, error }], created } where created counts createIndex calls
 */
export async function ensureIndexes({ collection, specs, log = console }) {
  const report = { made: [], kept: [], differs: [], dropped: [], failed: [], created: 0 }
  const present = new Map()
  // a collection that does not exist yet has no indexes (NamespaceNotFound): make them now
  const indexesOf = async (name) => {
    if (!present.has(name)) {
      present.set(name, await collection(name).indexes().catch((error) => {
        if (error?.codeName === 'NamespaceNotFound' || error?.code === 26) return []
        throw error
      }))
    }
    return present.get(name)
  }
  const ensure = async (spec) => {
    const label = `${spec.collection}.${spec.name}`
    try {
      const list = await indexesOf(spec.collection)
      for (const old of spec.replaces) {
        const at = list.findIndex((index) => index.name === old)
        if (at < 0) continue
        await collection(spec.collection).dropIndex(old)
        list.splice(at, 1)
        report.dropped.push(`${spec.collection}.${old}`)
      }
      const same = list.find((index) => sameKey(index.key, spec.key))
      if (same) {
        if (behaviorOf(same) !== behaviorOf(spec.options)) report.differs.push(label)
        else report.kept.push(label)
        return
      }
      report.created += 1
      await collection(spec.collection).createIndex(spec.key, spec.options.name ? spec.options : { ...spec.options, name: spec.name })
      list.push({ key: spec.key, name: spec.name, ...spec.options })
      report.made.push(label)
    } catch (error) {
      report.failed.push({ name: label, error: error?.message || String(error) })
    }
  }
  // one at a time: builds on the same collection never race each other
  for (const row of specs) await ensure(toSpec(row))
  if (report.made.length) log.info?.(`[indexes] made ${report.made.join(', ')}`)
  if (report.dropped.length) log.info?.(`[indexes] replaced ${report.dropped.join(', ')}`)
  if (report.differs.length) log.warn?.(`[indexes] kept with other options: ${report.differs.join(', ')}`)
  if (report.failed.length) log.warn?.(`[indexes] failed ${report.failed.map((f) => `${f.name} (${f.error})`).join(', ')}`)
  return report
}

/**
 * ensureIndexes on one server per build and specs.
 *   lease   createStartupLease() over startupLeases
 *   build   bundleBuild(): the same on every server of one image
 *   name    the lease's _id: 'indexes' for server/indexes/all.mjs, another for a group made on its own (recipes)
 * → seedOnce's { first, why, settled }; settled carries { ran, ok, report? } on the server that ran it.
 * Logs "[indexes] ensured N in X ms" once, on the server that ran it.
 */
export function ensureIndexesOnce({ lease, build, specs, collection, name = 'indexes', log = console, now = Date.now, ...options }) {
  const hash = specsHash(specs)
  let report = null
  const run = seedOnce({
    lease,
    name,
    build: `${build}:${hash}`,
    now,
    seed: async () => {
      const started = now()
      report = await ensureIndexes({ collection, specs, log })
      log.info?.(`[indexes]${name === 'indexes' ? '' : ` ${name}`} ensured ${specs.length} in ${now() - started} ms (${report.made.length} made, ${report.created} createIndex calls)`)
      return { ok: report.failed.length === 0 }
    },
    log: (what, error) => log.warn?.(`[indexes] lease ${what} ${error?.message || ''}`.trim()),
    ...options,
  })
  return { ...run, settled: run.settled.then((out) => ({ ...out, ...(report && { report }) })), hash }
}
