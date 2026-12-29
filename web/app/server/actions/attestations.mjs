// Signed-off diagram versions (server/attestations): mark a version as reviewed, read a slate's
// records, and read one record by its id (the verifier's public part for anyone). Free on every
// plan. A diagram from another tool comes in through slates.importDiagram (slate-diagram-import.mjs):
// its new slate remembers the file (importedFrom), and a sign-off of it names the file and its hash.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { fileSha256 } from '../attestations/core.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { canonicalSecurity } from '../../imports/api/common/security/model.mjs'

const attestationId = { type: 'string', minLength: 17, maxLength: 40, pattern: '^[A-Za-z0-9]+$', description: 'The signed-off version\'s id (the part after /verify/).' }
const hash = { type: 'string', pattern: '^[0-9a-f]{64}$' }

const record = {
  type: 'object',
  properties: {
    attestationId: { type: 'string' },
    contentHash: { ...hash, description: 'SHA-256 of the version\'s canonical slate JSON (the bytes of slate.json).' },
    algorithm: { type: 'string', enum: ['sha256'] },
    canonicalVersion: { type: 'integer', description: '2 when questions people sent from their phones were left out of the version, else 1.' },
    leftOut: { type: 'object', properties: { questions: { type: 'integer', description: 'How many questions people sent from their phones were left out.' } }, required: ['questions'] },
    reviewer: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    reviewedAt: { type: 'string', format: 'date-time' },
    seq: { type: 'integer', minimum: 1, description: 'Which sign-off of the slate this is.' },
    revision: { type: 'integer', minimum: 0, description: 'The slate\'s revision that was signed off.' },
    selfReview: { type: 'boolean', description: 'The save log names the person who signed off among those who changed the slate since its last sign-off. false does not prove they made no change: read ownChange.' },
    ownChange: { type: 'string', enum: ['yes', 'no', 'unconfirmed'], description: 'Whether the person who signed off also changed what is on the slate since its last sign-off (not who may open or copy it). no: certain. unconfirmed: the save log cannot tell, never read it as no. Absent on a record that does not say.' },
    statement: { type: 'string', description: 'The reviewer\'s own statement that they made no changes. Theirs, not checked by Slatebox; it never makes ownChange no.' },
    notesHidden: { type: 'boolean', description: 'Whether a board on the slate hid notes from the person who signed off at that moment. Left out on older records: not known.' },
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
    changedByCount: { type: 'integer', minimum: 0, description: 'For someone outside the slate\'s team, in place of changedBy: how many people changed the slate since its last sign-off.' },
    imported: { type: 'object', properties: { format: { type: 'string' }, fileName: { type: 'string' }, fileSha256: hash, sourceUrl: { type: 'string', description: 'Where the original lives (a board in another tool).' } } },
    contentBytes: { type: 'integer' },
    downloads: {
      type: 'object',
      description: 'Signed download addresses, valid for an hour: the JSON, the picture, the PDF report and the evidence bundle.',
      properties: { 'slate.json': { type: 'string' }, 'picture.png': { type: 'string' }, 'report.pdf': { type: 'string' }, 'evidence.zip': { type: 'string' }, expiresAt: { type: 'string' } },
    },
    filesNote: { type: 'string', description: 'Why there are no downloads right now, where there would be some: a board on the slate still hides some notes.' },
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
      noChanges: { type: 'boolean', description: 'The reviewer states that they made no changes since the last sign-off. Kept as their own statement; refused when the save log names them.' },
      withoutQuestions: { type: 'boolean', description: 'The reviewer was told that questions people sent from their phones are left out of the signed version. Needed on a slate that has some (attestations.list current.canonicalVersion is 2).' },
      expectedHash: { ...hash, description: 'The hash of the version the reviewer looked at (attestations.list current.contentHash).' },
    },
    required: ['shareId', 'note'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { ok: { type: 'boolean' }, attestation: record }, required: ['ok', 'attestation'] },
  failure: { code: 'attest_failed', message: 'The version could not be signed off. Try again.' },
  handler(principal, input, { deps, inPage }) {
    return deps.attestations.attest(principal, input, { inPage })
  },
})

export const attestationsList = defineAction({
  id: 'attestations.list',
  title: 'Signed-off versions',
  description:
    'A slate\'s signed-off versions, newest first, and whether it is signed off as saved now. Each: who signed it off, when, their note, sources, hash, whether the reviewer changed the slate themselves, and signed download addresses (JSON, PNG, PDF and an evidence bundle). current says the hash of the slate as saved now and whether that version is signed off; chain says whether the slate\'s chain of sign-offs checks out.',
  // The app's Versions panel, and a token's (slates:read): its own MCP tool, not a line of the exec tool's description,
  // which has no room left for another namespace (client-render.mjs TOOL_ONLY_TOOLSETS, DESCRIPTION_BUDGET).
  toolset: 'signoffs',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/attestations', operationId: 'listAttestations' } },
  tool: { name: 'list_signed_off_versions', title: 'List a slate\'s signed-off versions', description: 'List the signed-off versions of a slate: who signed each off and when, and whether the slate as saved now is signed off and its chain checks out.' },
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
      current: { type: 'object', properties: { revision: { type: 'integer' }, contentHash: hash, canonicalVersion: { type: 'integer' }, leftOut: { type: 'object', properties: { questions: { type: 'integer', description: 'How many questions people sent from their phones a sign-off now would leave out.' } }, required: ['questions'] }, reviewed: { type: 'boolean' }, ownChange: { type: 'string', enum: ['yes', 'no', 'unconfirmed'], description: 'What a sign-off by this person now would say about their own changes to what is on the slate.' }, statement: { type: 'string', description: 'The statement they may add when it is unconfirmed.' }, hidesNotes: { type: 'boolean', description: 'true, for a person who may sign it off, while a board on the slate still hides some notes: they are part of what is signed.' } }, required: ['revision', 'contentHash', 'reviewed'] },
      chain: { type: 'object', properties: { ok: { type: 'boolean' }, checked: { type: 'integer' }, problem: { type: ['object', 'null'] } }, required: ['ok'] },
      keptDays: { type: ['integer', 'null'] },
      attestations: { type: 'array', items: record },
    },
    required: ['shareId', 'current', 'chain', 'attestations'],
  },
  handler(principal, input, { deps, inPage }) {
    return deps.attestations.list(principal, input, { inPage })
  },
})

export const attestationsGet = defineAction({
  id: 'attestations.get',
  title: 'Signed-off version',
  description:
    'One signed-off version by its id, and whether its chain of sign-offs checks out. Anyone with the id reads its public part: the hash, who signed it off, when, whether the chain of sign-offs checks out. Someone who can open the slate also reads the note, the sources and the slate\'s name, and download addresses when they can edit the slate, are in its team, or the version is the slate as it is now. On the public check page (/verify/<id>) a visitor reads all of it only for a slate that is public now and was public when it was signed off.',
  toolset: 'signoffs',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  // Anyone else reads the public part on /verify/<id> (and /verify/<id>.json).
  mounts: { ddp: true, http: { method: 'GET', path: '/attestations/{attestationId}', operationId: 'getAttestation' } },
  tool: { name: 'get_signed_off_version', title: 'Check a signed-off version', description: 'Check one signed-off version by its id: its hash, who signed it off and when, and whether its chain of sign-offs checks out.' },
  input: { type: 'object', properties: { attestationId }, required: ['attestationId'], additionalProperties: false },
  output: record,
  handler(principal, input, { deps, inPage }) {
    return deps.attestations.get(principal, input, { inPage })
  },
})

export const attestationsContent = defineAction({
  id: 'attestations.content',
  title: 'Signed-off version content',
  description: 'The frozen canonical JSON of a signed-off version (the bytes its hash is of), for someone who can edit the slate or is in its team, or for any reader when the version is the slate as it is now. Refused with 409 content_mismatch when the stored version no longer matches its hash.',
  toolset: 'slates',
  kind: 'read',
  principals: ['person', 'guest'],
  // A token downloads the same bytes from its record's downloads['slate.json'] (attestations.get).
  mounts: { ddp: true },
  input: { type: 'object', properties: { attestationId }, required: ['attestationId'], additionalProperties: false },
  output: { type: 'object', properties: { json: { type: 'string' }, contentHash: hash }, required: ['json'] },
  async handler(principal, input, { deps, inPage }) {
    const json = await deps.attestations.content(principal, input.attestationId, { inPage })
    return { json, contentHash: fileSha256(Buffer.from(json, 'utf8')) }
  },
})

// Versions › Restore loads a version's notes and lines onto the canvas (the canvas saves them as
// any edit). The security properties are not on the canvas: this writes the version's properties
// through the save core, replacing the slate's. Properties for notes the canvas has not saved yet
// are kept and apply once it does (security.get reads only the notes and lines a slate holds).
export const attestationsRestoreSecurity = defineAction({
  id: 'attestations.restoreSecurity',
  title: 'Restore a signed-off version\'s security properties',
  description: 'Set the slate\'s security properties to those of a signed-off version (Versions › Restore), for someone who can edit the slate.',
  toolset: 'slates',
  kind: 'write',
  principals: ['person'],
  mounts: { ddp: true },
  audit: { inside: 'the save core records the slate edited (server/audit/slate-entries.mjs)' },
  input: { type: 'object', properties: { attestationId }, required: ['attestationId'], additionalProperties: false },
  output: { type: 'object', properties: { ok: { type: 'boolean' }, shareId: { type: 'string' }, revision: { type: 'integer' } }, required: ['ok', 'shareId'] },
  async handler(principal, input, { deps, inPage }) {
    const { json, shareId } = await deps.attestations.contentFor(principal, input.attestationId, { inPage })
    const found = await deps.resolveSlateForUser(shareId, principal.userId, { inPage: inPage === true })
    if (!found?.canEdit || !found.slate) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const { slate } = found
    const kept = JSON.parse(json)?.slate?.security
    const saved = await deps.saveCore.save({
      slateId: slate._id,
      actor: principal,
      source: 'security',
      conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
      build(current) {
        const { changed: _changed, ...model } = canonicalSecurity(kept && typeof kept === 'object' ? kept : {})
        return { set: { security: { ...model, changed: (current.revision ?? 0) + 1 } } }
      },
    })
    return { ok: true, shareId, revision: saved?.revision ?? slate.revision ?? 0 }
  },
})

export default [slatesAttest, attestationsList, attestationsGet, attestationsContent, attestationsRestoreSecurity]
