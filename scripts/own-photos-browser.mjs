// Your own photos in a real browser (2026-12-21): the app's own PhotoLayer, note bar, + sheet and Photos by link panel on
// the real engine, against the real upload handler, photo cleaner and photo-link page, with their stores in memory. A photo
// is pasted from the real clipboard, several are dropped, some are picked with the buttons, one is replaced, one is
// described; then the same with a finger on a 390 px phone; then guests add theirs through a link and the slate's editor
// puts them on it. Each step is checked and kept as a picture.
//
//   node scripts/own-photos-browser.mjs        (SLATEBOX_SHOTS=<dir> keeps the pictures; SLATEBOXJS_ROOT=<engine>)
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
import { photoUpload } from '../web/app/server/photos/upload.mjs'
import { createPhotoLinks } from '../web/app/server/photos/links.mjs'
import { photoLinksRouter } from '../web/app/server/photos/links-http.mjs'
import { cleanPhoto } from '../web/app/server/common/photo-clean.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { uploadKey } from '../web/app/server/common/upload-keys.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { memoryStores } from './photo-link-stores.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const APP = join(REPO, 'web/app')
const OUT = process.env.SLATEBOX_SHOTS || join(tmpdir(), 'own-photos')
const WORK = join(OUT, '.harness')
mkdirSync(WORK, { recursive: true })
const appRequire = createRequire(join(APP, 'package.json'))
const sharp = appRequire('sharp')
const multer = appRequire('multer')

// ---- the page: the app's own components on the real engine -------------------------------------------

const ui = join(APP, 'imports/ui')
writeFileSync(join(WORK, 'meteor.mjs'), `
export const Meteor = { settings: { public: { design: { on: true, photoLinks: true } } }, user: () => ({ _id: 'owner', emails: [] }), userId: () => 'owner', isClient: true, isServer: false, startup: (f) => f(), methods() {}, subscribe: () => ({ ready: () => true, stop() {} }), absoluteUrl: () => location.origin + '/', defer: (f) => setTimeout(f), Error: class extends Error {},
  callAsync: async (id, input) => { const answer = await fetch('/act', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, input }) }); const body = await answer.json(); if (!answer.ok) throw Object.assign(new Error(body.message), { reason: body.message }); return body },
  call() {} }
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
import cloneDeep from 'lodash-es/cloneDeep.js'
import { Slatebox } from 'slateboxjs'
import 'slateboxjs/style.css'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import './meteor.mjs'
import PhotoLayer from ${JSON.stringify(join(ui, 'components/photos/PhotoLayer.jsx'))}
import LinkPhotosDialog from ${JSON.stringify(join(ui, 'components/photos/LinkPhotosDialog.jsx'))}
import StyleBar from ${JSON.stringify(join(ui, 'components/stylebar/StyleBar.jsx'))}
import AddTools from ${JSON.stringify(join(ui, 'components/stylebar/AddTools.jsx'))}

const phone = innerWidth < 600
function Page() {
  const body = React.useRef(null)
  const [slate, setSlate] = React.useState(null)
  const [frame, setFrame] = React.useState(null)
  const [tick, setTick] = React.useState(0)
  const [links, setLinks] = React.useState(false)
  React.useEffect(() => {
    (async () => {
      const made = await new Slatebox.slate({ container: 'slateCanvas', name: 'Garden party', viewPort: { allowDrag: true, useInertiaScrolling: false, showGrid: false }, containerStyle: { backgroundColor: '#ffffff' }, contextToolbar: 'host', showbirdsEye: false, showMultiSelect: false, showUndoRedo: true, showZoom: false, allowCollaboration: true, autoResizeNodesBasedOnText: false, enabled: true },
        { onInitCollaboration: async () => null, onSelectionFrame: setFrame, onSlateChanged: () => setTick((n) => n + 1) }).init()
      window.slate = made
      window.links = setLinks
      setSlate(made)
    })()
  }, [])
  // as Canvas.jsx sends every change of the bar's: invoked here, one step for Undo, then sent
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
        {slate && <StyleBar slate={slate} frame={frame} editable simple={phone} updateNode={updateNode} updateLine={() => {}} boards={[]} tick={tick} onBarTick={() => {}} />}
        {slate && <PhotoLayer slate={slate} body={body} phone={phone} updateNode={updateNode} />}
        {slate && <div style={{ position: 'absolute', right: 16, bottom: 16, zIndex: 4 }}><AddTools slate={slate} simple={phone} onAdded={() => {}} selectedNotes={() => []} /></div>}
        {links && <LinkPhotosDialog shareId="demo" onClose={() => setLinks(false)} />}
      </div>
    </ThemeProvider>
  )
}
createRoot(document.getElementById('app')).render(<Page />)
`)
const engine = process.env.SLATEBOXJS_ROOT || realpathSync(join(APP, 'node_modules/slateboxjs'))
const holder = [REPO, APP, engine].find((root) => existsSync(join(root, 'node_modules/esbuild')))
assert.ok(holder, 'needs esbuild (the engine has it)')
const esbuild = createRequire(join(holder, 'package.json'))('esbuild')
const engineEntries = JSON.parse(readFileSync(join(engine, 'package.json'), 'utf8')).exports
const file = (base) => ['', '.mjs', '.js', '.jsx', '/index.js', '/index.jsx'].map((end) => base + end).find((path) => existsSync(path) && statSync(path).isFile())
// Meteor's packages (a stand-in) and root paths, the engine by its own entries, and one React for the page and the engine
const asMeteor = { name: 'as-meteor', setup(build) {
  build.onResolve({ filter: /^meteor\// }, () => ({ path: join(WORK, 'meteor.mjs') }))
  build.onResolve({ filter: /^\/(imports|enterprise)\// }, ({ path }) => ({ path: file(join(path.startsWith('/imports/') ? APP : REPO, path)) }))
  build.onResolve({ filter: /^\/(images|fonts)\// }, ({ path }) => ({ path, external: true }))
  build.onResolve({ filter: /^slateboxjs(\/|$)/ }, ({ path }) => { const entry = engineEntries[`.${path.slice('slateboxjs'.length)}`]; const way = entry?.import ?? entry; return { path: join(engine, typeof way === 'string' ? way : way.default) } })
  build.onResolve({ filter: /^react(-dom)?(\/|$)/ }, ({ path, pluginData }) => (pluginData?.mine ? undefined : build.resolve(path, { resolveDir: APP, kind: 'import-statement', pluginData: { mine: true } })))
} }
await esbuild.build({
  entryPoints: ['entry.jsx'], absWorkingDir: WORK, bundle: true, splitting: true, format: 'esm', outdir: 'built', logLevel: 'error', jsx: 'automatic', nodePaths: [join(APP, 'node_modules')], plugins: [asMeteor],
  define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' }, loader: { '.js': 'jsx', '.woff2': 'dataurl', '.woff': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
})

// ---- the server: the real handlers, in memory ---------------------------------------------------------

const stored = new Map()
let n = 0
const files = {
  clean: (bytes) => cleanPhoto(bytes),
  async store({ userId, bytes, ext }) { const key = uploadKey(String(userId).padEnd(17, 'x'), `R${String(++n).padStart(16, '0')}`, ext); stored.set(key, bytes); return { key, url: `/files/${key}` } },
  async remove(key) { stored.delete(key) },
  async letGo(key) { stored.delete(key) },
}
const world = makeExecWorld()
const { stores, rows } = memoryStores()
const links = createPhotoLinks({ ...stores, files, token: () => `browser${String(++n).padStart(25, '0')}`, id: () => `photo${++n}`, keyed: async (text) => Buffer.from(text).toString('base64url') })
Object.assign(world.deps, { photoLinks: links, photoAllowed: (url) => typeof url === 'string' && url.startsWith('/files/'), appOrigin: () => origin,
  resolveSlateForUser: async (shareId, userId) => { const slate = world.slate(shareId); return slate ? { slate, canRead: true, canEdit: slate.userId === userId } : null } })
const registry = createAppRegistry({ deps: world.deps, photoLinks: true })
const person = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'slates:share'] }
let slow = 0
let failNext = false
const app = express()
app.get('/', (_req, res) => res.type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Photos</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/built/entry.css"></head><body style="margin:0"><div id="app"></div><script type="module" src="/built/entry.js"></script></body></html>'))
app.use('/built', express.static(join(WORK, 'built')))
app.get(/^\/files\/(.+)$/, (req, res) => { const bytes = stored.get(req.params[0]); return bytes ? res.type(req.params[0].endsWith('png') ? 'png' : 'jpeg').send(bytes) : res.sendStatus(404) })
const read = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } }).single('file')
app.post('/sbupload/photo', async (_req, res, next) => { await new Promise((r) => setTimeout(r, slow)); if (failNext) { failNext = false; return res.sendStatus(500) } return next() },
  photoUpload({ signedInUser: async (req) => (Object.values(req.headers).includes('token') ? { _id: 'owner' } : null), readFile: (req, res) => new Promise((ok, no) => read(req, res, (error) => (error ? no(error) : ok()))), photos: { ...files, limit: { take: () => true } } }))
app.use('/photos', photoLinksRouter({ links, on: () => true, nameOf: async () => 'Garden party', addressOf: () => '203.0.113.4', script: async () => (await import('node:fs/promises')).readFile(join(APP, 'private/photos/add-photos.js'), 'utf8'), maxBytes: 8 * 1024 * 1024 }))
app.post('/act', express.json(), async (req, res) => {
  try { const out = await registry.run(person, req.body.id, req.body.input); res.status(out.status).json(out.body) } catch (error) { res.status(error.status ?? 500).json({ message: error.message }) }
})
const server = app.listen(0, '127.0.0.1')
await new Promise((ok) => server.once('listening', ok))
const origin = `http://127.0.0.1:${server.address().port}`

// Photographs of our own making: bands of color, with a location in the file.
const COLORS = ['#2f6f8f', '#c9713a', '#5b7f3b', '#8d4a6b', '#d0a02c', '#39566b']
async function photo(i, width, height) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${COLORS[i % 6]}"/><circle cx="${width * 0.68}" cy="${height * 0.34}" r="${Math.min(width, height) * 0.16}" fill="#fff4d6"/><path d="M0 ${height * 0.72} Q ${width * 0.3} ${height * 0.42} ${width * 0.6} ${height * 0.7} T ${width} ${height * 0.62} V ${height} H 0 Z" fill="${COLORS[(i + 2) % 6]}"/></svg>`
  return { name: `garden-${i}.jpg`, mimeType: 'image/jpeg', buffer: await sharp(Buffer.from(svg)).withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' } }).jpeg().toBuffer() }
}
const photos = await Promise.all([[1600, 1066], [900, 1200], [1200, 1200], [2000, 900], [1000, 1500], [3400, 2200]].map(([w, h], i) => photo(i, w, h)))

const browser = await chromium.launch(process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {})
const step = (words) => console.log(`ok  ${words}`)
const errors = []
async function open(options) {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !/status of (500|404)/.test(message.text()) && !NO_RELAY.test(message.text())) errors.push(message.text()) })
  await page.goto(origin)
  await page.waitForFunction(() => window.slate?.v2 && document.querySelector('[data-photo-input]'))
  await page.waitForTimeout(300)
  return { context, page, shot: (name) => page.screenshot({ path: join(OUT, `${name}.png`) }) }
}
const notes = (page) => page.evaluate(() => (window.slate.v2 ?? window.slate).nodes.allNodes.map((node) => ({ id: node.options.id, x: node.options.x ?? node.options.xPos, y: node.options.y ?? node.options.yPos, width: node.options.width, height: node.options.height, image: node.options.image, text: node.options.text, alt: node.options.photo?.alt, says: node.svgGroup.node.getAttribute('aria-label') })))
const undo = async (page) => { await page.evaluate(() => (window.slate.v2 ?? window.slate).undo()); await page.waitForTimeout(500) }
const settled = async (page) => { await page.waitForFunction(() => !document.querySelector('[data-photo-progress]')); await page.waitForTimeout(400) }
// This page has no relay running, so the canvas's own room cannot connect; nothing else may fail.
const NO_RELAY = /^WebSocket connection to 'ws:\/\/localhost:1234\//
const apart = (list) => list.every((a) => Number.isFinite(a.x + a.y + a.width + a.height)) && list.every((a, i) => list.slice(i + 1).every((b) => !(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height)))
// Nothing the page draws over the canvas may leave the screen, and every button is at least 44 px on a phone.
async function fits(page, selector, name, least = 0) {
  const seen = await page.locator(selector).evaluate((el) => ({ box: el.getBoundingClientRect().toJSON(), small: [...el.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width && Math.min(r.width, r.height)).map((r) => Math.min(r.width, r.height)), room: [innerWidth, innerHeight], over: el.scrollWidth > el.clientWidth + 1 }))
  assert.ok(seen.box.left >= 0 && seen.box.top >= 0 && seen.box.right <= seen.room[0] && seen.box.bottom <= seen.room[1] && !seen.over, `${name} fits: ${JSON.stringify(seen)}`)
  if (least) assert.ok(seen.small.every((size) => size >= least - 0.5), `${name}: a button under ${least} px, ${seen.small}`)
}
const drop = (page, list, at) => page.evaluate(async ({ list: sent, at: point }) => {
  const data = new DataTransfer()
  for (const one of sent) data.items.add(new File([Uint8Array.from(atob(one.bytes), (c) => c.charCodeAt(0))], one.name, { type: one.type }))
  const target = document.elementFromPoint(point.x, point.y)
  for (const type of ['dragenter', 'dragover', ...(point.hold ? [] : ['drop'])]) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y, dataTransfer: data }))
}, { list: list.map((one) => ({ name: one.name, type: one.mimeType, bytes: one.buffer.toString('base64') })), at })
async function choose(page, press, list) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), press()])
  await chooser.setFiles(list)
  return chooser
}

try {
  // ---- a computer ----
  {
    const { context, page, shot } = await open({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] })
    const png = (await sharp(photos[0].buffer).png().toBuffer()).toString('base64')
    await page.evaluate(async (bytes) => navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], { type: 'image/png' }) })]), png)
    await page.mouse.click(200, 200)
    await page.keyboard.press('ControlOrMeta+v')
    await page.waitForSelector('[data-photo-words]')
    let held = await notes(page)
    assert.equal(held.length, 1, 'Ctrl+V adds the photo on the clipboard')
    assert.ok(held[0].image.startsWith('/files/'))
    await fits(page, '[data-photo-words]', 'the words card')
    await shot('1-pasted')
    await page.getByLabel(/What does it show/).fill('Tea under the apple tree')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(200)
    ;[held] = [await notes(page)]
    assert.deepEqual([held[0].alt, held[0].says], ['Tea under the apple tree', 'Tea under the apple tree'], 'a screen reader hears its words')
    step('paste from the clipboard, and words for a screen reader')

    slow = 400
    await drop(page, photos, { x: 900, y: 400, hold: true })
    await page.waitForSelector('[data-photo-drop=add]')
    await shot('2-drop-target')
    await drop(page, photos, { x: 900, y: 400 })
    await page.waitForSelector('[data-photo-progress]')
    await fits(page, '[data-photo-progress]', 'the progress card')
    await shot('3-progress')
    await settled(page)
    held = await notes(page)
    assert.equal(held.length, 7)
    assert.ok(apart(held), 'no photo lies on another')
    await shot('4-dropped-six')
    // more photos with nobody pointing, one group after another: each finds a free place
    const view = () => page.evaluate(() => { const { x, y } = (window.slate.v2 ?? window.slate).canvas.viewbox(); return { x, y } })
    const from = await view()
    for (const more of [photos.slice(0, 2), photos.slice(2, 3), photos.slice(0, 3)]) {
      await choose(page, () => page.evaluate(() => window.dispatchEvent(new CustomEvent('slatebox:photos', { detail: {} }))), more)
      await page.waitForFunction((had) => (window.slate.v2 ?? window.slate).nodes.allNodes.length > had, held.length)
      await settled(page)
      held = await notes(page)
      assert.ok(apart(held), `no photo lies on another, ${held.length} on the slate: ${JSON.stringify(held.map(({ x, y, width, height }) => [x, y, width, height]))}`)
    }
    await shot('4b-more')
    for (let i = 0; i < 3; i += 1) await undo(page)
    const to = await view()
    await page.evaluate((delta) => (window.slate.v2 ?? window.slate).panBy(delta), { x: from.x - to.x, y: from.y - to.y })
    await undo(page)
    assert.equal((await notes(page)).length, 1, 'one Undo takes all six off')
    step('six dropped at once: progress, tidy rows, one Undo')

    // Cancel: nothing lands
    slow = 800
    await drop(page, photos.slice(0, 3), { x: 900, y: 400 })
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.waitForTimeout(1200)
    assert.equal((await notes(page)).length, 1)
    slow = 0
    step('Cancel leaves the slate as it was')

    // what cannot be added is said in words, and never stops the rest
    failNext = true
    await drop(page, [{ name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: Buffer.from('ftypheic') }, { name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') }, photos[1], photos[2]], { x: 900, y: 400 })
    await page.waitForSelector('[data-photo-problem]')
    const said = await page.locator('[data-photo-problem]').innerText()
    assert.match(said, /Photo added\./)
    assert.match(said, /IMG_0001\.HEIC, a HEIC photo\. Add it from Safari/)
    assert.match(said, /plan\.pdf is not a photo/)
    assert.match(said, /could not be sent/)
    assert.equal((await notes(page)).length, 2)
    await fits(page, '[data-photo-problem]', 'the problem card')
    await shot('5-problems')
    await page.locator('[data-photo-problem]').getByRole('button', { name: 'Close' }).click()
    await undo(page)
    step('a HEIC, a PDF and a failed send are said in plain words; the good photo lands')

    // Replace, from the note's bar
    const [before] = await notes(page)
    await page.evaluate((id) => { const slate = window.slate.v2 ?? window.slate; slate.selectNodes([slate.getNode(id)]) }, before.id)
    await page.locator('.sb-style-layer').getByRole('button', { name: /^More/ }).first().click()
    await page.getByRole('button', { name: /Picture/ }).first().click()
    await page.waitForTimeout(200)
    await shot('6-picture-panel')
    const chooser = await choose(page, () => page.getByRole('button', { name: 'Replace with your photo' }).click(), photos[3])
    assert.equal(chooser.isMultiple(), false)
    await page.waitForFunction((image) => (window.slate.v2 ?? window.slate).nodes.allNodes[0].options.image !== image, before.image)
    await page.waitForTimeout(500)
    const [after] = await notes(page)
    assert.deepEqual([after.id, after.x, after.y, after.width, after.height], [before.id, before.x, before.y, before.width, before.height], 'Replace keeps the frame')
    await shot('7-replaced')
    await undo(page)
    const [again] = await notes(page)
    assert.deepEqual([again.image, again.alt], [before.image, 'Tea under the apple tree'], 'Undo brings the picture and its words back')
    step('Replace keeps the frame, and Undo brings the old picture and its words back')

    // one photo dropped on a picture replaces it
    const spot = await page.evaluate(() => { const box = (window.slate.v2 ?? window.slate).nodes.allNodes[0].svgGroup.node.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 } })
    await drop(page, photos.slice(4, 5), { ...spot, hold: true })
    await page.waitForSelector('[data-photo-drop=replace]')
    await shot('8-drop-to-replace')
    await drop(page, photos.slice(4, 5), spot)
    await page.waitForFunction((image) => (window.slate.v2 ?? window.slate).nodes.allNodes[0].options.image !== image, before.image)
    assert.equal((await notes(page)).length, 1)
    step('a photo dropped on a picture takes its place')
    await context.close()
  }

  // ---- a phone ----
  {
    const { context, page, shot } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    await page.locator('.sb-add').tap()
    await page.waitForTimeout(300)
    await shot('9-phone-add')
    const chooser = await choose(page, () => page.getByRole('button', { name: 'Photos', exact: true }).tap(), photos.slice(0, 5))
    assert.equal(chooser.isMultiple(), true)
    await page.waitForSelector('[data-photo-words]')
    const held = await notes(page)
    assert.equal(held.length, 5)
    assert.ok(apart(held))
    await fits(page, '[data-photo-words]', 'the words card on a phone', 44)
    await shot('10-phone-added')
    await page.getByRole('button', { name: 'Not now' }).tap()
    assert.equal(await page.locator('[data-photo-words]').count(), 0)
    await page.evaluate((id) => { const slate = window.slate.v2 ?? window.slate; slate.selectNodes([slate.getNode(id)]) }, held[0].id)
    await page.waitForTimeout(300)
    await shot('11-phone-bar')
    await choose(page, () => page.getByRole('button', { name: 'Replace this picture' }).tap(), photos[5])
    await page.waitForFunction((image) => (window.slate.v2 ?? window.slate).nodes.allNodes[0].options.image !== image, held[0].image)
    await page.waitForTimeout(500)
    const [after] = await notes(page)
    assert.deepEqual([after.width, after.height], [held[0].width, held[0].height])
    assert.equal(await page.locator('[data-photo-words]').count(), 0, 'asked once: Not now holds for this visit')
    await shot('12-phone-replaced')
    step('a phone: Photos in the + sheet, five at once, Replace, and the words are asked for once')

    // a problem fits a phone too
    await choose(page, async () => { await page.locator('.sb-add').tap(); await page.getByRole('button', { name: 'Photos', exact: true }).tap() }, [{ name: 'a-very-long-name-for-a-photo-from-a-phone-0001.heic', mimeType: 'image/heic', buffer: Buffer.from('x') }])
    await page.waitForSelector('[data-photo-problem]')
    await fits(page, '[data-photo-problem]', 'the problem card on a phone', 44)
    await shot('13-phone-heic')
    step('a phone: a HEIC it cannot open is said in one sentence')
    await context.close()
  }

  // ---- a small phone ----
  {
    const { context, page, shot } = await open({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const apartFrom = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
    const boxes = () => page.evaluate(() => ['.sb-style-bar', '[data-photo-card]'].map((q) => document.querySelector(q)?.getBoundingClientRect().toJSON()))
    // the photos just added are selected, so the note bar and the card that asks what they show come together
    await choose(page, async () => { await page.locator('.sb-add').tap(); await page.getByRole('button', { name: 'Photos', exact: true }).tap() }, photos.slice(0, 2))
    await page.waitForSelector('[data-photo-words]')
    // near the canvas's top, where the bar's usual place above them is the card's
    await page.evaluate(() => { const slate = window.slate.v2 ?? window.slate; const top = Math.min(...slate.nodes.allNodes.map((n) => n.svgGroup.node.getBoundingClientRect().top)); const at = (y) => slate.clientToWorld({ x: 0, y }).y; slate.panBy({ x: 0, y: at(top) - at(150) }) })
    await page.waitForTimeout(500)
    const [bar, card] = await boxes()
    await shot('13b-small-phone')
    assert.ok(bar && card && apartFrom(bar, card), `the note bar keeps clear of the photo card: ${JSON.stringify([bar, card])}`)
    step('a small phone: the note bar never lies over the photo card')
    await context.close()
  }

  // ---- photos by link ----
  {
    const desk = await open({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] })
    await desk.page.evaluate(() => window.links(true))
    await desk.page.getByRole('button', { name: 'Make a link' }).click()
    const url = await desk.page.getByLabel('Link to send').inputValue()
    assert.match(url, /\/photos\/browser/)
    await desk.shot('14-link-made')
    const guest = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const phone = await guest.newPage()
    phone.on('pageerror', (error) => errors.push(error.message))
    phone.on('console', (message) => { if (message.type() === 'error' && !NO_RELAY.test(message.text())) errors.push(message.text()) })
    await phone.goto(url)
    assert.match(await phone.locator('main').innerText(), /Garden party/)
    await phone.getByLabel('Your first name (optional)').fill('Mia')
    await choose(phone, () => phone.getByRole('button', { name: 'Choose photos' }).tap(), photos.slice(0, 4))
    await phone.getByText('All 4 photos are in. Thank you!').waitFor()
    await phone.getByRole('button', { name: 'Take back garden-1.jpg' }).tap()
    await phone.getByText('Photo taken back.').waitFor()
    assert.equal(rows.photos.size, 3)
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page never scrolls sideways')
    await phone.screenshot({ path: join(OUT, '15-guest.png'), fullPage: true })
    await phone.getByRole('button', { name: 'Report this link' }).tap()
    await phone.waitForTimeout(100)
    await phone.screenshot({ path: join(OUT, '16-guest-report.png'), fullPage: true })
    await phone.getByRole('button', { name: 'Send report' }).tap()
    await phone.getByText('Reported. Thank you.').waitFor()
    await guest.close()
    step('a guest with the link adds four, takes one back and reports, with no account')

    await desk.page.getByRole('button', { name: 'Refresh' }).click()
    await desk.page.getByRole('button', { name: /^Photo 1/ }).waitFor()
    await desk.page.waitForFunction(() => [...document.querySelectorAll('[data-link-photo] img')].every((img) => img.complete))
    await desk.shot('17-link-photos')
    const kept = stored.size
    await desk.page.getByRole('button', { name: /^Photo 1/ }).click()
    await desk.page.getByRole('button', { name: 'Remove 1' }).click()
    await desk.page.getByRole('button', { name: 'Remove', exact: true }).click()
    await desk.page.getByText('Removed 1 photo.').waitFor()
    assert.equal(stored.size, kept - 1, 'its file is deleted')
    await desk.page.getByRole('button', { name: 'Put 2 on the slate' }).click()
    await desk.page.getByText('Added 2 photos').waitFor()
    assert.equal(rows.photos.size, 0)
    const { nodes } = world.slate('demo')
    assert.equal((typeof nodes === 'string' ? JSON.parse(nodes) : nodes).filter((node) => node.options.photo).length, 2)
    await desk.shot('18-link-placed')
    step('the editor removes one, its file with it, and puts two on the slate')
    await desk.context.close()
  }
  assert.deepEqual(errors, [], 'no page logs an error')
  console.log(`All passed. Pictures: ${OUT}`)
} catch (error) {
  for (const [i, page] of browser.contexts().flatMap((context) => context.pages()).entries()) await page.screenshot({ path: join(OUT, `failed-${i}.png`) }).catch(() => {})
  throw error
} finally {
  await browser.close()
  server.close()
}
