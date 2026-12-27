// Who may search outside Slatebox: pictures and icons (The Noun Project), and who may have a picture made. The words typed
// go to another company, so students' do not. The one rule every door asks (the style bar, a slate's background, the chat's
// notes, a presentation's pictures, the agents' icon search, the picture maker, an infographic's hero picture):
//   1. a student account (Slatebox Classes) never does
//   2. a team's admins may turn it off (organizations.pictureSearch 'off', server/teams/picture-search.mjs): then nobody in the
//      team does, on any slate, nor anybody on the team's slates. Searches only: having a picture made follows the team's
//      agent settings (agent-policy/images.mjs)
//   3. a person who joined a class with an account of their own does not on a class's slate; on their other slates they do,
//      but never for a picture where the design studio or the museums' pictures are on: no student has searched pictures there
//   4. nor does a guest (no name, no account) on a class's slate: there a guest may be a student who is not signed in
//   5. everyone else may, as before
// A search nobody typed (the icons and pictures the agent looks for, for a drawing or a presentation) has one rule more: none on a
// class slate, nor where a student ever edited the slate, nor on a copy of such a slate, whoever asks (unasked). It takes its
// words from the notes, and those may be a student's. Nor on a slate made from something else before the save log said whether that
// was a class's (originUnknown), where one thing is not "nobody typed": an icon the person's own message asks for in the same
// words (askedForIcon). An infographic's hero picture is under it too: its prompt is written from the slate, so there it keeps
// its drawn one.
// Built-in shapes and icons call nobody and stay for everyone. Pure: outside-search-meteor.js gives the collections.
import { isStudentAccount, isStudentAnywhere, STUDENT_LOCKS } from '../../imports/api/common/classroom.mjs'
import { problem } from '../actions/errors.mjs'
import { MADE_FROM } from './class-mark.mjs'
import { createClassSlates, SLATE } from './class-slates.mjs'

export const CLASS_SLATE_WORDS = 'Searching for pictures and icons is off on class slates. Use the built-in shapes and icons.'
export const STUDENT_PICTURE_WORDS = 'Searching for pictures is off for students. Upload a picture instead.'
export const CLASS_SLATE_MAKING_WORDS = 'Making pictures is off on class slates. Upload a picture instead.'
export const TEAM_OFF_WORDS = 'Your team\'s admins turned off picture and icon search. Use the built-in shapes and icons, or upload a picture.'
export const TEAM_SLATE_OFF_WORDS = 'Picture and icon search is off on this team\'s slates. Use the built-in shapes and icons, or upload a picture.'

export const UNASKED_CLASS_WORDS = 'I didn\'t look for pictures here. You can search for one yourself.'
export const UNASKED_UNSURE_WORDS = 'I couldn\'t check this slate just now, so I didn\'t look for pictures. You can search for one yourself.'
// (an agent outside that names none, or one that is not there)
export const UNASKED_NO_SLATE_WORDS = 'Say which slate the pictures are for (shareId): class slates have none.'
export const DECK_SLATE_GONE_WORDS = 'This slate is no longer here, so I didn\'t look for another picture.'
export const UNASKED_ICONS_UNKNOWN_WORDS = 'I only searched the built-in icons here. You can search for others yourself, under Shape.'
export const UNASKED_ICONS_UNSURE_WORDS = 'I couldn\'t check this slate just now, so I only searched the built-in icons.'
export const UNASKED_ICONS_NO_SLATE_WORDS = 'There is no such slate, so only the built-in icons were searched.'
export const SCHOOL_ACCOUNT_ICONS_WORDS = 'A school made this account, so only the built-in icons were searched. Say which slate the icons are for (shareId) to search for more.'
export const UNASKED_MAKING_UNKNOWN_WORDS = 'No picture was made here, so the drawn one stays. You can upload your own instead.'
export const UNASKED_MAKING_UNSURE_WORDS = 'I couldn\'t check this slate just now, so no picture was made. Upload a picture instead.'
// what a refusal says for each kind of search nobody typed: on a slate that is in a class now, on any other that keeps students' words
// or whose origin is unknown, when it cannot be read, and when no such slate is there. Only the first may name a class.
const UNASKED = Object.freeze({
  pictures: { inClass: UNASKED_CLASS_WORDS, unknown: UNASKED_CLASS_WORDS, unsure: UNASKED_UNSURE_WORDS, none: UNASKED_NO_SLATE_WORDS },
  icons: { inClass: CLASS_SLATE_WORDS, unknown: UNASKED_ICONS_UNKNOWN_WORDS, unsure: UNASKED_ICONS_UNSURE_WORDS, none: UNASKED_ICONS_NO_SLATE_WORDS },
  making: { inClass: CLASS_SLATE_MAKING_WORDS, unknown: UNASKED_MAKING_UNKNOWN_WORDS, unsure: UNASKED_MAKING_UNSURE_WORDS, none: UNASKED_MAKING_UNSURE_WORDS },
})

const CODES = new Map([[TEAM_OFF_WORDS, 'team_blocked'], [TEAM_SLATE_OFF_WORDS, 'team_blocked'], ...Object.values(UNASKED).flatMap(({ unknown, unsure }) => [[unknown, 'search_off'], [unsure, 'search_off']])])
/** The code a refusal goes out with, by its words. */
export const refusalCode = (words) => CODES.get(words) ?? 'classroom_blocked'

const wordsIn = (text) => String(text ?? '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
const ODD = { child: 'children', foot: 'feet', goose: 'geese', man: 'men', mouse: 'mice', person: 'people', tooth: 'teeth', woman: 'women' }
/** A word's plurals as they are written: bridge, bridges; box, boxes; city, cities; leaf, leaves. */
const pluralsOf = (word) => [
  ...(word.length > 2 ? [`${word}s`] : []),
  ...(/(?:s|x|z|ch|sh|o)$/.test(word) ? [`${word}es`] : []),
  ...(/[^aeiou]y$/.test(word) ? [word.replace(/y$/, 'ies')] : []),
  ...(/fe?$/.test(word) ? [word.replace(/fe?$/, 'ves')] : []),
  ...(Object.hasOwn(ODD, word) ? [ODD[word]] : []),
]
const sameWord = (one, other) => one === other || pluralsOf(one).includes(other) || pluralsOf(other).includes(one)
/** Whether these words stand in what a person said, one after the other (one or several of a thing is the same word): then they typed
 *  the search themselves. */
export function typedBy(said, words) {
  const all = wordsIn(said), its = wordsIn(words)
  return its.length > 0 && all.some((_, i) => i + its.length <= all.length && its.every((word, k) => sameWord(all[i + k], word)))
}
const ICON = /^(?:icons?|symbols?|pictograms?)$/
const NO_ICONS = /\b(?:no|not|without|never|don['’]?t)\s+(?:[\w'’-]+\s+){0,3}?(?:icons?|symbols?|pictograms?)\b/i
/** Whether a person's own message asks for an icon of just these words ("find an icon of a bridge": bridge). */
export const askedForIcon = (said, words) => wordsIn(said).some((word) => ICON.test(word)) && !NO_ICONS.test(String(said)) && typedBy(said, wordsIn(words).filter((word) => !ICON.test(word)).join(' '))

/**
 * → { refusal({ userId, shareId, making, pictures }) } the words that say why this person may not, or null. shareId: what the slate's
 *   address names; null: they are on no slate; left out: the caller does not say (a page from before this rule). making: a
 *   picture is made, not searched for. pictures: a picture is searched for, on a server with the design studio on.
 *   users, slates, slateAccess, projects, organizations, ltiPlatforms, posts   collections (posts: assignments in Google Classroom)
 *   events   the log of every slate's saves (slateEvents)
 * { unasked({ userId, shareId, pictures, icons, outside }) } the same for a search nobody typed. Whatever cannot be told is a no.
 *   icons, making: for icons, or a picture that is made (an infographic's), not for found pictures. typed: the person's own message
 *   asks for it in these words, read by the server (askedForIcon), never said by an agent: it lifts the unknown origin alone. outside: an agent outside the app asks, which may name any slate.
 *   deck: for a presentation that is there already, so its slate was saved once: none there is a slate that is gone.
 *   libraryItems   the library's items
 * { copyMark({ slateId, shareId }) } what a copy of this slate carries (class-mark.mjs): { classCopy }, true or 'unsure', with
 *   classCopyFrom where the classes are known, or {}. When it cannot be read just now it throws (try_again): nothing is copied, and nothing wrong is kept for good.
 * { classWords(slateId, slate) } whether a guest or a student wrote on it while it is a class's: out of the class nobody could tell
 *   a guest from anybody else's, nor one who joined the class with an account of their own.
 *   slate: the slate itself, for one in the trash.
 */
export function createOutsideSearch({ users, slates, slateAccess, projects, organizations, ltiPlatforms = null, posts = null, events = null, libraryItems = null }) {
  const { slateAt, onClassSlate, placeOf } = createClassSlates({ users, slates, slateAccess, projects, organizations, ltiPlatforms, posts })

  // Of these teams, whether one's admins turned the searches off.
  const turnedOff = async (teams) => {
    const ids = [...new Set(teams)].filter((id) => typeof id === 'string' && id)
    return ids.length > 0 && Boolean(await organizations.findOne({ _id: { $in: ids }, pictureSearch: 'off' }, { projection: { _id: 1 } }))
  }
  // A team's slate: kept with it, or in a project of its; one kept with no team is its owner's team's.
  async function teamOff(slate) {
    const project = slate.projectId ? await projects.findOne({ _id: slate.projectId }, { projection: { orgId: 1, rootId: 1 } }) : null
    const root = project?.rootId && project.rootId !== slate.projectId ? await projects.findOne({ _id: project.rootId }, { projection: { orgId: 1 } }) : null
    const kept = [slate.orgId, project?.orgId, root?.orgId].filter(Boolean)
    if (kept.length || !slate.userId) return turnedOff(kept)
    return turnedOff([(await users.findOne({ _id: slate.userId }, { projection: { orgId: 1 } }))?.orgId])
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
  // Whether it was made from something else, or took something in, that nobody can tell a class slate's from any other's: rows of
  // the save log written before that was asked (class-mark.mjs), or a copy whose first row is gone. Read by the log's index, once
  // a minute at most for a slate; an unknown one stays so.
  const origins = new Map()
  async function originUnknown(slate) {
    if (slate.classCopy === 'unsure') return true
    const kept = origins.get(slate._id)
    if (kept && Date.now() < kept.until) return kept.unknown
    let rows = await events.find({ slateId: slate._id, source: { $in: MADE_FROM }, classChecked: { $ne: true } }, { projection: { revision: 1, source: 1 }, limit: 2 }).toArray()
    const from = slate.libraryOrigin?.itemId
    if (!rows.length && (from || slate.teamImportId) && !(await events.findOne({ slateId: slate._id, revision: 1 }, { projection: { _id: 1 } }))) rows = [{ revision: 1, source: 'library' }]
    // (a copy of something of Slatebox's own, and nothing else: nobody's words)
    const own = rows.length === 1 && rows[0].revision === 1 && rows[0].source === 'library' && from && !slate.teamImportId
      && Boolean(await libraryItems?.findOne({ _id: from, origin: 'builtin' }, { projection: { _id: 1 } }))
    const unknown = rows.length > 0 && !own
    origins.delete(slate._id)
    origins.set(slate._id, { unknown, until: unknown ? Infinity : Date.now() + 60_000 })
    if (origins.size > 500) origins.delete(origins.keys().next().value)
    return unknown
  }
  // Whether somebody whose account is a student's wrote on it, or one who had such an account.
  async function studentWrote(slate) {
    if (slate.studentTouched === true) return true
    const people = await editorsOf(slate)
    return people.length > 0 && Boolean(await users.findOne({ _id: { $in: people }, 'classroom.student': true }, { projection: { _id: 1 } }))
  }
  // Of which classes the students' words on it are (class-slates.mjs placeOf), or null: not all of them can be told. In a class what
  // carries no mark was written there: a slate that comes in with students' words is marked first (class-leaving.mjs slateMoves).
  async function wordsFrom(slate) {
    const kept = slate.classCopy === true ? slate.classCopyFrom ?? null : []
    const here = kept && await placeOf(slate)
    if (here) return [...new Set([...kept, here])]
    return kept?.length && !(await studentWrote(slate)) ? kept : null
  }
  const holdsStudentsWords = async (slate) => slate.classCopy === true || await onClassSlate(slate) || studentEdited(slate)

  const rule = {
    async unasked({ userId, shareId, pictures = false, icons = false, making = false, outside = false, deck = false, typed = false } = {}) {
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
        if (await onClassSlate(slate)) return say.inClass
        // out of a class it is said as for any slate that cannot be told: whose words it keeps is nobody's to hear
        if (slate.classCopy === true || await studentEdited(slate)) return say.unknown
        return typed !== true && await originUnknown(slate) ? say.unknown : null
      } catch (error) {
        console.error('[outside-search]', error?.message)
        return say.unsure
      }
    },
    async copyMark({ slateId = null, shareId = null } = {}) {
      if (!slateId && !shareId) return {}
      try {
        const slate = await slates.findOne(slateId ? { _id: slateId } : { shareId }, SLATE)
        // (one that is gone: nobody can tell any more)
        if (!slate) return { classCopy: 'unsure' }
        if (!(await holdsStudentsWords(slate))) return await originUnknown(slate) ? { classCopy: 'unsure' } : {}
        const from = await wordsFrom(slate)
        return { classCopy: true, ...(from && { classCopyFrom: from }) }
      } catch (error) {
        console.error('[outside-search]', error?.message)
        throw problem(503, 'try_again', 'This slate could not be read just now. Try again in a moment.')
      }
    },
    /** Whether a slate is a class's. true too when it is gone or cannot be read: nobody can tell then. */
    async ofClass(shareId) {
      try {
        const slate = await slateAt(shareId)
        return !slate || slate.classCopy === true || await onClassSlate(slate)
      } catch (error) {
        console.error('[class-slate]', error?.message)
        return true
      }
    },
    /** Whether it keeps students' words wherever it is: by its mark, or by a change a student account saved. */
    studentsWords: async (slate) => slate.classCopy === true || studentWrote(slate),
    wordsFrom,
    async classWords(slateId, kept = null) {
      const slate = kept ?? await slates.findOne({ _id: slateId }, SLATE)
      if (!slate || slate.classCopy === true || !(await onClassSlate(slate))) return false
      return Boolean(await events.findOne({ slateId, 'actor.kind': 'guest' }, { projection: { _id: 1 } })) || studentEdited(slate)
    },
    async refusal({ userId, shareId, making = false, pictures = false } = {}) {
      const user = typeof userId === 'string' && userId
        ? await users.findOne({ _id: userId }, { projection: { isAnonymous: 1, 'classroom.student': 1, orgId: 1, 'teams.orgId': 1, 'teams.role': 1, 'teams.disabled': 1 } }) : null
      if (isStudentAccount(user)) return making ? STUDENT_LOCKS.makePictures : STUDENT_LOCKS.outsideSearch
      if (!making && await turnedOff([user?.orgId, ...(Array.isArray(user?.teams) ? user.teams : []).filter((team) => team?.disabled !== true).map((team) => team?.orgId)])) return TEAM_OFF_WORDS
      const slate = typeof shareId === 'string' && shareId ? await slateAt(shareId) : null
      if (!making && slate && await teamOff(slate)) return TEAM_SLATE_OFF_WORDS
      const guest = !user || Boolean(user.isAnonymous)
      if (!guest && !isStudentAnywhere(user)) return null
      if (pictures && !guest) return STUDENT_PICTURE_WORDS
      const classSlate = making ? CLASS_SLATE_MAKING_WORDS : CLASS_SLATE_WORDS
      // a guest says which slate they are on, and one that cannot say has the built-in ones; so has a class's member whose
      // page does not say. On no slate at all a member searches as anyone does.
      if (typeof shareId !== 'string' || !shareId) return guest || shareId !== null ? classSlate : null
      return slate && await onClassSlate(slate) ? classSlate : null
    },
  }
  return rule
}
