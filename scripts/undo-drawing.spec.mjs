// An undo drawn on an open canvas (imports/api/client/drawPutBack.mjs, SlateOperationListener.jsx) by the real engine: the
// page has the slate as a sync left it, draws the receipts the undo saved, and then holds what the server stored: a
// divider 6 high, each of the lines between the same two notes, a gradient, a note's place among the others. Needs no
// running app: it serves this checkout's files, as phone-connect.spec.mjs does.
// Run: npx playwright test -c scripts/playwright.config.mjs undo-drawing.spec.mjs
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript' }

test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})

let server, origin
test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '')
    if (!path) return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><body style="margin:0"><div id="slate" style="width:1200px;height:800px"></div>')
    const file = join(root, path)
    try {
      if (!file.startsWith(root)) throw new Error('outside')
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  origin = `http://127.0.0.1:${server.address().port}`
})
test.afterAll(() => new Promise((done) => server.close(done)))

// The slate, the sync and its undo, on the server's own code (node:test's world needs a process of its own).
const SERVER = `
import { sync, text, undo, world } from './scripts/import-undo-world.mjs'
const w = world({ after() {} })
const agent = await w.principalFor(['slates:read', 'slates:write'])
const slate = w.slate('demo')
const box = (id, x, y, extra) => ({ options: { id, text: id, xPos: x, yPos: y, width: 180, height: 100, ...extra }, relationships: { associations: [] } })
slate.nodes.unshift(box('rule', 40, 320, { width: 900, height: 6, text: '' , groupId: 'g' }))
slate.nodes.splice(1, 0, box('wash', 60, 420, { backgroundColor: '90-#ffffff-#000000', fontSize: 700, text: 'W', width: 1500, height: 1200 }))
const welcome = slate.nodes.find((n) => n.options.id === 'welcome')
welcome.relationships.associations.push({ id: 'welcome->second~2', parentId: 'welcome', childId: 'second', label: 'backup path', lineDash: 'dashed' }, { id: 'welcome->wash', parentId: 'welcome', childId: 'wash', label: 'and' }, { id: 'rule->wash', parentId: 'welcome', childId: 'rule', label: 'under' })
const base = await text(w, agent)
await sync(w, agent, base, 'flowchart LR\\n  welcome["Welcome!"]\\n')
const after = structuredClone(slate.nodes), runs = w.runRows.docs().length
await undo(w, agent)
process.stdout.write('\\n@@' + JSON.stringify({ after, runs: w.runRows.docs().slice(runs).map(({ plan, putBack }) => ({ plan, putBack })), stored: slate.nodes }))
process.exit(0)
`

test('an open canvas draws what an undo put back as it was stored', async ({ page }) => {
  const out = execFileSync(process.execPath, ['--import', './scripts/one-engine.mjs', '--import', './scripts/enterprise-resolve.mjs', '--input-type=module', '-e', SERVER], { cwd: root, encoding: 'utf8' })
  const made = JSON.parse(out.slice(out.lastIndexOf('\n@@') + 3))
  expect(made.after.map((node) => node.options.id)).toEqual(['welcome'])
  expect(made.stored.length).toBe(4)
  await page.goto(origin)
  const drawn = await page.evaluate(async ({ after, runs }) => {
    const { default: SlateboxJS } = await import('/web/app/node_modules/slateboxjs/dist/slateboxjs.mjs')
    const { drawPutBack } = await import('/web/app/imports/api/client/drawPutBack.mjs')
    const sent = []
    const slate = SlateboxJS('#slate', { viewPort: { originalWidth: 1200, originalHeight: 800 }, events: { onSlateChanged: (pkg) => sent.push(pkg?.type) } })
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: after }))
    await new Promise((done) => { setTimeout(done, 300) })
    sent.length = 0
    for (const run of runs) if (run.putBack) await drawPutBack({ slate, putBack: run.putBack, as: 'others' })
    await new Promise((done) => { setTimeout(done, 300) })
    const { nodes } = JSON.parse(typeof slate.exportJSON === 'function' ? slate.exportJSON() : JSON.stringify(slate.export()))
    return { nodes, sent, paths: document.querySelectorAll('#slate svg path').length }
  }, made)
  expect(drawn.sent, 'nothing is sent or saved: the server holds it').toEqual([])
  const read = (nodes) => nodes.map(({ options: o, relationships }) => ({
    id: o.id, text: o.text, x: o.xPos, y: o.yPos, width: o.width, height: o.height, fill: o.backgroundColor ?? null, font: o.fontSize ?? null,
    lines: (relationships?.associations ?? []).map((line) => [line.id, line.parentId, line.childId, line.label ?? '', line.lineDash ?? null]),
  }))
  const [have, want] = [read(drawn.nodes), read(made.stored)]
  expect(have.map((node) => node.id)).toEqual(want.map((node) => node.id))
  expect(have.map((node) => node.lines.map((line) => line.slice(0, 4)))).toEqual(want.map((node) => node.lines.map((line) => line.slice(0, 4))))
  for (const id of ['rule', 'wash', 'second']) {
    const [a, b] = [have, want].map((nodes) => nodes.find((node) => node.id === id))
    expect([a.text, a.x, a.y], id).toEqual([b.text, b.x, b.y])
    // (the canvas gives a note its defaults for what it never stored, as when it loads one)
    for (const key of ['width', 'height', 'fill', 'font']) if (b[key] !== null) expect(a[key], `${id} ${key}`).toBe(b[key])
  }
  expect(want.find((node) => node.id === 'rule').height).toBe(6)
})
