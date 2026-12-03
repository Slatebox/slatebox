// infographics.update (docs/infographics-contract.md §8): changes a slate's infographic as data, never as pixels:
// sections replaced, added, removed or reordered, the title or key message, a theme, layout or frame, or in the
// person's words (instructions: the agent answers with such a patch, one agent request). Only what changed is drawn
// again: one section's data → that section (AppA's recompileSection, keeping notes moved by hand); anything else → the
// page, in its frame, keeping a hero picture. A number the person types in is theirs only when their words hold it.
// It lands as every edit does: a person's save is one edit, an agent's a suggestion people keep or discard.
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { editableSlate, refuseOwnDrawing } from '../slate-import-core.mjs'
import { contentProblems } from '../../infographics/content.mjs'
import { applyPatch, PATCH_PROPERTIES } from '../../infographics/edit.mjs'
import { agentFacts, needsApproval, speaksForPerson, withApprovals } from '../../infographics/facts.mjs'
import { HERO_SLOTS } from '../../infographics/hero.mjs'
import { patchFromWords } from '../../infographics/pipeline.mjs'
import { landOnSlate, notesIn } from '../../infographics/land.mjs'
import { landingOperations } from './create.mjs'
import { TOOLSET, approveInput, asProblem, askFor, configOf, contentInput, costOutput, recordOf, run, serviceOf } from './shared.mjs'

const PATCH_KEYS = Object.keys(PATCH_PROPERTIES)

/** The person's earlier yes stays on a fact the agent sent back word for word (same id, text and display). */
const keptApprovals = (facts, before = []) => facts.map((f) => {
  const was = before.find((b) => b.id === f.id)
  return was?.approved === true && was.status === 'unsourced' && was.text === f.text && was.display === f.display ? { ...f, approved: true } : f
})

/** The notes the infographic placed (its sections' and its frame), but a hero picture and its label and credit. */
export function infographicNotes(slate, record) {
  const sections = new Set(Object.keys(record.sections || {}))
  const groups = new Set(Object.values(record.sections || {}).map((s) => s.groupId).filter(Boolean))
  const keep = new Set([record.hero?.mode === 'raster' ? record.hero.noteId : null].filter(Boolean))
  return (slate.nodes || []).filter((node) => {
    const o = node?.options || {}
    if (!o.id || keep.has(o.id) || [HERO_SLOTS.label, HERO_SLOTS.credit].includes(o.sbPart?.slot)) return false
    return o.id === record.frame?.noteId || sections.has(o.sbPart?.section) || groups.has(o.groupId)
  }).map((node) => node.options.id)
}

/** The frame's top left, where the page is drawn again. */
const originOf = (record) => ({ x: record.frame?.box?.x ?? 0, y: record.frame?.box?.y ?? 0 })

export default defineAction({
  id: 'infographics.update',
  title: 'Change an infographic',
  description: 'Change a slate\'s infographic as data: replace, add, remove or reorder sections (each { id, kind, heading?, data }, numbers as { fact } references), change the title or key message, pick another styleId, layout or frame, or say it in words (instructions; one agent request). Only what changed is drawn again, and notes moved by hand keep their place. newFacts adds numbers the person gave. On a slate an agent\'s change is a suggestion people keep or discard. Numbers no source holds need the person\'s yes (approve).',
  toolset: TOOLSET,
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
      instructions: { type: 'string', minLength: 1, maxLength: 2000, description: 'The change in the person\'s words; the agent turns it into a patch.' },
      approve: approveInput,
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
      redrawn: { type: 'array', items: { type: 'string' }, description: 'The sections drawn again (all: the page).' },
      summary: { type: 'string' },
      notes: { type: 'array', items: { type: 'string' } },
      suggestions: { type: 'array', items: { type: 'object' } },
      operations: { type: 'array', items: { type: 'object' }, description: 'mode preview: the operations it would make.' },
      cost: costOutput,
      message: { type: 'string' },
    },
    required: ['ok', 'mode', 'shareId', 'outcome', 'message'],
  },
  failure: { code: 'infographic_update_failed', message: 'The infographic could not be changed. Retry with the same key.' },
  tool: {
    name: 'update_infographic',
    title: 'Change an infographic',
    description: 'Change a slate\'s infographic as data (sections, words, theme, layout, frame) or in the person\'s words; only what changed is drawn again, as a suggestion people keep or discard.',
  },
  async handler(principal, input, ctx) {
    const service = serviceOf(ctx.deps)
    const config = configOf(service)
    const slate = await editableSlate(principal, input.shareId, ctx.deps)
    refuseOwnDrawing(slate, 'an infographic')
    const record = recordOf(slate)
    if (!record) throw problem(404, 'no_infographic', 'This slate has no infographic. Make one with infographics.create.')
    let patch = Object.fromEntries(PATCH_KEYS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]))
    let summary = ''
    let cost = null
    if (input.instructions) {
      const asked = await run(() => service.metered(principal, 'plan', () => patchFromWords({ principal, deps: service, config }, { content: record.content, instructions: input.instructions })))
      // what the caller named outright wins over what the agent read
      patch = { ...asked.value.patch, ...patch }
      summary = asked.value.summary
      cost = asked.cost
    }
    let next
    let look = {}
    let all
    let changed = new Set()
    let notes = []
    // Only the person's own words source a number (an agent's instructions are its words, not theirs).
    const person = speaksForPerson(principal)
    if (input.content) {
      next = person ? input.content : { ...input.content, facts: keptApprovals(agentFacts(input.content.facts), record.content?.facts) }
      all = true
    } else {
      const applied = applyPatch(record.content, patch, { instructions: person ? input.instructions || '' : '' })
      ;({ content: next, look, notes } = applied)
      all = applied.changed.all
      changed = applied.changed.sections
    }
    // approvals already on the record stay; an agent's approve list lands only as a suggestion the person keeps
    next = { ...next, facts: withApprovals(next.facts, input.approve) }
    const problems = contentProblems(next, { checkContent: service.checkContent, maxSections: config.maxSections })
    if (problems.length) throw problem(422, 'invalid_content', 'That change cannot be laid out.', { details: { problems: problems.slice(0, 12) } })
    const waiting = needsApproval(next.facts)
    if (waiting.length) throw problem(409, 'needs_approval', `${waiting.length} ${waiting.length === 1 ? 'number has' : 'numbers have'} no source. Ask the person whether to use ${waiting.length === 1 ? 'it' : 'them'}, then pass the ids they accept as approve.`, { details: { facts: askFor(next.facts, waiting) } })
    if (!all && !changed.size) return { status: 200, body: { ok: true, mode: ctx.mode, shareId: slate.shareId, revision: slate.revision ?? 0, outcome: 'unchanged', redrawn: [], ...(summary && { summary }), notes, ...(cost && { cost }), message: notes[0] || 'Nothing to change.' } }
    const nextRecord = { ...record, content: next, styleId: look.styleId || record.styleId, layout: look.layout || record.layout }
    let operations
    let redrawn
    // one section's data: that section drawn again (AppA's recompileSection keeps hand-placed notes); else the page
    let sectionOps = null
    if (!all && typeof service.recompileSection === 'function') {
      try {
        sectionOps = []
        for (const id of changed) sectionOps.push(...(await service.recompileSection(nextRecord, id, slate)))
      } catch (error) {
        if (!/is not built yet/.test(error?.message || '')) throw asProblem(error)
        sectionOps = null
      }
    }
    if (!sectionOps) {
      const compiled = await run(() => service.compile(next, { styleId: nextRecord.styleId, layout: nextRecord.layout, frame: look.frame || record.frame.preset, origin: originOf(record), seed: record.seed ?? 1 }))
      const gone = infographicNotes(slate, record)
      const landing = landingOperations(compiled, { ...(record.hero && { hero: record.hero }), ...(record.prompts && { prompts: record.prompts }) })
      operations = [...(gone.length ? [{ kind: 'delete_nodes', target: { ids: gone } }] : []), ...landing.operations]
      redrawn = ['all']
    } else {
      operations = sectionOps
      if (!operations.some((op) => op.kind === 'update_slate' && op.changes?.infographic)) operations.push({ kind: 'update_slate', changes: { infographic: nextRecord } })
      redrawn = [...changed]
    }
    const message = summary || 'Changed the infographic'
    const landed = await landOnSlate(principal, slate, operations, ctx, { message, propose: ctx.mode === 'propose', suggestOnly: !person && Boolean(input.approve?.length) })
    return {
      status: landed.status,
      body: {
        ok: true, mode: ctx.mode, shareId: slate.shareId, revision: landed.body.revision ?? 0, outcome: landed.body.outcome, redrawn,
        ...(summary && { summary }), notes, ...(landed.body.suggestions && { suggestions: landed.body.suggestions }), ...(ctx.mode === 'preview' && { operations }), ...(cost && { cost }),
        message: `${landed.body.outcome === 'suggested' ? 'Suggested' : landed.body.outcome === 'preview' ? 'Would change' : 'Changed'} ${redrawn[0] === 'all' ? 'the infographic' : `${redrawn.length} ${redrawn.length === 1 ? 'section' : 'sections'}`} (${notesIn(operations)} notes drawn again).`,
      },
    }
  },
})
