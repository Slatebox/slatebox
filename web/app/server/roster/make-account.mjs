// A roster person's account, made by the server: no password, a student with no address at all. Plain Node, no Meteor
// (meteor.js wires it).
import { idTaken } from '../lti/first-account.mjs'
import { isAddress } from '../../imports/api/common/confirm-address.mjs'

// What Accounts says when an address is taken, which it looks up before it writes (in vague words unless they are switched on).
const ADDRESS_TAKEN = /already exists|check your credentials/i

/**
 * create     (options, { accountId }) => Accounts makes the account under that _id
 * users      the raw users collection
 * username   () => a new name for an account with no address
 * → ({ id, first, last, email, classroom }) => id, the _id the account is under. When a sign-in at the same moment made it
 *   already (the database said this _id is taken, or Accounts that the address is and this account has it), that is the
 *   account. Every other error is thrown.
 */
export function createAccountMaker({ create, users, username }) {
  async function madeAlready(error, id, email) {
    if (idTaken(error)) return Boolean(await users.findOne({ _id: id }, { projection: { _id: 1 } }))
    if (!email || error?.error !== 403 || !ADDRESS_TAKEN.test(error.reason)) return false
    return Boolean(await users.findOne({ _id: id, 'emails.address': email }, { projection: { _id: 1 } }))
  }

  return async function createAccount({ id, first, last, email: listed, classroom }) {
    // a school's list may hold what no account can have ("jlee@mvsd"): that person gets one without an address, and the class goes on
    const email = isAddress(listed) ? listed : null
    if (typeof id !== 'string' || !id) throw new Error('a roster account is made under an _id')
    const options = { profile: { firstName: first || '', lastName: last || '' }, ...(email ? { email } : { username: username() }) }
    try {
      await create(options, { accountId: id })
    } catch (error) {
      if (!(await madeAlready(error, id, email))) throw error
    }
    await users.updateOne({ _id: id }, { $set: { createdByRoster: true, ...(classroom && { classroom }) } })
    return id
  }
}
