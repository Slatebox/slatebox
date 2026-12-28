// Reporting a slate: the reasons, the switch and its limits, who counts toward hiding, and the words the form, the
// owner's page and the administrator's tab share. Pure: no Meteor, no database. The server side is
// server/slate-reports/core.mjs; counting reuses the public courses' distinctReporters.
import { REPORT_NOTE_MAX, distinctReporters } from '../learn/public-course-model.mjs'

export { REPORT_NOTE_MAX }

const DAY = 24 * 3600_000

/** The reasons, in the order the form shows them. urgent: the administrators are told at once, not in the daily mail. */
export const SLATE_REPORT_REASONS = Object.freeze([
  { id: 'harmful', label: 'Harmful or hateful', urgent: true },
  { id: 'sexual', label: 'Sexual, or puts a child at risk', urgent: true },
  { id: 'private', label: 'Someone’s private information' },
  { id: 'scam', label: 'A scam or malware' },
  { id: 'agent_trick', label: 'Hidden instructions meant to trick an agent' },
  { id: 'copyright', label: 'Copyright' },
  { id: 'other', label: 'Something else' },
].map(Object.freeze))
const REASON = new Map(SLATE_REPORT_REASONS.map((row) => [row.id, row]))
export const reasonLabel = (id) => REASON.get(id)?.label || 'Something else'
export const isUrgent = (reason) => REASON.get(reason)?.urgent === true

/** What an administrator decides. suspend: remove, and turn the owner's account off. */
export const SLATE_DECISIONS = Object.freeze(['restore', 'remove', 'suspend'])
/** What the owner is told was wrong, when a slate is removed: the reason the administrator chose. */
export const OWNER_REASONS = Object.freeze({
  harmful: 'It was harmful or hateful.',
  sexual: 'It was sexual, or put a child at risk.',
  private: 'It showed someone’s private information.',
  scam: 'It was a scam or led to malware.',
  agent_trick: 'It held hidden instructions meant to trick an agent.',
  copyright: 'It used someone else’s work without permission.',
  other: 'It broke the terms of use.',
})

export const CHECKING = Object.freeze({
  title: 'This slate is being checked.',
  owner: 'It was reported, so it is closed until a person has looked at it. Nothing is lost: if it is fine, it opens again just as it was. We tell you when we decide.',
  visitor: 'It is closed until a person has looked at it. Try again later.',
  removedTitle: 'This slate was removed.',
  // the reason (OWNER_REASONS) follows; the last sentence only for an owner an email reached that they can answer
  removedOwner: 'A person looked at it and removed it.',
  removedReply: 'If you think it was a mistake, reply to our email.',
})
export const REPORT_THANKS = 'Thanks. We will look at it.'
export const REPORT_THANKS_SELF_HOSTED = 'Thanks. An administrator of this server will look at it.'
export const REPORT_THANKS_CLASS = 'Thanks. Your teacher will look at it.'
export const BLOCK_WORDS = Object.freeze({
  label: 'Also block this person.',
  help: 'Their slates stop opening for you, and they can’t invite or mention you. Undo it in your Profile. They are not told.',
})

/**
 * The limits (settings.slateReports overrides any of them):
 *   hideReporters/hideDays   this many independent reporters within this many days hide a slate at once
 *   accountDays              an account counts toward that once it was this old when it reported
 *   turnedDown/turnedDownDays  after this many reports turned down within these days, a person's reports stop counting
 *   quietDays                how long a slate a person restored is not hidden by itself while it has not changed
 *   keepMonths               how long a report and a decision are kept after the decision
 *   childHides               who hides a slate at once by saying a child is at risk: 'anyone', 'established' or 'nobody'
 *   childHidesADay           how many slates a day that may do here when the reporter's account does not count
 *   mailTo                   where the administrators' mail goes (default: the instance's alert address)
 */
export const DEFAULT_SLATE_REPORTS = Object.freeze({
  hideReporters: 3, hideDays: 7, accountDays: 7, turnedDown: 3, turnedDownDays: 90, quietDays: 30, keepMonths: 12,
  childHides: 'anyone', childHidesADay: 10, mailTo: null,
})
/** How many slates one account that counts closes in 24 hours by saying a child is at risk: aDay of them, sameOwner of one owner's. */
export const CHILD_CLOSES = Object.freeze({ aDay: 2, sameOwner: 1 })
const CHILD_HIDES = Object.freeze(['anyone', 'established', 'nobody'])

/** Whether reporting is on here: settings.public.slateReports.on, the one value the page and the server read. Off by default. */
export function slateReportsOn(settings) {
  const on = settings?.public?.slateReports?.on
  if (on !== undefined && typeof on !== 'boolean') throw new Error('settings public.slateReports.on must be true or false')
  return on === true
}

/** The limits in force. Throws on a value that is not one, so a wrong setting stops the start. */
export function resolveSlateReports(deploy = {}) {
  const out = { ...DEFAULT_SLATE_REPORTS }
  for (const [key, value] of Object.entries(deploy || {})) {
    if (key === '//') continue
    if (!(key in DEFAULT_SLATE_REPORTS)) throw new Error(`settings slateReports.${key} is not a setting`)
    if (key === 'childHides') {
      if (!CHILD_HIDES.includes(value)) throw new Error(`settings slateReports.childHides is one of ${CHILD_HIDES.join(', ')}`)
    } else if (key === 'mailTo') {
      if (value !== null && value !== '' && !(typeof value === 'string' && /^\S+@\S+$/.test(value))) throw new Error('settings slateReports.mailTo must be an email address')
    } else if (!Number.isInteger(value) || value <= 0) throw new Error(`settings slateReports.${key} must be a whole number above 0`)
    out[key] = value || DEFAULT_SLATE_REPORTS[key]
  }
  return Object.freeze(out)
}

// Control characters, zero-width and bidirectional marks: a note is read by a person, never drawn as anything else.
const plain = (value, max) => Array.from(String(value ?? '').normalize('NFKC')).map((c) => {
  const code = c.codePointAt(0)
  return code < 32 || (code >= 127 && code < 160) || (code >= 0x200b && code <= 0x200f) || (code >= 0x202a && code <= 0x202e) || (code >= 0x2060 && code <= 0x206f) || code === 0xfeff ? ' ' : c
}).join('').replace(/\s+/g, ' ').trim().slice(0, max)

/** A report as sent: { reason, note, child, block } → { ok, … } | { ok: false, field, message }. */
export function readSlateReport(input = {}) {
  if (!REASON.has(input?.reason)) return { ok: false, field: 'reason', message: 'Choose what is wrong.' }
  const raw = typeof input.note === 'string' ? input.note : ''
  if (raw.length > REPORT_NOTE_MAX) return { ok: false, field: 'note', message: `Use ${REPORT_NOTE_MAX} characters or fewer.` }
  return { ok: true, reason: input.reason, note: plain(raw, REPORT_NOTE_MAX), child: input.reason === 'sexual' && input.child === true, block: input.block === true }
}

/**
 * Whether this account's report counts toward hiding a slate: a saved account with a confirmed address (or a sign-in
 * that vouches for one), old enough when it reported, not turned off, and not one whose reports keep being turned down.
 * account: { createdAt, isAnonymous, isDisabled, confirmed, turnedDown }.
 */
export function reportCounts(account, at, config = DEFAULT_SLATE_REPORTS) {
  if (!account || account.isAnonymous || account.isDisabled || !account.confirmed) return false
  if (account.turnedDown >= config.turnedDown) return false
  const made = new Date(account.createdAt || NaN).getTime()
  return Number.isFinite(made) && new Date(at).getTime() - made >= config.accountDays * DAY
}

/**
 * How many independent people reported it: of the reports that count and are recent, two are one reporter when they
 * share an account, a network address or its wider network, a team, or a company's mail domain. Those whose address the
 * server cannot tell (a proxy's, or one of an office's own network) are one together: nothing says they are apart.
 * reports: [{ userId, addressHash, networkHash, at, account: { …, orgIds, domain } }]
 */
export function independentReporters(reports, { now = Date.now(), since = 0, config = DEFAULT_SLATE_REPORTS } = {}) {
  const from = Math.max(now - config.hideDays * DAY, since)
  return distinctReporters(reports
    .filter((row) => new Date(row.at).getTime() >= from && reportCounts(row.account, row.at, config))
    .map((row) => ({
      userId: row.userId,
      addressHash: row.addressHash,
      groups: [row.networkHash && `n:${row.networkHash}`, !row.addressHash && 'unknown', ...(row.account.orgIds || []).map((id) => `t:${id}`), row.account.domain && `d:${row.account.domain}`].filter(Boolean),
    })))
}

/** Who sent it, in words that name nobody: "A guest", "A saved account, 2 years old". */
export function reporterWords({ guest = false, gone = false, days = null, student = false } = {}) {
  if (guest) return 'A guest'
  if (gone) return 'An account that was deleted since'
  if (student) return 'A student in the class'
  if (days === null) return 'A saved account'
  if (days < 1) return 'An account made that day'
  if (days < 60) return `An account ${days} ${days === 1 ? 'day' : 'days'} old`
  if (days < 730) return `An account ${Math.floor(days / 30)} months old`
  return `An account ${Math.floor(days / 365)} years old`
}
