// infographics.facts.get and infographics.facts.update (docs/infographics-contract.md §12 I3): the facts an
// infographic slate's notes cite (cite), and one fact changed as ONE ordinary edit: the cite of every note citing it and
// the text of each such note that shows the number. No reflow, no listener: the person's moves and restyles stay.
// A new number with no new source is flagged changed (unsourced until a source is given).
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { loadSlate } from '../slate-access.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { editableSlate, refuseOwnDrawing } from '../slate-import-core.mjs'
import { CITE_KEY, CITE_MAX_FACTS, CITE_SOURCE_KINDS, CITE_STATUS, SLATE_KEY } from '../../../imports/api/common/infographics/contract.mjs'
import { citeOfNode, citeSource, citesOf, parseNumber, readRecord, replaceDisplay, showsDisplay } from '../../../imports/api/common/infographics/model.mjs'
import { installedSupport } from '../../../imports/api/common/infographics/compile.mjs'
import { landOnSlate } from '../../infographics/land.mjs'
import { TOOLSET } from './shared.mjs'
import { readerNotices } from '../../common/slate-for-reader.mjs'

const FACT_ID = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }
const sourceSchema = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: [...CITE_SOURCE_KINDS] },
    ref: { type: 'string', minLength: 1, maxLength: 2000, description: 'url: the http(s) address; doc: the document, slate or person.' },
    title: { type: 'string', minLength: 1, maxLength: 200 },
  },
  required: ['kind'],
  additionalProperties: false,
}
const factOutput = {
  type: 'object',
  properties: {
    id: { type: 'string' }, text: { type: 'string' }, display: { type: 'string' }, value: { type: 'number' },
    status: { type: 'string', enum: [...CITE_STATUS] }, source: { type: 'object' }, noteIds: { type: 'array', items: { type: 'string' } },
  },
}

/** A cited fact as the API answers it. */
const asOutput = (fact) => ({
  id: fact.id, text: fact.text || fact.display, display: fact.display, ...(Number.isFinite(fact.value) && { value: fact.value }),
  status: CITE_STATUS.includes(fact.status) ? fact.status : 'unsourced', source: fact.source || null, noteIds: fact.noteIds || [],
})

/**
 * The operations that change one fact on a slate: each citing note's cite (where the engine keeps cite) and its text
 * where it shows the old number, and (where the engine keeps no cite) the provenance's fact sheet, so the facts read
 * back the same. → { operations, fact } or null when no note cites the fact.
 */
export function factEdit(slate, factId, { display, source }, { support = installedSupport() } = {}) {
  const cited = citesOf(slate).find((f) => f.id === factId)
  if (!cited) return null
  const nextDisplay = display !== undefined ? String(display).slice(0, 80) : cited.display
  const changedNumber = display !== undefined && nextDisplay !== cited.display
  const nextSource = source !== undefined ? citeSource({ ...source, kind: source.kind === 'url' ? 'url' : 'document' }) : cited.source || null
  const value = parseNumber(nextDisplay)
  // a new number keeps its source only when a source is given with it
  const status = source !== undefined ? (nextSource ? 'sourced' : 'unsourced') : changedNumber ? 'changed' : cited.status
  // a changed or unsourced number carries no source (none confirmed); a sourced one keeps or takes its source
  const fact = { id: cited.id, text: cited.text, display: nextDisplay, ...(value != null ? { value } : {}), status, ...(status === 'sourced' && nextSource ? { source: nextSource } : {}) }
  const byId = new Map((slate.nodes || []).map((n) => [String(n?.options?.id), n.options]))
  const operations = []
  for (const noteId of cited.noteIds) {
    const o = byId.get(String(noteId))
    if (!o) continue
    const changes = {}
    const text = String(o.text ?? '')
    if (changedNumber && cited.display && showsDisplay(text, cited.display)) changes.text = replaceDisplay(text, cited.display, nextDisplay)
    if (support[CITE_KEY]) {
      const cite = citeOfNode(o) || { facts: [] }
      const facts = cite.facts.some((f) => f.id === factId) ? cite.facts.map((f) => (f.id === factId ? { ...fact, text: f.text || fact.text } : f)) : cite.facts.length < CITE_MAX_FACTS ? [...cite.facts, fact] : cite.facts
      changes[CITE_KEY] = { facts: facts.map(({ noteIds, ...f }) => f) }
    }
    if (Object.keys(changes).length) operations.push({ kind: 'update_nodes', target: { ids: [String(noteId)] }, changes })
  }
  // without cite on the notes, the provenance's fact sheet is where the facts are read back from (citesOf's fallback)
  const record = readRecord(slate)
  if (!support[CITE_KEY] && record) {
    const content = structuredClone(record.provenance.content)
    const sheet = (content.facts || []).find((f) => f.id === factId)
    if (sheet) {
      sheet.display = nextDisplay
      if (value != null) sheet.value = value
      if (status === 'sourced' && nextSource) {
        sheet.status = 'sourced'
        sheet.source = nextSource.kind === 'url' ? { kind: 'url', ref: nextSource.ref, ...(nextSource.title && { title: nextSource.title }) } : { kind: 'document', ...(nextSource.ref && { ref: nextSource.ref }), ...(nextSource.title && { title: nextSource.title }) }
      } else if (status !== 'sourced') {
        sheet.status = 'unsourced'
        sheet.source = { kind: 'none' }
        delete sheet.approved
      }
      operations.push({ kind: 'update_slate', changes: { [SLATE_KEY]: { ...record, provenance: { ...record.provenance, content } } } })
    }
  }
  return { operations, fact: { ...fact, noteIds: cited.noteIds } }
}

const get = defineAction({
  id: 'infographics.facts.get',
  title: 'Read the facts on a slate',
  description: 'The facts an infographic slate\'s notes show, each with its source and the notes that show it (gathered from the notes\' cite). status: sourced, unsourced, or changed (its number was edited and its source not confirmed). Change one with infographics.facts.update.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/facts', operationId: 'getSlateFacts' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: { type: 'object', properties: { ok: { type: 'boolean' }, shareId: { type: 'string' }, revision: { type: 'integer' }, facts: { type: 'array', items: factOutput } }, required: ['ok', 'shareId', 'facts'] },
  load: loadSlate(false),
  tool: { name: 'get_slate_facts', title: 'Read the facts on a slate', description: 'The facts a slate\'s notes show, each with its source and the notes that show it.' },
  async handler(_principal, input, { resource: slate }) {
    const notices = readerNotices(slate)
    return { status: 200, body: { ok: true, shareId: slate.shareId, revision: slate.revision ?? 0, facts: citesOf(slate).map(asOutput), ...(notices.length && { warnings: notices }) } }
  },
})

const update = defineAction({
  id: 'infographics.facts.update',
  title: 'Change a fact on a slate',
  description: 'Change one fact a slate\'s notes show: its number as printed (display) and/or its source. One ordinary edit: the notes that show the number take the new one, and their cite the new fact; nothing else moves. A new number with no source given is flagged changed until a source is given. Pass the slate\'s revision as expectedRevision (409 slate_changed when it moved on). On a slate an agent\'s edit is a suggestion people keep or discard unless a person lets it edit directly.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'PATCH', path: '/slates/{shareId}/facts', operationId: 'updateSlateFact' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      factId: FACT_ID,
      display: { type: 'string', minLength: 1, maxLength: 80, description: 'The number as it is printed ("62%", "$4.2M").' },
      source: sourceSchema,
      expectedRevision: { type: 'integer', minimum: 0, description: 'The revision you read (infographics.facts.get or slates.get).' },
    },
    required: ['shareId', 'factId', 'expectedRevision'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { ok: { type: 'boolean' }, shareId: { type: 'string' }, revision: { type: 'integer' }, outcome: { type: 'string', enum: ['saved', 'suggested', 'preview'] }, fact: factOutput, suggestions: { type: 'array', items: { type: 'object' } }, message: { type: 'string' } },
    required: ['ok', 'shareId', 'revision', 'outcome', 'message'],
  },
  failure: { code: 'fact_update_failed', message: 'The fact could not be changed. Retry with the same key.' },
  tool: { name: 'update_slate_fact', title: 'Change a fact on a slate', description: 'Change one fact a slate\'s notes show (its number and/or source) as one ordinary edit; a new number without a source is flagged changed.' },
  async handler(principal, input, ctx) {
    if (input.display === undefined && input.source === undefined) throw problem(400, 'invalid_request', 'Give display, source or both.')
    if (input.source?.kind === 'url' && !/^https?:\/\/\S+$/.test(String(input.source.ref || ''))) throw problem(400, 'invalid_request', 'A url source gives its http or https address as ref.', { details: { field: 'source.ref' } })
    const slate = await editableSlate(principal, input.shareId, ctx.deps)
    refuseOwnDrawing(slate, 'a fact')
    if ((slate.revision ?? 0) !== input.expectedRevision) throw problem(409, 'slate_changed', 'The slate changed since you read it. Read it again and retry.', { details: { revision: slate.revision ?? 0 } })
    const edit = factEdit(slate, input.factId, input)
    if (!edit) throw problem(404, 'no_fact', `No note on this slate shows the fact ${input.factId}.`)
    const landed = await landOnSlate(principal, slate, edit.operations, ctx, { message: `Changed the fact ${input.factId}` })
    const said = edit.fact.status === 'changed' ? ' Its number changed without a source: it is flagged until a source is given.' : ''
    return {
      status: landed.status,
      body: {
        ok: true, shareId: slate.shareId, revision: landed.body.revision ?? slate.revision ?? 0, outcome: landed.body.outcome, fact: asOutput(edit.fact),
        ...(landed.body.suggestions && { suggestions: landed.body.suggestions }),
        message: `${landed.body.outcome === 'suggested' ? 'Suggested' : landed.body.outcome === 'preview' ? 'Would change' : 'Changed'} ${input.factId} on ${edit.operations.filter((op) => op.kind === 'update_nodes').length} notes.${said}`,
      },
    }
  },
})

export default [get, update]
