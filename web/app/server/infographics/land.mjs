// Landing an infographic's operations (docs/infographics-contract.md §5.2 "land"): on a new private slate, or beside
// what a slate holds, as agent edits a person keeps or discards.
//   - A new slate (no shareId) is the caller's own: made with everything in it, as a diagram import makes one.
//   - On a slate, a person saving (mode save, in the app or with their own token as a person) saves it as one edit.
//   - An agent's edit, and a person's propose (the picker's "Use this one"), are suggestions: the notes are filed as
//     the agent's for people to keep or discard (Keep or Discard, the same bar as every agent edit); an agent a person
//     lets edit directly saves. Slate settings are never suggested (there is no ghost of a background), so the record
//     the infographic needs to stay editable (update_slate infographic) is saved beside the suggestion; a suggesting
//     agent's background change is left out (the frame note carries the paper).
// Pure: the actions pass in ctx (deps, mode, now ...) and the canvas paths of slate-operations.mjs.
import { applyToCanvas, canvasEdit, suggestToCanvas } from '../actions/slate-operations.mjs'
import { applyAll, createImportedSlate } from '../actions/slate-import-core.mjs'
import { problem } from '../actions/errors.mjs'

/** The Slatebox agent, making what a person asked for: its suggestions are filed under its name (one per person). */
export const infographicAgent = (principal) => ({
  kind: 'agent',
  userId: principal.userId,
  tokenId: 'agent:slatebox:infographic:' + principal.userId,
  tokenName: 'Slatebox agent',
  scopes: ['slates:read', 'slates:write'],
  builtin: 'slatebox',
})

export const notesIn = (operations) => operations.reduce((n, op) => n + (op.kind === 'add_nodes' ? op.count || op.nodes?.length || 0 : 0), 0)
const settingsOf = (operations) => operations.filter((op) => op.kind === 'update_slate')
const notesOf = (operations) => operations.filter((op) => op.kind !== 'update_slate')

/** Settings a suggesting agent saves: the record only (its background change is left out). */
const recordOnly = (settings) => settings.map((op) => ({ ...op, changes: Object.fromEntries(Object.entries(op.changes || {}).filter(([key]) => key === 'infographic')) })).filter((op) => Object.keys(op.changes).length)

/**
 * A new private slate holding the operations. → { status, body: { shareId, url, revision, outcome: 'saved' } }
 * user: the caller's account (loadUser); name: the slate's name.
 */
export async function landOnNewSlate(principal, user, operations, ctx, { name, message, projectId }) {
  const start = { options: { name: String(name || 'Infographic').slice(0, 200), description: '' }, nodes: [] }
  const { slate } = applyAll(ctx.deps, start, [{ message, operations }], message)
  if (ctx.mode === 'preview') return { status: 200, body: { shareId: null, url: null, revision: 0, outcome: 'preview' } }
  const made = await createImportedSlate(principal, user, slate, { deps: ctx.deps, now: ctx.now, projectId, source: 'infographic' })
  return { status: 201, body: { ...made, outcome: 'saved' } }
}

/**
 * The operations on a slate the caller may edit. propose: a person's edit filed as the Slatebox agent's suggestion.
 * → { status, body: { shareId, revision, outcome: 'saved' | 'suggested' | 'preview', suggestions? } }
 */
export async function landOnSlate(principal, slate, operations, ctx, { message, propose = false }) {
  // propose is a save filed as a suggestion: the canvas paths below save or suggest, never preview, for it
  const base = { ...ctx, mode: ctx.mode === 'propose' ? 'save' : ctx.mode, resource: slate }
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
  let noted
  if (principal.kind === 'agent') noted = await canvasEdit(principal, plan(notes), base)
  else {
    const agent = infographicAgent(principal)
    const who = await ctx.deps.presence.identify(agent, slate)
    noted = await suggestToCanvas(agent, plan(notes), base, who)
  }
  const suggested = noted.status === 202 || noted.body.outcome === 'suggested' || Boolean(noted.body.suggestion)
  const revision = suggested ? slate.revision ?? 0 : noted.body.revision
  const keep = suggested && principal.kind === 'agent' ? recordOnly(settings) : settings
  let finalRevision = revision
  if (keep.length) {
    try {
      const saved = await applyToCanvas(principal, { plan: { message, operations: keep }, userMessage: message, expectedRevision: revision }, base)
      finalRevision = saved.body.revision
    } catch (error) {
      if (error?.status === 409) throw problem(409, 'slate_changed', 'The slate changed while the infographic was being placed. Retry.')
      throw error
    }
  }
  return {
    status: suggested ? 202 : 201,
    body: {
      shareId: slate.shareId,
      revision: finalRevision,
      outcome: suggested ? 'suggested' : 'saved',
      ...(noted.body.suggestion && { suggestions: [noted.body.suggestion] }),
    },
  }
}
