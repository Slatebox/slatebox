// The one word a browser is sent about being a student (web/app/server/classroom/student-publication.js), run as Meteor runs a
// publication: true or false on the person's own row, to them alone, and never a class, a team or a role. And what Ask Slatebox
// does with it: a student's "find a picture of…" goes to the agent, with no card.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { intentForPerson, matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'

// The museums' pictures are part of the design studio (design/parts.mjs): on here, as on a server that turned it on.
process.env.SLATEBOX_DESIGN = '1'

await import('../web/app/server/classroom/student-publication.js')
const { amStudentSomewhere } = await import('../web/app/imports/api/client/studentSomewhere.js')
const { db } = meteor
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    { _id: 'joined', orgId: 't1', isAnonymous: false, teams: [{ orgId: 't1', role: 'student' }] },
    { _id: 'elsewhere', orgId: 't1', isAnonymous: false, teams: [{ orgId: 't1' }, { orgId: 't2', role: 'student' }] },
    { _id: 'pupil', classroom: { student: true } },
    { _id: 'left', orgId: 't1', teams: [{ orgId: 't1', role: 'student', disabled: true }] },
    { _id: 'teacher', orgId: 't1', teams: [{ orgId: 't1', isOrgOwner: true }] },
    { _id: 'coteacher', orgId: 't1', teams: [{ orgId: 't1', role: 'coteacher' }] },
    { _id: 'guest', isAnonymous: true },
  ])
})

test('each person is sent true or false about themselves, and nothing else', async () => {
  for (const [userId, student] of Object.entries({ joined: true, elsewhere: true, pupil: true, left: false, teacher: false, coteacher: false, guest: false })) {
    const { docs, ready } = await meteor.subscribe(null, { userId })
    assert.equal(ready, true)
    assert.deepEqual(docs, [{ _collection: 'studentSomewhere', _id: userId, student }], userId)
  }
  assert.deepEqual((await meteor.subscribe(null, {})).docs, [], 'nobody signed in: nothing')
})

test('the word follows the membership while the page is open, and stops with it', async () => {
  const sent = []
  let watch
  let stopped = 0
  const users = meteor.Meteor.users
  const { find } = users
  users.find = (selector, options) => {
    assert.deepEqual(selector, { _id: 'joined' })
    assert.deepEqual(options.fields, { 'classroom.student': 1, 'teams.role': 1, 'teams.disabled': 1 })
    return { observeAsync: async (callbacks) => { watch = callbacks; callbacks.added({ _id: 'joined', teams: [] }); return { stop() { stopped += 1 } } } }
  }
  try {
    const { docs, stop } = await meteor.subscribe(null, { userId: 'joined' })
    const now = () => docs[0].student
    sent.push(now())
    watch.changed({ _id: 'joined', teams: [{ role: 'student' }] })
    sent.push(now())
    watch.changed({ _id: 'joined', teams: [{ role: 'student', disabled: true }] })
    sent.push(now())
    assert.deepEqual(sent, [false, true, false])
    stop()
    assert.equal(stopped, 1)
  } finally { users.find = find }
})

test('a person who joined a class with their own account gets no picture card; their words go to the agent', async () => {
  const said = 'find a picture of a cat'
  const { Meteor } = meteor
  const { Mongo } = await import('meteor/mongo')
  const was = { user: Meteor.user, userId: Meteor.userId, findOne: Mongo.Collection.prototype.findOne }
  // the page: its own account without the memberships, and what the publication sent it
  const card = async (userId) => {
    const { docs } = await meteor.subscribe(null, { userId })
    Meteor.user = () => ({ _id: userId, orgId: 't1', isAnonymous: false })
    Meteor.userId = () => userId
    Mongo.Collection.prototype.findOne = (id) => docs.find((doc) => doc._collection === 'studentSomewhere' && doc._id === id)
    return intentForPerson(matchChatIntent(said, { shareId: 's' }), { student: amStudentSomewhere() })
  }
  try {
    assert.equal(await card('joined'), null)
    assert.equal(await card('elsewhere'), null)
    assert.equal((await card('teacher')).intent, 'pictures.find')
  } finally { Object.assign(Meteor, { user: was.user, userId: was.userId }); Mongo.Collection.prototype.findOne = was.findOne }
  // both chats ask that one rule, and every page has the word
  assert.match(app('imports/ui/components/NativeCanvasConversation.jsx'), /intentForPerson\(matchChatIntent\([\s\S]{0,200}student:amStudentSomewhere\(\)/)
  assert.match(app('imports/api/client/chatIntentRoute.js'), /student: amStudentSomewhere\(\)/)
  assert.match(app('server/publications.js'), /^import '\.\/classroom\/student-publication'$/m)
})
