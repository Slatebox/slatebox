// The class sign-in (login option slateboxClass), without Meteor: a sign-in card, a name picked with a class code,
// or the one-time ticket of a Clever or ClassLink sign-in. meteor.js registers it with Accounts.
//
// Whatever finds the account, it is read here just before the session: a card or a code opens only a student
// account a roster made (class-account.mjs). A ticket is the person's own sign-in at their school's portal: it opens
// such a student account, or one its person linked to their school (service.mjs portalOpens).
import { CLASS_ACCOUNT_FIELDS, CONFIRM_ADDRESS, OWN_ACCOUNT_SIGN_IN, classAccount } from './class-account.mjs'

const refused = (code, message) => ({ refused: { code, message } })

/**
 * deps: rosters (service.mjs signInWithCard, claimSeat, opensFromPortal), joinLimiter (class-codes.mjs), tickets (sso/tickets.mjs),
 *   findAccount(userId, fields) → the account or null
 * → signIn(ask, address) → { userId }, { refused: { code, message } }, or undefined when ask is no class sign-in
 */
export function createClassLogin({ rosters, joinLimiter, tickets, findAccount }) {
  return async function signIn(ask, address) {
    try {
      let userId
      if (ask.kind === 'ticket') {
        userId = (await tickets.take(ask.ticket, ask.verifier))?.userId
        if (!userId) return refused(403, 'The sign-in expired or was started in another browser. Open Slatebox from your school portal again.')
        if (classAccount(await findAccount(userId, CLASS_ACCOUNT_FIELDS)) || (await rosters.opensFromPortal(userId))) return { userId }
        return refused(403, CONFIRM_ADDRESS)
      }
      if (ask.kind === 'card') userId = (await rosters.signInWithCard({ cardId: ask.cardId, secret: ask.secret })).userId
      else if (ask.kind === 'name') {
        const claim = () => rosters.claimSeat({ code: ask.code, secret: ask.secret || null, studentId: ask.studentId })
        // a typed code that matched nothing is a wrong one; a link's or card's 192-bit secret is not guessed, and "already joined" is no guess
        const out = ask.secret ? { value: await claim() } : await joinLimiter.typed(address, claim, (error) => error?.code === 'not_found')
        if (out.refused) return refused(429, 'Too many tries. Wait a minute.')
        userId = out.value.userId
      } else return undefined
      if (!classAccount(await findAccount(userId, CLASS_ACCOUNT_FIELDS))) return refused(403, OWN_ACCOUNT_SIGN_IN)
      return { userId }
    } catch (error) {
      return refused(403, error.message || 'That did not work. Ask your teacher.')
    }
  }
}
