// A Mermaid kanban or quadrant chart, saved as the smart component's board it reads into
// (imports/api/common/mermaid/boards.mjs): checked by the engine as every board is, then stored
// as the library's Keep and add_component store one (component-add-op.mjs): beside the slate's
// notes and boards (up to 8 a slate), or as the first board of a new slate. Open pages draw it
// live: they hear the slate's conversation revision move.
import { validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import 'slateboxjs/workshops/rules'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import { problem } from './errors.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { boardNamesSlate, componentAddition, componentSet } from '../../imports/api/common/component-add.mjs'
import { besideExisting } from '../../imports/api/common/conversation-preview.mjs'

/** The board as the engine reads it; a board it refuses is refused here, before anything is saved. */
export function checkedBoard(board) {
  try {
    return validateWorkshop(board.workshop)
  } catch (error) {
    throw problem(422, 'mermaid_unsupported', `This diagram can't be made into a board: ${error.message}`)
  }
}

/** The board added beside what the slate holds, as the slate stands at the save. → { revision, boardId } */
export async function saveBoardInto(principal, slate, workshop, { deps }) {
  const first = componentAddition(slate, { workshop }, samples)
  if (first.refused) throw problem(409, 'component_opens_new_slate', first.refused, { details: { fits: false } })
  let made = first
  let saved
  try {
    saved = await deps.saveCore.save({
      slateId: slate._id,
      actor: principal,
      source: 'mermaid',
      conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
      // Placed and named against the slate as it stands at the save (the save core fences the
      // write on its revision), so two adds at once never take one place or one id.
      build(current) {
        const again = componentAddition(current, { workshop }, samples)
        if (again.refused) throw Object.assign(new Error(again.refused), { code: 'board_cap' })
        made = again
        return { set: { ...again.set, ...boardNamesSlate(current, workshop) }, inc: { nativeConversationRevision: 1 } }
      },
    })
  } catch (error) {
    if (error?.code === 'board_cap') throw problem(409, 'component_opens_new_slate', error.message, { details: { fits: false } })
    if (error?.code === 'slate_changed' || error?.code === 'save_refused')
      throw problem(409, 'slate_changed', 'The slate changed while the board was being added. Retry.')
    throw error
  }
  return { revision: saved.revision, boardId: made.boardId }
}

/** What a new slate holding only the board stores (its fields as the first-run slate stores a board). */
export function boardSlateContent(workshop, name) {
  const origin = besideExisting([])
  const set = componentSet(workshop, origin)
  return {
    content: { options: { name, description: '', workshopOrigin: set['options.workshopOrigin'] }, nodes: [] },
    extra: { nativeCanvasDrawing: true, creative: set.creative },
  }
}
