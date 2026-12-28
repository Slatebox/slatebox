// The tags a list of slates is filtered by (web/app/imports/api/common/slate-kinds.mjs, server/slate-kinds): what a slate
// is, from what is stored; the mark a save leaves; the counts and the filter over the whole list, for old slates too; the
// address that keeps a choice; and that nobody learns the count, the name or the kind of a slate they may not see.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-kinds.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import {
  KIND_RULES, choiceWords, cleanChoice, kindMark, kindsOfMark, markAfter, matchesChoice, pressCardTag, pressTag, readListAddress, storedKinds, tagsOf, usefulTags, writeListAddress,
} from '../web/app/imports/api/common/slate-kinds.mjs'
import { slateBoards } from '../web/app/imports/api/common/slate-boards.mjs'
import { MARK_BATCH, createSlateKinds } from '../web/app/server/slate-kinds/core.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const collection = (docs) => { const made = createMemoryCollection('c'); for (const doc of docs) made.insertOne(doc); return made }

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (raw, query, op, sort, skip, limit) => {
  const rows = await raw.rawCollection().find(query, { sort: typeof sort === 'string' ? { [sort]: -1 } : sort }).toArray()
  return op === 'count' ? rows.length : rows.slice(skip || 0, limit ? (skip || 0) + limit : undefined)
} })
const { recipeHooks, setRecipeHooks } = await import('../web/app/server/recipes-hooks.mjs')
await import('../web/app/server/methods/slates.js')
const { db } = meteor

const board = { model: { kind: 'workshop', workshop: { lanes: [{ id: 'l1', label: 'A' }], cards: [], signals: [] } }, revision: 1 }
const note = (options = {}) => ({ options: { id: 'n1', text: 'A note', ...options } })
const slate = (over = {}) => ({ nodes: [note()], ...over, options: { name: 'Plan', isPrivate: true, ...over.options } })

test('what a slate is, from what is stored and never from its name', () => {
  assert.deepEqual(storedKinds(slate({ options: { name: 'Design poster presentation 3D course' } })), [])
  assert.deepEqual(storedKinds(slate({ nodes: [note(), note({ id: 'p', page: { name: 'Front' } })] })), ['design'])
  assert.deepEqual(storedKinds(slate({ options: { infographic: { v: 2 } } })), ['infographic'])
  assert.deepEqual(storedKinds(slate({ nodes: [note({ solidDepth: 40 })] })), ['3d'])
  assert.deepEqual(storedKinds(slate({ nodes: [note({ solidDepth: null, solidKind: '' })], options: { space3d: { v: 1, unit: null } } })), [], 'a setting put back to automatic is none')
  assert.deepEqual(storedKinds(slate({ options: { space3d: { v: 1, unit: 'mm' } } })), ['3d'])
  assert.deepEqual(storedKinds(slate({ creative: board })), ['board'])
  assert.deepEqual(storedKinds(slate({ boards: { b2: board } })), ['board'])
  assert.deepEqual(storedKinds(slate({ importedFrom: { format: 'draw.io' } })), ['import'])
  assert.deepEqual(storedKinds(slate({ creative: board, options: { learn: { compiled: true } } })), ['course'], "a course's questions are not boards of the person's")
  assert.deepEqual(storedKinds(undefined), [])
})

test('the rule for a board is the app\'s own (slate-boards.mjs)', () => {
  for (const one of [{}, { creative: board }, { creative: { model: { kind: 'map' } } }, { boards: { b2: board, b3: null } }, { boards: [] }, { creative: { model: { kind: 'workshop' } } }])
    assert.equal(storedKinds(one).includes('board'), slateBoards(one).length > 0, JSON.stringify(one))
})

test('a mark is read back, and one of other rules is none', () => {
  assert.equal(kindMark(slate({ creative: board, nodes: [note({ page: { name: 'A' } })] })), `${KIND_RULES}:design,board`)
  assert.deepEqual(kindsOfMark(`${KIND_RULES}:design,board`), ['design', 'board'])
  assert.deepEqual(kindsOfMark(`${KIND_RULES}:`), [])
  for (const none of [undefined, null, '', '0:design', 7]) assert.equal(kindsOfMark(none), null)
})

test('a save marks a slate by what it holds after it, and leaves a mark that stays', () => {
  const now = slate({ kindMark: `${KIND_RULES}:` })
  assert.equal(markAfter(now, { 'options.name': 'New' }), null)
  assert.equal(markAfter(now, { nodes: [note()] }), null)
  assert.equal(markAfter(now, { nodes: [note({ page: { name: 'A' } })] }), `${KIND_RULES}:design`)
  assert.equal(markAfter(now, { 'creative.model': board.model }), `${KIND_RULES}:board`)
  assert.equal(markAfter({ ...now, creative: board, kindMark: `${KIND_RULES}:board` }, { 'creative.model.workshop.cards': [] }), null)
  assert.equal(markAfter(slate(), { 'options.name': 'New' }), `${KIND_RULES}:`, 'a slate from before gets one with its next save')
  assert.equal(now.creative, undefined, 'nothing is written into the slate it read')
})

test('the save core writes the mark, with a new slate and with a change', async () => {
  const slates = collection([])
  const core = createSlateSaveCore({ slates, events: collection([]), now: () => 5 })
  await core.create({ row: { _id: 's1', shareId: 'a', userId: 'ana', ...slate(), kindMark: '1:course' }, actor: { userId: 'ana' }, source: 'create' })
  assert.equal((await slates.findOne({ _id: 's1' })).kindMark, `${KIND_RULES}:`, 'worked out, never taken from who sends it')
  await core.save({ slateId: 's1', actor: { userId: 'ana' }, source: 'autosave', build: () => ({ set: { nodes: [note({ page: { name: 'Front' } })] } }) })
  assert.equal((await slates.findOne({ _id: 's1' })).kindMark, `${KIND_RULES}:design`)
  const { fields } = await core.save({ slateId: 's1', actor: { userId: 'ana' }, source: 'autosave', build: () => ({ set: { nodes: [note()] } }) })
  assert.equal((await slates.findOne({ _id: 's1' })).kindMark, `${KIND_RULES}:`)
  assert.deepEqual(fields, [], 'the mark is no change of anybody\'s')
})

test('a choice: kinds together, who can open them together, and what is left out', () => {
  const design = tagsOf(['design'], { options: { isPrivate: true } })
  const both = tagsOf(['design', '3d'], { presentation: true, recipes: ['github-architecture'], options: { isPublic: true } })
  const plain = tagsOf([], { options: { isUnlisted: true } })
  assert.deepEqual(plain, ['plain', 'unlisted'])
  assert.deepEqual(both, ['design', '3d', 'presentation', 'recipe', 'recipe:github-architecture', 'public'])
  const listed = (choice) => [design, both, plain].map((tags) => matchesChoice(tags, choice))
  assert.deepEqual(listed({}), [true, true, true])
  assert.deepEqual(listed({ only: ['design', 'plain'] }), [true, true, true])
  assert.deepEqual(listed({ only: ['design', 'private'] }), [true, false, false])
  assert.deepEqual(listed({ only: ['design'], not: ['3d'] }), [true, false, false])
  assert.deepEqual(listed({ not: ['recipe'] }), [true, false, true])
  assert.deepEqual(listed({ not: ['private', 'public'] }), [false, false, true])
})

test('one press: only these, then not these, then neither; and it is said in words', () => {
  let choice = { only: [], not: [] }
  choice = pressTag(choice, 'design')
  assert.deepEqual(choice, { only: ['design'], not: [] })
  choice = pressTag(choice, 'presentation')
  assert.equal(choiceWords(choice), 'Only designs or presentations')
  choice = pressTag(choice, 'design')
  assert.deepEqual(choice, { only: ['presentation'], not: ['design'] })
  assert.equal(choiceWords({ only: ['presentation', 'private'], not: ['design', '3d', 'recipe:x'] }, (id) => ({ presentation: 'Presentations', private: 'Private', design: 'Designs', '3d': '3D', 'recipe:x': 'Living architecture: code' })[id]), 'Only presentations, private, not designs, 3D or Living architecture: code')
  assert.deepEqual(pressTag(choice, 'design'), { only: ['presentation'], not: [] })
  assert.deepEqual(pressTag({ only: ['course'], not: [] }, 'course', { twoWay: true }), { only: [], not: [] })
  assert.equal(choiceWords({ only: [], not: [] }), '')
})

test('the address keeps a choice, and says nothing it does not know', () => {
  const asked = { only: ['design', 'recipe:github-architecture'], not: ['3d'], words: 'spring sale', page: 3 }
  const search = writeListAddress('?p=key1', asked)
  assert.equal(search, '?p=key1&tags=design,recipe:github-architecture&not=3d&q=spring+sale&page=3')
  assert.deepEqual(readListAddress(search), asked)
  assert.equal(writeListAddress(search, { only: [], not: [], words: '', page: 1 }), '?p=key1')
  assert.deepEqual(readListAddress('?tags=design,<b>,$where,design&not=design,nope&page=-2'), { only: ['design'], not: [], words: '', page: 1 })
  assert.deepEqual(cleanChoice({ only: { $ne: 1 }, not: 'design' }), { only: [], not: [] })
})

test('only tags that tell slates apart are shown', () => {
  const tags = [{ id: 'plain', count: 3 }, { id: 'recipe', count: 1 }, { id: 'recipe:a', count: 1 }, { id: 'private', count: 4 }]
  assert.deepEqual(usefulTags(tags, 4).map((tag) => tag.id), ['plain', 'recipe:a'])
  assert.deepEqual(usefulTags([{ id: 'plain', count: 1 }, { id: 'private', count: 1 }], 1), [], 'a new account with one slate has no row of tags')
  assert.deepEqual(usefulTags([{ id: 'private', count: 4 }], 4, { only: ['private'], not: [] }).length, 1, 'a chosen tag stays to be taken off')
  // only course slates, which are kept apart: their tag is the only way to them
  assert.deepEqual(usefulTags([{ id: 'course', count: 24, apart: true }], 0).map((tag) => tag.id), ['course'])
  assert.deepEqual(usefulTags([], 0, { only: ['design'], not: ['recipe:x'] }), [{ id: 'design', label: 'Designs', count: 0 }, { id: 'recipe:x', label: 'A recipe', count: 0 }], 'and one with nothing left under it')
})

test('with 3D switched off on the server no list says it or filters by it, and what the slates keep stays', async () => {
  const solid = slate({ _id: 's1', shareId: 's1', userId: 'ana', nodes: [note({ solidDepth: 40 })] })
  const both = slate({ _id: 's2', shareId: 's2', userId: 'ana', nodes: [note({ solidDepth: 40, page: { w: 1 } })] })
  const slates = collection([solid, both]), presentations = collection([])
  const kinds = createSlateKinds({ slates, presentations })
  const ask = (choice) => kinds.pick({ query: { userId: 'ana' }, userId: 'ana', ...choice }).then(({ ids }) => ids.sort())
  const was = process.env.SLATEBOX_3D
  try {
    process.env.SLATEBOX_3D = '0'
    const { tags, total } = await kinds.tags({ query: { userId: 'ana' }, userId: 'ana' })
    assert.deepEqual([tags.map(({ id, count }) => `${id} ${count}`).sort(), total], [['design 1', 'plain 1', 'private 2'], 2])
    assert.deepEqual((await kinds.forCards([solid, both], 'ana')).map((one) => one.kinds.map(({ id }) => id)), [[], ['design']])
    assert.equal((await kinds.forCards([both], 'ana'))[0].kinds[0].label, 'Design', 'one card names one thing')
    // an address from before, or one somebody sent: the tag it names is not there, so it hides and shows nothing
    assert.deepEqual(readListAddress('?tags=3d,design&not=3d'), { only: ['design'], not: [], words: '', page: 1 })
    assert.deepEqual([await ask({ only: ['3d'] }), await ask({ not: ['3d'] })], [['s1', 's2'], ['s1', 's2']])
    // what is stored says it all the same: a save and a list with 3D off take nothing away
    assert.deepEqual((await slates.find({}).toArray()).map((row) => row.kindMark).sort(), [`${KIND_RULES}:3d`, `${KIND_RULES}:design,3d`])
    assert.equal(kindMark(solid), `${KIND_RULES}:3d`)
    process.env.SLATEBOX_3D = '1'
    assert.deepEqual([await ask({ only: ['3d'] }), await ask({ not: ['3d'] })], [['s1', 's2'], []])
  } finally {
    if (was === undefined) delete process.env.SLATEBOX_3D
    else process.env.SLATEBOX_3D = was
  }
})

test('a tag on a card: only that kind, the rest of the choice kept; pressed again, off', () => {
  const choice = { only: ['design', 'private'], not: ['3d'] }
  assert.deepEqual(pressCardTag(choice, 'board'), { only: ['private', 'board'], not: ['3d'] })
  assert.deepEqual(pressCardTag(choice, 'public'), { only: ['design', 'public'], not: ['3d'] })
  assert.deepEqual(pressCardTag(choice, 'design'), { only: ['private'], not: ['3d'] })
  assert.deepEqual(pressCardTag(choice, '3d'), { only: ['private', '3d'], not: [] })
})

test('the page: what is chosen is in the address, another choice lets go of what was selected, and a team list selects nothing', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/components/DisplaySlates.jsx', import.meta.url), 'utf8')
  assert.match(page, /const \[address, change\] = useListAddress\(\)/)
  assert.match(page, /useEffect\(\(\) => \{ setSlateChecks\(\[\]\); return \(\) => setSlateChecks\(\[\]\) \}, \[chosen\]\)/)
  assert.match(page, /const select = type === 'mine' && !phoneView/)
  assert.match(page, /const here = shownSlates\.map\(/, 'Select all takes the slates of the list as it is filtered, never others')
})

// ---------- the lists on the server ----------

const people = [
  { _id: 'ana', orgId: 'A', teams: [{ orgId: 'A' }], profile: { firstName: 'Ana' } },
  { _id: 'ben', orgId: 'A', teams: [{ orgId: 'A' }], profile: { firstName: 'Ben' } },
]
const put = (id, over = {}) => db.slates.insertOne({ _id: id, shareId: `share-${id}`, userId: 'ana', orgId: 'A', lastSaved: Number(id.replace(/\D/g, '')) || 1, revision: 1, ...slate(over), options: { id, name: id, isPrivate: true, ...over.options }, ...(over.userId && { userId: over.userId }) })
async function world() {
  meteor.resetDb()
  for (const person of people) await db.users.insertOne({ ...person, emails: [{ address: `${person._id}@a.example`, verified: true }] })
}
const kinds = (userId, asked) => meteor.call('slates.kinds', { userId }, asked)
const open = async (userId, asked) => { const got = await meteor.call('slates.open', { userId }, { skip: 0, limit: 12, ...asked }); return { names: got.slates.map((one) => one._id), total: got.counts.total, slates: got.slates } }
const counts = ({ tags }) => Object.fromEntries(tags.map(({ id, count }) => [id, count]))

test('My slates: the tags of the whole list, old slates marked as they are counted, courses kept apart', async () => {
  await world()
  await put('s1', { nodes: [note({ page: { name: 'A' } })] })
  await put('s2', { nodes: [note({ page: { name: 'B' } })], options: { isPrivate: false, isPublic: true } })
  await put('s3')
  await put('s4', { creative: board })
  await put('s5', { libraryOrigin: { kind: 'course' } })
  await db.slatePresentations.insertOne({ _id: 'd1', slateShareId: 'share-s3', userId: 'ana' })
  setRecipeHooks({ keptSlates: async () => [{ slateId: 's4', recipeId: 'github-architecture', label: 'Living architecture: code' }, { slateId: 'elsewhere', recipeId: 'slack-digest', label: 'Weekly digest' }] })
  const got = await kinds('ana', { type: 'mine' })
  assert.deepEqual(counts(got), { design: 2, board: 1, course: 1, 'recipe:github-architecture': 1, presentation: 1, recipe: 1, private: 3, public: 1 })
  assert.equal(got.total, 4)
  assert.equal(got.tags[0].id, 'design', 'the most used first')
  assert.deepEqual(got.tags.slice(-2).map((tag) => tag.id), ['private', 'public'], 'who can open them stands last')
  assert.equal(got.tags.find((tag) => tag.id === 'course').apart, true)
  assert.equal((await db.slates.findOne({ _id: 's1' })).kindMark, `${KIND_RULES}:design`, 'marked, though nobody opened it')
  assert.equal(JSON.stringify(got).includes('digest'), false)

  assert.deepEqual((await open('ana', { type: 'mine', courseSlates: 'hide', only: ['design'] })).names, ['s2', 's1'])
  assert.deepEqual((await open('ana', { type: 'mine', courseSlates: 'hide', not: ['design'] })).names, ['s4', 's3'], 'courses stay apart')
  assert.deepEqual((await open('ana', { type: 'mine', courseSlates: 'hide', only: ['course'] })).names, ['s5'])
  assert.deepEqual((await open('ana', { type: 'mine', courseSlates: 'hide', only: ['recipe:github-architecture'] })).names, ['s4'])
  assert.deepEqual((await open('ana', { type: 'mine', courseSlates: 'hide', only: ['design', 'public'] })).names, ['s2'])
  const all = await open('ana', { type: 'mine', courseSlates: 'hide' })
  assert.deepEqual(all.names, ['s4', 's3', 's2', 's1'])
  assert.deepEqual(all.slates.map((one) => one.kinds.map((kind) => kind.id)), [['board', 'recipe:github-architecture'], ['presentation'], ['design'], ['design']])
  assert.equal('kindMark' in all.slates[0], false, "the server's own mark stays there")
  setRecipeHooks({ keptSlates: async () => [] })
})

test('paging goes by the filtered list, over all slates', async () => {
  await world()
  for (let i = 1; i <= 60; i += 1) await put(`s${i}`, i % 2 ? { nodes: [note({ page: { name: 'A' } })] } : {})
  const second = await open('ana', { type: 'mine', only: ['design'], skip: 12, limit: 12 })
  assert.equal(second.total, 30)
  assert.deepEqual(second.names, Array.from({ length: 12 }, (_, i) => `s${35 - 2 * i}`))
  assert.deepEqual((await open('ana', { type: 'mine', only: ['design'], skip: 24, limit: 12 })).names.at(-1), 's1')
})

test('a list of many old slates is marked in steps, and says what is left', async () => {
  const slates = collection(Array.from({ length: MARK_BATCH * 3 }, (_, i) => ({ _id: `s${i}`, shareId: `h${i}`, userId: 'ana', lastSaved: i, revision: 1, ...slate() })))
  let clock = 0
  const service = createSlateKinds({ slates, presentations: collection([]), now: () => (clock += 1000) })
  const first = await service.tags({ query: { userId: 'ana' }, userId: 'ana' })
  assert.ok(first.left > 0 && first.left < MARK_BATCH * 3, `left ${first.left}`)
  assert.equal(first.total, MARK_BATCH * 3)
  let rounds = 1
  let last = first
  while (last.left && rounds < 9) { last = await service.tags({ query: { userId: 'ana' }, userId: 'ana' }); rounds += 1 }
  assert.equal(last.left, 0)
  assert.equal(last.tags.find((tag) => tag.id === 'plain').count, MARK_BATCH * 3)
})

test('a slate saved while it is being read keeps the mark of its save', async () => {
  const slates = collection([{ _id: 's1', shareId: 'h1', userId: 'ana', lastSaved: 1, revision: 1, ...slate() }])
  const write = slates.bulkWrite.bind(slates)
  slates.bulkWrite = async (...args) => { await slates.updateOne({ _id: 's1' }, { $set: { revision: 2, kindMark: `${KIND_RULES}:design` } }); return write(...args) }
  await createSlateKinds({ slates, presentations: collection([]) }).tags({ query: { userId: 'ana' }, userId: 'ana' })
  assert.equal((await slates.findOne({ _id: 's1' })).kindMark, `${KIND_RULES}:design`)
})

test('nobody learns of a slate they may not see: not its count, its kind or its recipe', async () => {
  await world()
  await put('s1', { userId: 'ben', nodes: [note({ page: { name: 'A' } })] }) // private, not shared
  await put('s2', { userId: 'ben', creative: board, options: { isPrivate: true } }) // private, shared with Ana by name
  await put('s3', { userId: 'ben', options: { isPrivate: false, isPublic: true } })
  await put('s4', { userId: 'ana', nodes: [note({ solidDepth: 3 })] })
  await db.slateAccess.insertOne({ _id: 'a1', userId: 'ana', type: 'private', orgId: 'A', endedAt: null, slateId: 's2', slateAccessPermissionId: 'READ' })
  await db.slatePresentations.insertOne({ _id: 'd1', slateShareId: 'share-s3', userId: 'ben' })
  let asked
  setRecipeHooks({ keptSlates: async (input) => { asked = input; return [{ slateId: 's1', recipeId: 'slack-digest', label: 'Weekly digest' }] } })
  const team = await kinds('ana', { type: 'team' })
  assert.deepEqual(counts(team), { board: 1, plain: 1, private: 1, public: 1 }, "no design, no recipe, and a teammate's own unpublished presentation is not told")
  assert.deepEqual(asked, { projectIds: [], userId: 'ana' })
  assert.deepEqual((await open('ana', { type: 'team', only: ['design'] })), { names: [], total: 0, slates: [] })
  assert.deepEqual((await open('ana', { type: 'team', only: ['presentation'] })).total, 0)
  assert.deepEqual((await open('ana', { type: 'team', not: ['design'] })).names, ['s3', 's2'])
  await db.slatePresentations.updateOne({ _id: 'd1' }, { $set: { isPublished: true } })
  assert.equal(counts(await kinds('ana', { type: 'team' })).presentation, 1, 'one that is published is')
  assert.deepEqual(await kinds('ana', { type: 'project', projectId: 'not-theirs' }), { tags: [], total: 0, left: 0 })
  assert.deepEqual(await kinds(null, { type: 'mine' }), { tags: [], total: 0, left: 0 })
  await assert.rejects(kinds('ana', { type: 'mine', userId: 'ben' }))
  await assert.rejects(kinds('ana', { type: 'project', projectId: { $ne: null } }))
  setRecipeHooks({ keptSlates: async () => { throw new Error('down') } })
  assert.equal(counts(await kinds('ana', { type: 'mine' }))['3d'], 1, 'recipes that cannot be asked take nothing else away')
  assert.deepEqual(await recipeHooks.keptSlates({}), [])
  setRecipeHooks({ keptSlates: async () => [] })
})

test('a script\'s list is never short of slates without saying so: still sorting after five rounds is an answer to ask again', async () => {
  await world()
  const [{ deps }, { slateKinds }] = await Promise.all([import('../web/app/server/actions/mount.js'), import('../web/app/server/slate-kinds/meteor.js')])
  for (const id of ['s1', 's2']) await put(id, { userId: 'ana', nodes: [note({ page: { name: 'A' } })] })
  const list = () => deps.listSlates({ userId: 'ana', orgId: 'A', scope: 'mine', limit: 1, sort: 'updated', only: ['design'], not: [] })
  assert.equal((await list()).length, 1, 'no more than asked for')
  const { pick } = slateKinds
  let rounds = 0
  try {
    slateKinds.pick = async (...asked) => { rounds += 1; return { ...await pick(...asked), left: rounds < 3 ? 2 : 0 } }
    assert.equal((await list()).length, 1)
    assert.equal(rounds, 3, 'asked until all are sorted')
    slateKinds.pick = async () => { rounds += 1; return { ids: ['s1'], left: 7 } }
    rounds = 0
    await assert.rejects(list(), (error) => error.status === 503 && error.code === 'still_sorting')
    assert.equal(rounds, 5)
  } finally { slateKinds.pick = pick }
})

test('which slates recipes keep: those of these projects and of this person, by the recipe\'s name in the catalog', async () => {
  const { CUSTOM_LABEL, createKeptSlates } = await import('../enterprise/server/recipes/kept-slates.mjs')
  const instances = collection([
    { _id: 'i1', recipeId: 'github-architecture', ownerId: 'ben', projectId: 'p1', slateMap: { main: 's1', again: 's1', none: null } },
    { _id: 'i2', recipeId: 'custom', ownerId: 'ana', projectId: 'p2', slateMap: { main: 's2' } },
    { _id: 'i3', recipeId: 'github-architecture', ownerId: 'cy', projectId: 'p3', slateMap: { main: 's3' } },
    { _id: 'i4', recipeId: 'not-in-the-catalog', ownerId: 'ana', projectId: 'p1', slateMap: { main: 's4' } },
    { _id: 'i5', recipeId: 'custom', ownerId: 'ana', projectId: 'p1' },
  ])
  const kept = createKeptSlates({ instances })
  const got = await kept({ projectIds: ['p1'], userId: 'ana' })
  assert.deepEqual(got.map((one) => [one.slateId, one.recipeId]), [['s1', 'github-architecture'], ['s2', 'custom']], "nobody else's, and each slate once")
  assert.ok(got[0].label && got[0].label !== 'github-architecture')
  assert.equal(got[1].label, CUSTOM_LABEL)
  assert.deepEqual(await kept({ projectIds: ['p3'] }).then((all) => all.map((one) => one.slateId)), ['s3'])
  assert.deepEqual(await kept({}), [], 'asked for nobody and nowhere: none')
})

test('the page asks for a project\'s tags with the link\'s key, and again while older slates are sorted', () => {
  const hook = readFileSync(new URL('../web/app/imports/ui/components/slates/useSlateTags.js', import.meta.url), 'utf8')
  assert.match(hook, /type === 'project' && \{ projectId, nested, \.\.\.\(linkKey && \{ linkKey \}\) \}/)
  assert.match(hook, /if \(got\?\.left && asks < MOST_ASKS\) timer\.current = setTimeout\(\(\) => once\(asks \+ 1\), AGAIN_MS\)/)
})
