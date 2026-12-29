// A design copied from the library, opened fresh: the engine's design part has not come to the page yet, and the first thing said to it
// lands all the same. Whatever tries a change out before it lands waits for that part. In a process of its own, as a browser resolves the
// engine (fixtures/design-part-late.mjs): here the part comes with it. And what a person reads when something can't be done.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { COULD_NOT, plainError } from '../web/app/imports/api/common/plain-error.mjs'
import { partSoon } from '../web/app/imports/ui/components/design/partSoon.mjs'
import { NOT_HERE, createDesignTalk } from '../web/app/imports/ui/components/design/talk.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const fresh = async (sentence, how = '') => {
  const { stdout } = await promisify(execFile)(process.execPath, ['--conditions=browser', '--import', './scripts/one-engine.mjs', 'scripts/fixtures/design-part-late.mjs', sentence, how], { cwd: root, encoding: 'utf8', env: { ...process.env, NODE_NO_WARNINGS: '1' } })
  const got = JSON.parse(stdout)
  assert.equal(got.before, false, 'the part must not be there before, or this shows nothing')
  return got
}

test('the first thing said to a fresh copy: their logo comes on it', async () => {
  const { out, again, pictures } = await fresh('put our logo on it', 'twice')
  assert.match(out.reply ?? JSON.stringify(out), /^Your logo is on the .+ It is “fern\.svg” from your team’s brand kit\./)
  // said again it is found there, and no second one lies on it
  assert.match(again, /^There is a logo on it already/)
  assert.equal(pictures, 1)
})
test('the first thing said to a fresh copy: a new line comes on it', async () => {
  const { out, words } = await fresh('add a line that says Doors open at 9')
  assert.doesNotMatch(out.reply ?? JSON.stringify(out), /Operation|engine/)
  assert.ok(words.some((text) => /Doors open at 9/.test(text)), JSON.stringify(out))
})
test('the part cannot be fetched: that is said in plain words, and nothing is on the slate', async () => {
  const { out, words, pictures } = await fresh('put our logo on it', 'lost')
  assert.deepEqual([plainError(out.error), pictures, words.length], [NOT_HERE, 0, 9])
})
test('every way in that can try a change out waits for the part first', async () => {
  for (const [way, args] of Object.entries({ answer: ['x', { turn: 't' }], take: [{}, { turn: 't' }], pick: ['k'], more: [], ready: ['x', { turn: 't' }], refused: [{}, 'x', { turn: 't' }], press: ['background', {}, {}, 't'] })) {
    const asked = [], host = { change() {}, nodes: () => { asked.push('tried'); return [] }, prepare: async (plan) => { asked.push(plan.operations[0].style.design.page ? 'part' : 'no'); throw new Error('stop') }, call: () => asked.push('server'), agent: () => asked.push('agent') }
    await assert.rejects(createDesignTalk(host)[way](...args), { message: NOT_HERE }, way)
    assert.deepEqual(asked, ['part'], way)
  }
})
test('it is fetched by itself once a slate with a design is open and the browser is idle; without a design it is not', async () => {
  const opened = async (lists, fails = false) => {
    let fetched = 0, idle = 0
    const stop = partSoon({ nodes: () => (lists.length > 1 ? lists.shift() : lists[0]), onDesign: (o) => o.sbRole === 'background', every: 1, times: 6, idle: (run) => { idle += 1; run() }, fetch: async () => { fetched += 1; if (fails) throw new Error('offline') } })
    await new Promise((done) => { setTimeout(done, 40) })
    stop()
    return [idle, fetched]
  }
  const paper = [{ options: { sbRole: 'background' } }], plain = [{ options: {} }]
  assert.deepEqual(await opened([undefined, [], paper]), [1, 1])
  assert.deepEqual(await opened([paper], true), [1, 1])
  assert.deepEqual(await opened([plain]), [0, 0])
  assert.deepEqual(await opened([undefined]), [0, 0])
})
test('a person reads the server\'s reason or words made for them, never the engine\'s or the browser\'s', () => {
  const named = (name, message) => Object.assign(new Error(message), { name })
  assert.equal(plainError({ reason: 'That team is full.', message: 'That team is full. [full]' }), 'That team is full.')
  assert.equal(plainError(new Error('No room for another page.')), 'No room for another page.')
  for (const error of [named('OperationPlanError', 'Operation 1 design needs the design part of the engine: await designReady(plan), then apply it.'), new Error('Operation 12 width must be a number.'), { reason: 'Operation 2 has an unsupported kind.' }, new TypeError('x is undefined'), new Error('Failed to fetch dynamically imported module: /x.mjs'), new Error('Importing a module script failed.'), new Error(''), null]) {
    assert.equal(plainError(error), COULD_NOT)
    assert.equal(plainError(error, 'Not kept.'), 'Not kept.')
  }
})
test('the conversation says every failure that way', () => {
  const said = readFileSync(`${root}/web/app/imports/ui/components/NativeCanvasConversation.jsx`, 'utf8'), rest = said.match(/e\.reason \|\| e\.message/g)
  assert.equal(rest, null)
})
