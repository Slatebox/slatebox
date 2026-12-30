// infographics.relayout (docs/infographics-contract.md §12 I3): an infographic slate (or some of its sections) laid
// out again from its facts as the notes cite them now, ALWAYS as a suggestion people keep or discard. The agent's
// choice, never a listener: a person's edits stay until they keep the suggestion.
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { refuseOwnDrawing, unpausedSlate } from '../slate-import-core.mjs'
import { citesOf } from '../../../imports/api/common/infographics/model.mjs'
import { heroStays, wantsPlace } from '../../infographics/hero.mjs'
import { notesIn, suggestOnSlate } from '../../infographics/land.mjs'
import { TOOLSET, noInfographic, recordOf, run, serviceOf } from './shared.mjs'

export default defineAction({
  id: 'infographics.relayout',
  title: 'Re-lay out an infographic slate from its facts',
  description: 'Lay an infographic slate out again from its facts as its notes cite them now (sectionIds: only those sections), as ONE suggestion people keep or discard; nothing changes until a person keeps it. For small changes edit the slate with edit_slate: an infographic is a slate. 404 no_infographic when the slate was not made as an infographic.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/infographic/relayout', operationId: 'relayoutInfographic' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      sectionIds: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }, description: 'Only these sections (default: the whole page).' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' }, shareId: { type: 'string' }, revision: { type: 'integer' },
      outcome: { type: 'string', enum: ['suggested', 'preview'] }, suggestions: { type: 'array', items: { type: 'object' } },
      operations: { type: 'array', items: { type: 'object' } }, message: { type: 'string' },
    },
    required: ['ok', 'shareId', 'outcome', 'message'],
  },
  failure: { code: 'infographic_relayout_failed', message: 'The slate could not be laid out again. Retry with the same key.' },
  tool: { name: 'relayout_infographic', title: 'Re-lay out an infographic slate from its facts', description: 'Lay an infographic slate (or some sections) out again from its cited facts, as one suggestion people keep or discard.' },
  async handler(principal, input, ctx) {
    const service = serviceOf(ctx.deps)
    const slate = await unpausedSlate(principal, input.shareId, ctx)
    refuseOwnDrawing(slate, 'an infographic')
    const record = recordOf(slate)
    if (!record) throw noInfographic(slate, 'This slate was not made as an infographic, so it has no facts to lay out again from.')
    const known = new Set((record.content.sections || []).map((s) => s.id))
    const unknown = (input.sectionIds || []).filter((id) => !known.has(id))
    if (unknown.length) throw problem(400, 'invalid_request', `Not a section of this infographic: ${unknown.join(', ')}.`, { details: { field: 'sectionIds' } })
    const facts = new Map(citesOf(slate).map((f) => [f.id, f]))
    const operations = heroStays(slate, record, (await run(() => service.relayout(slate, { sectionIds: input.sectionIds, facts, picture: wantsPlace(slate, record) }))).operations)
    const landed = await suggestOnSlate(principal, slate, operations, ctx, { message: 'Laid the infographic out again from its facts' })
    return {
      status: landed.status,
      body: {
        ok: true, shareId: slate.shareId, revision: landed.body.revision ?? slate.revision ?? 0, outcome: landed.body.outcome === 'preview' ? 'preview' : 'suggested',
        ...(landed.body.suggestions && { suggestions: landed.body.suggestions }), ...(ctx.mode === 'preview' && { operations }),
        message: `${landed.body.outcome === 'preview' ? 'Would suggest' : 'Suggested'} ${input.sectionIds?.length ? `${input.sectionIds.length} ${input.sectionIds.length === 1 ? 'section' : 'sections'}` : 'the page'} laid out again from its facts (${notesIn(operations)} notes), to keep or discard.`,
      },
    }
  },
})
