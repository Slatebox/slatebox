// The name a board keeps of who did something ("Moved anyway by Sam · Nov 23", a rule's audit line), and which fields of the
// account it reads. The server names a person here, and tells their own page that name with the board (creativeSlates.state
// `nameHere`), so the board says the same before and after it is saved.
import { isStudentAccount } from './classroom.mjs'
import { namePart } from './person-name.mjs'

export const MOVER_FIELDS = Object.freeze({ 'profile.firstName': 1, 'profile.lastName': 1, 'profile.name': 1, username: 1, isAnonymous: 1, orgId: 1, isOrgOwner: 1, teams: 1, 'classroom.student': 1 })
const LETTERS = 80 // as a board counts them; it refuses a longer name

// A username somebody chose: never an address, and never the one made up for a school's account (server/roster/meteor.js).
const chosen = (username) => (/@|^class-[a-z0-9]{12}$/.test(username) ? '' : username)

/**
 * The name is part of the board as it is stored, so it goes wherever the slate goes, also when its owner opens it to others
 * later: a public link, a copy, a published talk, an export. So the first name (the last when that is all they gave; an
 * older account's one name, its first word) is said only when it is known to be fine; anybody else is the username they
 * chose, or "someone". known: only the server can tell (server/roster/board-names.mjs)
 *   'name'   nothing says they are or were a student, and the slate is no class's, or they teach there
 *   'class'  a student on a class's slate: "a student", as an account a school made is everywhere
 * A guest, and nobody signed in, is "a guest". Who it was stays in the slate's own record of the move
 * (server/workshop-move-log.mjs), by the account's id.
 */
export function moverName(account, known = null) {
  if (!account || account.isAnonymous) return 'a guest'
  if (isStudentAccount(account) || known === 'class') return 'a student'
  const { firstName, lastName, name } = account.profile ?? {}
  const given = known !== 'name' ? '' : namePart(firstName) || namePart(lastName) || namePart(name).split(' ')[0]
  const own = given || chosen(namePart(account.username)) || 'someone'
  let out = ''
  for (const letter of own) { if (out.length + letter.length > LETTERS) break; out += letter }
  return out
}
