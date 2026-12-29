// Inviting an imported person: their placeholder gets the address the archive gave and an
// enrollment email, so they can claim it. Runs without Meteor (tested in scripts/team-export.test.mjs).
//
// - An address that any account here already uses, in any letter case, is never given to a
//   placeholder: that person has to agree to move (needs_consent). Meteor finds accounts by
//   address without regard to case and finds none when two accounts share one, so a second
//   account with "alice@acme.test" beside "Alice@Acme.test" would lock the first person out.
// - The address is written, then checked again the way Meteor checks a new account's address:
//   if another account took it meanwhile, the write is undone.
// - An address the source had not verified is invited only when the administrator confirmed
//   that one address (confirmed: true). The same for someone who was turned off, in the old team or here.
// - With askToJoin, the account that already has the address is asked to join instead: a
//   one-time invitation (14 days) it accepts while signed in (import-core acceptJoin). Its token
//   is kept on the placeholder by hash only. Nobody joins a team without accepting.
// - On a server that sends no email nobody can be asked at the address. There the mover may get
//   the invitation's link instead (link: true) and hand it over: the same one-time invitation,
//   for the account that has the address, or for whoever signs up with it. The placeholder gets no
//   address and no sign-in from it, and the address counts as confirmed nowhere.
import { createHash, randomBytes } from 'node:crypto'
import { membershipsOf, turnedOffIn } from '../teams/memberships.mjs'

export const JOIN_DAYS = 14
export const hashJoinToken = (token) => createHash('sha256').update(String(token)).digest('hex')

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const sameAddress = (email) => ({ $regex: '^' + escapeRegex(email) + '$', $options: 'i' })
export const addressQuery = (email) => ({ 'emails.address': sameAddress(email) })
/** The accounts that have confirmed this address. */
export const confirmedQuery = (email) => ({ emails: { $elemMatch: { address: sameAddress(email), verified: true } } })

// Whether an imported person's row is an account of its own by now: an address was confirmed on it, or it can sign in (a
// password, a security key, Google, a company's sign-in, an open session). The enrollment email alone does not make it one.
// user: the whole row, services included.
const signsIn = (services) => Object.entries(services || {}).some(([name, kept]) => {
  if (name === 'email') return false
  if (name === 'password') return Boolean(kept?.bcrypt || kept?.argon2 || kept?.srp)
  if (name === 'resume') return Boolean(kept?.loginTokens?.length)
  return Boolean(kept)
})
export const isOwnAccount = (user) => (user?.emails || []).some((own) => own?.verified === true) || signsIn(user?.services)

/** Whether an imported person's invitation is open: the enrollment email went out and nobody claimed the place yet, or the invitation to join has not run out. */
export const hasOpenInvitation = (user, at) => !isOwnAccount(user) && (Boolean(user?.emails?.length) || new Date(user?.importPlaceholder?.join?.expiresAt).valueOf() > at)

/**
 * users: the driver's users collection. mailAvailable() → boolean. sendEnrollment(userId, email, { resultsToken }).
 * resultsLink(placeholder) (optional): the token of a link to the quiz results waiting for that person, or null
 * (moved-results.mjs); both emails carry it (resultsToken).
 * askToJoin({ placeholder, account, email, token, resultsToken }) (optional): emails the account that already has
 * the address an invitation to join, with the link that carries token.
 * joinUrl(token) (optional): the invitation's address, for link.
 * Returns invite(user, { confirmed, link }) → { url } | 'sent' | 'asked' | 'needs_consent' | 'unverified' |
 * 'turned_off' | 'mail_disabled' | 'already_invited' (also someone whose account is their own by now: isOwnAccount).
 */
export function createPlaceholderInvite({ users, mailAvailable, sendEnrollment, askToJoin = null, joinUrl = null, resultsLink = async () => null, now = Date.now, random = randomBytes }) {
  // a new invitation for this place; the one before it, if any, ends
  // (mailed: only whoever reads the mail of that address can have the link, import-core takeSeat)
  async function invitation(user, userId, mailed = false) {
    const token = random(32).toString('base64url')
    await users.updateOne(
      { _id: user._id },
      { $set: { 'importPlaceholder.join': { userId, tokenHash: hashJoinToken(token), expiresAt: new Date(now() + JOIN_DAYS * 86400000), askedAt: new Date(now()), ...(mailed && { mailed }) } } }
    )
    return token
  }
  const isOut = (join) => Boolean(join) && new Date(join.expiresAt).valueOf() > now()
  async function ask(user, account, email) {
    const { join } = user.importPlaceholder
    if (isOut(join) && join.userId === account._id) return 'already_invited'
    const token = await invitation(user, account._id, true)
    await askToJoin({ placeholder: user, account, email, token, resultsToken: await resultsLink(user) })
    return 'asked'
  }
  return async function invite(user, { confirmed = false, link = false } = {}) {
    // an account of its own is nobody's seat any more, whatever its address is now
    if (isOwnAccount(user)) return 'already_invited'
    const email = user?.importPlaceholder?.email
    if (!email) return 'needs_consent'
    // (someone invited on purpose before is not listed again)
    if (!confirmed && (user.importPlaceholder.turnedOff || turnedOffIn(user, user.orgId))) return user.emails?.length || user.importPlaceholder.join ? 'already_invited' : 'turned_off'
    if (user.importPlaceholder.emailVerified !== true && !confirmed) return 'unverified'
    const byLink = !mailAvailable()
    if (byLink && !(link && joinUrl)) return 'mail_disabled'
    // a link handed over already keeps working while the others are invited; asked for by address, that person gets a new one
    if (byLink && !confirmed && isOut(user.importPlaceholder.join)) return 'already_invited'
    const others = await users.find({ _id: { $ne: user._id }, ...addressQuery(email) }, { projection: { _id: 1, isAnonymous: 1, importPlaceholder: 1, orgId: 1, teams: 1, emails: 1, services: 1 } }).toArray()
    if (others.length) {
      // One account has it: that person is asked to join. Two (letter case), or a placeholder nobody claimed, or someone turned off in this team: nobody is.
      // Only the mover's own team counts: an account turned off anywhere else is asked like any other, since the answer would tell
      // the mover about it. Accepting refuses it (acceptJoin).
      const offHere = membershipsOf(others[0]).some((place) => place.orgId === user.orgId && place.disabled)
      const account = others.length === 1 && !others[0].isAnonymous && (!others[0].importPlaceholder || isOwnAccount(others[0])) && !offHere ? others[0] : null
      if (byLink) return account ? { url: joinUrl(await invitation(user, account._id)) } : 'needs_consent'
      return askToJoin && account ? ask(user, account, email) : 'needs_consent'
    }
    if (byLink) return { url: joinUrl(await invitation(user, null)) }
    const written = await users.updateOne({ _id: user._id, emails: { $size: 0 } }, { $set: { emails: [{ address: email, verified: false }] } })
    if (!written.matchedCount) return 'already_invited'
    if ((await users.countDocuments(addressQuery(email))) > 1) {
      await users.updateOne({ _id: user._id }, { $set: { emails: [] } })
      return 'needs_consent'
    }
    await sendEnrollment(user._id, email, { resultsToken: await resultsLink(user) })
    return 'sent'
  }
}
