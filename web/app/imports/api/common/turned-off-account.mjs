// A turned-off account on a self-hosted server, as this server's administrator sees it in Admin, and what turning it on
// does. Pure (scripts/turn-on-account.test.mjs). Only a company directory (SCIM) turns accounts off, and while one is
// connected it turns them on again too: what an administrator turned on it would turn off at its next word.

/**
 * What the administrator may do about an account: null (it is on, or this is Slatebox Cloud), or { canTurnOn, why }.
 * account: { off, student, person } (person: a real account of its own); directoryConnected: true, false, or
 * anything else when nobody could tell, which counts as connected.
 */
export function turnOnRule({ off, student, person }, { selfHosted, directoryConnected }) {
  if (selfHosted !== true || off !== true) return null
  if (student === true) return { canTurnOn: false, why: 'student' }
  if (person !== true) return { canTurnOn: false, why: 'not-a-person' }
  if (directoryConnected !== false) return { canTurnOn: false, why: 'directory' }
  return { canTurnOn: true, why: null }
}

/** Who turned it off, naming the team whose directory it was when that is known. */
export function turnedOffBy(team) {
  return team ? `Turned off by the company directory of ${team}.` : 'Turned off by your company directory.'
}

/** Why there is no button, beside the account. */
export const WHY_NOT = Object.freeze({
  directory: `${turnedOffBy()} Turn it on again there.`,
  student: 'Turned off. A student account is managed in its class.',
  'not-a-person': 'Turned off.',
})

/**
 * What turning it on does, before it is done. teams: the names of the teams it is still in; handedOver: slates of
 * theirs went to somebody else.
 */
export function turnOnWords(teams = [], { handedOver = false } = {}) {
  const stay = handedOver ? ' Slates that were handed to somebody else stay with them.' : ''
  if (!teams.length) return `They can sign in again. A paid seat counts only once they’re in a team.${stay}`
  const last = teams[teams.length - 1]
  const list = teams.length > 1 ? `${teams.slice(0, -1).join(', ')} and ${last}` : last
  return `They can sign in again and are back in ${list}. A paid seat counts for them again.${stay}`
}
