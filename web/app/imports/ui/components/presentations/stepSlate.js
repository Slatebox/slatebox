import { Meteor } from 'meteor/meteor'

/** The JSON of the slate a presentation's drill step opens (presentations.stepSlate), for the live player. */
export async function loadStepSlate(shareId) {
  const { slateJSON } = await Meteor.callAsync('presentations.stepSlate', { shareId })
  return JSON.parse(slateJSON)
}

/**
 * The live player's loader for `deck`: a plain presentation's drill steps name their slates by shareId; a course's
 * tour names them by its own keys, which its learn record maps to shareIds (course-publish.mjs).
 */
export const stepSlateLoader = (deck) => (key) => loadStepSlate(deck?.learn?.slates?.[key] || key)
