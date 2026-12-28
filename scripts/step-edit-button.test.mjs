// "Edit step" in the presenter's bar: the words, time and place of the step on screen, and taking it out, beside how it plays
// (2D | 3D), in a talk with a style and in one without. The presenter in jsdom.
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { act, automatic, button, publishButton, closeAll, layoutOfNodes, nodes, present, press, settle, until } from './lib/presenter-page.mjs'

const { viewpoints: steps } = automatic
const saved = { _id: 'p1', presentationId: 'p1', version: 1, automatic: true, name: 'The shop', showNarrative: true }
const styled = { ...saved, ...automatic }
const plain = { ...saved, viewpoints: steps.map(({ nodeIds, narrative, duration }) => ({ nodeIds, narrative, duration })) }
const pen = () => document.querySelector('[data-step-edit]')
const settings = () => document.querySelector('[data-step-settings]')
afterEach(async () => { await closeAll(); globalThis.Meteor.settings.public.solids = { on: true } })

async function open(own = styled, options) {
  const sent = []
  globalThis.Meteor.callAsync = async (name, input) => {
    if (/update/i.test(name)) { sent.push(input); return { updated: [], deleted: [] } }
    return /analyze/i.test(name) ? structuredClone(own) : { presentations: [structuredClone(own)] }
  }
  const talk = await present(options)
  await settle(60)
  return { ...talk, sent }
}
const opened = async (name) => {
  const it = await until(() => button(name), name)
  await press(it)
  return until(settings, 'its settings')
}

test('the bar has one button for the step on screen, beside 2D | 3D, and it opens that step', async () => {
  const talk = await open()
  await talk.at(0)
  assert.ok(await until(() => button('Edit step: the opening'), 'the opening'))
  await talk.at(3)
  assert.equal(document.querySelectorAll('[data-step-edit]').length, 1)
  assert.ok(document.querySelector('[data-present-3d]').contains(pen()))
  // one control for the step: its words, 2D | 3D, in one frame with one name
  const frame = document.querySelector('[role="group"][aria-label="This step"]')
  assert.ok(['[data-step-edit]', '[data-present-side="2d"]', '[data-present-side="3d"]'].every((one) => frame?.querySelector(one)))
  const form = await opened('Edit step 3')
  assert.match(form.textContent, /Step 3 settings/)
  assert.equal(form.querySelector('textarea:not([aria-hidden])').value, steps[3].narrative)
  await press(button('Save'))
  await until(() => talk.sent.length, 'it is saved')
  assert.deepEqual(talk.sent[0].updatedViewpoint.nodeIds, steps[3].nodeIds)
  assert.equal(talk.sent[0].viewpoints.length, steps.length)
  assert.equal(talk.now().currentView, 3)
})

test('where words typed for a step show is said before they are typed: over the stage, or on the slate once the style is worn again', async () => {
  const said = () => settings().textContent.includes('choose the style again')
  const talk = await open(), [step] = steps
  await talk.at(1)
  await opened('Edit step 1')
  assert.equal(said(), false)
  await closeAll()
  const worn = await open({ ...styled, style: { id: 'voyage' }, deck: { version: 5, style: { id: 'voyage' }, decor: [], steps: steps.map((one) => ({ layout: 'group', box: { x: 0, y: 0, width: 400, height: 300 }, lit: 'all', own: [], hide: [], camera: {}, ...step, ...one })) } })
  await worn.at(1)
  await opened('Edit step 1')
  assert.equal(said(), true)
})

test('with 3D off the button is there all the same', async () => {
  globalThis.Meteor.settings.public.solids = { on: false }
  const talk = await open()
  await talk.at(1)
  assert.equal(document.querySelector('[data-present-3d]'), null)
  assert.ok(await until(() => button('Edit step 1'), 'the button'))
})

test('a talk without a style has it too; before its first step there is none to edit', async () => {
  const talk = await open(plain)
  await talk.at(2)
  await until(() => pen()?.getAttribute('aria-disabled') === null, 'the button')
  const name = pen().getAttribute('aria-label')
  await press(pen())
  assert.match((await until(settings, 'its settings')).textContent, new RegExp(`Step ${name.split(' ').at(-1)} settings`))
})

test('who only watches has no button', async () => {
  const talk = await open(styled, { canAuthor: false })
  await talk.at(1)
  assert.equal(pen(), null)
})

test('deleting asks first; then the step is gone and the talk stands on the one in its place', async () => {
  const talk = await open(), last = steps.length - 1
  await talk.at(last)
  await opened(`Edit step ${last}`)
  await press(button('Delete'))
  assert.ok(document.querySelector('[data-step-delete]'))
  assert.equal(talk.sent.length, 0)
  await press(button('Keep it'))
  assert.equal(document.querySelector('[data-step-delete]'), null)
  assert.equal(talk.now().viewpoints.length, steps.length)
  await press(button('Delete'))
  await press(button('Delete step'))
  await until(() => talk.now().currentView === last - 1, 'the last step there is')
  assert.equal(talk.sent.length, 1)
  assert.deepEqual(talk.sent[0].steps.take.steps.map(({ step }) => step), [last])
  assert.equal(talk.now().viewpoints.length, last)
})

test('a step that is moved stays on the screen, in its new place', async () => {
  const talk = await open()
  await talk.at(1)
  const form = await opened('Edit step 1')
  await act(async () => { form.querySelector('[role="combobox"]').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, button: 0 })) })
  const place = await until(() => [...document.querySelectorAll('[role="option"]')].find((each) => each.textContent === '3'), 'the places')
  await press(place)
  await press(button('Save'))
  await until(() => talk.now().currentView === 3, 'its new place')
  assert.deepEqual(talk.now().viewpoints[3].nodeIds, steps[1].nodeIds)
  assert.ok(button('Edit step 3'))
})

// The server's answer to the next change waits until it is let go; refused: it says no.
const held = (refused = false) => {
  const was = globalThis.Meteor.callAsync
  let answer = null
  globalThis.Meteor.callAsync = async (name, input) => {
    if (/update/i.test(name)) {
      await new Promise((done) => { answer = done })
      if (refused) throw Object.assign(new Error('Busy'), { error: 'busy', reason: 'Busy' }) // (as every refusal of the server is; without one it is the connection, and the change waits to be sent again)
    }
    return was(name, input)
  }
  return async () => { const go = await until(() => answer, 'it is asked'); await act(async () => { go() }); await settle(120) }
}
const shown = (talk) => talk.now().viewpoints[talk.now().currentView].nodeIds

for (const [what, own] of [['with a style', styled], ['without one', plain]]) {
  test(`going on before a deletion is answered: the talk stays where the person went (${what})`, async () => {
    const talk = await open(own), answer = held()
    await talk.at(2)
    await settle(60)
    await press(pen())
    await until(settings, 'its settings')
    await press(button('Delete'))
    await press(button('Delete step'))
    await talk.at(0)
    await answer()
    assert.equal(talk.now().currentView, 0)
    assert.equal(talk.now().viewpoints.length, steps.length - 1)
  })
}

test('a deletion that is refused gives the step back, and the talk stays on the step the person went to', async () => {
  const talk = await open(), answer = held(true)
  await talk.at(1)
  await opened('Edit step 1')
  await press(button('Delete'))
  await press(button('Delete step'))
  await talk.at(2)
  await settle(40)
  const on = shown(talk)
  await answer()
  assert.equal(talk.now().viewpoints.length, steps.length)
  assert.deepEqual(shown(talk), on)
})

const cut = async (n) => { await opened(`Edit step ${n}`); await press(button('Delete')); await press(button('Delete step')) }

test('going forward before a deletion is answered: the talk stays there', async () => {
  const talk = await open(), answer = held()
  await talk.at(1)
  await cut(1)
  await talk.at(2)
  await settle(40)
  const on = shown(talk)
  await answer()
  assert.deepEqual([talk.now().currentView, shown(talk)], [2, on])
})

for (const refused of [false, true]) {
  test(`on and back again before a deletion is ${refused ? 'refused' : 'answered'}: the talk stays on the step it shows`, async () => {
    const talk = await open(), answer = held(refused)
    await talk.at(1)
    await cut(1)
    await talk.at(2)
    await talk.at(1)
    await settle(40)
    const on = shown(talk)
    await answer()
    assert.deepEqual(shown(talk), on)
    assert.deepEqual(on, steps[2].nodeIds)
    assert.equal(talk.now().viewpoints.length, steps.length - (refused ? 0 : 1))
  })
}

test('going on before a move is answered: the talk stays on the step the person went to', async () => {
  const talk = await open(), answer = held()
  await talk.at(1)
  const form = await opened('Edit step 1')
  await act(async () => { form.querySelector('[role="combobox"]').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, button: 0 })) })
  await press(await until(() => [...document.querySelectorAll('[role="option"]')].find((each) => each.textContent === '3'), 'the places'))
  await press(button('Save'))
  await talk.at(2)
  await settle(40)
  await answer()
  assert.deepEqual(talk.now().viewpoints[3].nodeIds, steps[1].nodeIds)
  assert.deepEqual(shown(talk), steps[2].nodeIds)
})

test('Publish stands behind More in a presentation that plays live, on a screen of any width', async (t) => {
  const was = window.matchMedia
  t.after(() => { window.matchMedia = was })
  // (a screen 1440 wide, where the bar of one that plays its drawing has it)
  window.matchMedia = (query) => ({ matches: [...query.matchAll(/(min|max)-width:\s*([\d.]+)px/g)].every(([, side, px]) => (side === 'min' ? 1440 >= +px : 1440 <= +px)) && /width/.test(query), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  const deck = { version: 5, style: { id: 'voyage' }, decor: [], steps: steps.map((one) => ({ layout: 'group', box: { x: 0, y: 0, width: 400, height: 300 }, lit: 'all', own: [], reveal: [], nodeIds: one.nodeIds, narrative: one.narrative, duration: one.duration })) }
  const talk = await open({ ...styled, automatic: false, style: { id: 'voyage' }, deck })
  await talk.at(1)
  assert.ok(talk.now().deckLook, 'it plays live')
  assert.equal(publishButton(), undefined, 'not in the bar')
  await press(await until(() => button('More presenter options'), 'More'))
  assert.ok(await until(publishButton, 'Publish behind More'))
})

test('a step that is deleted has an Undo beside the words that say so, and is back where it was', async () => {
  const talk = await open(), was = talk.now().viewpoints
  await talk.at(2)
  await cut(2)
  await until(() => talk.now().viewpoints.length === steps.length - 1, 'it is gone')
  assert.match(document.body.textContent, /The step is deleted\. Its notes stay on the slate\./)
  await press(await until(() => document.querySelector('[data-steps-undo]'), 'Undo'))
  await until(() => talk.now().viewpoints.length === steps.length, 'it is back')
  await until(() => talk.sent.length === 2, 'and the server knows')
  assert.deepEqual(talk.now().viewpoints, was)
  assert.deepEqual(talk.sent[1].steps, { put: talk.sent[0].steps.take.id })
  assert.equal(document.querySelector('[data-steps-undo]'), null)
})

// (a number is 40 wide and high)
const clear = (places) => places.forEach((a, i) => places.slice(i + 1).forEach((b) => assert.ok(Math.abs(a[0] - b[0]) >= 40 || Math.abs(a[1] - b[1]) >= 40, `no number lies on another: ${JSON.stringify(places)}`)))
const numbersAt = () => [...document.querySelectorAll('.sb-presentation-camera .viewpoint-button-group foreignObject')].map((one) => [Number(one.getAttribute('x')), Number(one.getAttribute('y'))])
const boundariesOn = async () => {
  if (!button('Presentation settings')) await press(await until(() => button('More presenter options'), 'More'))
  await press(await until(() => button('Presentation settings'), 'the settings'))
  await press((await until(() => [...document.querySelectorAll('label')].find((each) => /Show Scene Boundaries/.test(each.textContent)), 'the switch')).querySelector('input'))
}

test('steps on notes close together, as a column of a board and its cards: every number can be pressed', async () => {
  const near = ['c1', 'c2', 'c3', 'c4'].map((id, k) => ({ options: { id, text: `Card ${k}`, xPos: 10 + (k % 2) * 9, yPos: 312 + k * 7, width: 170, height: 40 }, relationships: { associations: [] } })), drawing = globalThis.__drawing
  nodes.push(...near)
  globalThis.__drawing = async (slate) => ({ ...await drawing(slate), layout: layoutOfNodes(nodes).layout })
  try {
    await open({ ...plain, viewpoints: ['g1', ...near.map(({ options }) => options.id)].map((id) => ({ nodeIds: [id], narrative: `About ${id}`, duration: 3000 })) })
    await boundariesOn()
    const places = await until(() => { const all = numbersAt(); return all.length >= 5 ? all : null }, 'the numbers')
    clear(places)
  } finally { nodes.splice(-near.length); globalThis.__drawing = drawing }
})

test('scene boundaries lie on the slate\'s drawing, wherever its notes begin, each with a number of its own', async () => {
  for (const own of [styled, { ...plain, viewpoints: [plain.viewpoints[0], plain.viewpoints[2], plain.viewpoints[2], plain.viewpoints[2]] }]) {
    const talk = await open(own)
    await boundariesOn()
    const frames = await until(() => { const all = [...document.querySelectorAll('.sb-presentation-camera .viewpoint-border')]; return all.length ? all : null }, 'the frames')
    const count = talk.now().viewpoints.length
    assert.equal(frames.length, count)
    for (const frame of frames) {
      const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((key) => Number(frame.getAttribute(key)))
      assert.ok(x >= 4900 && y >= 4900 && x + width <= 7100 && y + height <= 5900 && width > 0, `on the drawing: ${[x, y, width, height]}`)
    }
    const places = numbersAt()
    assert.equal(places.length, count)
    clear(places)
    await closeAll()
  }
})

test('a step moved to "The opening" is the first one, and the opening before it comes after it', async () => {
  const talk = await open()
  await talk.at(2)
  const form = await opened('Edit step 2')
  await act(async () => { form.querySelector('[role="combobox"]').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, button: 0 })) })
  await press(await until(() => [...document.querySelectorAll('[role="option"]')].find((each) => each.textContent === 'The opening'), 'the places'))
  await press(button('Save'))
  await until(() => talk.now().currentView === 0, 'its new place')
  assert.deepEqual(talk.now().viewpoints.slice(0, 3).map(({ nodeIds }) => nodeIds), [steps[2], steps[0], steps[1]].map(({ nodeIds }) => nodeIds))
  assert.deepEqual([talk.sent[0].updatedViewpoint.at, talk.sent[0].updatedViewpoint.after], [0, null])
})

test('another version chosen from the list is on the stage as it is kept: what is drawn and what is changed are its own steps', async () => {
  const short = { ...plain, _id: 'p0', presentationId: 'p0', automatic: false, viewpoints: [plain.viewpoints[2], plain.viewpoints[1]] }
  globalThis.Meteor.callAsync = async (name) => (/load/i.test(name) ? structuredClone(short) : /analyze/i.test(name) ? { ...structuredClone(styled), version: 2 } : { presentations: [structuredClone(styled), structuredClone(short)] })
  const talk = await present()
  await settle(60)
  assert.ok(talk.now().viewpoints.length > 2)
  const named = (tag, words) => [...document.querySelectorAll(tag)].find((each) => words.test(each.textContent))
  if (!named('button', /^Version \d/)) await press(await until(() => button('More presenter options'), 'More'))
  await press(await until(() => named('button', /^Version \d/), 'the versions'))
  await press(await until(() => named('.MuiListItemButton-root', /Version 1/), 'the first one'))
  await until(() => talk.now().viewpoints.length === 2, 'its steps')
  const { viewpoints, deckLook } = talk.now(), notes = (steps) => steps.map(({ nodeIds }) => nodeIds)
  assert.deepEqual(notes(viewpoints), notes(short.viewpoints))
  assert.deepEqual(notes(deckLook.deck.steps), notes(viewpoints))
})

test('the Undo beside "The step is deleted" takes back that and nothing else: once anything was changed or taken back since, both are gone', async () => {
  const undo = () => document.querySelector('[data-steps-undo]'), says = () => /The step is deleted/.test(document.body.textContent)
  const talk = await open()
  // one change before it, which that Undo must never reach
  await talk.at(1)
  await press(await until(() => document.querySelector('[data-present-side="3d"]:not([aria-pressed="true"]), [data-present-side="2d"]:not([aria-pressed="true"])'), 'the other side'))
  await until(() => talk.sent.length === 1, 'the first change')
  const before = JSON.stringify(talk.now().viewpoints)
  await talk.at(2)
  await cut(2)
  await until(undo, 'its Undo'); assert.ok(says())
  await talk.at(1)
  await press(await until(() => document.querySelector('[data-present-side="3d"]:not([aria-pressed="true"]), [data-present-side="2d"]:not([aria-pressed="true"])'), 'the other side'))
  await until(() => talk.sent.length === 3, 'a change after it')
  assert.ok(!undo(), 'no Undo of an older change'); assert.equal(says(), false, 'nor its words')
  assert.equal(talk.now().viewpoints.length, JSON.parse(before).length - 1)
})

test('one notice at a time: the timer of an older one never wipes a newer', async (t) => {
  const waits = [], real = globalThis.setTimeout
  const talk = await open()
  await talk.at(2)
  globalThis.Meteor.callAsync = async (name) => { if (/publish/i.test(name)) throw Object.assign(new Error('no'), { reason: 'Publishing is closed today.' }); return /update/i.test(name) ? { updated: [], deleted: [] } : { presentations: [structuredClone(styled)] } }
  if (!publishButton()) await press(await until(() => button('More presenter options'), 'More'))
  // (the timers of the notices are held here, and rung by hand)
  globalThis.setTimeout = (run, ms, ...rest) => { if (ms === 8000 || ms === 6000) { const one = { run, ms }; waits.push(one); return one } return real(run, ms, ...rest) }
  const stop = globalThis.clearTimeout
  globalThis.clearTimeout = (one) => { const at = waits.indexOf(one); if (at >= 0) waits.splice(at, 1); else stop(one) }
  t.after(() => { globalThis.setTimeout = real; globalThis.clearTimeout = stop })
  await press(await until(publishButton, 'Publish'))
  await until(() => /Publishing is closed today/.test(document.body.textContent), 'the refusal')
  const older = waits.filter(({ ms }) => ms === 8000)
  assert.equal(older.length, 1)
  await cut(2)
  await until(() => /The step is deleted/.test(document.body.textContent), 'the newer notice')
  assert.ok(!waits.includes(older[0]), 'the older timer is ended with its notice')
  await act(async () => { for (const one of waits.filter(({ ms }) => ms === 8000)) one.run() })
  assert.match(document.body.textContent, /The step is deleted/)
})
