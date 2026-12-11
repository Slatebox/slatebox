// Agent places, slice 3: the four places that were declared and never drawn (import.from, make.picture, note.menu,
// library.recipe), each filled with the one renderer (PlaceEntries) the way the Present menu's present.menu is.
//   + menu > Import (the desktop dock) and Import a diagram; Make infographic / picture (the note's More); the note
//   stylebar (selection only); Library > Recipes. Not on a phone. A click is the entry's own data (placeClick).
//   Custom servers get suggested places from their tools' words (suggestPlaces), never for a destructive tool.
//   Library > Recipes rows have their Ask Slatebox phrase and the MCP path (scripts/conversational-parity.table.mjs).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/places-slice3.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { noteMenuRows, PLACE_LIST_WORDS, placeClick, readEntry, withoutOwn } from '../enterprise/client/places/place-model.mjs'
import { entryKind, entrySends, PLACE_VERBS, PLACES, recipeInstallHref, suggestPlaces, verbOfTool } from '../enterprise/common/places.mjs'
import { checkPlaces } from '../enterprise/server/agent-plans.mjs'
import { GALLERY, NATIVE_CARDS } from '../enterprise/common/gallery.mjs'
import { LISTED_CATALOG } from '../enterprise/common/recipes/catalog.mjs'
import { ROWS } from './conversational-parity.table.mjs'
import { isRecipeRequest } from '../web/app/imports/api/common/native-canvas-conversation.mjs'

const root = new URL('..', import.meta.url).pathname
const read = (path) => readFileSync(join(root, path), 'utf8')
const cards = () => {
  const seen = new Map()
  for (const card of [...GALLERY, ...NATIVE_CARDS]) if (!seen.has(card.id)) seen.set(card.id, card)
  return [...seen.values()]
}

// ---------- the click, the rows ----------

test('a click is the entry\'s own data: a recipe opens its install wizard, an import opens its picker, never a card', () => {
  const recipe = readEntry({ entryId: 'linear.linear-roadmap', place: 'library.recipe', label: 'Live roadmap from Linear', state: 'ready', recipe: 'linear-roadmap', href: '/recipes/install/linear-roadmap' })
  assert.deepEqual([recipe.recipe, recipe.href], ['linear-roadmap', '/recipes/install/linear-roadmap'])
  assert.equal(placeClick(recipe), 'install')
  const canva = readEntry({ entryId: 'canva.canva-import', place: 'import.from', label: 'From Canva', state: 'ready', verb: 'import', action: 'canva.importDesign', pick: 'canva.designs', runs: 'person' })
  assert.deepEqual([canva.pick, placeClick(canva)], ['canva.designs', 'import'])
  // not connected or not set up: the Connect row and the plain words come first, whatever the entry is
  assert.equal(placeClick({ ...canva, state: 'connect' }), 'connect')
  assert.equal(placeClick({ ...recipe, state: 'unset' }), 'unset')
  // only an address of this app's install wizard is kept: anything else is dropped (and the row opens its card)
  const evil = readEntry({ entryId: 'linear.x', place: 'library.recipe', label: 'X', recipe: 'linear-roadmap', href: 'https://evil.example/recipes/install/x' })
  assert.equal(evil.href, null)
  assert.equal(placeClick(evil), 'card')
  assert.equal(readEntry({ entryId: 'a.b', place: 'import.from', label: 'X', pick: 'javascript:alert(1)' }).pick, null)
  // an import with nothing to pick from has no picker to open: its card, never Import a diagram reopening itself
  assert.equal(placeClick({ ...canva, pick: null }), 'card')
})

test('the note menu shows only what can run on the notes selected now; a host leaves out what it draws itself', () => {
  const ready = { id: 'gamma.gamma-note', state: 'ready' }
  const connect = { id: 'gamma.x', state: 'connect' }
  assert.deepEqual(noteMenuRows([ready, connect], ['n1']), [ready])
  assert.deepEqual(noteMenuRows([ready], []), [], 'nothing selected, nothing shown')
  assert.deepEqual(withoutOwn([ready, connect], ['gamma.x']).map((e) => e.id), ['gamma.gamma-note'])
  assert.deepEqual(Object.keys(PLACE_LIST_WORDS).sort(), ['import.from', 'library.recipe', 'make.picture'])
  for (const words of Object.values(PLACE_LIST_WORDS)) assert.doesNotMatch(`${words.title} ${words.about} ${words.open}`, /\bAI\b/, 'agent, not AI')
})

// ---------- library.recipe in the registry ----------

test('a recipe entry names one listed catalog recipe and nothing else; it sends nothing and lands as a recipe', () => {
  const card = cards().find((c) => c.id === 'linear')
  const base = { place: 'library.recipe', key: 'k', recipe: 'linear-roadmap', label: 'Live roadmap' }
  const { places, problems } = checkPlaces([base], card)
  assert.deepEqual(problems, [])
  assert.deepEqual(places[0], { place: 'library.recipe', key: 'k', kind: 'recipe', sends: 'none', lands: 'recipe', label: 'Live roadmap', recipe: 'linear-roadmap' })
  assert.equal(entryKind(base), 'recipe')
  assert.equal(entrySends(base), 'none')
  const refused = (entry, pattern) => assert.match(checkPlaces([entry], card).problems[0] || '', pattern, JSON.stringify(entry))
  refused({ ...base, recipe: 'no-such-recipe' }, /not a recipe Slatebox offers/)
  refused({ ...base, recipe: 'github-pr-impact' }, /not a recipe Slatebox offers/) // kept for old instances, not listed
  refused({ ...base, write: 'issue' }, /names nothing else/)
  refused({ ...base, place: 'present.menu' }, /does not take that kind/)
  assert.equal(recipeInstallHref('linear-roadmap'), '/recipes/install/linear-roadmap')
  assert.equal(recipeInstallHref('../admin'), null)
})

test('gallery cards declare place entries only where a real tool exists: every recipe entry is a listed recipe of that card\'s tool', () => {
  const byId = new Map(LISTED_CATALOG.map((m) => [m.id, m]))
  const toolOf = { github: 'github', linear: 'linear', slack: 'slack', googledrive: 'google' }
  let count = 0
  for (const card of cards()) {
    for (const entry of card.places || []) {
      if (entry.place !== 'library.recipe') continue
      count += 1
      const manifest = byId.get(entry.recipe)
      assert.ok(manifest, entry.recipe)
      assert.equal(manifest.integration, toolOf[card.id], `${card.id}.${entry.key} is a recipe of its own tool`)
      assert.equal(entry.label, manifest.label, 'its label is the recipe\'s own name')
    }
  }
  assert.equal(count, 11)
  // nothing declares make.picture or note.menu yet: no built-in tool makes a picture or acts on a selection from a click
  for (const card of cards()) for (const entry of card.places || []) assert.ok(!['make.picture', 'note.menu'].includes(entry.place), `${card.id}.${entry.key}`)
  assert.equal(PLACES['library.recipe'].slateless, true)
  assert.ok(Object.entries(PLACES).every(([id, place]) => id === 'library.recipe' || !place.slateless), 'every other place is on a slate')
})

// ---------- suggested places for a custom server's tools ----------

test('a custom server\'s tools get suggested places from their own words, a person confirms each, and a destructive tool gets none', () => {
  const tools = [
    { name: 'create_presentation', kind: 'change' },
    { name: 'generateImage', title: 'Generate an image', kind: 'change' },
    { name: 'search_docs', kind: 'lookup' },
    { name: 'import_board', kind: 'lookup' },
    { name: 'delete_presentation', kind: 'destructive', destructive: true },
    { name: 'export_deck', kind: 'change', destructive: true },
    { name: 'frobnicate', kind: 'change' },
  ]
  const suggested = suggestPlaces(tools)
  assert.ok(suggested.every((s) => s.confirm === true), 'nothing shows before a person confirms')
  assert.ok(suggested.every((s) => PLACE_VERBS.includes(s.verb)))
  assert.ok(suggested.every((s) => PLACES[s.place].kinds.includes(s.kind)), 'only places that take the tool\'s kind')
  assert.ok(!suggested.some((s) => ['delete_presentation', 'export_deck'].includes(s.tool)), 'destructive tools never get a one-click row')
  assert.ok(!suggested.some((s) => s.tool === 'frobnicate'), 'no verb, no suggestion')
  const where = (tool) => suggested.filter((s) => s.tool === tool).map((s) => s.place)
  assert.deepEqual(where('create_presentation'), ['present.menu', 'ask.suggest'])
  assert.deepEqual(where('generateImage'), ['make.picture', 'note.menu'])
  assert.deepEqual(where('search_docs'), ['ask.suggest'])
  assert.deepEqual(where('import_board'), ['import.from'])
  assert.equal(verbOfTool({ name: 'upload_file' }), 'save')
  assert.ok(Object.isFrozen(suggested))
})

// ---------- the hosts ----------

test('each new place is filled with the one renderer, and each host renders it the way the Present menu does', () => {
  const index = read('enterprise/client/index.jsx')
  for (const [place, fill] of [['import.from', 'ImportFromPlace'], ['make.picture', 'MakePicturePlace'], ['note.menu', 'NoteMenuPlace'], ['library.recipe', 'LibraryRecipePlace']]) {
    assert.match(index, new RegExp(`api\\.fill\\('place\\.${place.replace('.', '\\.')}', ${fill}\\)`), place)
    assert.match(index, new RegExp(`const ${fill} = \\(props\\) => <PlaceEntries place="${place.replace('.', '\\.')}"`), place)
  }
  // + menu > Import: the dock's rows (usePlaceItems, as CanvasToolbar's present.menu), and its renderer once
  const dock = read('web/app/imports/ui/components/library/BoardsRows.jsx')
  assert.match(dock, /const places = usePlaceItems\('import\.from', \{ enabled: Boolean\(canImport && shareId && !phone\), shareId \}\)/)
  assert.match(dock, /<PlaceDockRows items=\{places\.items\} dark=\{dark\} onDone=\{onDone\} \/>/)
  assert.match(dock, /\{places\.view\}/)
  // the phone sheet's row (BoardsRow) has none
  const phoneRow = dock.slice(dock.indexOf('export function BoardsRow('))
  assert.doesNotMatch(phoneRow, /usePlaceItems|places\.items/)
  // Import a diagram: opened on the row's source; its own pickers are left out of the place's list
  const dialog = read('web/app/imports/ui/components/slate/ImportDiagramDialog.jsx')
  assert.match(dialog, /<EnterpriseSlot name="diagramimport\.sources" busy=\{busy\} shareId=\{shareId\} source=\{source\}/)
  assert.match(read('web/app/imports/ui/pages/Canvas.jsx'), /source=\{typeof importOpen === 'object' \? importOpen\.source \|\| null : null\}/)
  assert.match(index, /\{shareId && !phone && <PlaceEntries place="import\.from" variant="list" shareId=\{shareId\} omit=\{DIALOG_OWN\} \/>\}/)
  assert.match(read('enterprise/client/places/PlaceEntries.jsx'), /if \(click === 'import'\) return onImport \? onImport\(entry\) : openImport\(\{ source: entry\.id \}\)/)
  // Make infographic / picture (More) and the note menu: the selection, never on a phone
  const bar = read('web/app/imports/ui/components/stylebar/NoteBar.jsx')
  assert.match(bar, /const placesHere = security && mode !== 'phone'/)
  assert.match(bar, /usePlaceItems\('make\.picture', \{ enabled: placesHere && !locked, shareId: slate\?\.shareId, selection \}\)/)
  assert.match(bar, /\{placesHere && <EnterpriseSlot name="place\.note\.menu" variant="bar" shareId=\{slate\?\.shareId\} selection=\{selection\} \/>\}/)
  assert.match(bar, /\{picturePlaces\.view\}/)
  // Library > Recipes: signed in, not on a phone, on the Recipes tab
  const library = read('web/app/imports/ui/pages/Library.jsx')
  assert.match(library, /\{filters\.kind === 'recipe' && !phoneView && Meteor\.userId\(\) && !Meteor\.user\(\)\?\.isAnonymous && \(\n\s+<EnterpriseSlot name="place\.library\.recipe" \/>/)
  // one module for every places call; Library > Recipes off a slate has its own Meteor method
  assert.match(read('enterprise/client/places/places-api.js'), /call\('places\.listLibrary', \{ discover: true \}\)/)
})

test('the suggest variant has what it draws: Typography and Button are imported (a ready suggestion threw before)', () => {
  const entries = read('enterprise/client/places/PlaceEntries.jsx')
  assert.match(entries, /^import Button from '@mui\/material\/Button'$/m)
  assert.match(entries, /^import Typography from '@mui\/material\/Typography'$/m)
})

// ---------- parity ----------

test('every Library > Recipes entry has its Ask Slatebox phrase (read as a recipe request) and its MCP path', () => {
  const recipeEntries = cards().flatMap((card) => (card.places || []).filter((e) => e.place === 'library.recipe').map((e) => `${card.id}.${e.key}`))
  for (const id of recipeEntries) {
    const row = ROWS.find((r) => r.placeEntry === id)
    assert.ok(row, id)
    assert.equal(row.askIntent, 'route:recipe')
    assert.ok(isRecipeRequest(row.askPhrase), `${id}: "${row.askPhrase}" is read as a recipe`)
    assert.deepEqual([row.mcpTool, row.handoff], ['recipes_create', 'places.run'])
    assert.doesNotMatch(row.uiAction, /\bAI\b/)
  }
})

test('a place list is kept a short while (the stylebar mounts on every selection and drag) and dropped when places change', () => {
  const api = read('enterprise/client/places/places-api.js')
  assert.match(api, /const LIST_KEEP_MS = 30000/)
  assert.match(api, /window\.addEventListener\('sb-places-changed', forgetPlaceLists\)/)
  assert.match(api, /window\.addEventListener\('focus', forgetPlaceLists\)/)
  // a new slate's "not ready yet" and a failed call are never kept
  assert.match(api, /if \(!answer\.notReady && !answer\.failed\) kept\.set/)
  assert.equal(read('enterprise/client/places/PlaceEntries.jsx').match(/export const PLACES_CHANGED = '([^']+)'/)[1], 'sb-places-changed')
})
