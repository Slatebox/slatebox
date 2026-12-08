// Play on a library item (/library/<slug>/play, Present.jsx libraryDeck -> PresentPublishedSlate): the PROD un-hide walk
// of 2026-12-07 found every built-in infographic slate's Play said "Presentation unavailable" (its deck has viewpoints
// and a player copy of the slate, but no drawing, no worn style's deck and no art direction, so the published player
// had nothing to play). An infographic slate now plays as Present plays it inside a copy (composeInfographicDeck over
// its section groups); a styled presentation still plays its own published deck as it is.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { infographicShowcaseContent } from '../web/app/server/library/infographic-showcase.mjs'
import { showcaseContent } from '../web/app/server/library/showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { composeInfographicDeck } from '../web/app/imports/ui/components/presentations/presentationInfographic.mjs'
import { libraryPlayRow, playerCanPlay, publishedLook } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'

const builtIns = LIBRARY_INFOGRAPHICS.map((entry) => ({ entry, content: infographicShowcaseContent(entry, applyPlanToJSON) }))

test('every built-in infographic slate plays on /library/<slug>/play (was "Presentation unavailable")', () => {
  assert.equal(builtIns.length, 16)
  for (const { entry, content } of builtIns) {
    // the row the page handed the player before: nothing it could play
    assert.equal(playerCanPlay({ ...content.deck, isPublic: true, isEmbedded: false }), false, `${entry.slug}: the old row`)
    const row = libraryPlayRow(content)
    assert.ok(playerCanPlay(row), `${entry.slug}: plays`)
    // the same deck Present plays in a copy of the slate: cover, one flight per section group, finale
    const inCopy = composeInfographicDeck(null, content.slate)
    const look = publishedLook(row)
    assert.equal(look.deck.steps.length, inCopy.steps.length, entry.slug)
    assert.deepEqual(look.deck.steps.map((s) => s.layout), inCopy.steps.map((s) => s.layout), entry.slug)
    assert.equal(look.deck.steps[0].layout, 'cover')
    assert.equal(look.deck.steps.at(-1).layout, 'finale')
    assert.ok(look.deck.steps.length >= content.deck.viewpoints.length, `${entry.slug}: every published step is played`)
    // every note a step lights is on the slate the player draws
    const drawn = new Set(JSON.parse(row.slateJSON).nodes.map((n) => String(n.options.id)))
    for (const step of look.deck.steps) for (const id of step.nodeIds) assert.ok(drawn.has(String(id)), `${entry.slug}: ${id} drawn`)
    // the slate as published plays, its art included (the deck's player copy leaves art and pictures out)
    const played = JSON.parse(row.slateJSON)
    assert.equal(played.nodes.length, content.slate.nodes.length, entry.slug)
    const art = (doc) => doc.nodes.filter((n) => n.options.svgContent || n.options.artwork || n.options.image).length
    assert.equal(art(played), art(content.slate), `${entry.slug}: art kept`)
    // the slate's own background plays behind it
    assert.equal(look.background, content.slate.options?.containerStyle?.backgroundColor || null)
    assert.equal(row.isPublic, true)
    assert.equal(row.isEmbedded, false)
  }
})

test('a styled library presentation still plays its own published deck, untouched', () => {
  for (const entry of showcasePresentations.slice(0, 4)) {
    const content = showcaseContent(entry)
    const row = libraryPlayRow(content)
    assert.ok(playerCanPlay(row), entry.slug)
    assert.equal(row.deck, content.deck.deck, `${entry.slug}: the published deck as is`)
    assert.equal(publishedLook(row).deck, content.deck.deck)
  }
})

test('a slate published with plain steps plays the camera over its notes; no deck, nothing to play', () => {
  const slate = { options: { name: 'Plain' }, nodes: [
    { options: { id: 'a', xPos: 0, yPos: 0, width: 100, height: 60, text: 'One' } },
    { options: { id: 'b', xPos: 300, yPos: 0, width: 100, height: 60, text: 'Two' } },
  ] }
  const row = libraryPlayRow({ kind: 'slate', slate, deck: { name: 'Plain', viewpoints: [{ nodeIds: ['a'] }, { nodeIds: ['b'] }], slateJSON: JSON.stringify(slate) } })
  assert.ok(playerCanPlay(row))
  assert.deepEqual(publishedLook(row).deck.steps.map((s) => s.nodeIds), [['a'], ['b']])
  assert.equal(libraryPlayRow({ kind: 'slate', slate }), null)
  assert.equal(libraryPlayRow(null), null)
})
