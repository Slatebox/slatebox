// Who may have music made, and who may hear it. One place, asked before anything is sent and before any of it is handed out.
//
// Google's terms do not let its music be used in anything directed at, or likely to be used by, people under 18. So what is made
// there never reaches a classroom: not a student's account, not a class, not a teacher's account made for a school, not a
// slate a student owns, and not somebody we don't know (a guest). They hear our own score, which is as much music and is
// ours. Anything unknown or unreadable counts as a classroom. The provider is off until an operator turns it on, and its key
// has a name of its own: the key the rest of Slatebox uses for Google is never read here, and this one nowhere else.
//
//   musicProvider(env, settings) → { name, model, key } | null
//   schoolish(facts)             → true for anything that is, or may be, a classroom
//   makeRefusal({ provider, user, facts }) → { code, message } | null
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'

export const MUSIC_KEY = 'SLATEBOX_MUSIC_GOOGLE_KEY'
/** settings.music: { on: true, provider: 'google', model: 'lyria-4' }. Both the switch and the key, or nothing is made. */
export function musicProvider(env, settings) {
  const asked = settings?.music
  const key = typeof env?.[MUSIC_KEY] === 'string' ? env[MUSIC_KEY].trim() : ''
  if (asked?.on !== true || !key || (asked.provider ?? 'google') !== 'google') return null
  const model = typeof asked.model === 'string' && /^[a-z0-9.-]{3,60}$/.test(asked.model) ? asked.model : 'lyria-4'
  return { name: 'google', model, key }
}

export const OWN_PLAYS = 'Slatebox\'s own music plays.'
export const MUSIC_REFUSALS = Object.freeze({
  off: { code: 'music_off', message: `Making music from a description is not set up here. ${OWN_PLAYS}` },
  guest: { code: 'music_sign_in', message: `Sign in to describe your own music. ${OWN_PLAYS}` },
  school: { code: 'music_school', message: `Music made from a description is not for classrooms. ${OWN_PLAYS}` },
})

/** Every team role that a school gives, wherever the person has it. */
const inSchool = (user) => (Array.isArray(user?.teams) ? user.teams : []).some((team) => team?.role === 'student' || team?.role === 'coteacher')
/**
 * An account a school uses: a student's, a co-teacher's, or one that ever asked to be a teacher's. What came of it makes no
 * difference: somebody whose yearly check lapsed, or was turned down, may be in front of the same class.
 */
export const schoolAccount = (user) => isStudentAccount(user) || Boolean(user?.classroom) || inSchool(user) || (Boolean(user?.education) && user.education.status !== 'none')
/** facts: { user, owner, classId, teamHasClasses } as facts.mjs reads them; `unknown` when it could not. */
export const schoolish = (facts) => !facts || facts.unknown === true || Boolean(facts.classId) || facts.teamHasClasses === true || schoolAccount(facts.owner) || schoolAccount(facts.user)

export function makeRefusal({ provider, user, facts }) {
  // who it is comes first: a student is told the same whether or not a key is there
  if (schoolish(facts) || schoolAccount(user)) return MUSIC_REFUSALS.school
  if (!provider) return MUSIC_REFUSALS.off
  if (!user?._id || user.isAnonymous) return MUSIC_REFUSALS.guest
  return null
}
/** Whether a piece that was made may be played to this person on this slate. Everybody else hears our own. */
export const mayHear = ({ user, facts }) => Boolean(user?._id) && !user.isAnonymous && !schoolAccount(user) && !schoolish(facts)
