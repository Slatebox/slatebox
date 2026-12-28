// What a run drawn on an open page leaves in that page's save base (ui/components/SlateOperationListener.jsx run as it is,
// with stand-ins for React, Meteor and the canvas): a note the run removed is no longer counted as stored, so the person's
// Undo is saved, and the runs after it are still drawn.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { replaceInOwnStep } from '../web/app/imports/api/client/replaceSlate.mjs'
import { saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { followHeard } from '../web/app/imports/api/common/heard-changes.mjs'
import { expectOwnRuns, ownVersion } from '../web/app/imports/api/client/ownRuns.mjs'
import { showingGhosts, waitingIds, withoutLanded } from '../web/app/imports/api/common/suggestion-ghosts.mjs'

const page = globalThis.__listenerTest = { drawn: [], observer: null, asked: [] }
const STANDINS = {
  react: 'export default { useMemo: (make) => make(), useCallback: (one) => one, useRef: (current) => ({ current }), useEffect: (run) => { run() } }',
  'meteor/meteor': 'export const Meteor = { subscribe: (...asked) => globalThis.__listenerTest.asked.push(asked), callAsync: async (...asked) => globalThis.__listenerTest.answer(...asked) }',
  'meteor/react-meteor-data': 'export const useTracker = (run) => run()',
  '../../api/common/constants': 'export default { publications: { slateOperationRuns: "runs" }, methods: { slates: { open: "open" } } }',
  '../../api/common/models': 'export const SlateOperationRuns = { find: () => ({ observe(observer) { globalThis.__listenerTest.observer = observer; return { stop() {} } } }) }',
  '../../api/client/executeSlateOperations': 'export default (request) => globalThis.__listenerTest.draw(request)',
  '../../api/client/offlineDevice': 'export const getOpenPage = () => null',
  '../../api/client/saveSlateLite': 'export const lacking = () => []\nexport const ownMeanwhile = () => { const mine = globalThis.__listenerTest.mine = []; return () => mine }; export const [drewRestored, overtakenDone, overtakenOn, ownOn, tellRoom, whileDrawn] = Array(6).fill(() => null); export const [setAsideWhenOvertaken, whenBehind] = Array(2).fill(() => () => {})\nexport const exportForSave = (slate) => structuredClone({ nodes: slate.notes, options: slate.options ?? {} })\n' +
    'export const drawnOn = (slate) => slate.heard\nexport const drewChange = () => {}\nexport const unansweredFor = (slate) => slate.inFlight ?? 0',
  '../../api/client/drawRestored.mjs': 'export const drawRestored = (slate, how) => globalThis.__listenerTest.restore(slate, how)',
}
const LISTENER = '/imports/ui/components/SlateOperationListener.jsx'
registerHooks({
  resolve: (spec, context, next) => (/keepNewer\.mjs$/.test(context.parentURL) && STANDINS[`../../api/client/${spec.slice(2).replace(/\.js$/, '')}`] ? { url: `standin:../../api/client/${spec.slice(2).replace(/\.js$/, '')}`, shortCircuit: true } : context.parentURL?.endsWith(LISTENER) && STANDINS[spec] ? { url: `standin:${spec}`, shortCircuit: true } : next(spec, context)),
  load: (url, context, next) => {
    if (url.startsWith('standin:')) return { format: 'module', source: STANDINS[url.slice('standin:'.length)], shortCircuit: true }
    return url.endsWith(LISTENER) ? { format: 'module', source: readFileSync(new URL(url), 'utf8'), shortCircuit: true } : next(url, context)
  },
})
const { default: SlateOperationListener } = await import('../web/app/imports/ui/components/SlateOperationListener.jsx')

const note = (id, extra = {}) => ({ options: { id, text: id, ...extra }, relationships: { associations: [] } })
const until = async (met) => { for (let i = 0; !met() && i < 100; i += 1) await new Promise((done) => { setTimeout(done, 5) }) }

function open(...notes) {
  const slate = { shareId: 'board', notes, nodes: { allNodes: [] }, options: {} }
  slate.saveBase = saveBaseOf({ nodes: structuredClone(notes), options: {} })
  page.drawn = []
  page.drawing = null
  page.draw = async ({ plan }) => {
    page.drawn.push(plan)
    for (const { kind, target, notes: more } of plan.operations) {
      if (kind === 'delete_nodes') slate.notes = slate.notes.filter((one) => !target.ids.includes(one.options.id))
      if (kind === 'add_nodes') slate.notes = [...slate.notes, ...more]
    }
    for (const { kind, changes } of plan.operations) {
      if (kind !== 'update_slate') continue
      slate.options = { ...slate.options, ...(changes.name !== undefined && { name: changes.name }), ...(changes.background && { containerStyle: { backgroundColor: changes.background.color } }) }
    }
    await page.drawing?.()
  }
  slate.removed = []
  slate.brought = []
  slate.reworded = []
  slate.placed = []
  slate.told = []
  SlateOperationListener({ slate, revision: 1, reopen: async (standsOn) => ({ asked: standsOn }), onRestored: (notKept) => slate.told.push(notKept), onRun: (added, removed, reworded, placed) => { slate.brought.push(...added); slate.removed.push(...removed); slate.reworded.push(...reworded); slate.placed.push(...placed) } })
  return slate
}
const run = (_id, ...operations) => page.observer.added({ _id, slateShareId: 'board', revision: 2, plan: { operations } })
const ownRun = (_id, revision, ...operations) => page.observer.added({ _id, slateShareId: 'board', revision, plan: { operations } })
const unsaved = (slate) => savePatch(slate.saveBase, { nodes: slate.notes, options: {} })

test('a note a run removed leaves the page\'s save base: Undo is a note to save, and the runs after it are drawn', async () => {
  const slate = open(note('plan'), note('ship'))
  const [, ship] = slate.notes
  run('r1', { kind: 'delete_nodes', target: { ids: ['ship'] } })
  run('r2', { kind: 'add_nodes', notes: [note('next')] })
  await until(() => slate.saveBase.notes.has('next'))
  assert.equal(page.drawn.length, 2, 'the run after the removal is drawn')
  assert.deepEqual([...slate.saveBase.notes.keys()], ['plan', 'next'])
  assert.deepEqual([unsaved(slate).added, unsaved(slate).removed], [[], []], 'the page has nothing of its own to save')
  slate.notes = [...slate.notes, ship] // Undo
  assert.deepEqual(unsaved(slate).added.map((one) => one.options.id), ['ship'])
})

test('the page hears which notes a run brought in and took away; one the run only changed is neither', async () => {
  const slate = open(note('plan'), note('ship'))
  run('a1', { kind: 'add_nodes', notes: [note('next'), note('last')] }, { kind: 'delete_nodes', target: { ids: ['ship'] } })
  await until(() => slate.saveBase.notes.has('last'))
  page.draw = async () => { slate.notes = slate.notes.map((one) => (one.options.id === 'plan' ? note('plan', { text: 'Reworded' }) : one)) }
  run('a2', { kind: 'update_nodes', target: { ids: ['plan'] } })
  await until(() => slate.saveBase.notes.get('plan')['options.text'] === '"Reworded"')
  assert.deepEqual([slate.brought, slate.removed], [['next', 'last'], ['ship']])
})

test('the page hears the words a Keep of its own person changed, as they were and as they are; of nobody else\'s run', async () => {
  const slate = open(note('plan'), note('ship'), note('ink', { text: undefined }))
  const reword = { kind: 'update_nodes', target: { ids: ['plan'] } }
  page.draw = async ({ plan }) => { slate.notes = [...slate.notes.map((one) => (plan.words[one.options.id] ? note(one.options.id, { text: plan.words[one.options.id] }) : one)), ...(plan.more ?? [])] }
  page.observer.added({ _id: 'w1', slateShareId: 'board', revision: 2, plan: { operations: [reword], words: { plan: 'By an agent' } } })
  await until(() => slate.saveBase.notes.get('plan')['options.text'] === '"By an agent"')
  assert.equal(slate.saveBase.notes.get('plan')['options.text'], '"By an agent"')
  assert.deepEqual(slate.reworded, [])
  await expectOwnRuns(slate, Promise.resolve(3))
  page.observer.added({ _id: 'w2', slateShareId: 'board', revision: 3, plan: { operations: [reword], words: { plan: 'Kept' }, more: [note('new')] } })
  await until(() => slate.saveBase.notes.has('new'))
  assert.deepEqual(slate.reworded, [{ id: 'plan', was: 'By an agent', now: 'Kept' }])
})

test('a note the person took away while a run was drawn is still theirs to save', async () => {
  const slate = open(note('plan'), note('ship'), note('mine'))
  const draw = page.draw
  page.draw = async (request) => { await draw(request); slate.notes = slate.notes.filter((one) => one.options.id !== 'mine') }
  run('r3', { kind: 'delete_nodes', target: { ids: ['ship'] } })
  await until(() => !slate.saveBase.notes.has('ship'))
  assert.deepEqual(unsaved(slate).removed, ['mine'])
  // (the page's whole slates name it as gone: its undo history lets go of what someone else's run removed)
  assert.deepEqual(slate.removed, ['ship'])
})

test('a whole slate drawn as an own step (a style taken off) brings back a note a run removed, and the save holds it', async () => {
  const slate = open(note('plan'), note('ship'))
  const version = JSON.stringify({ options: { id: 's1', name: 'Then' }, nodes: slate.notes })
  slate.options = { id: 's1', name: 'Now' }
  run('r4', { kind: 'delete_nodes', target: { ids: ['ship'] } })
  await until(() => !slate.saveBase.notes.has('ship'))
  const told = []
  const engine = {
    options: slate.options,
    nodes: { allNodes: slate.notes },
    ownStep: (step) => step(),
    invoker: { onSlateReplaced: ({ data }) => { slate.notes = JSON.parse(data.snapshot).nodes } },
    broadcast: (kind, data) => told.push([kind, data.action, data.removed]),
  }
  slate.v2 = engine
  await replaceInOwnStep(engine, JSON.parse(version), 'style-off')
  assert.deepEqual(told, [['onSlateReplaced', 'style-off', []]])
  const patch = unsaved(slate)
  assert.deepEqual([patch.added.map((one) => one.options.id), patch.removed], [['ship'], []])
})

// The person's own Keep: its run is drawn once the page knows it is theirs (ownRuns.mjs isOwnRun waits for the Keep's
// answer, which can take seconds). What the person changes in that wait, or while the run is drawn, is theirs to save.
test('words and a name changed while this page waits for its Keep\'s answer are still sent', async () => {
  const slate = open(note('plan'), note('ship'))
  slate.options = { name: 'Plan', containerStyle: { backgroundColor: '#fff' } }
  slate.saveBase = saveBaseOf({ nodes: structuredClone(slate.notes), options: structuredClone(slate.options) })
  let answer
  expectOwnRuns(slate, new Promise((done) => { answer = done }), (value) => value)
  ownRun('k1', 7, { kind: 'update_slate', changes: { background: { color: '#123' } } })
  await new Promise((done) => { setTimeout(done, 20) })
  // in that wait: words, and the slate's name
  slate.notes = slate.notes.map((one) => (one.options.id === 'ship' ? { ...one, options: { ...one.options, text: 'ship it' } } : one))
  slate.options = { ...slate.options, name: 'Mine' }
  answer([7])
  await until(() => slate.options.containerStyle.backgroundColor === '#123' && slate.saveBase.options.containerStyle?.includes('#123'))
  const patch = savePatch(slate.saveBase, { nodes: slate.notes, options: slate.options })
  assert.deepEqual(patch.changed.map((one) => one.id), ['ship'], 'the words are sent')
  assert.deepEqual(patch.options, { name: 'Mine' }, 'the name is sent, the background (stored by the run) is not')
})

test('a name changed while a run is drawn is still sent', async () => {
  const slate = open(note('plan'))
  slate.options = { name: 'Plan' }
  slate.saveBase = saveBaseOf({ nodes: structuredClone(slate.notes), options: structuredClone(slate.options) })
  page.drawing = async () => { slate.options = { ...slate.options, name: 'Mine' } }
  run('k2', { kind: 'update_slate', changes: { background: { color: '#123' } } })
  await until(() => slate.saveBase.options.containerStyle?.includes('#123'))
  page.drawing = null
  assert.deepEqual(savePatch(slate.saveBase, { nodes: slate.notes, options: slate.options }).options, { name: 'Mine' })
})

test('a page that only looks on takes an edit of the slate\'s settings, and the edits after it', async () => {
  const slate = open(note('plan'))
  slate.isReadOnly = () => true
  run('k3', { kind: 'update_slate', changes: { background: { color: '#123' } } })
  run('k4', { kind: 'add_nodes', notes: [note('next')] })
  await until(() => slate.saveBase.notes.has('next'))
  assert.deepEqual([page.drawn.length, [...slate.saveBase.notes.keys()]], [2, ['plan', 'next']])
  assert.match(slate.saveBase.options.containerStyle, /#123/)
})

// What a person changed on a note and has not saved yet, and an agent's edit of the same note: the edit changed its own part.
const setOn = (slate, id, options) => { slate.notes = slate.notes.map((one) => (one.options.id === id ? { ...one, options: { ...one.options, ...options } } : one)) }
const wider = { kind: 'update_nodes', target: { ids: ['ship'] }, changes: { width: 230 } }
/** The page draws every plan's changes onto the notes it names; `then` runs while it draws. */
const drawsChanges = (slate, then = () => {}) => { page.draw = async ({ plan }) => { for (const { target, changes } of plan.operations) target.ids.forEach((id) => setOn(slate, id, changes)); await then() } }
const move = (id, xPos) => ({ type: 'onNodesMove', data: { nodes: [{ id, x: xPos }] } })
const sent = (slate) => unsaved(slate).changed.map(({ id, paths, note: one }) => [id, Object.fromEntries(paths.map((path) => [path, path.startsWith('options.') ? one.options[path.slice(8)] : one[path]]))])

test('a move not saved yet is still sent when an agent changes something else on the same note', async () => {
  const slate = open(note('plan', { xPos: 0 }), note('ship', { xPos: 100, width: 200 }))
  drawsChanges(slate)
  setOn(slate, 'ship', { xPos: 140 })
  run('m1', wider)
  await until(() => slate.saveBase.notes.get('ship')['options.width'] === '230')
  assert.deepEqual(sent(slate), [['ship', { 'options.xPos': 140 }]])
})

test('... and one that ends while the agent\'s edit is drawn; what the edit set itself is not sent back', async () => {
  const slate = open(note('plan', { xPos: 0 }), note('ship', { xPos: 100, width: 200 }))
  slate.heard = followHeard()
  slate.heard.mine(move('ship', 90)) // (one from before the edit came says nothing about it)
  drawsChanges(slate, () => { setOn(slate, 'ship', { xPos: 140 }); slate.heard.mine(move('ship', 140)) })
  run('m2', wider, { kind: 'update_nodes', target: { ids: ['plan'] }, changes: { xPos: 30 } })
  await until(() => slate.saveBase.notes.get('ship')['options.width'] === '230')
  assert.deepEqual(sent(slate), [['ship', { 'options.xPos': 140 }]])
})

test('... a line, a note of the person\'s own the server has not got, and one they add meanwhile too', async () => {
  const slate = open(note('plan'), note('ship', { width: 200 }))
  slate.heard = followHeard()
  const line = { associations: [{ id: 'l1', parentId: 'ship', childId: 'plan' }] }
  const both = { associations: [...line.associations, { id: 'l2', parentId: 'ship', childId: 'theirs' }] }
  slate.notes = [...slate.notes.map((one) => (one.options.id === 'ship' ? { ...one, relationships: line } : one)), note('own'), note('theirs')]
  // (the agent's edit adds a line too)
  drawsChanges(slate, () => {
    slate.notes = slate.notes.map((one) => (one.options.id === 'ship' ? { ...one, relationships: both } : one))
    setOn(slate, 'own', { text: 'Own words' }); slate.notes = [...slate.notes, note('later')]
    slate.heard.mine([{ type: 'onNodeTextChanged', data: { id: 'own', text: 'Own words' } }, { type: 'onNodeAdded', data: { id: 'later', options: { id: 'later' } } }])
  })
  run('m3', wider, { kind: 'update_nodes', target: { ids: ['theirs'] }, changes: { width: 90 } })
  await until(() => slate.saveBase.notes.get('ship')['options.width'] === '230')
  assert.deepEqual(sent(slate), [['ship', { relationships: both }]])
  assert.deepEqual(unsaved(slate).added.map((one) => one.options.id), ['own', 'later'])
  assert.deepEqual(slate.brought, ['theirs'], 'a note the run names is stored')
})

test('a save on its way as an agent takes the note away may bring it back there: the page\'s next save takes it away', async () => {
  const slate = open(note('plan'), note('ship', { xPos: 100 }))
  slate.inFlight = 1
  setOn(slate, 'ship', { xPos: 140 })
  const [waiting, then] = [unsaved(slate), saveBaseOf({ nodes: structuredClone(slate.notes), options: {} })]
  run('m7', { kind: 'delete_nodes', target: { ids: ['ship'] } }, { kind: 'add_nodes', notes: [note('next')] })
  await until(() => slate.saveBase.notes.has('next'))
  slate.saveBase = then
  slate.folds.forEach((fold) => fold(waiting))
  const { removed, added, changed } = unsaved(slate)
  assert.deepEqual([removed, added, changed], [['ship'], [], []])
})

test('... and the very first thing somebody changes on the page, while an edit is drawn', async () => {
  const slate = open(note('plan'), note('ship', { xPos: 100, width: 200 }))
  drawsChanges(slate, () => { setOn(slate, 'ship', { xPos: 140 }); slate.heard = followHeard(); slate.heard.mine(move('ship', 140)) })
  run('m6', wider)
  await until(() => slate.saveBase.notes.get('ship')['options.width'] === '230')
  assert.deepEqual(sent(slate), [['ship', { 'options.xPos': 140 }]])
})

test('... words and a color; a place both changed is the edit\'s, all of it', async () => {
  const slate = open(note('plan', { xPos: 0 }), note('ship', { xPos: 100, yPos: 10, width: 200 }))
  slate.heard = followHeard()
  drawsChanges(slate)
  setOn(slate, 'ship', { text: 'Hers', backgroundColor: '#fed', xPos: 140, yPos: 50 })
  slate.heard.mine([{ type: 'onNodeTextChanged', data: { id: 'ship', text: 'Hers' } }, { type: 'onNodeColorChanged', data: { id: 'ship', color: '#fed' } }, move('ship', 140)])
  run('m4', { kind: 'update_nodes', target: { ids: ['ship'] }, changes: { width: 230, xPos: 300 } })
  await until(() => slate.saveBase.notes.get('ship')['options.width'] === '230')
  assert.deepEqual(sent(slate), [['ship', { 'options.text': 'Hers', 'options.backgroundColor': '#fed' }]])
})

test('what a teammate changed on that note, heard and not saved yet, is not this page\'s to send', async () => {
  const slate = open(note('plan'), note('ship', { xPos: 100, width: 200 }))
  slate.heard = followHeard()
  drawsChanges(slate)
  setOn(slate, 'ship', { text: 'Theirs', xPos: 140 })
  slate.heard.theirs({ type: 'onNodeTextChanged', data: { id: 'ship', text: 'Theirs' } })
  slate.heard.mine(move('ship', 140))
  run('m5', wider)
  await until(() => slate.saveBase.notes.get('ship')['options.width'] === '230')
  assert.deepEqual(sent(slate), [['ship', { 'options.xPos': 140 }]])
})

// From where a page follows the slate: what it opened it with, and what to do once that does not count any more.
test('a page asks from where it opened the slate, opens it again when that is over, and says so when it missed an edit', async () => {
  const slate = { shareId: 'board', notes: [note('plan')], nodes: { allNodes: [] }, options: {} }
  page.asked = []
  const opened = [], behind = [], answered = []
  page.answer = async (...asked) => { opened.push(asked); return { slateBase: {}, opening: 'second' } }
  page.draw = async () => {}
  SlateOperationListener({ slate, revision: 4, projectKey: 'key', page: 'this-page', opening: 'first', onBehind: () => behind.push(1), onAnswered: () => answered.push(1) })
  const [asked] = page.asked
  assert.deepEqual(asked.slice(0, 4), ['runs', 'board', { revision: 4 }, { projectKey: 'key', page: 'this-page', opening: 'first' }])
  // an edit counts as one it has only once everything before it is there too
  page.observer.added({ _id: 'e1', slateShareId: 'board', revision: 6, plan: { operations: [] } })
  asked[4].onStop({ error: 'opened-before', details: { behind: false } })
  await until(() => page.asked.length === 2)
  assert.deepEqual(opened, [['open', { shareId: 'board', projectKey: 'key', page: 'this-page' }]])
  assert.deepEqual(page.asked[1].slice(2, 4), [{ revision: 4 }, { projectKey: 'key', page: 'this-page', opening: 'second' }])
  page.asked[1][4].onReady()
  page.observer.added({ _id: 'e2', slateShareId: 'board', revision: 8, plan: { operations: [] } })
  // (a connection that comes back asks as the page did then, from 6: the answer is about 6, and this page has 8 by now)
  page.asked[1][4].onStop({ error: 'opened-before', details: { behind: true } })
  await until(() => page.asked.length === 3)
  assert.deepEqual(page.asked[2][2], { revision: 8 })
  assert.deepEqual(behind, [])
  page.asked[2][4].onStop({ error: 'opened-before', details: { behind: true } })
  await new Promise((done) => { setTimeout(done, 20) })
  assert.deepEqual([behind.length, page.asked.length, opened.length], [1, 3, 2], 'it is read anew, not asked again')
  assert.equal(answered.length, 1, 'told once, when all of it had come')
})

test('edits that come out of order, in an answer that breaks off, are not taken for all there is', async () => {
  const slate = { shareId: 'board', notes: [note('plan')], nodes: { allNodes: [] }, options: {} }
  page.asked = []
  page.answer = async () => ({ slateBase: {}, opening: 'next' })
  page.draw = async () => {}
  SlateOperationListener({ slate, revision: 4, page: 'this-page', opening: 'first' })
  page.asked[0][4].onReady()
  page.asked[0][4].onStop(undefined)
  page.observer.added({ _id: 'o9', slateShareId: 'board', revision: 9, plan: { operations: [] } })
  page.asked[1][4].onStop({ error: 'opened-before', details: { behind: false } })
  await until(() => page.asked.length === 3)
  assert.deepEqual(page.asked[2][2], { revision: 4 })
})

// A run is stored; what this person changed and has not saved yet is not. `mine(slate)` is their change before the run,
// `theirs` what the run changes of note "plan" as it is drawn, `meanwhile` their change while it is drawn.
const change = (slate, id, options, relationships) => { slate.notes = slate.notes.map((one) => (one.options.id === id ? { options: { ...one.options, ...options }, relationships: relationships ?? one.relationships } : one)) }
/** This person does that now (Canvas.jsx: both that listen hear of it). */
const does = (slate, ...pkgs) => { page.mine.push(...pkgs); (slate.heard ??= followHeard()).mine(pkgs) }
let runs = 0
async function drawn(slate, theirs, { target = 'plan', meanwhile = null } = {}) {
  let done = false
  page.draw = async () => { if (theirs) change(slate, target, theirs); meanwhile?.(slate); await Promise.resolve(); done = true }
  run(`field-${runs += 1}`, { kind: 'update_nodes', target: { ids: [target] } })
  await until(() => done)
  await new Promise((settled) => { setTimeout(settled, 20) })
}
const toSend = (slate) => unsaved(slate).changed.map(({ id, paths }) => [id, [...paths].sort()])
const at = (id, x, y, extra = {}) => note(id, { xPos: x, yPos: y, shape: 'rect', width: 100, height: 60, ...extra })
const THEIR_WORDS = { text: 'By an agent' }
for (const [what, options, paths] of [
  ['its place', { xPos: 300, yPos: 40 }, ['options.xPos', 'options.yPos']],
  ['its shape', { shape: 'ellipse' }, ['options.shape']],
  ['its size', { width: 240 }, ['options.width']],
  ['its height in 3D', { solid: { height: 40 } }, ['options.solid']],
  ['its thickness and holes', { solid: { thickness: 6, holes: [{ x: 1, y: 2, d: 3 }] } }, ['options.solid']],
]) {
  test(`changed by this person and not saved yet: ${what}. An agent rewords the note: theirs is still to save, the words are not`, async () => {
    const slate = open(at('plan', 0, 0), at('ship', 200, 0))
    change(slate, 'plan', options)
    await drawn(slate, THEIR_WORDS)
    assert.deepEqual(toSend(slate), [['plan', paths]])
    assert.equal(slate.saveBase.notes.get('plan')['options.text'], '"By an agent"')
  })
  test(`the other way round: an agent changes ${what} while this person's words are not saved yet`, async () => {
    const slate = open(at('plan', 0, 0), at('ship', 200, 0))
    change(slate, 'plan', { text: 'mine' })
    await drawn(slate, options)
    assert.deepEqual(toSend(slate), [['plan', ['options.text']]])
  })
}
test('an agent deletes a note linked to one this person just moved: the move is still to save, the line is not', async () => {
  const slate = open(at('plan', 0, 0), at('ship', 200, 0))
  const lines = { associations: [{ id: 'l1', parentId: 'plan', childId: 'ship' }] }
  change(slate, 'plan', {}, lines)
  slate.saveBase = saveBaseOf({ nodes: structuredClone(slate.notes), options: {} })
  change(slate, 'plan', { xPos: 300 })
  let done = false
  page.draw = async () => { slate.notes = slate.notes.filter((one) => one.options.id !== 'ship'); change(slate, 'plan', {}, { associations: [] }); done = true }
  run('linked', { kind: 'delete_nodes', target: { ids: ['ship'] } })
  await until(() => done && !slate.saveBase.notes.has('ship'))
  assert.deepEqual([toSend(slate), unsaved(slate).removed], [[['plan', ['options.xPos']]], []])
})
test('a line this person drew and has not saved is still to save when an agent changes the lines of that note', async () => {
  const slate = open(at('plan', 0, 0), at('ship', 200, 0), at('next', 400, 0))
  change(slate, 'plan', {}, { associations: [{ id: 'mine', parentId: 'plan', childId: 'next' }] })
  let done = false
  page.draw = async () => { change(slate, 'plan', {}, { associations: [{ id: 'mine', parentId: 'plan', childId: 'next' }, { id: 'theirs', parentId: 'plan', childId: 'ship' }] }); done = true }
  run('lines', { kind: 'connect_nodes' })
  await until(() => done)
  await new Promise((settled) => { setTimeout(settled, 20) })
  assert.deepEqual(toSend(slate), [['plan', ['relationships']]])
})
for (const [what, options, pkg, paths] of [
  ['moves it', { xPos: 300, yPos: 40 }, { type: 'onNodesMove', data: { nodes: [{ id: 'plan', x: 300, y: 40 }] } }, ['options.xPos', 'options.yPos']],
  ['gives it another shape', { shape: 'ellipse' }, { type: 'onNodeShapeChanged', data: { id: 'plan', shape: 'ellipse' } }, ['options.shape']],
  ['gives it a height in 3D', { solid: { height: 40 } }, { type: 'onNodeOptionsChanged', data: { id: 'plan', options: { solid: { height: 40 } } } }, ['options.solid']],
]) {
  test(`this person ${what} while the run that rewords the note is drawn: that is still to save`, async () => {
    const slate = open(at('plan', 0, 0), at('ship', 200, 0))
    await drawn(slate, THEIR_WORDS, { meanwhile: () => { change(slate, 'plan', options); does(slate, pkg) } })
    assert.deepEqual(toSend(slate), [['plan', paths]])
  })
}
test('a drag while the run is drawn sends the whole note along: only its place is this person\'s, the agent\'s words are not', async () => {
  const slate = open(at('plan', 0, 0), at('ship', 200, 0))
  await drawn(slate, THEIR_WORDS, { meanwhile: () => {
    change(slate, 'plan', { xPos: 300, yPos: 40 })
    does(slate, { type: 'onNodesMove', data: { nodeOptions: [structuredClone(slate.notes[0].options)] } })
  } })
  assert.deepEqual(toSend(slate), [['plan', ['options.xPos', 'options.yPos']]])
})
test('a note this person adds, and a line they draw, while a run is drawn are still to save', async () => {
  const slate = open(at('plan', 0, 0), at('ship', 200, 0))
  await drawn(slate, THEIR_WORDS, { meanwhile: () => {
    slate.notes = [...slate.notes, at('new', 9, 9)]
    change(slate, 'ship', {}, { associations: [{ id: 'l2', parentId: 'ship', childId: 'plan' }] })
    does(slate, { type: 'onNodeAdded', data: { nodeOptions: { id: 'new', text: 'new' } } }, { type: 'addRelationship', data: { id: 'l2', parentId: 'ship', childId: 'plan' } })
  } })
  assert.deepEqual([unsaved(slate).added.map((one) => one.options.id), toSend(slate), slate.brought], [['new'], [['ship', ['relationships']]], []])
})
test('an agent moves the note this person just moved: its place stands, whole, and the page hears it is the one to say', async () => {
  const slate = open(at('plan', 0, 0), at('ship', 200, 0))
  change(slate, 'plan', { xPos: 300, yPos: 40 })
  await drawn(slate, { xPos: 800, yPos: 0 })
  assert.deepEqual([toSend(slate), slate.placed], [[], [{ id: 'plan', x: 800, y: 0 }]])
  // (across only: where the note is, is one thing)
  change(slate, 'ship', { yPos: 50 })
  await drawn(slate, { xPos: 900 }, { target: 'ship' })
  assert.deepEqual([toSend(slate), slate.placed.at(-1)], [[], { id: 'ship', x: 900, y: 50 }])
})
test('an agent moves a note nobody else moved, or this person moves it once more while that is drawn: nothing is told', async () => {
  const slate = open(at('plan', 0, 0), at('ship', 200, 0))
  await drawn(slate, { xPos: 800 })
  change(slate, 'ship', { xPos: 300 })
  await drawn(slate, null, { target: 'ship', meanwhile: () => { change(slate, 'ship', { xPos: 700 }); does(slate, { type: 'onNodesMove', data: { nodes: [{ id: 'ship', x: 700, y: 0 }] } }) } })
  assert.deepEqual([toSend(slate), slate.placed], [[['ship', ['options.xPos']]], []])
})

test('a version this page put back itself is drawn once the page knows that it did, as its person\'s own', async () => {
  const slate = open(note('plan'))
  const seen = []
  page.restore = async (one, { mine }) => { seen.push([mine(9), mine(8)]); return { notes: [], removed: [] } }
  let answer
  const asked = new Promise((done) => { answer = done }).then((said) => { ownVersion(slate, said.all); return said })
  expectOwnRuns(slate, asked, ({ revision }) => revision)
  run('p1', { kind: 'restore_version' })
  await new Promise((done) => { setTimeout(done, 20) })
  assert.deepEqual(seen, [], 'its run came before the answer: it waits')
  answer({ all: 9, revision: 5 })
  await until(() => seen.length === 1)
  assert.deepEqual(seen, [[true, false]])
})

test('an earlier version put back is read and drawn in its turn, never as a plan, and its person is told what was not kept', async () => {
  const slate = open(note('plan'))
  const patch = { changed: [{ id: 'plan' }] }
  page.restore = async (one, { reopen, offer }) => { assert.equal(one, slate); page.drawn.push(await reopen(7)); offer(patch); return { notes: ['plan'], removed: ['ship'] } }
  run('r1', { kind: 'add_nodes', notes: [note('before')] })
  run('r2', { kind: 'restore_version' })
  run('r3', { kind: 'add_nodes', notes: [note('after')] })
  await until(() => page.drawn.length === 3)
  assert.deepEqual(page.drawn.map((one) => one.asked ?? one.operations[0].notes[0].options.id), ['before', 7, 'after'])
  assert.deepEqual([slate.told, slate.removed], [[patch], ['ship']])
  // one there is nothing of to draw says nothing
  page.restore = async () => null
  run('r4', { kind: 'restore_version' })
  run('r5', { kind: 'add_nodes', notes: [note('last')] })
  await until(() => page.drawn.length === 4)
  assert.deepEqual([page.drawn.length, slate.told.length], [4, 1])
})

// An agent takes its own edit back: the run says what is stored again (`putBack`), and the page draws that, not the run's plan.
const undoes = async (putBack, operations, mine, now) => {
  const slate = open(at('plan', 0, 0, { text: 'By an agent' }), at('ship', 200, 0))
  const asked = []
  const ask = async (values) => { asked.push(...values); return { stored: [], now: now(values) } }
  slate.collab = { invoke: (pkgs) => pkgs.forEach(({ type, data }) => {
    page.drawn.push([type, data.id ?? data.nodeOptions.id])
    if (type === 'onNodeAdded') slate.notes = [...slate.notes, { options: data.nodeOptions, relationships: { associations: [] } }]
    else if (type !== 'onNodeToFront') { const { id, ...options } = data; change(slate, id, options) }
  }) }
  SlateOperationListener({ slate, revision: 1, ask, onRun: () => {} })
  change(slate, 'plan', mine)
  page.observer.added({ _id: 'undo', slateShareId: 'board', revision: 2, plan: { message: 'Undo', operations }, putBack })
  await until(() => page.drawn.length)
  await new Promise((done) => { setTimeout(done, 60) })
  return { slate, asked, plan: slate.notes.find((one) => one.options.id === 'plan').options }
}
const wordsBack = [{ kind: 'update_nodes', target: { ids: ['plan'] }, changes: { text: 'Before the agent' } }]
test('an agent undoes its edit of a note in which this person has just written: their words stay, and the rest of the undo is drawn', async () => {
  const putBack = { notes: [at('gone', 400, 0).options], lines: [], changed: [{ id: 'plan', options: { text: 'Before the agent' } }, { id: 'ship', options: { text: 'Ship' } }], relined: [], order: null }
  // (their words are not saved yet; the server holds what the undo put back)
  const { slate, plan } = await undoes(putBack, wordsBack, { text: 'By me' }, (values) => values.map(({ id, path }) => ({ id, path, value: '"Before the agent"' })))
  assert.equal(plan.text, 'By me')
  assert.deepEqual(slate.notes.map(({ options }) => [options.id, options.text]), [['plan', 'By me'], ['ship', 'Ship'], ['gone', 'gone']])
  assert.deepEqual(toSend(slate), [['plan', ['options.text']]], 'and they are still to save')
})
test('... with nothing else in the undo\'s plan, a note it put back is drawn all the same', async () => {
  const putBack = { notes: [at('gone', 400, 0).options], lines: [], changed: [{ id: 'plan', options: { text: 'Before the agent' } }], relined: [], order: null }
  const { slate } = await undoes(putBack, wordsBack, { text: 'By me' }, (values) => values.map(({ id, path }) => ({ id, path, value: '"Before the agent"' })))
  assert.deepEqual(slate.notes.map(({ options }) => [options.id, options.text]), [['plan', 'By me'], ['ship', 'ship'], ['gone', 'gone']])
})
test('... and where nobody changed anything, all of it is drawn as it was stored', async () => {
  const putBack = { notes: [], lines: [], changed: [{ id: 'plan', options: { text: 'Before the agent', width: 90, height: 6 } }], relined: [], order: null }
  const { slate, asked, plan } = await undoes(putBack, wordsBack, {}, () => [])
  assert.deepEqual([plan.text, plan.width, plan.height, asked, toSend(slate)], ['Before the agent', 90, 6, [], []])
})

// 2026-12-24: the kept notes were drawn among their own ghosts, in the same places: the page had them in another order than
// the store, and the lines between an infographic's steps lay under their card.
test('the ghosts of what a run adds are gone before it is drawn, on whoever\'s page; the others stay', async () => {
  const slate = open(note('plan'))
  slate.v2 = { nodes: { allNodes: [] } }
  const order = []
  const forget = showingGhosts(slate.v2, (ids) => order.push(['ghosts down', ...ids]))
  page.drawing = () => { order.push(['drawn']) }
  run('g1', { kind: 'add_nodes', ids: ['next'], notes: [note('next')] }, { kind: 'connect_nodes', ids: ['line'] }, { kind: 'update_nodes', target: { ids: ['plan'] } })
  await until(() => slate.saveBase.notes.has('next'))
  assert.deepEqual(order, [['ghosts down', 'next', 'line'], ['drawn']])
  run('g2', { kind: 'update_nodes', target: { ids: ['plan'] } })
  await until(() => order.length > 2)
  assert.deepEqual(order.slice(2), [['drawn']], 'a run that adds nothing takes none down')
  forget()
  run('g3', { kind: 'add_nodes', ids: ['last'], notes: [note('last')] })
  await until(() => slate.saveBase.notes.has('last'))
  assert.deepEqual(order.slice(3), [['drawn']], 'none up')
})

test('of a waiting suggestion, what is on the slate already has no ghost', () => {
  const add = (id, state = 'pending') => ({ id: `i-${id}`, kind: 'add', state, nodeId: id })
  const link = { id: 'i-l', kind: 'link', state: 'pending', association: { id: 'l' } }
  const actions = [{ actionId: 'one', items: [add('a'), add('b'), link, add('old', 'kept')] }, { actionId: 'two', items: [add('c'), { id: 'i-u', kind: 'update', state: 'pending', nodeId: 'a' }] }]
  assert.deepEqual([...waitingIds(actions)], ['a', 'b', 'l', 'c'])
  assert.equal(withoutLanded(actions, new Set()), actions)
  assert.deepEqual(withoutLanded(actions, new Set(['a', 'l', 'old'])).map(({ items }) => items.map(({ id }) => id)), [['i-b', 'i-old'], ['i-c', 'i-u']])
})
