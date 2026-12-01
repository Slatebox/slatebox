// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// (This file is MIT. The vendor icons it puts on notes are not: see vendor-icons/info.mjs and /credits.)
//
// An architecture the agent draws looks like one, whatever the model wrote: a note that names a
// cloud service ("Lambda", "Amazon S3", "Cosmos DB") gets its role's shape and colors (roles.mjs:
// a function a pentagon, a database a cylinder, object storage a bucket) and the vendor's own icon
// (vendor-icons: AWS, Azure, Google Cloud), and in a drawing that is an architecture, the other
// parts it can name ("Users", "Redis", "Worker") get their role's shape and Noun Project icon. Never
// plain rectangles.
//
// Deterministic and plain data: dressPlan restyles a canvas plan's new notes before it is checked,
// and iconOperations adds each dressed note's icon on top of it once the notes' places are known
// (the caller applies the plan to a copy of the slate to learn them), grouped with its note so the
// two move as one. The in-app conversation's plans (server/actions/slate-operations.mjs, for the
// session's model plans) go through both, on the direct path and the agent's path alike.
import { iconBox, ROLE_LOOKS, roleIcon, roleOf, roleShape } from './architecture/roles.mjs'
import { VENDOR_SERVICES } from './vendor-icons/services.mjs'
import { vendorIcon, vendorPhoto } from './vendor-icons/index.mjs'
import { creditLegend, creditOperations } from './vendor-icons/legend.mjs'

const DEFAULT_FONT = 20
const fold = (text) => `${text ?? ''}`.toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim()

// Names that say a kind of thing more than one vendor's product: they pick a vendor icon only in a
// drawing already known to be that vendor's, and never make a drawing an architecture on their own.
const GENERIC = new Set(['vm', 'virtual machine', 'web app', 'load balancer', 'postgresql', 'sql database', 'sql server', 'storage account', 'kubernetes service', 'container instances', 'function app', 'container apps'])

// A provider a request names: "an AWS architecture", "on Azure", "in Google Cloud".
const PROVIDER_WORDS = [
  ['aws', /\b(aws|amazon web services|amazon)\b/i],
  ['azure', /\b(azure|microsoft cloud)\b/i],
  ['gcp', /\b(gcp|google cloud|google cloud platform)\b/i],
]
/** The cloud provider some words name (aws, azure or gcp), or null when they name none or several. */
export function providerNamed(text) {
  const found = PROVIDER_WORDS.filter(([, re]) => re.test(`${text ?? ''}`)).map(([id]) => id)
  return found.length === 1 ? found[0] : null
}

// A request that asks for an architecture (its notes then get role looks even with no vendor named).
const ARCHITECTURE_REQUEST = /\b(architecture|infrastructure|infra|system design|cloud|serverless|microservices?|deployment diagram|aws|azure|gcp|google cloud|kubernetes|k8s)\b/i

/**
 * The cloud service a note's words name, or null: { service, generic }. Whole words only; a longer
 * name wins ("Azure Load Balancer" over "load balancer"); a generic name only for the drawing's
 * own provider.
 */
export function cloudServiceOf(label, provider = null) {
  const words = ` ${fold(label)} `
  if (!words.trim()) return null
  const matches = []
  for (const [order, s] of VENDOR_SERVICES.entries()) {
    let best = null
    for (const w of [s.name, ...s.words]) {
      const f = fold(w)
      if (f && words.includes(` ${f} `) && (!best || f.length > best.length)) best = f
    }
    if (best) matches.push({ service: s, word: best, generic: GENERIC.has(best), order })
  }
  const branded = matches.filter((m) => !m.generic)
  const pool = branded.length ? branded : matches.filter((m) => provider && m.service.provider === provider)
  if (!pool.length) return null
  pool.sort((a, b) => (b.service.provider === provider) - (a.service.provider === provider) || b.word.length - a.word.length || a.order - b.order)
  return { service: pool[0].service, generic: pool[0].generic }
}

const ACTOR = /^\s*(the\s+)?(end\s+)?(users?|customers?|people|visitors?|shoppers?|clients?|members?)\s*$/i
const SERVICE_WORDS = /\b(api|apis|backend|bff|server|svc|service|services|microservices?|grpc|rest|graphql)\b/i

/** The architecture role a note's words name with no vendor ("Users", "Redis", "Worker"), or null. */
export function roleOfLabel(label) {
  const text = `${label ?? ''}`.split('\n')[0]
  if (!text.trim()) return null
  if (ACTOR.test(text)) return 'actor'
  const role = roleOf({ name: text })
  if (role !== 'service') return ROLE_LOOKS[role] ? role : null
  return SERVICE_WORDS.test(text) ? 'service' : null
}

// The new notes a plan adds one at a time with words: the notes this dresses.
const PLAIN_SHAPES = new Set([undefined, null, '', 'rectangle', 'roundedrectangle'])
const dressable = (op) =>
  op?.kind === 'add_nodes' && Number(op.count ?? 1) === 1 && Array.isArray(op.ids) && op.ids.length === 1 &&
  typeof op.ids[0] === 'string' && typeof op.text === 'string' && op.text.trim() &&
  op.photo === undefined && op.media === undefined && op.ink === undefined && op.preset === undefined &&
  PLAIN_SHAPES.has(typeof op.shape === 'string' ? op.shape.toLowerCase() : op.shape)

/**
 * A canvas plan with its architecture notes dressed. request: what the person asked for. → { plan,
 * dressed: [{ id, role, vendor (an icon id or null), fontSize }], provider }. The plan is returned
 * unchanged (the same object) when it is not an architecture: at least two notes naming a cloud
 * service, or one in a request that asks for an architecture or names a provider; or, with no
 * service named, a request that asks for an architecture and two notes whose role it can read.
 */
export function dressPlan(plan, { request = '' } = {}) {
  const ops = Array.isArray(plan?.operations) ? plan.operations : []
  const notes = ops.filter(dressable)
  if (!notes.length) return { plan, dressed: [], provider: null }
  const asked = ARCHITECTURE_REQUEST.test(`${request ?? ''}`)
  // The drawing's provider: the request's, else the one most of its named services are.
  const counts = new Map()
  for (const op of notes) {
    const hit = cloudServiceOf(op.text)
    if (hit && !hit.generic) counts.set(hit.service.provider, (counts.get(hit.service.provider) || 0) + 1)
  }
  const provider = providerNamed(request) || [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null
  const looks = new Map()
  let services = 0
  for (const op of notes) {
    const hit = cloudServiceOf(op.text, provider)
    if (hit) {
      services += 1
      const icon = hit.service.icon && vendorIcon(hit.service.icon)
      looks.set(op, { role: hit.service.role, vendor: icon || null })
      continue
    }
    const role = roleOfLabel(op.text)
    if (role) looks.set(op, { role, vendor: null })
  }
  const architecture = services >= 2 || (services >= 1 && (asked || providerNamed(request))) || (asked && looks.size >= 2)
  if (!architecture) return { plan, dressed: [], provider }
  const dressed = []
  const operations = ops.map((op) => {
    const look = looks.get(op)
    if (!look) return op
    const role = ROLE_LOOKS[look.role] ? look.role : 'service'
    const own = ROLE_LOOKS[role]
    const id = op.ids[0]
    const hasIcon = Boolean(look.vendor || roleIcon(role))
    const style = {
      ...(op.style || {}),
      ...own.colors,
      borderWidth: 2,
      ...(own.dashed && { borderStyle: 'dashed' }),
      ...(hasIcon && { textYAlign: 'bottom', groupId: id }),
    }
    // A note with no size of its own takes its role's (an icon above its words).
    const sized = op.width === undefined && op.height === undefined ? { width: own.size.width, height: own.size.height } : {}
    dressed.push({ id, role, vendor: look.vendor?.id ?? null, fontSize: Number(style.fontSize) || DEFAULT_FONT })
    return { ...op, shape: roleShape(role), ...sized, style }
  })
  return { plan: { ...plan, operations }, dressed, provider }
}

const MIN_ICON = 20
function wordsHeight(text, width, fontSize) {
  const perLine = Math.max(4, Math.floor((width - 16) / (fontSize * 0.55)))
  const lines = String(text || '').split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0)
  return lines * fontSize * 1.2 + 6
}

/**
 * Where a role's icon goes on a note, clear of its words at the bottom: the role's own place and
 * size, else smaller in the room above the words; null when no icon of at least 20 fits.
 */
export function iconPlace(role, note, text, aspect = 1, fontSize = DEFAULT_FONT) {
  if (!note || !(note.width > 0) || !(note.height > 0)) return null
  const top = note.y + note.height - wordsHeight(text, note.width, fontSize) - 2
  const spot = iconBox(role, note, aspect)
  if (spot.y >= note.y && spot.y + spot.height <= top) return spot
  const room = Math.min(top - (note.y + 6), Math.max(spot.width, spot.height))
  if (room < MIN_ICON) return null
  const width = Math.round(aspect >= 1 ? room : room * aspect)
  const height = Math.round(aspect >= 1 ? room / aspect : room)
  if (width < MIN_ICON / 2 || height < MIN_ICON / 2) return null
  const at = (ROLE_LOOKS[role] || ROLE_LOOKS.service).iconAt || { x: 0.5 }
  return { x: Math.round(note.x + note.width * at.x - width / 2), y: Math.round(note.y + 6 + (top - note.y - 6 - height) / 2), width, height }
}

/** A dressed note's icon note id (within the engine's 64 characters). */
export const iconIdFor = (id) => `${id.slice(0, 59)}-icon`

/**
 * The operations that put each dressed note's icon on it: a vendor icon as a photo note (the
 * vendor's picture, unchanged, no fill or border of ours), a role icon as its Noun Project outline
 * in the role's border color; each in its note's group. notes: id → { x, y, width, height, text }
 * where the plan puts them. room: how many operations may still be added. → { operations, packs }
 * (packs: the vendor icon sets shown, for the slate's icon credit legend).
 */
export function iconOperations(dressed, notes, { room = Infinity } = {}) {
  const operations = []
  const packs = new Set()
  for (const d of dressed) {
    if (operations.length >= room) break
    const note = notes.get(d.id)
    if (!note || notes.has(iconIdFor(d.id))) continue
    const vendor = d.vendor ? vendorIcon(d.vendor) : null
    const outline = vendor ? null : roleIcon(d.role)
    if (!vendor && !outline) continue
    const spot = iconPlace(d.role, note, note.text, vendor ? vendor.aspect : outline.aspect, d.fontSize)
    if (!spot) continue
    const at = { x: spot.x, y: spot.y, width: spot.width, height: spot.height }
    if (vendor) {
      packs.add(vendor.pack)
      operations.push({ kind: 'add_nodes', count: 1, ids: [iconIdFor(d.id)], photo: vendorPhoto(vendor), ...at, style: { borderWidth: 0, groupId: d.id } })
    } else {
      const color = ROLE_LOOKS[d.role].colors.borderColor
      operations.push({
        kind: 'add_nodes', count: 1, ids: [iconIdFor(d.id)], text: '',
        shape: { name: outline.name, d: outline.d, fillRule: outline.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' },
        ...at, style: { backgroundColor: color, borderColor: color, borderWidth: 0, groupId: d.id },
      })
    }
  }
  return { operations, packs: [...packs] }
}

/**
 * A model's canvas plan as an architecture: its notes dressed (dressPlan), their icons on top once
 * their places are known, and the slate's icon credit legend (vendor-icons/legend.mjs: made once,
 * brought up to date, never made again once a person deleted it). apply(plan) → the slate's notes
 * after the plan (the engine's applier on a copy; throws when the plan is refused, and then the
 * dressed plan goes on without icons to be refused or saved as written). record: the slate's
 * legend record; credits: false where nothing keeps that record (no legend then). limit: the most
 * operations a plan may hold. → { plan, record } (record: what to
 * keep once saved, or null when the legend is unchanged). A plan that is not an architecture comes
 * back as it was.
 */
export function architecturePlan(plan, { request = '', nodes = [], apply, record = null, credits = true, limit = 50 } = {}) {
  const { plan: dressed, dressed: notes } = dressPlan(plan, { request })
  if (!notes.length) return { plan, record: null }
  let after = null
  try {
    after = apply(dressed)
  } catch {
    return { plan: dressed, record: null }
  }
  const places = new Map()
  for (const node of after || []) {
    const o = node?.options || {}
    if (typeof o.id === 'string') places.set(o.id, { x: Number(o.xPos) || 0, y: Number(o.yPos) || 0, width: Number(o.width) || 0, height: Number(o.height) || 0, text: String(o.text ?? '') })
  }
  // One operation is kept back for the legend.
  const { operations, packs } = iconOperations(notes, places, { room: Math.max(0, limit - dressed.operations.length - 1) })
  const legend = credits && packs.length
    ? creditLegend({ nodes: [...nodes, ...[...places.values()].map((p) => ({ x: p.x, y: p.y, width: p.width, height: p.height }))], record, add: packs })
    : null
  const legendOps = legend ? creditOperations(legend) : []
  return {
    plan: { ...dressed, operations: [...dressed.operations, ...operations, ...legendOps] },
    record: legend && legend.kind !== 'none' ? legend.record : null,
  }
}
