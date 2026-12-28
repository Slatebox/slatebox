// What other code keeps because of a connected app: enterprise code adds a step for its own collections
// (enterprise/server/forget-app.mjs). Unlike removal-hooks.mjs, a step that fails is not swallowed: the connection
// stays queued and the whole pass runs again.
export const forgetSteps = []

/** step: async ({ tokenId, userId }, { collection, idsOf, inBatches }), safe to run twice. */
export function addForgetStep(step) {
  if (typeof step !== 'function') throw new Error('a forget step is a function')
  if (!forgetSteps.includes(step)) forgetSteps.push(step)
}
