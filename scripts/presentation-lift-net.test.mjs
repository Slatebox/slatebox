// A step's 3D that cannot be worked out never takes the presentation with it: it is made, saved and counted once, those steps play flat, and
// where somebody asked for 3D they are told. The server's own code with the real meter; the model's answer is a stand-in, and so is the
// planner of 3D where it has to fail (what it does with a slate: presentation-lift-plan.test.mjs).
import { meteor } from './meteor-stubs.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test, { afterEach } from 'node:test'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { chargeProviderCall, installMeter } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'

process.env.SLATEBOX_3D = '1'
const COST = 3000, connection = { connection: { type: 'openai', model: 'm', name: 'Words' }, provider: 'p', scope: 'server' }
let refs = 0, answer = null, broken = []
/** A server file's stand-in: every name it exports does nothing, but what is given here. */
const stand = (key, given = {}) => {
  const file = ['', '.js', '.mjs'].map((ext) => new URL(`../web/app/${key}${ext}`, import.meta.url)).find((url) => /\.m?js$/.test(url.pathname) && existsSync(url)), source = readFileSync(file, 'utf8')
  const names = [...source.matchAll(/^export (?:async )?(?:function\*?|const|let|class) (\w+)/gm)].map((m) => m[1])
  for (const m of source.matchAll(/^export \{([^}]*)\}/gm)) names.push(...m[1].split(',').map((n) => n.trim().split(/\s+as\s+/).pop()).filter(Boolean))
  meteor.mock(key.replace(/\/index\.m?js$/, ''), { ...Object.fromEntries(names.map((name) => [name, () => null])), ...given })
}
stand('server/methods/ai/req', { default: async () => { await chargeProviderCall({ ref: `net-${refs++}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: COST }); return structuredClone(answer) } })
stand('server/metering/meteor', { canStartAI: async () => true, aiRefusal: async () => null, meterSettings: async () => structuredClone(DEFAULT_METERING), proSummaryFor: () => null, meterOn: () => true, bills: null, checkMadeWith() {} })
stand('server/methods/ai/ai-settings', { surfaceOffFor: async () => null, resolveRequestConnection: async () => connection, auxCredential: async () => null, guardedFetch: () => fetch })
stand('server/ai-control/index.mjs', { snapshotHolder: { current: () => null } })
for (const key of ['server/methods/images', 'server/methods/stabilityai', 'server/common/fileStore', 'server/slate-save']) stand(key)
const LIFT = 'imports/ui/components/presentations/liftPlan.mjs', real = await import(`../web/app/${LIFT}?real`), { WHY_FLAT } = real, fails = (name) => (...args) => { if (broken.includes(name)) throw new TypeError('no such place'); return real[name](...args) }
meteor.mock(LIFT, { ...real, liftPlan: fails('liftPlan'), plannedLifts: fails('plannedLifts') })
await import('../web/app/server/permissions.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { db } = meteor
await db.users.insertOne({ _id: 'u1', emails: [{ address: 'a@example.com', verified: true }] })
afterEach(() => installMeter(null))

const line = (id, childId) => ({ id, parentId: 'api', childId })
const note = (id, xPos, yPos, width, height, text, associations = []) => ({ options: { id, xPos, yPos, width, height, text, backgroundColor: '#fde68a', foregroundColor: '#111111', opacity: 1 }, relationships: { associations } })
/** A frame with two notes in it, two beside it, and a line that ends beside a note. */
const NODES = [note('frame', 0, 0, 1000, 400, ''), note('api', 60, 100, 240, 120, 'API', [line('l1', 'db'), line('l2', '__free_l2')]), note('db', 600, 100, 240, 120, 'Database'), note('mail', 1200, 100, 240, 120, 'Mail'), note('queue', 1200, 300, 240, 120, 'Queue')]
const planned = (lift) => ({ json: { name: 'Payments', description: 'How payments run', opening: 'All of it', closing: 'That is all', style: 'editorial', title: 'Payments', segments: [
  { nodeIds: ['api', 'db'], narrative: 'The API writes', duration: 3000, layout: 'group', ...(lift && { lift: { move: 'follow', why: 'The way it goes' } }) }, { nodeIds: ['mail', 'queue'], narrative: 'Mail waits', duration: 3000, layout: 'group' }] } })
const in3D = (steps) => steps.filter(({ lift }) => lift && !lift.off).length
/** Somebody has it made: what they get, what is saved, and what the day counts. */
async function made({ lift = false, brief = '', fail = [], nodes = NODES }) {
  broken = fail; answer = planned(lift)
  const w = await meterWorld({ person: { included: false, pro: false, proPastDue: false, emailVerified: true }, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true }, address: '203.0.113.9' })
  await db.slates.deleteMany({}); await db.slatePresentations.deleteMany({})
  await db.slates.insertOne({ _id: 's1', shareId: 'pay', userId: 'u1', options: { name: 'Payments' }, nodes })
  const { warn, error } = console, said = []; console.warn = () => {}; console.error = (...words) => said.push(words.join(' '))
  try {
    const got = await createPresentationFor({ userId: 'u1', shareId: 'pay', brief }), rows = await db.slatePresentations.find({}).toArray()
    return { got, rows, day: w.stores.counters.get(`user:u1:${dayKey(NOW)}`) || {}, said }
  } finally { Object.assign(console, { warn, error }) }
}

for (const [who, how, told] of [['the agent wants a step in 3D', { lift: true }, undefined], ['somebody asks for it in 3D', { brief: 'Present it in 3D' }, '3D could not be worked out for this slate, so its steps play in 2D.']]) {
  test(`${who}: a slate with a loose line gets it`, async () => {
    const { got, rows } = await made({ ...how, })
    assert.equal(in3D(got.row.viewpoints), 1); assert.equal(rows.length, 1); assert.equal(got.flatHint, undefined)
  })
  test(`${who}, and it cannot be worked out: the presentation is made, saved and counted once, all of it flat`, async () => {
    const { got, rows, day, said } = await made({ ...how, fail: ['liftPlan', 'plannedLifts'] })
    assert.equal(got.automatic, false, 'the agent\'s own plan')
    assert.ok(got.row.viewpoints.length > 3)
    assert.equal(rows.length, 1); assert.equal(in3D(rows[0].viewpoints), 0); assert.equal(in3D(got.row.viewpoints), 0)
    assert.equal(got.flatHint, told)
    assert.deepEqual([day.aiActions, day.freeMicros, day.givenBack ?? 0], [1, COST, 0])
    assert.ok(said.some((words) => /3D of a presentation of slate s1 could not be worked out/.test(words)), 'and the log says of which slate')
  })
}

test('the agent wants a step in 3D that cannot be checked, and somebody asks for 3D: only what the rule chose is in 3D, never the step nobody checked', async () => {
  // the rule itself refuses every step here, so the agent's wish is all there is
  const words = 'every team that sends a payment writes down who asked for it and why it was needed so that anybody can read it again a year later without asking around'
  const wordy = NODES.map((one) => (one.options.text ? { ...one, options: { ...one.options, text: `${one.options.text}: ${words}`, fontSize: 8 } } : one))
  const { got, rows, day } = await made({ lift: true, brief: 'Present it in 3D', fail: ['plannedLifts'], nodes: wordy })
  assert.equal(rows.length, 1); assert.equal(in3D(rows[0].viewpoints), 0); assert.equal(in3D(rows[0].direction.steps), 0); assert.equal(in3D(got.row.viewpoints), 0)
  assert.equal(got.flatHint, WHY_FLAT.words)
  assert.equal(day.aiActions, 1)
})

test('the rule refuses 3D for a slate: whoever asked for it hears why, and nobody else', async () => {
  const bare = NODES.map((one) => ({ ...one, options: { ...one.options, backgroundColor: 'transparent' } }))
  const asked = await made({ brief: 'Present it in 3D', nodes: bare })
  assert.equal(in3D(asked.got.row.viewpoints), 0); assert.equal(asked.got.flatHint, WHY_FLAT.few)
  assert.equal((await made({ nodes: bare })).got.flatHint, undefined)
})
