// The one shape service: generate (AI, metered), the library, the technical shape packs
// (imports/api/common/shape-packs.mjs: free, no key, no account needed to read), and turning what a
// person, the chat or an agent names ("lib:<id>", "pack:<pack>/<key>", a candidate id, a library or
// pack shape name, a built-in name) into the value the operation contract stores. Meteor-free:
// server/shapes/meteor.js supplies the stores, the model request and the meter. The presentation styles use the same service.
import { NODE_KEYS, notePos } from 'slateboxjs/operations'
import { CANDIDATE_TTL_MS, DRAWINGS_PER_HOUR, GENERATION_TTL_MS, ShapeProblem, generateShapes } from './shape-core.mjs'
import { generateDrawings } from './drawing-core.mjs'
import { createDrawingPlaces, createMemoryPlaces } from './drawing-places.mjs'
import { createShapeLibrary } from './shape-library.mjs'
import { prepareShape } from 'slateboxjs/shapes'
import { noteLeast } from '../../imports/api/common/solids/flag.mjs'
import { PACK_IDS, packShape, packShapesNamed, searchPackShapes } from '../../imports/api/common/shape-packs.mjs'
import { VENDOR_PACK_IDS, searchVendorIcons, vendorIcon, vendorIconOut, vendorIconsNamed, vendorPhoto } from '../../imports/api/common/vendor-icons/index.mjs'

/** Every pack shapes.list and shapes.apply know: the outline packs, then the vendor icon packs (AWS, Azure, Google Cloud, Kubernetes). */
export const ALL_PACK_IDS = Object.freeze([...PACK_IDS, ...VENDOR_PACK_IDS])

/** The least a note may be on a side: the limit a plan is checked against, so one made here is never refused. */
const leastSide = () => noteLeast().noteMin ?? NODE_KEYS.height.spec().min

const BUILTIN_DEFAULT = Object.freeze([
  'rectangle', 'roundedrectangle', 'ellipse', 'circle', 'star', 'triangle', 'pentagon', 'hexagon',
  'octagon', 'trapezium', 'parallelogram', 'rarrow', 'larrow', 'diamond', 'stickynote',
])

/**
 * deps: { shapes (collection), generations (collection), places (collection: the hourly limit), request, run, model?, newId, now?, builtins?,
 *         onceGiven? (metering/context.mjs), drawingsPerHour?, icons? (createIconSearch: The Noun Project's icons as shapes) }
 */
export function createShapeService(deps) {
  const now = deps.now || (() => new Date())
  const library = createShapeLibrary({ collection: deps.shapes, newId: deps.newId, now })
  const builtins = deps.builtins || BUILTIN_DEFAULT

  const cache = deps.generations && {
    get: (key) => deps.generations.findOne({ key, createdAt: { $gte: new Date(now().getTime() - GENERATION_TTL_MS) } }, { sort: { createdAt: -1 } }),
    // (made in an ask that may still be stopped: found by its own id at once, and by its words only when that ask was answered)
    put: ({ key, ...doc }) => deps.generations.insertOne(deps.onceGiven?.(() => deps.generations.updateOne({ _id: doc._id }, { $set: { key } })) ? doc : { ...doc, key }),
  }

  // The hourly drawing limit, kept in the store every pod shares, so it holds for every
  // surface (canvas, chat, exec, MCP, HTTP) and across pods.
  const perHour = deps.drawingsPerHour ?? DRAWINGS_PER_HOUR
  const places = deps.places ? createDrawingPlaces({ places: deps.places, perHour, newId: deps.newId, now }) : createMemoryPlaces({ perHour, now })
  const drawDeps = { request: deps.request, run: deps.run, cache, model: deps.model, newId: deps.newId, now, places, allowTries: deps.allowTries === true, spent: deps.spent, requestSpent: deps.requestSpent, spentUp: deps.spentUp, stoppedAtCeiling: deps.stoppedAtCeiling }

  const generationOf = async (principal, candidateId) => (deps.generations && typeof candidateId === 'string'
    ? deps.generations.findOne({
      'candidates.candidateId': candidateId,
      createdAt: { $gte: new Date(now().getTime() - CANDIDATE_TTL_MS) },
      $or: [{ userId: principal.userId }, ...(principal.teamId ? [{ teamId: principal.teamId }] : [])],
    })
    : null)

  // A drawn picture by its candidateId (drawings.create), for as long as it is kept, or one of the person's kept drawings
  // ("lib:<id>", shape-library.mjs), which stay.
  async function drawing(principal, candidateId) {
    if (typeof candidateId === 'string' && candidateId.startsWith('lib:')) {
      const kept = await library.getDrawing(principal, candidateId.slice(4))
      if (!kept) throw new ShapeProblem('not_found', 'That drawing is not in your drawings. drawings.list names them.', 404)
      return { candidateId, ...kept }
    }
    const doc = await generationOf(principal, candidateId)
    const found = doc?.kind === 'drawing' ? doc.candidates.find((c) => c.candidateId === candidateId) : null
    if (!found) throw new ShapeProblem('not_found', 'That drawing is no longer kept. Draw it again with drawings.create.', 404)
    return found
  }

  async function findCandidate(principal, candidateId) {
    const doc = await generationOf(principal, candidateId)
    if (!doc) return null
    if (doc.kind === 'drawing') throw new ShapeProblem('invalid_request', 'That is a drawing, not an outline: drawings.place puts it on a slate.')
    const candidate = doc.candidates.find((c) => c.candidateId === candidateId)
    return candidate ? { candidate, describe: doc.describe, model: doc.model, own: doc.userId === principal.userId } : null
  }

  /**
   * What `shape` names → { builtin: 'ellipse' } | { custom: { name, d, fillRule, ref }, libraryId, shared? }
   * shared: a teammate may have drawn it (it was in the shape library before this call, or they asked for the drawing).
   * A candidate is saved to the person's library when it is used (save: true).
   */
  async function resolve(principal, shape, { save = true } = {}) {
    if (typeof shape !== 'string' || !shape.trim() || shape.length > 120)
      throw new ShapeProblem('invalid_request', 'Name a shape: a built-in name, lib:<id>, pack:<pack>/<key>, a library or pack shape name, or a candidateId.')
    const value = shape.trim()
    const builtin = builtins.find((name) => name.toLowerCase() === value.toLowerCase())
    if (builtin) return { builtin }
    if (value.startsWith('pack:')) {
      // A vendor icon (AWS, Azure, Google Cloud, Kubernetes) is a picture, not an outline: it goes on each note as an
      // icon note of its own (shapePlan), the vendor's art unchanged.
      const icon = vendorIcon(value)
      if (icon) return { picture: icon, libraryId: null, pack: icon.id }
      const entry = packShape(value)
      if (!entry) throw new ShapeProblem('not_found', `There is no pack shape ${value.slice(0, 60)}. shapes.list with a pack names them.`, 404)
      return resolvedPack(entry)
    }
    let doc = null
    if (value.startsWith('lib:')) doc = await library.get(principal, value.slice(4))
    else {
      const found = await findCandidate(principal, value)
      if (found) {
        const { candidate, describe, model, own } = found
        const saved = save
          ? await library.save(principal, { name: candidate.name, d: candidate.d, fillRule: candidate.fillRule, describe, model, source: 'generated' })
          : { id: null, ...candidate }
        return {
          custom: { name: candidate.name, d: candidate.d, fillRule: candidate.fillRule, aspect: candidate.aspect, ...(saved.id ? { ref: { id: saved.id, name: candidate.name } } : {}) },
          libraryId: saved.id,
          ...(!own && { shared: true }),
        }
      }
      // A library name: exact first, then a pack shape of that name, then the newest library
      // shape whose name contains it.
      const { shapes } = await library.list(principal, { q: value, limit: 24 })
      const exact = shapes.find((s) => s.name.toLowerCase() === value.toLowerCase())
      const named = exact ? null : packShapesNamed(value)[0]
      if (named) return resolvedPack(named)
      const icon = exact ? null : vendorIconsNamed(value)[0]
      if (icon) return { picture: icon, libraryId: null, pack: icon.id }
      const pick = exact || shapes[0]
      if (pick) doc = await library.get(principal, pick.id)
    }
    if (!doc)
      throw new ShapeProblem('not_found', `There is no shape called ${value.slice(0, 60)} here. shapes.list names your shapes; shapes.generate draws new ones.`, 404)
    return { custom: { name: doc.name, d: doc.d, fillRule: doc.fillRule, aspect: doc.aspect, ref: { id: doc._id, name: doc.name } }, libraryId: doc._id, shared: true }
  }

  const noun = deps.icons || {
    configured: false,
    search: async () => { throw new ShapeProblem('icons_not_set_up', 'Icon search is not set up on this server. Create a shape with the agent instead.', 503) },
  }
  // Icon search covers the packs: their matches come first, need no key and cost no API call.
  // Without a Noun Project key the packs still answer; with none matching either, the search says
  // it is not set up, as before.
  const icons = {
    configured: noun.configured,
    async search(principal, input = {}) {
      if (!principal?.userId) throw new ShapeProblem('sign_in', 'Sign in to search icons.', 401)
      const words = typeof input.q === 'string' ? input.q.trim() : ''
      const page = Number.isInteger(input.page) ? input.page : 1
      const want = Math.max(1, Math.min(24, Number.isInteger(input.limit) ? input.limit : 12))
      const fromPacks = page === 1 && words && words.length <= 100 ? packMatches(words, want) : []
      // Someone who may not search outside (a student, a guest on a class's slate) has the packs' icons only.
      // So has an agent on a class slate, whoever it works for (unasked: nobody typed these words). typed: the person did.
      const refusal = (input.unasked && deps.unaskedRefusal) || deps.outsideRefusal
      const builtInOnly = (await refusal?.({ userId: principal.userId, shareId: input.shareId, ...(input.unasked && { outside: true, typed: input.typed === true }) })) || null
      if (builtInOnly) return { icons: fromPacks, hasMore: false, cached: false, builtInOnly }
      if (!noun.configured) {
        if (fromPacks.length) return { icons: fromPacks, hasMore: false, cached: false }
        return noun.search(principal, input)
      }
      const found = await noun.search(principal, input)
      if (!fromPacks.length) return found
      return { ...found, icons: [...fromPacks, ...(found.icons ?? [])].slice(0, Math.max(want, fromPacks.length)) }
    },
  }

  return {
    library,
    resolve,
    icons,
    /**
     * The technical shape packs. pack: one pack's id (PACK_IDS); q: words. → { shapes } each with
     * its outline, proportions and text box, and pack and kind.
     */
    packs(input = {}) {
      if (input.pack !== undefined && !ALL_PACK_IDS.includes(input.pack))
        throw new ShapeProblem('invalid_request', `pack is one of ${ALL_PACK_IDS.join(', ')}.`)
      const limit = Math.max(1, Math.min(100, Number.isInteger(input.limit) ? input.limit : 100))
      if (input.pack && VENDOR_PACK_IDS.includes(input.pack)) return { shapes: searchVendorIcons(input.q, { pack: input.pack, limit }).map(vendorIconOut) }
      if (input.pack) return { shapes: searchPackShapes(input.q, { pack: input.pack, limit }).map(packOut) }
      return { shapes: packMatches(input.q, limit) }
    },
    generate: (principal, input) => generateShapes({ principal, ...input }, drawDeps),
    /** Draw full-color pictures from a description, or change one (drawing-core.mjs). */
    draw: (principal, input) => generateDrawings({ principal, ...input }, { ...drawDeps, run: deps.runDrawing ?? deps.run }),
    /**
     * One of several drawings made in a request that is already running and metered (server/design/swap-runs.mjs): each
     * takes a place in the hour of its own, as any drawing does. signal: stops it.
     */
    drawWithin: (principal, input, { signal } = {}) => generateDrawings({ principal, ...input }, { ...drawDeps, run: (fn) => fn(), request: (options, who) => deps.request({ ...options, signal }, who) }),
    drawing,
    /**
     * Keep a drawing that was put on a slate in the person's drawings, so it can be used again on any slate. Never a
     * reason for the placing to fail: a full library says so in `problem`. → { id, problem }
     */
    async keepDrawing(principal, candidateId) {
      try {
        if (String(candidateId).startsWith('lib:')) {
          await library.used(principal, candidateId.slice(4))
          return { id: candidateId, problem: null }
        }
        const doc = await generationOf(principal, candidateId)
        const found = doc?.kind === 'drawing' ? doc.candidates.find((c) => c.candidateId === candidateId) : null
        if (!found) return { id: null, problem: null }
        const kept = await library.saveDrawing(principal, { ...found, describe: doc.describe, model: doc.model })
        return { id: `lib:${kept.id}`, problem: null }
      } catch (error) {
        if (error instanceof ShapeProblem) return { id: null, problem: error.message }
        throw error
      }
    },
    /** Whether this person has a drawing left in the hour, without taking it. */
    roomToDraw: (principal) => drawDeps.places.room(principal.userId),
    /**
     * Find a shape by words, or draw one (count 1) when the library has none. Used by the chat
     * ("make these notes rockets"). → { shape: 'lib:<id>', name, generated }
     */
    async findOrGenerate(principal, describe) {
      const { shapes } = await library.list(principal, { q: describe, limit: 24 })
      const words = String(describe).toLowerCase().trim()
      const singular = words.replace(/(es|s)$/, '')
      const hit = shapes.find((s) => [words, singular].includes(s.name.toLowerCase())) ||
        shapes.find((s) => s.name.toLowerCase().includes(singular))
      if (hit) return { shape: `lib:${hit.id}`, name: hit.name, generated: false }
      const { candidates } = await generateShapes({ principal, describe, count: 1 }, drawDeps)
      const saved = await library.save(principal, { ...candidates[0], describe, source: 'generated' })
      return { shape: `lib:${saved.id}`, name: saved.name, generated: true }
    },
  }
}

// A pack shape, checked by slateboxjs/shapes as any outline a note stores (once per shape).
const preparedPacks = new Map()
function preparedPack(entry) {
  if (!preparedPacks.has(entry.id)) {
    const prepared = prepareShape({ name: entry.name, d: entry.d, fillRule: entry.fillRule })
    if (!prepared.ok) throw new ShapeProblem('invalid_shape', `The pack shape ${entry.id} is not a usable outline.`, 500)
    preparedPacks.set(entry.id, prepared.shape)
  }
  return preparedPacks.get(entry.id)
}

/**
 * Every pack's matches for some words, best first: an outline pack's shapes and the vendor icons
 * (AWS, Azure, Google Cloud, Kubernetes) together, a vendor icon whose name is the words (Storage Accounts, Pod) ahead
 * of an outline that only mentions them. No words: the outline packs, then the vendor icons.
 */
export function packMatches(q, limit = 100) {
  const words = `${q ?? ''}`.trim()
  const outlines = searchPackShapes(words, { limit })
  const icons = searchVendorIcons(words, { limit })
  if (!words) return [...outlines.map(packOut), ...icons.map(vendorIconOut)].slice(0, limit)
  const strong = icons.filter((e) => e.score >= 3)
  const weak = icons.filter((e) => e.score < 3)
  return [...strong.map(vendorIconOut), ...outlines.map(packOut), ...weak.map(vendorIconOut)].slice(0, limit)
}

/** A pack shape as shapes.list and the icon search answer it. */
export function packOut(entry) {
  const shape = preparedPack(entry)
  return {
    id: entry.id,
    name: shape.name,
    d: shape.d,
    fillRule: shape.fillRule,
    aspect: shape.aspect,
    textBox: shape.textBox,
    pack: entry.pack,
    kind: entry.kind,
    ...(entry.rows ? { rows: true } : {}),
    ...(entry.credit ? { credit: { ...entry.credit } } : {}),
  }
}

/** What resolve answers for a pack shape: a custom outline, kept on the note by its name. */
function resolvedPack(entry) {
  const shape = preparedPack(entry)
  return { custom: { name: shape.name, d: shape.d, fillRule: shape.fillRule, aspect: shape.aspect }, libraryId: null, pack: entry.id, rows: Boolean(entry.rows) }
}

/**
 * An update_nodes plan that puts `resolved` on the notes. keepProportions sets each note's height
 * from its width and the shape's proportions.
 */
export function shapePlan(resolved, ids, { nodes = [], keepProportions = true } = {}) {
  if (resolved.picture) return iconPlan(resolved.picture, ids, nodes)
  if (resolved.builtin) {
    return { message: `Changed the shape to ${resolved.builtin}.`, operations: [{ kind: 'update_nodes', target: { ids }, changes: { shape: resolved.builtin } }] }
  }
  const aspect = resolved.custom.aspect
  const operations = []
  // A pack shape with rows (a class, an entity, a table): its words read from the top left, one
  // row a line, as the Mermaid class and ER imports draw them.
  const rows = resolved.rows ? { textXAlign: 'left', textYAlign: 'top' } : {}
  if (keepProportions && aspect > 0) {
    for (const id of ids) {
      const node = nodes.find((n) => n?.options?.id === id)
      const width = Number(node?.options?.width) || 180
      const height = Math.max(leastSide(), Math.min(5000, Math.round(width / Math.min(10, Math.max(0.1, aspect)))))
      operations.push({ kind: 'update_nodes', target: { ids: [id] }, changes: { shape: strip(resolved.custom), height, ...rows } })
    }
  } else {
    operations.push({ kind: 'update_nodes', target: { ids }, changes: { shape: strip(resolved.custom), ...rows } })
  }
  return { message: `Made ${ids.length === 1 ? 'the note' : `${ids.length} notes`} ${resolved.custom.name}.`, operations }
}

const strip = ({ name, d, fillRule, ref }) => ({ name, d, fillRule, ...(ref ? { ref } : {}) })

/**
 * A vendor icon on notes: each note gets the icon as a note of its own (an add_nodes photo: the
 * served file, never redrawn, in its own proportions, so never cropped or stretched) at the top of
 * the note, its words move to the bottom, and the two are grouped so they move as one (a note
 * already in a group keeps its group). The product name stays the note's words, beside its icon.
 */
export function iconPlan(icon, ids, nodes = []) {
  const photo = vendorPhoto(icon)
  const operations = ids.flatMap((id) => {
    const o = nodes.find((n) => n?.options?.id === id)?.options || {}
    const note = { ...notePos(o, 0), width: Number(o.width) || 180, height: Number(o.height) || 110 }
    const box = vendorIconBox(note, icon.aspect)
    const groupId = typeof o.groupId === 'string' && o.groupId ? o.groupId : id
    return [
      { kind: 'update_nodes', target: { ids: [id] }, changes: { textYAlign: 'bottom', groupId } },
      { kind: 'add_nodes', count: 1, photo, x: box.x, y: box.y, width: box.width, height: box.height, style: { borderWidth: 0, groupId } },
    ]
  })
  return { message: `Put the ${icon.name} icon on ${ids.length === 1 ? 'the note' : `${ids.length} notes`}.`, operations }
}

/**
 * Where an icon goes on a note: centred near its top, its longer side 24 to 48 (less of a small
 * note), always in the icon's own proportions (a photo note covers its box, so a box in other
 * proportions would crop the art).
 */
export function vendorIconBox(note, aspect = 1) {
  const a = aspect > 0 ? aspect : 1
  const side = Math.max(24, Math.min(48, note.height * 0.45, note.width * 0.4))
  let width = a >= 1 ? side : side * a
  let height = a >= 1 ? side / a : side
  // (an icon under 20 cannot be made out, however small a note may be)
  const grow = Math.max(1, 20 / Math.min(width, height))
  width = Math.round(width * grow * 10) / 10
  height = Math.round(height * grow * 10) / 10
  return { x: Math.round(note.x + (note.width - width) / 2), y: Math.round(note.y + note.height * 0.12), width, height }
}
