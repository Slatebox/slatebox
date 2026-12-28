// The page and server import-larger-files.spec.mjs opens (MIT, test support): the real
// ImportDiagramDialog in a real browser, against the real road (server/diagram-import/road.mjs), action, places and photo
// cleaner, each over real connections. Only Meteor, the slate store and the model are stand-ins: the model answers one plan
// and keeps what it was sent. Needs esbuild (the repo's, the app's or the engine's).
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { cleanPhoto } from '../web/app/server/common/photo-clean.mjs'
import { PICTURE_KINDS } from '../web/app/server/diagram-import/pictures.mjs'
import { createImportPlaces } from '../web/app/server/diagram-import/places.mjs'
import { importRoad } from '../web/app/server/diagram-import/road.mjs'
import { mulberry32 } from './seeded.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const APP = join(REPO, 'web/app')
const appRequire = createRequire(join(APP, 'package.json'))
const express = appRequire('express')
const sharp = appRequire('sharp')
const TOKEN = 'a-login-token-of-ana-1'
export const PLAN = {
  title: 'Refunds', summary: 'How a refund goes.', layout: 'as drawn', questions: ['Who approves it?'],
  shapes: [{ id: 'a', text: 'Asks', x: 0, y: 0, width: 100, height: 60 }, { id: 'b', text: 'Paid', x: 300, y: 0, width: 100, height: 60 }], lines: [{ from: 'a', to: 'b' }],
}

const METEOR = `
export const Meteor = { settings: { public: {} }, isClient: true, isServer: false, userId: () => 'ana', user: () => ({ _id: 'ana' }), startup: (f) => f(), absoluteUrl: () => location.origin + '/', methods() {}, subscribe: () => ({ ready: () => true, stop() {} }),
  callAsync: async (method) => { (window.messages ||= []).push(method); throw Object.assign(new Error('no'), { reason: 'Not by a message.' }) }, call() {} }
globalThis.Meteor = Meteor
export const Accounts = { _storedLoginToken: () => '${TOKEN}' }
export const useTracker = (f) => f()
export const Tracker = { autorun: (f) => { f({ stop() {} }); return { stop() {} } }, nonreactive: (f) => f() }
export const Random = { id: () => crypto.randomUUID() }
export default Meteor
`
const ENTRY = `
import React from 'react'
import { createRoot } from 'react-dom/client'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import ImportDiagramDialog from ${JSON.stringify(join(APP, 'imports/ui/components/slate/ImportDiagramDialog.jsx'))}
createRoot(document.getElementById('app')).render(<ThemeProvider theme={createTheme({ typography: { fontFamily: 'Manrope, system-ui, sans-serif' } })}><ImportDiagramDialog open picture onClose={() => {}} /></ThemeProvider>)
`

/** → { origin, asked: what the model was sent (bright: how light a picture is, 0 to 255), model: { slowMs }, close() } */
export async function start() {
  const work = mkdtempSync(join(tmpdir(), 'import-larger-files-'))
  writeFileSync(join(work, 'meteor.mjs'), METEOR)
  writeFileSync(join(work, 'router.mjs'), 'export const useNavigate = () => (to) => { window.went = to }\n')
  writeFileSync(join(work, 'entry.jsx'), ENTRY)
  const engine = realpathSync(join(APP, 'node_modules/slateboxjs'))
  const holder = [REPO, APP, engine].find((root) => existsSync(join(root, 'node_modules/esbuild')))
  assert.ok(holder, 'needs esbuild (the engine has it)')
  const entries = JSON.parse(readFileSync(join(engine, 'package.json'), 'utf8')).exports
  const file = (base) => ['', '.mjs', '.js', '.jsx', '/index.js', '/index.jsx'].map((end) => base + end).find((path) => existsSync(path) && statSync(path).isFile())
  await createRequire(join(holder, 'package.json'))('esbuild').build({
    entryPoints: ['entry.jsx'], absWorkingDir: work, bundle: true, splitting: true, format: 'esm', outdir: 'built', logLevel: 'error', jsx: 'automatic', nodePaths: [join(APP, 'node_modules')],
    define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' }, loader: { '.js': 'jsx', '.svg': 'dataurl', '.png': 'dataurl' },
    plugins: [{ name: 'as-meteor', setup(build) {
      build.onResolve({ filter: /^meteor\// }, () => ({ path: join(work, 'meteor.mjs') }))
      build.onResolve({ filter: /\/router$/ }, () => ({ path: join(work, 'router.mjs') }))
      build.onResolve({ filter: /^\/(imports|enterprise)\// }, ({ path }) => ({ path: file(join(path.startsWith('/imports/') ? APP : REPO, path)) }))
      build.onResolve({ filter: /^slateboxjs(\/|$)/ }, ({ path }) => { const entry = entries[`.${path.slice('slateboxjs'.length)}`]; const way = entry?.import ?? entry; return { path: join(engine, typeof way === 'string' ? way : way.default) } })
    } }],
  })

  const asked = []
  const standIn = { slowMs: 0 }
  const deps = {
    appOrigin: () => 'https://slatebox.test',
    loadUser: async (id) => ({ _id: id, orgId: 'org' }),
    pictureReader: {
      clean: (bytes, { who }) => cleanPhoto(bytes, { kinds: PICTURE_KINDS, who }),
      read: async (_principal, request) => {
        const { source } = request.prompts[0].content[0]
        const bytes = Buffer.from(source.data, 'base64')
        const picture = source.media_type.startsWith('image/') ? await sharp(bytes).metadata() : null
        const bright = picture && (await sharp(bytes).stats()).channels[0].mean
        asked.push({ type: source.media_type, size: bytes.length, ...(picture && { width: picture.width, height: picture.height, bright }) })
        await new Promise((next) => { setTimeout(next, standIn.slowMs) })
        return { response: { json: { content: [{ type: 'tool_use', name: 'draw_diagram', input: PLAN }] } }, cost: { route: 'unmetered', micros: 0 } }
      },
    },
  }
  const app = express()
  app.get('/', (_req, res) => res.type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Import</title><link rel="icon" href="data:,"></head><body style="margin:0"><div id="app"></div><script type="module" src="/built/entry.js"></script></body></html>'))
  app.use('/built', express.static(join(work, 'built')))
  app.post('/sbupload/import', importRoad({
    signedInUser: async (req) => (req.get('x-slatebox-login-token') === TOKEN ? { _id: 'ana' } : null), loadUser: async (id) => ({ _id: id }),
    registry: createAppRegistry({ deps }), scopes: ['slates:write'], place: createImportPlaces(),
  }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise((next) => { server.once('listening', next) })
  return {
    origin: `http://127.0.0.1:${server.address().port}`, asked, model: standIn,
    close: async () => { server.closeAllConnections(); await new Promise((next) => { server.close(next) }); rmSync(work, { recursive: true, force: true }) },
  }
}

/**
 * A stand-in for the server's model (an OpenAI-compatible endpoint, ai.connections in its settings): one plan every time.
 * → { asked: what file each request held, close() }
 */
export async function model(port, { slowMs = 0 } = {}) {
  const asked = []
  const server = http.createServer((req, res) => {
    const parts = []
    req.on('data', (part) => parts.push(part))
    req.on('end', async () => {
      const body = Buffer.concat(parts).toString()
      const [, type, data] = /data:([a-z]+\/[a-z]+);base64,([A-Za-z0-9+/=]+)/.exec(body) ?? []
      asked.push({ type: type ?? null, size: data ? Buffer.from(data, 'base64').length : 0 })
      await new Promise((next) => { setTimeout(next, slowMs) })
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ id: 'plan', object: 'chat.completion', created: 1, model: 'stand-in', choices: [{ index: 0, finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'draw_diagram', arguments: JSON.stringify(PLAN) } }] } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }))
    })
  })
  await new Promise((next) => { server.listen(port, '127.0.0.1', next) })
  return { asked, close: () => new Promise((next) => { server.closeAllConnections(); server.close(next) }) }
}

/** A photo of a whiteboard of its own making, as a phone takes it: 12 megapixels of grain, more than 12 MB. */
export async function photo() {
  const [width, height] = [4032, 3024]
  const noise = await sharp({ create: { width, height, channels: 3, background: '#e9e6df', noise: { type: 'gaussian', mean: 215, sigma: 32 } } }).png({ compressionLevel: 1 }).toBuffer()
  const words = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><g fill="none" stroke="#1d3b8b" stroke-width="14"><rect x="420" y="900" width="1000" height="420"/><rect x="2500" y="900" width="1000" height="420"/><path d="M1420 1110H2480"/></g><g font-family="Helvetica" font-size="150" fill="#1d3b8b"><text x="700" y="1160">Asks</text><text x="2800" y="1160">Paid</text></g></svg>`)
  return sharp(noise).composite([{ input: words }]).jpeg({ quality: 99 }).toBuffer()
}

/** Ink on see-through paper, more than 5 MB of it: a PNG. */
export const seeThroughInk = () => {
  const [width, height] = [2600, 1900]
  const pixels = Buffer.alloc(width * height * 4)
  const random = mulberry32(1)
  for (let i = 0; i < pixels.length; i += 4) {
    const seed = Math.floor(random() * 0x80000000)
    pixels.set([(seed >> 8) & 31, (seed >> 13) & 31, (seed >> 18) & 31, (seed >> 16) & 15], i)
  }
  return sharp(pixels, { raw: { width, height, channels: 4 } }).png({ compressionLevel: 1 }).toBuffer()
}
export const longScreenshot = () => sharp({ create: { width: 1200, height: 16000, channels: 3, background: '#ffffff' } }).png().toBuffer()

/** A PDF of `size` bytes with so many pages, most of it a picture nobody shows. */
export function pdf(size, pages) {
  const head = `%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count ${pages} /Kids [] >>\nendobj\n`
  return Buffer.concat([Buffer.from(head), Buffer.alloc(Math.max(0, size - head.length), 0x20)])
}
