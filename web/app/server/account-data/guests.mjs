// The guests a person was before they signed in go with their account. Signing in moves a guest's slates, history,
// presentations, trash and courses into the account (methods/guest-handover.js); what it does not move stays under the
// guest's id: library drafts made on a start page, start page tiles, shapes, notifications, scripts their agents ran.
// The guest's own row stays too, marked handedOverTo, and no browser can be that guest again. So when the account ends,
// each of its guests ends as an account does, by the same removals. A guest has no guests of its own: this runs once
// for each.

/**
 * A purchase the guest's row still holds: Slatebox Pro paid as a guest, or its move link not opened yet (pro-claim.mjs).
 * The row stays for it; everything the guest made goes all the same.
 */
export const holdsPurchase = (guest) => Boolean(guest?.pro?.subscriptionId) || guest?.checkoutClaim?.kind === 'existing'

// The part leftovers.mjs writes down when a guest is not whole, by how the account ended: a member removed keeps the chat
// lines they wrote on others' slates (methods/team-member-slates.js), so their guest's stay too.
export const GUEST_PARTS = Object.freeze({ all: 'guests', chatStays: 'guestsChatStays' })

/**
 * guestsOf(userId) → the guests handed over to the account ({ _id, createdAt, pro, checkoutClaim }); steps: { name:
 * fn(guest, how) }, run in order; removeUser(guestId). how: { chatStays }, as the account ends. A step that fails is
 * logged and the others go on, and the guest's row then stays, so what is left still says whose it was; it is written
 * down (leftovers.mjs) so the next run finishes it. → how many guests are gone.
 */
export function createGuestRemoval({ guestsOf, steps, removeUser, leftovers = null, log = console }) {
  return async function removeGuestsOf(userId, how = {}) {
    if (typeof userId !== 'string' || !userId) return 0
    const chatStays = how?.chatStays === true
    const part = chatStays ? GUEST_PARTS.chatStays : GUEST_PARTS.all
    let guests
    try {
      guests = await guestsOf(userId)
    } catch (error) {
      // who they were could not be read: written down, so the next run reads it again
      log.warn('[account-data] guests not read', error?.message)
      await leftovers?.settle(userId, { [part]: false })
      return 0
    }
    let gone = 0
    let whole = true
    for (const guest of guests) {
      let all = true
      for (const [name, step] of Object.entries(steps)) {
        try {
          await step(guest, { chatStays })
        } catch (error) {
          all = false
          log.warn(`[account-data] guest ${name} not removed`, error?.message)
        }
      }
      if (all && !holdsPurchase(guest)) {
        try {
          await removeUser(guest._id)
          gone += 1
        } catch (error) {
          all = false
          log.warn('[account-data] guest row not removed', error?.message)
        }
      }
      whole &&= all
    }
    await leftovers?.settle(userId, { [part]: whole })
    return gone
  }
}
