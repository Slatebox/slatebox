// Landing an infographic's operations (docs/infographics-contract.md §5.2 "land"): on a new private slate, or beside
// what a slate holds, as agent edits a person keeps or discards.
//   - A new slate (no shareId) is the caller's own: made with everything in it, as a diagram import makes one.
//   - On a slate, a person saving (mode save, in the app or with their own token as a person) saves it as one edit.
//   - An agent's edit, and a person's propose (the picker's "Use this one"), are suggestions: the notes are filed as
//     the agent's for people to keep or discard (Keep or Discard, the same bar as every agent edit); an agent a person
//     lets edit directly saves. Slate settings have no ghost, so they are held with the suggestion and saved only
//     when a person keeps it (Discard saves nothing): the record (update_slate infographic) always; the background
//     only for a person's propose (a suggesting agent's background change is left out; the frame note carries it).
// Pure: the actions pass in ctx (deps, mode, now ...) and the canvas paths of slate-operations.mjs.
import { applyToCanvas, canvasEdit, canvasEditRoute, suggestToCanvas } from '../actions/slate-operations.mjs'
import { applyAll, createImportedSlate } from '../actions/slate-import-core.mjs'
import { problem } from '../actions/errors.mjs'
import { isCreditNote, linkCredit } from '../../imports/api/common/infographics/model.mjs'
import { plansOf } from '../../imports/api/common/infographics/compile.mjs'

export { isCreditNote, linkCredit }

/** The credit link's update for a slate already holding the notes: its own canvas. → an update_nodes operation, or null. */
export function creditLinkOperation(slate, url) {
  const ids = (slate?.nodes || []).map((n) => n?.options).filter((o) => o?.id && isCreditNote(o)).map((o) => String(o.id))
  return ids.length && /^https?:\/\/\S+$/.test(String(url || '')) ? { kind: 'update_nodes', target: { ids }, changes: { link: url } } : null
}

/** The Slatebox agent, making what a person asked for: its suggestions are filed under its name (one per person). */
export const infographicAgent = (principal) => ({
  kind: 'agent',
  userId: principal.userId,
  tokenId: 'agent:slatebox:infographic:' + principal.userId,
  tokenName: 'Slatebox agent',
  scopes: ['slates:read', 'slates:write'],
  builtin: 'slatebox',
})

/** The engine's operationsPerPlan: a plan holds at most this many operations. */
export const PLAN_OPERATIONS = 50

/**
 * The engine's applier (deps.applySlateOperationPlanToJSON) taking a plan of any length: one of more than `per`
 * operations is applied as consecutive plans of at most `per` (in order, each on what the last made) to the same copy,
 * and answers as the one plan it was: its message, every operation, one report. An infographic laid out again (a delete
 * and one add per note: 66 to 115 operations on the 14 built-ins) is still ONE edit: one save (one revision, one undo)
 * or one suggestion (one Keep or Discard). A plan within the limit goes to the engine as it is.
 */
export function chunkedApply(apply, per = PLAN_OPERATIONS) {
  return (target, plan, options) => {
    const operations = plan?.operations
    if (!Array.isArray(operations) || operations.length <= per) return apply(target, plan, options)
    let slate = target
    const materialized = []
    let report = null
    for (const part of plansOf(operations, plan.message, per)) {
      const result = apply(slate, part, options)
      slate = result.slate
      materialized.push(...(result.materializedPlan?.operations || []))
      report = mergeReports(report, result.report)
    }
    return { slate, materializedPlan: { message: plan.message, operations: materialized }, report }
  }
}

/** Two applies' reports as one: lists joined, counts added, anything else the last one's. */
function mergeReports(a, b) {
  if (!a) return b
  if (!b) return a
  const out = { ...a }
  for (const [key, value] of Object.entries(b)) {
    if (Array.isArray(value) && Array.isArray(a[key])) out[key] = [...a[key], ...value]
    else if (typeof value === 'number' && typeof a[key] === 'number') out[key] = a[key] + value
    else out[key] = value
  }
  return out
}

/** ctx with the chunking applier (chunkedApply) in its deps. */
const chunked = (ctx) => ({ ...ctx, deps: { ...ctx.deps, applySlateOperationPlanToJSON: chunkedApply(ctx.deps.applySlateOperationPlanToJSON) } })

export const notesIn = (operations) => operations.reduce((n, op) => n + (op.kind === 'add_nodes' ? op.count || op.nodes?.length || 0 : 0), 0)
const settingsOf = (operations) => operations.filter((op) => op.kind === 'update_slate')
const notesOf = (operations) => operations.filter((op) => op.kind !== 'update_slate')

/** Settings a suggesting agent saves: the record only (its background change is left out). */
const recordOnly = (settings) => settings.map((op) => ({ ...op, changes: Object.fromEntries(Object.entries(op.changes || {}).filter(([key]) => key === 'infographic')) })).filter((op) => Object.keys(op.changes).length)

/**
 * A new private slate holding the operations. → { status, body: { shareId, url, revision, outcome: 'saved' } }
 * user: the caller's account (loadUser); name: the slate's name; extra: fields set on its row.
 */
export async function landOnNewSlate(principal, user, operations, ctx, { name, message, projectId, extra }) {
  ctx = chunked(ctx)
  const start = { options: { name: String(name || 'Infographic').slice(0, 200), description: '' }, nodes: [] }
  const { slate } = applyAll(ctx.deps, start, [{ message, operations }], message)
  if (ctx.mode === 'preview') return { status: 200, body: { shareId: null, url: null, revision: 0, outcome: 'preview' } }
  // the credit links to the new slate's own canvas, written in the same edit that makes it
  const made = await createImportedSlate(principal, user, slate, { deps: ctx.deps, now: ctx.now, projectId, source: 'infographic', classChecked: true, extra, prepare: (content, { url }) => linkCredit(content, url) })
  return { status: 201, body: { ...made, outcome: 'saved' } }
}

/**
 * The operations on a slate the caller may edit. propose: a person's edit filed as the Slatebox agent's suggestion.
 * → { status, body: { shareId, revision, outcome: 'saved' | 'suggested' | 'preview', suggestions? } }
 */
export async function landOnSlate(principal, slate, operations, ctx, { message, propose = false, suggestOnly = false }) {
  // a page of more operations than one engine plan holds lands as one edit all the same (chunkedApply)
  ctx = chunked(ctx)
  // propose is a save filed as a suggestion: the canvas paths below save or suggest, never preview, for it
  const base = { ...ctx, mode: ctx.mode === 'propose' ? 'save' : ctx.mode, resource: slate, recordWrite: true }
  const plan = (ops) => ({ plan: { message, operations: ops }, userMessage: message, expectedRevision: slate.revision ?? 0 })
  if (ctx.mode === 'preview') {
    const previewed = await applyToCanvas(principal, plan(operations), base)
    return { status: 200, body: { shareId: slate.shareId, revision: slate.revision ?? 0, outcome: 'preview', operations: previewed.body.operations } }
  }
  const settings = settingsOf(operations)
  const notes = notesOf(operations)
  const suggests = ctx.deps.suggestions && ctx.deps.presence?.identify
  // a person saving: one edit, settings and notes together
  if (principal.kind !== 'agent' && !(propose && suggests)) {
    const saved = await applyToCanvas(principal, plan(operations), base)
    return { status: 201, body: { shareId: slate.shareId, revision: saved.body.revision, outcome: 'saved' } }
  }
  // an agent (or a person's propose): the notes as its edit, suggested unless it may edit directly
  // settings held with the suggestion: saved when a person keeps it, never before (Discard leaves the slate as it was)
  const held = principal.kind === 'agent' ? recordOnly(settings) : settings
  // (where a note lies among the others makes no suggestion of its own: held with it too)
  const front = [...new Set(notes.flatMap((op) => (op.kind === 'update_nodes' && op.changes?.order === 'front' ? op.target?.ids ?? [] : [])))]
  let noted
  // suggestOnly: the edit carries the person's yes to numbers, which only their Keep gives (never a direct save). In Ask
  // Slatebox they have pressed it (personKeeps), on a preview that names those numbers.
  if (principal.kind === 'agent' && suggestOnly && !principal.personKeeps) {
    if (!suggests) throw problem(403, 'needs_person', 'Only the person says yes to numbers with no source: ask them to make it.')
    noted = await suggestToCanvas(principal, { ...plan(notes), settings: held, front }, base, await ctx.deps.presence.identify(principal, slate))
  } else if (principal.kind === 'agent') {
    // An agent that saves (the person's own session keeping a preview in Ask Slatebox, an agent a person lets edit
    // directly) saves the notes and the settings as ONE edit: one revision, one run receipt under the call's
    // Idempotency-Key, one undo. (Saved as two edits, the second found the first's receipt under the same key and was
    // refused, so every Keep of an infographic in the conversation failed with its notes already saved: TEST v2.10.11.)
    const route = await canvasEditRoute(principal, base)
    noted = route.kind === 'suggest'
      ? await canvasEdit(principal, { ...plan(notes), settings: held, front }, base, route)
      : await canvasEdit(principal, plan(operations), base, route)
  } else {
    const agent = infographicAgent(principal)
    const who = await ctx.deps.presence.identify(agent, slate)
    noted = await suggestToCanvas(agent, { ...plan(notes), settings: held, front }, base, who)
  }
  const suggested = noted.status === 202 || noted.body.outcome === 'suggested' || Boolean(noted.body.suggestion)
  return {
    status: suggested ? 202 : 201,
    body: {
      shareId: slate.shareId,
      revision: suggested ? slate.revision ?? 0 : noted.body.revision,
      outcome: suggested ? 'suggested' : 'saved',
      ...(noted.body.suggestion && { suggestions: [noted.body.suggestion] }),
    },
  }
}

/**
 * A re-layout's landing: ALWAYS a suggestion people keep or discard (an agent's, or a person's filed as the Slatebox
 * agent's), never a direct save; mode preview places nothing. 501 where this server takes no suggestions. One a person
 * keeps in Ask Slatebox (principal.personKeeps) was offered to them there, so it is saved: never a second thing to keep.
 */
export async function suggestOnSlate(principal, slate, operations, ctx, { message }) {
  if (ctx.mode === 'preview' || principal.personKeeps) return landOnSlate(principal, slate, operations, ctx, { message })
  if (!(ctx.deps.suggestions && ctx.deps.presence?.identify)) throw problem(501, 'not_available', 'Suggestions are not available on this server, so a re-layout cannot be offered to keep or discard.')
  if (principal.kind === 'agent') return landOnSlate(principal, slate, operations, ctx, { message, suggestOnly: true })
  return landOnSlate(principal, { ...slate }, operations, { ...ctx, mode: 'save' }, { message, propose: true })
}
