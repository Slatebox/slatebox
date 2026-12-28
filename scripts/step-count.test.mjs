// A step has one number: the one the presenter's bar shows (presentationSteps.mjs stepOf, BasePresent.jsx), where the
// opening is 0. What people type in the chat and in the presenter's box, every answer about a step, the speaker notes and
// the lines about a live presentation count the same way.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/step-count.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { FIXTURES } from './lift-fixtures.mjs'
import { createConversation } from './chat-transcripts/share-present-harness.mjs'
import { liftAsk } from '../web/app/imports/api/common/lift-ask.mjs'
import { withLifts } from '../web/app/imports/api/common/presentation-lift.mjs'
import { presentationQuality, stampQuality, storedQuality } from '../web/app/imports/api/common/presentation-quality.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { liveDeckFrom } from '../web/app/server/actions/presentations-live.mjs'
import { applyLift } from '../web/app/imports/ui/components/presentations/liftApply.mjs'
import { leftOut, sayLeftOut } from '../web/app/imports/ui/components/presentations/styleRoom.mjs'
import { sceneAsk } from '../web/app/imports/api/common/scene-ask.mjs'
import { leftOutLabels } from '../web/app/imports/ui/components/presentations/leftOutWords.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { localDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { openingOf, playsLive, stepOf } from '../web/app/imports/ui/components/presentations/presentationSteps.mjs'
import { presenterView } from '../web/app/imports/ui/components/presentations/speakerNotesView.mjs'

const plain = FIXTURES.system()
const styled = () => {
  const { slate } = FIXTURES.system(), { layout } = slateLayout({ ...slate, shareId: 's' })
  const worn = wearStyle(JSON.stringify(slate), { id: 'stage' }, { direction: localDirection(layout, { name: 'Plan', style: 'stage' }), name: 'Plan' })
  return { slate: worn.slate, deck: worn.deck }
}
const TALKS = { 'the live canvas': plain, 'a style': styled(), '3D': { ...plain, deck: { ...plain.deck, steps: withLifts({ viewpoints: plain.deck.steps }, [{ step: 1, lift: { move: 'follow' } }]).viewpoints } } }
/** What the bar shows on each step of a talk on the live canvas: "2 / 3". */
const barOf = (steps, view) => { const { step, total } = stepOf(view, steps, { live: true }); return { step, total } }

for (const [name, { slate, deck }] of Object.entries(TALKS)) test(`the bar, the words people type and the answers count the same steps: ${name}`, () => {
  const { steps } = deck
  assert.ok(steps.length > 2)
  steps.forEach((_step, view) => {
    const { step, total } = barOf(steps, view), called = step ? `step ${step}` : 'the opening', Called = step ? `Step ${step}` : 'The opening'
    const flat = applyLift({ ask: { want: 'off' }, deck, slate }), at = { ...deck, steps: withLifts({ viewpoints: steps }, flat.lifts).viewpoints }
    const ask = liftAsk(`show ${called} in 3D`), up = applyLift({ ask, deck: at, slate })
    assert.deepEqual(up.steps, [view], called)
    assert.ok(up.say.startsWith(`3D on ${called}.`), up.say)
    const risen = { ...at, steps: withLifts({ viewpoints: at.steps }, up.lifts).viewpoints }, down = applyLift({ ask: liftAsk(`make ${called} flat`), deck: risen, slate })
    assert.deepEqual([down.lifts.map((lift) => lift.step), down.say], [[view], `${Called} plays in 2D.`])
    const notes = presenterView({ row: { viewpoints: steps }, viewpoints: steps, currentView: view, presentationId: 'p', loaded: true, live: true })
    assert.match(notes.heading, new RegExp(step ? `^Step ${step} of ${total}(:|$)` : '^The opening(:|$)'))
    // the scenes, by hand and in words, and the steps a style has no room for
    assert.ok(sayLeftOut(leftOut({ viewpoints: steps }, [], [view])).includes(`of this presentation: ${called}`))
    assert.equal(sceneAsk(`show ${called} from the left`).step, view)
    const seen = applyLift({ ask: { want: 'scene', step: view, set: { look: 'night' } }, deck, slate })
    // (a step that was in 2D says that it is in 3D now)
    assert.ok(seen.say.startsWith(steps[view].lift ? `${Called}: ` : `${Called} is in 3D now: `), seen.say)
    assert.deepEqual(leftOutLabels([{ line: 0, step: view, what: 'step' }], openingOf(steps, { live: true })), [Called])
  })
  assert.equal(applyLift({ ask: { want: 'on', step: steps.length }, deck, slate }).say, `The last step is step ${barOf(steps, steps.length - 1).step}.`)
})

test('the ideas to make a talk more striking name the steps as the bar does', () => {
  const long = Array.from({ length: 60 }, (_, i) => `w${i}`).join(' '), wide = ['1', '2', '3', '4', '5', '6']
  const at = (index) => presentationQuality({ style: 'voyage', notes: 6, steps: [{ layout: 'title', nodeIds: ['1'] }, { layout: 'hero', nodeIds: ['2'] }, { layout: 'split', nodeIds: ['3'] }, { layout: 'finale', nodeIds: wide }].map((one, k) => (k === index ? { ...one, narrative: long } : one)) })
  for (const index of [0, 1, 2]) {
    const { step } = barOf([{}, {}, {}, {}], index), { items, coaching } = at(index)
    assert.ok(coaching.find(({ id }) => id === `trim:${index}`).ask.startsWith(`Cut ${step ? `step ${step}` : 'the opening'} to `), String(index))
    assert.equal(items.find(({ id }) => id === 'word-budget').detail, `${step ? `Step ${step}` : 'The opening'} has 60 words.`)
  }
  const { detail } = presentationQuality({ style: 'voyage', notes: 6, steps: [{ layout: 'title', nodeIds: ['1'] }, ...[1, 2, 3].map(() => ({ layout: 'group', nodeIds: wide, narrative: 'all of it' })), { layout: 'finale', nodeIds: wide }] }).items.find(({ id }) => id === 'no-caption-walkthrough')
  assert.match(detail, /^Steps 2, 3 show the whole diagram/)
  // a checklist kept before counts from one: it is made again
  const row = { viewpoints: [{ nodeIds: ['1'], narrative: 'x' }], style: 'voyage' }
  assert.equal(storedQuality({ ...row, quality: { items: [], key: 'j.1' } }), null)
  assert.ok(storedQuality(stampQuality({ ...row, quality: { items: [] } })))
})

const chatOver = (steps, opening) => createConversation({ answers: {
  'presentations.live.start': { sessionId: 'live1', controlKey: 'a'.repeat(64), revision: 1, step: -1, steps, ...(opening !== undefined && { opening }), expiresAt: 9e12 },
  'presentations.live.move': (input) => ({ sessionId: 'live1', revision: input.revision + 1, step: input.step, expiresAt: 9e12 }),
} })
test('presenting to everyone from the chat: "Now on step 2 of 3" is what their bar shows, and "go to step 2" goes there', async () => {
  for (const [name, { deck }] of Object.entries(TALKS)) {
    const followed = liveDeckFrom({ viewpoints: deck.steps, deck }), opening = openingOf(followed.viewpoints, { live: playsLive(followed) })
    const chat = chatOver(deck.steps.length, opening)
    assert.match((await chat.say('present to everyone here')).words, /Now on the opening\.$/, name)
    for (const words of ['next slide', 'go to step 2', 'previous']) {
      const { words: said } = await chat.say(words), { step, total } = barOf(deck.steps, chat.session.live.step)
      assert.ok(said.endsWith(step ? `Now on step ${step} of ${total}.` : 'Now on the opening.'), `${name}: ${words}: ${said}`)
      if (words === 'next slide') assert.equal(step, 1)
      if (words === 'go to step 2') assert.equal(step, 2)
    }
  }
  // a talk that starts on the whole slate: its first step is step 1
  const chat = chatOver(3, -1)
  assert.match((await chat.say('present to everyone here')).words, /Now on the whole slate\.$/)
  assert.match((await chat.say('go to step 2')).words, /Now on step 2 of 3\.$/)
  assert.equal(chat.session.live.step, 1)
})
