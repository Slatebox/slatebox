// The Share window's words for a private slate say who can really open it: the people of its project and anyone with the
// project's link too, with the right that link gives. The answer is the slate's owner's only, and carries no key.
// Run: node --test scripts/sharing-window-words.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { createProjectReach } from '../web/app/server/sharing/project-reach.mjs'
import { REACH_FAILED, addressWords, privateWords } from '../web/app/imports/api/common/private-words.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const KEY = 'k'.repeat(24)
const link = (role) => ({ _id: 'link_p1', projectId: 'p1', kind: 'link', role, accessKey: KEY })
const named = (userId, role = 'viewer') => ({ _id: `g_${userId}`, projectId: 'p1', kind: 'user', userId, role })

function world({ grants = [], drive = {}, slate = {} } = {}) {
  const projects = libraryCollection([
    { _id: 'p1', rootId: 'p1', parentId: null, ownerId: 'ada', orgId: null, name: 'Field school', ...drive },
    { _id: 'f1', rootId: 'p1', parentId: 'p1', ownerId: 'ada', orgId: null, name: 'Labs' },
  ])
  const projectAccess = libraryCollection(grants)
  const users = libraryCollection([{ _id: 'ada', orgId: null }, { _id: 'ben', orgId: null }, { _id: 'mia', orgId: null }])
  const slates = libraryCollection([{ _id: 's1', userId: 'ada', projectId: 'p1', ...slate }])
  const rule = createProjectAccess({ projects, projectAccess, users })
  return createProjectReach({ slates, projects, projectAccess, driveOf: rule.driveOf, roleFor: rule.roleFor })
}

test('a slate in no project, or in a project of nobody else: nothing to add', async () => {
  assert.equal(await world({ slate: { projectId: null } })('ada', 's1'), null)
  assert.equal(await world({ slate: { projectId: 'gone' } })('ada', 's1'), null)
  assert.deepEqual(await world()('ada', 's1'), { name: 'Field school', people: false, link: null })
})

test('the link: view, comment and edit as the project gives them, and nothing once it is off', async () => {
  for (const [role, right] of [['viewer', 'READ'], ['commenter', 'COMMENT'], ['editor', 'EDIT'], ['manager', 'EDIT'], ['none', null]]) {
    assert.equal((await world({ grants: [link(role)] })('ada', 's1')).link, right, role)
  }
  assert.equal((await world({ grants: [link('editor')], slate: { projectId: 'f1' } })('ada', 's1')).link, 'EDIT', 'a slate in a folder')
  assert.equal((await world({ grants: [link('editor')], drive: { lastTerm: true } })('ada', 's1')).link, 'READ', 'a read-only archive')
})

test('people: someone shared with by name, by address or by team, and the owner of the project', async () => {
  const people = async (options) => (await world(options)('ada', 's1')).people
  assert.equal(await people({ grants: [named('ben')] }), true)
  assert.equal(await people({ grants: [{ _id: 'g2', projectId: 'p1', kind: 'user', userId: null, email: 'x@example.invalid', role: 'viewer' }] }), true)
  assert.equal(await people({ grants: [{ _id: 'g3', projectId: 'p1', kind: 'team', orgId: 'o1', role: 'viewer' }] }), true)
  assert.equal(await people({ grants: [named('ada', 'editor')], drive: { ownerId: 'mia' } }), true, "someone else's project")
  assert.equal(await people({ grants: [named('ada', 'editor')] }), false, 'the owner is not someone else')
  assert.equal(await people({ grants: [named('ben', 'none')] }), false, 'a row that gives nothing')
  assert.equal(await people({ grants: [link('viewer')] }), false, 'the link is said by its own line')
})

test("the slate's owner only: not a manager of the project, a visitor or someone signed out", async () => {
  const reach = world({ grants: [named('ben', 'manager'), link('editor')] })
  assert.ok(await reach('ada', 's1'))
  for (const userId of ['ben', 'mia', null, undefined]) assert.equal(await reach(userId, 's1'), null)
  for (const slateId of [null, undefined, '', 'nobody', { $ne: null }]) assert.equal(await reach('ada', slateId), null)
})

test('never the key, an address or who the people are', async () => {
  const answer = await world({ grants: [link('commenter'), named('ben'), { _id: 'g2', projectId: 'p1', kind: 'user', userId: null, email: 'x@example.invalid', role: 'viewer' }] })('ada', 's1')
  assert.deepEqual(Object.keys(answer).sort(), ['link', 'name', 'people'])
  assert.doesNotMatch(JSON.stringify(answer), new RegExp(`${KEY}|ben|example`))
})

test('an owner who may no longer open the project is told that it has people, not its name', async () => {
  assert.deepEqual(await world({ drive: { ownerId: 'mia' } })('ada', 's1'), { name: null, people: true, link: null })
})

test('the words', () => {
  const words = (reach, more = {}) => privateWords({ reach, ...more })
  assert.deepEqual(words(null), { who: 'Keep this slate to yourself', link: '' })
  assert.deepEqual(words({ name: 'Field school', people: false, link: null }), { who: 'Keep this slate to yourself', link: '' })
  assert.deepEqual(words(null, { added: true }), { who: 'Only you and people you add.', link: '' })
  assert.deepEqual(words({ name: 'Field school', people: true, link: null }), { who: 'Only you, people you add, and people in the project Field school.', link: '' })
  assert.equal(words({ name: null, people: true, link: null }).who, 'Only you, people you add, and people in its project.')
  for (const [right, can] of [['READ', 'view'], ['COMMENT', 'comment on'], ['EDIT', 'edit']]) {
    const said = words({ name: 'Field school', people: false, link: right })
    assert.equal(said.link, `Anyone with the project's link can ${can} this slate.`)
    assert.equal(said.who, 'Only you and people you add.', "never 'to yourself' while the link is on")
  }
  // a team's window keeps its own sentence until the project adds someone
  assert.equal(words(null, { team: true, added: true }).who, 'Choose who on your team can open it')
  assert.equal(words({ name: 'Field school', people: true, link: null }, { team: true }).who, 'Only you, people you add, and people in the project Field school.')
  assert.equal(words({ name: 'Field school', people: false, link: 'READ' }, { team: true }).who, 'Choose who on your team can open it')
  // not known yet: no sentence, rather than one that may be wrong; not known at all: it says so
  assert.deepEqual(words(undefined), { who: '', link: '' })
  assert.deepEqual(words(REACH_FAILED), { who: 'Could not check who can open this slate. Close Share and open it again.', link: '' })
})

test("Copy link's step: who the slate's own address opens for", () => {
  const plain = 'Its address opens only for you and the people you added.'
  assert.equal(addressWords(null), plain)
  assert.equal(addressWords({ name: 'Field school', people: false, link: null }), plain)
  assert.equal(addressWords({ name: 'Field school', people: true, link: null }), 'Its address opens only for you, the people you added, and people in the project Field school.')
  assert.equal(addressWords({ name: null, people: true, link: null }), 'Its address opens only for you, the people you added, and people in its project.')
  // the project's link opens the slate as well: said after it, with its right
  assert.equal(addressWords({ name: 'Field school', people: false, link: 'EDIT' }), `${plain} Anyone with the project's link can edit this slate.`)
  // not known: nothing is claimed
  assert.equal(addressWords(undefined), '')
  assert.equal(addressWords(REACH_FAILED), '')
})

test('the window asks each time it opens, and says it in both forms of the private choice', () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  const window = read('imports/ui/components/slate/SlateSharing.jsx')
  assert.match(window, /methods\.slateAccess\.projectReach, slateId/)
  assert.equal(window.split('secondary={privateSays}').length - 1, 2)
  assert.doesNotMatch(window, /Keep this slate to yourself/)
  assert.match(window, /\{addressWords\(reach\)\} \{COPY_LINK_WORDS\.body\}/)
  assert.match(read('server/methods/slateAccess.js'), /method\[CONSTANTS\.methods\.slateAccess\.projectReach\] = async function \(slateId\) \{\s+return projectReach\(this\.userId, slateId\)/)
})
