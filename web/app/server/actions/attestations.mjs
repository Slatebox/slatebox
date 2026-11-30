// Signed-off diagram versions (server/attestations): mark a version as reviewed, read a slate's
// records, read one record by its id (the verifier's public part for anyone), and import a
// draw.io, Visio or Lucid diagram as a slate to sign off. Free on every plan.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { privateSlateDocument } from '../private-slate-document.mjs'
import { DiagramImportError, IMPORT_LIMITS, formatOf, graphPlans, readDiagram } from '../attestations/diagram-import.mjs'
import { fileSha256 } from '../attestations/core.mjs'

const attestationId = { type: 'string', minLength: 17, maxLength: 40, pattern: '^[A-Za-z0-9]+$', description: 'The signed-off version\'s id (the part after /verify/).' }
const hash = { type: 'string', pattern: '^[0-9a-f]{64}$' }

const record = {
  type: 'object',
  properties: {
    attestationId: { type: 'string' },
    contentHash: { ...hash, description: 'SHA-256 of the version\'s canonical slate JSON (the bytes of slate.json).' },
    algorithm: { type: 'string', enum: ['sha256'] },
    canonicalVersion: { type: 'integer' },
    reviewer: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    reviewedAt: { type: 'string', format: 'date-time' },
    seq: { type: 'integer', minimum: 1, description: 'Which sign-off of the slate this is.' },
    revision: { type: 'integer', minimum: 0, description: 'The slate\'s revision that was signed off.' },
    selfReview: { type: 'boolean', description: 'The person who signed off also changed the slate since its last sign-off.' },
    entryHash: hash,
    chain: hash,
    previous: hash,
    slateDeleted: { type: 'boolean' },
    verifyUrl: { type: 'string', format: 'uri' },
    expiresAt: { type: ['string', 'null'], description: 'When the record is removed (null: kept until removed by hand).' },
    chainOk: { type: 'boolean' },
    shareId: { type: 'string' },
    name: { type: 'string' },
    note: { type: 'string' },
    sources: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', enum: ['commit', 'link'] }, url: { type: 'string' }, sha: { type: 'string' }, label: { type: 'string' } }, required: ['kind', 'url'] } },
    changedBy: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, agent: { type: 'boolean' } }, required: ['name'] } },
    imported: { type: 'object', properties: { format: { type: 'string' }, fileName: { type: 'string' }, fileSha256: hash } },
    contentBytes: { type: 'integer' },
    downloads: {
      type: 'object',
      description: 'Signed download addresses, valid for an hour: the JSON, the picture, the PDF report and the evidence bundle.',
      properties: { 'slate.json': { type: 'string' }, 'picture.png': { type: 'string' }, 'report.pdf': { type: 'string' }, 'evidence.zip': { type: 'string' }, expiresAt: { type: 'string' } },
    },
    access: { type: 'string', enum: ['full', 'public'] },
  },
  required: ['attestationId', 'contentHash', 'reviewer', 'reviewedAt', 'seq', 'revision', 'selfReview', 'verifyUrl'],
}

export const slatesAttest = defineAction({
  id: 'slates.attest',
  title: 'Mark as reviewed',
  description:
    'Sign off the slate as it is saved now: freezes this version, and records who reviewed it, when, a review note, its sources (links and commits; commit links on its notes are added) and the SHA-256 of its canonical JSON. The record is kept for at least 24 months, is chained to the slate\'s earlier sign-offs, is entered in the activity log as diagram.attested, and has a public page (/verify/<id>) where anyone can check a copy of the file. It is flagged when the reviewer also changed the slate since its last sign-off. A person signs off: an agent\'s token cannot. With expectedHash, refused with 409 slate_changed when the slate is no longer the version the reviewer saw.',
  toolset: 'slates',
  kind: 'write',
  principals: ['person'],
  mounts: { ddp: true },
  audit: { inside: 'the attestation core records diagram.attested (server/attestations/core.mjs)' },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      note: { type: 'string', minLength: 1, maxLength: 4000, description: 'What was checked, and why this version is right.' },
      sources: {
        type: 'array',
        maxItems: 20,
        items: { type: 'object', properties: { url: { type: 'string', maxLength: 500 }, label: { type: 'string', maxLength: 120 } }, required: ['url'], additionalProperties: false },
        description: 'Links this version comes from: a commit, a pull request, a ticket (https only).',
      },
      expectedHash: { ...hash, description: 'The hash of the version the reviewer looked at (attestations.list current.contentHash).' },
    },
    required: ['shareId', 'note'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { ok: { type: 'boolean' }, attestation: record }, required: ['ok', 'attestation'] },
  failure: { code: 'attest_failed', message: 'The version could not be signed off. Try again.' },
  handler(principal, input, { deps }) {
    return deps.attestations.attest(principal, input)
  },
})

export const attestationsList = defineAction({
  id: 'attestations.list',
  title: 'Signed-off versions',
  description:
    'The signed-off versions of a slate, newest first: who signed each off, when, their note, sources, hash, whether the reviewer changed the slate themselves, and signed download addresses (JSON, PNG, PDF and an evidence bundle). current says the hash of the slate as saved now and whether that version is signed off; chain says whether the slate\'s chain of sign-offs checks out.',
  toolset: 'slates',
  kind: 'read',
  principals: ['person', 'guest'],
  // The app's Versions panel. Not yet on /api/v1, MCP or exec: the exec tool's description has no room
  // left for another namespace (client-render.mjs DESCRIPTION_BUDGET).
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, limit: { type: 'integer', minimum: 1, maximum: 100 } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      current: { type: 'object', properties: { revision: { type: 'integer' }, contentHash: hash, reviewed: { type: 'boolean' } }, required: ['revision', 'contentHash', 'reviewed'] },
      chain: { type: 'object', properties: { ok: { type: 'boolean' }, checked: { type: 'integer' }, problem: { type: ['object', 'null'] } }, required: ['ok'] },
      keptDays: { type: ['integer', 'null'] },
      attestations: { type: 'array', items: record },
    },
    required: ['shareId', 'current', 'chain', 'attestations'],
  },
  handler(principal, input, { deps }) {
    return deps.attestations.list(principal, input)
  },
})

export const attestationsGet = defineAction({
  id: 'attestations.get',
  title: 'Signed-off version',
  description:
    'One signed-off version by its id. Anyone with the id reads its public part: the hash, who signed it off, when, whether the chain of sign-offs checks out. Someone who can open the slate (or anyone, for a public slate) also reads the note, the sources, the slate\'s name and download addresses.',
  toolset: 'slates',
  kind: 'read',
  principals: ['person', 'guest'],
  // Anyone else reads the public part on /verify/<id> (and /verify/<id>.json).
  mounts: { ddp: true },
  input: { type: 'object', properties: { attestationId }, required: ['attestationId'], additionalProperties: false },
  output: record,
  handler(principal, input, { deps }) {
    return deps.attestations.get(principal, input)
  },
})

export const attestationsContent = defineAction({
  id: 'attestations.content',
  title: 'Signed-off version content',
  description: 'The frozen canonical JSON of a signed-off version (the bytes its hash is of), for someone who can open the slate.',
  toolset: 'slates',
  kind: 'read',
  principals: ['person', 'guest'],
  // A token downloads the same bytes from its record's downloads['slate.json'].
  mounts: { ddp: true },
  input: { type: 'object', properties: { attestationId }, required: ['attestationId'], additionalProperties: false },
  output: { type: 'object', properties: { json: { type: 'string' }, contentHash: hash }, required: ['json'] },
  async handler(principal, input, { deps }) {
    const json = await deps.attestations.content(principal, input.attestationId)
    return { json, contentHash: fileSha256(Buffer.from(json, 'utf8')) }
  },
})

const importProblem = (error) => {
  if (!(error instanceof DiagramImportError)) return error
  const status = error.code === 'diagram_too_large' ? 413 : error.code === 'diagram_unsupported' ? 415 : 422
  return problem(status, error.code, error.message)
}

export const diagramsImport = defineAction({
  id: 'attestations.importDiagram',
  title: 'Import a diagram',
  description:
    'Make a new private slate from a draw.io (.drawio or .xml, compressed or not), Visio (.vsdx) or Lucid (.csv export) file: its shapes become notes where they were drawn (Lucid\'s CSV has no positions, so its notes are laid out again), its connectors become lines with their labels and arrows, and every page is drawn side by side. The slate remembers the file\'s name and SHA-256, and a sign-off of it (slates.attest) records them. data is the file as base64 (at most 5 MB). Refused with 422 diagram_invalid for a file that is not a diagram, 413 diagram_too_large past 5 MB or 1,000 shapes, 415 diagram_unsupported for another kind of file. mode "preview" says what would be drawn without saving.',
  toolset: 'slates',
  kind: 'write',
  principals: ['person'],
  mounts: { ddp: true },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  bodyLimit: '8mb',
  input: {
    type: 'object',
    properties: {
      fileName: { type: 'string', minLength: 1, maxLength: 200, description: 'The file\'s name; its extension names the format when format is left out.' },
      format: { type: 'string', enum: ['drawio', 'visio', 'lucid'] },
      data: { type: 'string', minLength: 1, maxLength: 7_000_000, description: 'The file, base64.' },
      name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (else the diagram\'s first page, else the file name).' },
      projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the slate in this project or folder (you need to be an editor of it).' },
    },
    required: ['fileName', 'data'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      mode: { type: 'string', enum: ['save', 'preview'] },
      shareId: { type: ['string', 'null'] },
      url: { type: ['string', 'null'] },
      format: { type: 'string' },
      notes: { type: 'integer' },
      lines: { type: 'integer' },
      fileSha256: hash,
      warnings: { type: 'array', items: { type: 'string' } },
      message: { type: 'string' },
    },
    required: ['ok', 'mode', 'shareId', 'format', 'notes', 'lines', 'fileSha256', 'message'],
  },
  failure: { code: 'diagram_import_failed', message: 'The diagram could not be imported. Retry with the same key.' },
  async handler(principal, input, { deps, mode, now }) {
    const user = await deps.loadUser(principal.userId)
    if (!user || user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
    const format = formatOf(input.fileName, input.format)
    if (!format) throw problem(415, 'diagram_unsupported', 'Choose a draw.io (.drawio, .xml), Visio (.vsdx) or Lucid (.csv) file.')
    if (!/^[A-Za-z0-9+/=\s]+$/.test(input.data)) throw problem(400, 'invalid_request', 'data is the file as base64.', { details: { field: 'data' } })
    const bytes = Buffer.from(input.data, 'base64')
    if (bytes.length > IMPORT_LIMITS.bytes) throw problem(413, 'diagram_too_large', 'The file is larger than 5 MB.')
    let drawn
    try {
      drawn = graphPlans(readDiagram(format, bytes))
    } catch (error) {
      throw importProblem(error)
    }
    const sha256 = fileSha256(bytes)
    const stem = input.fileName.replace(/\.[A-Za-z0-9]{1,8}$/, '').trim()
    const name = (input.name ?? drawn.title ?? stem ?? 'Imported diagram').toString().trim().slice(0, 200) || 'Imported diagram'
    let slate = { options: { name, description: '' }, nodes: [] }
    for (const plan of drawn.plans) {
      try {
        slate = deps.applySlateOperationPlanToJSON(slate, plan, { userMessage: 'Import a diagram', requireMatches: true }).slate
      } catch (error) {
        throw problem(422, 'diagram_invalid', `The diagram could not be drawn: ${error.message}`)
      }
    }
    const label = { drawio: 'draw.io', visio: 'Visio', lucid: 'Lucid' }[format]
    const message = `Imported a ${label} diagram: ${drawn.notes} note${drawn.notes === 1 ? '' : 's'}, ${drawn.lines} line${drawn.lines === 1 ? '' : 's'}.`
    const body = { ok: true, format, notes: drawn.notes, lines: drawn.lines, fileSha256: sha256, warnings: drawn.warnings, message }
    if (mode === 'preview') return { status: 200, body: { ...body, shareId: null, url: null } }
    const placement = input.projectId !== undefined ? await deps.placeSlate(user, input.projectId, { token: principal.kind === 'agent' }) : null
    const shareId = await deps.generateShareId()
    const at = now()
    const row = privateSlateDocument({ content: { options: slate.options, nodes: slate.nodes }, id: deps.newId(), user: placement?.projectId ? { _id: user._id, orgId: placement.orgId } : user, shareId, now: at })
    if (placement?.projectId) row.projectId = placement.projectId
    row.importedFrom = { format: label, fileName: input.fileName.slice(0, 200), sha256, at: new Date(at) }
    await deps.saveCore.create({ row, actor: principal, source: 'import-diagram' })
    return { status: 201, body: { ...body, shareId, url: new URL(`/canvas/${shareId}`, deps.appOrigin()).href } }
  },
})

export default [slatesAttest, attestationsList, attestationsGet, attestationsContent, diagramsImport]
