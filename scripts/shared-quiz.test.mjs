// Who may answer a shared quiz with nobody signed in, as the server says it when the slate is opened: anyone by its link as
// a guest, but not on a class's slate or on a server with single sign-on only. And what a page is told when nobody is signed in.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-quiz.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { asksQuestions, questionsToShow } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { phoneBannerSlate } from '../web/app/imports/ui/common/phoneView.mjs'
import { freeSpot, takenBoxes } from '../web/app/imports/ui/components/node/freeSpot.mjs'

meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public }
let ssoOnly = false
// (every name the sign-in part gives, so whoever imports one finds it)
const names = [...readFileSync(new URL('../web/app/server/sso/index.js', import.meta.url), 'utf8').matchAll(/^export (?:const|async function|function) (\w+)/gm)].map(([, name]) => [name, () => undefined])
meteor.mock('server/sso', { ...Object.fromEntries(names), ssoOnlyServer: () => ssoOnly })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await import('../web/app/server/methods/slates.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { NO_CALLER } = await import('../web/app/server/actions/registry.mjs')
const { Meteor, db } = meteor

const { workshop } = buildQuizBoard({ title: 'Mill Street quiz', mode: 'graded', questions: [{ type: 'single', prompt: 'Who painted the door?', choices: ['The baker', 'The miller'], answer: 'The baker' }] })
const quiz = (id, more = {}) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', revision: 1, nodes: [], creative: { revision: 1, model: { kind: 'workshop', workshop } }, options: { id, name: 'Quiz', isPublic: true }, isPublic: true, ...more })
beforeEach(async () => {
  meteor.resetDb()
  ssoOnly = false
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }])
  await db.users.insertMany([{ _id: 'owner', orgId: 'A', teams: [{ orgId: 'A' }] }, { _id: 'sam', classroom: { student: true } }, { _id: 'gus', isAnonymous: true }])
  await db.projects.insertOne({ _id: 'class', rootId: 'class', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Period 3', roster: { classId: 'k1' } })
  await db.slates.insertMany([quiz('open'), quiz('lesson', { projectId: 'class' }), quiz('sams', { userId: 'sam', orgId: null }), quiz('plain', { creative: undefined })])
})
const opened = (id, userId = null) => meteor.call('slates.open', { userId, connection: { id: 'c', clientAddress: '127.0.0.1' } }, { shareId: `share-${id}` })

test('a public quiz: a visitor may answer it as a guest, and only a visitor is told', async () => {
  const answer = await opened('open')
  assert.ok(answer?.slateBase, 'it opens')
  assert.equal(answer.guestAnswers, true)
  assert.equal((await opened('open', 'gus')).guestAnswers, undefined)
})

test('a quiz beside another board, whichever came first: a visitor may answer it too', async () => {
  const retro = { revision: 1, model: { kind: 'workshop', workshop: { ...workshop, quiz: undefined } } }
  await db.slates.insertOne(quiz('beside', { creative: retro, boards: { b2: { revision: 1, origin: { x: 900, y: 0 }, model: { kind: 'workshop', workshop } } } }))
  await db.slates.insertOne(quiz('two', { creative: retro, boards: { b2: retro } }))
  assert.equal((await opened('beside')).guestAnswers, true)
  assert.equal('guestAnswers' in (await opened('two')), false)
})

test('a class\'s slate and a student\'s own: sign in', async () => {
  assert.equal((await opened('lesson')).guestAnswers, false)
  assert.equal((await opened('sams')).guestAnswers, false)
})

test('single sign-on only: sign in; a slate without a quiz says nothing of it', async () => {
  assert.equal('guestAnswers' in (await opened('plain')), false)
  ssoOnly = true
  assert.equal((await opened('open')).guestAnswers, false)
})

test('a page with nobody signed in reads plain words, a program with no token its own', async () => {
  Meteor.methods(ddpMethodsFor(registry, registry.list().filter(({ id }) => id.startsWith('learn.')), {
    makeError: (code, reason, details) => new Meteor.Error(code, reason, details), loadUser: async () => null, scopes: ['slates:read', 'slates:write'],
  }))
  for (const name of ['learn.startAttempt', 'learn.answer', 'learn.submit']) {
    await assert.rejects(meteor.call(name, { userId: null, connection: null }, { shareId: 'share-open' }), (error) => error.error === 'unauthorized' && error.reason === 'Sign in to do this.')
  }
  await assert.rejects(registry.run(null, 'learn.startAttempt', { shareId: 'share-open' }), (error) => error.status === 401 && error.message === NO_CALLER)
})

test('the phone\'s notice about view mode stays away from a quiz', () => {
  const page = { phone: true, loaded: true, embedded: false, learning: false, mode: { locked: true, offerEdit: false } }
  assert.deepEqual(phoneBannerSlate(page), { offerEdit: false })
  assert.equal(phoneBannerSlate({ ...page, quiz: true }), null)
})

test('a poll asks nothing that is graded', () => {
  const plain = { model: { kind: 'workshop', workshop: { ...workshop, quiz: undefined } } }
  assert.equal(asksQuestions([{ model: { kind: 'workshop', workshop } }]), true)
  assert.equal(asksQuestions([plain, { model: { kind: 'workshop', workshop } }]), true)
  assert.equal(asksQuestions([plain]), false)
  assert.equal(asksQuestions([]), false)
})

test('a new note lands beside the strip that asks the question, never under it', () => {
  const slate = { nodes: { allNodes: [] }, v2: { clientToWorld: ({ x, y }) => ({ x: x * 2, y: y * 2 }) } }
  const strip = { left: 10, top: 10, right: 310, bottom: 110, width: 300, height: 100 }, page = { querySelector: () => ({ getBoundingClientRect: () => strip }) }
  assert.deepEqual(takenBoxes(slate, page), [{ x: 20, y: 20, width: 600, height: 200, over: true }])
  assert.deepEqual(takenBoxes(slate, { querySelector: () => null }), [])
  const at = freeSpot({ center: { x: 300, y: 150 }, width: 200, height: 100, notes: takenBoxes(slate, page), view: { x: 0, y: 0, width: 1200, height: 800 } })
  assert.ok(at.y >= 220 || at.x >= 620, JSON.stringify(at))
})

test('the strip and its file are there only where a board asks something', () => {
  assert.equal(questionsToShow([workshop]).length, 1)
  assert.equal(questionsToShow([{ ...workshop, quiz: undefined }, null]).length, 0)
})
