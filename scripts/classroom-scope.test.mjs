// Share to Google Classroom is open only where it is relevant (launch sweep 2026-12-03): a verified
// educator, a recognized school address, a classroom team, or classroom mode. Everyone else finds it
// behind "More ways to share". Run: node --test scripts/classroom-scope.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CLASSROOM_REASONS, MORE_WAYS_WORDS, classroomPlacement, classroomReason } from '../web/app/imports/api/education/classroom-scope.mjs'
import { EDUCATION_METHODS } from '../web/app/imports/api/education/methods.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('the reasons, in the order the server checks them', () => {
  assert.deepEqual([...CLASSROOM_REASONS], ['educator', 'school-email', 'class-team', 'classroom-mode'])
  assert.equal(classroomReason({ educator: true, schoolEmail: true, classTeam: true, classroomMode: true }), 'educator')
  assert.equal(classroomReason({ schoolEmail: true, classTeam: true }), 'school-email')
  assert.equal(classroomReason({ classTeam: true, classroomMode: true }), 'class-team')
  assert.equal(classroomReason({ classroomMode: true }), 'classroom-mode')
})

test('a developer (no school address, no class, no classroom room) has no reason', () => {
  assert.equal(classroomReason({}), null)
  assert.equal(classroomReason(), null)
  assert.equal(classroomReason({ educator: false, schoolEmail: false, classTeam: false, classroomMode: false }), null)
  // only true counts: a truthy string or 1 from a sloppy caller is not a reason
  assert.equal(classroomReason({ educator: 'yes', schoolEmail: 1 }), null)
})

test('placement: open for an educator the page already knows, or when the server says so; else behind More ways to share', () => {
  assert.equal(classroomPlacement({ educatorHere: true }), 'open', 'a verified educator never waits for the server')
  assert.equal(classroomPlacement({ educatorHere: true, hint: { show: false } }), 'open')
  assert.equal(classroomPlacement({ hint: { show: true, reason: 'school-email' } }), 'open')
  assert.equal(classroomPlacement({ hint: { show: false, reason: null } }), 'more')
  assert.equal(classroomPlacement({ hint: null }), 'more', 'while the server is asked, it waits behind the disclosure')
  assert.equal(classroomPlacement(), 'more')
  assert.deepEqual({ ...MORE_WAYS_WORDS }, { show: 'More ways to share', hide: 'Fewer ways to share' })
})

test('the server answers from the school-domain matcher, the education record, the team owner and classroom rooms', () => {
  assert.equal(EDUCATION_METHODS.classroomHint, 'education.classroomHint')
  const server = read('server/education/meteor.js')
  const method = server.slice(server.indexOf('export async function classroomHint('), server.indexOf('\nMeteor.methods({'))
  assert.ok(method.length > 200, 'classroomHint is found')
  assert.match(method, /academicDomainOf\(/, 'school-email uses the educator-pro matcher')
  assert.match(method, /educationActive\(/)
  assert.match(method, /'classroom\.teacherId'/, 'class-team: a teacher\'s classes team (Classes rostering)')
  assert.match(method, /isOrgOwner: true/, 'class-team: or the team owner is a verified educator')
  assert.match(method, /classroom\?\.student === true/, 'classroom-mode: a rostered student')
  assert.match(method, /classroom: true/, 'classroom-mode: or a room in classroom mode')
  assert.match(method, /classroomReason\(/)
  assert.match(server, /\[M\.classroomHint\]: \d+/, 'rate limited like the other reads')
  assert.match(server, /async \[M\.classroomHint\]\(\{ slateId = null \} = \{\}\) \{\s+check\(slateId, Match\.Maybe\(String\)\)\s+return classroomHint\(this\.userId, slateId\)/)
  // the answer carries a yes/no and the reason, never the address or its domain
  for (const answer of method.match(/return \{[^}]*\}/g)) assert.doesNotMatch(answer, /domain|email|address/)
})

test('the dialog: open for the relevant, held behind More ways to share for everyone else, never removed', () => {
  const dialog = read('imports/ui/components/slate/SlateSharing.jsx')
  assert.match(dialog, /classroomPlacement\(/)
  assert.match(dialog, /EDUCATION_METHODS\.classroomHint/)
  assert.match(dialog, /data-share-more-ways/)
  assert.match(dialog, /aria-expanded=\{moreWays\}/)
  assert.match(dialog, /MORE_WAYS_WORDS/)
  // the Classroom section itself is unchanged: the same test id and button, shown when open or disclosed
  assert.match(dialog, /data-testid="share-classroom"/)
  assert.match(dialog, /data-share-classroom=""/)
  assert.match(dialog, /classroomShown && \(/)
})
