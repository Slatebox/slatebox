// A visitor with no account acts on a slate by their admission, which lasts a day and is written by the server that let
// them in (organizations.trackGuest). Where it is missing on a page that had it (a tab open for longer, a connection that
// moved to another server during a release), the page asks again, as a reload would. Resolves whether they are let in.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'

export async function letInAgain({ slateId, guestCollaboratorId }) {
  if (Meteor.userId() || !guestCollaboratorId) return false
  const answer = await Meteor.callAsync(CONSTANTS.methods.organizations.trackGuest, { slateId, guestCollaboratorId }).catch(() => null)
  return answer?.allow === true
}

/**
 * The live room's next token for this page. refresh(pass) asks for one; carry(answer, pass) moves the open connection onto it.
 * A page that could write and is now told less asks to be let in again and once more for its token: whoever's access did
 * change is told the same twice, and stays with it.
 */
export function roomTokens({ role, pass = null, refresh, carry, again }) {
  let could = role === 'write'
  let held = pass
  const next = async () => {
    const fresh = await refresh(held)
    await carry(fresh, held)
    held = fresh?.wsParams?.token ?? null
    return fresh
  }
  return async () => {
    let fresh = await next()
    if (could && fresh?.relayRole !== 'write' && await again()) fresh = await next()
    could = fresh?.relayRole === 'write'
    return fresh?.wsParams ?? null
  }
}
