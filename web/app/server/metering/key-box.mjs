// What a person types into a box for a key, and into the fields beside it, is compared with their own Slatebox password
// before it is kept or used anywhere: a browser may have filled that in. The value itself is never logged or stored here.
// A comparison is a try at a password, so each value compared is counted like one (a key of two parts is three): per
// account, in the database, so every server counts the same tries. Past the limit nothing is compared and the key is not taken.
import { CONFIRM_REFUSALS, PASSWORD_TRIES } from '../../imports/api/common/confirm-address.mjs'
import { ownPasswordWords } from '../../imports/api/common/pasted-secret.mjs'

export const KEY_BOX_TRIES = Object.freeze([...PASSWORD_TRIES.link, ...PASSWORD_TRIES.account])
/** How many keys one save may bring: each is a try, so more could never be taken. */
export const KEYS_AT_A_TIME = Math.min(...KEY_BOX_TRIES.map(({ count }) => count))

// as typed, and without the spaces around it, which is what would be kept; each part of a two-part key too
function readings(typed) {
  const { value, label = 'key', parts = false } = typed && typeof typed === 'object' ? typed : { value: typed }
  const whole = `${value ?? ''}`
  const all = [whole, ...(parts ? whole.split(':') : [])].flatMap((text) => [text, text.trim()])
  return [...new Set(all)].filter((text) => text.trim()).map((text) => [text, ownPasswordWords(label)])
}

// each value once, however many fields hold it, in the order it was typed: Map of value → the words for the person
function valuesOf(typed) {
  const values = new Map()
  for (const [value, words] of typed.flatMap(readings)) if (!values.has(value)) values.set(value, words)
  return values
}

/**
 * tries          createWindowQuota (actions/rate-limit.mjs)
 * checkPassword  (user, typed) → true when it is the password of that account
 * → problem(user, ...typed): the words for the person, or null. user carries services.password; typed is a key, or
 *   { value, label, parts } (parts: a key of two parts, id:secret). Every value compared takes a try of its own.
 */
export function createKeyBox({ tries, checkPassword }) {
  return async function problem(user, ...typed) {
    const own = user?.services?.password
    if (!own?.bcrypt && !own?.argon2) return null
    for (const [value, words] of valuesOf(typed)) {
      const taken = await tries.take(`key-box:${user._id}`, KEY_BOX_TRIES) // eslint-disable-line no-await-in-loop
      if (!taken.allowed) return CONFIRM_REFUSALS['too-many']
      if (await checkPassword(user, value) === true) return words // eslint-disable-line no-await-in-loop
    }
    return null
  }
}

// The same look for every other box that takes another service's key (a cloud, a compliance tool, …): the services ask
// here, key-box-meteor.js answers with the account's own address and password.
let look = null
export const setOwnSignInCheck = (check) => { look = check }
/**
 * fields: [{ value, label }] as typed, one press of a button → the words for the person, or null. Asked after the rights
 * and the look of each field, before anything is kept or sent.
 */
export const ownSignInProblem = async (userId, fields) => (look && userId ? look(userId, fields) : null)
