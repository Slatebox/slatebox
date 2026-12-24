// A found picture on a slate (web/app/imports/api/common/picture-credit.mjs): its credit and license stay with it wherever the
// slate goes (a library package, a presentation, the slate that wears one; a team's move is in team-export.test.mjs), and
// it never makes the slate an infographic. "Another picture" in a presentation finds one that was not shown yet.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/picture-credit-travels.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { citeFromText, citeWithPicture, creditLine, creditText, pictureCreditOf } from '../web/app/imports/api/common/picture-credit.mjs'
import { matchFacilitationIntent } from '../web/app/imports/api/common/chat-intents/facilitation-match.mjs'
import { slateCarriesFacts } from '../web/app/imports/ui/components/infographics/factsModel.mjs'
import { composeInfographicDeck } from '../web/app/imports/ui/components/presentations/presentationInfographic.mjs'
import { carryImages, composeDeck, normalizeDirection, pictureSlots } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { ASSET_PREFIX, rehostAssets } from '../web/app/server/library/package.mjs'
import { pictureChange, resolveDirectionImages, sanitizeBakedDeck, sanitizeDirectionShape } from '../web/app/server/methods/presentationDeck.mjs'
import { factEdit } from '../web/app/server/actions/infographics/facts.mjs'
import { slateOfLayout, whatIsSlatebox } from './presentation-fixtures.mjs'

const CREDIT = { id: 'aic:1', title: 'Bridge at Night', by: 'Ada Painter', date: '1880', source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' }
const STORED = 'https://files.example/2026/12/21/u_a_1.jpg'
const note = (id, more = {}) => ({ options: { id, text: 'We have 6 people', xPos: 0, yPos: 0, width: 200, height: 100, ...more }, relationships: { associations: [] } })
const slate = () => ({ options: { name: 'Plan' }, nodes: [note('a', { groupId: 'g1' }), note('b', { groupId: 'g1', xPos: 300 }), note('c', { xPos: 900 }), note('p', { text: '', image: STORED, cite: citeWithPicture(null, STORED, CREDIT) })] })

// ---- never an infographic ---------------------------------------------------------------------

test('a found picture never makes a slate an infographic: not its panel, not Present, not "change the 6 to 7"', () => {
  assert.equal(slateCarriesFacts(slate()), false)
  assert.equal(slateCarriesFacts(slate()) ? composeInfographicDeck(null, slate()) : null, null)
  assert.equal(matchFacilitationIntent('change the 6 to 7', { factsHere: slateCarriesFacts(slate()) }), null)
  // both facts a picture has, each by itself: factsModel.mjs names them again, as it imports nothing
  for (const fact of citeWithPicture(null, STORED, CREDIT).facts) assert.equal(slateCarriesFacts({ nodes: [note('p', { cite: { facts: [fact] } })] }), false, fact.id)
  // a slate that does cite a fact still carries facts, with or without a picture
  const cited = slate()
  cited.nodes[3].options.cite = citeWithPicture({ facts: [{ id: 'fact-1', display: '42%', status: 'sourced' }] }, STORED, CREDIT)
  assert.equal(slateCarriesFacts(cited), true)
})

test('editing a fact on a note with a found picture keeps the picture\'s credit, within what a note may cite', () => {
  const facts = Array.from({ length: 10 }, (_, i) => ({ id: `fact-${i}`, display: `${i + 1}%`, status: 'sourced', source: { kind: 'doc', ref: 'report' } }))
  const cite = citeWithPicture({ facts }, STORED, CREDIT)
  assert.equal(cite.facts.length, 12)
  const edit = factEdit({ options: {}, nodes: [note('p', { text: '1% here', image: STORED, cite })] }, 'fact-0', { display: '9%' })
  const changed = (edit.operations ?? edit)[0].changes.cite
  assert.ok(changed.facts.length <= 12)
  assert.ok(pictureCreditOf({ image: STORED, cite: changed }))
})

// ---- a library package ------------------------------------------------------------------------

test('a library package stores the picture under a new name, and its credit goes along', async () => {
  const packed = JSON.parse(JSON.stringify({ slate: slate() }).replaceAll(STORED, `${ASSET_PREFIX}h1`))
  const back = await rehostAssets(packed, { h1: { b64: 'AA', type: 'image/jpeg' } }, { store: async () => 'https://other.example/files/2026/12/22/u_b_2.jpg' })
  const options = back.slate.nodes.find((n) => n.options.id === 'p').options
  assert.match(options.image, /u_b_2/)
  assert.deepEqual(pictureCreditOf(options), pictureCreditOf({ image: STORED, cite: citeWithPicture(null, STORED, CREDIT) }))
})

// ---- a presentation ---------------------------------------------------------------------------

const item = (credit, n = 1) => ({ link: `https://www.artic.edu/iiif/2/${n}.jpg`, displayLink: credit.source, image: { contextLink: credit.page }, picture: credit })
const direction = () => normalizeDirection({
  // the editorial cover is where this deck shows a picture (a style leaves one out where it has no room)
  style: 'editorial', title: 'Six ways in.', cover: { query: 'bridge at night', why: 'MCP is a bridge between tools' },
  steps: [
    { layout: 'overview', nodeIds: ['n0'], caption: 'The whole map.' },
    { layout: 'dive', nodeIds: ['b5', 'l9', 'l10'], caption: 'Agents edit too.' },
  ],
}, whatIsSlatebox(), { name: 'Plan' })
const withPicture = async (credit = CREDIT) => (await resolveDirectionImages(direction(), { search: async () => ({ items: [item(credit)] }), copy: async (link, found) => (found?.picture?.id === credit.id ? STORED : null) })).direction

test('a presentation keeps title, maker, collection, license and page, through saving, changing and publishing', async () => {
  const found = await withPicture()
  const kept = (dir) => pictureSlots(JSON.parse(JSON.stringify(dir))).find(({ image }) => image.url)?.image.credit
  assert.equal(kept(found), creditText(CREDIT))
  assert.equal(kept(normalizeDirection(found, whatIsSlatebox(), { name: 'Plan' })), creditText(CREDIT))
  assert.equal(kept(sanitizeDirectionShape(found)), creditText(CREDIT))
  assert.equal(kept(carryImages(direction(), [found])), creditText(CREDIT), 'the next deck of the slate reuses the picture with its credit')
  // what the player shows, whole: a long title is cut, the collection and the license never
  const shown = (deck) => deck.stageNotes.filter((n) => n.image === STORED)
  assert.ok(shown(composeDeck(whatIsSlatebox(), found)).length)
  assert.ok(shown(composeDeck(whatIsSlatebox(), found)).every((n) => n.credit === creditLine(CREDIT)))
  const long = await withPicture({ ...CREDIT, title: 'A very long title '.repeat(20), by: 'Somebody with a long name '.repeat(10) })
  for (const n of shown(composeDeck(whatIsSlatebox(), long))) assert.match(n.credit, /Art Institute of Chicago\. CC0 1\.0\.$/)
})

test('a slate that wears the presentation keeps the credit on the picture\'s note; the published deck names it', async () => {
  const found = await withPicture()
  const { slate: worn, deck } = wearStyle(slateOfLayout(whatIsSlatebox(), 'Plan'), found.style, { direction: found, name: 'Plan' })
  const pictures = worn.nodes.filter((n) => n.options.image === STORED)
  assert.ok(pictures.length)
  for (const { options } of pictures) {
    assert.equal(options.credit, undefined)
    assert.equal(options.creditText, undefined)
    assert.deepEqual(pictureCreditOf(options), { line: creditLine(CREDIT), page: CREDIT.page, source: CREDIT.source, license: 'CC0 1.0' })
  }
  assert.equal(slateCarriesFacts(worn), false)
  const steps = deck.steps.filter((step) => step.credits?.length)
  assert.ok(steps.length)
  assert.ok(steps.every((step) => step.credits.includes(creditLine(CREDIT))))
  const published = sanitizeBakedDeck?.(deck)
  if (published) assert.ok(JSON.stringify(published).includes(creditLine(CREDIT)))
})

test('only a credit this app wrote becomes one: a web page\'s name or other words do not', () => {
  assert.deepEqual(citeFromText(STORED, creditText(CREDIT)), citeWithPicture(null, STORED, CREDIT))
  for (const text of ['stranger.example', 'stranger.example · https://stranger.example/page', '', null, 'Title. Museum. All rights reserved. · https://x.example']) assert.equal(citeFromText(STORED, text), null, String(text))
})

test('"another picture": the first page counts too, none is shown twice, and the search says when there is none left', async () => {
  const five = [1, 2, 3, 4, 5].map((n) => item({ ...CREDIT, id: `aic:${n}`, title: `Bridge ${n}`, page: `https://www.artic.edu/artworks/${n}` }, n))
  let copies = 0
  const pages = []
  const search = async (query, page) => { pages.push(page); return { items: page === 0 ? five : [], queries: { nextPage: [] } } }
  // every copy has a new name, so only the page a picture is from tells them apart
  const copy = async () => `https://files.example/new${++copies}.jpg`
  let row = { presentationData: JSON.stringify(whatIsSlatebox()), direction: await withPicture(), style: { id: 'editorial' } }
  const slot = pictureSlots(JSON.parse(JSON.stringify(row.direction))).findIndex(({ image }) => image.url)
  const titles = []
  for (let i = 0; i < 4; i += 1) {
    const change = await pictureChange(row, { slot, action: 'next' }, { search, copy })
    assert.ok(change, `change ${i + 1}`)
    row = { ...row, direction: sanitizeDirectionShape(JSON.parse(JSON.stringify(change.direction))) }
    titles.push(pictureSlots(row.direction)[slot].image.credit.split(',')[0])
  }
  assert.deepEqual(titles, ['Bridge 2', 'Bridge 3', 'Bridge 4', 'Bridge 5'], 'not number 1, which was on the deck first')
  assert.equal(await pictureChange(row, { slot, action: 'next' }, { search, copy }), null)
  assert.equal(copies, 4, 'one copy for each change')
  assert.ok(pages.every((page) => page === 0), 'no further page is searched (and counted) when there is none')
})
