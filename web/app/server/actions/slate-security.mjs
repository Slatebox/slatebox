// Security properties on a slate (imports/api/common/security): read them with their checks,
// STRIDE prompts and tables (security.get), change them (security.set), and draw
// a security slate: a threat model, the CRA Annex VII or FDA templates, a component view from a
// repository's architecture model, or STRIDE prompts beside a slate's typed parts
// (security.draw). Every write goes through the save core; notes drawn are replayed on
// open canvases as an agent's edit (SlateOperationListener), as an import is.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { refuseWhilePaused } from './slate-operations.mjs'
import { splitRun } from '../common/run-plan.mjs'
import { slateForToken, slateForPage, slateForRead } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { privateSlateDocument } from '../private-slate-document.mjs'
import { runKept } from '../../imports/api/common/slate-operation-runs.mjs'
import {
  AT_REST, AUTH, CARRIES, DATA_CLASSES, ELEMENTS, IN_TRANSIT, PROTOCOLS, SECURITY_LIMITS,
  SecurityError, applySecurityPatch, canonicalSecurity, lineSummary, readSecurity, securityReport, slateParts,
} from '../../imports/api/common/security/model.mjs'
import { COMPONENT_LIMITS, FILE_LIMITS, componentFiles, componentView, componentViewFromFiles, drawSpec, stridePlans } from '../../imports/api/common/security/views.mjs'
import { craSpec, fdaSpec, threatModelSpec } from '../../imports/api/common/security/templates.mjs'

const keys = (list) => list.map((item) => item.key)
const choice = (list, description) => ({ type: ['string', 'null'], enum: [...keys(list), null], description })
const many = (list, description) => ({ type: ['array', 'null'], maxItems: list.length, uniqueItems: true, items: { type: 'string', enum: keys(list) }, description })
const text = (max, description) => ({ type: ['string', 'null'], maxLength: max, description })

const NOTE_PROPS = {
  type: ['object', 'null'],
  description: 'A note\'s security properties; null removes them all. A field set to null is cleared; fields left out stay as they are.',
  properties: {
    element: choice(ELEMENTS, 'What the note is. boundary makes it a trust boundary: the notes whose middle is inside it are in its zone.'),
    data: many(DATA_CLASSES, 'The kinds of data it holds or handles.'),
    atRest: choice(AT_REST, 'How what it stores is encrypted.'),
    auth: choice(AUTH, 'How callers sign in to it.'),
    notes: text(SECURITY_LIMITS.text, 'Anything else a reviewer should know.'),
  },
  additionalProperties: false,
}
const LINE_PROPS = {
  type: ['object', 'null'],
  description: 'A line\'s security properties; null removes them all. A field set to null is cleared; fields left out stay as they are.',
  properties: {
    protocol: choice(PROTOCOLS, 'The application protocol (HTTP with TLS is HTTPS: set inTransit).'),
    ports: text(SECURITY_LIMITS.ports, 'Ports, channels or frequencies, as text ("443", "5432", "2.4 GHz").'),
    data: many(DATA_CLASSES, 'The kinds of data it carries.'),
    carries: many(CARRIES, 'Whether it moves data, code (updates) or commands.'),
    inTransit: choice(IN_TRANSIT, 'How it is encrypted in transit.'),
    auth: choice(AUTH, 'How the caller signs in.'),
    notes: text(SECURITY_LIMITS.text, 'Anything else a reviewer should know.'),
  },
  additionalProperties: false,
}
const ID_MAP = (props, what) => ({ type: 'object', description: `By ${what} id (slates.get lists them).`, additionalProperties: props, maxProperties: SECURITY_LIMITS.patch })

const REPORT = {
  security: { type: 'object', description: '{ v, notes: { id: properties }, lines: { id: properties } }' },
  zones: { type: 'object', description: 'Each note in a trust boundary: note id → boundary note id.' },
  boundaries: { type: 'object', description: 'Each trust boundary: note id → its text.' },
  findings: { type: 'array', items: { type: 'object' }, description: 'Plain checks: { key, severity (high, medium, low), target: { type, id }, text }. Places to look, not audit results.' },
  stride: { type: 'array', items: { type: 'object' }, description: 'STRIDE prompts for each typed part and each flow between them: { target, name, element, prompts: [{ letter, category, question }] }.' },
  markdown: { type: 'string', description: 'The parts and connections as Markdown tables, for technical documentation.' },
}

// The slate the caller may read (write: edit). A token is checked as every token call is; a
// person in the app as the canvas checks them.
async function securitySlate(principal, shareId, { deps, inPage }, write) {
  if (principal.kind === 'agent') {
    const { slate, access } = await slateForToken(principal, shareId, write, deps)
    return slateForRead(slate, access, { deps }) // (its tables quote the notes)
  }
  const found = await deps.resolveSlateForUser(shareId, principal.userId, { inPage: inPage === true })
  if (!(write ? found?.canEdit : found?.canRead)) throw problem(404, 'not_found', 'Slate not found or unavailable.')
  return slateForPage(found, principal, { deps })
}

const securityProblem = (error) => (error instanceof SecurityError ? problem(400, error.code, error.message, error.details ? { details: error.details } : {}) : error)

function plainSlate(slate) {
  if (slate.creative?.model && slate.creative.model.kind !== 'workshop')
    throw problem(400, 'invalid_operation_plan', 'This type of slate keeps its own drawing. Use an ordinary slate or a new one.')
}

async function recordRuns(deps, principal, slate, revision, applied, { idempotencyKey, now, message, replaced = {} }) {
  const at = now()
  for (const [index, { materializedPlan, report, slate: drawn }] of applied.entries()) {
    await deps.operationRuns.insertAsync({
      userId: principal.userId,
      tokenId: principal.tokenId,
      slateId: slate._id,
      slateShareId: slate.shareId,
      idempotencyKey: index === 0 ? idempotencyKey || null : null,
      revision,
      ...(applied.length > 1 && { parts: applied.length }),
      ...splitRun(materializedPlan, drawn),
      userMessage: message,
      report,
      ...(index === 0 && replaced),
      createdAt: at + index,
      ...runKept(at + index),
    })
  }
}

const conflict = (error) => {
  if (error?.code === 'slate_changed' || error?.code === 'save_refused')
    throw problem(409, 'slate_changed', 'The slate changed while this was being saved. Retry.')
  throw error
}

export const securityGet = defineAction({
  id: 'security.get',
  title: 'Read security properties',
  description:
    'Read the security properties of a slate you can open: what each note is (person, service, data store, queue, way in, outside system, device or trust boundary) with its data, encryption at rest and sign-in, and what each line carries (protocol, ports, data, code or commands, encryption in transit, sign-in). Also answers each note\'s trust boundary zone, plain checks (lines that cross a boundary unencrypted, sensitive data stored unencrypted, missing protocols), STRIDE prompts for every part and flow, and Markdown tables of the parts and connections for technical documentation (CRA Annex VII 2(a), FDA architecture views). The checks are places to look, not audit results.',
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/security', operationId: 'getSlateSecurity' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { shareId: { type: 'string' }, revision: { type: 'integer', minimum: 0 }, ...REPORT },
    required: ['shareId', 'revision', 'security', 'findings', 'stride', 'markdown'],
  },
  tool: { name: 'get_slate_security', title: 'Read a slate\'s security properties', description: 'Read what each note and line on a slate is in security terms (data, protocol, encryption, sign-in, trust boundaries), with plain checks, STRIDE prompts and tables for a threat model or technical documentation.' },
  async handler(principal, input, { deps, inPage }) {
    const slate = await securitySlate(principal, input.shareId, { deps, inPage }, false)
    return { shareId: slate.shareId, revision: slate.revision ?? 0, ...securityReport(slate) }
  },
})

export const securitySet = defineAction({
  id: 'security.set',
  title: 'Change security properties',
  description:
    'Set security properties on notes and lines of a slate you can edit. notes and lines map ids (slates.get lists them) to properties; given fields replace what is there, a field set to null is cleared, and null for an item removes its properties. Type a frame as element "boundary" to make it a trust boundary. labelLines also writes each changed line\'s properties as its label ("HTTPS · OAuth token · Personal data"); everyone on the slate sees it. Answers the slate\'s properties with their checks, as security.get does. mode "preview" checks without saving.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/security', operationId: 'setSlateSecurity' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  bodyLimit: '512kb',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      notes: ID_MAP(NOTE_PROPS, 'note'),
      lines: ID_MAP(LINE_PROPS, 'line'),
      labelLines: { type: 'boolean', description: 'Also label each line changed here with its properties.' },
      expectedRevision: { type: 'integer', minimum: 0, description: 'The revision you read (security.get answers it). The change is refused with 409 security_changed if the security properties changed after it; edits to notes alone never refuse it.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { ok: { type: 'boolean' }, mode: { type: 'string' }, shareId: { type: 'string' }, revision: { type: 'integer', minimum: 0 }, labeled: { type: 'integer' }, ...REPORT },
    required: ['ok', 'shareId', 'revision', 'security', 'findings'],
  },
  tool: { name: 'set_slate_security', title: 'Set security properties on a slate', description: 'Say what notes and lines are in security terms: a service, data store or trust boundary; what data a line carries, its protocol, encryption and sign-in. Answers the checks and STRIDE prompts that follow.', annotations: { destructiveHint: true } },
  async handler(principal, input, { deps, mode, now, idempotencyKey, inPage }) {
    const slate = await securitySlate(principal, input.shareId, { deps, inPage }, true)
    await refuseWhilePaused(principal, { deps, mode, resource: slate })
    plainSlate(slate)
    const patch = { notes: input.notes || {}, lines: input.lines || {} }
    let model
    try {
      model = applySecurityPatch(slate, patch)
    } catch (error) {
      throw securityProblem(error)
    }
    const labelPlan = (current, next) => {
      if (!input.labelLines) return null
      const { lines } = slateParts(current)
      const before = readSecurity(current)
      const ops = []
      for (const id of Object.keys(patch.lines)) {
        if (!lines.has(id)) continue
        const label = lineSummary(next.lines[id] || {})
        const said = lines.get(id).label || ''
        // (ports, what it moves and notes alone make no label: words on the line stay, unless they are the label its properties made)
        if (!label && said !== lineSummary(before.lines[id] || {})) continue
        if (label !== said) ops.push({ kind: 'update_connections', connectionIds: [id], changes: { label } })
      }
      return ops.length ? ops : null
    }
    const labelOps = labelPlan(slate, model)
    if (mode === 'preview') return { status: 200, body: { ok: true, mode, shareId: slate.shareId, revision: slate.revision ?? 0, labeled: labelOps?.length ?? 0, ...securityReport({ ...slate, security: model }) } }
    let applied = []
    let stored = slate
    let labeled = 0
    let saved
    try {
      saved = await deps.saveCore.save({
        slateId: slate._id,
        actor: principal,
        source: 'security',
        // Labels change lines: named as every edit names the revision it read.
        ...(labelOps && { expectedRevision: slate.revision ?? 0 }),
        conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
        build(current) {
          // The change is made on the properties as they are now; a caller that names the revision it
          // read is refused when they changed since.
          // A changed above the slate's own revision came from somewhere else (a copy made before
          // copies dropped it): it says nothing about this slate, so it never refuses.
          const changed = readSecurity(current).changed ?? 0
          if (input.expectedRevision !== undefined && changed <= (current.revision ?? 0) && changed > input.expectedRevision)
            throw problem(409, 'security_changed', 'The security properties changed since you read them. Read them again and send their revision.', { details: { revision: current.revision ?? 0 } })
          const next = { ...canonicalSecurity(applySecurityPatch(current, patch)), changed: (current.revision ?? 0) + 1 }
          const ops = labelPlan(current, next)
          applied = []
          stored = { ...current, security: next }
          labeled = ops?.length ?? 0
          if (!ops) return { set: { security: next } }
          const result = deps.applySlateOperationPlanToJSON(current, { message: 'Labeled lines with their security properties', operations: ops }, { userMessage: 'Security', requireMatches: true })
          applied = [result]
          stored = { ...result.slate, security: next }
          return { set: { security: next, nodes: result.slate.nodes } }
        },
      })
    } catch (error) {
      if (error?.code === 'security_changed') throw error
      conflict(securityProblem(error))
    }
    if (applied.length) await recordRuns(deps, principal, slate, saved.revision, applied, { idempotencyKey, now, message: 'Security' })
    return { status: 200, body: { ok: true, mode, shareId: slate.shareId, revision: saved.revision, labeled, ...securityReport(stored) } }
  },
})

const ARCHITECTURE = {
  type: 'object',
  description: 'A repository\'s architecture model, as the architecture extractors build it (paths and names only, never code).',
  properties: {
    repo: { type: 'string', maxLength: 200, description: 'owner/name, for the title and links.' },
    sha: { type: 'string', maxLength: 64, pattern: '^[0-9a-f]{7,64}$', description: 'The commit it was read at.' },
    services: {
      type: 'array',
      maxItems: COMPONENT_LIMITS.parts,
      items: {
        type: 'object',
        properties: {
          key: { type: 'string', minLength: 1, maxLength: 200 },
          label: { type: 'string', maxLength: 200 },
          kind: { type: 'string', enum: ['service', 'function', 'store', 'queue', 'ingress', 'external'] },
          image: { type: ['string', 'null'], maxLength: 200 },
          source: { type: 'string', maxLength: 40 },
          file: { type: ['string', 'null'], maxLength: 400 },
        },
        required: ['key'],
        additionalProperties: true,
      },
    },
    serviceEdges: {
      type: 'array',
      maxItems: COMPONENT_LIMITS.flows,
      items: {
        type: 'object',
        properties: { from: { type: 'string', maxLength: 200 }, to: { type: 'string', maxLength: 200 }, protocol: { type: ['string', 'null'], maxLength: 20 } },
        required: ['from', 'to'],
        additionalProperties: true,
      },
    },
  },
  required: ['services'],
  additionalProperties: true,
}

export const DRAWINGS = Object.freeze({ 'threat-model': threatModelSpec, 'cra-annex-vii': craSpec, 'fda-views': fdaSpec })

export const securityDraw = defineAction({
  id: 'security.draw',
  title: 'Draw a security slate',
  description:
    'Draw typed security notes and lines (real notes everyone edits). what: "threat-model" (a data-flow diagram with trust boundaries and a STRIDE sticky note for each part), "cra-annex-vii" (the EU Cyber Resilience Act\'s technical documentation: the system architecture for point 2(a) and a note for each point), "fda-views" (the FDA premarket security architecture views: global system, multi-patient harm, updateability/patchability and a security use case), "architecture" (the component view of a repository, from its architecture model or from its files: one boundary around what the code runs, a frame per tier, protocols from the code; data and encryption are left for people) or "stride" (STRIDE prompts as sticky notes beside a slate\'s typed parts; needs shareId). With shareId the drawing goes beside what that slate holds (edit access); without, it becomes a new private slate of yours named name. Each template cites the official text it follows. mode "preview" answers what would be drawn without saving.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/security/draw', operationId: 'drawSecuritySlate' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  bodyLimit: '5mb',
  input: {
    type: 'object',
    properties: {
      what: { type: 'string', enum: [...Object.keys(DRAWINGS), 'architecture', 'stride'] },
      architecture: ARCHITECTURE,
      files: {
        type: 'array',
        maxItems: FILE_LIMITS.files,
        description: 'Instead of architecture: the repository\'s files ({ path, text }), read by the architecture extractors (docker-compose, Kubernetes, Terraform, Helm, serverless). Only paths and names are kept, never the code.',
        items: { type: 'object', properties: { path: { type: 'string', minLength: 1, maxLength: 400 }, text: { type: 'string', maxLength: 1048576 } }, required: ['path', 'text'], additionalProperties: false },
      },
      repo: { type: 'string', maxLength: 200, description: 'With files: owner/name, for the title and links.' },
      sha: { type: 'string', maxLength: 64, pattern: '^[0-9a-f]{7,64}$', description: 'With files: the commit they were read at.' },
      shareId: { ...shareIdInput, description: 'Draw on this slate. Leave out to make a new private slate.' },
      name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (without shareId).' },
      projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the new slate in this project or folder (without shareId).' },
    },
    required: ['what'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' }, mode: { type: 'string' }, shareId: { type: ['string', 'null'] }, url: { type: ['string', 'null'] },
      revision: { type: 'integer', minimum: 0 }, notes: { type: 'integer' }, lines: { type: 'integer' }, typed: { type: 'integer' },
      findings: { type: 'array', items: { type: 'object' } }, message: { type: 'string' },
    },
    required: ['ok', 'shareId', 'notes', 'message'],
  },
  tool: { name: 'draw_security_slate', title: 'Draw a threat model or security architecture', description: 'Draw a threat model (data-flow diagram with STRIDE prompts), an EU Cyber Resilience Act Annex VII technical documentation slate, the FDA premarket security architecture views, a component architecture from a repository\'s model, or STRIDE prompts beside an existing slate\'s parts.' },
  async handler(principal, input, { deps, mode, now, idempotencyKey, inPage }) {
    if (input.shareId !== undefined && input.projectId !== undefined)
      throw problem(400, 'invalid_request', 'projectId is for a new slate: leave out shareId.')
    const fromCode = input.architecture !== undefined || input.files !== undefined
    if (input.architecture !== undefined && input.files !== undefined) throw problem(400, 'invalid_request', 'Send architecture or files, not both.')
    if ((input.what === 'architecture') !== fromCode)
      throw problem(400, 'invalid_request', input.what === 'architecture' ? 'Send the architecture model, or the repository\'s files.' : 'architecture and files go with what "architecture".')
    if ((input.repo !== undefined || input.sha !== undefined) && input.files === undefined) throw problem(400, 'invalid_request', 'repo and sha go with files.')
    if (input.what === 'stride' && input.shareId === undefined) throw problem(400, 'invalid_request', 'STRIDE prompts go beside a slate\'s parts: give its shareId.')
    const apply = (s, plan) => deps.applySlateOperationPlanToJSON(s, plan, { userMessage: 'Security', requireMatches: true })
    // Who draws, and where: a slate they may write to, or a new one of their own (in a project they may add to).
    const drawsOn = async () => {
      if (input.shareId !== undefined) {
        const slate = await securitySlate(principal, input.shareId, { deps, inPage }, true)
        await refuseWhilePaused(principal, { deps, mode, resource: slate })
        plainSlate(slate)
        return { slate }
      }
      const user = await deps.loadUser(principal.userId)
      if (!user || user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
      return { user, placement: input.projectId !== undefined && mode !== 'preview' ? await deps.placeSlate(user, input.projectId, { token: principal.kind === 'agent' }) : null }
    }
    let where = await drawsOn()
    let spec
    try {
      // (the server reads the files in a process of its own: deps.readComponents, server/apart/components.mjs)
      const read = input.files !== undefined && deps.readComponents ? await deps.readComponents(componentFiles(input.files), { repo: input.repo, person: principal.userId }) : null
      spec = read ? componentView({ ...read, repo: input.repo ?? null, sha: input.sha ?? null })
        : input.files !== undefined ? componentViewFromFiles(input.files, { repo: input.repo, sha: input.sha })
        : input.what === 'architecture' ? componentView(input.architecture) : DRAWINGS[input.what]?.()
    } catch (error) {
      if (error?.status === 413) throw problem(413, 'payload_too_large', error.message)
      if (error?.name === 'ReadingError') throw problem(error.status, error.code, error.message)
      throw error
    }
    // (reading files takes a while: the slate and the rights as they are now)
    if (input.files !== undefined) where = await drawsOn()
    if (input.what === 'architecture' && !spec.parts.length)
      throw problem(422, 'nothing_to_draw', input.files ? 'No services found: the view is drawn from docker-compose, Kubernetes, Terraform, Helm and serverless files.' : 'The architecture model names no services.')
    // The team's note look (its preset), for a slate with no note to take after; read once its team is known.
    let preset
    const teamLook = async (orgId) => {
      try { preset = (await deps.teamNoteLook?.(orgId)) ?? undefined } catch { preset = undefined }
    }
    // Draw onto what the slate holds (stride: the prompts for its parts).
    const draw = (target) => {
      if (input.what === 'stride') {
        const { plans, count, asked } = stridePlans(target)
        if (!asked) throw problem(422, 'nothing_to_draw', 'No typed parts yet: set security properties first (security.set).')
        let current = target
        const applied = plans.map((plan) => {
          const result = apply(current, plan)
          current = result.slate
          return result
        })
        return { slate: current, applied, security: securityReport(current).security, message: count ? `Added STRIDE prompts for ${count} part${count === 1 ? '' : 's'} and flows.` : 'Every typed part and flow has its STRIDE prompts already.' }
      }
      const drawn = drawSpec(spec, target, apply, { preset })
      return { ...drawn, message: spec.message }
    }
    const counts = (s, drawnFrom) => {
      const { notes, lines } = slateParts(s)
      const was = slateParts(drawnFrom)
      return { notes: notes.size - was.notes.size, lines: lines.size - was.lines.size }
    }
    const url = (shareId) => new URL('/canvas/' + shareId, deps.appOrigin()).href
    if (input.shareId === undefined) {
      const { user, placement } = where
      const name = (input.name ?? spec.name).toString().trim().slice(0, 200) || spec.name
      await teamLook(user.orgId)
      const drawn = draw({ options: { name, description: '' }, nodes: [] })
      const report = securityReport(drawn.slate)
      const sizes = counts(drawn.slate, { nodes: [] })
      const typed = Object.keys(report.security.notes).length + Object.keys(report.security.lines).length
      if (mode === 'preview') return { ok: true, mode, shareId: null, url: null, revision: 0, ...sizes, typed, findings: report.findings, message: drawn.message }
      const shareId = await deps.generateShareId()
      const row = privateSlateDocument({ content: { options: drawn.slate.options, nodes: drawn.slate.nodes }, id: deps.newId(), user: placement?.projectId ? { _id: user._id, orgId: placement.orgId } : user, shareId, now: now() })
      row.security = canonicalSecurity(report.security)
      if (placement?.projectId) row.projectId = placement.projectId
      const made = await deps.saveCore.create({ row, actor: principal, source: 'security' })
      return { ok: true, mode, shareId, url: url(shareId), revision: made.revision, ...sizes, typed, findings: report.findings, message: drawn.message }
    }
    const { slate } = where
    await teamLook(slate.orgId)
    const first = draw(slate)
    // (nothing to add: nothing is saved either)
    if (mode === 'preview' || !first.applied.length) {
      const report = securityReport(first.slate)
      return { ok: true, mode, shareId: slate.shareId, url: url(slate.shareId), revision: slate.revision ?? 0, ...counts(first.slate, slate), typed: Object.keys(report.security.notes).length + Object.keys(report.security.lines).length, findings: report.findings, message: first.message }
    }
    let result
    let saved
    try {
      saved = await deps.saveCore.save({
        slateId: slate._id,
        actor: principal,
        source: 'security',
        expectedRevision: slate.revision ?? 0,
        conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
        build(current) {
          result = { ...draw(current), from: current }
          return { set: { nodes: result.slate.nodes, security: { ...canonicalSecurity(securityReport(result.slate).security), changed: (current.revision ?? 0) + 1 } } }
        },
      })
    } catch (error) {
      conflict(error)
    }
    await recordRuns(deps, principal, slate, saved.revision, result.applied, { idempotencyKey, now, message: 'Security', replaced: deps.replaced?.of(slate._id, result.from.nodes, result.slate.nodes) })
    const report = securityReport(result.slate)
    return { ok: true, mode, shareId: slate.shareId, url: url(slate.shareId), revision: saved.revision, ...counts(result.slate, result.from), typed: Object.keys(report.security.notes).length + Object.keys(report.security.lines).length, findings: report.findings, message: result.message }
  },
})

export default [securityGet, securitySet, securityDraw]
