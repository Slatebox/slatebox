// infographics.update (docs/infographics-contract.md §8, §12): re-lay out an infographic slate from its facts, changed
// as data: sections replaced, added, removed or reordered, the title or key message, a theme, layout or frame, or in
// the person's words (instructions: the agent answers with such a patch, one agent request). The page is laid out
// again from the provenance and the facts, and ALWAYS lands as a suggestion people keep or discard: never on its own,
// never as a listener. (In Ask Slatebox the preview is that suggestion, and the person's Keep saves it.) After an infographic is made it is a slate: small changes are ordinary slate edits (edit_slate).
// A number the person types in is theirs only when their words hold it.
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { refuseOwnDrawing, unpausedSlate } from '../slate-import-core.mjs'
import { contentProblems } from '../../infographics/content.mjs'
import { applyPatch, PATCH_PROPERTIES } from '../../infographics/edit.mjs'
import { agentFacts, speaksForPerson, withApprovals } from '../../infographics/facts.mjs'
import { givenSourcesInput, sourcedAs } from './given-sources.mjs'
import { noSourceSaid, unsourcedIds, unsourcedShown } from '../../infographics/no-source.mjs'
import { patchFromWords } from '../../infographics/pipeline.mjs'
import { notesIn, suggestOnSlate } from '../../infographics/land.mjs'
import { notCharged } from '../../infographics/budget.mjs'
import { heroStays, picturesNotes, wantsPlace } from '../../infographics/hero.mjs'
import { hashOf } from '../../../imports/api/common/infographics/model.mjs'
import { landingOperations } from './create.mjs'
import { originOf, placedNoteIds } from '../../../imports/api/common/infographics/compile.mjs'
import { TOOLSET, approveInput, configOf, contentInput, costOutput, insideAsk, landing, noInfographic, recordOf, run, sayingUncharged, serviceOf, shownWords } from './shared.mjs'

const FAILURE = { code: 'infographic_update_failed', message: 'The infographic could not be changed. Retry with the same key.' }
const PATCH_KEYS = Object.keys(PATCH_PROPERTIES)

/** The person's earlier yes stays on a fact the agent sent back word for word (same id, text and display). */
const keptApprovals = (facts, before = []) => facts.map((f) => {
  const was = before.find((b) => b.id === f.id)
  return was?.approved === true && was.status === 'unsourced' && was.text === f.text && was.display === f.display ? { ...f, approved: true } : f
})

/** The notes the infographic placed (its sections' and its page's, its own credit too), but a hero picture and its label and credit. */
export function infographicNotes(slate, record) {
  const pictures = new Set(picturesNotes(slate, record))
  const groups = Object.fromEntries(Object.entries(record.sections || {}).map(([id, sec]) => [id, sec.groupId]))
  return placedNoteIds(slate, record, null, groups).filter((id) => !pictures.has(id))
}

/**
 * The change the person's words ask for, from the agent. Kept like a plan (infographics/kept.mjs), so the preview they saw
 * is what Keep suggests, and what is asked again after a yes to its numbers is not paid for twice; used once.
 * check(patch) → [problem]: what stops the page being laid out with it (pipeline.mjs patchFromWords).
 * → { patch, summary, planId, cost }
 */
async function askedFor(service, principal, config, slate, record, instructions, check) {
  const key = service.plans?.drop ? `update:${hashOf([slate.shareId, slate.revision ?? 0, record.content, instructions])}` : null
  const kept = key && await service.plans.find(principal.userId, key)
  if (kept) return { ...kept.plan, planId: kept.planId, cost: null }
  const { value, cost } = await run(() => service.metered(principal, 'plan', async () => {
    const asked = await patchFromWords({ principal, deps: service, config }, { content: record.content, instructions, check })
    return { ...asked, planId: key ? await service.plans.put(principal.userId, asked, key) : null }
  }, null, key))
  return { ...value, cost }
}

/** The record's content with a change laid over it, and what stops a content being laid out, for this request. */
function changing(principal, input, { service, config, record }) {
  // Only the person's own words source a number (an agent's instructions are its words, not theirs).
  const instructions = speaksForPerson(principal) ? input.instructions || '' : ''
  // approvals already on the record stay; an agent's approve list lands only as a suggestion the person keeps
  const approved = (content) => ({ ...content, facts: withApprovals(content.facts, input.approve) })
  return {
    approved,
    patched: (patch) => applyPatch(record.content, patch, { instructions }),
    problemsOf: (content) => contentProblems(approved(content), { checkContent: service.checkContent, maxSections: config.maxSections }),
  }
}

export default defineAction({
  id: 'infographics.update',
  title: 'Re-lay out an infographic slate from its facts',
  description: 'An infographic is a slate: after it is made, edit it with the normal slate tools (get_slate, edit_slate). Use this only to re-lay out the whole page from its facts, changed as data: replace, add, remove or reorder sections (each { id, kind, heading?, data }, numbers as { fact } references), change the title or key message, pick another styleId, layout or frame, or say it in words (instructions; one agent request). The page is laid out again and ALWAYS comes back as a suggestion people keep or discard (never applied on its own). newFacts adds numbers the person gave. Numbers no source holds are drawn with a mark, which the person\'s yes (approve) takes off. On a slate with several infographics it changes the one made last; change the others with edit_slate.',
  toolset: TOOLSET,
  heldInputs: ['planId'],
  kind: 'write',
  openWorld: true,
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'PATCH', path: '/slates/{shareId}/infographic', operationId: 'updateInfographic' } },
  modes: ['save', 'preview', 'propose'],
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      ...PATCH_PROPERTIES,
      content: { ...contentInput, description: 'A whole new content (instead of a patch).' },
      planId: { type: 'string', maxLength: 64, description: 'The plan content came from, if any: it is then used.' },
      instructions: { type: 'string', minLength: 1, maxLength: 2000, description: 'The change in the person\'s words; the agent turns it into a patch.' },
      approve: approveInput,
      sources: givenSourcesInput,
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      mode: { type: 'string', enum: ['save', 'preview', 'propose'] },
      shareId: { type: 'string' },
      revision: { type: 'integer', minimum: 0 },
      outcome: { type: 'string', enum: ['saved', 'suggested', 'preview', 'unchanged'] },
      title: { type: 'string', description: 'The title of the infographic it changes, before the change.' },
      redrawn: { type: 'array', items: { type: 'string' }, description: 'The sections drawn again (all: the page).' },
      summary: { type: 'string' },
      notes: { type: 'array', items: { type: 'string' } },
      suggestions: { type: 'array', items: { type: 'object' } },
      operations: { type: 'array', items: { type: 'object' }, description: 'mode preview: the operations it would make.' },
      planId: { type: 'string', description: 'mode preview, with instructions: the change as it is kept for 30 minutes. The same instructions use it, and the agent is not asked again.' },
      cost: costOutput,
      message: { type: 'string' },
    },
    required: ['ok', 'mode', 'shareId', 'outcome', 'message'],
  },
  failure: FAILURE,
  tool: {
    name: 'update_infographic',
    title: 'Re-lay out an infographic slate from its facts',
    description: 'Re-lay out an infographic slate from its facts, changed as data (sections, words, theme, layout, frame) or in the person\'s words; always a suggestion people keep or discard. For small changes edit the slate with edit_slate: an infographic is a slate.',
  },
  handler: sayingUncharged(FAILURE, async (principal, input, ctx, made) => {
    const service = serviceOf(ctx.deps)
    const config = configOf(service)
    const slate = await unpausedSlate(principal, input.shareId, ctx)
    refuseOwnDrawing(slate, 'an infographic')
    const record = recordOf(slate)
    let kept = null
    if (!record) throw noInfographic(slate, input.sources ? 'The slate has no infographic yet. Where theirs still waits for Keep, give its numbers their source there: infographics.create with the planId and variant that made it, and the same sources. Do not make it again from a brief.' : 'This slate has no infographic. Make one with infographics.create.')
    if (input.planId !== undefined) {
      if (input.instructions) throw problem(400, 'invalid_request', 'planId names the plan to lay out, or the one that content came from: give it without instructions.')
      if (!input.content && PATCH_KEYS.some((key) => input[key] !== undefined)) throw problem(400, 'invalid_request', 'planId alone lays out that plan as it is: give a change without it, or the whole page as content.')
      kept = await service.plans.get(principal.userId, input.planId)
      if (!kept) throw problem(404, 'plan_expired', 'That plan is gone (plans are kept 30 minutes). Plan it again.')
      if (!input.content && !kept.content) throw problem(400, 'invalid_request', 'That plan holds a change in words, not a page: ask for the change again.')
    }
    const named = Object.fromEntries(PATCH_KEYS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]))
    const change = changing(principal, input, { service, config, record })
    // the agent's change is checked as it will be laid out, with what the caller named itself (unless content replaces it all)
    const check = (patch) => (input.content ? [] : change.problemsOf(change.patched({ ...patch, ...named }).content))
    const asked = input.instructions ? await askedFor(service, principal, config, slate, record, input.instructions, check) : null
    made.planId = asked?.planId ?? null
    return reLayOut(principal, input, ctx, { service, slate, record, asked, named, change, made, kept })
  }),
})

async function reLayOut(principal, input, ctx, { service, slate, record, asked, named, change, made, kept }) {
  // what the caller named outright wins over what the agent read
  const patch = { ...asked?.patch, ...named }
  const summary = asked?.summary || ''
  const cost = asked?.cost ?? null
  let next
  let look = {}
  let all
  let changed = new Set()
  let notes = []
  if (input.content) {
    next = speaksForPerson(principal) ? input.content : { ...input.content, facts: keptApprovals(agentFacts(input.content.facts), record.content?.facts) }
    all = true
  } else if (kept) {
    // (a page the server keeps itself: its facts are as it read them)
    next = kept.content
    all = true
  } else {
    const applied = change.patched(patch)
    ;({ content: next, look, notes } = applied)
    all = applied.changed.all
    changed = applied.changed.sections
  }
  const sourced = sourcedAs(next, principal, input.sources)
  if (sourced.given.length) { next = sourced.content; all = true }
  const problems = change.problemsOf(next)
  // a yes changes the page: the marks of those numbers come off, and its foot says who approved them
  const open = unsourcedIds(next).length
  next = change.approved(next)
  if (unsourcedIds(next).length < open) all = true
  const unsourced = unsourcedShown(next)
  if (problems.length) throw problem(422, 'invalid_content', `That change cannot be laid out.${asked ? ' Say it another way, or ask for a smaller change.' : ''}`, { details: { problems: problems.slice(0, 12) } })
  if (!all && !changed.size) {
    if (asked?.planId) await service.plans.drop(asked.planId)
    return { status: 200, body: { ok: true, mode: ctx.mode, shareId: slate.shareId, revision: slate.revision ?? 0, outcome: 'unchanged', title: record.content.title, redrawn: [], ...(summary && { summary }), notes, ...(cost && { cost }), message: [notes[0] || 'Nothing to change.', notCharged({ route: cost?.route, inside: insideAsk() })].filter(Boolean).join(' ') } }
  }
  const nextRecord = { ...record, content: next, styleId: look.styleId || record.styleId, layout: look.layout || record.layout }
  // the whole page laid out again from the facts (a re-layout, never a reflow that fights the person's edits)
  const compiled = await run(() => service.compile(next, { styleId: nextRecord.styleId, layout: nextRecord.layout, frame: look.frame || record.frame.preset, origin: originOf(record), seed: record.seed ?? 1, prefix: record.prefix || undefined, creditLink: new URL('/canvas/' + slate.shareId, ctx.deps.appOrigin()).href, heroPlace: wantsPlace(slate, record) }))
  const gone = infographicNotes(slate, record)
  const builtAt = new Date(typeof ctx.now === 'function' ? ctx.now() : Date.now()).toISOString()
  const laid = landingOperations(compiled, { ...(record.hero && { hero: record.hero }), ...(record.prompts && { prompts: record.prompts }), ...(record.from && { from: record.from }), builtAt })
  const operations = heroStays(slate, record, [...(gone.length ? [{ kind: 'delete_nodes', target: { ids: gone } }] : []), ...laid.operations])
  const redrawn = all ? ['all'] : ['all', ...changed]
  const message = summary || (sourced.given.length ? `Laid the infographic out again with the sources given for its numbers (${sourced.given.join('; ')})`.slice(0, 400) : 'Laid the infographic out again from its facts')
  // a plan that waits is used, and charged, only when it is named: content that looks like one is the caller's own
  const planId = asked?.planId ?? input.planId ?? null
  made.planId = planId
  const landed = await landing(service, principal, ctx, { planId, shareId: slate.shareId, mark: builtAt, once: Boolean(asked) }, () => suggestOnSlate(principal, slate, operations, ctx, { message }))
  const charged = ctx.mode === 'preview' ? await shownWords(service, asked?.planId) : ''
  return {
    status: landed.status,
    body: {
      ok: true, mode: ctx.mode, shareId: slate.shareId, revision: landed.body.revision ?? 0, outcome: landed.body.outcome, title: record.content.title, redrawn,
      ...(summary && { summary }), notes, ...(landed.body.suggestions && { suggestions: landed.body.suggestions }), ...(ctx.mode === 'preview' && { operations, ...(asked?.planId && { planId: asked.planId }) }), ...(cost && { cost }),
      message: landed.body.outcome === 'saved' ? `Laid out "${record.content.title}" again from its facts (${notesIn(operations)} notes).`
        : `${landed.body.outcome === 'preview' ? 'Would suggest' : 'Suggested'} "${record.content.title}" laid out again from its facts (${notesIn(operations)} notes) for people to keep or discard.${unsourced ? ` ${noSourceSaid('drawn', { said: input.instructions ?? next.title, page: next.lang }, unsourced)}` : ''}${charged && ` ${charged}`}`,
    },
  }
}
