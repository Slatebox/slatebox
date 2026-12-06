// What an account whose email is not confirmed yet may do with a team (arrival-friction-2, LAUNCH-CRITICAL). The HN walk
// on PROD (2026-12-06, hn-journey/desktop/13a-business-app.png): /business?plan=monthly → /team → "Confirm your email
// address before you make a team." with only a Close button, so a new sign-up could neither make a team nor buy Business
// in one sitting (Pro they could).
//
// The rule now:
//   - make a team, and share any slate by its link: at once. Nothing leaves Slatebox in their name, and the server never
//     required a confirmed email to make a team (organizations.create); only the page did.
//   - email invitations (users.invite) and paying for Slatebox Business (business.checkout): after the email is confirmed.
//     An unconfirmed address may be anyone's, so Slatebox would be emailing strangers for an account nobody vouched for
//     (enrollment mail goes from our domain), and the team's bills and receipts would go to an address nobody proved.
//     Someone who already pays for Pro proved a card, so Business stays open to them (as the team step always allowed).
//   - Slatebox Cloud only: a self-hosted server's own administrator is often never mailed a confirmation, and it emails
//     only for its own people.
// Pure: the page, the pay sheet, the server and the tests use the same rule and words.

/** { makeTeam, emailInvites, payBusiness } for an account: 'guest' | 'unverified' | 'member' (business-wall.mjs wallAccount). */
export function teamAllows(account, { proActive = false, cloud = true } = {}) {
  if (account === 'member') return { makeTeam: true, emailInvites: true, payBusiness: true }
  if (account === 'unverified') {
    if (!cloud) return { makeTeam: true, emailInvites: true, payBusiness: true }
    return { makeTeam: true, emailInvites: false, payBusiness: Boolean(proActive) }
  }
  return { makeTeam: false, emailInvites: false, payBusiness: false }
}

export const VERIFY_WORDS = Object.freeze({
  team: 'You can make your team and share any slate by its link now. Confirm your email to send invitations by email and to pay for Slatebox Business.',
  invite: 'Confirm your email to send invitations by email. Meanwhile, share any slate with its link: Share › Copy link works for everyone you send it to.',
  business: 'Confirm your email, and the payment opens right here with the plan you picked.',
  pay: 'Confirm your email, and the payment opens right here.',
  resend: 'Resend verification email',
  recheck: "I've verified",
  sent: (address) => `Sent. Check ${address || 'your inbox'} for the link, then press I've verified.`,
  notYet: (address) => `Not confirmed yet. Open the link in the email we sent to ${address || 'your address'}, then try again.`,
  done: 'Email confirmed. You can go on.',
  noMail: 'Email verification needs a mail server on this instance.',
})

/** The server's refusals, by what was refused. */
export const UNVERIFIED_REFUSALS = Object.freeze({
  invite: 'Confirm your email address before Slatebox emails invitations for you. You can share a slate by its link now.',
  business: 'Confirm your email address before you pay for Slatebox Business. Your team is ready meanwhile.',
})
