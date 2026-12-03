// Free Slatebox Pro for teachers and staff: Admin › Education (server/education/meteor.js admin
// methods, pages/admin/AdminEducation.jsx, EducationQueueCard.jsx) and the activity log's education.*
// entries. Server administrators only, Cloud only; the old certification methods and their UI are gone.
// Run: node --test scripts/education-admin.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AUDIT_ACTIONS, buildEntry } from '../web/app/server/audit/events.mjs'
import { AUDIT_GROUPS } from '../web/app/imports/api/common/audit-words.mjs'
import { CLOUD_SECTIONS } from '../web/app/imports/api/common/server-admin.mjs'
import { EDUCATION_METHODS } from '../web/app/imports/api/education/methods.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const EVENTS = ['education.verified', 'education.granted', 'education.revoked', 'education.lapsed', 'education.domain.added', 'education.domain.blocked', 'education.review.approved', 'education.review.denied']

test('the activity log names every education change, in its own group', () => {
  assert.equal(AUDIT_GROUPS.education, 'Education')
  for (const id of EVENTS) {
    assert.equal(AUDIT_ACTIONS[id]?.group, 'education', id)
    assert.doesNotMatch(AUDIT_ACTIONS[id].text, /\bAI\b|upgrade/i, id)
  }
  const meteor = read('web/app/server/education/meteor.js')
  for (const id of EVENTS) assert.ok(meteor.includes(`'${id}'`), `${id} is recorded`)
  assert.match(meteor, /scope: 'server', action: 'education\.revoked', target: \{ type: 'person', id: userId \}, actor: staff\(this\.userId\), details: \{ reason: why \}/)
})

test('an entry keeps the reason and the school, never the school address', () => {
  const entry = buildEntry({ scope: 'server', at: new Date(0), action: 'education.revoked', actor: { kind: 'person', userId: 'admin' }, target: { type: 'person', id: 'ana' }, via: 'app', details: { reason: 'Not a teacher' } })
  assert.equal(entry.details.reason, 'Not a teacher')
  const verified = buildEntry({ scope: 'server', at: new Date(0), action: 'education.verified', actor: { kind: 'person', userId: 'ana' }, target: { type: 'person', id: 'ana' }, via: 'app', details: { source: 'email-link', domain: 'dadeschools.net', kind: 'k12' } })
  assert.deepEqual(verified.details, { source: 'email-link', domain: 'dadeschools.net', kind: 'k12' })
  assert.throws(() => buildEntry({ scope: 'server', at: new Date(0), action: 'education.verified', actor: { kind: 'person', userId: 'ana' }, via: 'app', details: { address: 'ms.lee@dadeschools.net' } }))
})

test('every admin method checks the server administrator on the server, and runs on Cloud only', () => {
  const meteor = read('web/app/server/education/meteor.js')
  assert.match(meteor, /async function requireAdmin\(userId\) \{\n  notHere\(\)\n  if \(!userId \|\| !\(await isInstanceAdmin\(userId\)\)\) throw new Meteor\.Error\('forbidden', 'Server administrators only\.'\)/)
  for (const name of ['adminQueue', 'adminDecide', 'adminSearch', 'adminGrant', 'adminRevoke', 'adminDomains', 'adminSetDomain']) {
    const at = meteor.indexOf(`async [M.${name}](`)
    assert.ok(at > 0, name)
    const body = meteor.slice(at, meteor.indexOf('\n  },', at))
    assert.match(body, /await requireAdmin\(this\.userId\)/, name)
  }
  assert.match(EDUCATION_METHODS.adminGrant, /^education\.admin\./)
})

test('a grant lasts a year with source admin; a revoke needs a reason; a review keeps the address only until decided', () => {
  const meteor = read('web/app/server/education/meteor.js')
  assert.match(meteor, /verifiedRecord\(\{ track, domain: [^}]+hash: null, source: 'admin', settings, now \}\)/)
  assert.match(meteor, /if \(!why\) throw new Meteor\.Error\('reason', 'Say why, in a few words\.'\)/)
  assert.match(meteor, /\$unset: \{ address: '' \}/)
  // approving an unknown school adds it to the allow list and sends the link; nothing is granted until confirmed
  assert.match(meteor, /if \(row\.reason === 'school-request'\) await setDomain\(row\.domain, 'allow'/)
  assert.match(meteor, /if \(blockDomain\) await setDomain\(row\.domain, 'deny'/)
})

test('Admin › Education is a Cloud section with its page and the overview card', () => {
  assert.ok(CLOUD_SECTIONS.some((section) => section.id === 'education' && section.to === '/admin/education'))
  const tools = read('web/app/imports/ui/pages/AdminTools.jsx')
  assert.match(tools, /<EducationQueueCard \/>/)
  const page = read('web/app/imports/ui/pages/admin/AdminEducation.jsx')
  for (const name of ['adminQueue', 'adminDecide', 'adminSearch', 'adminGrant', 'adminRevoke', 'adminDomains', 'adminSetDomain']) assert.match(page, new RegExp(`M\\.${name}\\b`), name)
  assert.match(read('web/app/imports/ui/pages/admin/EducationQueueCard.jsx'), /EDUCATION_METHODS\.adminQueue/)
})

test('the old certification is gone: no methods, no constants, no admin buttons, no profile request', () => {
  const constants = read('web/app/imports/api/common/constants.js')
  assert.doesNotMatch(constants, /certifyForEducation|requestEducationCertification|educationCertification/)
  const users = read('web/app/server/methods/users.js')
  assert.doesNotMatch(users, /certifyForEducation|requestEducationCertification|isEducationCertified|requestingEducationCertification/)
  assert.doesNotMatch(read('web/app/imports/ui/pages/AdminTools.jsx'), /certif|isEducation/i)
  assert.doesNotMatch(read('web/app/server/methods/organizations.js'), /isEducation/)
  assert.doesNotMatch(read('web/app/client/i18n/en/profile.i18n.json'), /Certif/i)
})

test('approving or turning down a review writes an activity-log row, like a grant or a revoke (TEST proof 2026-12-03)', () => {
  const meteor = read('web/app/server/education/meteor.js')
  const decide = meteor.slice(meteor.indexOf('[M.adminDecide]'), meteor.indexOf('[M.adminSearch]'))
  assert.match(decide, /audit\.record\(\{ scope: 'server', action: approve \? 'education\.review\.approved' : 'education\.review\.denied', target: \{ type: 'person', id: row\.userId \}, actor: staff\(this\.userId\)/)
  assert.doesNotMatch(decide.slice(decide.indexOf('audit.record')), /address/, 'never the address')
  for (const id of ['education.review.approved', 'education.review.denied']) {
    const entry = buildEntry({ scope: 'server', at: new Date(0), action: id, actor: { kind: 'person', userId: 'admin' }, target: { type: 'person', id: 'ana' }, via: 'app', details: { domain: 'dadeschools.net' } })
    assert.equal(entry.action, id)
    assert.equal(entry.details.domain, 'dadeschools.net')
  }
})
