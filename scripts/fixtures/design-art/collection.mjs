// An in-memory collection with the queries the shape stores make.
const get = (doc, path) => path.split('.').reduce((value, key) => (Array.isArray(value) ? value.map((item) => item?.[key]) : value?.[key]), doc)
const plain = (v) => (v instanceof Date ? v.getTime() : v)
const TESTS = { $gte: (have, arg) => have !== undefined && plain(have) >= plain(arg), $regex: (have, arg, want) => new RegExp(arg, want.$options || '').test(String(have ?? '')), $options: () => true, $ne: (have, arg) => plain(have) !== plain(arg) }
function matches(doc, selector) {
  return Object.entries(selector).every(([key, want]) => {
    if (key === '$and') return want.every((s) => matches(doc, s))
    if (key === '$or') return want.some((s) => matches(doc, s))
    const have = [get(doc, key)].flat()
    if (want && typeof want === 'object' && !(want instanceof Date)) return Object.entries(want).every(([op, arg]) => {
      if (!TESTS[op]) throw new Error(`unsupported ${op}`)
      return have.some((value) => TESTS[op](value, arg, want))
    })
    return have.some((value) => plain(value) === plain(want) || (want === null && value == null))
  })
}
export function memoryCollection() {
  const docs = []
  const found = (selector) => docs.filter((doc) => matches(doc, selector))
  const sorted = (rows, spec = {}) => rows.sort((a, b) => { for (const [key, way] of Object.entries(spec)) { const d = (plain(get(a, key)) ?? 0) - (plain(get(b, key)) ?? 0); if (d) return d * way } return 0 })
  return {
    docs,
    insertOne: async (doc) => { docs.push(structuredClone(doc)) },
    findOne: async (selector, { sort } = {}) => { const [row] = sorted(found(selector), sort); return row ? structuredClone(row) : null },
    find(selector) { let rows = found(selector).map((doc) => structuredClone(doc)); const cursor = { sort: (spec) => { sorted(rows, spec); return cursor }, limit: (n) => { rows = rows.slice(0, n); return cursor }, toArray: async () => rows }; return cursor },
    updateOne: async (selector, { $set = {}, $inc = {} }) => { const [doc] = found(selector); if (!doc) return; Object.assign(doc, $set); for (const [key, by] of Object.entries($inc)) doc[key] = (doc[key] || 0) + by },
    deleteOne: async (selector) => { const [doc] = found(selector); if (doc) docs.splice(docs.indexOf(doc), 1) },
    updateMany: async (selector, { $set }) => { for (const doc of found(selector)) Object.assign(doc, $set) },
    deleteMany: async (selector) => { for (const doc of found(selector)) docs.splice(docs.indexOf(doc), 1) },
    countDocuments: async (selector) => found(selector).length,
  }
}
