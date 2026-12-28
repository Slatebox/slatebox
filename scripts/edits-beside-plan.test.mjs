// Something changed in the presenter while Slatebox's plan is ready and waits to be used: the sequence on the screen becomes a
// version of this person's own, with the change, and the plan stays whole in its version. The presenter in jsdom, over the
// server's own methods and an in-memory database.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { act, automatic, button, publishButton, closeAll, layout, nodes, options, present, press, pushInDeckRecord, settle, until } from './lib/presenter-page.mjs'
import { hasHiddenLines, marksIn, remarked } from '../web/app/imports/api/common/hidden-lines.mjs'
import { keepNotes, notesForSteps, stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { presenterView } from '../web/app/imports/ui/components/presentations/speakerNotesView.mjs'

await import('../web/app/server/methods/presentations.js')
const { db } = meteor
const { haveIds, stepId } = await import('../web/app/imports/api/common/step-ids.mjs')
const { liftedSteps } = await import('../web/app/imports/api/common/presentation-lift.mjs')
const UPDATE = 'presentations.update', ana = { userId: 'ana' }
const sequence = automatic.viewpoints
const direction = { ...automatic.direction, steps: automatic.direction.steps.filter((_step, index) => index < 2 || index % 2 === 0) }
const plan = pushInDeckRecord({ layout, name: options.name, direction })
const steps = (row) => row.viewpoints.map((step) => [stepKey(step), step.narrative ?? ''])
const unnamed = (value) => JSON.parse(JSON.stringify(value, (key, one) => (key === 'sid' ? undefined : one)))
const rows = () => [...db.slatePresentations.docs.values()].map((row) => structuredClone(row)).sort((a, b) => a.version - b.version)
const quiet = async (fn) => { const { log } = console; console.log = () => {}; try { return await fn() } finally { console.log = log } }

let answer = null
afterEach(closeAll)
beforeEach(async () => {
  meteor.resetDb()
  answer = null
  await db.users.insertMany([{ _id: 'ana' }, { _id: 'ben' }])
  await db.slates.insertMany([{ _id: 's1', shareId: 'abc123', userId: 'ana', options: { id: 's1', ...options }, nodes }])
  await db.slatePresentations.insertMany([{ _id: 'plan', slateShareId: 'abc123', userId: 'ana', version: 1, automatic: false, name: 'The plan', showNarrative: true, autoplayOnPublish: false, layoutKey: 'k', presentationData: JSON.stringify(layout),
    viewpoints: plan.viewpoints, direction: plan.direction, style: plan.style, speakerNotes: [] }])
  meteor.Meteor.callAsync = async (name, input) => {
    if (!/^presentations\.analyze/.test(name)) return quiet(() => meteor.call(name, ana, input))
    await new Promise((done) => { answer = done })
    return { ...rows()[0], presentationId: 'plan' }
  }
})
/** The presenter past the start when the plan comes: it waits. */
async function waiting() {
  const talk = await present()
  await talk.at(2)
  await until(() => answer, 'the plan was asked for')
  await act(async () => { answer() })
  await until(() => button('Use it'), 'the plan is offered')
  await settle(60)
  return talk
}
const find = (selector, words) => [...document.querySelectorAll(selector)].find((each) => each.textContent.trim() === words)
/** A button of the presenter, in its More sheet where it is not in the bar. */
async function tool(words) {
  const it = () => (typeof words === 'function' ? words() : button(words))
  if (!it() && button('More presenter options')) await press(button('More presenter options'))
  return until(it, 'the tool')
}
const away = () => act(async () => { for (const each of document.querySelectorAll('.MuiPopover-root > .MuiBackdrop-root')) each.click() })
/** The settings of a step, by its number on the slate (the opening is 0). */
async function stepSettings(number) {
  await press(await tool('Presentation settings'))
  const numbers = await until(() => find('label', 'Show Scene Boundaries') ?? find('p', 'Show Scene Boundaries')?.closest('label'), 'the switch')
  if (!numbers.querySelector('input').checked) await press(numbers)
  await away()
  await press(await until(() => button(`Edit viewpoint ${number}`), `step ${number}`))
  await until(() => find('label', 'Narrative'), 'its settings')
}
const type = (box, value) => act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, value); box.dispatchEvent(new window.Event('input', { bubbles: true })) })
const own = { viewpoints: sequence, direction: automatic.direction, style: automatic.style }

test('kept beside the plan: a version of its own with the steps that play, the plan as it was', async () => {
  const [before] = rows()
  const got = await meteor.call(UPDATE, ana, { presentationId: 'plan', beside: own })
  assert.equal(got.version, 2)
  const [first, second] = rows()
  assert.deepEqual(first, before)
  assert.deepEqual([second._id, second.userId, second.slateShareId, second.automatic, second.isPublished ?? false, second.showNarrative, second.autoplayOnPublish, second.layoutKey], [got.presentationId, 'ana', 'abc123', false, false, true, false, 'k'])
  assert.deepEqual(steps(second), steps({ viewpoints: sequence }))
  assert.equal(second.style.id ?? second.style, automatic.style.id ?? automatic.style)
  assert.equal(second.direction.steps.length, automatic.direction.steps.length)
})
test('the version of their own has the names and the scenes of the steps on the screen, and nothing a page made up', async () => {
  const played = sequence.map((step, k) => ({ ...step, sid: `mine${k}`, ...(k === 2 && { lift: { turn: 20, tilt: 40, set: true, chosen: '3d' } }), made: 'up' }))
  await meteor.call(UPDATE, ana, { presentationId: 'plan', beside: { ...own, viewpoints: played } })
  const [first, second] = rows()
  assert.deepEqual(second.viewpoints.map(stepId), played.map(({ sid }) => sid))
  assert.deepEqual(liftedSteps(second.viewpoints), [2])
  assert.ok(second.viewpoints.every((step) => !('made' in step)))
  assert.equal(liftedSteps(first.viewpoints).length, 0, 'the plan stays flat')
})
test('kept beside the plan only by whoever may present the slate, from a presentation of their own', async () => {
  await assert.rejects(meteor.call(UPDATE, { userId: 'ben' }, { presentationId: 'plan', beside: own }), { error: 'presentation-not-found' })
  await db.slates.updateOne({ _id: 's1' }, { $set: { userId: 'ben' } })
  await assert.rejects(meteor.call(UPDATE, ana, { presentationId: 'plan', beside: own }), { error: 'slate-denied' })
  assert.equal(rows().length, 1)
})
test('speaker notes written for the plan go along to the steps with the same notes', async () => {
  const at = plan.viewpoints.findIndex((step, index) => index > 0 && sequence.filter((each) => stepKey(each) === stepKey(step)).length === 1)
  await db.slatePresentations.updateOne({ _id: 'plan' }, { $set: { speakerNotes: keepNotes(plan.viewpoints, plan.viewpoints.map((_step, index) => (index === at ? 'Say this' : ''))) } })
  await meteor.call(UPDATE, ana, { presentationId: 'plan', beside: own })
  const { presentations } = await meteor.call('presentations.forPlayer', ana, { slateShareId: 'abc123', asPublished: false })
  const mine = presentations.find(({ version }) => version === 2)
  assert.equal(notesForSteps(mine.viewpoints, mine.speakerNotes)[sequence.findIndex((step) => stepKey(step) === stepKey(plan.viewpoints[at]))], 'Say this')
})

test('published while the plan waits: what is on the screen goes out, the plan stays whole, and the page says so', async () => {
  const [before] = rows(), talk = await waiting()
  await press(await tool(publishButton))
  await until(() => rows().some((row) => row.isPublished), 'it is published')
  await settle(80)
  const [first, second, ...more] = rows()
  assert.deepEqual([more.length, first.isPublished ?? false, second.isPublished], [0, false, true])
  assert.deepEqual([steps(first), first.direction], [steps(before), before.direction], 'the plan')
  assert.deepEqual(steps(second), steps({ viewpoints: sequence }), 'what was on the screen')
  // Revert check: the page's steps had no names, and its next change went by the notes of a step alone
  assert.deepEqual(second.viewpoints.map(stepId), talk.now().viewpoints.map(stepId))
  assert.match(document.body.textContent, /Published!.*Slatebox's plan stays version 1\./)
  assert.match(document.body.textContent, /Slatebox's plan is version 1/)
  await press(button('Use it'))
  await until(() => talk.now().presentationName === 'The plan', 'the plan plays')
  assert.deepEqual(talk.now().viewpoints.map(stepKey), plan.viewpoints.map(stepKey))
  await settle(60)
  // chosen after their own version: the newest now, so it is what opens next; both others are there still
  const [one, two, three, ...none] = rows()
  assert.deepEqual([none.length, three.version, three.name, three.isPublished ?? false], [0, 3, 'The plan', false])
  // (saved now, its steps have their lasting names)
  assert.ok(haveIds(three.viewpoints) && haveIds(three.direction.steps))
  assert.deepEqual([steps(three), unnamed(three.direction), three.style], [steps(before), before.direction, before.style])
  assert.deepEqual([steps(one), steps(two), two.isPublished], [steps(before), steps({ viewpoints: sequence }), true])
  await talk.close()
})
test('used with nothing changed before, the plan stays the one version there is', async () => {
  const [before] = rows(), talk = await waiting()
  await press(button('Use it'))
  await until(() => talk.now().presentationName === 'The plan', 'the plan plays')
  await settle(60)
  assert.deepEqual(rows(), [before])
  assert.deepEqual(await meteor.call(UPDATE, ana, { presentationId: 'plan', newest: true }), { presentationId: 'plan', version: 1 }, 'asked of the newest, nothing is made')
  await talk.close()
})
test('while a change is being kept, the plan cannot be used yet; right after it can', async () => {
  const talk = await waiting(), send = globalThis.Meteor.callAsync
  let go = null
  globalThis.Meteor.callAsync = async (name, input) => { if (input?.beside) await new Promise((done) => { go = done }); return send(name, input) }
  await press(await tool(publishButton))
  await until(() => go, 'it is being kept')
  assert.equal(button('Use it').disabled, true)
  await act(async () => { go() })
  await until(() => rows().some((row) => row.isPublished), 'it is published')
  await until(() => button('Use it')?.disabled === false, 'the plan can be used')
  await talk.close()
})
test('until the change itself is saved the plan cannot be used either; used after it, the plan is what plays', async () => {
  const talk = await waiting(), send = globalThis.Meteor.callAsync
  let go = null
  await stepSettings(2)
  await type(document.getElementById(find('label', 'Narrative').htmlFor), 'Words of Ana')
  globalThis.Meteor.callAsync = async (name, input) => { if (input?.updatedViewpoint) await new Promise((done) => { go = done }); return send(name, input) }
  await press(button('Save'))
  await until(() => go, 'it is being saved')
  await settle(60)
  assert.equal(rows().length, 2, 'their version is there already')
  assert.equal(button('Use it').disabled, true)
  await act(async () => { go() })
  await until(() => button('Use it')?.disabled === false, 'the plan can be used')
  await press(button('Use it'))
  await until(() => talk.now().presentationName === 'The plan', 'the plan plays')
  await settle(80)
  assert.deepEqual(talk.now().viewpoints.map(stepKey), plan.viewpoints.map(stepKey))
  assert.equal(rows()[1].viewpoints[2].narrative, 'Words of Ana')
  await talk.close()
})
test('a change that could not be saved: it stays on the screen, the page says so, and the plan is offered again', async () => {
  const [before] = rows(), talk = await waiting(), send = globalThis.Meteor.callAsync
  const words = () => document.getElementById(find('label', 'Narrative').htmlFor)
  await stepSettings(2)
  await type(words(), 'Words of Ana')
  globalThis.Meteor.callAsync = async (name, input) => { if (input?.updatedViewpoint) throw Object.assign(new Error('busy'), { reason: 'The server is busy.' }); return send(name, input) }
  await press(button('Save'))
  await until(() => document.body.textContent.includes('The server is busy.'), 'the page says so')
  assert.equal(words().value, 'Words of Ana')
  assert.deepEqual(talk.now().viewpoints.map(stepKey), sequence.map(stepKey))
  assert.equal(button('Use it').disabled, false)
  assert.deepEqual(steps(rows()[0]), steps(before))
  // pressed once more, it is saved, in the same version
  globalThis.Meteor.callAsync = send
  await press(button('Save'))
  await until(() => rows()[1].viewpoints[2].narrative === 'Words of Ana', 'it is saved')
  assert.equal(rows().length, 2)
  await talk.close()
})
test('words of a step changed while the plan waits: they are in a version of their own, the plan has its own words, and the page says so', async () => {
  const [before] = rows(), talk = await waiting()
  await stepSettings(2)
  await type(document.getElementById(find('label', 'Narrative').htmlFor), 'Words of Ana')
  await press(button('Save'))
  await until(() => rows().length === 2, 'a version of its own')
  await settle(80)
  const [first, second] = rows()
  assert.deepEqual(steps(first), steps(before))
  assert.deepEqual(steps(second), steps({ viewpoints: sequence }).map((step, index) => (index === 2 ? [step[0], 'Words of Ana'] : step)))
  assert.match(document.body.textContent, /Your change is kept as version 2\. Slatebox's plan stays version 1\./)
  // and what is changed next goes into the same version
  await stepSettings(4)
  await press(button('Delete'))
  await press(await until(() => button('Delete step'), 'it asks first'))
  await until(() => rows()[1].viewpoints.length === sequence.length - 1, 'the step is gone')
  assert.equal(rows().length, 2)
  assert.deepEqual(steps(rows()[0]), steps(before))
  await talk.close()
})
test('published twice, it is one version of their own', async () => {
  const talk = await waiting()
  await press(await tool(publishButton))
  await until(() => rows().some((row) => row.isPublished), 'it is published')
  await settle(80)
  await meteor.call(UPDATE, ana, { presentationId: rows()[1]._id, isPublic: false })
  assert.equal(rows().length, 2)
  await talk.close()
})

test('a presentation made the newest keeps a hidden line hidden, and the page can save it', async () => {
  // a board on the slate hides the note a step reads out
  const board = { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'ana', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['g2a'] }] } }
  await db.slates.updateOne({ _id: 's1' }, { $set: { creative: { revision: 1, model: { kind: 'workshop', workshop: board } } } })
  const said = [['g1', 'First'], ['g2a', 'Point a of 2 is the answer'], ['g3', 'Last']].map(([id, narrative]) => ({ nodeIds: [id], narrative, duration: 3000 }))
  await db.slatePresentations.updateOne({ _id: 'plan' }, { $set: { viewpoints: said, direction: null, style: null } })
  const open = (selectVersion) => meteor.call('presentations.load', ana, { slate: { shareId: 'abc123', name: 'The shop' }, selectVersion })
  const plan1 = await open(1)
  assert.ok(hasHiddenLines(plan1.viewpoints), 'the line is hidden on the page')
  await meteor.call(UPDATE, ana, { presentationId: 'plan', beside: { viewpoints: said.slice(0, 1) } })
  const now = await meteor.call(UPDATE, ana, { presentationId: 'plan', newest: true })
  assert.equal(now.version, 3)
  assert.doesNotMatch(JSON.stringify(now), /answer/)
  const here = remarked(plan1.viewpoints, now.marks)
  assert.deepEqual(marksIn(here), marksIn((await open(3)).viewpoints), 'the marks a fresh page gets')
  await meteor.call(UPDATE, ana, { presentationId: now.presentationId, marks: true, viewpoints: [here[2], here[1], here[0]] })
  const { asStored } = await import('../web/app/server/methods/presentations.js')
  assert.deepEqual((await asStored(rows()[2])).viewpoints.map((step) => step.narrative), ['Last', 'Point a of 2 is the answer', 'First'])
})

test('speaker notes wait for the plan too, unless it has the very steps that play', () => {
  const view = (saved, planWaits) => presenterView({ row: { viewpoints: saved }, viewpoints: sequence, currentView: 2, presentationId: 'plan', loaded: true, planWaits })
  const turned = [sequence[0], ...sequence.slice(1, -1).reverse(), sequence.at(-1)]
  assert.deepEqual([view(turned, true).editable, view(plan.viewpoints, true).editable, view(sequence, true).editable, view(turned, false).editable], [false, false, true, true])
  assert.match(view(turned, true).message, /Press Use it/)
})
