// A presentation has one list of steps, each with a lasting name (step-ids.mjs), and every save names the step it is about.
// Two steps may show the same notes and say the same words; another window may have moved, added or taken off steps since.
// The server's own methods and actions, over the stubs' database: node --import ./scripts/enterprise-resolve.mjs --test scripts/steps-by-name.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { notesForSteps, stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { cleanLift, heldDeck } from '../web/app/imports/api/common/presentation-lift.mjs'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { ownNotesOf, revertedPresentation, revertToOriginal, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { deckFor, directionToWear, remixDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { styledDeck } from '../web/app/imports/ui/components/presentations/pageLook.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { asStored } = await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsLift, presentationsSetNotes, presentationsSetStyle } = await import('../web/app/server/actions/presentations.mjs')
const { db } = meteor, me = { userId: 'own' }, person = { kind: 'user', userId: 'own', isAnonymous: false }
const clone = (value) => JSON.parse(JSON.stringify(value))
const note = (id, text, x, y = 0) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#fff"/></svg>'
const stepsOf = (row) => (row?.deck?.steps?.length ? row.deck.steps : row.viewpoints)
/** A step as a line to compare: its words, its angle, its time and what the presenter says there. */
const lines = (steps, notes = []) => steps.map((step, k) => `${step.narrative || '-'}${cleanLift(step.lift) ? `[${step.lift.turn ?? '3D'}]` : ''}${notes[k] ? `(${notes[k]})` : ''}`)

/** One presentation over ten notes; plain: the steps alone; styled: it wears a style. */
async function talk({ plain = false, styled = null, automatic = false } = {}) {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  const slate = { _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: Array.from({ length: 10 }, (_no, k) => note(`n${k}`, `Topic number ${k}`, (k % 4) * 300, Math.floor(k / 4) * 260)) }
  const { layout } = slateLayout(slate), read = typeof layout === 'string' ? JSON.parse(layout) : layout
  const plan = ['One', 'Two', 'Three', 'Four'].map((caption, k) => ({ layout: 'group', nodeIds: [`n${2 * k}`, `n${2 * k + 1}`], caption }))
  const row = { _id: 'p', slateShareId: 'planShare', userId: 'own', orgId: 'A', author: 'own', version: 1, updated: 10, timestamp: 10, name: 'Plan', presentationData: layout, ...(automatic && { automatic: true }) }
  if (plain) row.viewpoints = plan.map(({ nodeIds, caption }) => ({ nodeIds, narrative: caption, duration: 3000 }))
  else { const made = deckFor(clone(read), { direction: { title: 'Plan', style: { id: 'calm' }, steps: plan }, style: { id: 'calm' }, name: 'Plan' }); Object.assign(row, clone({ viewpoints: made.deck.steps, direction: made.direction, style: { id: 'calm' } })) }
  await db.slates.insertOne(clone(slate)); await db.slatePresentations.insertOne(clone(row))
  const stored = async () => asStored(await db.slatePresentations.findOne({ _id: 'p' }))
  const update = async (what) => meteor.call('presentations.update', me, clone({ presentationId: 'p', marks: true, ...what }))
  const slateNow = () => db.slates.findOne({ _id: 'plan' })
  const act = async (action, input) => action.handler(person, { shareId: 'planShare', ...input }, { deps, now: () => 20, resource: await slateNow() })
  const self = {
    stored, update, act,
    steps: async () => clone(stepsOf(await stored())),
    at: async (words, nth = 0) => (await self.steps()).flatMap((step, k) => (step.narrative === words ? [k] : []))[nth],
    add: async (words) => { const k = await self.at(words); await update({ addScene: { step: k, notes: stepKey((await self.steps())[k]) } }) },
    turn: async (list, k, turn) => update({ scenes: [{ step: k, notes: stepKey(list[k]), ...(list[k].sid && { sid: list[k].sid }), set: { turn } }] }),
    speak: (k, text) => act(presentationsSetNotes, { notes: [{ step: k, text }] }),
    kept: async () => { const row = await stored(); return lines(stepsOf(row), notesForSteps(row.viewpoints, row.speakerNotes)) },
    /** As the step's settings save it, in a window that has `list`. → what that window shows then */
    async settle(list, k, { words = null, to = k } = {}) {
      const now = clone(list), [one] = now.splice(k, 1)
      if (words) one.narrative = words
      now.splice(to, 0, one)
      await update({ viewpoints: now, updatedViewpoint: { ...one, at: to, ...(to !== k && { after: now[to - 1]?.sid ?? null }) }, before: list[k] })
      return now
    },
    async remove(list, k) { const now = clone(list), [gone] = now.splice(k, 1); await update({ viewpoints: now, deletedViewpoint: { ...gone, at: k } }); return now },
    /** As the page wears a style; row: the presentation as that window has it. */
    async wear(id, row = null) {
      const mine = row ?? await stored(), slate_ = clone(await slateNow()), over = layoutOfNodes(ownNotesOf(slate_)).layout
      const direction = remixDirection(directionToWear(mine.direction, over).direction, over, { id }, { name: 'Plan' })
      const made = wearStyle(slate_, { id }, { direction, name: 'Plan', presentation: { style: mine.style ?? null, direction: mine.direction ?? null, deck: mine.deck ?? null } })
      const held = heldDeck({ viewpoints: stepsOf(mine), deck: mine.deck, direction: mine.direction }, made.deck, made.direction)
      await update({ style: { id }, deck: held.deck, direction: held.direction, original: made.original })
      await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: clone(made.slate.nodes), options: clone(made.slate.options) } })
    },
    async takeOff() {
      const row = await stored(), { slate: back, presentation } = revertToOriginal(clone(await slateNow())), was = revertedPresentation(back, presentation, row.viewpoints, stepsOf(row), row.deck?.steps)
      const held = heldDeck({ viewpoints: stepsOf(row), deck: row.deck, direction: row.direction }, was.deck, was.direction || row.direction || null)
      await update({ revert: clone({ ...was, ...held }) })
      await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: clone(back.nodes), options: clone(back.options) } })
    },
    async publish(list = null, row = null) {
      const mine = row ?? await stored()
      return meteor.call('presentations.publish', me, clone({ marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: mine.presentationData, viewpoints: list ?? stepsOf(mine), direction: mine.direction, style: mine.style }))
    },
    /** What the presenter's page plays when it is opened, what a visitor plays, and what is kept: the same steps. */
    async agree(what, { visitor = false } = {}) {
      const row = await stored(), kept = lines(stepsOf(row))
      assert.deepEqual(lines(row.viewpoints), kept, `${what}: both lists that are kept`)
      const page = await meteor.call('presentations.load', me, { slate: { shareId: 'planShare', name: 'Plan' } }), played = styledDeck(clone(page), clone(read))
      assert.deepEqual(lines(played?.viewpoints ?? page.viewpoints), kept, `${what}: the presenter's page`)
      if (visitor) assert.deepEqual(lines(stepsOf((await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation)), kept, `${what}: a visitor`)
      return kept
    },
  }
  if (styled) await self.wear(styled)
  return self
}
const KINDS = [['plain', { plain: true }], ['planned', {}], ['styled', { styled: 'voyage' }]]
const own = (kept) => kept.filter((line) => !/^(-|Plan)$/.test(line))

for (const [name, how] of KINDS) {
  test(`${name}: words on one of two scenes stay when a window that is behind writes on another step`, async () => {
    for (const nth of [0, 1]) {
      const t = await talk(how)
      await t.add('Two')
      const b = await t.steps() // both windows have the two scenes
      await t.settle(b, await t.at('Two', nth), { words: 'WRITTEN IN A' })
      await t.settle(b, b.findIndex((step) => step.narrative === 'Four'), { words: 'Four, by B' })
      assert.deepEqual(own(await t.agree('after both')).map((line) => line.replace('[3D]', '')), nth ? ['One', 'Two', 'WRITTEN IN A', 'Three', 'Four, by B'] : ['One', 'WRITTEN IN A', 'Two', 'Three', 'Four, by B'])
    }
  })
  test(`${name}: words on one of two scenes stay when a window that is behind deletes another step`, async () => {
    const t = await talk(how)
    await t.add('Two')
    const b = await t.steps()
    await t.settle(b, await t.at('Two'), { words: 'WRITTEN IN A' })
    await t.remove(b, b.findIndex((step) => step.narrative === 'Four'))
    assert.deepEqual(own(await t.agree('after both')).map((line) => line.replace('[3D]', '')), ['One', 'WRITTEN IN A', 'Two', 'Three'])
  })
  test(`${name}: words and a second scene stay when the other window has heard of neither`, async () => {
    const t = await talk(how), b = await t.steps()
    await t.add('Two')
    await t.settle(await t.steps(), await t.at('Two'), { words: 'WRITTEN IN A' })
    await t.settle(b, b.findIndex((step) => step.narrative === 'Four'), { words: 'Four, by B' })
    assert.deepEqual(own(await t.agree('after both')).map((line) => line.replace('[3D]', '')), ['One', 'WRITTEN IN A', 'Two', 'Three', 'Four, by B'])
  })
  test(`${name}: an angle goes to the scene it was given to, wherever that stands by now`, async () => {
    const t = await talk(how)
    await t.add('Three')
    await t.turn(await t.steps(), await t.at('Three'), -40)
    await t.turn(await t.steps(), await t.at('Three', 1), 40)
    const page = await t.steps(), second = await t.at('Three', 1)
    await t.act(presentationsLift, { want: 'add', step: await t.at('One') }) // an agent, meanwhile
    await t.turn(page, second, 90)
    assert.deepEqual(own(await t.agree('after both')).filter((line) => line.startsWith('Three')), ['Three[-40]', 'Three[90]'])
  })
  test(`${name}: a step deleted in one window does not come back from another, and words for it are refused`, async () => {
    const t = await talk(how), b = await t.steps(), two = b.findIndex((step) => step.narrative === 'Two')
    await t.remove(b, two)
    await t.settle(b, b.findIndex((step) => step.narrative === 'Four'), { words: 'Four, by B' })
    assert.deepEqual(own(await t.agree('after both')), ['One', 'Three', 'Four, by B'])
    await assert.rejects(t.settle(b, two, { words: 'Two, by B' }), ({ error }) => error === 'step-gone')
  })
  test(`${name}: every new place in a presentation with two scenes of a step is the one that is kept, words and speaker notes with it`, async () => {
    const steps = 5
    for (const twice of ['One', 'Two', 'Four']) for (let from = 0; from < steps; from += 1) for (let to = 0; to < steps; to += 1) for (const words of [null, 'NEW']) {
      if (from === to || (words && (from + to) % 2)) continue
      const t = await talk(how), first = await t.at('One')
      await t.add(twice)
      await t.turn(await t.steps(), await t.at(twice, 1), 60)
      await t.speak(await t.at(twice), 'of the first')
      await t.speak(await t.at(twice, 1), 'of the second')
      const b = await t.steps(), notes = (await t.kept()).map((line) => line.match(/\((.*)\)/)?.[1] ?? '')
      const page = await t.settle(b, first + from, { words, to: first + to }), said = [...notes], [mine] = said.splice(first + from, 1)
      said.splice(first + to, 0, mine)
      assert.deepEqual(await t.kept(), lines(page, said), `${twice} twice, ${from} put at ${to}${words ? ' with new words' : ''}`)
    }
  })
  test(`${name}: published from a window that is behind, the words, times, places and scenes set meanwhile are what a visitor gets`, async () => {
    const t = await talk(how), row = await t.stored(), b = clone(stepsOf(row)), three = b.findIndex((step) => step.narrative === 'Three')
    await t.settle(b, three, { words: 'Three, by A', to: three - 1 })
    await t.add('One')
    const sent = await t.steps(), one = await t.at('One')
    sent[one].duration = 9000
    await t.update({ viewpoints: sent, updatedViewpoint: { ...sent[one], at: one }, before: sent[one] })
    const kept = await t.kept(), times = (await t.steps()).map(({ duration }) => duration)
    await t.publish(b, row)
    assert.deepEqual(await t.agree('published', { visitor: true }), kept)
    assert.deepEqual((await t.steps()).map(({ duration }) => duration), times)
    assert.deepEqual(own(kept).map((line) => line.replace('[3D]', '')), ['One', 'One', 'Three, by A', 'Two', 'Four'])
  })
}

test('the opening and the ending, both without words: each keeps its own', async () => {
  const t = await talk(), b = await t.steps()
  await t.settle(b, 0, { words: 'WELCOME' })
  await t.settle(b, b.findIndex((step) => step.narrative === 'Four'), { words: 'Four, by B' })
  const kept = await t.agree('after both')
  assert.equal(kept[0], 'WELCOME')
  assert.notEqual(kept.at(-1), 'WELCOME')
})

for (const how of ['the page', 'an agent']) test(`speaker notes of two scenes stay each with its own when ${how} chooses a style, another one, and none`, async () => {
  for (const drafted of [false, true]) for (const id of ['voyage', 'neon', 'stage']) {
    const t = await talk()
    if (drafted) for (const words of ['One', 'Two', 'Three', 'Four']) await t.speak(await t.at(words), `of ${words}`)
    await t.add('Two')
    await t.turn(await t.steps(), await t.at('Two', 1), 60)
    if (!drafted) { await t.speak(await t.at('Two'), 'of the first'); await t.speak(await t.at('Two', 1), 'of the second') }
    const want = own(await t.kept()), wear = (style) => (how === 'the page' ? t.wear(style) : t.act(presentationsSetStyle, { style }))
    assert.equal(want.length, 5)
    await wear(id); assert.deepEqual(own(await t.kept()), want, `${id}`)
    await wear(id === 'neon' ? 'voyage' : 'neon'); assert.deepEqual(own(await t.kept()), want, 'another style')
    if (how === 'the page') { await t.takeOff(); assert.deepEqual(own(await t.kept()), want, 'taken off') }
    await t.agree('at the end')
  }
})

test('a style chosen in a window that is behind keeps the words, the places and the steps of the presentation as it is now', async () => {
  for (const styled of [null, 'voyage']) {
    const t = await talk({ styled }), row = clone(await t.stored()), b = await t.steps(), two = b.findIndex((step) => step.narrative === 'Two')
    await t.settle(b, two, { words: 'WRITTEN AND MOVED', to: two + 1 })
    const now = await t.steps()
    await t.remove(now, now.findIndex((step) => step.narrative === 'One'))
    await t.wear('neon', row)
    assert.deepEqual(own(await t.agree('neon')), ['Three', 'WRITTEN AND MOVED', 'Four'])
  }
})

test('a second scene stays when a style is chosen elsewhere: a flat one, one that was moved, and one after a closer look', async () => {
  // moved away from the step it was made of, and with nothing of 3D on it
  const moved = await talk({ styled: 'voyage' }), before = clone(await moved.stored())
  await moved.add('Two')
  const now = await moved.steps(), second = await moved.at('Two', 1)
  await moved.update({ scenes: [{ step: second, notes: stepKey(now[second]), sid: now[second].sid, unset: ['off', 'chosen'] }] })
  await moved.settle(now, second, { words: 'MOVED', to: await moved.at('Four') })
  await moved.wear('neon', before)
  assert.deepEqual(own(await moved.agree('moved')).map((line) => line.replace('[3D]', '')), ['One', 'Two', 'Three', 'Four', 'MOVED'])
  // after a closer look that a style left behind, which the next style has not
  const close = await talk({ styled: 'voyage' })
  await close.takeOff()
  const steps = await close.steps(), deep = steps.findIndex(({ sid }) => /\.deep$/.test(sid))
  assert.ok(deep > 0, 'voyage had a closer look')
  await close.update({ addScene: { step: deep, notes: stepKey(steps[deep]), sid: steps[deep].sid, as: 'chosenByThePage' } })
  await close.wear('neon')
  assert.ok((await close.steps()).some(({ sid }) => sid === 'chosenByThePage'))
  await close.agree('after a closer look')
})

test('a step put behind the opening of a style stands in the same place in the next one, also when that is chosen elsewhere', async () => {
  const t = await talk({ styled: 'stage' }), row = clone(await t.stored()), b = await t.steps(), opening = b.findIndex(({ sid }) => sid === '_opening')
  assert.ok(opening >= 0, 'stage opens on a wide shot')
  await t.settle(b, await t.at('Four'), { to: opening + 1 })
  await t.wear('neon', row)
  assert.deepEqual(own(await t.agree('neon')), ['Four', 'One', 'Two', 'Three'])
})

test('a time set in one window stays when another, which still has the old one, writes words on that step or moves it', async () => {
  const t = await talk(), b = await t.steps(), k = await t.at('Two')
  const slow = clone(b); slow[k].duration = 9000
  await t.update({ viewpoints: slow, updatedViewpoint: { ...slow[k], at: k }, before: b[k] })
  const wrote = clone(b); wrote[k].narrative = 'Two, by B'
  await t.update({ viewpoints: wrote, updatedViewpoint: { ...wrote[k], at: k }, before: b[k] })
  const now = await t.steps()
  assert.deepEqual([now[k].narrative, now[k].duration], ['Two, by B', 9000])
})

test('a step deleted elsewhere does not come back with a style chosen in a window that still shows it, nor with the style after that', async () => {
  const t = await talk(), row = clone(await t.stored()), b = await t.steps()
  await t.remove(b, await t.at('Two'))
  await t.wear('neon', row)
  assert.deepEqual(own(await t.agree('neon')), ['One', 'Three', 'Four'])
  await t.act(presentationsSetStyle, { style: 'voyage' })
  assert.deepEqual(own(await t.agree('voyage')), ['One', 'Three', 'Four'])
})

test('published from a window that is behind: words written since stay, and are the next style\'s too', async () => {
  const t = await talk(), row = clone(await t.stored()), b = await t.steps()
  await t.settle(b, await t.at('Two'), { words: 'WRITTEN SINCE' })
  await t.publish(b, row)
  assert.deepEqual(own(await t.agree('published', { visitor: true })), ['One', 'WRITTEN SINCE', 'Three', 'Four'])
  for (const style of ['voyage', 'neon']) { await t.wear(style); assert.deepEqual(own(await t.agree(style)), ['One', 'WRITTEN SINCE', 'Three', 'Four']) }
})

test('a presentation kept with two different lists has one again: what its deck plays, also where Slatebox had planned it again by itself', async () => {
  for (const automatic of [false, true]) {
    // as 2.74 left it: the steps and the direction planned anew over the slate (without Two), the deck of the style from before
    const plain = ({ sid: _name, ...step }) => step, less = (steps) => steps.filter((step) => (step.narrative ?? step.caption) !== 'Two').map(plain)
    const planned = await (await talk()).stored(), t = await talk({ styled: 'voyage' }), { deck } = await t.stored()
    await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { viewpoints: less(planned.viewpoints), direction: { ...planned.direction, steps: less(planned.direction.steps) }, style: planned.style, deck: { ...deck, steps: deck.steps.map(plain) }, automatic } })
    const kept = own(await t.agree('read'))
    assert.deepEqual(kept, ['One', 'Two', 'Three', 'Four'], `automatic: ${automatic}`)
    // a scene set where the page shows it is on that step, and there after it is opened again
    const page = await t.steps(), k = await t.at('Three')
    await t.turn(page, k, 45)
    assert.deepEqual(own(await t.agree('turned')).filter((line) => line.includes('[')), ['Three[45]'])
    await t.publish()
    await t.agree('published', { visitor: true })
  }
})

test('every step has one name, in every list, that stays with it', async () => {
  for (const [, how] of KINDS) {
    const t = await talk(how), before = await t.stored(), names = (row) => stepsOf(row).map(({ sid }) => sid), called = Object.fromEntries(stepsOf(before).map((step) => [step.narrative, step.sid]))
    assert.equal(new Set(names(before)).size, stepsOf(before).length)
    assert.ok(names(before).every(Boolean))
    await t.add('Two')
    const b = await t.steps()
    await t.settle(b, await t.at('Four'), { to: await t.at('Two') })
    if (!how.plain) { await t.wear('neon'); await t.takeOff() }
    const row = await db.slatePresentations.findOne({ _id: 'p' })
    assert.equal(new Set(names(row)).size, stepsOf(row).length)
    assert.deepEqual(row.viewpoints.map(({ sid }) => sid), names(row))
    if (row.direction) assert.deepEqual(row.direction.steps.map(({ sid }) => sid).filter((sid) => names(row).includes(sid)), names(row).filter((sid) => row.direction.steps.some((step) => step.sid === sid)))
    for (const step of stepsOf(row)) if (step.narrative && called[step.narrative] && step.narrative !== 'Two') assert.equal(step.sid, called[step.narrative], step.narrative)
  }
})

test('a scene added twice, for the answer never came, is there once', async () => {
  const t = await talk(), steps = await t.steps(), step = await t.at('Two'), addScene = { step, notes: stepKey(steps[step]), sid: steps[step].sid, as: 'chosenByThePage' }
  const first = await t.update({ addScene }), again = await t.update({ addScene })
  assert.equal((await t.steps()).length, steps.length + 1)
  assert.deepEqual(again.back, first.back)
  assert.equal((await t.steps())[step + 1].sid, 'chosenByThePage')
  // and so is its Undo: gone, and no other step with it
  const [back] = first.back
  for (let k = 0; k < 2; k += 1) await t.update({ addScene: back })
  assert.deepEqual((await t.steps()).map(({ sid }) => sid), steps.map(({ sid }) => sid))
})

test('a scene and its Undo that arrive twice: made once, taken back once, and refused neither time', async () => {
  const t = await talk(), steps = await t.steps(), step = await t.at('Two'), was = steps[step].lift ?? null
  const scenes = [{ step, notes: stepKey(steps[step]), sid: steps[step].sid, set: { turn: 25 } }]
  const { back } = await t.update({ scenes })
  await t.update({ scenes })
  assert.equal((await t.steps())[step].lift.turn, 25)
  for (let k = 0; k < 2; k += 1) { await t.update({ scenes: back }); assert.deepEqual((await t.steps())[step].lift ?? null, was) }
  // somebody set another angle since: that is no Undo sent again
  await t.update({ scenes }); await t.update({ scenes: [{ ...scenes[0], set: { turn: -40 } }] })
  await assert.rejects(t.update({ scenes: back }), (error) => error.error === 'scene_changed')
  assert.equal((await t.steps())[step].lift.turn, -40)
})

test('a style that shows none of a step\'s notes: a step somebody worked on stays with its own notes in its own frame, and one nobody touched goes', () => {
  const box = (x) => ({ x, y: 0, width: 100, height: 60 }), at = (sid, nodeIds, more = {}) => ({ sid, nodeIds, narrative: sid, duration: 3000, layout: 'group', box: box(nodeIds.length), ...more })
  const kept = [at('a', ['n1', 'n2'], { own: ['old-a'], hide: [] }), at('b', ['n9'], { box: box(900), own: ['old-b'], hide: [], lift: { off: true, set: true } }), at('c', ['n8'], { box: box(800) })]
  const row = { viewpoints: kept.map(({ box: _box, own: _own, hide: _hide, ...step }) => step), deck: { steps: kept }, direction: { steps: kept.map(({ sid, nodeIds }) => ({ sid, nodeIds, caption: sid })) } }
  const made = { layout: 'dive', nodeIds: ['n1', 'n2'], narrative: 'a', duration: 3000, sid: 'a', box: box(2), lit: ['n1', 'n2', 'art-a'], own: ['art-a'], hide: ['art-title'] }
  // (the opening the style makes has no name yet: the others are still known by theirs)
  const { deck, direction, left } = heldDeck(row, { steps: [{ layout: 'overview', nodeIds: ['n1', 'n2', 'n9'], duration: 2000, box: box(0) }, made] }, { steps: [{ layout: 'overview', nodeIds: ['n1', 'n2', 'n9'] }, { sid: 'a', nodeIds: ['n1', 'n2'], caption: 'a' }] })
  assert.equal(left, undefined)
  assert.deepEqual(deck.steps.map((step) => step.sid ?? step.layout), ['overview', 'a', 'b'])
  const b = deck.steps[2]
  assert.deepEqual([b.nodeIds, b.box, b.narrative, b.lift, b.own, b.hide], [['n9'], box(900), 'b', { off: true, set: true }, [], ['art-title', 'art-a']])
  assert.deepEqual(direction.steps.map((step) => [step.sid ?? step.layout, step.nodeIds.join()]), [['overview', 'n1,n2,n9'], ['a', 'n1,n2'], ['b', 'n9']])
  // without a frame of its own it has no place there, and that is said
  assert.deepEqual(heldDeck({ viewpoints: row.viewpoints, direction: row.direction }, { steps: [made] }, null).left, [1])
})

test('a style taken off in a window that is behind: a scene added after a step has its own words and time, not those another window wrote on that step since', () => {
  const at = (sid, narrative, more = {}) => ({ sid, nodeIds: ['n1', 'n2'], narrative, duration: 3400, layout: 'group', ...more })
  const page = [at('first', 'As planned'), at('added', 'As planned', { lift: { off: true, set: true } })]
  const original = { steps: [at('first', 'Written elsewhere', { duration: 9000, hand: ['words', 'time'] })] }
  const { deck } = heldDeck({ viewpoints: page }, original, null)
  assert.deepEqual(deck.steps.map((step) => [step.sid, step.narrative, step.duration, step.hand ?? []]), [
    ['first', 'Written elsewhere', 9000, ['words', 'time']], ['added', 'As planned', 3400, []],
  ])
})
