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
import { ALL, HUES, SEEN, boards, held, slateOf } from './lib/hidden-3d-slate.mjs'
import { browserSkip } from './lib/test-skips.mjs'

process.env.SLATEBOX_3D = '1'
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
await import('../web/app/server/methods/creative-slates.js')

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

// A talk without a style, live: a line that quotes the note over a flat step and one in 3D, and a line that gives nothing away.
const QUOTE = 'Quokkas grew 42% last year', PLAIN = 'Look at the clue'
const LIVE = [{ nodeIds: ALL, narrative: QUOTE, duration: 3000 }, { nodeIds: ALL, narrative: QUOTE, duration: 3000, lift: {} }, { nodeIds: ['clue'], narrative: PLAIN, duration: 3000, lift: {} }]
/** What the server hands on to whoever follows it: started by the slate's owner while its boards stood at `at`, followed once they stand at `then`. */
async function liveDeck(at, then) {
  await publish()
  await turn(at)
  // (after "Revert to original" a talk keeps the direction it was styled with, whose words quote the note too)
  const direction = { title: QUOTE, steps: LIVE.map(({ nodeIds }) => ({ layout: 'group', nodeIds, headline: 'Quokkas', caption: QUOTE })) }
  await meteor.call('creativeSlates.startPresentation', { userId: 'own' }, 'planShare', { name: 'Plan', viewpoints: LIVE, style: null, direction, stage: true })
  await turn(then)
  const page = await meteor.subscribe('slates.presentationState', { userId: null }, 'planShare')
  page.stop()
  return JSON.parse(JSON.stringify(page.docs.find((doc) => doc.liveDeck).liveDeck))
}
/** What is on the follower's page at a step: its hues, every word it holds, and the lines a person can read there. */
async function followedAt(tab, step, deck) {
  await tab.evaluate((all) => window.follow(all), { deck, step })
  await tab.waitForTimeout(4000)
  const { said, read } = await tab.evaluate(() => {
    const all = [], lines = []
    for (const el of document.querySelectorAll('#stage, #stage *')) {
      for (const { value } of el.attributes) all.push(value)
      const own = [...el.childNodes].filter((child) => child.nodeType === 3).map(({ data }) => data).join('').trim(), { width, height } = el.getBoundingClientRect()
      if (own) all.push(own)
      if (own && width > 40 && height > 10 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) lines.push(own)
    }
    return { said: all.join('\n'), read: lines }
  })
  return { ...await hues(sharp, await tab.screenshot(), HUES), said: tells(said), read }
}

test('who follows a live talk without a style in 3D reads the words of its steps, and none that quote a note a board hides', { skip, timeout: 240000 }, async (t) => {
  if (!site.graphics || /swiftshader|llvmpipe|software/i.test(site.graphics)) return t.skip(browserSkip(`this browser has no graphics chip (${site.graphics || 'no WebGL2'})`))
  const all = {}
  // cleared before the talk, during it before they come, and during it while they follow
  for (const [name, at, then, later] of [['answered', 'yes', 'yes'], ['cleared before', 'tray', 'tray'], ['cleared since', 'yes', 'tray'], ['cleared while they follow', 'yes', 'yes', 'tray']]) {
    const deck = await liveDeck(at, then), tab = await site.page(), seen = all[name] = { deck: tells(deck), at: {} }
    await tab.evaluate((given) => window.openSlate(given), { slate: slateOf(true), boards: boards(then) })
    if (later) { await followedAt(tab, 1, deck); await tab.evaluate((now) => window.turnBoards(now), boards(later)) }
    for (const step of [1, 0, 2]) seen.at[step] = await followedAt(tab, step, deck)
    await tab.context().close()
  }
  if (process.env.HIDDEN_3D_SAY) console.log(JSON.stringify(all, null, 1))
  const { answered, ...hidden } = all
  assert.equal(answered.deck, true)
  for (const step of [0, 1]) { assert.ok(answered.at[step].read.includes(QUOTE), `step ${step + 1}, answered: its words: ${answered.at[step].read}`); for (const thing of ['shape', 'words', 'clue']) assert.ok(answered.at[step][thing] > 100, `step ${step + 1}, answered: ${thing}`) }
  for (const [name, { deck, at }] of Object.entries(hidden)) {
    if (name !== 'cleared while they follow') assert.equal(deck, false, `${name}: they are not sent it`)
    for (const [step, seen] of Object.entries(at)) {
      assert.equal(seen.said, false, `${name}, step ${+step + 1}: ${seen.read}`)
      assert.deepEqual(SEEN.filter((thing) => seen[thing] > 0), [], `${name}, step ${+step + 1}: ${JSON.stringify(seen)}`)
      assert.ok(seen.clue > 100, `${name}, step ${+step + 1}: and the rest is there`)
    }
  }
  for (const [name, { at }] of Object.entries(all)) assert.ok(at[2].read.includes(PLAIN), `${name}: a line that gives nothing away is there: ${at[2].read}`)
  assert.deepEqual(site.errors, [])
})
