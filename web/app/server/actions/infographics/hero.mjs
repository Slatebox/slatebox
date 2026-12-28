// infographics.hero (P2-6, docs/infographics-contract.md §5.3): the optional hero picture of a slate's infographic,
// made by the image model an administrator bound to Infographic hero images (unbound: the one that makes images),
// with no text in it. Made once for the look picked; then at most heroRegenerations new ones (3 unless the operator
// or the administrator says otherwise). Each picture is one of the person's free agent requests, then Pro credits, a
// balance or their own key. It lands as every edit does (an agent's as a suggestion), with its "Agent-drawn image"
// label and, unless credit is false, a credit line naming the model; the record keeps the model and the date.
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { refuseOwnDrawing, unpausedSlate } from '../slate-import-core.mjs'
import { makeHero } from '../../infographics/pipeline.mjs'
import { landedOf } from '../../infographics/kept.mjs'
import { landOnSlate } from '../../infographics/land.mjs'
import { readersSlate } from './plan.mjs'
import { TOOLSET, configOf, costOutput, insideAsk, landing, noInfographic, recordOf, run, sayingUncharged, serviceOf } from './shared.mjs'

const FAILURE = { code: 'infographic_hero_failed', message: 'The picture could not be made. Retry with the same key.' }

export default defineAction({
  id: 'infographics.hero',
  title: 'Make an infographic\'s hero picture',
  description: 'Make the hero picture at the top of a slate\'s infographic with the image model your administrator chose (no text in it: the words stay real notes), replacing the drawn hero. It carries an "Agent-drawn image" label and, unless credit is false, a line naming the model. An infographic gets its first picture and then up to 3 new ones (409 hero_cap after that). Each picture counts as one agent request; 403 hero_off when no image model is chosen.',
  toolset: TOOLSET,
  kind: 'write',
  openWorld: true,
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/infographic/hero', operationId: 'makeInfographicHero' } },
  modes: ['save', 'propose'],
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      credit: { type: 'boolean', description: 'Add the line "Image made by <model>" under the picture (default true).' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      mode: { type: 'string' },
      shareId: { type: 'string' },
      revision: { type: 'integer', minimum: 0 },
      outcome: { type: 'string', enum: ['saved', 'suggested'] },
      model: { type: 'string' },
      left: { type: 'integer', description: 'New pictures this infographic may still have.' },
      suggestions: { type: 'array', items: { type: 'object' } },
      cost: costOutput,
      message: { type: 'string' },
    },
    required: ['ok', 'shareId', 'outcome', 'message'],
  },
  failure: FAILURE,
  tool: {
    name: 'make_infographic_hero',
    title: 'Make an infographic\'s hero picture',
    description: 'Make the picture at the top of a slate\'s infographic with the chosen image model (no text in it), labeled as agent-drawn; a new one replaces the picture there. A first picture and up to 3 new ones per infographic.',
    // destructiveHint true (tool-hint audit, 2026-12-08): a new picture replaces the drawn one, an overwrite a host
    // should ask about first (the registry's rule, as style_presentation). The exec gate is unchanged.
    annotations: { destructiveHint: true },
  },
  handler: sayingUncharged(FAILURE, async (principal, input, ctx, kept) => {
    const service = serviceOf(ctx.deps)
    const config = configOf(service)
    const slate = await unpausedSlate(principal, input.shareId, ctx)
    refuseOwnDrawing(slate, 'an infographic')
    const record = recordOf(slate)
    if (!record) throw noInfographic(slate, 'This slate has no infographic. Make one with infographics.create.')
    const seen = recordOf(await readersSlate(slate, ctx.deps))?.content ?? {}
    const made = await run(() => makeHero({ principal, deps: service, config, now: ctx.now }, { slate, record, credit: input.credit, seen }))
    if (made.refused) {
      const code = { cap: 'hero_cap', off: 'hero_off' }[made.refused] || made.code || 'hero_refused'
      throw problem(made.status || 403, code, made.message, made.details ? { details: made.details } : undefined)
    }
    // on a balance, credits or the free requests there is a bill, settled as soon as the picture is placed or is not
    if (made.bill) kept.payer = { route: made.cost?.route, inside: insideAsk() }
    let landed
    try {
      landed = await landing(service, principal, ctx, { bill: made.bill, shareId: slate.shareId, mark: made.record.hero.noteId }, () =>
        landOnSlate(principal, slate, made.operations, ctx, { message: 'Made the hero picture', propose: ctx.mode === 'propose' }))
    } catch (error) {
      // on the slate all the same, and only the answer to placing it was lost: its picture stays
      if (landedOf(error) === 'made') throw error
      // nothing points at a picture whose note was not placed
      if (made.stored && ctx.deps.photos?.remove) await ctx.deps.photos.remove(made.stored).catch(() => {})
      // a picture that was not placed is not one of the infographic's
      await made.giveBack?.()
      throw error
    }
    const left = Math.max(0, config.heroRegenerations - made.record.hero.regenerations)
    return {
      status: landed.status,
      body: {
        ok: true, mode: ctx.mode, shareId: slate.shareId, revision: landed.body.revision ?? 0, outcome: landed.body.outcome,
        model: made.record.hero.model, left, ...(landed.body.suggestions && { suggestions: landed.body.suggestions }), ...(made.cost && { cost: made.cost }),
        message: `${landed.body.outcome === 'suggested' ? 'Suggested' : 'Placed'} a hero picture made by ${made.record.hero.model}. ${left ? `${left} new ${left === 1 ? 'picture' : 'pictures'} left for this infographic.` : 'That was the last new picture for this infographic.'}`,
      },
    }
  }),
})
