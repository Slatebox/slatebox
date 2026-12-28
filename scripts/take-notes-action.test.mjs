// "Copy these to my Launch slate" (slates.notesTo, slates.takeNotes: server/actions/slate-take-notes.mjs): who may take which
// notes where, what goes along, and that an open canvas is told of them exactly as they were stored.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createBudgetWorkshop } from 'slateboxjs/workshops/model'
import { putBackPackages } from '../web/app/imports/api/client/drawPutBack.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { find, letEditDirectly, person, world } from './import-undo-world.mjs'

const note = (id, x, y, more = {}, lines = []) => ({ options: { id, x, y, width: 120, height: 80, text: id.toUpperCase(), backgroundColor: '#ffe08a', ...more }, relationships: { associations: lines } })
const line = (id, parentId, childId, more = {}) => ({ id, parentId, childId, lineColor: '#123456', ...more })
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#ff0000"/></svg>'

function two(t, change = () => {}) {
  const w = world(t)
  const from = w.slate('demo'), to = structuredClone(from)
  Object.assign(to, { _id: `${from._id}-to`, shareId: 'launch', revision: 7, options: { ...to.options, id: `${from._id}-to`, name: 'Launch' }, nodes: [note('there', 1000, 300)] })
  from.nodes = [
    note('a', 10, 20, { groupId: 'team', solidDepth: 30, solidKind: 'add', createdByName: 'Ada', votes: 3 }, [line('ab', 'a', 'b', { label: 'then' }), line('ax', 'a', 'x')]),
    note('b', 210, 20, { groupId: 'team', svgContent: SVG }), note('x', 410, 20), note('c', 10, 220, { isComment: true }), note('h', 10, 420, { hidden: true }),
  ]
  w.slates.push(to)
  change({ w, from, to })
  w.deps.publishedPresentation = async () => null
  w.deps.loadUser = async (id) => ({ _id: id })
  let made = 0
  w.deps.newId = () => `made-${++made}`
  w.deps.listSlates = async ({ userId, scope, q }) => (scope === 'mine' ? ['demo', 'launch', 'later'].map((id) => w.slate(id)).filter((slate) => slate?.userId === userId && (!q || slate.options.name.toLowerCase().includes(q.toLowerCase()))) : [])
  const take = (noteIds, input = {}, who = person) => w.registry.run(who, 'slates.takeNotes', { shareId: 'demo', noteIds, to: 'launch', ...input })
  return { w, take, there: () => w.slate('launch').nodes, find: (id) => find(w, id) }
}

test('the notes arrive as they are, with the line between them, in names of their own, right of what is there', async (t) => {
  const { take, there, w } = two(t)
  const { body } = await take(['a', 'b'])
  assert.deepEqual([body.shareId, body.name, body.count, body.said], ['launch', 'Launch', 2, ''])
  const [first, a, b, ...more] = there()
  assert.equal(first.options.id, 'there')
  assert.equal(more.length, 0)
  assert.deepEqual([a.options.text, b.options.text, a.options.solidDepth, a.options.backgroundColor], ['A', 'B', 30, '#ffe08a'])
  assert.match(b.options.svgContent, /<circle/)
  assert.ok(a.options.x >= 1120 && b.options.x - a.options.x === 200 && a.options.y === b.options.y)
  assert.ok(![a, b].some(({ options }) => ['a', 'b'].includes(options.id)))
  assert.ok(a.options.groupId && a.options.groupId === b.options.groupId && a.options.groupId !== 'team')
  assert.deepEqual(['createdByName', 'votes'].filter((key) => key in a.options), [])
  const [joined, ...others] = a.relationships.associations
  assert.equal(others.length, 0, 'a line to a note that stayed behind stays too')
  assert.deepEqual([joined.parentId, joined.childId, joined.label, joined.lineColor], [a.options.id, b.options.id, 'then', '#123456'])
  // the slate they are from is as it was
  assert.equal(w.slate('demo').nodes.length, 5)
})

test('an open canvas is told of them as they were stored, and who only reads gets a plan that draws them', async (t) => {
  const { take, there, w } = two(t)
  await take(['a', 'b'])
  const runs = w.runRows.docs(), stored = there().slice(1)
  assert.equal(runs.length, 1)
  assert.equal(runs[0].slateShareId, 'launch')
  const { notes, then } = putBackPackages(runs[0].putBack)
  assert.deepEqual(notes.map(({ data }) => data.nodeOptions), stored.map(({ options }) => options))
  assert.equal(then.filter(({ type }) => type === 'addRelationship').length, 1)
  assert.ok(runs[0].plan.operations.some(({ kind }) => kind === 'add_nodes'))
})

test('comments and hidden notes stay behind', async (t) => {
  const { take, there } = two(t)
  await take(['a', 'c', 'h'])
  assert.deepEqual(there().slice(1).map(({ options }) => options.text), ['A'])
  assert.equal(there()[1].options.groupId, undefined, 'one of a group alone is in none')
  await assert.rejects(take(['c']), { status: 400, code: 'nothing_to_copy' })
  await assert.rejects(take(['gone']), { status: 400, code: 'nothing_to_copy', message: /not on the slate any more/ })
})

test('from a slate one may copy, to a slate one may edit, and nothing else', async (t) => {
  const { take, there, w } = two(t)
  const eve = { ...person, userId: 'eve' }
  const rights = {}
  w.deps.resolveSlateForUser = async (shareId, userId) => { const slate = w.slate(shareId), can = rights[`${userId} ${shareId}`] ?? (slate?.userId === userId ? 'edit' : ''); return slate && { slate, canRead: Boolean(can), canEdit: can === 'edit' } }
  await assert.rejects(take(['a'], {}, eve), { status: 404 })
  rights['eve demo'] = 'read'; rights['eve launch'] = 'edit'
  await assert.rejects(take(['a'], {}, eve), { status: 404 }, 'a private slate somebody may only view is not copied')
  w.slate('demo').options.isPublic = true
  await take(['a'], {}, eve)
  w.slate('demo').options.allowCopy = false
  await assert.rejects(take(['a'], {}, eve), { status: 403 })
  w.slate('demo').options.allowCopy = true
  rights['eve launch'] = 'read'
  await assert.rejects(take(['a'], {}, eve), { status: 404 }, 'never onto a slate one may only view')
  await assert.rejects(take(['a'], { to: 'demo' }), { status: 400 })
  assert.equal(there().length, 2)
})

test('a card of a board arrives as a plain note, and that is said', async (t) => {
  const { take, there, w } = two(t, ({ from }) => { from.creative = { revision: 0, model: { kind: 'workshop', version: 1, workshop: createBudgetWorkshop() } } })
  const card = slatePreview(w.slate('demo')).nodes.find(({ options }) => /card/.test(options.id) && options.text)
  const { body } = await take([card.options.id])
  assert.match(body.said, /arrived as a plain note, without the board's rules/)
  assert.deepEqual(there().slice(1).map(({ options }) => options.text), [card.options.text])
  assert.equal(w.slate('launch').creative, undefined)
})

test('the slates a name may mean: the one of that name first, never the one they are on', async (t) => {
  const { w } = two(t, ({ w: world_, to }) => world_.slates.push({ ...structuredClone(to), _id: 'l2', shareId: 'later', options: { ...to.options, id: 'l2', name: 'Launch in May' } }))
  const names = async (name) => (await w.registry.run(person, 'slates.notesTo', { shareId: 'demo', ...(name && { name }) })).body.slates.map((one) => one.name)
  assert.deepEqual(await names('launch'), ['Launch', 'Launch in May'])
  assert.deepEqual(await names('Launch in May'), ['Launch in May'])
  assert.deepEqual(await names('nothing like it'), [])
  assert.ok(!(await names()).includes(w.slate('demo').options.name))
})

test('a design goes whole: its parts are on the copy of the page', async (t) => {
  const { take, there } = two(t, ({ from }) => { from.nodes.push(note('page', 800, 0, { page: { w: 400, h: 300, unit: 'px' }, pageName: 'Cover', width: 400, height: 300 }), note('title', 820, 20, { pageId: 'page' })) })
  await take(['page', 'title'])
  const [page, title] = there().slice(1).map(({ options }) => options)
  assert.deepEqual([page.pageName, title.pageId], ['Cover', page.id])
})

test('an agent\'s copy is a suggestion, and saved and undoable where a person lets it edit directly', async (t) => {
  const { take, there, w } = two(t)
  w.deps.authorizeTokenForSlate = async (token, shareId) => ({ slate: w.slate(shareId), authorized: w.slate(shareId)?.userId === token.userId })
  const agent = await w.principalFor(['slates:read', 'slates:write'])
  const suggested = await take(['a', 'b'], {}, agent)
  assert.equal(suggested.body.outcome, 'suggested')
  assert.equal(there().length, 1, 'nothing is on the slate before a person keeps it')
  // (paused on the slate they would go to: nothing at all)
  await w.registry.run(person, 'agents.control', { shareId: 'launch', paused: true })
  await assert.rejects(take(['a'], {}, agent), { status: 423, code: 'agents_paused' })
  await w.registry.run(person, 'agents.control', { shareId: 'launch', paused: false })
  await letEditDirectly(w, agent, 'launch')
  const saved = await take(['a', 'b'], {}, agent)
  assert.equal(saved.body.outcome, 'saved')
  assert.deepEqual(there().slice(1).map(({ options }) => options.text), ['A', 'B'])
  assert.equal('solidDepth' in there()[1].options, false, '3D is off on this server')
  await w.registry.run(agent, 'slates.undo', { shareId: 'launch' })
  assert.deepEqual(there().map(({ options }) => options.id), ['there'])
  const was = process.env.SLATEBOX_3D
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was })
  process.env.SLATEBOX_3D = '1'
  await take(['a'], {}, agent)
  assert.equal(there()[1].options.solidDepth, 30)
})

test('what is said for it, and what is not', () => {
  const to = (text) => { const found = matchChatIntent(text, { shareId: 's' }); return found?.card === 'copy-notes' ? found.args.name : null }
  for (const [text, name] of [
    ['copy these three to my Launch slate', 'Launch'], ['Please copy these to the "Launch plan" slate', 'Launch plan'], ['copy the selected notes onto my Launch slate.', 'Launch'],
    ['paste these notes into the slate called Q1 goals', 'Q1 goals'], ['can you copy both of these over to our Roadmap 2027 slate?', 'Roadmap 2027'], ['copy my selection to another slate', ''], ['copy what I selected to one of my other slates', ''],
  ]) assert.equal(to(text), name, text)
  for (const text of [
    'copy this slate to my team', 'make a copy of this slate', 'copy the link to this slate', 'copy these to Google Drive', 'copy these to a new slate', 'copy these onto this slate', 'move these to my Launch slate', 'add a note about my Launch slate', 'copy these three',
  ]) assert.equal(to(text), null, text)
  assert.equal(matchChatIntent('copy these to my Launch slate', { shareId: null })?.card === 'copy-notes', false)
})
