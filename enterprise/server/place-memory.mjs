// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Agent places, slice 2 (scratchpad/agent-slots/SPEC.md U6, Discoverability): what each person keeps about
// the "Connect X" rows a place shows.
//   hidden   the Connect rows a person hid ("Hide"), per person, on the server: hidden on every device and for
//            the agents acting for them (agents see the entries their person sees); shown again with Show
//            hidden, or Undo right after hiding.
//   resumes  a Connect row's way back: the row asks for a short-lived token bound to the person, the slate and
//            the entry; Integrations hands it back once the agent is connected, and the slate opens straight
//            into that entry's card (no lost context). One use, a quarter of an hour, the same person only.
// Only the token's hash is kept, never the token.
import { createHash, randomBytes } from 'node:crypto'

export const RESUME_MS = 15 * 60 * 1000
export const HIDDEN_MAX = 200
const TOKEN = /^[A-Za-z0-9_-]{32,64}$/
const hashOf = (token) => createHash('sha256').update(token).digest('hex')

export class PlaceMemoryRefused extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
const refuse = (status, code, message) => { throw new PlaceMemoryRefused(status, code, message) }
const EXPIRED = 'That way back to your slate has expired. Open the slate again; what you connected is there.'

/**
 * hidden:  { findOne({ _id }), add(userId, entryId, { max, at }), remove(userId, entryIds | null, { at }) }
 *          one row per person: { _id: userId, entries: [entryId] }; add and remove are ONE atomic update each
 *          (an upsert for the first hide), so two hides at once never lose one or meet on a duplicate key.
 * resumes: { findOne({ _id }), insert(doc), claim(id, from, set) } one row per token:  { _id: hash, userId, shareId, entryId, place, state, expiresAt }
 */
/**
 * The hidden-rows store in memory (tests, and a server without the database wiring): the same contract as the
 * Mongo one in meteor.js; add and remove each change the row with no await in between, so they are atomic here too.
 */
export function hiddenMemoryStore() {
  const rows = []
  const rowOf = (id) => rows.find((row) => row._id === id)
  return {
    rows,
    findOne: async ({ _id }) => rowOf(_id) || null,
    add: async (userId, entryId, { max = HIDDEN_MAX, at = new Date() } = {}) => {
      let row = rowOf(userId)
      if (!row) rows.push(row = { _id: userId, entries: [] })
      row.entries = [...row.entries.filter((id) => id !== entryId), entryId].slice(-max)
      row.updatedAt = at
    },
    remove: async (userId, entryIds, { at = new Date() } = {}) => {
      const row = rowOf(userId)
      if (!row) return
      row.entries = entryIds ? row.entries.filter((id) => !entryIds.includes(id)) : []
      row.updatedAt = at
    },
  }
}

export function createPlaceMemory({ hidden, resumes, now = Date.now, token = () => randomBytes(32).toString('base64url') }) {
  async function hiddenOf(userId) {
    if (typeof userId !== 'string' || !userId) return new Set()
    const row = await hidden.findOne({ _id: userId })
    return new Set(Array.isArray(row?.entries) ? row.entries.filter((id) => typeof id === 'string') : [])
  }
  return {
    hiddenOf,
    /** Hide one Connect row for this person. -> { hidden: true } */
    async hide(userId, entryId) {
      // the newest last, at most HIDDEN_MAX: the oldest hidden row shows again when a person hides past the cap
      await hidden.add(userId, entryId, { max: HIDDEN_MAX, at: new Date(now()) })
      return { hidden: true }
    },
    /** Show again: one entry, every entry of the given ones, or all of them. -> { restored: [entryId] } */
    async restore(userId, { entryIds = null } = {}) {
      const all = await hiddenOf(userId)
      const restored = entryIds ? entryIds.filter((id) => all.has(id)) : [...all]
      if (restored.length) await hidden.remove(userId, entryIds ? restored : null, { at: new Date(now()) })
      return { restored }
    },
    /** A Connect row's way back to this slate and entry. -> { token, expiresAt } */
    async start(userId, { shareId, entryId, place }) {
      const value = token()
      const expiresAt = new Date(now() + RESUME_MS)
      await resumes.insert({ _id: hashOf(value), userId, shareId, entryId, place, state: 'open', createdAt: new Date(now()), expiresAt })
      return { token: value, expiresAt: expiresAt.toISOString() }
    },
    /** Integrations hands the token back: once, by the same person, before it expires. -> { shareId, entryId, place } */
    async take(userId, value) {
      if (typeof value !== 'string' || !TOKEN.test(value)) refuse(400, 'invalid_request', EXPIRED)
      const id = hashOf(value)
      const row = await resumes.findOne({ _id: id })
      // another person's token reads as no token at all: it says nothing about whose it is
      if (!row || row.userId !== userId) refuse(404, 'not_found', EXPIRED)
      if (row.state !== 'open' || new Date(row.expiresAt).getTime() <= now()) refuse(410, 'expired', EXPIRED)
      if (!(await resumes.claim(id, ['open'], { state: 'used', usedAt: new Date(now()) }))) refuse(410, 'expired', EXPIRED)
      return { shareId: row.shareId, entryId: row.entryId, place: row.place }
    },
  }
}
