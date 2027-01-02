// infographics.create (docs/infographics-contract.md §8): lands an infographic, from a plan (planId and the variant
// picked), from content the caller planned itself, or in one step from a brief, text, pages or notes (planned first,
// one agent request). On a slate it is placed beside what is there as agent edits people keep or discard (an agent's
// save, or mode propose: the picker's "Use this one"); a person's save is one edit; without shareId it becomes a new
// private slate. A number no source holds is drawn with its mark, until the person said yes to it (approve).
import { randomInt } from 'node:crypto'
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { placementOn, refuseOwnDrawing, unpausedSlate } from '../slate-import-core.mjs'
import { DEFAULT_FRAME, RECORD_MAX_CHARS } from '../../../imports/api/common/infographics/contract.mjs'
import { withOwnGhosts } from '../../agents/suggestions.mjs'
import { contentProblems } from '../../infographics/content.mjs'
import { agentFacts, speaksForPerson, withApprovals, withoutApprovals } from '../../infographics/facts.mjs'
import { noSourceSaid, unsourcedShown } from '../../infographics/no-source.mjs'
import { landOnNewSlate, landOnSlate, notesIn } from '../../infographics/land.mjs'
import { givenSourcesInput, sourcedAs } from './given-sources.mjs'
import { hasSources, planFor } from './plan.mjs'
import { TOOLSET, approveInput, configOf, contentInput, costOutput, frameInput, landing, layoutInput, run, sayingUncharged, serviceOf, shownWords, sourcesInput, themeInput } from './shared.mjs'

// A slate's note ids are never used twice. The room of an open slate, and every page that joins it, remembers by id what an Undo
// or a delete took away, so notes that came back under the same ids (ig-1-title ...) would be taken away again. A Keep in Ask
// Slatebox, which saves one preview once, uses those its preview showed (principal.page, exec/conversation.mjs).
const FEWEST = 36 ** 5
const newPrefix = () => `ig-${randomInt(FEWEST, 36 * FEWEST).toString(36)}`

const MESSAGE = 'Made an infographic slate'
const FAILURE = { code: 'infographic_create_failed', message: 'The infographic could not be made. Retry with the same key.' }

/**
 * The operations of one compiled variant, with its provenance in them (stored under the slate's infographic key, v2:
 * inert). extra: provenance fields (prompts, hero, builtAt, from).
 */
export function landingOperations(compiled, extra = {}) {
  const record = { ...compiled.record, provenance: { ...compiled.record.provenance, ...extra } }
  if (JSON.stringify(record).length > RECORD_MAX_CHARS) throw problem(413, 'infographic_too_large', 'This infographic holds too much to keep. Use fewer sections or shorter facts.')
  const ops = compiled.operations.map((op) => (op.kind === 'update_slate' && op.changes?.infographic ? { ...op, changes: { ...op.changes, infographic: record } } : op))
  if (!ops.some((op) => op.kind === 'update_slate' && op.changes?.infographic)) ops.push({ kind: 'update_slate', changes: { infographic: record } })
  return { operations: ops, record }
}

/** The variant asked for: by id (v1, v2, v3) or position (1 to 3), else the first. */
const pickVariant = (variants, wanted) => variants.find((v) => v.variantId === wanted) || (/^[1-3]$/.test(String(wanted ?? '')) ? variants[Number(wanted) - 1] : null) || variants[0]

export default defineAction({
  id: 'infographics.create',
  title: 'Make an infographic',
  description:
    'Make an infographic as real notes: from a plan (planId from infographics.plan and the variant picked: v1, v2 or v3), from content you planned (content), or in one step from a brief, text, urls or a slate\'s notes (one agent request; the first look unless variant names another). styleId, layout and frame change the look. On shareId it is placed beside what the slate holds as your edit (an agent\'s edit is a suggestion people keep or discard; mode propose makes a person\'s one too); without shareId it is a new private slate. Every number comes from the fact sheet; a number no source holds is drawn with the mark "No source yet" until the person says yes: pass their ids as approve, and the marks come off. mode preview places nothing.',
  toolset: TOOLSET,
  kind: 'write',
  openWorld: true,
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/infographics', operationId: 'createInfographic' } },
  modes: ['save', 'preview', 'propose'],
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      planId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'A plan from infographics.plan (kept 30 minutes).' },
      variant: { type: 'string', maxLength: 16, description: 'The look to land: v1, v2 or v3 (default v1).' },
      content: contentInput,
      ...sourcesInput,
      styleId: themeInput,
      layout: layoutInput,
      frame: frameInput,
      approve: approveInput,
      sources: { ...givenSourcesInput, description: `With planId. ${givenSourcesInput.description}` },
      shareId: { ...shareIdInput, description: 'Place it on this slate (edit access). Leave out to make a new private slate.' },
      name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (without shareId; else the title).' },
      projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the new slate in this project or folder.' },
    },
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      mode: { type: 'string', enum: ['save', 'preview', 'propose'] },
      shareId: { type: ['string', 'null'] },
      url: { type: ['string', 'null'] },
      revision: { type: 'integer', minimum: 0 },
      outcome: { type: 'string', enum: ['saved', 'suggested', 'preview'] },
      title: { type: 'string' },
      variant: { type: 'object', properties: { variantId: { type: 'string' }, styleId: { type: 'string' }, layout: { type: 'string' }, frame: { type: 'string' } } },
      notes: { type: 'integer' },
      planId: { type: ['string', 'null'] },
      looks: {
        type: 'array',
        description: 'The plan\'s looks (with planId): the picker draws each from the content and lands the one the person picks (infographics.create with planId and variant).',
        items: { type: 'object', properties: { variantId: { type: 'string' }, styleId: { type: 'string' }, layout: { type: 'string' }, fixes: { type: 'array', items: { type: 'object' } } } },
      },
      suggestions: { type: 'array', items: { type: 'object' } },
      operations: { type: 'array', items: { type: 'object' }, description: 'mode preview: the operations it would place.' },
      cost: costOutput,
      leftOut: { type: 'string', description: 'What was left out so the page fits on one page, in plain words ("Left out: ... Ask for a second page to include them."). Tell the person. Absent when nothing was.' },
      says: { type: 'string', description: 'Which of the person\'s own facts are missing on it, or that what is on it is made up, in their language. Tell the person. Absent when neither is so.' },
      message: { type: 'string' },
    },
    required: ['ok', 'mode', 'shareId', 'outcome', 'notes', 'message'],
  },
  failure: FAILURE,
  tool: {
    name: 'create_infographic',
    title: 'Make an infographic on a slate',
    description: 'Land an infographic as editable notes: a planned look (planId, variant), your own content, or in one step from a brief, text, pages or notes. On a slate it is a suggestion people keep or discard; without shareId a new private slate. Unsourced numbers need the person\'s yes (approve).',
  },
  handler: sayingUncharged(FAILURE, async (principal, input, ctx, made) => {
    const service = serviceOf(ctx.deps)
    const given = [input.planId !== undefined, input.content !== undefined, hasSources(input)].filter(Boolean).length
    if (given !== 1) throw problem(400, 'invalid_request', 'Give planId, content, or what to make it from (brief, text, urls, noteIds): one of them.')
    if (input.sources && input.planId === undefined) throw problem(400, 'invalid_request', 'sources goes with planId: a page that is made first. Put an address to read in urls.')
    if (input.shareId !== undefined && input.projectId !== undefined) throw problem(400, 'invalid_request', 'projectId is for a new slate: leave out shareId.')
    if ((input.noteIds?.length || input.fromSlate) && input.shareId === undefined) throw problem(400, 'invalid_request', 'noteIds and fromSlate name notes on the slate given as shareId.')
    const slate = input.shareId !== undefined ? await unpausedSlate(principal, input.shareId, ctx) : null
    if (slate) refuseOwnDrawing(slate, 'an infographic')
    const user = slate ? null : await ctx.deps.loadUser(principal.userId)
    if (!slate && (!user || user.isAnonymous)) throw problem(403, 'registration_required', 'Create an account to do this.')
    // an agent's yes to numbers lands only as a suggestion: refused before anything is planned
    const person = speaksForPerson(principal)
    if (!person && (input.approve?.length || input.sources) && !slate)
      throw problem(403, 'needs_person', 'Only the person says yes to numbers with no source, and where they come from. Place it on a slate (shareId) as a suggestion they keep, or let them make it.')
    // beside what is there and what is suggested there
    const placement = slate ? placementOn(withOwnGhosts(slate, await ctx.deps.suggestions?.list(slate._id) || [])) : null
    const origin = placement?.origin || { x: 0, y: 0 }
    // what to lay out: a kept plan, the caller's content, or a plan made now
    let content
    let variants
    let frame = input.frame
    let prompts = []
    let planId = input.planId ?? null
    let cost = null
    // what a board still hides (plan.mjs readersSlate), and what fitting the page into one plan left out (pipeline.mjs): said with the result, never silently
    let hidden = []
    let leftOut = '', says = ''
    let ofClassSlate = null
    if (input.planId !== undefined) {
      const kept = await service.plans.get(principal.userId, input.planId)
      if (!kept) throw problem(404, 'plan_expired', 'That plan is gone (plans are kept 30 minutes). Plan it again.')
      ;({ content, variants, prompts } = kept)
      ofClassSlate = kept.ofClassSlate ?? null
      leftOut = typeof kept.leftOut === 'string' ? kept.leftOut : ''
      says = typeof kept.says === 'string' ? kept.says : ''
      frame ??= kept.frame
      if (input.sources) {
        ;({ content } = sourcedAs(content, principal, input.sources))
        // (the same page with its sources is a plan of its own, paid for with the one it came from: another look of it keeps them)
        planId = await service.plans.putLike(principal.userId, { ...kept, content }, input.planId)
      }
    } else if (input.content !== undefined) {
      content = input.content
      const problems = contentProblems(content, { checkContent: service.checkContent, maxSections: configOf(service).maxSections })
      if (problems.length) throw problem(422, 'invalid_content', 'That content cannot be laid out.', { details: { problems: problems.slice(0, 12) } })
      variants = (content.variants?.length ? content.variants : [{ styleId: 'editorial', layout: 'stack' }]).map((v, i) => ({ variantId: `v${i + 1}`, styleId: v.styleId, layout: v.layout, fixes: [] }))
    } else {
      const planned = await planFor(principal, input, ctx, { slate, previews: false, reuse: true })
      content = planned.plan.content
      planId = planned.plan.planId
      prompts = planned.plan.prompts
      cost = planned.cost
      hidden = planned.hidden
      leftOut = typeof planned.plan.leftOut === 'string' ? planned.plan.leftOut : ''
      says = planned.plan.says ?? ''
      variants = planned.plan.variants.map(({ variantId, styleId, layout, fixes }) => ({ variantId, styleId, layout, fixes }))
    }
    made.planId = planId
    // the person's yes on numbers no source holds; without it each of them is drawn with its mark. An agent's own content carries
    // no approval and no source the server read; an agent's approve list lands only as a suggestion the person keeps.
    const typed = input.content !== undefined
    const facts = typed && !person ? agentFacts(content.facts) : typed ? content.facts : withoutApprovals(content.facts)
    content = { ...content, facts: withApprovals(facts, input.approve) }
    const picked = pickVariant(variants, input.variant)
    const look = { styleId: input.styleId || picked.styleId, layout: input.layout || picked.layout, frame: frame || DEFAULT_FRAME }
    const changedLook = look.styleId !== picked.styleId || look.layout !== picked.layout
    // a new slate takes the theme's paper and glows as its background; on a slate the backdrop carries the paper and
    // the person's background stays. The credit links to the slate's canvas (a new slate's: written when it is made).
    const creditLink = slate ? new URL('/canvas/' + slate.shareId, ctx.deps.appOrigin()).href : undefined
    const builtAt = new Date(typeof ctx.now === 'function' ? ctx.now() : Date.now()).toISOString()
    const compiled = await run(() => service.compile(content, { ...look, origin, seed: 1, fixes: changedLook ? [] : picked.fixes || [], background: !slate, creditLink, builtAt, ...(slate && { prefix: principal.page ?? newPrefix() }) }))
    const { operations } = landingOperations(compiled, prompts.length ? { prompts } : {})
    // (a new slate's message names its theme background: the engine changes a background only when the words ask)
    const message = slate ? `${MESSAGE}: ${content.title}` : `${MESSAGE}: ${content.title}, on its theme background`
    // a plan made from a class slate's notes lands on another slate: that one holds their words from then on
    if (slate && ofClassSlate && ofClassSlate.shareId !== slate.shareId && ctx.mode !== 'preview') await ctx.deps.markClassCopy?.(slate._id, ofClassSlate.mark)
    const landed = await landing(service, principal, ctx, { planId, shareId: slate?.shareId ?? null, mark: builtAt }, () => (slate
      ? landOnSlate(principal, slate, operations, ctx, { message, propose: ctx.mode === 'propose', suggestOnly: !person && Boolean(input.approve?.length || input.sources) })
      : landOnNewSlate(principal, user, operations, ctx, { name: input.name || content.title, message, projectId: input.projectId, ...(ofClassSlate && { extra: { classCopy: ofClassSlate.mark } }) })))
    const url = landed.body.shareId ? new URL('/canvas/' + landed.body.shareId, ctx.deps.appOrigin()).href : null
    const notes = notesIn(operations)
    const said = landed.body.outcome === 'suggested'
      ? `Suggested "${content.title}" on the slate (${notes} notes) for people to keep or discard.`
      : landed.body.outcome === 'preview' ? `"${content.title}" would place ${notes} notes.` : `Made "${content.title}" (${notes} notes).`
    // (a page that holds what is made up, or lacks what only they know, says so itself: says)
    const unsourced = unsourcedShown(content)
    const told = [said, unsourced ? noSourceSaid('drawn', { said: input.brief ?? input.text ?? content.title, page: content.lang }, unsourced) : '', leftOut, says, ...hidden.map((words) => `${words}, so this was made without ${/^1 note /.test(words) ? 'it' : 'them'}.`)].filter(Boolean).join(' ')
    const charged = ctx.mode === 'preview' ? await shownWords(service, planId) : ''
    return {
      status: landed.status,
      body: {
        ok: true, mode: ctx.mode, shareId: landed.body.shareId, url: landed.body.url ?? url, revision: landed.body.revision ?? 0, outcome: landed.body.outcome,
        title: content.title, variant: { variantId: picked.variantId, ...look }, notes, planId,
        // the other looks of the plan, so a person can compare them and use another (the conversation's picker)
        ...(planId && variants.length > 1 && { looks: variants.map(({ variantId, styleId, layout, fixes }) => ({ variantId, styleId, layout, fixes: fixes || [] })) }),
        ...(landed.body.suggestions && { suggestions: landed.body.suggestions }), ...(ctx.mode === 'preview' && { operations }), ...(cost && { cost }), ...(says && { says }), ...(leftOut && { leftOut }), message: told + (charged && ` ${charged}`),
      },
    }
  }),
})
