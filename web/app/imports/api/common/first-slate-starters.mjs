// The three starters a first-run slate's Ask Slatebox opens with (first-slate.mjs plans them; the
// server stores them on options.firstRun). Each is tried against the board as it stands, the same
// gate the board's own starters pass (workshop-starters.mjs): a change to the board must make a
// proposal; a board brief, a library add and typed steps are read by their own readers when sent.
// Starter 2 is the board's best move: the planned one while it still works, else the board's own first.
import { proposeLaneReply } from './lane-conversation.mjs'
import { proposeDirectMapEdit } from './map-direct-edits.mjs'
import { workshopStarters } from './workshop-starters.mjs'
import { BRIEF_OPENER } from './first-slate.mjs'

/** Whether a first-run starter can be sent on this board as it stands. */
export function firstStarterWorks(model, item) {
  const text = typeof item?.text === 'string' ? item.text.trim() : ''
  if (!text) return false
  if (item.kind === 'brief') return BRIEF_OPENER.test(text)
  if (item.kind === 'add') return /^add\s/i.test(text)
  if (item.kind === 'steps') return /→|->/.test(text) || /^add\s.+\s(?:after|before)\s/i.test(text)
  // A move the rules would refuse (offered only as "Move anyway") is not a starter.
  try {
    if (model.lanes[0]?.station) { proposeDirectMapEdit(model, text); return true }
    return !proposeLaneReply(model, text, null).override
  } catch { return false }
}

const plain = item => ({ text: item.text, ...(Array.isArray(item.select) && { select: item.select }) })

/**
 * The starters to offer while the conversation has no turns: the planned ones (starter 2 recomputed
 * from the board when the planned move no longer works), then the board's own, each checked, no two
 * alike, three at most.
 */
export function firstRunStarters(model, seeded) {
  if (!Array.isArray(seeded) || !seeded.length) return workshopStarters(model)
  const own = workshopStarters(model)
  const [one, two, ...rest] = seeded
  const second = two && firstStarterWorks(model, two) ? two : own[0]
  const seen = new Set()
  return [one, second, ...rest, ...own].filter(Boolean)
    .filter(item => (item.kind ? firstStarterWorks(model, item) : true))
    .filter(item => { const key = item.text.trim().toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true })
    .slice(0, 3).map(plain)
}

/**
 * The first line Ask Slatebox says on a first-run slate: the board opened at once, and the agent offers to fit it (its
 * changes come as previews to Keep).
 */
export const FIRST_RUN_GREETING = 'This board is yours. Want me to fit it to your team? Tell me about it, or try a starter.'
/** The same line for someone the slate was shared with: the board is not theirs to be handed. */
export const JOINED_GREETING = 'Want to change something on this board? Say it here, or try a starter.'

// Where a launch-day welcome came from (first-slate-route.mjs LAUNCH_WELCOMES), by the key stored on the slate.
const WELCOME_NAMES = { hn: 'Hacker News', producthunt: 'Product Hunt' }

/** The first line on a first-run slate: with a launch-day welcome (options.firstRun.welcome), it says hello first. own: it is this person's slate. */
export function firstRunGreeting(firstRun, { own = true } = {}) {
  if (!own) return JOINED_GREETING
  const name = WELCOME_NAMES[firstRun?.welcome]
  // the launch-day page, "Where Slatebox fits" (welcome-ecosystem.mjs): its chips and these starters draw beside it
  if (name && firstRun?.key === 'welcome.ecosystem') return `Welcome, ${name}. This slate is live and yours, no sign-up needed. Click a chip on the page and the agent draws it beside the page, or pick a starter here and press Send.`
  return name ? `Welcome, ${name}. This slate is live and yours, no sign-up needed. Try a starter, or just say what to change.` : FIRST_RUN_GREETING
}
