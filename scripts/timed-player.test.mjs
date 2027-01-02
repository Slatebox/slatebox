// A published presentation with a timetable (docs/presentation-timetable.md), in a visitor's page: it keeps its time and its sound's,
// any second of it is one picture however it is come to, it stops, is looked around in and goes on, and it stops by itself where
// nobody looks. One without a timetable has none of it. The page is the app's own (lib/timed-page.mjs), in Chromium.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { TABLE, madeRow, missing, openTimedPage, rowOf } from './lib/timed-page.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const skip = browserSkip(missing), slow = { skip, timeout: 240000 }
let site = null
before(async () => { if (!skip) site = await openTimedPage() }, { timeout: 120000 })
after(async () => { await site?.close() })

const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const open = async (tab, row = rowOf(), more = {}) => { await tab.evaluate((given) => window.open3(given), { row, ...more }); if (row.timetable) await tab.waitForFunction(() => document.querySelector('.sbt-start:not(:disabled)'), null, { timeout: 60000 }) }
const start = async (tab) => { await tab.click('.sbt-start'); await tab.waitForFunction(() => window.second() > 0.05, null, { timeout: 20000 }) }
const second = (tab) => tab.evaluate(() => window.second())
/** To a second, by the time's own line, and the picture of it without the controls. */
const goTo = (tab, t) => tab.evaluate((to) => { const line = document.querySelector('.sbt-time'); line.step = 'any'; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(line, String(to)); line.dispatchEvent(new Event('input', { bubbles: true })) }, t)
const picture = async (tab) => {
  await tab.addStyleTag({ content: '.sbt-foot, [data-made-with-chip] { visibility: hidden !important }' }).catch(() => {})
  await tab.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))) }))
  return sharp(await tab.locator('.sbt-stage').screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
}
/** How many of 10,000 pixels are more than `by` apart, of 255. */
const apart = (a, b, by = 24) => { let n = 0; for (let i = 0; i < a.data.length; i += 3) if (Math.abs(a.data[i] - b.data[i]) > by || Math.abs(a.data[i + 1] - b.data[i + 1]) > by || Math.abs(a.data[i + 2] - b.data[i + 2]) > by) n += 1; return (n * 10000) / (a.data.length / 3) }
const SECONDS = [0.5, 1.4, 1.9, 2.6, 3.03, 3.5, 4.1, 5.4, 6.5, 7.1, 8, 8.9, 9.65, 9.9, 10.6, 11, 12.5]

test('it keeps the time of its sound, sixty pictures a second or nine', slow, async () => {
  const tab = await site.page()
  await open(tab); await start(tab)
  // (each picture is of the moment it is seen: one picture on)
  const run = (ms, load) => tab.evaluate(([long, busy]) => new Promise((done) => {
    const seen = [], began = performance.now()
    const frame = (now) => {
      const { contextTime, performanceTime } = window.card?.getOutputTimestamp() ?? {}, live = window.sounds.filter((one) => one.loop).at(-3), heard = live && contextTime > 0 ? contextTime + (now - performanceTime) / 1000 - live.when : null
      seen.push({ now, t: window.second(), heard, from: live?.offset })
      if (busy) { const until = performance.now() + busy; while (performance.now() < until); }
      if (now - began < long) requestAnimationFrame(frame); else done(seen)
    }
    requestAnimationFrame(frame)
  }), [ms, load])
  const seen = await run(6000, 0), page = seen.map(({ now, t }) => t - now / 1000), spread = Math.max(...page) - Math.min(...page)
  assert.ok(spread < 0.1, `it plays a second a second: ${spread.toFixed(3)} s apart`)
  const offs = seen.filter(({ heard }) => heard > 0.5).map(({ t, heard, from }) => t - heard - from).sort((a, b) => a - b), middle = offs[offs.length >> 1]
  console.log(`  pictures ${seen.length}, picture before sound: middle ${(middle * 1000).toFixed(1)} ms, all ${(offs[0] * 1000).toFixed(1)} to ${(offs.at(-1) * 1000).toFixed(1)}, of ${offs.length}`)
  assert.ok(offs.length > 60, 'its sound plays')
  assert.ok(Math.abs(middle) < 0.05, `the picture is where the sound is: ${middle}`)
  const busy = await run(4000, 110), late = busy.filter(({ heard }) => heard > 0).map(({ t, heard, from }) => t - heard - from).sort((a, b) => a - b)
  console.log(`  on a slow machine: ${busy.length} pictures in 4 s, middle ${(late[late.length >> 1] * 1000).toFixed(1)} ms`)
  assert.ok(busy.length < 45 && Math.abs(late[late.length >> 1]) < 0.08, 'fewer pictures, the same time')
  assert.ok(busy.every(({ t }, k) => !k || t >= busy[k - 1].t), 'and none goes back')
  await tab.waitForFunction(() => window.second() === 13, null, { timeout: 15000 })
  assert.match(await tab.locator('.sbt-ways').innerText(), /Watch again/, 'at the end it stays')
  await tab.context().close()
})

test('a flight from all of a big slate to one note moves the picture it has, and draws the slate again only now and then', slow, async () => {
  const tab = await site.page()
  await open(tab, rowOf({ reach: 120, deep: true })); await start(tab)
  const { frames, drawn } = await tab.evaluate(() => new Promise((done) => {
    const slate = [...document.querySelectorAll('.sbt-stage svg')].sort((a, b) => b.querySelectorAll('*').length - a.querySelectorAll('*').length)[0]
    let frames = 0, drawn = 0
    new MutationObserver((all) => { drawn += all.length }).observe(slate, { attributes: true, attributeFilter: ['viewBox'] })
    const frame = () => { const t = window.second(); if (t > 1.05 && t < 2.6) frames += 1; if (t < 2.6) requestAnimationFrame(frame); else done({ frames, drawn }) }
    requestAnimationFrame(frame)
  }))
  console.log(`  ${frames} pictures, the slate drawn again ${drawn} times`)
  assert.ok(frames > 30); assert.ok(drawn < 12, `drawn again ${drawn} times in ${frames} pictures`)
  await tab.context().close()
})

test('any second is one picture, from before it, from after it, played to and in another tab', slow, async () => {
  const tab = await site.page(); await open(tab)
  const first = []
  for (const t of SECONDS) { await goTo(tab, t); first.push(await picture(tab)) }
  const order = [...SECONDS.keys()].sort((a, b) => ((a * 7) % 17) - ((b * 7) % 17)), off = []
  for (const k of order) { await goTo(tab, SECONDS[k]); off.push([SECONDS[k], apart(first[k], await picture(tab))]) }
  const other = await site.page(); await open(other)
  for (const k of [5, 8, 11, 2, 14]) { await goTo(other, SECONDS[k]); off.push([SECONDS[k], apart(first[k], await picture(other))]) }
  console.log('  sought twice, of 10,000 pixels:', off.map(([t, n]) => `${t}: ${n.toFixed(1)}`).join(', '))
  assert.deepEqual(off.filter(([, n]) => n > 5), [])
  assert.ok(first.every((one, k) => !k || SECONDS[k] === 9.9 || apart(one, first[k - 1], 6) > 5), 'and no two of them are the same')
  await other.context().close()
  // played to, stopped, and sought from somewhere else
  await goTo(tab, 0); const played = []
  for (const until of [1.5, 3.6, 5, 6.8, 9.1, 10.7]) {
    await tab.keyboard.press('k'); await tab.waitForFunction((t) => window.second() >= t, until, { timeout: 30000, polling: 'raf' }); await tab.keyboard.press('k')
    const at = await second(tab), there = await picture(tab)
    await goTo(tab, at > 6 ? 1 : 12); await goTo(tab, at)
    played.push([at, apart(there, await picture(tab))])
  }
  console.log('  played to and sought:', played.map(([t, n]) => `${t.toFixed(2)}: ${n.toFixed(1)}`).join(', '))
  assert.deepEqual(played.filter(([, n]) => n > 5), [])
  await tab.context().close()
})

test('stopped, a hand turns it and comes closer; Carry on goes back and on from the same moment', slow, async () => {
  const tab = await site.page(); await open(tab); await start(tab)
  for (const [at, how] of [[5.3, 'in 3D'], [9.8, 'flat']]) {
    await tab.waitForFunction((t) => window.second() >= t, at, { timeout: 30000, polling: 'raf' })
    await tab.mouse.click(300, 300)
    const held = await second(tab), before = await picture(tab)
    await wait(400); assert.equal(await second(tab), held, 'it stands')
    await tab.mouse.move(500, 380); await tab.mouse.down(); await tab.mouse.move(640, 420, { steps: 6 }); await tab.mouse.up()
    await tab.mouse.wheel(0, -300); await wait(300)
    assert.ok(apart(before, await picture(tab)) > 300, `${how}, a hand moves it`)
    assert.equal(await second(tab), held)
    // (the way back, stopped again at once)
    await tab.evaluate(() => { window.back = performance.now(); [...document.querySelectorAll('.sbt-ways button')].find((one) => /Carry on/.test(one.textContent)).click() })
    const took = await tab.evaluate((t) => new Promise((done) => { const look = () => (window.second() !== t ? done(performance.now() - window.back) : requestAnimationFrame(look)); look() }), held)
    const on = await second(tab)
    console.log(`  ${how}: back in ${took.toFixed(0)} ms, on from ${held.toFixed(3)} at ${on.toFixed(3)}`)
    assert.ok(took > 700 && took < 1700, `about a second: ${took}`); assert.ok(on > held && on - held < 0.3, `from the same moment: ${held}, ${on}`)
    await tab.keyboard.press('k'); await goTo(tab, held)
    assert.ok(apart(before, await picture(tab)) < 5, 'nothing of the hand is left')
    await tab.keyboard.press('k')
  }
  await tab.context().close()
})

test('a slow machine has its first music at once and the rest as it is worked out, all on the one clock', slow, async () => {
  const tab = await site.page(); await (await tab.context().newCDPSession(tab)).send('Emulation.setCPUThrottlingRate', { rate: 6 }); await open(tab); await start(tab)
  await tab.waitForFunction(() => window.sounds.length > 0, null, { timeout: 30000 }); const first = await second(tab)
  await tab.waitForFunction(() => window.second() > 9, null, { timeout: 60000 }); const { sounds, buffers } = await tab.evaluate(() => ({ sounds: window.sounds, buffers: new Set(window.sounds.map(({ when, loop }) => (loop ? when : 0))).size }))
  assert.ok(first < 3.5, `the first music at ${first.toFixed(1)} s`); assert.ok(buffers > 2, 'not all of it at one moment')
  // every small sound stands for its own second: they all agree on when second 0 was
  const { timetable } = rowOf(), hits = timetable.hits.map(([, at]) => at).sort((a, b) => a - b), whens = sounds.filter(({ loop, offset }) => !loop && !offset).map(({ when }) => when).sort((a, b) => a - b), last = hits.slice(-whens.length), shifts = whens.map((when, k) => when - last[k])
  assert.ok(whens.length > 0 && Math.max(...shifts) - Math.min(...shifts) < 0.002, JSON.stringify(shifts)); await tab.context().close()
})

test('a tab nobody looks at stops, sound and all, and waits to be asked', slow, async () => {
  const site2 = await openTimedPage({ launch: { channel: 'chromium' } })
  try {
    const tab = await site2.page(), other = await tab.context().newPage()
    const real = (p) => { const page = p._connection.toImpl(p); return page.delegate._mainFrameSession._client.send('Emulation.setFocusEmulationEnabled', { enabled: false }) }
    await tab.bringToFront(); await real(tab); await real(other)
    await open(tab); await start(tab); await tab.waitForFunction(() => window.second() > 1.5, null, { timeout: 20000 })
    await other.bringToFront(); await tab.waitForFunction(() => document.visibilityState === 'hidden', null, { timeout: 10000, polling: 200 })
    const left = await second(tab); await wait(2500)
    assert.equal(await second(tab), left)
    assert.deepEqual(await tab.evaluate(() => window.sounds.filter((one) => one.loop && !one.stopped).length), 0, 'nothing plays on')
    await tab.bringToFront(); await tab.waitForFunction(() => document.visibilityState === 'visible', null, { polling: 100 }); await wait(700)
    assert.equal(await second(tab), left, 'it goes on when it is asked to')
    assert.match(await tab.locator('.sbt-ways').innerText(), /Carry on/)
    await tab.locator('.sbt-on').click(); await tab.waitForFunction((t) => window.second() > t + 0.3, left, { timeout: 10000 })
  } finally { await site2.close() }
})

test('one without a timetable plays as it always did, and fetches nothing of this', slow, async () => {
  const tab = await site.page(); site.asked.length = 0
  await open(tab, rowOf({ timetable: false }))
  await tab.waitForSelector('.sb-presentation-controls .sb-presentation-play'); await wait(1500)
  assert.equal(await tab.locator('[data-timed]').count(), 0)
  assert.deepEqual(site.asked.filter((path) => /TimedPlayer|sound-|drive|player-/i.test(path)), [])
  assert.match(await tab.locator('.sb-presentation-steps').innerText(), /\/ 5/)
  await tab.keyboard.press('ArrowRight'); await tab.waitForFunction(() => /1 \/ 5/.test(document.querySelector('.sb-presentation-steps')?.textContent), null, { timeout: 10000 })
  await tab.context().close()
})

test('its file lost, or a timetable that is none: it plays by its steps', slow, async () => {
  const tab = await site.page({ before: (one) => one.route(/TimedPlayer/, (route) => route.abort()) })
  await tab.evaluate((row) => window.open3({ row }), rowOf()); await tab.waitForSelector('.sb-presentation-controls .sb-presentation-play', { timeout: 20000 })
  assert.equal(await tab.locator('[data-timed]').count(), 0); await tab.context().close()
  const next = await site.page()
  await next.evaluate((row) => window.open3({ row }), { ...rowOf(), timetable: { ...TABLE, steps: TABLE.steps.slice(1) } }); await next.waitForSelector('.sb-presentation-controls .sb-presentation-play', { timeout: 20000 })
  await next.context().close()
  // no sound to be had: the page's own time
  const mute = await site.page({ before: (one) => one.route(/\/sound-/, (route) => route.abort()) })
  await open(mute); await start(mute); await mute.waitForFunction(() => window.second() > 2, null, { timeout: 10000 }); await mute.context().close()
})

test('less motion: pictures that go into one another, no flight; no 3D: flat, to the end', slow, async () => {
  const calm = await site.page({ reducedMotion: 'reduce' }); await open(calm)
  await goTo(calm, 1.4); const mid = await picture(calm); await goTo(calm, 2.7); assert.ok(apart(mid, await picture(calm)) < 5, 'no flight, no drift')
  await goTo(calm, 3.6); const up = await picture(calm); await goTo(calm, 5.8); assert.ok(apart(up, await picture(calm)) < 5); assert.ok(apart(mid, up) > 300, 'in 3D all the same')
  await calm.context().close()
  const flat = await site.page({ before: (one) => one.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function own(kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest) } }) })
  await open(flat); await goTo(flat, 5); const there = await picture(flat); await goTo(flat, 7.8); assert.ok(apart(there, await picture(flat)) > 300)
  assert.match(await flat.locator('.sbt-hint').textContent(), /Drag to move/)
  await goTo(flat, 11); await flat.keyboard.press('k'); await flat.waitForFunction(() => window.second() === 13, null, { timeout: 10000 })
  await flat.context().close()
})

test('a step made for 3D whose frame is only the place of its words: without 3D it shows what it is about, with its words beside it', slow, async () => {
  const row = madeRow(), slate = JSON.parse(row.slateJSON), at = new Map(slate.nodes.map(({ options: o }) => [o.id, o]))
  row.showNarrative = false // (nothing is written under its picture while its words are in it)
  row.deck = { version: 5, style: null, decor: [], steps: row.viewpoints.map((step) => {
    const all = step.nodeIds.map((id) => at.get(id)), x = Math.min(...all.map((o) => o.xPos)), y = Math.min(...all.map((o) => o.yPos)), box = { x, y, width: Math.max(...all.map((o) => o.xPos + o.width)) - x, height: Math.max(...all.map((o) => o.yPos + o.height)) - y }
    return { layout: 'group', camera: { fill: 1, roll: 0 }, own: [], hide: [], lit: 'all', ...step, box: step.sid === 'up' ? { x: 0, y: 9000, width: 700, height: 400 } : box }
  }) }
  Object.assign(at.get('says'), { xPos: 40, yPos: 9100 }); row.slateJSON = JSON.stringify(slate); row.viewpoints = row.viewpoints.map((step) => (step.sid === 'up' ? { ...step, narrative: 'It stands up' } : step))
  const seen = (tab) => tab.evaluate(() => { const all = ['plan', 'friday', 'done'].map((id) => document.querySelector(`.sbp-host g[data-node-id="${id}"]`).getBoundingClientRect()); return { inside: all.every((r) => r.width > 10 && r.left >= -2 && r.top >= -2 && r.right <= innerWidth + 2 && r.bottom <= innerHeight + 2), said: document.querySelector('.sbt-caption')?.textContent ?? '' } })
  const flat = await site.page({ before: (one) => one.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function own(kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest) } }) })
  await open(flat, row); await start(flat); await flat.waitForFunction(() => window.second() > 6.6, null, { timeout: 30000 }); assert.deepEqual(await seen(flat), { inside: true, said: '' }, 'and no caption says them again'); { const r = await flat.evaluate(() => { const { left, top, right, bottom } = document.querySelector('.sbp-host g[data-node-id="says"] text').getBoundingClientRect(); return { left, top, right, bottom, w: innerWidth, h: innerHeight } }); assert.ok(r.right > r.left && r.left >= 0 && r.top >= 0 && r.right <= r.w && r.bottom <= r.h, `its words are on the picture: ${JSON.stringify(r)}`) } await flat.context().close()
  const tab = await site.page(); await open(tab, row); await start(tab); await tab.waitForFunction(() => window.second() > 6, null, { timeout: 30000 }); assert.equal((await seen(tab)).said, '', 'in 3D its words are in the picture'); await tab.context().close()
})

test('a long flight on the flat slate is never over an empty one: what it leaves goes as what it comes to appears', slow, async () => {
  const row = rowOf(); row.viewpoints = row.viewpoints.map((step, k, all) => (step.sid === 'end' ? { ...step, nodeIds: all[0].nodeIds, hide: ['plan', 'monday', 'friday', 'done'] } : step.sid === 'flat' ? { ...step, hide: ['sun', 'panel', 'battery', 'lamp'] } : step))
  const { from, to } = row.timetable.steps.find(({ step }) => step === 'end'), tab = await site.page(); await open(tab, row); await start(tab); await tab.keyboard.press('k'); const seen = []
  for (const part of [0, 0.25, 0.4, 0.5, 0.6, 0.75, 1]) {
    await goTo(tab, from + (to - from) * part); await tab.waitForTimeout(80)
    seen.push(await tab.evaluate(() => ['plan', 'sun'].map((id) => Number(getComputedStyle(document.querySelector(`.sbp-host g[data-node-id="${id}"]`)).opacity))))
  }
  assert.deepEqual([seen[0], seen.at(-1)], [[1, 0], [0, 1]], JSON.stringify(seen)); assert.ok(seen.every(([gone, come]) => gone + come > 0.7), JSON.stringify(seen))
  await tab.context().close()
})

test('its controls: by key, by name, on a small screen and with large text', slow, async () => {
  const tab = await site.page(); await open(tab, rowOf(), { props: { withEnd: true } })
  await tab.keyboard.press('Enter'); await tab.waitForFunction(() => window.second() > 0.2, null, { timeout: 10000 })
  assert.equal(await tab.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Pause', 'the keys are still on something')
  // (the app's own rules for every slider, in main.css, reach in here: its bar keeps its ground, its line stays easy to take hold of)
  assert.deepEqual(await tab.evaluate(() => { const line = document.querySelector('.sbt-time'), bar = getComputedStyle(line.closest('.sbt-bar')); return { bar: bar.backgroundColor, tall: getComputedStyle(line).height } }), { bar: 'rgba(14, 18, 20, 0.76)', tall: '20px' })
  await tab.keyboard.press('Space'); const at = await second(tab); await wait(300); assert.equal(await second(tab), at)
  assert.match(await tab.locator('[role=status]').textContent(), /Stopped: A slate about a lamp/)
  const go = tab.locator('.sbt-go'); assert.equal(await go.getAttribute('href'), '/new?say=Draw%20how%20a%20solar%20lamp%20works')
  await tab.keyboard.press('ArrowRight'); assert.ok(Math.abs(await second(tab) - 3) < 0.01); assert.equal(await go.getAttribute('href'), '/canvas/share?note=sun&view=3d', 'the slate, at what is on screen')
  await tab.getByRole('button', { name: 'Scenes' }).click(); await tab.locator('.sbt-scenes').getByRole('button', { name: /The plan/ }).click(); assert.ok(Math.abs(await second(tab) - 8.5) < 0.01); assert.equal(await go.count(), 0, 'no button that goes nowhere')
  await tab.keyboard.press('ArrowLeft'); assert.ok(Math.abs(await second(tab) - 3) < 0.01)
  await tab.keyboard.press('m'); assert.equal(await tab.getByRole('button', { name: 'Sound' }).getAttribute('aria-pressed'), 'false')
  await goTo(tab, 5); await tab.keyboard.press('k'); assert.equal(await tab.locator('.sbt-caption').textContent(), 'So is this.'); await tab.keyboard.press('c'); assert.equal(await tab.locator('.sbt-caption').count(), 0); await tab.keyboard.press('k')
  await goTo(tab, 13); assert.equal(await tab.locator('#its-end').count(), 1, 'the page\'s own last word'); assert.deepEqual(await tab.evaluate(() => [...document.querySelectorAll('.sbt button, .sbt input')].filter((one) => !(one.getAttribute('aria-label') || one.textContent.trim())).length), 0)
  await tab.context().close()
  for (const [width, height, text] of [[390, 844, 100], [320, 568, 100], [320, 568, 200], [1440, 810, 200]]) {
    const small = await site.page({ viewport: { width, height }, hasTouch: width < 500 })
    await small.addStyleTag({ content: `html{font-size:${text}%}` }); await open(small); await goTo(small, 5)
    const boxes = await small.evaluate(() => { const box = (one) => { const r = one.getBoundingClientRect(); return { name: one.className || one.tagName, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height } }; return { bar: box(document.querySelector('.sbt-bar')), still: box(document.querySelector('.sbt-still')), all: [...document.querySelectorAll('.sbt-bar button, .sbt-ways > *')].map(box), wide: document.documentElement.scrollWidth } })
    const said = `${width} wide, text ${text} %`
    assert.ok(boxes.wide <= width, said); assert.ok(boxes.still.bottom <= boxes.bar.top + 1 && boxes.still.top >= 0, `${said}: ${JSON.stringify(boxes.still)}`)
    for (const one of boxes.all) assert.ok(one.w >= 43.5 && one.h >= 43.5 && one.left >= 0 && one.right <= width + 0.5 && one.bottom <= height, `${said}: ${JSON.stringify(one)}`)
    if (process.env.PICTURES) await small.screenshot({ path: `${process.env.PICTURES}/small-${width}-${text}.png` })
    await small.context().close()
  }
})

/** Pictures that should have been one, side by side, for whoever looks into it. */
const keep = async (all, name) => { if (process.env.PICTURES) for (const [k, { data, info }] of all.entries()) await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toFile(`${process.env.PICTURES}/${name}-${k}.png`) }
/** How much of what is laid over the slate is not empty, of 10,000. */
const laid = (tab) => tab.evaluate(() => { const c = document.querySelector('[data-over]'), { data } = c.getContext('2d').getImageData(0, 0, c.width || 1, c.height || 1); let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 8) n += 1; return (n * 40000) / data.length })

test('gone to at once, a caret stands after its words, and a drawing without a border is drawn without one', slow, async () => {
  const row = madeRow(); row.timetable.hands = []; row.timetable.cues = [{ kind: 'draw', at: 1.8, to: 2.8, note: 'lamp' }, { kind: 'cursor', at: 8.5, to: 10, note: 'yours' }]
  // (far from all the rest on a slate of many notes, which sets aside what is out of sight: it is not drawn yet when the page writes over it)
  const slate = JSON.parse(row.slateJSON); slate.nodes.find(({ options }) => options.id === 'yours').options.xPos = 60000
  Object.assign(slate.nodes.find(({ options }) => options.id === 'lamp').options, { borderColor: '#000000', borderWidth: 0 })
  for (let i = 0; i < 160; i += 1) slate.nodes.push({ options: { ...slate.nodes[0].options, id: `more${i}`, text: `More ${i}`, xPos: (i % 16) * 320, yPos: 1200 + Math.floor(i / 16) * 200 }, relationships: { associations: [] } })
  row.slateJSON = JSON.stringify(slate); row.viewpoints = row.viewpoints.map((step) => (step.sid === 'end' ? { ...step, nodeIds: ['yours'] } : step))
  const tab = await site.page({ viewport: { width: 1440, height: 810 } }); await open(tab, row); await wait(1500); await goTo(tab, 8.8); await wait(600)
  const drawn = () => tab.evaluate(() => { const c = document.querySelector('[data-over]'), { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height), k = c.clientWidth / c.width; let left = 1e9, right = -1, dark = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 60) { const x = ((i >> 2) % c.width) * k; left = Math.min(left, x); right = Math.max(right, x); if (data[i - 1] + data[i - 2] + data[i - 3] < 60) dark += 1 } return { left, right, dark } })
  const words = await tab.evaluate(() => document.querySelector('.sbp-host g[data-node-id="yours"] text').getBoundingClientRect().right), caret = await drawn()
  assert.ok(caret.left > words - 3 && caret.right < words + 20, `the caret at ${caret.left}, the words end at ${words}`)
  await goTo(tab, 2.5); await wait(300); const drawing = await drawn(); assert.ok(drawing.right > drawing.left + 40, 'the drawing is on its way'); assert.equal(drawing.dark, 0, 'no black line around it')
  await tab.context().close()
})

test('how it was made: hands, words, notes that come and lights, and every second of it one picture', slow, async () => {
  const seconds = [0.6, 1.3, 1.9, 2.1, 2.5, 2.9, 3.1, 3.3, 3.8, 4.5, 5.3, 5.45, 5.8, 6.3, 7, 7.8, 9]
  for (const viewport of [{ width: 1440, height: 810 }, { width: 390, height: 844 }]) {
    const tab = await site.page({ viewport }); await open(tab, madeRow())
    const first = [], off = []
    for (const t of seconds) { await goTo(tab, t); first.push(await picture(tab)) }
    for (const k of [...seconds.keys()].sort((a, b) => ((a * 7) % 17) - ((b * 7) % 17))) { await goTo(tab, seconds[k]); const again = await picture(tab); off.push([seconds[k], apart(first[k], again)]); if (off.at(-1)[1] > 5) await keep([first[k], again], `apart-${viewport.width}-${seconds[k]}`) }
    console.log(`  ${viewport.width} wide, sought twice:`, off.map(([t, n]) => `${t}: ${n.toFixed(1)}`).join(', '))
    // (a word's letters may stand a part of a pixel elsewhere in the 3D's own picture of them: as many pixels as on a large screen, of fewer)
    assert.deepEqual(off.filter(([, n]) => n > (5 * 1440 * 810) / (viewport.width * viewport.height)), [])
    assert.ok(first.every((one, k) => !k || apart(one, first[k - 1], 6) > 1), 'and no two of them are the same')
    await tab.context().close()
  }
})

test('back on the flat slate nothing of the step before is left, and its words go at their own second', slow, async () => {
  const tab = await site.page(), over = () => tab.evaluate(() => [...document.querySelectorAll('[data-lift-words]')].map((one) => [one.dataset.liftWords, Number(getComputedStyle(one).opacity)]).filter(([, seen]) => seen > 0))
  await open(tab, madeRow({ words: [4.6, 9] })); await goTo(tab, 6); assert.deepEqual(await over(), [['2', 1]]); await goTo(tab, 8.45); assert.deepEqual((await over()).filter(([step]) => step === '2'), [])
  // (played over the landing: from then on they go by their own time alone)
  await open(tab, madeRow()); await goTo(tab, 4.7); await tab.keyboard.press('k'); await tab.waitForFunction(() => window.second() > 7.05, null, { timeout: 10000, polling: 'raf' }); await tab.keyboard.press('k'); assert.deepEqual(await over(), [])
  await tab.context().close()
})

test('the box of a sentence stands where it stood while the next step comes up in 3D, and goes with its step\'s words', slow, async () => {
  const row = madeRow(), { steps, cues } = row.timetable; Object.assign(steps[1], { words: [1, 4.5] }); cues.push({ kind: 'ask', at: 3.4, to: 3.7, note: 'sun', sent: 3.8, hand: 0 })
  const tab = await site.page(); await open(tab, row)
  // (its ground is the one large white thing that is laid over the slate)
  const box = async () => { await picture(tab); return tab.evaluate(() => { const c = document.querySelector('[data-over]'), { data } = c.getContext('2d').getImageData(0, 0, c.width || 1, c.height || 1); let n = 0, left = Infinity, top = Infinity; for (let i = 0; i < data.length; i += 4) if (data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250 && data[i + 3] > 200) { n += 1; left = Math.min(left, (i / 4) % c.width); top = Math.min(top, Math.floor(i / 4 / c.width)) } return { n, left, top } }) }
  await goTo(tab, 3.95); const flat = await box(); await goTo(tab, 4.2); const up = await box(); assert.ok(flat.n > 2000, JSON.stringify(flat))
  assert.ok(Math.abs(up.n - flat.n) < flat.n * 0.1 && Math.abs(up.left - flat.left) < 12 && Math.abs(up.top - flat.top) < 12, `${JSON.stringify(flat)} ${JSON.stringify(up)}`)
  await goTo(tab, 4.7); assert.ok((await box()).n < flat.n * 0.1)
  await tab.context().close()
})

test('what is replayed is nobody: nothing is asked, sent or kept, and nobody is said to be here', slow, async () => {
  const tab = await site.page(); await tab.evaluate(() => { window.calls = []; window.Meteor.callAsync = async (...all) => { window.calls.push(all); return null }; window.fetchWas = window.fetch; window.fetch = (...all) => { window.calls.push(String(all[0])); return window.fetchWas(...all) }; navigator.sendBeacon = (...all) => { window.calls.push(String(all[0])); return true }; const Socket = window.WebSocket; window.WebSocket = class extends Socket { constructor(...all) { super(...all); window.calls.push(String(all[0])) } } })
  await open(tab, madeRow()); await start(tab)
  const before = await tab.evaluate(() => ({ calls: window.calls.length, kept: JSON.stringify({ ...localStorage, ...sessionStorage }) }))
  await tab.waitForFunction(() => window.second() === 10, null, { timeout: 30000 })
  const after = await tab.evaluate(() => ({ calls: window.calls.length, kept: JSON.stringify({ ...localStorage, ...sessionStorage }), names: document.body.innerText + [...document.querySelectorAll('[aria-label]')].map((one) => one.getAttribute('aria-label')).join(' ') }))
  assert.equal(after.calls, before.calls); assert.equal(after.kept, before.kept); assert.doesNotMatch(after.names, /Mara/, 'a pointer of the replay is not a person in the room')
  await tab.context().close()
})

test('stopped in the middle, all of it stays on the slate as a hand turns it', slow, async () => {
  const tab = await site.page(); await open(tab, madeRow()); await start(tab)
  await tab.waitForFunction(() => window.second() >= 5.9, null, { timeout: 30000, polling: 'raf' }); await tab.keyboard.press('k')
  const held = await second(tab), before = await picture(tab), there = await laid(tab)
  assert.ok(there > 5, `hands and words are laid over it: ${there}`)
  assert.match(await tab.locator('.sbt-told').textContent(), /replay how this slate was made/); assert.match(await tab.locator('[role=status]').textContent(), /replay how this slate was made/)
  await tab.mouse.move(500, 380); await tab.mouse.down(); await tab.mouse.move(680, 400, { steps: 6 }); await tab.mouse.up(); await wait(300)
  assert.ok(await laid(tab) > 5); assert.ok(apart(before, await picture(tab)) > 300)
  await tab.evaluate(() => document.querySelector('.sbt-on').click()); await tab.waitForFunction((t) => window.second() !== t, held, { timeout: 5000, polling: 'raf' }); await tab.keyboard.press('k'); await goTo(tab, held)
  assert.ok(apart(before, await picture(tab)) < 5, 'the same picture again')
  await tab.context().close()
})

test('its last note is typed in where it stands, and what is typed starts a slate', slow, async () => {
  for (const [width, height] of [[1440, 810], [320, 568]]) {
    const tab = await site.page({ viewport: { width, height } }); await open(tab, madeRow()); await goTo(tab, 10); await wait(200)
    const field = tab.getByRole('textbox', { name: 'Your idea' }), go = tab.getByRole('link', { name: 'Start a slate' }), said = `${width} wide`
    assert.equal(await field.count(), 1, said); assert.equal(await field.evaluate((one) => one === document.activeElement), false, 'it takes no focus by itself')
    assert.equal(await go.getAttribute('href'), '/new')
    await field.click(); await tab.keyboard.type('Water & light k'); assert.equal(await second(tab), 10, 'its keys are letters')
    assert.equal(await go.getAttribute('href'), '/new?say=Water%20%26%20light%20k')
    const r = await field.boundingBox(), bar = await tab.locator('.sbt-foot').boundingBox(), there = await field.evaluate((one) => one.classList.contains('sbt-there'))
    assert.ok(r.x >= 0 && r.x + r.width <= width && r.y >= 0 && r.y + r.height <= height, `${said}: ${JSON.stringify(r)}`); assert.equal(there, width > 1000, `${said}: on the note where it is large enough`)
    if (there) assert.ok(r.y + r.height <= bar.y + 1)
    if (process.env.PICTURES) await tab.screenshot({ path: `${process.env.PICTURES}/end-${width}.png` })
    await tab.locator('.sbt-ways').getByRole('button', { name: 'Watch again' }).click(); await tab.waitForFunction(() => window.second() > 0.1 && window.second() < 5, null, { timeout: 5000 }); assert.equal(await field.count(), 0)
    await tab.context().close()
  }
})

test('turned upright it is seen its other way, from the same second', slow, async () => {
  const tab = await site.page({ viewport: { width: 900, height: 700 } }); await open(tab, madeRow()); await start(tab); await goTo(tab, 6); await tab.keyboard.press('k'); const held = await second(tab)
  await tab.setViewportSize({ width: 500, height: 900 }); await tab.waitForSelector('[data-play]:disabled', { timeout: 10000 }); await tab.waitForFunction((t) => document.querySelector('[data-play]:not(:disabled)') && document.querySelector('.sbt-still') && Math.abs(window.second() - t) < 0.01, held, { timeout: 30000 })
  assert.match(await tab.locator('.sbt-ways').innerText(), /Carry on/)
  const turned = await picture(tab), fresh = await site.page({ viewport: { width: 500, height: 900 } }); await open(fresh, madeRow()); await goTo(fresh, held)
  const other = await picture(fresh), off = apart(turned, other); if (off >= 5) await keep([turned, other], 'turned')
  assert.ok(off < 5, `as if it had been opened so: ${off}`); await fresh.context().close(); await tab.context().close()
})

test('less motion: no hand, no flight of a note, finished words, and lights that are on or off', slow, async () => {
  const calm = await site.page({ reducedMotion: 'reduce' }); await open(calm, madeRow())
  await goTo(calm, 0.6); assert.equal(await laid(calm), 0, 'no hand')
  await goTo(calm, 5.9); const a = await picture(calm); await goTo(calm, 6.3); assert.ok(apart(a, await picture(calm)) < 5, 'nothing is on its way')
  await calm.context().close()
})

/** What a page without a graphics card, or with one that gives up, is opened with. */
const plays = (tab) => tab.evaluate(() => document.querySelector('[data-play]')?.getAttribute('aria-label') === 'Pause')
/** Words of its own that are read on every step, in a frame of the deck's own for a phone: one box is wider than that frame, though its words are not. */
const spokenRow = (more = {}) => {
  const row = madeRow(), slate = JSON.parse(row.slateJSON)
  const add = (id, text, x, y, width) => slate.nodes.push({ options: { id, text, xPos: x, yPos: y, width, height: 80, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor: 'transparent', foregroundColor: '#1f2a24', borderWidth: 0, fontSize: 36, fontFamily: 'Arial' }, relationships: { associations: [] } })
  add('first-words', 'All of it', 700, -160, 420); add('made-words', 'The power', 0, -150, 440) // (nothing lies in the second one's box: it would be lit as that note's ground)
  row.slateJSON = JSON.stringify(slate); row.timetable = { ...row.timetable, cues: [] }
  row.deck = { version: 5, style: null, decor: [], steps: row.viewpoints.map((step, k) => ({
    layout: 'group', camera: { fill: 1, roll: 0 }, own: [], lit: 'all', ...step, box: [{ x: -100, y: -300, width: 2400, height: 1100 }, { x: -60, y: -220, width: 1200, height: 720 }, { x: 1300, y: -300, width: 1000, height: 900 }, { x: 300, y: -100, width: 900, height: 560 }][k],
    ...(k === 1 && { nodeIds: ['sun', 'lamp'], own: ['made-words'], phone: { box: { x: 0, y: -200, width: 430, height: 860 }, place: { 'made-words': { x: -6, y: -150 } } } }), ...(k === 0 && { own: ['first-words'] }), hide: [...(step.hide ?? []), 'chip', ...(k === 0 ? ['made-words', 'says'] : k === 1 ? ['first-words'] : ['first-words', 'made-words'])],
  })) }
  return { ...row, ...more }
}

test('a phone turned and turned back at once is where it was, and one that was not started can still be started', slow, async () => {
  for (const pause of [150, 700, 1500]) for (const playing of [true, false]) {
    const tab = await site.page({ viewport: { width: 390, height: 700 } }); await open(tab, madeRow()); await start(tab); await goTo(tab, 4.4); if (!playing) await tab.keyboard.press('k'); const held = await second(tab)
    await tab.setViewportSize({ width: 700, height: 390 }); await wait(pause); await tab.setViewportSize({ width: 390, height: 700 })
    await wait(400); await tab.waitForFunction(() => document.querySelector('[data-play]:not(:disabled)'), null, { timeout: 30000 }); await wait(500); const now = await second(tab)
    assert.ok(playing ? now > held : now === held, `turned back after ${pause} ms: ${held} became ${now}`); assert.equal(await plays(tab), playing, `after ${pause} ms`); if (!playing) assert.match(await tab.locator('.sbt-ways').innerText(), /Carry on/)
    await tab.context().close()
  }
  const tab = await site.page({ viewport: { width: 390, height: 700 } }); await open(tab, madeRow()); await tab.setViewportSize({ width: 700, height: 390 }); await wait(200); await tab.setViewportSize({ width: 390, height: 700 })
  await tab.waitForSelector('.sbt-start:not(:disabled)', { timeout: 30000 }); await start(tab); await tab.context().close()
})

// Headphones without a wire are heard 0.2 s late, and the card says so. The picture went back to its sound: after every start,
// after a jump to another second, and as the phone was turned. A card that needs long to wake as well was over half a second behind.
test('with sound that is heard late no picture goes back, from the start, after a jump and as the phone is turned', slow, async () => {
  for (const waking of [0, 500]) {
    const tab = await site.page({ viewport: { width: 390, height: 700 } })
    await tab.evaluate((long) => {
      const said = AudioContext.prototype.getOutputTimestamp
      AudioContext.prototype.getOutputTimestamp = function late() { const { contextTime, performanceTime } = said.call(this); return { contextTime: Math.max(0, contextTime - 0.2), performanceTime } }
      const resume = AudioContext.prototype.resume, states = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state'), made = new WeakMap(), awake = (ctx) => { if (!made.has(ctx)) made.set(ctx, performance.now()); return performance.now() - made.get(ctx) >= long }
      if (long) {
        Object.defineProperty(AudioContext.prototype, 'state', { configurable: true, get() { return awake(this) ? states.get.call(this) : 'suspended' } })
        AudioContext.prototype.resume = async function slowly() { awake(this); await new Promise((done) => { setTimeout(done, long + 20) }); return resume.call(this) }
      }
      window.back = []; window.heardLate = false
      let last = 0
      const look = () => { const t = window.second(), up = document.querySelector('[data-play]:not(:disabled)'); if (up && t < last - 0.001) window.back.push([last, t]); if (up) last = t; if (window.card?.state === 'running' && window.sounds.length) window.heardLate = true; requestAnimationFrame(look) }
      look()
    }, waking)
    await open(tab, madeRow()); await start(tab); await wait(900)
    await goTo(tab, 4.4); await wait(900); const held = await second(tab)
    await tab.setViewportSize({ width: 700, height: 390 }); await wait(150); await tab.setViewportSize({ width: 390, height: 700 }); await wait(400)
    await tab.waitForFunction(() => document.querySelector('[data-play]:not(:disabled)'), null, { timeout: 30000 }); await wait(900)
    assert.ok(await tab.evaluate(() => window.heardLate), 'its sound plays'); assert.deepEqual(await tab.evaluate(() => window.back), [], `a card that wakes in ${waking} ms`); assert.ok(await second(tab) > held)
    await tab.context().close()
  }
})

// Red once more on a busy machine (2026-12-31): 4.9001 became 4.4, and 0.45 s on it read 4.855. The sound card had stood still for half a
// second while the picture after a jump was drawn, and that long the picture was not asked to wait.
test('a sound card that stands still for a moment takes no picture back: played, stopped, turned or in full screen it is where it was', slow, async () => {
  for (const way of ['turn', 'full']) for (const stop of [false, true]) {
    const tab = await site.page({ viewport: { width: 390, height: 700 } }), where = `${way}, ${stop ? 'stopped' : 'played'}`
    // (with music, so that something is heard at every second of it)
    const row = madeRow(); row.timetable.music = rowOf().timetable.music
    await open(tab, row); await start(tab); await wait(300)
    await tab.evaluate(() => {
      window.back = []
      let last = 0
      const look = () => { const t = window.second(), up = document.querySelector('[data-play]:not(:disabled)'); if (up && t < last - 0.001) window.back.push([last, t]); if (up) last = t; requestAnimationFrame(look) }
      requestAnimationFrame(look)
    })
    // (in one breath: the card stops before anything of the new second is heard)
    assert.equal(await tab.evaluate(async () => {
      const line = document.querySelector('.sbt-time'), { card } = window
      window.back.length = 0; line.step = 'any'
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(line, '4.4'); line.dispatchEvent(new Event('input', { bubbles: true }))
      await card.suspend(); await new Promise((done) => { setTimeout(done, 700) }); await card.resume()
      return card.state
    }), 'running', where)
    await wait(30); if (stop) await tab.keyboard.press('k')
    const held = await second(tab); assert.ok(held > 4.9, `${where}: ${held}`)
    if (way === 'turn') { await tab.setViewportSize({ width: 700, height: 390 }); await wait(700); await tab.setViewportSize({ width: 390, height: 700 }) }
    else { await tab.keyboard.press('f'); await tab.waitForFunction(() => document.fullscreenElement, null, { timeout: 5000 }); await wait(700); await tab.keyboard.press('f'); await tab.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 }) }
    await wait(400); await tab.waitForFunction(() => document.querySelector('[data-play]:not(:disabled)'), null, { timeout: 30000 }); await wait(700)
    const now = await second(tab)
    assert.deepEqual(await tab.evaluate(() => window.back), [], where); assert.ok(stop ? now === held : now > held, `${where}: ${held} became ${now}`); assert.equal(await plays(tab), !stop, where)
    // and the sound goes on from the second that is on screen (sound.mjs: 0.06 s on, by when it is heard, and further where the card was slow to wake)
    if (stop) { await tab.evaluate(() => { window.sounds.length = 0 }); await tab.keyboard.press('k'); await tab.waitForFunction(() => window.sounds.some((one) => one.loop), null, { timeout: 20000 }); const from = await tab.evaluate(() => window.sounds.find((one) => one.loop).offset); assert.ok(from > held + 0.04 && from < held + 2, `${where}: held at ${held}, its sound from ${from}`) }
    await tab.context().close()
  }
})

test('silenced, it stays silent when the phone is turned, and is so from the start for somebody who silenced it before', slow, async () => {
  const says = (tab) => tab.locator('.sbt').getByRole('button', { name: 'Sound' }).getAttribute('aria-pressed'), loud = (tab) => tab.evaluate(() => (window.sounds ?? []).filter((one) => one.loop && !one.stopped).length)
  const tab = await site.page({ viewport: { width: 390, height: 700 } }); await open(tab, madeRow()); await start(tab); await tab.keyboard.press('m'); assert.equal(await says(tab), 'false')
  await tab.setViewportSize({ width: 700, height: 390 }); await tab.waitForTimeout(300); await tab.waitForFunction(() => document.querySelector('[data-play]:not(:disabled)') && window.second() > 0.3, null, { timeout: 30000 }); assert.equal(await says(tab), 'false'); assert.equal(await loud(tab), 0); await tab.context().close()
  // (by the slate's own link: this browser remembers it, for the slate's own sound too; and that one never plays beside the timetable's)
  const other = await site.page(), link = async (row, playing) => { await other.evaluate((given) => window.openLink(given), { row, sound: { on: true, music: 'first-light', effects: {} } }); await other.waitForSelector(playing, { timeout: 60000 }) }
  await link(madeRow(), '.sbt-start:not(:disabled)'); await start(other); await wait(600); assert.equal(await says(other), 'true'); await other.keyboard.press('m'); assert.equal(await says(other), 'false')
  assert.deepEqual(await other.evaluate(() => window.called.filter((name) => /[sS]ound/.test(name))), [], 'the slate\'s own sound is not even asked for')
  await link(madeRow(), '.sbt-start:not(:disabled)'); await start(other); await wait(600); assert.equal(await says(other), 'false', 'remembered'); assert.equal(await loud(other), 0); await other.keyboard.press('m'); assert.equal(await says(other), 'true')
  const { timetable: _none, ...steps } = madeRow(); await link(steps, '.sbp-host svg'); await other.waitForFunction(() => window.called.includes('presentations.getSound'), null, { timeout: 10000 }); await other.context().close()
})

test('a double press on Watch or on Carry on plays it, and does not stop it again', slow, async () => {
  for (const gap of [0, 60, 200, 500]) {
    const tab = await site.page({ viewport: { width: 390, height: 844 } }); await open(tab); const twice = async (at) => { const { x, y, width, height } = await tab.locator(at).boundingBox(); for (const after of [gap, 0]) { await tab.mouse.click(x + width / 2, y + height / 2); await wait(after) } await wait(600) }
    await twice('.sbt-start'); assert.equal(await plays(tab), true, `Watch, ${gap} ms`); await wait(300)
    await tab.mouse.click(200, 200); assert.equal(await plays(tab), false, 'a press later stops it'); await twice('.sbt-on'); await tab.waitForFunction(() => document.querySelector('[data-play]').getAttribute('aria-label') === 'Pause'); await wait(1200); assert.equal(await plays(tab), true, `Carry on, ${gap} ms`)
    await tab.context().close()
  }
})

test('a window that changes its size while it stands in 3D has the right picture at once, and later', slow, async () => {
  const from = { width: 1440, height: 810 }, to = { width: 1200, height: 700 }, fresh = await site.page({ viewport: to }); await open(fresh, madeRow()); await goTo(fresh, 5.7); await wait(400); const good = await picture(fresh)
  const tab = await site.page({ viewport: from }); await open(tab, madeRow()); await goTo(tab, 5.7); await wait(400); await tab.setViewportSize(to); await wait(700)
  const off = [apart(good, await picture(tab))]; await goTo(tab, 1); await goTo(tab, 5.7); await wait(300); off.push(apart(good, await picture(tab)))
  console.log(`  of 10,000 pixels: at once ${off[0].toFixed(1)}, away and back ${off[1].toFixed(1)}`); assert.ok(off.every((n) => n < 6), JSON.stringify(off)); await fresh.context().close(); await tab.context().close()
})

test('on every screen a step\'s own words are at full strength in the middle of their time', slow, async () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 693 }, { width: 1440, height: 810 }]) {
    const tab = await site.page({ viewport }); await open(tab, spokenRow()); const seen = []
    for (const [t, id] of [[0.5, 'first-words'], [2.8, 'made-words']]) { await goTo(tab, t); await wait(100); seen.push(await tab.evaluate((one) => Number(getComputedStyle(document.querySelector(`.sbp-host g[data-node-id="${one}"]`)).opacity), id)) }
    await goTo(tab, 5.8); await wait(100); seen.push(await tab.evaluate(() => Math.max(...[...document.querySelectorAll('[data-lift-words]')].map((one) => Number(getComputedStyle(one).opacity)))))
    assert.deepEqual(seen, [1, 1, 1], `${viewport.width} wide`); await tab.context().close()
  }
})

test('words that stand on the slate are not written under it again, the picture has the whole screen, and what is written comes with the words\' own time', slow, async () => {
  const size = (tab) => tab.evaluate(() => Math.round(document.querySelector('.sbp-host g[data-node-id="sun"]').getBoundingClientRect().width))
  const told = spokenRow(), told2 = { ...told, viewpoints: told.viewpoints.map((step, k) => ({ ...step, narrative: ['All of it', 'The power', 'It stands up', 'And this is yours.'][k] })) }
  const quiet = await site.page(); await open(quiet, { ...told2, showNarrative: false }); await goTo(quiet, 2.8); const whole = await size(quiet); await quiet.context().close()
  const tab = await site.page(); await open(tab, told2); await goTo(tab, 2.8); assert.equal(await size(tab), whole, 'as large as without a line under it')
  await goTo(tab, 0.3); await tab.keyboard.press('k'); const seen = []
  await tab.waitForFunction(() => { const t = window.second(), line = document.querySelector('.sbt-caption')?.textContent ?? ''; (window.lines ??= []).push([t, line, document.querySelector('.sbt > [aria-live=polite]').textContent]); return t > 9.2 }, null, { timeout: 30000, polling: 'raf' }); seen.push(...await tab.evaluate(() => window.lines))
  const first = (line, at) => seen.find((one) => one[at] === line)?.[0]
  assert.deepEqual([...new Set(seen.map(([, line]) => line).filter(Boolean))], ['And this is yours.'], 'only what stands nowhere on the slate'); assert.ok(first('And this is yours.', 1) > 7.95, `as its step lands: ${first('And this is yours.', 1)}`)
  assert.ok(first('It stands up', 2) > 4.55 && first('It stands up', 2) < 5, `heard as its words come: ${first('It stands up', 2)}`); assert.equal(seen.some(([, , line]) => /Step \d|\d+ of \d+/.test(line)), false)
  assert.doesNotMatch(await tab.evaluate(() => [...document.querySelectorAll('.sbp-sr')].map((one) => one.textContent).join('')), /Step \d/, 'nobody counts steps over the music')
  await tab.context().close()
})

test('it says that it can be stopped: as it begins, once more in 3D, and never again to somebody who has', slow, async () => {
  const long = rowOf(); long.timetable = { ...TABLE, seconds: 20, steps: [{ step: 'all', from: 0, to: 0 }, { step: 'near', from: 5, to: 6 }, { step: 'up', from: 7, to: 8 }, { step: 'on', from: 11, to: 12 }, { step: 'flat', from: 15, to: 16 }, { step: 'end', from: 17, to: 18 }], hits: [], cues: [] }
  const said = (tab) => tab.evaluate(() => document.querySelector('.sbt-asks')?.textContent ?? ''), at = async (tab, t) => { await goTo(tab, t); await wait(150); return said(tab) }, line = 'Press anywhere to stop and look around'
  for (const width of [1440, 320]) {
    const tab = await site.page({ viewport: { width, height: 700 } }); await open(tab, long); assert.equal(await said(tab), ''); await start(tab); await tab.waitForSelector('.sbt-asks', { timeout: 3000 })
    const box = await tab.locator('.sbt-asks').boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= width)
    assert.deepEqual([await at(tab, 1), await at(tab, 6), await at(tab, 12), await at(tab, 16.5)], [line, '', line, '']); await wait(500)
    await tab.mouse.click(width / 2, 200); assert.equal(await plays(tab), false); await tab.locator('.sbt-on').click(); await tab.waitForFunction(() => document.querySelector('[data-play]').getAttribute('aria-label') === 'Pause'); assert.equal(await at(tab, 12), '', 'who has stopped it knows')
    await tab.context().close()
  }
})

test('less motion: each finished picture fades into the next, and none goes through a dark or an empty one', slow, async () => {
  const tab = await site.page({ reducedMotion: 'reduce', viewport: { width: 1000, height: 562 } }); await open(tab, rowOf()); await start(tab); await tab.keyboard.press('k')
  for (const { step, from } of TABLE.steps.slice(1)) {
    await goTo(tab, from - 0.45); const a = await picture(tab); await goTo(tab, from + 0.6); const b = await picture(tab); await goTo(tab, from - 0.45); await tab.keyboard.press('k')
    const seen = []
    for (;;) { const png = await tab.locator('.sbt-stage').screenshot(); seen.push(await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })); if (await second(tab) > from + 0.5) break }
    await tab.keyboard.press('k')
    // (how many of 10,000 pixels are neither of the two pictures nor anything between them)
    const strange = ({ data }) => { let n = 0; for (let i = 0; i < data.length; i += 1) if (data[i] < Math.min(a.data[i], b.data[i]) - 20 || data[i] > Math.max(a.data[i], b.data[i]) + 20) n += 1; return (n * 10000) / data.length }
    const worst = Math.max(...seen.map(strange)), between = seen.filter((one) => apart(a, one) > 100 && apart(b, one) > 100).length
    console.log(`  into ${step}: ${seen.length} pictures, ${between} in between, the strangest ${worst.toFixed(1)} of 10,000`); assert.ok(worst < 60, `${step}: ${worst}`); assert.ok(between > 0, `${step}: it fades`)
  }
  assert.equal(await tab.evaluate(() => document.querySelectorAll('.sbp-host g[data-node-id="sun"]').length), 1, 'nothing of it is left'); await tab.context().close()
})

test('its last note takes a plain color and a plain font, never an address', slow, async () => {
  const row = madeRow(), slate = JSON.parse(row.slateJSON), out = []; Object.assign(slate.nodes.find(({ options }) => options.id === 'yours').options, { backgroundColor: 'url(https://tracker.example/seen.png)', foregroundColor: 'url(https://tracker.example/ink)', fontFamily: 'Arial, url(https://tracker.example/font)' }); row.slateJSON = JSON.stringify(slate)
  const tab = await site.page(); tab.on('request', (one) => { if (!one.url().startsWith(site.origin) && !/^(data|blob):/.test(one.url())) out.push(one.url()) })
  await open(tab, row); await goTo(tab, 10); await wait(600); assert.deepEqual(out, []); assert.doesNotMatch(await tab.locator('.sbt-own').evaluate((one) => one.style.cssText), /url/); await tab.context().close()
})

test('a note of any id is played, and what the page is given is checked once more before it plays', slow, async () => {
  const row = madeRow(), slate = JSON.parse(row.slateJSON); slate.nodes.push({ options: { ...slate.nodes[0].options, id: 'x"]', xPos: 2600 }, relationships: { associations: [] } }); row.slateJSON = JSON.stringify(slate)
  row.timetable.cues.push({ kind: 'type', at: 1.7, to: 2.2, note: 'x"]' }, { kind: 'type', at: 1.7, to: 2.2, note: 'gone"]' }, { kind: 'script', at: 1.8, note: 'sun' })
  Object.assign(row.timetable.scenes[0], { title: '<i>The</i> lamp', text: '<i>A slate</i>', go: { to: 'javascript:alert(1)', title: 'Press me' } })
  const n = site.errors.length, tab = await site.page(); await open(tab, row); await start(tab); await tab.waitForFunction(() => window.second() > 3, null, { timeout: 15000 }); assert.deepEqual(site.errors.slice(n).filter((line) => !/Failed to load resource/.test(line)), [])
  await goTo(tab, 2); await tab.keyboard.press('k'); assert.equal(await tab.locator('.sbt-line').textContent(), 'i A slate /i', 'plain words'); assert.equal(await tab.getByText('Press me').count(), 0); await tab.context().close()
})

test('it starts by itself after a press that came here, and in a page of somebody else only when it is pressed', slow, async () => {
  const tab = await site.page(); await tab.evaluate((given) => window.open3(given), { row: rowOf(), came: true }); await tab.waitForFunction(() => window.second() > 0.3, null, { timeout: 60000 }); assert.equal(await tab.locator('.sbt-start').count(), 0); await tab.context().close()
  const other = await site.page(); await other.evaluate(() => { document.body.innerHTML = '<iframe src="/" style="width:900px;height:600px" allow="autoplay"></iframe>' }); await other.waitForFunction(() => window.frames[0]?.isReady, null, { timeout: 30000 }); const [, frame] = other.frames()
  await frame.evaluate((given) => window.open3(given), { row: rowOf(), came: true }); await frame.waitForSelector('.sbt-start:not(:disabled)', { timeout: 60000 }); await wait(1200); assert.equal(await frame.evaluate(() => window.second()), 0, 'it waits')
  await frame.locator('.sbt-start').click(); await frame.waitForFunction(() => window.second() > 0.3, null, { timeout: 10000 }); await other.context().close()
})

test('its 3D lost on the way: it goes on flat, to its end', slow, async () => {
  for (const how of ['playing', 'stopped']) {
    const tab = await site.page({ before: (one) => one.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function own(kind, ...rest) { const got = get.call(this, kind, ...rest); if (/webgl/.test(kind) && got) (window.cards ??= new Set()).add(got); return got } }) })
    await open(tab, madeRow()); await start(tab); await tab.waitForFunction(() => window.second() > 5.4, null, { timeout: 20000 }); if (how === 'stopped') await tab.keyboard.press('k')
    assert.ok(await tab.evaluate(() => [...window.cards].filter((one) => { const lose = one.getExtension('WEBGL_lose_context'); lose?.loseContext(); return lose }).length) > 0); await wait(700)
    const flat = await tab.evaluate(() => ['plan', 'done'].map((id) => { const one = document.querySelector(`.sbp-host g[data-node-id="${id}"]`), at = one.getBoundingClientRect(), { visibility, opacity } = getComputedStyle(one); return visibility === 'visible' && Number(opacity) > 0.9 && at.width > 10 && at.left >= 0 && at.right <= innerWidth && at.top >= 0 && at.bottom <= innerHeight ? true : { visibility, opacity, ...at.toJSON() } }))
    assert.deepEqual(flat, [true, true], how)
    // (and nothing of the 3D lies over them)
    const at = await tab.evaluate(() => { const { left, top, width, height } = document.querySelector('.sbp-host g[data-node-id="done"]').getBoundingClientRect(); return { x: Math.round(left + width * 0.1), y: Math.round(top + height * 0.2) } })
    const { data: [r, g, b] } = await sharp(await tab.screenshot({ clip: { ...at, width: 1, height: 1 } })).removeAlpha().raw().toBuffer({ resolveWithObject: true }); assert.ok(Math.abs(r - 0xe2) + Math.abs(g - 0x73) + Math.abs(b - 0x6b) < 12, `${how}: ${r}, ${g}, ${b}`)
    if (how === 'stopped') await tab.keyboard.press('k'); await tab.waitForFunction(() => window.second() === 10, null, { timeout: 15000 }); await tab.context().close()
  }
})

test('while a hand has the camera its time stands, also when it was taken as it played', slow, async () => {
  const tab = await site.page(); await open(tab); await start(tab); await tab.waitForFunction(() => window.second() > 5, null, { timeout: 20000 })
  await tab.mouse.move(500, 380); await tab.mouse.down(); await tab.mouse.move(600, 400, { steps: 5 }); await wait(200); const held = await second(tab); await tab.mouse.move(700, 420, { steps: 5 }); await wait(900); assert.equal(await second(tab), held); await tab.mouse.up(); await wait(300)
  assert.equal(await second(tab), held); assert.equal(await tab.evaluate(() => window.sounds.filter((one) => one.loop && !one.stopped).length), 0, 'and it is quiet'); await tab.context().close()
})

test('at its end a press on the picture leaves it there; the time\'s line let go beside it goes on; the scenes follow their button', slow, async () => {
  const tab = await site.page({ viewport: { width: 320, height: 640 } }); await open(tab, rowOf(), { props: { withEnd: true } }); await goTo(tab, 13); await wait(800)
  assert.equal(await tab.evaluate(() => Boolean(document.elementFromPoint(160, 40)?.closest('.sbt-stage'))), true, 'the press is on the picture'); await tab.mouse.click(160, 40); await wait(500); assert.equal(await second(tab), 13)
  await tab.locator('[data-play]').click(); await tab.waitForFunction(() => window.second() > 0.2 && window.second() < 5, null, { timeout: 5000 })
  // (a thumb that slips off it: the browser takes the press away, and says nothing more)
  await tab.evaluate(() => { const line = document.querySelector('.sbt-time'); line.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7 })); line.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7 })) })
  const knob = () => tab.evaluate(() => Number(document.querySelector('.sbt-time').value)), was = await knob(); await wait(900); assert.ok(await knob() > was + 0.4, 'its knob goes along')
  await tab.keyboard.press('k'); await tab.getByRole('button', { name: 'Scenes' }).focus(); await tab.keyboard.press('Enter'); await tab.waitForSelector('.sbt-scenes'); assert.equal(await tab.locator('.sbt-still').count(), 0, 'one thing at a time')
  const list = await tab.locator('.sbt-scenes').boundingBox(), bar = await tab.locator('.sbt-bar').boundingBox(); assert.ok(list.x >= 0 && list.y >= 0 && list.x + list.width <= 320 && list.y + list.height <= bar.y, JSON.stringify([list, bar]))
  await tab.keyboard.press('Tab'); assert.equal(await tab.evaluate(() => Boolean(document.activeElement.closest('.sbt-scenes'))), true); await tab.keyboard.press('Escape'); assert.equal(await tab.locator('.sbt-scenes').count(), 0); assert.equal(await tab.locator('.sbt-still').count(), 1); await tab.context().close()
})

test('stopped, the way into the slate opens it at what is on screen, and the card is even', slow, async () => {
  const row = rowOf(); row.timetable = { ...TABLE, scenes: TABLE.scenes.map((one) => ({ ...one, text: 'A part with its real size and files', go: { to: 'slate', title: 'Open the part' } })) }
  const tab = await site.page(); await open(tab, row); await goTo(tab, 5); const go = tab.locator('a.sbt-go'); assert.match(await go.getAttribute('href'), /^\/canvas\/share\?note=(sun|panel|battery|lamp)&view=3d$/); await goTo(tab, 9.7); assert.match(await go.getAttribute('href'), /^\/canvas\/share\?note=(plan|monday|friday|done)$/)
  const even = await tab.evaluate(() => { const box = (at) => document.querySelector(at).getBoundingClientRect(), card = box('.sbt-still'), words = box('.sbt-still > div'), all = [...document.querySelectorAll('.sbt-ways > *')].map((one) => one.getBoundingClientRect()); return { left: words.left - card.left, right: card.right - Math.max(...all.map((r) => r.right)), rows: new Set(all.map((r) => Math.round(r.top))).size, over: Math.min(...all.map((r) => r.top)) - card.top, under: card.bottom - Math.max(...all.map((r) => r.bottom)) } })
  assert.ok(Math.abs(even.left - even.right) <= 2 && Math.abs(even.over - even.under) <= 2 && even.rows === 1, JSON.stringify(even)); await tab.context().close()
})

test('no error was said on the way', { skip }, () => { assert.deepEqual(site.errors.filter((line) => !/ERR_FAILED|Failed to load resource|no_webgl|3D could not be opened/.test(line)), []) })
