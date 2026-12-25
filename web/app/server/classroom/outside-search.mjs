// Who may search outside Slatebox: pictures and icons (The Noun Project), and who may have a picture made. The words typed
// go to another company, so students' do not. The one rule every door asks (the style bar, a slate's background, the chat's
// notes, a presentation's pictures, the agents' icon search, the picture maker, an infographic's hero picture):
//   1. a student account (Slatebox Classes) never does
//   2. a person who joined a class with an account of their own does not on a class's slate; on their other slates they do,
//      but never for a picture where the design studio is on: no student has searched pictures there, the museums' included
//   3. nor does a guest (no name, no account) on a class's slate: there a guest may be a student who is not signed in
//   4. everyone else may, as before
// A search nobody typed (the icons and pictures the agent looks for, for a drawing or a presentation) has one rule more: none on a
// class slate, nor where a student ever edited the slate, nor on a copy of such a slate, whoever asks (unasked). It takes its
// words from the notes, and those may be a student's. An infographic's hero picture is under it too: its prompt is written from the
// slate, so on a class slate it keeps its drawn one.
// Built-in shapes and icons call nobody and stay for everyone. Pure: outside-search-meteor.js gives the collections.
import { isStudentAccount, isStudentAnywhere, STUDENT_LOCKS } from '../../imports/api/common/classroom.mjs'
import { isClassesTeam } from '../teams/classes-team.mjs'

export const CLASS_SLATE_WORDS = 'Searching for pictures and icons is off on class slates. Use the built-in shapes and icons.'
export const STUDENT_PICTURE_WORDS = 'Searching for pictures is off for students. Upload a picture instead.'
export const CLASS_SLATE_MAKING_WORDS = 'Making pictures is off on class slates. Upload a picture instead.'

export const UNASKED_CLASS_WORDS = 'I don\'t add found pictures on class slates. You can search for one yourself.'
export const UNASKED_UNSURE_WORDS = 'I can\'t tell whether this is a class slate, so I didn\'t look for pictures. You can search for one yourself.'
// (an agent outside that names none, or one that is not there)
export const UNASKED_NO_SLATE_WORDS = 'Say which slate the pictures are for (shareId): class slates have none.'
export const DECK_SLATE_GONE_WORDS = 'This slate is no longer here, so I didn\'t look for another picture.'
export const UNASKED_ICONS_UNSURE_WORDS = 'I can\'t tell whether this is a class slate, so only the built-in icons were searched.'
export const UNASKED_ICONS_NO_SLATE_WORDS = 'There is no such slate, so only the built-in icons were searched.'
export const SCHOOL_ACCOUNT_ICONS_WORDS = 'A school made this account, so only the built-in icons were searched. Say which slate the icons are for (shareId) to search for more.'
export const UNASKED_MAKING_UNSURE_WORDS = 'I can\'t tell whether this is a class slate, so no picture was made. Upload a picture instead.'
// what a refusal says for each kind of search nobody typed: on a class slate, when it cannot be told, and when no such slate is there
const UNASKED = Object.freeze({
  pictures: { inClass: UNASKED_CLASS_WORDS, unsure: UNASKED_UNSURE_WORDS, none: UNASKED_NO_SLATE_WORDS },
  icons: { inClass: CLASS_SLATE_WORDS, unsure: UNASKED_ICONS_UNSURE_WORDS, none: UNASKED_ICONS_NO_SLATE_WORDS },
  making: { inClass: CLASS_SLATE_MAKING_WORDS, unsure: UNASKED_MAKING_UNSURE_WORDS, none: UNASKED_MAKING_UNSURE_WORDS },
})

const SLATE = { projection: { shareId: 1, userId: 1, orgId: 1, projectId: 1, revision: 1, studentTouched: 1, classCopy: 1 } }

/**
 * → { refusal({ userId, shareId, making, pictures }) } the words that say why this person may not, or null. shareId: what the slate's
 *   address names; null: they are on no slate; left out: the caller does not say (a page from before this rule). making: a
 *   picture is made, not searched for. pictures: a picture is searched for, on a server with the design studio on.
 *   users, slates, slateAccess, projects, organizations, ltiPlatforms, posts   collections (posts: assignments in Google Classroom)
 *   events   the log of every slate's saves (slateEvents)
 * { unasked({ userId, shareId, pictures, icons, outside }) } the same for a search nobody typed. Whatever cannot be told is a no.
 *   icons, making: for icons, or a picture that is made (an infographic's), not for found pictures. outside: an agent outside the app asks, which may name any slate.
 *   deck: for a presentation that is there already, so its slate was saved once: none there is a slate that is gone.
 * { classCopy({ slateId, shareId }) } whether a copy of this slate is marked as one of a class slate (its classCopy, the server's
 *   alone); when it cannot be told, it is.
 */
export function createOutsideSearch({ users, slates, slateAccess, projects, organizations, ltiPlatforms = null, posts = null, events = null }) {
  // The slate an address names, as the canvas reads it (common/slate-open-role.mjs): its share id, its name or an invitation.
  async function slateAt(key) {
    const slate = await slates.findOne({ $or: [{ shareId: key }, { 'options.url_name': key }] }, SLATE)
    if (slate) return slate
    const grant = await slateAccess.findOne({ accessKey: key }, { projection: { slateId: 1 } })
    return grant ? slates.findOne({ _id: grant.slateId }, SLATE) : null
  }

  // A class's slate: a student's own, one in a class (its project, or a classes team), or one given out as an assignment.
  async function onClassSlate(slate) {
    const owner = slate.userId && await users.findOne({ _id: slate.userId }, { projection: { 'classroom.student': 1 } })
    if (isStudentAccount(owner)) return true
    const project = slate.projectId ? await projects.findOne({ _id: slate.projectId }, { projection: { roster: 1, orgId: 1, rootId: 1 } }) : null
    const root = project?.rootId && project.rootId !== slate.projectId
      ? await projects.findOne({ _id: project.rootId }, { projection: { roster: 1, orgId: 1 } }) : null
    if (project?.roster || root?.roster) return true
    for (const orgId of new Set([slate.orgId, project?.orgId, root?.orgId])) {
      if (orgId && await isClassesTeam({ organizations, ltiPlatforms }, orgId)) return true
    }
    const targets = [slate.shareId, slate.projectId, project?.rootId].filter((id) => typeof id === 'string')
    return Boolean(posts && await posts.findOne({ target: { $in: targets } }, { projection: { _id: 1 } }))
  }

  // Whoever saved a change to it, read once per revision (and a minute, for a row that came late): a drawing asks for each of its
  // notes, and every save makes a new one.
  const editors = new Map()
  async function editorsOf(slate) {
    const kept = editors.get(slate._id)
    if (kept && kept.revision === slate.revision && Date.now() < kept.until) return kept.people
    // (a save writes the slate first and its row in the log just after: kept only once this revision's own row is there)
    const whole = Number.isInteger(slate.revision) && await events.findOne({ slateId: slate._id, revision: slate.revision }, { projection: { _id: 1 } })
    const people = (await events.distinct('actor.userId', { slateId: slate._id })).filter((id) => typeof id === 'string' && id)
    editors.delete(slate._id)
    if (whole) editors.set(slate._id, { revision: slate.revision, people, until: Date.now() + 60_000 })
    if (editors.size > 200) editors.delete(editors.keys().next().value)
    return people
  }
  // Whether a student ever saved a change to it: whoever is one now or was in a class once, and one whose account is gone since
  // (roster/student-marks.mjs marks the slate then).
  async function studentEdited(slate) {
    if (slate.studentTouched === true) return true
    const people = await editorsOf(slate)
    return people.length > 0 && Boolean(await users.findOne({ _id: { $in: people }, $or: [{ 'classroom.student': true }, { 'teams.role': 'student' }] }, { projection: { _id: 1 } }))
  }
  const holdsStudentsWords = async (slate) => slate.classCopy === true || await onClassSlate(slate) || studentEdited(slate)

  const rule = {
    async unasked({ userId, shareId, pictures = false, icons = false, making = false, outside = false, deck = false } = {}) {
      const say = UNASKED[making ? 'making' : icons ? 'icons' : 'pictures']
      const words = await rule.refusal({ userId, shareId, pictures, making })
      if (words) return words
      try {
        if (typeof shareId !== 'string' || !shareId) {
          if (!icons || !outside) return say.none
          // the listed icon search names no slate: an account a school made works on class slates, so it has the built-in ones
          const user = await users.findOne({ _id: userId }, { projection: { createdByRoster: 1, 'services.lti.ids': 1 } })
          return user?.createdByRoster === true || user?.services?.lti?.ids?.length ? SCHOOL_ACCOUNT_ICONS_WORDS : null
        }
        const slate = await slateAt(shareId)
        // in the app it is a slate not saved yet: nobody but whoever asks has written on it
        if (!slate) return deck ? DECK_SLATE_GONE_WORDS : outside ? say.none : null
        return await holdsStudentsWords(slate) ? say.inClass : null
      } catch (error) {
        console.error('[outside-search]', error?.message)
        return say.unsure
      }
    },
    async classCopy({ slateId = null, shareId = null } = {}) {
      if (!slateId && !shareId) return false
      try {
        const slate = await slates.findOne(slateId ? { _id: slateId } : { shareId }, SLATE)
        return Boolean(slate && await holdsStudentsWords(slate))
      } catch (error) {
        console.error('[outside-search]', error?.message)
        return true
      }
    },
    async refusal({ userId, shareId, making = false, pictures = false } = {}) {
      const user = typeof userId === 'string' && userId
        ? await users.findOne({ _id: userId }, { projection: { isAnonymous: 1, 'classroom.student': 1, 'teams.role': 1, 'teams.disabled': 1 } }) : null
      if (isStudentAccount(user)) return making ? STUDENT_LOCKS.makePictures : STUDENT_LOCKS.outsideSearch
      const guest = !user || Boolean(user.isAnonymous)
      if (!guest && !isStudentAnywhere(user)) return null
      if (pictures && !guest) return STUDENT_PICTURE_WORDS
      const classSlate = making ? CLASS_SLATE_MAKING_WORDS : CLASS_SLATE_WORDS
      // a guest says which slate they are on, and one that cannot say has the built-in ones; so has a class's member whose
      // page does not say. On no slate at all a member searches as anyone does.
      if (typeof shareId !== 'string' || !shareId) return guest || shareId !== null ? classSlate : null
      const slate = await slateAt(shareId)
      return slate && await onClassSlate(slate) ? classSlate : null
    },
  }
  return rule
}
