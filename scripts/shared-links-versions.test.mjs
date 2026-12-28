// What a shared link keeps of a slate: enough to play it, and nothing of who made it. (server/shared-links/versions.mjs)
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-links-versions.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { playerCanPlay } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'
import { deckFileSteps } from '../web/app/server/actions/presentations.mjs'
import { MAX_PAGE_WORD, MAX_PAGE_WORDS, deckKeyOf, playerRow, versionContent, wordsOf } from '../web/app/server/shared-links/versions.mjs'
import { agreementWords } from '../web/app/server/shared-links/core.mjs'
import { PHOTO, SPOKEN, makeDeck, makeSlate, note } from './shared-links-world.mjs'

test('the kept slate and presentation play, and hold no notes, photos, ids of people or other slates', async () => {
  const slate = makeSlate({ projectId: 'project-9', orgId: 'org-9', collaborators: [{ userId: 'other' }] })
  slate.nodes[1].options.link = { show: true, data: 'https://slatebox.test/canvas/another-slate' }
  const content = await versionContent({ slate, row: makeDeck() })
  const all = JSON.stringify([content, playerRow(content)])
  assert.ok(JSON.stringify(deckFileSteps(makeDeck(), slate, { withNotes: true })).includes(SPOKEN), 'the presentation has them, for its owner')
  for (const secret of [SPOKEN, PHOTO, 'project-9', 'org-9', 'Lovelace', '"other"', 'collaborators']) assert.ok(!all.includes(secret), secret)
  assert.equal(content.photos, 1, 'and it says a photo is left out')
  assert.ok(playerCanPlay(playerRow(content)))
  assert.equal(JSON.parse(content.slate).nodes.length, 3)
  assert.ok(content.slate.includes('charges'), "a line's label is kept")
  assert.equal(content.slides.steps.length, 2)
})

test('a link holds a step as its visitors have it: no lasting name of it, and not whose its words or its scene are', async () => {
  const row = makeDeck(), scene = { look: 'day', turn: 20, tilt: 40, set: ['turn'], chosen: true }
  const named = { ...row, viewpoints: row.viewpoints.map((step, at) => ({ ...step, sid: `sQuokka${at}`, hand: ['words', 'time'], lift: scene })) }
  for (const kept of [named, { ...named, deck: { version: 5, style: { id: 'neon' }, steps: named.viewpoints.map((step) => ({ ...step, layout: 'group', box: { x: 0, y: 0, width: 400, height: 200 }, lit: step.nodeIds, camera: { fill: 0.8, roll: 0 } })) } }]) {
    const content = await versionContent({ slate: makeSlate(), row: kept }), all = JSON.stringify([content, playerRow(content)])
    assert.equal(content.deck.deck.steps.length, 2)
    for (const own of ['sQuokka', '"hand"', '"set"', '"chosen"']) assert.equal(all.includes(own), false, own)
    assert.ok(content.deck.deck.steps.every((step) => step.lift?.turn === 20), 'the scene itself is what a visitor sees')
  }
})

test('what the steps say stands over the stage of a link as it does for its author, and an older version plays as it did', async () => {
  const words = await versionContent({ slate: makeSlate(), row: makeDeck({ stepWords: true }) }), before = await versionContent({ slate: makeSlate(), row: makeDeck() })
  assert.equal(playerRow(words).stepWords, true)
  assert.equal('stepWords' in playerRow(before), false)
  const off = playerRow(await versionContent({ slate: makeSlate(), row: makeDeck({ stepWords: true, showNarrative: false }) }))
  assert.deepEqual([off.showNarrative, off.viewpoints.some((step) => step.narrative)], [false, false], 'captions switched off stay off')
})

test('the words on a slate are read once each, in the order they stand', async () => {
  const slate = makeSlate()
  slate.nodes.push(note('d', 'Payments', 900), note('e', '', 1200))
  const words = wordsOf(JSON.parse((await versionContent({ slate, row: null })).picture))
  assert.deepEqual(words.slice(0, 3), ['Checkout service', 'Payments', 'Ledger'])
  assert.equal(new Set(words).size, words.length)
})

test('a changed presentation has another key', () => {
  assert.equal(deckKeyOf(makeDeck()), deckKeyOf(makeDeck()))
  assert.notEqual(deckKeyOf(makeDeck()), deckKeyOf(makeDeck({ version: 4 })))
  assert.equal(deckKeyOf(null), null)
})

test('the page is kept apart: its words, no longer than a page lists, and its steps', async () => {
  const slate = makeSlate()
  const content = await versionContent({ slate, row: makeDeck() })
  assert.deepEqual(content.page, { words: ['Checkout service', 'Payments', 'Ledger'], steps: [{ kicker: 'Start', caption: 'How checkout works' }, { kicker: 'Then', caption: 'Payments charge the card' }] })
  slate.nodes = Array.from({ length: 900 }, (_, i) => note(`n${i}`, `${i} ${'word '.repeat(700)}`, 100, i * 120))
  const long = await versionContent({ slate, row: null })
  assert.ok(long.page.words.every((text) => text.length <= MAX_PAGE_WORD && text.endsWith('…')))
  assert.ok(long.page.words.join('').length <= MAX_PAGE_WORDS)
  assert.equal(JSON.parse(long.picture).nodes[0].text.length, slate.nodes[0].options.text.length, 'the files hold the whole of a note')
  assert.ok(long.shortened > 0 && long.shortened < 900, 'and it counts the notes whose words do not all fit in the copy')
})

test('captions the owner switched off are nowhere in a link: not its page, its player, its PowerPoint slides', async () => {
  const slate = makeSlate(), SECRET = 'Do not mention the layoffs here'
  const steps = makeDeck().viewpoints.map((step) => ({ ...step, narrative: SECRET }))
  const baked = { version: 5, style: { id: 'editorial', v: 1 }, decor: [], steps: [{ box: { x: 0, y: 0, width: 900, height: 400 }, lit: ['a'], nodeIds: ['a'], kicker: 'Start', narrative: SECRET }] }
  for (const more of [{}, { deck: baked }]) {
    const on = await versionContent({ slate, row: makeDeck({ viewpoints: steps, ...more }) })
    for (const part of [on.page, on.deck, on.slides]) assert.ok(JSON.stringify(part).includes(SECRET), 'THE SETUP IS WRONG: switched on, it is there')
    // (undefined: a presentation from before the switch, which the player shows without captions too)
    for (const showNarrative of [false, undefined]) {
      const off = await versionContent({ slate, row: makeDeck({ viewpoints: steps, ...more, showNarrative }) })
      assert.ok(!JSON.stringify([off, playerRow(off)]).includes(SECRET))
      assert.equal(off.page.steps.length, on.page.steps.length, 'its steps stay')
      assert.ok(playerCanPlay(playerRow(off)))
    }
  }
})

const grid = (count) => makeSlate({ nodes: Array.from({ length: count }, (_, i) => note(`n${i}`, `Service ${i}`, (i % 50) * 220, Math.floor(i / 50) * 140)) })
const line = (from, to) => ({ id: `${from}-${to}`, parentId: from, childId: to })

test('a slate with more notes, or more lines on one note, than the copy holds is refused: none is left out without a word', async () => {
  const refused = { status: 413, code: 'too_large', message: /Put the part you want to share on a slate of its own/ }
  const row = makeDeck({ viewpoints: [{ nodeIds: ['n0'], layout: 'overview', narrative: 'All' }] })
  await assert.rejects(versionContent({ slate: grid(2600), row }), refused)
  await assert.rejects(versionContent({ slate: grid(2001), row: null }), refused)
  const hub = (lines) => { const slate = grid(300); slate.nodes[0].relationships.associations = Array.from({ length: lines }, (_, i) => line('n0', `n${i + 1}`)); return slate }
  await assert.rejects(versionContent({ slate: hub(201), row: null }), refused)
  const kept = await versionContent({ slate: hub(200), row: null })
  assert.deepEqual([JSON.parse(kept.slate).nodes[0].relationships.associations.length, kept.missing], [200, null])
})

test('what one picture does not hold is counted: notes and lines', async () => {
  const large = await versionContent({ slate: grid(2000), row: null })
  assert.equal(JSON.parse(large.slate).nodes.length, 2000, 'the copy has them all')
  assert.deepEqual(large.missing, { notes: { shown: 1500, of: 2000 }, lines: { shown: 0, of: 0 } })
  const wired = grid(1000)
  wired.nodes.forEach((node, i) => { node.relationships.associations = [1, 2, 3, 4].map((step) => line(`n${i}`, `n${(i + step) % 1000}`)) })
  const lines = await versionContent({ slate: wired, row: null })
  assert.deepEqual(lines.missing, { notes: { shown: 1000, of: 1000 }, lines: { shown: 3000, of: 4000 } })
  const said = (missing) => agreementWords({ name: 'Plan', forms: ['view', 'png'], copy: false, missing })
  assert.match(said(large.missing), /The drawing and its files show only 1,500 of 2,000 notes: this slate is larger than one picture holds\./)
  assert.match(said(lines.missing), /show only 3,000 of 4,000 lines: /)
  assert.doesNotMatch(said(null), /show only/)
})

test('a version larger than one row holds is refused in words that help, never as a failure', async () => {
  const slate = makeSlate()
  slate.nodes = Array.from({ length: 1000 }, (_, i) => note(`n${i}`, 'Plan', 100, i * 120, { vectorPath: `M0 0${' L10 10'.repeat(900)} Z` }))
  await assert.rejects(versionContent({ slate, row: null }), { status: 413, code: 'too_large', message: /Put the part you want to share on a slate of its own/ })
})
