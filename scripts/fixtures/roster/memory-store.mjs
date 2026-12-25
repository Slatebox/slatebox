// An in-memory stand-in for the MongoDB driver collections server/roster uses: findOne,
// find().toArray(), insertOne (a repeated _id answers code 11000), updateOne and updateMany ($set,
// $unset, $setOnInsert, $push and $addToSet with $each, $pull, $inc; upsert), deleteOne, deleteMany, countDocuments. Selectors:
// equality on dotted paths (through arrays), null matching a missing field, $in, $nin, $ne, $exists,
// $gt, $lt, $elemMatch, and top-level $or and $and. A $set path may use the positional $ ('emails.$.verified').

const values = (doc, path) => {
  let level = [doc]
  for (const key of path.split('.')) {
    const next = []
    for (const value of level) {
      if (value == null) {
        next.push(undefined)
        continue
      }
      if (Array.isArray(value) && !/^\d+$/.test(key)) for (const item of value) next.push(item?.[key])
      else next.push(value[key])
    }
    level = next
  }
  return level
}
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
const same = (a, b) => {
  if (a instanceof Date || b instanceof Date) return new Date(a).valueOf() === new Date(b).valueOf()
  return JSON.stringify(a) === JSON.stringify(b)
}
const isOperator = (want) => want && typeof want === 'object' && !Array.isArray(want) && !(want instanceof Date) && Object.keys(want).some((k) => k.startsWith('$'))

function test(have, want) {
  // have: one value at the path (may be an array)
  if (isOperator(want)) {
    return Object.entries(want).every(([op, arg]) => {
      const list = Array.isArray(have) ? have : [have]
      switch (op) {
        case '$ne': return !list.some((h) => test(h, arg)) && !(have === undefined && arg === null)
        case '$in': return arg.some((item) => list.some((h) => test(h, item)))
        case '$nin': return !arg.some((item) => list.some((h) => test(h, item)))
        case '$exists': return (have !== undefined) === arg
        case '$gt': return list.some((h) => h != null && h > arg)
        case '$lt': return list.some((h) => h != null && h < arg)
        case '$gte': return list.some((h) => h != null && h >= arg)
        case '$lte': return list.some((h) => h != null && h <= arg)
        case '$elemMatch': return Array.isArray(have) && have.some((item) => matches(item, arg))
        case '$size': return Array.isArray(have) && have.length === arg
        default: throw new Error(`memory store: no ${op}`)
      }
    })
  }
  if (want === null) return have === null || have === undefined
  if (Array.isArray(have) && !Array.isArray(want)) return have.some((h) => same(h, want))
  return same(have, want)
}

export function matches(doc, selector = {}) {
  return Object.entries(selector).every(([path, want]) => {
    if (path === '$or') return want.some((branch) => matches(doc, branch))
    if (path === '$and') return want.every((branch) => matches(doc, branch))
    const found = values(doc, path)
    if (isOperator(want) && ('$ne' in want || '$nin' in want)) return found.every((have) => test(have, want))
    return found.some((have) => test(have, want))
  })
}

function apply(doc, update) {
  for (const [path, value] of Object.entries(update.$set || {})) put(doc, path, structuredClone(value))
  for (const path of Object.keys(update.$unset || {})) put(doc, path, undefined)
  for (const [path, value] of Object.entries(update.$inc || {})) put(doc, path, (get(doc, path) || 0) + value)
  for (const [path, value] of Object.entries(update.$push || {})) {
    const list = Array.isArray(get(doc, path)) ? get(doc, path) : []
    const items = value && typeof value === 'object' && '$each' in value ? value.$each : [value]
    put(doc, path, [...list, ...structuredClone(items)])
  }
  for (const [path, value] of Object.entries(update.$addToSet || {})) {
    const list = Array.isArray(get(doc, path)) ? get(doc, path) : []
    const items = value && typeof value === 'object' && '$each' in value ? value.$each : [value]
    const out = [...list]
    for (const item of items) if (!out.some((have) => same(have, item))) out.push(structuredClone(item))
    put(doc, path, out)
  }
  for (const [path, value] of Object.entries(update.$pull || {})) {
    const list = Array.isArray(get(doc, path)) ? get(doc, path) : []
    put(doc, path, list.filter((item) => !(value && typeof value === 'object' && !Array.isArray(value) ? matches(item, value) : same(item, value))))
  }
}

/** The update with each 'list.$.field' path of its $set naming the item the selector's 'list.…' path matched. */
function positional(doc, selector, update) {
  if (!Object.keys(update.$set || {}).some((path) => path.includes('.$.'))) return update
  const set = Object.fromEntries(Object.entries(update.$set).map(([path, value]) => {
    if (!path.includes('.$.')) return [path, value]
    const [list, field] = path.split('.$.')
    const [asked, want] = Object.entries(selector).find(([key]) => key.startsWith(`${list}.`))
    return [`${list}.${get(doc, list).findIndex((item) => matches(item, { [asked.slice(list.length + 1)]: want }))}.${field}`, value]
  }))
  return { ...update, $set: set }
}

export function memoryCollection(seed = []) {
  const rows = new Map(seed.map((doc) => [doc._id, structuredClone(doc)]))
  const select = (selector) => [...rows.values()].filter((doc) => matches(doc, selector))
  const project = (doc) => (doc ? structuredClone(doc) : null)
  return {
    rows,
    all: () => [...rows.values()].map(project),
    async findOne(selector = {}) {
      return project(select(selector)[0])
    },
    find(selector = {}) {
      return { toArray: async () => select(selector).map(project) }
    },
    async insertOne(doc) {
      if (doc._id !== undefined && rows.has(doc._id)) throw Object.assign(new Error('duplicate key'), { code: 11000 })
      const _id = doc._id ?? `m${rows.size + 1}`
      rows.set(_id, structuredClone({ ...doc, _id }))
      return { insertedId: _id }
    },
    async updateOne(selector, update, { upsert = false } = {}) {
      const doc = select(selector)[0]
      if (!doc) {
        if (!upsert) return { matchedCount: 0, modifiedCount: 0 }
        const fresh = Object.fromEntries(Object.entries(selector).filter(([k, v]) => !k.startsWith('$') && !isOperator(v)))
        apply(fresh, { ...update, $set: { ...update.$setOnInsert, ...update.$set } })
        rows.set(fresh._id, fresh)
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 }
      }
      apply(doc, positional(doc, selector, update))
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async updateMany(selector, update) {
      const docs = select(selector)
      for (const doc of docs) apply(doc, update)
      return { matchedCount: docs.length, modifiedCount: docs.length }
    },
    async deleteOne(selector) {
      const doc = select(selector)[0]
      if (doc) rows.delete(doc._id)
      return { deletedCount: doc ? 1 : 0 }
    },
    async deleteMany(selector) {
      const docs = select(selector)
      for (const doc of docs) rows.delete(doc._id)
      return { deletedCount: docs.length }
    },
    async countDocuments(selector = {}) {
      return select(selector).length
    },
  }
}

/** collection(name) → the same store for the same name, as a database gives it. */
export function byName(make = () => memoryCollection()) {
  const all = new Map()
  return (name) => {
    if (!all.has(name)) all.set(name, make())
    return all.get(name)
  }
}
