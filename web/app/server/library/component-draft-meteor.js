// The Meteor side of smartComponents.draft and smartComponents.refine (server/library/component-draft.mjs): the board builder's drafting,
// for a person's agent (workshops.js draftForAgent), and the library's builder slate (deps.library). Its
// refusals (the wait past three drafts a minute, the meter, the administrator's switch) keep their own codes, with the
// status For you gives them (server/personal/meteor.js refusing).
import { boardEditsBetween } from './board-edits.mjs'
import { chatForAgent, draftForAgent } from '../methods/workshops'
import { refusing } from '../personal/meteor'
import { createComponentDrafts, COMPONENT_DRAFT_WORDS } from './component-draft.mjs'
import { Slates } from '../../imports/api/common/models'
import { learn } from '../learn/meteor'
import { connectedTools } from '../profile/integration-hooks.mjs'

const WORDS = { 'sign-in': COMPONENT_DRAFT_WORDS.guest, guest: COMPONENT_DRAFT_WORDS.guest }

/** `shared` is mount.js's deps, created after the library. */
export function createAppComponentDrafts(shared) {
  return createComponentDrafts({
    draft: refusing((input) => draftForAgent(input), WORDS),
    // smartComponents.refine: the board's own conversation for the person's agent, and the edits its proposal is
    chat: refusing((input) => chatForAgent(input), WORDS),
    editsBetween: boardEditsBetween,
    // kind quiz: a knowledge check's answers, kept apart from the board (server/learn)
    async saveKeys({ shareId, boardId, keys, userId }) {
      const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1 } })
      if (!slate) throw Object.assign(new Error('The new slate could not be found.'), { status: 500, code: 'draft_failed' })
      await learn.keys.set(slate._id, boardId, keys, { by: userId })
    },
    connectedTools: (userId) => connectedTools(userId),
    fill: (principal, input) => shared.toolBoards.fill(principal, input),
    library: {
      canBuildDrafted: (principal) => shared.library.canBuildDrafted(principal),
      buildDrafted: (principal, input) => shared.library.buildDrafted(principal, input),
    },
  })
}
