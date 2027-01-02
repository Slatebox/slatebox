// Security drawings as real notes and lines: a drawing spec (parts, flows, trust boundaries,
// plain frames and sticky notes) turned into the canvas operation plans an import sends
// (mermaid/plan.mjs diagramPlans draws and lays out the parts), plus the security model that
// types them. Used by the templates (templates.mjs), by Draw from code (componentView) and by
// STRIDE prompts on any slate (stridePlans). Pure: the engine's applier is passed in.
import { diagramPlans, importOrigin, lastNoteLook } from '../mermaid/index.mjs'
import { COMPONENT_LIMITS, modelOfFiles } from './files-model.mjs'
import { cleanProps, LINE_FIELDS, lineSummary, NOTE_FIELDS, readSecurity, SECURITY_VERSION, slateParts, stridePrompts } from './model.mjs'

// How each kind of part looks: a Mermaid shape (drawn as the slate's own) and its colors.
export const ELEMENT_LOOK = Object.freeze({
  actor: { shape: 'circle', fill: '#fff3c4', stroke: '#b7791f' },
  process: { shape: 'round', fill: '#d6ebfb', stroke: '#2b6cb0' },
  datastore: { shape: 'stadium', fill: '#d9f2e3', stroke: '#2f855a' },
  queue: { shape: 'lean_right', fill: '#ede4fb', stroke: '#6b46c1' },
  gateway: { shape: 'odd', fill: '#fde8cf', stroke: '#c05621' },
  external: { shape: 'hexagon', fill: '#eceff3', stroke: '#4a5568' },
  device: { shape: 'square', fill: '#e2e8f0', stroke: '#2d3748' },
})
export const BOUNDARY_LOOK = Object.freeze({ borderColor: '#c53030', borderWidth: 2, borderStyle: 'dashed' })
export const STICKY_LOOK = Object.freeze({
  stride: { backgroundColor: '#fff59d', foregroundColor: '#1a202c' },
  help: { backgroundColor: '#e6fffa', foregroundColor: '#1a202c' },
  section: { backgroundColor: '#ffffff', foregroundColor: '#1a202c' },
  source: { backgroundColor: '#f7fafc', foregroundColor: '#2d3748' },
})
const STICKY_WIDTH = 300
const GAP = 24
const OPS = 50

/** A prefix no note id on the slate starts with, so every id a drawing gives is free. */
export function freePrefix(existingIds = [], base = 'sec') {
  const ids = [...existingIds].map(String)
  for (let k = 1; ; k += 1) {
    const prefix = k === 1 ? base : `${base}${k}`
    if (!ids.some((id) => id === prefix || id.startsWith(`${prefix}_`))) return prefix
  }
}

const safeKey = (key) => String(key).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'part'

/**
 * A sticky note's height for its text: 13px text wraps at about 36 characters in a 300 wide note,
 * whole words, so a line holds fewer characters than the width alone says (a test proof on
 * test.slatebox.com showed the last line of a help note cut off at the old estimate).
 */
export function stickyHeight(text, width = STICKY_WIDTH) {
  const perLine = Math.max(10, Math.floor((width - 32) / 7.4))
  const lines = String(text).split('\n').reduce((n, line) => n + Math.max(1, Math.ceil((line.length * 1.08) / perLine)), 0)
  return Math.min(5000, Math.max(60, Math.round(lines * 19 + 40)))
}

/**
 * A spec as a Mermaid flowchart model and the ids its parts get.
 * spec: { name, direction?, parts: [{ key, text, element, link?, ...NoteProps }],
 *         flows: [{ from, to, label?, ...LineProps }], boundaries: [{ key, title, members }],
 *         frames: [{ key, title, members }], stickies: [{ text, kind? }] }
 * A boundary or frame's members are part keys or other boundary or frame keys.
 */
export function specModel(spec, prefix) {
  // Each key gets its own id. safeKey cuts a key to 40 characters, and keys from code share a long
  // start (svc:<repo>:<source>:<name>), so two keys can cut to the same text: the later one takes
  // _2, _3, … Ids are given to the parts first, then the groups, in the spec's order, so a spec
  // draws with the same ids every time.
  const given = new Map()
  const used = new Set()
  const id = (key) => {
    if (given.has(key)) return given.get(key)
    const base = `${prefix}_${safeKey(key)}`
    let value = base
    for (let k = 2; used.has(value); k += 1) value = `${base}_${k}`
    used.add(value)
    given.set(key, value)
    return value
  }
  const parts = spec.parts || []
  const keys = new Set()
  for (const p of parts) {
    if (keys.has(p.key)) throw new Error(`spec ${spec.name}: part ${p.key} twice`)
    keys.add(p.key)
    id(p.key)
  }
  const groups = [...(spec.boundaries || []).map((b) => ({ ...b, boundary: true })), ...(spec.frames || [])]
  for (const g of groups) {
    keys.add(g.key)
    id(g.key)
  }
  const nodes = parts.map((p, k) => {
    const look = ELEMENT_LOOK[p.element] || ELEMENT_LOOK.process
    return { id: id(p.key), text: p.text, shape: look.shape, style: { fill: look.fill, stroke: look.stroke, color: '#1a202c' }, ...(p.link && { link: p.link }), line: k }
  })
  const edges = (spec.flows || []).map((f) => {
    if (!keys.has(f.from) || !keys.has(f.to)) throw new Error(`spec ${spec.name}: flow ${f.from} → ${f.to} names a part it does not have`)
    const props = cleanProps(pick(f, LINE_FIELDS), LINE_FIELDS) || {}
    return { from: id(f.from), to: id(f.to), type: 'arrow_point', stroke: f.dotted ? 'dotted' : 'normal', text: f.label ?? lineSummary(props), length: 1 }
  })
  const subgraphs = groups.map((g, k) => ({ id: id(g.key), title: g.title, nodes: g.members.map(id), direction: g.direction ?? null, line: parts.length + k }))
  return {
    model: { type: 'flowchart', direction: spec.direction || 'LR', nodes, edges, subgraphs, warnings: [] },
    id,
  }
}

function pick(object, fields) {
  return Object.fromEntries(Object.entries(object).filter(([key]) => Object.hasOwn(fields, key)))
}

/** The security model a spec's parts, flows and boundaries carry, by the ids they are drawn with. */
export function specSecurity(spec, id) {
  const notes = {}
  const lines = {}
  for (const p of spec.parts || []) {
    const props = cleanProps({ ...pick(p, NOTE_FIELDS), element: p.element }, NOTE_FIELDS, { strict: true, path: `${spec.name}.${p.key}` })
    if (props) notes[id(p.key)] = props
  }
  for (const b of spec.boundaries || []) notes[id(b.key)] = cleanProps({ element: 'boundary', ...(b.notes && { notes: b.notes }) }, NOTE_FIELDS)
  for (const f of spec.flows || []) {
    const props = cleanProps(pick(f, LINE_FIELDS), LINE_FIELDS, { strict: true, path: `${spec.name}.${f.from}->${f.to}` })
    if (props) lines[`${id(f.from)}->${id(f.to)}`] = props
  }
  return { notes, lines }
}

/** Plans that add sticky notes in columns to the right of a box (the drawing's bounds). A note's id is its own, or the prefix and its place. */
export function stickyPlans(stickies, { prefix, box, maxHeight, message }) {
  const ops = []
  const columnHeight = Math.max(900, maxHeight ?? box.height)
  let x = box.x + box.width + 80
  let y = box.y
  for (const [k, s] of stickies.entries()) {
    const width = s.width ?? STICKY_WIDTH
    const height = stickyHeight(s.text, width)
    if (y > box.y && y + height > box.y + columnHeight) {
      x += STICKY_WIDTH + GAP
      y = box.y
    }
    ops.push({
      kind: 'add_nodes', count: 1, ids: [s.id ?? `${prefix}_note${k + 1}`], shape: 'rectangle', text: s.text.slice(0, 10000),
      x: Math.round(x), y: Math.round(y), width, height,
      style: { ...(STICKY_LOOK[s.kind] || STICKY_LOOK.stride), fontSize: 13, textXAlign: 'left', textYAlign: 'top', ...(s.link && { link: s.link }) },
    })
    y += height + GAP
  }
  const plans = []
  for (let k = 0; k < ops.length; k += OPS) plans.push({ message, operations: ops.slice(k, k + OPS) })
  return plans
}

/**
 * Draw a spec onto a slate (stored JSON). apply(slate, plan) is the engine's applier
 * (slateboxjs/operations applyPlanToJSON). → { slate, plans, security, created, prefix }: the
 * slate with the notes drawn and its security model merged, and the plans as drawn (in order),
 * for the canvases that replay them. `preset`: the team's note look, for a slate with no note to take after.
 */
export function drawSpec(spec, slate, apply, { preset } = {}) {
  const start = slate && typeof slate === 'object' ? slate : { options: { name: spec.name }, nodes: [] }
  const existing = (start.nodes || []).map((n) => n?.options?.id).filter((x) => typeof x === 'string')
  const prefix = freePrefix(existing)
  const { model, id } = specModel(spec, prefix)
  const message = spec.message || `Drew ${spec.name}`
  // Its notes take after the slate's last note (or the team's preset), as an import's do; else the default look.
  const drawn = diagramPlans(model, { existingIds: existing, origin: importOrigin(start.nodes || []), noteStyle: lastNoteLook(start.nodes || []), preset })
  const plans = drawn.plans.map((p) => ({ ...p, message }))
  let current = start
  const applied = []
  const run = (plan) => {
    const result = apply(current, plan)
    current = result.slate
    applied.push(result)
  }
  plans.forEach(run)
  // Trust boundaries: the frame drawn red and dashed.
  const boundaryIds = (spec.boundaries || []).map((b) => id(b.key))
  if (boundaryIds.length) run({ message, operations: [{ kind: 'update_nodes', target: { ids: boundaryIds }, changes: { ...BOUNDARY_LOOK } }] })
  if (spec.stickies?.length) stickyPlans(spec.stickies, { prefix, box: drawn.bounds, message }).forEach(run)
  const security = specSecurity(spec, id)
  const before = readSecurity(start)
  current = { ...current, security: { v: SECURITY_VERSION, notes: { ...before.notes, ...security.notes }, lines: { ...before.lines, ...security.lines } } }
  return { slate: current, applied, security: readSecurity(current), created: drawn.created, prefix, bounds: drawn.bounds, warnings: drawn.warnings }
}

const KIND_ELEMENT = { service: 'process', function: 'process', store: 'datastore', queue: 'queue', ingress: 'gateway', external: 'external' }
const TIER_TITLE = { gateway: 'Ways in', process: 'Services', queue: 'Queues and streams', datastore: 'Data stores', external: 'Outside services' }
const PROTOCOL_OF = { sql: 'sql', mongo: 'mongo', redis: 'redis', amqp: 'amqp', kafka: 'kafka', nats: 'nats', http: 'http', grpc: 'grpc', ws: 'ws' }
export { COMPONENT_LIMITS }

/**
 * The component-architecture view of a repository model (the architecture extractors'
 * buildModel: services with a kind, and the connections between them with a protocol). One
 * trust boundary around what the code runs, a frame per tier, everyone outside reaching the ways
 * in. The code says which parts there are and how they connect; it does not say what data moves
 * or how it is protected, so those fields are left for people to fill in.
 * model: { repo?, sha?, services: [{ key, label, kind, image?, file?, source? }], serviceEdges: [{ from, to, protocol? }] }
 */
export function componentView(model, { name } = {}) {
  const services = Array.isArray(model?.services) ? model.services.slice(0, COMPONENT_LIMITS.parts) : []
  const known = new Set(services.map((s) => s.key))
  const repo = typeof model?.repo === 'string' ? model.repo : null
  const sha = typeof model?.sha === 'string' ? model.sha : null
  const parts = services.map((s) => {
    const element = KIND_ELEMENT[s.kind] || 'process'
    const where = [s.source, s.image].filter(Boolean).join(', ')
    return {
      key: s.key,
      text: String(s.label || s.name || s.key).slice(0, 200),
      element,
      ...(where && { notes: `From code: ${where}` }),
      ...(repo && sha && typeof s.file === 'string' && { link: `https://github.com/${repo}/blob/${sha}/${s.file.split('/').map(encodeURIComponent).join('/')}` }),
    }
  })
  const flows = []
  const seen = new Set()
  for (const e of Array.isArray(model?.serviceEdges) ? model.serviceEdges : []) {
    if (flows.length >= COMPONENT_LIMITS.flows) break
    if (!known.has(e.from) || !known.has(e.to) || e.from === e.to || seen.has(`${e.from}\u0000${e.to}`)) continue
    seen.add(`${e.from}\u0000${e.to}`)
    const protocol = PROTOCOL_OF[e.protocol]
    flows.push({ from: e.from, to: e.to, ...(protocol && { protocol }) })
  }
  const byTier = new Map()
  for (const p of parts) (byTier.get(p.element) || byTier.set(p.element, []).get(p.element)).push(p.key)
  const frames = []
  for (const element of ['gateway', 'process', 'queue', 'datastore', 'external']) {
    if (byTier.get(element)?.length) frames.push({ key: `tier_${element}`, title: TIER_TITLE[element], members: byTier.get(element) })
  }
  const gateways = byTier.get('gateway') || []
  const outside = gateways.length ? [{ key: 'callers', text: 'People and outside callers', element: 'actor' }] : []
  for (const g of gateways) flows.push({ from: 'callers', to: g })
  const title = name || (repo ? `Component architecture: ${repo}` : 'Component architecture')
  const legend = [
    `${title}.\nDrawn from code${repo ? ` at ${repo}${sha ? ` @ ${sha.slice(0, 7)}` : ''}` : ''}: ${parts.length} part${parts.length === 1 ? '' : 's'}, ${flows.length} connection${flows.length === 1 ? '' : 's'}.`,
    'Code shows the parts and how they connect. It does not show what data moves or how it is protected. Select each line, open More › Security, and fill in data, encryption and sign-in. Check the boundary: it holds everything the code runs.',
  ]
  return {
    name: title,
    message: 'Drew the component architecture from code',
    direction: 'LR',
    parts: [...outside, ...parts],
    flows,
    boundaries: parts.length ? [{ key: 'system', title: repo ? `${repo} (what the code runs)` : 'What the code runs', members: frames.map((f) => f.key) }] : [],
    frames,
    stickies: legend.map((text) => ({ text, kind: 'help' })),
  }
}

export const FILE_LIMITS = Object.freeze({ files: 2000, bytes: 4 * 1024 * 1024 })

/** The files as [path, text] pairs, refused when there are too many or too much of them. files: [{ path, text }] or a Map. */
export function componentFiles(files) {
  const list = files instanceof Map ? [...files] : (files || []).map((f) => [f.path, f.text])
  if (list.length > FILE_LIMITS.files) throw Object.assign(new Error(`Send up to ${FILE_LIMITS.files} files.`), { status: 413, code: 'payload_too_large' })
  const bytes = list.reduce((n, [, text]) => n + String(text ?? '').length, 0)
  if (bytes > FILE_LIMITS.bytes) throw Object.assign(new Error('The files are too large to read at once.'), { status: 413, code: 'payload_too_large' })
  return list.map(([path, text]) => [String(path), String(text ?? '')])
}

/**
 * The component view straight from a repository's files, read by the MIT architecture extractors
 * (docker-compose, Kubernetes, Terraform, Helm, serverless, routes and imports): paths and names
 * are kept, never the code. files: componentFiles'. → componentView's spec. The server reads them in a process of
 * its own instead (server/apart/component-reader.mjs), then draws the model it answers.
 */
export const componentViewFromFiles = (files, { repo = null, sha = null, name } = {}) => componentView({ ...modelOfFiles(componentFiles(files), { repo }), repo, sha }, { name })

// A STRIDE note's id, made from the part or line it is about: the note is known as that part's whatever a person writes in it.
function strideId({ type, id }) {
  let a = 0x811c9dc5
  let b = 0x9e3779b9
  for (const char of `${type}:${id}`) {
    const code = char.codePointAt(0)
    a = Math.imul(a ^ code, 0x01000193)
    b = Math.imul(b ^ code, 0x85ebca6b) ^ (b >>> 13)
  }
  return `stride_${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}
const firstLine = (text) => String(text ?? '').split('\n')[0].trim()

/**
 * STRIDE prompts as sticky notes beside a slate's typed parts: one note per part or flow that has
 * none yet, in a column to the right of the slate. A part has one when the note drawn for it is there, as the
 * person left it, or one with its first line (a template's, or drawn before notes were marked).
 * → { plans, count, asked }: asked is how many parts and flows have questions at all.
 */
export function stridePlans(slate, { limit = 40 } = {}) {
  const { notes } = slateParts(slate)
  const all = stridePrompts(slate).map((p) => ({ ...p, noteId: strideId(p.target), title: `STRIDE · ${p.name}` }))
  const marked = new Set(all.map((p) => p.noteId))
  // (by first line, each note stands for one part: two parts of one name need two)
  const titled = new Map()
  for (const [id, o] of notes) if (!marked.has(id)) titled.set(firstLine(o.text), (titled.get(firstLine(o.text)) || 0) + 1)
  const prompts = all.filter((p) => {
    if (notes.has(p.noteId)) return false
    const left = titled.get(p.title) || 0
    if (left) titled.set(p.title, left - 1)
    return !left
  }).slice(0, limit)
  let maxX = 0
  let minY = Infinity
  let maxY = 0
  for (const o of notes.values()) {
    maxX = Math.max(maxX, (Number(o.xPos) || 0) + (Number(o.width) || 0))
    minY = Math.min(minY, Number(o.yPos) || 0)
    maxY = Math.max(maxY, (Number(o.yPos) || 0) + (Number(o.height) || 0))
  }
  if (!Number.isFinite(minY)) minY = 0
  const stickies = prompts.map((p) => ({ kind: 'stride', id: p.noteId, text: `${p.title}\n${p.prompts.map((q) => `${q.letter} · ${q.category}: ${q.question}`).join('\n')}` }))
  const box = { x: maxX, y: minY, width: 0, height: Math.max(900, maxY - minY) }
  return { plans: stickyPlans(stickies, { box, message: 'Added STRIDE prompts' }), count: stickies.length, asked: all.length }
}
