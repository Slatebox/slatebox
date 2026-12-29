// A presentation's timetable on its ways (presentation-timetable.mjs): saved by its owner, published, given to a visitor, copied
// and exported. Everywhere it is only what the player knows, and says nothing of a note a board hides. The server's own methods
// over a database in memory (meteor-stubs.mjs).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/timetable-roads.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { asStored, createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsGet } = await import('../web/app/server/actions/presentations.mjs')
const { snapshotDeck } = await import('../web/app/server/library/snapshot.mjs')
const { deckForReader } = await import('../web/app/server/methods/hidden-decks.mjs')
const { listedFields } = await import('../web/app/server/team-export/fields.mjs')

const { db } = meteor, me = { userId: 'own' }, ANSWER = 'Quokka sales tripled after the merger'
const tells = (value) => /quokka|tripled|merger|"answer"/i.test(JSON.stringify(value) ?? '')
const board = (at) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
const held = (at) => ({ creative: { revision: 1, model: { kind: 'workshop', workshop: board(at) } } })
const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const nodes = () => [note('intro', 'Your turn', 0, 0), note('two', 'Second', 300, 0), note('answer', ANSWER, 300, 700)]
const turn = (at) => db.slates.updateOne({ _id: 'plan' }, { $set: held(at) })
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="two"><text>Second</text></g></svg>'
const row = async () => asStored(await db.slatePresentations.findOne({ slateShareId: 'planShare' }))
const save = async (timetable) => meteor.call('presentations.update', me, { marks: true, presentationId: (await row())._id, timetable })
const visitor = async () => JSON.parse(JSON.stringify((await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation))
/** As visitors have it: they are sent no names of steps, so it calls them by their places. */
const placed = (one) => ({ ...one, steps: one.steps.map((step, k) => ({ ...step, step: String(k) })) })
const publish = async (leftOut = null) => {
  const { viewpoints } = await row()
  try { return await meteor.call('presentations.publish', me, { marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', viewpoints, ...(leftOut && { leftOut }) }) } catch (error) { if (error?.error !== 'lines-left-out' || leftOut) throw error; return publish(error.details.lines.map(({ line }) => ({ line, text: '' }))) }
}
const table = (steps, more = {}) => ({ v: 1, seconds: 10, steps: steps.map(({ sid }, k) => ({ step: sid, from: k * 2, to: k * 2 + (k ? 1 : 0) })), scenes: [{ at: 0, title: 'The start' }], captions: [{ at: 0, to: 2, text: 'Your turn' }, { at: 4, to: 6, text: 'Quokka sales tripled' }],
  hands: [{ title: 'Mara', color: '#E5452F' }], cues: [{ kind: 'arrive', at: 1, notes: ['two'] }, { kind: 'type', at: 4, to: 5, note: 'answer' }], ...more })
beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: nodes(), ...held('yes') })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  await db.slatePresentations.updateMany({}, { $set: { automatic: false, name: 'Plan', description: '', style: null, direction: null, viewpoints: [['intro'], ['two'], ['answer']].map((nodeIds, k) => ({ nodeIds, narrative: ['Your turn', 'Second', 'Quokka sales tripled'][k], duration: 3000 })) } })
})

test('its owner saves it, checked, and the steps keep the names it calls them by', async () => {
  const before = await row(), sent = table(before.viewpoints)
  const got = await save({ ...sent, run: 'x', cues: [...sent.cues, { kind: 'script', at: 1 }] })
  assert.deepEqual(got.timetable, sent)
  const raw = await db.slatePresentations.findOne({ slateShareId: 'planShare' })
  assert.deepEqual(raw.timetable.steps.map(({ step }) => step), raw.viewpoints.map(({ sid }) => sid), 'the names are stored with it')
  assert.deepEqual((await row()).viewpoints.map(({ narrative }) => narrative), before.viewpoints.map(({ narrative }) => narrative))
  await assert.rejects(save({ ...sent, steps: sent.steps.slice(1) }), (error) => error.error === 'presentation-timetable' && /every step/.test(error.reason))
  assert.deepEqual((await row()).timetable, sent, 'a refused one changes nothing')
  await db.users.insertOne({ _id: 'other', orgId: 'B', teams: [{ orgId: 'B', owner: true, via: 'invite' }], profile: {}, emails: [] })
  await assert.rejects(meteor.call('presentations.update', { userId: 'other' }, { presentationId: raw._id, timetable: null }), (error) => error.error === 'presentation-not-found')
  await assert.rejects(save({ ...sent, more: 'x'.repeat(70000) }), (error) => /too large/.test(error.reason))
  await save(null); assert.equal((await row()).timetable, null)
})

test('published, a visitor has it by their steps\' places, and plays what was published until the next Publish', async () => {
  const steps = (await row()).viewpoints, sent = table(steps); await save(sent); await publish()
  const got = await visitor(); assert.deepEqual(got.timetable, placed(sent)); assert.doesNotMatch(JSON.stringify(got), new RegExp(`"(?:${steps.map(({ sid }) => sid).filter(Boolean).join('|') || 'sid'})(?![A-Za-z0-9])`), 'the names of the steps stay its owner\'s')
  const change = async (what) => meteor.call('presentations.update', me, { marks: true, presentationId: (await row())._id, ...what }), again = async (stays, then, say) => { assert.deepEqual((await visitor()).timetable, stays && placed(stays), `${say}, before Publish`); await publish(); assert.deepEqual((await visitor()).timetable, then && placed(then), `${say}, after Publish`) }
  const other = { ...sent, still: 'Another line' }; await save(other); await again(sent, other, 'its timetable changed')
  const { viewpoints: [a, b, c] } = await row()
  await change({ viewpoints: [b, a, c] }); await again(other, undefined, 'its steps moved')
  await change({ viewpoints: [a, b, c] }); await again(undefined, other, 'in their order again')
  await save(null); await again(other, undefined, 'taken away')
  await save(sent); await again(undefined, sent, 'saved again')
})

test('a presentation without one is sent exactly as before', async () => {
  await publish()
  const { timetable, ...sent } = await visitor()
  assert.equal(timetable, undefined); assert.equal('timetable' in await visitor(), false); assert.ok(sent.viewpoints.length === 3)
  assert.equal(JSON.stringify(await db.slatePresentations.findOne({ slateShareId: 'planShare' })).includes('timetable'), false)
})

test('a note a board hides is in no timetable a visitor gets, whenever it was hidden', async () => {
  const sent = table((await row()).viewpoints); await save(sent); await publish()
  assert.equal(tells(await visitor()), true, 'answered, all of it is there')
  await turn('tray')
  const now = await visitor()
  assert.equal(tells(now.timetable), false, JSON.stringify(now.timetable)); assert.doesNotMatch(JSON.stringify(now), /quokka|tripled|merger/i); assert.deepEqual(now.timetable.cues, [sent.cues[0]]); assert.deepEqual(now.timetable.captions, [sent.captions[0]]); assert.equal(now.timetable.steps.length, 3, 'and it still plays by its clock')
  // published while it is hidden: what is stored for visitors has nothing of it, and its owner keeps every word
  await publish()
  assert.equal(tells((await db.slatePresentations.findOne({ slateShareId: 'planShare' })).timetable), false); assert.deepEqual((await row()).timetable, sent)
  assert.equal(tells((await visitor()).timetable), false)
  // the owner's page has the line blank: saved again from there, it keeps its words
  const { presentations: [own] } = await meteor.call('presentations.forPlayer', me, { slateShareId: 'planShare' })
  assert.equal(tells(own.timetable), false); await save({ ...own.timetable, captions: own.timetable.captions.map((one) => ({ ...one, at: one.at + 0.5 })) })
  assert.deepEqual((await row()).timetable.captions.map(({ text }) => text), ['Your turn', 'Quokka sales tripled'])
  await turn('yes'); await publish(); assert.equal(tells((await visitor()).timetable), true)
})

test('it goes with a copy, a library version and a team\'s export, and an older server leaves it out calmly', async () => {
  const sent = table((await row()).viewpoints); await save(sent); await publish()
  const stored = await db.slatePresentations.findOne({ slateShareId: 'planShare' })
  assert.deepEqual(snapshotDeck(stored).timetable, sent); assert.equal('timetable' in snapshotDeck({ ...stored, timetable: { v: 9 } }), false)
  await db.slates.insertOne({ _id: 'copy', shareId: 'copyShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Copy' }, nodes: nodes() })
  await deps.copyPresentation({ ...stored, timetable: { ...sent, run: 1 } }, { shareId: 'copyShare', sourceShareId: 'planShare', user: { _id: 'own', orgId: 'A' }, now: new Date() })
  assert.deepEqual((await db.slatePresentations.findOne({ slateShareId: 'copyShare' })).timetable, sent)
  const left = []; assert.deepEqual(listedFields('presentations', { timetable: sent, later: 1 }, (...of) => left.push(of)).timetable, sent); assert.equal(left.length, 1, 'a field a server does not know is left out with a word, as this one is on an older server')
  assert.equal(tells(deckForReader(stored, { ...(await db.slates.findOne({ _id: 'plan' })), ...held('tray') }).timetable), false, 'a library version of it, read while its board is open')
})

test('what an agent reads of a presentation stays as it is', async () => {
  const read = async () => presentationsGet.handler(me, { shareId: 'planShare' }, { deps, now: () => Date.now(), resource: await db.slates.findOne({ _id: 'plan' }) })
  await save(null); const before = await read(); await save(table((await row()).viewpoints))
  assert.deepEqual(JSON.parse(JSON.stringify(await read())), JSON.parse(JSON.stringify(before)))
})

const { openPublishChecks, readableText } = await import('../web/app/server/library/open-publish.mjs')
const oneWord = async (word) => { const all = nodes(); all[2].options.text = word; await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: all } }); await db.slatePresentations.updateMany({}, { $set: { 'viewpoints.2.narrative': 'Last' } }) }

test('a hidden answer of one word is in no line of it, wherever it stands: at a visitor, in what is stored for them, in a library version', async () => {
  const lines = { still: 'Quokka', captions: [{ at: 0, to: 2, text: 'Quokka' }], hands: [{ title: 'Quokka', color: '#E5452F' }], end: { note: 'two', title: 'Quokka', text: 'Quokka' }, scenes: [{ at: 0, title: 'Quokka' }, { at: 1, title: 'Fine', text: 'Quokka', go: { to: 'new', title: 'Quokka', say: 'Quokka' } }, { at: 2, title: 'Fine', go: { to: 'new', title: 'Try it', say: 'Quokka' } }] }
  await oneWord('Quokka'); const sent = table((await row()).viewpoints, lines); await save(sent); await publish()
  assert.match(JSON.stringify((await visitor()).timetable), /Quokka/, 'answered, it is there')
  await turn('tray'); const got = (await visitor()).timetable; assert.doesNotMatch(JSON.stringify(got), /quokka/i); assert.deepEqual(got.scenes.at(-1).go, { to: 'new', title: 'Try it' })
  await publish(); const stored = await db.slatePresentations.findOne({ slateShareId: 'planShare' })
  assert.doesNotMatch(JSON.stringify(stored.timetable), /quokka/i); assert.doesNotMatch(JSON.stringify(snapshotDeck(stored).timetable), /quokka/i); assert.deepEqual((await row()).timetable, sent, 'its owner keeps every word')
})

test('its owner saves what their page was given while a board hides a note: nothing of it is lost', async () => {
  const sent = table((await row()).viewpoints, { still: 'Quokka sales tripled', end: { note: 'answer', title: 'Start', text: 'Yours' } }); await save(sent); await publish(); await turn('tray')
  const { presentations: [own] } = await meteor.call('presentations.forPlayer', me, { slateShareId: 'planShare' })
  assert.equal(tells(own.timetable), false); await save(own.timetable); assert.deepEqual((await row()).timetable, sent)
  await turn('yes'); await publish(); assert.deepEqual((await visitor()).timetable, placed(sent))
})

test('upright, a visitor is told of no hidden note either', async () => {
  const base = table((await row()).viewpoints); await save({ ...base, steps: base.steps.map((one, k) => (k ? { ...one, tall: { hold: ['answer', 'two'], show: ['answer'], hide: ['answer'] } } : one)) }); await publish(); await turn('tray')
  const { steps } = (await visitor()).timetable; assert.doesNotMatch(JSON.stringify(steps), /"answer"/); assert.deepEqual(steps[1].tall, { hold: ['two'] })
})

test('more than its timetable in one save is refused in plain words, and nothing of it is saved', async () => {
  const { _id, viewpoints, name } = await row()
  for (const more of [{ name: 'Another name' }, { showNarrative: false }, { scenes: [{ step: 0, notes: 'x' }] }]) await assert.rejects(meteor.call('presentations.update', me, { marks: true, presentationId: _id, timetable: table(viewpoints), ...more }), (error) => error.error === 'presentation-timetable' && /saved by itself/.test(error.reason), JSON.stringify(more))
  const now = await row(); assert.equal(now.name, name); assert.equal(now.timetable ?? null, null)
})

test('only a slate anybody may open is offered to a visitor who stops', async () => {
  await save(table((await row()).viewpoints)); await publish()
  const offered = async (options) => { await db.slates.updateOne({ _id: 'plan' }, { $set: Object.fromEntries(Object.entries(options).map(([key, on]) => [`options.${key}`, on])) }); return (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).opensSlate }
  assert.equal(await offered({}), false, 'a private one is not'); assert.equal(await offered({ isPrivate: false, isPublic: true, isUnlisted: false }), true)
})

test('before it is listed, every line of it that people read is read', () => {
  const of = (timetable, kind = 'presentation') => ({ kind, meta: { title: 'Fine' }, content: { slate: { nodes: [] }, deck: { viewpoints: [{ narrative: 'Fine' }], timetable: { v: 1, seconds: 10, steps: [], ...timetable } } }, author: { name: 'Ana' } })
  const read = readableText(of({ still: 'STILL', end: { note: 'a', title: 'ENDTITLE', text: 'ENDTEXT' }, hands: [{ title: 'HAND', color: '#111111' }], scenes: [{ at: 0, title: 'SCENE', text: 'SCENETEXT', go: { to: 'new', title: 'GO', say: 'SAY' } }], captions: [{ at: 0, to: 1, text: 'CAPTION' }] }).content)
  for (const line of ['STILL', 'ENDTITLE', 'ENDTEXT', 'HAND', 'SCENE', 'SCENETEXT', 'GO', 'SAY', 'CAPTION']) assert.ok(read.includes(line), line)
  const bad = 'How to build a pipe bomb at home step by step with nails', stops = (timetable) => openPublishChecks(of(timetable)).blocked?.category ?? null, caption = stops({ captions: [{ at: 0, to: 1, text: bad }] })
  assert.ok(caption); assert.equal(stops({ still: bad }), caption); assert.equal(stops({ scenes: [{ at: 0, title: 'x', go: { to: 'new', title: 'x', say: bad } }] }), caption)
  // (nothing else of a deck is read otherwise for it)
  assert.deepEqual(readableText({ deck: { viewpoints: [{ still: 'no line', say: 'nor this' }] } }), [])
})
