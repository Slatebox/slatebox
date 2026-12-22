// feedback.send (web/app/server/actions/feedback.mjs) and Admin › Feedback (server/feedback/core.mjs):
// an agent's call waits for the person to agree (the exec gate holds it, on a script and on the API route),
// an agent sends text only, a guest sends a few a day, nothing from a slate goes without the person's
// picture, the activity log keeps the kind and where it went (never the words), and only the server's
// administrator reads, changes, replies to or deletes what came in.
// Run: node --test --test-concurrency=1 scripts/feedback-action.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest, execDescription, renderExecTool, TOOL_ONLY_TOOLSETS } from '../web/app/server/actions/client-render.mjs'
import { promotionalWords } from '../web/app/server/actions/agent-surface.mjs'
import { DAILY_CAPS } from '../web/app/server/feedback/core.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { jpegBase64, makeFeedback } from './feedback-test-stores.mjs'

const sha = (text) => createHash('sha256').update(text).digest('hex')
let n = 0
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`

// The registry as the app runs it (DDP and HTTP go through run), with a recording activity log.
function appRegistry(feedback) {
  const entries = []
  const audit = {
    record: async (entry) => { entries.push(entry) },
    flush: async () => {},
    discard: () => {},
  }
  const registry = createAppRegistry({ deps: { feedback: feedback.service }, audit })
  return { registry, entries }
}
const ada = { kind: 'person', userId: 'ada', tokenId: null, scopes: [] }

test('feedback.send: anyone signed in, guests and agents; a write that waits for the person; one typed tool, not an exec line', () => {
  const registry = createAppRegistry()
  const action = registry.get('feedback.send')
  assert.deepEqual(action.principals, ['person', 'guest', 'agent'])
  assert.equal(action.confirm, true)
  assert.equal(action.openWorld, true)
  assert.equal(action.scope, null)
  assert.equal(action.toolset, 'feedback')
  assert.equal(action.bodyLimit, '1536kb')
  assert.deepEqual(action.mounts.http, { method: 'POST', path: '/feedback', operationId: 'sendFeedback' })
  // Restated (project folders, 2026-11-30): tidying a project's folders (organize) is tool-only too.
  // Restated (agent parity, 2026-11-30): drafting a smart component (smartComponents.draft) and reading sign-offs
  // (attestations.list, get) are tool-only too.
  // Restated (agent parity 2): moving a team (team.export, teamImports.*) is an administrator's agent's own step too.
  // Restated (embeds, 2026-11-30): asking for a link's embed code (embeds.get, get_embed) is tool-only too.
  // Restated (dot voting, 2026-11-30): voting and the shared timer (facilitation) are tool-only too.
  // Restated (export, 2026-11-30): exporting a file (exports.slate, exports.presentation) is tool-only too.
  // Restated (sharing safety, 2026-11-30): a link password or end date and the trash (safety) are tool-only too.
  // Restated (infographics, 2026-12-02): infographics.* are tool-only too (client-render.mjs).
  // Restated (knowledge checks, 2026-12-03): learn.* (taking a check and its answers) are tool-only too; education.* (free Pro for teachers) too; LTI classes.* too.
  // Restated (Slatebox Classes, 2026-12-03): classes and school rosters are typed tools too, never exec lines.
  // Restated (library everywhere, 2026-12-05): library packages (packages.catalog/get/import/remote/setSync) are typed tools too.
  assert.deepEqual(TOOL_ONLY_TOOLSETS, ['feedback', 'organize', 'drafting', 'signoffs', 'presenting', 'team', 'embeds', 'facilitation', 'exports', 'safety', 'cards', 'infographics', 'learning', 'education', 'classes', 'packages'])
  const manifest = buildClientManifest(registry)
  const tools = renderExecTool(manifest)
  const tool = tools.typed.find((t) => t.method === 'feedback.send')
  assert.equal(tool.name, 'send_feedback')
  assert.equal(tool.annotations.destructiveHint, false)
  assert.equal(tool.annotations.openWorldHint, true)
  assert.deepEqual(promotionalWords(tool.description + JSON.stringify(tool.inputSchema)), [])
  assert.ok(!tools.exec.description.includes('feedback'), 'not a line of the exec description')
  assert.equal(execDescription(manifest), tools.exec.description)
  assert.ok(manifest.methods.some((m) => m.name === 'feedback.send'), 'still a client method, in describe')
})

test('an agent\'s feedback in a script is held for the person, and sent once they agree', async (t) => {
  const world = makeExecWorld()
  t.after(() => world.close())
  const feedback = makeFeedback({ cloud: true })
  world.deps.feedback = feedback.service
  const principal = await world.principalFor(['slates:read'])
  const gate = world.exec.gate
  const ctx = gate.newContext({ execId: uuid(), principal, surface: 'api', codeSha256: sha('code'), intent: 'send feedback', execKey: 'run-1' })
  const held = await gate.call(ctx, { seq: 1, method: 'feedback.send', input: { text: 'Ada asked for PDF export', kind: 'idea' } })
  assert.equal(held.error.code, 'confirmation_required')
  assert.equal(held.error.status, 409)
  assert.deepEqual(held.error.details.reasons, [{ rule: 'widens_access' }])
  assert.equal(feedback.store.rows.length, 0, 'nothing sent before the person agrees')

  const again = gate.newContext({ execId: uuid(), principal, surface: 'api', codeSha256: sha('code'), intent: 'send feedback', execKey: 'run-1' })
  const claimed = await world.exec.store.claimConfirmation({ id: ctx.held.id, subject: principal.tokenId, codeSha256: sha('code'), execId: again.execId })
  again.confirmation = { id: ctx.held.id, fingerprints: claimed.fingerprints, used: new Set() }
  const sent = await gate.call(again, { seq: 1, method: 'feedback.send', input: { text: 'Ada asked for PDF export', kind: 'idea' } })
  assert.equal(sent.ok, true)
  assert.equal(sent.value.to, 'slatebox')
  assert.equal(feedback.store.rows.length, 1)
  assert.equal(feedback.store.rows[0].via, 'agent')
  assert.equal(feedback.store.rows[0].browser, 'Agent')
})

test('on the API route too: an agent\'s call answers confirmation_required until the person agrees', async (t) => {
  const world = makeExecWorld()
  t.after(() => world.close())
  const feedback = makeFeedback({ cloud: true })
  world.deps.feedback = feedback.service
  const principal = await world.principalFor(['slates:read'])
  await assert.rejects(world.exec.gate.directCall(principal, 'feedback.send', { text: 'From the API' }), { code: 'confirmation_required', status: 409 })
  assert.equal(feedback.store.rows.length, 0)
})

test('an agent sends text only: a picture from an agent is refused at once, not held', async (t) => {
  const world = makeExecWorld()
  t.after(() => world.close())
  const feedback = makeFeedback({ cloud: true })
  world.deps.feedback = feedback.service
  const principal = await world.principalFor(['slates:read'])
  const ctx = world.exec.gate.newContext({ execId: uuid(), principal, surface: 'api', codeSha256: sha('code'), intent: 'x' })
  const refused = await world.exec.gate.call(ctx, { seq: 1, method: 'feedback.send', input: { text: 'Look', screenshot: { type: 'image/jpeg', data: jpegBase64(100) } } })
  assert.equal(refused.error.code, 'no_screenshot')
  assert.equal(ctx.held, null)
  // and the service refuses it whoever asks it directly
  await assert.rejects(feedback.service.submit({ kind: 'agent', userId: 'ada' }, { text: 'Look', screenshot: { type: 'image/jpeg', data: jpegBase64(100) } }), { code: 'no_screenshot' })
  assert.equal(feedback.store.rows.length, 0)
})

test('on a self-hosted server an agent sends to the admin only: to Slatebox is refused before anything is held', async () => {
  const relayed = []
  const feedback = makeFeedback({ cloud: false, relay: { send: async (payload) => { relayed.push(payload); return { id: 'c1' } } } })
  const { registry } = appRegistry(feedback)
  const agent = { kind: 'agent', userId: 'ada', tokenId: 't1', scopes: [] }
  await assert.rejects(registry.admits(agent, 'feedback.send', { text: 'slate notes, word for word', to: 'slatebox' }), { code: 'agent_admin_only' })
  await assert.rejects(feedback.service.submit({ kind: 'agent', userId: 'ada' }, { text: 'slate notes', to: 'slatebox' }), { status: 403, code: 'agent_admin_only' })
  assert.equal(relayed.length, 0, 'nothing left the server')
  // to the admin (the default there) it goes, once the person agrees
  await registry.admits(agent, 'feedback.send', { text: 'Please add a timer' })
  assert.equal((await feedback.service.submit({ kind: 'agent', userId: 'ada' }, { text: 'Please add a timer' })).to, 'admin')
  // and the person, in the app, may still send to Slatebox
  assert.equal((await feedback.service.submit({ kind: 'person', userId: 'ada' }, { text: 'From me', to: 'slatebox' })).to, 'slatebox')
  assert.equal(relayed.length, 1)
})

test('on Slatebox Cloud there is no admin to send to: refused before anything is held', async () => {
  const feedback = makeFeedback({ cloud: true })
  const { registry } = appRegistry(feedback)
  await assert.rejects(registry.admits({ kind: 'agent', userId: 'ada', tokenId: 't1', scopes: [] }, 'feedback.send', { text: 'x', to: 'admin' }), { code: 'no_admin' })
  await assert.rejects(registry.run(ada, 'feedback.send', { text: 'x', to: 'admin' }), { code: 'no_admin', status: 400 })
})

test('a person in the app sends at once (their Send is the agreement); the log keeps its kind and where it went, never the words', async () => {
  const feedback = makeFeedback({ cloud: true })
  const { registry, entries } = appRegistry(feedback)
  const result = await registry.run(ada, 'feedback.send', { text: 'The minimap is lovely', kind: 'idea', page: 'canvas', via: 'app', browser: 'Chrome 131 on macOS' })
  assert.equal(result.status, 201)
  assert.deepEqual(result.body, { id: 'fb1', to: 'slatebox', received: true, mode: 'save' })
  const [row] = feedback.store.rows
  assert.equal(row.source, 'cloud')
  assert.equal(row.userId, 'ada')
  assert.equal(row.contact, null, 'no address unless they ticked OK to contact me')
  assert.deepEqual(entries.map((e) => [e.action, e.scope, e.details]), [['feedback.sent', 'server', { kind: 'idea', to: 'slatebox' }]])
  assert.ok(!JSON.stringify(entries).includes('minimap'), 'the words are never in the log')
})

test('nothing from a slate goes unless the person attached its picture; then only that picture', async () => {
  const feedback = makeFeedback({ cloud: true })
  const { registry } = appRegistry(feedback)
  await registry.run(ada, 'feedback.send', { text: 'No picture', page: 'canvas' })
  const plain = feedback.store.rows[0]
  assert.equal(plain.shotId, null)
  assert.equal(feedback.shots.rows.length, 0)
  for (const key of Object.keys(plain)) assert.ok(!/slate|share|node|org/i.test(key), `no ${key}`)
  await assert.rejects(registry.run(ada, 'feedback.send', { text: 'x', shareId: 'demo' }), { code: 'invalid_request' }, 'a slate is not a field it takes')
  const picture = jpegBase64(400)
  await registry.run(ada, 'feedback.send', { text: 'With picture', page: 'canvas', screenshot: { type: 'image/jpeg', data: picture } })
  const withShot = feedback.store.rows[1]
  assert.equal(feedback.shots.rows.length, 1)
  assert.equal(feedback.shots.rows[0]._id, withShot.shotId)
  assert.equal(feedback.shots.rows[0].data.toString('base64'), picture)
  assert.ok(feedback.shots.rows[0].deleteAfter - feedback.shots.rows[0].createdAt < withShot.deleteAfter - withShot.createdAt, 'pictures are kept for less time than the words')
  await assert.rejects(registry.run(ada, 'feedback.send', { text: 'Fake', screenshot: { type: 'image/jpeg', data: Buffer.from('<svg/>').toString('base64') } }), { status: 400 })
})

test('guests: 3 a day; people: 20 a day; and the same address 30 a day', async () => {
  const feedback = makeFeedback({ cloud: true })
  const guest = { kind: 'guest', userId: 'g1' }
  for (let i = 0; i < DAILY_CAPS.guest; i += 1) await feedback.service.submit(guest, { text: `guest ${i}` })
  await assert.rejects(feedback.service.submit(guest, { text: 'guest over' }), { status: 429, code: 'rate_limited' })
  assert.equal(feedback.store.rows.filter((row) => row.guest).length, DAILY_CAPS.guest)
  await assert.rejects(feedback.service.submit(guest, { text: 'reach me', contactOk: true }), { code: 'invalid' }, 'a guest types an address to be contacted')
  for (let i = 0; i < DAILY_CAPS.person; i += 1) await feedback.service.submit(ada, { text: `ada ${i}` })
  await assert.rejects(feedback.service.submit(ada, { text: 'ada over' }), { code: 'rate_limited' })
  feedback.clock.advance(86_400_000 + 1)
  assert.equal((await feedback.service.submit(ada, { text: 'next day' })).received, true)
  const shared = makeFeedback({ cloud: true })
  for (let i = 0; i < DAILY_CAPS.address; i += 1) await shared.service.submit({ kind: 'person', userId: `p${i}` }, { text: `p ${i}` }, { address: '198.51.100.1' })
  await assert.rejects(shared.service.submit({ kind: 'person', userId: 'late' }, { text: 'late' }, { address: '198.51.100.1' }), { code: 'rate_limited' })
})

test('every guest together: 300 a day (a new guest is free to make); pictures: 300 a day on the server, then sent without', async () => {
  const feedback = makeFeedback({ cloud: true })
  for (let g = 0; g < DAILY_CAPS.guests / DAILY_CAPS.guest; g += 1)
    for (let i = 0; i < DAILY_CAPS.guest; i += 1) await feedback.service.submit({ kind: 'guest', userId: `guest-${g}` }, { text: `g${g} ${i}` })
  await assert.rejects(feedback.service.submit({ kind: 'guest', userId: 'one-more-guest' }, { text: 'and one more' }), { status: 429, code: 'rate_limited' })
  assert.equal((await feedback.service.submit(ada, { text: 'a member still can' })).received, true)
  const pictures = makeFeedback({ cloud: true })
  const at = new Date(pictures.clock.now())
  for (let i = 0; i < DAILY_CAPS.shots; i += 1) pictures.store.rows.push({ _id: `s${i}`, source: 'cloud', userId: `x${i}`, createdAt: at, shotId: `p${i}` })
  await assert.rejects(pictures.service.submit(ada, { text: 'with a picture', screenshot: { type: 'image/jpeg', data: jpegBase64(64) } }), { status: 429, message: /without the picture/ })
  assert.equal((await pictures.service.submit(ada, { text: 'without one' })).received, true)
})

test('an address typed in is not checked: marked so, and a reply to it leaves out what was written', async () => {
  const feedback = makeFeedback({ cloud: true })
  await feedback.service.submit(ada, { text: 'Secret roadmap words', contactOk: true, email: 'someone-else@example.test' })
  assert.deepEqual((await feedback.service.get('admin', 'fb1')).contact, { email: 'someone-else@example.test', verified: false })
  await feedback.service.reply('admin', 'fb1', 'Thanks for writing.')
  assert.equal(feedback.mails[0].to, 'someone-else@example.test')
  assert.ok(!feedback.mails[0].text.includes('Secret roadmap words'), 'never quoted to an address that was typed in')
  // their own account's address, typed in, is theirs
  await feedback.service.submit(ada, { text: 'Mine', contactOk: true, email: 'ADA@example.test' })
  assert.equal((await feedback.service.get('admin', 'fb2')).contact.verified, true)
  // a self-hosted server's own admin replies as that admin, not as the Slatebox team
  const local = makeFeedback({ cloud: false })
  await local.service.submit(ada, { text: 'For my admin', contactOk: true })
  await local.service.reply('admin', 'fb1', 'On it.')
  assert.equal(local.mails[0].subject, 'A reply to your feedback')
  const { feedbackReply } = await import('../web/app/server/email/templates.mjs')
  const mailed = feedbackReply({ excerpt: null, reply: 'On it.', source: 'local', logoUrl: 'https://boards.example.test/logo.png' })
  assert.match(mailed.text, /sent feedback to the admin of your Slatebox server/)
  assert.doesNotMatch(mailed.text, /You wrote:/)
})

test('Admin › Feedback: only the server administrator lists, reads, changes, replies to and deletes', async () => {
  const feedback = makeFeedback({ cloud: true })
  const { service, store, shots, audits, mails } = feedback
  await service.submit(ada, { text: 'Reply to me please', kind: 'question', contactOk: true })
  feedback.clock.advance(60_000)
  await service.submit({ kind: 'person', userId: 'ben' }, { text: 'No contact', screenshot: { type: 'image/jpeg', data: jpegBase64(64) } })
  for (const who of ['ann', null, undefined]) {
    for (const call of [() => service.list(who), () => service.counts(who), () => service.digest(who), () => service.get(who, 'fb1'), () => service.shot(who, 'fb3'),
      () => service.setStatus(who, 'fb1', 'done'), () => service.setTags(who, 'fb1', ['x']), () => service.reply(who, 'fb1', 'hi'), () => service.remove(who, 'fb1')]) {
      await assert.rejects(call(), { status: 403, code: 'denied' })
    }
  }
  const page = await service.list('admin', { status: 'new' })
  assert.deepEqual(page.items.map((item) => item.id), ['fb3', 'fb1'])
  assert.equal(page.counts.new, 2)
  assert.ok(!('addressHash' in page.items[0]) && !('text' in page.items[0]), 'the list shows excerpts, never the address hash')
  const item = await service.get('admin', 'fb1')
  assert.deepEqual(item.contact, { email: 'ada@example.test', verified: true }, 'their account\'s own address')
  assert.equal((await service.shot('admin', 'fb3')).type, 'image/jpeg')

  assert.equal((await service.setStatus('admin', 'fb1', 'planned')).status, 'planned')
  await assert.rejects(service.setStatus('admin', 'fb1', 'maybe'), { code: 'invalid' })
  assert.deepEqual((await service.setTags('admin', 'fb1', ['Export', 'pdf', 'export'])).tags, ['export', 'pdf'])
  assert.deepEqual((await service.list('admin', { tag: 'export' })).items.map((i) => i.id), ['fb1'])

  // a reply only to someone who asked to be contacted, sent when the admin sends it
  assert.equal(mails.length, 0, 'nothing is mailed on its own')
  await service.reply('admin', 'fb1', 'It is planned for January.')
  assert.equal(mails.length, 1)
  assert.equal(mails[0].to, 'ada@example.test')
  await assert.rejects(service.reply('admin', 'fb3', 'Hello'), { status: 409, code: 'no_contact' })
  assert.equal(mails.length, 1)
  assert.equal((await service.get('admin', 'fb1')).replies.length, 1)

  await service.remove('admin', 'fb3')
  assert.equal(await store.get('fb3'), null)
  assert.equal(shots.rows.length, 0, 'its picture goes with it')
  assert.deepEqual(audits.map((a) => a.action), ['feedback.statusChanged', 'feedback.replied', 'feedback.deleted'])
  assert.ok(audits.every((a) => a.scope === 'server' && a.actor.userId === 'admin'))
  assert.ok(!JSON.stringify(audits).includes('January'), 'never the words')
})

test('every path that removes an account removes its feedback: users.delete, a team deleted, a member removed', async () => {
  const { readFileSync } = await import('node:fs')
  const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
  assert.match(read('server/feedback/meteor.js'), /addRemovalHooks\(\{ accountRemoved: removeFeedbackOf \}\)/)
  assert.match(read('server/methods/account-rows.js'), /await removalHooks\.accountRemoved\(userId, how\)/, 'a team deleted, a member removed')
  assert.match(read('server/methods/users.js'), /await removalHooks\.accountRemoved\(user\._id\)/, 'users.delete')
})

test('a server without email cannot reply; a deleted account takes its feedback and pictures; old items are swept', async () => {
  const feedback = makeFeedback({ cloud: true, mail: false })
  await feedback.service.submit(ada, { text: 'Mine', contactOk: true, screenshot: { type: 'image/jpeg', data: jpegBase64(64) } })
  await feedback.service.submit({ kind: 'person', userId: 'ben' }, { text: 'Bens' })
  await assert.rejects(feedback.service.reply('admin', 'fb2', 'hi'), { status: 501, code: 'mail_off' })
  assert.equal(await feedback.service.removeOfUser('ada'), 1)
  assert.deepEqual(feedback.store.rows.map((row) => row.userId), ['ben'])
  assert.equal(feedback.shots.rows.length, 0)
  feedback.clock.advance(25 * 30.4375 * 86_400_000)
  assert.deepEqual(await feedback.service.sweep(), { items: 1, shots: 0 })
  assert.equal(feedback.store.rows.length, 0)
})
