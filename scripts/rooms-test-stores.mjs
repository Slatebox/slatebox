// In-memory stand-ins for the MongoDB driver collections server/rooms/core.mjs uses: enough of the query and update
// language for the rooms store (dotted paths, $in, $ne, $lt, $gt, $exists, arrays matched by element, $set, $unset,
// $inc, $setOnInsert, $addToSet, $pull, $max, upserts, returnDocument before/after, unique and partial indexes).
// scripts/rooms-http.integration.test.mjs runs the same store on a real MongoDB.

const getPath = (doc, path) => path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), doc)
function setPath(doc, path, value) {
  const keys = path.split('.')
  const parent = keys.slice(0, -1).reduce((record, key) => (record[key] ??= {}), doc)
  parent[keys.at(-1)] = value
}
function unsetPath(doc, path) {
  const keys = path.split('.')
  const parent = keys.slice(0, -1).reduce((record, key) => (record == null ? undefined : record[key]), doc)
  if (parent) delete parent[keys.at(-1)]
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const valueIs = (value, want) => (Array.isArray(value) && !Array.isArray(want) ? value.some((v) => equal(v, want)) : equal(value ?? null, want ?? null))

function fieldMatches(value, cond) {
  if (cond && typeof cond === 'object' && !Array.isArray(cond) && Object.keys(cond).some((k) => k.startsWith('$'))) {
    return Object.entries(cond).every(([op, arg]) => {
      if (op === '$in') return arg.some((want) => valueIs(value, want))
      if (op === '$nin') return !arg.some((want) => valueIs(value, want))
      if (op === '$ne') return !valueIs(value, arg)
      if (op === '$lt') return value != null && value < arg
      if (op === '$lte') return value != null && value <= arg
      if (op === '$gt') return value != null && value > arg
      if (op === '$gte') return value != null && value >= arg
      if (op === '$exists') return (value !== undefined) === Boolean(arg)
      throw new Error(`rooms-test-stores: ${op} is not supported`)
    })
  }
  return valueIs(value, cond)
}

export function matches(doc, selector = {}) {
  return Object.entries(selector).every(([path, cond]) => {
    if (path === '$or') return cond.some((s) => matches(doc, s))
    if (path === '$and') return cond.every((s) => matches(doc, s))
    return fieldMatches(getPath(doc, path), cond)
  })
}

function project(doc, projection) {
  const copy = structuredClone(doc)
  if (!projection || !Object.keys(projection).length) return copy
  const include = Object.entries(projection).filter(([, v]) => v).map(([k]) => k)
  if (include.length) {
    const out = { _id: copy._id }
    for (const path of include) {
      const value = getPath(copy, path)
      if (value !== undefined) setPath(out, path, value)
    }
    return out
  }
  for (const [path] of Object.entries(projection)) unsetPath(copy, path)
  return copy
}

function apply(doc, update, inserting) {
  for (const [path, value] of Object.entries(update.$set || {})) setPath(doc, path, structuredClone(value))
  if (inserting) for (const [path, value] of Object.entries(update.$setOnInsert || {})) setPath(doc, path, structuredClone(value))
  for (const path of Object.keys(update.$unset || {})) unsetPath(doc, path)
  for (const [path, by] of Object.entries(update.$inc || {})) setPath(doc, path, (getPath(doc, path) || 0) + by)
  for (const [path, value] of Object.entries(update.$max || {})) if (!(getPath(doc, path) >= value)) setPath(doc, path, value)
  for (const [path, value] of Object.entries(update.$addToSet || {})) {
    const list = getPath(doc, path) || []
    if (!list.some((v) => equal(v, value))) list.push(value)
    setPath(doc, path, list)
  }
  for (const [path, value] of Object.entries(update.$pull || {})) setPath(doc, path, (getPath(doc, path) || []).filter((v) => !equal(v, value)))
}

/** One fake collection. calls counts each operation (tests read it). */
export function fakeCollection(name = 'collection') {
  const docs = new Map()
  const indexes = []
  const calls = {}
  const count = (op) => {
    calls[op] = (calls[op] || 0) + 1
  }
  function checkUnique(candidate) {
    for (const index of indexes) {
      if (!index.unique) continue
      if (index.partialFilterExpression && !matches(candidate, index.partialFilterExpression)) continue
      const keys = Object.keys(index.key)
      for (const other of docs.values()) {
        if (other._id === candidate._id) continue
        if (index.partialFilterExpression && !matches(other, index.partialFilterExpression)) continue
        if (keys.every((k) => equal(getPath(other, k), getPath(candidate, k)))) throw Object.assign(new Error(`E11000 duplicate key in ${name}`), { code: 11000 })
      }
    }
  }
  const first = (selector) => [...docs.values()].find((doc) => matches(doc, selector))
  function write(doc, update, inserting) {
    const next = structuredClone(doc)
    apply(next, update, inserting)
    checkUnique(next)
    docs.set(next._id, next)
    return next
  }
  function upsertBase(selector) {
    const base = {}
    for (const [path, cond] of Object.entries(selector)) if (!path.startsWith('$') && (cond === null || typeof cond !== 'object' || Array.isArray(cond))) setPath(base, path, cond)
    return base
  }
  let nextId = 1
  return {
    name,
    docs,
    calls,
    indexes,
    async createIndex(key, options = {}) {
      count('createIndex')
      indexes.push({ key, ...options })
      return options.name || Object.keys(key).join('_')
    },
    async insertOne(doc) {
      count('insertOne')
      const copy = structuredClone({ _id: doc._id ?? `${name}-${nextId++}`, ...doc })
      if (docs.has(copy._id)) throw Object.assign(new Error(`E11000 duplicate key in ${name}`), { code: 11000 })
      checkUnique(copy)
      docs.set(copy._id, copy)
      return { insertedId: copy._id }
    },
    async findOne(selector, options = {}) {
      count('findOne')
      const found = first(selector)
      return found ? project(found, options.projection) : null
    },
    find(selector, options = {}) {
      count('find')
      let sortBy = null
      let limitTo = Infinity
      const cursor = {
        sort(by) {
          sortBy = by
          return cursor
        },
        limit(n) {
          limitTo = n
          return cursor
        },
        project(projection) {
          options = { ...options, projection }
          return cursor
        },
        async toArray() {
          let rows = [...docs.values()].filter((doc) => matches(doc, selector))
          if (sortBy) {
            rows.sort((a, b) => {
              for (const [path, dir] of Object.entries(sortBy)) {
                const x = getPath(a, path)
                const y = getPath(b, path)
                if (x === y) continue
                return (x > y ? 1 : -1) * dir
              }
              return 0
            })
          }
          return rows.slice(0, limitTo).map((doc) => project(doc, options.projection))
        },
      }
      return cursor
    },
    async updateOne(selector, update, options = {}) {
      count('updateOne')
      const found = first(selector)
      if (found) {
        write(found, update, false)
        return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 }
      }
      if (options.upsert) {
        const base = { _id: `${name}-${nextId++}`, ...upsertBase(selector) }
        write(base, update, true)
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 }
      }
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 }
    },
    async updateMany(selector, update) {
      count('updateMany')
      const found = [...docs.values()].filter((doc) => matches(doc, selector))
      for (const doc of found) write(doc, update, false)
      return { matchedCount: found.length, modifiedCount: found.length }
    },
    async deleteMany(selector) {
      count('deleteMany')
      const found = [...docs.values()].filter((doc) => matches(doc, selector))
      for (const doc of found) docs.delete(doc._id)
      return { deletedCount: found.length }
    },
    async findOneAndUpdate(selector, update, options = {}) {
      count('findOneAndUpdate')
      const found = first(selector)
      if (!found && !options.upsert) return null
      const before = found ? structuredClone(found) : null
      const after = found ? write(found, update, false) : write({ _id: `${name}-${nextId++}`, ...upsertBase(selector) }, update, true)
      const answer = options.returnDocument === 'after' ? after : before
      return answer ? project(answer, options.projection) : null
    },
  }
}

/** The five collections the rooms store takes. */
export function roomCollections() {
  return {
    rooms: fakeCollection('rooms'),
    seats: fakeCollection('roomSeats'),
    responses: fakeCollection('roomResponses'),
    tallies: fakeCollection('roomTallies'),
    questions: fakeCollection('roomQuestions'),
  }
}
