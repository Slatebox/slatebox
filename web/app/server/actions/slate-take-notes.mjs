// "Copy these three to my Launch slate" in Ask Slatebox (chat-intents/copy-notes.mjs, its card CopyNotesCard.jsx): notes
// taken from the slate a person looks at onto another of theirs, without opening it.
//
//   slates.notesTo    the slates of theirs a name may mean, each one they may edit
//   slates.takeNotes  the notes, with the lines between them, put on one of those
//
// The notes go through what a copy and a paste go through (imports/api/common/notes-clipboard.mjs), so nothing travels
// here that would not travel there: no comment, vote, answer or name. Who may take them is who may copy the slate
// (slates.copy), who only reads it without what a board there still hides; where they may go is where the person may edit. Words
// of a class carry its mark along, as in a copy of the slate (classroom/class-mark.mjs). An agent's arrive as any edit of its own does: as a
// suggestion, or saved and undoable where a person lets it edit directly (canvasEdit); it finds the slate with slates.list.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import slatesCopy from './slate-copy.mjs'
import { slateListEntry } from './slate-list.mjs'
import { editableSlate, refuseOwnDrawing } from './slate-import-core.mjs'
import { applyToCanvas, canvasEdit, refuseWhilePaused } from './slate-operations.mjs'
import { stepPlan, undoRecord } from './slate-undo-record.mjs'
import { carryMark } from '../classroom/class-mark.mjs'
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { slatePreview } from '../../imports/api/common/slate-preview.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { importOrigin } from '../../imports/api/common/mermaid/index.mjs'
import { alsoWaiting, CLIPBOARD_LIMITS, clipboardOf, NOTHING_TO_COPY, packNotes, pastedLine, readNotes, storedCopies, TOO_MUCH_TO_COPY } from '../../imports/api/common/notes-clipboard.mjs'

const SHOWN = 6
// what an agent's edit holds: a note is one step of it, and a line is one
const AGENT_AT_ONCE = 50
const plain = (name) => String(name ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

export const notesTo = defineAction({
  id: 'slates.notesTo',
  title: 'Find a slate to copy notes to',
  description: 'The slates the person may edit whose name holds these words, their own first, for copying notes there.',
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest'],
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, name: { type: 'string', maxLength: 200 } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { slates: { type: 'array', items: { type: 'object', properties: { shareId: { type: 'string' }, name: { type: 'string' } }, required: ['shareId', 'name'] } } },
    required: ['slates'],
  },
  async handler(principal, input, { deps, inPage }) {
    const user = await deps.loadUser(principal.userId)
    if (!user) throw problem(404, 'not_found', 'This account no longer exists.')
    const q = String(input.name ?? '').trim() || undefined, found = []
    for (const scope of ['mine', ...(user.orgId ? ['team'] : [])]) {
      const rows = await deps.listSlates({ userId: principal.userId, orgId: user.orgId || null, scope, q, limit: 25, sort: 'updated' })
      for (const row of rows) {
        if (row.shareId === input.shareId || found.length >= 25) continue
        // (the team's list has slates one may only look at, too)
        if (scope === 'team' && !(await deps.resolveSlateForUser(row.shareId, principal.userId, { inPage: inPage === true }))?.canEdit) continue
        found.push(slateListEntry(row, principal.userId, deps.appOrigin()))
      }
    }
    const exact = (one) => (q && plain(one.name) === plain(q) ? 0 : 1)
    return { slates: found.sort((a, b) => exact(a) - exact(b)).slice(0, SHOWN).map(({ shareId, name }) => ({ shareId, name })) }
  },
})

/** The lines among these notes, as a copy takes them. */
const linesAmong = (nodes, ids) => nodes.flatMap((node) => (node.relationships?.associations ?? []).filter((line) => line && ids.has(line.childId) && line.parentId === node.options.id).map((line) => ({ from: line.parentId, to: line.childId, data: line })))

export const takeNotes = defineAction({
  id: 'slates.takeNotes',
  title: 'Copy notes to another slate',
  description: 'Copy notes of one slate, with the lines between them, onto another slate you may edit, in free space beside what is there. You need the rights to copy the slate they are on (slates.copy). Their looks, drawings, groups and depth come along; comments, votes and answers stay behind, and a card of a board arrives as a plain note. An agent copies 50 notes at a time, and a line between two of them counts as one more.',
  toolset: 'slates',
  heldTool: true,
  words: 'copy paste notes shapes selection bring over reuse from another slate to another board between slates',
  tool: { name: 'copy_notes', title: 'Copy notes to another slate', description: 'Copy some notes of one slate, with the lines between them, onto another slate the person may edit.' },
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/notes/copy', operationId: 'copyNotes' } },
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: {
      shareId: { ...shareIdInput, description: 'The slate the notes are on.' },
      noteIds: { type: 'array', description: 'The ids of the notes (slates.get lists them).', items: { type: 'string', minLength: 1, maxLength: 200 }, minItems: 1, maxItems: CLIPBOARD_LIMITS.notes },
      to: { ...shareIdInput, description: 'The slate they go to.' },
    },
    required: ['shareId', 'noteIds', 'to'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string', description: 'The slate they are on now.' }, name: { type: 'string' }, count: { type: 'integer', minimum: 1, description: 'How many notes were copied.' }, revision: { type: 'integer' },
      said: { type: 'string', description: 'What could not come along, in one sentence; empty when everything did.' }, outcome: { type: 'string', description: 'For an agent: saved, or suggested (its person keeps it on the slate).' },
    },
    required: ['shareId', 'count'],
  },
  async load(principal, input, ctx) {
    if (input.shareId === input.to) throw problem(400, 'invalid_request', 'The notes are on that slate already.')
    const { source } = await slatesCopy.load(principal, { shareId: input.shareId }, ctx)
    const target = await editableSlate(principal, input.to, ctx.deps, { inPage: ctx.inPage === true })
    refuseOwnDrawing(target, 'notes')
    return { source, target }
  },
  async handler(principal, input, { resource: { source, target }, ...ctx }) {
    const wanted = new Set(input.noteIds), own = new Set((source.nodes ?? []).map((node) => node?.options?.id))
    // (a board's cards are drawn from the board: each goes along as what it says and how it looks)
    const nodes = slatePreview(source).nodes.filter((node) => node?.options && wanted.has(node.options.id))
    const ids = new Set(nodes.map((node) => node.options.id)), cards = nodes.filter((node) => !own.has(node.options.id) && !node.options.isComment && node.options.hidden !== true).length
    // (who may edit the slate has them in the copy too, and hears it)
    const hides = waitingNotes(source), waiting = nodes.filter((node) => hides.has(node.options.id) && !node.options.isComment && node.options.hidden !== true).length
    const packet = packNotes({ notes: nodes.map((node) => node.options), lines: linesAmong(nodes, ids), cards })
    if (!packet) throw problem(400, 'nothing_to_copy', nodes.length ? NOTHING_TO_COPY : 'Those notes are not on the slate any more.')
    const made = clipboardOf(packet)
    if (!made) throw problem(400, 'too_much_to_copy', TOO_MUCH_TO_COPY)
    // Read again as a paste is. (trusted: both ends are this server's own slates.)
    const got = readNotes(made.packed, { trusted: true, origin: new URL(ctx.deps.appOrigin()).origin })
    if (!got) throw problem(400, 'nothing_to_copy', 'Those notes could not be copied.')
    // (an agent writes no depth where 3D is off, so its copy goes without)
    if (principal.kind === 'agent' && !solidsHere()) for (const note of got.notes) for (const key of Object.keys(note)) if (key.startsWith('solid')) delete note[key]
    let copies = null
    // Put on the slate as they are, the way something taken away comes back whole: open canvases draw them as they are too.
    const step = (current) => {
      copies ??= storedCopies(got, { at: importOrigin(slatePreview(current).nodes), newId: ctx.deps.newId })
      return stepPlan(undoRecord({ ...current, nodes: [...current.nodes, ...copies] }, current), current, 'undo')
    }
    const message = `${got.notes.length === 1 ? 'A note' : `${got.notes.length} notes`} copied here.`, userMessage = 'Copy notes to another slate', expectedRevision = target.revision ?? 0
    const answer = { shareId: target.shareId, name: target.options?.name || '', count: got.notes.length, said: [pastedLine(got), waiting && alsoWaiting(waiting)].filter(Boolean).join(' ') }
    await refuseWhilePaused(principal, { ...ctx, resource: target })
    const agents = principal.kind === 'agent', operations = agents ? step(target).drawing : []
    if (operations.length > AGENT_AT_ONCE) {
      const joined = operations.length - got.notes.length
      throw problem(400, 'too_many_at_once', `An agent copies ${AGENT_AT_ONCE} notes at a time, and each line between two of them counts as one more. These are ${got.notes.length} notes${joined > 0 ? ` and ${joined} ${joined === 1 ? 'line' : 'lines'}` : ''}: copy them in parts, notes that are joined together.`)
    }
    // (a step that brings back what an edit took away, and there was no such edit: it is only drawn as one)
    const asked = { plan: { message, operations }, userMessage, expectedRevision }, stored = { ...ctx, resource: target, ...(!agents && { stepOf: { undo: 'copied' }, step, source: 'copied-notes', classChecked: true }) }
    // The slate they come to says of which class they are before they are on it, for the server alone. Asked first whether they
    // can come at all: one that takes nothing in is left as it was.
    await applyToCanvas(principal, asked, { ...stored, mode: 'preview' })
    await carryMark({ from: source._id, to: target._id, copyMark: ctx.deps.classCopyMark, mark: ctx.deps.markClassCopy })
    if (agents) {
      const { body } = await canvasEdit(principal, asked, stored)
      return { ...answer, revision: body.revision, ...(body.outcome && { outcome: body.outcome }) }
    }
    const { body } = await applyToCanvas(principal, asked, { ...stored, mode: 'save' })
    return { ...answer, revision: body.revision }
  },
})

export default [notesTo, takeNotes]
