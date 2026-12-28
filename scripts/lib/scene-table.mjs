import assert from 'node:assert/strict'

/** A row in a database, as far as these writes use one: dotted paths, $set and $unset, an exact match of values (null: there or not there). */
export function table(kept) {
  const get = (path) => path.split('.').reduce((o, key) => o?.[key], kept)
  return {
    get row() { return kept },
    writes: 0,
    find: async () => structuredClone(kept),
    async update(where, { $set = {}, $unset = {} }) {
      const paths = [...Object.keys($set), ...Object.keys($unset)]
      for (const a of paths) for (const b of paths) assert.ok(a === b || !b.startsWith(`${a}.`), `two writes meet: ${a} and ${b}`)
      if (!Object.entries(where).every(([path, value]) => { try { assert.deepEqual(get(path) ?? null, value); return true } catch { return false } })) return 0
      const to = (path, act) => { const keys = path.split('.'); const last = keys.pop(); let o = kept; for (const key of keys) o = o[key] ??= {}; act(o, last) }
      for (const [path, value] of Object.entries($set)) to(path, (o, key) => { o[key] = structuredClone(value) })
      for (const path of Object.keys($unset)) to(path, (o, key) => { delete o[key] })
      this.writes += 1
      return 1
    },
  }
}
