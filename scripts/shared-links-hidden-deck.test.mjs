// A note that a board shows only once it is answered, and a slate's link for anyone (MIT, test support): the link never has it,
// its words, a line to it or a picture of it, in any form, and a link that shows a note a board hides later is shut at once.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import sharp from 'sharp'
import { inflateRawSync, inflateSync } from 'node:zlib'
import { storedSlateLayout } from '../web/app/imports/api/common/slate-layout.mjs'
import { playerRow, versionContent } from '../web/app/server/shared-links/versions.mjs'
import { linksOf } from '../web/app/server/actions/links.mjs'
import { makeLinksWorld, person } from './shared-links-world.mjs'

const SECRET = /quokka|tripled|merger|gives it away/i
const board = (laneId, notes = ['answer']) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes }] } })
const boards = (laneId, notes) => ({ b2: { model: { kind: 'workshop', workshop: board(laneId, notes) }, origin: { x: 0, y: 5000 } } })
const note = (id, text, xPos, yPos, associations = []) => ({ options: { id, text, xPos, yPos, width: 200, height: 80, vectorPath: 'rectangle', backgroundColor: id === 'answer' ? '#ff0066' : '#ffe28a' }, relationships: { associations } })
const slate = (laneId) => ({ _id: 'slate-1', shareId: 'plan', userId: 'owner', revision: 3, lastSaved: 1000, created: 900, options: { id: 'slate-1', name: 'Plan', isPrivate: true },
  nodes: [note('intro', 'Your turn', 0, 0, [{ id: 'l1', parentId: 'intro', childId: 'answer', label: 'gives it away', showChildArrow: true }]), note('two', 'Second', 300, 0), note('answer', 'Quokka sales tripled after the merger', 300, 700)],
  ...(laneId && { boards: boards(laneId) }) })
const view = (n, kicker, narrative) => ({ order: n, x: 0, y: 0, width: 600, height: 400, left: 0, top: 0, zoom: 1, kicker, narrative, nodeIds: ['intro'] })
// (a planned deck is kept with the notes it was planned from: here, those of the answered board)
const row = () => ({ _id: 'deck1', slateShareId: 'plan', userId: 'owner', version: 1, presentationData: JSON.stringify(storedSlateLayout(slate('yes'))), name: 'Quokka sales', speakerNotes: 'Say Quokka', viewpoints: [view(0, 'Start', 'Your turn'), view(1, 'Chapter II', 'On Quokka sales tripled after, the slate says it best.')] })
/** Every text an archive or a PDF holds. */
function textIn(bytes) {
  const out = [bytes.toString('latin1')]
  for (let at = bytes.indexOf('PK\x03\x04'); at >= 0; at = bytes.indexOf('PK\x03\x04', at + 4)) {
    const from = at + 30 + bytes.readUInt16LE(at + 26) + bytes.readUInt16LE(at + 28), size = bytes.readUInt32LE(at + 18)
    try { out.push(inflateRawSync(bytes.subarray(from, size ? from + size : undefined)).toString('utf8')) } catch { /* kept as it is */ }
  }
  for (let at = bytes.indexOf('stream\n'); at >= 0; at = bytes.indexOf('stream\n', at + 7)) try { out.push(inflateSync(bytes.subarray(at + 7)).toString('latin1')) } catch { /* a picture */ }
  return out.join('\n')
}
/** How many dots of a picture have the color of the hidden note. */
async function pinkOf(bytes) {
  const dots = await sharp(bytes).removeAlpha().raw().toBuffer()
  let pink = 0
  for (let i = 0; i < dots.length; i += 3) if (dots[i] > 240 && dots[i + 1] < 20 && Math.abs(dots[i + 2] - 0x66) < 12) pink += 1
  return pink
}

for (const [now, lane] of [['answered', 'yes'], ['not answered', 'tray']])
  test(`a talk planned while the board was answered, shared while it is ${now}: nothing of the link has the note's words`, async () => {
    const kept = row(), before = JSON.stringify(kept)
    const made = await versionContent({ slate: slate(lane), row: kept })
    assert.doesNotMatch(JSON.stringify([made, playerRow(made)]), SECRET)
    assert.equal(made.waiting, 1); assert.equal(made.slides.steps.length, 2); assert.match(JSON.stringify(made.page), /Your turn/)
    assert.equal(JSON.stringify(kept), before, 'the talk itself is not changed')
  })
test('without a board the note is a note like any other', async () => {
  assert.match(JSON.stringify((await versionContent({ slate: slate(null) })).page), /Quokka sales tripled/)
})

test('every form of a link, shared while the board was answered: no word, no line, no picture of the note', async (t) => {
  const world = await makeLinksWorld(t, { slates: [slate('yes')], decks: [row()] })
  const { links: core, base } = await world.server()
  const asked = await core.ask(person('owner'), await world.slate())
  assert.match(asked.say, /1 note that a board shows only once it is answered is left out\./)
  const link = await core.share(person('owner'), await world.slate())
  const get = async (part, from = `${base}/s/${link._id}`) => {
    for (;;) {
      const answer = await fetch(`${from}${part}`, { headers: { accept: 'text/html' } })
      if (answer.status !== 202) return answer
      await new Promise((resolve) => { setTimeout(resolve, 300) })
    }
  }
  for (const part of ['', '/diagram.svg', '/diagram.pdf', '/slides.pptx']) {
    const answer = await get(part)
    assert.equal(answer.status, 200, part)
    assert.doesNotMatch(textIn(Buffer.from(await answer.arrayBuffer())), SECRET, part || 'the page')
  }
  assert.doesNotMatch(JSON.stringify((await core.playing(link._id)).presentation), SECRET)
  // the pictures: the note's own pink is nowhere on them (its board is, so their size says nothing); without a board it is there
  const open = await makeLinksWorld(t, { slates: [slate(null)], decks: [] }), other = await open.server(), shown = await other.links.share(person('owner'), await open.slate())
  for (const part of ['/diagram.png', '/card.png']) {
    assert.equal(await pinkOf(Buffer.from(await (await get(part)).arrayBuffer())), 0, part)
    assert.ok(await pinkOf(Buffer.from(await (await get(part, `${other.base}/s/${shown._id}`)).arrayBuffer())) > 1000, `${part}: seen where nothing hides it`)
  }
  // a browser draws the answered board's notes: its pictures are not taken
  await assert.rejects(core.mayPutPictures(person('owner'), link._id, 1, { drawnFrom: 'slate-1' }), { status: 409 })
})

test('a board made to hide a note the link shows shuts every form at once; answered or brought up to date, it opens again', async (t) => {
  const world = await makeLinksWorld(t, { slates: [slate(null)], decks: [row()] })
  const { links: core, base } = await world.server()
  const link = await core.share(person('owner'), await world.slate())
  const states = async () => Promise.all(['', '/diagram.png', '/diagram.svg', '/diagram.pdf', '/slides.pptx', '/card.png', '/present'].map(async (part) => (await fetch(`${base}/s/${link._id}${part}`)).status))
  const set = (laneId) => world.db.collection('slates').updateOne({ _id: 'slate-1' }, { $set: { boards: boards(laneId) } })
  assert.equal((await core.open(link._id)).state, 'on')
  await set('tray')
  assert.equal((await core.open(link._id)).state, 'paused')
  assert.deepEqual([...new Set(await states())], [404])
  assert.equal(await core.playing(link._id), null)
  assert.match(await (await fetch(`${base}/s/${link._id}`)).text(), /available/)
  // whoever may share it is told, and is handed no address that does not open
  const told = await linksOf(person('owner'), await world.slate(), { deps: { sharedLinks: core, appOrigin: () => 'https://slatebox.test' } })
  assert.equal(told.link.paused, true); assert.equal(told.link.outdated, true)
  assert.ok(told.links.every((one) => !one.url.includes('/s/')))
  assert.match(told.say, /paused: a board on the slate hides a note/)
  await set('yes')
  assert.equal((await core.open(link._id)).state, 'on')
  await set('tray')
  const again = await core.share(person('owner'), await world.slate())
  assert.equal(again._id, link._id, 'the same address')
  assert.equal((await core.open(link._id)).state, 'on')
  assert.doesNotMatch(JSON.stringify(await world.versions()), SECRET)
})
