// The emails for free Slatebox Pro for teachers and staff: the link, the reminder before renewal,
// and a review that was not approved. The same layout as every Slatebox email (email/templates.mjs).
import { renderEmail } from '../email/templates.mjs'

const day = (date) => date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })

/** The link to the school address: once, for 24 hours, for the account that asked. */
export function educationLinkMail({ firstName, url, logoUrl }) {
  return renderEmail({
    subject: 'Confirm your school email for Slatebox',
    preheader: 'One link confirms you teach or work at your school. It works once, for 24 hours.',
    headline: 'Confirm your school email',
    firstName,
    paragraphs: [
      'You asked for free Slatebox Pro for teachers and staff with this school email address.',
      'Open this link while signed in to Slatebox, and confirm that you teach or work at this school.',
    ],
    cta: { label: 'Confirm my school email', url, textLabel: 'Confirm my school email' },
    after: ['The link works once, for 24 hours, and only for the account that asked. If it wasn\'t you, ignore this email: nothing changes.'],
    reason: 'You got this email because someone asked to verify this school address on Slatebox.',
    logoUrl,
  })
}

/** 30 days before the renewal date. */
export function educationReminderMail({ firstName, renewsBy, url, logoUrl }) {
  return renderEmail({
    subject: 'Renew your free Slatebox for teachers and staff',
    preheader: `Renew by ${day(renewsBy)} to keep everything in Slatebox Pro, with no card.`,
    headline: 'Time to renew',
    firstName,
    paragraphs: [
      `Free Slatebox Pro for teachers and staff renews once a year. Yours needs renewing by ${day(renewsBy)}.`,
      'Renewing takes a minute: confirm your school email address again in your profile.',
    ],
    cta: { label: 'Renew now', url, textLabel: 'Renew now' },
    after: ['Your slates stay yours whatever you choose.'],
    reason: 'You got this email because your Slatebox account is verified for teachers and staff.',
    logoUrl,
  })
}

/** A review a person at Slatebox could not approve. */
export function educationDecisionMail({ firstName, url, logoUrl }) {
  return renderEmail({
    subject: 'About your Slatebox school request',
    preheader: 'We could not verify this school address.',
    headline: 'We could not verify this school',
    firstName,
    paragraphs: [
      'A person at Slatebox looked at your request for free Slatebox Pro for teachers and staff, and could not verify this school address.',
      'You can try another school address, or sign in with your school Google or Microsoft account, from your profile.',
    ],
    cta: { label: 'Open my profile', url, textLabel: 'Open my profile' },
    after: ['Slatebox stays free to use either way.'],
    reason: 'You got this email because you asked Slatebox to verify a school address.',
    logoUrl,
  })
}
