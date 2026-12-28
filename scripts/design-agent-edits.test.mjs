// What an outside agent does to a slate with designs, drawings, pictures and photos lands like any edit of its own: a
// suggestion a person keeps, or its own undoable edit where a person lets it edit, and nothing at all while the slate's agents
// are paused. Every method that writes is walked, so a new one is put in a list here, and run, before this passes again.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { readArt } from 'slateboxjs/art'
import { createSuggestionStore } from '../web/app/server/agents/suggestions.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { uploadKey } from '../web/app/server/common/upload-keys.mjs'
import { createPhotoLinks, PHOTO_LINK_LIMITS } from '../web/app/server/photos/links.mjs'
import { cleanPhoto } from '../web/app/server/common/photo-clean.mjs'
import { makeExecWorld, memoryCollection } from './exec-test-world.mjs'
import { memoryMongo } from './memory-mongo.mjs'
import { memoryStores } from './photo-link-stores.mjs'
import { picturesOn } from './pictures-on.mjs'

const FILES = 'https://files.slatebox.test'
const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const jpeg = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#36c' } }).jpeg().toBuffer()
const svg = readFileSync(new URL('./fixtures/design-art/object-pancakes.svg', import.meta.url), 'utf8')
const LOOK = { v: 1, name: 'Fair', tokens: { accent: '#ffc229', ink: '#1c2458', accent2: '#cf2a1b', soft: '#2f9a57', paper: '#fff4da', headFont: 'Fraunces' } }
const pancakes = { candidateId: 'c1', ...readArt(svg, { describe: 'pancakes', kind: 'object', colors: Object.entries(LOOK.tokens).slice(0, 5).map(([name, hex]) => ({ name, hex })) }).art }
const PERSON = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }

// What the studio's parts write on a slate: what an agent sends, given the world it is sent in.
const LANDS = {
  'designs.start': () => ({ kind: 'poster', words: 'Bake sale Saturday' }),
  'designs.resize': () => ({ sizes: ['post'], pageId: 'sale' }),
  'drawings.place': () => ({ candidateId: 'c1' }),
  'drawings.recolor': () => ({ colors: { accent: '#0a7d6c' } }),
  'shapes.apply': () => ({ ids: ['second'], shape: 'ellipse' }),
  'slates.addPhoto': () => ({ photo: jpeg.toString('base64') }),
  'slates.addPicture': () => ({ pictureId: 'met:1' }),
  'photoLinks.place': (w) => ({ photoIds: [w.waiting()[0]] }),
}
// What they do beside a slate, in its name: no note changes, and it waits for the pause to end all the same.
const BESIDE = {
  'photoLinks.start': () => ({}),
  'photoLinks.stop': () => ({}),
  'photoLinks.remove': (w) => ({ photoIds: [w.waiting()[0]] }),
}
// Draws for the agent and answers with the drawing: it only reads the slate it is given.
const READS_THE_SLATE = ['drawings.create']
// Everything else that names a slate and takes an agent. None of it is part of the design studio, and each has rules and tests
// of its own (slates.applyOperations: scripts/agent-suggestions.test.mjs). A new method that writes a design, a drawing, a
// picture or a photo belongs in LANDS or BESIDE, never here.
const OTHERS = `slates.applyOperations slates.issueInvite slates.revokeInvite links.share invites.protect invites.email slates.updateSettings slates.copy slates.takeNotes
  slates.importMermaid security.set security.draw slates.importDiagram classroom.post presence.plan presence.step slates.undo slates.redo versions.restore
  presentations.create presentations.createForSlate presentations.setStyle presentations.setSound presentations.setLift presentations.coach.keep presentations.notes.set presentations.live.start
  presentations.live.move presentations.live.end slates.delete trash.restore trash.purge comments.add comments.resolve comments.remove agentTasks.create
  agentTasks.update suggestions.decide slates.addMedia library.saveDraft library.submit smartComponents.refine infographics.plan infographics.create
  infographics.update infographics.hero infographics.export infographics.facts.update infographics.relayout projects.moveSlate projects.organize.moveSlates
  team.fromSlate votes.start votes.cast votes.reveal votes.clear timer.set votes.summarize ideas.start ideas.add ideas.reveal ideas.clear ideas.cluster
  brand.apply signoffs.request evidence.request walkthroughs.delete learn.startAttempt learn.answer learn.submit learn.setKey learn.setCourse
  learn.updatePath learn.build.propose courses.resources.add courses.fromSlate trail.get trail.setParent rooms.open rooms.ask rooms.removeAsk`.split(/\s+/)

async function world(t) {
  const was = process.env.SLATEBOX_DESIGN
  process.env.SLATEBOX_DESIGN = '1'
  const off = picturesOn()
  const w = makeExecWorld()
  t.after(() => { off(); if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was; return w.close() })
  let n = 0
  const touched = [] // every file stored, picture fetched, drawing read or kept
  const store = async ({ userId, ext = 'jpg' }) => { const key = uploadKey(String(userId).padEnd(17, 'x'), `R${String(n += 1).padStart(16, '0')}`, ext); touched.push('stored'); return { key, url: `${FILES}/${key}` } }
  const edits = memoryMongo()
  const { rows, stores } = memoryStores()
  const links = createPhotoLinks({ ...stores, files: { clean: cleanPhoto, store, remove: async () => { touched.push('removed') }, letGo: async () => {} }, token: () => `token${String(n += 1).padStart(27, '0')}`, id: () => `photo${n += 1}`,
    keyed: async (text) => Buffer.from(text).toString('base64url'), mayEdit: async () => true, limits: PHOTO_LINK_LIMITS })
  const credit = { title: 'Pancakes', source: 'The Met', license: 'CC0 1.0', sourceUrl: 'https://www.metmuseum.org/art/collection/search/1', id: 'met:1' }
  Object.assign(w.deps, {
    suggestions: createSuggestionStore({ collection: memoryCollection(), controls: memoryCollection(), identify: w.presence.identify, applyPlan: async () => { throw new Error('keep passes its own save') }, findName: async () => 'Ada', newId: () => `s${n += 1}` }),
    agentOptions: { editDirectly: () => true },
    resolveSlateForUser: async (shareId, userId) => { const slate = w.slate(shareId); return slate ? { slate, canRead: true, canEdit: slate.userId === userId } : null },
    appOrigin: () => 'https://slatebox.test',
    loadUser: async (userId) => ({ _id: userId, orgId: null }),
    shapes: { drawing: async () => { touched.push('read'); return pancakes }, keepDrawing: async () => { touched.push('kept'); return { id: 'lib:x' } }, resolve: async (_, shape) => ({ builtin: shape }), library: { used: async () => {} } },
    photos: { clean: (bytes) => cleanPhoto(bytes), store, remove: async () => {}, limit: { take: () => { touched.push('counted'); return true } } },
    photoAllowed: (url) => typeof url === 'string' && url.startsWith(`${FILES}/`),
    pictures: { search: async () => ({ items: [], more: false }), take: async (principal) => ({ ...(await store({ userId: principal.userId })), width: 900, height: 600, credit }), remove: async () => {} },
    photoLinks: links,
    // what slates.undo reads: every edit saved, newest first
    operationRuns: {
      findOneAsync: async (selector, { sort = {} } = {}) => (await edits.find(selector).toArray()).sort((a, b) => Object.entries(sort).reduce((order, [key, way]) => order || Math.sign((a[key] ?? -Infinity) - (b[key] ?? -Infinity)) * way || 0, 0))[0] ?? null,
      insertAsync: (row) => edits.insertOne({ _id: `run-${edits.docs().length}`, ...row }),
      updateAsync: (selector, update) => edits.updateOne(selector, update),
    },
  })
  const registry = createAppRegistry({ deps: w.deps, photoLinks: true, idempotency: w.idempotency })
  const slate = w.slate('demo')
  slate.nodes.push({ options: { id: 'cakes', xPos: 700, yPos: 100, width: 300, height: 200, shape: 'rectangle', text: '', svgContent: pancakes.svg, artwork: { drawing: { title: 'Pancakes' }, tokens: pancakes.tokens } }, relationships: { associations: [] } })
  // a page of a design, for its other sizes
  slate.nodes.push({ options: { id: 'sale', sbRole: 'background', xPos: 3000, yPos: 0, width: 480, height: 672, shape: 'rectangle', text: '', backgroundColor: '#ffffff', pageName: 'Flyer', page: { v: 1, unit: 'in', w: 5, h: 7 } }, relationships: { associations: [] } },
    { options: { id: 'sale-title', pageId: 'sale', partName: 'Title', xPos: 3040, yPos: 80, width: 400, height: 90, shape: 'rectangle', text: 'Bake sale', fontSize: 60, backgroundColor: 'transparent', foregroundColor: '#111111' }, relationships: { associations: [] } })
  const link = await links.start({ slateId: slate._id, userId: 'owner' })
  for (let i = 1; i <= 2; i += 1) await links.add(link.token, { bytes: jpeg, visitor: `visitor-${String(i).padStart(12, '0')}`, address: '203.0.113.9' })
  touched.length = 0
  const agent = await w.principalFor(['slates:read', 'slates:write', 'slates:share', 'slates:add-photo'])
  const run = (id, input = {}, who = agent) => registry.run(who, id, { shareId: 'demo', ...input })
  const control = (more) => run('agents.control', more, PERSON)
  return Object.assign(w, { registry, agent, run, control, touched, rows, waiting: () => [...rows.photos.keys()], notes: () => JSON.stringify(w.slate('demo').nodes), who: async () => (await w.presence.identify(agent, slate)).agentId })
}

test('every method that writes and names a slate is in one of these lists', async (t) => {
  const w = await world(t)
  const all = w.registry.list().filter((action) => action.kind === 'write' && action.principals.includes('agent') && /"(shareId|slateId|shareIds|slateIds)"/.test(JSON.stringify(action.input))).map(({ id }) => id)
  const lists = [...Object.keys(LANDS), ...Object.keys(BESIDE), ...READS_THE_SLATE, ...OTHERS]
  assert.equal(new Set(lists).size, lists.length, 'in one list, not two')
  assert.deepEqual(all.filter((id) => !lists.includes(id)), [], 'say here how each of these lands on a slate')
  assert.deepEqual(lists.filter((id) => !all.includes(id)), [], 'gone, or no longer an agent\'s')
  // the studio's own namespaces are never waved through as somebody else's
  assert.deepEqual(OTHERS.filter((id) => /^(designs|drawings|pictures|photoLinks|photos|fonts|shapes)\.|photo|picture/i.test(id)), [])
})

for (const [id, input] of Object.entries(LANDS)) {
  test(`${id}: an outside agent's is a suggestion until a person keeps it, and its own edit where it may edit`, async (t) => {
    const w = await world(t)
    const before = w.notes()
    const asked = await w.run(id, input(w))
    assert.deepEqual([asked.status, asked.body.outcome, Boolean(asked.body.suggestion?.items.length)], [202, 'suggested', true])
    assert.equal(w.notes(), before, 'nothing is on the slate yet')
    assert.ok(!w.touched.includes('kept'), 'nor among the person\'s drawings')
    // where a person lets it edit, it is saved as that agent's own edit, which it can take back itself
    const free = await world(t)
    await free.control({ agentId: await free.who(), editing: 'direct' })
    const was = JSON.parse(free.notes())
    const saved = await free.run(id, input(free))
    assert.deepEqual([saved.status, saved.body.outcome], [201, 'saved'])
    assert.notDeepEqual(JSON.parse(free.notes()), was)
    const [action] = (await free.deps.suggestions.list('slate-1')).filter(({ agentId }) => agentId)
    assert.deepEqual([action.mode, action.agentId, action.items.every((item) => item.state === 'applied')], ['direct', await free.who(), true])
    await free.run('slates.undo')
    assert.deepEqual(JSON.parse(free.notes()).map(({ options }) => options.id), was.map(({ options }) => options.id))
  })
}

// Everything else that draws on a slate or sets what everyone there sees, whichever part of the app it is.
const DRAWS = {
  'slates.applyOperations': (w) => ({ plan: { operations: [{ kind: 'add_nodes', count: 1, text: 'More' }] }, expectedRevision: w.slate('demo').revision ?? 0 }),
  'slates.importMermaid': () => ({ mermaid: 'flowchart LR\n  a[Plan] --> b[Do]' }),
  'slates.importDiagram': () => ({ text: 'digraph { plan -> do }', fileName: 'plan.dot' }),
}
const SETS = {
  'slates.updateSettings': () => ({ showGrid: true }),
  'security.set': () => ({ notes: { second: {} } }),
  'security.draw': () => ({ what: 'threat-model' }),
  'slates.addMedia': () => ({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
}
test('an import onto a slate lands as any edit of that agent\'s does: a suggestion, or saved where a person lets it edit', async (t) => {
  for (const [id, input] of Object.entries(DRAWS)) {
    const w = await world(t), before = w.notes()
    const asked = await w.run(id, input(w))
    assert.deepEqual([asked.status, asked.body.outcome, w.notes() === before], [202, 'suggested', true], id)
    const [action] = await w.deps.suggestions.list('slate-1')
    assert.equal(action.agentId, await w.who())
    // (a second one is laid out beside what it already suggested, with ids of its own)
    if (id !== 'slates.applyOperations') assert.equal((await w.run(id, input(w))).status, 202)
    const free = await world(t), was = free.notes()
    await free.control({ agentId: await free.who(), editing: 'direct' })
    assert.equal((await free.run(id, input(free))).status, 201)
    assert.notEqual(free.notes(), was, id)
    if (id === 'slates.applyOperations') continue // (an agent's only)
    // a person's own is saved, as before
    const own = await world(t), mine = own.notes()
    assert.equal((await own.run(id, input(own), PERSON)).status, 201)
    assert.notEqual(own.notes(), mine, id)
  }
})
test('a repository\'s diagram is still brought up to date on its person\'s own slate, and suggested on somebody else\'s', async (t) => {
  for (const theirs of [false, true]) {
    const w = await world(t), before = w.notes()
    if (theirs) { w.slate('demo').userId = 'somebody'; w.deps.authorizeTokenForSlate = async (token, shareId) => ({ slate: w.slate(shareId), authorized: true, access: 'edit' }) }
    const { status, body } = await w.run('slates.importMermaid', { mermaid: 'flowchart LR\n  a[Plan] --> b[Do]', sync: true })
    assert.deepEqual([status, body.outcome ?? null, w.notes() === before], theirs ? [202, 'suggested', true] : [201, null, false])
  }
})
test('what everyone sees drawn is a person\'s to set, or an agent\'s they let edit; the switches are any editor\'s agent\'s', async (t) => {
  const w = await world(t)
  for (const look of [{ background: { color: '#1f2430' } }, { defaultLineColor: '#ff0000' }]) await assert.rejects(w.run('slates.updateSettings', look), { status: 409, code: 'needs_direct_edit' })
  assert.equal((await w.run('slates.updateSettings', { showGrid: true })).status, 201)
  assert.equal((await w.run('slates.updateSettings', { background: { color: '#1f2430' } }, PERSON)).status, 201)
  await w.control({ agentId: await w.who(), editing: 'direct' })
  assert.equal((await w.run('slates.updateSettings', { background: { color: '#ffffff' } })).status, 201)
})

test('paused agents change nothing, and nothing is fetched, stored, drawn or counted for them', async (t) => {
  const w = await world(t)
  await w.control({ paused: true })
  const before = w.notes()
  for (const [id, input] of Object.entries({ ...LANDS, ...BESIDE, ...DRAWS, ...SETS })) {
    await assert.rejects(w.run(id, input(w)), { status: 423, code: 'agents_paused' }, id)
    assert.deepEqual([w.touched.splice(0), w.notes() === before, w.waiting().length], [[], true, 2], id)
  }
  assert.equal([...w.rows.links.values()].some((link) => link.stoppedAt), false)
  // a person, and their own phone app, go on
  assert.equal((await w.run('slates.addPhoto', { photo: jpeg.toString('base64') }, PERSON)).status, 201)
  assert.equal((await w.run('slates.addPhoto', { photo: jpeg.toString('base64') }, { ...w.agent, firstParty: 'viewer' })).status, 201)
  await w.control({ paused: false })
  assert.equal((await w.run('drawings.place', { candidateId: 'c1' })).status, 202)
})

test('the same design started again while the first waits: the one that waits is the answer, in plain words', async (t) => {
  const w = await world(t)
  const start = (more) => w.run('designs.start', { kind: 'poster', words: 'Bake sale Saturday', ...more })
  const first = await start()
  assert.match(first.body.message, /^It is waiting on the slate for a person to keep it\./)
  const again = await start()
  assert.deepEqual([again.status, again.body.outcome, again.body.suggestion.actionId, again.body.pages], [202, 'suggested', first.body.suggestion.actionId, first.body.pages])
  assert.match(again.body.message, /waiting for a person to keep it\. No second one was made\./)
  assert.equal((await w.deps.suggestions.list('slate-1')).length, 1)
  assert.equal(JSON.stringify(again.body).includes('"asked"'), false)
  // another design goes beside the one that waits, under ids of its own
  const other = await start({ words: 'Book fair Sunday' })
  assert.equal(other.status, 202)
  assert.notDeepEqual(other.body.pages.map(({ id }) => id), first.body.pages.map(({ id }) => id))
  const page = ({ body }) => body.suggestion.items.find((item) => item.node?.options?.page).node.options
  assert.ok(page(other).xPos >= page(first).xPos + page(first).width)
  // so does another agent's of the same words
  const second = await w.principalFor(['slates:read', 'slates:write'])
  const theirs = await w.run('designs.start', { kind: 'poster', words: 'Bake sale Saturday' }, second)
  assert.equal(theirs.status, 202)
  assert.equal(new Set([first, other, theirs].map(({ body }) => body.pages[0].id)).size, 3)
  // kept: the next one of the same words is a new design
  await w.run('suggestions.decide', { actionId: first.body.suggestion.actionId, decision: 'keep' }, PERSON)
  const next = await start()
  assert.equal(next.status, 202)
  assert.notEqual(next.body.suggestion.actionId, first.body.suggestion.actionId)
})

test('an agent draws on a page it started before anyone keeps it', async (t) => {
  const w = await world(t)
  const { body } = await w.run('designs.start', { kind: 'poster', words: 'Bake sale Saturday' })
  const placed = await w.run('drawings.place', { candidateId: 'c1', pageId: body.pages[0].id })
  assert.equal(placed.status, 202)
  await assert.rejects(w.run('drawings.place', { candidateId: 'c1', pageId: 'nowhere' }), { code: 'no_match' })
})
