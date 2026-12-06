// What recipe code may import. A built-in recipe (enterprise/recipes/<id>/) sees the world only
// through its context (enterprise/server/recipes/context.mjs): it may import the common recipe
// modules, the MIT Mermaid and architecture modules and the recipe spec (a recipe built from words,
// imports/api/common/recipe-spec.mjs: pure, no I/O) (by the app's root path, /imports/..., as the Meteor build
// resolves it: enterprise/ is staged at web/app/enterprise), the engine's operations and
// workshops, its own folder, and the shared recipe folders (enterprise/recipes/_<name>/, such as
// _slack-ledger, the channel ledger four Slack recipes read);
// never the registry, Mongo, Meteor, fetch libraries or the app's server. And the runtime's pure
// modules stay pure: only meteor.js touches Meteor.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const files = (dir, out = []) => {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) files(path, out)
    else if (/\.m?js$/.test(name)) out.push(path)
  }
  return out
}
const importsOf = (text) => [...text.matchAll(/(?:^|\n)\s*(?:import|export)[^'"`]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1] || m[2])

/** Whether a recipe file may import this specifier. */
export function recipeMayImport(file, specifier) {
  if (specifier === 'slateboxjs/operations' || specifier === 'slateboxjs/workshops') return true
  if (specifier.startsWith('node:')) return ['node:crypto', 'node:zlib', 'node:path'].includes(specifier)
  if (/^\/imports\/api\/common\/mermaid\/[\w-]+\.mjs$/.test(specifier)) return true
  // The architecture core (MIT since 2026-11-30, shared with the GitHub Action): pure, no I/O.
  if (/^\/imports\/api\/common\/architecture\/(?:extract\/)?[\w-]+\.mjs$/.test(specifier)) return true
  // The diagram file writers (draw.io, Excalidraw; MIT, pure, no I/O): Diagrams as code's drawing files.
  if (/^\/imports\/api\/common\/diagram-export\/[\w-]+\.mjs$/.test(specifier)) return true
  // The vendor icon packs (Azure, Kubernetes: MIT code, pure data, no I/O): Living architecture's vendor icons.
  if (/^\/imports\/api\/common\/vendor-icons\/[\w-]+\.mjs$/.test(specifier)) return true
  // The Markdown writers (board and outline Markdown; MIT, pure, no I/O): Sync to GitHub's one-way files (2026-12-06).
  if (/^\/imports\/api\/common\/markdown\/[\w-]+\.mjs$/.test(specifier)) return true
  // The spec format a recipe built from words is written in (MIT, pure): enterprise/recipes/custom reads it.
  if (specifier === '/imports/api/common/recipe-spec.mjs') return true
  if (!specifier.startsWith('.')) return false
  const target = resolve(dirname(file), specifier)
  const rel = relative(root, target)
  if (rel.startsWith('enterprise/common/')) return true
  if (rel.startsWith('web/app/imports/api/common/mermaid/')) return true
  if (rel.startsWith('web/app/imports/api/common/architecture/')) return true
  if (rel.startsWith('web/app/imports/api/common/diagram-export/')) return true
  if (rel.startsWith('web/app/imports/api/common/vendor-icons/')) return true
  if (rel.startsWith('web/app/imports/api/common/markdown/')) return true
  const own = relative(root, file).split('/').slice(0, 3).join('/') // enterprise/recipes/<id>
  return rel.startsWith(own + '/') || /^enterprise\/recipes\/_[a-z0-9-]+\//.test(rel)
}

test('the rule itself', () => {
  const file = join(root, 'enterprise/recipes/github-architecture/run.mjs')
  assert.equal(recipeMayImport(file, '../../common/recipes/manifest.mjs'), true)
  assert.equal(recipeMayImport(file, './extract/compose.mjs'), true)
  assert.equal(recipeMayImport(file, '../../../web/app/imports/api/common/mermaid/export.mjs'), true)
  assert.equal(recipeMayImport(file, 'slateboxjs/operations'), true)
  assert.equal(recipeMayImport(file, '/imports/api/common/diagram-export/index.mjs'), true)
  assert.equal(recipeMayImport(file, '/imports/api/common/vendor-icons/services.mjs'), true)
  assert.equal(recipeMayImport(file, '/imports/api/common/diagram-formats.mjs'), false)
  assert.equal(recipeMayImport(file, '../../server/recipes/store.mjs'), false)
  assert.equal(recipeMayImport(file, '../github-pr-impact/run.mjs'), false)
  assert.equal(recipeMayImport(file, '/server/actions/registry.mjs'), false)
  assert.equal(recipeMayImport(file, 'meteor/mongo'), false)
  assert.equal(recipeMayImport(file, 'node-fetch'), false)
  assert.equal(recipeMayImport(file, 'node:http'), false)
  assert.equal(recipeMayImport(file, '/imports/api/common/mermaid/parse.mjs'), true, 'the Mermaid modules by the app\'s root path')
  assert.equal(recipeMayImport(file, '/imports/api/common/models.js'), false)
  assert.equal(recipeMayImport(file, '/imports/api/common/architecture/model.mjs'), true, 'the architecture core by the app\'s root path')
  assert.equal(recipeMayImport(file, '/imports/api/common/architecture/extract/terraform.mjs'), true)
  assert.equal(recipeMayImport(file, '/imports/api/common/architecture/../models.js'), false)
  assert.equal(recipeMayImport(file, '/imports/api/common/recipe-spec.mjs'), true, 'the recipe spec format by the app\'s root path')
  assert.equal(recipeMayImport(file, '/imports/api/common/recipe-templates.mjs'), false, 'only the spec module itself')
  assert.equal(recipeMayImport(file, '../_slack-ledger/fold.mjs'), true, 'a shared recipe folder')
  const shared = join(root, 'enterprise/recipes/_slack-ledger/fold.mjs')
  assert.equal(recipeMayImport(shared, '../_shared/text.mjs'), true)
  assert.equal(recipeMayImport(shared, '../slack-decision-log/run.mjs'), false, 'a shared folder never reaches into a recipe')
  assert.equal(recipeMayImport(shared, '../../server/recipes/vendors/slack/session.mjs'), false)
})

// A fixture (a sample repository kept as a module, enterprise/recipes/*/fixtures/) holds source files
// as template strings: their import lines are data, never run. Its own code is what is left once
// those strings are blanked (newlines kept), and that is held to the same rule.
const withoutTemplates = (text) => text.replace(/`(?:\\[\s\S]|[^`\\])*`/g, (m) => m.replace(/[^\n]/g, ' '))
test('every built-in recipe imports only what it may', () => {
  const bad = []
  for (const file of files(join(root, 'enterprise/recipes'))) {
    const raw = readFileSync(file, 'utf8')
    const text = file.includes('/fixtures/') ? withoutTemplates(raw) : raw
    for (const specifier of importsOf(text)) if (!recipeMayImport(file, specifier)) bad.push(`${relative(root, file)}: ${specifier}`)
    if (/\bfetch\s*\(|globalThis\.fetch|process\.env/.test(text)) bad.push(`${relative(root, file)}: calls fetch or reads the environment`)
  }
  assert.deepEqual(bad, [])
})

test('the runtime\'s modules are pure: only meteor.js touches Meteor; common/ is browser-safe', () => {
  for (const file of files(join(root, 'enterprise/server/recipes'))) {
    if (file.endsWith('meteor.js')) continue
    const specifiers = importsOf(readFileSync(file, 'utf8'))
    assert.ok(!specifiers.some((s) => s.startsWith('meteor/')), relative(root, file))
    assert.ok(!specifiers.some((s) => /models|\/server\/methods\//.test(s)), relative(root, file))
  }
  for (const file of files(join(root, 'enterprise/common/recipes'))) {
    const specifiers = importsOf(readFileSync(file, 'utf8'))
    assert.ok(specifiers.every((s) => s.startsWith('./') || s.startsWith('../')), relative(root, file))
  }
})
