// What a person is told when the agent's infographic plan, or its reading of a change, could not be used even after the
// pipeline's own repair: said once, in these words. The conversation ends its turn on these codes
// (methods/ai/exec-chat.mjs): asking the model for the same infographic again runs the whole maker again, at full price.
export const PLAN_REFUSALS = Object.freeze({
  plan_unusable: 'The agent could not plan an infographic from this. Try again, or say more about what it should show.',
  plan_incomplete: 'The plan came back incomplete. Try again, or ask for fewer sections.',
  edit_unusable: 'The agent could not tell what to change. Say it another way, or name the section.',
  edit_unfit: 'The agent could not make that change fit the page. Name the section to change and what it should show, or ask for one smaller change.',
})
