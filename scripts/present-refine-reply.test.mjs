// Saying what you want of a presentation to the agent (2026-12-29): it is told which step is on the screen, it answers with one
// sentence, and a plan that is the one there already makes no version and costs nothing. With a stand-in for the model.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/present-refine-reply.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { planFunctions, sanitizeLayout } from '../web/app/server/methods/presentationRequest.mjs'
import { NOTHING_CHANGED, freeWhenNothingMade, placeNow, replyOf, samePlan, stepOnScreen } from '../web/app/server/methods/presentationReply.mjs'

const answers = [], tries = { left: true, added: 0 }
let sent = []
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, copyS3Object() {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, openS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, photoKind: () => 'png', cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
meteor.mock('server/methods/ai/req', { default: async (opts) => { sent.push(opts); return answers.shift() ?? { abort: true, abortMessage: 'no provider in this test' } } })
meteor.mock('server/methods/ai/ai-settings', { auxCredential: async () => null, resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch })
meteor.mock('server/design/meteor', { freeTries: { count: async () => (tries.left ? 0 : 5), add: async () => { tries.added += 1 }, most: () => 5 } })
meteor.Meteor.settings = { public: { env: 'dev' }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' } }
await import('../web/app/server/methods/presentations.js')
const { db } = meteor
const quiet = async (fn) => { const { log, error, warn, info } = console; console.log = console.error = console.warn = console.info = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn, info }) } }

const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 160, height: 80 }, relationships: { associations: [] } })
const FOUR = [note('a', 'Launch', 0, 0), note('b', 'Goals', 300, 0), note('c', 'Risks', 0, 400), note('d', 'Next steps', 300, 400)]
const answer = (more = {}, first = 3000) => ({ json: { content: [{ type: 'tool_use', id: 't1', input: {
  name: 'Launch', description: 'The launch', opening: 'All of it', closing: 'And that is it', style: 'calm', title: 'The launch',
  segments: [{ nodeIds: ['a', 'b'], narrative: 'Why', duration: first, layout: 'group' }, { nodeIds: ['c', 'd'], narrative: 'What next', duration: 3000, layout: 'group' }], ...more,
} }] } })
const ask = (more = {}) => quiet(() => meteor.call('presentations.analyze', { userId: 'ana' }, { slate: { shareId: 'four', name: 'Launch' }, presentationData: JSON.stringify(slateLayout({ options: {}, nodes: FOUR }).layout), ...more }))
const decks = () => db.slatePresentations.find({ slateShareId: 'four' }, { sort: { version: 1 } }).toArray()
const lastSaid = () => sent.at(-1).prompts.at(-1).content.at(-1).text

beforeEach(async () => {
  meteor.resetDb(); answers.length = 0; sent = []; tries.left = true; tries.added = 0
  await db.users.insertOne({ _id: 'ana', profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 's1', shareId: 'four', userId: 'ana', options: { name: 'Launch' }, nodes: FOUR })
  answers.push(answer()); await ask()
})

test('the step on the screen goes along with the sentence, by its notes, and the words said stay as they are', async () => {
  const steps = (await decks())[0].viewpoints, at = steps.findIndex(({ nodeIds }) => [nodeIds].flat().join() === 'a,b')
  assert.ok(at > 0)
  answers.push(answer({ changes: true, reply: 'Step 2 stays twice as long.' }, 6000))
  await ask({ refinementMessage: 'slower here', onStep: at, onVersion: 1 })
  assert.ok(lastSaid().startsWith('slower here'))
  assert.match(lastSaid(), new RegExp(`"step":${at},"of":${steps.length - 1},"layout":"[a-zA-Z]+","notes":\\["a","b"\\]`))
  // none on the screen, one that is not there: nothing is made up
  for (const onStep of [undefined, -1, 99]) { answers.push(answer({ changes: true, reply: 'x' }, 7000)); await ask({ refinementMessage: 'slower here', onStep, onVersion: (await decks()).length }); assert.equal(lastSaid(), 'slower here') }
})

test('what the agent changed is said in its own sentence, with a new version', async () => {
  answers.push(answer({ changes: true, reply: ' Schritt 2 bleibt\n doppelt so lange stehen. ' }, 6000))
  const got = await ask({ refinementMessage: 'hier langsamer' })
  assert.equal(got.version, 2); assert.equal(got.reply, 'Schritt 2 bleibt doppelt so lange stehen.'); assert.equal(got.unchanged, undefined)
  assert.equal((await decks()).length, 2); assert.equal(tries.added, 0)
})

test('what cannot be done makes no version, says so, and what is there stays', async () => {
  const before = JSON.stringify(await decks())
  answers.push({ json: { content: [{ type: 'tool_use', id: 't2', input: { changes: false, reply: 'A note cannot drive off the slate in a presentation.', name: '', description: '', opening: '', segments: [], closing: '', style: 'calm', title: '' } }] } })
  const got = await ask({ refinementMessage: 'make the parcel drive off' })
  assert.deepEqual(got, { unchanged: true, reply: `${NOTHING_CHANGED} A note cannot drive off the slate in a presentation.` })
  assert.equal(JSON.stringify(await decks()), before)
})

test('the same plan again makes no version either, whatever the agent says it did', async () => {
  const before = JSON.stringify(await decks())
  answers.push(answer({ changes: true, reply: 'The last step has stars behind it now.' }))
  const got = await ask({ refinementMessage: 'stars behind the last step' })
  assert.equal(got.unchanged, true); assert.ok(got.reply.startsWith(NOTHING_CHANGED)); assert.doesNotMatch(got.reply, /stars/)
  assert.equal(JSON.stringify(await decks()), before)
})

test('one that says no change and brings another plan all the same changes nothing', async () => {
  const before = JSON.stringify(await decks())
  answers.push(answer({ changes: false, reply: 'That cannot be done here.' }, 9000))
  assert.equal((await ask({ refinementMessage: 'spin the notes' })).unchanged, true)
  assert.equal(JSON.stringify(await decks()), before)
})

test('only a refinement is asked for its reply; an answer without one is told in our words', async () => {
  const keys = (refining) => { const [{ parameters }] = planFunctions(undefined, { solids: false, refining }); return [Object.keys(parameters.properties), parameters.required] }
  for (const list of keys(false)) assert.ok(!list.includes('reply') && !list.includes('changes'))
  for (const list of keys(true)) assert.ok(list.includes('reply') && list.includes('changes'))
  assert.ok(!sent[0].functions[0].parameters.properties.reply)
  answers.push(answer({}, 6000))
  assert.equal((await ask({ refinementMessage: 'slower' })).reply, 'The presentation is changed.')
})

test('no answer of ours speaks of cost, and the agent is told not to: past the free tries of a day it would not be true', async () => {
  const COST = /\bfree\b|charg|cost|credit|paid|\bpay|\$/i, none = () => ({ json: { content: [{ type: 'tool_use', id: 't3', input: { changes: false, segments: [] } }] } })
  for (const left of [true, false]) {
    tries.left = left
    for (const one of [none(), answer({ changes: true, reply: 'It has stars now.' })]) { answers.push(one); const { unchanged, reply } = await ask({ refinementMessage: 'stars' }); assert.equal(unchanged, true); assert.doesNotMatch(reply, COST) }
  }
  answers.push(answer({}, 6100)); assert.doesNotMatch((await ask({ refinementMessage: 'slower' })).reply, COST)
  assert.match(planFunctions(undefined, { solids: false, refining: true })[0].parameters.properties.reply.description, /Nothing about cost/)
})

test('nothing made is charged nothing, a few times a day; made is charged', async () => {
  const run = async ({ result, fails, count = 0 }) => {
    const log = [], counted = async (fn) => { try { const got = await fn(); log.push('counted'); return got } catch (error) { log.push('given back'); throw error } }
    const deps = { hold: () => { log.push('held'); return true }, settle: async (made) => { log.push(made ? 'charged' : 'free') }, tries: async () => ({ count: async () => count, add: async () => { log.push('one free try') }, most: () => 5 }), overspent: async () => false }
    const got = await freeWhenNothingMade(counted, 'ana', deps)(async () => { if (fails) throw new Error('no plan'); return result }).catch((error) => error.message)
    return { got, log }
  }
  const same = { unchanged: true, reply: 'x' }
  assert.deepEqual(await run({ result: { plan: 1 } }), { got: { plan: 1 }, log: ['held', 'charged', 'counted'] })
  assert.deepEqual(await run({ result: same }), { got: same, log: ['held', 'free', 'one free try', 'given back'] })
  assert.deepEqual(await run({ fails: true }), { got: 'no plan', log: ['held', 'free', 'one free try', 'given back'] })
  // past the day's free tries it counts as any request does
  assert.deepEqual(await run({ result: same, count: 5 }), { got: same, log: ['counted'] })
})

test('plans are compared by what is seen of them', () => {
  const step = { sid: 'x1', nodeIds: ['a'], narrative: 'Why', duration: 3000, layout: 'focus', lift: { turn: 5, chosen: '3d' } }, deck = (more) => ({ viewpoints: [{ ...step, ...more }], direction: { title: 'T', steps: [{ ...step, ...more }] } })
  assert.equal(samePlan(deck(), deck({ sid: 'y9', lift: { chosen: '3d', turn: 5 }, kicker: '', headline: null })), true)
  for (const more of [{ duration: 4000 }, { narrative: 'Why now' }, { nodeIds: ['a', 'b'] }, { layout: 'group' }, { lift: { turn: 6, chosen: '3d' } }, { image: { query: 'sun' } }]) assert.equal(samePlan(deck(), deck(more)), false, JSON.stringify(more))
  assert.equal(samePlan(null, deck()), false)
  assert.equal(replyOf({ reply: `${'long '.repeat(100)}` }).length <= 240, true)
  assert.equal(replyOf({ reply: 7 }), '')
  assert.equal(stepOnScreen([], 0), null)
})

test('a call from an open page of before, without the step or with nothing in its place, is answered as it was', async () => {
  for (const onStep of [null, '2', 1.5]) { answers.push(answer({ changes: true, reply: 'x' }, 6000 + sent.length)); assert.equal((await ask({ refinementMessage: 'slower', onStep })).reply, 'x'); assert.equal(lastSaid(), 'slower') }
})

const seg = (a, b) => [{ nodeIds: ['a', 'b'], narrative: 'Why', duration: 3000, layout: 'group', ...a }, { nodeIds: ['c', 'd'], narrative: 'What next', duration: 3000, layout: 'group', ...b }]
const notesOf = ({ speakerNotes }) => (speakerNotes ?? []).map(({ text }) => text)

test('a new name, another description and speaker notes are changes too', async () => {
  const wish = async (more) => { answers.push(answer({ changes: true, reply: 'Done.', ...more })); return ask({ refinementMessage: 'as I say' }) }
  let got = await wish({ name: 'Winter launch' })
  assert.equal(got.version, 2); assert.equal(got.reply, 'Only the name was changed.'); assert.equal((await decks()).at(-1).name, 'Winter launch')
  got = await wish({ name: 'Winter launch', description: 'All about it' })
  assert.equal(got.version, 3); assert.equal((await decks()).at(-1).description, 'All about it')
  const same = { name: 'Winter launch', description: 'All about it' }
  got = await wish({ ...same, segments: seg({ speakerNotes: 'Say hello and explain why we launch.' }) })
  assert.equal(got.version, 4); assert.deepEqual(notesOf((await decks()).at(-1)), ['Say hello and explain why we launch.'])
  // words that are there stay the presenter's, so other ones for the same step are no change, and it says so
  got = await wish({ ...same, segments: seg({ speakerNotes: 'Other words.' }) })
  assert.equal(got.unchanged, true); assert.equal((await decks()).length, 4)
  assert.equal((await wish(same)).unchanged, true)
})

test('where only words beside the steps differ, it is said in our own: a sentence about a step would not be true', async () => {
  // the reader's trial: the agent claims stars, and has only worded the description anew
  const claim = 'The last step has stars behind it now.', wish = async (more) => { answers.push(answer({ changes: true, reply: claim, ...more })); return (await ask({ refinementMessage: 'stars behind the last step' })).reply }
  assert.equal(await wish({ description: 'The launch, step by step' }), 'Only the description was changed.')
  assert.equal(await wish({ description: 'The launch, step by step', segments: seg({ speakerNotes: 'Say hello.' }) }), 'Only the speaker notes were changed.')
  assert.equal(await wish({ name: 'Winter', description: 'All of it', segments: seg({}, { speakerNotes: 'Say goodbye.' }) }), 'Only the name, the description and the speaker notes were changed.')
  assert.equal(await wish({ name: 'Summer', description: 'All of it', segments: seg({ duration: 6000 }) }), claim, 'a step is another one: its own sentence')
})

test('after "your slate has changed" the presentation takes the slate as it is now, whatever the agent answers', async () => {
  const kinds = [['moved', note('b', 'Goals', 900, 250)], ['colored', { ...note('b', 'Goals', 300, 0), options: { ...note('b', 'Goals', 300, 0).options, backgroundColor: '#ff0000' } }], ['reworded', note('b', 'Goals of 2027', 300, 0)]]
  for (const [what, now] of kinds) for (const changes of [true, false]) {
    const nodes = FOUR.map((one) => (one.options.id === 'b' ? now : one)), presentationData = JSON.stringify(slateLayout({ options: {}, nodes }).layout), before = (await decks()).length
    await db.slates.updateOne({ _id: 's1' }, { $set: { nodes } })
    answers.push(answer({ changes, reply: 'All of its notes are in it.' }))
    const got = await ask({ refinementMessage: 'My slate has changed, so please plan fresh viewpoints from its notes as they are now.', slateChanged: true, onStep: 1, onVersion: before, presentationData })
    const all = await decks(), last = all.at(-1)
    assert.equal(got.unchanged, undefined, what); assert.equal(got.version, before + 1, what); assert.equal(got.reply, 'All of its notes are in it.')
    assert.equal(all.length, before + 1); assert.equal(last.presentationData, JSON.stringify(sanitizeLayout(presentationData).layout), what)
    // it is not asked whether there is anything to change, and no single step is named as the one meant
    const { parameters } = sent.at(-1).functions[0]
    assert.ok(!parameters.properties.changes && !parameters.required.includes('changes') && parameters.required.includes('reply'))
    assert.doesNotMatch(lastSaid(), /On the screen as they say this/)
  }
})

test('with an older version open the step said is the one seen there, never the newest one\'s of that number', async () => {
  answers.push(answer({ changes: true, reply: 'The other way round.', segments: seg().reverse() })); await ask({ refinementMessage: 'the other way round' })
  const [v1, v2] = await decks(), at = (row, ids) => row.viewpoints.findIndex(({ nodeIds }) => [nodeIds].flat().join() === ids), seen = at(v1, 'c,d'), now = at(v2, 'c,d')
  assert.ok(seen > 0 && now > 0 && seen !== now)
  const slower = async (more) => { answers.push(answer({ changes: false, reply: 'x' })); await ask({ refinementMessage: 'slower here', ...more }); return lastSaid() }
  assert.match(await slower({ onStep: seen, onVersion: 1 }), new RegExp(`"step":${now},.*"notes":\\["c","d"\\]`))
  assert.match(await slower({ onStep: seen, onVersion: 2 }), /"notes":\["a","b"\]/)
  // a version that is not there or not said, and a step the newest one has no more: none is named
  for (const onVersion of [undefined, null, 7, '1']) assert.equal(await slower({ onStep: seen, onVersion }), 'slower here')
  answers.push(answer({ changes: true, reply: 'One step.', segments: seg().slice(0, 1) })); await ask({ refinementMessage: 'only the first' })
  assert.ok(at((await decks()).at(-1), 'c,d') < 0)
  assert.equal(await slower({ onStep: seen, onVersion: 1 }), 'slower here')
  // by its lasting name first; a name that only counts places is none, and where two could be it, it is neither
  const step = (sid, ...nodeIds) => ({ sid, nodeIds }), names = ['q1w2e3r4t5y6', '_title']
  for (const name of names) assert.equal(placeNow([step('s0', 'a'), step(name, 'b')], step(name, 'a')), 1)
  assert.equal(placeNow([step('s0', 'a'), step('s1', 'b')], step('s0', 'b')), 1)
  assert.equal(placeNow([step('s0', 'a'), step('s1', 'a')], step('s0', 'a')), -1)
  assert.equal(placeNow([step('s0', 'a')], undefined), -1)
})

test('where a part of the wish can be done, the agent is asked to do that part and to name the rest', () => {
  const { changes, reply } = planFunctions(undefined, { solids: false, refining: true })[0].parameters.properties
  assert.match(changes.description, /any part of it/); assert.match(changes.description, /false only when/)
  assert.match(reply.description, /what of it cannot be done/)
})
