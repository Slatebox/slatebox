// The files 3D runs in, made from the installed engine (slateboxjs/solid) and committed:
//   web/app/public/solid/worker.<hash>.js      the page's worker (imports/api/common/solids/browser-worker.entry.mjs)
//   web/app/public/solid/manifold.<hash>.wasm  the mesh kernel, fetched by the first shape that needs it
//   web/app/public/solid/LICENSE.txt           the licenses of what the engine brings along (manifold, earcut, fflate)
//   web/app/private/solid/worker.cjs           the server's thread (server-worker.entry.mjs), and manifold.wasm beside it
//   web/app/imports/api/common/solids/files.mjs   their names, what they were made from, and the names of releases before
// Meteor builds one bundle for every page and no workers, so they are bundled here by esbuild, as /draw's are (draw-page.mjs).
//
//   node scripts/solid-files.mjs          checks they are made from the sources and the installed engine as they are now
//   node scripts/solid-files.mjs --write  remakes them: after a change to an entry, and after every engine change to 3D
//
// A page open across a deploy asks for the worker of the release it came from, so the public files of the KEPT releases
// before this one stay. Which those are is read from files.mjs as shipped (main), so running --write twice, or after
// several engine changes on one branch, gives the same answer.
//
// --write runs esbuild ESBUILD_VERSION through npx (no dependency of the app); the check needs no esbuild.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

export const ESBUILD_VERSION = '0.25.12'
export const KEPT = 3
const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')
export const PUBLIC = join(app, 'public/solid')
export const PRIVATE = join(app, 'private/solid')
const COMMON = 'imports/api/common/solids'
export const LIST = join(app, COMMON, 'files.mjs')
const ENTRIES = { browser: `${COMMON}/browser-worker.entry.mjs`, server: `${COMMON}/server-worker.entry.mjs` }
const PUBLIC_NAME = /^(worker\.[0-9a-f]{10}\.js|manifold\.[0-9a-f]{10}\.wasm)$/

const sha = (value) => createHash('sha256').update(value).digest('hex')
const named = (name, bytes, ext) => `${name}.${sha(bytes).slice(0, 10)}.${ext}`

/** The engine whose 3D the files are made from: the installed one, or the folder given (the engine a ship packs). */
export const engineDir = () => resolve(process.env.SLATEBOX_ENGINE_DIR || join(app, 'node_modules/slateboxjs'))

/**
 * The engine's files that slateboxjs/solid is made of: its module, every chunk that asks for, and the kernel. The
 * CommonJS build, because its module holds only what 3D uses (90 KB gzip); the other shares the whole shape list (123 KB).
 */
export function engineFiles(engine = engineDir()) {
  const dist = realpathSync(join(engine, 'dist'))
  const seen = new Set()
  const walk = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/\brequire\(["'](\.\/[^"']+)["']\)/g)) walk(resolve(dirname(file), spec))
  }
  walk(join(dist, 'solid.cjs'))
  return [...[...seen].sort(), join(dist, 'manifold.wasm')]
}

/** What the files are made from, as one hash. A chunk's own name is left out: it says nothing the bytes do not. */
export function stamp(engine = engineDir()) {
  const hash = createHash('sha256').update(ESBUILD_VERSION)
  for (const entry of Object.values(ENTRIES)) hash.update(readFileSync(join(app, entry))).update('\0')
  for (const each of engineFiles(engine).map((file) => sha(readFileSync(file))).sort()) hash.update(each)
  return hash.digest('hex').slice(0, 24)
}

const load = async (file) => import(`${new URL(`file://${file}`)}?${Date.now()}`)

/** What is wrong with the committed files: [] when they are up to date. */
export async function stale(engine = engineDir()) {
  if (!existsSync(LIST)) return ['files.mjs is missing']
  const { SOLID_FILES, SOLID_FILES_BEFORE, SOLID_PRIVATE, SOLID_SOURCES } = await load(LIST)
  const wrong = []
  if (SOLID_SOURCES !== stamp(engine)) wrong.push('the engine or a worker entry changed')
  const wanted = [...new Set([SOLID_FILES, ...SOLID_FILES_BEFORE].flatMap(Object.values))].map((url) => url.split('/').pop())
  const have = existsSync(PUBLIC) ? readdirSync(PUBLIC).filter((file) => !file.startsWith('.') && file !== 'LICENSE.txt') : []
  for (const file of wanted) {
    if (!have.includes(file)) wrong.push(`public/solid/${file} is missing`)
    else if (!file.includes(`.${sha(readFileSync(join(PUBLIC, file))).slice(0, 10)}.`)) wrong.push(`public/solid/${file} was edited by hand`)
  }
  if (!existsSync(join(PUBLIC, 'LICENSE.txt')) || !readFileSync(join(PUBLIC, 'LICENSE.txt')).equals(readFileSync(join(engine, 'dist/solid-LICENSE.txt')))) wrong.push('public/solid/LICENSE.txt is not the engine\'s')
  for (const file of have) if (!wanted.includes(file)) wrong.push(`public/solid/${file} is left over`)
  for (const [file, hash] of Object.entries(SOLID_PRIVATE)) {
    if (!existsSync(join(PRIVATE, file))) wrong.push(`private/solid/${file} is missing`)
    else if (sha(readFileSync(join(PRIVATE, file))) !== hash) wrong.push(`private/solid/${file} was edited by hand`)
  }
  return wrong
}

/** The names shipped last and before: files.mjs on main (whichever remote this clone calls it), else none. */
async function shipped(dir) {
  for (const ref of ['community/main', 'origin/main', 'main']) {
    let text
    try { text = execFileSync('git', ['show', `${ref}:${relative(root, LIST)}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { continue }
    const copy = join(dir, 'shipped.mjs')
    writeFileSync(copy, text)
    const { SOLID_FILES, SOLID_FILES_BEFORE } = await load(copy)
    return [SOLID_FILES, ...SOLID_FILES_BEFORE]
  }
  return []
}

/**
 * The engine's CommonJS file (one file, whole) as a module, so what no worker asks for is left out of a worker, as how a
 * page reads a typed length. Its first line and its last ones, the exports, are all that differs.
 */
export function asModule(text, dist) {
  const names = []
  const body = text.replace('Object.defineProperty(exports,Symbol.toStringTag,{value:"Module"});', '').replace(/\bexports\.(\w+)=([\w$]+);/g, (_, name, value) => { names.push(`${value} as ${name}`); return '' })
    .replace(/\brequire\("\.\/([^"]+)"\)/g, (_, file) => `require(${JSON.stringify(join(dist, file))})`)
  if (!names.length || /\bexports\b/.test(body)) throw new Error('dist/solid.cjs is not written as it was: look at asModule in scripts/solid-files.mjs')
  return `${body}\nexport { ${names.join(', ')} }\n`
}

/** Calls that do nothing but give an answer: where nobody uses it, esbuild leaves them out. */
const PURE = ['Object.freeze', 'Object.keys']

async function write() {
  const engine = engineDir()
  const dir = mkdtempSync(join(tmpdir(), 'solid-files-'))
  try {
    const wasm = readFileSync(join(engine, 'dist/manifold.wasm'))
    const kernel = named('manifold', wasm, 'wasm')
    const solid = join(dir, 'solid.mjs')
    writeFileSync(solid, asModule(readFileSync(join(engine, 'dist/solid.cjs'), 'utf8'), join(engine, 'dist')))
    const bundle = (entry, ...args) => {
      const out = join(dir, 'out.js')
      execFileSync('npx', ['--yes', `esbuild@${ESBUILD_VERSION}`, join(app, entry), '--bundle', '--minify', '--charset=utf8', '--legal-comments=none', '--log-level=warning',
        `--alias:slateboxjs/solid=${solid}`, ...PURE.map((name) => `--pure:${name}`), ...args, `--outfile=${out}`], { cwd: app, stdio: ['ignore', 'inherit', 'inherit'] })
      return readFileSync(out, 'utf8')
    }
    const head = '// Slatebox, MIT License; holds manifold (Apache-2.0), earcut (ISC) and fflate (MIT): /solid/LICENSE.txt. Made by scripts/solid-files.mjs, do not edit\n'
    const page = head + bundle(ENTRIES.browser, '--format=iife', '--platform=browser', '--target=es2022', `--define:MANIFOLD=${JSON.stringify(`/solid/${kernel}`)}`)
    const server = head + bundle(ENTRIES.server, '--format=cjs', '--platform=node', '--target=node22')
    const files = { worker: `/solid/${named('worker', page, 'js')}`, manifold: `/solid/${kernel}` }
    const before = (await shipped(dir)).filter((each) => JSON.stringify(each) !== JSON.stringify(files)).slice(0, KEPT)

    mkdirSync(PUBLIC, { recursive: true })
    mkdirSync(PRIVATE, { recursive: true })
    writeFileSync(join(PUBLIC, files.worker.split('/').pop()), page)
    writeFileSync(join(PUBLIC, kernel), wasm)
    writeFileSync(join(PUBLIC, 'LICENSE.txt'), readFileSync(join(engine, 'dist/solid-LICENSE.txt')))
    writeFileSync(join(PRIVATE, 'worker.cjs'), server)
    writeFileSync(join(PRIVATE, 'manifold.wasm'), wasm)
    const keep = new Set([files, ...before].flatMap(Object.values).map((url) => url.split('/').pop()))
    for (const file of readdirSync(PUBLIC)) if (PUBLIC_NAME.test(file) && !keep.has(file)) rmSync(join(PUBLIC, file))
    const literal = (value) => JSON.stringify(value).replace(/"([\w]+)":/g, '$1: ').replace(/"([^"]+)":/g, "'$1': ").replace(/"([^"]*)"/g, "'$1'").replace(/,(?=\S)/g, ', ').replace(/\{(?=\S)/g, '{ ').replace(/(?<=\S)\}/g, ' }')
    writeFileSync(LIST, ['// Made by scripts/solid-files.mjs (that script says what these are). Do not edit by hand: node scripts/solid-files.mjs --write',
      `export const SOLID_FILES = Object.freeze(${literal(files)})`,
      '/** The public files of the releases before, newest first: a page open across a deploy still asks for its own. */',
      `export const SOLID_FILES_BEFORE = Object.freeze(${literal(before)})`,
      '/** private/solid/ and the hash of each. */',
      `export const SOLID_PRIVATE = Object.freeze(${literal({ 'worker.cjs': sha(server), 'manifold.wasm': sha(wasm) })})`,
      '/** What they were made from (stamp in that script): the engine and the two entries. */',
      `export const SOLID_SOURCES = '${stamp(engine)}'`, ''].join('\n'))
    const size = (bytes) => `${bytes.length} bytes, ${gzipSync(bytes, { level: 9 }).length} gzip`
    console.log(`public${files.worker}  ${size(Buffer.from(page))}\npublic${files.manifold}  ${size(wasm)}\nprivate/solid/worker.cjs  ${size(Buffer.from(server))}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write')) await write()
  const wrong = await stale()
  if (wrong.length) {
    console.error(`3D's worker files are out of date:\n  ${wrong.join('\n  ')}\nRemake them: node scripts/solid-files.mjs --write`)
    process.exit(1)
  }
  console.log("3D's worker files are up to date.")
}
