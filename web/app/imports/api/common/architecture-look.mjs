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
import { ROLE_LOOKS, roleIcon, roleOf, roleShape } from './architecture/roles.mjs'
import { fixedWidth, iconSpot, noteRoom, wordsOffset } from './architecture/geometry.mjs'
import { VENDOR_SERVICES } from './vendor-icons/services.mjs'
import { vendorIcon, vendorPhoto } from './vendor-icons/index.mjs'
import { CREDIT_NOTE_ID, creditLegend, creditOperations } from './vendor-icons/legend.mjs'

const DEFAULT_FONT = 20
const fold = (text) => `${text ?? ''}`.toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim()

// Names that say a kind of thing more than one vendor's product, or an everyday word (glue): they pick a vendor icon only in a
// drawing already known to be that vendor's, and never make a drawing an architecture on their own.
const GENERIC = new Set(['vm', 'virtual machine', 'web app', 'load balancer', 'postgresql', 'sql database', 'sql server', 'storage account', 'kubernetes service', 'container instances', 'function app', 'container apps',
  'glue', 'athena', 'neptune', 'amplify', 'waf', 'kms', 'ses', 'bedrock', 'dataflow', 'container registry', 'secret manager', 'databricks'])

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

// Plain names of technical parts, whole, in English, German and Spanish: what people write when they draw their own setup.
const NAMED_PARTS = new Map(Object.entries({
  frontend: 'browser|web browser|website|web page|web app|web client|storefront|webseite|webshop|navegador|sitio web|página web',
  mobile: 'phone|phones|mobile app|smartphone|handy|móvil|teléfono',
  server: 'server|web server|webserver|app server|application server|home server|nas|anwendungsserver|servidor|servidor web',
  gateway: 'router|firewall|load balancer|reverse proxy|wifi router|access point|modem|lastverteiler|enrutador|balanceador de carga',
  database: 'database|db|datenbank|base de datos|bd|data store|datenspeicher',
  cache: 'cache|zwischenspeicher|caché',
  queue: 'queue|message queue|job queue|warteschlange|cola|cola de mensajes',
  objectstore: 'file storage|object storage|files|dateispeicher|almacenamiento|almacenamiento de archivos',
  external: 'payment service|payment provider|payments|payment gateway|email service|email provider|sms provider|zahlungsdienst|zahlungsanbieter|servicio de pago|pasarela de pago|proveedor de pagos',
  auth: 'login service|identity provider|anmeldedienst|servicio de autenticación',
  cdn: 'cdn|content delivery network',
  actor: 'browser user|nutzer|kunde|kunden|besucher|benutzer|usuario|usuarios|cliente|clientes',
}).flatMap(([role, names]) => names.split('|').map((name) => [name, role])))
// "L2 — Web server", "3. Database": what stands before the name
const LEAD = /^\s*(?:l\d|\d{1,2})\s*[.):—–-]+\s*/i
// the parts that say on their own that a drawing is a technical one ("Users" and "Phone" are in many others)
const TECHNICAL = new Set(['server', 'gateway', 'database', 'cache', 'queue', 'objectstore', 'cdn', 'auth', 'frontend', 'service', 'function', 'stream', 'container'])

const HOSPITALITY = /\b(?:restaurant|kitchen|waiter|waitress|guests?|menu|bar|café|cafe|bistro|küche|kellner\p{L}*|gäste|cocina|camarer[oa]s?|comensales)\b/iu

/** The architecture role a note's words name with no vendor ("Users", "Redis", "Worker"), or null. */
export function roleOfLabel(label) {
  let text = `${label ?? ''}`.split('\n')[0].replace(LEAD, '')
  if (!text.trim()) return null
  const named = NAMED_PARTS.get(text.trim().toLowerCase())
  if (named) return named
  // a sentence that mentions a database is no database; "PostgreSQL database for orders, users and stock" is one, by how it begins
  const words = text.trim().split(/\s+/)
  if (words.length > 6) text = words.slice(0, 4).join(' ')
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
  // (a plan is read again when it is given room, changed or added to: a note that has its icon already is dressed, and stays as it is)
  const added = addedBy(plan), dressedBefore = (op) => op.style?.groupId === op.ids[0] && added.has(iconIdFor(op.ids[0]))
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
  const looks = new Map(), before = new Set(notes.filter(dressedBefore))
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
  // three different technical parts, joined by lines, are a technical drawing whatever it was called ("Diagram of a web shop: browser, web server, database")
  // (a restaurant's server and the queue at its door are none)
  const technical = !HOSPITALITY.test(`${request ?? ''} ${notes.map((op) => op.text).join(' ')}`) && new Set([...looks.values()].map(({ role }) => role).filter((role) => TECHNICAL.has(role))).size >= 3 && ops.some((op) => op?.kind === 'connect_nodes')
  const architecture = technical || services >= 2 || (services >= 1 && (asked || providerNamed(request))) || (asked && looks.size >= 2)
  if (!architecture) return { plan, dressed: [], provider }
  const dressed = []
  const operations = ops.map((op) => {
    const look = looks.get(op)
    if (!look || before.has(op)) return op
    const role = ROLE_LOOKS[look.role] ? look.role : 'service'
    const own = ROLE_LOOKS[role]
    const id = op.ids[0]
    const outline = look.vendor ? null : roleIcon(role)
    const aspect = look.vendor ? look.vendor.aspect || 1 : outline?.aspect || 1
    const hasIcon = Boolean(look.vendor || outline)
    const shape = roleShape(role)
    const fontSize = Number(op.style?.fontSize) || DEFAULT_FONT
    // The words are centred and the icon has a band of its own above them, inside the shape's own text
    // box (architecture/geometry.mjs, as the living architecture draws its boxes): the note is made wide
    // and tall enough for both, so the icon never sits on the words (c19 walk 2026-12-06: the padlock on
    // "Auth service", the gateway arrow on "API gateway", words at the bottom of an octagon's text box).
    const { textYAlign: _bottom, textOffset: _offset, ...kept } = op.style || {}
    const style = {
      ...kept,
      ...own.colors,
      borderWidth: 2,
      ...(own.dashed && { borderStyle: 'dashed' }),
      textYAlign: 'middle',
      ...(hasIcon && { groupId: id }),
    }
    const minSize = { width: Number(op.width) || own.size.width, height: Number(op.height) || own.size.height }
    const width = Math.max(minSize.width, fixedWidth({ minSize, shape, text: op.text, fontSize }))
    const size = noteRoom({ text: op.text, minSize, width, icon: hasIcon, fontSize, role, shape, aspect })
    dressed.push({ id, role, vendor: look.vendor?.id ?? null, fontSize })
    return { ...op, shape, width: size.width, height: size.height, style }
  })
  return { plan: { ...plan, operations }, dressed, provider }
}

const addedBy = (plan) => new Set((plan?.operations ?? []).flatMap((op) => (op?.kind === 'add_nodes' && Array.isArray(op.ids) ? op.ids : [])))

/** A dressed note's icon note id (within the engine's 64 characters). */
export const iconIdFor = (id) => `${id.slice(0, 59)}-icon`

/**
 * The operations that put each dressed note's icon on it: a vendor icon as a photo note (the
 * vendor's picture, unchanged, no fill or border of ours), a role icon as its Noun Project outline
 * in the role's border color; each in its note's group. notes: id → { x, y, width, height, text }
 * where the plan puts them. room: how many operations may still be added. → { operations, packs,
 * offsets } (packs: the vendor icon sets shown, for the slate's icon credit legend; offsets: id → how
 * far that note's centred words move down below its icon, its textOffset.y). Each icon goes in a band
 * of its own above the words (architecture/geometry.mjs iconSpot), never on them.
 */
export function iconOperations(dressed, notes, { room = Infinity } = {}) {
  const operations = []
  const packs = new Set()
  const offsets = new Map()
  for (const d of dressed) {
    if (operations.length >= room) break
    const note = notes.get(d.id)
    if (!note || notes.has(iconIdFor(d.id))) continue
    const vendor = d.vendor ? vendorIcon(d.vendor) : null
    const outline = vendor ? null : roleIcon(d.role)
    if (!vendor && !outline) continue
    const spot = iconSpot(d.role, note, note.text, vendor ? vendor.aspect : outline.aspect, d.fontSize)
    if (!spot) continue
    offsets.set(d.id, wordsOffset(spot.height))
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
  return { operations, packs: [...packs], offsets }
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
  // the legend a plan read again brings itself is the slate's from when it is kept, as when it was made here
  const own = credits && addedBy(plan).has(CREDIT_NOTE_ID)
  const brought = (all) => (own ? creditLegend({ nodes: all, record }).record : null)
  if (!notes.length) {
    if (!own) return { plan, record: null }
    try { return { plan, record: brought(apply(plan)) } } catch { return { plan, record: null } }
  }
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
  const { operations, packs, offsets } = iconOperations(notes, places, { room: Math.max(0, limit - dressed.operations.length - 1) })
  // each note with an icon moves its centred words down by half the icon's band (the icon sits just above them)
  const notesOps = dressed.operations.map((op) => {
    const down = op?.kind === 'add_nodes' ? offsets.get(op.ids?.[0]) : undefined
    return down ? { ...op, style: { ...op.style, textOffset: { x: 0, y: down } } } : op
  })
  const legend = credits && packs.length
    ? creditLegend({ nodes: [...nodes, ...[...places.values()].map((p) => ({ x: p.x, y: p.y, width: p.width, height: p.height }))], record, add: packs })
    : null
  const legendOps = legend ? creditOperations(legend) : []
  return {
    plan: { ...dressed, operations: [...notesOps, ...operations, ...legendOps] },
    record: legend && legend.kind !== 'none' ? legend.record : brought(after),
  }
}
