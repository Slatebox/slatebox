// What a page of Ask Slatebox holds for a preview nobody will keep goes back: on Discard, on Cancel, and within two minutes
// of its page being gone (server/methods/preview-plans.mjs). Time and the connection are stand-ins; that each of these is
// neither a failure nor one of the day's previews: infographic-nothing-made.test.mjs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPreviewPlans, PAGE_GONE_MS } from '../web/app/server/methods/preview-plans.mjs'

function world() {
  const at = { now: 1000 }, timers = [], given = []
  const previews = createPreviewPlans({
    now: () => at.now, later: (fn, ms) => timers.push({ fn, at: at.now + ms }),
    giveBack: async (userId, planIds, options) => { given.push([userId, planIds, options]); return true },
  })
  const page = () => { const closes = []; return { onClose: (fn) => closes.push(fn), close: () => closes.forEach((fn) => fn()), closes } }
  const pass = async (ms) => {
    at.now += ms
    for (const timer of timers.splice(0)) timer.at <= at.now ? timer.fn() : timers.push(timer)
    await new Promise((resolve) => { setImmediate(resolve) })
  }
  return { at, given, previews, page, pass }
}
const PREVIEW = { id: 'p1', uid: 'u1', planIds: ['a', 'b'] }

test('a closed tab gives back what its preview holds within two minutes, as a canceled one, and only once', async () => {
  assert.ok(PAGE_GONE_MS <= 2 * 60_000)
  const { given, previews, page, pass } = world()
  const tab = page()
  previews.watch(tab); previews.watch(tab)
  assert.equal(tab.closes.length, 1, 'heard once')
  await previews.hold(tab, { ...PREVIEW })
  await pass(10 * 60_000)
  assert.deepEqual(given, [], 'an open page keeps it')
  tab.close()
  await pass(PAGE_GONE_MS - 1)
  assert.deepEqual(given, [], 'a reload may ask for the same again')
  await pass(1)
  assert.deepEqual(given, [['u1', ['a', 'b'], { canceled: true, since: 601_000 }]])
  await pass(PAGE_GONE_MS)
  assert.equal(given.length, 1)
})

test('one that was still being prepared when the tab closed goes back once it is there', async () => {
  const { given, previews, page, pass } = world()
  const tab = page()
  previews.watch(tab)
  tab.close()
  await pass(5 * 60_000)
  assert.deepEqual(given, [])
  await previews.hold(tab, { ...PREVIEW })
  await pass(0)
  assert.equal(given.length, 1)
})

test('one that was kept, or is being kept as the tab closes, is left alone', async () => {
  for (const more of [{ kept: true }, { keeping: true }]) {
    const { given, previews, page, pass } = world()
    const tab = page()
    previews.watch(tab)
    await previews.hold(tab, { ...PREVIEW, ...more })
    tab.close()
    await pass(PAGE_GONE_MS)
    assert.deepEqual(given, [])
  }
})

test('the preview before this one goes back, but for a plan both use; a kept one stays paid for', async () => {
  const { given, previews, page } = world()
  const tab = page()
  await previews.hold(tab, { ...PREVIEW })
  await previews.hold(tab, { id: 'p2', uid: 'u1', planIds: ['b', 'c'] })
  assert.deepEqual(given, [['u1', ['a'], { canceled: true }]])
  tab.slateboxCanvasPreview.kept = true
  await previews.hold(tab, { id: 'p3', uid: 'u1' })
  assert.equal(given.length, 1)
  assert.equal(await previews.discard(tab, tab.slateboxCanvasPreview), false, 'an ordinary drawing holds nothing')
  assert.equal(tab.slateboxCanvasPreview.id, 'p3', 'and can be brought back right after, as ever')
})

test('a Discard, or the next preview, that comes while one is being sent waits until it was: all of it was seen, or none', async () => {
  for (const next of ['discard', 'hold']) {
    const { given, previews, page } = world()
    const tab = page()
    await previews.hold(tab, { ...PREVIEW })
    let send
    previews.send(tab.slateboxCanvasPreview, () => new Promise((resolve, reject) => { send = { resolve, reject } })).catch(() => {})
    const waiting = next === 'discard' ? previews.discard(tab, tab.slateboxCanvasPreview) : previews.hold(tab, { id: 'p2', uid: 'u1', planIds: [] })
    await new Promise((resolve) => { setImmediate(resolve) })
    assert.deepEqual(given, [], next)
    // (sent or not, it goes on: what was seen is paid by then, and giving it back changes nothing)
    if (next === 'discard') send.resolve(); else send.reject(new Error('the page was gone'))
    await waiting
    assert.deepEqual(given.map(([, planIds]) => planIds), [['a', 'b']], next)
  }
  // the one that is sending it finds it too old: it can't wait for itself
  const { given, previews, page } = world()
  const tab = page()
  await previews.hold(tab, { ...PREVIEW })
  previews.send(tab.slateboxCanvasPreview, () => new Promise(() => {}))
  await previews.discard(tab, tab.slateboxCanvasPreview, { sending: true })
  assert.equal(given.length, 1)
})

test('one that was paid for as it was shown stays theirs after a Discard, to bring back; one that gave something back does not', async () => {
  for (const paid of [true, false]) {
    const previews = createPreviewPlans({ giveBack: async () => !paid })
    const tab = {}
    await previews.hold(tab, { ...PREVIEW })
    assert.equal(await previews.discard(tab, tab.slateboxCanvasPreview), !paid)
    assert.equal(tab.slateboxCanvasPreview?.id ?? null, paid ? 'p1' : null)
  }
})

test('a change that can still be undone keeps what the one before it holds; both go back together', async () => {
  const { given, previews, page } = world()
  const tab = page()
  await previews.hold(tab, { ...PREVIEW })
  await previews.hold(tab, { id: 'p2', uid: 'u1', planIds: ['c'], before: { ...PREVIEW } })
  assert.deepEqual(given, [])
  await previews.discard(tab, tab.slateboxCanvasPreview)
  assert.deepEqual(given.map(([, planIds]) => [...planIds].sort()), [['a', 'b', 'c']])
})

test('its answer is worked out once, however often it is asked for, and again after what went wrong for a moment', async () => {
  const { previews } = world()
  let made = 0
  const preview = { ...PREVIEW }
  await assert.rejects(previews.send(preview, async () => { throw new Error('the database was away') }))
  const all = await Promise.all([1, 2, 3].map(() => previews.send(preview, async () => ({ made: ++made }))))
  assert.deepEqual([made, all[0] === all[2], await previews.send(preview, async () => ({ made: ++made }))], [1, true, { made: 1 }])
})
