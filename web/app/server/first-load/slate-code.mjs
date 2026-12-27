// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The canvas's code, for a page that runs no app yet (/draw, 2026-12-18). The first page shows a diagram and leaves the
// app out; after Edit the phone then had 1,100 modules to download (1.2 MB) before the canvas could open, 9 to 12 s on a
// slow link. So once the diagram is on the screen and the page is idle, a worker (api/client/draw-page/code.entry.mjs)
// fetches them from here and puts them where Meteor's import() looks first (its IndexedDB copy, packages/dynamic-import/
// cache.js), each under its version. Nothing runs: they are text until the app imports them.
//
// Which modules: exactly those the app would ask for. The app's eager script lists every module it can import with what
// it needs; here Meteor's own module system (from that script) is given the lists, with nothing else of the script run,
// and asked to prefetch the chunks, and what it would fetch is the answer. So a release never leaves a list behind.
//
// The answer is the build's, the same for everyone, and its address carries the build's key: kept for a year.
// Lines of JSON, [version, source], the most needed first, so a download cut short has still brought whole modules.
//
// Finding the modules and packing them takes about 3 s, and nothing else runs meanwhile. So the image's build does it
// (scripts/precompress-static.mjs, packedCodeOf) and leaves the packed answers in the browser build's folder; a server
// made another way (development) makes them at the first request.
//
// No Meteor (scripts/slate-code.test.mjs); ./slate-code-meteor.js serves it.
import { readFile as readFileNode } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import vm from 'node:vm'
import { brotliCompress, constants as zlib, gzip } from 'node:zlib'

export const SLATE_CODE_PATH = /^\/draw-link\/modules\.([0-9a-f]{32})\.js$/
const PREFETCHER = 'canvas-prefetch.js' // the app's file that asks for these chunks (client/)
const LIMIT_MS = 5000 // (while a server waits; a build may take longer)

const turn = () => new Promise((resolve) => { setImmediate(resolve) })

/**
 * The absolute ids of the dynamic modules the app's script would fetch for `chunks` (relative to client/, or packages'
 * names), chunk by chunk. Throws when the script is not one this can read.
 */
export async function modulesFor(script, chunks, { limitMs = LIMIT_MS } = {}) {
  const done = new Error('listed')
  // stands for everything a package asks of the browser while it is only being listed
  const anything = new Proxy(function anything() {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => '' : anything), apply: () => anything, construct: () => anything })
  let install = null
  let from = null
  // a package's modules go into the module system; then it stops, before it runs any of them
  const list = (tree, options) => {
    const own = tree?.client && Object.prototype.hasOwnProperty.call(tree.client, PREFETCHER)
    const require = install(own ? { ...tree, client: { ...tree.client, [PREFETCHER]: (_, exports, module) => { from = module } } } : tree, options)
    if (own) require(`/client/${PREFETCHER}`)
    return () => { throw done }
  }
  const packages = {
    meteor: { Meteor: { isClient: true, isServer: false }, global: {}, meteorEnv: {} },
    modules: { meteorInstall: list },
    'core-runtime': { queue(name, run) {
      if (name === 'modules-runtime') { install = run().export().meteorInstall; return }
      if (!install || !Function.prototype.toString.call(run).includes('meteorInstall')) return
      try { run() } catch { /* listed, or a package that keeps no modules here */ }
    } },
    _define() {},
    _has: () => false,
  }
  packages['modules-runtime'] = packages.modules
  const context = vm.createContext({ process: { env: {} }, console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    document: anything, window: anything, navigator: anything, setTimeout() {}, clearTimeout() {}, __meteor_runtime_config__: { meteorEnv: {} } })
  vm.runInContext('Object.defineProperty(this, "Promise", { value: Promise })', context)
  Object.defineProperty(context, 'Package', { value: new Proxy(packages, { get: (target, key) => (Object.prototype.hasOwnProperty.call(target, key) ? target[key] : anything), set: () => true }) })
  try { new vm.Script(script).runInContext(context, { timeout: limitMs }) } catch { /* the app's own part stops here too */ }
  if (!from) throw new Error('no module lists in this script')
  const ids = new Set()
  install.fetch = (wanted) => { for (const id of Object.keys(wanted)) ids.add(id); return new Promise(() => {}) }
  for (const chunk of chunks) {
    from.prefetch(chunk).catch(() => {}) // (a chunk that is gone: the app will say so)
    await turn() // eslint-disable-line no-await-in-loop -- each chunk's own modules, in order
  }
  return [...ids]
}

/** The lines served for one build ({ dir, manifest }: its program folder and program.json's manifest). */
export async function slateCodeOf({ dir, manifest }, chunks, { readFile = readFileNode, limitMs = LIMIT_MS } = {}) {
  const scripts = manifest.filter((file) => file.type === 'js')
  const script = (await Promise.all(scripts.map((file) => readFile(join(dir, file.path), 'utf8')))).join('\n;')
  // (a package's colon is an underscore in its file's name)
  const files = new Map(manifest.filter((file) => file.type === 'dynamic js').map((file) => [file.path.slice('dynamic'.length).replace(/:/g, '_'), file]))
  const wanted = (await modulesFor(script, chunks, { limitMs })).map((id) => files.get(id.replace(/:/g, '_'))).filter(Boolean)
  const lines = []
  for (const file of wanted) lines.push(`${JSON.stringify([file.hash, await readFile(join(dir, file.path), 'utf8')])}\n`) // eslint-disable-line no-await-in-loop -- 1,100 small files
  return { count: lines.length, body: lines.join('') }
}

const best = promisify(brotliCompress)
const squeeze = {
  br: (body, quality = 9) => best(body, { params: { [zlib.BROTLI_PARAM_QUALITY]: quality, [zlib.BROTLI_PARAM_MODE]: zlib.BROTLI_MODE_TEXT, [zlib.BROTLI_PARAM_LGWIN]: 22, [zlib.BROTLI_PARAM_SIZE_HINT]: body.length } }),
  gzip: promisify(gzip),
}
/** Whether an Accept-Encoding header takes this packing ('br', 'gzip'): named, and not with q=0. One over 200 letters takes none. */
export const takes = (header, name) => (`${header ?? ''}`.length > 200 ? '' : `${header ?? ''}`).split(',').some((part) => {
  const [what, ...more] = part.toLowerCase().split(';').map((text) => text.trim())
  return what === name && Number(more.find((text) => text.startsWith('q='))?.slice(2) ?? 1) > 0
})

/** Where a build keeps its packed answer, in its program folder. No page's address leads to it: it isn't in the manifest. */
export const packedPath = ({ dir, key }, encoding) => join(dir, `draw-modules.${key}.${encoding}`)

/** Both packed answers of one build, for the image's build to write: { count, br, gzip }. Slow, at brotli's best quality. */
export async function packedCodeOf(build, chunks) {
  const { count, body } = await slateCodeOf(build, chunks, { limitMs: 120_000 })
  const raw = Buffer.from(body, 'utf8')
  return { count, br: await squeeze.br(raw, 11), gzip: await squeeze.gzip(raw) }
}

/**
 * (req, res, next) for SLATE_CODE_PATH. builds(): the running builds, [{ key, dir, manifest }]. Read from the build's
 * folder (packedCodeOf), or made at the first request where the build left none, and kept packed. A key of no running build (a page from before a deploy), a browser that takes no packed
 * answer, or a script it cannot read: 404, never cached, and the app fetches its modules itself as it always has.
 */
export function slateCodeHandler({ builds, chunks, make = slateCodeOf, readFile = readFileNode, log = console }) {
  const made = new Map()
  const answer = (build, encoding) => {
    const at = `${build.key} ${encoding}`
    if (!made.has(at)) {
      made.set(at, readFile(packedPath(build, encoding))
        .catch(() => make(build, chunks).then(({ count, body }) => (count ? squeeze[encoding](Buffer.from(body, 'utf8')) : null)))
        .catch((error) => { log.error('[slate-code]', error?.message); return null }))
    }
    return made.get(at)
  }
  return async (req, res, next) => {
    const key = SLATE_CODE_PATH.exec(`${req.originalUrl ?? req.url}`.split('?')[0])?.[1]
    if (!key || (req.method !== 'GET' && req.method !== 'HEAD')) { next(); return }
    const build = builds().find((one) => one.key === key)
    const encoding = ['br', 'gzip'].find((name) => takes(req.headers['accept-encoding'], name))
    const body = build && encoding ? await answer(build, encoding) : null
    if (!body) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Content-Encoding': encoding, 'Content-Length': body.length, Vary: 'Accept-Encoding', 'Cache-Control': 'public, max-age=31536000, immutable' })
    res.end(req.method === 'HEAD' ? undefined : body)
  }
}
