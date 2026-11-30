// Security properties on a regular slate: what each note is (a service, a data store, a trust
// boundary ...) and what each line carries (protocol, data, encryption, sign-in). The pure model
// the server, the canvas and the agent share. No database and no Meteor here.
//
// Stored on the slate document beside its notes, never inside them:
//   slate.security = { v: 1, notes: { <noteId>: NoteProps }, lines: { <lineId>: LineProps } }
// The canvas never writes it (a save sets nodes and options.* only), so only slates.security.set
// changes it, and a copy, a fork or a library version carries it with the notes. A note or line
// that is gone is dropped when the model is read (readSecurity).
//
// A trust boundary is a note typed "boundary": the notes whose middle lies inside it are in its
// zone (the smallest boundary wins). A line whose two notes are in different zones crosses it.

export const SECURITY_VERSION = 1

const freeze = (list) => Object.freeze(list.map((item) => Object.freeze(item)))

export const ELEMENTS = freeze([
  { key: 'actor', name: 'Person or role' },
  { key: 'process', name: 'Service or process' },
  { key: 'datastore', name: 'Data store' },
  { key: 'queue', name: 'Queue or stream' },
  { key: 'gateway', name: 'Way in (gateway, load balancer)' },
  { key: 'external', name: 'Outside system' },
  { key: 'device', name: 'Device or hardware' },
  { key: 'boundary', name: 'Trust boundary' },
])

// rank: how much harm a leak does, for the checks (2 and up is sensitive).
export const DATA_CLASSES = freeze([
  { key: 'public', name: 'Public', rank: 0 },
  { key: 'internal', name: 'Internal', rank: 1 },
  { key: 'confidential', name: 'Confidential', rank: 2 },
  { key: 'personal', name: 'Personal data', rank: 3 },
  { key: 'health', name: 'Health data', rank: 3 },
  { key: 'payment', name: 'Payment data', rank: 3 },
  { key: 'credentials', name: 'Secrets and credentials', rank: 3 },
])

// Application protocols. Encryption is its own field: HTTP with TLS is HTTPS.
export const PROTOCOLS = freeze([
  { key: 'http', name: 'HTTP' },
  { key: 'grpc', name: 'gRPC' },
  { key: 'ws', name: 'WebSocket' },
  { key: 'sql', name: 'SQL' },
  { key: 'mongo', name: 'MongoDB' },
  { key: 'redis', name: 'Redis' },
  { key: 'amqp', name: 'AMQP' },
  { key: 'kafka', name: 'Kafka' },
  { key: 'nats', name: 'NATS' },
  { key: 'mqtt', name: 'MQTT' },
  { key: 'smtp', name: 'SMTP' },
  { key: 'ssh', name: 'SSH or SFTP' },
  { key: 'bluetooth', name: 'Bluetooth' },
  { key: 'usb', name: 'USB' },
  { key: 'serial', name: 'Serial' },
  { key: 'other', name: 'Other' },
])

export const IN_TRANSIT = freeze([
  { key: 'none', name: 'Not encrypted' },
  { key: 'tls', name: 'TLS' },
  { key: 'mtls', name: 'Mutual TLS' },
  { key: 'vpn', name: 'VPN or private link' },
  { key: 'app', name: 'Encrypted by the app' },
])

export const AT_REST = freeze([
  { key: 'none', name: 'Not encrypted' },
  { key: 'provider', name: 'Provider-managed keys' },
  { key: 'customer', name: 'Customer-managed keys' },
  { key: 'app', name: 'Encrypted by the app' },
])

export const AUTH = freeze([
  { key: 'none', name: 'No sign-in' },
  { key: 'session', name: 'Password and session' },
  { key: 'sso', name: 'Single sign-on (SAML or OIDC)' },
  { key: 'oauth', name: 'OAuth token' },
  { key: 'token', name: 'Signed token (JWT)' },
  { key: 'apikey', name: 'API key' },
  { key: 'mtls', name: 'Client certificate' },
  { key: 'iam', name: 'Cloud role (IAM)' },
  { key: 'other', name: 'Other' },
])

// What a path moves, in the FDA's words (premarket guidance, Appendix 2): data, code, commands.
export const CARRIES = freeze([
  { key: 'data', name: 'Data' },
  { key: 'code', name: 'Code or updates' },
  { key: 'commands', name: 'Commands' },
])

export const SECURITY_LIMITS = Object.freeze({ notes: 2000, lines: 5000, text: 500, ports: 60, patch: 500 })

const keysOf = (list) => new Set(list.map((item) => item.key))
const ELEMENT_KEYS = keysOf(ELEMENTS)
const DATA_KEYS = keysOf(DATA_CLASSES)
const PROTOCOL_KEYS = keysOf(PROTOCOLS)
const TRANSIT_KEYS = keysOf(IN_TRANSIT)
const REST_KEYS = keysOf(AT_REST)
const AUTH_KEYS = keysOf(AUTH)
const CARRY_KEYS = keysOf(CARRIES)
export const nameOf = (list, key) => list.find((item) => item.key === key)?.name ?? key
const rankOf = (key) => DATA_CLASSES.find((item) => item.key === key)?.rank ?? 0

// The fields each kind of item takes: [field, kind, allowed keys].
export const NOTE_FIELDS = Object.freeze({ element: ELEMENT_KEYS, data: DATA_KEYS, atRest: REST_KEYS, auth: AUTH_KEYS, notes: 'text' })
export const LINE_FIELDS = Object.freeze({ protocol: PROTOCOL_KEYS, ports: 'ports', data: DATA_KEYS, carries: CARRY_KEYS, inTransit: TRANSIT_KEYS, auth: AUTH_KEYS, notes: 'text' })
const LISTS = new Set(['data', 'carries'])

export class SecurityError extends Error {
  constructor(message, field) {
    super(message)
    this.status = 400
    this.code = 'invalid_security'
    if (field) this.details = { field }
  }
}

// eslint-disable-next-line no-control-regex
const cleanText = (value, max) => String(value).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/[<>]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max)

/**
 * One item's properties, checked. `strict` throws on a value it does not know (input); otherwise
 * the value is dropped (a stored document from a later version). Null or '' clears a field.
 * → the properties kept, or null when none are left.
 */
export function cleanProps(input, fields, { strict = false, path = '' } = {}) {
  if (input === null || input === undefined) return null
  if (typeof input !== 'object' || Array.isArray(input)) {
    if (strict) throw new SecurityError('Security properties are an object of fields.', path)
    return null
  }
  const out = {}
  for (const [field, value] of Object.entries(input)) {
    const allowed = fields[field]
    const here = path ? `${path}.${field}` : field
    if (!allowed) {
      if (strict) throw new SecurityError(`${field} is not a security property here. Use ${Object.keys(fields).join(', ')}.`, here)
      continue
    }
    if (value === null || value === '' || (Array.isArray(value) && !value.length)) continue
    if (allowed === 'text' || allowed === 'ports') {
      if (typeof value !== 'string') {
        if (strict) throw new SecurityError(`${field} is text.`, here)
        continue
      }
      const text = cleanText(value, allowed === 'ports' ? SECURITY_LIMITS.ports : SECURITY_LIMITS.text)
      if (text) out[field] = text
      continue
    }
    if (LISTS.has(field)) {
      const list = Array.isArray(value) ? value : [value]
      const bad = list.find((item) => !allowed.has(item))
      if (bad !== undefined && strict) throw new SecurityError(`${field} takes ${[...allowed].join(', ')}; not ${JSON.stringify(bad)}.`, here)
      const kept = [...new Set(list.filter((item) => allowed.has(item)))]
      if (kept.length) out[field] = kept
      continue
    }
    if (!allowed.has(value)) {
      if (strict) throw new SecurityError(`${field} takes ${[...allowed].join(', ')}; not ${JSON.stringify(value)}.`, here)
      continue
    }
    out[field] = value
  }
  return Object.keys(out).length ? out : null
}

const noteIdOf = (node) => (typeof node?.options?.id === 'string' ? node.options.id : null)

/** The slate's notes by id and its lines by id ({ parentId, childId, label }). */
export function slateParts(slate) {
  const notes = new Map()
  const lines = new Map()
  for (const node of Array.isArray(slate?.nodes) ? slate.nodes : []) {
    const id = noteIdOf(node)
    if (!id) continue
    notes.set(id, node.options)
    for (const a of node.relationships?.associations || []) {
      if (typeof a?.id === 'string' && a.parentId === id) lines.set(a.id, { parentId: a.parentId, childId: a.childId, label: a.label ?? '' })
    }
  }
  // A line is listed on both its notes; one only its child lists still counts once.
  for (const node of Array.isArray(slate?.nodes) ? slate.nodes : []) {
    for (const a of node.relationships?.associations || []) {
      if (typeof a?.id === 'string' && !lines.has(a.id) && notes.has(a.parentId) && notes.has(a.childId)) lines.set(a.id, { parentId: a.parentId, childId: a.childId, label: a.label ?? '' })
    }
  }
  return { notes, lines }
}

/** The slate's security model, cleaned, and only for the notes and lines it still holds. */
export function readSecurity(slate) {
  const stored = slate?.security && typeof slate.security === 'object' ? slate.security : {}
  const { notes, lines } = slateParts(slate)
  const out = { v: SECURITY_VERSION, notes: {}, lines: {} }
  // The slate revision of the save that last changed them (security.set refuses a stale expectedRevision).
  if (Number.isInteger(stored.changed) && stored.changed >= 0) out.changed = stored.changed
  for (const [id, props] of Object.entries(stored.notes || {})) {
    if (!notes.has(id)) continue
    const clean = cleanProps(props, NOTE_FIELDS)
    if (clean) out.notes[id] = clean
  }
  for (const [id, props] of Object.entries(stored.lines || {})) {
    if (!lines.has(id)) continue
    const clean = cleanProps(props, LINE_FIELDS)
    if (clean) out.lines[id] = clean
  }
  return out
}

/**
 * A change to the model: { notes?: { id: props | null }, lines?: { id: props | null } }. Props
 * merge into what the item has (a field set to null is cleared); null removes the item's
 * properties. Every id must be on the slate. → the new model (readSecurity's shape).
 */
export function applySecurityPatch(slate, patch) {
  if (!patch || typeof patch !== 'object') throw new SecurityError('Name notes or lines to change.')
  const { notes, lines } = slateParts(slate)
  const model = readSecurity(slate)
  const count = Object.keys(patch.notes || {}).length + Object.keys(patch.lines || {}).length
  if (!count) throw new SecurityError('Name notes or lines to change.')
  if (count > SECURITY_LIMITS.patch) throw new SecurityError(`One change takes up to ${SECURITY_LIMITS.patch} notes and lines.`)
  const merge = (bucket, fields, present, kind) => {
    for (const [id, props] of Object.entries(patch[bucket] || {})) {
      if (!present.has(id)) throw new SecurityError(`There is no ${kind} ${id} on this slate.`, `${bucket}.${id}`)
      if (props === null) {
        delete model[bucket][id]
        continue
      }
      if (typeof props !== 'object' || Array.isArray(props)) throw new SecurityError('Security properties are an object of fields.', `${bucket}.${id}`)
      // Check what was sent (nulls clear), then merge it over what the item has.
      cleanProps(Object.fromEntries(Object.entries(props).filter(([, v]) => v !== null)), fields, { strict: true, path: `${bucket}.${id}` })
      for (const field of Object.keys(props)) if (!fields[field]) throw new SecurityError(`${field} is not a security property here.`, `${bucket}.${id}.${field}`)
      const next = { ...(model[bucket][id] || {}) }
      for (const [field, value] of Object.entries(props)) {
        if (value === null || value === '' || (Array.isArray(value) && !value.length)) delete next[field]
        else next[field] = value
      }
      const clean = cleanProps(next, fields)
      if (clean) model[bucket][id] = clean
      else delete model[bucket][id]
    }
  }
  merge('notes', NOTE_FIELDS, notes, 'note')
  merge('lines', LINE_FIELDS, lines, 'line')
  if (Object.keys(model.notes).length > SECURITY_LIMITS.notes) throw new SecurityError(`A slate keeps security properties on up to ${SECURITY_LIMITS.notes} notes.`)
  if (Object.keys(model.lines).length > SECURITY_LIMITS.lines) throw new SecurityError(`A slate keeps security properties on up to ${SECURITY_LIMITS.lines} lines.`)
  return model
}

/** The model as stored: keys in order, so equal models are equal documents (and hash the same). changed is kept when given. */
export function canonicalSecurity(model) {
  const sortObj = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, Array.isArray(o[k]) ? [...o[k]].sort() : o[k]]))
  const bucket = (b) => Object.fromEntries(Object.keys(b || {}).sort().map((id) => [id, sortObj(b[id])]))
  return { v: SECURITY_VERSION, ...(Number.isInteger(model?.changed) && { changed: model.changed }), notes: bucket(model?.notes), lines: bucket(model?.lines) }
}

const textOf = (options) => cleanText(String(options?.text ?? '').replace(/\s+/g, ' '), 80) || 'Untitled note'

/** Each note's zone: the smallest trust boundary its middle is inside, or null. */
export function zonesOf(slate, model = readSecurity(slate)) {
  const { notes } = slateParts(slate)
  const box = (o) => ({ x: Number(o.xPos) || 0, y: Number(o.yPos) || 0, w: Number(o.width) || 0, h: Number(o.height) || 0 })
  const boundaries = Object.entries(model.notes)
    .filter(([id, p]) => p.element === 'boundary' && notes.has(id))
    .map(([id]) => ({ id, ...box(notes.get(id)) }))
    .sort((a, b) => a.w * a.h - b.w * b.h)
  const zones = new Map()
  for (const [id, options] of notes) {
    if (model.notes[id]?.element === 'boundary') continue
    const b = box(options)
    const cx = b.x + b.w / 2
    const cy = b.y + b.h / 2
    const inside = boundaries.find((z) => z.id !== id && cx >= z.x && cx <= z.x + z.w && cy >= z.y && cy <= z.y + z.h)
    zones.set(id, inside ? inside.id : null)
  }
  return zones
}

/** A line's properties in a few words, for its label: "HTTPS · OAuth token · Personal data". */
export function lineSummary(props = {}) {
  const parts = []
  const web = props.protocol === 'http' || props.protocol === 'ws'
  const tls = props.inTransit === 'tls' || props.inTransit === 'mtls'
  if (web) parts.push(props.protocol === 'http' ? (tls ? 'HTTPS' : 'HTTP') : tls ? 'WSS' : 'WebSocket')
  else if (props.protocol) parts.push(nameOf(PROTOCOLS, props.protocol))
  // HTTPS already says TLS; anything else says how it is encrypted.
  if (props.inTransit && !(web && props.inTransit === 'tls')) parts.push(nameOf(IN_TRANSIT, props.inTransit))
  if (props.auth) parts.push(nameOf(AUTH, props.auth))
  for (const d of props.data || []) parts.push(nameOf(DATA_CLASSES, d))
  return parts.join(' · ')
}

const sensitive = (data = []) => data.some((d) => rankOf(d) >= 2)

/**
 * Plain checks on the model: places to look, not audit results. Each finding:
 * { key, severity: 'high' | 'medium' | 'low', target: { type: 'note' | 'line', id }, text }.
 */
export function securityFindings(slate, model = readSecurity(slate)) {
  const { notes, lines } = slateParts(slate)
  const zones = zonesOf(slate, model)
  const out = []
  const add = (severity, type, id, rule, text) => out.push({ key: `${rule}:${id}`, severity, target: { type, id }, text })
  const typedNotes = Object.entries(model.notes).filter(([, p]) => p.element && p.element !== 'boundary')
  const named = (id) => textOf(notes.get(id))
  const zoneName = (zone) => (zone ? named(zone) : 'outside every boundary')
  for (const [id, line] of lines) {
    const p = model.lines[id] || {}
    const from = model.notes[line.parentId]
    const to = model.notes[line.childId]
    // Lines between notes nobody typed are not part of the model (a sticky note's pointer, a legend).
    if (!from?.element && !to?.element && !model.lines[id]) continue
    if (from?.element === 'boundary' || to?.element === 'boundary') continue
    const what = `${named(line.parentId)} → ${named(line.childId)}`
    const crosses = zones.get(line.parentId) !== zones.get(line.childId)
    if (crosses) {
      if (p.inTransit === 'none') add('high', 'line', id, 'boundary-plain', `${what} crosses a trust boundary (${zoneName(zones.get(line.parentId))} to ${zoneName(zones.get(line.childId))}) and is not encrypted.`)
      else if (!p.inTransit) add('medium', 'line', id, 'boundary-transit', `${what} crosses a trust boundary. Say how it is encrypted in transit.`)
      if (p.auth === 'none') add('medium', 'line', id, 'boundary-noauth', `${what} crosses a trust boundary with no sign-in. Check who can call it.`)
      else if (!p.auth) add('low', 'line', id, 'boundary-auth', `${what} crosses a trust boundary. Say how the caller signs in.`)
    }
    if (sensitive(p.data) && p.inTransit === 'none' && !crosses) add('high', 'line', id, 'sensitive-plain', `${what} carries ${p.data.map((d) => nameOf(DATA_CLASSES, d).toLowerCase()).join(', ')} without encryption.`)
    if (p.carries?.includes('code') && !p.auth && p.inTransit !== 'mtls') add('medium', 'line', id, 'update-auth', `${what} delivers code or updates. Say how the update is checked (signed, or a client certificate).`)
    if (!p.protocol) add('low', 'line', id, 'no-protocol', `${what} has no protocol yet.`)
    if (!p.data?.length && (!p.carries?.length || p.carries.includes('data'))) add('low', 'line', id, 'no-data', `${what}: say what data it carries.`)
  }
  for (const [id, p] of typedNotes) {
    if ((p.element === 'datastore' || p.element === 'queue') && sensitive(p.data)) {
      if (p.atRest === 'none') add('high', 'note', id, 'rest-plain', `${named(id)} holds ${p.data.map((d) => nameOf(DATA_CLASSES, d).toLowerCase()).join(', ')} and is not encrypted at rest.`)
      else if (!p.atRest) add('medium', 'note', id, 'rest-unknown', `${named(id)} holds sensitive data. Say how it is encrypted at rest.`)
    }
    if ((p.element === 'datastore' || p.element === 'queue') && !p.data?.length) add('low', 'note', id, 'store-data', `${named(id)}: say what data it holds.`)
  }
  const hasBoundary = Object.values(model.notes).some((p) => p.element === 'boundary')
  if (typedNotes.length >= 2 && !hasBoundary) out.push({ key: 'no-boundary', severity: 'low', target: { type: 'slate', id: null }, text: 'No trust boundary yet. Draw a frame around what you trust and type it Trust boundary.' })
  const order = { high: 0, medium: 1, low: 2 }
  return out.sort((a, b) => order[a.severity] - order[b.severity])
}

// STRIDE per element, as Microsoft's threat modeling practice applies it: people and outside
// systems can be spoofed and can deny what they did; data stores can be tampered with, read and
// made unavailable; flows can be tampered with, read and blocked; processes face all six.
export const STRIDE = Object.freeze({
  S: 'Spoofing', T: 'Tampering', R: 'Repudiation', I: 'Information disclosure', D: 'Denial of service', E: 'Elevation of privilege',
})
export const STRIDE_BY_ELEMENT = Object.freeze({
  actor: 'SR', external: 'SR', process: 'STRIDE', gateway: 'STRIDE', device: 'STRIDE', datastore: 'TRID', queue: 'TRID', flow: 'TID',
})
const QUESTIONS = {
  S: (n) => `Could someone pretend to be ${n}? How is it proven who is on each end?`,
  T: (n) => `Could someone change ${n}, or what it holds or sends, without anyone noticing?`,
  R: (n) => `If ${n} does something wrong, can you show who did it? What is logged, and where?`,
  I: (n) => `Who could read what ${n} holds or sends who should not?`,
  D: (n) => `What happens if ${n} is flooded or goes down? Who notices?`,
  E: (n) => `Could someone use ${n} to do more than they are allowed to?`,
}

/** The STRIDE questions for one element or flow, by name. → [{ letter, category, question }] */
export function strideQuestions(element, name) {
  return [...(STRIDE_BY_ELEMENT[element] || '')].map((letter) => ({ letter, category: STRIDE[letter], question: QUESTIONS[letter](name) }))
}

/** STRIDE prompts for every typed note and every line between typed notes. */
export function stridePrompts(slate, model = readSecurity(slate)) {
  const { notes, lines } = slateParts(slate)
  const out = []
  for (const [id, p] of Object.entries(model.notes)) {
    if (!p.element || p.element === 'boundary') continue
    out.push({ target: { type: 'note', id }, name: textOf(notes.get(id)), element: p.element, prompts: strideQuestions(p.element, textOf(notes.get(id))) })
  }
  for (const [id, line] of lines) {
    const a = model.notes[line.parentId]?.element
    const b = model.notes[line.childId]?.element
    if (!a || !b || a === 'boundary' || b === 'boundary') continue
    const name = `the flow ${textOf(notes.get(line.parentId))} → ${textOf(notes.get(line.childId))}`
    out.push({ target: { type: 'line', id }, name, element: 'flow', prompts: strideQuestions('flow', name) })
  }
  return out
}

const cell = (value) => String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ') || '—'
const names = (list, keys) => (keys?.length ? keys.map((k) => nameOf(list, k)).join(', ') : '')

/**
 * The model as two Markdown tables, for technical documentation: the parts (name, type, zone,
 * data, at rest, sign-in) and every connection (from, to, protocol, ports, carries, data, in
 * transit, sign-in, crosses a boundary).
 */
export function securityTables(slate, model = readSecurity(slate)) {
  const { notes, lines } = slateParts(slate)
  const zones = zonesOf(slate, model)
  const named = (id) => textOf(notes.get(id))
  const parts = Object.entries(model.notes).filter(([, p]) => p.element && p.element !== 'boundary')
  const rows = ['| Part | Type | Zone | Data | At rest | Sign-in | Notes |', '| --- | --- | --- | --- | --- | --- | --- |']
  for (const [id, p] of parts) {
    rows.push(`| ${cell(named(id))} | ${cell(nameOf(ELEMENTS, p.element))} | ${cell(zones.get(id) ? named(zones.get(id)) : '')} | ${cell(names(DATA_CLASSES, p.data))} | ${cell(p.atRest && nameOf(AT_REST, p.atRest))} | ${cell(p.auth && nameOf(AUTH, p.auth))} | ${cell(p.notes)} |`)
  }
  const flows = ['| From | To | Protocol | Ports | Carries | Data | In transit | Sign-in | Crosses a boundary | Notes |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |']
  for (const [id, line] of lines) {
    const p = model.lines[id]
    const typed = model.notes[line.parentId]?.element || model.notes[line.childId]?.element
    if (!p && !typed) continue
    if (model.notes[line.parentId]?.element === 'boundary' || model.notes[line.childId]?.element === 'boundary') continue
    const q = p || {}
    const crosses = zones.get(line.parentId) !== zones.get(line.childId)
    flows.push(`| ${cell(named(line.parentId))} | ${cell(named(line.childId))} | ${cell(q.protocol && nameOf(PROTOCOLS, q.protocol))} | ${cell(q.ports)} | ${cell(names(CARRIES, q.carries))} | ${cell(names(DATA_CLASSES, q.data))} | ${cell(q.inTransit && nameOf(IN_TRANSIT, q.inTransit))} | ${cell(q.auth && nameOf(AUTH, q.auth))} | ${crosses ? 'Yes' : 'No'} | ${cell(q.notes)} |`)
  }
  const boundaries = Object.entries(model.notes).filter(([, p]) => p.element === 'boundary').map(([id]) => named(id))
  return [
    `## Parts (${parts.length})`, '', ...rows, '',
    `## Connections (${flows.length - 2})`, '', ...flows, '',
    `Trust boundaries: ${boundaries.length ? boundaries.join(', ') : 'none yet'}.`,
  ].join('\n')
}

/** Everything the panel and the agent read: the model, its findings, STRIDE prompts and tables. */
export function securityReport(slate) {
  const model = readSecurity(slate)
  const zones = zonesOf(slate, model)
  const { notes } = slateParts(slate)
  return {
    security: model,
    zones: Object.fromEntries([...zones].filter(([, z]) => z)),
    boundaries: Object.fromEntries(Object.entries(model.notes).filter(([, p]) => p.element === 'boundary').map(([id]) => [id, textOf(notes.get(id))])),
    findings: securityFindings(slate, model),
    stride: stridePrompts(slate, model),
    markdown: securityTables(slate, model),
  }
}

/** The vocabularies, for a form or a tool description. */
export const SECURITY_VOCABULARY = Object.freeze({
  element: ELEMENTS, data: DATA_CLASSES, protocol: PROTOCOLS, inTransit: IN_TRANSIT, atRest: AT_REST, auth: AUTH, carries: CARRIES,
})
