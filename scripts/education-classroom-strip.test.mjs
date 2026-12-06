// "For your classroom" on My slates (owner 2026-12-05; the 24-hour audit found it was never built): a verified educator
// sees a small strip there (start a class, browse courses, a live poll where Join by phone is on, where Share to
// Classroom is); nobody else does, and Hide keeps it hidden on that device.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CLASSROOM_SHARE_LINE, CLASSROOM_STRIP_TITLE, classroomStripLinks, classroomStripShown,
} from '../web/app/imports/api/education/classroom-strip.mjs'
import { staffRecord } from '../web/app/imports/api/education/staff-mode.mjs'

const source = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const NOW = Date.UTC(2026, 11, 6)
const DAY = 86400000
const verified = (extra = {}) => ({ status: 'verified', track: 'k12', source: 'email', verifiedAt: new Date(NOW - DAY), expiresAt: new Date(NOW + 300 * DAY), ...extra })

test('a verified educator sees the strip; a member, a guest, a student, a lapsed record or a hidden strip does not', () => {
  assert.equal(classroomStripShown({ _id: 'a', education: verified() }, { now: NOW }), true)
  // staff educator mode is the same record a teacher has (source staff): staff see what teachers see
  assert.equal(classroomStripShown({ _id: 's', education: staffRecord({ now: NOW }) }, { now: NOW }), true)
  assert.equal(classroomStripShown({ _id: 'm' }, { now: NOW }), false)
  assert.equal(classroomStripShown({ _id: 'p', education: { status: 'pending' } }, { now: NOW }), false)
  assert.equal(classroomStripShown({ _id: 'g', isAnonymous: true, education: verified() }, { now: NOW }), false)
  assert.equal(classroomStripShown({ _id: 'k', classroom: { student: true }, education: verified() }, { now: NOW }), false)
  assert.equal(classroomStripShown({ _id: 'l', education: verified({ expiresAt: new Date(NOW - 60 * DAY) }) }, { now: NOW }), false)
  assert.equal(classroomStripShown({ _id: 'a', education: verified() }, { now: NOW, hidden: true }), false)
  assert.equal(classroomStripShown(null, { now: NOW }), false)
})

test('every link goes somewhere that works: the live poll only where Join by phone is on', () => {
  assert.deepEqual(classroomStripLinks({ rooms: true }).map((l) => [l.label, l.to]), [['Start a class', '/classes'], ['Browse courses', '/courses'], ['Run a live poll', '/teach']])
  assert.deepEqual(classroomStripLinks({ rooms: false }).map((l) => l.id), ['class', 'courses'])
  const routes = source('imports/ui/SBRoutes.jsx')
  for (const to of ['/classes', '/courses', '/teach']) assert.ok(routes.includes(`path="${to}"`), `${to} is a route`)
  // Share to Classroom is said as where it is, never a control that needs a slate the page does not have
  assert.equal(CLASSROOM_SHARE_LINE, 'Share any slate to Google Classroom from its Share button.')
  assert.equal(CLASSROOM_STRIP_TITLE, 'For your classroom')
})

test('My slates shows the strip, and it reads the rules above', () => {
  assert.match(source('imports/ui/pages/MySlates.jsx'), /<ClassroomStrip \/>/)
  const strip = source('imports/ui/components/education/ClassroomStrip.jsx')
  assert.match(strip, /if \(!classroomStripShown\(user, \{ hidden \}\)\) return null/)
  assert.match(strip, /classroomStripLinks\(\{ rooms: roomsHere\(\) \}\)/)
  assert.match(strip, /data-classroom-strip=""/)
  // the fields it reads are published to the person (server/publications.js): education.status and expiresAt
  const pub = source('server/publications.js')
  for (const field of ["'education.status': 1", "'education.expiresAt': 1", "'education.verifiedAt': 1"]) assert.ok(pub.includes(field), field)
})
