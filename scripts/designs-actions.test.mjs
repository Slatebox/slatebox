// designs.starters, designs.start, designs.check and designs.export (web/app/server/actions/designs.mjs), over HTTP and
// through exec, in a whole Slatebox held in memory: the words somebody gives are the words on the page, what was not said is
// named and is not there, a page is checked with nothing left unlooked at in silence, and a file is never promised.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { makeExecWorld } from './exec-test-world.mjs'
import { EXPORT_WORDS, KINDS_MADE, designsCheck, pagesOf } from '../web/app/server/actions/designs.mjs'

const was = process.env.SLATEBOX_DESIGN
beforeEach(() => { process.env.SLATEBOX_DESIGN = '1' })
afterEach(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was })

function world(t) {
  const made = makeExecWorld()
  t.after(() => made.close())
  let n = 0
  Object.assign(made.deps, { generateShareId: async () => `design${++n}`, newId: () => `id${n}`, appOrigin: () => 'https://slatebox.test', loadUser: async (id) => made.users.docs.find((user) => user._id === id) ?? null })
  return made
}
const textOn = (slate, pageId) => slate.nodes.map((node) => node.options).filter((o) => o.pageId === pageId && o.text).map((o) => o.text)

test('over HTTP: find one, start it in their words, check it, and be told where its file is made', async (t) => {
  const made = world(t), call = await made.serve(t)
  const { token } = await made.mint()
  const found = await call('/api/v1/designs/starters?kind=invitation&words=a%20wedding%20invitation%20for%20Wren%20and%20Otis', { token })
  assert.equal(found.status, 200, JSON.stringify(found.body))
  assert.deepEqual(found.body.starters.map((one) => one.starter), ['reef-knot', 'full-bloom', 'two-brushes'], 'the wedding ones, and only those')
  assert.deepEqual(found.body.starters[0].pages[0].size, { w: 5, h: 7, unit: 'in', width: 480, height: 672 })
  assert.ok(found.body.sizes.some((one) => one.id === 'a4'))

  const started = await call('/api/v1/designs', { token, method: 'POST', key: 'one', body: { kind: 'invitation', words: 'Wren and Otis are getting married, Saturday June 6 2027, 3 pm, in the orchard' } })
  assert.equal(started.status, 201, JSON.stringify(started.body))
  const { shareId, pages, missing, url } = started.body
  assert.equal(url, `https://slatebox.test/canvas/${shareId}`)
  assert.deepEqual(missing, ['who to reply to, and by when'])
  const slate = made.slate(shareId)
  const words = textOn(slate, pages[0].id).join(' | ')
  for (const said of ['Wren', '& Otis', 'orchard']) assert.match(words, new RegExp(said, 'i'))
  assert.equal(slate.options.isPrivate ?? true, true)
  assert.equal(slate.options.openOn, pages[0].id)
  // the same key again makes no second slate
  const again = await call('/api/v1/designs', { token, method: 'POST', key: 'one', body: { kind: 'invitation', words: 'Wren and Otis are getting married, Saturday June 6 2027, 3 pm, in the orchard' } })
  assert.equal(again.body.shareId, shareId)

  const checked = await call(`/api/v1/slates/${shareId}/design-check?pageId=${pages[0].id}`, { token })
  assert.equal(checked.status, 200, JSON.stringify(checked.body))
  assert.equal(checked.body.pages.length, 1)
  assert.equal(checked.body.pages[0].issues.filter((one) => one.level === 'stop').length, 0, JSON.stringify(checked.body.pages[0].issues))
  assert.equal(checked.body.pages[0].unchecked.some((one) => one.what === 'words'), false, 'the server measures the words with the fonts it draws them in')

  const file = await call(`/api/v1/slates/${shareId}/design-file`, { token })
  assert.deepEqual([file.status, file.body.file, file.body.message, file.body.url], [200, null, EXPORT_WORDS, url])
})

test('every kind starts, on a new slate, and every page of it is checked, its words measured', async (t) => {
  const made = world(t)
  const who = await made.principalFor()
  for (const kind of KINDS_MADE) {
    const { body } = await made.registry.run(who, 'designs.start', { kind })
    const checked = await made.registry.run(who, 'designs.check', { shareId: body.shareId })
    assert.ok(checked.body.pages.length >= 2, kind)
    for (const page of checked.body.pages) {
      assert.notEqual(page.name, 'Page', `${kind}: a page is told by its own name`)
      assert.equal(page.unchecked.some((one) => one.what === 'words'), false, `${kind}, ${page.name}: words nobody measured`)
      assert.deepEqual(page.issues.filter((one) => ['past_safe', 'cut_off', 'empty_slot', 'contrast'].includes(one.code) && one.level === 'stop'), [], `${kind}, ${page.name}`)
      for (const one of page.issues) assert.match(one.message, /^\p{Lu}.+\.$/u, 'a plain sentence')
    }
  }
})

test('beside what a slate holds nothing on it moves, each start keeps its own ids, and words too long are found', async (t) => {
  const made = world(t)
  const person = { kind: 'person', userId: 'owner', tokenId: null, scopes: ['slates:read', 'slates:write'] }
  made.deps.resolveSlateForUser = async (shareId, userId) => { const slate = made.slate(shareId); return slate && { slate, canRead: true, canEdit: slate.userId === userId } }
  const before = structuredClone(made.slate('demo').nodes)
  const { status, body } = await made.registry.run(person, 'designs.start', { kind: 'flyer', shareId: 'demo', parts: { team: 'Harbor Makers', day: 'October 3' } })
  assert.equal(status, 201)
  assert.equal(body.pages.length, 1, 'the page asked for, and not its other sizes')
  const nodes = made.slate('demo').nodes
  assert.deepEqual(nodes.slice(0, before.length).map((node) => [node.options.id, node.options.xPos, node.options.text]), before.map((node) => [node.options.id, node.options.xPos, node.options.text]))
  const page = nodes.find((node) => node.options.id === body.pages[0].id).options
  assert.ok(page.xPos > 580, 'clear of the notes')
  // a second one keeps its ids apart from the first
  const second = await made.registry.run(person, 'designs.start', { kind: 'flyer', shareId: 'demo', starter: body.starter })
  assert.notEqual(second.body.pages[0].id, body.pages[0].id)
  assert.equal(pagesOf(made.slate('demo')).length, 2)

  // words nobody could read on the page
  const words = made.slate('demo').nodes.find((node) => node.options.pageId === body.pages[0].id && node.options.text)
  Object.assign(words.options, { text: `${words.options.text} `.repeat(60) })
  const checked = await made.registry.run(person, 'designs.check', { shareId: 'demo', pageId: body.pages[0].id })
  const long = checked.body.pages[0].issues.find((one) => one.code === 'words_too_long')
  assert.ok(long, JSON.stringify(checked.body.pages[0]))
  assert.equal(checked.body.ok, false)
})

test('the check promises an agent only the changes it hands back: none ready today, so its words promise none', async (t) => {
  const made = world(t)
  const person = { kind: 'person', userId: 'owner', tokenId: null, scopes: ['slates:read', 'slates:write'] }
  made.deps.resolveSlateForUser = async (shareId, userId) => { const slate = made.slate(shareId); return slate && { slate, canRead: true, canEdit: slate.userId === userId } }
  const { body } = await made.registry.run(person, 'designs.start', { kind: 'flyer', shareId: 'demo', parts: { team: 'Harbor Makers', day: 'October 3' } })
  const pageId = body.pages[0].id, page = made.slate('demo').nodes.find((node) => node.options.id === pageId).options
  const parts = made.slate('demo').nodes.filter((node) => node.options.pageId === pageId)
  const words = parts.filter((node) => node.options.text)
  // words too long, a part over another, a part cut by the edge
  Object.assign(words[0].options, { text: `${words[0].options.text} `.repeat(60) })
  if (words[1]) Object.assign(words[1].options, { xPos: words[0].options.xPos, yPos: words[0].options.yPos })
  const last = parts.at(-1).options
  Object.assign(last, { xPos: page.xPos + page.width - last.width / 3 })
  const { body: checked } = await made.registry.run(person, 'designs.check', { shareId: 'demo', pageId })
  const issues = checked.pages[0].issues
  assert.ok(new Set(issues.map((one) => one.code)).size >= 2, JSON.stringify(issues.map((one) => one.code)))
  const ready = issues.filter((one) => one.fix?.operations?.length)
  assert.deepEqual(ready, [], 'the engine hands back a ready change now: send it in the answer, test it put right, and say so in the words')
  for (const one of issues.filter((i) => i.fix)) assert.match(one.fix.label, /^\p{Lu}.+\.$/u, 'what would help, in a plain sentence')
  const promise = /puts? (?:each thing|it) right|the change that/i
  assert.doesNotMatch(designsCheck.description, promise)
  assert.doesNotMatch(designsCheck.tool.description, promise)
})

test('refused in words that help: no page, a page that is not there, a design that is not, a part it has no place for', async (t) => {
  const made = world(t)
  const who = await made.principalFor()
  const why = (id, input) => made.registry.run(who, id, input).then(() => assert.fail('it went through'), (error) => [error.status, error.message])
  assert.deepEqual(await why('designs.check', { shareId: 'demo' }), [409, 'This slate has no page of a design yet. Start one with designs.start.'])
  const { body } = await made.registry.run(who, 'designs.start', { kind: 'card' })
  assert.match((await why('designs.export', { shareId: body.shareId, pageId: 'nope' }))[1], /^No page has that id\. The pages here: /)
  // names as one string, and names left blank: a list, or nothing, never a fault on our side
  const page = ({ body: answer }) => answer.operations.map((op) => op.text ?? '').join(' | ')
  assert.match(page(await made.registry.run(who, 'designs.start', { kind: 'invitation', starter: 'reef-knot', parts: { names: 'Ana and Luis' }, mode: 'preview' })), /Ana.*& Luis/s)
  for (const names of ['', '  ', [], ['', ' ']]) {
    const { body: blank } = await made.registry.run(who, 'designs.start', { kind: 'invitation', starter: 'reef-knot', words: 'June 5, Oak Barn', parts: { names }, mode: 'preview' })
    assert.doesNotMatch(JSON.stringify(blank), /undefined|" ?, invitation/, JSON.stringify(names))
  }
  assert.match((await why('designs.start', { kind: 'menu', starter: 'reef-knot' }))[1], /There are: one-skewer/)
  assert.match((await why('designs.start', { kind: 'invitation', starter: 'reef-knot', parts: { hat: 'red' } }))[1], /no part called hat\. It has: names, day/)
  assert.equal((await why('designs.check', { shareId: 'theirs-not-there' }))[0], 404)
})

test('an agent with only describe and exec makes one from a plain sentence', async (t) => {
  const made = world(t)
  const { describeClient } = await import('../web/app/server/actions/client-render.mjs')
  const answer = describeClient(made.exec.manifest, { q: 'make a poster for the school space night' })
  assert.ok(answer.methods.some((method) => method.name.startsWith('designs.')), JSON.stringify(answer.methods.map((method) => method.name)))
  const who = await made.principalFor()
  const ran = await made.exec.service.run({ principal: who, intent: 'Make the poster', code: `
    const { starters } = await slatebox.designs.starters({ kind: 'poster', words: 'space night at Maple Hill School' })
    const made = await slatebox.designs.start({ kind: 'poster', starter: starters[0].starter, words: 'Space night at Maple Hill School, Friday October 9, 7 pm' })
    const checked = await slatebox.designs.check({ shareId: made.shareId, pageId: made.pages[0].id })
    const file = await slatebox.designs.export({ shareId: made.shareId })
    return { shareId: made.shareId, ok: checked.ok, say: file.message, url: file.url }` }).catch((error) => assert.fail(error.stack))
  const { result } = ran.body ?? ran
  assert.equal(result?.ok, true, JSON.stringify(ran).slice(0, 800))
  assert.equal(result.say, EXPORT_WORDS)
  assert.match(textOn(made.slate(result.shareId), pagesOf(made.slate(result.shareId))[0].id).join(' '), /Maple Hill/i)
})

test('a connected agent makes the other sizes the same way: said in words, laid out again, none of them twice', async (t) => {
  const made = world(t), who = await made.principalFor()
  const { body: { shareId, pages } } = await made.registry.run(who, 'designs.start', { kind: 'flyer', words: 'Open day, October 8, Dock 3' })
  const before = pagesOf(made.slate(shareId)).length
  const { status, body } = await made.registry.run(who, 'designs.resize', { shareId, sizes: ['post', 'story', '18 x 24 in poster'] })
  assert.ok([200, 201].includes(status), JSON.stringify(body))
  assert.deepEqual(body.pages.map(({ name }) => name), ['Post', 'Story'])
  assert.deepEqual(body.pages[1].size, { w: 1080, h: 1920, unit: 'px', width: 1080, height: 1920 })
  assert.deepEqual([body.there, body.left], [['an 18 x 24 poster'], []])
  assert.match(body.message, /^A post and a story of “Open day”, beside yours\./)
  const slate = made.slate(shareId)
  assert.equal(pagesOf(slate).length, before + 2)
  assert.deepEqual(textOn(slate, body.pages[0].id).sort(), textOn(slate, pages[0].id).sort())
  const again = await made.registry.run(who, 'designs.resize', { shareId, sizes: ['story'], pageId: pages[0].id })
  assert.deepEqual([again.body.pages, again.body.there], [[], ['a story']])
  await assert.rejects(made.registry.run(who, 'designs.resize', { shareId, sizes: ['zeppelin'] }), /No size is called "zeppelin"/)
  // (a size without room for every line is not made, and the message names the line; it isn't there, and asking again doesn't help)
  const { body: seat } = await made.registry.run(who, 'designs.start', { kind: 'flyer', starter: 'empty-seat' }), had = pagesOf(made.slate(seat.shareId)).length
  const small = await made.registry.run(who, 'designs.resize', { shareId: seat.shareId, sizes: ['bookmark'] })
  assert.deepEqual([small.body.pages, small.body.there, small.body.left, pagesOf(made.slate(seat.shareId)).length], [[], [], [], had])
  assert.match(small.body.message, /^A bookmark is too small for every line of this page: there is no room for “.+” in letters large enough to print\./)
  const with2 = await made.registry.run(who, 'designs.resize', { shareId: seat.shareId, sizes: ['bookmark', 'ticket'] })
  assert.deepEqual([with2.body.pages.map(({ name }) => name), with2.body.there, with2.body.left], [['Ticket'], [], []])
  assert.match(with2.body.message, /^A ticket .+A bookmark is too small for every line of this page/)
  // (what one save has no room for is named, and asked for again)
  const many = await made.registry.run(who, 'designs.resize', { shareId, sizes: ['A3', 'square', 'banner', 'LinkedIn post', 'postcard', 'A6', 'bookmark', 'sticker'] })
  assert.ok(many.body.pages.length >= 1)
  assert.equal(many.body.pages.length + many.body.left.length, 8)
})
