// Slatebox Classes (server/roster): a teacher's classes and a district's roster connections, as
// actions, so the Classes page, the district page, the API, the CLI and MCP do the same thing with
// the same rule. The work is in server/roster/service.mjs (deps.rosters).
//
// classes.*   a teacher's classes: list, read one, add one from a reviewed list of names (typed,
//             pasted or read from a roster picture), add or remove students, a new class code,
//             sign-in cards, group work, copy a class forward to a new term.
// rosters.*   a district's (or a teacher's own) roster: connect a OneRoster feed, upload a OneRoster
//             CSV zip, status, sync now, the classroom policy, a school's age band, delete one
//             student, export everything, disconnect.
// Students never call these: a student account's tokens never act (classroom mode).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'

const id = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }
const studentId = { type: 'string', minLength: 1, maxLength: 256 }
const person = { type: 'object', properties: { first: { type: 'string', maxLength: 40 }, last: { type: 'string', maxLength: 40 } }, required: ['first'], additionalProperties: false }
const people = { type: 'array', maxItems: 200, items: person, description: 'The students, each a first name and a last name (only the last initial is kept).' }
const namesText = { type: 'string', maxLength: 20000, description: 'Names one a line ("First Last", "Last, First", or two columns), instead of or with people.' }
// the presentations others made from slates that go, which go with them: the titles of the reader's own, and how many are somebody else's
const presentationsGo = { type: 'object', properties: { names: { type: 'array', items: { type: 'string' } }, others: { type: 'integer' } }, description: 'Presentations others made from slates that go: they go with them. names: the titles of your own; others: how many are somebody else\'s.' }
const student = { type: 'object', properties: { studentId: { type: 'string' }, name: { type: 'string' }, joined: { type: 'boolean' }, hasCard: { type: 'boolean' }, archived: { type: 'boolean' }, presentations: presentationsGo } }
const classOut = {
  type: 'object',
  properties: {
    classId: { type: 'string' }, projectId: { type: ['string', 'null'] }, name: { type: 'string' }, title: { type: 'string' }, period: { type: ['string', 'null'] },
    term: { type: ['object', 'null'] }, source: { type: 'string' }, sourceLabel: { type: 'string' }, ageBand: { type: ['string', 'null'] }, groupWork: { type: 'boolean' },
    lastTerm: { type: 'boolean' }, archived: { type: 'boolean' }, ended: { type: 'object', properties: { on: { type: 'string' }, until: { type: 'string' } }, description: 'Its teacher ended it: the day, and the day it is deleted.' }, teacher: { type: 'boolean' }, hasCode: { type: 'boolean' }, students: { type: 'array', items: student }, studentCount: { type: 'integer' },
    role: { type: 'string' }, code: { type: 'string' }, link: { type: 'string' },
    cardsBefore: { type: 'integer', description: 'For its teacher: sign-in cards printed before the class came to them, still working until new ones are printed.' },
    madePrivate: { type: 'integer', description: 'For its teacher: slates in the class that the teacher before, who left the school roster, had shared publicly or by link; private now, their links stopped.' },
    heldSlates: { type: 'integer', description: 'For its teacher: slates in the class from a teacher before them who left the school roster; they go back to that teacher, with the changes made since, if the roster puts them back in the class.' },
  },
  required: ['classId', 'name'],
}
const connectionOut = {
  type: 'object',
  properties: {
    connectionId: { type: 'string' }, source: { type: 'string' }, sourceLabel: { type: 'string' }, name: { type: 'string' }, scope: { type: 'string' }, status: { type: 'string' },
    schools: { type: 'array', items: { type: 'object', properties: { schoolId: { type: 'string' }, name: { type: 'string' } } } },
    lastRunAt: { type: ['string', 'null'] }, lastError: { type: ['string', 'null'] }, lastRun: { type: ['object', 'null'] },
    policy: { type: 'object' }, retentionDays: { type: 'integer' }, disconnectedAt: { type: ['string', 'null'] }, deleteAfter: { type: ['string', 'null'] },
  },
  required: ['connectionId', 'source', 'status'],
}
const runOut = {
  type: 'object',
  properties: { runId: { type: 'string' }, ok: { type: 'boolean' }, changes: { type: 'integer' }, counts: { type: 'object' }, error: { type: 'string' }, connectionId: { type: 'string' }, version: { type: 'string' } },
  required: ['ok'],
}
// Every write's activity-log entry is recorded by the roster core itself (class.*, roster.*), with the team or the connection.
const INSIDE = Object.freeze({ inside: 'server/roster/service.mjs records class.* and roster.* entries' })
const read = { toolset: 'classes', kind: 'read', scope: 'classes:read', principals: ['person', 'agent'] }
const write = { toolset: 'classes', kind: 'write', scope: 'classes:write', principals: ['person', 'agent'], successStatus: 200, idempotency: 'optional' }
const rosters = (deps) => {
  if (!deps.rosters) throw problem(503, 'unavailable', 'Classes are not available on this server.')
  return deps.rosters
}
const bytesOf = (data, max) => {
  const bytes = Buffer.from(String(data || ''), 'base64')
  if (!bytes.length) throw problem(400, 'invalid_request', 'Give the file as data (base64).')
  if (bytes.length > max) throw problem(413, 'too_large', `The file is larger than ${Math.round(max / 1024 / 1024)} MB.`)
  return bytes
}

export const classesList = defineAction({
  ...read,
  id: 'classes.list',
  title: 'List classes',
  description: 'The classes the person teaches (their own and the ones they co-teach), with each one\'s students as first name and last initial, and the classes they are a student in. Each class is a project in its teacher\'s team.',
  mounts: { ddp: true, http: { method: 'GET', path: '/classes', operationId: 'listClasses' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: { type: 'object', properties: { classes: { type: 'array', items: classOut }, student: { type: 'boolean' } }, required: ['classes'] },
  tool: { name: 'list_classes', title: 'List your classes', description: 'List the classes the person teaches or is in, with their students (first name and last initial).' },
  handler: (principal, _input, { deps }) => rosters(deps).listClasses(principal),
})

export const classesGet = defineAction({
  ...read,
  id: 'classes.get',
  title: 'Get class',
  description: 'One class the person teaches: its name, term, students (first name and last initial; whether each has joined and has a sign-in card), and whether it has a class code. Never the code itself: only its teacher sees it, once, when it is made.',
  mounts: { ddp: true, http: { method: 'GET', path: '/classes/{classId}', operationId: 'getClass' } },
  input: { type: 'object', properties: { classId: id }, required: ['classId'], additionalProperties: false },
  output: classOut,
  tool: { name: 'get_class', title: 'Get a class', description: 'One class the person teaches, with its students (first name and last initial).' },
  handler: (principal, input, { deps }) => rosters(deps).classView(principal, input.classId),
})

export const classesCreate = defineAction({
  ...write,
  id: 'classes.create',
  title: 'Add a class',
  description: 'Add a class without a district: a project in the teacher\'s own team (made on first use) with the students given (typed, pasted, or read from a roster picture with classes.readPhoto and reviewed). Only first names and last initials are kept. ages is "under13" (the default, and what an unknown grade counts as) or "13+". For under 13, attest must be true: the teacher confirms "My school has authorized using Slatebox for my class." Answers the class with its class code and QR link, shown once.',
  mounts: { ddp: true, http: { method: 'POST', path: '/classes', operationId: 'createClass' } },
  input: {
    type: 'object',
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 120 },
      period: { type: 'string', maxLength: 40 },
      people,
      namesText,
      ages: { type: 'string', enum: ['under13', '13+'] },
      attest: { type: 'boolean', description: 'The teacher confirms: My school has authorized using Slatebox for my class. Needed for under 13.' },
      groupWork: { type: 'boolean', description: 'Classmates see each other\'s first name and last initial.' },
    },
    required: ['name'],
    additionalProperties: false,
  },
  output: classOut,
  audit: INSIDE,
  tool: { name: 'add_class', title: 'Add a class', description: 'Add a class from a reviewed list of student names; for students under 13 the teacher confirms their school authorized Slatebox.' },
  handler: (principal, input, { deps }) => rosters(deps).createClass(principal, input),
})

export const classesReadPhoto = defineAction({
  ...write,
  id: 'classes.readPhoto',
  title: 'Read a roster photo',
  description: 'Read a picture of a class roster (a printed list, a gradebook page, a seating chart) into a draft list of first names and last initials, for the teacher to review before classes.create. Nothing is saved, and the picture is not kept. One agent request from the person\'s agent allowance, Pro or their own key; its model is the one the administrator chooses. At most 60 names.',
  // it saves nothing, but it spends an agent request
  changesNoSlate: true,
  mounts: { ddp: true, http: { method: 'POST', path: '/classes/read-photo', operationId: 'readRosterPhoto' } },
  input: { type: 'object', properties: { data: { type: 'string', minLength: 1, maxLength: 7_000_000, description: 'The picture, base64 (JPEG, PNG or WebP, at most 5 MB).' } }, required: ['data'], additionalProperties: false },
  output: { type: 'object', properties: { className: { type: 'string' }, period: { type: 'string' }, people: { type: 'array', items: { type: 'object', properties: { first: { type: 'string' }, last: { type: 'string' } } } } }, required: ['people'] },
  audit: { off: 'reads a picture into a draft list for the teacher to review; nothing is saved' },
  tool: { name: 'read_roster_photo', title: 'Read a roster picture', description: 'Read a picture of a class roster into a draft list of names for the teacher to review; nothing is saved.' },
  handler: (principal, input, { deps }) => rosters(deps).readPhoto(principal, bytesOf(input.data, 5 * 1024 * 1024)),
})

export const classesAddStudents = defineAction({
  ...write,
  id: 'classes.addStudents',
  title: 'Add students',
  description: 'Add students to a class the teacher made (a district\'s roster manages its own classes). Only first names and last initials are kept.',
  mounts: { ddp: true, http: { method: 'POST', path: '/classes/{classId}/students', operationId: 'addClassStudents' } },
  input: { type: 'object', properties: { classId: id, people, namesText }, required: ['classId'], additionalProperties: false },
  output: classOut,
  audit: INSIDE,
  tool: { name: 'add_class_students', title: 'Add students to a class', description: 'Add students to a class the teacher made.' },
  handler: (principal, input, { deps }) => rosters(deps).addStudents(principal, input.classId, input),
})

export const classesRemoveStudent = defineAction({
  ...write,
  id: 'classes.removeStudent',
  title: 'Remove a student',
  description: 'Remove a student from a class the teacher made: their access ends at once and they are signed out; their copies wait 30 days in a hidden "Left the class" folder, then go; no tool ends a whole class, its teacher does that on the Classes page, under Students, with End this class.',
  destructive: true,
  mounts: { ddp: true, http: { method: 'DELETE', path: '/classes/{classId}/students/{studentId}', operationId: 'removeClassStudent' } },
  input: { type: 'object', properties: { classId: id, studentId }, required: ['classId', 'studentId'], additionalProperties: false },
  output: classOut,
  audit: INSIDE,
  tool: { name: 'remove_class_student', title: 'Remove a student from a class', description: 'Remove a student from a class the teacher made; their access ends at once.' },
  handler: (principal, input, { deps }) => rosters(deps).removeStudent(principal, input.classId, input.studentId),
})

// Ending a class is its teacher's own press, on the Classes page: no tool, no HTTP route, and no agent's token reaches it.
const byHand = { toolset: 'classes', scope: 'classes:write', principals: ['person'], mounts: { ddp: true } }
export const classesEnding = defineAction({
  ...byHand,
  kind: 'read',
  id: 'classes.ending',
  title: 'What ends with a class',
  description: 'What the class\'s teacher reads before ending it: how many students lose their accounts, who keeps an account of their own, and which of the teacher\'s slates go with the class, and what becomes of a course the teacher made from it.',
  input: { type: 'object', properties: { classId: id }, required: ['classId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      classId: { type: 'string' }, name: { type: 'string' }, ended: { type: 'boolean' }, key: { type: 'string' }, students: { type: 'integer' }, ownAccounts: { type: 'array', items: { type: 'string' } },
      slates: { type: 'object', properties: { count: { type: 'integer' }, names: { type: 'array', items: { type: 'string' } } } },
      presentations: presentationsGo,
      // a course the teacher made from the class's project: it stays theirs, less the steps that go (out); others: steps with somebody else's slate
      course: {
        type: 'object',
        properties: {
          title: { type: 'string' }, out: { type: 'array', items: { type: 'string' } },
          others: { type: 'array', items: { type: 'object', properties: { step: { type: 'string' }, owner: { type: 'string' } }, required: ['step', 'owner'] } },
        },
        required: ['title', 'out', 'others'],
      },
    },
    required: ['classId', 'name', 'key', 'students', 'slates'],
  },
  handler: (principal, input, { deps }) => rosters(deps).classEnding(principal, input.classId),
})
export const classesEnd = defineAction({
  ...byHand,
  kind: 'write',
  id: 'classes.end',
  title: 'End a class',
  description: 'End a class the teacher made: its students lose access and its project\'s link stops at once, and their accounts, work and certificates are deleted after 30 days. It takes the class\'s name as typed and the key of what classes.ending said.',
  destructive: true,
  idempotent: false,
  successStatus: 200,
  input: { type: 'object', properties: { classId: id, name: { type: 'string', maxLength: 200 }, key: { type: 'string', maxLength: 200 } }, required: ['classId', 'name', 'key'], additionalProperties: false },
  output: classOut,
  audit: INSIDE,
  handler: (principal, input, { deps }) => rosters(deps).endClass(principal, input),
})

export const classesRotateCode = defineAction({
  ...write,
  id: 'classes.rotateCode',
  // a class code joins a student to the class: a person makes it, on the Classes page
  personOnly: 'Only a person can make a class code, in Slatebox: students join the class with it. Its teacher makes one on the Classes page, under Students.',
  title: 'New class code',
  description: 'A new class code and QR link for a class; the old ones stop at once. Shown once: Slatebox keeps only a fingerprint of it.',
  mounts: { ddp: true, http: { method: 'POST', path: '/classes/{classId}/code', operationId: 'rotateClassCode' } },
  input: { type: 'object', properties: { classId: id }, required: ['classId'], additionalProperties: false },
  output: { type: 'object', properties: { code: { type: 'string' }, link: { type: 'string' } }, required: ['code', 'link'] },
  audit: INSIDE,
  tool: { name: 'new_class_code', title: 'Make a new class code', description: 'Make a new class code and QR link for a class; the old ones stop.' },
  handler: (principal, input, { deps }) => rosters(deps).rotateCode(principal, input.classId),
})

export const classesCards = defineAction({
  ...write,
  id: 'classes.cards',
  // class sign-in cards are made by a person, on the Classes page
  personOnly: 'Only a person can make sign-in cards, in Slatebox: a student signs in with theirs. The class\'s teacher prints them on the Classes page, under Students.',
  title: 'Sign-in cards',
  description: 'Printable sign-in cards for a class\'s students (one link each, for a QR code): a student opens theirs to sign in, no email needed. Each print makes new cards. A student\'s first card works at once. A card that was out before keeps working, beside the new one, until the person says this print came back (classes.cardsPrinted with its printId); then it and any older one stop. If it did not print, answer no (classes.cardsPrinted with answer no) and its new cards stop. With answerFirst, the same person cannot print for this class again until it is answered (409 print_open, with the print in details.printId). With studentId, only that student\'s card; with before, only the cards printed before the class came to its teacher now.',
  mounts: { ddp: true, http: { method: 'POST', path: '/classes/{classId}/cards', operationId: 'printClassCards' } },
  input: { type: 'object', properties: { classId: id, studentId, before: { type: 'boolean', description: 'Only the cards printed before the class came to its teacher now (classView cardsBefore).' }, answerFirst: { type: 'boolean', description: 'The caller answers each print (classes.cardsPrinted, yes or no): while its last print for this class is unanswered, it is refused 409 print_open, naming the print.' } }, required: ['classId'], additionalProperties: false },
  output: { type: 'object', properties: { className: { type: 'string' }, printId: { type: 'string', description: 'This print, when it replaces cards that are out (asks): answer it with classes.cardsPrinted, yes or no.' }, asks: { type: 'boolean', description: 'Some cards replace one that is out: say whether the print came back.' }, cards: { type: 'array', items: { type: 'object', properties: { studentId: { type: 'string' }, name: { type: 'string' }, link: { type: 'string' }, replaces: { type: 'boolean', description: 'This student had a card: it works until the print is said printed.' } } } } }, required: ['cards'] },
  audit: INSIDE,
  tool: { name: 'print_sign_in_cards', title: 'Print sign-in cards', description: 'Make printable sign-in cards for a class\'s students; old cards stop working once the print is confirmed (sign_in_cards_printed with its printId), or keep working if it is not (sign_in_cards_printed with answer no).' },
  handler: (principal, input, { deps }) => rosters(deps).cards(principal, input.classId, input),
})

export const classesCardsPrinted = defineAction({
  ...write,
  id: 'classes.cardsPrinted',
  // the old cards stop working and the sessions opened with them end
  destructive: true,
  personOnly: 'Only a person prints sign-in cards, on the Classes page.',
  title: 'Sign-in cards printed',
  description: 'Say whether a print of sign-in cards came back (printId from classes.cards). Yes (the default): its new card works for each student it was for, every older card of theirs stops, and sessions opened with them end; newer new cards keep working. Students who already have a newer card are listed in gone: it works in all their classes, so print again only for those who do not have it. No: its new cards stop and the cards out before keep working (only whoever printed it says so). Without printId, each named student\'s newest new card that you printed.',
  mounts: { ddp: true, http: { method: 'POST', path: '/classes/{classId}/cards/printed', operationId: 'classCardsPrinted' } },
  input: { type: 'object', properties: { classId: id, printId: { type: 'string', maxLength: 64, description: 'The print (classes.cards printId).' }, answer: { type: 'string', enum: ['yes', 'no'], description: 'Did the print come back? Default yes; no needs printId.' }, studentIds: { type: 'array', items: { type: 'string', maxLength: 128 }, maxItems: 1000, description: 'Only these students; without printId, required.' } }, required: ['classId'], additionalProperties: false },
  output: { type: 'object', properties: { classId: { type: 'string' }, replaced: { type: 'integer' }, dropped: { type: 'integer', description: 'With answer no: the new cards that stopped.' }, gone: { type: 'array', description: 'Students who have a newer card than this print\'s: it works in all their classes.', items: { type: 'object', properties: { studentId: { type: 'string' }, name: { type: 'string' } } } } }, required: ['classId'] },
  audit: INSIDE,
  tool: { name: 'sign_in_cards_printed', title: 'Sign-in cards printed', description: 'Say whether a print of sign-in cards came back: yes, and the new cards replace the old ones; no, and the old ones keep working.' },
  handler: (principal, input, { deps }) => (input.answer === 'no' ? rosters(deps).cardsNotPrinted(principal, input.classId, input) : rosters(deps).cardsPrinted(principal, input.classId, input)),
})

export const classesCardsSafe = defineAction({
  ...write,
  id: 'classes.cardsSafe',
  personOnly: 'Only a class\'s teacher says its sign-in cards are safe, on the Classes page.',
  title: 'Sign-in cards are safe',
  description: 'For a class that came from another teacher: its teacher says the sign-in cards out now are safe to keep: they go on working, and the offer of new cards goes.',
  mounts: { ddp: true, http: { method: 'POST', path: '/classes/{classId}/cards/safe', operationId: 'classCardsSafe' } },
  input: { type: 'object', properties: { classId: id }, required: ['classId'], additionalProperties: false },
  output: { type: 'object', properties: { classId: { type: 'string' } }, required: ['classId'] },
  audit: INSIDE,
  tool: { name: 'sign_in_cards_safe', title: 'Keep the sign-in cards', description: 'Say the sign-in cards out for a class are safe to keep.' },
  handler: (principal, input, { deps }) => rosters(deps).cardsSafe(principal, input.classId),
})

export const classesSetGroupWork = defineAction({
  ...write,
  id: 'classes.setGroupWork',
  title: 'Group work',
  description: 'Turn group work on or off for a class: with it on, classmates see each other\'s first name and last initial. A school\'s locked policy wins.',
  mounts: { ddp: true, http: { method: 'POST', path: '/classes/{classId}/group-work', operationId: 'setClassGroupWork' } },
  input: { type: 'object', properties: { classId: id, on: { type: 'boolean' } }, required: ['classId', 'on'], additionalProperties: false },
  output: classOut,
  audit: INSIDE,
  tool: { name: 'set_group_work', title: 'Turn group work on or off', description: 'Turn group work on or off for a class.' },
  handler: (principal, input, { deps }) => rosters(deps).setGroupWork(principal, input.classId, input.on),
})

export const classesCopyForward = defineAction({
  ...write,
  id: 'classes.copyForward',
  title: 'Copy a class forward',
  description: 'Copy a class forward to a new term: the teacher\'s own slates in fromClassId (and its co-teachers\'), with their folders, are copied into toClassId, another class they teach. Students\' work is never copied, nor the hidden "Left the class" folder. Last term\'s class stays as it was, a read-only archive. Only the class\'s teacher; a class is copied into the same class once.',
  mounts: { ddp: true, http: { method: 'POST', path: '/classes/{toClassId}/copy-forward', operationId: 'copyClassForward' } },
  input: { type: 'object', properties: { fromClassId: id, toClassId: id }, required: ['fromClassId', 'toClassId'], additionalProperties: false },
  output: { type: 'object', properties: { classId: { type: 'string' }, fromClassId: { type: 'string' }, copied: { type: 'integer' }, folders: { type: 'integer' } }, required: ['classId', 'copied'] },
  audit: INSIDE,
  tool: { name: 'copy_class_forward', title: 'Copy a class to a new term', description: 'Copy the teacher\'s slates from last term\'s class into this term\'s class; students\' work is not copied.' },
  handler: (principal, input, { deps }) => rosters(deps).copyForward(principal, input),
})

export const rostersStatus = defineAction({
  ...read,
  id: 'rosters.status',
  title: 'Roster status',
  description: 'The school roster connections the person oversees (ClassLink, a OneRoster feed, an uploaded file): each one\'s status, schools, last run with its counts and error code (never anyone\'s details), the classroom policy, and when a disconnected one\'s data is deleted.',
  mounts: { ddp: true, http: { method: 'GET', path: '/rosters', operationId: 'getRosterStatus' } },
  input: { type: 'object', properties: { connectionId: id }, additionalProperties: false },
  output: { type: 'object', properties: { connections: { type: 'array', items: connectionOut } }, required: ['connections'] },
  tool: { name: 'roster_status', title: 'School roster status', description: 'The school roster connections the person oversees, with each one\'s last sync.' },
  handler: (principal, input, { deps }) => rosters(deps).status(principal, input),
})

export const rostersSync = defineAction({
  ...write,
  id: 'rosters.sync',
  title: 'Sync a roster',
  description: 'Read a school roster connection again now (it also runs daily): classes, teachers and students added, changed, archived or restored. Running it twice on the same roster changes nothing. A run that cannot read the roster archives nothing.',
  mounts: { ddp: true, http: { method: 'POST', path: '/rosters/{connectionId}/sync', operationId: 'syncRoster' } },
  input: { type: 'object', properties: { connectionId: id }, required: ['connectionId'], additionalProperties: false },
  output: runOut,
  tool: { name: 'sync_roster', title: 'Sync a school roster', description: 'Read a school roster connection again now.' },
  audit: INSIDE,
  handler: (principal, input, { deps }) => rosters(deps).syncNow(principal, input.connectionId),
})

export const rostersDisconnect = defineAction({
  ...write,
  id: 'rosters.disconnect',
  title: 'Disconnect a roster',
  description: 'Disconnect a school roster: its students lose access at once, and 30 days later every student account, class, slate and attempt it made is deleted, with a deletion confirmation to download (rosters.export works until then). Teacher accounts stay.',
  destructive: true,
  idempotent: true,
  mounts: { ddp: true, http: { method: 'POST', path: '/rosters/{connectionId}/disconnect', operationId: 'disconnectRoster' } },
  input: { type: 'object', properties: { connectionId: id }, required: ['connectionId'], additionalProperties: false },
  output: connectionOut,
  audit: INSIDE,
  tool: { name: 'disconnect_roster', title: 'Disconnect a school roster', description: 'Disconnect a school roster: its students lose access now and their data is deleted in 30 days.' },
  handler: (principal, input, { deps }) => rosters(deps).disconnect(principal, input.connectionId),
})

export const rostersConnectOneRoster = defineAction({
  ...write,
  principals: ['person'],
  id: 'rosters.connectOneRoster',
  title: 'Connect a OneRoster feed',
  description: 'For a district or school admin: connect your student information system\'s OneRoster feed (PowerSchool, Infinite Campus, Skyward, Aeries, Ed-Fi, or any OneRoster 1.1 or 1.2 server). Paste the base address, client ID and secret it gave you; Slatebox asks only for the roster core (never demographics), keeps the secret encrypted, and syncs at once and daily. Each primary teacher gets a team with their classes as projects. In the app only: a secret is never handed to an agent.',
  // the app only: a secret is pasted by a person, never sent through an agent or a token
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: {
      baseUrl: { type: 'string', minLength: 9, maxLength: 500, pattern: '^https://' },
      clientId: { type: 'string', minLength: 1, maxLength: 500 },
      clientSecret: { type: 'string', minLength: 1, maxLength: 500 },
      tokenUrl: { type: 'string', maxLength: 500, pattern: '^https://' },
      auth: { type: 'string', enum: ['oauth2', 'oauth1'] },
      name: { type: 'string', maxLength: 120 },
    },
    required: ['baseUrl', 'clientId', 'clientSecret'],
    additionalProperties: false,
  },
  output: runOut,
  audit: INSIDE,
  handler: (principal, input, { deps }) => rosters(deps).connectOneRoster(principal, input),
})

export const rostersImportCsv = defineAction({
  ...write,
  id: 'rosters.importCsv',
  title: 'Upload a roster file',
  description: 'Upload a OneRoster CSV zip (1.1 or 1.2: orgs, academicSessions, courses, classes, users, enrollments) exported from a student information system. scope "teacher" (the default): the classes in it become yours. scope "district" (a district or school admin): each primary teacher gets a team with their classes. Parents and guardians are left out and demographics.csv is never opened. With connectionId, the upload updates that roster: people and classes no longer in it are archived. Give the zip as data (base64, at most 64 MB).',
  mounts: { ddp: true, http: { method: 'POST', path: '/rosters/csv', operationId: 'importRosterCsv' } },
  input: {
    type: 'object',
    properties: {
      data: { type: 'string', minLength: 1, maxLength: 90_000_000 },
      scope: { type: 'string', enum: ['teacher', 'district'] },
      connectionId: id,
      name: { type: 'string', maxLength: 120 },
    },
    required: ['data'],
    additionalProperties: false,
  },
  output: runOut,
  audit: INSIDE,
  tool: { name: 'upload_roster_file', title: 'Upload a OneRoster file', description: 'Upload a OneRoster CSV zip for the person\'s own classes or their school.' },
  handler: (principal, input, { deps }) => rosters(deps).importCsv(principal, { ...input, bytes: bytesOf(input.data, 64 * 1024 * 1024) }),
})

export const rostersSetPolicy = defineAction({
  ...write,
  id: 'rosters.setPolicy',
  title: 'Classroom policy',
  description: 'For whoever oversees a school roster: the classroom policy for its teachers\' classes. agents: the agent features students may use (none by default). groupWork: whether classes may show classmates to each other. locked: teachers cannot loosen it. studentSignIn: students 13 and over may link Google or Microsoft sign-in to their class account (off by default; a district roster only; never under 13). retentionDays: how long last term\'s classes are kept after the following term ends (30 to 3650).',
  mounts: { ddp: true, http: { method: 'POST', path: '/rosters/{connectionId}/policy', operationId: 'setRosterPolicy' } },
  input: {
    type: 'object',
    properties: {
      connectionId: id,
      agents: { type: 'array', maxItems: 20, items: { type: 'string', pattern: '^[a-z][a-z0-9.-]{1,40}$' } },
      groupWork: { type: 'boolean' },
      locked: { type: 'boolean' },
      studentSignIn: { type: 'boolean', description: 'Students 13 and over may link Google or Microsoft sign-in. Never under 13.' },
      retentionDays: { type: 'integer', minimum: 30, maximum: 3650 },
    },
    required: ['connectionId'],
    additionalProperties: false,
  },
  output: connectionOut,
  audit: INSIDE,
  tool: { name: 'set_classroom_policy', title: 'Set a school\'s classroom policy', description: 'Set the classroom policy for a school roster the person looks after.' },
  // whether students may move their certificates to a personal account is set by a person at the school, in the app
  // (rosters.setCertificateMoves, actions/learn-certificate-move.mjs): never by a tool, an API key or a script
  refusedFields: { certificateMoves: 'Turn this on in the roster settings in Slatebox.' },
  handler: (principal, input, { deps }) => rosters(deps).setPolicy(principal, input.connectionId, input),
})

export const rostersSetSchoolBand = defineAction({
  ...write,
  id: 'rosters.setSchoolBand',
  title: 'School age band',
  description: 'Set every student at one school to 13 and over (or under 13), instead of working it out from grade levels. Needs a reason, which goes in the audit log. null goes back to grade levels.',
  mounts: { ddp: true, http: { method: 'POST', path: '/rosters/{connectionId}/schools/{schoolId}/age-band', operationId: 'setSchoolAgeBand' } },
  input: {
    type: 'object',
    properties: { connectionId: id, schoolId: { type: 'string', minLength: 1, maxLength: 256 }, band: { type: ['string', 'null'], enum: ['13-17', 'under13', null] }, reason: { type: 'string', maxLength: 120 } },
    required: ['connectionId', 'schoolId', 'band'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { schoolId: { type: 'string' }, band: { type: ['string', 'null'] } }, required: ['schoolId'] },
  audit: INSIDE,
  tool: { name: 'set_school_age_band', title: 'Set a school\'s age band', description: 'Set every student at one school to 13 and over, or under 13, with a reason.' },
  handler: (principal, input, { deps }) => rosters(deps).setSchoolBand(principal, input.connectionId, input),
})

// The list the Classes page shows whoever oversees the roster, to find a student and delete them. The page's own: an
// agent reads a roster with rosters.export.
export const rostersStudents = defineAction({
  ...read,
  principals: ['person'],
  id: 'rosters.students',
  title: 'Students in a roster',
  description: 'For whoever oversees a school roster, in the app: its students by name (first name and last initial), with their grade and classes, the first 50 that match q, and how many match in all.',
  mounts: { ddp: true },
  input: { type: 'object', properties: { connectionId: id, q: { type: 'string', maxLength: 80 } }, required: ['connectionId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      total: { type: 'integer' },
      students: { type: 'array', items: { type: 'object', properties: { studentId: { type: 'string' }, name: { type: 'string' }, grade: { type: ['string', 'null'] }, classes: { type: 'array', items: { type: 'string' } }, archived: { type: 'boolean' }, accounts: { type: 'integer', description: 'Only for a student who has more than one account: how many go when they are deleted.' }, slates: { type: 'integer', description: 'How many slates they own, in all their accounts: these go with the student.' }, presentations: presentationsGo }, required: ['studentId', 'name'] } },
    },
    required: ['total', 'students'],
  },
  handler: (principal, input, { deps }) => rosters(deps).studentsOf(principal, input.connectionId, input),
})

export const rostersDeleteStudent = defineAction({
  ...write,
  id: 'rosters.deleteStudent',
  personOnly: 'Only a person can delete a student for good, in Slatebox. Whoever oversees the roster does it on the Classes page, under School rosters, with Students.',
  title: 'Delete student',
  description: 'For whoever oversees a school roster: delete one student now (their account, slates and attempts). The next sync never makes them again, even if the roster still lists them.',
  destructive: true,
  mounts: { ddp: true, http: { method: 'DELETE', path: '/rosters/{connectionId}/students/{studentId}', operationId: 'deleteRosterStudent' } },
  input: { type: 'object', properties: { connectionId: id, studentId }, required: ['connectionId', 'studentId'], additionalProperties: false },
  output: { type: 'object', properties: { deleted: { type: 'boolean' } }, required: ['deleted'] },
  audit: INSIDE,
  tool: { name: 'delete_roster_student', title: 'Delete a student', description: 'Delete one student from a school roster now; the next sync never makes them again.' },
  handler: (principal, input, { deps }) => rosters(deps).deleteStudent(principal, input.connectionId, input.studentId),
})

export const rostersExport = defineAction({
  ...read,
  id: 'rosters.export',
  title: 'Export a roster',
  description: 'Everything Slatebox holds for a school roster connection, for the district\'s records: its classes and people (name as kept, role, grade, schools; never a secret).',
  mounts: { ddp: true, http: { method: 'GET', path: '/rosters/{connectionId}/export', operationId: 'exportRoster' } },
  input: { type: 'object', properties: { connectionId: id }, required: ['connectionId'], additionalProperties: false },
  output: { type: 'object', properties: { connection: connectionOut, classes: { type: 'array' }, people: { type: 'array' }, exportedAt: { type: 'string' } }, required: ['classes', 'people'] },
  tool: { name: 'export_roster', title: 'Export a school roster', description: 'Everything Slatebox holds for a school roster, for the district\'s records.' },
  handler: (principal, input, { deps }) => rosters(deps).exportAll(principal, input.connectionId),
})

export default [
  classesList, classesGet, classesCreate, classesReadPhoto, classesAddStudents, classesRemoveStudent, classesEnding, classesEnd, classesRotateCode, classesCards, classesCardsPrinted, classesCardsSafe, classesSetGroupWork, classesCopyForward,
  rostersStatus, rostersSync, rostersDisconnect, rostersConnectOneRoster, rostersImportCsv, rostersSetPolicy, rostersSetSchoolBand, rostersStudents, rostersDeleteStudent, rostersExport,
]
