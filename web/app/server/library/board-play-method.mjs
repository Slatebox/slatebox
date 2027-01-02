// library.play: what Play on a smart component's page plays (board-play.mjs). For the page alone, like the player's other
// reads: an agent reads the board itself with library.get, so this is no action and no tool. Meteor is passed in.
import { toActionError } from '../actions/errors.mjs'
import { principalFromUser } from '../actions/principal.mjs'

/** A page asks once per play; these are per minute. */
export const PLAY_LIMITS = Object.freeze({ connection: 30, address: 240 })

/** { library: the library core, loadUser, makeError, scopes }: as mountDdp takes them (actions/mount.js). → Meteor's method */
export const boardPlayMethod = ({ library, loadUser, makeError, scopes }) => async function play(input) {
  try {
    const itemId = typeof input?.itemId === 'string' && input.itemId.length <= 160 ? input.itemId : ''
    return await library.play(principalFromUser(this.userId ? await loadUser(this.userId) : null, scopes), { itemId })
  } catch (error) {
    const failure = toActionError(error)
    throw makeError(failure.code, failure.message, { status: failure.status })
  }
}
