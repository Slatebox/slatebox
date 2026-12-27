// Which version of a presentation the presenter shows and saves in, while its list of versions is read again and again and the
// answers take their time. The presenter in jsdom, over the server's own methods and an in-memory database.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { act, automatic, button, closeAll, layout, nodes, options, present, press, settle, until } from './lib/presenter-page.mjs'

await import('../web/app/server/methods/presentations.js')
const { db } = meteor, LIST = 'presentations.forPlayer', ana = { userId: 'ana' }
const later = (ms) => new Promise((done) => { setTimeout(done, ms) })
const quiet = async (fn) => { const { log } = console; console.log = () => {}; try { return await fn() } finally { console.log = log } }
const rows = () => [...db.slatePresentations.docs.values()].map((row) => structuredClone(row)).sort((a, b) => a.version - b.version)
const published = () => rows().filter((row) => row.isPublished).map((row) => row._id)
const row = (version, more = {}) => ({ _id: `v${version}`, slateShareId: 'abc123', userId: 'ana', version, automatic: false, name: `Version ${version}`, showNarrative: true, layoutKey: 'k', presentationData: JSON.stringify(layout),
  viewpoints: automatic.viewpoints, direction: automatic.direction, style: automatic.style, speakerNotes: [], ...more })
// lists: every reading of the list; answers: how long each takes to arrive, one after another (the last holds for the rest)
// held: what every answer waits for as well, where a test says when
let lists = 0, answers = [], analyze = null, held = null
afterEach(closeAll)
beforeEach(async () => {
  meteor.resetDb()
  Object.assign(meteor.Meteor, { callAsync: async (name, input) => {
    if (/^presentations\.analyze/.test(name)) return analyze()
    const got = await quiet(() => meteor.call(name, ana, input))
    if (name !== LIST) return got
    lists += 1
    const until = held
    await later(answers.length > 1 ? answers.shift() : answers[0])
    await until
    return got
  } })
  lists = 0; answers = [25]; held = null; analyze = async () => ({ ...rows().at(-1), presentationId: rows().at(-1)._id })
  await db.users.insertMany([{ _id: 'ana' }, { _id: 'ben' }])
  await db.slates.insertMany([{ _id: 's1', shareId: 'abc123', userId: 'ana', options: { id: 's1', ...options }, nodes }])
})
const tool = async (words) => {
  if (!button(words) && button('More presenter options')) await press(button('More presenter options'))
  return until(() => button(words), words)
}
const shown = () => document.body.textContent.match(/Version (\d+) of (\d+)/)?.slice(1).map(Number)
/** Waits, and then nothing more may be asked for. → how many times the list was read */
const settled = async () => { await settle(500); const count = lists; await settle(400); assert.equal(lists, count, 'nothing is asked once it has settled'); return count }

test('a version made while the list is still being read is the one that shows, and what is pressed is saved there', async () => {
  await db.slatePresentations.insertMany([row(1)])
  analyze = async () => { await later(12); await db.slatePresentations.insertMany([row(2)]); return { ...rows()[1], presentationId: 'v2' } }
  const talk = await present()
  // Revert check: a late answer brought version 1 back, which Publish then published; in a browser two answers went on taking
  // turns, some fifty times a second
  const count = await settled()
  assert.ok(count <= 6, `read ${count} times`)
  await tool('Publish presentation')
  assert.deepEqual(shown(), [2, 2])
  await press(button('Publish presentation'))
  await until(() => published().length, 'it is published')
  await settled()
  assert.deepEqual([published(), shown()], [['v2'], [2, 2]])
  await talk.close()
})

test('answers that come in the wrong order: the later question is the one that counts', async () => {
  await db.slatePresentations.insertMany([row(1)])
  // (asked before there was a version 2, answered long after)
  answers = [160, 120, 90, 10]
  analyze = async () => { await later(12); await db.slatePresentations.insertMany([row(2)]); return { ...rows()[1], presentationId: 'v2' } }
  const talk = await present()
  await settled()
  await tool('Publish presentation')
  assert.deepEqual(shown(), [2, 2])
  await talk.close()
})

test('a late answer that comes before the page has drawn the new version counts as little', async () => {
  await db.slatePresentations.insertMany([row(1)])
  let answer = null, plan = null
  held = new Promise((done) => { answer = done })
  const planned = new Promise((done) => { plan = done })
  analyze = async () => { await planned; await db.slatePresentations.insertMany([row(2)]); return { ...rows()[1], presentationId: 'v2' } }
  const talk = await present()
  await settle(60)
  // (nothing is drawn inside one act: the plan is in, and right after it what was asked before there was one)
  await act(async () => { plan(); await later(20); held = null; answer(); await later(20) })
  await settled()
  await tool('Publish presentation')
  assert.deepEqual(shown(), [2, 2])
  await talk.close()
})

test('a version somebody picks stays picked, also right after publishing another', async () => {
  await db.slatePresentations.insertMany([row(1), row(2)])
  const talk = await present()
  await settled()
  await press(await tool('Publish presentation'))
  await until(() => published().length, 'it is published')
  // (the list is being read for the message about it; the answers for version 2 are still on their way)
  answers = [60]
  const entry = (words) => [...document.querySelectorAll('.MuiListItemButton-root')].find((each) => each.textContent.includes(words))
  const history = await until(() => [...document.querySelectorAll('button')].find((each) => /^Version \d+ of \d+$/.test(each.textContent.trim())), 'the versions')
  await press(history)
  await press(await until(() => entry('Version 1'), 'version 1'))
  const before = lists
  await until(() => shown()?.[0] === 1, 'version 1 shows')
  const count = await settled() - before
  assert.ok(count <= 5, `read ${count} times more`)
  if (!button('Publish presentation')) await tool('Publish presentation')
  assert.deepEqual(shown(), [1, 2])
  await press(button('Publish presentation'))
  await until(() => published().includes('v1'), 'version 1 is published')
  await settled()
  assert.deepEqual([published(), shown()], [['v1'], [1, 2]])
  await talk.close()
})

test('two people on one slate: each has the versions of their own, whatever the other makes meanwhile', async () => {
  await db.slatePresentations.insertMany([row(1), row(1, { _id: 'b1', userId: 'ben' })])
  const talk = await present()
  await db.slatePresentations.insertMany([row(2, { _id: 'b2', userId: 'ben' }), row(3, { _id: 'b3', userId: 'ben' })])
  assert.ok(await settled() <= 6)
  await tool('Publish presentation')
  assert.deepEqual(shown(), [1, 1])
  await press(button('Publish presentation'))
  await until(() => published().length, 'it is published')
  await settled()
  assert.deepEqual(published(), ['v1'])
  await talk.close()
})

test('someone who only looks: the published one is read once, and never the list', async () => {
  await db.slatePresentations.insertMany([row(1, { isPublished: true, isPublic: true }), row(2)])
  const talk = await present({ canAuthor: false })
  const count = await settled()
  assert.ok(count <= 1, `read ${count} times`)
  assert.equal(button('Publish presentation'), undefined)
  await talk.close()
})

