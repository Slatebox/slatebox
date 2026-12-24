// The values an agent's edit, or a Keep, replaced on a slate, as fingerprints on its run's record. The live room is not told of
// runs, so it still holds what people had put there before, and lays that over the slate for whoever opens it next. By these a
// page that opened learns which of what the room drew is out of date (slates.open `roomSays`), and a save made before it knows
// leaves those out (native-slate-save.mjs). Values are compared, never clocks. A fingerprint is keyed per slate with the
// server's own key and never leaves the server; with no key, or another one, nothing matches.
import { createHmac, hkdfSync } from 'node:crypto'
import { propertiesOf } from '../imports/api/common/slate-save-patch.mjs'
import { CHECKED, checkedName, checkedOf, ROOM_LIMITS } from '../imports/api/common/room-check.mjs'

const RUNS_READ = 200
const MOST_KEPT = 20000

// The same text for the same value, whatever order its keys came in.
const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
}
const isText = (value, most) => typeof value === 'string' && value.length > 0 && value.length <= most

/** The newest runs that replaced something on these notes, by their own index (indexes/slate-api.mjs). */
export const runsThatReplaced = (shareId, ids) => [
  { $match: { slateShareId: shareId, 'replaced.id': { $in: ids } } },
  { $sort: { createdAt: -1 } },
  { $limit: RUNS_READ },
  { $project: { replaced: { $filter: { input: '$replaced', as: 'one', cond: { $in: ['$$one.id', ids] } } } } },
]

/** `runs`: the raw collection of run records. */
export function createReplacedValues({ masterKey = null, runs = null } = {}) {
  const keys = new Map()
  const keyFor = (slateId) => {
    if (!keys.has(slateId)) {
      if (keys.size > 500) keys.clear()
      keys.set(slateId, Buffer.from(hkdfSync('sha256', masterKey, Buffer.from('slatebox-replaced'), Buffer.from(String(slateId)), 32)))
    }
    return keys.get(slateId)
  }
  // `text`: the value as propertiesOf has it
  const print = (slateId, id, path, text) => createHmac('sha256', keyFor(slateId)).update(JSON.stringify([id, path, sorted(JSON.parse(text))])).digest().subarray(0, 16).toString('base64url')

  /** What a run's record keeps of the notes it changed: { replaced: [{ id, was: ['options.text <fingerprint>'] }] }, or {}. */
  function of(slateId, before, after) {
    if (!masterKey) return {}
    const now = new Map((after ?? []).map((note) => [note?.options?.id, note]))
    const replaced = []
    let left = MOST_KEPT
    for (const note of before ?? []) {
      const id = note?.options?.id
      const next = typeof id === 'string' && now.get(id)
      if (!next || next === note) continue
      const is = checkedOf(propertiesOf(next))
      const was = Object.entries(checkedOf(propertiesOf(note))).filter(([path, text]) => text !== 'null' && !same(text, is[path] ?? 'null'))
        .slice(0, left).map(([path, text]) => `${path} ${print(slateId, id, path, text)}`)
      left -= was.length
      if (was.length) replaced.push({ id, was })
      if (left <= 0) break
    }
    return replaced.length ? { replaced } : {}
  }

  /** Of `values` ([{ id, path, value }], value as text), those a run on this slate replaced: the newest runs that changed these notes. */
  async function among({ _id, shareId }, values) {
    if (!masterKey || !values.length) return []
    const ids = [...new Set(values.map((one) => one.id))]
    const found = await runs.aggregate(runsThatReplaced(shareId, ids)).toArray()
    const gone = new Set(found.flatMap((run) => run.replaced.flatMap(({ id, was }) => was.map((one) => `${id} ${one}`))))
    return gone.size ? values.filter(({ id, path, value }) => gone.has(`${id} ${path} ${print(_id, id, path, value)}`)) : []
  }

  /** What a page asks as it opens: `roomSays`, the values it shows that differ from what it loaded. Answers the stored ones to show instead. */
  async function storedInstead(slate, roomSays) {
    if (!Array.isArray(roomSays) || roomSays.length > ROOM_LIMITS.values) return []
    const asked = roomSays.filter((one) => isText(one?.id, 200) && isText(one.path, 100) && CHECKED.test(one.path) && isText(one.value, ROOM_LIMITS.chars) && readable(one.value))
    const stored = new Map((slate.nodes ?? []).map((note) => [note?.options?.id, note]))
    return (await among(slate, asked)).flatMap(({ id, path, value }) => {
      if (!stored.has(id)) return []
      const now = checkedOf(propertiesOf(stored.get(id)))[path] ?? 'null'
      return same(now, value) ? [] : [{ id, path, value: now }]
    })
  }
  return { of, among, storedInstead }
}

function readable(text) { try { JSON.parse(text); return true } catch { return false } }
const same = (a, b) => a === b || JSON.stringify(sorted(JSON.parse(a))) === JSON.stringify(sorted(JSON.parse(b)))

/**
 * A page's patch made before it knew which of the room's values are out of date (`unchecked`, room-check.mjs uncheckedOf): the
 * changes in it that a run had replaced. `without(stored, of)` is the patch (or `of`, a part of it) for the slate as it is stored now, less
 * those the store holds something else for, and `left()` what the last one left out, with the stored values.
 */
export async function uncheckedPatch({ replaced, slate, patch, unchecked }) {
  const typed = new Set(Array.isArray(unchecked?.typed) ? unchecked.typed : [])
  const only = Array.isArray(unchecked?.only) ? new Set(unchecked.only.map((one) => `${one?.[0]} ${one?.[1]}`)) : null
  const values = patch.changed.flatMap(({ id, paths, note }) => {
    const is = checkedOf(propertiesOf(note))
    return [...new Set(paths.filter((path) => CHECKED.test(path)).map(checkedName))].filter((path) => (!only || only.has(`${id} ${path}`)) && !(path === 'options.text' && typed.has(id)))
      .map((path) => ({ id, path, value: is[path] ?? 'null' }))
  })
  const old = await replaced.among(slate, values)
  let left = []
  return {
    left: () => left,
    without(nodes, of = patch) {
      left = []
      if (!old.length) return of
      const stored = new Map((nodes ?? []).map((note) => [note?.options?.id, note]))
      for (const { id, path, value } of old) {
        const now = stored.has(id) ? checkedOf(propertiesOf(stored.get(id)))[path] ?? 'null' : value
        if (!same(now, value)) left.push({ id, path, value: now })
      }
      const out = new Set(left.map((one) => `${one.id} ${one.path}`))
      return { ...of, changed: of.changed.map((one) => ({ ...one, paths: one.paths.filter((path) => !out.has(`${one.id} ${checkedName(path)}`)) })).filter((one) => one.paths.length) }
    },
  }
}
