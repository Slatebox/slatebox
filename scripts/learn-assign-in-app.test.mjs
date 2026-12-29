// A course assigned to an address, by the assignments as the app's server puts them together (server/learn/meteor.js), over
// the in-memory database. learn-assignments' own tests hand them the projects' core; here it is what the app hands them.
// Run: node --import ./scripts/one-engine.mjs --test scripts/learn-assign-in-app.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.Meteor.settings.public.baseUrl = 'https://slatebox.example'
// confirming an address (below) stands on the sign-in modules; none of them says who a course is assigned to
const same = async (user) => user
const { Mongo } = await import('meteor/mongo')
const kept = (name) => new Mongo.Collection(name)
meteor.mock('server/social-signin/connect', { connectCore: {}, sessionOf: async () => ({}) })
meteor.mock('server/sso/index', { teamSsoOnly: async () => false, withLiveLink: same })
meteor.mock('server/passkeys/meteor', { Passkeys: kept('passkeys'), passkeys: {}, removePasskeysOf: async () => {} })
meteor.mock('server/oauth/meteor', { OAuthCodes: kept('oauthCodes'), OAuthDeviceGrants: kept('oauthDeviceGrants'), OAuthRefreshFamily: kept('oauthRefreshFamily') })
meteor.mock('server/account-review/meteor', { accountReview: { actsAlone: async () => null } })
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { learn } = await import('../web/app/server/learn/meteor.js')
const { db } = meteor
const as = (userId) => ({ kind: 'person', userId, tokenId: null, scopes: [] })

test('assigned to an address: the account that confirmed it, an account that has not, and nobody\'s', async () => {
  meteor.resetDb()
  const person = (_id, verified) => ({ _id, orgId: `team-${_id}`, teams: [{ orgId: `team-${_id}` }], profile: { firstName: _id }, emails: [{ address: `${_id}@local.invalid`, verified }] })
  await db.users.insertMany([person('ana', true), person('ben', true), person('dan', false)])
  const { projectId } = await projectsCore.create(as('ana'), { name: 'Safety' })
  await db.projects.updateOne({ _id: projectId }, { $set: { course: { title: 'Safety' } } })
  const assignee = async (email) => (await learn.assignments.assign(as('ana'), { projectId, email })).assignment.assignee
  assert.deepEqual(await assignee('ben@local.invalid'), { userId: 'ben' })
  assert.deepEqual(await assignee('dan@local.invalid'), { email: 'dan@local.invalid' })
  assert.deepEqual(await assignee('nobody@local.invalid'), { email: 'nobody@local.invalid' })
  assert.equal(await projectsCore.access.roleFor({ _id: 'ben' }, projectId), 'viewer')
  assert.equal(await projectsCore.access.roleFor({ _id: 'dan' }, projectId), null)
})

test('confirming the address: the course is theirs at once, not only at the next sign-in', async () => {
  await import('../web/app/server/confirm-address/meteor.js')
  const { confirmAddress } = await import('../web/app/server/confirm-address/host.mjs')
  const { projectId } = await db.projects.findOne({ 'course.title': 'Safety' }).then((row) => ({ projectId: row._id }))
  const held = async () => (await db.learnAssignments.find({ projectId }).toArray()).map((row) => row.assignee.userId ?? row.assignee.email).sort()
  assert.deepEqual(await held(), ['ben', 'dan@local.invalid', 'nobody@local.invalid'])
  await confirmAddress.vouched('dan', 'dan@local.invalid')
  assert.equal((await db.users.findOne({ _id: 'dan' })).emails[0].verified, true)
  assert.equal(await projectsCore.access.roleFor({ _id: 'dan' }, projectId), 'viewer')
  assert.deepEqual(await held(), ['ben', 'dan', 'nobody@local.invalid'])
})

// server/learn/meteor.js writes by hand what it hands each part of the projects' core. [what is written there, its parts]
const HANDED = {
  'const projects = {': ['assignments.mjs', 'report.mjs'],
  'learn.builder = createCourseBuilder({': ['builder.mjs'],
  'createCourseStarter({': ['course-pack.mjs'],
}
test('each part of the courses is handed all it asks of the projects\' core', () => {
  const read = (file) => readFileSync(new URL(`../web/app/server/learn/${file}`, import.meta.url), 'utf8')
  const code = (file) => read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const app = code('meteor.js')
  // the parts that take the core: a new one says here what hands it over
  const parts = readdirSync(new URL('../web/app/server/learn/', import.meta.url)).filter((file) => file.endsWith('.mjs') && /\bprojectsCore\b/.test(code(file)))
  assert.deepEqual(parts.sort(), Object.values(HANDED).flat().sort())
  for (const [start, files] of Object.entries(HANDED)) {
    assert.equal(app.split(start).length, 2, start)
    const from = app.slice(app.indexOf(start))
    const object = start.startsWith('const projects') ? from : from.slice(from.indexOf('projectsCore: {'))
    const handed = new Set([...object.slice(object.indexOf('{') + 1, object.search(/\n\s*\}/)).matchAll(/^\s*(?:get )?(\w+)(?=\(\)|:)/gm)].map(([, name]) => name))
    assert.ok(handed.size >= 4, `${start} ${[...handed]}`)
    for (const file of files) {
      const text = code(file)
      const asked = new Set([...text.matchAll(/\bprojectsCore\??\.(\w+)/g)].map(([, name]) => name))
      assert.ok(asked.size >= 3, `${file} ${[...asked]}`)
      assert.deepEqual([...asked].filter((name) => !handed.has(name) || !(name in projectsCore)), [], `${file}: not handed over by ${start}`)
      for (const [, whole, name] of text.matchAll(/\bprojectsCore\.(access|stores)\.(\w+)/g)) assert.ok(name in projectsCore[whole], `${file}: ${whole}.${name}`)
      // taken apart, or asked by a name made at run time: this test could not read it
      assert.doesNotMatch(text, /\}\s*=\s*projectsCore\b|\bprojectsCore\[/, file)
    }
  }
})
