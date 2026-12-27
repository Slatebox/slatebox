// infographics.plan (docs/infographics-contract.md §8): the agent reads the person's words, pages, text or notes into
// a fact sheet (a source for every number; numbers no source holds are flagged for the person's yes) and plans the
// content; code lays out three variants and checks them. Nothing is drawn: the answer is the fact sheet, the content
// and the three previews, kept for 30 minutes under planId so infographics.create lands the one picked without
// asking the agent again. One agent request (the free agent allowance, then Pro credits or the person's own key).
import { compareUrlsFor } from '../../infographics/compare.mjs'
import { createHash } from 'node:crypto'
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { editableSlate, placementOn } from '../slate-import-core.mjs'
import { planInfographic } from '../../infographics/pipeline.mjs'
import { notesIn } from '../../infographics/land.mjs'
import { sourceCharsOf } from '../../infographics/cost.mjs'
import { TOOLSET, askFor, configOf, costOutput, factSheetOutput, frameInput, run, serviceOf, sourcesInput } from './shared.mjs'

/** The notes an infographic is made from: the selected ones (noteIds), else every note when fromSlate. */
export function notesFor(slate, input) {
  const nodes = (slate?.nodes || []).map((n) => ({ id: n?.options?.id, text: n?.options?.text ?? '' })).filter((n) => n.id && String(n.text).trim())
  if (input.noteIds?.length) {
    const wanted = new Set(input.noteIds)
    return nodes.filter((n) => wanted.has(n.id))
  }
  return input.fromSlate ? nodes : []
}

/** What the pipeline reads, from an action's input (and the slate it names, already checked). */
export function sourceArgs(input, slate) {
  const notes = slate ? notesFor(slate, input) : []
  // a brief that names Slatebox or a product it compares itself with is grounded in slatebox.com's compare pages
  const ground = compareUrlsFor(`${input.brief ?? ''}\n${input.text ?? ''}`, input.urls)
  return {
    ...(ground.length && { groundUrls: ground }),
    ...(input.brief && { brief: input.brief }),
    ...(input.text && { text: input.text }),
    ...(input.urls?.length && { urls: input.urls }),
    ...(notes.length && { notes, slate: { shareId: slate.shareId, name: slate.options?.name || '' } }),
  }
}

export const hasSources = (input) => Boolean(input.brief || input.text || input.urls?.length || input.noteIds?.length || input.fromSlate)

/**
 * The same sources asked for again within 30 minutes (a preview, then Keep; a retried call) reuse the plan made for
 * them: the person keeps what they saw, and pays once. → a key, by person, sources and frame.
 */
export const planKeyOf = (input, slate) => createHash('sha256').update(JSON.stringify([
  input.brief ?? null, input.text ?? null, input.urls ?? null, input.noteIds ?? null, Boolean(input.fromSlate), input.frame ?? null, slate?.shareId ?? null,
  // a plan made from the slate's notes is for the notes as they were: a changed slate is planned again
  input.noteIds?.length || input.fromSlate ? slate?.revision ?? 0 : null,
])).digest('hex')

export async function planFor(principal, input, ctx, { slate = null, previews = true, reuse = false } = {}) {
  const service = serviceOf(ctx.deps)
  const placement = slate ? placementOn(slate) : null
  const planKey = planKeyOf(input, slate)
  if (reuse && service.plans?.find) {
    const kept = await service.plans.find(principal.userId, planKey)
    if (kept) return { plan: { ...kept.plan, planId: kept.planId, unsourced: [] }, variants: kept.plan.variants, cost: null, reused: true }
  }
  const sources = sourceArgs(input, slate)
  // made from a class slate's notes: wherever the plan lands says so, for the server alone (classroom/outside-search.mjs)
  const ofClass = sources.notes && (await ctx.deps.classCopyMark?.({ slateId: slate._id }))?.classCopy
  // the whole run priced before its first call (cost.mjs): what the meter holds and the ceiling it may reach, so a run
  // the person's allowance or credits cannot cover is refused up front and one that starts can finish
  const notesChars = (sources.notes || []).reduce((n, note) => n + String(note.text).length + 1, 0)
  const estimate = service.runEstimate ? await service.runEstimate(principal, { sourceChars: sourceCharsOf(sources, notesChars), config: configOf(service) }) : null
  const { value, cost } = await run(() => service.metered(principal, 'plan', () => planInfographic(
    { principal, deps: service, config: configOf(service) },
    { ...sources, ...(ofClass && { ofClassSlate: { shareId: slate.shareId, mark: ofClass } }), frame: input.frame, planKey, ...(placement && { origin: placement.origin, existingIds: placement.existingIds }) },
  ), estimate))
  const variants = value.variants.map((v) => ({
    variantId: v.variantId, styleId: v.styleId, layout: v.layout, ...(v.why && { why: v.why }),
    notes: notesIn(v.previewOps), problems: v.problems, ...(previews && { previewOps: v.previewOps }),
  }))
  return { plan: value, variants, cost }
}

export default defineAction({
  id: 'infographics.plan',
  title: 'Plan an infographic',
  description:
    'Plan an infographic from what the person said (brief), text, up to 3 public https pages (urls) or a slate\'s notes (shareId with noteIds, or fromSlate). The agent writes a fact sheet, every number with the source that says it (a number no source holds is flagged unsourced and is used only once the person approves it), and the content (title, key message, sections: stat, bar, ring, segmented, process, timeline, comparison, funnel); code lays out three looks and checks them. Draws nothing. Returns planId (30 minutes), the fact sheet, unsourced fact ids and the variants; land one with infographics.create({ planId, variant }). Counts as one agent request.',
  toolset: TOOLSET,
  kind: 'write',
  changesNoSlate: true,
  openWorld: true,
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/infographics/plan', operationId: 'planInfographic' } },
  modes: ['save'],
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      ...sourcesInput,
      shareId: { ...shareIdInput, description: 'A slate you can edit whose notes it is made from (with noteIds or fromSlate).' },
      frame: frameInput,
      previews: { type: 'boolean', description: 'Include each variant\'s operations (previewOps) for drawing previews. Default false.' },
    },
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      planId: { type: ['string', 'null'] },
      title: { type: 'string' },
      keyMessage: { type: 'string' },
      sections: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, kind: { type: 'string' }, heading: { type: 'string' } } } },
      factSheet: factSheetOutput,
      unsourced: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' }, display: { type: 'string' } } }, description: 'Numbers no source holds: ask the person, then pass the ids they accept as approve.' },
      variants: { type: 'array', items: { type: 'object', properties: { variantId: { type: 'string' }, styleId: { type: 'string' }, layout: { type: 'string' }, why: { type: 'string' }, notes: { type: 'integer' }, problems: { type: 'array', items: { type: 'string' } }, previewOps: { type: 'array', items: { type: 'object' } } } } },
      warnings: { type: 'array', items: { type: 'string' } },
      cost: costOutput,
      leftOut: { type: 'string', description: 'What was left out so the page fits on one page, in plain words ("Left out: ... Ask for a second page to include them."). Tell the person. Absent when nothing was.' },
      message: { type: 'string' },
    },
    required: ['ok', 'planId', 'title', 'variants', 'message'],
  },
  failure: { code: 'infographic_plan_failed', message: 'The infographic could not be planned. Retry with the same key.' },
  tool: {
    name: 'plan_infographic',
    title: 'Plan an infographic (fact sheet and three looks)',
    description: 'Plan an infographic from a brief, text, pages or a slate\'s notes: a fact sheet with a source for every number (unsourced ones flagged for the person), the content, and three checked looks. Draws nothing; land one with create_infographic.',
  },
  async handler(principal, input, ctx) {
    if (!hasSources(input)) throw problem(400, 'invalid_request', 'Give a brief, text, urls, or a shareId with noteIds or fromSlate.')
    if ((input.noteIds?.length || input.fromSlate) && input.shareId === undefined) throw problem(400, 'invalid_request', 'noteIds and fromSlate name notes on the slate given as shareId.')
    const slate = input.shareId !== undefined ? await editableSlate(principal, input.shareId, ctx.deps) : null
    const { plan, variants, cost } = await planFor(principal, input, ctx, { slate, previews: input.previews === true })
    const unsourced = askFor(plan.content.facts, plan.unsourced)
    return {
      status: 200,
      body: {
        ok: true,
        planId: plan.planId,
        title: plan.content.title,
        keyMessage: plan.content.keyMessage,
        sections: plan.content.sections.map(({ id, kind, heading }) => ({ id, kind, ...(heading && { heading }) })),
        factSheet: plan.factSheet,
        unsourced,
        variants,
        warnings: plan.warnings,
        ...(cost && { cost }),
        ...(plan.leftOut && { leftOut: plan.leftOut }),
        message: `Planned "${plan.content.title}": ${plan.content.facts.length} ${plan.content.facts.length === 1 ? 'fact' : 'facts'}, ${plan.content.sections.length} sections, ${variants.length} looks.${unsourced.length ? ` ${unsourced.length} ${unsourced.length === 1 ? 'number has' : 'numbers have'} no source: ask the person before using ${unsourced.length === 1 ? 'it' : 'them'}.` : ''} Land one with infographics.create({ planId, variant }).${plan.leftOut ? ` ${plan.leftOut}` : ''}`,
      },
    }
  },
})
