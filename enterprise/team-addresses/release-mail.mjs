// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The owner's email when the reconciler releases an address paused 120 days for being offline
// (reconcile.mjs mailReleased). It uses the app's one email layout (server/email/templates.mjs
// teamAddressReleased) and the app's mail (meteor.js passes Email.sendAsync). It sends nothing when
// mail is off, and nothing off the prod instance, so test and dev servers never email anyone.
import { firstNameOf, teamAddressReleased } from '/server/email/templates.mjs'

export const RELEASE_MAIL_URL = 'https://docs.slatebox.com/installation/self-hosting/'

/**
 * @param {object} options
 * @param {() => boolean} options.mailAvailable   whether this server can send mail at all
 * @param {() => string} options.instance         'prod' | 'test' | 'dev' (claims settings().instance)
 * @param {(mail: { to, subject, html, text }) => Promise<unknown>} options.sendEmail
 * @param {(userId: string) => Promise<object|null>} options.findUser
 * @returns {((message: { userId, host, days }) => Promise<boolean>) | null}  null: no email at all
 */
export function releaseMailer({ mailAvailable, instance, sendEmail, findUser, url = RELEASE_MAIL_URL }) {
  return async function mailReleased({ userId, host, days }) {
    if (!mailAvailable() || instance() !== 'prod' || !userId) return false
    const user = await findUser(userId)
    const to = user && !user.isAnonymous ? user.emails?.[0]?.address : null
    if (!to) return false
    const { subject, html, text } = teamAddressReleased({ firstName: firstNameOf(user), host, days, url })
    await sendEmail({ to, subject, html, text })
    return true
  }
}
