// The holder of waiting previews (server/exec/held-meteor.js) with a secret of its own, for tests that load the conversation's methods.
import { createHeld } from '../../web/app/server/exec/held.mjs'

export const heldPreviews = (options) => ({ held: createHeld({ secret: () => 'a secret for tests', ...options }) })
