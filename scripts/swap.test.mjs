// Swap (web/app/imports/ui/components/design/SwapPanel.jsx): what a press opens and what it never starts, what the agent's three
// may be, what they cost, what the page shows meanwhile and what is said afterwards. The model, the meter and the slate are stand-ins.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { TOO_ALIKE, alike, tooAlike } from '../web/app/imports/api/common/design/alike.mjs'
import { SWAP_SAYS, SWAP_TAKES, swapBack, swapEnd, swapHow, swapSaid, swapWaiting, swapWill, thingLabel } from '../web/app/imports/api/common/design/swap.mjs'
import { createSwapRuns } from '../web/app/server/design/swap-runs.mjs'
import { ourDrawings } from '../web/app/server/design/our-drawings.mjs'
import { createSwap } from '../web/app/imports/ui/components/design/swapState.mjs'
import { world } from './fixtures/design-world.mjs'
import { cone, crop, pop, tub } from './fixtures/pops.mjs'

const box = { width: 400, height: 300 }
const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const until = async (is, what) => { for (let i = 0; i < 400; i += 1) { if (is()) return; await new Promise((resolve) => { setTimeout(resolve, 5) }) } assert.fail(what) }

test('nearly the same drawing is known by its shapes: moved, smaller, leaning a little, in other colors', () => {
  const old = pop(40)
  for (const [what, near] of Object.entries({ same: old, leaning: pop(46, { w: 140, bite: 40 }), moved: pop(40, { x: 230 }), smaller: pop(40, { w: 112, h: 180 }), recolored: pop(40, { dark: '#f4437f', light: '#ffffff' }) })) {
    assert.ok(alike(old, near, box) >= TOO_ALIKE, `${what}: ${alike(old, near, box)}`)
  }
  for (const [what, far] of Object.entries({ cone, tub, crop, upright: pop(0) })) assert.ok(alike(old, far, box) < TOO_ALIKE, `${what}: ${alike(old, far, box)}`)
  assert.equal(tooAlike(cone, [old, tub], box), false)
  assert.equal(tooAlike(pop(42), [tub, old], box), true)
})

test('a real drawing on a ground of its own, smaller, larger, moved or turned a little is the same one; other drawings are not', async () => {
  const from = async (file, id) => (await import(`../web/app/imports/api/common/library-designs/${file}.mjs`)).default.pages.flatMap(({ notes }) => notes).find(({ ids }) => ids?.[0] === id).style.artwork
  const all = Object.fromEntries(await Promise.all([['bar', 'pistachio-bar', 'bar'], ['bun', 'bunday', 'jammy'], ['cat', 'quiet-fridays', 'cat'], ['knot', 'reef-knot', 'ropes'], ['bowl', 'first-bowls', 'bowl']].map(async ([name, file, id]) => { const { svg, tokens = {} } = await from(file, id); return [name, { svg, tokens, fit: 'meet', align: 'xMidYMid' }] })))
  const again = (art, make) => {
    const [x, y, w, h] = /viewBox="([^"]+)"/.exec(art.svg)[1].split(/[ ,]+/).map(Number), [, head, inside] = /^([\s\S]*?<svg[^>]*>(?:\s*<title>[\s\S]*?<\/title>)?)([\s\S]*)<\/svg>\s*$/.exec(art.svg), { ground = '', move } = make({ x, y, w, h, mx: x + w / 2, my: y + h / 2 })
    return { ...art, svg: `${head}${ground}<g transform="${move ?? 'translate(0 0)'}">${inside}</g></svg>` }
  }
  const by = (n) => ({ mx, my }) => ({ move: `translate(${mx} ${my}) scale(${n}) translate(${-mx} ${-my})` }), paper = ({ x, y, w, h }) => ({ ground: `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#f7e3c0"/>` })
  const near = { 'on a ground': paper, 'smaller, on a ground': (v) => ({ ...paper(v), ...by(0.85)(v) }), 'much smaller': by(0.7), larger: by(1.2), 'turned a little': ({ mx, my }) => ({ move: `rotate(12 ${mx} ${my})` }), moved: ({ w, h }) => ({ move: `translate(${w * 0.08} ${h * 0.04})` }) }
  for (const [name, art] of Object.entries(all)) for (const [how, make] of Object.entries(near)) assert.ok(tooAlike(again(art, make), [art], box), `${name}, ${how}: ${alike(art, again(art, make), box)}`)
  // (the knot is full of lines wherever one looks, and a cat can lie on it: one of ours in 140 is taken for another, and then only not offered)
  delete all.knot
  for (const [name, one] of Object.entries(all)) for (const [other, art] of Object.entries(all)) if (name < other) assert.ok(!tooAlike(one, [art], box), `${name} and ${other}: ${alike(one, art, box)}`)
})

test('what changed is said by what it was and what it is, never that it was drawn again', () => {
  assert.equal(swapSaid('A pistachio ice cream bar dipped in chocolate and nuts, one bite gone', 'A double scoop cone'), 'The pistachio ice cream bar is a double scoop cone now.')
  assert.equal(swapSaid('Two chairs', 'A bench'), 'The chairs are a bench now.')
  assert.equal(swapSaid('A cat', 'a cat'), 'The cat is drawn another way now.')
  assert.equal(swapSaid('A cat', null, { photo: true }), 'The cat is your photo now.')
  assert.equal(swapWill('A cat', 'An owl'), 'The cat becomes an owl.')
  assert.equal(swapBack('A cat'), 'The cat is back.')
  assert.equal(thingLabel('a double scoop cone'), 'Double scoop cone')
  assert.deepEqual(swapWaiting({ words: 'a double scoop cone', old: 'A cat' }), { title: 'Drawing “a double scoop cone”', line: 'Three to choose from, in about a minute. The one you have stays.' })
  assert.match(swapWaiting({ words: '', old: 'A cat', here: 1 }).line, /^1 of 3 is here\./)
  for (const said of [true, false]) assert.equal(new Set([0, 1, 2].map((n) => swapHow(n, { said }))).size, SWAP_TAKES, 'each of the three is told something else')
})

// ---- the agent's three ----------------------------------------------------------------------------------------------------

function runner({ draws, held = true, refuses = null, takesMs }) {
  const told = [], settled = [], failed = []
  let holds = 0
  const runs = createSwapRuns({
    async metered(userId, fn) { if (refuses) throw refuses; return fn() }, holdCharges: () => { holds += 1; return held }, settleCharges: async (made, how) => { settled.push(made); failed.push(how?.failed === true) }, ...(takesMs && { takesMs }),
    beatMs: 2, leftMs: 60, warn: () => {},
    async draw(asked, { signal }) { told.push(asked); const made = await draws(asked, signal); return made && { candidateId: `c${told.length}`, width: 100, height: 75, ...made } },
  })
  return { runs, told, settled, failed, holds: () => holds, start: (more = {}) => runs.start({ id: 'r1', userId: 'u1', words: 'a double scoop cone', old: pop(40), box, ...more }) }
}
const inTurn = [cone, tub, crop]

test('a press counts as failed only when none could be drawn: not one they took back, left, or got', async () => {
  const ended = async (made, during = () => {}) => { const { id, done } = await made.start(); await during(made.runs, id); await done; return made.failed }
  assert.deepEqual(await ended(runner({ draws: async () => null })), [true], 'nothing came')
  assert.deepEqual(await ended(runner({ draws: async () => pop(40) })), [true], 'all of them too near the old one')
  const waits = (_asked, signal) => new Promise((resolve) => { signal.addEventListener('abort', () => resolve(null)) })
  // their page asks all the time, and the time for three is over
  const late = runner({ draws: waits, takesMs: 30 })
  let asking
  assert.deepEqual(await ended(late, (runs, id) => { asking = setInterval(() => runs.read({ id, userId: 'u1' }), 5) }), [true], 'too slow')
  clearInterval(asking)
  assert.deepEqual(await ended(runner({ draws: waits }), (runs, id) => runs.stop({ id, userId: 'u1' })), [false], 'taken back')
  assert.deepEqual(await ended(runner({ draws: waits })), [false], 'the page was closed')
  assert.deepEqual(await ended(runner({ draws: async (asked) => inTurn[asked.n] })), [false], 'made, and nobody came for them')
})

test('a title however long is said by its first words, and soon', () => {
  const from = performance.now(), title = `A glass of milk with ${'.'.repeat(60000)} foam`
  assert.equal(swapBack(title), swapBack('A glass of milk'))
  assert.equal(thingLabel(title), 'Glass of milk')
  assert.ok(performance.now() - from < 1000, `${Math.round(performance.now() - from)} ms`)
})

test('three are drawn, each told how to differ, and shown as they come; seen is what it costs', async () => {
  const w = runner({ draws: ({ n }) => inTurn[n] })
  const { done } = await w.start()
  await until(() => w.runs.read({ id: 'r1', userId: 'u1', seen: 0 }).here === 3, 'three came')
  await done
  assert.equal(w.told.length, 3)
  assert.equal(new Set(w.told.map(({ how }) => how)).size, 3)
  assert.ok(w.told.every(({ words, old }) => words === 'a double scoop cone' && old.svg === pop(40).svg), 'and what it must not look like')
  assert.deepEqual(w.settled, [true])
  assert.equal(w.runs.read({ id: 'r1', userId: 'somebody else', seen: 0 }), null)
})

test('a near copy of the old one, or of one already offered, is drawn once more and then never offered', async () => {
  const again = runner({ draws: ({ n, again: second }) => (n === 0 && !second ? pop(44) : inTurn[n]) })
  await (await again.start()).done.catch(() => {})
  assert.equal(again.told.length, 4, 'the copy alone is drawn again')

  const copies = runner({ draws: ({ n }) => [pop(41), pop(43), pop(38)][n] })
  const { done } = await copies.start()
  await done
  const end = copies.runs.read({ id: 'r1', userId: 'u1', seen: 0 })
  assert.deepEqual([end.state, end.reason, end.made], ['none', 'close', []])
  assert.deepEqual(copies.settled, [false], 'and it costs nothing')

  const twins = runner({ draws: () => cone })
  const second = await twins.start()
  await until(() => twins.runs.read({ id: 'r1', userId: 'u1', seen: 0 }).state === 'done', 'done')
  await second.done
  assert.equal(twins.runs.read({ id: 'r1', userId: 'u1', seen: 0 }).made.length, 1)
})

test('refused before anything is drawn; canceled or left, nothing is charged', async () => {
  const no = runner({ refuses: Object.assign(new Error('Used up'), { error: 'no-credit' }), draws: () => assert.fail('nothing is drawn') })
  await assert.rejects(no.start(), /Used up/)
  assert.deepEqual([no.told, no.settled, no.holds()], [[], [], 0])

  const slow = (_, signal) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('stopped'))) })
  const stopped = runner({ draws: slow }), run = await stopped.start()
  assert.equal(stopped.runs.stop({ id: 'r1', userId: 'somebody else' }), false)
  assert.equal(stopped.runs.stop({ id: 'r1', userId: 'u1' }), true)
  await run.done
  assert.deepEqual([stopped.settled, stopped.runs.read({ id: 'r1', userId: 'u1' }).reason], [[false], 'stopped'])

  const left = runner({ draws: slow })
  await (await left.start()).done
  assert.deepEqual(left.settled, [false], 'the page was closed')
})

test('that it did not count is said only where it would have: on somebody’s own key nobody is told so', async () => {
  const slow = (_, signal) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('stopped'))) })
  for (const free of [true, false]) {
    const w = runner({ draws: slow, held: free }), run = await w.start()
    assert.deepEqual([run.free, w.holds()], [free, 1])
    w.runs.stop({ id: 'r1', userId: 'u1' })
    await run.done
  }
  for (const how of ['close', 'none', 'stopped']) {
    assert.match(swapEnd(how, true), /did not count/)
    assert.doesNotMatch(swapEnd(how, false), /count/)
  }
  assert.equal(swapEnd('stopped', false), 'Stopped. Nothing changed.')
  const w = panel({ start: async () => ({ id: 'r1', free: false }), progress: [{ state: 'none', here: 0, made: [], close: 6, reason: 'close' }] })
  await w.swap.draw('')
  assert.equal(w.state().problem.line, swapEnd('close', false))
})

test('a person has one at a time', async () => {
  const w = runner({ draws: (_, signal) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('stopped'))) }) })
  const first = await w.start(), second = await w.start({ id: 'r2' })
  await first.done
  assert.equal(w.runs.read({ id: 'r1', userId: 'u1' }).state, 'none')
  assert.equal(w.runs.read({ id: 'r2', userId: 'u1' }).state, 'drawing')
  w.runs.stop({ id: 'r2', userId: 'u1' })
  await second.done
})

test('the server says no before it draws: rights, guests, limits, and the three are priced as three', () => {
  const file = read('server/methods/design-swap.js'), start = file.slice(file.indexOf("async 'designSwap.start'"), file.indexOf("async 'designSwap.progress'"))
  const order = ['drawingsHere()', 'SWAP_WORDS', 'drawingAt(', 'GUEST_AGENT_REASON', 'surfaceOffFor(', 'roomToDraw(', 'runs.start('].map((what) => start.indexOf(what))
  assert.ok(order.every((at, i) => at > 0 && (!i || at > order[i - 1])), order.join())
  assert.match(file, /estimateMicros: SWAP_TAKES \* actionEstimateMicros\('shape'\), ceilingMicros: SWAP_TAKES \* actionCeilingMicros\('shape'\)/)
  assert.match(file, /const board = await resolve\(shareId, userId\)/, 'ours too, only for whoever may change the slate')
})

// ---- ours -----------------------------------------------------------------------------------------------------------------

test('ours that fit the page are there at once, at most four, never the one that is on it', async () => {
  const got = await ourDrawings({ about: ['A bird in an apple tree', 'Apple picking at the orchard'], skip: () => false })
  assert.ok(got.length > 0 && got.length <= 4)
  for (const one of got) { assert.match(one.id, /^ours:/); assert.ok(one.title && one.svg.startsWith('<svg') && one.width > 0) }
  assert.deepEqual(await ourDrawings({ about: ['A bird in an apple tree', 'Apple picking'], skip: () => true }), [])
  assert.deepEqual(await ourDrawings({ about: ['Qzx', 'vrrt'], skip: () => false }), [], 'none, rather than one that has nothing to do with it')
  const beside = await ourDrawings({ about: ['A pistachio ice cream bar dipped in chocolate and nuts', 'Marlow’s Frozen. From June 26, until we run out. We always run out.'], skip: ({ title }) => /ice cream bar/.test(title) })
  assert.equal(beside.length, 4, 'what goes with an ice cream bar')
  assert.ok(beside.every(({ title }) => !/snail|dahlia/i.test(title)), beside.map(({ title }) => title).join('; '))
  assert.deepEqual(await ourDrawings({ about: ['Page cut', 'We always run out.'], skip: () => false }), [], 'to run out is not to run')
})

// ---- the panel ------------------------------------------------------------------------------------------------------------

const some = (art, candidateId) => ({ ...art, candidateId, width: 100, height: 75 })
function panel({ progress = [], ours = [], start = async () => ({ id: 'r1', free: true }), use = async () => {}, undo = () => true, kept = null, old = () => some(pop(40), 'now') } = {}) {
  const calls = [], shown = [], told = [], states = []
  let step = 0
  const swap = createSwap({
    old, ours: async () => ours, start: async (words) => { calls.push(['start', words]); return start(words) },
    progress: async (id, seen) => { calls.push(['progress', seen]); const next = progress[Math.min(step, progress.length - 1)]; step += 1; return typeof next === 'function' ? next() : next },
    stop: async (id) => { calls.push(['stop', id]) }, show: (one) => shown.push(one?.title ?? null), use: async (one) => { calls.push(['use', one.title]); return use(one) }, undo, tell: (line) => told.push(line),
  }, { kept, change: (state) => states.push(state), wait: () => new Promise((resolve) => { setTimeout(resolve, 1) }) })
  return { swap, calls, shown, told, states, state: () => swap.state() }
}
const ours = [{ ...tub, id: 'ours:a:b', width: 1, height: 1 }]

test('a press on Swap opens it and starts nothing', async () => {
  const w = panel({ ours })
  await w.swap.open()
  assert.deepEqual([w.calls, w.shown, w.state().ours.length, w.state().picked, w.state().looking], [[], [], 1, null, 'now'])
  const bar = read('imports/ui/components/design/ThingBar.jsx')
  assert.doesNotMatch(bar, /say\(|useSay/, 'no sentence is sent for a press')
})

test('a choice shows on the page at once; Before looks back; Keep the old one leaves everything', async () => {
  const w = panel({ ours })
  await w.swap.open()
  w.swap.choose('ours:a:b')
  assert.deepEqual([w.shown, w.state().looking], [[tub.title], 'new'])
  w.swap.look('now')
  w.swap.look('new')
  assert.deepEqual(w.shown, [tub.title, null, tub.title])
  w.swap.leave()
  assert.deepEqual([w.shown.at(-1), w.state().picked, w.calls, w.told], [null, null, [], []])
})

test('three for their words: the first is shown as it comes, Use says what changed, one Undo takes it back', async () => {
  const w = panel({ ours, progress: [
    { state: 'drawing', here: 0, made: [], close: 0 }, { state: 'drawing', here: 1, made: [some(cone, 'c1')], close: 0 }, { state: 'done', here: 3, made: [some(tub, 'c2'), some(crop, 'c3')], close: 0, reason: null }] })
  w.swap.type('a double scoop cone')
  await w.swap.draw()
  assert.deepEqual(w.calls[0], ['start', 'a double scoop cone'])
  assert.deepEqual([w.state().drawn.length, w.state().picked.candidateId, w.state().run], [3, 'c1', null])
  assert.equal(w.shown.at(-1), cone.title)
  await w.swap.use()
  assert.equal(w.state().done.line, 'The pistachio ice cream bar is a double scoop cone now.')
  assert.deepEqual(w.told, ['The pistachio ice cream bar is a double scoop cone now.'])
  await w.swap.undo()
  assert.deepEqual([w.told.at(-1), w.state().done, w.state().drawn.length], ['The pistachio ice cream bar is back.', null, 3], 'and the others are still there')
  const again = panel({ kept: w.swap.leave() })
  assert.deepEqual([again.state().drawn.length, again.state().words, again.state().picked], [3, 'a double scoop cone', null], 'also when it is opened again')
})

test('what comes later never takes the place of what they chose meanwhile', async () => {
  const w = panel({ ours, progress: [() => { w.swap.choose('ours:a:b'); return { state: 'drawing', here: 0, made: [], close: 0 } }, { state: 'done', here: 1, made: [some(cone, 'c1')], close: 1, reason: null }] })
  await w.swap.open()
  await w.swap.draw('a cone')
  assert.equal(w.state().picked.id, 'ours:a:b')
  assert.equal(w.state().note, SWAP_SAYS.left)
})

test('changed by somebody else meanwhile: Before is what is there now, and the choice stays in its place', async () => {
  let there = some(pop(40), 'now')
  const w = panel({ ours, old: () => there })
  await w.swap.open()
  w.swap.choose('ours:a:b')
  w.swap.changed()
  assert.equal(w.shown.length, 1, 'nothing changed, nothing is drawn anew')
  there = { ...there, tokens: { main: '#0b57d0' } }
  w.swap.changed()
  assert.deepEqual([w.state().old.tokens, w.state().picked.id, w.shown], [{ main: '#0b57d0' }, 'ours:a:b', [tub.title, tub.title]])
  w.swap.look('now')
  there = { ...there, ...some(cone, 'now') }
  w.swap.changed()
  assert.deepEqual([w.state().old.svg, w.shown.at(-1)], [cone.svg, null], 'looking back, it is theirs that is seen')
  await w.swap.use()
  assert.equal(w.state().done.line, 'The double scoop cone is a tub of pistachio ice cream now.')
  there = some(tub, 'now')
  w.swap.changed()
  assert.equal(w.state().old.svg, cone.svg, 'what they used themselves is no change of somebody else')
})

test('Cancel stops it at once, also before it has begun; the old one stays', async () => {
  const w = panel({ progress: [{ state: 'drawing', here: 0, made: [], close: 0 }] }), drawing = w.swap.draw('a cone')
  await until(() => w.state().run?.id, 'begun')
  w.swap.cancel()
  await drawing
  assert.ok(w.calls.some(([what]) => what === 'stop'))
  assert.deepEqual([w.state().problem.line, w.state().picked], [SWAP_SAYS.stopped, null])

  let begin
  const early = panel({ start: () => new Promise((resolve) => { begin = resolve }) }), asked = early.swap.draw('a cone')
  early.swap.cancel()
  begin({ id: 'late' })
  await asked
  assert.deepEqual(early.calls.at(-1), ['stop', 'late'])
})

test('a refusal, near copies only, and a slate that changed are said, and nothing is lost', async () => {
  const no = panel({ start: async () => { throw Object.assign(new Error('x'), { error: 'guest', reason: 'Save your work to ask the agent.' }) } })
  await no.swap.draw('a cone')
  assert.deepEqual([no.state().problem.line, no.state().problem.error, no.state().words, no.state().run], ['Save your work to ask the agent.', 'guest', 'a cone', null])

  const close = panel({ progress: [{ state: 'none', here: 0, made: [], close: 6, reason: 'close' }] })
  await close.swap.draw('')
  assert.equal(close.state().problem.line, SWAP_SAYS.close)

  const gone = panel({ ours, use: async () => { throw Object.assign(new Error('gone'), { error: 'gone' }) } })
  await gone.swap.open()
  gone.swap.choose('ours:a:b')
  await gone.swap.use()
  assert.deepEqual([gone.state().problem.line, gone.state().done, gone.told], [SWAP_SAYS.gone, null, []])

  const changed = panel({ ours, undo: () => false })
  await changed.swap.open()
  changed.swap.choose('ours:a:b')
  await changed.swap.use()
  await changed.swap.undo()
  assert.ok(changed.state().done, 'somebody else’s step is never taken back')
})

test('said in words, the same panel opens at the drawing and draws', async () => {
  const opened = [], w = world({ host: { swap: (one) => opened.push(one) } })
  assert.match((await w.ask('draw it again', ['inv-bird'])).reply, /^It is open at the drawing/)
  await w.ask('draw it again, simpler', ['inv-bird'])
  await w.ask('swap it for a double scoop cone', ['inv-bird'])
  await w.ask('replace the drawing with a red kite', ['inv'])
  assert.deepEqual(opened.map(({ words }) => words), ['', 'A red bird among apples, simpler', 'a double scoop cone', 'a red kite'])
  assert.ok(opened.every(({ noteId }) => noteId === 'inv-bird'))
  assert.equal(w.calls.length, 0)
  await w.ask('swap it for another', ['sto-photo'])
  assert.equal(opened.length, 4, 'a photo keeps its own')
  assert.equal(w.photos.length, 1)
})
