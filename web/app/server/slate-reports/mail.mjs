// The emails of a reported slate (server/slate-reports): the administrators', and its owner's. No Meteor. The owner is told
// the reason we decided on, never who reported it, how many did, or when.
import { DEFAULT_LOGO_URL, renderEmail } from '../email/templates.mjs'
import { OWNER_REASONS } from '../../imports/api/common/slate-reports/model.mjs'

const oneLine = (value, max = 80) => Array.from(String(value || '')).map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim().slice(0, max)

/** To the administrators' address: { text, details, adminUrl, logoUrl }, as metering/templates' meterAlert takes it. */
export function reportAlertMail({ text, details = null, adminUrl, logoUrl = DEFAULT_LOGO_URL }, { headline = 'A slate was reported' } = {}) {
  return renderEmail({
    subject: oneLine(text, 120),
    preheader: 'Reported slates wait in the admin area.',
    headline,
    paragraphs: [String(text || ''), ...(details ? [String(details)] : [])],
    cta: { label: 'Open Reported slates', url: adminUrl, textLabel: 'Reported slates' },
    reason: 'You got this email because this address is told about reported slates on this Slatebox.',
    logoUrl,
  })
}

/** The joined message after the hour's single alerts: { total, closed, child } more slates, in words. */
export function joinedAlert({ total, closed = 0, child = 0 }) {
  return {
    text: `${total} more ${total === 1 ? 'slate was' : 'slates were'} reported`,
    details: [
      closed && `${closed} ${closed === 1 ? 'is' : 'are'} closed until you decide.`,
      child && `In ${child}, somebody says a child is at risk: look at ${child === 1 ? 'that one' : 'those'} first.`,
      'After three alerts in an hour we send one message an hour. Every report is in the list.',
    ].filter(Boolean).join(' '),
  }
}

/**
 * To the slate's owner. kind: 'hidden' | 'restored' | 'removed' | 'suspended'; reason: one of OWNER_REASONS; message: what
 * the administrator wrote to them; wasRemoved: a restored slate had been removed, so its own pictures are gone; canReply: whether a reply to this email reaches somebody.
 */
export function ownerMail({ kind, name, reason = null, message = null, wasRemoved = false, firstName = null, url = null, canReply = false, logoUrl = DEFAULT_LOGO_URL }) {
  const slate = `“${oneLine(name) || 'Untitled slate'}”`
  const why = OWNER_REASONS[reason] || OWNER_REASONS.other
  const mistake = canReply ? 'If you think this is a mistake, reply to this email.' : 'If you think this is a mistake, ask an administrator of this server.'
  const quote = message ? { lead: 'They wrote:', text: String(message) } : null
  const mails = {
    hidden: {
      headline: `Your slate ${slate} is being checked`,
      paragraphs: ['It was reported, so it is closed until a person has looked at it.', 'Nothing is lost. If it is fine, it opens again just as it was, with its sharing and comments. We email you when we decide.',
        ...(canReply ? ['If there is something we should know about it, reply to this email.'] : [])],
    },
    restored: {
      headline: `Your slate ${slate} is open again`,
      paragraphs: [wasRemoved
        ? 'A person looked at it again. It is back with its sharing, comments and versions, but pictures and files that only this slate used are gone.'
        : 'A person looked at it and found nothing wrong. It is back just as it was, with its sharing, comments and versions.'],
      cta: url ? { label: 'Open the slate', url, textLabel: 'Open the slate' } : null,
    },
    removed: { headline: `Your slate ${slate} was removed`, paragraphs: [`A person looked at it and removed it. ${why}`, `${mistake} It can be brought back for 30 days, without the pictures and files that only this slate used.`], quote },
    suspended: { headline: 'Your Slatebox account is turned off', paragraphs: [`We removed your slate ${slate} and turned off your account. ${why}`, mistake], quote },
  }
  const mail = mails[kind]
  if (!mail) return null
  return renderEmail({
    subject: mail.headline, preheader: mail.paragraphs[0], firstName, logoUrl, quote: null, ...mail,
    reason: kind === 'suspended' ? 'You got this email because it is about your Slatebox account.' : 'You got this email because you own this slate.',
  })
}

/** The same in one line, for the bell. */
export function ownerLine({ kind, name }) {
  const slate = `"${oneLine(name) || 'Untitled slate'}"`
  return {
    hidden: `Your slate ${slate} is closed while it is being checked. Nothing is lost.`,
    restored: `Your slate ${slate} was checked and is open again.`,
    removed: `Your slate ${slate} was checked and removed.`,
  }[kind] || null
}
