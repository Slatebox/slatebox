// In-memory stand-ins for the MongoDB driver collections link protection and the trash use
// (server/link-protection, server/trash): findOne, find(selector, { projection, sort, limit }) with
// .limit(n).toArray(), insertOne, replaceOne (upsert), updateOne (upsert, $set $unset $inc $setOnInsert), updateMany,
// deleteOne and deleteMany, bulkWrite (updateOne operations only), over selectors with dotted paths, null for a missing field, $in, $ne,
// $exists, $type, $lt, $lte, $gt, $or and $and. Options such as { session } are ignored.
const get = (doc, path) => path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), doc)
function put(doc, path, value) {
  const keys = path.split('.')
  const parent = keys.slice(0, -1).reduce((record, key) => {
    if (record[key] == null || typeof record[key] !== 'object') record[key] = {}
    return record[key]
  }, doc)
  if (value === undefined) delete parent[keys.at(-1)]
  else parent[keys.at(-1)] = value
}
const value = (v) => (v instanceof Date ? v.getTime() : v)
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const one = (have, want) => (Array.isArray(have) && !Array.isArray(want) ? have.some((item) => same(item, want)) : same(have, want))

export function matches(doc, selector = {}) {
  return Object.entries(selector).every(([path, want]) => {
    if (path === '$or') return want.some((branch) => matches(doc, branch))
    if (path === '$and') return want.every((branch) => matches(doc, branch))
    const have = get(doc, path)
    if (want && typeof want === 'object' && !Array.isArray(want) && !(want instanceof Date) && Object.keys(want).some((op) => op.startsWith('$'))) {
      return Object.entries(want).every(([op, arg]) => {
        if (op === '$in') return arg.some((item) => one(have, item))
        if (op === '$ne') return !one(have, arg)
        if (op === '$exists') return (have !== undefined) === arg
        if (op === '$type') return arg === 'string' ? typeof have === 'string' : arg === 'array' ? Array.isArray(have) : false
        if (op === '$lt') return have != null && value(have) < value(arg)
        if (op === '$lte') return have != null && value(have) <= value(arg)
        if (op === '$gt') return have != null && value(have) > value(arg)
        throw new Error(`fake mongo: ${op} is not supported`)
      })
    }
    if (want === null) return have === null || have === undefined
    if (want instanceof Date) return have instanceof Date && have.getTime() === want.getTime()
    return one(have, want)
  })
}

function apply(doc, update) {
  for (const [path, v] of Object.entries(update.$set || {})) put(doc, path, structuredClone(v))
  for (const path of Object.keys(update.$unset || {})) put(doc, path, undefined)
  for (const [path, v] of Object.entries(update.$inc || {})) put(doc, path, (get(doc, path) || 0) + v)
}

function project(doc, projection) {
  if (!projection || !Object.keys(projection).length) return doc
  const excluding = Object.values(projection).every((v) => !v)
  if (excluding) {
    const out = { ...doc }
    for (const key of Object.keys(projection)) delete out[key]
    return out
  }
  const out = { _id: doc._id }
  for (const key of Object.keys(projection)) if (projection[key]) {
    const v = get(doc, key)
    if (v !== undefined) put(out, key, v)
  }
  return out
}

export function memoryCollection(initial = []) {
  const rows = new Map(initial.map((doc) => [doc._id, structuredClone(doc)]))
  const all = (selector) => [...rows.values()].filter((doc) => matches(doc, selector))
  return {
    rows,
    docs: () => [...rows.values()].map((doc) => structuredClone(doc)),
    async findOne(selector = {}, { projection } = {}) {
      const found = all(selector)[0]
      return found ? project(structuredClone(found), projection) : null
    },
    find(selector = {}, { projection, sort, limit } = {}) {
      let cap = limit
      const cursor = {
        limit(n) {
          cap = n
          return cursor
        },
        async toArray() {
          let out = all(selector).map((doc) => structuredClone(doc))
          if (sort) {
            const [[key, dir]] = Object.entries(sort)
            out.sort((a, b) => (value(get(a, key)) > value(get(b, key)) ? dir : value(get(a, key)) < value(get(b, key)) ? -dir : 0))
          }
          if (cap) out = out.slice(0, cap)
          return out.map((doc) => project(doc, projection))
        },
        async* [Symbol.asyncIterator]() { yield* await cursor.toArray() },
      }
      return cursor
    },
    async insertOne(doc) {
      if (rows.has(doc._id)) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
      rows.set(doc._id, structuredClone(doc))
      return { insertedId: doc._id }
    },
    async replaceOne(selector, doc, { upsert = false } = {}) {
      const found = all(selector)[0]
      if (!found && !upsert) return { matchedCount: 0 }
      if (found) rows.delete(found._id)
      rows.set(doc._id, structuredClone(doc))
      return { matchedCount: found ? 1 : 0 }
    },
    async updateOne(selector, update, { upsert = false } = {}) {
      const found = all(selector)[0]
      if (!found) {
        if (!upsert) return { matchedCount: 0, modifiedCount: 0 }
        const doc = { _id: selector._id, ...structuredClone(update.$setOnInsert || {}) }
        apply(doc, update)
        rows.set(doc._id, doc)
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 }
      }
      apply(found, update)
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async countDocuments(selector = {}) {
      return all(selector).length
    },
    async deleteOne(selector) {
      const found = all(selector)[0]
      if (found) rows.delete(found._id)
      return { deletedCount: found ? 1 : 0 }
    },
    async updateMany(selector, update) {
      const ids = all(selector).map((doc) => doc._id)
      let modifiedCount = 0
      for (const _id of ids) modifiedCount += (await this.updateOne({ _id }, update)).modifiedCount || 0
      return { matchedCount: ids.length, modifiedCount }
    },
    // bulkWrite: updateOne operations only (upsert), one after another, as an unordered batch of them lands
    async bulkWrite(ops) {
      let upsertedCount = 0
      let matchedCount = 0
      for (const op of ops) {
        if (!op.updateOne) throw new Error('fake mongo: bulkWrite supports updateOne only')
        const { filter, update, upsert = false } = op.updateOne
        const out = await this.updateOne(filter, update, { upsert })
        upsertedCount += out.upsertedCount || 0
        matchedCount += out.matchedCount || 0
      }
      return { upsertedCount, matchedCount }
    },
    async deleteMany(selector) {
      const found = all(selector)
      for (const doc of found) rows.delete(doc._id)
      return { deletedCount: found.length }
    },
  }
}

// A transaction over the stand-ins: the function runs once (no rollback).
export const runOnce = (fn) => fn({})
