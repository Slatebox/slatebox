// The shape library: shapes a person keeps (private) or shares with their team. Pure over a
// Mongo-like collection (findOne, find().sort().limit().toArray(), insertOne, updateOne,
// deleteOne, countDocuments) so it runs without Meteor. Every path is validated and normalised
// by slateboxjs/shapes on the way in; notes keep their own copy, so removing a shape never
// changes a slate.
import { createHash } from 'node:crypto'
import { cleanShapeName, prepareShape } from 'slateboxjs/shapes'
import { sanitizeArtwork } from 'slateboxjs/operations'
import { ShapeProblem, cleanDescribe } from './shape-core.mjs'
import { searchFold, wordsPattern } from '../../imports/api/common/search-fold.mjs'

export const LIMITS = Object.freeze({ perPerson: 500, perTeam: 2000, list: 100, withPaths: 24 })
const VISIBILITY = ['private', 'team']
const SOURCES = ['generated', 'drawn', 'imported']
const ID = /^[A-Za-z0-9_-]{1,64}$/
const CREDIT_URL = /^https:\/\/([a-z0-9-]+\.)*thenounproject\.com(\/[^\s"<>]*)?$/i

// The credit an icon from The Noun Project carries ("<icon> by <creator> from Noun Project" and a
// link to the icon there), kept with the shape; anything else is dropped.
export function cleanCredit(credit) {
  if (!credit || typeof credit !== 'object') return null
  const text = String(credit.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!text) return null
  const url = typeof credit.url === 'string' && credit.url.length <= 300 && CREDIT_URL.test(credit.url) ? credit.url : null
  return { text, url }
}


// A person's own; notTeams: for a token of theirs, without those of their other teams (teams/own-team.mjs leftOut).
const ownOf = (principal) => ({ ownerId: principal.userId, ...(principal.notTeams?.length && { teamId: { $nin: principal.notTeams } }) })

// What a person may read: their own shapes, and their team's shared ones.
export function visibleTo(principal) {
  const or = [ownOf(principal)]
  if (principal.teamId) or.push({ teamId: principal.teamId, visibility: 'team' })
  return { $or: or }
}

export function publicShape(doc, { withPath = true } = {}) {
  return {
    id: doc._id,
    name: doc.name,
    aspect: doc.aspect,
    fillRule: doc.fillRule,
    textBox: doc.textBox ?? null,
    visibility: doc.visibility,
    credit: doc.credit ?? undefined,
    mine: undefined,
    ...(withPath ? { d: doc.d } : {}),
    describe: doc.describe ?? undefined,
    uses: doc.uses ?? 0,
    usedAt: doc.usedAt ?? null,
  }
}

// A kept drawing is a row of the same library, told apart by its kind; an outline has none.
const DRAWING = 'drawing'
const OUTLINES = { kind: null }
const DRAWINGS = { kind: DRAWING, removedAt: null }

/** A kept drawing, as drawings.list answers it. withSvg: the picture too. */
export function publicDrawing(doc, principal, { withSvg = true } = {}) {
  return {
    id: `lib:${doc._id}`, title: doc.name, describe: doc.describe ?? undefined, art: doc.art ?? undefined,
    width: doc.width, height: doc.height, viewBox: doc.viewBox, visibility: doc.visibility, mine: doc.ownerId === principal.userId, usedAt: doc.usedAt ?? null,
    ...(withSvg && { svg: doc.svg, tokens: doc.tokens ?? {}, fit: doc.fit, ...(doc.parts && { parts: doc.parts }) }),
  }
}

const shown = (doc, principal, options) => ({ ...publicShape(doc, options), mine: doc.ownerId === principal.userId })

export function createShapeLibrary({ collection, newId, now = () => new Date() }) {
  async function row(principal, id, kind) {
    if (typeof id !== 'string' || !ID.test(id)) return null
    return collection.findOne({ $and: [{ _id: id }, visibleTo(principal), kind] })
  }
  const get = (principal, id) => row(principal, id, OUTLINES)
  // what can be renamed, shared and removed: a drawing as well as an outline
  const either = async (principal, id) => (await get(principal, id)) ?? row(principal, id, DRAWINGS)

  // The one this person may remove, or the refusal.
  async function removable(principal, id) {
    const doc = await either(principal, id)
    if (!doc) throw new ShapeProblem('not_found', 'That shape is not in your library.', 404)
    const admin = doc.visibility === 'team' && principal.teamAdmin && principal.teamId === doc.teamId
    if (doc.ownerId !== principal.userId && !admin)
      throw new ShapeProblem('forbidden', 'Only the person who saved a shape, or a team admin, can remove it.', 403)
    return doc
  }

  // The room left for one more, for the person and, when it is shared, their team.
  async function holdToRoom(principal, visibility, what) {
    if ((await collection.countDocuments({ ownerId: principal.userId, removedAt: null })) >= LIMITS.perPerson)
      throw new ShapeProblem('limit', `You have ${LIMITS.perPerson} shapes${what === 'drawings' ? ' and drawings' : ''}: remove some to keep more.`, 409)
    if (visibility === 'team' && (await collection.countDocuments({ teamId: principal.teamId, visibility: 'team', removedAt: null })) >= LIMITS.perTeam)
      throw new ShapeProblem('limit', `Your team has ${LIMITS.perTeam} shapes: remove some to share more.`, 409)
  }

  return {
    get,

    async getDrawing(principal, id) {
      const doc = await row(principal, id, DRAWINGS)
      return doc && { title: doc.name, svg: doc.svg, width: doc.width, height: doc.height, viewBox: doc.viewBox, tokens: doc.tokens ?? {}, fit: doc.fit, ...(doc.art && { kind: doc.art }), ...(doc.parts && { parts: doc.parts }) }
    },

    // The person's drawings and their team's shared ones, the last used first; q: words of its name or of what was asked for.
    // removed: those taken out in the last 30 days instead, the person's own.
    async listDrawings(principal, { q, limit = 24, removed = false } = {}) {
      const most = Math.max(1, Math.min(LIMITS.list, Number.isInteger(limit) ? limit : 24))
      const parts = removed ? [{ ...ownOf(principal), kind: DRAWING, removedAt: { $gte: new Date(0) } }] : [visibleTo(principal), DRAWINGS]
      // every word, wherever it stands, singular or plural: "foxes" finds "a sleeping fox"
      for (const word of (typeof q === 'string' ? searchFold(q).match(/[\p{L}\p{N}]+/gu) ?? [] : []).filter((w) => !['a', 'an', 'the', 'my', 'our', 'of', 'with'].includes(w)).slice(0, 8))
        parts.push({ words: wordsPattern(word.length > 4 ? word.replace(/(?:es|s)$/, '') : word) })
      const docs = await collection.find({ $and: parts }).sort({ usedAt: -1, createdAt: -1 }).limit(most).toArray()
      return { drawings: docs.map((doc) => publicDrawing(doc, principal)) }
    },

    // Keep a drawing. The same picture kept again is the same row.
    async saveDrawing(principal, { title, describe, svg, width, height, tokens, fit, kind, parts, model }) {
      if (!principal?.userId || principal.isAnonymous) throw new ShapeProblem('sign_in', 'Sign in to keep drawings.', 401)
      const safe = sanitizeArtwork(svg)
      if (!safe.ok) throw new ShapeProblem('invalid_request', 'That drawing cannot be kept.')
      const hash = createHash('sha256').update(safe.svg).digest('hex')
      const existing = await collection.findOne({ ownerId: principal.userId, hash })
      if (existing) {
        if (existing.removedAt) await holdToRoom(principal, 'private', 'drawings')
        await collection.updateOne({ _id: existing._id }, { $set: { usedAt: now(), removedAt: null } })
        return { id: existing._id }
      }
      await holdToRoom(principal, 'private', 'drawings')
      const at = now()
      const name = cleanShapeName(String(title ?? '').slice(0, 60)) || 'Drawing'
      const asked = String(describe ?? '').replace(/\s+/g, ' ').trim().slice(0, 600)
      const doc = {
        _id: newId(), kind: DRAWING, name, describe: asked || null, words: `${name} ${asked} ${kind ?? ''}`.toLowerCase().trim(), art: kind ?? null,
        svg: safe.svg, hash, viewBox: safe.viewBox, width, height, tokens: tokens ?? {}, fit: fit ?? 'meet', ...(parts && { parts }),
        ownerId: principal.userId, teamId: principal.teamId ?? null, visibility: 'private', source: 'generated',
        model: typeof model === 'string' ? model.slice(0, 120) : null, createdAt: at, usedAt: at, uses: 1,
      }
      await collection.insertOne(doc)
      return { id: doc._id }
    },

    // → { shapes: [...] } newest-used first. scope: mine | team | all. q matches the name.
    async list(principal, { q, scope = 'all', limit = 48 } = {}) {
      const max = Math.max(1, Math.min(LIMITS.list, Number.isInteger(limit) ? limit : 48))
      const parts = [visibleTo(principal), OUTLINES]
      if (scope === 'mine') parts.push({ ownerId: principal.userId })
      if (scope === 'team') parts.push({ visibility: 'team', teamId: principal.teamId ?? '__none__' })
      if (typeof q === 'string' && q.trim()) parts.push({ name: wordsPattern(q.trim().slice(0, 60)) })
      const docs = await collection.find({ $and: parts }).sort({ usedAt: -1, createdAt: -1 }).limit(max).toArray()
      const withPath = max <= LIMITS.withPaths || docs.length <= LIMITS.withPaths
      return { shapes: docs.map((doc) => shown(doc, principal, { withPath })) }
    },

    // Save a shape (validated) for the person, private unless shared with the team.
    async save(principal, input) {
      if (!principal?.userId || principal.isAnonymous) throw new ShapeProblem('sign_in', 'Sign in to keep shapes.', 401)
      const visibility = input.visibility ?? 'private'
      if (!VISIBILITY.includes(visibility)) throw new ShapeProblem('invalid_request', 'visibility must be private or team.')
      if (visibility === 'team' && !principal.teamId) throw new ShapeProblem('no_team', 'Join a team to share shapes with it.', 409)
      const prepared = prepareShape({ name: input.name, d: input.d, fillRule: input.fillRule })
      if (!prepared.ok) throw new ShapeProblem(prepared.code, prepared.message, 422)
      // The same outline saved again is the same library entry.
      const existing = await collection.findOne({ ownerId: principal.userId, d: prepared.shape.d })
      if (existing) {
        await collection.updateOne({ _id: existing._id }, { $set: { usedAt: now() } })
        return shown({ ...existing, usedAt: now() }, principal)
      }
      await holdToRoom(principal, visibility)
      const at = now()
      const doc = {
        _id: newId(),
        name: prepared.shape.name,
        describe: cleanDescribe(input.describe ?? '') ?? null,
        d: prepared.shape.d,
        fillRule: prepared.shape.fillRule,
        aspect: prepared.shape.aspect,
        textBox: prepared.shape.textBox,
        ownerId: principal.userId,
        teamId: principal.teamId ?? null,
        visibility,
        source: SOURCES.includes(input.source) ? input.source : 'generated',
        model: typeof input.model === 'string' ? input.model.slice(0, 120) : null,
        ...(cleanCredit(input.credit) ? { credit: cleanCredit(input.credit) } : {}),
        createdAt: at,
        usedAt: at,
        uses: 0,
      }
      await collection.insertOne(doc)
      return shown(doc, principal)
    },

    // Rename, or share with / unshare from the team; restore: a drawing removed in the last 30 days is back. Owner only.
    async update(principal, id, { name, visibility, restore = false } = {}) {
      const removed = restore ? await collection.findOne({ _id: id, ...ownOf(principal), kind: DRAWING }) : null
      const doc = removed ?? await either(principal, id)
      if (!doc) throw new ShapeProblem('not_found', 'That shape is not in your library.', 404)
      if (doc.ownerId !== principal.userId) throw new ShapeProblem('forbidden', 'Only the person who saved a shape can change it.', 403)
      const set = {}
      if (removed?.removedAt) {
        await holdToRoom(principal, removed.visibility, 'drawings')
        set.removedAt = null
      }
      if (name !== undefined) {
        const clean = cleanShapeName(name)
        if (!clean) throw new ShapeProblem('invalid_request', 'A shape name is 1 to 60 characters.')
        set.name = clean
        if (doc.kind === DRAWING) set.words = `${clean} ${doc.describe ?? ''} ${doc.art ?? ''}`.toLowerCase().trim()
      }
      if (visibility !== undefined) {
        if (!VISIBILITY.includes(visibility)) throw new ShapeProblem('invalid_request', 'visibility must be private or team.')
        if (visibility === 'team' && !principal.teamId) throw new ShapeProblem('no_team', 'Join a team to share shapes with it.', 409)
        set.visibility = visibility
        set.teamId = visibility === 'team' ? principal.teamId : doc.teamId ?? null
      }
      if (Object.keys(set).length) await collection.updateOne({ _id: doc._id }, { $set: set })
      return doc.kind === DRAWING ? publicDrawing({ ...doc, ...set }, principal) : shown({ ...doc, ...set }, principal)
    },

    removable,

    // The owner, or a team admin for a team shape. → the removed shape (for an undo).
    async remove(principal, id) {
      const doc = await removable(principal, id)
      // a drawing is put away first, so that it can be brought back; the collection's own index lets it go after 30 days
      if (doc.kind === DRAWING) await collection.updateOne({ _id: doc._id }, { $set: { removedAt: now() } })
      else await collection.deleteOne({ _id: doc._id })
      return doc.kind === DRAWING ? publicDrawing(doc, principal) : shown(doc, principal)
    },

    // A shape was put on notes: newest-used first next time.
    async used(principal, id, count = 1) {
      if (typeof id !== 'string' || !ID.test(id)) return
      await collection.updateOne({ $and: [{ _id: id }, visibleTo(principal)] }, { $set: { usedAt: now() }, $inc: { uses: count } })
    },
  }
}
