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
 * hidden:  { findOne({ _id }), insert(doc), update(id, set) }      one row per person: { _id: userId, entries: [entryId] }
 * resumes: { findOne({ _id }), insert(doc), claim(id, from, set) } one row per token:  { _id: hash, userId, shareId, entryId, place, state, expiresAt }
 */
export function createPlaceMemory({ hidden, resumes, now = Date.now, token = () => randomBytes(32).toString('base64url') }) {
  async function hiddenOf(userId) {
    if (typeof userId !== 'string' || !userId) return new Set()
    const row = await hidden.findOne({ _id: userId })
    return new Set(Array.isArray(row?.entries) ? row.entries.filter((id) => typeof id === 'string') : [])
  }
  async function save(userId, entries) {
    const list = [...entries].slice(-HIDDEN_MAX)
    const row = await hidden.findOne({ _id: userId })
    if (row) await hidden.update(userId, { entries: list, updatedAt: new Date(now()) })
    else await hidden.insert({ _id: userId, entries: list, updatedAt: new Date(now()) })
    return list
  }
  return {
    hiddenOf,
    /** Hide one Connect row for this person. -> { hidden: true } */
    async hide(userId, entryId) {
      const all = await hiddenOf(userId)
      all.delete(entryId)
      all.add(entryId)
      await save(userId, all)
      return { hidden: true }
    },
    /** Show again: one entry, every entry of the given ones, or all of them. -> { restored: [entryId] } */
    async restore(userId, { entryIds = null } = {}) {
      const all = await hiddenOf(userId)
      const restored = entryIds ? entryIds.filter((id) => all.has(id)) : [...all]
      for (const id of restored) all.delete(id)
      if (restored.length) await save(userId, all)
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
