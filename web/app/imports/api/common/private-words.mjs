// What the Share window says under a slate's private choice: who can really open it. A slate in a project opens for the
// project's people and for anyone with the project's link too, so "to yourself" stands only where that is so.
// Plain data, shared by the window and its test (scripts/sharing-window-words.test.mjs).

/** The answer could not be read: the window says so instead of a sentence that may be wrong. */
export const REACH_FAILED = 'failed'

/** Share's line about a slate's stored picture. */
export const PICTURE_GOES = 'The last picture its link showed goes too.'

const CAN = Object.freeze({ READ: 'view', COMMENT: 'comment on', EDIT: 'edit' })

const projectOf = (reach) => (reach.name ? `the project ${reach.name}` : 'its project')
const linkWords = (reach) => (CAN[reach?.link] ? `Anyone with the project's link can ${CAN[reach.link]} this slate.` : '')

/** Copy link's step on a private slate: who its own address opens for, and the project's link where it is on. '' while not known. */
export function addressWords(reach) {
  if (reach === undefined || reach === REACH_FAILED) return ''
  const who = reach?.people ? `you, the people you added, and people in ${projectOf(reach)}` : 'you and the people you added'
  return [`Its address opens only for ${who}.`, linkWords(reach)].filter(Boolean).join(' ')
}

/** The private choice's own name, for someone in a team: people of the slate's project open it too. */
export const privateTitle = (reach) => (reach?.people ? 'People you add and the project' : 'Only people you add')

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
  const link = linkWords(reach)
  if (reach?.people) return { who: `Only you, people you add, and people in ${projectOf(reach)}.`, link }
  if (team) return { who: 'Choose who on your team can open it', link }
  return { who: added || link ? 'Only you and people you add.' : 'Keep this slate to yourself', link }
}
