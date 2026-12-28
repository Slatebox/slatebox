// Which connection a call came through: the _id of its slateApiTokens row (an app the person connected, or a token they
// made). null for a person, and for Slatebox's own agents, whose tokenId is a made-up name with a colon in it
// (session:..., chat:..., agent:slatebox:..., recipe:..., connector:...) and belongs to nobody's app.
//
// A record that exists because an app asked for it keeps this id, so it goes when the person disconnects the app
// (forget.mjs). A new kind of record does the same, and gets its line in forget.mjs or in the decisions the test keeps
// (scripts/forget-app-decisions.test.mjs).
import { forgetsOnEnd } from './why.mjs'

export const isConnectionId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)

export function connectionOf(principal) {
  return principal?.kind === 'agent' && !principal.firstParty && isConnectionId(principal.tokenId) ? principal.tokenId : null
}

/**
 * { tokenId } for a record made through a connection, {} for any other: spread into what is stored. {} for all of them
 * while this server does not forget ended connections (why.mjs): the id is kept for nothing else.
 */
export function madeThrough(principal) {
  const tokenId = forgetsOnEnd() ? connectionOf(principal) : null
  return tokenId ? { tokenId } : {}
}
