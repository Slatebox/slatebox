// A slate an outside agent makes, from the agent's call to the person's screen: the answer shows the agent the slate it
// drew (server/mcp/slate-sight.mjs), and it opens at a beginning that can be read, on a phone and on a laptop, with one
// press to see all of it, one to go back, and the person's own last view the next time (common/first-view.mjs). The same
// drawing made by the person opens whole, as always.
//   SLATEBOX_ORIGIN=http://localhost:3000 npx playwright test scripts/agent-slate-opens.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { removeDisposable, signUpDisposable } from './spec-public-slate.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://localhost:3000', SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(300000)

const BRANCHES = ['Money', 'Place', 'People', 'Permits', 'Suppliers', 'Opening day']
const MAP = `mindmap\n  root((Second bakery))\n${BRANCHES.map((b) => `    ${b}\n${Array.from({ length: 5 }, (_, i) => `      ${b} step ${i + 1}`).join('\n')}`).join('\n')}`
const FLOW = `flowchart LR\n${Array.from({ length: 22 }, (_, i) => `  s${i}[Step number ${i + 1}] --> s${i + 1}[Step number ${i + 2}]`).join('\n')}`

let context = null, owner = null, token = null, rpcId = 0
const made = {}
const call = (page, method, ...input) => page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a), [method, input])
async function rpc(method, params) {
  const answer = await fetch(`${ORIGIN}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }) })
  const text = await answer.text()
  return JSON.parse(text.startsWith('{') ? text : text.split('\n').find((line) => line.startsWith('data:')).slice(5)).result
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300000)
  context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  owner = await context.newPage()
  await signUpDisposable(owner, ORIGIN, 'agentslate')
  token = (await call(owner, 'apiTokens.create', { name: 'agent slate probe', scopes: ['slates:read', 'slates:write'] }, { teamId: await owner.evaluate(() => window.Meteor.user()?.orgId ?? null) })).token
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '2.0' } })
  for (const [name, mermaid] of [['map', MAP], ['flow', FLOW]]) {
    made[name] = await rpc('tools/call', { name: 'import_mermaid', arguments: { name: `Agent ${name}`, mermaid } })
    made[`own ${name}`] = await call(owner, 'slates.importMermaid', { name: `Own ${name}`, mermaid })
  }
})
test.afterAll(async () => { try { await removeDisposable(owner) } finally { await context.close() } })

/** What the canvas shows: the zoom, and which notes are whole in sight. */
const seen = (page) => page.evaluate(() => {
  const engine = window.slate.v2, v = engine.canvas.viewbox(), box = engine.element.getBoundingClientRect(), zoom = box.width / v.width, high = box.height / zoom
  const notes = engine.nodes.allNodes.map((n) => n.options)
  const inside = notes.filter((o) => { const x = o.x ?? o.xPos, y = o.y ?? o.yPos; return x >= v.x && y >= v.y && x + o.width <= v.x + v.width && y + o.height <= v.y + high })
  const sizes = notes.map((o) => o.fontSize).sort((a, b) => a - b)
  return { zoom, letters: sizes[sizes.length >> 1] * zoom, all: notes.length, inside: inside.map((o) => o.text), view: [v.x, v.y, v.width].map(Math.round) }
})
async function open(page, shareId) {
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 20, null, { timeout: 90000 })
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 2500 }).catch(() => {})
  await page.waitForTimeout(2500)
  return seen(page)
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const whole = (page) => page.getByRole('button', { name: 'See the whole slate' })

test('the answer shows the agent the slate it drew', async () => {
  for (const name of ['map', 'flow']) {
    const { content, structuredContent, isError } = made[name]
    expect(isError, JSON.stringify(content).slice(0, 400)).toBeFalsy()
    const picture = content.find((block) => block.type === 'image')
    expect(picture?.mimeType).toBe('image/png')
    const png = Buffer.from(picture.data, 'base64')
    expect(png.length).toBeGreaterThan(5000)
    expect(png.length).toBeLessThan(600 * 1024)
    if (SHOTS) writeFileSync(`${SHOTS}/agent-saw-${name}.png`, png)
    expect(structuredContent.sight).toContain('The picture is the whole slate, as large as a laptop shows it.')
  }
  expect(made.map.structuredContent.sight).toContain('How to draw more on it.')
  expect(made.flow.structuredContent.sight).not.toContain('How to draw more on it.')
})

for (const [device, viewport] of [['phone', { width: 390, height: 844 }], ['laptop', { width: 1440, height: 900 }]]) {
  test(`on a ${device} it opens readable; one press shows all, one goes back, and the last view is kept`, async () => {
    const page = await context.newPage()
    await page.setViewportSize(viewport)
    const id = made.flow.structuredContent.result.shareId
    const first = await open(page, id)
    await shot(page, `${device}-1-opens`)
    expect(first.letters).toBeGreaterThanOrEqual(10.9)
    expect(first.inside).toContain('Step number 1')
    expect(first.inside.length).toBeLessThan(first.all)
    await expect(whole(page)).toBeVisible()

    await whole(page).click()
    await expect(page.getByRole('button', { name: 'Back to the start' })).toBeVisible()
    await page.waitForTimeout(800)
    expect((await seen(page)).inside.length).toBe(first.all)
    await shot(page, `${device}-2-whole`)

    await page.getByRole('button', { name: 'Back to the start' }).click()
    await page.waitForTimeout(800)
    const back = await seen(page)
    expect(Math.abs(back.zoom / first.zoom - 1)).toBeLessThan(0.05)
    expect(back.inside).toContain('Step number 1')

    // the person looks elsewhere: the button, pressed once, is gone, and the slate opens there the next time
    await page.mouse.move(viewport.width / 2, viewport.height / 2)
    await page.mouse.wheel(300, 0)
    await expect(whole(page)).toHaveCount(0)
    await page.waitForTimeout(1200)
    const moved = await seen(page)
    expect(moved.view).not.toEqual(back.view)
    const again = await open(page, id)
    await shot(page, `${device}-3-next-time`)
    for (const i of [0, 1, 2]) expect(Math.abs(again.view[i] - moved.view[i])).toBeLessThan(moved.view[2] * 0.05)
    await expect(whole(page)).toHaveCount(0)
    // a view kept where no note stands any more (the agent drew the slate anew) is not taken up: never an empty canvas
    await page.evaluate((slate) => localStorage.setItem('slatebox:last-view', JSON.stringify([{ id: slate, x: 90000, y: 90000, width: 800, height: 600, seen: true }])), id)
    expect((await open(page, id)).inside).toContain('Step number 1')
    await expect(whole(page)).toBeVisible()
    await page.evaluate(() => localStorage.removeItem('slatebox:last-view'))
    await page.close()
  })
}

test('a phone turned on its side, and a canvas that changes size, still show the beginning; in 3D the button is away', async () => {
  const page = await context.newPage()
  const id = made.flow.structuredContent.result.shareId
  await page.addInitScript(() => localStorage.removeItem('slatebox:last-view'))
  await page.setViewportSize({ width: 390, height: 844 })
  expect((await open(page, id)).inside).toContain('Step number 1')
  for (const [name, size] of [['turned', { width: 844, height: 390 }], ['back', { width: 390, height: 844 }], ['lower', { width: 390, height: 700 }]]) {
    await page.setViewportSize(size)
    await page.waitForTimeout(1500)
    await shot(page, `phone-${name}`)
    expect((await seen(page)).inside, name).toContain('Step number 1')
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, id)
  await expect(whole(page)).toBeVisible()
  await page.locator('.sb-solid-switch button[aria-label="3D"]').click()
  await expect(page.locator('.sb-solid-stage[data-settled]')).toBeVisible({ timeout: 60000 })
  await shot(page, 'laptop-3d')
  await expect(whole(page)).toBeHidden()
  await page.close()
})

test('a mind map opens on a phone with its middle and its whole first ring; a person\'s own opens whole', async () => {
  const page = await context.newPage()
  await page.setViewportSize({ width: 390, height: 844 })
  const map = await open(page, made.map.structuredContent.result.shareId)
  await shot(page, 'phone-map')
  for (const text of ['Second bakery', ...BRANCHES]) expect(map.inside).toContain(text)
  await expect(whole(page)).toBeVisible()
  for (const name of ['own map', 'own flow']) {
    const own = await open(page, made[name].shareId)
    await shot(page, `phone-${name.replace(' ', '-')}`)
    expect(own.inside.length, name).toBe(own.all)
    await expect(whole(page)).toHaveCount(0)
  }
  await page.close()
})
