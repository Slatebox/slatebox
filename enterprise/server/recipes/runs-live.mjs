// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A live list whose rows are shown to one person: whenever something in it changes, every row is asked about again and the
// page gets what they are shown now. (recipes.runsFor: a run's words name slates, and what they may open changes.)

/**
 * sub: the publication ({ added, changed, removed, onStop }). name: the collection the page keeps the rows in.
 * observe(look) → { stop }: calls look for each change. read() → the rows now. shown(rows) → the rows as this person gets them.
 */
export async function followShown(sub, name, { observe, read, shown }) {
  const sent = new Map() // row → its fields
  let over = false
  let due = true
  let busy = null
  async function pass() {
    try {
      while (due && !over) {
        due = false
        const rows = await shown(await read()) // eslint-disable-line no-await-in-loop
        if (over) return
        const now = new Set(rows.map((row) => row._id))
        for (const id of [...sent.keys()].filter((one) => !now.has(one))) { sent.delete(id); sub.removed(name, id) }
        for (const { _id, ...fields } of rows) {
          const before = sent.get(_id)
          sent.set(_id, Object.keys(fields))
          if (before) sub.changed(name, _id, { ...Object.fromEntries(before.map((key) => [key, undefined])), ...fields })
          else sub.added(name, _id, fields)
        }
      }
    } finally { busy = null }
  }
  const look = () => { due = true; busy ??= pass(); return busy }
  const handle = await observe(() => { look().catch(() => {}) }) // (not read: the next change asks again, and nothing new was shown)
  sub.onStop(() => { over = true; handle.stop() })
  await look()
}
