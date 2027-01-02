// The page's own Export dialog (SlateExport.jsx, its 3D section included), its talk and its pictures, over a real slate with real
// boards, for the checks of what a file holds (hidden-in-3d-*.test.mjs): the app's modules as they are, in one bundle, served
// on this machine and opened in Chromium. Only Meteor is stood in for: its settings, its tracker, and the answer to presentations.forPlayer.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findEsbuild } from './esbuild.mjs'
import { closeAll, workFolder } from './work-folder.mjs'

const REPO = fileURLToPath(new URL('../../', import.meta.url)), APP = join(REPO, 'web/app'), UI = join(APP, 'imports/ui')
let chromium = null
try { ({ chromium } = createRequire(import.meta.url)('playwright')) } catch { /* said below */ }
const esbuild = findEsbuild()
// (Meteor takes this file as it lies there; esbuild goes by what the package exports)
const STYLIS = [APP, REPO].map((at) => join(at, 'node_modules/stylis/dist/umd/stylis.js')).find(existsSync) ?? 'stylis'
/** Why these checks cannot run here, or false. */
export const missing = !chromium ? 'playwright is not installed' : !esbuild ? 'esbuild is not installed' : false

const ENTRY = `
import React from 'react'
import { createRoot } from 'react-dom/client'
import { getDefaultStore } from 'jotai'
import { Slate, Slatebox } from 'slateboxjs'
import { attachWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { fontSheet } from '${APP}/imports/api/client/hostFonts.mjs'
import { currentSlate, globalMessage } from '${UI}/jotai/atoms.js'
import SlateExport from '${UI}/components/slate/SlateExport.jsx'
import { creditedPage } from '${UI}/components/slate/creditedPage.mjs'
import { placeDrawer } from '${UI}/components/slate/placeDraw.js'
import { boardDrawn, hiddenNotes, hiddenSettled, hideInFiles, unseenUntilDrawn } from '${UI}/common/hiddenNotes.mjs'
import { slatePng, slateSvg } from '${UI}/common/slatePicture.mjs'
import PhotosComing from '${UI}/common/PhotosComing.jsx'
import drawnDownload from '${UI}/components/chat-cards/drawnDownload.js'
import { quotingArt, waitingOn } from '${APP}/imports/api/common/waiting-notes.mjs'
import { mountPresentation } from '${UI}/components/presentations/liveDeckStack.mjs'
import { loadLift } from '${UI}/components/presentations/liftLoader.mjs'
import { publishedLook } from '${UI}/components/presentations/libraryPlay.mjs'
import { previewFrame } from '${UI}/components/presentations/previewFrame.mjs'
import FollowPresentation from '${UI}/components/presentations/FollowPresentation.jsx'

// (by name: the app's package says its modules do nothing by themselves, so a bare import of this one is left out of the bundle)
if (!globalThis.SLATEBOX_FONTS || !fontSheet('Bebas Neue')) throw new Error('the page has no fonts of the app')

// slate: a stored one; boards: { id: { workshop, origin, drawn } }, saved as they are now; row: its talk, as presentations.forPlayer has it
window.openSlate = async ({ slate: stored, boards, row }) => {
  window.row = row
  const slate = new Slate(document.getElementById('slate'), {}), saved = structuredClone(boards)
  unseenUntilDrawn(Object.entries(boards).map(([id, { workshop }]) => { const notes = waitingOn(workshop); return { id, notes, art: [...quotingArt(stored.nodes, new Set(notes))] } }), slate)
  await slate.loadJSON(JSON.stringify(stored))
  slate.shareId = 's'
  const live = {}
  for (const [id, { workshop, origin }] of Object.entries(boards)) {
    live[id] = attachWorkshop(slate, workshop, { origin, readOnly: false, ...(id !== 'main' && { scope: id }) })
    hideInFiles(slate, id, () => waitingOn(saved[id].workshop), () => quotingArt)
    await boardDrawn(id, slate, live[id])
  }
  hiddenSettled(slate)
  getDefaultStore().set(currentSlate, { shareId: 's', options: { id: 's', name: stored.options.name } })
  createRoot(document.getElementById('dialog')).render(React.createElement(SlateExport, { slate, onExport: (type, opts, cb) => (type === 'svg' ? slateSvg(slate, opts).then((svg) => cb?.({ svg })) : slatePng(slate, opts, cb)) }))
  await new Promise((resolve) => setTimeout(resolve, 500))
  const base64 = (data) => String(data).replace(/^data:[^,]*,/, '')
  window.pictures = {
    // the steps, as a place that takes slides gets them (placeDraw.js)
    steps: async () => (await placeDrawer({ slate: () => slate, shareId: 's' })('slides')).map(({ image }) => base64(image)),
    // the picture a public slate's link shows (Canvas.jsx sharePreviewLater)
    link: async () => { const hid = [...hiddenNotes(slate)], frame = slate.options.style && previewFrame(slate.nodes.allNodes.filter((node) => !hid.includes(node.options?.id))); let out; await slatePng(slate, { base64: true, ...(frame && { frame }) }, (data) => { out = data }); return [base64(out)] },
  }
  window.slateHere = slate
  // a file as the chat's Download card makes it, with what the card shows while it waits in #coming. → what the card says of it
  window.chatFile = async (draw) => {
    const card = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'coming' })), root = createRoot(card), stop = new AbortController()
    const onWait = (photos) => root.render(React.createElement(PhotosComing, { photos, onCancel: () => stop.abort() }))
    try { return (await drawnDownload(draw, { engine: slate, shareId: 's', name: stored.options.name, wait: { signal: stop.signal, onWait } })).notes } catch (error) { return error.canceled ? 'canceled' : String(error) } finally { root.unmount(); card.remove() }
  }
  // what the page says of a file, and the drawing of a picture that leaves these notes out
  window.said = () => { const { text, line2 } = getDefaultStore().get(globalMessage) || {}; return [text, line2].filter(Boolean).join(' ') }
  window.drawingWithout = (ids) => new Promise((resolve) => { slatePng(slate, { without: new Set(ids), scale: 1 }, null, { onDrawing: resolve }) })
  // the boards saved anew while the page is open
  window.turnBoards = async (now) => { for (const [id, { workshop }] of Object.entries(now)) { saved[id] = { workshop }; live[id].update(workshop) }; hiddenSettled(slate); await new Promise((resolve) => setTimeout(resolve, 2500)) }
  return [...hiddenNotes(slate)].sort()
}
// a page with a credit under it: a ground of one color, with a bright drawing over a third of its lower edge. → the band's color, and the ground's
window.bandBy = async (ground, drawing) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 900 }), ink = canvas.getContext('2d', { willReadFrequently: true })
  ink.fillStyle = ground; ink.fillRect(0, 0, 1600, 900); ink.fillStyle = drawing; ink.fillRect(500, 700, 530, 200)
  const drawn = new Uint8Array(await (await new Promise((resolve) => canvas.toBlob(resolve))).arrayBuffer()), { png } = await creditedPage(drawn, 'Pictures: Dusk, Lucja. CC BY 4.0', { place: { x: 0, y: 0, width: 960, height: 540 } })
  ink.drawImage(await createImageBitmap(new Blob([png])), 0, 0)
  return [[2, 300], [800, 2]].map(([x, y]) => [...ink.getImageData(x, y, 1, 1).data.slice(0, 3)])
}
// somebody follows a live talk on that slate: deck, as slates.presentationState gives it to them (useLivePresentation.jsx)
window.follow = async ({ deck, step }) => {
  window.following ??= createRoot(document.getElementById('stage'))
  window.deck ??= deck
  window.following.render(React.createElement(FollowPresentation, { slate: window.slateHere, deck: window.deck, step, workshop: null }))
}
// a published talk as a visitor's page plays it (PresentPublishedSlate.jsx, LiveStage.jsx): row, as presentations.forPlayer gives it
window.playTalk = async ({ row, step }) => {
  window.player?.destroy()
  const { slateJSON } = row, { deck } = publishedLook(row)
  window.lifts = []
  window.player = await mountPresentation({ host: document.getElementById('stage'), Slatebox, slateJSON, deck, reduced: true, lift: { load: loadLift, onLift: (event) => window.lifts.push(event) } })
  await window.player.goTo(step, { instant: true })
  for (let i = 0; i < 300 && !window.player.lifted(); i += 1) await new Promise((resolve) => setTimeout(resolve, 50))
  await new Promise((resolve) => setTimeout(resolve, 1200))
  return window.player.lifted()
}
window.isReady = true
`
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/fonts/fonts.css"><style>html,body{margin:0;background:#fff}#slate{width:900px;height:600px}#stage{position:fixed;inset:0;overflow:clip}#stage:empty{display:none}</style>
<script>window.Meteor = { settings: { public: { env: 'cloud', solids: { on: true } } }, userId: () => null, user: () => null, callAsync: async (name) => (name === 'presentations.forPlayer' ? { presentations: window.row ? [window.row] : [], presentation: null } : null) }</script></head>
<body><div id="slate"></div><div id="dialog"></div><div id="stage"></div><script type="module" src="/entry.js"></script></body></html>`
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }

/** more: what a check of its own adds to the page's code, as (the app's imports/ui folder) => code. → { page(): a tab with window.openSlate, window.follow and window.playTalk, errors, graphics: the renderer's name, close() } */
export async function openExportPage({ more = null } = {}) {
  const { work, remove } = workFolder('export-page-')
  writeFileSync(join(work, 'entry.jsx'), ENTRY + (more ? more(UI) : ''))
  writeFileSync(join(work, 'meteor.mjs'), 'export const Meteor = globalThis.Meteor\n')
  writeFileSync(join(work, 'random.mjs'), 'export const Random = { id: () => crypto.randomUUID() }\n')
  writeFileSync(join(work, 'accounts.mjs'), 'export const Accounts = { _storedLoginToken: () => null }\n')
  writeFileSync(join(work, 'tracker.mjs'), 'export const useTracker = (read) => read()\nexport const Tracker = { autorun: (fn) => fn({ stop() {} }), nonreactive: (fn) => fn() }\n')
  execFileSync(esbuild, ['entry.jsx', '--bundle', '--splitting', '--format=esm', '--outdir=.', '--log-level=error', '--loader:.js=jsx', '--loader:.svg=dataurl', '--loader:.png=dataurl', '--external:node:*', '--external:module', '--alias:meteor/meteor=./meteor.mjs', '--alias:meteor/random=./random.mjs', '--alias:meteor/accounts-base=./accounts.mjs', '--alias:meteor/react-meteor-data=./tracker.mjs', '--alias:meteor/tracker=./tracker.mjs', `--alias:stylis/dist/umd/stylis.js=${STYLIS}`, '--define:process.env.NODE_ENV="production"'],
    { cwd: work, stdio: 'inherit', env: { ...process.env, NODE_PATH: [join(APP, 'node_modules'), join(REPO, 'node_modules')].join(':') } })
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return }
    // (3D's worker and its kernel are the committed ones, at the page's own addresses, and so are the fonts: none is asked of another host)
    const root = /^\/(solid|fonts)\//.test(path) ? join(APP, 'public') : work, file = join(root, path)
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' })
    res.end(readFileSync(file))
  }).listen(0, '127.0.0.1')
  await new Promise((done) => server.once('listening', done))
  const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] })
  const errors = []
  async function page() {
    const tab = await (await browser.newContext({ viewport: { width: 1440, height: 810 }, acceptDownloads: true })).newPage()
    tab.on('pageerror', (error) => errors.push(String(error)))
    // (a page of a talk that could not be drawn in 3D is drawn flat, and said here only)
    tab.on('console', (message) => { if (/3D|lift/i.test(message.text()) && message.type() !== 'log') errors.push(message.text()) })
    await tab.goto(`http://127.0.0.1:${server.address().port}/`)
    await tab.waitForFunction(() => window.isReady)
    return tab
  }
  const probe = await page()
  const graphics = await probe.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); return gl ? String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)) : '' })
  await probe.context().close()
  return { page, errors, graphics, close: () => closeAll({ browser, server, remove }) }
}

/** How many pixels of a picture (PNG or JPEG bytes, or raw ones with their size) have each hue, within 14 degrees, and enough of it: { name: count }. */
export async function hues(sharp, picture, wanted, raw = null) {
  const data = await sharp(picture, raw ? { raw } : undefined).flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer()
  const count = Object.fromEntries(Object.keys(wanted).map((name) => [name, 0])), names = Object.entries(wanted)
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i], g = data[i + 1], b = data[i + 2], most = Math.max(r, g, b), span = most - Math.min(r, g, b)
    if (span < 90 || span / most < 0.55) continue
    const hue = (60 * (most === r ? ((g - b) / span + 6) % 6 : most === g ? (b - r) / span + 2 : (r - g) / span + 4))
    for (const [name, at] of names) if (Math.min(Math.abs(hue - at), 360 - Math.abs(hue - at)) <= 14) count[name] += 1
  }
  return count
}
