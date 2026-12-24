// The three files /draw runs before the app (server/first-load/draw-shell.mjs says why), made from the app's own modules:
// page (imports/api/client/draw-page/page.entry.mjs: the painter, pan and zoom, the hand-off) and layout (layout.entry.mjs,
// a web worker: the link read, laid out as a slate by the same code the server keeps it with), and code
// (code.entry.mjs, a worker: the app's code fetched ahead of Edit, not run). Meteor builds one bundle for
// every page and no workers, so they are bundled here by esbuild and committed, as the router's copy is (router-vendor.mjs).
//
//   node scripts/draw-page.mjs          checks the files are made from the sources as they are now
//   node scripts/draw-page.mjs --write  remakes them (after a change to the sources: the check names what changed)
//
// --write runs esbuild ESBUILD_VERSION through npx (no dependency of the app); the check needs no esbuild. The engine
// (slateboxjs) moves on its own, and these files hold a copy of a part of it: DRAW_ENGINE is a hash of that part (the
// files of its build that the sources import, followed as they import each other), so an app that ships with an engine
// whose part differs is told to make them again. scripts/draw-page.test.mjs also runs the built layout on every kind of
// diagram and holds its answer to the sources' and the installed engine's.
//
// Of the vendor icon list (1,700 icons, half the layout's size) only the rows a diagram can name are kept (services.mjs).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

export const ESBUILD_VERSION = '0.25.12'
const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')
export const PUBLIC = join(app, 'public/draw-link')
export const LIST = join(app, 'server/first-load/draw-files.mjs')
const ENTRIES = { page: 'imports/api/client/draw-page/page.entry.mjs', layout: 'imports/api/client/draw-page/layout.entry.mjs', code: 'imports/api/client/draw-page/code.entry.mjs' }

// What the engine fetches only once a slate has the pages of a design. A diagram of /draw has none, so its file goes without them.
const LATER = ['design', 'design-content', 'view-*']
const sha = (value) => createHash('sha256').update(value).digest('hex')

const GROWTH = 'imports/api/common/growth.mjs'
const ICONS = 'imports/api/common/vendor-icons/manifest.mjs'
// What the page takes from the growth funnel's rules: that file changes with every new count, these seldom do, so they are
// hashed on their own; the small label lists it imports are left out (a newer one only names a campaign).
const GROWTH_USED = ['automatedBrowser', 'cleanLabel', 'cleanTouch', 'crawlerUserAgent', 'dayOf', 'deviceClass', 'firstVisit', 'forgetRemembered', 'growthOn', 'landingPath', 'planVisit', 'privacySignal', 'probeBrowser', 'probeUserAgent', 'readRemembered', 'referrerHost', 'remember', 'sourceFromLocation', 'touchFromLocation', 'uncountedBrowser']
const LABELS = ['found-us', 'joiner-keep', 'made-with', 'viewer-copy'].map((name) => `imports/api/common/${name}.mjs`)
const load = (file) => import(join(app, file))

/** The icon rows a diagram can name (services.mjs), of the whole list. */
async function iconRows() {
  const [{ VENDOR_ICON_ROWS }, { VENDOR_SERVICES }] = await Promise.all([load(ICONS), load('imports/api/common/vendor-icons/services.mjs')])
  const named = new Set(VENDOR_SERVICES.map((service) => service.icon).filter(Boolean))
  return Object.fromEntries(Object.entries(VENDOR_ICON_ROWS).map(([pack, icons]) => [pack, icons.filter(([key]) => named.has(`${pack}/${key}`))]))
}

/** A hash of each source by its path under web/app (the engine and packages aside; of two large lists, only the part used). */
export async function hashed(sources) {
  const of = async (file) => {
    if (!existsSync(join(app, file))) return 'gone'
    if (file === GROWTH) { const growth = await load(file); return GROWTH_USED.map((name) => `${growth[name]}`).join('\n') }
    return file === ICONS ? JSON.stringify(await iconRows()) : readFileSync(join(app, file))
  }
  const files = [...sources].filter((file) => !LABELS.includes(file)).sort()
  return Object.fromEntries(await Promise.all(files.map(async (file) => [file, sha(await of(file)).slice(0, 12)])))
}

// A built file names the others by a hash of all they hold; what counts is what this part holds.
const CHUNK = /-[\w-]{8}(?=\.mjs\b)/g
const IMPORTED = /(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+)["']/g

/** A hash of the engine's files that these sources take in: what they import of it, and what that imports. */
export function engineHash(sources, home = join(app, 'node_modules/slateboxjs')) {
  const wanted = new Set()
  for (const file of sources) {
    if (!existsSync(join(app, file))) continue
    for (const [, name] of readFileSync(join(app, file), 'utf8').matchAll(/["'](slateboxjs(?:\/[\w/-]+)?)["']/g)) wanted.add(name)
  }
  const { exports } = JSON.parse(readFileSync(join(home, 'package.json'), 'utf8'))
  const queue = [...wanted].map((name) => join(home, exports[name.replace('slateboxjs', '.')].import))
  const held = new Map()
  while (queue.length) {
    const file = queue.pop()
    if (held.has(file)) continue
    const text = readFileSync(file, 'utf8')
    held.set(file, sha(text.replace(CHUNK, '')))
    for (const [, next] of text.matchAll(IMPORTED)) queue.push(join(dirname(file), next))
  }
  return sha([...held.values()].sort().join()).slice(0, 12)
}

/** What the files on disk were made from, and what is wrong with them now: [] when they are up to date. */
export async function stale() {
  const { DRAW_ENGINE, DRAW_FILES, DRAW_SOURCES } = await import(`${new URL(`file://${LIST}`)}?${Date.now()}`)
  const now = await hashed(Object.keys(DRAW_SOURCES))
  const wrong = Object.keys(now).filter((file) => now[file] !== DRAW_SOURCES[file]).map((file) => `${file} changed`)
  if (engineHash(Object.keys(DRAW_SOURCES)) !== DRAW_ENGINE) wrong.push('the engine (slateboxjs) they were made with is not the one installed')
  const wanted = Object.values(DRAW_FILES).map((url) => url.split('/').pop())
  const have = readdirSync(PUBLIC).filter((file) => file.endsWith('.js'))
  for (const file of wanted) {
    if (!have.includes(file)) wrong.push(`${file} is missing`)
    else if (!file.includes(sha(readFileSync(join(PUBLIC, file))).slice(0, 10))) wrong.push(`${file} was edited by hand`)
  }
  for (const file of have) if (!wanted.includes(file)) wrong.push(`${file} is left over`)
  return wrong
}

async function write() {
  const dir = mkdtempSync(join(tmpdir(), 'draw-page-'))
  try {
    // the icon list, cut to the icons a diagram can name
    writeFileSync(join(dir, 'manifest.mjs'), `export const VENDOR_ICON_ROWS = ${JSON.stringify(await iconRows())}\n`)
    const meta = join(dir, 'meta.json')
    const made = {}
    const sources = new Set([ICONS])
    for (const [name, entry] of Object.entries(ENTRIES)) {
      const joined = join(dir, `${name}.mjs`)
      const out = join(dir, `${name}.js`)
      const esbuild = (cwd, ...args) => execFileSync('npx', ['--yes', `esbuild@${ESBUILD_VERSION}`, '--bundle', '--platform=browser', '--target=es2022', '--charset=utf8', '--legal-comments=none', '--log-level=warning', ...args], { cwd, stdio: ['ignore', 'inherit', 'inherit'] })
      // joined first with the icon list left out, then again beside the cut one
      esbuild(app, entry, '--format=esm', '--external:./manifest.mjs', ...LATER.map((name) => `--external:./${name}.mjs`), `--metafile=${meta}`, `--outfile=${joined}`)
      for (const [, later] of readFileSync(joined, 'utf8').matchAll(/import\("\.\/([\w-]+\.mjs)"\)/g)) writeFileSync(join(dir, later), "throw new Error('No diagram has pages of a design.')\n")
      esbuild(dir, `./${name}.mjs`, '--format=iife', '--minify', '--define:process.env.NODE_ENV="production"', `--outfile=${out}`)
      for (const file of Object.keys(JSON.parse(readFileSync(meta, 'utf8')).inputs)) if (/^(imports|client|server)\//.test(file)) sources.add(file)
      made[name] = `// Slatebox, MIT License: made by scripts/draw-page.mjs, do not edit\n${readFileSync(out, 'utf8')}`
    }
    mkdirSync(PUBLIC, { recursive: true })
    for (const file of readdirSync(PUBLIC)) if (/^(page|layout|code)\.[0-9a-f]{10}\.js$/.test(file)) rmSync(join(PUBLIC, file))
    const files = {}
    for (const [name, body] of Object.entries(made)) {
      const file = `${name}.${sha(body).slice(0, 10)}.js`
      writeFileSync(join(PUBLIC, file), body)
      files[name] = `/draw-link/${file}`
      console.log(`${relative(root, join(PUBLIC, file))}  ${body.length} bytes, ${gzipSync(body, { level: 9 }).length} gzip`)
    }
    const literal = (value) => JSON.stringify(value, null, 2).replace(/"([^"]+)"/g, "'$1'").replace(/(?<!\{)\n\}$/, ',\n}')
    writeFileSync(LIST, ['// Made by scripts/draw-page.mjs (that script says what these are). Do not edit by hand: node scripts/draw-page.mjs --write',
      `export const DRAW_FILES = Object.freeze(${literal(files)})`, '/** Each source and a hash of it: the check (scripts/draw-page.mjs) compares them. */',
      `export const DRAW_SOURCES = Object.freeze(${literal(await hashed(sources))})`,
      '/** A hash of the part of the engine they hold. */', `export const DRAW_ENGINE = '${engineHash(sources)}'`, ''].join('\n'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write')) await write()
  else {
    const wrong = await stale()
    if (wrong.length) {
      console.error(`/draw's own files are out of date:\n  ${wrong.join('\n  ')}\nRemake them: node scripts/draw-page.mjs --write`)
      process.exit(1)
    }
    console.log("/draw's own files are up to date.")
  }
}
