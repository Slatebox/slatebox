// As much of a MongoDB collection as the tests of /map need, kept in memory: equality, the few operators used there, one
// change at a time.
const value = (have, want) => {
  if (want && typeof want === 'object' && !(want instanceof Date)) {
    return Object.entries(want).every(([op, v]) => ({ $exists: () => (have !== undefined) === v, $lt: () => have < v, $gte: () => have >= v, $gt: () => have > v, $ne: () => have !== v, $in: () => v.includes(have) })[op]())
  }
  return want === null ? have === null || have === undefined : have === want
}
const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => (k === '$or' ? v.some((f) => matches(doc, f)) : value(doc[k], v)))
export function collection() {
  const docs = new Map()
  const apply = (doc, u) => { Object.assign(doc, u.$set); for (const [k, n] of Object.entries(u.$inc || {})) doc[k] = (doc[k] || 0) + n; return doc }
  const find = (filter) => [...docs.values()].filter((d) => matches(d, filter))
  return {
    docs,
    findOne: async (filter) => structuredClone(find(filter)[0]) ?? null,
    async findOneAndUpdate(filter, update, { upsert } = {}) {
      const doc = find(filter)[0]
      if (doc) return structuredClone(apply(doc, update))
      if (!upsert) return null
      if (docs.has(filter._id)) throw Object.assign(new Error('E11000'), { code: 11000 })
      const made = apply({ _id: filter._id, ...update.$setOnInsert }, update)
      docs.set(made._id, made)
      return structuredClone(made)
    },
    async updateOne(filter, update, { upsert } = {}) { const doc = find(filter)[0]; if (doc) apply(doc, update); else if (upsert) docs.set(filter._id, apply({ _id: filter._id, ...update.$setOnInsert }, update)) },
    async updateMany(filter, update) { for (const d of find(filter)) apply(d, update) },
    async deleteMany(filter) { for (const d of find(filter)) docs.delete(d._id) },
  }
}
