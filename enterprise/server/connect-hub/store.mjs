// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Cloud Connect's hub (Cloud's side): the error it answers with, and the small table shape
// every store here uses, in memory (tests) and over Mongo (meteor.js):
//   insert(doc) → boolean (false when the _id exists), get(id), set(id, fields, guard?) → boolean,
//   unset(id, fields), remove(id) → boolean, list(match) → docs, count(match) → n,
//   take(id, guard?) → doc | null (removed in the same step: single use)
// match and guard are equality filters on top-level fields ({ status: 'active' }).

export class HubError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message)
    this.status = status
    this.code = code
    Object.assign(this, extra)
  }
}

const matches = (doc, match = {}) => Object.entries(match).every(([key, value]) => (Array.isArray(value) ? value.includes(doc[key]) : doc[key] === value))

export function memoryTable() {
  const rows = new Map()
  return {
    rows,
    insert: async (doc) => {
      if (rows.has(doc._id)) return false
      rows.set(doc._id, structuredClone(doc))
      return true
    },
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    set: async (id, fields, guard = {}) => {
      const doc = rows.get(id)
      if (!doc || !matches(doc, guard)) return false
      rows.set(id, { ...doc, ...structuredClone(fields) })
      return true
    },
    unset: async (id, fields) => {
      const doc = rows.get(id)
      if (!doc) return false
      for (const field of fields) delete doc[field]
      return true
    },
    remove: async (id) => rows.delete(id),
    list: async (match = {}) => [...rows.values()].filter((doc) => matches(doc, match)).map((doc) => structuredClone(doc)),
    count: async (match = {}) => [...rows.values()].filter((doc) => matches(doc, match)).length,
    take: async (id, guard = {}) => {
      const doc = rows.get(id)
      if (!doc || !matches(doc, guard)) return null
      rows.delete(id)
      return structuredClone(doc)
    },
  }
}

const toFilter = (match = {}) => Object.fromEntries(Object.entries(match).map(([key, value]) => [key, Array.isArray(value) ? { $in: value } : value]))

/** The same table over a raw Mongo collection (Meteor's rawCollection()). */
export function mongoTable(raw) {
  return {
    insert: async (doc) => {
      try {
        await raw.insertOne(doc)
        return true
      } catch (error) {
        if (error?.code === 11000) return false
        throw error
      }
    },
    get: (id) => raw.findOne({ _id: id }),
    set: async (id, fields, guard = {}) => (await raw.updateOne({ _id: id, ...toFilter(guard) }, { $set: fields })).matchedCount === 1,
    unset: async (id, fields) => (await raw.updateOne({ _id: id }, { $unset: Object.fromEntries(fields.map((f) => [f, '']) ) })).matchedCount === 1,
    remove: async (id) => (await raw.deleteOne({ _id: id })).deletedCount === 1,
    list: (match = {}) => raw.find(toFilter(match)).limit(1000).toArray(),
    count: (match = {}) => raw.countDocuments(toFilter(match)),
    take: (id, guard = {}) => raw.findOneAndDelete({ _id: id, ...toFilter(guard) }, { includeResultMetadata: false }),
  }
}
