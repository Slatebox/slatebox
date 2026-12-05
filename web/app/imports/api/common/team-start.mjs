// "Run it with your team" (growth tick 59, 2026-12-05). Prod, 14 days to 2026-12-05: 94 real people were active, 89 of
// them guests; 1 shared a link, 1 invited a team (and made the one team and project of the window), and no slate had a
// second editor, a view by someone else or a call with two people. People arrive alone, so a team canvas is used alone.
//
// The team moments (a retro, a weekly sync, a launch plan, a kickoff) start on slatebox.com, where each board has a
// "Run it with your team" link: /library/<slug>?copy=1&team=1. The person gets their own copy as before, and the copy
// opens with Share at one step: copy a link to paste where the team already is (Slack, Teams, the call's chat), edit or
// view. Nothing is sent for them. The slate becomes unlisted only when they press a button, and the step says so. Never
// for a student (students do not share outward), never on a slate that is not the person's own, once per arrival: the
// flag leaves the address, so a reload or Back never asks again.
// Plain data and reading, shared by the page and its tests (scripts/team-start.test.mjs).

/** The share source counted with a link made at this step (growth.mjs SHARE_SOURCES), and the teammate-shown kind. */
export const TEAM_SOURCE = 'team-start'

export const TEAM_START_WORDS = Object.freeze({
  heading: 'Run it with your team',
  body: 'Copy a link and paste it where your team is talking: Slack, Teams or your call’s chat. Anyone with an edit link can join this board and add to it with you, no account needed. The slate becomes unlisted: anyone with the link can open it.',
  edit: 'Copy edit link',
  view: 'Copy view link',
  after: 'Paste it in your team’s chat. You will see them on the board as they join.',
})

/**
 * The deep link's team flag (?team=1), read once. → { team, rest }: whether the person asked to bring their team, and
 * the query string to put back without it, so a reload or Back never asks again.
 */
export function readTeamRequest(search = '') {
  const params = new URLSearchParams(search)
  const team = params.get('team') === '1'
  params.delete('team')
  const rest = params.toString()
  return { team, rest: rest ? '?' + rest : '' }
}

/** Where a copy opens: its canvas, with the team flag when the person asked for it. */
export function teamCanvasPath(shareId, team = false) {
  if (typeof shareId !== 'string' || !shareId) return null
  return '/canvas/' + encodeURIComponent(shareId) + (team ? '?team=1' : '')
}

/**
 * Whether the slate opens with Share at the team step. Only for the person's own slate, never for a student, and only
 * once the slate and the person are known (a guest counts: guests can make a link).
 */
export function teamStartDue({ asked = false, own = false, student = false, signedIn = false } = {}) {
  return Boolean(asked && signedIn && own && !student)
}
