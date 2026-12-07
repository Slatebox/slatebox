// Library items in a project (Learn U1, 2026-12-03): projects.items.add copies a slate, an infographic, a
// smart component or a presentation from the shared library into a project or one of its folders, as a new slate
// that keeps libraryRef { itemId, kind, rev }; the library item itself never changes. Only an editor of the project
// adds; a viewer or commenter is refused, someone with no role is told it is not there. projects.items.list lists
// what a project holds by kind. Both are actions, so MCP, the API and exec carry them.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { checkPlacement } from '../web/app/server/projects/place.mjs'
import { snapshotSlate } from '../web/app/server/library/snapshot.mjs'
import { copyDocument } from '../web/app/server/actions/slate-copy.mjs'
import { addedWords, canAddToProject, pickLibraryItem, pickProject, projectItemKind, readAddToProjectRequest } from '../web/app/imports/api/common/project-items.mjs'
import { projectWorld } from './project-test-stores.mjs'
import { makeLibrary } from './library-test-stores.mjs'

const generated = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))

const RECORD = { v: 1, kind: 'timeline', plan: { title: 'AI, 2010 to 2026', sections: [{ kind: 'timeline', data: { points: [{ label: '2012', text: 'AlexNet' }] } }] }, styleId: 'clean' }
const DECK = { name: 'AI moments', presentationData: { slides: [{ id: 's1' }, { id: 's2' }] }, style: { look: 'bold' } }

function published(id, kind, content, { title = id, authorId = 'ben' } = {}) {
  return {
    item: { _id: id, slug: id, kind, origin: 'user', status: 'published', publishedVersion: 1, versionCount: 1, title, summary: `${title}, in one line`, authorId, authorName: 'Ben', counts: {}, popularity: 0 },
    version: { _id: `${id}:1`, itemId: id, n: 1, meta: { title }, content, createdAt: new Date('2026-11-20T00:00:00Z') },
  }
}

async function world() {
  const w = projectWorld()
  const saved = []
  const saveCore = {
    async create({ row, actor, source }) {
      saved.push({ shareId: row.shareId, actor, source })
      await w.slates.insertOne({ ...row, revision: 1 })
      return { created: true, revision: 1 }
    },
  }
  const lib = makeLibrary({ slates: w.slates, saveCore, users: { ana: { orgId: 't1', name: 'Ana' }, ben: { orgId: 't1', name: 'Ben' }, cy: { orgId: 't1' }, eve: { orgId: 't2' } } })
  await lib.ready
  const fixtures = [
    published('roadmap', 'slate', { kind: 'slate', slate: { options: { name: 'Roadmap', description: 'Where we go' }, nodes: [{ options: { id: 'n1', text: 'Now' } }] } }, { title: 'Roadmap' }),
    published('ai-deck', 'presentation', { kind: 'presentation', slate: { options: { name: 'AI moments' }, nodes: [{ options: { id: 'n2', text: '2012' } }] }, deck: DECK }, { title: 'AI moments' }),
    published('ai-timeline', 'presentation', { kind: 'presentation', slate: { options: { name: 'AI timeline', infographic: RECORD }, nodes: [{ options: { id: 'n3', text: 'AlexNet' } }] }, deck: DECK }, { title: 'AI timeline' }),
  ]
  for (const { item, version } of fixtures) {
    await lib.items.insertOne(item)
    await lib.versions.insertOne(version)
  }
  const deps = {
    projects: w.core,
    library: lib.library,
    appOrigin: () => 'https://app.example',
    loadUser: (userId) => w.users.findOne({ _id: userId }),
    placeSlate: (user, projectId, options) => checkPlacement({ access: w.access }, user, projectId, options),
  }
  const built = createAppRegistry({ deps })
  const run = async (...args) => (await built.run(...args)).body
  const token = (userId, scopes = ['projects:read', 'projects:write', 'projects:share']) => ({ kind: 'agent', userId, tokenId: `tok-${userId}`, tokenName: 't', scopes })
  const drive = await run(token('ana'), 'projects.create', { name: 'AI curriculum' })
  return { w, lib, run, token, drive, saved }
}

const itemState = async (lib, id) => {
  const item = await lib.items.findOne({ $or: [{ _id: id }, { slug: id }] })
  delete item.counts
  delete item.popularity
  return { item, versions: await lib.versions.find({ itemId: item._id }).toArray() }
}

test('each kind is copied into the project with projectId and libraryRef set, and the library item is unchanged', async () => {
  const { w, lib, run, token, drive, saved } = await world()
  const cases = [
    ['retro', 'component'],
    ['roadmap', 'slate'],
    ['ai-deck', 'presentation'],
    // an infographic is a slate (§12): a presentation item made from one is a presentation
    ['ai-timeline', 'presentation'],
  ]
  for (const [itemId, kind] of cases) {
    const before = await itemState(lib, itemId)
    const made = await run(token('ana'), 'projects.items.add', { projectId: drive.projectId, itemId })
    assert.equal(made.kind, kind, itemId)
    assert.equal(made.projectId, drive.projectId)
    assert.equal(made.url, `https://app.example/canvas/${made.shareId}`)
    const row = await w.slates.findOne({ shareId: made.shareId })
    assert.equal(row.projectId, drive.projectId, itemId)
    assert.equal(row.userId, 'ana')
    assert.equal(row.orgId, 't1', 'a slate in a project is the project\'s team\'s')
    assert.deepEqual(row.libraryRef, { itemId: before.item._id, kind, rev: made.version }, itemId)
    assert.equal(row.libraryOrigin.itemId, before.item._id, 'the credit every fork keeps')
    assert.equal(row.options.isPrivate, true)
    assert.equal(projectItemKind(row), kind)
    assert.deepEqual(await itemState(lib, itemId), before, `${itemId}: the library item and its versions are unchanged`)
  }
  assert.ok(saved.every((entry) => entry.source === 'library'), 'every copy goes through the save core')
  // the component is a slate holding its board
  const board = await w.slates.findOne({ 'libraryRef.kind': 'component' })
  assert.equal(board.creative.model.kind, 'workshop')
  assert.equal(board.creative.model.workshop.title, board.options.name)
  assert.ok(board.options.workshopOrigin, 'the board has its place on the slate')
  // the infographic deck keeps its provenance and its deck; the presentation keeps its deck
  const infographic = await w.slates.findOne({ 'libraryRef.itemId': 'ai-timeline' })
  assert.deepEqual(infographic.options.infographic, RECORD)
  const presentation = await w.slates.findOne({ 'libraryRef.itemId': 'ai-deck' })
  assert.deepEqual(lib.decks.map((d) => d.shareId).sort(), [infographic.shareId, presentation.shareId].sort())
  for (const copied of lib.decks) {
    assert.deepEqual(copied.deck.presentationData, DECK.presentationData)
    assert.equal(copied.deck.isPublic, false)
    assert.equal(copied.deck.libraryCopy, true)
  }
  // a use is counted once, the item is not otherwise touched
  assert.equal((await lib.items.findOne({ _id: 'roadmap' })).counts.copies, 1)
  assert.equal((await lib.items.findOne({ slug: 'retro' })).counts.adds, 1)
})

test('a folder of the project takes it; a folder of another project does not; a preview makes nothing', async () => {
  const { w, run, token, drive } = await world()
  const folder = await run(token('ana'), 'projects.create', { name: 'Module 1', parentId: drive.projectId })
  const made = await run(token('ana'), 'projects.items.add', { projectId: drive.projectId, folderId: folder.projectId, itemId: 'roadmap', name: 'Week 1 roadmap' })
  const row = await w.slates.findOne({ shareId: made.shareId })
  assert.deepEqual([row.projectId, row.options.name, made.name], [folder.projectId, 'Week 1 roadmap', 'Week 1 roadmap'])
  const other = await run(token('ana'), 'projects.create', { name: 'Elsewhere' })
  await assert.rejects(run(token('ana'), 'projects.items.add', { projectId: drive.projectId, folderId: other.projectId, itemId: 'roadmap' }), { status: 404 })
  const count = (await w.slates.find({}).toArray()).length
  const preview = await run(token('ana'), 'projects.items.add', { projectId: drive.projectId, itemId: 'ai-timeline', mode: 'preview' })
  assert.deepEqual([preview.shareId, preview.kind, preview.name], [null, 'presentation', 'AI timeline'])
  assert.equal((await w.slates.find({}).toArray()).length, count, 'a preview adds nothing')
  await assert.rejects(run(token('ana'), 'projects.items.add', { projectId: drive.projectId, itemId: 'no-such-item' }), { status: 404 })
})

test('only an editor adds: a viewer and a commenter are refused, someone with no role is told it is not there', async () => {
  const { w, run, token, drive } = await world()
  await run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'ben', role: 'editor' })
  await run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'cy', role: 'viewer' })
  await run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'dee', role: 'commenter' })
  const made = await run(token('ben'), 'projects.items.add', { projectId: drive.projectId, itemId: 'retro' })
  assert.equal((await w.slates.findOne({ shareId: made.shareId })).userId, 'ben')
  const before = (await w.slates.find({}).toArray()).length
  await assert.rejects(run(token('cy'), 'projects.items.add', { projectId: drive.projectId, itemId: 'retro' }), { status: 403, code: 'forbidden' })
  await assert.rejects(run(token('cy'), 'projects.items.add', { projectId: drive.projectId, itemId: 'retro', mode: 'preview' }), { status: 403, code: 'forbidden' })
  await assert.rejects(run(token('dee'), 'projects.items.add', { projectId: drive.projectId, itemId: 'roadmap' }), { status: 403, code: 'forbidden' })
  await assert.rejects(run(token('eve'), 'projects.items.add', { projectId: drive.projectId, itemId: 'roadmap' }), { status: 404 })
  assert.equal((await w.slates.find({}).toArray()).length, before, 'nothing was added by a refused call')
  // a token without projects:write never reaches it
  await assert.rejects(run(token('ana', ['projects:read']), 'projects.items.add', { projectId: drive.projectId, itemId: 'retro' }), { status: 403, code: 'insufficient_scope' })
})

test('projects.items.list lists what a project holds by kind, for anyone with a role in it', async () => {
  const { w, run, token, drive } = await world()
  for (const itemId of ['retro', 'roadmap', 'ai-deck', 'ai-timeline']) await run(token('ana'), 'projects.items.add', { projectId: drive.projectId, itemId })
  await w.slate('plain', 'ana', drive.projectId)
  const all = await run(token('ana'), 'projects.items.list', { projectId: drive.projectId })
  assert.deepEqual(all.items.map((i) => i.kind).sort(), ['component', 'presentation', 'presentation', 'slate', 'slate'])
  const plain = all.items.find((i) => i.shareId === 's-plain')
  assert.equal(plain.libraryRef, undefined)
  const decks = await run(token('ana'), 'projects.items.list', { projectId: drive.projectId, kind: 'presentation' })
  assert.equal(decks.items.length, 2)
  const timeline = { items: decks.items.filter((i) => i.libraryRef?.itemId === 'ai-timeline') }
  assert.deepEqual(timeline.items[0].libraryRef, { itemId: 'ai-timeline', kind: 'presentation', rev: 1 })
  await assert.rejects(run(token('ana'), 'projects.items.list', { projectId: drive.projectId, kind: 'infographic' }), { status: 400 })
  assert.equal(timeline.items[0].owner, 'you')
  await run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'cy', role: 'viewer' })
  const seen = await run(token('cy'), 'projects.items.list', { projectId: drive.projectId, kind: 'component' })
  assert.deepEqual(seen.items.map((i) => [i.kind, i.owner]), [['component', 'someone']])
  await assert.rejects(run(token('eve'), 'projects.items.list', { projectId: drive.projectId }), { status: 404 })
  await assert.rejects(run(token('ana'), 'projects.items.list', { projectId: drive.projectId, kind: 'recipe' }), { status: 400 })
})

test('libraryRef stays on the author\'s copy: it never reaches a library version made from it', () => {
  const slate = { _id: 'x', shareId: 'sx', userId: 'ana', projectId: 'p1', libraryRef: { itemId: 'roadmap', kind: 'slate', rev: 1 }, options: { name: 'Mine' }, nodes: [] }
  assert.equal(snapshotSlate(slate).libraryRef, undefined)
  assert.equal(snapshotSlate(slate).projectId, undefined)
  // a copy of a project slate made elsewhere keeps what it is
  const copy = copyDocument(slate, { id: 'y', shareId: 'sy', user: { _id: 'ben' }, now: 1 })
  assert.deepEqual(copy.libraryRef, slate.libraryRef)
  assert.equal(copy.projectId, undefined)
})

test('the kind words and the kinds a project takes', () => {
  assert.equal(projectItemKind({ options: { name: 'x' } }), 'slate')
  assert.equal(projectItemKind({ options: { infographic: RECORD } }), 'slate', 'an infographic is a slate')
  assert.equal(projectItemKind({ libraryOrigin: { kind: 'component' } }), 'component')
  assert.equal(projectItemKind({ libraryRef: { kind: 'presentation' }, options: { infographic: RECORD } }), 'presentation')
  assert.deepEqual(['component', 'slate', 'presentation', 'recipe', 'integration'].map(canAddToProject), [true, true, true, false, false])
  assert.equal(addedWords({ name: 'Retro', projectName: 'AI curriculum' }), '“Retro” is in AI curriculum.')
})

test('the contract, the exec client and the MCP package carry both actions', () => {
  const contract = generated('../web/app/server/actions/generated/contract.json')
  const add = contract.actions.find((a) => a.id === 'projects.items.add')
  assert.equal(add.tool.name, 'add_library_item_to_project')
  assert.deepEqual(add.principals, ['person', 'agent'])
  assert.equal(contract.actions.find((a) => a.id === 'projects.items.list').tool.name, 'list_project_items')
  for (const path of ['../web/app/server/actions/generated/client.json', '../packages/slatebox-mcp/generated/client.json']) {
    const names = generated(path).methods.map((m) => m.name)
    assert.ok(names.includes('projects.items.add') && names.includes('projects.items.list'), path)
  }
  const registry = createAppRegistry()
  assert.equal(registry.get('projects.items.add').confirm, false, 'a copy of a library item widens no one\'s access')
  assert.deepEqual(registry.get('projects.items.add').modes, ['save', 'preview'])
})

test('chat: "add X to project Y" names an item and a project; the slate itself and look-alikes are left alone', () => {
  assert.deepEqual(readAddToProjectRequest('Add the retro to project Launch'), { item: 'retro', project: 'Launch' })
  assert.deepEqual(readAddToProjectRequest('put “AI timeline” into the AI curriculum project.'), { item: 'AI timeline', project: 'AI curriculum' })
  assert.deepEqual(readAddToProjectRequest('copy Roadmap from the library to my project Course'), { item: 'Roadmap', project: 'Course' })
  for (const words of ['Add this to project Launch', 'add it to the Launch project', 'Draw a flowchart of our signup', 'Add 5 notes about risks', '']) {
    assert.equal(readAddToProjectRequest(words), null, words)
  }
  const projects = [{ _id: 'p1', name: 'AI curriculum' }, { _id: 'p2', name: 'Launch' }, { _id: 'p3', name: 'Launch review' }]
  assert.equal(pickProject(projects, 'ai curriculum')._id, 'p1')
  assert.equal(pickProject(projects, 'Launch')._id, 'p2', 'an exact name wins over one that starts with it')
  assert.equal(pickProject(projects, 'AI')._id, 'p1')
  assert.equal(pickProject(projects, 'plan'), null)
  const items = [{ id: 'a', kind: 'recipe', title: 'Retro digest' }, { id: 'b', kind: 'component', title: 'Retro', slug: 'retro' }, { id: 'c', kind: 'slate', title: 'Roadmap' }]
  assert.equal(pickLibraryItem(items, 'the retro').id, 'b')
  assert.equal(pickLibraryItem(items, 'roadmap').id, 'c')
  assert.equal(pickLibraryItem(items, 'a risk column'), null, 'nothing close: answered as usual')
  assert.equal(pickLibraryItem([{ id: 'a', kind: 'recipe', title: 'Retro' }], 'retro'), null, 'a recipe is not copied into a project')
})

test('an item shared with a team only goes into that team\'s projects', async () => {
  const { w, lib, run, token, drive } = await world()
  // Ben's board, shared with team t1 (never reviewed): Ana is in t1, Eve in t2
  const shared = published('team-board', 'slate', { kind: 'slate', slate: { options: { name: 'Team board' }, nodes: [] } }, { title: 'Team board' })
  await lib.items.insertOne({ ...shared.item, status: 'draft', publishedVersion: undefined, team: { orgId: 't1', version: 1 } })
  await lib.versions.insertOne(shared.version)
  const made = await run(token('ana'), 'projects.items.add', { projectId: drive.projectId, itemId: 'team-board' })
  assert.equal((await w.slates.findOne({ shareId: made.shareId })).libraryRef.itemId, 'team-board')
  // a project of Fay's (no team), shared with Ana as an editor: not the item's team
  const fays = await run(token('fay'), 'projects.create', { name: 'Fay\'s' })
  await run(token('fay'), 'projects.share', { projectId: fays.projectId, userId: 'ana', role: 'editor' })
  await assert.rejects(run(token('ana'), 'projects.items.add', { projectId: fays.projectId, itemId: 'team-board' }), { status: 403, code: 'team_only' })
  // someone outside the team does not see it at all
  const eves = await run(token('eve'), 'projects.create', { name: 'Eve\'s' })
  await assert.rejects(run(token('eve'), 'projects.items.add', { projectId: eves.projectId, itemId: 'team-board' }), { status: 404 })
})
