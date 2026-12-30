// Files a recipe reads from Google Drive (enterprise/client/recipes/ConfigForm.jsx): the setting keeps what the recipe asks
// for (its schema: one id, ids, or whole files in a recipe built from words) and the page shows each file's name, in the
// set-up, on coming back to it and in Settings (recipes.get's fileNames, for the person it runs for).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-files-field.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { manifestFor } from '../enterprise/common/recipes/catalog.mjs'
import { fileIdsOf, filesIn, keptFiles, withFiles } from '../enterprise/common/recipes/install-plan.mjs'
import { validateConfig } from '../enterprise/client/recipes/recipesModel.mjs'
import { configSchemaFor } from '../enterprise/recipes/custom/compile.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'ana', user: () => ({ _id: 'ana' }), subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {}, call: async () => null }
const React = (await import('app:react')).default
const { renderToStaticMarkup } = await import('app:react-dom/server')
const { default: ConfigForm } = await import('../enterprise/client/recipes/ConfigForm.jsx')

const A = { id: 'file_0123456789a', name: 'Payments plan', mimeType: 'application/vnd.google-apps.document' }
const B = { id: 'file_0123456789b', name: 'Checkout design', mimeType: 'application/vnd.google-apps.document' }
const sheet = manifestFor('google-sheet-board')
const doc = manifestFor('google-design-doc')
const words = { configSchema: configSchemaFor({ slots: { docs: { picker: 'google-file' } } }) }
const text = (props) => renderToStaticMarkup(React.createElement(ConfigForm, { recipeId: 'x', onChange() {}, ...props })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

test('what is kept is what the recipe asks for: one id, ids, or the files themselves', () => {
  const kept = (manifest, key, value) => keptFiles(manifest.configSchema.properties[key], value)
  assert.equal(kept(sheet, 'fileId', [A]), A.id)
  assert.equal(kept(sheet, 'fileId', []), null, 'taken off')
  assert.deepEqual(kept(doc, 'fileIds', [A.id, B, A]), [A.id, B.id])
  assert.deepEqual(kept(words, 'docs', [A, B, A]), [A, B])
  assert.deepEqual(kept(words, 'docs', [A.id]), [{ id: A.id }])
  assert.deepEqual(fileIdsOf(undefined), [])
  for (const [manifest, config] of [[sheet, { fileId: A.id, template: 'kanban' }], [doc, { fileIds: [A.id, B.id] }], [words, { docs: [A], tz: 'UTC' }]]) {
    assert.deepEqual(withFiles(manifest, config), config, 'a recipe saved before stays as it is')
    assert.equal(validateConfig(manifest.configSchema, config).ok, true)
  }
  assert.deepEqual(filesIn(doc, { fileIds: [A.id, B.id], headings: ['x'] }), [A.id, B.id])
  assert.deepEqual(filesIn(manifestFor('github-architecture'), { repos: ['acme/api'] }), [])
})

test('the page shows each file by its name, one or many, and never its id', () => {
  const fileNames = { [A.id]: A.name, [B.id]: B.name }
  const one = text({ schema: sheet.configSchema, value: { fileId: A.id }, fileNames })
  assert.match(one, /Payments plan/)
  assert.match(one, /Google Sheet .*Choose another .*Kind of board/)
  assert.match(text({ schema: sheet.configSchema, value: { fileId: A.id, template: 'org-chart' }, fileNames }), /Org chart/)
  assert.doesNotMatch(one, /File id|Picker/)
  assert.match(text({ schema: doc.configSchema, value: { fileIds: [A.id, B.id] }, fileNames }), /Payments plan .*Checkout design .*Choose more/)
  assert.match(text({ schema: words.configSchema, value: { docs: [A] } }), /Payments plan/, 'built from words: the name it keeps')
  const unnamed = text({ schema: sheet.configSchema, value: { fileId: A.id } })
  assert.match(unnamed, /A file in Google Drive/)
  assert.doesNotMatch(one + unnamed, /file_0123456789a/)
  assert.match(text({ schema: sheet.configSchema, value: {} }), /Choose from Google Drive/)
})

test('Settings names the files for the person it runs for, and for nobody else', async () => {
  const asked = []
  const recipe = { manifest: doc, run: async () => ({ desired: { slates: [] }, summary: '' }) }
  const w = createRecipeWorld({ recipes: [recipe], vendors: { google: {} }, fileNames: async (userId, ids) => { asked.push([userId, ...ids]); return { [A.id]: A.name } } })
  const projectId = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  w.projects.share(projectId, 'bo', 'manager')
  const { recipe: made } = await w.service.create(w.person('ana'), projectId, { recipeId: doc.id, config: { fileIds: [A.id] } })
  const mine = await w.service.get(w.person('ana'), made.instanceId)
  assert.deepEqual([mine.recipe.fileNames, mine.recipe.config.fileIds], [{ [A.id]: A.name }, [A.id]])
  const theirs = await w.service.get(w.person('bo'), made.instanceId)
  assert.equal(theirs.recipe.fileNames, undefined)
  assert.deepEqual(asked, [['ana', A.id]])
})
