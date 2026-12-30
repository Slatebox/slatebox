// Notes the canvas grows to fit their words are stored at the size the canvas draws them (settled-sizes.mjs): who
// writes the settled sizes back, how often, and what the save sends. The engine side (events.onNotesSettled) is
// slateboxjs tests/unit/notes-settled.test.ts; the browser proof is scripts/settled-sizes.spec.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { SETTLE_QUIET_MS, SETTLE_RETRIES, createSettledWriter, fontsSettled, maySettle, settleIntoBase } from '../web/app/imports/api/common/settled-sizes.mjs'
import { saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const EDITOR = Object.freeze({ isEditable: true, isReadOnly: false, isCommentOnly: false })

test('who writes: only a page whose person may edit the slate here and now', () => {
  assert.equal(maySettle({ access: EDITOR, engine: { isReadOnly: () => false, isCommentOnly: () => false } }), true)
  assert.equal(maySettle({ access: EDITOR }), true)
  // a view-only viewer, a commenter, a guest without edit rights (nothing granted), an embed
  assert.equal(maySettle({ access: { isEditable: false, isReadOnly: true, isCommentOnly: false } }), false)
  assert.equal(maySettle({ access: { isEditable: false, isReadOnly: false, isCommentOnly: true } }), false)
  assert.equal(maySettle({ access: { isEditable: false, isReadOnly: false, isCommentOnly: false } }), false)
  assert.equal(maySettle({}), false)
  assert.equal(maySettle({ access: EDITOR, embed: true }), false)
  // a page that holds edit rights but is made view-only or comment-only on top (a signed-out guest on a workshop, a
  // workshop that is not editable: Canvas.jsx sets isReadOnly without taking isEditable away)
  assert.equal(maySettle({ access: { ...EDITOR, isReadOnly: true } }), false)
  assert.equal(maySettle({ access: { ...EDITOR, isCommentOnly: true } }), false)
  // an editor whose canvas is view-only now (a phone in view mode, a relay that lets this socket only read)
  assert.equal(maySettle({ access: EDITOR, engine: { isReadOnly: () => true } }), false)
  assert.equal(maySettle({ access: EDITOR, engine: { isCommentOnly: () => true } }), false)
})

// A slate as stored (the notes short), and a page that drew it: the canvas grew two notes to fit their words.
const stored = () => ({
  options: { name: 'Settled' },
  nodes: [
    { options: { id: 'a', text: 'A long line of words', width: 90, height: 40 }, relationships: { associations: [] } },
    { options: { id: 'b', text: 'Fits', width: 90, height: 60 }, relationships: { associations: [] } },
    { options: { id: 'c', text: 'Another long line of words', width: 120, height: 30 }, relationships: { associations: [] } },
  ],
})

function page({ grownBeforeBase = false } = {}) {
  const exported = stored()
  const grow = () => {
    exported.nodes[0].options.height = 74
    exported.nodes[2].options.height = 90
  }
  if (grownBeforeBase) grow()
  const slate = {
    saveBase: saveBaseOf(JSON.parse(JSON.stringify(exported))),
    v2: { nodes: { one: (id) => exported.nodes.find((n) => n.options.id === id) ?? null } },
  }
  if (!grownBeforeBase) grow()
  return { slate, exported }
}

function clock() {
  let now = 0
  let seq = 0
  const timers = new Map()
  return {
    setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { at: now + ms, fn }); return id },
    clearTimer: (id) => timers.delete(id),
    pending: () => timers.size,
    async advance(ms) {
      const until = now + ms
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= until).sort((x, y) => x[1].at - y[1].at)[0]
        if (!due) break
        timers.delete(due[0])
        now = due[1].at
        await due[1].fn()
        await new Promise((resolve) => setImmediate(resolve))
      }
      now = until
    },
  }
}

const told = [
  { id: 'a', width: 90, height: 74, before: { width: 90, height: 40 } },
  { id: 'c', width: 120, height: 90, before: { width: 120, height: 30 } },
]

for (const grownBeforeBase of [false, true]) {
  test(`how often: a load's notes, told in slices, are saved once, and the save sends the settled sizes (grown ${grownBeforeBase ? 'before' : 'after'} the page took its save base)`, async () => {
    const { slate, exported } = page({ grownBeforeBase })
    const t = clock()
    const patches = []
    const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, setTimer: t.setTimer, clearTimer: t.clearTimer,
      save: async () => { patches.push(savePatch(slate.saveBase, exported)); slate.saveBase = saveBaseOf(JSON.parse(JSON.stringify(exported))) } })
    // the engine draws a slate in slices: one note told now, the other a moment later
    writer.onNotesSettled([told[0]])
    await t.advance(SETTLE_QUIET_MS - 100)
    writer.onNotesSettled([told[1]])
    await t.advance(SETTLE_QUIET_MS - 100)
    assert.equal(patches.length, 0, 'nothing is saved while notes are still being told')
    await t.advance(200)
    assert.equal(writer.saves(), 1)
    assert.equal(patches.length, 1)
    const patch = patches[0]
    assert.deepEqual(patch.changed.map(({ id, paths, note }) => [id, paths, note.options.height]), [['a', ['options.height'], 74], ['c', ['options.height'], 90]])
    assert.deepEqual([patch.added, patch.removed, patch.order, patch.options], [[], [], null, {}])
    // and nothing more after it: no timer left, no second save
    await t.advance(SETTLE_QUIET_MS * 5)
    assert.equal(writer.saves(), 1)
    assert.equal(t.pending(), 0)
  })
}

// The person's own changes on this slate (ownChange.mjs onOwnChange), as the canvas hands them to the writer.
function ownChanges() {
  const heard = new Set()
  return { listen: (fn) => { heard.add(fn); return () => heard.delete(fn) }, change: () => { for (const fn of heard) fn() }, count: () => heard.size }
}

for (const who of ['its owner', 'a guest with an edit link']) {
  test(`only after a change of their own: ${who} who only opens the slate writes nothing; their first change writes the settled sizes once`, async () => {
    const { slate, exported } = page()
    const t = clock()
    const own = ownChanges()
    const patches = []
    // both may edit here (maySettle): the page's canWrite is true for either
    const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, ownChanges: own.listen, setTimer: t.setTimer, clearTimer: t.clearTimer,
      save: async () => { patches.push(savePatch(slate.saveBase, exported)); slate.saveBase = saveBaseOf(JSON.parse(JSON.stringify(exported))) } })
    // opened, drawn, looked at (zoom, Present and 3D are not changes): told, nothing written
    writer.onNotesSettled(told)
    await t.advance(SETTLE_QUIET_MS * 10)
    assert.equal(writer.saves(), 0, 'an open alone writes nothing')
    assert.equal(patches.length, 0)
    assert.equal(t.pending(), 0, 'nothing waits on a timer')
    // their first change here: what was told is written, once
    own.change()
    await t.advance(SETTLE_QUIET_MS + 10)
    assert.equal(writer.saves(), 1)
    assert.deepEqual(patches[0].changed.map(({ id, note }) => [id, note.options.height]), [['a', 74], ['c', 90]])
    // later changes and notes told after the first are written as before
    own.change()
    await t.advance(SETTLE_QUIET_MS * 5)
    assert.equal(writer.saves(), 1, 'a second change with nothing told writes nothing more')
    exported.nodes[1].options.height = 80
    writer.onNotesSettled([{ id: 'b', width: 90, height: 80, before: { width: 90, height: 60 } }])
    await t.advance(SETTLE_QUIET_MS + 10)
    assert.equal(writer.saves(), 2)
    writer.dispose()
    assert.equal(own.count(), 0, 'dispose stops listening')
  })
}

test('only after a change of their own: no save of the page sends a held size (the leave save as it closes reads the same base)', async () => {
  const { slate, exported } = page()
  const t = clock()
  const own = ownChanges()
  const patches = []
  const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, ownChanges: own.listen, setTimer: t.setTimer, clearTimer: t.clearTimer,
    save: async () => { patches.push(savePatch(slate.saveBase, exported)); slate.saveBase = saveBaseOf(JSON.parse(JSON.stringify(exported))) } })
  writer.onNotesSettled(told)
  await t.advance(SETTLE_QUIET_MS * 3)
  // what any save would send now (the leave save, a retry of an unsaved change): nothing
  const leaving = savePatch(slate.saveBase, exported)
  assert.deepEqual([leaving.changed, leaving.added, leaving.removed], [[], [], []], 'a page that only opened sends nothing as it closes')
  // the page closes: nothing waits, nothing is saved
  writer.dispose()
  assert.equal(t.pending(), 0)
  assert.equal(patches.length, 0)
  // the same page, had its person changed something first: the held sizes are sent then
  const again = page()
  const own2 = ownChanges()
  const sent = []
  const w2 = createSettledWriter({ slate: () => again.slate, canWrite: () => true, ownChanges: own2.listen, setTimer: t.setTimer, clearTimer: t.clearTimer,
    save: async () => { sent.push(savePatch(again.slate.saveBase, again.exported)) } })
  w2.onNotesSettled(told)
  own2.change()
  await t.advance(SETTLE_QUIET_MS + 10)
  assert.deepEqual(sent[0].changed.map(({ id, note }) => [id, note.options.height]), [['a', 74], ['c', 90]])
})

const AWAY = 5000
test('only in the room: a page out of its live room writes nothing, even after a change of its own; back in it, the held sizes go', async () => {
  const { slate, exported } = page()
  const t = clock()
  const own = ownChanges()
  let joined = false
  const patches = []
  const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, ownChanges: own.listen, inRoom: async () => joined, awayMs: AWAY,
    setTimer: t.setTimer, clearTimer: t.clearTimer,
    save: async () => { patches.push(savePatch(slate.saveBase, exported)); slate.saveBase = saveBaseOf(JSON.parse(JSON.stringify(exported))) } })
  writer.onNotesSettled(told)
  own.change()
  await t.advance(SETTLE_QUIET_MS + AWAY * 4)
  assert.equal(patches.length, 0, 'out of the room: nothing is written')
  assert.ok(t.pending() > 0, 'it looks again later')
  joined = true
  await t.advance(AWAY + 10)
  assert.equal(patches.length, 1)
  assert.deepEqual(patches[0].changed.map(({ id, note }) => [id, note.options.height]), [['a', 74], ['c', 90]])
  writer.dispose()
})

test('only in the room: a size a teammate stored while this page was away wins; the page\'s next save of another note leaves it alone', async () => {
  const { slate, exported } = page()
  const t = clock()
  const own = ownChanges()
  let joined = false
  const patches = []
  const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, ownChanges: own.listen, inRoom: async () => joined, awayMs: AWAY,
    setTimer: t.setTimer, clearTimer: t.clearTimer,
    save: async () => { patches.push(savePatch(slate.saveBase, exported)); slate.saveBase = saveBaseOf(JSON.parse(JSON.stringify(exported))) } })
  writer.onNotesSettled(told)
  await t.advance(SETTLE_QUIET_MS * 2)
  // away; a teammate sets note a to 200 (stored); back in the room, the page draws it
  exported.nodes[0].options.height = 200
  joined = true
  // this person moves ANOTHER note: their save sends the move and nothing of note a
  exported.nodes[1].options.x = 40
  const own_save = savePatch(slate.saveBase, exported)
  assert.deepEqual(own_save.changed.filter(({ id }) => id === 'a').map(({ note }) => note.options.height), [200], '(the page shows the teammate\'s 200; any save of it says 200)')
  own.change()
  await t.advance(SETTLE_QUIET_MS + 10)
  assert.equal(patches.length, 1)
  const sent = Object.fromEntries(patches[0].changed.map(({ id, note }) => [id, note.options.height]))
  assert.notEqual(sent.a, 74, 'the held 74 never goes over the teammate\'s 200')
  assert.equal(sent.c, 90, 'the other held size goes')
  writer.dispose()
})

for (const away of [false, true]) {
  test(`only in the room: a size this person gave a held note, not saved yet, is still sent by their own save after the writer looks (${away ? 'their save did not get through while away from the room' : 'in the moment before their save goes'})`, async () => {
    const { slate, exported } = page()
    const t = clock()
    const own = ownChanges()
    let joined = !away
    const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, ownChanges: own.listen, inRoom: async () => joined, awayMs: AWAY,
      setTimer: t.setTimer, clearTimer: t.clearTimer, save: async () => {} })
    writer.onNotesSettled(told)
    // they size note a to 150; their save has not gone yet (out of the room, or the moment before it goes)
    exported.nodes[0].options.height = 150
    own.change()
    await t.advance(SETTLE_QUIET_MS + 10)
    if (away) {
      await t.advance(AWAY * 2)
      joined = true
      await t.advance(AWAY + 10)
    }
    const theirs = savePatch(slate.saveBase, exported)
    assert.deepEqual(theirs.changed.filter(({ id }) => id === 'a').map(({ note }) => note.options.height), [150], 'their save still sends their 150')
    writer.dispose()
  })
}

test('onOwnChange: hears the changes of this slate only, and stops when told', async () => {
  const had = globalThis.window
  globalThis.window = new EventTarget()
  try {
    const { markOwnChange, onOwnChange } = await import('../web/app/imports/ui/common/ownChange.mjs')
    let heard = 0
    const stop = onOwnChange('s1', () => { heard++ })
    markOwnChange('s2')
    markOwnChange('s1')
    assert.equal(heard, 1)
    stop()
    markOwnChange('s1')
    assert.equal(heard, 1)
  } finally {
    globalThis.window = had
  }
})

test('only after a change of their own: a page that may not write drops what it was told, a change later writes nothing', async () => {
  const { slate } = page()
  const t = clock()
  const own = ownChanges()
  let saves = 0
  const writer = createSettledWriter({ slate: () => slate, canWrite: () => false, ownChanges: own.listen, setTimer: t.setTimer, clearTimer: t.clearTimer, save: async () => { saves++ } })
  writer.onNotesSettled(told)
  own.change()
  await t.advance(SETTLE_QUIET_MS * 5)
  assert.equal(saves, 0)
})

test('who writes, on the page: a page that may not edit keeps nothing and saves nothing, and one that loses edit rights before the quiet spell ends saves nothing', async () => {
  const { slate } = page()
  const t = clock()
  let saves = 0
  const viewer = createSettledWriter({ slate: () => slate, canWrite: () => false, setTimer: t.setTimer, clearTimer: t.clearTimer, save: async () => { saves++ } })
  viewer.onNotesSettled(told)
  assert.equal(t.pending(), 0, 'a view-only page keeps no timer')
  await t.advance(SETTLE_QUIET_MS * 5)
  assert.equal(saves, 0)

  let may = true
  const losing = createSettledWriter({ slate: () => slate, canWrite: () => may, setTimer: t.setTimer, clearTimer: t.clearTimer, save: async () => { saves++ } })
  losing.onNotesSettled(told)
  may = false
  await t.advance(SETTLE_QUIET_MS * 5)
  assert.equal(saves, 0)
})

test('not written: a note the page\'s save base does not hold (a teammate\'s new note) is looked for a few times, then dropped', async () => {
  const { slate } = page()
  const t = clock()
  let saves = 0
  const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, setTimer: t.setTimer, clearTimer: t.clearTimer, save: async () => { saves++ } })
  // drawn from the room: the teammate's own save stores it
  let looks = 0
  slate.v2.nodes.one = (id) => (id === 'theirs' ? (looks++, { options: { width: 90, height: 74 } }) : null)
  writer.onNotesSettled([{ id: 'theirs', width: 90, height: 74, before: { width: 90, height: 20 } }])
  await t.advance(SETTLE_QUIET_MS * (SETTLE_RETRIES + 3))
  assert.equal(saves, 0)
  assert.equal(looks, 1 + SETTLE_RETRIES, 'looked for once, then once per retry')
  assert.equal(t.pending(), 0, 'dropped after the retries')
})

test('an agent\'s run: its notes join the save base once drawn, and their settled sizes are saved then', async () => {
  const { slate, exported } = page()
  const t = clock()
  const patches = []
  const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, setTimer: t.setTimer, clearTimer: t.clearTimer,
    save: async () => { patches.push(savePatch(slate.saveBase, exported)) } })
  // the run's note, stored by the server at 30 tall, drawn here grown to 74 before the listener folds it into the base
  exported.nodes.push({ options: { id: 'run', text: 'The agent wrote a long note', width: 90, height: 74 }, relationships: { associations: [] } })
  slate.saveBase = saveBaseOf(JSON.parse(JSON.stringify(stored())))
  writer.onNotesSettled([{ id: 'run', width: 90, height: 74, before: { width: 90, height: 30 } }])
  await t.advance(SETTLE_QUIET_MS)
  assert.equal(patches.length, 0, 'not in the base yet: looked for again')
  // SlateOperationListener folds the drawn run into the base (foldIntoBase): at its grown size
  slate.saveBase.notes.set('run', saveBaseOf({ nodes: [exported.nodes[3]] }).notes.get('run'))
  slate.saveBase.order.push('run')
  await t.advance(SETTLE_QUIET_MS)
  assert.equal(patches.length, 1)
  assert.deepEqual(patches[0].changed.filter((c) => c.id === 'run').map((c) => [c.paths, c.note.options.height]), [[['options.height'], 74]])
})

test('a save under way: a later batch waits for it and is its own save; dispose stops what is waiting', async () => {
  const { slate } = page()
  const t = clock()
  let release
  let saves = 0
  const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, setTimer: t.setTimer, clearTimer: t.clearTimer,
    save: () => { saves++; return new Promise((resolve) => { release = resolve }) } })
  writer.onNotesSettled([told[0]])
  const first = t.advance(SETTLE_QUIET_MS)
  await new Promise((resolve) => setImmediate(resolve))
  writer.onNotesSettled([told[1]])
  release()
  await first
  await t.advance(SETTLE_QUIET_MS)
  release?.()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(saves, 2)

  const later = createSettledWriter({ slate: () => slate, canWrite: () => true, setTimer: t.setTimer, clearTimer: t.clearTimer, save: async () => { saves++ } })
  later.onNotesSettled(told)
  later.dispose()
  assert.equal(t.pending(), 0)
  await t.advance(SETTLE_QUIET_MS * 3)
  assert.equal(saves, 2)
})

test('how often, with fonts: notes fitted again once their web font loads join the same save', async () => {
  const { slate, exported } = page()
  const t = clock()
  let fontsLoaded
  const patches = []
  const writer = createSettledWriter({ slate: () => slate, canWrite: () => true, setTimer: t.setTimer, clearTimer: t.clearTimer,
    ready: () => new Promise((resolve) => { fontsLoaded = resolve }),
    save: async () => { patches.push(savePatch(slate.saveBase, exported)) } })
  writer.onNotesSettled([told[0]])
  const waiting = t.advance(SETTLE_QUIET_MS)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(patches.length, 0, 'the save waits for the fonts')
  // the face arrives: the engine fits note c again and tells it while the save waits
  writer.onNotesSettled([told[1]])
  fontsLoaded()
  await waiting
  await t.advance(SETTLE_QUIET_MS * 5)
  assert.equal(patches.length, 1)
  assert.deepEqual(patches[0].changed.map((c) => c.id), ['a', 'c'])
  assert.equal(t.pending(), 0)
})

test('fontsSettled: waits for every face still loading and the frames after; never past its cap', async (t) => {
  // on a clock of its own: its pause and its cap are over when the test says so, however busy the machine is
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const after = async (ms) => { t.mock.timers.tick(ms); for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve)) }
  const order = []
  let finish
  const fonts = { status: 'loading', ready: new Promise((resolve) => { finish = resolve }) }
  const frame = (fn) => setImmediate(() => { order.push('frame'); fn() })
  const done = fontsSettled({ doc: { fonts }, frame, pauseMs: 20, capMs: 1000 }).then(() => order.push('settled'))
  await after(900)
  assert.deepEqual(order, ['frame'], 'still loading: it waits')
  fonts.status = 'loaded'
  finish()
  await after(0)
  assert.deepEqual(order, ['frame', 'frame', 'frame'])
  await after(19)
  assert.equal(order.at(-1), 'frame', 'the short pause')
  await after(1)
  await done
  assert.deepEqual(order, ['frame', 'frame', 'frame', 'settled'])
  // a face that never finishes: the cap
  const stuck = { status: 'loading', ready: new Promise(() => {}) }
  let capped = false
  fontsSettled({ doc: { fonts: stuck }, frame: (fn) => setImmediate(fn), capMs: 30 }).then(() => { capped = true })
  await after(29)
  assert.equal(capped, false)
  await after(1)
  assert.equal(capped, true)
  // no fonts at all (a test page, an old browser): at once
  await fontsSettled({ doc: {} })
})

test('settleIntoBase: the base is pointed at what the server holds only where it holds the grown size', () => {
  const base = saveBaseOf({ nodes: [{ options: { id: 'x', width: 90, height: 74 } }, { options: { id: 'y', width: 90, height: 40 } }, { options: { id: 'z', width: 90, height: 74 } }] })
  const live = (id) => ({ x: { width: 90, height: 74 }, y: { width: 90, height: 74 }, z: { width: 90, height: 74 } })[id] ?? null
  const out = settleIntoBase(base, [{ id: 'x', before: { width: 90, height: 40 } }, { id: 'y', before: { width: 90, height: 40 } },
    { id: 'gone', before: { width: 1, height: 1 } }, { id: 'z', before: { width: 90, height: 74 } }], live)
  // z: the server holds what the canvas draws (nothing to send)
  assert.deepEqual(out, { ready: ['x', 'y'], waiting: [] })
  assert.equal(base.notes.get('z')['options.height'], '74')
  assert.equal(base.notes.get('x')['options.height'], '40')
  assert.equal(base.notes.get('x')['options.width'], '90', 'a width the canvas did not change is left alone')
  assert.equal(base.notes.get('y')['options.height'], '40')
})

test('the canvas wires it: the engine tells the writer, the save is the page\'s own (not an edit, not sent to the room), torn down with the slate', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /onNotesSettled: \(notes\) => settled\.onNotesSettled\(notes\)/)
  assert.match(canvas, /canWrite: \(\) => !offline && maySettle\(\{ access: accessLevel\.current, engine: slate\.current\?\.v2, embed: Boolean\(asEmbed \|\| slateBase\.options\?\.isEmbedded\) \}\)/)
  const save = canvas.slice(canvas.indexOf('const settled = createSettledWriter('), canvas.indexOf('settledWriter.current = settled'))
  assert.match(save, /saveSlateLite\(\{ projectKey: projectKeyRef\.current, routeKey: id, type: null, slate: slate\.current,/)
  assert.match(save, /ready: \(\) => fontsSettled\(\),/)
  assert.match(save, /ownChanges: \(heard\) => onOwnChange\(id, heard\),/)
  assert.match(save, /inRoom: \(\) => roomJoined\(slate\.current\?\.collab \?\? slate\.current\?\.v2\?\.collab\),/)
  assert.doesNotMatch(save, /hasLocalEdit|keepProof|broadcast|collab\.|\.send\(|markGuestEdit|markJoinerEdit|markOwnChange/)
  assert.match(canvas, /settledWriter\.current\?\.dispose\(\)\n\s+settledWriter\.current = null\n\s+\/\/ always nullify and destroy collab/)
})
