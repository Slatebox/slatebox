// A presentation plays the steps it was given, whatever its notes are named. A board's notes are named after its columns and
// cards (lane-…, card-…), and so are notes an agent lays by itself: only one a board really drew says that a board stood there.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { presentedSlateLayout } from '../web/app/imports/api/common/slate-layout.mjs'
import { contentForCopy } from '../web/app/server/common/copy-for-reader.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { contentForReader } from '../web/app/server/library/content-for-reader.mjs'
import { showcaseContent } from '../web/app/server/library/showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { deckForReader } from '../web/app/server/methods/hidden-decks.mjs'
import { playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'

const BUILT_IN = [...[...CATALOG_DECKS, ...LIBRARY_TALKS].map((entry) => [entry.slug, () => catalogDeckContent(entry, applyPlanToJSON)]), ...showcasePresentations.map((entry) => [entry.slug, () => showcaseContent(entry)])]
test('every built-in presentation is read and copied with the steps it was written with', () => {
  assert.ok(BUILT_IN.length > 20)
  for (const [slug, make] of BUILT_IN) {
    const content = make(), { deck, slate } = content
    assert.ok(deck.viewpoints.length > 3, slug)
    for (const [door, given] of Object.entries({ page: contentForReader(content).deck, copy: contentForCopy(content).deck, slate: deckForReader(deck, slate) })) {
      assert.deepEqual(given.viewpoints, deck.viewpoints, `${slug}, ${door}`)
      assert.deepEqual(given.deck, deck.deck, `${slug}, ${door}`)
    }
  }
})

const note = (id, text, at) => ({ options: { id, text, xPos: (at % 3) * 300, yPos: Math.floor(at / 3) * 140, width: 220, height: 90 }, relationships: { associations: [] } })
const slateOf = (ids, more = {}) => ({ _id: 's', shareId: 'plan', options: { name: 'Move to the new office' }, nodes: ids.map((id, i) => note(id, `Task ${i + 1}`, i)), ...more })
const svgOf = ({ nodes }) => `<svg xmlns="http://www.w3.org/2000/svg">${nodes.map(({ options: o }) => `<g data-node-id="${o.id}" transform="translate(${o.xPos} ${o.yPos})"><text>${o.text}</text></g>`).join('')}</svg>`
const deckOf = (slate, kept = {}) => ({ _id: 'd', slateShareId: 'plan', name: 'The move', showNarrative: true, isPublished: true, presentationData: presentedSlateLayout(slate), ...kept,
  viewpoints: [{ layout: 'title', nodeIds: slate.nodes.map(({ options }) => options.id), narrative: 'Six weeks, one weekend' }, ...slate.nodes.map(({ options: { id, text } }) => ({ layout: 'group', nodeIds: [id], narrative: `Why ${text.toLowerCase()} comes here` }))] })
/** The same presentation as it is kept: planned (its layout alone), drawn, and with its own copy of the slate. */
const keptWays = (slate) => ({ planned: deckOf(slate), drawn: deckOf(slate, { svg: svgOf(slate) }), copied: deckOf(slate, { slateJSON: playerSlateCopy(slate) }) })
const NAMED = {
  'cards alone': ['card-1', 'card-2', 'card-3', 'card-4', 'card-5'],
  'lanes and cards': ['lane-design', 'lane-build', 'card-1', 'card-2', 'card-3'],
  'names a quiz has too': ['lane-tray', 'lane-c1', 'card-1', 'card-2', 'card-3'],
  'columns too': ['column-design', 'caption-design', 'lane-design', 'card-1', 'card-2'],
  'names of a second board': ['b2:lane-a', 'b2:lane-b', 'b2:card-1', 'b2:card-2', 'b2:card-3'],
}
for (const [name, ids] of Object.entries(NAMED)) test(`notes an agent named like a board's (${name}): their presentation plays its own steps, also once one of them is deleted`, () => {
  const slate = slateOf(ids)
  for (const [way, deck] of Object.entries(keptWays(slate))) {
    assert.equal(deckForReader(deck, slate), deck, way)
    for (const gone of ids.filter((id) => id.includes('card-'))) assert.equal(deckForReader(deck, { ...slate, nodes: slate.nodes.filter(({ options }) => options.id !== gone) }), deck, `${way}, ${gone} deleted`)
  }
  // lanes without a card are no board either
  const lanes = slateOf(['lane-north', 'lane-south', 'hall']), only = deckOf(lanes)
  assert.equal(deckForReader(only, slateOf(['hall'])), only)
  // drawn or copied, it says itself that no board drew them, whatever is left on the slate
  const { drawn, copied } = keptWays(slate), other = slateOf(['hall'])
  if (!ids.some((id) => id.startsWith('column-'))) for (const deck of [drawn, copied]) assert.equal(deckForReader(deck, other), deck, 'all deleted')
})

test('the same beside a board of the team', () => {
  const team = { version: 1, title: 'Retro', lanes: [{ id: 'good', label: 'Went well' }], cards: [{ id: 'k1', label: 'Shipped it', laneId: 'good' }] }
  const slate = slateOf(NAMED['names a quiz has too'], { creative: { revision: 1, model: { kind: 'workshop', workshop: team } } })
  for (const [way, deck] of Object.entries(keptWays(slate))) for (const nodes of [slate.nodes, slate.nodes.slice(0, -1)]) assert.equal(deckForReader(deck, { ...slate, nodes }), deck, way)
})
