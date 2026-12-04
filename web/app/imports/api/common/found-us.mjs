// "How did you hear about Slatebox?" (growth tick 44): one optional question, asked once, right after someone makes an
// account (a guest saving their work with a password or a passkey, a sign-up through Google, GitHub or Microsoft, a guest
// whose Pro purchase made the account). Agent answers (ChatGPT, Claude and the rest) often arrive with no referrer, so
// the beacon counts them as "direct"; the person's own answer says what the beacon cannot. Shared by the card
// (imports/ui/components/FoundUsCard.jsx), the server (server/growth/found-us-core.mjs, server/growth/meteor.js) and
// the growth funnel (funnel-core.mjs, the side steps below).
//
// - Optional and one tap: any choice is saved as it is tapped. "An agent" then offers which one, and "Other" a short
//   line; both are optional too. Skip (or ×) puts it away for good.
// - Asked once: the server marks the account when it is made (foundUsAsk 'due'), the card says it was shown before it
//   shows ('shown'), and an answer or a skip ends it ('answered', 'skipped'). An account is never asked again.
// - Slatebox Cloud only, never a student account, never a browser that sends Do Not Track or Global Privacy Control.
// - What is kept: the answer on the account (users.foundUs: choice, which agent, the short line) and, in the funnel's
//   counts, the choice and which agent (never the line), under the source that first brought the browser.

/** The choices, in the order the card shows them. */
export const FOUND_US_CHOICES = Object.freeze(['agent', 'search', 'github', 'friend', 'shared', 'social', 'youtube', 'school', 'other'])
export const FOUND_US_LABELS = Object.freeze({
  agent: 'An agent',
  search: 'Search engine',
  github: 'GitHub',
  friend: 'A friend or colleague',
  shared: 'A shared slate or invite',
  social: 'Social or community',
  youtube: 'YouTube',
  school: 'School or teacher',
  other: 'Other',
})
/** What a choice covers, for the card's titles and the Growth page. */
export const FOUND_US_HINTS = Object.freeze({
  agent: 'ChatGPT, Claude, Gemini, Perplexity, Copilot',
  social: 'Reddit, Hacker News, Product Hunt, X, LinkedIn',
})
/** "An agent": which one (optional, a second tap). */
export const FOUND_US_AGENTS = Object.freeze(['chatgpt', 'claude', 'gemini', 'perplexity', 'copilot'])
export const FOUND_US_AGENT_LABELS = Object.freeze({ chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini', perplexity: 'Perplexity', copilot: 'Copilot' })
/** "Other": the short line's cap, in characters. */
export const FOUND_US_OTHER_MAX = 80

/** The account's state for the question (users.foundUsAsk). Only 'due' shows the card. */
export const FOUND_US_STATES = Object.freeze(['due', 'shown', 'answered', 'skipped'])
/** How long after the card showed an answer is still taken (the card stays up while the person decides). */
export const FOUND_US_ANSWER_MS = 24 * 3_600_000
/** How long after the first tap "which agent" or the short line may still be added to it. */
export const FOUND_US_DETAIL_MS = 30 * 60_000

// Side steps in the growth funnel (growth.mjs SIDE_STEPS), each once per account: the choice (kind: a choice above), and
// which agent when the person said (kind: an agent above). Never the short line.
export const FOUND_US_STEPS = Object.freeze(['found-us', 'found-us-agent'])
export const FOUND_US_STEP_LABELS = Object.freeze({ 'found-us': 'Said how they heard about Slatebox', 'found-us-agent': 'Said which agent' })

export const FOUND_US_COPY = Object.freeze({
  title: 'How did you hear about Slatebox?',
  body: 'Optional, one tap. It tells us what is working.',
  whichAgent: 'Which one?',
  otherLabel: 'Where? (optional)',
  send: 'Send',
  skip: 'Skip',
  thanks: 'Thanks. That helps.',
})

/**
 * The short line for "Other", as kept: control characters, angle brackets and backticks out, spaces collapsed, trimmed,
 * at most FOUND_US_OTHER_MAX characters. Empty (or not a string): null.
 */
export function cleanFoundUsOther(value) {
  if (typeof value !== 'string') return null
  const text = value
    .normalize('NFKC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ')
    .replace(/[<>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return null
  return Array.from(text).slice(0, FOUND_US_OTHER_MAX).join('').trim()
}

/**
 * An answer from the card, checked: { answer: { choice, agent?, other? } } or { problem }. Only the choices above; which
 * agent only with "An agent", and only one of FOUND_US_AGENTS; the short line only with "Other", cleaned and capped. A
 * line longer than twice the cap is refused, not cut (nobody types that into a one-line field).
 */
export function readFoundUsAnswer(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { problem: 'Send a choice.' }
  const extra = Object.keys(input).filter((k) => !['choice', 'agent', 'other'].includes(k))
  if (extra.length) return { problem: `Unknown field: ${extra[0]}.` }
  const { choice, agent = null, other = null } = input
  if (typeof choice !== 'string' || !FOUND_US_CHOICES.includes(choice)) return { problem: `Choose one of: ${FOUND_US_CHOICES.join(', ')}.` }
  if (agent !== null) {
    if (choice !== 'agent') return { problem: 'Which agent goes with "An agent" only.' }
    if (typeof agent !== 'string' || !FOUND_US_AGENTS.includes(agent)) return { problem: `Which agent: one of ${FOUND_US_AGENTS.join(', ')}.` }
  }
  if (other !== null) {
    if (choice !== 'other') return { problem: 'The short line goes with "Other" only.' }
    if (typeof other !== 'string') return { problem: 'The short line is text.' }
    if (other.length > FOUND_US_OTHER_MAX * 2) return { problem: `Keep it under ${FOUND_US_OTHER_MAX} characters.` }
  }
  const line = choice === 'other' ? cleanFoundUsOther(other) : null
  return { answer: { choice, ...(agent && { agent }), ...(line && { other: line }) } }
}

/** A found-us step's kind as counted: a choice ('found-us') or an agent ('found-us-agent'), known names only; else null. */
export function foundUsStepKind(step, kind) {
  if (step === 'found-us') return FOUND_US_CHOICES.includes(kind) ? kind : null
  if (step === 'found-us-agent') return FOUND_US_AGENTS.includes(kind) ? kind : null
  return null
}

/**
 * Whether the card shows now: a member (not a guest, not a student) whose account is marked 'due', on Slatebox Cloud,
 * in a browser that has not asked not to be tracked, with the account dialog closed (it shows after the dialog, never
 * over it), and with no cookie notice on the page (consentPending: the person answers that first; on a phone both sit
 * at the foot of the screen, so the card would cover it).
 */
export function foundUsCardDue({ member, student = false, ask, cloud, privacy = false, dialogOpen = false, consentPending = false }) {
  return Boolean(member && !student && cloud && !privacy && !dialogOpen && !consentPending && ask === 'due')
}

/** Whether the cookie notice is still waiting for its answer on this page (CookieNotice.jsx renders data-cookie-notice until Got it). */
export const COOKIE_NOTICE_SELECTOR = '[data-cookie-notice]'
export function consentPendingOn(doc = globalThis.document) {
  try { return Boolean(doc?.querySelector(COOKIE_NOTICE_SELECTOR)) } catch { return false }
}
