// Found pictures at the door an agent comes in by (pictures.search and slates.addPicture in server/actions/mount.js), where the
// operator lets agents use the open collections: only what the museums' own labels vouch for, and nothing for a guest's token.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/picture-agents.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { keepTokens } from './token-rows.mjs'

const { Meteor, db } = meteor
Meteor.settings = { public: { env: 'dev' }, pictureSearch: { museums: true, studentsAndAgents: true } }
globalThis.Meteor = Meteor // (what the registry reads its switches from as it is built)
const seen = { searched: [], taken: [] }
const RECORD = { id: 'aic:1', title: 'Lighthouse', source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', image: 'https://www.artic.edu/1.jpg', small: 'https://www.artic.edu/1s.jpg', width: 900, height: 600, license: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' } }
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/pictures/meteor', {
  openPictures: { search: async (asked) => { seen.searched.push(asked.careful); return { records: [RECORD], more: false } }, articles: async () => new Map() },
  keepPicture: async ({ id, careful }) => { seen.taken.push(careful); return { key: 'k', url: 'https://files.slatebox.test/k.jpg', stored: 'https://files.slatebox.test/k.jpg', width: 900, height: 600, credit: { id, title: 'Lighthouse', source: RECORD.source, page: RECORD.page, license: 'CC0 1.0' } } },
  dropPicture: async () => {}, copiesLeft: async () => 60,
})
const { registry } = await import('../web/app/server/actions/mount.js')

const by = (kind, userId) => ({ kind, userId, orgId: null, tokenId: kind === 'agent' ? `t-${userId}` : null, scopes: ['slates:read', 'slates:write'] })
beforeEach(async () => {
  meteor.resetDb(); seen.searched.length = 0; seen.taken.length = 0
  await db.users.insertMany([{ _id: 'ada', isAnonymous: false }, { _id: 'guest', isAnonymous: true }])
  await db.slates.insertMany(['ada', 'guest'].map((userId) => ({ _id: userId, shareId: `of-${userId}`, userId, revision: 1, nodes: [], options: { id: userId, name: 'S' } })))
  await keepTokens(db, by('agent', 'ada'), by('agent', 'guest'))
})
const search = (who) => registry.run(who, 'pictures.search', { q: 'lighthouse', shareId: `of-${who.userId}` })
const add = (who) => registry.run(who, 'slates.addPicture', { shareId: `of-${who.userId}`, pictureId: 'aic:1' })

test('an agent is given only pictures their labels vouch for, to find and to place; a person looks for themselves', async () => {
  for (const [kind, careful] of [['agent', true], ['person', false]]) {
    seen.searched.length = 0; seen.taken.length = 0
    await search(by(kind, 'ada'))
    await add(by(kind, 'ada')).catch(() => {}) // (how it was taken is what counts here: this file's store has no address a note may show)
    assert.ok(seen.searched.length > 0 && seen.taken.length > 0)
    assert.deepEqual([...new Set(seen.searched), ...new Set(seen.taken)], [careful, careful], kind)
  }
})

test('a guest has none by either way, however they come', async () => {
  for (const kind of ['agent', 'person']) for (const run of [search, add]) await assert.rejects(run(by(kind, 'guest')), (error) => error.status === (kind === 'agent' ? 401 : 403)) // (a guest's token is nobody's)
  assert.deepEqual([seen.searched, seen.taken], [[], []])
})

test('in the app\'s chat the pictures are for the slate the chat is on, whatever slate the agent\'s program names', async () => {
  await db.projects.insertOne({ _id: 'class-1', rootId: 'class-1', roster: { classId: 'c1' } })
  await db.slates.insertOne({ _id: 'lesson', shareId: 'lesson', userId: 'ada', projectId: 'class-1', revision: 1, nodes: [], options: { id: 'lesson', name: 'S' } })
  const chat = (shareId) => ({ ...by('agent', 'ada'), asked: { shareId, words: 'add a lighthouse' } })
  const refused = (error) => error.status === 403 && /didn't look for pictures/.test(error.message)
  for (const run of [search, add]) await assert.rejects(run(chat('lesson')), refused)
  await assert.rejects(registry.run(chat('lesson'), 'pictures.search', { q: 'lighthouse' }), refused)
  assert.deepEqual([seen.searched, seen.taken], [[], []])
  // and on an ordinary slate it need not name one
  await registry.run(chat('of-ada'), 'pictures.search', { q: 'lighthouse' })
  assert.deepEqual(seen.searched, [true])
})
