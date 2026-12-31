// A presentation's picture in the library shows ONE step (owner, 2026-12-26, of a card on the homepage: "this one is pretty
// ugly"). Its slate holds the words of every step at once, so a card, My library and the review queue drew them all on top
// of each other. The step is chosen by a rule from the presentation's own data (pictureStep.mjs), so what people publish
// and what a self-hosted server holds has a readable picture too.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { LIVE_SLATE_WORDS, liveSlateHint } from '../web/app/imports/ui/components/library/librarySlateModel.mjs'
import { openingStep, stepFrame, stepNotes, stepPicture, stepTitles, stepOutline, stepsOf } from '../web/app/imports/ui/components/library/pictureStep.mjs'
import { firstStepNotes, frameRegion, slateInSight } from '../web/app/imports/ui/components/library/previewFrame.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { contentForReader } from '../web/app/server/library/content-for-reader.mjs'
import { showcaseContent } from '../web/app/server/library/showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'

const BUILTIN = [...CATALOG_DECKS.map((entry) => [entry.slug, catalogDeckContent(entry, applyPlanToJSON)]), ...showcasePresentations.map((entry) => [entry.slug, showcaseContent(entry)])]
const words = (slate) => slate.nodes.map((node) => node.options).filter((o) => String(o.text || '').trim())
const drawn = (o) => ({ x0: o.xPos, y0: o.yPos, x1: o.xPos + o.width, y1: o.yPos + o.height })
/** Pairs of notes with words that lie on each other, neither one holding the other (a word on its card is no heap). */
const heaped = (slate) => {
  const all = words(slate).map(drawn); let pairs = 0
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
    const holds = (c, d) => c.x0 <= d.x0 + 1 && c.y0 <= d.y0 + 1 && c.x1 >= d.x1 - 1 && c.y1 >= d.y1 - 1
    if (w > 8 && h > 8 && !holds(a, b) && !holds(b, a)) pairs += 1
  }))
  return pairs
}

test('every presentation Slatebox comes with is shown by one step: not its title, never the whole slate', () => {
  assert.ok(BUILTIN.length >= 22)
  for (const [slug, content] of BUILTIN) {
    const read = contentForReader(content), steps = (one) => stepsOf(one).map(({ nodeIds, narrative }) => [nodeIds, narrative])
    assert.deepEqual(steps(read), steps(content), `${slug}: whoever looks at it has its own steps`)
    const picture = stepPicture(read)
    assert.ok(picture, `${slug}: has a picture`)
    assert.ok(picture.index > 0, `${slug}: not its title`)
    assert.ok(picture.slate.nodes.length < content.slate.nodes.length, `${slug}: ${picture.slate.nodes.length} of ${content.slate.nodes.length} notes`)
    assert.ok(words(picture.slate).length > 0, `${slug}: says something`)
    assert.ok(picture.slate.nodes.length <= 60, `${slug}: few enough notes to read`)
    assert.ok(heaped(picture.slate) <= 2, `${slug}: ${heaped(picture.slate)} notes with words on each other`)
    assert.ok(picture.frame.width > 0 && picture.frame.height > 0, `${slug}: framed`)
    assert.deepEqual(picture.slate.options, content.slate.options, `${slug}: on its own ground`)
  }
})

const note = (id, xPos, yPos, text = '') => ({ options: { id, xPos, yPos, width: 100, height: 50, text } })
test('a presentation outline keeps repeated headings and their identities when another step moves', () => {
  const outline = (...labels) => stepOutline({ deck: { viewpoints: labels.map(name => ({ name })) } })
  const steps = outline('Plan', 'Review', 'Plan', '')
  assert.deepEqual(steps.map(s => s.heading), ['Plan', 'Review', 'Plan'])
  assert.equal(new Set(steps.map(s => s.key)).size, 3)
  assert.deepEqual(outline('Review', 'Plan', 'Plan'), [steps[1], steps[0], steps[2]])
})

test('on a phone each of their pages draws one step, not a slate of up to 436 notes, and names every step for a screen reader', () => {
  for (const [slug, content] of BUILTIN) {
    const read = contentForReader(content), titles = stepTitles(read)
    assert.equal(titles.length, stepsOf(read).length, `${slug}: each step says what it is about`)
    assert.ok(titles.every((title) => title.length <= 120), slug)
    const ids = openingStep(read)?.ids ?? firstStepNotes(read)
    if (!ids) continue // it opens on an overview of the whole slate
    const slate = openingStep(read)?.slate ?? read.slate, notes = slate.nodes.map(({ options: o }) => ({ id: o.id, x: o.xPos, y: o.yPos, width: o.width, height: o.height }))
    const seen = slateInSight(slate, frameRegion(notes, ids, { width: 380, height: 300 })), here = new Set(seen.nodes.map((node) => node.options.id))
    assert.ok(ids.every((id) => here.has(id)), `${slug}: all of the step`)
    assert.ok(here.size <= 60, `${slug}: ${here.size} notes`)
  }
})

test('a step brings its own notes and leaves the others, and what it hides, away', () => {
  const content = {
    kind: 'presentation',
    slate: { options: { name: 'x' }, nodes: [note('title', 0, 0, 'Title'), note('a', 0, 0, 'One'), note('b', 200, 0), note('c', 400, 0), note('d', 600, 0), note('late', 0, 0, 'Two'), note('end', 0, 0, 'End')] },
    deck: { deck: { steps: [{ layout: 'title', lit: ['title'], nodeIds: ['title'] }, { lit: ['a', 'b', 'c', 'd'], nodeIds: ['a'], box: { x: -50, y: -50, width: 900, height: 200 }, hide: ['d'] }, { lit: ['late'], nodeIds: ['late'] }, { lit: ['end'], nodeIds: ['end'] }] } },
  }
  assert.equal(stepsOf(content).length, 4)
  const picture = stepPicture(content)
  assert.deepEqual([picture.index, picture.slate.nodes.map((n) => n.options.id)], [1, ['a', 'b', 'c']])
  // with ground around it in proportion: 4% of its longer side
  assert.deepEqual(stepFrame(content, 1), { x: 0, y: 0, width: 500, height: 50 })
  assert.deepEqual(picture.frame, { x: -20, y: -20, width: 540, height: 90 })
  assert.deepEqual(stepNotes(content, 2).map((o) => o.id), ['late'])
  assert.deepEqual(stepFrame(content, 3), { x: 0, y: 0, width: 100, height: 50 })
  // a slate, a smart component, and a presentation without steps are not a presentation's step
  for (const other of [{ ...content, kind: 'slate' }, { kind: 'component', workshop: {} }, { ...content, deck: null }, null]) assert.equal(stepPicture(other), null)
})

test('the library draws that step: its cards, My library, the review queue', () => {
  const still = readFileSync(new URL('../web/app/imports/ui/components/library/gallery/LibraryStill.jsx', import.meta.url), 'utf8')
  assert.match(still, /return stepPicture\(content\)\?\.slate \?\? content\.slate \?\? null/)
  assert.match(still, /drawStill\(el, slate, \{ slice: STILL_SLICE, frame: stepPicture\(body\)\?\.frame \}\)/)
})

test('a presentation\'s page opens on one step when words of other steps lie over its first; else on the whole slate, at its first step', () => {
  const whole = { options: {}, nodes: [note('title', 0, 0, 'Title'), note('a', 0, 0, 'One'), note('b', 200, 0), note('c', 400, 0), note('d', 600, 0), note('end', 0, 900, 'End')] }
  const steps = [{ lit: ['title'], nodeIds: ['title'] }, { lit: ['a', 'b', 'c', 'd'], nodeIds: ['a'] }, { lit: ['end'], nodeIds: ['end'] }]
  const content = { kind: 'presentation', slate: whole, deck: { deck: { steps } } }
  assert.deepEqual(openingStep(content).ids, ['a', 'b', 'c', 'd'])
  const apart = { ...content, slate: { ...whole, nodes: whole.nodes.map((n) => (n.options.id === 'title' ? note('title', 0, 400, 'Title') : n)) } }
  assert.equal(openingStep(apart), null)
  assert.equal(openingStep({ kind: 'slate', slate: whole }), null)
  // a poster of cards, read as one picture, stays whole on its page
  assert.equal(openingStep(BUILTIN.find(([slug]) => slug === 'zero-trust-explained')[1]), null)
  const live = readFileSync(new URL('../web/app/imports/ui/components/library/LibraryLiveSlate.jsx', import.meta.url), 'utf8')
  assert.match(live, /const step = fill \? null : openingStep\(content\)/, 'the full view keeps the whole slate')
  const page = readFileSync(new URL('../web/app/imports/ui/pages/LibraryItem.jsx', import.meta.url), 'utf8')
  assert.match(page, /liveSlateHint\(\{\s*takesTouches, opening: openingStep\(content\), frame: firstStepNotes\(content\),\s*\}\)/)
  assert.match(live, /const opening = !fill && openingStep\(content\)/)
  assert.match(live, /const hint = liveSlateHint\(\{ takesTouches, opening, frame: openOn \}\)/)
  assert.match(live, /aria-label=\{[^\n]*\$\{hint\}/)
  assert.match(LIVE_SLATE_WORDS.oneStep, /Open full view shows the whole slate/)
  for (const opening of [false, true]) for (const frame of [false, true]) {
    assert.equal(liveSlateHint({ takesTouches: true, opening, frame }), opening ? LIVE_SLATE_WORDS.oneStep : LIVE_SLATE_WORDS.readOnly)
    assert.equal(liveSlateHint({ takesTouches: false, opening, frame }), opening || frame ? LIVE_SLATE_WORDS.touchStep : LIVE_SLATE_WORDS.touch)
  }
  for (const said of [LIVE_SLATE_WORDS.touchStep, LIVE_SLATE_WORDS.touch]) assert.doesNotMatch(said, /drag|pinch/)
})
