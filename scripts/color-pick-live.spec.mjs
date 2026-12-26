// Colors while they are picked, in the real app with two people on the slate, at 1440 and 390: a drawing on a page and a
// note's custom color follow the picker, the network stays quiet meanwhile, the color is saved and reaches the other person once,
// one Undo takes it back, and a page left in the middle of a pick keeps it. (Every place and Escape: color-pick.spec.mjs.)
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:18741 npx playwright test color-pick-live.spec.mjs
// The app runs with the design studio on (SLATEBOX_DESIGN=1). SLATEBOX_SHOTS=<dir> saves pictures.
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { pageAndNotes } from './fixtures/color-pick/notes.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
const DEVICES = { 1440: { viewport: { width: 1440, height: 900 } }, 390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } }
const drag = (last) => [...Array.from({ length: 19 }, (_, i) => `#${(20 + i * 11).toString(16).padStart(2, '0')}40${(240 - i * 9).toString(16).padStart(2, '0')}`), last]
const lower = (value) => String(value).toLowerCase()

async function ready(page) {
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1500 }).catch(() => {})
  await page.getByRole('button', { name: 'Close conversation' }).click({ timeout: 4000 }).catch(() => {})
}
/** What the page says to the servers: saves and other calls to the app, and what goes to the room, in the order they went. */
function wires(page) {
  const said = []
  page.on('websocket', (socket) => socket.on('framesent', ({ payload }) => {
    const text = String(payload)
    if (/"msg\\?":\\?"(ping|pong)/.test(text) || text === '2' || text === '3') return
    const method = /"method\\?":\\?"([^"\\]+)/.exec(text)?.[1]
    said.push(method ?? `${new URL(socket.url()).port}: ${typeof payload === 'string' ? text.slice(0, 90) : `${payload.length} bytes`}`)
  }))
  return said
}
const stored = (page) => page.evaluate(() => window.Meteor.callAsync('slates.open', { shareId: window.location.pathname.split('/').pop() }).then((found) => found?.slateBase?.nodes ?? []).catch(() => []))
const color = (page, id, read) => page.evaluate(([note, how]) => { const o = window.slate.v2.nodes.one(note)?.options; return String((how === 'drawing' ? o?.artwork?.tokens?.main : o?.backgroundColor) ?? '').toLowerCase() }, [id, read])

/** A slate with an invitation and two notes on it, as its owner sees it, and the same slate in front of a second person. */
async function two(browser, width) {
  const owner = await (await browser.newContext(DEVICES[width])).newPage(), errors = []
  owner.on('pageerror', (error) => errors.push(error.message))
  const said = wires(owner)
  await owner.goto(ORIGIN + '/new?empty=1')
  await owner.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await ready(owner)
  await owner.evaluate(async (nodes) => {
    const { slate } = window, now = JSON.parse(slate.exportJSON())
    await slate.loadJSON(JSON.stringify({ ...now, nodes: nodes.map((node) => ({ relationships: { associations: [] }, ...node })) }))
    slate.v2.emitSlateChange('onNodeColorChanged', { id: 'n1' })
  }, pageAndNotes())
  await expect.poll(async () => (await stored(owner)).length, { timeout: 40000 }).toBeGreaterThan(8)
  await owner.reload(); await ready(owner)
  await owner.waitForFunction(() => Boolean(window.slate.v2.nodes.one('inv-bird')), null, { timeout: 60000 })
  const slateId = await owner.evaluate(() => window.slate.v2.options.id)
  const { accessKey } = await owner.evaluate((id) => window.Meteor.callAsync('slateAccess.configureLink', { slateId: id, type: 'unlisted', permission: 'EDIT' }), slateId)
  const other = await (await browser.newContext(DEVICES[1440])).newPage()
  other.on('pageerror', (error) => errors.push(error.message))
  await other.goto(`${ORIGIN}/canvas/${accessKey}`); await ready(other)
  await other.waitForFunction(() => Boolean(window.slate.v2.nodes.one('inv-bird')), null, { timeout: 60000 })
  await owner.waitForTimeout(2500)
  return { owner, other, said, errors }
}
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null)
const select = async (page, id) => { await page.evaluate((note) => { const { v2 } = window.slate; const it = v2.nodes.one(note); v2.selectNodes([]); if (it.options.pageId) v2.enterGroup(it.options.groupId, it); else v2.selectNodes([it]); v2.fitToContent?.() }, id); await page.locator('.sb-style-bar').waitFor({ timeout: 20000 }) }

for (const width of [1440, 390]) {
  test(`${width}px: a drawing takes each color of the picker, the other person the last one, and one Undo takes it back`, async ({ browser }) => {
    const { owner, other, said, errors } = await two(browser, width), input = '[data-thing-color]'
    await select(owner, 'inv-bird')
    await owner.getByRole('toolbar').getByRole('button', { name: /^Colors/ }).first().click()
    await owner.locator(input).waitFor()
    expect(await owner.locator(input).inputValue()).toBe('#c8372d')
    await owner.waitForTimeout(1200)
    await shot(owner, `${width}-before`)
    said.length = 0
    const looks = await owner.evaluate(async ([where, list]) => {
      const el = document.querySelector(where), seen = []
      for (const one of list) {
        el.value = one
        el.dispatchEvent(new Event('input', { bubbles: true }))
        await new Promise((done) => { setTimeout(done, 50) })
        seen.push([window.slate.v2.nodes.one('inv-bird').options.artwork.tokens.main.toLowerCase(), document.querySelector('#slateCanvas [data-node-id="inv-bird"]').outerHTML])
      }
      return seen
    }, [input, drag('#2a7fba')])
    const during = [...said]
    expect(looks.map(([main]) => main), 'the drawing has each color').toEqual(drag('#2a7fba'))
    expect(new Set(looks.map(([, drawn]) => drawn)).size, 'and shows it').toBe(20)
    expect(during, 'nothing goes out while it is picked').toEqual([])
    expect(await color(other, 'inv-bird', 'drawing')).toBe('#c8372d')
    await shot(owner, `${width}-picking`)

    await owner.evaluate((where) => document.querySelector(where).dispatchEvent(new Event('change', { bubbles: true })), input)
    await expect.poll(() => color(other, 'inv-bird', 'drawing'), { timeout: 15000 }).toBe('#2a7fba')
    await expect.poll(async () => (await stored(owner)).find(({ options }) => options.id === 'inv-bird').options.artwork.tokens.main.toLowerCase(), { timeout: 15000 }).toBe('#2a7fba')
    await owner.waitForTimeout(1500)
    const saves = said.filter((one) => /^slates\.(update|save|patch|insert)/.test(one))
    console.log(`${width}px, sent after the picker closed: ${JSON.stringify(said)}`)
    expect(saves.length, `one save: ${said.join(', ')}`).toBeLessThanOrEqual(1)
    await shot(other, `${width}-other`)

    await owner.evaluate(() => window.slate.undoRedo.undo())
    await expect.poll(() => color(owner, 'inv-bird', 'drawing')).toBe('#c8372d')
    await expect.poll(() => color(other, 'inv-bird', 'drawing'), { timeout: 15000 }).toBe('#c8372d')

    // left in the middle of a pick: what was seen as chosen is kept
    if (!(await owner.locator(input).count())) { await select(owner, 'inv-bird'); await owner.getByRole('toolbar').getByRole('button', { name: /^Colors/ }).first().click() }
    await owner.locator(input).waitFor()
    await owner.evaluate(async ([where, list]) => { const el = document.querySelector(where); for (const one of list) { el.value = one; el.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((done) => { setTimeout(done, 50) }) } }, [input, ['#884400', '#118844']])
    await owner.goto('about:blank')
    await expect.poll(async () => (await stored(other)).find(({ options }) => options.id === 'inv-bird')?.options.artwork.tokens.main.toLowerCase(), { timeout: 20000 }).toBe('#118844')
    expect(errors).toEqual([])
  })
}

test('1440px: a note takes its custom color under the pointer; Escape puts the old one back, on both screens', async ({ browser }) => {
  const { owner, other, said, errors } = await two(browser, 1440)
  await select(owner, 'n1')
  const start = await color(owner, 'n1')
  await owner.getByRole('toolbar').getByRole('button', { name: 'Fill color' }).click()
  await owner.locator('.sb-plus').last().click()
  await owner.locator('.react-colorful__saturation').waitFor()
  const box = await owner.locator('.react-colorful__saturation').boundingBox(), held = []
  await owner.mouse.move(box.x + box.width - 6, box.y + 8); await owner.mouse.down()
  await owner.waitForTimeout(1200)
  said.length = 0
  for (let i = 1; i <= 20; i += 1) { await owner.mouse.move(box.x + box.width - 6 - i * 4, box.y + 8 + i * 4); await owner.waitForTimeout(50); held.push(await color(owner, 'n1')) }
  expect(new Set(held).size).toBeGreaterThan(17)
  // (where the pointer is goes to the room, as ever: over the bar too)
  console.log(`a note, sent while it was picked: ${JSON.stringify(said)}`)
  expect(said.filter((one) => /^slates\./.test(one))).toEqual([])
  await shot(owner, 'note-picking')
  await owner.mouse.up()
  await owner.keyboard.press('Escape')
  await expect.poll(() => color(owner, 'n1')).toBe(start)
  await owner.waitForTimeout(1500)
  expect(await color(other, 'n1')).toBe(start)
  expect(errors).toEqual([])
})

test('a page and its contrasting labels save once, reach the other person and survive reload', async ({ browser }) => {
  const { owner, other, said, errors } = await two(browser, 1440)
  await select(owner, 'inv')
  await owner.getByRole('toolbar').getByRole('button', { name: /look|colors/i }).first().click()
  const input = owner.locator('[data-page-color]').first()
  await input.waitFor({ state: 'attached' })
  await owner.waitForTimeout(1100)
  const before = await color(owner, 'inv')
  expect(before).toBe('#f7efe2')
  said.length = 0
  const preview = await input.evaluate(async (el) => {
    const paints = []
    for (const value of ['#113244', '#336677', '#10202b']) {
      el.value = value
      el.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((done) => { setTimeout(done, 90) })
      paints.push(window.slate.v2.nodes.one('inv').options.backgroundColor.toLowerCase())
    }
    return paints
  })
  expect(preview).toEqual(['#113244', '#336677', '#10202b'])
  expect(await color(other, 'inv')).toBe(before)
  expect(said.filter((one) => /^slates\./.test(one))).toEqual([])
  await input.evaluate((el) => el.dispatchEvent(new Event('change', { bubbles: true })))
  await expect.poll(() => color(other, 'inv'), { timeout: 15000 }).toBe('#10202b')
  await expect.poll(async () => (await stored(owner)).find((n) => n.options.id === 'inv')?.options.backgroundColor.toLowerCase(), { timeout: 20000 }).toBe('#10202b')
  await owner.waitForTimeout(1600)
  expect(said.filter((one) => /^slates\.(update|save|patch|insert)/.test(one))).toHaveLength(1)
  await owner.reload()
  await ready(owner)
  await expect.poll(() => color(owner, 'inv')).toBe('#10202b')
  expect(errors).toEqual([])
})
