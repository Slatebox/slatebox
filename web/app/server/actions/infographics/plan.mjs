// infographics.plan (docs/infographics-contract.md §8): the agent reads the person's words, pages, text or notes into
// a fact sheet (a source for every number; numbers no source holds are flagged and drawn with a mark) and plans the
// content; code lays out three variants and checks them. Nothing is drawn: the answer is the fact sheet, the content
// and the three previews, kept for 30 minutes under planId so infographics.create lands the one picked without
// asking the agent again. One agent request (the free agent allowance, then Pro credits or the person's own key).
import { compareUrlsFor } from '../../infographics/compare.mjs'
import { createHash } from 'node:crypto'
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { editableSlate, placementOn } from '../slate-import-core.mjs'
import { waitingWords } from '../../../imports/api/common/waiting-words.mjs'
import { leftOutOfRead, readerNotices, slateForReader } from '../../common/slate-for-reader.mjs'
import { planInfographic } from '../../infographics/pipeline.mjs'
import { notesIn } from '../../infographics/land.mjs'
import { sourceCharsOf } from '../../infographics/cost.mjs'
import { TOOLSET, askFor, configOf, costOutput, factSheetOutput, frameInput, run, sayingUncharged, serviceOf, shownWords, sourcesInput } from './shared.mjs'

const FAILURE = { code: 'infographic_plan_failed', message: 'The infographic could not be planned. Retry with the same key.' }

/**
 * The slate as whoever only reads it gets it (learn/check-copy.mjs, common/slate-for-reader.mjs). An infographic is for
 * everyone who opens it, so it is made from no more than that, whoever asks: never from a note its board still hides.
 */
export async function readersSlate(slate, deps) {
  return slate && slateForReader(deps.checkCopies ? await deps.checkCopies.start(slate) : slate)
}

/** The notes an infographic is made from: the selected ones (noteIds), else every note when fromSlate. slate: readersSlate's. */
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
export const planKeyOf = (input, slate, hidden = []) => createHash('sha256').update(JSON.stringify([
  input.brief ?? null, input.text ?? null, input.urls ?? null, input.noteIds ?? null, Boolean(input.fromSlate), input.frame ?? null, slate?.shareId ?? null,
  // a plan made from the slate's notes is for the notes as they were: a changed slate is planned again
  input.noteIds?.length || input.fromSlate ? slate?.revision ?? 0 : null,
  // and one made from notes a board hides again is not used again
  ...hidden,
])).digest('hex')

export async function planFor(principal, input, ctx, { slate = null, previews = true, reuse = false } = {}) {
  const service = serviceOf(ctx.deps)
  const placement = slate ? placementOn(slate) : null
  // what was named, or the whole slate, holds notes a board still hides: said, and never read
  const readable = input.noteIds?.length || input.fromSlate ? await readersSlate(slate, ctx.deps) : null
  const hidden = !readable ? [] : input.noteIds?.length ? waitingWords(input.noteIds.filter((id) => leftOutOfRead(readable, id)).length) : readerNotices(readable)
  const planKey = planKeyOf(input, slate, hidden)
  if (reuse && service.plans?.find) {
    const kept = await service.plans.find(principal.userId, planKey)
    if (kept) return { plan: { ...kept.plan, planId: kept.planId, unsourced: [] }, variants: kept.plan.variants, cost: null, hidden, reused: true }
  }
  const sources = sourceArgs(input, readable)
  // made from a class slate's notes: wherever the plan lands says so, for the server alone (classroom/outside-search.mjs)
  const ofClass = sources.notes && (await ctx.deps.classCopyMark?.({ slateId: slate._id }))?.classCopy
  if (hidden.length && !sources.notes && !input.brief && !input.text && !input.urls?.length)
    throw problem(400, 'notes_hidden', 'Those notes stay hidden until their board is answered, and everyone can read an infographic, so none is made from them.')
  // the whole run priced before its first call (cost.mjs): what must be left to start it and what the meter sets aside,
  // so a run the person's allowance or credits cannot cover is refused up front; one that starts is given what it may
  // still spend (money) and keeps inside it, so it finishes
  const notesChars = (sources.notes || []).reduce((n, note) => n + String(note.text).length + 1, 0)
  const estimate = service.runEstimate ? await service.runEstimate(principal, { sourceChars: sourceCharsOf(sources, notesChars), brief: sources.brief ?? '', config: configOf(service) }) : null
  const { value, cost } = await run(() => service.metered(principal, 'plan', (money) => planInfographic(
    { principal, deps: service, config: configOf(service), money },
    { ...sources, ...(ofClass && { ofClassSlate: { shareId: slate.shareId, mark: ofClass } }), frame: input.frame, planKey, ...(placement && { origin: placement.origin, existingIds: placement.existingIds }) },
  ), estimate, planKey))
  const variants = value.variants.map((v) => ({
    variantId: v.variantId, styleId: v.styleId, layout: v.layout, ...(v.why && { why: v.why }),
    notes: notesIn(v.previewOps), problems: v.problems, ...(previews && { previewOps: v.previewOps }),
  }))
  return { plan: value, variants, cost, hidden }
}

export default defineAction({
  id: 'infographics.plan',
  title: 'Plan an infographic',
  description:
    'Plan an infographic from what the person said (brief), text, up to 3 public https pages (urls) or a slate\'s notes (shareId with noteIds, or fromSlate). The agent writes a fact sheet, every number with the source that says it (a number no source holds is flagged unsourced and is drawn with the mark "No source yet" until the person approves it), and the content (title, key message, sections: stat, bar, ring, segmented, process, timeline, comparison, funnel); code lays out three looks and checks them. Draws nothing. Returns planId (30 minutes), the fact sheet, unsourced fact ids and the variants; land one with infographics.create({ planId, variant }). Counts as one agent request.',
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
  failure: FAILURE,
  tool: {
    name: 'plan_infographic',
    title: 'Plan an infographic (fact sheet and three looks)',
    description: 'Plan an infographic from a brief, text, pages or a slate\'s notes: a fact sheet with a source for every number (unsourced ones flagged for the person), the content, and three checked looks. Draws nothing; land one with create_infographic.',
  },
  handler: sayingUncharged(FAILURE, async (principal, input, ctx) => {
    if (!hasSources(input)) throw problem(400, 'invalid_request', 'Give a brief, text, urls, or a shareId with noteIds or fromSlate.')
    if ((input.noteIds?.length || input.fromSlate) && input.shareId === undefined) throw problem(400, 'invalid_request', 'noteIds and fromSlate name notes on the slate given as shareId.')
    const slate = input.shareId !== undefined ? await editableSlate(principal, input.shareId, ctx.deps) : null
    const { plan, variants, cost, hidden } = await planFor(principal, input, ctx, { slate, previews: input.previews === true })
    const unsourced = askFor(plan.content.facts, plan.unsourced)
    const charged = await shownWords(serviceOf(ctx.deps), plan.planId)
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
        warnings: [...plan.warnings, ...hidden],
        ...(cost && { cost }),
        ...(plan.leftOut && { leftOut: plan.leftOut }),
        message: `Planned "${plan.content.title}": ${plan.content.facts.length} ${plan.content.facts.length === 1 ? 'fact' : 'facts'}, ${plan.content.sections.length} sections, ${variants.length} looks.${unsourced.length ? ` ${unsourced.length} ${unsourced.length === 1 ? 'number has' : 'numbers have'} no source: ${unsourced.length === 1 ? 'it is' : 'they are'} drawn with a mark, which the person\'s yes (approve) takes off.` : ''} Land one with infographics.create({ planId, variant }).${plan.leftOut ? ` ${plan.leftOut}` : ''}${charged && ` ${charged}`}`,
      },
    }
  }),
})
