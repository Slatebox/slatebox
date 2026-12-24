// A published talk with steps in 3D: while a board hides a note, a visitor's page is not given it, and shows nothing of it in 3D,
// also when the talk was published while the board was answered. The server's own methods over a database in memory
// (meteor-stubs.mjs), and the page's own player with its 3D (lib/export-page.mjs). It needs a graphics chip.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { deckRecord } from '../web/app/server/methods/presentationDeck.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { hues, missing, openExportPage } from './lib/export-page.mjs'
import { ALL, HUES, SEEN, held, slateOf } from './lib/hidden-3d-slate.mjs'
import { browserSkip } from './lib/test-skips.mjs'

process.env.SLATEBOX_3D = '1'
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp'), { db } = meteor
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="clue"><text>Clue</text></g></svg>'
const turn = (at) => db.slates.updateOne({ _id: 'plan' }, { $set: held(at) })
const STEPS = [{ nodeIds: ALL, narrative: 'All of it', duration: 3000 }, { nodeIds: ALL, narrative: 'From above', duration: 3000, lift: {} }, { nodeIds: ['clue'], narrative: 'A clue', duration: 3000 }]

async function publish() {
  meteor.resetDb()
  const { options, nodes } = slateOf(true)
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { ...options, isPublic: true, isPrivate: false }, nodes, ...held('yes') })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const { layout } = slateLayout({ options, nodes }), made = deckRecord({ layout, name: 'Plan', style: { id: 'editorial' } })
  const direction = { ...made.direction, title: 'Plan', steps: STEPS.map(({ nodeIds, narrative, lift }) => ({ layout: nodeIds.length > 1 ? 'group' : 'focus', nodeIds, caption: narrative, ...(lift && { lift }) })) }
  await db.slatePresentations.updateMany({}, { $set: { automatic: false, name: 'Plan', description: '', presentationData: layout, viewpoints: STEPS, style: { id: 'editorial' }, direction } })
  await meteor.call('presentations.publish', { userId: 'own' }, { marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: layout, viewpoints: STEPS, direction, style: { id: 'editorial' } })
}
const visitor = async () => JSON.parse(JSON.stringify((await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation))
const tells = (row) => /quokka|zebra|42%/i.test(JSON.stringify(row))

test('the slate a visitor\'s 3D stands on has the note only while its board is answered', async () => {
  await publish()
  const answered = await visitor()
  assert.ok(answered.viewpoints.some(({ lift }) => lift), 'with a step in 3D')
  assert.equal(tells(answered.slateJSON), true, 'published while it was answered')
  await turn('tray')
  // (the rest of a talk already public stays as it was until its owner publishes it again: hidden-decks-kept.test.mjs)
  const { slateJSON } = await visitor(), { nodes } = JSON.parse(slateJSON)
  assert.equal(tells(slateJSON), false)
  assert.deepEqual(nodes.map(({ options }) => options.id).sort(), ['ask', 'clue'])
  assert.deepEqual(nodes.flatMap(({ relationships }) => relationships?.associations ?? []).map(({ childId }) => childId), ['clue'], 'nor a line to it')
  const again = (leftOut) => meteor.call('presentations.publishAgain', { userId: 'own' }, { slateShareId: 'planShare', ...(leftOut && { leftOut }) })
  await again().catch((error) => { if (error.error !== 'lines-left-out') throw error; return again(error.details.lines.map(({ line }) => ({ line, text: '' }))) })
  assert.equal(tells(await visitor()), false, 'published again, nothing of it is left')
})

let site = null
const skip = browserSkip(missing)
before(async () => { if (!skip) site = await openExportPage() }, { timeout: 120000 })
after(async () => { await site?.close() })

test('the visitor\'s page shows nothing of it in 3D, nor has it behind the picture', { skip, timeout: 180000 }, async (t) => {
  if (!site.graphics || /swiftshader|llvmpipe|software/i.test(site.graphics)) return t.skip(browserSkip(`this browser has no graphics chip (${site.graphics || 'no WebGL2'})`))
  await publish()
  const look = async () => {
    const tab = await site.page(), row = await visitor(), out = []
    for (const step of row.viewpoints.map(({ lift }, i) => (lift ? i : -1)).filter((i) => i >= 0)) {
      assert.equal(await tab.evaluate((all) => window.playTalk(all), { row, step }), true, 'the step stands in 3D')
      // every word on the page: text, what a screen reader is told, titles, and what is kept in attributes
      const said = await tab.evaluate(() => { const all = []; for (const el of document.querySelectorAll('body *')) { if (el.localName === 'script') continue; for (const { value } of el.attributes) all.push(value); for (const child of el.childNodes) if (child.nodeType === 3) all.push(child.data) } return all.join('\n') })
      out.push({ ...await hues(sharp, await tab.screenshot(), HUES), said: tells(said) })
    }
    await tab.context().close()
    return out
  }
  const answered = await look()
  await turn('tray')
  const hidden = await look()
  if (process.env.HIDDEN_3D_SAY) console.log(JSON.stringify({ answered, hidden }))
  assert.ok(answered.length > 0)
  for (const seen of answered) { assert.equal(seen.said, true); for (const thing of ['shape', 'words', 'clue']) assert.ok(seen[thing] > 100, `answered: ${thing}: ${JSON.stringify(seen)}`) }
  for (const seen of hidden) {
    assert.equal(seen.said, false)
    assert.deepEqual(SEEN.filter((thing) => seen[thing] > 0), [], JSON.stringify(seen))
    assert.ok(seen.clue > 100, 'and the rest is there')
  }
  assert.deepEqual(site.errors, [])
})
