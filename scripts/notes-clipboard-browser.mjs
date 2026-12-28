// Notes copied on one slate and pasted on another, in a real browser with the real clipboard (2026-12-28): the app's own
// clipboard layer, photo layer, note bar and + sheet on the real engine, a page per slate. Within a slate, from tab to tab,
// a design, a drawing, a stored picture and one of another site, lines, a group, a board's card, a comment; an email's plain
// words; a slate that is only viewed; somebody else's packet; what the server is told before a paste, and one it can't be told of; one step for Undo, and the same notes on another person's
// canvas; then a finger on a 390 px phone.
//
//   node scripts/notes-clipboard-browser.mjs     (SLATEBOX_SHOTS=<dir> keeps the pictures; SLATEBOXJS_ROOT=<engine>)
//   SLATEBOX_WITHOUT_LAYER=1 leaves the layer out: what copy and paste did before it.
// Needs Playwright's Chromium and esbuild (the repo's or the engine's).
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { chromium } from 'playwright'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const APP = join(REPO, 'web/app')
const OUT = process.env.SLATEBOX_SHOTS || join(tmpdir(), 'notes-clipboard')
const WORK = join(OUT, '.harness')
const LAYER = process.env.SLATEBOX_WITHOUT_LAYER !== '1'
mkdirSync(WORK, { recursive: true })

const ui = join(APP, 'imports/ui')
writeFileSync(join(WORK, 'meteor.mjs'), `
export const Meteor = { settings: { public: { design: { on: true } } }, user: () => ({ _id: 'owner', emails: [] }), userId: () => 'owner', isClient: true, isServer: false, startup: (f) => f(), methods() {}, subscribe: () => ({ ready: () => true, stop() {} }), absoluteUrl: (p = '') => '/' + p, callAsync: async () => null, call() {}, defer: (f) => setTimeout(f) }
globalThis.Meteor = Meteor
export const Accounts = { _storedLoginToken: () => 'token' }, OAuth = {}, DDP = {}, ServiceConfiguration = { configurations: { find: () => ({ fetch: () => [] }), findOne() {} } }
export const useTracker = (f) => f()
export const Tracker = { autorun: (f) => { f({ stop() {} }); return { stop() {} } }, nonreactive: (f) => f() }
export const Random = { id: () => crypto.randomUUID().replaceAll('-', '').slice(0, 17), secret: () => crypto.randomUUID() }
class Collection { find() { return { fetch: () => [], fetchAsync: async () => [], count: () => 0 } } findOne() {} async findOneAsync() {} allow() {} deny() {} }
export const Mongo = { Collection }
export const Session = { get() {}, set() {} }
export const ReactiveVar = class { constructor(v) { this.v = v } get() { return this.v } set(v) { this.v = v } }
export const check = () => {}, Match = new Proxy({}, { get: () => () => {} })
export const EJSON = { stringify: JSON.stringify, parse: JSON.parse, clone: structuredClone }
export default Meteor
`)
writeFileSync(join(WORK, 'entry.jsx'), `
import React from 'react'
import { createRoot } from 'react-dom/client'
import { useAtomValue, useSetAtom } from 'jotai'
import cloneDeep from 'lodash-es/cloneDeep.js'
import { Slatebox } from 'slateboxjs'
import 'slateboxjs/style.css'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import './meteor.mjs'
import { globalMessage } from ${JSON.stringify(join(ui, 'jotai/atoms.js'))}
import { attachWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { hideInFiles } from ${JSON.stringify(join(ui, 'common/hiddenNotes.mjs'))}
import PhotoLayer from ${JSON.stringify(join(ui, 'components/photos/PhotoLayer.jsx'))}
${LAYER ? `import NotesClipboard from ${JSON.stringify(join(ui, 'components/clipboard/NotesClipboard.jsx'))}` : 'const NotesClipboard = () => null'}
import StyleBar from ${JSON.stringify(join(ui, 'components/stylebar/StyleBar.jsx'))}
import AddTools from ${JSON.stringify(join(ui, 'components/stylebar/AddTools.jsx'))}

const phone = innerWidth < 600
const asked = new URLSearchParams(location.search), reads = asked.get('reads') === '1', mayCopy = !reads || asked.get('copy') === '1'
window.sent = []
window.arrived = []
const arrive = async (from) => { if (window.away) throw new Error('away'); if (window.slow) await new Promise((done) => { setTimeout(done, window.slow) }); window.arrived.push([from, (window.slate.v2 ?? window.slate).nodes.allNodes.length]) }
function Page() {
  const body = React.useRef(null)
  const [slate, setSlate] = React.useState(null)
  const [frame, setFrame] = React.useState(null)
  const [tick, setTick] = React.useState(0)
  const said = useAtomValue(globalMessage), say = useSetAtom(globalMessage)
  window.said = said?.visible ? said.text : ''
  React.useEffect(() => {
    (async () => {
      const made = await new Slatebox.slate({ container: 'slateCanvas', name: asked.get('slate'), viewPort: { allowDrag: true, useInertiaScrolling: false, showGrid: false }, containerStyle: { backgroundColor: '#ffffff' }, contextToolbar: 'host', showbirdsEye: false },
        { onInitCollaboration: async () => null, onSelectionFrame: setFrame, isReadOnly: () => reads, onSlateChanged: (...given) => { window.sent.push(...structuredClone(JSON.parse(JSON.stringify(given.flat(3))))); setTick((n) => n + 1) } }).init()
      made.options.id = 'id-' + asked.get('slate')
      window.slate = made
      window.playBoard = async (editable) => {
        const workshop = ${JSON.stringify({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId: 'tray' }], quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] }, behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })}
        const board = attachWorkshop(made.v2, workshop, { origin: { x: 760, y: 420 }, readOnly: !editable })
        await board.whenDrawn()
        window.stopHiding?.()
        window.stopHiding = hideInFiles(made.v2, 'main', () => ['answer'])
        return board
      }
      setSlate(made)
    })()
  }, [])
  const updateNode = (pkgs, nodes) => {
    const packages = nodes.flatMap((node) => (typeof pkgs === 'function' ? pkgs(node) : pkgs).map((pkg) => { const own = cloneDeep(pkg); own.data.id = node.options.id; return own }))
    slate.collab.invoke(packages)
    slate.collab.send(packages)
    setTick((n) => n + 1)
  }
  return (
    <ThemeProvider theme={createTheme({ typography: { fontFamily: 'Manrope, system-ui, sans-serif' } })}>
      <div ref={body} style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
        <div id="slateCanvas" tabIndex={0} style={{ position: 'absolute', inset: 0 }} />
        {slate && !reads && <StyleBar slate={slate} frame={frame} editable simple={phone} updateNode={updateNode} updateLine={() => {}} boards={[]} tick={tick} onBarTick={() => {}} />}
        {slate && !reads && <PhotoLayer slate={slate} body={body} phone={phone} updateNode={updateNode} />}
        {slate && <NotesClipboard slate={slate} mayCopy={mayCopy} mayPaste={!reads} arrive={arrive} />}
        {slate && !reads && <div style={{ position: 'absolute', right: 16, bottom: 16, zIndex: 4 }}><AddTools slate={slate} simple={phone} onAdded={() => {}} selectedNotes={() => []} /></div>}
        <textarea id="mail" aria-label="An email" style={{ position: 'absolute', left: 8, bottom: 8, width: 180, height: 60, zIndex: 5 }} />
        <p id="chat" style={{ position: 'absolute', left: 200, bottom: 0, zIndex: 5 }}>words in the chat</p>
        {said?.visible && <div role="status" style={{ position: 'absolute', left: 12, right: 12, top: 12, margin: 'auto', maxWidth: 420, background: '#1c1f26', color: '#fff', padding: '10px 14px', borderRadius: 8, zIndex: 6, fontFamily: 'system-ui' }}>{said.text}{said.action && <button data-said-action="" onClick={() => { say({ visible: false, text: '' }); said.action.run() }} style={{ marginLeft: 12 }}>{said.action.label}</button>}</div>}
      </div>
    </ThemeProvider>
  )
}
createRoot(document.getElementById('app')).render(<Page />)
`)
const engine = realpathSync(process.env.SLATEBOXJS_ROOT || join(APP, 'node_modules/slateboxjs'))
console.log(`engine ${engine} ${readFileSync(join(engine, 'dist/BUILD.json'), 'utf8').replace(/\s+/g, ' ')}`)
const holder = [REPO, APP, engine].find((root) => existsSync(join(root, 'node_modules/esbuild')))
assert.ok(holder, 'needs esbuild (the engine has it)')
const esbuild = createRequire(join(holder, 'package.json'))('esbuild')
const engineEntries = JSON.parse(readFileSync(join(engine, 'package.json'), 'utf8')).exports
const file = (base) => ['', '.mjs', '.js', '.jsx', '/index.js', '/index.jsx'].map((end) => base + end).find((path) => existsSync(path) && statSync(path).isFile())
const asMeteor = { name: 'as-meteor', setup(build) {
  build.onResolve({ filter: /^meteor\// }, () => ({ path: join(WORK, 'meteor.mjs') }))
  build.onResolve({ filter: /^\/(imports|enterprise)\// }, ({ path }) => ({ path: file(join(path.startsWith('/imports/') ? APP : REPO, path)) }))
  // (Meteor reads the file itself, whatever the package lists)
  build.onResolve({ filter: /^stylis\/dist\// }, ({ path }) => ({ path: realpathSync(join(APP, 'node_modules', path)) }))
  build.onResolve({ filter: /^\/(images|fonts)\// }, ({ path }) => ({ path, external: true }))
  build.onResolve({ filter: /^slateboxjs(\/|$)/ }, ({ path }) => { const entry = engineEntries[`.${path.slice('slateboxjs'.length)}`]; const way = entry?.import ?? entry; return { path: join(engine, typeof way === 'string' ? way : way.default) } })
  build.onResolve({ filter: /^react(-dom)?(\/|$)/ }, ({ path, pluginData }) => (pluginData?.mine ? undefined : build.resolve(path, { resolveDir: APP, kind: 'import-statement', pluginData: { mine: true } })))
} }
await esbuild.build({
  entryPoints: ['entry.jsx'], absWorkingDir: WORK, bundle: true, splitting: true, format: 'esm', outdir: 'built', logLevel: 'error', jsx: 'automatic', nodePaths: [join(APP, 'node_modules')], plugins: [asMeteor],
  define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' }, loader: { '.js': 'jsx', '.woff2': 'dataurl', '.woff': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
})

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAEklEQVR4nGNo+E8cZBhVSF+FAHnXK0hibtNEAAAAAElFTkSuQmCC', 'base64')
const PHOTO = `/files/2026/12/27/u_${'a'.repeat(17)}_${'b'.repeat(17)}.png`
const app = express()
app.get('/', (_req, res) => res.type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Slate</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/built/entry.css"></head><body><div id="app"></div><script type="module" src="/built/entry.js"></script></body></html>'))
app.use('/built', express.static(join(WORK, 'built')))
app.get(/^\/(files|elsewhere)\//, (_req, res) => res.type('png').send(PNG))
const server = app.listen(0, '127.0.0.1')
await new Promise((ok) => server.once('listening', ok))
const origin = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch(process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {})
const step = (words) => console.log(`ok  ${words}`)
const errors = []
const NO_RELAY = /^WebSocket connection to 'ws:\/\/localhost:1234\//
async function open(context, slate, query = '') {
  const page = await context.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !/status of 404|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_CERT|ERR_CONNECTION/.test(message.text()) && !NO_RELAY.test(message.text())) errors.push(message.text()) })
  // (nothing here is asked of another site: a font by such an address is told, with the notes that name it)
  await page.route(/^https:/, async (route) => {
    const fonts = await page.evaluate(() => (window.slate?.v2 ?? window.slate)?.nodes.allNodes.map(({ id, options }) => `${id}: ${options.fontFamily}`)).catch(() => [])
    errors.push(`${slate} asked ${route.request().url()} (${fonts?.join(', ')})`)
    return route.fulfill({ contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: '' })
  })
  await page.goto(`${origin}/?slate=${slate}${query}`)
  await page.waitForFunction(() => window.slate?.v2)
  await page.waitForTimeout(700)
  return page
}
const shot = (page, name) => page.screenshot({ path: join(OUT, `${name}.png`) })
const draw = (page, notes, lines = []) => page.evaluate(async ({ notes: given, lines: joined }) => {
  const slate = window.slate.v2 ?? window.slate
  const made = given.map((options) => slate.addNode({ vectorPath: 'rectangle', width: 160, height: 80, fontSize: 16, backgroundColor: '#ffe27a', ...options }))
  await Promise.all(made.map((node) => node.ready))
  for (const [from, to, data] of joined) slate.getNode(from).relationships.addAssociation(slate.getNode(to), data)
  await slate.pagesReady
  await new Promise((done) => { setTimeout(done, 700) })
}, { notes, lines })
const select = (page, ids) => page.evaluate((picked) => { const slate = window.slate.v2 ?? window.slate; document.activeElement?.blur?.(); slate.selectNodes(picked.map((id) => slate.getNode(id)), false) }, ids)
const read = (page) => page.evaluate(() => {
  const slate = window.slate.v2 ?? window.slate
  return {
    notes: slate.nodes.allNodes.map(({ options: o, id, svgGroup }) => ({ ...JSON.parse(JSON.stringify(o)), id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, drawn: Boolean(svgGroup?.node?.isConnected) })),
    lines: slate.nodes.allNodes.flatMap((node) => [...node.relationships.assocMap.values()].filter((line) => line.parentId === node.id).map(({ parentId, childId, label, lineColor }) => ({ parentId, childId, label, lineColor }))),
    picked: slate.getSelectedNodes().map((node) => node.id),
  }
})
const copy = async (page) => { await page.bringToFront(); await page.keyboard.press('ControlOrMeta+c'); await page.waitForTimeout(150) }
const paste = async (page) => { await page.bringToFront(); await page.keyboard.press('ControlOrMeta+v'); await page.waitForTimeout(900) }
const undo = async (page) => { await page.evaluate(() => (window.slate.v2 ?? window.slate).undo()); await page.waitForTimeout(700) }
const said = (page) => page.evaluate(() => window.said)
const byText = (state, text) => state.notes.filter((note) => note.text === text)

const DRAWING = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#b03a2e"/><rect x="12" y="12" width="16" height="16" fill="#fff"/></svg>'
const WORK_NOTES = [
  { id: 'plan', x: 300, y: 200, text: 'Order the roof tiles', groupId: 'roof', solidKind: 'add', solidThickness: 30, solidForm: 'glass' },
  { id: 'then', x: 560, y: 200, text: 'Book the scaffold', groupId: 'roof', backgroundColor: '#9bd3ae', borderColor: '#1f6f43', borderWidth: 3 },
  { id: 'art', x: 300, y: 340, width: 90, height: 90, text: '', svgContent: DRAWING },
  { id: 'photo', x: 420, y: 340, width: 90, height: 90, text: '', image: PHOTO, imageOrigWidth: 10, imageOrigHeight: 10, photo: { url: PHOTO, width: 10, height: 10, alt: 'The old roof' } },
]
const LINES = [['plan', 'then', { label: 'first', lineColor: '#b03a2e' }]]

try {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] })
  const a = await open(context, 'Roof')
  await draw(a, WORK_NOTES, LINES)
  await shot(a, '1-the-slate')

  // ---- within one slate: as it always was, a little to the side ----
  await select(a, ['plan', 'then', 'art', 'photo'])
  const mine = (await read(a)).notes
  await copy(a)
  await paste(a)
  let state = await read(a)
  assert.equal(state.notes.length, 8, 'four notes more')
  assert.deepEqual(byText(state, 'Order the roof tiles').map((note) => [note.x, note.y]), [[300, 200], [320, 220]])
  assert.equal(state.lines.length, 2, 'the line between them too')
  await paste(a)
  assert.deepEqual(byText(await read(a), 'Order the roof tiles').map((note) => note.x), [300, 320, 340], 'the next one further')
  await undo(a)
  assert.equal((await read(a)).notes.length, 8)
  await undo(a)
  assert.equal((await read(a)).notes.length, 4, 'each paste is one step')
  step('within a slate: beside where they were, each paste one step of Undo')

  // ---- another slate, another tab ----
  const b = await open(context, 'Launch')
  await draw(b, [{ id: 'own', x: 20, y: 20, text: 'Already here' }])
  await b.bringToFront()
  await b.mouse.move(700, 450)
  await b.evaluate(() => { window.sent = [] })
  await paste(b)
  state = await read(b)
  assert.equal(state.notes.length, 5, 'the four notes are on the other slate')
  const [plan] = byText(state, 'Order the roof tiles'), [then] = byText(state, 'Book the scaffold')
  assert.deepEqual([then.x - plan.x, then.backgroundColor, then.borderColor, then.borderWidth], [260, '#9bd3ae', '#1f6f43', 3])
  assert.deepEqual([plan.solidKind, plan.solidThickness, plan.solidForm], ['add', 30, 'glass'])
  assert.ok(plan.groupId && plan.groupId === then.groupId && plan.groupId !== 'roof', 'a group of their own')
  assert.deepEqual(state.lines, [{ parentId: plan.id, childId: then.id, label: 'first', lineColor: '#b03a2e' }])
  assert.match(state.notes.find((note) => note.svgContent)?.svgContent ?? '', /<circle/)
  assert.deepEqual(state.notes.find((note) => note.image)?.photo?.alt, 'The old roof')
  // everything else a note holds is what it was, but for what names the other slate
  const whole = (note) => Object.fromEntries(Object.entries(note).filter(([key]) => !['id', 'x', 'y', 'xPos', 'yPos', 'groupId', 'svgString'].includes(key)).map(([key, value]) => [key, key === 'svgContent' ? value.replace(' xmlns:xlink="http://www.w3.org/1999/xlink"', '') : value]).sort(([one], [two]) => (one < two ? -1 : 1)))
  const arrived = state.notes.filter(({ id }) => id !== 'own'), changed = []
  for (const [at, note] of mine.entries()) { const was = whole(note), is = whole(arrived[at]); for (const key of new Set([...Object.keys(was), ...Object.keys(is)])) if (JSON.stringify(was[key]) !== JSON.stringify(is[key])) changed.push(`${note.id} ${key}: ${JSON.stringify(was[key])?.slice(0, 160)} -> ${JSON.stringify(is[key])?.slice(0, 160)}`) }
  assert.deepEqual(changed, [])
  assert.ok(state.notes.every((note) => note.drawn))
  assert.ok(!state.notes.some((note) => WORK_NOTES.some(({ id }) => id === note.id)), 'no id of the first slate')
  assert.equal(state.picked.length, 4, 'they are selected')
  const spot = await b.evaluate(() => { const p = (window.slate.v2 ?? window.slate).clientToWorld({ x: 700, y: 450 }); return { x: p.x, y: p.y } })
  const pasted = state.notes.filter((note) => note.id !== 'own'), left = Math.min(...pasted.map((n) => n.x)), right = Math.max(...pasted.map((n) => n.x + n.width)), top = Math.min(...pasted.map((n) => n.y)), bottom = Math.max(...pasted.map((n) => n.y + n.height))
  assert.ok(Math.abs((left + right) / 2 - spot.x) < 2 && Math.abs((top + bottom) / 2 - spot.y) < 2, 'under the mouse')
  assert.equal(await said(b), '')
  await shot(b, '2-on-another-slate')
  step('another tab: looks, 3D, group, line, drawing and picture, under the mouse')

  // seen by others: what was sent draws the same notes on somebody else's canvas
  const sent = await b.evaluate(() => window.sent)
  const c = await open(context, 'Launch')
  await c.evaluate(async (packages) => { (window.slate.v2 ?? window.slate).collab.invoke(packages.filter((pkg) => pkg?.type)); await new Promise((done) => { setTimeout(done, 900) }) }, sent)
  const seen = await read(c)
  assert.deepEqual(seen.notes.map((note) => note.id).sort(), pasted.map((note) => note.id).sort())
  assert.equal(seen.lines.length, 1)
  await c.close()
  await b.bringToFront()
  await undo(b)
  assert.deepEqual((await read(b)).notes.map((note) => note.id), ['own'], 'one Undo takes all of it off')
  step('everyone on the slate sees them, and one Undo takes them off')

  // ---- an email, and the chat ----
  await b.locator('#mail').click()
  await b.keyboard.press('ControlOrMeta+v')
  assert.equal(await b.locator('#mail').inputValue(), 'Order the roof tiles\nBook the scaffold\nThe old roof')
  assert.equal((await read(b)).notes.length, 1, 'nothing lands on the canvas')
  await a.bringToFront()
  await select(a, ['plan'])
  await a.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('#chat')); getSelection().removeAllRanges(); getSelection().addRange(range) })
  await copy(a)
  assert.equal(await a.evaluate(() => navigator.clipboard.readText()), 'words in the chat', 'marked text is copied as text')
  await a.evaluate(() => getSelection().removeAllRanges())
  step('an email gets the words, and marked text is still copied as text')

  // (from here on each part stands by itself: one that fails is told, and the others are still walked)
  const failed = []
  const part = async (words, walk) => {
    for (let n = 0; n < 6 && (await read(b)).notes.length > 1; n += 1) await undo(b)
    try { await walk(); step(words) } catch (error) { failed.push(words); console.log(`NOT ok  ${words}\n${String(error?.message ?? error).slice(0, 700)}`); for (const [n, page] of browser.contexts().flatMap((one) => one.pages()).entries()) await shot(page, `failed-${failed.length}-${n}`).catch(() => {}) }
  }
  await b.evaluate(() => document.activeElement.blur()) // (the email's field had the keys)
  // ---- a photo copied after the notes, and the notes after a photo ----
  await part('a photo or notes: what was copied last', async () => {
    await select(a, ['plan'])
    await copy(a)
    await a.evaluate(async (bytes) => navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(atob(bytes), (x) => x.charCodeAt(0))], { type: 'image/png' }) })]), PNG.toString('base64'))
    const uploads = []
    await b.route('**/sbupload/**', (route) => { uploads.push(1); return route.fulfill({ json: { message: 'not here' } }) })
    await paste(b)
    assert.equal(uploads.length > 0, true, 'the photo is what is pasted')
    assert.equal(byText(await read(b), 'Order the roof tiles').length, 0)
    await a.bringToFront()
    await copy(a)
    await paste(b)
    assert.equal(byText(await read(b), 'Order the roof tiles').length, 1, 'copied last, pasted')
    await undo(b)
  })

  // ---- a design ----
  await part('a design arrives as a design', async () => {
    await draw(a, [
      { id: 'page', x: 1200, y: 0, width: 400, height: 500, text: '', backgroundColor: '#fff7e6', page: { v: 1, unit: 'px', w: 400, h: 500 }, pageName: 'Flyer' },
      { id: 'head', x: 1230, y: 40, width: 340, height: 80, text: 'Roof day', pageId: 'page', partName: 'Headline', fontSize: 40, backgroundColor: '#fff7e6' },
    ])
    await select(a, ['page'])
    await copy(a)
    await b.bringToFront()
    await b.mouse.move(600, 400)
    await paste(b)
    state = await read(b)
    const front = state.notes.find((note) => note.page), head = byText(state, 'Roof day')[0]
    assert.ok(front && head && head.pageId === front.id, 'the page with what is on it')
    assert.deepEqual([head.x - front.x, head.y - front.y, front.pageName, head.partName], [30, 40, 'Flyer', 'Headline'])
    assert.ok(await b.evaluate((id) => (window.slate.v2 ?? window.slate).pages.withParts([(window.slate.v2 ?? window.slate).getNode(id)]).length === 2, front.id), 'and it is a page there')
    await shot(b, '3-a-design')
    await undo(b)
  })

  // ---- a board's card, a comment ----
  await part('a card arrives as a plain note, said in a sentence; a comment stays', async () => {
    await draw(a, [{ id: 'card', x: 300, y: 500, text: 'Call the roofer' }, { id: 'lane', x: 300, y: 600, text: 'This week' }, { id: 'remark', x: 700, y: 500, text: 'Is this right?', isComment: true, createdBy: 'user-77' }])
    await a.evaluate(() => {
      const slate = window.slate.v2 ?? window.slate
      slate.setDragPolicy({ governs: (node) => (node.id === 'card' ? { canMove: true, canEditText: true } : node.id === 'lane' ? { canMove: false, canEditText: true } : null), onEnd: () => ({ accept: false }) })
    })
    // (the canvas selects a board's card by itself, never with others)
    await select(a, ['card'])
    await copy(a)
    await paste(b)
    state = await read(b)
    assert.deepEqual(state.notes.map((note) => note.text).sort(), ['Already here', 'Call the roofer'])
    assert.equal(await said(b), "The card arrived as a plain note, without the board's rules.")
    await undo(b)
    await select(a, ['lane'])
    await copy(a)
    assert.match(await said(a), /belongs to the board here/)
    await select(a, ['remark', 'plan'])
    await copy(a)
    await paste(b)
    assert.deepEqual((await read(b)).notes.map((note) => note.text).sort(), ['Already here', 'Order the roof tiles'])
    await undo(b)
    await select(a, ['remark'])
    await copy(a)
    assert.match(await said(a), /Comments stay on their slate/)
  })

  // ---- a slate that is only viewed ----
  await part('a viewed slate: copied where the slate may be, never pasted on', async () => {
    await select(a, ['plan'])
    await copy(a)
    const viewed = await open(context, 'Public', '&reads=1&copy=1')
    await paste(viewed)
    assert.equal((await read(viewed)).notes.length, 0)
    assert.match(await said(viewed), /only view this slate/)
    await draw(viewed, [{ id: 'theirs', x: 100, y: 100, text: 'Free to copy' }])
    await select(viewed, ['theirs'])
    await copy(viewed)
    await paste(b)
    assert.equal(byText(await read(b), 'Free to copy').length, 1, 'copied from a slate that may be copied')
    await undo(b)
    const closed = await open(context, 'Private', '&reads=1')
    await draw(closed, [{ id: 'theirs', x: 100, y: 100, text: 'Not to copy' }])
    await select(closed, ['theirs'])
    await copy(closed)
    assert.match(await said(closed), /can't be copied/)
    await paste(b)
    assert.equal(byText(await read(b), 'Not to copy').length, 0)
    await undo(b)
  })

  // ---- somebody else's packet ----
  await part('somebody else\'s packet brings no script, no address and no picture of another site', async () => {
    const crafted = Buffer.from(JSON.stringify({ v: 1, notes: [{ id: 'n1', x: 0, y: 0, width: 100, height: 60, text: 'from outside', image: 'https://elsewhere.invalid/t.png', svgContent: '<svg xmlns="http://www.w3.org/2000/svg" onload="window.ran=1"><script>window.ran=1</script><rect width="5" height="5"/></svg>', link: { data: 'javascript:window.ran=1' } }] })).toString('base64')
    const asked = []
    b.on('request', (request) => { if (/elsewhere/.test(request.url())) asked.push(request.url()) })
    await b.bringToFront()
    await b.evaluate((packed) => {
      const data = new DataTransfer()
      data.setData('text/html', `<div data-slatebox-notes="${packed}"><p>from outside</p></div>`)
      document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
    }, crafted)
    await b.waitForTimeout(900)
    state = await read(b)
    assert.equal(byText(state, 'from outside').length, 1)
    assert.deepEqual([byText(state, 'from outside')[0].image, byText(state, 'from outside')[0].link, await b.evaluate(() => window.ran), asked], [undefined, undefined, undefined, []])
    assert.equal(await said(b), '1 picture could not come along.')
    await undo(b)
    // the same picture, copied in this browser, is the note's own
    await draw(a, [{ id: 'web', x: 900, y: 500, text: 'web', image: `${origin}/elsewhere/barn.png`, imageOrigWidth: 10, imageOrigHeight: 10 }])
    await select(a, ['web'])
    await copy(a)
    await paste(b)
    assert.equal(byText(await read(b), 'web')[0].image, `${origin}/elsewhere/barn.png`)
    await undo(b)
  })

  // ---- the slate they are from, told before they are drawn ----
  await part('the server is told which slate they are from before a note is drawn, and without it none is', async () => {
    await b.evaluate(() => { window.arrived.length = 0 })
    await select(a, ['plan'])
    await copy(a)
    await paste(b)
    assert.deepEqual([await b.evaluate(() => window.arrived), byText(await read(b), 'Order the roof tiles').length], [[['id-Roof', 1]], 1])
    await undo(b)
    await b.evaluate(() => { window.away = true })
    await paste(b)
    assert.equal(byText(await read(b), 'Order the roof tiles').length, 0)
    assert.match(await said(b), /need a connection to Slatebox/)
    await shot(b, '6-no-connection')
    await b.evaluate(() => { window.away = false; window.slow = 3500 })
    // a slow answer is said, and can be called off: nothing comes later either
    await paste(b)
    await b.locator('[data-said-action]').waitFor({ timeout: 6000 })
    assert.match(await said(b), /^Waiting for Slatebox/)
    await shot(b, '6b-waiting')
    await b.locator('[data-said-action]').click()
    await b.waitForTimeout(3000)
    assert.deepEqual([byText(await read(b), 'Order the roof tiles').length, await said(b)], [0, 'Nothing was pasted.'])
    await b.evaluate(() => { window.slow = 0; window.arrived.length = 0 })
    await a.bringToFront()
    await paste(a)
    assert.deepEqual(await a.evaluate(() => window.arrived), [], 'on their own slate nobody is asked')
    await undo(a)
  })

  // ---- a quiz's answer, before it is shown ----
  await part('what a board still hides is in neither form of the clipboard, and the page says so', async () => {
    const quiz = await open(context, 'Quiz', '&reads=1&copy=1')
    await draw(quiz, [{ id: 'question', x: 300, y: 200, text: 'What is six times seven?' }, { id: 'answer', x: 300, y: 340, text: 'Forty-two' }], [['question', 'answer', { label: 'It is 42' }]])
    const shown = async (editable) => {
      await quiz.evaluate(async (may) => { window.board?.destroy(); window.board = await window.playBoard(may) }, editable)
      await quiz.waitForTimeout(500)
      return quiz.evaluate(() => window.slate.v2.nodes.one('answer').svgGroup.node.getAttribute('opacity'))
    }
    const taken = async (ids) => { await quiz.evaluate(() => navigator.clipboard.writeText('before')); await select(quiz, ids); await copy(quiz); return quiz.evaluate(async () => { const [item] = await navigator.clipboard.read(); const read = async (type) => (item.types.includes(type) ? (await item.getType(type)).text() : ''); const html = await read('text/html'); return { text: await read('text/plain'), packet: atob(/data-slatebox-notes="([^"]+)"/.exec(html)?.[1] ?? '') } }) }
    assert.equal(await shown(false), '0', 'a reader does not see it')
    let got = await taken(['question', 'answer'])
    assert.match(got.text, /six times seven/)
    for (const form of [got.text, got.packet]) assert.doesNotMatch(form, /forty-two|42/i)
    assert.match(await said(quiz), /1 note copied\. .*1 note stays hidden until its board is answered\./)
    got = await taken(['answer'])
    assert.deepEqual([got.text, got.packet], ['before', ''], 'alone it is not copied at all')
    assert.equal(await said(quiz), '1 note stays hidden until its board is answered.')
    const faint = Number(await shown(true))
    assert.ok(faint > 0 && faint < 1, `who may edit sees it faint: ${faint}`)
    got = await taken(['question', 'answer'])
    assert.match(got.text, /Forty-two/)
    assert.match(await said(quiz), /This copy also holds notes a board still hides/)
    await shot(quiz, '3b-quiz-editor')
    await quiz.close()
  })

  // ---- a phone ----
  await part('a phone: Copy in the note\'s bar, Paste in the + sheet', async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] })
    const one = await open(phone, 'Roof')
    await one.locator('.sb-add').tap()
    assert.equal(await one.getByRole('button', { name: 'Paste', exact: true }).count(), 0, 'nothing copied yet, nothing offered')
    await one.keyboard.press('Escape')
    await one.locator('#sb-add-sheet').getByRole('button', { name: /close/i }).tap({ timeout: 2000 }).catch(() => {})
    await draw(one, [{ id: 'plan', x: 60, y: 200, text: 'Order the roof tiles' }, { id: 'then', x: 60, y: 340, text: 'Book the scaffold' }], LINES)
    await select(one, ['plan', 'then'])
    await one.waitForTimeout(400)
    await shot(one, '4-phone-bar')
    await one.getByRole('button', { name: /^Copy 2 notes/ }).tap()
    await one.waitForTimeout(400)
    assert.match(await said(one), /2 notes copied\. Paste them on any slate\./)
    await shot(one, '5-phone-copied')
    const two = await open(phone, 'Launch')
    await two.locator('.sb-add').tap()
    await two.waitForTimeout(300)
    await shot(two, '6-phone-add')
    const button = two.getByRole('button', { name: 'Paste', exact: true })
    const box = await button.boundingBox()
    assert.ok(Math.min(box.width, box.height) >= 43.5, `a finger's size, ${JSON.stringify(box)}`)
    await button.tap()
    await two.waitForTimeout(1200)
    state = await read(two)
    assert.deepEqual([state.notes.length, state.lines.length], [2, 1])
    await shot(two, '7-phone-pasted')
    // one note: its bar still fits, Copy with it, and a second paste adds to the first
    await two.locator('#sb-add-sheet').getByRole('button', { name: /close/i }).tap({ timeout: 2000 }).catch(() => {})
    await select(two, [state.notes[0].id])
    await two.waitForTimeout(500)
    await shot(two, '8-phone-one-note')
    for (const el of await two.locator('.sb-style-bar .sb-phone-btn').all()) { const at = await el.boundingBox(); assert.ok(at.width >= 43.5 && at.height >= 43.5 && at.x >= 0 && at.x + at.width <= 390, JSON.stringify(at)) }
    await two.getByRole('button', { name: 'Copy this note' }).tap()
    await two.waitForTimeout(400)
    await two.locator('.sb-add').tap()
    await two.getByRole('button', { name: 'Paste', exact: true }).tap()
    await two.waitForTimeout(1200)
    assert.equal((await read(two)).notes.length, 3)
    await phone.close()
  })
  await context.close()
  assert.deepEqual(failed, [])
  assert.deepEqual(errors, [])
  step('no error on any page')
} finally {
  await browser.close()
  server.close()
}
