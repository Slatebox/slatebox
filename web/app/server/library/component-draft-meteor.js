// The Meteor side of smartComponents.draft (server/library/component-draft.mjs): the board builder's drafting,
// for a person's agent (workshops.js draftForAgent), and the library's builder slate (deps.library). Its
// refusals (the one-draft-a-minute wait, the meter, the administrator's switch) keep their own codes, with the
// status For you gives them (server/personal/meteor.js refusing).
import { draftForAgent } from '../methods/workshops'
import { refusing } from '../personal/meteor'
import { createComponentDrafts, COMPONENT_DRAFT_WORDS } from './component-draft.mjs'

const WORDS = { 'sign-in': COMPONENT_DRAFT_WORDS.guest, guest: COMPONENT_DRAFT_WORDS.guest }

/** `shared` is mount.js's deps, created after the library. */
export function createAppComponentDrafts(shared) {
  return createComponentDrafts({
    draft: refusing((input) => draftForAgent(input), WORDS),
    library: {
      canBuildDrafted: (principal) => shared.library.canBuildDrafted(principal),
      buildDrafted: (principal, input) => shared.library.buildDrafted(principal, input),
    },
  })
}
