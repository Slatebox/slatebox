// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Agent places, slice 2 (discoverability): what each person keeps about
// the "Connect X" rows a place shows.
//   hidden   the Connect rows a person hid ("Hide"), per person, on the server: hidden on every device and for
//            the agents acting for them (agents see the entries their person sees); shown again with Show
//            hidden, or Undo right after hiding.
//   resumes  a Connect row's way back: the row asks for a short-lived token bound to the person, the slate and
//            the entry; Integrations hands it back once the agent is connected, and the slate opens straight
//            into that entry's card (no lost context). One use, a quarter of an hour, the same person only.
//   handoffs a native entry an agent ran (Save to Canva, Google Docs or Slides: places.run, save_to): a pending
//            card bound to one person and one slate, shown in their Ask Slatebox and on the slate, which only
//            they approve (the approval runs the same person-only action from their click) or decline. It
//            expires; nobody else sees it, and an agent can neither see nor approve it. The agent that asked can
//            hear what became of it (places.result): once the person's save ran, its row keeps the new file's address.
// Only the token's hash is kept, never the token.
import { createHash, randomBytes } from 'node:crypto'
import { PLACE_PENDING_MAX, PLACE_PENDING_MS } from '../common/places.mjs'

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
 * handoffs: { findOne({ _id }), find(query), insert(doc), claim(id, from, set) } one row per pending card:
 *           { _id, userId, shareId, entryId, place, format, by: { kind, tokenId, name }, state, createdAt, expiresAt }
 *           state: waiting -> approved | declined (claimed once); approved, then result: { link } or { error } once its save ran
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

/** How long an answered card is kept, so the agent that asked can hear of it. */
export const ANSWERED_MS = 7 * 24 * 60 * 60 * 1000
// The save runs from the person's click right after they approve: longer than this without an answer, it did not finish.
export const SAVING_MS = 15 * 60 * 1000
const ASKED_MAX = 10
const FILE_LINK = /^https:\/\/[^\s<>"']{4,2000}$/
export const HANDOFF_STATES = Object.freeze(['waiting', 'approved', 'declined'])
const HANDOFF_ID = /^h[A-Za-z0-9_-]{10,40}$/
const GONE = 'That card is no longer waiting. Ask again if you still want it.'

/** A pending card's store in memory (tests, and a server without the database wiring). */
export function handoffMemoryStore() {
  const rows = []
  const matches = (row, query) => Object.entries(query).every(([key, value]) => row[key] === value)
  return {
    rows,
    findOne: async (query) => rows.find((row) => matches(row, query)) || null,
    find: async (query) => rows.filter((row) => matches(row, query)),
    insert: async (doc) => { rows.push({ ...doc }) },
    claim: async (id, from, set) => {
      const row = rows.find((r) => r._id === id && from.includes(r.state))
      if (!row) return false
      Object.assign(row, set)
      return true
    },
  }
}

export function createPlaceMemory({ hidden, resumes, handoffs = handoffMemoryStore(), now = Date.now, token = () => randomBytes(32).toString('base64url') }) {
  const live = (row) => row && row.state === 'waiting' && new Date(row.expiresAt).getTime() > now()
  const pendingRow = (row) => ({ cardId: row._id, shareId: row.shareId, entryId: row.entryId, place: row.place, ...(row.format && { format: row.format }), by: row.by?.name || 'An agent', createdAt: new Date(row.createdAt).toISOString(), expiresAt: new Date(row.expiresAt).toISOString() })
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
    /**
     * A native entry an agent ran, waiting for its person: one per person, slate and entry (the same one again
     * is that card, repeated). -> { cardId, expiresAt, repeated }
     */
    async queue(userId, { shareId, entryId, place, format = null, by = {} }) {
      const waiting = (await handoffs.find({ userId, shareId, entryId, state: 'waiting' })).filter(live)
      if (waiting[0]) {
        // another agent asking for the same save gets the same card, and may hear what became of it too
        const { _id, by: first, alsoAsked = [] } = waiting[0]
        if (by.tokenId && by.tokenId !== first?.tokenId && !alsoAsked.includes(by.tokenId)) await handoffs.claim(_id, ['waiting'], { alsoAsked: [...alsoAsked, by.tokenId].slice(-ASKED_MAX) })
        return { ...pendingRow(waiting[0]), repeated: true }
      }
      const open = (await handoffs.find({ userId, state: 'waiting' })).filter(live)
      if (open.length >= PLACE_PENDING_MAX) refuse(429, 'too_many', 'Too many cards are waiting for this person already. They approve or decline those first.')
      const row = {
        _id: 'h' + token().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24),
        userId, shareId, entryId, place,
        ...(format && { format }),
        by: { kind: by.kind || 'agent', ...(by.tokenId && { tokenId: by.tokenId }), name: String(by.name || 'An agent').slice(0, 60) },
        state: 'waiting',
        createdAt: new Date(now()),
        expiresAt: new Date(now() + PLACE_PENDING_MS),
      }
      await handoffs.insert(row)
      return { ...pendingRow(row), repeated: false }
    },
    /** The cards waiting for this person (on one slate, or all of theirs), oldest first. */
    async pendingOf(userId, { shareId = null } = {}) {
      if (typeof userId !== 'string' || !userId) return []
      const rows = (await handoffs.find({ userId, state: 'waiting', ...(shareId && { shareId }) })).filter(live)
      return rows.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).map(pendingRow)
    },
    /** Approve or decline one, once, by its own person before it expires. -> the pending row */
    async settle(userId, cardId, outcome) {
      if (!['approved', 'declined'].includes(outcome)) refuse(400, 'invalid_request', 'Approve or decline it.')
      if (typeof cardId !== 'string' || !HANDOFF_ID.test(cardId)) refuse(404, 'not_found', GONE)
      const row = await handoffs.findOne({ _id: cardId })
      // another person's card reads as no card at all: it says nothing about whose it is
      if (!row || row.userId !== userId) refuse(404, 'not_found', GONE)
      if (!live(row)) refuse(410, 'expired', GONE)
      if (!(await handoffs.claim(cardId, ['waiting'], { state: outcome, settledAt: new Date(now()), expiresAt: new Date(now() + ANSWERED_MS) }))) refuse(410, 'expired', GONE)
      return pendingRow(row)
    },
    /**
     * A save this person ran from one of these entries (their click, right after they approved): its card, the newest
     * they approved that has no file yet, keeps where the file is, or why it was not made. A save nobody's card asked
     * for changes nothing. -> whether a card was told
     */
    async saved(userId, { shareId, entryIds, link = null, error = null }) {
      const at = now()
      const row = (await handoffs.find({ userId, shareId, state: 'approved' }))
        .filter((r) => entryIds.includes(r.entryId) && !r.result?.made && at - new Date(r.settledAt).getTime() < SAVING_MS)
        .sort((a, b) => new Date(b.settledAt) - new Date(a.settledAt))[0]
      if (!row) return false
      const result = error ? { made: false, error: String(error).slice(0, 300) } : { made: true, link: typeof link === 'string' && FILE_LINK.test(link) ? link : null }
      return handoffs.claim(row._id, ['approved'], { result, expiresAt: new Date(at + ANSWERED_MS) })
    },
    /**
     * What became of a card, for its person, or for the one agent (tokenId) that asked for it; null for anybody else,
     * as for no card at all. -> { cardId, shareId, entryId, state, link?, error? }
     */
    async resultOf(userId, cardId, { tokenId = null } = {}) {
      if (typeof cardId !== 'string' || !HANDOFF_ID.test(cardId)) return null
      const row = await handoffs.findOne({ _id: cardId })
      if (!row || row.userId !== userId || (tokenId && row.by?.tokenId !== tokenId && !row.alsoAsked?.includes(tokenId))) return null
      const said = (state, more = {}) => ({ cardId, shareId: row.shareId, entryId: row.entryId, state, ...more })
      if (row.state === 'waiting') return said(live(row) ? 'waiting' : 'ended')
      if (row.state === 'declined') return said('declined')
      if (row.result?.made) return said('done', row.result.link ? { link: row.result.link } : {})
      if (row.result) return said('failed', { error: row.result.error })
      return now() - new Date(row.settledAt).getTime() < SAVING_MS ? said('waiting', { saving: true }) : said('failed')
    },
  }
}
