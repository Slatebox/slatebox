// Two windows on one presentation, or a person and an agent, and one adds a scene ("Add after"): whatever the other writes
// meanwhile is kept, and taking the scene back never takes along what somebody has put on it since. Everything here goes
// through the server's own methods (presentations.update, publish, notes.set) and actions (presentations.setLift).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/scenes-lost-work.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { heldDeck, heldLook } from '../web/app/imports/api/common/presentation-lift.mjs'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { cameraDeck, ownNotesOf, revertToOriginal, revertedPresentation, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { localDirection, remixDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { wearDeckOnSlate } from '../web/app/server/methods/presentationDeck.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsLift, presentationsSetNotes } = await import('../web/app/server/actions/presentations.mjs')

const { db } = meteor
const me = { userId: 'own' }, person = { kind: 'user', userId: 'own', isAnonymous: false }
const clone = (value) => JSON.parse(JSON.stringify(value))
const note = (id, text, x) => ({ options: { id, text, xPos: x, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } })
const slate = () => ({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: ['a', 'b', 'c', 'd'].map((id, k) => note(id, `Note ${id}`, k * 300)) })
const TALK = [['ab', 'One'], ['bc', 'Two'], ['cd', 'Three'], ['da', 'Four']].map(([ids, narrative]) => ({ nodeIds: [...ids], narrative, duration: 3000 }))
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#fff"/></svg>'
beforeEach(() => meteor.resetDb())

/** A kept talk of four steps, and what each window or agent does to it. style: it wears that one. */
async function talk({ style = null } = {}) {
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  let made = slate()
  let row = { _id: 'p', slateShareId: 'planShare', userId: 'own', orgId: 'A', author: 'own', version: 1, updated: 10, timestamp: 10, viewpoints: clone(TALK), presentationData: slateLayout(made).layout }
  if (style) {
    const worn = wearDeckOnSlate(made, { ...row, name: 'Plan', direction: { title: 'Plan', steps: TALK.map(({ nodeIds, narrative }) => ({ layout: 'group', nodeIds, caption: narrative })) } }, { id: style })
    row = { ...row, ...worn.change }; made = worn.slate
  }
  assert.deepEqual(row.viewpoints.flatMap(({ narrative }) => (TALK.some((one) => one.narrative === narrative) ? [narrative] : [])), TALK.map(({ narrative }) => narrative))
  await db.slates.insertOne(clone(made)); await db.slatePresentations.insertOne(clone(row))
  const read = () => db.slatePresentations.findOne({ _id: 'p' })
  const steps = async () => { const { deck, viewpoints } = await read(); return deck?.steps ?? viewpoints }
  const update = (change) => meteor.call('presentations.update', me, { presentationId: 'p', ...clone(change) })
  const act = async (handler, input) => handler.handler(person, { shareId: 'planShare', ...input }, { deps, now: () => 20, resource: await db.slates.findOne({ _id: 'plan' }) })
  return {
    read, steps, update,
    /** Where the step with these words is now. */
    at: async (words, nth = 0) => (await steps()).flatMap(({ narrative }, k) => (narrative === words ? [k] : []))[nth] ?? -1,
    /** A window: the steps as it read them, whatever others do after. */
    window: async () => {
      const mine = clone(await steps())
      return {
        mine,
        /** The step's settings, saved (PresentSlate.jsx handleSettingsSave): all its steps, and the one it edited. */
        async caption(words, to) {
          const k = mine.findIndex(({ narrative }) => narrative === words); assert.ok(k >= 0, words)
          mine[k] = { ...mine[k], ...to }
          return update({ viewpoints: mine, updatedViewpoint: mine[k] })
        },
        remove(words) { const k = mine.findIndex(({ narrative }) => narrative === words), [gone] = mine.splice(k, 1); return update({ viewpoints: mine, deletedViewpoint: { ...gone, at: k } }) },
        publish: () => meteor.call('presentations.publish', me, clone({ slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: slateLayout(slate()).layout, viewpoints: mine })),
      }
    },
    /** What the scene editor sends, by hand. */
    byHand: async (step, more = {}) => update({ addScene: { step, notes: stepKey((await steps())[step]), ...more } }),
    turn: async (step, set) => update({ scenes: [{ step, notes: stepKey((await steps())[step]), set }] }),
    agent: (input) => act(presentationsLift, input),
    speak: (step, text) => act(presentationsSetNotes, { notes: [{ step, text }] }),
    visitor: async () => (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation,
  }
}
const shown = (steps) => steps.map(({ narrative, duration, lift }) => [narrative, duration, lift ?? null])
const heads = (steps) => steps.map(({ narrative }) => narrative)
const forms = (row) => [row.viewpoints, ...(row.deck?.steps ? [row.deck.steps] : [])]

// ---- a caption written in a window that has not heard of the added scene --------------------------------------------

for (const style of [null, 'voyage']) for (const by of ['byHand', 'agent']) test(`a scene is added elsewhere (${by}${style ? ', a style on' : ''}), and the caption and the time written in a window that has not heard of it are kept`, async () => {
  const one = await talk({ style }), page = await one.window(), before = heads(await one.steps())
  const two = await one.at('Two')
  if (by === 'agent') await one.agent({ want: 'add', step: two }); else await one.byHand(two)
  await page.caption('Four', { narrative: 'Four, and the reason', duration: 9000 })
  const row = await one.read()
  const want = before.flatMap((words) => (words === 'Two' ? ['Two', 'Two'] : words === 'Four' ? ['Four, and the reason'] : [words]))
  for (const steps of forms(row)) {
    assert.deepEqual(heads(steps), want)
    assert.equal(steps.find(({ narrative }) => narrative === 'Four, and the reason').duration, 9000)
    assert.deepEqual(steps.flatMap(({ lift }, k) => (lift ? [k] : [])), [two + 1], 'the scene is there, after its step')
  }
  if (style) assert.ok(row.direction.steps.some(({ caption }) => caption === 'Four, and the reason'), 'the next style is made from these')
})

test('the caption of the very step that got another scene elsewhere: the new words are the step\'s, and the scene keeps what is on it', async () => {
  for (const style of [null, 'voyage']) {
    meteor.resetDb()
    const one = await talk({ style }), page = await one.window(), two = await one.at('Two')
    await one.byHand(two); await one.turn(two + 1, { turn: 90 })
    await one.byHand(two + 1); await one.turn(two + 2, { turn: -40 })
    const elsewhere = await one.window()
    elsewhere.mine[two + 1].narrative = 'Two, seen from the side'
    await one.update({ viewpoints: elsewhere.mine, updatedViewpoint: elsewhere.mine[two + 1] })
    await page.caption('Two', { narrative: 'Two, said better', duration: 5000 })
    for (const steps of forms(await one.read())) assert.deepEqual(shown(steps.slice(two, two + 3)).map(([words, , lift]) => [words, lift?.turn]), [['Two, said better', undefined], ['Two, seen from the side', 90], ['Two', -40]], String(style))
    // a page that knows of the first scene and not of the second writes on the one it means
    const some = await one.window(); some.mine.splice(two + 1, 1)
    await some.caption('Two', { narrative: 'The last look' })
    for (const steps of forms(await one.read())) assert.deepEqual(heads(steps).slice(two, two + 3), ['Two, said better', 'Two, seen from the side', 'The last look'], String(style))
  }
})

test('publishing from a window that has not heard of the scene: its own words go up, the scene with them', async () => {
  const one = await talk(), page = await one.window()
  await one.agent({ want: 'add', step: 1 })
  // (a page saves each caption as it is written; what it still has of the others is what it read, so words saved since stand)
  await page.caption('Four', { narrative: 'Four, and the reason', duration: 9000 })
  await (await one.window()).caption('One', { narrative: 'One, said elsewhere' })
  await page.publish()
  const row = await one.read(), { viewpoints } = await one.visitor()
  assert.equal(row.isPublished, true)
  for (const [steps, scene] of [[row.viewpoints, { set: true }], [viewpoints, {}]]) assert.deepEqual(shown(steps), [['One, said elsewhere', 3000, null], ['Two', 3000, null], ['Two', 3000, scene], ['Three', 3000, null], ['Four, and the reason', 9000, null]])
  // and a caption written on the published presentation afterwards, behind once more
  const later = await one.window()
  await one.byHand(0)
  await later.caption('Three', { narrative: 'Three, corrected' })
  assert.deepEqual(heads((await one.read()).viewpoints), ['One, said elsewhere', 'One, said elsewhere', 'Two', 'Two', 'Three, corrected', 'Four, and the reason'])
  assert.deepEqual(heads((await one.visitor()).viewpoints), heads(viewpoints), 'visitors have it as it was published')
})

test('in a style a talk plays its deck: a caption, a step taken off and the order are the same there', async () => {
  const one = await talk({ style: 'voyage' }), page = await one.window(), before = heads(await one.steps())
  await page.caption('Three', { narrative: 'Three, corrected', duration: 7000 })
  await page.remove('Two')
  const row = await one.read()
  for (const steps of forms(row)) {
    assert.deepEqual(heads(steps), before.filter((words) => words !== 'Two').map((words) => (words === 'Three' ? 'Three, corrected' : words)))
    assert.equal(steps.find(({ narrative }) => narrative === 'Three, corrected').duration, 7000)
  }
  assert.ok(row.deck.steps.every((step) => step.box), 'and all else of each of its steps')
  // a window from before the style was put on: its caption is kept, and the style\'s own steps stay
  const plain = clone(TALK); plain[3].narrative = 'Four, from an older window'
  await one.update({ viewpoints: plain, updatedViewpoint: plain[3] })
  for (const steps of forms(await one.read())) {
    assert.ok(heads(steps).includes('Four, from an older window'))
    assert.equal(steps.at(-1).layout ?? row.deck.steps.at(-1).layout, row.deck.steps.at(-1).layout)
    assert.ok(!heads(steps).includes('Two'), 'and what was taken off stays off')
  }
  // its words on that very step have nowhere to go: it is told so, and keeps them on the screen
  const late = clone(TALK); late[1].narrative = 'Two, from an older window'
  const was = await one.read()
  await assert.rejects(one.update({ viewpoints: late, updatedViewpoint: late[1] }), /Somebody has taken this step off since\. Copy your words/)
  assert.deepEqual(await one.read(), was)
})

// ---- taking an added scene back ----------------------------------------------------------------------------------------

const STAYS = 'Somebody has written on this step since. Delete it yourself if you don\'t need it.'
/** What somebody puts on the added step (`at`) from another window, and what of it is there after. */
const WORK = {
  'a caption': [async (one, at) => { const page = await one.window(); page.mine[at].narrative = 'Seen from below'; await one.update({ viewpoints: page.mine, updatedViewpoint: page.mine[at] }) }, (row, at) => forms(row).every((steps) => steps[at].narrative === 'Seen from below')],
  'a time': [async (one, at) => { const page = await one.window(); page.mine[at].duration = 12000; await one.update({ viewpoints: page.mine, updatedViewpoint: page.mine[at] }) }, (row, at) => forms(row).every((steps) => steps[at].duration === 12000)],
  'speaker notes': [(one, at) => one.speak(at, 'Ask Mia about this one'), (row) => row.speakerNotes.some(({ text }) => text === 'Ask Mia about this one')],
  'a scene of its own': [(one, at) => one.turn(at, { turn: 120, space: { name: 'stars' } }), (row, at) => forms(row).every((steps) => steps[at].lift.turn === 120)],
}
/** A scene added after a step, by hand or by an agent, and what takes it back there. → how that ended: { stays, words } */
const ADD = {
  'by hand': async (one, step) => { const { back } = await one.byHand(step); return async () => { try { await one.update({ addScene: back[0] }); return { stays: false } } catch (error) { assert.equal(error.error, 'step_worked_on'); return { stays: true, words: error.reason } } } },
  'by an agent': async (one, step) => { const { back } = await one.agent({ want: 'add', step }); return async () => { const { changed, words } = await one.agent({ want: 'undo', back }); return { stays: !changed, words } } },
}
for (const [who, add] of Object.entries(ADD)) for (const style of [null, 'voyage']) {
  test(`a scene added ${who} and taken back${style ? ', in a style' : ''}: what somebody has put on it since stays, with a word`, async () => {
    for (const [what, [work, there]] of Object.entries(WORK)) {
      meteor.resetDb()
      const one = await talk({ style }), two = await one.at('Two')
      const undo = await add(one, two)
      await work(one, two + 1)
      const before = await one.read()
      assert.ok(there(before, two + 1), what)
      assert.deepEqual(await undo(), { stays: true, words: STAYS }, what)
      assert.deepEqual(await one.read(), before, `${what}: nothing is written`)
    }
  })
  test(`a scene added ${who} that nobody has worked on goes again${style ? ', in a style' : ''}, whatever else changed`, async () => {
    const one = await talk({ style }), two = await one.at('Two')
    await one.speak(two, 'What is said on the second step')
    const before = await one.read(), undo = await add(one, two)
    assert.equal((await one.steps()).length, forms(before)[0].length + 1)
    // the step it was made of is turned, and gets other words
    await one.turn(two, { turn: 30 })
    const page = await one.window(); page.mine[two].narrative = 'Two, said better'; await one.update({ viewpoints: page.mine, updatedViewpoint: page.mine[two] })
    assert.equal((await undo()).stays, false)
    const row = await one.read()
    for (const [k, steps] of forms(row).entries()) assert.deepEqual(heads(steps), heads(forms(before)[k]).map((words) => (words === 'Two' ? 'Two, said better' : words)))
    assert.deepEqual(row.speakerNotes.map(({ text }) => text), before.speakerNotes.map(({ text }) => text))
  })
  test(`two scenes added after one step${style ? ', in a style' : ''}: taking back the one ${who} never takes the other one's work`, async () => {
    const one = await talk({ style }), two = await one.at('Two'), many = (await one.steps()).length
    const undo = await add(one, two)
    // a second one after the same step stands before the first, and is worked on
    await one.byHand(two)
    await WORK['a caption'][0](one, two + 1); await WORK['speaker notes'][0](one, two + 1)
    // (each has its own name: the first goes, wherever it stands by now)
    assert.equal((await undo()).stays, false)
    const row = await one.read()
    assert.equal((await one.steps()).length, many + 1)
    assert.ok(WORK['a caption'][1](row, two + 1) && WORK['speaker notes'][1](row))
    // and one made after the first: the first goes, the second with its words stays
    meteor.resetDb()
    const other = await talk({ style }), back = await add(other, two)
    await other.byHand(two + 1); await WORK['a caption'][0](other, two + 2)
    assert.equal((await back()).stays, false)
    assert.deepEqual(heads(await other.steps()).slice(two, two + 2), ['Two', 'Seen from below'])
  })
}

test('an own change of the added scene, taken back first, leaves nothing in its way', async () => {
  const one = await talk(), { back: added } = await one.agent({ want: 'add', step: 1 })
  const { back: turned } = await one.agent({ want: 'scene', step: 2, set: { turn: 75, light: { warmth: 0.4 } } })
  assert.equal((await one.agent({ want: 'undo', back: added })).words, STAYS)
  await one.agent({ want: 'undo', back: turned })
  assert.equal((await one.agent({ want: 'undo', back: added })).words, 'It is as it was before.')
  assert.deepEqual(shown(await one.steps()), shown(TALK))
})

test('speaker notes written on the added step at the very moment it is taken back are not lost', async () => {
  const one = await talk(), { back } = await one.byHand(1)
  const raw = db.slatePresentations, real = raw.updateOne, find = raw.findOneAndUpdate
  let first = true
  const before = async () => { if (first) { first = false; await one.speak(2, 'Just now') } }
  raw.updateOne = async function write(...args) { if (args[1]?.$set?.viewpoints) await before(); return real.apply(raw, args) }
  raw.findOneAndUpdate = async function write(...args) { if (args[1]?.$set?.viewpoints) await before(); return find.apply(raw, args) }
  try { await assert.rejects(() => one.update({ addScene: back[0] }), (error) => error.error === 'step_worked_on') } finally { raw.updateOne = real; raw.findOneAndUpdate = find }
  assert.equal(first, false)
  const row = await one.read()
  assert.deepEqual([row.viewpoints.length, row.speakerNotes.map(({ text }) => text)], [5, ['Just now']])
})

// ---- a style, and back out of it -----------------------------------------------------------------------------------------

/** As the page puts a style on, and takes it off again (PresentSlate.jsx wearOnSlate, handleStyleRevert), from the talk as this window has it. */
const wear = async (one, page, id) => {
  const kept = await db.slates.findOne({ _id: 'plan' }), { layout } = layoutOfNodes(ownNotesOf(kept))
  const worn = wearStyle(JSON.stringify(kept), { id }, { direction: remixDirection(page.direction, layout, { id }, { name: 'Plan' }), name: 'Plan', presentation: { style: page.style ?? null, direction: page.direction ?? null, deck: page.deck ?? null } })
  const held = heldDeck(page, worn.deck, worn.direction)
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: clone(worn.slate.nodes), options: clone(worn.slate.options) } })
  await one.update({ style: { id }, deck: held.deck, direction: held.direction })
  return held
}
const revert = async (one, page) => {
  const { slate: back, presentation } = revertToOriginal(await db.slates.findOne({ _id: 'plan' }))
  const { deck, direction, style } = revertedPresentation(back, presentation, page.viewpoints, page.viewpoints, page.deck?.steps)
  const held = heldDeck(page, deck, direction || page.direction || null)
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: clone(back.nodes), options: clone(back.options) } })
  await one.update({ revert: { deck: held.deck, direction: held.direction, style } })
  return held
}
/** What the page has of the talk, as its own copy: the steps it plays are the deck's. */
const asPage = async (one) => { const row = clone(await one.read()); return { ...row, viewpoints: row.deck?.steps ?? row.viewpoints } }

test('a style put on by a window that has not heard of a scene: the scene stays with its own words and time', async () => {
  for (const [from, to] of [['voyage', 'neon'], ['stage', 'editorial']]) {
    meteor.resetDb()
    const one = await talk({ style: from }), page = await asPage(one), two = await one.at('Two')
    await one.agent({ want: 'add', step: two })
    const other = await one.window(); other.mine[two + 1] = { ...other.mine[two + 1], narrative: 'Two, seen from the side', duration: 8000 }
    await one.update({ viewpoints: other.mine, updatedViewpoint: other.mine[two + 1] })
    await one.turn(two + 1, { turn: 90 })
    await wear(one, page, to)
    const row = await one.read()
    for (const steps of forms(row)) {
      const k = steps.findIndex(({ lift }) => lift)
      assert.deepEqual(shown(steps.slice(k - 1, k + 1)).map(([words, time, lift]) => [words, lift?.turn, ...(lift ? [time] : [])]), [['Two', undefined], ['Two, seen from the side', 90, 8000]], to)
    }
    assert.deepEqual(row.direction.steps.filter(({ lift }) => lift).map(({ caption }) => caption), ['Two, seen from the side'])
    assert.equal(row.style.id, to)
    // and an agent's style the same
    const worn = wearDeckOnSlate(await db.slates.findOne({ _id: 'plan' }), { ...row, name: 'Plan' }, { id: from })
    assert.deepEqual(worn.change.deck.steps.filter(({ lift }) => lift).map(({ narrative, duration }) => [narrative, duration]), [['Two, seen from the side', 8000]])
  }
})

test('"Revert to original" takes off what the style brought; a caption and a time changed since stay, changed here or elsewhere', async () => {
  for (const id of ['voyage', 'neon', 'stage']) for (const heard of [true, false]) {
    meteor.resetDb()
    const one = await talk()
    await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { deck: cameraDeck(slate(), TALK), direction: { title: 'Plan', steps: TALK.map(({ nodeIds, narrative }) => ({ layout: 'group', nodeIds, caption: narrative })) } } })
    await wear(one, await asPage(one), id)
    const before = await asPage(one), page = await one.window()
    await page.caption('Three', { narrative: 'Three, corrected' })
    await page.caption('Four', { duration: 9000 })
    await revert(one, heard ? await asPage(one) : before)
    const row = await one.read(), at = `${id}, ${heard}`
    for (const steps of forms(row)) {
      assert.deepEqual(heads(steps), ['One', 'Two', 'Three, corrected', 'Four'], at)
      assert.equal(steps[3].duration, 9000, at)
    }
    // the next style says them too
    await wear(one, await asPage(one), 'editorial')
    assert.ok(heads(await one.steps()).includes('Three, corrected'), at)
  }
})

test('a caption written by hand stays where a style says a talk of Slatebox\'s own anew', () => {
  const { layout } = slateLayout(slate()), direction = localDirection(layout, { name: 'Plan', style: 'stage' })
  const k = direction.steps.findIndex((step, at) => at && step.layout !== 'overview')
  assert.ok(direction.local && k > 0 && direction.steps.every((step) => !step.caption), 'Slatebox writes no captions of its own')
  const page = { viewpoints: direction.steps.map(({ nodeIds, caption }) => ({ nodeIds, narrative: caption, duration: 3200 })), direction }
  const { direction: mine } = heldLook(page, page.viewpoints.map((step, at) => (at === k ? { ...step, narrative: 'In my own words' } : step)))
  const said = (from) => remixDirection(from, layout, { id: 'neon' }, { name: 'Plan' }).steps.map(({ caption }) => caption)
  assert.ok(said(mine).includes('In my own words'))
  assert.deepEqual(said(mine).filter((words) => words !== 'In my own words'), said(direction).filter((_words, at) => at !== said(mine).indexOf('In my own words')))
})
