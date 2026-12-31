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

import { keptText } from './kept-text.mjs'

/** The choices, in the order the card shows them. Hacker News and Product Hunt have their own (launch week, 2026-12). */
export const FOUND_US_CHOICES = Object.freeze(['agent', 'search', 'github', 'hn', 'producthunt', 'friend', 'shared', 'social', 'youtube', 'school', 'other'])
export const FOUND_US_LABELS = Object.freeze({
  agent: 'An agent',
  search: 'Search engine',
  github: 'GitHub',
  hn: 'Hacker News',
  producthunt: 'Product Hunt',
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
  social: 'Reddit, X, LinkedIn, Bluesky',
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
  // the line above the question: the card is the moment right after sign-up, so it says so first
  welcome: 'Your account is ready.',
  title: 'How did you hear about Slatebox?',
  body: 'Optional, one tap. It tells us what is working.',
  // with a guessed choice (foundUsGuess): {choice} is its label
  guessed: 'Looks like {choice}. Tap it to say so, or pick another.',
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
  const text = keptText(value)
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
 * over it). It never waits for the cookie notice (on a slate it waits for their own work, foundUsWaits): an unanswered one
 * stays where it is and the card sits above it (FOUND_US_ABOVE_COOKIE). Launch day 2026-12-09: waiting for the notice
 * meant 3 of 4 new accounts never saw the question, and 0 answers ever.
 */
export function foundUsCardDue({ member, student = false, ask, cloud, privacy = false, dialogOpen = false }) {
  return Boolean(member && !student && cloud && !privacy && !dialogOpen && ask === 'due')
}

/**
 * The start pages hold the card back (feat/activation-1213): a new account now lands on /new (the jobs, the prompt, the
 * courses) or on the slate it made as a guest, and on a phone the card, the after-save message and the cookie notice
 * covered the only way to start (TEST walk 2026-12-13, 390 px). It waits, still due, until the person is past the start
 * page: on their slate, the library, My slates.
 */
// (/teach is one too: the card came up there and stood beside the code a teacher's class was joining by, 2026-12-30)
const FOUND_US_HELD = [/^\/new(\/|$)/, /^\/teach(\/|$)/, /^\/start$/, /^\/canvas\/new$/, /^\/signup(\/|$)/]
export function foundUsHeldOn(pathname = '') {
  return FOUND_US_HELD.some((re) => re.test(String(pathname || '')))
}

/**
 * On a slate the question waits until the person has made something on it, and has paused (2026-12-28): it came a second
 * after a new account's first slate, over an empty or untouched board, and on a phone it covered most of it. Of 38
 * accounts with a slate, 14 had not changed a thing on theirs. It never comes beside another of the canvas's cards either
 * (corner-dock.mjs GROWTH_CARDS). Everywhere else (the library, My slates) it shows as before.
 * madeOn: the slate they made something on (ui/common/useQuestionTurn.js); cards: the growth cards up now. onStage: somebody
 * presents, or people are joining by phone, on this screen: others look at it, so it waits on every page.
 */
export const FOUND_US_PAUSE_MS = 15 * 1000
export function foundUsWaits({ pathname = '', madeOn = null, cards = [], onStage = false } = {}) {
  if (onStage) return true
  const shareId = foundUsSlate(pathname)
  return Boolean(shareId) && (madeOn !== shareId || cards.some((card) => card !== 'foundUs'))
}
/** The slate the page is on, or null. */
export const foundUsSlate = (pathname = '') => /^\/canvas\/([^/?#]+)/.exec(String(pathname || ''))?.[1] ?? null

/**
 * How far above the foot of the screen the card sits on a phone: clear of an unanswered cookie notice (main.css sets
 * --sb-cookie-room while the notice is on the page, 0 once it is answered), so neither covers the other.
 */
export const FOUND_US_ABOVE_COOKIE = 'calc(12px + env(safe-area-inset-bottom, 0px) + var(--sb-cookie-room, 0px))'

// The launch tags and sites, as the launch welcome knows them (first-slate-route.mjs LAUNCH_WELCOMES; a test keeps the two
// the same). Written here so the server's funnel, which reads this file, never loads the start page's modules.
export const FOUND_US_LAUNCH_SOURCES = Object.freeze({
  hn: { refs: ['hn', 'show-hn', 'showhn', 'hackernews', 'hacker-news'], hosts: ['news.ycombinator.com'] },
  producthunt: { refs: ['producthunt', 'product-hunt', 'ph'], hosts: ['producthunt.com', 'www.producthunt.com'] },
})

// Tags that mean "A shared slate or invite": the "Made with Slatebox · Make your own" mark on everything people share
// (made-with.mjs MADE_WITH_REF; a test keeps the two the same).
export const FOUND_US_SHARED_REFS = Object.freeze(['made-with'])

/**
 * The choice the card starts with, from where this browser first came from (growth.mjs readRemembered s, the first-touch
 * source), or null. The HN walk on PROD (2026-12-06): a visit that came with ref=hn still asked from scratch, with no
 * Hacker News among the choices. A Show HN or Product Hunt arrival (our ref tags, or the site as referrer, the same names
 * as the launch welcome: FOUND_US_LAUNCH_SOURCES) starts with that choice picked out, first in the row.
 */
export function foundUsGuess(source) {
  const value = typeof source === 'string' ? source.trim().toLowerCase() : ''
  if (!value) return null
  if (FOUND_US_SHARED_REFS.includes(value)) return 'shared'
  for (const [choice, { refs, hosts }] of Object.entries(FOUND_US_LAUNCH_SOURCES)) {
    if (refs.includes(value) || hosts.includes(value) || hosts.includes(`www.${value}`)) return FOUND_US_CHOICES.includes(choice) ? choice : null
  }
  return null
}

/** The card's choices in order: the guessed one first, then the rest as FOUND_US_CHOICES has them. */
export function foundUsOrder(guess = null) {
  return guess && FOUND_US_CHOICES.includes(guess) ? [guess, ...FOUND_US_CHOICES.filter((c) => c !== guess)] : [...FOUND_US_CHOICES]
}
