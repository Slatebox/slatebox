// An in-memory stand-in for the MongoDB driver's collection, with the subset of queries and
// updates the recipes runtime uses (MIT, test support). Two "pods" sharing one of these race the
// way two servers sharing one database do: every call is atomic, as each Mongo command is.
//   find(q, { sort, limit, projection }).limit(n).toArray() (or for await)  findOne  insertOne (11000 on a taken _id)
//   updateOne / updateMany / replaceOne (upsert)  findOneAndUpdate (sort, returnDocument)  findOneAndDelete  deleteOne / deleteMany
//   bulkWrite (updateOne operations only)
//   countDocuments  distinct  createIndex (records the unique ones and enforces them)
// Queries: equality (null also matches missing), dotted paths, arrays contain, $eq $ne $gt $gte
// $lt $lte $in $nin $exists $elemMatch $size $all $not $regex (and a RegExp value) $or $and $nor, and $expr with
// comparisons of field paths ('$a.b'), literals, '$$NOW', $toLong (a lease checked at write time), $subtract, $add, $multiply, $ifNull,
// and adding up a list: $sum, $map ('$$name.path'), $cond (as a list) and $in.
// Updates: $set $unset $inc $max $min $push ($each, $slice) $addToSet ($each) $pull $setOnInsert; updateOne takes a
// positional path ('bills.$.held') for the element its query found. $currentDate sets a date.

const clone = (value) => (value === undefined ? undefined : structuredClone(value))

// An excluding projection ({ slate: 0 }): the document without those paths. Any other is an including one.
const excludes = (projection) => Object.entries(projection).some(([key, value]) => key !== '_id' && !value)
function excluded(doc, projection) {
  for (const [path, value] of Object.entries(projection)) {
    if (value) continue
    const keys = path.split('.')
    const last = keys.pop()
    const parent = keys.reduce((part, key) => part?.[key], doc)
    if (parent && typeof parent === 'object') delete parent[last]
  }
  return doc
}

// An including projection, as MongoDB does it: a dotted path keeps only that part, inside arrays of documents too. A
// document on the way that has none of it stays, empty, so an array's documents keep their places.
function included(doc, projection) {
  const pick = (value, path) => {
    if (!path.length) return value
    if (Array.isArray(value)) return value.map((item) => pick(item, path)).filter((item) => item !== undefined)
    if (value === null || typeof value !== 'object') return undefined
    const inner = path[0] in value ? pick(value[path[0]], path.slice(1)) : undefined
    return inner === undefined ? {} : { [path[0]]: inner }
  }
  const merge = (a, b) => {
    if (Array.isArray(a) && Array.isArray(b)) return a.map((item, i) => merge(item, b[i]))
    if (a && b && typeof a === 'object' && typeof b === 'object') { for (const key of Object.keys(b)) a[key] = key in a ? merge(a[key], b[key]) : b[key]; return a }
    return b
  }
  let out = {}
  for (const path of ['_id', ...Object.keys(projection)]) {
    const part = projection[path] || path === '_id' ? pick(doc, path.split('.')) : undefined
    if (part !== undefined) out = merge(out, part)
  }
  return out
}

function get(doc, path) {
  let value = doc
  for (const part of path.split('.')) {
    if (value === null || value === undefined) return undefined
    value = value[part]
  }
  return value
}
// What a query compares at a path: through an array of subdocuments ('teams.orgId'), the list of their values, as MongoDB does.
function queried(doc, path) {
  let value = doc
  const parts = path.split('.')
  for (const [i, part] of parts.entries()) {
    if (value === null || value === undefined) return undefined
    if (Array.isArray(value) && !/^\d+$/.test(part) && part !== 'length') {
      const found = value.map((item) => (item && typeof item === 'object' ? queried(item, parts.slice(i).join('.')) : undefined)).filter((v) => v !== undefined).flat()
      return found.length ? found : undefined
    }
    value = value[part]
  }
  return value
}
function set(doc, path, value) {
  const parts = path.split('.')
  let at = doc
  for (const part of parts.slice(0, -1)) {
    if (at[part] === null || typeof at[part] !== 'object') at[part] = {}
    at = at[part]
  }
  at[parts.at(-1)] = value
}
function unset(doc, path) {
  const parts = path.split('.')
  const parent = parts.length > 1 ? get(doc, parts.slice(0, -1).join('.')) : doc
  if (parent && typeof parent === 'object') delete parent[parts.at(-1)]
}

const comparable = (value) => (value instanceof Date ? value.getTime() : value)
const equal = (a, b) => {
  if (a instanceof Date || b instanceof Date) return comparable(a) === comparable(b)
  if (a && b && typeof a === 'object') return JSON.stringify(a) === JSON.stringify(b)
  return a === b
}
const isOperator = (value) => value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) && Object.keys(value).some((key) => key.startsWith('$'))

function matchValue(actual, expected) {
  if (isOperator(expected)) {
    return Object.entries(expected).every(([op, arg]) => {
      const values = Array.isArray(actual) ? actual : [actual]
      switch (op) {
        case '$eq': return matchValue(actual, arg)
        case '$ne': return !matchValue(actual, arg)
        case '$gt': return values.some((v) => v !== undefined && v !== null && comparable(v) > comparable(arg))
        case '$gte': return values.some((v) => v !== undefined && v !== null && comparable(v) >= comparable(arg))
        case '$lt': return values.some((v) => v !== undefined && v !== null && comparable(v) < comparable(arg))
        case '$lte': return values.some((v) => v !== undefined && v !== null && comparable(v) <= comparable(arg))
        case '$in': return arg.some((item) => matchValue(actual, item))
        case '$nin': return !arg.some((item) => matchValue(actual, item))
        case '$exists': return (actual !== undefined) === Boolean(arg)
        case '$elemMatch': return Array.isArray(actual) && actual.some((item) => (item && typeof item === 'object' && !isOperator(arg) ? matches(item, arg) : matchValue(item, arg)))
        case '$type':
          if (arg === 'array') return Array.isArray(actual)
          if (arg === 'string') return values.some((v) => typeof v === 'string')
          if (arg === 'number') return values.some((v) => typeof v === 'number')
          throw new Error(`mongo-memory: $type ${arg} is not supported`)
        case '$size': return Array.isArray(actual) && actual.length === arg
        case '$all': return Array.isArray(actual) && arg.every((item) => actual.some((x) => equal(x, item)))
        case '$not': return !matchValue(actual, arg)
        case '$regex': {
          const re = arg instanceof RegExp ? arg : new RegExp(arg, expected.$options || '')
          return values.some((v) => typeof v === 'string' && re.test(v))
        }
        case '$options': return true
        default: throw new Error(`mongo-memory: ${op} is not supported`)
      }
    })
  }
  if (expected === null) return actual === null || actual === undefined
  if (expected instanceof RegExp) return (Array.isArray(actual) ? actual : [actual]).some((v) => typeof v === 'string' && expected.test(v))
  if (Array.isArray(actual) && !Array.isArray(expected)) return actual.some((item) => equal(item, expected))
  return equal(actual, expected)
}

// An aggregation expression, the subset $expr uses here.
function evaluate(doc, expression, vars = {}) {
  if (typeof expression === 'string' && expression === '$$NOW') return new Date()
  if (typeof expression === 'string' && expression.startsWith('$$')) return get(vars, expression.slice(2))
  if (typeof expression === 'string' && expression.startsWith('$')) return get(doc, expression.slice(1))
  if (Array.isArray(expression) || !isOperator(expression)) return expression
  const [[op, arg]] = Object.entries(expression)
  if (op === '$map') return evaluate(doc, arg.input, vars).map((item) => evaluate(doc, arg.in, { ...vars, [arg.as]: item }))
  if (op === '$cond') return evaluate(doc, evaluate(doc, arg[0], vars) ? arg[1] : arg[2], vars)
  const args = Array.isArray(arg) ? arg.map((a) => evaluate(doc, a, vars)) : [evaluate(doc, arg, vars)]
  const [a, b] = args.map(comparable)
  switch (op) {
    case '$toLong': return a === undefined || a === null ? null : Number(a)
    case '$gt': return a !== undefined && a !== null && a > b
    case '$gte': return a !== undefined && a !== null && a >= b
    case '$lt': return a === undefined || a === null || a < b
    case '$lte': return a === undefined || a === null || a <= b
    case '$eq': return equal(args[0], args[1])
    case '$ne': return !equal(args[0], args[1])
    case '$add': return args.reduce((sum, n) => sum + n, 0)
    case '$multiply': return args.reduce((product, n) => product * n, 1)
    case '$sum': return args.flat().reduce((sum, n) => sum + (typeof n === 'number' ? n : 0), 0)
    case '$in': return args[1].some((item) => equal(item, args[0]))
    case '$and': return args.every(Boolean)
    case '$or': return args.some(Boolean)
    case '$ifNull': return args.find((value) => value !== undefined && value !== null) ?? null
    case '$multiply': return args.some((value) => value === undefined || value === null) ? null : args.reduce((product, value) => product * value, 1)
    case '$subtract': {
      if (a === undefined || a === null || b === undefined || b === null) return null
      return a instanceof Date && !(b instanceof Date) ? new Date(a.getTime() - b) : a - b
    }
    case '$add': return args.some((value) => value === undefined || value === null) ? null : args.reduce((sum, value) => sum + value, 0)
    default: throw new Error(`mongo-memory: ${op} in $expr is not supported`)
  }
}

export function matches(doc, query = {}) {
  return Object.entries(query).every(([key, expected]) => {
    if (key === '$expr') return Boolean(evaluate(doc, expected))
    if (key === '$or') return expected.some((q) => matches(doc, q))
    if (key === '$and') return expected.every((q) => matches(doc, q))
    if (key === '$nor') return !expected.some((q) => matches(doc, q))
    return matchValue(queried(doc, key), expected)
  })
}

function applyUpdate(doc, update, inserting) {
  for (const [op, fields] of Object.entries(update)) {
    for (const [path, value] of Object.entries(fields)) {
      switch (op) {
        case '$set': set(doc, path, clone(value)); break
        case '$setOnInsert': if (inserting) set(doc, path, clone(value)); break
        case '$unset': unset(doc, path); break
        case '$inc': set(doc, path, (get(doc, path) || 0) + value); break
        case '$currentDate': set(doc, path, new Date()); break
        case '$max': { const have = get(doc, path); if (have === undefined || have === null || comparable(value) > comparable(have)) set(doc, path, clone(value)); break }
        case '$min': { const have = get(doc, path); if (have === undefined || have === null || comparable(value) < comparable(have)) set(doc, path, clone(value)); break }
        case '$push': {
          const list = Array.isArray(get(doc, path)) ? get(doc, path) : []
          const items = value && typeof value === 'object' && '$each' in value ? value.$each : [value]
          let next = [...list, ...clone(items)]
          if (value && typeof value === 'object' && '$slice' in value) next = value.$slice < 0 ? next.slice(value.$slice) : next.slice(0, value.$slice)
          set(doc, path, next)
          break
        }
        case '$addToSet': {
          const list = Array.isArray(get(doc, path)) ? [...get(doc, path)] : []
          const items = value && typeof value === 'object' && '$each' in value ? value.$each : [value]
          for (const item of items) if (!list.some((x) => equal(x, item))) list.push(clone(item))
          set(doc, path, list)
          break
        }
        case '$pull': {
          const list = Array.isArray(get(doc, path)) ? get(doc, path) : []
          set(doc, path, list.filter((item) => !(isOperator(value) ? matches({ item }, { item: value }) // { $in: […] } is about the item itself
            : value && typeof value === 'object' && !Array.isArray(value) ? matches(item, value) : equal(item, value))))
          break
        }
        default: throw new Error(`mongo-memory: ${op} is not supported`)
      }
    }
  }
}

function sorter(sort) {
  const keys = Object.entries(sort || {})
  return (a, b) => {
    for (const [key, dir] of keys) {
      const x = comparable(get(a, key))
      const y = comparable(get(b, key))
      if (x === y) continue
      if (x === undefined || x === null) return -dir
      if (y === undefined || y === null) return dir
      return x < y ? -dir : dir
    }
    return 0
  }
}

// 'bills.$.held' with the index of the element the query found: by its $elemMatch, else by a path into the list ('bills.id')
function positioned(doc, query, update) {
  const found = (list) => {
    const inside = Object.entries(query).filter(([path]) => path.startsWith(`${list}.`)).map(([path, value]) => [path.slice(list.length + 1), value])
    const wanted = query[list]?.$elemMatch ?? (inside.length ? Object.fromEntries(inside) : null)
    const index = wanted ? get(doc, list).findIndex((item) => matches(item, wanted)) : -1
    if (index < 0) throw new Error(`The positional operator did not find the match needed from the query: ${list}`)
    return index
  }
  const at = (path) => path.replace(/^(.+)\.\$(?=\.|$)/, (_all, list) => `${list}.${found(list)}`)
  return Object.fromEntries(Object.entries(update).map(([op, fields]) => [op, Object.fromEntries(Object.entries(fields).map(([path, value]) => [at(path), value]))]))
}

let counter = 0
/** docs: the rows to work on, by _id (a test's own Map). */
export function createMemoryCollection(name = 'c', docs = new Map()) {
  const uniques = []
  const duplicate = (key) => Object.assign(new Error(`E11000 duplicate key error collection: ${name} ${key}`), { code: 11000 })
  const checkUnique = (doc, selfId) => {
    for (const fields of uniques) {
      const values = fields.map((f) => get(doc, f))
      if (values.every((v) => v === undefined)) continue
      for (const other of docs.values()) if (other._id !== selfId && fields.every((f, k) => equal(get(other, f), values[k]))) throw duplicate(fields.join(','))
    }
  }
  const found = (query, sort) => [...docs.values()].filter((doc) => matches(doc, query)).sort(sorter(sort))
  const insert = (doc) => {
    const row = clone(doc)
    if (row._id === undefined) row._id = `${name}_${++counter}`
    if (docs.has(row._id)) throw duplicate('_id')
    checkUnique(row, row._id)
    docs.set(row._id, row)
    return row
  }
  const upsertFrom = (query, update) => {
    const base = {}
    for (const [key, value] of Object.entries(query)) if (!key.startsWith('$') && !isOperator(value)) set(base, key, clone(value))
    applyUpdate(base, update, true)
    return insert(base)
  }
  const updateDoc = (doc, update) => {
    const next = clone(doc)
    applyUpdate(next, update, false)
    checkUnique(next, doc._id)
    docs.set(doc._id, next)
    return next
  }
  const made = []
  return {
    name,
    docs,
    async createIndex(fields, options = {}) {
      if (options.unique) uniques.push(Object.keys(fields))
      made.push({ ...options, key: { ...fields }, name: options.name || Object.entries(fields).map(([field, dir]) => `${field}_${dir}`).join('_') })
      return Object.keys(fields).join('_')
    },
    async indexes() {
      return [{ key: { _id: 1 }, name: '_id_' }, ...made]
    },
    find(query = {}, { sort, limit, projection } = {}) {
      let skip = 0
      return {
        sort(by) {
          sort = by
          return this
        },
        skip(n) {
          skip = n
          return this
        },
        limit(n) {
          limit = n
          return this
        },
        async* [Symbol.asyncIterator]() {
          yield* await this.toArray()
        },
        async toArray() {
          let rows = found(query, sort)
          if (skip) rows = rows.slice(skip)
          if (limit) rows = rows.slice(0, limit)
          return rows.map((doc) => {
            const copy = clone(doc)
            if (!projection) return copy
            return excludes(projection) ? excluded(copy, projection) : included(copy, projection)
          })
        },
        async* [Symbol.asyncIterator]() { yield* await this.toArray() },
      }
    },
    async count(query = {}) {
      return found(query).length
    },
    async findOne(query = {}, { sort } = {}) {
      return clone(found(query, sort)[0] ?? null)
    },
    async insertOne(doc) {
      const row = insert(doc)
      return { insertedId: row._id }
    },
    async insertMany(list) {
      for (const doc of list) insert(doc)
      return { insertedCount: list.length }
    },
    async updateOne(query, update, { upsert = false } = {}) {
      const doc = found(query)[0]
      if (!doc) {
        if (!upsert) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 }
        const row = upsertFrom(query, update)
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: row._id }
      }
      updateDoc(doc, positioned(doc, query, update))
      return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 }
    },
    async replaceOne(query, doc, { upsert = false } = {}) {
      const found0 = found(query)[0]
      if (!found0) {
        if (upsert) insert({ ...(query._id !== undefined && { _id: query._id }), ...doc })
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: upsert ? 1 : 0 }
      }
      checkUnique({ ...doc, _id: found0._id }, found0._id)
      docs.set(found0._id, { ...clone(doc), _id: found0._id })
      return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 }
    },
    async updateMany(query, update) {
      const rows = found(query)
      for (const doc of rows) updateDoc(doc, update)
      return { matchedCount: rows.length, modifiedCount: rows.length }
    },
    async findOneAndUpdate(query, update, { sort, returnDocument = 'before', upsert = false } = {}) {
      const doc = found(query, sort)[0]
      if (!doc) {
        if (!upsert) return null
        const row = upsertFrom(query, update)
        return returnDocument === 'after' ? clone(row) : null
      }
      const before = clone(doc)
      const after = updateDoc(doc, update)
      return clone(returnDocument === 'after' ? after : before)
    },
    async findOneAndDelete(query) {
      const doc = found(query)[0]
      if (doc) docs.delete(doc._id)
      return doc ? clone(doc) : null
    },
    async deleteOne(query) {
      const doc = found(query)[0]
      if (doc) docs.delete(doc._id)
      return { deletedCount: doc ? 1 : 0 }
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
    async deleteMany(query) {
      const rows = found(query)
      for (const doc of rows) docs.delete(doc._id)
      return { deletedCount: rows.length }
    },
    async countDocuments(query = {}) {
      return found(query).length
    },
    async distinct(path, query = {}) {
      return clone([...new Set(found(query).flatMap((doc) => queried(doc, path) ?? []))])
    },
  }
}

/** A set of named collections, created on first use. */
export function createMemoryDb() {
  const collections = new Map()
  return new Proxy({}, {
    get(_target, key) {
      if (typeof key !== 'string') return undefined
      if (!collections.has(key)) collections.set(key, createMemoryCollection(key))
      return collections.get(key)
    },
  })
}
