// What the Share window says under a slate's private choice: who can really open it. A slate in a project opens for the
// project's people and for anyone with the project's link too, so "to yourself" stands only where that is so.
// Plain data, shared by the window and its test (scripts/sharing-window-words.test.mjs).

/** The answer could not be read: the window says so instead of a sentence that may be wrong. */
export const REACH_FAILED = 'failed'

const CAN = Object.freeze({ READ: 'view', COMMENT: 'comment on', EDIT: 'edit' })

/**
 * @param {object} asked
 * @param {object|null|undefined|'failed'} asked.reach  slateAccess.projectReach's answer; undefined while it is asked
 * @param {boolean} [asked.added]  someone is added to the slate by name
 * @param {boolean} [asked.team]   the window of someone in a team
 * @returns {{ who: string, link: string }} link: '' where the project's link is off
 */
export function privateWords({ reach, added = false, team = false } = {}) {
  if (reach === undefined) return { who: '', link: '' }
  if (reach === REACH_FAILED) return { who: 'Could not check who can open this slate. Close Share and open it again.', link: '' }
  const can = CAN[reach?.link]
  const link = can ? `Anyone with the project's link can ${can} this slate.` : ''
  if (reach?.people) return { who: `Only you, people you add, and people in ${reach.name ? `the project ${reach.name}` : 'its project'}.`, link }
  if (team) return { who: 'Choose who on your team can open it', link }
  return { who: added || link ? 'Only you and people you add.' : 'Keep this slate to yourself', link }
}
