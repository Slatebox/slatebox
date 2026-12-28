// Typed words on the New slate page of a self-hosted server: a talk with the agent where the server has a model and the
// person may use it, a board of their words everywhere else. No model is asked outside this machine: the first box has none,
// then a key for a provider whose address leads nowhere; the second asks a stand-in that runs in this test.
//   SLATEBOX_IMAGE=<image> PLAYWRIGHT_FROM=<package.json with @playwright/test> node --import ./scripts/one-engine.mjs --test self-host/tests/start-talk.test.mjs
// SHOTS=<folder>: a picture of every step, at 1440 and at 390 wide.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, test } from 'node:test'
import { FIRST_ADMIN, cleanup, freePort, logs, inspect, ready, start, waitFor } from './lib.mjs'
import { closeChrome, createSlate, person } from './slate.mjs'

const WORDS = 'Decide which launch tasks we do this week'
const hostAccess = ['--add-host', 'host.docker.internal:host-gateway']
const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

after(async () => {
  await closeChrome()
  await cleanup()
})

const call = (page, method, ...args) => page.evaluate(([method, args]) => window.Meteor.callAsync(method, ...args), [method, args])
async function member(address, email, options = WIDE) {
  const who = await person(options)
  await createSlate(who.page, address)
  await call(who.page, 'users.identify', { firstName: 'Mia', lastName: 'Member', email, password: 'member password 42' })
  return who
}
async function signedIn(address, { email, password }, options = WIDE) {
  const who = await person(options)
  await who.page.goto(address + '/login')
  await who.page.waitForFunction(() => window.Meteor?.loginWithPassword, null, { timeout: 60_000 })
  await who.page.evaluate(([mail, word]) => new Promise((resolve, reject) =>
    window.Meteor.loginWithPassword(mail, word, error => (error ? reject(error) : resolve()))), [email, password])
  return who
}

/** Their words on /new, as a person types them; what opened: 'talk' (Ask Slatebox with the words as its first line) or 'board'. */
async function typeWords(who, address, shot) {
  const { page } = who
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(address + '/new?again=1')
  await page.locator('[data-first-text]').first().fill(WORDS)
  await page.getByRole('button', { name: 'Make it' }).first().click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60_000 })
  const shareId = new URL(page.url()).pathname.split('/')[2]
  const slate = await waitFor(async () => (await call(page, 'slates.open', { shareId }).catch(() => null))?.slateBase, { timeout: 30, what: 'the new slate' })
  const opened = slate.options?.startTalk ? 'talk' : slate.creative?.model?.kind === 'workshop' ? 'board' : 'nothing'
  const panel = page.locator('[data-start-talk-panel]')
  if (opened === 'talk') {
    await panel.waitFor({ timeout: 30_000 })
    await panel.locator('[data-chat-turn="you"]').first().getByText(WORDS).waitFor({ timeout: 15_000 })
  } else {
    // the board's cards are drawn, and no talk is opened beside it
    await page.waitForFunction(() => window.__slateboxInstances?.some(one => one.element?.id === 'slateCanvas'), null, { timeout: 60_000 })
    assert.equal(await panel.count(), 0, 'no talk beside a board')
  }
  if (process.env.SHOTS) {
    await page.waitForTimeout(2500)
    await page.screenshot({ path: `${process.env.SHOTS}/${shot}.png` })
  }
  assert.deepEqual(errors, [], 'no error on the page')
  return { opened, slate, panel }
}

test('no key: a member’s and a guest’s words build a board; a key added in Admin opens the talk, with no restart', async () => {
  // the provider’s address leads to the container itself: the key is never sent anywhere
  const box = await start({ args: ['--add-host', 'api.meta.ai:127.0.0.1'] })
  await ready(box)
  const began = await inspect(box.id, '{{.State.StartedAt}}')
  const mia = await member(box.url, 'mia@example.test'), phone = await person(PHONE)
  try {
    assert.equal((await typeWords(mia, box.url, '1-no-key-member-1440')).opened, 'board')
    assert.equal((await typeWords(phone, box.url, '1-no-key-guest-390')).opened, 'board')

    const admin = await signedIn(box.url, FIRST_ADMIN)
    try {
      // what Admin > AI > Add a key sends: a new server has its first provider already, without a key
      const { providers } = await call(admin.page, 'ai.control.get', {})
      assert.ok(providers.some(one => one.id === 'meta'), 'a new server has its first provider')
      await call(admin.page, 'ai.keys.add', { provider: 'meta', apiKey: 'sk-test-start-talk-0000000001' })
      await admin.page.waitForTimeout(10_000)
      assert.equal((await typeWords(admin, box.url, '2-key-added-admin-1440')).opened, 'talk')
    } finally { await admin.close() }
    assert.equal((await typeWords(mia, box.url, '2-key-added-member-1440')).opened, 'talk')
    assert.equal(await inspect(box.id, '{{.State.StartedAt}}'), began, 'the container was not restarted')

    // a guest: a board still, and no error
    const guest = await person(WIDE)
    try { assert.equal((await typeWords(guest, box.url, '3-key-added-guest-1440')).opened, 'board') } finally { await guest.close() }
    assert.ok(!(await logs(box.id)).includes('sk-test-start-talk-0000000001'), 'the key is not logged')
  } finally {
    await mia.close()
    await phone.close()
  }
})

/** A stand-in for a model: it asks one question with two answers to tap, streamed or whole, as it is asked. */
async function standIn() {
  const asked = []
  const server = createServer((request, response) => {
    let text = ''
    request.on('data', chunk => { text += chunk })
    request.on('end', () => {
      const body = text ? JSON.parse(text) : {}
      asked.push(body)
      const tool = body.tools?.[0]?.function?.name
      const args = JSON.stringify({ question: 'Who takes part in the launch?', suggestions: ['Our team', 'Two teams'] })
      const calls = tool ? [{ index: 0, id: 'call_1', type: 'function', function: { name: tool, arguments: args } }] : undefined
      const usage = { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 }
      const base = { id: 'one', created: 1, model: body.model }
      if (body.stream) {
        response.writeHead(200, { 'content-type': 'text/event-stream' })
        const send = data => response.write(`data: ${JSON.stringify({ ...base, object: 'chat.completion.chunk', ...data })}\n\n`)
        send({ choices: [{ index: 0, delta: { role: 'assistant', content: tool ? null : 'Hello', ...(calls && { tool_calls: calls }) }, finish_reason: null }] })
        send({ choices: [{ index: 0, delta: {}, finish_reason: tool ? 'tool_calls' : 'stop' }], usage })
        response.end('data: [DONE]\n\n')
      } else {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ ...base, object: 'chat.completion', usage,
          choices: [{ index: 0, finish_reason: tool ? 'tool_calls' : 'stop', message: { role: 'assistant', content: tool ? null : 'Hello', ...(calls && { tool_calls: calls }) } }] }))
      }
    })
  })
  const port = await freePort()
  await new Promise(resolve => server.listen(port, '0.0.0.0', resolve))
  return { asked, env: { SLATEBOX_AI_URL: `http://host.docker.internal:${port}/v1`, SLATEBOX_AI_MODEL: 'slatebox-local', SLATEBOX_AI_KEY: 'test-endpoint-token' }, close: () => new Promise(resolve => server.close(resolve)) }
}

test('a model from the start: the agent asks its first question, on a wide screen and on a phone', async () => {
  const model = await standIn()
  try {
    const box = await start({ env: model.env, args: hostAccess })
    await ready(box)
    for (const [shot, options] of [['4-model-member-1440', WIDE], ['4-model-member-390', PHONE]]) {
      const who = await member(box.url, `${shot}@example.test`, options)
      try {
        const { opened, panel } = await typeWords(who, box.url, shot)
        assert.equal(opened, 'talk')
        await panel.getByText('Who takes part in the launch?').first().waitFor({ timeout: 30_000 })
        await panel.locator('[data-start-talk-chip="Our team"]').waitFor({ timeout: 10_000 })
      } finally { await who.close() }
    }
    assert.ok(model.asked.length >= 2, 'the server’s own model was asked')
  } finally { await model.close() }
})

test('SLATEBOX_START_TEXT_TALK=off: the container starts, and words build a board although a model answers', async () => {
  const model = await standIn()
  try {
    const box = await start({ env: { ...model.env, SLATEBOX_START_TEXT_TALK: 'off' }, args: hostAccess })
    await ready(box)
    const mia = await member(box.url, 'mia@example.test')
    try { assert.equal((await typeWords(mia, box.url, '5-turned-off-1440')).opened, 'board') } finally { await mia.close() }
  } finally { await model.close() }
})
