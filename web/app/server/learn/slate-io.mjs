// How the course builder (builder.mjs) and group exercises (sessions) write a course's slates: through the slate save
// core (a revision, an event row, open canvases told), as the person keeping the draft. Notes are made by the engine's
// operations (add_nodes), a board is checked by the engine first and stored as the slate's first board (as the library's
// Keep stores one), and an undo puts back the notes and the board exactly as they were. No Meteor.
//   saveCore     the slate save core (save)
//   applyPlan    the engine's applyPlanToJSON
//   validate     the engine's validateWorkshop
//   samples      the engine's catalog samples (componentAddition reads them)
//   removeSlate  (principal, slate) → moves a slate the builder made to the trash
//   setParent    (childShareId, parentShareId) → the trail's parent (server/methods/slate-trail.js)
//   present      (principal, slate) → makes the slate's deck (optional)
import { componentAddition } from '../../imports/api/common/component-add.mjs'
import { draftNoteOperations } from '../../imports/api/common/learn/course-build.mjs'

let seq = 0
const prefix = () => `learn${Date.now().toString(36)}${(seq += 1).toString(36)}`

export function createSlateIO({ saveCore, applyPlan, validate = (board) => board, samples = {}, removeSlate, setParent, present = null }) {
  const save = (principal, slate, source, build) => saveCore.save({
    slateId: slate._id,
    actor: { kind: principal.kind === 'agent' ? 'agent' : 'person', userId: principal.userId, ...(principal.tokenId && { tokenId: principal.tokenId }) },
    source,
    // the slate is still in the project it was read in (the builder checked the caller's role there)
    conditions: slate.projectId ? { projectId: slate.projectId } : {},
    build,
  })

  return {
    /** Notes added beside what the slate holds: items [{ text, link? }]. → { revision } */
    async addNotes(principal, slate, items) {
      if (!items.length) return { revision: slate.revision ?? 0 }
      const ids = prefix()
      const saved = await save(principal, slate, 'learn', (current) => {
        const operations = draftNoteOperations(items, { nodes: current.nodes || [], idPrefix: ids })
        const applied = applyPlan(current, { message: 'Kept a course draft.', operations }, { requireMatches: true })
        return { set: { nodes: applied.slate.nodes } }
      })
      return { revision: saved.revision }
    },

    /** Each named note opens an address (a "›" note's slate): links { [nodeId]: url }. → { revision } */
    async linkNotes(principal, slate, links) {
      const operations = Object.entries(links || {}).map(([id, link]) => ({ kind: 'update_nodes', target: { ids: [id] }, changes: { link } }))
      if (!operations.length) return { revision: slate.revision ?? 0 }
      const saved = await save(principal, slate, 'learn', (current) => {
        const applied = applyPlan(current, { message: 'Linked the course steps.', operations }, { requireMatches: true })
        return { set: { nodes: applied.slate.nodes } }
      })
      return { revision: saved.revision }
    },

    /** The slate's first board, the engine's check first: added when it has none, else put in its place. → { revision } */
    async setBoard(principal, slate, workshop) {
      const board = validate(structuredClone(workshop))
      const saved = await save(principal, slate, 'learn', (current) => {
        const model = current.creative?.model
        if (model?.kind === 'workshop' && model.workshop) {
          return { set: { creative: { ...current.creative, revision: (current.creative.revision || 0) + 1, model: { ...model, workshop: board } } }, inc: { nativeConversationRevision: 1 } }
        }
        const added = componentAddition(current, { workshop: board }, samples)
        if (added.refused) throw Object.assign(new Error(added.refused), { status: 409, code: 'board_cap' })
        // (a lesson's board is drawn in the lesson's own look, as course-pack.mjs makes one and as a board put in its place above)
        if (added.set.creative) { delete added.set.creative.model.workshop.look; delete added.set.creative.cards }
        return { set: added.set, inc: { nativeConversationRevision: 1 } }
      })
      return { revision: saved.revision }
    },

    /** The notes and board a keep found, put back. → { revision } */
    async restore(principal, slate, snapshot) {
      const saved = await save(principal, slate, 'learn', () => ({
        set: { nodes: structuredClone(snapshot.nodes || []), creative: snapshot.creative ? structuredClone(snapshot.creative) : null },
        inc: { nativeConversationRevision: 1 },
      }))
      return { revision: saved.revision }
    },

    remove: (principal, slate) => removeSlate(principal, slate),
    setParent: (childShareId, parentShareId) => setParent(childShareId, parentShareId),
    ...(present && { present: (principal, slate) => present(principal, slate) }),
  }
}
