// The name a board keeps of who did something ("Moved anyway by Sam · Nov 23", a rule's audit line), and which fields of the
// account it reads. The page and the server both name a person here, so the board says the same before and after it is saved.
import { isStudentAccount } from './classroom.mjs'
import { namePart } from './person-name.mjs'

export const MOVER_FIELDS = Object.freeze({ 'profile.firstName': 1, 'profile.lastName': 1, 'profile.name': 1, username: 1, isAnonymous: 1, 'classroom.student': 1 })
const LETTERS = 80 // as a board counts them; it refuses a longer name

// A username somebody chose: never an address, and never the one made up for a school's account (server/roster/meteor.js).
const chosen = (username) => (/@|^class-[a-z0-9]{12}$/.test(username) ? '' : username)

/**
 * The account's first name (its last when that is all it gave; an older account's one name, its first word). Without any: "a
 * student" for a student account, whose username is never shown; a username they chose; else "someone". A guest, and nobody
 * signed in, is "a guest".
 */
export function moverName(account) {
  if (!account || account.isAnonymous) return 'a guest'
  const { firstName, lastName, name } = account.profile ?? {}
  const student = isStudentAccount(account)
  const own = namePart(firstName) || (student ? 'a student' : namePart(lastName) || namePart(name).split(' ')[0] || chosen(namePart(account.username)) || 'someone')
  let out = ''
  for (const letter of own) { if (out.length + letter.length > LETTERS) break; out += letter }
  return out
}
