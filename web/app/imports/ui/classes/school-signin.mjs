// Slatebox Classes in the browser: the words and small rules the Classes page, the class link page
// and the sign-in buttons share. Pure, so scripts/roster-ui.test.mjs reads them without a browser.

import { JOINING_WORDS } from '../../api/common/together.mjs'

export const VERIFIER_KEY = 'slatebox.school.verifier'
// a school sign-in is waiting to be linked in this browser: only a note to ask (the link itself is in a cookie the
// server alone reads). In localStorage, because the emailed sign-in link opens another tab.
export const LINK_KEY = 'slatebox.school.link'
export const LINK_PATH = '/oauth/school-link'
/** Asked before the school is linked: from then on the school's sign-in opens this account. */
export const linkQuestion = (school) => `Link ${school} to this account? Its school portal then signs in to this account, slates and all. Link it only if you just signed in from your own school portal.`

/** Asks the server about the waiting link: GET its school, POST to link it, DELETE to forget it. → the answer, or an error with its status */
export async function schoolLink(method, token, fetcher = (...args) => fetch(...args)) {
  const res = await fetcher(LINK_PATH, { method, credentials: 'same-origin', headers: { 'X-Slatebox-Login-Token': token || '' } })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(body.error || 'Your school could not be linked. Open Slatebox from your school portal again.'), { status: res.status })
  return body
}

/** Whether a class of this age band may use a class code: 13 and over only, and never when the band is not known. */
export const mayUseCode = (ageBand) => ageBand === '13-17' || ageBand === 'adult'
/** Said in place of the class code button. */
export const NO_CODE_NOTE = 'No class code: a student is under 13 or has no clear grade. Use sign-in cards.'
/** Said there while the class has no students. */
export const NO_STUDENTS_NOTE = 'No students yet. Class codes are for classes where every student is 13 or over.'
export const noCodeNote = ({ studentCount } = {}) => (studentCount === 0 ? NO_STUDENTS_NOTE : NO_CODE_NOTE)
export const PROVIDER_NAMES = Object.freeze({ clever: 'Clever', classlink: 'ClassLink' })

/** A random verifier for the tab that starts a school sign-in (its hash goes into the sign-in's state). */
export function newVerifier(random = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  return [...random(32)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Where a "Log in with Clever" button goes. */
export const startUrl = (provider, verifier, next = '/classes') => `/oauth/${provider}/start?${new URLSearchParams({ verifier, next })}`

/** The fragment the sign-in route hands /classes/signed-in: { ticket, verifier?, next, link? } (link: a school link is waiting). */
export function readFragment(hash) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''))
  const next = params.get('next') || '/classes'
  return { ticket: params.get('ticket') || '', verifier: params.get('verifier') || '', link: params.get('link') === '1', next: next.startsWith('/') && !next.startsWith('//') ? next : '/classes' }
}

/** A class link's path and fragment: { kind: 'card', cardId, secret } or { kind: 'code', code, secret }. */
export function readClassLink(pathname, hash) {
  const fragment = new URLSearchParams(String(hash || '').replace(/^#/, ''))
  const card = /^\/c\/card\/([A-Za-z0-9_-]{1,64})\/?$/.exec(pathname || '')
  if (card) return { kind: 'card', cardId: card[1], secret: fragment.get('s') || '' }
  const code = /^\/c\/([A-Za-z0-9-]{4,12})\/?$/.exec(pathname || '')
  if (code) return { kind: 'code', code: code[1], secret: fragment.get('k') || '' }
  return { kind: 'typed' }
}

// What a refused school sign-in says (the route's error code → plain words, US spelling).
export const SIGNIN_PROBLEMS = Object.freeze({
  district_not_connected: 'Your district has not connected its rosters to Slatebox yet. Send your IT team the note below.',
  not_rostered: 'Your school has not added you to a class in Slatebox yet. Ask your teacher.',
  // (the words of a card and a class code: server/roster/service.mjs ASK_WHO)
  ask_teacher: 'Ask your teacher for help. They need to check your name on their Classes page before you can sign in.',
  // (staff: service.mjs ASK_ADMIN)
  ask_admin: 'Ask your school\'s admin for help. They need to check your name on their Classes page in Slatebox before you can sign in.',
  // (server/roster/same-after-all.mjs)
  putting_together: JOINING_WORDS,
  link_account: 'Sign in with your school address once, with the link we email you. Then open Classes and link your school.',
  code_used: 'This sign-in was already used. Open Slatebox from your school portal again.',
  classlink_no_roster_id: 'Your ClassLink account is not linked to your school roster yet. Ask your school\'s ClassLink admin to sync it, then try again.',
  not_set_up: 'This school sign-in is not set up on this Slatebox server yet.',
  bad_state: 'The sign-in was started in another browser or took too long. Try again.',
  vendor_refused: 'The sign-in was cancelled. Try again from your school portal.',
  failed: 'The sign-in did not finish. Open Slatebox from your school portal again.',
})
export const signInProblem = (code) => SIGNIN_PROBLEMS[code] || SIGNIN_PROBLEMS.failed

/** The note a teacher sends their district's IT team. */
export function itNote({ origin = 'https://app.slatebox.com' } = {}) {
  return [
    'Hello! I would like to use Slatebox with my classes.',
    'Slatebox connects to school rosters through ClassLink, or any OneRoster 1.1 or 1.2 feed (PowerSchool, Infinite Campus, Skyward, Aeries, Ed-Fi), and through a OneRoster CSV export.',
    'It asks for the roster core only: never demographics, parents or guardians. Students under 13 use Slatebox only through accounts the school authorizes.',
    `ClassLink: add Slatebox from the ClassLink app library. OneRoster: a school admin signs in at ${origin}/classes with their school address, verifies it, and chooses Connect your school.`,
    'Slatebox signs a data protection agreement based on the SDPC National DPA. Ask for it at info@slatebox.com.',
  ].join('\n')
}

/**
 * The classes a class can be copied forward into (classes.copyForward): the person's own other classes, as their
 * teacher, that are not from a past term or archived. classes: classes.list's; from: the class to copy.
 */
export function copyTargets(classes = [], from = null) {
  if (!from || from.role !== 'teacher' || !from.projectId) return []
  return classes.filter((cls) => cls.classId !== from.classId && cls.role === 'teacher' && cls.projectId && !cls.lastTerm && !cls.archived)
}

/** What is deleted with a student who has had more than one account (service.mjs studentsOf). */
export function deleteBothNote({ name, accounts = 2, slates = 0 }) {
  const inThem = slates ? `the ${slates === 1 ? 'one slate' : `${slates} slates`} and all the answers in them` : 'all the answers in them'
  return `${name} loses access now. ${accounts === 2 ? 'Both' : `All ${accounts}`} Slatebox class accounts they have had are deleted, with ${inThem}, and so are the certificates and badges they earned. This can't be undone.`
}

/** A roster student's line under their name: "Grade 9 · Biology 1, Art". */
export function rosterStudentLine({ grade = null, classes = [], archived = false } = {}) {
  return [grade && `Grade ${String(grade).replace(/^0(?=\d)/, '')}`, classes.join(', '), archived && 'Left the class'].filter(Boolean).join(' · ') || 'Not in a class'
}

/** In the window that deletes a student now. slates: how many they own; not a number from a server that does not say yet. */
export function studentSlatesLine(name, slates) {
  if (slates === 0) return `${name} owns no slates.`
  const which = !Number.isInteger(slates) ? 'Slates' : `The ${howMany(slates, 'slate', 'slates')}`
  return `${which} ${name} owns ${slates === 1 ? 'is' : 'are'} deleted for everyone, also the notes classmates added and the presentations made from ${slates === 1 ? 'it' : 'them'}.`
}
/**
 * The presentations others made from slates that go, which go with them: the titles of the reader's own, and how many are
 * somebody else's. presentations: { names, others } as the server says it, or none. from: which slates. '' when there is none.
 */
export function presentationsLine(presentations, from) {
  const names = presentations?.names || [], others = presentations?.others || 0
  if (!names.length && !others) return ''
  const theirs = `${howMany(others, 'presentation', 'presentations')} somebody else made from ${from} ${others === 1 ? 'goes' : 'go'} with them.`
  if (!names.length) return theirs
  const yours = `${howMany(names.length, 'presentation', 'presentations')} you made from ${from} ${names.length === 1 ? 'goes' : 'go'} with them: ${someOf(names)}.`
  return others ? `${yours} So ${others === 1 ? 'does' : 'do'} ${others} somebody else made.` : yours
}
/** Where students are deleted 30 days after someone confirms: how many they own by then, nobody knows yet. */
export const WORK_GOES_FOR_ALL = 'A slate a student owns is deleted for everyone then, also the notes classmates added and the presentations made from it.'
export const DISCONNECT_QUESTION = `Disconnect this roster? Its students lose access now, and their accounts, classes and work are deleted in 30 days, and so are the certificates and badges they earned. ${WORK_GOES_FOR_ALL} Teacher accounts stay.`
/** A student taken out of a class the teacher typed. ownAccount: the account is their own, not one the class made. */
export function removeFromClassQuestion(name, { ownAccount = false, joined = true, presentations = null } = {}) {
  if (ownAccount) return `Remove ${name} from this class? They lose access to it now. Their account and their slates stay.`
  if (!joined) return `Remove ${name} from this class? They have not joined it yet.`
  return `Remove ${name} from this class? They lose access now, and their account and work are deleted in 30 days, and so are the certificates and badges they earned. A slate they own is deleted for everyone then, also the notes classmates added and the presentations made from it.${presentations ? ` ${presentationsLine(presentations, 'their slates')}` : ''}`
}

const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)
// how many names a line of the window says; the rest are behind Show all (endClassAll)
const NAMES_SAID = 5
const someOf = (names) => (names.length > NAMES_SAID ? `${names.slice(0, NAMES_SAID).join(', ')} and ${names.length - NAMES_SAID} more` : listed(names))
/** What becomes of a course the teacher made from the class's project. course: classes.ending's, or none. */
function courseLines(course) {
  if (!course) return { course: null, steps: null, others: null }
  const { title, out, others } = course
  return {
    course: `Your course "${title}" stays yours: it keeps working as a project of its own, with the slates its steps use.`,
    steps: out.length ? `${out.length === 1 ? 'One of its steps leaves the course, because its slate goes' : `${out.length} of its steps leave the course, because their slates go`} with the class: ${someOf(out)}.` : null,
    others: others.length === 1
      ? `Its step "${others[0].step}" uses a slate that belongs to ${others[0].owner}: it stays in the course as long as they leave it there.`
      : others.length ? `${others.length} of its steps use slates that belong to others: ${listed(others.map(({ step, owner }) => `${step} (${owner})`))}. Each stays in the course as long as its owner leaves it there.` : null,
  }
}
/** The lists the window's lines say only a part of, whole: what each Show all shows. */
export const endClassAll = ({ slates, presentations, course } = {}) => [
  { what: 'slates', names: slates?.names || [] },
  { what: 'presentations', names: presentations?.names || [] },
  { what: 'steps', names: course?.out || [] },
].filter(({ names }) => names.length > NAMES_SAID)
/** The window before a teacher ends a class: what happens now, what in 30 days, and which of their own slates go. ending: classes.ending. */
export function endClassLines({ students = 0, ownAccounts = [], slates = { count: 0, names: [] }, presentations = null, course = null }) {
  const one = students === 1
  const { count, names } = slates
  return {
    now: students > 0 ? `Now: ${one ? 'its student is signed out and loses' : `its ${students} students are signed out and lose`} access to the class.` : 'Now: nobody can join this class any more.',
    later: students > 0 ? `In 30 days: ${one ? 'their account and work are' : 'their accounts and work are'} deleted, and so are the certificates and badges they earned. ${WORK_GOES_FOR_ALL}` : 'In 30 days: the class is deleted.',
    // (with a course they are the course's, and go on)
    links: course ? null : 'The link that shares the class\'s project, and invitations nobody has accepted yet, stop working now.',
    shared: 'On the slates that go with the class, what people outside can open stops now: links, published presentations and library items. Slates that stay yours keep theirs.',
    own: ownAccounts.length ? `${listed(ownAccounts)} ${ownAccounts.length === 1 ? 'keeps their own account and slates' : 'keep their own accounts and slates'}.` : null,
    slates: count > 0
      ? `${count === 1 ? 'One of your slates goes' : `${count} of your slates go`} with the class then, because a student wrote on ${count === 1 ? 'it' : 'them'} or may have: ${someOf(names)}. If you delete the team before then, ${count === 1 ? 'it goes' : 'they go'} at once. Your other slates in it move to My slates.`
      : `Your ${course ? 'other' : 'own'} slates in it stay yours: they move to My slates.`,
    presentations: presentationsLine(presentations, 'slates that go with the class') || null,
    ...courseLines(course),
    last: 'This can\'t be undone.',
  }
}
/** Whether what was typed is the class's name (spaces aside), as the server asks it. */
export const classNameTyped = (typed, name) => String(typed || '').replace(/\s+/g, ' ').trim() === String(name || '').replace(/\s+/g, ' ').trim() && Boolean(String(name || '').trim())
/** A class its teacher ended, on its card. */
export const endedNote = ({ on, until }) => {
  const day = (value) => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  return `You ended this class on ${day(on)}. It is deleted on ${day(until)}, with its students' accounts and work.`
}
/** Where a class that a school's list brought ends: not here. */
export const endsElsewhereNote = (sourceLabel) => `This class comes from your school's list${sourceLabel ? ` (${sourceLabel})` : ''}. It ends when the list no longer has it.`
export const LMS_CLASS_ENDS = 'This class comes from your LMS. It ends there, or when your LMS is disconnected from Slatebox.'

/** Said after a print that made no card for people with their own account (classes.cards skipped), or ''. */
export function ownAccountNote(skipped = []) {
  if (!skipped.length) return ''
  const names = skipped.map((s) => s.name).join(', ')
  return skipped.length === 1 ? `No card for ${names}: they have their own Slatebox account and sign in to it themselves.` : `No cards for ${names}: they have their own Slatebox accounts and sign in to them themselves.`
}

/** Said after a print that made no card for students whose new names wait for the school's admin (classes.cards waits), or ''. */
export function namesWaitNote(waits = []) {
  if (!waits.length) return ''
  return `No new ${waits.length === 1 ? 'card' : 'cards'} yet for ${howMany(waits.length, 'student', 'students')}: their names changed in your school's roster, and your school's admin has to confirm them first. The cards they already have still work.`
}
/** In a class's list, under a student whose printed card stopped with the name on it (classView cardStopped). */
export const CARD_STOPPED_LINE = 'This card no longer works because the name changed. Print it again.'
/** On a class's card: how many of its students wait for the school's admin (classView namesWait). */
export const namesWaitLine = (n) => `${howMany(n, 'student', 'students')} here came with ${n === 1 ? 'another name' : 'other names'} in your school's roster. Your school's admin has to say whether ${n === 1 ? 'this is the same student' : 'they are the same students'}. Until then they can sign in only with a card they already have.`

/** A class's line under its name: "Fall 2026 · 24 students". */
export function classLine(cls) {
  const parts = []
  if (cls.term?.title) parts.push(cls.term.title)
  if (Number.isInteger(cls.studentCount)) parts.push(`${cls.studentCount} ${cls.studentCount === 1 ? 'student' : 'students'}`)
  if (cls.lastTerm) parts.push('Last term')
  return parts.join(' · ')
}

/** To a teacher whose class the roster gave to someone else. */
/** A class's students leave its teacher's team when it changes teacher: names on slates outside the class end with it. */
export const SHARED_OUTSIDE_NOTE = 'Slates shared by hand outside this class stop being shared with its students. If the class comes back to you within 30 days, those shares come back too.'
export const movedNote = (name) => `${name} now belongs to another teacher in your school's roster. ${SHARED_OUTSIDE_NOTE}`

/** What a school admin may set for the students of one school; null follows each student's grade. */
export const SCHOOL_AGES = Object.freeze([
  { band: null, label: 'By grade' },
  { band: 'under13', label: 'Under 13' },
  { band: '13-17', label: '13 and over' },
])
/** What happens when a school's ages are set, for the question before it is saved. */
export const schoolAgesNote = (band) => (band === 'under13'
  ? 'Its students are treated as under 13 now, and its class codes stop. They sign in with cards.'
  : band ? 'Its students are treated as 13 and over from the next sync, and its teachers can make class codes.' : 'From the next sync, each student\'s grade decides.')

/** On the roster page, for the school's admin: the teachers whose classes wait because they are in the most teams one person can be in. */
export function teachersFullNote(names) {
  const listed = names.length > 5 ? `${names.slice(0, 5).join(', ')} and ${names.length - 5} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
  return names.length === 1
    ? `${listed} is in too many teams to get their class. It comes once they leave one and this roster syncs.`
    : `${listed} are in too many teams to get their classes. The classes come once they each leave one and this roster syncs.`
}

/** On the roster page: the classes nobody teaches until the teacher the roster names signs in ([{ name, waitsFor }]). */
export function unattendedNote(classes) {
  const line = ({ name, waitsFor }) => (waitsFor ? `${name} (for ${waitsFor})` : name)
  const listed = classes.length > 5 ? `${classes.slice(0, 5).map(line).join(', ')} and ${classes.length - 5} more` : classes.map(line).join(', ')
  // one line: what waits, and where its teacher is set (never here: the school's roster)
  return classes.length === 1
    ? `${listed} waits for its teacher, who is set in the school's roster. Its students keep their work.`
    : `${listed} wait for their teachers, who are set in the school's roster. Their students keep their work.`
}

const howMany = (n, one, many) => `${n} ${n === 1 ? one : many}`
/** For a student whose school id was another student's before (now, was: their names): what is asked, and what each answer does. */
export const sameStudentNote = ({ now, was }) => ({
  text: `${now} now has the school ID that ${was} had. Are they the same student? Nobody can sign in with this ID until you answer.`,
  same: 'Keeps the account and all the work, under the new name.',
  fresh: `Gets a new, empty account. ${was}'s account closes. Its work is deleted after 30 days.`,
  sure: `Give ${now} a new, empty account? ${was}'s account closes. Its work is deleted after 30 days.`,
})
/** The same for staff, on the roster's card (own: about whoever reads it, so somebody else answers). */
export const sameStaffNote = ({ now, was, own = false, cloud = true }) => (own
  ? {
      text: `${now} now has the school ID that you, ${was}, had. Is that you, under a new name? Then another admin of your school has to confirm it. ${cloud ? 'If there is none, ask Slatebox to confirm it: write to us from your school address.' : 'If there is none, whoever runs this Slatebox server can.'}`,
      ...(cloud && { contact: 'Write to Slatebox' }),
      fresh: 'You keep your account and slates. Your school portal no longer opens them, and your classes go to the teachers your roster names.',
      sure: `Is ${now} a new person? Your account can't be opened with this school ID any more.`,
    }
  : {
      text: `${now} now has the school ID that ${was} had. Are they the same person? Until you answer, ${was}'s account doesn't open from your school portal.`,
      same: 'Keeps the account, with all its classes and slates.',
      fresh: `Links or gets an account of their own. ${was} keeps their account and slates, and their classes go to the teachers your roster names.`,
      sure: `Is ${now} a new person? ${was}'s account can't be opened with this school ID any more.`,
    })
/** ... and for a sync that came with other names for many of a school's staff. */
export const renumberedStaffNote = ({ people = 0 }) => ({
  title: `${howMany(people, 'staff member', 'staff members')} came with other names`,
  text: 'Did your school give out new IDs? Until you answer, they can\'t sign in through your school. We changed nothing for them. If it was a mistake, correct your roster and sync again.',
  sure: 'Are these all new people? Each links or gets an account of their own. The people from before keep their accounts and slates, and their classes go to the teachers your roster names.',
})
/** On the link question, when the school's list has this ID under another name than before. */
export const LINK_RENAMED = 'Did you use Slatebox at this school under another name? Then don\'t link: ask your school\'s admin first, so you keep your account.'
/** For whoever oversees a roster: a sync that came with other names for much of a class. Nothing of those students was changed. */
export function renumberedNote({ people = 0, classCount = 0, classes = [] }) {
  const where = classCount === 1 ? ` in ${classes[0].name}` : classCount ? ` in ${classCount} classes` : ''
  return {
    title: `${howMany(people, 'student', 'students')}${where} came with other names`,
    text: 'Did your school give out new IDs? Until you answer, these students can\'t sign in through your school. Cards they already have still work. We changed nothing for them. If it was a mistake, correct your roster and sync again.',
    classes: classCount > 1 ? classes.map((cls) => `${cls.name}: ${howMany(cls.people, 'student', 'students')}`) : [],
    more: classCount > 1 ? Math.max(0, classCount - classes.length) : 0,
    sure: 'Give each of them a new, empty account? The accounts from before close. Their work is deleted after 30 days.',
  }
}
/** On a class's card, for its teacher: sign-in cards printed before the class came to them, which still work. */
/** Slates in a class from a teacher who left the roster (the teacher before, or a co-teacher): a count, no name. */
export const heldSlatesNote = (n) => (n === 1
  ? '1 slate here came from a teacher who left your school\'s roster. If the roster puts them back in this class, the slate returns to them, with your changes.'
  : `${n} slates here came from a teacher who left your school's roster. If the roster puts them back in this class, the slates return to them, with your changes.`)
export const cardsBeforeNote = (n) => (n === 1
  ? '1 sign-in card for this class was printed before it came to you. It still works. Print a new one to replace it. The old card stops when you say the new one printed, and anyone signed in with it is signed out. A student uses this one card for all their classes from your school\'s roster.'
  : `${n} sign-in cards for this class were printed before it came to you. They still work. Print new ones to replace them. The old cards stop when you say the new ones printed, and anyone signed in with them is signed out. A student uses this one card for all their classes from your school's roster.`)
/** Slates in a class whose teacher before left the roster, that were public or shared by link: private now. */
export const madePrivateNote = (n) => (n === 1
  ? '1 slate in this class was shared publicly or by link by a teacher who left your school\'s roster. It is private now and its link no longer works. Share it again if you want to.'
  : `${n} slates in this class were shared publicly or by link by a teacher who left your school's roster. They are private now and their links no longer work. Share them again if you want to.`)
/** The browser kept the print window from opening: nothing was replaced. */
export const PRINT_BLOCKED = 'Your browser blocked the print window, so no cards were made and the old ones still work. Allow pop-ups for Slatebox, then print again.'
/** The print stopped before it was done: the old cards still work beside any new ones. */
export const PRINT_STOPPED = 'The print did not finish, so the old cards still work. Print them all again.'

/** Names in a line: "Maya", "Maya and Noah", "Ava, Eli and Maya", or the first five "and 3 more". */
export function namesLine(names = []) {
  const shown = names.length > 6 ? names.slice(0, 5) : names
  const more = names.length - shown.length
  if (more) return `${shown.join(', ')} and ${more} more`
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
}
/**
 * The question after a print of new cards that replace cards out now (classView openPrints): asked until it is answered.
 * { waiting: [{ name }], gone: [{ name }] } → { title, text, yes, no } while new cards wait, and gone for students whose
 * card from this print a newer print replaced.
 */
export function printQuestion({ waiting = [], gone = [] } = {}) {
  const one = waiting.length === 1 ? waiting[0].name : null
  return {
    ...(waiting.length > 0 && {
      title: one ? `Did ${one}'s new card print?` : 'Did the new cards print?',
      text: one
        ? `Until you answer, both ${one}'s old and new card work. If you say yes, the old one stops, and anyone signed in with it is signed out.`
        : 'Until you answer, both the old and the new cards work. If you say yes, the old ones stop, and anyone signed in with one is signed out.',
      yes: one ? 'Yes, use the new card' : 'Yes, use the new cards',
      no: one ? 'No, keep the old card' : 'No, keep the old cards',
    }),
    ...(gone.length > 0 && { gone: goneNote(gone) }),
  }
}
/**
 * Students who have a newer card than a print's: a student has one card for all their classes, so the newer one works
 * here too, and printing again is only for a student who does not have it.
 */
export const goneNote = (gone = []) => (gone.length === 1
  ? `${gone[0].name} has a newer card, so the one from this print doesn't work. The newer card works in all of ${gone[0].name}'s classes. Print again only if ${gone[0].name} doesn't have it.`
  : `${namesLine(gone.map((g) => g.name))} have a newer card, so the ones from this print don't work for them. The newer card works in all their classes. Print again only if they don't have it.`)
/** A print refused while the last one is unanswered (print_open): the question is on screen (where: above or below) … */
export const printOpenNote = (where = 'above') => `Before you print again: did the last cards print? Answer ${where}, then print.`
/** … or it cannot be shown. */
export const PRINT_OPEN_RELOAD = 'Your last print is still open. Reload the page and answer the question about it, then print again.'
/** After "No": n new cards from the print were dropped. */
export const notPrintedNote = (n) => (n === 1 ? 'The old card still works. The card from this print won\'t.' : 'The old cards still work. Cards from this print won\'t.')
/** What the card says while a sync waits because it would take many people out: { title, text, after, classes: [line], more }. */
export function stoppedNote({ people = 0, of = 0, recent = 0, classCount = 0, classes = [] }) {
  return {
    title: `Your roster no longer lists ${people} of ${howMany(of, 'person', 'people')}${classCount ? ` in ${howMany(classCount, 'class', 'classes')}` : ''}`,
    text: `${recent ? `${howMany(recent, 'more person', 'more people')} left in the last 7 days. ` : ''}This is normal at the end of a term. Everyone${recent ? ' else' : ''} still has their place, and nothing is removed or deleted until you confirm. New people and classes still come in.`,
    after: `When you confirm, they leave these classes at once. Students left with no class, and classes that are gone, are deleted with their work 30 days later, unless the roster lists them again. ${WORK_GOES_FOR_ALL} Teachers keep their accounts. If the term is not over, leave this: it clears when your roster lists them again.`,
    classes: classes.map((cls) => `${cls.name}: ${howMany(cls.people, 'person', 'people')}`),
    more: Math.max(0, classCount - classes.length),
  }
}
export const removeStoppedLabel = (people) => `Confirm for ${howMany(people, 'person', 'people')}`
export const REMOVE_STOPPED_QUESTION = 'Confirm that your roster is right? They leave these classes now.'

/** For this server's administrator: districts their vendor stopped listing, many at once. */
export const missingNote = ({ sourceLabel, count, of, names = [] }) => ({
  title: `${sourceLabel} no longer lists ${count} of ${howMany(of, 'district', 'districts')}`,
  text: 'They are still connected. If they come back on the list, this clears by itself.',
  after: `When you confirm, they are disconnected: their students lose access now, and their accounts, classes and work are deleted in 30 days, and so are the certificates and badges they earned. ${WORK_GOES_FOR_ALL} Teachers keep their accounts.`,
  lines: names,
  more: Math.max(0, count - names.length),
})

const whoAnd = ({ peopleCount = 0, classCount = 0 }) => [peopleCount && howMany(peopleCount, 'person', 'people'), classCount && howMany(classCount, 'class', 'classes')].filter(Boolean).join(' and ')
const namesOf = ({ peopleCount = 0, people = [], classCount = 0, classes = [] }) => ({ lines: [...classes, ...people], more: peopleCount + classCount - people.length - classes.length })
const dayText = (on) => new Date(on).toLocaleDateString()

/** While it is so (roster/service.mjs sharesBack). */
const sharesNote = ({ sharesBack }) => (sharesBack ? ' Shares, names on slates and projects come back too if they return within 30 days.' : '')
/** What the card says of people and classes that are out and kept until someone answers: { title, text, after, lines, more }. */
export function waitingNote(waiting, { disconnected = false } = {}, dayOf = dayText) {
  return {
    title: disconnected ? `This roster is disconnected: ${whoAnd(waiting)}` : `No longer in your roster: ${whoAnd(waiting)}`,
    text: `They have had no access since ${dayOf(waiting.on)}. Their accounts and work are kept, and nothing is deleted until you confirm.`,
    after: `When you confirm, they are deleted with their work 30 days later. ${WORK_GOES_FOR_ALL} Teachers keep their accounts. Anyone who had an account of their own keeps it. If they went by mistake, put them back: they have their places and work again at once.${sharesNote(waiting)}`,
    ...namesOf(waiting),
  }
}
/** ... and once someone has confirmed it. */
export function deletingNote(deleting, dayOf = dayText) {
  return {
    title: `To be deleted from ${dayOf(deleting.on)}: ${whoAnd(deleting)}`,
    text: `You confirmed that they left. Teachers keep their accounts. Until that day you can put them back, with their places and work.${sharesNote(deleting)}`,
    ...namesOf(deleting),
  }
}
/**
 * A student, or many of one answer, said to be new while it can still be taken back ({ on, people: [{ now, was }] }): the
 * line, and the question before they get the account from before. on: none when nothing deletes it.
 */
export function saidNewNote({ on = null, people = [] }, dayOf = dayText) {
  const [{ now, was } = {}] = people
  const one = people.length === 1
  const shares = 'Slates other people shared with them outside the class don\'t come back.'
  return {
    text: one
      ? `${now} is here as a new student. ${was}'s ${on ? `work is deleted after ${dayOf(on)}` : 'account is kept'}.`
      : `${people.length} students are here as new students.${on ? ` The work from before is deleted after ${dayOf(on)}.` : ''}`,
    action: one ? 'They are the same student' : 'They are the same students',
    title: one ? `Is ${now} the same student as ${was}?` : `Are these ${people.length} the same students?`,
    sure: one
      ? `${now} gets ${was}'s account and work. Only do this if they are the same student. ${shares}`
      : `Each gets the account and work from before. Only do this if every one is the same student. ${shares}`,
    names: one ? [] : people.map((person) => `${person.now} gets ${person.was}'s account`),
  }
}
export const JOINING_NOTE = (now) => `${now}'s account is being put back together. They can sign in again in a minute.`
/** Courses a student had answered in both accounts: which answers they have now ({ on, courses: [{ title, kept }] }). */
export const bothTookNote = (now, { on, courses = [] }, dayOf = dayText) =>
  `${now} had answered ${courses.length === 1 ? 'a course' : `${courses.length} courses`} in both accounts. We kept the answers with more done: ${courses.map(({ title, kept }) => `"${title}" from the ${kept === 'before' ? 'first' : 'new'} account`).join(', ')}. The other answers are deleted after ${dayOf(on)}.`
/** After Put them back: the students whose class nothing here says. '' when everyone has their place. */
export const unplacedNote = (names = []) => (names.length ? `${howMany(names.length, 'student', 'students')} can sign in again, but Slatebox does not know which class they were in: ${names.slice(0, 20).join(', ')}${names.length > 20 ? ` and ${names.length - 20} more` : ''}. They have their places again as soon as your roster lists them.` : '')
/** ... and those whose class is known from their work alone, who may have been in others. */
export const unsureNote = (names = []) => (names.length ? `${howMany(names.length, 'student is', 'students are')} back in the class their work was in: ${names.slice(0, 20).join(', ')}${names.length > 20 ? ` and ${names.length - 20} more` : ''}. If they were in other classes too, they have those places again as soon as your roster lists them.` : '')
export const CONFIRM_GONE_QUESTION = 'Delete them and their work in 30 days?'

/** What the card says of a roster whose lists do not come whole. */
export const partialNote = ({ since, file = false }, dayOf = dayText) => ({
  title: 'Your roster does not come whole',
  text: `Since ${dayOf(since)}, at least one of its lists ends early or is missing. New people and classes come in, but nobody who left is removed.`,
  after: file
    ? 'Export the whole roster from your school system again.'
    : 'Ask your roster system\'s support to check that Slatebox can read every list to its last page: schools, terms, courses, classes, users and enrollments.',
})
