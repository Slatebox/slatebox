// "The words are too long here" is about the step on the screen (the walk on TEST, 2026-12-31: the agent shortened the step before
// it): only the steps that are meant change, whatever the agent's plan changes, and the answer says which did. The steps are made
// from the agent's sections, so step 3 here is the closer look out of the section that is step 2. With a stand-in for the model.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/present-one-step.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { changedSteps, wholeTo } from '../web/app/server/methods/presentationHold.mjs'
import { saidOfSteps } from '../web/app/server/methods/presentationReply.mjs'

const answers = [], tries = { added: 0 }
let sent = []
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, copyS3Object() {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, openS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, photoKind: () => 'png', cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
meteor.mock('server/methods/ai/req', { default: async (opts) => { sent.push(opts); return answers.shift() ?? { abort: true, abortMessage: 'no provider in this test' } } })
meteor.mock('server/methods/ai/ai-settings', { aiSettings: async () => null, auxCredential: async () => null, resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch })
meteor.mock('server/design/meteor', { freeTries: { count: async () => 0, add: async () => { tries.added += 1 }, most: () => 5 } })
meteor.Meteor.settings = { public: { env: 'dev' }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' } }
await import('../web/app/server/methods/presentations.js')
const { db } = meteor
const { saveDeck } = await import('../web/app/server/methods/presentations.js')
const quiet = async (fn) => { const { log, error, warn, info } = console; console.log = console.error = console.warn = console.info = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn, info }) } }

const IDS = [...'abcdef'], NAMES = ['Customer asks for a refund', 'We check the order', 'Parcel comes back', 'Warehouse looks at it', 'Money goes back', 'Customer hears from us']
const NODES = IDS.map((id, i) => ({ options: { id, text: NAMES[i], xPos: i * 260, yPos: 0, width: 200, height: 50 }, relationships: { associations: IDS[i + 1] ? [{ targetId: IDS[i + 1] }] : [] } }))
const DIVE = { nodeIds: ['a', 'b', 'c'], narrative: 'Request, check, and the parcel returns', duration: 4000, layout: 'dive', detail: { label: '1', fine: 'It starts here', caption: 'First link in the chain' } }
const LAST = { nodeIds: ['d', 'e', 'f'], narrative: 'Inspection, repayment, and an answer', duration: 4000, layout: 'group' }
const plan = ({ dive = {}, last = {}, segments, ...more } = {}) => ({ json: { content: [{ type: 'tool_use', id: 't1', input: {
  name: 'Refund journey', description: 'A refund', opening: 'All of it', closing: 'One request, one reply', style: 'calm', title: 'Refund journey',
  segments: segments ?? [{ nodeIds: IDS, narrative: 'The whole refund story', duration: 4000, layout: 'overview' }, { ...DIVE, ...dive }, { ...LAST, ...last }, { nodeIds: IDS, narrative: 'Back to its source', duration: 4000, layout: 'trace' }],
  ...more } }] } })
const ask = (more = {}) => quiet(() => meteor.call('presentations.analyze', { userId: 'ana' }, { slate: { shareId: 'refund', name: 'Refund' }, presentationData: JSON.stringify(slateLayout({ options: {}, nodes: NODES }).layout), ...more }))
const decks = () => db.slatePresentations.find({ slateShareId: 'refund' }, { sort: { version: 1 } }).toArray()
const steps = async () => (await decks()).at(-1).viewpoints
const words = async () => (await steps()).map(({ narrative }) => narrative)
/** Said on step `at`: what the agent answers, and what comes of it. */
const say = async (at, refinementMessage, answer) => { answers.push(plan({ changes: true, reply: 'Done.', ...answer })); return ask({ refinementMessage, onStep: at, onVersion: (await decks()).length }) }
const swap = (list, at, text) => list.map((one, i) => (i === at ? text : one))
const DETAIL = { ...DIVE.detail, caption: 'It starts' }
let first, was

beforeEach(async () => {
  meteor.resetDb(); answers.length = 0; sent = []; tries.added = 0
  await db.users.insertOne({ _id: 'ana', profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 's1', shareId: 'refund', userId: 'ana', options: { name: 'Refund' }, nodes: NODES })
  answers.push(plan()); await ask()
  first = await steps(); was = await words()
  assert.deepEqual([first[2].layout, was[2], first[3].layout, was[3], [first[3].nodeIds].flat().join()], ['dive', DIVE.narrative, 'dive', 'First link in the chain', 'a'])
})

test('the walk on TEST: said on the closer look, its own words change and the step before it stays', async () => {
  const got = await say(3, 'the words are too long here, make them shorter', { about: [3], dive: { narrative: 'Ask, check, return', detail: DETAIL }, reply: 'Shortened steps 2 and 3.', changedSteps: 'Changed steps' })
  assert.equal(got.version, 2)
  assert.deepEqual(await words(), swap(was, 3, 'It starts'))
  assert.equal(got.reply, 'Changed steps: 3.', 'its sentence speaks of what was put back')
})

test('where only another step was changed, nothing is kept, nothing is counted, and it says so', async () => {
  const before = JSON.stringify(await decks())
  const got = await say(3, 'the words are too long here, make them shorter', { about: [3], dive: { narrative: 'Ask, check, return' }, reply: 'Shortened the step.' })
  assert.equal(got.unchanged, true); assert.match(got.reply, /^Nothing was changed\./); assert.doesNotMatch(got.reply, /Shortened/)
  assert.equal(JSON.stringify(await decks()), before); assert.equal(tries.added, 1)
})

test('of one step nothing else of the plan goes along: other steps, the title, the ending, the style, the name, the notes', async () => {
  const [old] = await decks()
  const got = await say(2, 'slower here', { about: [2], dive: { duration: 6000, speakerNotes: 'Mine.' }, last: { narrative: 'Other words', duration: 9000, layout: 'sweep', speakerNotes: 'Not asked for.' }, name: 'Other', description: 'Other', title: 'Other', subtitle: 'Other', closing: 'Other', style: 'bold' })
  const now = (await decks()).at(-1)
  assert.equal(got.version, 2)
  assert.deepEqual(now.viewpoints.map(({ duration }) => duration), swap(old.viewpoints.map(({ duration }) => duration), 2, 6000))
  for (const at of old.viewpoints.keys()) if (at !== 2) assert.deepEqual(now.viewpoints[at], old.viewpoints[at], `step ${at}`)
  assert.deepEqual([now.name, now.description, now.direction.title, now.direction.subtitle, now.direction.closing, now.style], [old.name, old.description, old.direction.title, old.direction.subtitle, old.direction.closing, old.style])
  assert.deepEqual(now.speakerNotes.map(({ text }) => text), ['Mine.'])
  // and what the page plays of it, made again from its direction, is the same
  assert.deepEqual(now.direction.steps.filter((_step, at) => at !== 1), old.direction.steps.filter((_step, at) => at !== 1))
})

test('the title, the ending and a closer look at one note are steps like the others', async () => {
  const last = first.length - 1
  await say(0, 'another title', { about: [0], title: 'Money back', closing: 'Other' })
  assert.equal((await decks()).at(-1).direction.title, 'Money back'); assert.equal((await decks()).at(-1).direction.closing, 'One request, one reply')
  await say(last, 'another ending', { about: [last], title: 'Other', closing: 'All settled' })
  assert.deepEqual(await words(), swap(was, last, 'All settled')); assert.equal((await decks()).at(-1).direction.title, 'Money back')
})

test('a step they name is that step, and it is said with its number; a taken-out one takes no other along', async () => {
  const at = was.indexOf(LAST.narrative)
  const got = await say(3, `shorten step ${at}`, { about: [at], last: { narrative: 'Checked and paid' }, reply: `Step ${at} is shorter.` })
  assert.deepEqual(await words(), swap(was, at, 'Checked and paid')); assert.equal(got.reply, `Step ${at} is shorter. Changed steps: ${at}.`)
  const out = await say(3, 'take this one out', { about: [3], takenOut: [3], dive: { detail: undefined }, last: { narrative: 'Checked and paid' } })
  assert.equal(out.reply, 'Done. Taken out: step 3, First link in the chain.')
  assert.deepEqual(await words(), swap(was, at, 'Checked and paid').filter((_one, k) => k !== 3))
})

test('the whole presentation changes as a whole, and every changed step is named: a wrong "all" is seen at once', async () => {
  const at = was.indexOf(LAST.narrative)
  const got = await say(2, 'shorter everywhere', { about: [], dive: { narrative: 'Ask, check, return', detail: DETAIL }, last: { narrative: 'Checked and paid' }, reply: 'Alles ist kürzer.', changedSteps: 'Geänderte Schritte:' })
  assert.deepEqual(await words(), swap(swap(swap(was, 2, 'Ask, check, return'), 3, 'It starts'), at, 'Checked and paid'))
  assert.equal(got.reply, `Alles ist kürzer. Geänderte Schritte: 2, 3, ${at}.`)
  // the one on the screen alone needs no number
  assert.equal((await say(2, 'back', { about: [2], dive: { detail: DETAIL }, last: { narrative: 'Checked and paid' }, reply: 'Done.' })).reply, 'Done.')
  // steps that are not there, or none said: read as the whole, and named all the same
  for (const about of [[99], ['2'], undefined]) { const said = await say(2, 'x', { about, last: { narrative: `Paid ${sent.length}` } }); assert.match(said.reply, new RegExp(`Changed steps: .*\\b${at}\\b`)) }
})

test('"nothing was changed" is in their language too, and never a line that is no such sentence', async () => {
  const none = async (nothing) => { answers.push({ json: { content: [{ type: 'tool_use', id: 't2', input: { changes: false, about: [2], reply: 'Das geht hier nicht.', nothing, segments: [] } }] } }); return (await ask({ refinementMessage: 'dreh das', onStep: 2, onVersion: 1 })).reply }
  assert.equal(await none('Nichts wurde geändert'), 'Nichts wurde geändert. Das geht hier nicht.')
  for (const odd of [undefined, 7, '', 'x'.repeat(80), 'Schritt 3 ist kürzer.']) assert.equal(await none(odd), 'Nothing was changed. Das geht hier nicht.')
})

test('the agent is told what of its plan every step is, and has to say which are meant', async () => {
  await say(3, 'shorter here', { about: [3], dive: { detail: DETAIL } })
  const { prompts, functions } = sent.at(-1), text = prompts.at(-1).content.at(-1).text, told = JSON.parse(/as they say this: (\{.*\})\. Steps are/.exec(text)[1])
  assert.equal(told.step, 3); assert.deepEqual(told.steps.slice(0, 4), [[0, 'title'], [1, 'segment', IDS], [2, 'segment', ['a', 'b', 'c']], [3, 'detail of the segment at step 2']]); assert.deepEqual(told.steps.at(-1), [first.length - 1, 'ending'])
  assert.ok(functions[0].parameters.required.includes('about'))
  answers.push(plan({ changes: true, reply: 'x', dive: { duration: 7000 } })); await ask({ refinementMessage: 'slower' })
  assert.ok(!functions[0].parameters.properties.about === false && !sent.at(-1).functions[0].parameters.properties.about, 'asked only where a step is on the screen')
})

// A presentation as the agent often makes it: every section its own. Slatebox puts its closer looks at one note in between.
const SEG = (nodeIds, narrative, layout = 'group', more = {}) => ({ nodeIds, narrative, duration: 4000, layout, ...more })
const F = [SEG(IDS, 'All', 'overview'), SEG(['a', 'b'], 'Request'), SEG(['c'], 'Parcel', 'hero'), SEG(['d', 'e'], 'Money'), SEG(['f'], 'Answer', 'hero'), SEG(IDS, 'Again', 'trace')]
const five = async () => { await db.slatePresentations.deleteMany({}); await db.slatePresentationConversations?.deleteMany?.({}); answers.push(plan({ segments: F })); await ask(); return words() }
const at = (list, one) => { const k = list.indexOf(one); assert.ok(k > 0, `${one} in ${list}`); return k }
/** The words in `now` without those named: what is there of the others, in their order. */
const others = (list, ...names) => list.filter((one) => !names.includes(one))

test('a step split in two is both halves in its place, and no other step moves or goes', async () => {
  const old = await five(), k = at(old, 'Money')
  const halves = [SEG(['d'], 'Warehouse first'), SEG(['e'], 'Then the money')]
  const got = await say(k, 'split this step in two', { about: [k], segments: [F[0], F[1], F[2], ...halves, F[4], F[5]] }), now = await words()
  assert.equal(got.version, 2); assert.equal(now.indexOf('Then the money'), now.indexOf('Warehouse first') + 1)
  assert.deepEqual(others(now, 'Warehouse first', 'Then the money'), others(old, 'Money')); assert.match(got.reply, /Changed steps: /)
  // the deck of the walk too, where the split step has a closer look: its words stay
  await db.slatePresentations.deleteMany({}); answers.push(plan()); await ask()
  const got2 = await say(2, 'split this step in two', { about: [2], segments: [SEG(IDS, 'The whole refund story', 'overview'), SEG(['a'], 'Request'), SEG(['b', 'c'], 'Check and parcel'), LAST, SEG(IDS, 'Back to its source', 'trace')] }), after = await words()
  assert.equal(got2.version, 2); assert.deepEqual(others(after, 'Request', 'Check and parcel'), others(was, DIVE.narrative))
})

test('two steps put together are one, also where the agent forgets to say that one goes', async () => {
  for (const takenOut of [undefined, 'said']) {
    const old = await five(), [a, b] = [at(old, 'Request'), at(old, 'Parcel')]
    const got = await say(a, 'put this and the parcel together', { about: [a, b], ...(takenOut && { takenOut: [b] }), segments: [F[0], SEG(['a', 'b', 'c'], 'Request and parcel'), F[3], F[4], F[5]] })
    assert.equal(got.version, 2); assert.deepEqual(others(await words(), 'Request and parcel'), others(old, 'Request', 'Parcel')); assert.equal((await words()).filter((one) => one === 'Request and parcel').length, 1)
  }
})

test('a step moved is at its new place with its closer look, and all others stand in their order', async () => {
  const old = await five(), k = at(old, 'Money')
  const got = await say(k, 'move this before the parcel', { about: [k], segments: [F[0], F[1], F[3], F[2], F[4], F[5]] }), now = await words()
  assert.equal(got.version, 2); assert.ok(now.indexOf('Money') < now.indexOf('Parcel') && now.indexOf('Money') > now.indexOf('Request')); assert.match(got.reply, new RegExp(`Changed steps: .*\\b${now.indexOf('Money')}\\b`))
  assert.deepEqual([...now].sort(), [...old].sort()); assert.deepEqual(['All', 'Request', 'Parcel', 'Answer', 'Again'].map((one) => now.indexOf(one)).every((one, i, all) => !i || all[i - 1] < one), true)
})

test('a new step stands beside the one it was asked for at, and only that one', async () => {
  const old = await five(), k = at(old, 'Money')
  const got = await say(k, 'add a step on the check after this', { about: [k], added: 1, segments: [F[0], { ...F[1], narrative: 'Not asked for' }, F[2], F[3], SEG(['b', 'c'], 'The check once more'), F[4], F[5]] }), now = await words()
  assert.equal(got.version, 2); assert.deepEqual(others(now, 'The check once more'), old); assert.ok(now.indexOf('The check once more') > now.indexOf('Money') && now.indexOf('The check once more') < now.indexOf('Answer'))
})

test('other notes on a step are that step, never a step less', async () => {
  const old = await five(), k = at(old, 'Money')
  await say(k, 'show only the money here', { about: [k], segments: [F[0], F[1], F[2], SEG(['e'], 'Only money'), F[4], F[5]] })
  assert.deepEqual(await words(), swap(old, k, 'Only money'))
})

test('a step goes only where it was asked to: one the plan has left out stays', async () => {
  const old = await five(), k = at(old, 'Money'), without = { about: [k], segments: [F[0], F[1], F[2], F[4], F[5]] }
  const before = JSON.stringify(await decks())
  assert.equal((await say(k, 'shorter here', without)).unchanged, true); assert.equal(JSON.stringify(await decks()), before)
  assert.equal((await say(k, 'take this out', { ...without, takenOut: [k] })).version, 2); assert.deepEqual(await words(), others(old, 'Money'))
  // one it names as going is meant too, and is said; one that is not named stays
  const now = await words(), here = at(now, 'Parcel'), got = await say(here, 'shorter here, and without the first one', { about: [here], takenOut: [1], segments: [F[2], F[5]] })
  assert.deepEqual(await words(), others(now, 'All')); assert.equal(got.reply, 'Taken out: step 1, All.')
})

test('everywhere: a step the plan has left out without a word stays as it was; one it names goes, and the answer says which', async () => {
  const old = await five(), k = at(old, 'Money'), before = (await decks()).at(-1).viewpoints, money = before[k]
  const all = { about: [], segments: [F[0], { ...F[1], narrative: 'Ask' }, { ...F[2], narrative: 'Back' }, { ...F[4], narrative: 'Reply' }, F[5]], reply: 'Alles ist kürzer.' }
  const short = (list) => list.map((one) => ({ Request: 'Ask', Parcel: 'Back', Answer: 'Reply' })[one] ?? one)
  const got = await say(1, 'kürzer', { ...all, changedSteps: 'Geänderte Schritte', gone: 'Entfernt: Schritt', kept: 'Behalten:' })
  assert.equal(got.version, 2); assert.deepEqual(await words(), short(old)); assert.deepEqual((await steps())[k], money, 'as it was, to the last field')
  assert.match(got.reply, /^Geänderte Schritte: [\d, -]+\. Behalten: Money\.$/, 'its own sentence speaks of a presentation without that step'); assert.doesNotMatch(got.reply, new RegExp(`\\b${k}\\b`))
  // named: gone, and said by its number and its words, in their language
  await five()
  const said = await say(1, 'kürzer', { ...all, takenOut: [k], changedSteps: 'Geänderte Schritte', gone: 'Entfernt: Schritt' })
  assert.equal(said.version, 2); assert.deepEqual(await words(), others(short(old), 'Money', NAMES[3]), 'and Slatebox\'s own closer look at it with it')
  assert.match(said.reply, new RegExp(`^Alles ist kürzer\\. Geänderte Schritte: [\\d, -]+\\. Entfernt: Schritt ${k}, Money; ${k + 1}, ${NAMES[3]}\\.$`))
})

test('everywhere: where only a step was left out in silence, nothing is changed and nothing is kept', async () => {
  const old = await five(), k = at(old, 'Money'), before = JSON.stringify(await decks())
  const got = await say(1, 'better', { about: [], segments: [F[0], F[1], F[2], F[4], F[5]], reply: 'Took out the money.' })
  assert.equal(got.unchanged, true); assert.doesNotMatch(got.reply, /money/); assert.equal(JSON.stringify(await decks()), before)
  // named alone: that one goes, no other
  const said = await say(1, 'make it shorter', { about: [], takenOut: [k], segments: [F[0], F[1], F[2], F[4], F[5]], reply: 'Shorter.' })
  assert.deepEqual(await words(), others(old, 'Money', NAMES[3])); assert.equal(said.reply, `Shorter. Taken out: step ${k}, Money; ${k + 1}, ${NAMES[3]}.`)
})

test('everywhere: steps put together or written anew are not doubled, and a closer look that goes with neither stays', async () => {
  const old = await five(), k = at(old, 'Parcel')
  const got = await say(1, 'fewer steps', { about: [], segments: [F[0], SEG(['a', 'b', 'c'], 'Request and parcel'), F[3], F[4], F[5]], reply: 'Shorter.' })
  assert.deepEqual(others(await words(), 'Request and parcel'), others(old, 'Request', 'Parcel')); assert.match(got.reply, new RegExp(`Taken out: step ${k}, Parcel\\.$`), 'joined: its words are gone, so it is said')
  await five(); const split = await say(1, 'other words', { about: [], segments: [F[0], F[1], F[2], SEG(['d'], 'Warehouse first'), SEG(['e'], 'Then the money'), F[4], F[5]] })
  assert.deepEqual(others(await words(), 'Warehouse first', 'Then the money'), others(old, 'Money', NAMES[3])); assert.match(split.reply, /^Done\. Changed steps: [\d, -]+\.$/, 'every one that is not there has a new one in its place')
  // the walk's presentation: the closer look at step 3 is left out in silence
  await db.slatePresentations.deleteMany({}); answers.push(plan()); await ask()
  await say(1, 'shorter', { about: [], dive: { narrative: 'Ask, check, return', detail: undefined }, last: { narrative: 'Checked and paid' } })
  assert.deepEqual(await words(), swap(swap(was, 2, 'Ask, check, return'), was.indexOf(LAST.narrative), 'Checked and paid'))
})

test('a step whose small line only counts on is not a changed one', () => {
  // (the agent numbers them itself: one step more in front, and "04 · First leg" is "05 · First leg", as on TEST)
  const row = (n, more = {}) => ({ viewpoints: [{ sid: 'x', nodeIds: ['a'], narrative: 'Leg', layout: 'group', kicker: `0${n} · First leg`, ...more }], direction: { steps: [{ sid: 'x', nodeIds: ['a'], caption: 'Leg', layout: 'group', kicker: `0${n} · First leg`, ...more }] } })
  assert.deepEqual(changedSteps(row(4), row(5)), []); assert.deepEqual(changedSteps(row(4), row(4, { kicker: '04 · Last leg' })), [0])
  // a number that means something is a change
  for (const [was, now] of [['24-hour help', '48-hour help'], ['3.5 million homes', '4.5 million homes'], ['10:30 Break', '11:30 Break'], ['24 - 7 help', '12 - 7 help']]) assert.deepEqual(changedSteps(row(4, { kicker: was }), row(4, { kicker: now })), [0], now)
})

test('what is put back in front stands behind the title', () => {
  const step = (sid, id, layout) => ({ sid, nodeIds: [id].flat(), narrative: sid, duration: 4000, layout }), list = [step('_title', IDS, 'title'), ...['a', 'b', 'c', 'd'].map((id) => step(`own-${id}`, id, 'group')), step('_finale', IDS, 'finale')]
  const { viewpoints, kept } = wholeTo({ viewpoints: list }, { viewpoints: list.filter(({ sid }) => sid !== 'own-a').map(({ sid: _sid, ...one }) => one) }, [], null)
  assert.deepEqual([viewpoints.map(({ sid }) => sid), kept], [list.map(({ sid }) => sid), [[1, 'own-a']]])
})

test('the title and the ending are always there: named as going they stay, and the answer says that', async () => {
  const old = await five(), last = old.length - 1
  const got = await say(1, 'shorter, and no title and no ending', { about: [], takenOut: [0, last], segments: F.map((one) => (one.narrative === 'Money' ? { ...one, narrative: 'Cash' } : one)) })
  assert.deepEqual(await words(), swap(old, at(old, 'Money'), 'Cash')); assert.match(got.reply, /^Changed steps: \d\. Kept: Refund journey; One request, one reply\.$/)
  assert.equal((await say(1, 'no title', { about: [0], takenOut: [0], segments: F.map((one) => (one.narrative === 'Money' ? { ...one, narrative: 'Cash' } : one)) })).unchanged, true)
  // its words are gone: then nothing of it is kept
  assert.doesNotMatch((await say(1, 'without the ending', { about: [last], takenOut: [last], closing: '', segments: F })).reply, /Kept/)
})

test('a step put together with one that is only named as going is one step with it', async () => {
  const old = await five(), [a, b] = [at(old, 'Request'), at(old, 'Parcel')]
  // the joined one carries the words of the one before, or of the one that goes: it is there once either way
  for (const said of ['Request and parcel', 'Request', 'Parcel']) {
    const now = await five(); await say(a, 'put this and the next one together', { about: [a], takenOut: [b], segments: [F[0], SEG(['a', 'b', 'c'], said), F[3], F[4], F[5]] })
    assert.deepEqual(others(await words(), 'Request and parcel', 'Request', 'Parcel'), others(now, 'Request', 'Parcel'), said); assert.equal((await words()).filter((one) => one === said).length, 1, said); assert.equal((await words()).length, old.length - 1, said)
  }
})

test('only the most important steps: what the agent plans stays, also where its list names those as going, and Slatebox puts none of its own in', async () => {
  // (as on TEST, 2026-12-31: every step from 2 on was named, the comparison and the close were in the plan, and three closer looks of Slatebox's own were all that was left)
  // (the closer look at the money that was there before stays with its step where nobody names it)
  for (const [some, look] of [[(old) => old.slice(1, -1).map((_one, k) => k + 1).slice(1), []], [(old) => [at(old, 'Request'), at(old, 'Parcel'), at(old, 'Again')], [NAMES[3]]]]) {
    const old = await five(), got = await say(1, 'only the most important steps', { about: [], takenOut: some(old), segments: [F[0], F[3], F[4]], reply: 'Only these.' })
    assert.deepEqual(await words(), [old[0], 'All', 'Money', ...look, 'Answer', old.at(-1)]); assert.match(got.reply, /^Only these\. .*Taken out: .*Request/); assert.doesNotMatch(got.reply, /Money|Answer/)
  }
})

test('a list of steps that go names too many: what is planned stays, whether the agent calls them meant or not', async () => {
  for (const [segments, there] of [[[F[0], F[3], F[5]], ['All', 'Money', 'Again']], [[F[0], F[1], F[4]], ['All', 'Request', 'Answer']]]) for (const meant of [true, false]) {
    const old = await five(), most = old.slice(1, -1).map((_one, k) => k + 1).slice(1)
    await say(1, 'only the most important steps', { about: meant ? most : [], takenOut: most, segments })
    assert.deepEqual((await words()).filter((one) => !NAMES.includes(one) && !one.startsWith('Next: ')), [old[0], ...there, old.at(-1)], `about ${meant ? 'the same' : 'empty'}`)
  }
  // only the wide shot in front is left out, and Slatebox puts one in again
  const wide = await five(); await say(1, 'without the overview', { about: [], takenOut: [1, at(wide, 'Request'), at(wide, 'Answer')], segments: F.slice(1) })
  for (const one of ['Request', 'Parcel', 'Money', 'Answer']) assert.ok((await words()).includes(one), one)
  // everything but the money
  const old = await five(), k = at(old, 'Money'), rest = old.slice(1, -1).map((_one, i) => i + 1).filter((i) => i !== k)
  await say(k, 'everything but this one goes', { about: rest, takenOut: rest, segments: [F[3]] })
  assert.deepEqual((await words()).filter((one) => !NAMES.includes(one)), [old[0], 'Money', old.at(-1)])
})

test('a step that is asked to go goes, also where the agent only names it and has it in its plan still', async () => {
  for (const meant of [true, false]) {
    const old = await five(), k = at(old, 'Money'), got = await say(1, `take out step ${k}`, { about: meant ? [k] : [], takenOut: [k], segments: F, reply: `Took out step ${k}.` })
    assert.equal(got.version, 2); assert.ok(!(await words()).includes('Money')); assert.deepEqual(others(await words(), NAMES[3]), others(old, 'Money', NAMES[3])); assert.match(got.reply, new RegExp(`Taken out: step ${k}, Money`))
  }
})

test('told anew: the plan is taken as it is, nothing of the old story in between, and every step that went is said', async () => {
  const old = await five(), G = [SEG(['a', 'd'], 'Asked and looked at', 'split'), SEG(['b', 'e'], 'Checked and paid', 'split'), SEG(['c', 'f'], 'Sent and heard', 'split')]
  const got = await say(1, 'tell it as a comparison instead', { about: [], segments: G, reply: 'Told as a comparison.' }), now = await words()
  assert.deepEqual(now.filter((one) => G.some(({ narrative }) => narrative === one)), G.map(({ narrative }) => narrative))
  assert.ok(!now.some((one) => ['Request', 'Parcel', 'Money', 'Answer', 'Again'].includes(one)), `${now}`)
  assert.match(got.reply, /^Told as a comparison\. Changed steps: [\d, -]+\. Taken out: \d steps, among them Request, Parcel, Money\.$/)
  // the version before is the old story still
  assert.deepEqual((await decks()).at(-2).viewpoints.map(({ narrative }) => narrative), old)
  // the same where the agent lists every step as meant
  await five(); const listed = await say(1, 'tell it as a comparison instead', { about: old.map((_one, k) => k).slice(1), segments: G, reply: 'Told as a comparison.' })
  assert.deepEqual([await words(), listed.reply], [now, got.reply])
  // its few best steps, with none named: those, and what went, in their language
  await five()
  const few = await say(1, 'nur die drei wichtigsten', { about: [], segments: [F[1], F[3], F[4]], reply: 'Nur drei.', gone: 'Entfernt: Schritt', goneMany: 'Entfernt: N Schritte, darunter' })
  assert.deepEqual((await words()).filter((one) => F.some(({ narrative }) => narrative === one)), ['Request', 'Money', 'Answer']); assert.ok(!(await words()).some((one) => ['All', 'Parcel', 'Again'].includes(one)))
  assert.equal(few.reply, `Nur drei. Entfernt: Schritt ${at(old, 'Parcel')}, Parcel; ${at(old, 'Again')}, Again; ${at(old, NAMES[1])}, ${NAMES[1]}.`)
  // from four on: how many, and three of them by their words
  const gone = [[2, 'Request'], [3, ''], [4, 'Parcel'], [5, 'Money.'], [7, 'Again']], line = (raw) => saidOfSteps({ reply: 'Kurz.', ...raw }, { runs: '', others: false, gone })
  assert.equal(line({ goneMany: 'Entfernt: N Schritte, darunter' }), 'Kurz. Entfernt: 5 Schritte, darunter Request, Parcel, Money.')
  for (const odd of [undefined, 7, 'Entfernt', 'N of N', '6 N']) assert.equal(line({ goneMany: odd }), 'Kurz. Taken out: 5 steps, among them Request, Parcel, Money.')
})

test('a step taken out leaves the words of its closer look: nobody asked to take those out', async () => {
  const got = await say(2, 'take this out', { about: [2], takenOut: [2], segments: [SEG(IDS, 'The whole refund story', 'overview'), LAST, SEG(IDS, 'Back to its source', 'trace')] })
  assert.equal(got.version, 2); assert.deepEqual(others(await words(), 'First link in the chain'), others(was, DIVE.narrative, 'First link in the chain')); assert.ok((await words()).includes('First link in the chain'))
})

test('the agent reads the next time what was put back, so that its own plan does not bring it in', async () => {
  await say(3, 'shorter here', { about: [3], dive: { narrative: 'Ask, check, return', detail: DETAIL } })
  answers.push(plan({ changes: false, reply: 'x' })); await ask({ refinementMessage: 'and now?' })
  assert.match(JSON.stringify(sent.at(-1).prompts), /Changed in the presentation: only what is at its steps 3,.*All else of this plan was put back/)
})

test('a photo asked for where a step has no place for one makes no version, and does not say there is one', async () => {
  const before = JSON.stringify(await decks())
  for (const [k, image] of [[3, { dive: { layout: 'split', image: { query: 'parcel', why: 'x' } } }], [first.length - 1, { last: { layout: 'split', image: { query: 'money', why: 'x' } } }]]) {
    const got = await say(k, 'add a photo here', { about: [k], ...image, pictureWish: { wants: 'yes', quote: 'add a photo here', steps: [1] }, reply: 'Added a photo to step 3.' })
    assert.equal(got.unchanged, true); assert.doesNotMatch(got.reply, /Added/); assert.equal(JSON.stringify(await decks()), before)
  }
})

test('what was changed and taken off by hand stays so, though the agent has it in its own plan still', async () => {
  const old = await five(), [row] = await decks(), k = at(old, 'Request'), off = at(old, 'Parcel')
  const viewpoints = row.viewpoints.map((step, i) => (i === k ? { ...step, narrative: 'By hand', duration: 7777, hand: ['words', 'time'] } : step)).filter((_step, i) => i !== off)
  await quiet(() => saveDeck(row._id, { viewpoints, viewpointsManuallyChanged: { deleted: [{ nodeIds: row.viewpoints[off].nodeIds }], updated: [{ nodeIds: ['a', 'b'], duration: 7777, narrative: 'By hand' }] } }))
  const now = await words(); assert.ok(now.includes('By hand') && !now.includes(old[off]), 'the change by hand is kept first')
  for (const added of [undefined, 0]) {
    const here = at(await words(), added === 0 ? 'Cash' : 'Money'), to = added === 0 ? 'Coins' : 'Cash'
    await say(here, 'shorter here', { about: [here], added, segments: [F[0], F[1], F[2], { ...F[3], narrative: to }, F[4], F[5]] })
    assert.deepEqual(await words(), swap(now, here, to)); assert.equal((await steps())[k].duration, 7777)
  }
})

test('the words of a note a board hides by now go neither to the page nor into the new version', async () => {
  const G = F.map((one) => (one.narrative === 'Answer' ? { ...one, layout: 'focus' } : one)), secret = 'Customer hears from us'
  await db.slatePresentations.deleteMany({}); answers.push(plan({ segments: G })); await ask()
  const old = await words(), k = at(old, 'Money')
  assert.ok(old.includes(secret), 'said while nothing hid it')
  await db.slates.updateOne({ _id: 's1' }, { $set: { creative: { revision: 1, model: { kind: 'workshop', workshop: { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['f'] }] } } } } } })
  const got = await say(k, 'shorter here', { about: [k], segments: G.map((one) => (one.narrative === 'Money' ? { ...one, narrative: 'Cash' } : one)) })
  assert.equal(got.version, 2); assert.ok((await words()).includes('Cash'))
  assert.doesNotMatch(JSON.stringify(got), new RegExp(secret)); assert.doesNotMatch(JSON.stringify((await decks()).at(-1).viewpoints), new RegExp(secret))
  // nor into the line that says which steps are gone
  const gone = (await steps()).findIndex(({ nodeIds, layout }) => layout === 'focus' && [nodeIds].flat().join() === 'f')
  const out = await say(1, 'shorter', { about: [], takenOut: [gone], segments: G.filter(({ narrative }) => narrative !== 'Answer').map((one) => (one.narrative === 'Money' ? { ...one, narrative: 'Cash' } : one)) })
  assert.match(out.reply, /Taken out: /); assert.doesNotMatch(JSON.stringify(out), new RegExp(secret))
  assert.ok(gone > 0 && !(await steps()).some(({ nodeIds }) => [nodeIds].flat().join() === 'f'), 'named, so it goes, though a board brings its notes by itself')
})
