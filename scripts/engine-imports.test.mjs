// Every name the app imports from the engine exists in the engine it is built with.
//
// 2026-11-26: app main imported normalizePlan (server/actions/slate-operations.mjs) and groupPlanErrors,
// planErrorHints and planErrorsOf (server/methods/ai/exec-chat.mjs) from 'slateboxjs/operations', which only
// an unmerged engine branch had. Under plain Node every importer failed with a SyntaxError; under Meteor
// the binding was undefined, so every in-app conversation edit threw a TypeError on prod. Nothing ran the
// root groups that would have caught it. This test reads every static `import { … } from 'slateboxjs…'`
// (and `export { … } from`) in the app, the enterprise code and the packages, loads each engine entry
// and checks that each named binding is one of its exports.
//
// By default it checks the engine installed in node_modules. SLATEBOX_ENGINE_DIR=<engine checkout> checks
// that build instead (the ship's preflight points it at the engine it is about to pack):
//   SLATEBOX_ENGINE_DIR=~/Projects/node/slateboxjs-v2 node --test scripts/engine-imports.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const SOURCES = ['web/app/server', 'web/app/imports', 'web/app/client', 'enterprise', 'packages/slatebox/src', 'packages/slatebox-mcp/src']
const SKIP = new Set(['node_modules', '.meteor', 'generated', 'dist'])

function* files(dir) {
  let entries
  try { entries = readdirSync(dir) } catch { return }
  for (const name of entries) {
    if (SKIP.has(name)) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else if (/\.(m?js|jsx|ts|tsx)$/.test(name)) yield path
  }
}

/** [{ file, specifier, names }] for each static named import or re-export from the engine. */
export function engineImports(source) {
  const found = []
  const pattern = /\b(import|export)\s+(type\s+)?\{([^}]*)\}\s*from\s*['"](slateboxjs(?:\/[\w/-]+)?)['"]/g
  for (const [, , typeOnly, list, specifier] of source.matchAll(pattern)) {
    if (typeOnly) continue
    const names = list.split(',').map(part => part.trim()).filter(Boolean)
      .filter(part => !part.startsWith('type '))
      .map(part => part.split(/\s+as\s+/)[0].trim())
    if (names.length) found.push({ specifier, names })
  }
  return found
}

function engineEntry(specifier) {
  const dir = process.env.SLATEBOX_ENGINE_DIR
  if (!dir) return import(specifier)
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const subpath = '.' + specifier.slice('slateboxjs'.length)
  const target = pkg.exports?.[subpath]
  const file = typeof target === 'string' ? target : target?.import ?? target?.default
  assert.ok(file, `${specifier}: the engine at ${dir} exports no ${subpath}`)
  return import(pathToFileURL(join(dir, file)).href)
}

/** Every piece of the engine a file loads, however it does: by name, for its effect, or on demand (`import('slateboxjs/…')`). */
export const enginePieces = (source) => new Set([...source.matchAll(/\b(?:from|import)\s*\(?\s*['"](slateboxjs(?:\/[\w/-]+)?)['"]/g)].map(([, specifier]) => specifier))

/** The file of a piece in the engine asked about, or null. */
function pieceFile(specifier) {
  const dir = process.env.SLATEBOX_ENGINE_DIR
  try {
    if (!dir) return fileURLToPath(import.meta.resolve(specifier))
    const target = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).exports?.['.' + specifier.slice('slateboxjs'.length)]
    return join(dir, typeof target === 'string' ? target : target?.import ?? target?.default)
  } catch { return null }
}

test('the parser reads named imports, aliases and re-exports, and leaves type-only imports out', () => {
  assert.deepEqual(engineImports(`import { a, b as c,\n  d } from 'slateboxjs/operations'\nimport type { T } from 'slateboxjs'\nexport { e } from "slateboxjs/catalog"\nimport { type U, f } from 'slateboxjs'`),
    [{ specifier: 'slateboxjs/operations', names: ['a', 'b', 'd'] }, { specifier: 'slateboxjs/catalog', names: ['e'] }, { specifier: 'slateboxjs', names: ['f'] }])
})

// A piece loaded on demand may be asked for with a way out (courseKits.js: without its kit a board stays
// plain), so an engine built without it broke nothing and was seen by nobody (2026-12-28).
test('every piece of slateboxjs the app loads, on demand too, is in the engine build', () => {
  assert.deepEqual([...enginePieces(`import 'slateboxjs/workshops/rules'\nimport { a } from "slateboxjs"\nconst b = () => import('slateboxjs/boards/nest')\nimport x from 'other'`)],
    ['slateboxjs/workshops/rules', 'slateboxjs', 'slateboxjs/boards/nest'])
  const missing = new Map()
  let seen = 0
  for (const base of SOURCES)
    for (const file of files(join(root, base)))
      for (const specifier of enginePieces(readFileSync(file, 'utf8'))) {
        seen += 1
        const built = pieceFile(specifier)
        if (!built || !existsSync(built)) missing.set(specifier, [...(missing.get(specifier) ?? []), relative(root, file)])
      }
  assert.ok(seen > 50, `read ${seen} engine pieces from the app`)
  assert.deepEqual([...missing].map(([specifier, where]) => `${specifier} (${where.join(', ')})`), [], 'the engine lacks these pieces')
})

test('every named import from slateboxjs exists in the engine build', async () => {
  const wanted = new Map()
  for (const base of SOURCES)
    for (const file of files(join(root, base)))
      for (const { specifier, names } of engineImports(readFileSync(file, 'utf8')))
        for (const name of names) {
          const key = specifier + '\0' + name
          if (!wanted.has(key)) wanted.set(key, { specifier, name, files: [] })
          wanted.get(key).files.push(relative(root, file))
        }
  assert.ok(wanted.size > 50, `read ${wanted.size} engine imports from the app`)
  const modules = new Map()
  const missing = []
  for (const { specifier, name, files: where } of wanted.values()) {
    if (!modules.has(specifier)) modules.set(specifier, await engineEntry(specifier))
    if (!(name in modules.get(specifier))) missing.push(`${name} from '${specifier}' (${where.join(', ')})`)
  }
  assert.deepEqual(missing, [], `the engine${process.env.SLATEBOX_ENGINE_DIR ? ' at ' + process.env.SLATEBOX_ENGINE_DIR : ''} lacks:\n  ${missing.join('\n  ')}`)
})

// 3D's worker files are committed (scripts/solid-files.mjs), so an engine whose 3D changed must not ship with the files
// of the one before: the page would draw one thing and the engine beside it another. This asks both the same questions.
// (scripts/solid-files.test.mjs holds the files to the installed engine byte for byte; here another build of the same
// source is fine.)
test('3D\'s worker files answer as the engine does', async () => {
  const { loadKernel, solidEngine } = await engineEntry('slateboxjs/solid')
  const { createSolidRunner } = await import('../web/app/server/common/solid-worker.mjs')
  const { SOLID_FILE_FORMATS } = await import('../web/app/imports/api/common/solids/formats.mjs')
  const file = (name) => join(root, 'web/app/private/solid', name)
  const { run } = createSolidRunner({ file: file('worker.cjs'), wasm: file('manifold.wasm') })
  const wasm = readFileSync(file('manifold.wasm'))
  const engine = solidEngine({ kernel: () => loadKernel(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength)) })
  const note = (id, options) => ({ options: { id, xPos: 0, yPos: 0, width: 200, height: 120, vectorPath: 'rectangle', backgroundColor: '#3b82f6', opacity: 1, ...options }, relationships: { associations: [] } })
  const cut = (id, xPos, more) => note(id, { xPos, yPos: 30, width: 50, height: 50, vectorPath: 'ellipse', solidKind: 'cut', ...more })
  const slates = {
    'a plate with holes': [note('a', { text: 'Plate' }), cut('h', 20), cut('p', 100, { solidDepth: 8 })],
    'an L of two notes': [note('a', { groupId: 'g' }), note('b', { groupId: 'g', width: 60, height: 300 }), cut('edge', 180, { vectorPath: 'rectangle' })],
    'a stack': [note('a', { vectorPath: 'roundedrectangle' }), note('b', { xPos: 40, yPos: 30, width: 80, height: 50, solidThickness: 12 })],
    'ovals joined': [note('a', { vectorPath: 'ellipse', groupId: 'g' }), note('b', { vectorPath: 'ellipse', groupId: 'g', xPos: 120 })],
    'artwork': [note('a', { svgContent: '<svg viewBox="0 0 20 12"><rect width="20" height="12" fill="#d33"/><circle cx="6" cy="6" r="3" fill="#fff"/></svg>' })],
  }
  const said = (answer) => (answer.bytes ? Buffer.from(answer.bytes).toString('base64') : JSON.stringify((answer.issues ?? [String(answer)]).map((issue) => issue.message ?? issue)))
  const other = []
  for (const [name, nodes] of Object.entries(slates)) {
    const slate = { options: { space3d: { v: 1, mmPerUnit: 0.1, thickness: 20 } }, nodes }
    for (const format of SOLID_FILE_FORMATS) {
      const options = { format, name }
      const [worker, built] = await Promise.all([run({ op: 'write', slate, options }).catch((error) => error), engine.write({ slate, ...options }).catch((error) => error)])
      if (said(worker) !== said(built)) other.push(`${name} as ${format}`)
    }
  }
  assert.deepEqual(other, [], `the app lacks: worker files of this engine's 3D (they differ for ${other.join(', ')})\n  Remake them: ${process.env.SLATEBOX_ENGINE_DIR ? `SLATEBOX_ENGINE_DIR=${process.env.SLATEBOX_ENGINE_DIR} ` : ''}node scripts/solid-files.mjs --write`)
})
