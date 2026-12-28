// What a person chose step by step (2D | 3D, a scene) when the talk is planned again: asked for other words, the new version
// has it on the same steps and on no others, and what has no step there any more is said. The server's own method with a
// stand-in for the model, and what the page asks after it (PresentSlate.jsx handleRefinementClose).
// Run: node --import ./scripts/one-engine.mjs --test scripts/present-choice-kept.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { note, doc } from './lift-fixtures.mjs'
import { stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { againIn3D, liftedSteps, lostScenes } from '../web/app/imports/api/common/presentation-lift.mjs'
import { applyLift } from '../web/app/imports/ui/components/presentations/liftApply.mjs'
import { playableDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { styledDeck } from '../web/app/imports/ui/components/presentations/pageLook.mjs'
import { sayLost } from '../web/app/imports/ui/components/presentations/presentationSteps.mjs'

process.env.SLATEBOX_3D = '1'
// what the agent answers: its steps, and which of them it wants in 3D
let answer = null
const asked = []
meteor.mock('server/methods/ai/req', { default: async (options) => { asked.push(options); return { json: { content: [{ type: 'tool_use', id: 't1', name: 'createPresentation', input: answer }] } } } })
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')

const { db } = meteor, me = { userId: 'own' }, clone = (value) => JSON.parse(JSON.stringify(value))
const C = { fontColor: '#ffffff', foregroundColor: '#ffffff', borderWidth: 0 }
const slate = doc([
  note('title', 'Harbor plan', 0, -260, 520, 90, { ...C, backgroundColor: 'transparent', fontSize: 54 }), note('ship', 'Ship lands', 0, 0, 220, 220, { ...C, backgroundColor: '#1d6fa5' }),
  note('gate', 'Customs', 360, -10, 240, 240, { ...C, backgroundColor: '#b4541f' }, 'ship'), note('yard', 'Yard', 760, -160, 260, 140, { ...C, backgroundColor: '#2f7d4f' }, 'gate'),
  note('hold', 'Held', 760, 160, 260, 140, { ...C, backgroundColor: '#7a3b8f' }, 'gate'), note('truck', 'Truck', 1160, -160, 240, 140, { ...C, backgroundColor: '#333f8f' }, 'yard'),
])
const plan = (words, { groups = [['ship', 'gate'], ['gate', 'hold'], ['yard', 'truck']], lifts = [] } = {}) => ({ name: 'Harbor plan', description: 'Goods', opening: 'From ship to truck', closing: 'That is all', style: 'calm', title: 'Harbor plan', kicker: 'Plan', subtitle: 'Ship to truck', cta: 'Go',
  segments: groups.map((nodeIds, k) => ({ nodeIds, narrative: `${words} ${k + 1}`, duration: 3000, layout: 'group', ...(lifts[k] && { lift: lifts[k] }) })) })
beforeEach(() => { meteor.resetDb(); asked.length = 0 })

/** A talk the agent planned, in 2D, and what a person does to it. */
async function talk() {
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne(clone({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { ...slate.options, name: 'Plan', isPrivate: true }, nodes: slate.nodes }))
  answer = plan('Part')
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const rows = async () => (await db.slatePresentations.find({ slateShareId: 'planShare' }).toArray()).sort((a, b) => a.version - b.version), last = async () => (await rows()).at(-1)
  assert.equal((await last()).automatic, false, 'the agent planned it')
  const world = (row) => { const deck = playableDeck({ deck: null, viewpoints: row.viewpoints, slateJSON: slate }); return { deck: { ...deck, steps: deck.steps.map((step, k) => ({ ...step, lift: row.viewpoints[k].lift })) }, slate, boards: [] } }
  const change = async (scenes) => { const row = await last(); await meteor.call('presentations.update', me, { presentationId: row._id, marks: true, scenes: clone(scenes.map((one) => ({ ...one, notes: stepKey(row.viewpoints[one.step]) }))) }) }
  return {
    rows, last, change,
    ask: async (ask) => { const done = applyLift({ ask, ...world(await last()) }); assert.equal(done.refused, false, done.say); if (done.scenes.length) await change(done.scenes); return done },
    /** Other words for the talk, in the refine box. → what the page shows of the new version, and what it says or asks for next */
    refine: async (words, next = plan('Said anew')) => {
      const before = await last(), layout = JSON.parse(before.presentationData); answer = next
      const result = await meteor.call('presentations.analyze', me, { slate: { shareId: 'planShare', name: 'Plan' }, refinementMessage: words, presentationData: before.presentationData })
      const shown = styledDeck(result, layout).viewpoints
      const again = againIn3D(before.viewpoints, shown), done = again && applyLift({ ask: again, ...world({ viewpoints: shown }) })
      return { version: result.version, shown, in3D: done?.steps ?? liftedSteps(shown), again, says: sayLost(lostScenes(before.viewpoints, shown), before.version) }
    },
  }
}
/** The steps with these notes, by their numbers. */
const on = (steps, ...groups) => steps.flatMap((step, k) => (!step.deep && groups.some((ids) => stepKey(step) === stepKey({ nodeIds: ids })) ? [k] : []))
const WORDS = 'Make the captions shorter and friendlier for a new colleague'

for (const groups of [[['ship', 'gate']], [['ship', 'gate'], ['yard', 'truck']]]) test(`${groups.length === 1 ? 'one step' : 'two steps'} put in 3D with the switch, then other words are asked for: in 3D there, and nowhere else`, async () => {
  const one = await talk()
  for (const ids of groups) { const [step] = on((await one.last()).viewpoints, ids); assert.ok(step > 0); await one.ask({ want: 'on', step }) }
  const now = await one.refine(WORDS), want = on(now.shown, ...groups)
  assert.equal(want.length, groups.length)
  assert.deepEqual([now.version, now.in3D, now.again, now.says], [2, want, null, ''])
  assert.ok(now.shown.some(({ narrative }) => /^Said anew/.test(narrative)), 'and the words are new')
  assert.deepEqual(liftedSteps((await one.last()).viewpoints), want, 'as it is saved')
  // and once more, from that version
  assert.deepEqual((await one.refine(WORDS, plan('Third'))).in3D, want)
})

test('the opening and the ending are steps like any other', async () => {
  const one = await talk(), last = (await one.last()).viewpoints.length - 1
  await one.ask({ want: 'on', step: 0 }); await one.ask({ want: 'on', step: last })
  const now = await one.refine(WORDS)
  assert.deepEqual([liftedSteps((await one.last()).viewpoints), now.in3D], [[0, last], [0, last]])
})

test('where 3D was chosen step by step, the agent\'s own wish for 3D raises no other step, unless the words were about 3D', async () => {
  const eager = (words) => plan(words, { lifts: [null, { move: 'follow', why: 'a chain' }, { move: 'follow', why: 'a chain' }] })
  const one = await talk(), [step] = on((await one.last()).viewpoints, ['ship', 'gate'])
  await one.ask({ want: 'on', step })
  const now = await one.refine(WORDS, eager('Said anew'))
  assert.deepEqual(now.in3D, on(now.shown, ['ship', 'gate']))
  assert.equal((await one.last()).viewpoints.filter(({ lift }) => lift).length, 1, 'nor is one kept for the next time 3D is turned on')
  const more = await one.refine('Show the yard in 3D as well, with a friendlier caption', eager('More'))
  assert.ok(more.in3D.length > 1 && more.in3D.includes(on(more.shown, ['ship', 'gate'])[0]), JSON.stringify(more.in3D))
  // turned off for the whole talk: other words do not turn it on
  await one.ask({ want: 'off' })
  assert.deepEqual((await one.refine(WORDS, eager('Last'))).in3D, [])
})

test('a talk put in 3D as a whole is in 3D as a whole again, around the steps somebody put in 2D or in 3D', async () => {
  const one = await talk(), whole = await one.ask({ want: 'on' })
  assert.ok(whole.steps.length)
  const first = await one.refine(WORDS)
  assert.deepEqual([first.again, first.in3D], [{ want: 'on', whole: true, kept: true }, whole.steps])
  // the page saves that; then one of them is put in 2D, and a step the plan leaves alone in 3D
  await one.ask(first.again)
  const [down] = whole.steps, up = (await one.last()).viewpoints.findIndex((step, k) => k > 0 && !step.lift && step.nodeIds?.length)
  await one.ask({ want: 'off', step: down }); await one.ask({ want: 'on', step: up })
  const second = await one.refine(WORDS, plan('Third'))
  assert.equal(second.in3D.includes(down), false, 'put in 2D: it stays in 2D')
  assert.ok(second.in3D.includes(up))
})

test('the new version has no step with those notes: it says so, and says which version still has it', async () => {
  const one = await talk(), [step] = on((await one.last()).viewpoints, ['ship', 'gate'])
  await one.ask({ want: 'on', step })
  const now = await one.refine('Tell it in two parts', plan('Said anew', { groups: [['ship', 'gate', 'hold'], ['yard', 'truck']] }))
  assert.deepEqual([now.in3D, now.again, now.says], [[], null, `Step ${step} is no longer in 3D: no step of the new version shows the same notes. Version 1 still has it.`])
  assert.equal(sayLost([1, 3], null), 'Steps 1 and 3 are no longer in 3D: no step of the new version shows the same notes.')
  assert.equal(sayLost([], 2), '')
})
