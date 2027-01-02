// One user document, with the few Mongo operators the draft lock uses.
export function usersOf(doc) {
  const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o)
  const set = (o, path, value) => {
    const keys = path.split('.')
    let at = o
    for (const k of keys.slice(0, -1)) at = at[k] ??= {}
    at[keys.at(-1)] = value
  }
  const ops = {
    $exists: (v, want) => (v !== undefined) === want, $lte: (v, n) => v !== undefined && v <= n,
    $lt: (v, n) => v !== undefined && v < n, $gt: (v, n) => v !== undefined && v > n,
  }
  const matches = (o, filter) => Object.entries(filter).every(([key, want]) => {
    if (key === '$and') return want.every(f => matches(o, f))
    if (key === '$or') return want.some(f => matches(o, f))
    const v = get(o, key)
    if (want && typeof want === 'object') return Object.entries(want).every(([op, arg]) => ops[op](v, arg))
    return v === want
  })
  return {
    doc,
    async updateAsync(filter, update) {
      if (!matches(doc, filter)) return 0
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, structuredClone(v))
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      return 1
    },
    async findOneAsync(filter) { return matches(doc, filter) ? structuredClone(doc) : null },
  }
}
