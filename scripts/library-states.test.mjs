// The library's states between an author and an administrator: what each may do next, through the actions themselves.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { makeExecWorld } from './exec-test-world.mjs'
import { REMOTE_WORK } from './infographic-compile-fixtures.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { provenanceRecord } from '../web/app/imports/api/common/infographics/model.mjs'
import { decisionOn } from '../web/app/imports/api/common/library-model.mjs'
import { authorStatus, canPublishAgain, publishWordsFor, sentAtOnce, takeBackWords } from '../web/app/imports/ui/components/library/libraryCopy.mjs'

// a clock that goes on: a decision and the answer to it are never the same moment
const clock = () => { let now = Date.parse('2026-12-31T12:00:00Z'); return () => (now += 50) }
const visitor = { kind: 'visitor', userId: null, scopes: [] }
const DECK = { _id: 'deck1', userId: 'owner', name: 'Welcome tour', viewpoints: [{ nodeIds: ['welcome'] }, { nodeIds: ['second'] }], direction: { steps: [{}, {}] }, showNarrative: false, isPublished: true, isPublic: true }
const record = () => provenanceRecord({ content: structuredClone(REMOTE_WORK), look: { styleId: 'editorial', layout: 'stack', frame: 'portrait' } })

async function setup(t) {
  const world = makeExecWorld({ library: { now: clock(), infographics: () => true, latestPresentation: async (shareId) => (shareId ? DECK : null), publishedPresentation: async () => DECK, copyPresentation: async () => {} } })
  t.after(() => world.close())
  await world.libraryReady
  const node = (id, text) => ({ options: { id, text, xPos: 0, yPos: 0, width: 200, height: 120 }, relationships: { associations: [] } })
  world.slates.push({ _id: 'slate-ig', shareId: 'remote', userId: 'owner', lastSaved: 1000, options: { name: 'State of Remote Work', description: '', containerStyle: {}, infographic: record() }, nodes: [node('ig-model--stat-0', '62%')] })
  const person = (userId) => principalFromUser(world.users.docs.find((user) => user._id === userId) || { _id: userId }, API_TOKEN_SCOPES)
  const run = (who, id, input) => world.registry.run(typeof who === 'string' ? person(who) : who, id, input, { confirmed: true }).then((result) => result.body)
  const mine = async (itemId) => (await run('owner', 'library.mine', {})).items.find((item) => item.id === itemId)
  const open = async (itemId) => run(visitor, 'library.get', { itemId }).then(() => true, (error) => { assert.equal(error.status, 404); return false })
  const sources = { presentation: { kind: 'presentation', shareId: 'demo', title: 'Tour', summary: 'A two-step tour' }, infographic: { kind: 'slate', shareId: 'remote', summary: 'Most knowledge workers are hybrid now' }, slate: { kind: 'slate', shareId: 'demo', title: 'Tour', summary: 'A two-step tour' } }
  const approve = async (itemId) => { await run('admin', 'library.review.open', { itemId }); return run('admin', 'library.review.approve', { itemId }) }
  return { world, run, mine, open, approve, sources }
}

for (const kind of ['presentation', 'infographic', 'slate']) {
  test(`${kind}: what an administrator took out waits for an administrator`, async (t) => {
    const env = await setup(t)
    const sent = await env.run('owner', 'library.submit', env.sources[kind])
    if (kind === 'slate') await env.approve(sent.itemId)
    assert.equal(await env.open(sent.itemId), true)
    await env.run('admin', 'library.review.unpublish', { itemId: sent.itemId, message: 'Name your source first' })
    assert.equal(await env.open(sent.itemId), false)
    const out = await env.mine(sent.itemId)
    assert.equal(authorStatus(out).label, 'An administrator took this out')
    assert.deepEqual([out.held.status, out.held.message], ['unpublished', 'Name your source first'])
    assert.equal(sentAtOnce(out), false)
    assert.equal(publishWordsFor(out.kind, out.format, out).send, 'Send for review')
    // sent again: to an administrator, and nobody else can open it meanwhile
    const again = await env.run('owner', 'library.submit', env.sources[kind])
    assert.deepEqual([again.itemId, again.status, again.reviewStatus], [sent.itemId, 'submitted', 'submitted'])
    assert.equal(await env.open(sent.itemId), false)
    // taken back: where it stood, never a draft that could be thrown away and sent as new
    const back = await env.run('owner', 'library.withdraw', { itemId: sent.itemId })
    assert.equal(back.status, 'unpublished')
    await assert.rejects(env.run('owner', 'library.discard', { itemId: sent.itemId }), { status: 409 })
    assert.equal((await env.run('owner', 'library.submit', env.sources[kind])).status, 'submitted')
    // approved: public and listed again, and its author's own from here on
    assert.equal((await env.approve(sent.itemId)).status, 'published')
    assert.equal(await env.open(sent.itemId), true)
    const now = await env.mine(sent.itemId)
    assert.equal(now.held, undefined)
    if (kind !== 'slate') {
      assert.deepEqual([now.listing.catalog, now.listing.visibility], ['listed', 'public'])
      assert.equal((await env.run('owner', 'library.submit', env.sources[kind])).status, 'published')
    }
  })
}

test('one turned down waits for an administrator too, also after it is taken back', async (t) => {
  const env = await setup(t)
  const sent = await env.run('owner', 'library.submit', env.sources.presentation)
  const row = env.world.library.items.docs.find((item) => item._id === sent.itemId)
  Object.assign(row, { status: 'rejected', reviewStatus: 'rejected' }); delete row.listing
  assert.equal(sentAtOnce(await env.mine(sent.itemId)), false)
  assert.equal((await env.run('owner', 'library.submit', env.sources.presentation)).status, 'submitted')
  assert.equal((await env.run('owner', 'library.withdraw', { itemId: sent.itemId })).status, 'rejected')
  assert.equal((await env.run('owner', 'library.submit', env.sources.presentation)).status, 'submitted')
  assert.equal(await env.open(sent.itemId), false)
})

test('a draft that still waits for an administrator is not thrown away; any other draft is', async (t) => {
  const env = await setup(t)
  const sent = await env.run('owner', 'library.submit', env.sources.presentation)
  await env.run('admin', 'library.review.unpublish', { itemId: sent.itemId, message: 'Name your source first' })
  const row = env.world.library.items.docs.find((item) => item._id === sent.itemId)
  row.status = 'draft'
  await assert.rejects(env.run('owner', 'library.discard', { itemId: sent.itemId }), { status: 409 })
  assert.ok(env.world.library.items.docs.includes(row))
  delete row.held
  await env.run('owner', 'library.discard', { itemId: sent.itemId })
  assert.ok(!env.world.library.items.docs.some((item) => item._id === sent.itemId))
})

test('one kept from before: its history says who took it out', async (t) => {
  const env = await setup(t)
  const sent = await env.run('owner', 'library.submit', env.sources.presentation)
  await env.run('admin', 'library.review.unpublish', { itemId: sent.itemId, message: 'Not yet' })
  delete env.world.library.items.docs.find((item) => item._id === sent.itemId).held
  assert.equal(authorStatus(await env.mine(sent.itemId)).label, 'An administrator took this out')
  assert.equal((await env.run('owner', 'library.submit', env.sources.presentation)).status, 'submitted')
})

test('its author took it out: public again at once', async (t) => {
  const env = await setup(t)
  const sent = await env.run('owner', 'library.submit', env.sources.presentation)
  await env.run('owner', 'library.withdraw', { itemId: sent.itemId })
  const out = await env.mine(sent.itemId)
  assert.deepEqual([authorStatus(out).label, out.held, sentAtOnce(out)], ['Taken out of the library', undefined, true])
  assert.equal((await env.run('owner', 'library.submit', env.sources.presentation)).status, 'published')
})

test('the same slate or the same board sent as something new', async (t) => {
  const env = await setup(t)
  const sent = await env.run('owner', 'library.submit', env.sources.infographic)
  await env.run('admin', 'library.review.unpublish', { itemId: sent.itemId, message: 'Name your source first' })
  const first = env.world.slates.find((slate) => slate.shareId === 'remote')
  const copy = { ...structuredClone(first), _id: 'slate-ig-2', shareId: 'remote-2' }
  const other = structuredClone(copy); Object.assign(other, { _id: 'slate-ig-3', shareId: 'remote-3' }); other.nodes[0].options.text = 'Quite another board'
  const fork = structuredClone(other); Object.assign(fork, { _id: 'slate-ig-4', shareId: 'remote-4', libraryOrigin: { itemId: sent.itemId, version: 1, title: 'x' } }); fork.nodes[0].options.text = 'A copy with new words'
  env.world.slates.push(copy, other, fork)
  const send = (input) => env.run('owner', 'library.submit', { ...env.sources.infographic, ...input }).then((answer) => answer.status)
  assert.equal(await send({ kind: 'presentation', title: 'As slides' }), 'submitted', 'the same slate as another kind')
  assert.equal(await send({ shareId: 'remote-2' }), 'submitted', 'the same board on another slate')
  assert.equal(await send({ shareId: 'remote-4' }), 'submitted', 'a copy of it')
  assert.equal(await send({ shareId: 'remote-3' }), 'published', 'another board of the same author')
})

test('an author takes out what is public while an administrator has it open, and the administrator is told', async (t) => {
  const env = await setup(t)
  const first = env.world.slates.find((slate) => slate.shareId === 'remote')
  first.options.infographic.provenance.content.facts[0] = { ...first.options.infographic.provenance.content.facts[0], status: 'unsourced', source: { kind: 'none' } }
  const sent = await env.run('owner', 'library.submit', env.sources.infographic)
  assert.equal(sent.listing.state, 'in_review')
  await env.run('admin', 'library.review.open', { itemId: sent.itemId })
  assert.equal(takeBackWords(await env.mine(sent.itemId)).button, 'Take it out of the library')
  assert.equal((await env.run('owner', 'library.withdraw', { itemId: sent.itemId })).status, 'unpublished')
  assert.equal(await env.open(sent.itemId), false)
  for (const id of ['library.review.approve', 'library.review.reject']) {
    await assert.rejects(env.run('admin', id, { itemId: sent.itemId, message: 'Fine' }), (error) => { assert.match(error.reason || error.message, /Its author took it out/); return true }, id)
  }
  assert.equal(await env.open(sent.itemId), false)
  assert.ok(!(await env.run('admin', 'library.review.queue', { status: 'in_review' })).items.some((item) => item.id === sent.itemId))
})

test('an agent that takes a public item out is asked for the person’s yes; taking back an update or a submission is not asked', async (t) => {
  const env = await setup(t)
  const call = await env.world.serve(t)
  const { token } = await env.world.mint(['slates:read', 'slates:write', 'slates:share'], 'owner')
  const withdraw = (itemId, confirm) => call(`/api/v1/library/${itemId}/withdraw`, { token, method: 'POST', body: {}, headers: { 'Idempotency-Key': randomUUID(), ...(confirm && { 'Slatebox-Confirm': confirm }) } })
  const deck = await env.run('owner', 'library.submit', env.sources.presentation)
  const held = await withdraw(deck.itemId)
  assert.deepEqual([held.status, held.body.error?.code], [409, 'confirmation_required'])
  const { confirmationId, reasons } = held.body.error.details
  assert.deepEqual(reasons, [{ rule: 'removes', say: 'Take \u201cTour\u201d out of the library. Nobody finds it there any more, and its page stops opening. Copies people made stay theirs.', edit: `${deck.itemId}@1` }])
  assert.equal(await env.open(deck.itemId), true)
  assert.deepEqual([(await withdraw(deck.itemId, confirmationId)).status, await env.open(deck.itemId)], [201, false])
  // a course says what can't be undone
  const row = env.world.library.items.docs.find((item) => item._id === deck.itemId)
  env.world.library.items.docs.push({ ...structuredClone(row), _id: 'course-1', slug: 'course-1', kind: 'course', status: 'published', reviewStatus: 'auto_published', course: { visibility: 'public' } })
  assert.match((await withdraw('course-1')).body.error.details.reasons[0].say, /this build can\u2019t be published again\. Certificates already earned stay valid\.$/)
  // nothing public changes: no question
  const slate = await env.run('owner', 'library.submit', env.sources.slate)
  assert.equal((await withdraw(slate.itemId)).status, 201)
  await env.run('owner', 'library.submit', env.sources.slate)
  await env.approve(slate.itemId)
  await env.run('owner', 'library.submit', env.sources.slate)
  const update = await withdraw(slate.itemId)
  assert.deepEqual([update.status, update.body.status], [201, 'published'])
  // the tool agents see is word for word what it was
  const { libraryWithdraw } = await import('../web/app/server/actions/library-author.mjs')
  assert.deepEqual([libraryWithdraw.destructive, libraryWithdraw.confirm, libraryWithdraw.tool.description], [false, false, 'Take back your library submission before review, or take your published item out of the library.'])
})

test('link only by an administrator: sent again, it stays link only until an administrator lists it', async (t) => {
  const env = await setup(t)
  const facts = env.world.slates.find((slate) => slate.shareId === 'remote').options.infographic.provenance.content.facts
  const good = structuredClone(facts[0]), unsourced = { ...structuredClone(good), status: 'unsourced', source: { kind: 'none' } }
  const send = (input) => env.run('owner', 'library.submit', { ...env.sources.infographic, ...input })
  for (const decide of [(itemId) => env.run('admin', 'library.review.feature', { itemId, action: 'keep_link_only', message: 'Add a source' }),
    async (itemId) => { await env.run('admin', 'library.review.open', { itemId }); await env.run('admin', 'library.review.reject', { itemId, message: 'Add a source' }) }]) {
    facts[0] = unsourced
    const sent = await send()
    assert.equal(sent.listing.state, 'in_review')
    await decide(sent.itemId)
    const now = await env.mine(sent.itemId)
    assert.deepEqual([now.status, now.listing.catalog, now.listing.kept], ['published', 'link_only', true])
    assert.equal(takeBackWords(now).button, 'Take it out of the library', 'there is no update to take back')
    assert.match(publishWordsFor(now.kind, now.format, now).lead, /^People with its link can open it as soon as you publish it\. An administrator set it to link only before/)
    // every check passes now: asked all the same, also after the request was taken back, and after the item was
    facts[0] = good
    const again = await send()
    assert.deepEqual([again.status, again.listing.state], ['published', 'in_review'])
    assert.match(again.listing.notes[0], /^An administrator set it to link only before\.$/)
    await env.run('owner', 'library.withdraw', { itemId: sent.itemId })
    env.world.library.counters?.docs?.splice?.(0)
    assert.equal((await send()).listing.state, 'in_review')
    await env.run('owner', 'library.withdraw', { itemId: sent.itemId })
    await env.run('owner', 'library.withdraw', { itemId: sent.itemId })
    assert.equal(await env.open(sent.itemId), false)
    assert.equal((await send()).listing.state, 'in_review')
    assert.equal((await send({ kind: 'presentation', title: 'As slides' })).listing.state, 'in_review', 'the same slate as another kind')
    await env.run('admin', 'library.review.feature', { itemId: sent.itemId, action: 'list' })
    assert.equal((await send()).listing.state, 'listed', 'listed by an administrator: its author’s own again')
  }
})

test('approved means in the library, also for one its author had left link only', async (t) => {
  const env = await setup(t)
  const facts = env.world.slates.find((slate) => slate.shareId === 'remote').options.infographic.provenance.content.facts
  const good = structuredClone(facts[0])
  facts[0] = { ...structuredClone(good), status: 'unsourced', source: { kind: 'none' } }
  const mine = await env.run('owner', 'library.submit', env.sources.infographic)
  assert.equal(mine.listing.state, 'in_review')
  await env.run('owner', 'library.withdraw', { itemId: mine.itemId })
  assert.equal((await env.mine(mine.itemId)).listing.catalog, 'link_only')
  // another one of the same slate is taken out, and this one is sent again
  const slides = await env.run('owner', 'library.submit', { ...env.sources.infographic, kind: 'presentation', title: 'As slides' })
  await env.run('admin', 'library.review.unpublish', { itemId: slides.itemId, message: 'Not this one' })
  facts[0] = good
  assert.equal((await env.run('owner', 'library.submit', env.sources.infographic)).listing.state, 'in_review')
  await env.approve(mine.itemId)
  const now = await env.mine(mine.itemId)
  assert.deepEqual([now.listing.catalog, now.listing.visibility], ['listed', 'public'])
})

test('what an administrator asked for is answered by their yes: its author no longer reads it beside Published', async (t) => {
  for (const say of ['approve', 'approve with a word', 'list']) {
    const env = await setup(t)
    const facts = env.world.slates.find((slate) => slate.shareId === 'remote').options.infographic.provenance.content.facts
    if (say === 'list') facts[0] = { ...facts[0], status: 'unsourced', source: { kind: 'none' } } // it waits for the library, open by its link
    const out = await env.run('owner', 'library.submit', env.sources.infographic)
    if (say === 'list') {
      await env.run('admin', 'library.review.open', { itemId: out.itemId })
      await env.run('admin', 'library.review.requestChanges', { itemId: out.itemId, message: 'Name your source' })
      assert.equal((await env.mine(out.itemId)).lastMessage.text, 'Name your source')
    } else {
      await env.run('admin', 'library.review.unpublish', { itemId: out.itemId, message: 'Name your source' })
      await env.run('owner', 'library.submit', env.sources.infographic)
      assert.equal((await env.mine(out.itemId)).lastMessage.text, 'Name your source')
    }
    if (say === 'list') await env.run('admin', 'library.review.feature', { itemId: out.itemId, action: 'list' })
    else {
      await env.run('admin', 'library.review.open', { itemId: out.itemId })
      await env.run('admin', 'library.review.approve', { itemId: out.itemId, ...(say !== 'approve' && { message: 'Thank you' }) })
    }
    const now = await env.mine(out.itemId)
    assert.equal(now.status, 'published')
    assert.equal(now.lastMessage?.text, say === 'approve with a word' ? 'Thank you' : undefined, say)
  }
})

test('five honest pairs of slates by one author: none waits for the other', async (t) => {
  const env = await setup(t)
  const first = env.world.slates.find((slate) => slate.shareId === 'remote')
  const board = (id, lines) => { const slate = structuredClone(first); Object.assign(slate, { _id: 'slate-' + id, shareId: id }); slate.nodes = lines.map((text, i) => ({ options: { id: 'n' + i, text, xPos: 0, yPos: i * 100, width: 200, height: 80 }, relationships: { associations: [] } })); env.world.slates.push(slate); return id }
  const pairs = {
    'the same columns, other cards': [['To do', 'Doing', 'Done', 'Order flour'], ['To do', 'Doing', 'Done', 'Call the plumber']],
    'last quarter and this quarter': [['Sales', '62%'], ['Sales', '64%']],
    'a flyer with another date': [['Bake sale', 'Friday 9 January'], ['Bake sale', 'Friday 16 January']],
    'a translation': [['Welcome', 'Coffee is on us'], ['Bienvenidos', 'El café va por nuestra cuenta']],
    'two boards without words': [['', ''], ['', '']],
  }
  let n = 0
  for (const [name, [a, b]] of Object.entries(pairs)) {
    const out = await env.run('owner', 'library.submit', { ...env.sources.infographic, shareId: board('a' + n, a) })
    await env.run('admin', 'library.review.unpublish', { itemId: out.itemId, message: 'Not this one' })
    assert.equal((await env.run('owner', 'library.submit', { ...env.sources.infographic, shareId: board('b' + n, b) })).status, 'published', name)
    n += 1
  }
})

test('the words and the rule are one: decisionOn', () => {
  assert.equal(decisionOn({ status: 'unpublished' }), null)
  assert.equal(decisionOn({ status: 'published' }), null)
  assert.deepEqual(decisionOn({ status: 'rejected' }), { status: 'rejected' })
  assert.equal(canPublishAgain({ status: 'unpublished', held: { status: 'unpublished' } }), true)
})
