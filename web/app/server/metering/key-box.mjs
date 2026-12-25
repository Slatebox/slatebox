// What a person types into the box for a key, and into the box for the model's name beside it, is compared with their own Slatebox password before it is
// kept or used anywhere: a browser may have filled that in. The value itself is never logged or stored here.
// A comparison is a try at a password, so it is counted like one: per account, in the database, so every server
// counts the same tries. Past the limit nothing is compared and the key is not taken.
import { CONFIRM_REFUSALS, PASSWORD_TRIES } from '../../imports/api/common/confirm-address.mjs'

export const KEY_BOX_TRIES = Object.freeze([...PASSWORD_TRIES.link, ...PASSWORD_TRIES.account])
export const OWN_PASSWORD = 'That is your Slatebox password, not a key. Your browser may have filled it in: clear the box and paste the key itself.'
export const OWN_PASSWORD_AS_MODEL = 'That is your Slatebox password, not a model name. Your browser may have filled it in: clear the box and type the model name itself.'

// as typed, and without the spaces around it, which is what would be kept
const readings = (typed, words) => [...new Set([`${typed ?? ''}`, `${typed ?? ''}`.trim()])].filter((value) => value.trim()).map((value) => [value, words])

/**
 * tries          createWindowQuota (actions/rate-limit.mjs)
 * checkPassword  (user, typed) → true when it is the password of that account
 * → problem(user, typed, model?): the words for the person, or null. user carries services.password. A key and its
 *   model name come in one press of a button, and are one try.
 */
export function createKeyBox({ tries, checkPassword }) {
  return async function problem(user, typed, model = null) {
    const own = user?.services?.password
    if (!own?.bcrypt && !own?.argon2) return null
    const values = [...readings(typed, OWN_PASSWORD), ...readings(model, OWN_PASSWORD_AS_MODEL)]
    if (!values.length) return null
    const taken = await tries.take(`key-box:${user._id}`, KEY_BOX_TRIES)
    if (!taken.allowed) return CONFIRM_REFUSALS['too-many']
    for (const [value, words] of values) if (await checkPassword(user, value) === true) return words // eslint-disable-line no-await-in-loop
    return null
  }
}
