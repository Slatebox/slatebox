// Admin › Feedback's words and small rules, kept out of the page so the tests read them (Feedback.jsx).
import { DISCUSSIONS_URL, KIND_LABELS, SOURCE_LABELS, STATUSES, STATUS_LABELS, digestLine, discussionText } from '../../../api/common/feedback.mjs'

export const FEEDBACK_PAGE = Object.freeze({
  title: 'Feedback',
  cloudSubtitle: 'Ideas, problems and questions people sent to the Slatebox team, from Slatebox Cloud and from self-hosted installs. Nothing here is posted anywhere.',
  selfHostSubtitle: 'Ideas, problems and questions people here sent to you, their admin. What they send to the Slatebox team is not kept here.',
  empty: 'Nothing here yet.',
  replyOff: 'They did not ask to be contacted, so there is no reply by email.',
  centralTitle: 'Send feedback to Slatebox',
  centralOn: 'People here can send feedback to the Slatebox team',
  centralOff: 'People here send feedback to you only',
  centralDetail: 'When it is on, Send feedback offers "Send to Slatebox" beside "Send to my admin", and says where each goes. Only what a person chooses to send goes: their words, its kind, a picture of their slate only if they attach it, an email address only if they tick "OK to contact me", the app version and their browser. Never slate content they did not attach, and never anyone else\'s.',
  centralLocked: 'This server\'s settings keep it off (selfHosted.feedback.central).',
  unverified: 'not verified',
  unverifiedReply: 'This address was typed in, not their account\'s own, so it is not checked: the reply leaves out what they wrote.',
})

/** The Feedback section's name in the admin sections, with how many are new: "Feedback (3 new)". */
export const sectionLabel = (title, fresh) => (Number(fresh) > 0 ? `${title} (${Number(fresh)} new)` : title)

/** The status tabs, with counts: [{ id, label, count }] (all first). */
export function statusTabs(counts) {
  const c = counts || {}
  return [{ id: 'all', label: 'All', count: c.total || 0 }, ...STATUSES.map((id) => ({ id, label: STATUS_LABELS[id], count: c[id] || 0 }))]
}

/** What the list asks the server for, from the page's filters. */
export function listQuery({ tab = 'all', q = '', tag = '', source = 'all' } = {}) {
  return {
    ...(tab !== 'all' && { status: tab }),
    ...(String(q).trim() && { q: String(q).trim().slice(0, 200) }),
    ...(String(tag).trim() && { tag: String(tag).trim().toLowerCase() }),
    ...(source !== 'all' && { source }),
  }
}

/** One line under an item's excerpt: kind, where from, when. */
export function itemLine(item, when = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })) {
  return [item.kind ? KIND_LABELS[item.kind] : null, SOURCE_LABELS[item.source] || null, item.via === 'agent' ? 'Sent by an agent' : item.via === 'chat' ? 'From Ask Slatebox' : null, item.createdAt ? when(item.createdAt) : null]
    .filter(Boolean).join(' · ')
}

/** Copy for GitHub Discussions: the words and their kind only, never who sent it. → { text, url } */
export const forDiscussions = (item) => ({ text: discussionText(item), url: DISCUSSIONS_URL })

export { digestLine }
