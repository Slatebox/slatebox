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
import { isPagePlaceholder } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'

import { litOnScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'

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

test('page-only library copies get a live tour while edited, styled and published decks keep their steps', () => {
  const placeholder = { ...builtIns[0].content.deck, libraryCopy: true }
  assert.equal(isPagePlaceholder(placeholder), true)
  for (const patch of [{ isPublished: true }, { libraryCopy: false }, { deck: {} }, { direction: { steps: [] } },
    { viewpoints: [{}, {}] }, { viewpointsManuallyChanged: { updated: [{}] } }, { viewpointsManuallyChanged: { deleted: [{}] } }]) {
    assert.equal(isPagePlaceholder({ ...placeholder, ...patch }), false)
  }
})

test('each layered poster visits its live labels exactly once between the full-page views', () => {
  for (const { entry, content } of builtIns) {
    const { steps } = libraryPlayRow(content).deck
    const labels = content.slate.nodes.map(n => n.options).filter(o => o.sbPart?.slot === 'key')
    const { boxes } = slateNoteBoxes(content.slate.nodes)
    for (const step of steps) {
      const mobile = litOnScreen(step, { w: 360, h: 740 }, boxes, { inset: 64 })
      for (const id of step.nodeIds) assert.ok(mobile.lit === 'all' || mobile.lit.includes(id), entry.slug + ' clipped ' + id)
    }
    const details = steps.slice(1, -1)
    assert.ok(details.length >= 2 && steps.length <= 16, entry.slug)
    assert.deepEqual(details.flatMap(s => s.nodeIds).sort(), labels.map(o => o.id).sort(), entry.slug)
    for (const step of details) {
      assert.ok(step.box.height < steps[0].box.height && step.kicker, entry.slug)
      for (const o of labels.filter(o => step.nodeIds.includes(o.id))) {
        const b = step.box
        assert.ok(b.x <= o.xPos && b.y <= o.yPos && b.x + b.width + 0.01 >= o.xPos + o.width && b.y + b.height + 0.01 >= o.yPos + o.height, entry.slug)
      }
    }
  }
})

test('a rising staircase follows the lesson from Remember to Create and follows edits on the canvas', () => {
  const slate = structuredClone(builtIns.find(({ entry }) => entry.slug === 'blooms-taxonomy-revised').content.slate)
  const steps = composeInfographicDeck(null, slate).steps
  const levels = ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create']
  assert.deepEqual(steps.filter(s => levels.includes(s.kicker)).map(s => s.kicker), levels)
  const first = steps.find(s => s.kicker === levels[0])
  const label = slate.nodes.find(n => n.options.text === 'Remember').options
  assert.equal(first.nodeIds.length, 2)
  label.xPos += 168
  label.text = 'Recall'
  slate.nodes.reverse()
  const changed = composeInfographicDeck(null, slate).steps.find(s => s.kicker === 'Recall')
  assert.ok(changed && changed.nodeIds.includes(label.id))
  assert.notDeepEqual(changed.box, first.box)
})

test('an authored whole-frame camera keeps the chart and labels together on phones', () => {
  const nodes = [
    { id: 'panel', xPos: 0, yPos: 0, width: 1280, height: 976 },
    { id: 'title', xPos: 90, yPos: 68, width: 920, height: 61, text: 'Fourteen observations', fontSize: 50 },
    { id: 'left', xPos: 58, yPos: 394, width: 93, height: 50, text: '0.01', fontSize: 26 },
    { id: 'right', xPos: 1130, yPos: 394, width: 100, height: 50, text: '0.05', fontSize: 26 },
  ].map(options => ({ options }))
  const boxes = slateNoteBoxes(nodes)
  const nodeIds = nodes.map(n => n.options.id)
  const viewpoints = [{ nodeIds, camera: { fitFrame: true } }, { nodeIds }]
  const row = libraryPlayRow({ kind: 'presentation', slate: { nodes }, deck: { viewpoints } })
  const [scene, ordinary] = publishedLook(row).deck.steps
  assert.equal(ordinary.camera.fitFrame, undefined)
  assert.equal(scene.camera.fitFrame, true)
  for (const [w,h] of [[324,480], [360,800], [390,844]]) {
    const visible = litOnScreen(scene, { w, h }, boxes, { inset: 60 })
    assert.deepEqual(visible.lit, nodeIds)
  }
})
