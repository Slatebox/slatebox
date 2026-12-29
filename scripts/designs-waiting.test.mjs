// An agent designs on a slate where people work, so its design waits for one of them to keep it. It can check that design,
// put right what is wrong with it and say how it is downloaded before anybody has kept it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeExecWorld, memoryCollection } from './exec-test-world.mjs'
import { createSuggestionStore } from '../web/app/server/agents/suggestions.mjs'
import { EXPORT_WORDS } from '../web/app/server/actions/designs.mjs'
import { designSheets } from '../web/app/imports/api/common/design/page-file.mjs'

const PERSON = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }
const POSTER = { kind: 'poster', words: 'Bake sale Saturday' }

async function world(t) {
  const was = process.env.SLATEBOX_DESIGN
  process.env.SLATEBOX_DESIGN = '1'
  const w = makeExecWorld()
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was; return w.close() })
  let n = 0
  Object.assign(w.deps, {
    suggestions: createSuggestionStore({ collection: memoryCollection(), controls: memoryCollection(), identify: w.presence.identify, applyPlan: async () => { throw new Error('unused') }, findName: async () => 'Ada', newId: () => `s${n += 1}` }),
    agentOptions: { editDirectly: () => true },
    resolveSlateForUser: async (shareId, userId) => { const slate = w.slate(shareId); return slate ? { slate, canRead: true, canEdit: slate.userId === userId } : null },
    appOrigin: () => 'https://slatebox.test',
  })
  const agent = await w.principalFor(['slates:read', 'slates:write'])
  const run = async (id, input = {}, who = agent) => w.registry.run(who, id, { shareId: 'demo', ...input })
  const why = (id, input, who) => run(id, input, who).then(() => assert.fail('it went through'), ({ status, code, message }) => ({ status, code, message }))
  return Object.assign(w, { agent, run, why, notes: () => JSON.stringify(w.slate('demo').nodes) })
}
/** A page with a heading on it, its words as faint as asked. */
const pageOf = (color) => ({ message: 'A sign', operations: [
  { kind: 'add_nodes', count: 1, shape: 'rectangle', ids: ['sign'], x: 3000, y: 0, width: 816, height: 1056, style: { page: { w: 8.5, h: 11, unit: 'in', name: 'Sign' }, backgroundColor: '#ffffff' } },
  { kind: 'add_nodes', count: 1, shape: 'rectangle', ids: ['heading'], x: 3080, y: 120, width: 656, height: 200, text: 'Open day', style: { design: { page: 'sign' }, fontSize: 60, foregroundColor: color, backgroundColor: 'transparent' } },
] })
const wrong = (body) => body.pages.flatMap((page) => page.issues.map((one) => one.code))
const FAINT = '#f4f4f4', DARK = '#1f2933'

test('the design an agent has waiting on a slate is the one it checks, and it is told that it waits', async (t) => {
  const w = await world(t), before = w.notes()
  const started = await w.run('designs.start', POSTER)
  assert.equal(started.status, 202)
  const [page] = started.body.pages
  for (const pageId of [undefined, page.id]) {
    const { status, body } = await w.run('designs.check', pageId ? { pageId } : {})
    assert.equal(status, 200)
    assert.deepEqual(body.pages.map((one) => [one.pageId, one.name, one.waiting]), [[page.id, page.name, true]])
    assert.deepEqual(body.includesWaiting, { suggestions: started.body.suggestion.items.filter((item) => item.kind === 'add').length })
    assert.equal(body.pages[0].unchecked.some((one) => one.what === 'words'), false, 'its words are measured as a kept page\'s are')
  }
  assert.equal(w.notes(), before, 'looking changes nothing')
  // the way it went before: "start one", then "it is there already", and round again
  assert.match((await w.run('designs.start', POSTER)).body.message, /on the slate already/)
  assert.equal((await w.run('designs.check')).status, 200)
})

test('what the check finds on a waiting page is put right before anybody keeps it', async (t) => {
  const w = await world(t)
  await w.run('slates.applyOperations', { expectedRevision: 0, plan: pageOf(FAINT) })
  const first = await w.run('designs.check')
  assert.deepEqual(wrong(first.body), ['contrast'])
  const faint = first.body.pages[0].issues.find((one) => one.code === 'contrast')
  assert.deepEqual(faint.noteIds, ['heading'])
  const fixed = await w.run('slates.applyOperations', { expectedRevision: first.body.revision, plan: { message: 'Darker words', operations: [{ kind: 'update_nodes', target: { ids: faint.noteIds }, changes: { foregroundColor: DARK } }] } })
  assert.equal(fixed.status, 202)
  const second = await w.run('designs.check')
  assert.deepEqual(wrong(second.body), [], JSON.stringify(second.body.pages[0].issues))
  assert.deepEqual([second.body.pages[0].waiting, second.body.includesWaiting], [true, { suggestions: 2 }])
})

test('once it is kept it is a page like any other, and a change that waits on it is counted in or left out', async (t) => {
  const w = await world(t)
  const { body } = await w.run('slates.applyOperations', { expectedRevision: 0, plan: pageOf(DARK) })
  await w.run('suggestions.decide', { actionId: body.suggestion.actionId, decision: 'keep' }, PERSON)
  const kept = (await w.run('designs.check')).body
  assert.deepEqual([wrong(kept), kept.includesWaiting, kept.pages[0].waiting], [[], null, undefined])
  // something of its own elsewhere on the slate is no part of the page
  await w.run('slates.applyOperations', { expectedRevision: w.slate('demo').revision, plan: { message: 'A note', operations: [{ kind: 'add_nodes', count: 1, text: 'By the way' }] } })
  assert.equal((await w.run('designs.check')).body.includesWaiting, null)
  await w.run('slates.applyOperations', { expectedRevision: w.slate('demo').revision, plan: { message: 'Fainter', operations: [{ kind: 'update_nodes', target: { ids: ['heading'] }, changes: { foregroundColor: FAINT } }] } })
  const asSuggested = (await w.run('designs.check')).body
  assert.deepEqual([wrong(asSuggested), asSuggested.includesWaiting, asSuggested.pages[0].waiting], [['contrast'], { suggestions: 1 }, undefined])
  const asSaved = (await w.run('designs.check', { saved: true })).body
  assert.deepEqual([wrong(asSaved), asSaved.includesWaiting], [[], null])
  // a person's own check is of what is on the slate
  assert.deepEqual((await w.run('designs.check', {}, PERSON)).body, asSaved)
})

test('nobody else\'s waiting design is looked at or told of, and "saved" says why its own is not there', async (t) => {
  const w = await world(t)
  const { body } = await w.run('designs.start', POSTER)
  const other = await w.principalFor(['slates:read', 'slates:write'])
  const none = { status: 409, code: 'no_page', message: 'This slate has no page of a design yet. Start one with designs.start.' }
  for (const id of ['designs.check', 'designs.export']) {
    for (const who of [other, PERSON]) assert.deepEqual(await w.why(id, {}, who), none)
    assert.equal((await w.why(id, { pageId: body.pages[0].id }, other)).message.includes(body.pages[0].id), false)
    for (const input of [{ saved: true }, { saved: true, pageId: body.pages[0].id }]) {
      const { status, message } = await w.why(id, input)
      assert.equal(status, 409)
      assert.match(message, /still waits for a person to keep it.*Leave out saved/)
      assert.doesNotMatch(message, /designs\.start/)
    }
  }
  assert.equal((await w.why('designs.check', { pageId: 'nowhere' })).status, 404)
})

test('a page that waits is downloaded once it is kept, and exports.slate is named for a file now, with what it leaves out', async (t) => {
  const w = await world(t)
  const { body } = await w.run('designs.start', POSTER)
  const waits = (await w.run('designs.export')).body
  assert.equal(waits.file, null)
  assert.deepEqual(waits.pages, [{ ...body.pages[0], waiting: true }])
  assert.match(waits.message, /^Keep what waits on the slate first/)
  assert.match(waits.press, /^Press Keep\. /)
  await w.run('suggestions.decide', { actionId: body.suggestion.actionId, decision: 'keep' }, PERSON)
  const kept = (await w.run('designs.export')).body
  assert.deepEqual([kept.message, kept.press, kept.includesWaiting, kept.pages], [EXPORT_WORDS, 'Select the page, then Download on its bar.', null, body.pages])
  for (const { wholeSlate } of [waits, kept]) {
    assert.equal(wholeSlate.method, 'exports.slate')
    assert.ok(w.registry.list().some(({ id }) => id === wholeSlate.method), 'a method that is there')
    for (const word of ['whole slate', 'photos', 'shadows', '15 minutes', 'waits', 'one page for each page of the design', 'without layout or paper']) assert.ok(wholeSlate.message.includes(word), word)
  }
  // what it says of the PDF is what the PDF is (page-file.mjs): the design's pages, or the whole slate where much else lies beside them
  const { nodes } = w.slate('demo'), other = (n) => ({ options: { id: `beside${n}`, xPos: -4000, yPos: n * 200, width: 100, height: 100, text: 'Bring cups' } }), many = [...nodes, ...Array.from({ length: 60 }, (_, n) => other(n))]
  assert.equal(designSheets(nodes).sheets.length, body.pages.length)
  assert.deepEqual([designSheets(many).sheets, /whole slate/.test(designSheets(many).says)], [null, true])
  assert.match(w.registry.list().find(({ id }) => id === 'designs.export').description, /a PDF with one page for each page of the design/)
})

test('with describe and exec alone: started, checked, put right and handed over in one script', async (t) => {
  const w = await world(t)
  const ran = await w.exec.service.run({ principal: w.agent, intent: 'A poster for the bake sale', code: `
    const shareId = 'demo'
    const made = await slatebox.designs.start({ shareId, kind: 'poster', words: 'Bake sale Saturday' })
    const checked = await slatebox.designs.check({ shareId, pageId: made.pages[0].id })
    const file = await slatebox.designs.export({ shareId, pageId: made.pages[0].id })
    return { ok: checked.ok, waits: checked.includesWaiting?.suggestions > 0, say: file.message, url: file.url }` })
  const { result } = ran.body ?? ran
  assert.deepEqual([result?.ok, result?.waits, result?.url], [true, true, 'https://slatebox.test/canvas/demo'], JSON.stringify(ran).slice(0, 800))
})

test('over HTTP the same answer, "saved" included', async (t) => {
  const w = await world(t), call = await w.serve(t), { token } = await w.mint()
  assert.equal((await call('/api/v1/designs', { token, method: 'POST', body: { ...POSTER, shareId: 'demo' } })).status, 202)
  const checked = await call('/api/v1/slates/demo/design-check', { token })
  assert.deepEqual([checked.status, checked.body.pages?.[0].waiting], [200, true], JSON.stringify(checked.body))
  assert.equal((await call('/api/v1/slates/demo/design-check?saved=true', { token })).status, 409)
})
