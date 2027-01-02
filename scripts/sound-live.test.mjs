// Music and effects with the real presenter and the real 3D stage, in Chromium: when each landing is heard against when
// the stage is there, presses in the middle of a move, what a move costs with sound on, and what is left after closing.
// It needs a graphics chip, as present-lift-*.test.mjs do. SOUND_FACTS=<file>: what was measured, as JSON.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { browserSkip } from './lib/test-skips.mjs'
import { BIG, FIXTURES } from './lift-fixtures.mjs'
import { bundlePage, missing } from './lib/sound-bundle.mjs'
import { strokeAt } from './lib/sound-measures.mjs'

const skip = browserSkip(missing), facts = {}
// a scene has a time and a way of its own only where the stage knows one (`glide`); until then there is nothing to hear
const timed = readFileSync(new URL('../web/app/imports/ui/components/presentations/liftStage.mjs', import.meta.url), 'utf8').includes('glide')
let made = null, browser = null, fast = null
const ARGS = ['--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
before(async () => {
  if (skip) return
  const { chromium } = createRequire(import.meta.url)('playwright')
  made = bundlePage({ face: false })
  browser = await chromium.launch({ args: ARGS })
  fast = await chromium.launch({ args: [...ARGS, '--disable-frame-rate-limit', '--disable-gpu-vsync'] })
}, { timeout: 120000 })
after(async () => { await browser?.close(); await fast?.close(); if (process.env.SOUND_FACTS) writeFileSync(process.env.SOUND_FACTS, JSON.stringify(facts, null, 1)) })
async function open(from = browser) {
  const tab = await (await from.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
  const errors = []
  tab.on('pageerror', (error) => errors.push(error.message))
  // an address of its own, answered here: a sound worklet is not loaded from a file
  await tab.route('http://localhost:9/**', (route) => route.fulfill({ contentType: 'text/html', body: made.html }))
  await tab.goto('http://localhost:9/')
  await tab.waitForFunction(() => window.room?.isReady)
  await tab.evaluate(() => {
    window.rest = (ms) => new Promise((done) => { setTimeout(done, ms) })
    window.until = async (is, ms = 20000) => { const end = performance.now() + ms; while (performance.now() < end) { if (is()) return true; await window.rest(15) } return false }
    /** The talk, with every step's 3D ready. */
    window.start = async (talk, how) => { await window.room.play(talk, how); await window.until(() => window.room.lift); await window.room.lift.warm(1); await window.room.lift.warm(2); await window.rest(300) }
  })
  return Object.assign(tab, { errors })
}

test('worked out ahead (as in a film): each landing sounds within 2 ms of the moment asked for, at five lengths', { skip, timeout: 90000 }, async () => {
  const tab = await open(), off = []
  for (const [kind, lengths] of [['lift', [1150, 1300, 1450, 1600, 1750]], ['settle', [1000, 1130, 1250, 1400, 1550]]]) for (const ms of lengths) {
    off.push(await tab.evaluate(async ([kind, ms]) => {
      const { left, right, moves, rate } = await window.room.render({ which: 'ours', only: 'hits', seconds: 3.2, events: [{ do: 'move', at: 500, kind, ms, size: 0.6 }] })
      let most = 0
      for (const v of left) most = Math.max(most, Math.abs(v))
      const n = left.findIndex((v, i) => Math.max(Math.abs(v), Math.abs(right[i])) > most * 0.02)
      return { kind, ms, off: (n / rate - moves[0].at) * 1000 }
    }, [kind, ms]))
  }
  facts.ahead = off.map((one) => ({ ...one, off: +one.off.toFixed(2) }))
  assert.ok(off.every((one) => one.off > -0.1 && one.off < 2), JSON.stringify(facts.ahead))
  await tab.context().close()
})

test('a landing across is heard on every half beat of the bar, between two strokes of the music too', { skip, timeout: 90000 }, async (t) => {
  const tab = await open(), beat = 0.625, first = 1.5, half = (k) => first + (k * beat) / 2, at = Array.from({ length: 8 }, (_, j) => 8 + 9 * j)
  const events = [{ do: 'begin', at: 0 }, { do: 'move', at: 624, kind: 'lift', ms: 1450, size: 0.6, by: 'music', heard: first * 1000 }, ...at.map((k) => ({ do: 'move', at: half(k) * 1000 - 883, kind: 'move', ms: 1400, size: 0.6, side: 0.3, by: 'move', heard: half(k) * 1000 }))]
  const said = await tab.evaluate((how) => window.room.rendered(how), { which: 'ours', seconds: half(at.at(-1)) + 1, events, stays: true })
  const raw = Buffer.from(said.pcm, 'base64'), all = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), side = (n) => Float32Array.from({ length: all.length / 2 }, (_, i) => all[2 * i + n] / 32767), sound = { left: side(0), right: side(1), rate: said.rate }
  const heard = at.map((k) => ({ beat: 1 + (k % 8) / 2, late: Math.round((strokeAt(sound, half(k), { within: 0.05, above: 300 }).at - half(k)) * 1000), all: strokeAt(sound, half(k), { within: 0.05 }).rise, small: strokeAt(sound, half(k), { within: 0.05, above: 300 }).rise }))
  facts.across = heard
  t.diagnostic(`${heard.map(({ beat: b, late, all: a, small }) => `beat ${b}: ${late} ms, +${a} dB, over 300 Hz +${small}`).join(' | ')}`)
  for (const one of heard) assert.ok(one.small >= 6 && Math.abs(one.late) <= 12, JSON.stringify(one))
  await tab.context().close()
})

test('sound that fails does not stop a talk: every move is made, at its usual length', { skip, timeout: 60000 }, async () => {
  const tab = await open()
  const said = await tab.evaluate(async () => {
    const { room } = window, fail = () => { throw new Error('no sound today') }
    await window.start('system')
    room.player = { timeFor: fail, onMove: fail }
    const out = []
    for (const to of [1, 2, 3]) { await room.presenter.goTo(to); out.push([room.presenter.index(), room.moves.at(-1).kind, room.moves.at(-1).ms]) }
    // and a length no move can have
    room.player = { timeFor: () => NaN, onMove() {} }
    await room.presenter.goTo(1); out.push([room.presenter.index(), room.moves.at(-1).kind, room.moves.at(-1).ms])
    return out
  })
  assert.deepEqual(said, [[1, 'lift', 1450], [2, 'move', 1400], [3, 'settle', 1250], [1, 'lift', 1450]])
  assert.deepEqual(tab.errors, [])
  await tab.context().close()
})

test('the page a person opens: mute is kept for the next visit, a refused sound engine leaves the talk, less motion means no swoop', { skip, timeout: 120000 }, async () => {
  const page = bundlePage()
  const visit = async (context, before) => {
    const tab = await context.newPage(), errors = []
    tab.on('pageerror', (error) => errors.push(error.message))
    if (before) await tab.addInitScript(before)
    await tab.route('http://localhost:9/**', (route) => route.fulfill({ contentType: 'text/html', body: page.html }))
    await tab.goto('http://localhost:9/')
    await tab.waitForFunction(() => window.room?.isReady && window.room.lift)
    await tab.click('#cover')
    await tab.waitForFunction(() => window.room.ready && !document.getElementById('cover'), null, { timeout: 30000 })
    return Object.assign(tab, { errors })
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } }), one = await visit(context)
  assert.equal(await one.evaluate(() => window.room.player.muted), false)
  await one.keyboard.press('m'); await one.close()
  const two = await visit(context)
  assert.equal(await two.evaluate(() => window.room.player.muted), true, 'muted since the last visit')
  assert.match(await two.textContent('[data-mute]'), /Sound is off/)
  await two.keyboard.press('m'); await two.close()
  const three = await visit(context)
  assert.equal(await three.evaluate(() => window.room.player.muted), false)
  await context.close()

  const refused = [() => { window.AudioContext = class { constructor() { throw new Error('refused') } } }, () => { AudioContext.prototype.resume = () => new Promise(() => {}) }]
  for (const before of refused) {
    const own = await browser.newContext({ viewport: { width: 1280, height: 720 } }), tab = await visit(own, before)
    assert.match(await tab.textContent('#say'), /plays without it/)
    await tab.evaluate(() => window.room.lift.warm(1))
    for (const key of ['2', 'm', 'ArrowRight']) await tab.keyboard.press(key)
    await tab.waitForFunction(() => window.room.presenter.index() === 1 && window.room.moves.at(-1)?.kind === 'lift')
    await tab.keyboard.press('p'); await tab.waitForTimeout(400)
    assert.deepEqual(tab.errors, [])
    await own.close()
  }

  const still = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' }), tab = await visit(still)
  await tab.evaluate(() => window.room.lift.warm(1))
  await tab.keyboard.press('ArrowRight')
  await tab.waitForFunction(() => window.room.moves.some(({ kind }) => kind === 'still'))
  assert.deepEqual(await tab.evaluate(() => [window.room.moves.map(({ kind }) => kind).filter((kind) => kind !== 'cut'), window.room.player.up, window.room.player.grid()]), [['still'], true, null], 'the drawing stands, the music is open, and there is no beat')
  assert.deepEqual(tab.errors, [])
  await still.close()
})

// A busy machine can starve the sound engine: its own clock then stands still, and what is heard comes that much later.
// Measured: up to 10.5 ms in an ordinary move, 67.5 ms in the one that was starved (heard 92.6 ms late, 25.1 without the
// stop). Such a move says nothing of the player, so another is made in its place: 30 ordinary ones are always measured,
// at most STARVED may be replaced (sound that stands still again and again is a fault), and one that was starved may be late
// by its stop and no more.
const STOOD = 12, STARVED = 3
test('live, 30 moves: each landing is heard 0 to 30 ms after the stage is there', { skip, timeout: 200000 }, async (t) => {
  const tab = await open()
  const all = await tab.evaluate(async ([STOOD, STARVED]) => {
    const { room } = window
    await room.open(['ours'])
    const { node, kept } = await room.recorder(room.ctx), player = room.createPlayer({ ctx: room.ctx, out: node })
    room.player = player
    player.use({ music: null, effects: room.hitsOnly(room.ctx, room.ready.ours.effects) })
    const out = []
    let drawn = [], on = true
    // read once all of the frame's own work is done: before it, the stage still has the picture before
    const each = (now) => { setTimeout(() => { const { stage } = room.view ?? {}; if (stage?.moving) drawn.push([now, stage.clock / stage.moving.ms]) }); if (on) requestAnimationFrame(each) }
    requestAnimationFrame(each)
    await window.start('system')
    const { LANDS } = room.grid, clock = room.pageClock(room.ctx)
    const starved = () => out.filter(({ stopped }) => stopped > STOOD).length
    for (let k = 0; k - starved() < 30 && starved() <= STARVED; k += 1) {
      const to = [1, 3][k % 2]
      drawn = []; kept.length = 0
      let began = 0
      // the sound engine's clock against the page's: when the machine starves it, it stops for a moment
      const apart = () => room.ctx.currentTime * 1000 - performance.now(), before = apart()
      // the stage's own start, read as the player is told
      room.onMove = () => { began = room.view.stage.moving.start }
      const { length } = room.moves
      void room.presenter.goTo(to)
      await window.until(() => room.moves.length > length)
      const move = room.moves.at(-1), told = player.last.at
      await window.rest(move.ms + 350)
      const early = Math.max(0, ...kept.filter(({ at }) => at < told - 0.1).flatMap(({ left }) => [...left].map(Math.abs)))
      const share = LANDS[move.kind], landed = began + share * move.ms, frame = drawn.find(([, u]) => u >= share)?.[0]
      const loud = kept.flatMap(({ at, left }) => { if (at < told - 0.1) return []; const n = left.findIndex((v) => Math.abs(v) > 0.01); return n < 0 ? [] : [at + n / room.ctx.sampleRate] })[0]
      out.push({ kind: move.kind, ms: move.ms, told: (move.at - began), late: clock.page(loud) - landed, frame: clock.page(loud) - frame, planned: (loud - told) * 1000, early, stopped: before - apart() })
      // until the room has rung out, or it is what is heard first next time
      await window.rest(900)
    }
    on = false
    return { out, latency: [room.ctx.baseLatency, room.ctx.outputLatency] }
  }, [STOOD, STARVED])
  const starved = all.out.filter(({ stopped }) => stopped > STOOD), seen = { ...all, out: all.out.filter((one) => !starved.includes(one)) }
  if (starved.length) t.diagnostic(`the machine held the sound up in ${starved.length}: ${JSON.stringify(starved)}`)
  assert.ok(starved.length <= STARVED, `the sound stood still in ${starved.length} moves: ${JSON.stringify(starved)}`)
  for (const one of starved) assert.ok(one.late >= 0 && one.late <= 30 + one.stopped && one.frame >= 0 && one.frame <= 30 + one.stopped && one.early < 0.01, JSON.stringify(one))
  const lates = seen.out.map(({ late }) => late).sort((a, b) => a - b), frames = seen.out.map(({ frame }) => frame).sort((a, b) => a - b)
  facts.live = { moves: seen.out.length, late: [lates[0], lates[15], lates[29]].map((v) => +v.toFixed(1)), early: Math.max(...seen.out.map(({ early }) => early)), stopped: seen.out.map(({ stopped }) => +stopped.toFixed(1)), afterFrame: [frames[0], frames[15], frames[29]].map((v) => +v.toFixed(1)), latency: seen.latency }
  t.diagnostic(JSON.stringify(facts.live))
  assert.equal(seen.out.length, 30)
  assert.ok(facts.live.early < 0.01, 'nothing is struck before its landing: only the room rings from the one before')
  assert.ok(lates[0] >= 0 && lates[29] <= 30, JSON.stringify(seen.out))
  assert.ok(frames[0] >= 0 && frames[29] <= 30, `against the first picture of it: ${JSON.stringify(facts.live)}`)
  assert.deepEqual(tab.errors, [])
  await tab.context().close()
})

test('live, with music, a lift and the move after it pressed by hand off the beat (the second soon after the first): each landing is heard after the first picture of it, at most 30 ms after it was due', { skip, timeout: 200000 }, async (t) => {
  const tab = await open()
  const seen = await tab.evaluate(async (talk) => {
    const { room } = window
    await room.open(['ours'])
    const { node, kept } = await room.recorder(room.ctx), player = room.createPlayer({ ctx: room.ctx, out: node }), clock = room.pageClock(room.ctx)
    room.player = player
    // the music plays and decides where a landing goes, but is not recorded: what is heard first after a press is its hit
    const { music } = room.ready.ours, away = room.ctx.createGain()
    away.connect(room.ctx.destination)
    const unheard = new Proxy(music, { get: (to, key) => (key === 'connect' ? () => to.connect(away) : typeof to[key] === 'function' ? to[key].bind(to) : to[key]) })
    player.use({ music: unheard, effects: room.hitsOnly(room.ctx, room.ready.ours.effects) })
    const one = structuredClone(talk)
    one.deck.steps[1].lift = { move: 'follow', turn: -24, tilt: 38, set: true }; one.deck.steps[2].lift = { move: 'follow', turn: 30, tilt: 52, set: true }
    await window.start(one)
    player.begin()
    await window.rest(1500)
    const out = []
    let drawn = [], on = true
    const each = (now) => { setTimeout(() => { const { stage } = room.view ?? {}; if (stage?.moving) drawn.push([now, stage.clock / stage.moving.ms]) }); if (on) requestAnimationFrame(each) }
    requestAnimationFrame(each)
    const { LANDS } = room.grid
    // pressed at a time a person picked: the first while the music is calm and has no beat yet, 1.37 s on; the second 0.71 of a
    // beat after a beat of the walk the first one began, as soon after that landing as a person goes on
    for (const [to, past] of [[1, 1.37], [2, 0.71]]) {
      const beat = to === 1 ? null : music.grid(room.ctx.currentTime)
      if (to === 2 && !beat) throw new Error('the music has no beat after the first lift')
      const press = beat ? clock.page(beat.first + (Math.ceil((room.ctx.currentTime + 0.1 - beat.first) / beat.beat) + past) * beat.beat) : performance.now() + past * 1000
      await window.until(() => performance.now() >= press, 10000)
      drawn = []; kept.length = 0
      let began = 0
      room.onMove = () => { began = room.view.stage.moving.start }
      const { length } = room.moves
      void room.presenter.goTo(to)
      await window.until(() => room.moves.length > length)
      const move = room.moves.at(-1), told = player.last.at, by = player.last.by
      await window.rest(move.ms + 350)
      const share = LANDS[move.kind], landed = began + share * move.ms, frame = drawn.find(([, u]) => u >= share)?.[0]
      const loud = kept.flatMap(({ at, left }) => { if (at < told - 0.1) return []; const n = left.findIndex((v) => Math.abs(v) > 0.01); return n < 0 ? [] : [at + n / room.ctx.sampleRate] })[0]
      out.push({ kind: move.kind, ms: move.ms, by, ...(beat && { pressedOff: +(((press - clock.page(beat.first)) / 1000 / beat.beat) % 1).toFixed(2) }), late: clock.page(loud) - landed, frame: clock.page(loud) - frame })
    }
    on = false
    return out
  }, FIXTURES.system())
  facts.byHand = seen.map((one) => ({ ...one, late: +one.late.toFixed(1), frame: +one.frame.toFixed(1) }))
  t.diagnostic(JSON.stringify(facts.byHand))
  assert.equal(seen.length, 2)
  // (from the flat page into 3D is a lift; on from one lifted step to the next, a move)
  assert.deepEqual(seen.map(({ kind }) => kind), ['lift', 'move'], JSON.stringify(facts.byHand))
  for (const one of seen) {
    assert.ok(one.frame >= 0, `heard ${one.frame.toFixed(1)} ms before the first picture of its landing: ${JSON.stringify(facts.byHand)}`)
    assert.ok(one.late >= 0 && one.late <= 30, `heard ${one.late.toFixed(1)} ms after it was due: ${JSON.stringify(facts.byHand)}`)
  }
  assert.deepEqual(tab.errors, [])
  await tab.context().close()
})

test('live, scenes somebody timed: each takes as long as it was given, and its landing is heard within 60 ms of the picture being there', { skip: skip || (!timed && 'the stage has no scenes with a time of their own'), timeout: 200000 }, async (t) => {
  const tab = await open()
  const seen = await tab.evaluate(async (talk) => {
    const { room } = window
    await room.open(['ours'])
    const { node, kept } = await room.recorder(room.ctx), player = room.createPlayer({ ctx: room.ctx, out: node }), clock = room.pageClock(room.ctx), out = []
    room.player = player
    player.use({ music: room.ready.ours.music, effects: room.hitsOnly(room.ctx, room.ready.ours.effects) })
    player.begin()
    // how much of the way is left, as the stage has it in a frame: the notes' heights, or all the camera does
    const left = (stage, { x, y, half, turn, tilt }, kind, feel) => {
      if (kind === 'lift' && feel !== 'swoop') { const { notes, clock: at } = stage; let much = 0; for (let i = 1; i < notes.b.length; i += 4) if (notes.b[i] > 0) much = Math.max(much, Math.abs(notes.b[i] - notes.at(i, at)) / Math.max(1, notes.b[i])); return much }
      const { goal } = stage
      return Math.abs(Math.log2(half / goal.half)) + (0.6 * Math.hypot(x - goal.x, y - goal.y)) / goal.half + (Math.abs((((turn - goal.turn) % 360) + 540) % 360 - 180) + Math.abs(tilt - goal.tilt)) / 120
    }
    for (const [ms, feel] of [[2600, 'smooth'], [1800, 'soft'], [3000, 'swoop'], [900, 'soft'], [700, 'swoop'], [5000, 'smooth'], [undefined, 'soft'], [1500, undefined]]) {
      const glide = { ...(ms ? { ms } : {}), ...(feel ? { feel } : {}) }, one = structuredClone(talk)
      one.deck.steps[1].lift = { move: 'follow', turn: -24, tilt: 38, set: true, glide }; one.deck.steps[2].lift = { move: 'follow', turn: 30, tilt: 52, set: true, glide }
      await window.start(one)
      for (const to of [1, 2]) {
        const drawn = [], { length } = room.moves
        let on = true
        kept.length = 0
        const each = (now) => { setTimeout(() => { const { stage } = room.view ?? {}; if (stage && room.moves.length > length) drawn.push([now, left(stage, room.view.camera, room.moves.at(-1).kind, feel), room.moves.at(-1).at]) }); if (on) requestAnimationFrame(each) }
        requestAnimationFrame(each)
        const from = performance.now()
        await room.presenter.goTo(to)
        await window.rest(300); on = false
        const move = room.moves.at(-1), way = Math.max(...drawn.map(([, l]) => l)), there = drawn[drawn.findLastIndex(([, l]) => l > 0.05 * way) + 1]?.[0]
        out.push({ asked: glide, kind: move.kind, ms: move.ms, by: player.last.by, off: Math.round(player.last.heard - there), told: Math.round(player.last.seen - move.at), took: Math.round(performance.now() - 300 - from) })
        await window.rest(500)
      }
    }
    return out
  }, FIXTURES.system())
  facts.timed = seen; t.diagnostic(JSON.stringify(seen))
  assert.equal(seen.length, 16)
  for (const one of seen) {
    assert.equal(one.ms, one.asked.ms ?? { lift: 1450, move: 1400 }[one.kind], JSON.stringify(one))
    assert.ok(Math.abs(one.off) <= 60, `its landing is heard ${one.off} ms after the picture is there: ${JSON.stringify(one)}`)
  }
  assert.deepEqual(tab.errors, [])
  await tab.context().close()
})

test('a press at 30 moments of a move: no hit from a move that was cut short, no click, and silence two seconds after closing', { skip, timeout: 200000 }, async (t) => {
  const tab = await open()
  const said = await tab.evaluate(async () => {
    const { room } = window
    await room.open(['ours'])
    const { node, kept } = await room.recorder(room.ctx), hits = room.createPlayer({ ctx: room.ctx, out: node })
    hits.use({ music: null, effects: room.hitsOnly(room.ctx, room.ready.ours.effects) })
    const wrong = []
    // the player alone, told of moves as the presenter tells them: 30 lengths of a rise, then something else
    for (let k = 0; k < 30; k += 1) {
      const at = performance.now()
      hits.onMove({ kind: 'lift', ms: 1450, at, size: 0.6 })
      const first = hits.last.at, wait = 60 + k * 25
      await window.rest(wait)
      const cutAt = room.ctx.currentTime
      hits.onMove({ kind: 'cut' })
      if (cutAt < first - 0.02) { kept.length = 0; await window.rest((first - room.ctx.currentTime) * 1000 + 140); const most = Math.max(0, ...kept.flatMap(({ left }) => [...left].map(Math.abs))); if (most > 0.002) wrong.push([k, wait, most]) }
      await window.rest(620)
    }
    // the effects alone, each move cut short by the next: no step in the wave where one is taken away
    const some = room.createPlayer({ ctx: room.ctx, out: node }), cuts = []
    some.use({ music: null, effects: room.ready.ours.effects })
    await window.rest(300)
    kept.length = 0
    for (let k = 0; k < 14; k += 1) { cuts.push(room.ctx.currentTime); some.onMove({ kind: ['lift', 'move', 'settle'][k % 3], ms: 1300, at: performance.now(), size: 0.6 }); await window.rest(160 + k * 71) }
    let atCuts = 0
    { let last = 0; for (const { at, left } of kept) { const near = cuts.some((t) => at > t - 0.01 && at < t + 0.09); for (const v of left) { if (near) atCuts = Math.max(atCuts, Math.abs(v - last)); last = v } } }
    some.close()
    await window.rest(300)
    // all of it, music too, pressed at any moment
    const all = room.createPlayer({ ctx: room.ctx, out: node })
    all.use(room.ready.ours)
    all.begin()
    await window.rest(500)
    kept.length = 0
    for (let k = 0; k < 14; k += 1) { all.onMove({ kind: ['lift', 'move', 'settle'][k % 3], ms: 1300, at: performance.now(), size: 0.6 }); await window.rest(180 + k * 110) }
    const steps = () => { let last = null, step = 0, where = 0; for (const { at, left } of kept) for (const v of left) { if (last !== null && Math.abs(v - last) > step) { step = Math.abs(v - last); where = at } last = v } return [step, where] }
    const pressed = steps()
    all.close()
    await window.rest(2000)
    kept.length = 0
    await window.rest(300)
    return { wrong, atCuts, step: pressed[0], after: Math.max(0, ...kept.flatMap(({ left }) => [...left].map(Math.abs))) }
  })
  facts.presses = said
  t.diagnostic(JSON.stringify(said))
  assert.deepEqual(said.wrong, [])
  assert.ok(said.after < 1e-4, `left sounding: ${said.after}`)
  assert.ok(said.atCuts < 0.05, `a step where a move was cut short: ${said.atCuts}`)
  assert.ok(said.step < 0.18, `the largest step with music on: ${said.step} (the hit on top of the drum)`)
  await tab.context().close()
})

test('sound never makes a press later: the camera sets out as soon with it as without', { skip, timeout: 120000 }, async (t) => {
  const tab = await open()
  const waits = await tab.evaluate(async () => {
    const { room } = window, out = { on: [], off: [] }
    await room.open(['ours'])
    await window.start('system')
    for (let k = 0; k < 16; k += 1) {
      const on = k % 4 < 2
      room.player.use(on ? room.ready.ours : { music: null, effects: null }); if (on) room.player.begin()
      await window.rest(200)
      const { length } = room.moves, from = performance.now()
      void room.presenter.goTo([1, 3][k % 2])
      await window.until(() => room.moves.length > length)
      out[on ? 'on' : 'off'].push(room.moves.at(-1).at - from)
      await window.rest(1900)
    }
    return out
  })
  const mid = (list) => [...list].sort((a, b) => a - b)[list.length >> 1]
  facts.press = { on: +mid(waits.on).toFixed(1), off: +mid(waits.off).toFixed(1) }
  t.diagnostic(JSON.stringify({ ...facts.press, all: waits }))
  assert.ok(facts.press.on - facts.press.off < 17, 'within a frame')
  await tab.context().close()
})

test('on the way down the slate is laid out in a frame of its own, before the one its move and its sound begin in', { skip, timeout: 60000 }, async (t) => {
  const tab = await open()
  const down = await tab.evaluate(async () => {
    const { room } = window, out = []
    await room.open(['ours'])
    await window.start('system')
    const real = room.player.onMove
    let frames = null, laid = null
    // asked for its size, the slate is laid out then and there: in which frame after the press that happens last
    const size = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { ...size, get() { if (this.hasAttribute('data-lift')) laid = frames; return size.get.call(this) } })
    room.player.onMove = (...how) => { if (how[0].kind === 'settle') out.push({ frames, laid, after: performance.now() - window.pressed }); return real(...how) }
    for (const which of ['on', 'off', 'on', 'off']) {
      room.player.use(which === 'on' ? room.ready.ours : { music: null, effects: null }); if (which === 'on') room.player.begin()
      await room.presenter.goTo(1); await window.rest(600)
      let on = true
      const each = () => { frames += 1; if (on) requestAnimationFrame(each) }
      frames = 0; laid = null; requestAnimationFrame(each); window.pressed = performance.now()
      await room.presenter.goTo(3); on = false; await window.rest(600)
    }
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', size)
    return out
  })
  t.diagnostic(JSON.stringify(down))
  assert.equal(down.length, 4)
  for (const { frames, laid, after } of down) assert.ok(frames >= 1 && laid !== null && laid < frames && after < 100, JSON.stringify(down))
  await tab.context().close()
})

/**
 * The work of the page's main thread in each frame of a move, in ms of its own time on a processor: what other programs on the
 * machine take meanwhile is no part of it. `sound`: how much of it the sound's own calls are. A frame begins with the task that
 * draws it. → [{ work, sound }]
 */
function framesOf(events) {
  const drawn = events.filter(({ name }) => name === 'FireAnimationFrame'), { pid, tid } = drawn[0], mine = events.filter((one) => one.pid === pid && one.tid === tid).sort((x, y) => x.ts - y.ts)
  const marks = mine.filter(({ cat, name }) => /user_timing/.test(cat) && /^(?:move|sound) (?:from|to)$/.test(name)), from = marks.find(({ name }) => name === 'move from').ts, to = marks.find(({ name }) => name === 'move to').ts
  const tasks = mine.filter(({ name, ph, ts, dur, tdur }) => name === 'RunTask' && ph === 'X' && tdur !== undefined && ts + dur >= from && ts <= to), frames = [{ at: -Infinity, work: 0, sound: 0 }]
  let k = 0
  const draws = drawn.map(({ ts }) => ts).sort((x, y) => x - y)
  for (const { ts, dur, tdur } of tasks) {
    while (k < draws.length && draws[k] < ts) k += 1
    if (k < draws.length && draws[k] <= ts + dur) frames.push({ at: ts, work: 0, sound: 0 })
    frames.at(-1).work += tdur / 1000
  }
  let begun = null
  for (const { name, ts, tts } of marks) {
    if (name === 'sound from') begun = tts
    else if (name === 'sound to' && begun !== null) { frames.findLast(({ at }) => at <= ts).sound += (tts - begun) / 1000; begun = null }
  }
  return frames.map(({ work, sound }) => ({ work, sound }))
}
/**
 * What this test may not be about is the machine. In December 2026 it was red with sound and without, and red as well for the code
 * before there was any sound: one frame of a rise, about the fiftieth, took 17 to 25 ms by the clock there, 14 or 15 of them the drawing's
 * own work. So the limits, the same ones, are for the work: 95% of frames under 8.3 ms (by the clock too), none with sound over 16.7
 * unless it is so without sound, and next to nothing added by the sound.
 */
test('200 notes: with sound on, 95% of frames under 8.3 ms, none it works in over 16.7, and hardly any work added to any', { skip, timeout: 420000 }, async (t) => {
  const talk = BIG.notes200(), tab = await open(fast), cdp = await tab.context().newCDPSession(tab), seen = {}
  await tab.evaluate(async ([talk]) => {
    const { room } = window
    await room.open(['ours'])
    await window.start(talk)
    const real = { onMove: room.player.onMove, timeFor: room.player.timeFor }
    // once over it first: programs are made, sounds were played
    for (const to of [1, 2, 3]) { await room.presenter.goTo(to); await window.rest(700) }
    window.burns = 0
    for (const call of ['onMove', 'timeFor']) room.player[call] = (...how) => {
      performance.mark('sound from')
      const from = performance.now(), said = real[call](...how)
      while (call === 'onMove' && performance.now() - from < window.burns) { /* work, to see that it is seen */ }
      performance.mark('sound to'); return said
    }
    window.ready = async (which) => {
      room.player.use(which === 'off' ? { music: null, effects: null } : room.ready.ours); if (which !== 'off') room.player.begin()
      // from the step before it, as present-lift-speed.mjs has it (a rise from three steps away has one frame of 18 ms, with sound and without)
      await room.presenter.goTo(0); await window.rest(1500)
    }
    window.timed = async (to) => {
      const at = []
      let on = true
      const each = (now) => { at.push(now); if (on) requestAnimationFrame(each) }
      requestAnimationFrame(each); performance.mark('move from'); await room.presenter.goTo(to); performance.mark('move to'); on = false
      return at.slice(1).map((now, k) => now - at[k])
    }
  }, [talk])
  /** One move, and all that the browser says of it. */
  const watched = async (to) => {
    const events = [], hear = ({ value }) => { for (const one of value) events.push(one) }
    cdp.on('Tracing.dataCollected', hear)
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordUntilFull', traceBufferSizeInKb: 400000, includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing'], excludedCategories: ['*'] } })
    const clock = await tab.evaluate((at) => window.timed(at), to), over = new Promise((done) => { cdp.once('Tracing.tracingComplete', done) })
    await cdp.send('Tracing.end'); await over; cdp.off('Tracing.dataCollected', hear)
    return { clock, frames: framesOf(events) }
  }
  // with and without in turns, so that whatever the machine does meets both
  for (const which of ['on', 'off', 'on', 'off', 'on', 'off', 'on', 'off', 'on', 'off', 'burnt']) {
    await tab.evaluate((one) => window.ready(one), which); await tab.evaluate((much) => { window.burns = much }, which === 'burnt' ? 17 : 0)
    for (const [kind, to] of [['lift', 1], ['across', 2], ['settle', 3]]) { (seen[`${kind} ${which}`] ??= []).push(await watched(to)); await tab.waitForTimeout(700) }
  }
  const at = (list, u) => { const all = [...list].sort((a, b) => a - b); return +all[Math.min(all.length - 1, Math.floor(all.length * u))].toFixed(2) }
  const rows = Object.fromEntries(Object.entries(seen).map(([name, rounds]) => {
    const all = rounds.flatMap(({ frames }) => frames), its = all.filter(({ sound }) => sound > 0)
    return [name, { frames: all.length, clock: [0.5, 0.95, 1].map((u) => at(rounds.flatMap(({ clock }) => clock), u)), work: [0.5, 0.95, 1].map((u) => at(all.map(({ work }) => work), u)), longest: rounds.map(({ frames }) => at(frames.map(({ work }) => work), 1)), sound: { frames: its.length, most: its.length ? at(its.map(({ sound }) => sound), 1) : 0, with: its.length ? at(its.map(({ work }) => work), 1) : 0 } }]
  }))
  facts.speed = rows; t.diagnostic(JSON.stringify(rows))
  for (const kind of ['lift', 'across', 'settle']) {
    const on = rows[`${kind} on`], off = rows[`${kind} off`], said = JSON.stringify({ kind, on, off })
    assert.ok(on.frames > 100 && on.sound.frames >= 5, `it was measured: ${said}`)
    assert.ok(on.clock[1] < 8.3, said); assert.ok(on.sound.with < 16.7, said); assert.ok(on.sound.most < 8.3, said)
    assert.ok(on.work[2] < 16.7 || on.work[2] - off.work[2] < 2, said)
    // work that comes with the sound anywhere else is there in every round, whatever the machine does
    assert.ok(Math.min(...on.longest.map((one, k) => one - off.longest[k])) < 2, said); assert.ok(on.work[1] - off.work[1] < 1, said)
  }
  assert.ok(rows['lift burnt'].sound.with >= 16.7, `17 ms of work in the sound is seen: ${JSON.stringify(rows['lift burnt'])}`)
  await tab.context().close()
})
