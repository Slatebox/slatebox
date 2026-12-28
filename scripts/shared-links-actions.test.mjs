// links.* on every door: what comes back and in which order, that an agent never makes or ends a public link without the
// person's yes (REST, exec, the tool by name), that the yes covers exactly what was asked about, and a visitor's copy.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-links-actions.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import links from '../web/app/server/actions/links.mjs'
import { mountMcp } from '../web/app/server/mcp/endpoint.mjs'
import { FORMS, agreementWords } from '../web/app/server/shared-links/core.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { mongoUnavailable } from './rooms-mongo.mjs'
import { LATER, ORIGIN, PHOTO, SPOKEN, actionDeps, makeDeck, makeLinksWorld, makeSlate, person } from './shared-links-world.mjs'

const skip = mongoUnavailable()
const ALL_SCOPES = ['slates:read', 'slates:write', 'slates:share']

async function world(t, options) {
  const links = await makeLinksWorld(t, options)
  const server = await links.server()
  const exec = makeExecWorld()
  t.after(() => exec.close())
  Object.assign(exec.deps, actionDeps(links, server))
  const run = (principal, id, input, key) => exec.registry.run(principal, id, input, { idempotencyKey: key }).then((result) => result.body)
  let keys = 0
  const key = () => `key-${(keys += 1)}`
  const share = (principal, input = {}) => run(principal, 'links.share', { shareId: 'plan', ...input }, key())
  return { links, server, exec, run, share, key, count: () => links.db.collection('sharedLinks').countDocuments({ on: true }) }
}

const PHOTO_LEFT_OUT = '1 note holds a picture: the export draws its note without the picture. Download from the slate in Slatebox to keep pictures.'

test('a private slate: its own links for the people on it, and one fact about the rest', { skip }, async (t) => {
  const { run } = await world(t)
  const answer = await run(person('owner'), 'links.get', { shareId: 'plan' })
  assert.deepEqual(answer.links.map((link) => [link.kind, link.format, link.label, link.url, link.access, link.lasts]), [
    ['file', 'png', 'Download PNG', `${ORIGIN}/canvas/plan?download=png`, 'people_on_slate', 'always'],
    ['file', 'pptx', 'Download PowerPoint', `${ORIGIN}/canvas/plan?download=pptx`, 'people_on_slate', 'always'],
    ['present', undefined, 'Present', `${ORIGIN}/canvas/plan?present=1`, 'people_on_slate', 'always'],
    ['edit', undefined, 'Edit in Slatebox', `${ORIGIN}/canvas/plan`, 'people_on_slate', 'always'],
  ])
  assert.match(answer.say, /These open for people on the slate\. A link that anyone can open needs your OK\.$/)
  assert.equal(answer.link, null)
  assert.equal(answer.canShare, true)
  await assert.rejects(run(person('other'), 'links.get', { shareId: 'plan' }), { status: 404 })
})

test('a shared slate: anyone\'s links first, in the fixed order, one ready sentence of at most five', { skip }, async (t) => {
  const { share, run, links } = await world(t)
  const answer = await share(person('owner'))
  const id = answer.link.linkId
  assert.deepEqual(answer.links.map((link) => `${link.label} ${link.access === 'anyone_with_link'}`), ['View diagram true', 'Download PNG true', 'Download PowerPoint true', 'Present true', 'Edit in Slatebox false', 'Download SVG true', 'Download PDF true'])
  assert.equal(answer.links[0].url, `${ORIGIN}/s/${id}`)
  assert.equal(answer.links[1].url, `${ORIGIN}/s/${id}/diagram.png?dl=1`)
  assert.equal(answer.links[1].src, `${ORIGIN}/s/${id}/diagram.png`)
  assert.equal(answer.links[2].url, `${ORIGIN}/s/${id}/slides.pptx`)
  assert.equal(answer.say, `[View diagram](${ORIGIN}/s/${id}) | [Download PNG](${ORIGIN}/s/${id}/diagram.png?dl=1) | [Download PowerPoint](${ORIGIN}/s/${id}/slides.pptx) | [Present](${ORIGIN}/s/${id}/present) | [Edit in Slatebox](${ORIGIN}/canvas/plan). Anyone with these links can open them until the link is turned off. Editing is for people on the slate. ${PHOTO_LEFT_OUT}`)
  assert.equal(answer.link.outdated, false)
  // somebody only opened it on another screen, or changed who may open it: the link shows the same slate
  const save = (revision, fields, properties = []) => links.db.collection('slates').updateOne({ shareId: 'plan' }, { $set: { revision }, $push: { recentTouches: { revision, fields, properties } } })
  await save(8, ['options.viewPort'])
  await save(9, ['options.isPrivate', 'options.isUnlisted'])
  assert.equal((await run(person('owner'), 'links.get', { shareId: 'plan' })).link.outdated, false)
  assert.equal((await run(person('owner'), 'links.list', {})).links[0].outdated, false)
  // a note that changed is seen, though the screen was saved after it
  await save(10, [], [['a', 'text']])
  await save(11, ['options.viewPort'])
  assert.equal((await run(person('owner'), 'links.get', { shareId: 'plan' })).link.outdated, true)
  assert.equal((await run(person('owner'), 'links.list', {})).links[0].outdated, true)
  assert.equal((await share(person('owner'))).link.outdated, false)
  // the slate changed: the link says so, and sharing again puts it right
  await links.db.collection('slates').updateOne({ shareId: 'plan' }, { $inc: { revision: 1 } })
  const later = await run(person('owner'), 'links.get', { shareId: 'plan' })
  assert.equal(later.link.outdated, true)
  assert.equal(later.links[0].outdated, true)
  assert.match(later.say, /The link shows an earlier version of the slate\. /)
  assert.equal((await share(person('owner'))).link.outdated, false)
  const listed = await run(person('owner'), 'links.list', {})
  assert.deepEqual(listed.links.map((row) => [row.linkId, row.kind, row.shareId, row.name, row.url, row.madeBy]), [[id, 'link', 'plan', 'Checkout architecture', `${ORIGIN}/s/${id}`, { kind: 'person', name: null }]])
  assert.deepEqual((await run(person('other'), 'links.list', {})).links, [])
})

test('a file that can never be made is not in the list an agent hands over', { skip }, async (t) => {
  const { share, run, links } = await world(t)
  const { link } = await share(person('owner'))
  const labels = async () => (await run(person('owner'), 'links.get', { shareId: 'plan' })).links.map((row) => `${row.label} ${row.access === 'anyone_with_link'}`)
  const large = (form) => links.db.collection('sharedLinkVersions').updateOne({ linkId: link.linkId }, { $set: { [`files.${form}`]: { state: 'large', at: new Date() } } })
  assert.ok((await labels()).includes('Download PDF true'))
  await large('pdf')
  assert.deepEqual(await labels(), ['View diagram true', 'Download PNG true', 'Download PowerPoint true', 'Present true', 'Edit in Slatebox false', 'Download SVG true'])
  // the people on the slate make theirs in Slatebox
  await large('pptx')
  assert.ok((await labels()).includes('Download PowerPoint false'))
  assert.ok(!(await run(person('owner'), 'links.get', { shareId: 'plan' })).say.includes('/slides.pptx'))
})

test('an agent is told while nobody knows yet whether a large slate can have an SVG, and no longer once it is known', { skip }, async (t) => {
  const { share, run, links } = await world(t)
  const { link, say } = await share(person('owner'))
  assert.doesNotMatch(say, /SVG/, 'made with the link: nothing to say')
  const as = async (change) => {
    await links.db.collection('sharedLinkVersions').updateOne({ linkId: link.linkId }, change)
    return run(person('owner'), 'links.get', { shareId: 'plan' })
  }
  const waits = /The SVG is made when somebody first opens it, and this slate may turn out too large for one\. /
  const unknown = await as({ $unset: { 'files.svg': '' } })
  assert.match(unknown.say, waits)
  assert.ok(unknown.links.some((row) => row.label === 'Download SVG'))
  const never = await as({ $set: { 'files.svg': { state: 'large', at: new Date() } } })
  assert.doesNotMatch(never.say, waits)
  assert.ok(!never.links.some((row) => row.label === 'Download SVG'))
})

test('a reader who may not share sees neither the link nor the invite', { skip }, async (t) => {
  const { share, run, links } = await world(t)
  await share(person('owner'))
  links.invite = { url: `${ORIGIN}/canvas/invite-key`, protected: false }
  links.roles = { editor: 'editor' }
  const theirs = await run(person('editor'), 'links.get', { shareId: 'plan' })
  assert.equal(theirs.link, null)
  assert.equal(theirs.canShare, false)
  assert.ok(!JSON.stringify(theirs).includes('/s/'))
  assert.ok(!JSON.stringify(theirs).includes('invite-key'))
  assert.ok(!theirs.say.includes('needs your OK'))
  const own = await run(person('owner'), 'links.get', { shareId: 'plan' })
  assert.equal(own.links.at(-1).url, `${ORIGIN}/canvas/invite-key`)
  assert.ok(!own.say.includes('invite-key'), 'an invite is never in the sentence')
  links.invite = { url: `${ORIGIN}/canvas/invite-key`, protected: true }
  assert.ok(!JSON.stringify(await run(person('owner'), 'links.get', { shareId: 'plan' })).includes('invite-key'), 'one with a password is not handed on')
})

test('REST: an agent is held with the words of the yes, and the yes covers only what was asked about', { skip }, async (t) => {
  const { exec, links, count } = await world(t)
  const call = await exec.serve(t)
  const { token } = await exec.mint(ALL_SCOPES)
  const ask = (body, key, confirm) => call('/api/v1/slates/plan/shared-link', { token, method: 'POST', key, body, headers: confirm ? { 'slatebox-confirm': confirm } : {} })
  const held = await ask({ forms: ['png'] }, 'one')
  assert.equal(held.status, 409)
  assert.equal(held.body.error.code, 'confirmation_required')
  const { confirmationId, reasons } = held.body.error.details
  assert.equal(reasons[0].rule, 'widens_access')
  assert.match(reasons[0].say, /^Anyone with the link can open "Checkout architecture" as it is now, without an account: a page with the drawing and a PNG\. They cannot make a copy\. It works until it is turned off\. One note's photo is left out\.$/)
  assert.equal(await count(), 0, 'nothing is made before the yes')
  assert.equal((await ask({ forms: ['png', 'pdf'] }, 'two', confirmationId)).body.error.code, 'confirmation_invalid', 'more forms is another question')
  // the person's own window, saved between the question and the yes, asks nothing again
  const before = (await ask({ forms: ['png'] }, 'window')).body.error.details.confirmationId
  await links.db.collection('slates').updateOne({ shareId: 'plan' }, { $inc: { revision: 1 }, $push: { recentTouches: { revision: 8, fields: ['options.viewPort'], properties: [] } } })
  const after = await ask({ forms: ['png'] }, 'window', before)
  assert.equal(after.status, 201, 'the same slate, the same yes')
  await links.db.collection('sharedLinks').deleteMany({})
  const again = (await ask({ forms: ['png'] }, 'three')).body.error.details.confirmationId
  await links.db.collection('slates').updateOne({ shareId: 'plan' }, { $inc: { revision: 1 }, $set: { 'nodes.0.options.text': LATER } })
  assert.equal((await ask({ forms: ['png'] }, 'three', again)).body.error.code, 'confirmation_invalid', 'a slate that changed asks again')
  assert.equal(await count(), 0)
  // a presentation that changed is another question too, where the link plays it
  const playing = (await ask({ forms: ['present'] }, 'deck')).body.error.details.confirmationId
  await links.db.collection('slatePresentations').updateOne({ _id: 'deck1' }, { $inc: { version: 1 }, $set: { updated: new Date(), 'deck.steps.0.title': LATER } })
  assert.equal((await ask({ forms: ['present'] }, 'deck', playing)).body.error.code, 'confirmation_invalid')
  assert.equal(await count(), 0)
  const third = (await ask({ forms: ['png'] }, 'four')).body.error.details.confirmationId
  const made = await ask({ forms: ['png'] }, 'four', third)
  assert.equal(made.status, 201)
  assert.deepEqual(made.body.link.forms, ['view', 'png'])
  assert.deepEqual(made.body.link.madeBy, { kind: 'agent', name: 'Agent' })
  assert.equal((await ask({ forms: ['png'] }, 'four')).body.link.linkId, made.body.link.linkId, 'the same request again is answered, not made twice')
  // adding a form asks again, and so does turning it off
  assert.equal((await ask({ forms: ['png', 'svg'] }, 'five')).body.error.code, 'confirmation_required')
  const off = (key, confirm) => call(`/api/v1/shared-links/${made.body.link.linkId}`, { token, method: 'DELETE', key, headers: confirm ? { 'slatebox-confirm': confirm } : {} })
  const holdOff = await off('six')
  assert.equal(holdOff.body.error.code, 'confirmation_required')
  assert.deepEqual(holdOff.body.error.details.reasons.map(({ rule, say, count }) => ({ rule, say, count })), [{ rule: 'removes', say: 'The link to "Checkout architecture" stops working for everyone who has it, with its files. The slate stays.', count: undefined }])
  assert.equal(await count(), 1)
  assert.equal((await off('six', holdOff.body.error.details.confirmationId)).status, 200)
  assert.equal(await count(), 0)
})

test('the longest question reaches the person whole, its last sentence with it', { skip }, async (t) => {
  const { exec } = await world(t)
  const large = { notes: { shown: 1500, of: 2000 }, lines: { shown: 3000, of: 12000 } }
  const say = agreementWords({ name: 'n'.repeat(200), forms: FORMS, copy: true, endsAt: new Date('2027-09-30T00:00:00Z'), photos: 1999, shortened: 1999, waiting: 1999, missing: large, protectedInvite: true, update: true })
  assert.ok(say.length > 600 && say.endsWith('This link does not ask for the password or end date of the invite link.'))
  exec.deps.sharedLinks = { ...exec.deps.sharedLinks, ask: async () => ({ edit: 'e', say }) }
  const call = await exec.serve(t)
  const { token } = await exec.mint(ALL_SCOPES)
  const held = await call('/api/v1/slates/plan/shared-link', { token, method: 'POST', key: 'long', body: {} })
  assert.equal(held.body.error.details.reasons[0].say, say)
})

test('what the method says of photos: an agent\'s link has none, one the person makes in Slatebox can show them', () => {
  const { description } = links.find((action) => action.id === 'links.share')
  assert.doesNotMatch(description, /photos are never/)
  assert.match(description, /A link an agent makes or updates has none of people's own photos; one the person makes or updates in Slatebox can show them in its picture\./)
})

test('exec and the tool by name hold it the same way; without the sharing permission it is refused', { skip }, async (t) => {
  const { exec, count } = await world(t)
  const principal = await exec.principalFor(ALL_SCOPES)
  const code = 'return await slatebox.links.share({ shareId: "plan", forms: ["png"] })'
  const held = await exec.exec.service.run({ principal, intent: 'share it', code, idempotencyKey: 'k-1' })
  assert.equal(held.status, 'confirmation_required')
  assert.match(held.confirmation.reasons[0].say, /^Anyone with the link can open/)
  assert.equal(await count(), 0)
  const done = await exec.exec.service.run({ principal, intent: 'share it', code, idempotencyKey: 'k-1', confirm: held.confirmation.id })
  assert.equal(done.status, 'completed', JSON.stringify(done.error))
  assert.equal(await count(), 1)

  const app = express()
  mountMcp(app, { express, sdk: { Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema }, registry: exec.registry, manifest: exec.exec.manifest, tools: renderExecTool(exec.exec.manifest), authenticate: exec.authenticate, appOrigin: ORIGIN, version: '1.0', directory: {} })
  const http = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => http.once('listening', resolve))
  t.after(() => new Promise((resolve) => http.close(resolve)))
  const at = async (path, scopes) => {
    const { token } = await exec.mint(scopes)
    const client = new Client({ name: 'test', version: '1.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${http.address().port}${path}`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
    t.after(() => client.close())
    return client
  }
  const mcp = await at('/mcp', ALL_SCOPES)
  const byName = await mcp.callTool({ name: 'share_slate_link', arguments: { shareId: 'plan', forms: ['png', 'pdf'] } })
  assert.equal(byName.structuredContent.status, 'confirmation_required')
  assert.match(byName.content[0].text, /Anyone with the link can open "Checkout architecture"/, 'the agent has the words to ask with')
  const links = await mcp.callTool({ name: 'get_slate_links', arguments: { shareId: 'plan' } })
  assert.match(links.content[0].text, /\/s\//)
  const noShare = await (await at('/mcp', ['slates:read', 'slates:write'])).callTool({ name: 'share_slate_link', arguments: { shareId: 'plan' } })
  assert.match(noShare.content[0].text, /insufficient_scope|slates:share/)
  const apps = await (await at('/mcp/apps', ALL_SCOPES)).callTool({ name: 'share_slate_link', arguments: { shareId: 'plan' } })
  assert.match(apps.content[0].text, /^unknown_tool/)
})

test('what would be refused is refused at once, never after a yes', { skip }, async (t) => {
  const { exec, links } = await world(t, { slates: [makeSlate(), makeSlate({ _id: 'slate-2', shareId: 'essay', userId: 'student' }), makeSlate({ _id: 'slate-3', shareId: 'theirs', userId: 'other', options: { isPublic: true } })], decks: [] })
  const call = await exec.serve(t)
  const ask = async (userId, shareId, body = {}) => {
    const { token } = await exec.mint(ALL_SCOPES, userId)
    const { status, body: said } = await call(`/api/v1/slates/${shareId}/shared-link`, { token, method: 'POST', key: `${userId}-${shareId}`, body })
    return [status, said.error.code]
  }
  exec.users.docs.push({ _id: 'student' })
  assert.deepEqual(await ask('student', 'essay'), [403, 'classroom_blocked'])
  assert.deepEqual(await ask('owner', 'theirs'), [403, 'forbidden'], 'a public slate of somebody else')
  assert.deepEqual(await ask('owner', 'plan', { forms: ['present'] }), [409, 'no_presentation'])
  assert.deepEqual(await ask('owner', 'plan', { in3d: true }), [409, 'no_3d'])
  await links.db.collection('slates').updateOne({ shareId: 'plan' }, { $set: { 'options.allowCopy': false } })
  assert.deepEqual(await ask('owner', 'plan', { copy: true }), [409, 'copy_off'])
  assert.equal(await links.db.collection('sharedLinks').countDocuments(), 0)
})

test('a copy is what the link shows, private to its maker, only while the owner allows it', { skip }, async (t) => {
  const { run, share, links, exec } = await world(t)
  const guest = { kind: 'guest', userId: 'guest', scopes: [] }
  const plain = await share(person('owner'))
  await assert.rejects(run(guest, 'links.copy', { linkId: plain.link.linkId }), { status: 403, code: 'copy_off' })
  const { link } = await share(person('owner'), { copy: true })
  await links.db.collection('slates').updateOne({ shareId: 'plan' }, { $set: { 'nodes.0.options.text': LATER }, $inc: { revision: 1 } })
  exec.deps.classCopyMark = async ({ slateId }) => (slateId === 'slate-1' ? { classCopy: true } : {})
  const made = await run(guest, 'links.copy', { linkId: link.linkId })
  const { row, deck } = exec.deps.created[0]
  assert.equal(row.shareId, made.shareId)
  assert.equal(row.userId, 'guest')
  assert.equal(row.options.isPrivate, true)
  assert.equal(row.classCopy, true, 'it knows that it was made from a class slate')
  assert.equal(row.nodes.length, 3)
  assert.equal(deck.viewpoints.length, 2)
  const all = JSON.stringify([row, deck])
  for (const secret of [LATER, SPOKEN, PHOTO, 'owner', '"plan"', 'slate-1', 'deck1', link.linkId]) assert.ok(!all.includes(secret), secret)
  await links.db.collection('slates').updateOne({ shareId: 'plan' }, { $set: { 'options.allowCopy': false } })
  await assert.rejects(run(guest, 'links.copy', { linkId: link.linkId }), { status: 403, code: 'copy_off' }, "the owner's switch wins")
  await run(person('owner'), 'links.turnOff', { linkId: 'plan' })
  await assert.rejects(run(guest, 'links.copy', { linkId: link.linkId }), { status: 410 })
  await assert.rejects(run({ ...guest, kind: 'agent', tokenId: 't', scopes: ALL_SCOPES }, 'links.copy', { linkId: link.linkId }), { status: 403 })
})

test('a published presentation is in the list and is taken down from it', { skip }, async (t) => {
  const { run } = await world(t, { decks: [makeDeck({ isPublished: true })] })
  const { links } = await run(person('owner'), 'links.list', {})
  assert.deepEqual(links.map((row) => [row.linkId, row.kind, row.url]), [['p_deck1', 'presentation', `${ORIGIN}/present/plan`]])
  await assert.rejects(run(person('other'), 'links.turnOff', { linkId: links[0].linkId }), { status: 404 })
  assert.equal((await run(person('owner'), 'links.turnOff', { linkId: links[0].linkId })).off, true)
  assert.deepEqual((await run(person('owner'), 'links.list', {})).links, [])
})

test('shared links turned off on a server: none is made or copied, and an old one can still be ended', async () => {
  const registry = createAppRegistry({ sharedLinks: false, deps: { sharedLinks: { idFor: async () => 'x', turnOff: async () => ({ linkId: 'x', say: 'The link is off.' }) } } })
  await assert.rejects(registry.run(person('owner'), 'links.share', { shareId: 'plan' }, { idempotencyKey: 'k' }), { status: 501, message: 'Shared links are turned off on this server.' })
  await assert.rejects(registry.run(person('owner'), 'links.copy', { linkId: 'a' }), { status: 501 })
  assert.equal((await registry.run(person('owner'), 'links.turnOff', { linkId: 'x' })).body.off, true)
})

test('turning off is refused by its own first look, before the words of a question are read', { skip }, async (t) => {
  const { share, exec } = await world(t)
  const { link } = await share(person('owner'))
  const turnOff = links.find((action) => action.id === 'links.turnOff')
  const look = (who, linkId) => turnOff.precheck(person(who), { linkId }, { deps: exec.deps })
  for (const linkId of [link.linkId, 'plan', 'NoSuchLinkAtAll0000000']) await assert.rejects(look('other', linkId), { status: 404, code: 'not_found' }, linkId)
  await look('owner', link.linkId)
})

test('turning a link off: the question names the slate and what stops, and somebody else\'s link is refused before anyone is asked', { skip }, async (t) => {
  const { exec, share, count, links } = await world(t, { decks: [makeDeck({ isPublished: true })] })
  const { link } = await share(person('owner'))
  const call = await exec.serve(t)
  const off = async (userId, linkId, key, confirm) => {
    const { token } = await exec.mint(ALL_SCOPES, userId)
    return call(`/api/v1/shared-links/${linkId}`, { token, method: 'DELETE', key, headers: confirm ? { 'slatebox-confirm': confirm } : {} })
  }
  exec.users.docs.push({ _id: 'other' })
  for (const named of [link.linkId, 'plan', 'p_deck1', 'NoSuchLinkAtAll0000000', 'p_none']) {
    const answer = await off('other', named, `other-${named}`)
    assert.deepEqual([answer.status, answer.body.error.code], [404, 'not_found'], `${named}: not theirs reads as not there, and nothing is held`)
  }
  const { token } = await exec.mint(ALL_SCOPES)
  const mine = (linkId, key, confirm) => call(`/api/v1/shared-links/${linkId}`, { token, method: 'DELETE', key, headers: confirm ? { 'slatebox-confirm': confirm } : {} })
  const asked = async (linkId, key) => { const { body } = await mine(linkId, key); return { say: body.error.details.reasons[0].say, id: body.error.details.confirmationId } }
  const deck = await asked('p_deck1', 'deck')
  assert.equal(deck.say, 'The published presentation "Checkout talk" stops playing for everyone who has its link. The slate and the presentation stay.')
  assert.equal((await mine('p_deck1', 'deck', deck.id)).body.say, 'The presentation is no longer published: its link no longer plays it for anyone. The slate and the presentation stay.')
  assert.equal(await count(), 1, 'the link is another matter')
  // named by the slate: the yes is for the link it has now, not for one made later
  const first = await asked('plan', 'slate')
  assert.equal(first.say, 'The link to "Checkout architecture" stops working for everyone who has it, with its files and presentation. The slate stays.')
  await links.db.collection('sharedLinks').deleteMany({})
  await share(person('owner'))
  assert.equal((await mine('plan', 'slate', first.id)).body.error.code, 'confirmation_invalid')
  const now = await asked('plan', 'now')
  const done = await mine('plan', 'now', now.id)
  assert.equal(done.body.say, 'The link is off: it no longer opens for anyone, and its files and presentation went with it. The slate stays.')
  assert.equal(await count(), 0)
  assert.equal((await mine('plan', 'now')).body.say, done.body.say, 'the same request again is answered')
})
